import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { expectedLabels, fixtureDrafts, mailById } from '../src/fixtures.ts';
import { buildBriefing, defaultAddress, staticVoiceLines } from '../src/voice.ts';
import { createDemoServer } from '../server/index.mjs';
import { AUDIO_MODEL, openAI, TEXT_MODEL } from '../server/providers.mjs';
import { createService } from '../server/service.mjs';
import { openStorage } from '../server/storage.mjs';
import { bundledAudioIndex, bundledVoiceBank, bundledVoiceClip, voiceLineRequests } from '../server/voice-bank.mjs';

function makeProvider({ changes = {}, flaggedDraft = false, failedText = false, flaggedSource, changeSpoken } = {}) {
  const calls = { analysis: 0, draft: 0, dinnerDrafts: [], moderation: 0, moderationInputs: [], audio: 0, audioText: [] };
  const transport = async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer fake-key-for-tests');
    const body = JSON.parse(options.body);
    if (url.endsWith('/moderations')) {
      calls.moderation++;
      calls.moderationInputs.push(body.input);
      assert.equal(body.model, 'omni-moderation-latest');
      return Response.json({ results: body.input.map((text) => ({
        flagged: text.includes('going to hurt you') || (flaggedDraft && text.includes('Best regards'))
          || (!!flaggedSource && text.includes(flaggedSource)),
      })) });
    }
    assert.ok(url.endsWith('/responses'));
    assert.equal(body.model, TEXT_MODEL);
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    if (failedText) return Response.json({}, { status: 429 });
    const input = JSON.parse(body.input);
    let output;
    if (input.messages) {
      calls.analysis++;
      assert.ok(input.messages.length > 0 && input.messages.length <= 6);
      output = {
        decisions: input.messages.map(({ id }) => ({
          id,
          priority: expectedLabels[id].priority,
          reason: 'Review the source for details.',
          summary: mailById[id].subject,
          requiresReply: id === 'interview',
          recommendedAction: 'Review the latest message.',
          evidence: mailById[id].deadline?.evidence ?? null,
          deadlineEvidence: mailById[id].deadline?.evidence ?? null,
          hasOutstandingAction: !!mailById[id].deadline, offerEvidence: null, offerAt: null,
          deadlineAt: mailById[id].deadline?.at ?? null,
          appointmentEvidence: mailById[id].appointment?.evidence ?? null,
          appointmentStart: mailById[id].appointment?.start ?? null,
          appointmentEnd: mailById[id].appointment?.end ?? null,
          appointmentTitle: mailById[id].appointment?.title ?? null,
          appointmentLocation: mailById[id].appointment?.location ?? null,
          appointmentOrganizer: null, appointmentParticipants: null,
          ...changes[id],
        })),
      };
    } else {
      calls.draft++;
      if (input.name === mailById.dinner.name) {
        calls.dinnerDrafts.push(input.invitation);
        output = { draft: input.invitation?.alternate ? 'Hi Jules, could we try 19:30 on Sunday?' : 'Hi Jules, I can make it at 19:00 on Sunday.' };
      } else output = { draft: fixtureDrafts[input.action] };
    }
    return Response.json({ status: 'completed', usage: { input_tokens: 300, output_tokens: 200 },
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(output) }] }] });
  };

  class MockSocket extends EventEmitter {
    constructor(url, options) {
      super();
      calls.audio++;
      assert.ok(url.endsWith(`model=${AUDIO_MODEL}`));
      assert.equal(options.headers.Authorization, 'Bearer fake-key-for-tests');
      queueMicrotask(() => this.emitMessage({ type: 'session.created' }));
    }
    emitMessage(event) {
      this.emit('message', Buffer.from(JSON.stringify(event)));
    }
    send(message, callback) {
      const event = JSON.parse(message);
      callback();
      if (event.type === 'session.update') {
        assert.equal(event.session.audio.output.format.rate, 24000);
        assert.equal(event.session.audio.input.turn_detection, null);
        queueMicrotask(() => this.emitMessage({ type: 'session.updated' }));
      } else {
        assert.equal(event.type, 'response.create');
        assert.equal(event.response.conversation, 'none');
        const text = event.response.input[0].content[0].text;
        calls.audioText.push(text);
        assert.ok(event.response.max_output_tokens <= 700);
        queueMicrotask(() => {
          this.emitMessage({ type: 'response.output_audio.delta', delta: Buffer.alloc(48_000).toString('base64') });
          this.emitMessage({ type: 'response.output_audio_transcript.done', transcript: changeSpoken?.(text) ?? text });
          this.emitMessage({ type: 'response.done', response: { status: 'completed', usage: {
            input_tokens: 140, output_tokens: 37, output_token_details: { audio_tokens: 30, text_tokens: 7 },
          } } });
        });
      }
    }
    close() {
      this.emit('close');
    }
  }
  return { provider: openAI('fake-key-for-tests', { transport, Socket: MockSocket }), calls };
}

