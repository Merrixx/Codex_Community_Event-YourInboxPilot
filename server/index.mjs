import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { APP_NAME } from '../src/branding.ts';
import { addCalendarBriefing, buildPersonalBriefing, defaultAddress, isAddress, MAX_SPOKEN_EVENTS } from '../src/voice.ts';
import { mailById } from '../src/fixtures.ts';
import { openAI } from './providers.mjs';
import { createService } from './service.mjs';
import { openStorage, privateStorage, RequestError, keyFor } from './storage.mjs';
import { createGmail } from './gmail.mjs';
import { createInboxRuns, isInboxMode } from './inbox-runs.mjs';

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

function validCalendarBriefing(agenda) {
  if (!agenda || typeof agenda.today !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(agenda.today)
    || !Array.isArray(agenda.events) || agenda.events.length > MAX_SPOKEN_EVENTS
    || !Number.isInteger(agenda.remaining) || agenda.remaining < 0 || agenda.remaining > 100) return false;
  const startOfDay = new Date(`${agenda.today}T00:00:00Z`);
  return Number.isFinite(+startOfDay) && startOfDay.toISOString().startsWith(`${agenda.today}T`)
    && agenda.events.every((event) => event && typeof event.title === 'string' && event.title.trim() && event.title.length <= 100
      && typeof event.start === 'string' && event.start.length <= 35 && Number.isFinite(Date.parse(event.start))
      && /(?:Z|[+-]\d{2}:\d{2})$/.test(event.start) && typeof event.proposed === 'boolean');
}

function validEventReply(reply) {
  if (!reply || !['confirm', 'decline', 'alternate'].includes(reply.intent)
    || Object.keys(reply).some((key) => key !== 'intent' && key !== 'alternate')) return false;
  if (reply.alternate === undefined) return true;
  if (reply.intent !== 'alternate' || !reply.alternate || Object.keys(reply.alternate).length !== 2) return false;
  const { start, end } = reply.alternate;
  return [start, end].every((time) => typeof time === 'string' && time.length === 24
    && Number.isFinite(Date.parse(time)) && new Date(time).toISOString() === time) && start < end;
}

async function readObject(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] ?? '')) {
    throw new RequestError(415, 'Send application/json.');
  }
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 4096) throw new RequestError(413, 'Request body is too large.');
  }
  let value;
  try {
    value = JSON.parse(body);
  } catch {
    throw new RequestError(400, 'Invalid JSON request.');
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new RequestError(400, 'Expected a JSON object.');
  }
  return value;
}

