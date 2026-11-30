import { randomBytes } from 'node:crypto';
import { getFixtureDecisions } from '../src/domain.ts';
import { inbox, mailById } from '../src/fixtures.ts';
import { RequestError } from './storage.mjs';

export const isInboxMode = (value) => ['demo', 'gmail', 'combined'].includes(value);

export function createInboxRuns(service, gmail, makeGmailService) {
  const jobs = new Map();
  const fixture = getFixtureDecisions();
  let demoDecisions = {};
  let workspace;
  let active;

  function gmailWorkspace() {
    const { connected, revision } = gmail.state();
    if (!connected) throw new RequestError(409, 'Connect Gmail in Settings first.');
    if (workspace?.revision !== revision) {
      workspace = { revision, service: makeGmailService?.(), decisions: {} };
    }
    return workspace;
  }

  function getInbox(mode) {
    if (mode === 'demo') return { messages: inbox, decisions: { ...fixture, ...demoDecisions } };
    const account = gmailWorkspace();
    return {
      messages: [...(mode === 'combined' ? inbox : []), ...gmail.list()],
      decisions: { ...(mode === 'combined' ? { ...fixture, ...demoDecisions } : {}), ...account.decisions },
      account,
    };
  }

  return {
    getInbox,
    clearGmail() {
      workspace = undefined;
      for (const [id, job] of jobs) if (job.revision !== undefined) jobs.delete(id);
    },
    findMessage(id) {
      if (typeof id !== 'string' || id.length > 100) throw new RequestError(400, 'Choose a valid message.');
      if (Object.hasOwn(mailById, id)) return { message: mailById[id], target: service, decision: demoDecisions[id] || fixture[id] };
      const account = gmailWorkspace();
      const message = gmail.list().find((item) => item.id === id);
      if (!message) throw new RequestError(404, 'This email is outside the current inbox.');
      return { message, target: account.service, decision: account.decisions[id], revision: account.revision };
    },
    start(mode, messageIds) {
      if (!service) throw new RequestError(503, 'Configure OpenAI on the backend to analyze mail.');
      const selection = messageIds ? JSON.stringify([...messageIds].sort()) : undefined;
      if (active) {
        if (active.mode === mode && active.selection === selection
          && (mode === 'demo' || active.revision === gmail.state().revision)) return active.id;
        throw new RequestError(409, 'Inbox analysis is already running.');
      }
      const { messages: roster, account } = getInbox(mode);
      const requested = messageIds && new Set(messageIds);
      const messages = requested ? roster.filter(({ id }) => requested.has(id)) : roster.filter((message) => !message.gmailSpam);
      if (requested && requested.size !== messages.length) throw new RequestError(400, 'Some selected messages are outside the current inbox. Refresh and try again.');
      const id = randomBytes(16).toString('hex');
      const job = { id, mode, selection, revision: account?.revision, updated: Date.now(),
        state: { status: 'running', total: messages.length, completed: 0, cached: 0, failed: 0, decisions: {} } };
      for (const [key, value] of jobs) if (Date.now() - value.updated > 15 * 60_000) jobs.delete(key);
      if (jobs.size >= 24) jobs.delete(jobs.keys().next().value);
      jobs.set(id, job);
      active = job;
      void (async () => {
        const parts = [{ source: 'demo', target: service }, { source: 'gmail', target: account?.service }];
        let finished = 0;
        let cached = 0;
        let failed = 0;
        let flagged = 0;
        const decisions = {};
        try {
          for (const { source, target } of parts) {
            const batch = messages.filter((message) => message.source === source);
            if (!batch.length) continue;
            const report = (progress) => {
              if (job.revision !== undefined && gmail.state().revision !== job.revision) return;
              if (source === 'demo') demoDecisions = { ...demoDecisions, ...progress.decisions };
              else account.decisions = { ...account.decisions, ...progress.decisions };
              job.updated = Date.now();
              job.state = { ...progress, status: 'running', total: messages.length,
                completed: finished + progress.completed, cached: cached + progress.cached, failed: failed + progress.failed,
                decisions: { ...decisions, ...progress.decisions } };
            };
            if (job.revision !== undefined && gmail.state().revision !== job.revision) break;
            const result = await target.analyze(batch, { partial: true, onProgress: report });
            if (job.revision !== undefined && gmail.state().revision !== job.revision) break;
            Object.assign(decisions, result.decisions);
            finished += result.completed;
            cached += result.cached;
            failed += result.failed;
            flagged += result.flagged;
          }
        } catch {
          failed += messages.length - finished;
        } finally {
          job.state = { status: 'done', total: messages.length, completed: messages.length, cached, failed, flagged,
            decisions, usage: service.usage() };
          job.updated = Date.now();
          if (active === job) active = undefined;
        }
      })();
      return id;
    },
    progress(id) {
      const job = jobs.get(id);
      if (!job || (job.revision !== undefined && job.revision !== gmail.state().revision)) {
        throw new RequestError(404, 'This analysis session has expired.');
      }
      return job.state;
    },
  };
}
