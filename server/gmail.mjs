import { createHash, randomBytes } from 'node:crypto';
import { APP_NAME } from '../src/branding.ts';
import { RequestError } from './storage.mjs';

const scope = 'https://www.googleapis.com/auth/gmail.readonly';
const oauth = 'https://oauth2.googleapis.com';
const gmailApi = 'https://gmail.googleapis.com/gmail/v1/users/me';
const inboxLimit = 50;
const spamLimit = 20;

function plainText(part) {
  if (!part || part.filename) return '';
  if (part.mimeType === 'text/plain' && part.body?.data) {
    return Buffer.from(part.body.data, 'base64url').toString('utf8').trim();
  }
  return (part.parts ?? []).map(plainText).find(Boolean) ?? '';
}

function normalizedMail(raw) {
  const headers = new Map((raw.payload?.headers ?? []).map(({ name, value }) => [name.toLowerCase(), value]));
  const received = new Date(Number(raw.internalDate)).toISOString();
  const sentDate = Date.parse(headers.get('date'));
  const from = headers.get('from') || 'Gmail sender';
  const match = /^(.*?)\s*<([^>]+)>\s*$/.exec(from);
  return {
    id: `gmail:${raw.id}`, thread: `gmail:${raw.threadId || raw.id}`, source: 'gmail',
    sent: Number.isFinite(sentDate) ? new Date(sentDate).toISOString() : received,
    received, name: (match?.[1].replace(/^"|"$/g, '') || from).slice(0, 100),
    address: (match?.[2] || from).slice(0, 200), subject: (headers.get('subject') || 'No subject').slice(0, 200),
    body: (plainText(raw.payload) || raw.snippet || 'No plain-text preview.').slice(0, 4800),
    tone: 'slate', category: headers.has('list-id') ? 'Newsletter'
      : (raw.labelIds ?? []).includes('CATEGORY_PROMOTIONS') ? 'Promotion' : 'Gmail',
  };
}

