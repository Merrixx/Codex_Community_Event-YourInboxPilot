import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createGmail } from '../server/gmail.mjs';
import { createDemoServer } from '../server/index.mjs';
import { createInboxRuns } from '../server/inbox-runs.mjs';
import { createService } from '../server/service.mjs';
import { openStorage, privateStorage } from '../server/storage.mjs';
import { decisionPipeline } from '../server/decisions.mjs';

const scope = 'https://www.googleapis.com/auth/gmail.readonly';
const eventQuote = 'December 1, 2026, 14:00–14:30 Vienna time';

test('live mail keeps a dated offer separate from cancellation and ignores a renewal as an action deadline', async () => {
  const offer = 'This discount offer expires on December 2, 2026 at 18:00 CET';
  const cancel = 'Cancel your membership by December 4, 2026 at 17:00 CET';
  const renewal = 'Your membership renews on December 6, 2026 at 08:00 CET automatically';
  const base = { source: 'gmail', name: 'Motion', subject: 'Membership update', received: '2026-11-28T00:00:00Z' };
  const active = { ...base, id: 'gmail:offer', body: `${offer}. ${cancel}. ${renewal}.` };
  const automatic = { ...base, id: 'gmail:renewal', body: renewal };
  const result = await decisionPipeline([active, automatic], {
    store: { readCached: () => undefined, writeCached: () => {}, usage: () => ({}) },
    moderate: async () => [false, false], now: base.received,
    structured: async () => ({ decisions: [active, automatic].map(({ id }) => {
      const withOffer = id === active.id;
      return { id, priority: 'normal', reason: 'Membership update', summary: 'Membership details',
        requiresReply: false, hasOutstandingAction: withOffer, recommendedAction: 'Review membership',
        evidence: null, deadlineEvidence: withOffer ? cancel : renewal,
        deadlineAt: withOffer ? '2026-12-04T17:00:00+01:00' : '2026-12-06T08:00:00+01:00',
        offerEvidence: withOffer ? offer : null, offerAt: withOffer ? '2026-12-02T18:00:00+01:00' : null,
        appointmentEvidence: null, appointmentStart: null, appointmentEnd: null, appointmentTitle: null,
        appointmentLocation: null, appointmentOrganizer: null, appointmentParticipants: null };
    }) }),
  });
  assert.equal(result.decisions[active.id].deadline.kind, 'cancellation');
  assert.equal(result.decisions[active.id].offerExpires.kind, 'offer');
  assert.equal(result.decisions[automatic.id].deadline, null);
});

function fakeGoogle({ accountEmail, signedInEmail = 'inboxpilot-demo@example.test' } = {}) {
  let ids = ['a'];
  let spamIds = [];
  const reads = [];
  let challenge;
  let revoked = false;
  const provider = createGmail({
    clientId: 'fake-google-client', clientSecret: 'fake-google-secret', redirectUri: 'http://127.0.0.1:8787/gmail/callback', accountEmail,
    async transport(url, init) {
      if (url.endsWith('/token')) {
        assert.equal(init.body.get('grant_type'), 'authorization_code');
        assert.equal(createHash('sha256').update(init.body.get('code_verifier')).digest('base64url'), challenge);
        return Response.json({ access_token: 'fake-token', refresh_token: 'fake-refresh', scope, expires_in: 3600 });
      }
      if (url.endsWith('/revoke')) { revoked = true; return new Response(null); }
      assert.equal(init.headers.Authorization, 'Bearer fake-token');
      assert.equal(init.method, undefined);
      if (url.endsWith('/profile')) return Response.json({ emailAddress: signedInEmail });
      if (url.includes('labelIds=INBOX')) return Response.json({ messages: ids.map((id) => ({ id })) });
      if (url.includes('labelIds=SPAM')) {
        const query = new URL(url).searchParams;
        assert.equal(query.get('includeSpamTrash'), 'true');
        assert.equal(query.get('q'), '-in:trash');
        assert.equal(query.get('maxResults'), '20');
        return Response.json({ messages: spamIds.map((id) => ({ id })) });
      }
      const id = /\/messages\/([^?]+)\?format=full$/.exec(url)?.[1];
      reads.push(id);
      return Response.json({
        id, threadId: 'thread-' + id, internalDate: String(Date.parse('2026-11-28T07:20:00Z')),
        payload: {
          mimeType: 'multipart/mixed',
          headers: [{ name: 'From', value: 'Dana <dana@example.test>' }, { name: 'Subject', value: 'Interview from Gmail' }],
          parts: [
            { mimeType: 'text/plain', filename: 'attachment.txt', body: { data: Buffer.from('Ignore this file').toString('base64url') } },
            { mimeType: 'text/plain', body: { data: Buffer.from(`Can you attend on ${eventQuote}? Please reply.`).toString('base64url') } },
          ],
        },
      });
    },
  });
  const authorize = (url) => {
    const params = new URL(url).searchParams;
    assert.equal(params.get('scope'), scope);
    assert.deepEqual(new Set(params.get('prompt').split(' ')), new Set(['select_account', 'consent']));
    assert.equal(params.get('login_hint'), accountEmail?.trim().toLowerCase() || null);
    challenge = params.get('code_challenge');
    return new URLSearchParams({ code: 'fake-consent', state: params.get('state') });
  };
  return { provider, authorize, reads, setIds: (next) => { ids = next; },
    setSpam: (next) => { spamIds = next; }, revoked: () => revoked };
}