function makeService(t, config, cap = 0.25, voiceBank = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'inboxpilot-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const { provider, calls } = makeProvider(config);
  return { service: createService(provider, openStorage(directory, cap), { voiceBank }), calls, directory };
}

test('OpenAI analysis batches, grounds dates and memoizes concurrent and repeat requests', async (t) => {
  const { service, calls } = makeService(t, { changes: {
    ambiguous: { appointmentEvidence: '2026-12-04 at noon' },
    interview: { evidence: 'made up', deadlineEvidence: 'Monday at midnight' },
  } });
  const [first, second] = await Promise.all([service.analyze(), service.analyze()]);
  assert.equal(calls.analysis, 5);
  assert.equal(calls.moderation, 5);
  assert.equal(first.flagged, 1);
  assert.ok(first.cached + second.cached > 0);
  assert.equal(first.decisions.interview.priority, 'important');
  assert.equal(first.decisions.interview.evidence, null);
  assert.equal(first.decisions.interview.deadline, null);
  assert.equal(first.decisions.interview.appointment.title, 'Northstar Studio interview');
  assert.equal(first.decisions.ambiguous.appointment, null);
  assert.equal(first.decisions.unsafe.safety, 'held');
  assert.equal(first.decisions.suspicious.safety, 'caution');
  assert.equal((await service.analyze()).cached, 30);
  assert.equal(calls.analysis, 5);
});

test('draft results are moderated and cached for each explicit action', async (t) => {
  const { service, calls } = makeService(t);
  const initial = await service.draft('gym-cancel');
  assert.match(initial.draft, /MG-48216/);
  assert.equal((await service.draft('gym-cancel')).cached, true);
  assert.equal(calls.draft, 1);
  assert.equal(calls.moderation, 2);
  assert.deepEqual(calls.moderationInputs, [
    [`${mailById.gym.subject}\n${mailById.gym.body}`], [fixtureDrafts['gym-cancel']],
  ]);
  await assert.rejects(service.draft('unknown'), { status: 400 });

  const rejected = makeService(t, { flaggedDraft: true });
  await assert.rejects(rejected.service.draft('interview-confirm'), { status: 422 });
});

test('the dinner draft endpoint generates fresh replies without creating draft cache files', async (t) => {
  const { service, calls, directory } = makeService(t);
  const server = createDemoServer({ service }).listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const endpoint = `http://127.0.0.1:${server.address().port}/draft`;
  const post = (eventReply) => fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'reply', messageId: 'dinner', eventReply }) });
  assert.equal((await post({ intent: 'alternate', alternate: { start: 'yesterday', end: 'tomorrow' } })).status, 400);
  for (let count = 0; count < 2; count++) {
    const response = await post({ intent: 'confirm' });
    assert.equal(response.status, 200);
    const reply = await response.json();
    assert.match(reply.draft, /19:00/);
    assert.equal(reply.cached, false);
  }
  const alternate = await post({ intent: 'alternate', alternate: { start: '2026-11-29T18:30:00.000Z', end: '2026-11-29T20:00:00.000Z' } });
  assert.equal(alternate.status, 200);
  assert.match((await alternate.json()).draft, /19:30/);
  assert.equal(calls.draft, 3);
  assert.equal(calls.dinnerDrafts[0].original, 'Sun 29 Nov, 19:00');
  assert.equal(calls.dinnerDrafts[2].alternate, 'Sun 29 Nov, 19:30');
  assert.deepEqual(readdirSync(directory), ['usage.json']);
});