function sendAudio(request, response, clip) {
  const { bytes, revision } = clip;
  const headers = {
    'Content-Type': 'audio/wav', 'Cache-Control': revision === undefined ? 'private, max-age=300' : 'no-store',
    'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff',
  };
  const range = request.headers.range;
  if (!range) {
    response.writeHead(200, { ...headers, 'Content-Length': bytes.length });
    response.end(request.method === 'HEAD' ? undefined : bytes);
    return;
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  const start = match?.[1] ? Number(match[1]) : match?.[2] ? Math.max(0, bytes.length - Number(match[2])) : NaN;
  const end = match?.[1] && match[2] ? Math.min(bytes.length - 1, Number(match[2])) : bytes.length - 1;
  if (!Number.isSafeInteger(start) || end < start || start >= bytes.length) {
    response.writeHead(416, { ...headers, 'Content-Range': `bytes */${bytes.length}` });
    response.end();
    return;
  }
  response.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${bytes.length}`, 'Content-Length': end - start + 1 });
  response.end(request.method === 'HEAD' ? undefined : bytes.subarray(start, end + 1));
}

const localOrigin = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/;

export function createDemoServer({ service, gmail = createGmail({}), makeGmailService, accessCode = '', webOrigin = '' } = {}) {
  const required = accessCode ? Buffer.from(`Bearer ${accessCode}`) : null;
  const clips = new Map();
  const runs = createInboxRuns(service, gmail, makeGmailService);
  const clearGmail = () => {
    runs.clearGmail();
    for (const [key, clip] of clips) if (clip.revision !== undefined) clips.delete(key);
  };
  return createServer(async (request, response) => {
    try {
      const origin = request.headers.origin;
      if (origin && !localOrigin.test(origin) && origin !== webOrigin) {
        throw new RequestError(403, 'This web origin is not allowed.');
      }
      if (origin) {
        response.setHeader('Access-Control-Allow-Origin', origin);
        response.setHeader('Vary', 'Origin');
        response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Range');
        response.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS');
      }
      if (request.method === 'OPTIONS') {
        response.writeHead(204);
        response.end();
        return;
      }
      const url = new URL(request.url, 'http://localhost');
      const path = url.pathname;
      if (request.method === 'GET' && path === '/health') {
        sendJson(response, 200, { configured: !!service, gmailConfigured: gmail.state().enabled });
        return;
      }
      if (request.method === 'GET' && path === '/gmail/callback') {
        await gmail.connect(url.searchParams);
        clearGmail();
        response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(`Gmail is connected. Return to the ${APP_NAME} tab to see your inbox.`);
        return;
      }
      if (['GET', 'HEAD'].includes(request.method) && path.startsWith('/audio/')) {
        const clip = [...clips.values()].find((item) => path === item.path);
        if (!clip || Date.now() >= clip.expires || (clip.revision !== undefined && clip.revision !== gmail.state().revision)) {
          throw new RequestError(404, 'Audio link expired.');
        }
        sendAudio(request, response, clip);
        return;
      }
      if (required) {
        const supplied = Buffer.from(request.headers.authorization ?? '');
        if (supplied.length !== required.length || !timingSafeEqual(required, supplied)) {
          throw new RequestError(401, 'Enter the server access code in Settings.');
        }
      }
      if (request.method === 'GET' && path === '/connection') {
        sendJson(response, 200, { configured: !!service, usage: service?.usage() });
        return;
      }
      if (request.method === 'GET' && path === '/gmail/state') {
        sendJson(response, 200, gmail.state());
        return;
      }
      if (request.method === 'GET' && /^\/analysis\/progress\/[a-f0-9]{32}$/.test(path)) {
        sendJson(response, 200, runs.progress(path.split('/').at(-1)));
        return;
      }
      if (request.method !== 'POST' || !['/analysis', '/analysis/start', '/draft', '/briefing', '/voice/warm',
        '/gmail/connect', '/gmail/refresh', '/gmail/disconnect'].includes(path)) {
        throw new RequestError(404, 'Unknown demo operation.');
      }
      const body = await readObject(request);
      if (path.startsWith('/gmail/')) {
        if (Object.keys(body).length) throw new RequestError(400, 'Invalid Gmail request.');
        if (path === '/gmail/connect') {
          sendJson(response, 200, { url: gmail.start() });
        } else if (path === '/gmail/disconnect') {
          await gmail.disconnect();
          clearGmail();
          sendJson(response, 200, gmail.state());
        } else {
          const revision = gmail.state().revision;
          try {
            sendJson(response, 200, { messages: await gmail.refresh(), ...gmail.state() });
          } finally {
            if (revision !== gmail.state().revision) clearGmail();
          }
        }
        return;
      }
      if (!service) throw new RequestError(503, 'The server has no OpenAI credential configured.');
      if (path === '/analysis/start') {
        const { mode, messageIds } = body;
        if (!isInboxMode(mode) || Object.keys(body).some((key) => !['mode', 'messageIds'].includes(key))) {
          throw new RequestError(400, 'Choose an inbox mode.');
        }
        if (messageIds !== undefined && (!Array.isArray(messageIds) || !messageIds.length || messageIds.length > 50
          || messageIds.some((id) => typeof id !== 'string' || !(Object.hasOwn(mailById, id) || /^gmail:[\w-]{1,90}$/.test(id)))
          || new Set(messageIds).size !== messageIds.length)) throw new RequestError(400, 'Select up to 50 distinct messages from the current inbox.');
        sendJson(response, 202, { id: runs.start(mode, messageIds) });
      } else if (path === '/draft') {
        if (typeof body.action !== 'string' || Object.keys(body).some((key) => !['action', 'messageId', 'edit', 'instruction', 'eventReply'].includes(key))) {
          throw new RequestError(400, 'Choose an available draft action.');
        }
        const refinement = body.edit !== undefined || body.instruction !== undefined;
        if (refinement && (typeof body.edit !== 'string' || !body.edit.trim() || body.edit.length > 2000
          || !['Make it shorter', 'Use a warmer tone', 'Make it more formal'].includes(body.instruction))) {
          throw new RequestError(400, 'Choose a supported improvement and an editable draft.');
        }
        if (body.eventReply !== undefined && (body.messageId !== 'dinner' || refinement || !validEventReply(body.eventReply))) {
          throw new RequestError(400, 'Choose a valid dinner reply and time.');
        }
        if (body.messageId !== undefined) {
          const { message, target, decision, revision } = runs.findMessage(body.messageId);
          if (body.action !== 'reply') throw new RequestError(400, 'Choose a reply action for this email.');
          if (!decision?.requiresReply || !['urgent', 'important'].includes(decision.priority) || decision.safety !== 'clear') {
            throw new RequestError(422, 'This email is outside the safe reply queue.');
          }
          const result = await target.draft('reply', { message, appointment: decision.appointment,
            edit: body.edit, instruction: body.instruction, eventReply: body.eventReply });
          if (revision !== undefined && revision !== gmail.state().revision) throw new RequestError(409, 'The Gmail session changed.');
          sendJson(response, 200, result);
        } else {
          sendJson(response, 200, await service.draft(body.action, { edit: body.edit, instruction: body.instruction }));
        }
      } else if (path === '/briefing') {
        const address = body.address ?? defaultAddress;
        const mode = body.mode ?? 'demo';
        const handled = body.handled ?? [];
        const personalized = body.personalized ?? mode !== 'demo';
        const agenda = body.calendar;
        const { fresh = false } = body;
        if (!isAddress(address) || !isInboxMode(mode) || typeof personalized !== 'boolean' || (mode !== 'demo' && !personalized)
          || typeof fresh !== 'boolean'
          || !Array.isArray(handled) || handled.length > 100
          || handled.some((id) => typeof id !== 'string' || id.length > 100)
          || (agenda !== undefined && !validCalendarBriefing(agenda))
          || Object.keys(body).some((key) => !['address', 'mode', 'handled', 'personalized', 'calendar', 'fresh'].includes(key))) {
          throw new RequestError(400, 'Check the briefing settings and calendar entries.');
        }
        const active = personalized || agenda ? runs.getInbox(mode) : null;
        const revision = active?.account?.revision;
        const base = active && buildPersonalBriefing(address, active.messages, active.decisions, handled, agenda?.today);
        const plan = agenda ? addCalendarBriefing(address, base, agenda) : base;
        const sources = active?.messages;
        const clipKey = fresh ? randomBytes(24).toString('hex') : keyFor({ address, mode, revision, script: plan?.script,
          source: sources?.filter(({ id }) => plan?.sourceIds.includes(id)) });
        let clip = clips.get(clipKey);
        let cached = true;
        if (!clip || Date.now() + 60_000 >= clip.expires) {
          const result = await (active?.account?.service ?? service).brief(address, plan, sources, { fresh });
          if (revision !== undefined && revision !== gmail.state().revision) throw new RequestError(409, 'The Gmail session changed.');
          for (const [id, old] of clips) if (Date.now() >= old.expires) clips.delete(id);
          if (clips.size >= 20) clips.delete(clips.keys().next().value);
          cached = result.cached;
          clip = { bytes: result.bytes, revision, path: `/audio/${randomBytes(24).toString('hex')}.wav`, expires: Date.now() + 4 * 60 * 60 * 1000,
            briefing: plan ? { script: plan.script, sourceIds: plan.sourceIds } : undefined };
          clips.set(clipKey, clip);
        }
        sendJson(response, 200, { audioPath: clip.path, cached, usage: service.usage(), briefing: clip.briefing });
      } else {
        if (Object.keys(body).length) throw new RequestError(400, 'This operation uses the fixed demo inbox.');
        sendJson(response, 200, path === '/analysis' ? await service.analyze() : await service.warmVoice());
      }
    } catch (error) {
      if (response.destroyed) return;
      const recognized = error instanceof RequestError;
      if (!recognized) console.error(`${APP_NAME} demo operation failed.`);
      sendJson(response, recognized ? error.status : 500, {
        error: recognized ? error.message : 'The demo server could not complete the request.',
      });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const key = process.env.OPENAI_API_KEY?.trim();
  const port = Number(process.env.INBOXPILOT_PORT || '8787');
  const host = process.env.INBOXPILOT_HOST || '127.0.0.1';
  const accessCode = process.env.INBOXPILOT_ACCESS_CODE || '';
  const cap = Number(process.env.AI_BUDGET_USD || '0.25');
  if (!Number.isFinite(cap) || cap < 0 || cap > 100) throw Error('AI_BUDGET_USD must be a number from 0 to 100.');
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw Error('INBOXPILOT_PORT is invalid.');
  if (!['127.0.0.1', '::1', 'localhost'].includes(host) && accessCode.length < 12) {
    throw Error('LAN mode requires INBOXPILOT_ACCESS_CODE with at least 12 characters.');
  }
  const store = key ? openStorage(resolve('.inboxpilot'), cap) : undefined;
  const provider = key ? openAI(key) : undefined;
  const service = provider ? createService(provider, store) : undefined;
  const gmail = createGmail({ clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    accountEmail: process.env.GOOGLE_ACCOUNT_EMAIL,
    redirectUri: process.env.GOOGLE_REDIRECT_URI || `http://127.0.0.1:${port}/gmail/callback` });
  const makeGmailService = provider ? () => createService(provider, privateStorage(store)) : undefined;
  createDemoServer({ service, gmail, makeGmailService, accessCode, webOrigin: process.env.INBOXPILOT_WEB_ORIGIN }).listen(port, host, () => {
    console.log(`${APP_NAME} demo server on ${host}:${port}. OpenAI ${service ? 'configured' : 'credential missing'}.`);
  });
}