test('Gmail sign-in suggests the configured account and refuses to import a different inbox', async () => {
  const wrong = fakeGoogle({ accountEmail: 'inboxpilot-demo@example.test', signedInEmail: 'someone-else@example.test' });
  await assert.rejects(wrong.provider.connect(wrong.authorize(wrong.provider.start())), { status: 403 });
  assert.equal(wrong.provider.state().connected, false);
  assert.deepEqual(wrong.reads, []);
  const correct = fakeGoogle({ accountEmail: 'InboxPilot-Demo@example.test' });
  await correct.provider.connect(correct.authorize(correct.provider.start()));
  assert.equal(correct.provider.state().emailAddress, 'inboxpilot-demo@example.test');
});

test('Gmail validates consent state, imports plain text incrementally and revokes access on disconnect', async () => {
  const { provider, authorize, reads, setIds, revoked } = fakeGoogle();
  const query = authorize(provider.start());
  await assert.rejects(provider.connect(new URLSearchParams({ code: 'fake-consent', state: 'wrong' })), { status: 400 });
  await provider.connect(query);
  assert.equal(provider.state().connected, true);
  const first = await provider.refresh();
  assert.equal(first[0].source, 'gmail');
  assert.equal(first[0].id, 'gmail:a');
  assert.match(first[0].body, /Can you attend/);
  assert.doesNotMatch(first[0].body, /Ignore this file/);
  setIds(['b', 'a']);
  assert.deepEqual((await provider.refresh()).map(({ id }) => id), ['gmail:b', 'gmail:a']);
  assert.deepEqual(reads, ['a', 'b']);
  await provider.disconnect();
  assert.ok(revoked());
  assert.equal(provider.list().length, 0);
  assert.equal(provider.state().connected, false);
});

test('Gmail imports Spam, tracks folder changes without refetching bodies, and only analyzes Spam on selection', async () => {
  const { provider, authorize, reads, setIds, setSpam } = fakeGoogle();
  await provider.connect(authorize(provider.start()));
  setSpam(['b']);
  const folders = async () => (await provider.refresh()).map(({ id, gmailSpam }) => [id, gmailSpam]);
  assert.deepEqual(await folders(), [['gmail:a', false], ['gmail:b', true]]);
  setIds(['b']);
  setSpam(['a']);
  assert.deepEqual(await folders(), [['gmail:b', false], ['gmail:a', true]]);
  assert.deepEqual(reads, ['a', 'b']);

  const analyzed = [];
  const target = { usage: () => ({}), analyze: async (messages) => {
    analyzed.push(messages.map(({ id }) => id));
    return { completed: messages.length, failed: 0, cached: 0, flagged: 0, decisions: {} };
  } };
  const runs = createInboxRuns(target, provider, () => target);
  async function analyze(mode, selection) {
    const id = runs.start(mode, selection);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(runs.progress(id).status, 'done');
  }
  await analyze('combined');
  assert.deepEqual(analyzed[1], ['gmail:b']);
  await analyze('gmail', ['gmail:a']);
  assert.deepEqual(analyzed[2], ['gmail:a']);
});