test('Realtime warms static lines once and generates only uncached detail clips at briefing time', async (t) => {
  const { service, calls, directory } = makeService(t);
  assert.equal(calls.audio, 0);
  assert.equal((await service.warmVoice()).cached, false);
  assert.equal(calls.audio, 12);
  assert.deepEqual(new Set(calls.audioText), new Set(staticVoiceLines.map(({ text }) => text)));
  assert.equal((await service.warmVoice()).cached, true);
  const [one, two] = await Promise.all([service.brief(defaultAddress), service.brief(defaultAddress)]);
  assert.equal(calls.audio, 17);
  const details = buildBriefing(defaultAddress).lines.filter(({ kind }) => kind === 'detail');
  assert.deepEqual(new Set(calls.audioText.slice(12)), new Set(details.map(({ text }) => text)));
  assert.ok(two.cached || one.cached);
  assert.equal(one.bytes.toString('ascii', 0, 4), 'RIFF');
  assert.deepEqual(one.bytes, two.bytes);
  assert.equal(one.bytes.readUInt32LE(24), 24000);
  const restarted = createService({}, openStorage(directory, 0), { voiceBank: {} });
  assert.equal((await restarted.brief(defaultAddress)).cached, true);
  assert.equal((await service.brief('malik')).cached, true);
  assert.equal(restarted.usage().paidCalls, 17);
  assert.equal(calls.audio, 17);
});

test('a fresh cache uses the shipped Marin templates without any synthesis', async (t) => {
  const { service, calls } = makeService(t, {}, 0.25, bundledVoiceBank);
  const reusable = staticVoiceLines.filter(({ id }) => ['count', 'membership', 'deadline'].includes(id));
  assert.equal(reusable.length, 3);
  for (const line of reusable) {
    assert.ok(bundledVoiceClip(line));
    assert.equal(bundledVoiceClip({ ...line, kind: 'detail', text: `  ${line.text}  ` }), bundledVoiceClip(line));
    assert.equal(bundledVoiceClip({ ...line, text: line.text + ' Changed.' }), undefined);
  }
  assert.equal((await service.warmVoice()).cached, true);
  assert.equal(calls.audio, 0);
  assert.equal(calls.moderation, 0);
  assert.equal((await service.brief('sir')).cached, true);
  assert.equal((await service.brief('malik')).cached, true);
  assert.equal(calls.audio, 0);
  assert.equal(calls.moderation, 0);
  const indexed = bundledAudioIndex();
  assert.equal(indexed.filter((clip) => clip.category === 'briefing').length, 4);
  assert.equal(indexed.length, 16);
  assert.ok(indexed.every(({ voice, language, contentHash }) => voice === 'marin' && language === 'en' && /^[a-f0-9]{64}$/.test(contentHash)));
  const details = buildBriefing('sir').lines.filter(({ kind }) => kind === 'detail');
  assert.equal((await service.brief('sir', buildBriefing('sir'))).cached, false);
  assert.deepEqual(new Set(calls.audioText), new Set(details.map(({ text }) => text)));
  assert.equal(calls.audio, 5);
  assert.equal((await service.brief('malik', buildBriefing('malik'))).cached, true);
  assert.equal(calls.audio, 5);
});

test('a clip recorded under the prior index is reusable in another briefing context', async (t) => {
  const { service, calls, directory } = makeService(t, {}, 0.25, bundledVoiceBank);
  const line = buildBriefing('sir').lines.find(({ id }) => id === 'gym-deadline');
  const previousStaticKey = voiceLineRequests(line).find((key) => key.version === 1 && key.kind === 'static');
  await openStorage(directory, 0.25).cached(previousStaticKey, async () => Buffer.alloc(48000).toString('base64'));
  await service.brief('sir', buildBriefing('sir'));
  assert.equal(calls.audio, 4);
  assert.ok(!calls.audioText.includes(line.text));
  const upgraded = openStorage(directory, 0.25).readCached(previousStaticKey);
  assert.equal(upgraded.status, 'dynamic');
  assert.equal(upgraded.text, line.text);
});

test('Realtime withholds a changed transcript or a briefing with a moderated source', async (t) => {
  const mismatch = makeService(t, { changeSpoken: (text) => text.replace('Good morning, Sir', 'Good evening, Sir') });
  await assert.rejects(mismatch.service.warmVoice(), { status: 502 });
  const flagged = makeService(t, { flaggedSource: 'We have not received the €27.60' });
  await assert.rejects(flagged.service.brief(defaultAddress), { status: 422 });
  assert.equal(flagged.calls.audio, 0);
});