export function createGmail({ clientId, clientSecret, redirectUri, accountEmail, transport = fetch }) {
  const enabled = !!(clientId && clientSecret && redirectUri);
  const expectedAccount = accountEmail?.trim().toLowerCase();
  let pending;
  let session;
  let refreshInFlight;
  let epoch = 0;
  const messages = new Map();
  const requireConfig = () => {
    if (!enabled) throw new RequestError(503, 'Configure a Google OAuth web client on the backend to connect Gmail.');
  };
  async function google(url, init = {}) {
    const result = await transport(url, { ...init, signal: AbortSignal.timeout(15000) });
    if (!result.ok) {
      if (result.status === 401 || url === oauth + '/token' && result.status === 400) {
        throw new RequestError(401, 'Gmail authorization expired or was rejected. Connect Gmail again.');
      }
      throw new RequestError(502, 'Google could not complete the Gmail request.');
    }
    return result.json();
  }
  const tokenRequest = (body) => google(oauth + '/token', { method: 'POST',
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...body }) });

  async function authorizedSession() {
    if (!session) throw new RequestError(409, 'Connect a Gmail account first.');
    if (session.expires > Date.now() + 30_000) return session;
    if (!session.refresh) throw new RequestError(401, 'Gmail access expired. Connect Gmail again.');
    if (!refreshInFlight) {
      const previous = session;
      const request = tokenRequest({ grant_type: 'refresh_token', refresh_token: previous.refresh }).then((token) => {
        if (session !== previous) throw new RequestError(409, 'The Gmail session changed.');
        if (!token.access_token) throw new RequestError(401, 'Reconnect Gmail to continue.');
        session = { ...previous, access: token.access_token, refresh: token.refresh_token || previous.refresh,
          expires: Date.now() + Number(token.expires_in || 3600) * 1000 };
        return session;
      }).finally(() => { if (refreshInFlight === request) refreshInFlight = undefined; });
      refreshInFlight = request;
    }
    return refreshInFlight;
  }

  return {
    state: () => ({ enabled, connected: !!session, revision: epoch, emailAddress: session?.emailAddress }),
    start() {
      requireConfig();
      const state = randomBytes(24).toString('base64url');
      const verifier = randomBytes(32).toString('base64url');
      pending = { state, verifier, expires: Date.now() + 10 * 60_000 };
      const params = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code',
        scope, access_type: 'offline', prompt: 'select_account consent', state,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
      if (expectedAccount) params.set('login_hint', expectedAccount);
      return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
    },
    async connect(query) {
      requireConfig();
      if (!pending || pending.expires <= Date.now() || query.get('state') !== pending.state) {
        throw new RequestError(400, `The Gmail approval link expired. Start again from ${APP_NAME}.`);
      }
      const verifier = pending.verifier;
      pending = undefined;
      const code = query.get('code');
      if (!code || query.has('error')) throw new RequestError(400, 'Google did not grant access.');
      const revision = epoch;
      const token = await tokenRequest({ code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirectUri });
      if (!token.access_token || !String(token.scope || '').split(' ').includes(scope)) {
        throw new RequestError(403, 'Google did not grant Gmail read access.');
      }
      const profile = await google(`${gmailApi}/profile`, { headers: { Authorization: `Bearer ${token.access_token}` } });
      if (revision !== epoch) throw new RequestError(409, 'The Gmail connection changed. Start again.');
      const emailAddress = typeof profile.emailAddress === 'string' ? profile.emailAddress : undefined;
      if (expectedAccount && emailAddress?.toLowerCase() !== expectedAccount) {
        throw new RequestError(403, `Sign in as ${expectedAccount}. Return to ${APP_NAME} and start Google sign-in again.`);
      }
      session = { access: token.access_token, refresh: token.refresh_token, emailAddress,
        expires: Date.now() + Number(token.expires_in || 3600) * 1000 };
      messages.clear();
      epoch++;
    },
    async disconnect() {
      const previous = session;
      session = undefined;
      pending = undefined;
      refreshInFlight = undefined;
      messages.clear();
      epoch++;
      if (previous) {
        try { await transport(oauth + '/revoke', { method: 'POST',
          body: new URLSearchParams({ token: previous.refresh || previous.access }), signal: AbortSignal.timeout(5000) }); } catch {}
      }
    },
    list: () => [...messages.values()],
    async refresh() {
      const revision = epoch;
      try {
        const active = await authorizedSession();
        const headers = { Authorization: `Bearer ${active.access}` };
        const listIds = async (params, limit) => {
          const query = new URLSearchParams({ ...params, maxResults: String(limit) });
          const result = await google(`${gmailApi}/messages?${query}`, { headers });
          return Array.isArray(result.messages) ? result.messages.slice(0, limit).map(({ id }) => id).filter(Boolean) : [];
        };
        const [inboxIds, spamIds] = await Promise.all([
          listIds({ labelIds: 'INBOX' }, inboxLimit),
          listIds({ labelIds: 'SPAM', includeSpamTrash: 'true', q: '-in:trash' }, spamLimit),
        ]);
        const spam = new Set(spamIds);
        const ids = [...new Set([...inboxIds, ...spam])];
        const newIds = ids.filter((id) => !messages.has(`gmail:${id}`));
        const updated = new Map(messages);
        for (let i = 0; i < newIds.length; i += 4) {
          const fetched = await Promise.all(newIds.slice(i, i + 4).map(async (id) =>
            normalizedMail(await google(`${gmailApi}/messages/${encodeURIComponent(id)}?format=full`, { headers }))));
          for (const message of fetched) updated.set(message.id, message);
        }
        if (epoch !== revision) throw new RequestError(409, 'The Gmail session changed.');
        messages.clear();
        for (const id of ids) {
          const message = updated.get(`gmail:${id}`);
          if (message) messages.set(message.id, { ...message, gmailSpam: spam.has(id) });
        }
        return [...messages.values()];
      } catch (error) {
        if (error.status === 401 && epoch === revision) {
          session = undefined;
          messages.clear();
          epoch++;
        }
        throw error;
      }
    },
  };
}