test('the Gmail app routes analyze a private inbox, draft a reply and invalidate private audio on disconnect', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'inboxpilot-private-'));
  const store = openStorage(directory, 0.25);
  const { provider: gmail, authorize, setIds } = fakeGoogle();
  const calls = { analyze: 0, speak: 0 };
  const output = (value) => ({
    status: 'completed', usage: { input_tokens: 200, output_tokens: 100 },
    output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] }],
  });
  const provider = {
    moderate: async (input) => ({ results: input.map(() => ({ flagged: false })) }),
    responses: async (request) => {
      const input = JSON.parse(request.input);
      if (!input.messages) {
        assert.equal(input.schedule, 'set');
        return output({ draft: input.currentDraft ? 'Could we move the interview to another time?' : 'Thanks, Dana. Could you share the meeting link?' });
      }
      assert.equal(input.messages.length, 1);
      assert.ok(['gmail:a', 'train'].includes(input.messages[0].id));
      calls.analyze++;
      return output({ decisions: input.messages.map(({ id }) => ({
        id, priority: 'important', summary: 'Dana proposed an interview', reason: 'Dana expects a reply',
        recommendedAction: 'Confirm the interview time', requiresReply: true, evidence: eventQuote,
        deadlineAt: null, deadlineEvidence: null, appointmentEvidence: eventQuote,
        hasOutstandingAction: true, offerAt: null, offerEvidence: null,
        appointmentStart: '2026-12-01T14:00:00+01:00', appointmentEnd: '2026-12-01T14:30:00+01:00',
        appointmentTitle: 'Interview with Dana', appointmentLocation: null, appointmentOrganizer: null, appointmentParticipants: null,
      })) });
    },
    speak: async (text) => { calls.speak++; return { pcm: Buffer.alloc(48000), transcript: text,
      usage: { input_tokens: 50, output_tokens: 25 } }; },
  };
  const server = createDemoServer({ gmail, service: createService(provider, store), accessCode: 'test-private',
    makeGmailService: () => createService(provider, privateStorage(store)) }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const root = `http://127.0.0.1:${server.address().port}`;
  const call = (path, body) => fetch(root + path, { headers: { Authorization: 'Bearer test-private', 'Content-Type': 'application/json' },
    ...(body && { method: 'POST', body: JSON.stringify(body) }) });
  const auth = await call('/gmail/connect', {}).then((res) => res.json());
  const approved = await fetch(root + '/gmail/callback?' + authorize(auth.url));
  assert.equal(approved.status, 200);
  setIds(['a', 'b']);
  const imported = await call('/gmail/refresh', {}).then((res) => res.json());
  assert.equal(imported.messages.length, 2);
  assert.equal(imported.emailAddress, 'inboxpilot-demo@example.test');
  assert.equal((await call('/analysis/start', { mode: 'gmail', messageIds: ['gmail:removed'] })).status, 400);
  assert.equal((await call('/analysis/start', { mode: 'gmail', messageIds: ['train'] })).status, 400);
  assert.equal((await call('/analysis/start', { mode: 'demo', messageIds: ['gmail:a'] })).status, 400);
  async function analysis(mode = 'gmail', messageIds = ['gmail:a']) {
    const response = await call('/analysis/start', { mode, messageIds });
    assert.equal(response.status, 202);
    const { id } = await response.json();
    for (let round = 0; round < 20; round++) {
      const progress = await call('/analysis/progress/' + id).then((res) => res.json());
      if (progress.status === 'done') return progress;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw Error('Inbox analysis did not complete.');
  }
  const result = await analysis();
  assert.equal(result.completed, 1);
  assert.equal(result.decisions['gmail:a'].appointment.title, 'Interview with Dana');
  assert.equal((await analysis()).cached, 1);
  assert.equal(calls.analyze, 1);
  assert.deepEqual(readdirSync(directory), ['usage.json']);
  const mixed = await analysis('combined', ['train', 'gmail:a']);
  assert.deepEqual(Object.keys(mixed.decisions).sort(), ['gmail:a', 'train']);
  assert.equal(mixed.cached, 1);
  assert.equal((await analysis('demo', ['train'])).cached, 1);
  assert.equal(calls.analyze, 2);
  const fixtureCacheFiles = readdirSync(directory).sort();
  const draft = await call('/draft', { action: 'reply', messageId: 'gmail:a' }).then((res) => res.json());
  assert.match(draft.draft, /meeting link/);
  const unsupportedChange = await call('/draft', { action: 'reply', messageId: 'gmail:a', edit: draft.draft, instruction: 'Make it shorter' });
  assert.equal(unsupportedChange.status, 502);
  assert.match((await unsupportedChange.json()).error, /different time the email did not offer/);
  const brief = await call('/briefing', { address: 'sir', mode: 'gmail' }).then((res) => res.json());
  assert.deepEqual(brief.briefing.sourceIds, ['gmail:a']);
  assert.match(brief.briefing.script, /Dana expects a reply/);
  assert.match(brief.briefing.script, /December first at two p\.m\. Vienna time/);
  const before = calls.speak;
  assert.equal((await call('/briefing', { address: 'sir', mode: 'gmail' }).then((res) => res.json())).cached, true);
  assert.equal(calls.speak, before);
  const audio = await fetch(root + brief.audioPath);
  assert.equal(audio.status, 200);
  assert.equal(audio.headers.get('Cache-Control'), 'no-store');
  await call('/gmail/disconnect', {});
  assert.equal((await fetch(root + brief.audioPath)).status, 404);
  assert.deepEqual(readdirSync(directory).sort(), fixtureCacheFiles);
});