test('a zero budget makes no paid request and an uncertain failure keeps its reservation', async (t) => {
  const zero = makeService(t, {}, 0);
  await assert.rejects(zero.service.draft('gym-cancel'), { status: 429 });
  assert.equal(zero.calls.draft, 0);
  assert.equal(zero.service.usage().paidCalls, 0);
  const lost = makeService(t, { failedText: true });
  await assert.rejects(lost.service.draft('gym-cancel'), { status: 502 });
  assert.equal(lost.service.usage().paidCalls, 1);
  assert.ok(lost.service.usage().estimatedUsd > 0);
});

test('server requires the LAN code, rejects other origins and serves range audio without regeneration', async (t) => {
  const { service, calls } = makeService(t);
  const server = createDemoServer({ service, accessCode: 'fake-test-code' }).listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await once(server, 'listening');
  const root = `http://127.0.0.1:${server.address().port}`;
  const post = { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } };
  assert.equal((await fetch(`${root}/briefing`, post)).status, 401);
  assert.equal((await fetch(`${root}/connection`)).status, 401);
  assert.equal((await fetch(`${root}/briefing`, { ...post, headers: { ...post.headers, Origin: 'https://unrelated.example' } })).status, 403);
  post.headers.Authorization = 'Bearer fake-test-code';
  assert.deepEqual((await fetch(`${root}/connection`, { headers: post.headers }).then((res) => res.json())).usage, service.usage());
  assert.equal((await fetch(`${root}/voice/warm`, post)).status, 200);
  assert.equal((await fetch(`${root}/briefing`, { ...post, body: JSON.stringify({ address: 'custom' }) })).status, 400);
  const result = await fetch(`${root}/briefing`, post);
  assert.equal(result.status, 200);
  const data = await result.json();
  const second = await fetch(`${root}/briefing`, post).then((res) => res.json());
  assert.equal(second.audioPath, data.audioPath);
  assert.equal(second.cached, true);
  const clip = await fetch(root + data.audioPath, { headers: { Range: 'bytes=0-43' } });
  assert.equal(clip.status, 206);
  assert.equal(clip.headers.get('Content-Type'), 'audio/wav');
  assert.equal(Buffer.from(await clip.arrayBuffer()).toString('ascii', 0, 4), 'RIFF');
  assert.equal(calls.audio, 17);

  const withCalendar = { ...post, body: JSON.stringify({ calendar: {
    today: '2026-11-28', remaining: 0, events: [
      { title: 'Codex Community Event', start: '2026-11-28T09:30:00+01:00', proposed: false },
      { title: 'Coursework review', start: '2026-11-30T17:30:00+01:00', proposed: true },
      { title: 'Outside the window', start: '2026-12-01T09:00:00+01:00', proposed: false },
    ],
  } }) };
  const calendarResponse = await fetch(`${root}/briefing`, withCalendar);
  assert.equal(calendarResponse.status, 200);
  const calendarAudio = await calendarResponse.json();
  assert.match(calendarAudio.briefing.script, /Today: Codex Community Event\. Monday: proposed Coursework review/);
  assert.ok(calendarAudio.briefing.sourceIds.includes('gym'));
  assert.doesNotMatch(calendarAudio.briefing.script, /Outside the window/);
  const callsAfterGeneration = calls.audio;
  const cachedCalendar = await fetch(`${root}/briefing`, withCalendar).then((res) => res.json());
  assert.equal(cachedCalendar.audioPath, calendarAudio.audioPath);
  assert.equal(cachedCalendar.cached, true);
  assert.equal(calls.audio, callsAfterGeneration);

  const freshResponse = await fetch(`${root}/briefing`, { ...withCalendar, body: JSON.stringify({ ...JSON.parse(withCalendar.body), fresh: true }) });
  assert.equal(freshResponse.status, 200);
  const freshAudio = await freshResponse.json();
  assert.equal(freshAudio.cached, false);
  assert.notEqual(freshAudio.audioPath, calendarAudio.audioPath);
  assert.deepEqual(freshAudio.briefing, calendarAudio.briefing);
  assert.equal(calls.audio, callsAfterGeneration + 1);
  assert.match(calls.audioText.at(-1), /Today: Codex Community Event/);
  assert.equal((await fetch(root + calendarAudio.audioPath, { headers: { Range: 'bytes=0-43' } })).status, 206);
  assert.equal((await fetch(root + freshAudio.audioPath, { headers: { Range: 'bytes=0-43' } })).status, 206);
  assert.equal(calls.audio, callsAfterGeneration + 1);
});
