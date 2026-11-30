import { useEffect, useRef, useState, type ComponentRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Linking, Platform, StatusBar, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { APP_NAME } from './branding';
import { CalendarScreen } from './Calendar';
import { Header, Navigation, PriorityGuide, Today, type Tab } from './Dashboard';
import { InboxScreen } from './Inbox';
import { DemoClock, useInboxNow } from './DemoClock';
import {
  addCalendarEntry, allCalendarEntries, calendarOverview, draftMailId, evaluate, getFixtureDecisions, localDay, pendingDecision, resolutionFor,
  type AnalysisProgress, type CalendarEdit, type CalendarEntry, type Decisions, type EventReply, type InboxFilter, type InboxMode, type ResolutionOverrides, type RenewalChoice,
} from './domain';
import { fixtureDrafts, fixtureReplyDrafts, inbox, type DraftAction, type Mail } from './fixtures';
import { schedulePolicy, suggestsNewTime } from './scheduling';
import { briefingEvents, buildBriefing, buildPersonalBriefing, calendarBriefing, defaultAddress, isAddress, type Address } from './voice';
import {
  BriefingSheet, EventPreview, MessageDetail, SettingsSheet,
  type Connection, type DraftFeedback, type DraftImprovement, type SavedDraft, type Usage,
} from './Sheets';
import { Button, colors, s, Sheet } from './ui';

type Page = { type: 'mail'; id: string } | { type: 'event'; id: string; fromMail?: boolean }
  | { type: 'briefing'; sample?: boolean } | { type: 'settings' | 'guide' };
type DemoState = {
  added: CalendarEntry[]; handled: string[];
  drafts: Partial<Record<string, SavedDraft>>;
  interviewAction: 'interview-confirm' | 'interview-reschedule';
  renewal?: RenewalChoice;
  address?: Address;
  resolution?: ResolutionOverrides;
  dismissed?: string[];
  spam?: string[];
};
const emptyState: DemoState = { added: [], handled: [], drafts: {}, interviewAction: 'interview-confirm' };
const fixtureDecisions = getFixtureDecisions();
const storageKey = 'inboxpilot.demo.v1';
const serverUrlKey = 'inboxpilot.server-url.v1';
const demoAudio: Record<Address, number> = {
  sir: require('../assets/briefing-sir.wav'),
  maam: require('../assets/briefing-maam.wav'),
  malik: require('../assets/briefing-malik.wav'),
  none: require('../assets/briefing-none.wav'),
};
type GmailState = { enabled: boolean; connected: boolean; revision: number; emailAddress?: string };
type Progress = AnalysisProgress & { flagged?: number; usage?: Usage };
type BriefingTranscript = Pick<ReturnType<typeof buildBriefing>, 'script' | 'sourceIds'>;

function gmailCount(count: number) {
  return `${count} Gmail ${count === 1 ? 'message' : 'messages'}`;
}

class DemoRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(connection: Connection, route: string, body?: object, timeout = 125_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(`${connection.url}${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(connection.code && { Authorization: `Bearer ${connection.code}` }) },
      body: body && JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await response.json();
    if (!response.ok) throw new DemoRequestError(data.error || 'The demo server could not complete the request.', response.status);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function validateConnection(value: Connection) {
  const raw = value.url.trim();
  if (!raw) return { url: '', code: '' };
  let url: URL;
  try { url = new URL(raw); } catch { throw Error('Enter a server URL such as http://127.0.0.1:8787.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw Error('Use a server URL with a host and optional port, without a path or credentials.');
  }
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]', '10.0.2.2'].includes(url.hostname)) {
    throw Error('Use HTTPS for remote servers. Android can use HTTP over USB forwarding to 127.0.0.1.');
  }
  return { url: url.origin, code: value.code.trim() };
}

function savedServerUrl() {
  try { return Platform.OS === 'web' && typeof window !== 'undefined' ? window.localStorage.getItem(serverUrlKey) : null; }
  catch { return null; }
}

function initialConnection(): Connection {
  const saved = savedServerUrl();
  if (saved !== null) {
    try { return validateConnection({ url: saved, code: '' }); } catch {}
  }
  return { url: process.env.EXPO_PUBLIC_INBOXPILOT_API || '', code: '' };
}

function suggestedServerUrl() {
  return Platform.OS === 'web' && typeof window !== 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
    && savedServerUrl() === null ? 'http://127.0.0.1:8787' : '';
}

function YourInboxPilot() {
  const { width } = useWindowDimensions();
  const wide = width >= 820;
  const [tab, setTab] = useState<Tab>('Today');
  const [calendarFocus, setCalendarFocus] = useState<string>();
  const [calendarVisit, setCalendarVisit] = useState(0);
  const [filters, setFilters] = useState<InboxFilter[]>([]);
  const [page, setPage] = useState<Page | null>(null);
  const [demo, setDemo] = useState<DemoState>(emptyState);
  const [hydrated, setHydrated] = useState(false);
  const [liveDecisions, setLiveDecisions] = useState<Decisions | null>(null);
  const [liveAudio, setLiveAudio] = useState<string>();
  const [audioBriefing, setAudioBriefing] = useState<{ transcript: BriefingTranscript; key: string }>();
  const [connection, setConnection] = useState(initialConnection);
  const [lastTest, setLastTest] = useState<{ settings: Connection; text: string; usage?: Usage }>();
  const [usage, setUsage] = useState<Usage>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [draftFeedback, setDraftFeedback] = useState<Partial<Record<string, DraftFeedback>>>({});
  const dinnerDraftVisit = useRef(0);
  const [mode, setMode] = useState<InboxMode>('demo');
  const [gmail, setGmail] = useState<GmailState>();
  const [gmailApproval, setGmailApproval] = useState<{ url: string; started?: number }>();
  const [gmailMessages, setGmailMessages] = useState<Mail[]>([]);
  const [gmailSpam, setGmailSpam] = useState<string[]>([]);
  const [selectedMessages, setSelectedMessages] = useState<string[]>([]);
  const [watchGmail, setWatchGmail] = useState(false);
  const [showGmailAddress, setShowGmailAddress] = useState(false);
  const [sessionDrafts, setSessionDrafts] = useState<Partial<Record<string, SavedDraft>>>({});
  const [gmailEvents, setGmailEvents] = useState<CalendarEntry[]>([]);
  const [gmailResolution, setGmailResolution] = useState<ResolutionOverrides>({});
  const [gmailDismissed, setGmailDismissed] = useState<string[]>([]);
  const [job, setJob] = useState<string>();
  const [progress, setProgress] = useState<Progress>();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const address = isAddress(demo.address) ? demo.address : defaultAddress;
  const demoNow = useInboxNow();
  const liveNow = useInboxNow('gmail');
  const spam = new Set([...(demo.spam ?? []), ...gmailSpam]);
  const messages = [...(mode !== 'gmail' ? inbox : []), ...(mode !== 'demo' ? gmailMessages : [])]
    .map((mail) => spam.has(mail.id) ? { ...mail, localSpam: true } : mail);
  const dismissed = [...(demo.dismissed ?? []), ...gmailDismissed];
  const exactDecisions = { ...fixtureDecisions, ...liveDecisions };
  const demoHasLiveDecisions = inbox.some(({ id }) => liveDecisions?.[id]);
  const decisions = Object.fromEntries(messages.map(({ id }) => [id, exactDecisions[id] || pendingDecision()]));
  const resolutions = Object.fromEntries(messages.map((message) => {
    const { id, source } = message;
    const override = source === 'gmail' ? gmailResolution[id] : demo.resolution?.[id] ?? (demo.handled.includes(id) ? 'resolved' : undefined);
    return [id, resolutionFor(message, decisions[id], source === 'demo' ? demoNow : liveNow, override)];
  }));
  const handled = messages.filter(({ id }) => resolutions[id] !== 'open').map(({ id }) => id);
  const entries = allCalendarEntries([...(mode !== 'gmail' ? demo.added : []), ...(mode !== 'demo' ? gmailEvents : [])], mode !== 'gmail');
  const { proposals, overlaps, dismissedProposals } = calendarOverview(entries, decisions, messages, dismissed);
  const briefingDay = localDay(new Date(mode === 'demo' ? demoNow : liveNow).toISOString());
  const agendaEvents = briefingEvents([...entries, ...proposals].filter(({ id }) => (decisions[id]?.safety ?? 'clear') === 'clear'), briefingDay);
  const agenda = calendarBriefing(agendaEvents, briefingDay);
  const emailBriefing = buildPersonalBriefing(address, messages, exactDecisions, handled, briefingDay);
  const briefingKey = JSON.stringify({ agenda, emailScript: emailBriefing.script });
  const readyAudio = audioBriefing?.key === briefingKey ? liveAudio : undefined;
  const sample = buildBriefing(address);
  const showSample = mode === 'demo' && !readyAudio && page?.type === 'briefing' && !!page.sample;
  const sampleAllowed = mode === 'demo' && sample.sourceIds.every((id) => decisions[id]?.safety === 'clear');
  const currentBriefing = showSample ? sample : emailBriefing;
  const briefing = { ...currentBriefing, ...(readyAudio && audioBriefing?.transcript) };
  const audio = useAudioPlayer(readyAudio ? { uri: readyAudio } : sampleAllowed ? demoAudio[address] : null);
  const playback = useAudioPlayerStatus(audio);
  const score = evaluate(exactDecisions);
  const blocked = briefing.sourceIds.some((id) => decisions[id]?.safety !== 'clear');

  useEffect(() => {
    if (typeof document !== 'undefined') document.title = APP_NAME;
    let mounted = true;
    AsyncStorage.getItem(storageKey).then((json) => {
      if (mounted && json) setDemo(JSON.parse(json));
    }).catch(() => {}).finally(() => { if (mounted) setHydrated(true); });
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const { dinner: _previousDinnerDraft, ...drafts } = demo.drafts;
    AsyncStorage.setItem(storageKey, JSON.stringify({ ...demo, drafts })).catch(() => {});
  }, [demo, hydrated]);

  useEffect(() => {
    if (!job) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await request<Progress>(connection, `/analysis/progress/${job}`);
        if (stopped) return;
        setProgress(result);
        setLiveDecisions((previous) => ({ ...previous, ...result.decisions }));
        if (result.usage) setUsage(result.usage);
        if (result.status === 'running') timer = setTimeout(poll, 450);
        else {
          setJob(undefined);
          setNotice(result.failed ? `${result.failed} emails couldn't be analyzed. Run analysis again to retry them.`
            : result.total > 0 && result.cached === result.total ? 'Loaded cached OpenAI decisions.' : 'OpenAI analysis complete.');
        }
      } catch {
        if (!stopped) { setJob(undefined); setProgress(undefined); setNotice('Analysis progress is unavailable. Run analysis again to resume.'); }
      }
    }
    void poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [connection, job]);

  useEffect(() => {
    if (!gmailApproval?.started) return;
    const expires = gmailApproval.started + 3 * 60_000;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function checkApproval() {
      if (Date.now() >= expires) {
        setGmailApproval(undefined);
        setNotice('Google sign-in is still pending. Select Check Gmail or start a new sign-in.');
        return;
      }
      try {
        const state = await request<GmailState>(connection, '/gmail/state', undefined, 5000);
        if (stopped) return;
        if (state.connected) {
          try {
            await loadGmail();
            if (stopped) return;
            setGmailApproval(undefined);
            setMode('gmail');
            selectTab('Inbox');
            setPage(null);
          } catch (error) {
            if (!stopped) {
              setGmailApproval(undefined);
              setNotice(error instanceof Error ? error.message : 'Gmail could not load. Select Check Gmail to retry.');
            }
          }
          return;
        }
      } catch {
        // Retry transient status failures while Google consent is pending.
      }
      if (!stopped) timer = setTimeout(checkApproval, 1500);
    }
    timer = setTimeout(checkApproval, 700);
    return () => { stopped = true; clearTimeout(timer); };
  }, [connection, gmailApproval]);

  useEffect(() => {
    if (!watchGmail || mode === 'demo' || tab !== 'Inbox' || !gmail?.connected || busy || job || page) return;
    const timer = setTimeout(() => void run(async () => {
      await loadGmail();
    }, (error) => {
      setWatchGmail(false);
      setNotice(error instanceof Error ? error.message : 'Live arrivals paused. Refresh Gmail to retry.');
    }, false), 8000);
    return () => clearTimeout(timer);
  }, [watchGmail, mode, tab, gmail, busy, job, page, connection]);

  function selectTab(value: Tab, nextFilter?: InboxFilter) {
    if (value === 'Calendar') {
      setCalendarFocus(undefined);
      setCalendarVisit((previous) => previous + 1);
    }
    setTab(value);
    setFilters(nextFilter ? [nextFilter] : []);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function openCalendar(day?: string) {
    selectTab('Calendar');
    setCalendarFocus(day);
  }

  function open(next: Page | null) {
    if (next?.type !== 'briefing') audio.pause();
    if (page?.type === 'mail' && page.id === 'dinner') {
      dinnerDraftVisit.current++;
      setSessionDrafts((previous) => ({ ...previous, dinner: undefined }));
      setDraftFeedback((previous) => ({ ...previous, dinner: undefined }));
    }
    setNotice('');
    setPage(next);
  }

  function toggleAudio() {
    if (audio.playing) {
      audio.pause();
      return;
    }
    if (audio.duration > 0 && audio.currentTime >= audio.duration - 0.15) {
      restartAudio();
    } else {
      audio.play();
    }
  }

  function restartAudio() {
    audio.seekTo(0).then(() => audio.play()).catch(() => setNotice('Audio could not restart. The transcript is available.'));
  }

  function useBundledAudio() {
    audio.pause();
    setLiveAudio(undefined);
    setAudioBriefing(undefined);
  }

  function resetBriefing() {
    useBundledAudio();
    setPage({ type: 'briefing' });
    setNotice('Briefing reset.');
  }

  function openBriefing(play: boolean) {
    open({ type: 'briefing', sample: play && !readyAudio && sampleAllowed });
    if (!play) audio.pause();
    else if (!blocked && !audio.playing && (sampleAllowed || readyAudio)) toggleAudio();
  }

  async function run(task: () => Promise<void>, onError?: (error: unknown) => void, clearNotice = true) {
    if (busy) return;
    setBusy(true);
    if (clearNotice) setNotice('');
    try {
      await task();
    } catch (error) {
      if (onError) {
        onError(error);
      } else {
        const message = error instanceof Error ? error.message : 'The local demo server did not respond.';
        setNotice(`${message} Fixture mode remains available.`);
      }
    } finally {
      setBusy(false);
    }
  }

  function saveConnection(value: Connection) {
    const next = validateConnection(value);
    let stored = false;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(serverUrlKey, next.url);
        stored = true;
      } catch {}
    }
    if (next.url !== connection.url || next.code !== connection.code) {
      setConnection(next);
      setUsage(lastTest?.settings.url === next.url && lastTest.settings.code === next.code ? lastTest.usage : undefined);
      setLiveDecisions(null);
      setDraftFeedback({});
      clearGmail();
    }
    return { settings: next, message: next.url ? stored ? 'Server URL saved in this browser.' : 'Connection saved for this session.' : 'Offline demo is active.' };
  }

  async function testConnection(value: Connection) {
    const next = validateConnection(value);
    if (!next.url) throw Error('Enter a server URL to test the connection.');
    let result: { configured: boolean; usage?: Usage };
    try { result = await request(next, '/connection', undefined, 5000); }
    catch (error) {
      if (error instanceof DemoRequestError && error.status === 401) throw Error('The server access code is missing or incorrect.');
      throw Error(`Could not reach a ${APP_NAME} server. Check the URL and confirm the server is running.`);
    }
    if (typeof result.configured !== 'boolean') throw Error(`This address did not return a ${APP_NAME} connection status.`);
    if (next.url === connection.url && next.code === connection.code) setUsage(result.usage);
    const text = result.configured ? 'Connected · OpenAI ready' : 'Connected · OpenAI key missing on server';
    setLastTest({ settings: next, text, usage: result.usage });
    return text;
  }

  function analyze(messageIds?: string[]) {
    if (job) return;
    if (mode === 'gmail' && !messageIds?.length) {
      selectTab('Inbox');
      setPage(null);
      setNotice('Select Gmail messages to analyze.');
      return;
    }
    void run(async () => {
      const onlyDemo = messageIds?.every((id) => !id.startsWith('gmail:'));
      const onlyGmail = messageIds?.every((id) => id.startsWith('gmail:'));
      const analysisMode = onlyDemo ? 'demo' : onlyGmail ? 'gmail' : mode;
      if (analysisMode !== 'demo' && !gmailMessages.length) await loadGmail();
      const result = await request<{ id: string }>(connection, '/analysis/start', { mode: analysisMode, ...(messageIds && { messageIds }) });
      setProgress(undefined);
      setJob(result.id);
    });
  }

  function clearGmail(resetApproval = true) {
    setGmail(undefined);
    if (resetApproval) setGmailApproval(undefined);
    setGmailMessages([]);
    setGmailSpam([]);
    setSelectedMessages((previous) => previous.filter((id) => !id.startsWith('gmail:')));
    setWatchGmail(false);
    setShowGmailAddress(false);
    setSessionDrafts({});
    setGmailEvents([]);
    setGmailResolution({});
    setGmailDismissed([]);
    setJob(undefined);
    setProgress(undefined);
    setLiveDecisions((previous) => previous && Object.fromEntries(Object.entries(previous).filter(([id]) => !id.startsWith('gmail:'))));
    setDraftFeedback((previous) => Object.fromEntries(Object.entries(previous).filter(([id]) => !id.startsWith('gmail:'))));
    useBundledAudio();
  }

  async function loadGmail() {
    try {
      const result = await request<GmailState & { messages: Mail[] }>(connection, '/gmail/refresh', {});
      if (gmail?.revision !== result.revision) clearGmail(false);
      else if (result.messages.length !== gmailMessages.length || result.messages.some((mail, index) =>
        mail.id !== gmailMessages[index].id || mail.body !== gmailMessages[index].body || mail.subject !== gmailMessages[index].subject)) useBundledAudio();
      setGmail({ connected: result.connected, enabled: result.enabled, revision: result.revision, emailAddress: result.emailAddress });
      setGmailMessages(result.messages);
      const ids = new Set(result.messages.map(({ id }) => id));
      setSelectedMessages((previous) => previous.filter((id) => !id.startsWith('gmail:') || ids.has(id)));
      return result.messages;
    } catch (error) {
      if (error instanceof DemoRequestError && error.status === 401) clearGmail();
      throw error;
    }
  }

  function checkGmail() {
    void run(async () => {
      const state = await request<GmailState>(connection, '/gmail/state');
      if (!state.connected) {
        clearGmail();
        setGmail(state);
        setNotice(state.enabled ? 'Complete Google consent, then select Check Gmail again.' : 'Configure Google OAuth on the backend to use Gmail.');
        return;
      }
      const items = await loadGmail();
      setGmailApproval(undefined);
      if (mode === 'demo') setMode('gmail');
      setNotice(`${gmailCount(items.length)} available. Select messages in the inbox to analyze.`);
    });
  }

  const sources = {
    mode,
    setMode: (next: InboxMode) => { useBundledAudio(); setMode(next); setWatchGmail(false); setShowGmailAddress(false); setFilters([]); setSelectedMessages([]); },
    connected: !!gmail?.connected,
    connect: () => void run(async () => {
      const state = await request<GmailState>(connection, '/gmail/state');
      if (state.connected) {
        await loadGmail();
        setMode('gmail');
        selectTab('Inbox');
        setPage(null);
        return;
      }
      const { url } = await request<{ url: string }>(connection, '/gmail/connect', {});
      setGmailApproval({ url });
    }),
    approval: gmailApproval ? (gmailApproval.started ? 'waiting' as const : 'ready' as const) : undefined,
    approve: () => {
      if (!gmailApproval) return;
      setGmailApproval({ ...gmailApproval, started: Date.now() });
      void Linking.openURL(gmailApproval.url).catch(() => {
        setGmailApproval({ url: gmailApproval.url });
        setNotice(`The browser could not open Google sign-in. Allow pop-ups for ${APP_NAME} and retry.`);
      });
    },
    cancelApproval: () => setGmailApproval(undefined),
    check: checkGmail,
    disconnect: () => void run(async () => {
      await request<GmailState>(connection, '/gmail/disconnect', {});
      clearGmail();
      setMode('demo');
      setNotice('Gmail disconnected.');
    }),
  };

  function toggleMessageSelection(id: string) {
    setSelectedMessages((previous) => previous.includes(id) ? previous.filter((key) => key !== id) : [...previous, id]);
  }

  function getDraft(action: DraftAction, upgrade = false) {
    if (busy || decisions[draftMailId(action)]?.safety !== 'clear') return;
    if (action !== 'gym-cancel') setDemo((previous) => ({ ...previous, interviewAction: action }));
    setNotice('');
    const current = demo.drafts[action];
    const canUpgrade = upgrade && current?.source === 'fixture' && current.text === fixtureDrafts[action];
    if (current && !canUpgrade) return;

    function saveDraft(value: SavedDraft) {
      setDemo((previous) => {
        if (previous.drafts[action] !== current) return previous;
        return { ...previous, drafts: { ...previous.drafts, [action]: value } };
      });
    }
    function showFeedback(value?: DraftFeedback) {
      setDraftFeedback((previous) => ({ ...previous, [action]: value }));
    }
    const template: SavedDraft = { source: 'fixture', text: fixtureDrafts[action] };
    if (!connection.url) {
      saveDraft(template);
      return;
    }
    showFeedback({ state: 'loading', message: 'Generating draft with OpenAI…' });
    void run(async () => {
      const result = await request<{ draft: string; usage: Usage }>(connection, '/draft', { action });
      saveDraft({ source: 'openai', text: result.draft });
      setUsage(result.usage);
      showFeedback();
    }, (error) => {
      if (error instanceof DemoRequestError && error.status === 422) {
        showFeedback({ state: 'held', message: 'Drafting is paused for a safety review.' });
        return;
      }
      if (!current) saveDraft(template);
      showFeedback({
        state: 'fallback',
        message: error instanceof DemoRequestError
          ? `${error.message} You can edit the starter draft.`
          : 'OpenAI is unavailable. You can edit the starter draft.',
      });
    });
  }

  function synthesize() {
    void run(async () => {
      const data = await request<{ audioPath: string; usage: Usage; cached: boolean; briefing: BriefingTranscript }>(
        connection, '/briefing', { address, mode, handled, personalized: mode !== 'demo' || demoHasLiveDecisions, calendar: agenda, fresh: true });
      audio.pause();
      setLiveAudio(`${connection.url}${data.audioPath}`);
      setAudioBriefing({ transcript: data.briefing, key: briefingKey });
      setUsage(data.usage);
      setNotice(data.cached ? 'Cached OpenAI audio ready to play.' : 'OpenAI audio ready to play.');
    });
  }

  const id = page && 'id' in page ? page.id : '';
  const picked = messages.find((mail) => mail.id === id);
  const decision = decisions[id];
  const action = id === 'gym' ? 'gym-cancel' : id === 'interview' ? demo.interviewAction : undefined;
  const draftKey = action ?? id;
  const isDemoMail = picked?.source === 'demo';
  const persistDraft = isDemoMail && id !== 'dinner';
  const starterReply = isDemoMail ? fixtureReplyDrafts[id] : undefined;
  const draft = persistDraft ? demo.drafts[draftKey] : sessionDrafts[id];
  const openMail = (mailId: string) => open({ type: 'mail', id: mailId });
  const openEvent = (mailId: string, fromMail = false) => open({ type: 'event', id: mailId, fromMail });
  const selectedEvent = [...entries, ...proposals].find((entry) => entry.id === id);
  const openGmail = () => void Linking.openURL('https://mail.google.com/mail/').catch(() => setNotice('Gmail could not be opened.'));
  function copyDraft(text: string) {
    void Clipboard.setStringAsync(text)
      .then((copied) => setNotice(copied ? 'Draft copied. No email was sent.' : 'Clipboard unavailable. Select the draft text to copy it.'))
      .catch(() => setNotice('Clipboard unavailable. Select the draft text to copy it.'));
  }
  function setDismissed(eventId: string, value: boolean) {
    const update = (previous: string[]) => value ? [...new Set([...previous, eventId])] : previous.filter((key) => key !== eventId);
    if (eventId.startsWith('gmail:')) setGmailDismissed(update);
    else setDemo((previous) => ({ ...previous, dismissed: update(previous.dismissed ?? []) }));
  }

  function toggleSpam() {
    if (!picked) return;
    const update = (ids: string[]) => ids.includes(id) ? ids.filter((key) => key !== id) : [...ids, id];
    if (isDemoMail) setDemo((previous) => ({ ...previous, spam: update(previous.spam ?? []) }));
    else setGmailSpam(update);
  }

  function replaceDraft(value: SavedDraft, expected: SavedDraft | undefined) {
    if (persistDraft) {
      setDemo((previous) => previous.drafts[draftKey] === expected
        ? { ...previous, drafts: { ...previous.drafts, [draftKey]: value } } : previous);
    } else {
      setSessionDrafts((previous) => previous[id] === expected ? { ...previous, [id]: value } : previous);
    }
  }

  function editDraft(text: string) {
    if (persistDraft) {
      setDemo((previous) => {
        const value = previous.drafts[draftKey];
        return value ? { ...previous, drafts: { ...previous.drafts, [draftKey]: { ...value, text } } } : previous;
      });
    } else {
      setSessionDrafts((previous) => previous[id] ? { ...previous, [id]: { ...previous[id], text } } : previous);
    }
  }

  function createReply(instruction?: DraftImprovement, upgrade = false) {
    const canUpgrade = upgrade && draft?.source === 'fixture' && draft.text === starterReply;
    if (!picked || busy || decision?.safety !== 'clear'
      || (instruction ? !draft?.text.trim() : !!draft && !canUpgrade)) return;
    const template: SavedDraft | undefined = starterReply ? { source: 'fixture', text: starterReply } : undefined;
    if (!connection.url) {
      if (template && !draft) replaceDraft(template, undefined);
      return;
    }
    const show = (value?: DraftFeedback) => setDraftFeedback((previous) => ({ ...previous, [draftKey]: value }));
    const visit = dinnerDraftVisit.current;
    show({ state: 'loading', message: instruction ? 'Improving your draft…' : 'Generating draft with OpenAI…' });
    void run(async () => {
      const result = await request<{ draft: string; usage: Usage }>(connection, '/draft', {
        ...(action ? { action } : { action: 'reply', messageId: id }),
        ...(instruction && { instruction, edit: draft?.text }),
      });
      setUsage(result.usage);
      if (id === 'dinner' && visit !== dinnerDraftVisit.current) return;
      const schedule = schedulePolicy(picked, decision.appointment);
      if (schedule && schedule !== 'flexible' && suggestsNewTime(result.draft)) {
        throw Error('The draft suggested a different time the email did not offer.');
      }
      replaceDraft({ text: result.draft, source: 'openai' }, draft);
      show();
    }, (error) => {
      if (id === 'dinner' && visit !== dinnerDraftVisit.current) return;
      if (!instruction && error instanceof DemoRequestError && error.status === 422) {
        show({ state: 'held', message: error.message });
        return;
      }
      if (template && !draft) replaceDraft(template, undefined);
      const message = error instanceof Error ? error.message : 'Drafting is unavailable.';
      show({ state: 'fallback', message: template && !draft ? `${message} You can edit the starter draft.` : message });
    });
  }

  async function requestDinnerReply(eventReply: EventReply) {
    const result = await request<{ draft: string; usage: Usage }>(connection, '/draft', { action: 'reply', messageId: 'dinner', eventReply });
    setUsage(result.usage);
    return result.draft;
  }

  function confirmEvent(edit: CalendarEdit) {
    if (!decision?.appointment || decision.safety !== 'clear' || entries.some((entry) => entry.id === id)) return;
    const appointment = decision.appointment;
    if (picked?.source === 'gmail') setGmailEvents((previous) => addCalendarEntry(previous, id, edit, appointment));
    else setDemo((previous) => ({ ...previous, added: addCalendarEntry(previous.added, id, edit, appointment) }));
    if (page?.type === 'event' && page.fromMail) openMail(id);
    setNotice('Event confirmed in the simulated calendar.');
  }

  const gmailControls = tab === 'Inbox' && mode !== 'demo' && <View accessibilityRole="toolbar" accessibilityLabel="Gmail sync" style={s.actions}>
    {gmail?.connected ? <>
      {gmail.emailAddress && <Button label={showGmailAddress ? `Linked email · ${gmail.emailAddress}` : 'Show linked email'}
        icon={showGmailAddress ? 'eye-off-outline' : 'at-outline'} secondary onPress={() => setShowGmailAddress(!showGmailAddress)} />}
      <Button label="Refresh Gmail" icon="refresh-outline" secondary disabled={busy || !!job} onPress={() => void run(async () => { await loadGmail(); })} />
      <Button label={watchGmail ? 'Stop live arrivals' : 'Watch live arrivals'}
        icon={watchGmail ? 'pause-outline' : 'radio-outline'} secondary onPress={() => setWatchGmail(!watchGmail)} />
      {mode === 'combined' && <Button label="Analyze inbox with OpenAI" icon="sparkles-outline" disabled={busy || !!job} onPress={() => analyze()} />}
    </> : <Button label="Gmail settings" icon="settings-outline" onPress={() => open({ type: 'settings' })} />}
  </View>;

  const progressPanel = progress && (progress.status === 'running' || progress.failed > 0) && <View style={s.block}>
    <Text accessibilityLiveRegion="polite" style={s.fieldLabel}>
      {progress.status === 'running' ? `Analyzing inbox · ${progress.completed} of ${progress.total}`
        : `Analysis complete · ${progress.failed} emails need a retry`}
    </Text>
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: progress.total || 1, now: progress.completed }} style={app.progressTrack}>
      <View style={[app.progressFill, { width: `${progress.total ? progress.completed / progress.total * 100 : 0}%` }]} />
    </View>
  </View>;

  return <SafeAreaView style={app.root}>
    <StatusBar barStyle="dark-content" />
    <Header tab={tab} wide={wide} mode={mode} select={selectTab} settings={() => open({ type: 'settings' })} />
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[app.content, wide && app.contentWide]}>
      {tab !== 'Inbox' && progressPanel}
      {tab === 'Today' && <Today wide={wide} mode={mode} messages={messages} decisions={decisions} resolutions={resolutions} entries={entries} overlaps={overlaps} open={openMail}
        selectInbox={(nextFilter) => selectTab('Inbox', nextFilter)} calendar={openCalendar} play={openBriefing} openEvent={openEvent}
        stats={messages.some(({ id }) => liveDecisions?.[id]) ? 'OpenAI decisions' : mode === 'gmail' ? 'Awaiting analysis' : 'Fixture decisions'} briefingBlocked={blocked}
        briefingDuration={playback.duration} needsAudio={!sampleAllowed && !readyAudio} sampleAudio={sampleAllowed && !readyAudio}
        showGuide={() => open({ type: 'guide' })} />}
      {tab === 'Inbox' && <InboxScreen mode={mode} wide={wide} messages={messages} decisions={decisions} filters={filters} setFilters={setFilters}
        open={openMail} resolutions={resolutions} connection={gmailControls} progress={progressPanel} status={page ? undefined : notice}
        selection={{ ids: selectedMessages, toggle: toggleMessageSelection, disabled: busy || !!job,
          set: setSelectedMessages,
          clear: () => setSelectedMessages([]),
          analyze: connection.url && (mode === 'demo' || gmail?.connected) ? () => analyze(selectedMessages) : undefined,
          connect: () => open({ type: 'settings' }) }} />}
      {tab === 'Calendar' && <CalendarScreen key={calendarVisit} entries={entries} proposals={proposals} overlaps={overlaps}
        dismissedProposals={dismissedProposals} restore={(eventId) => setDismissed(eventId, false)}
        demo={mode === 'demo'} wide={wide} open={openEvent} focusDay={calendarFocus} />}
    </ScrollView>
    {!wide && <Navigation mobile tab={tab} select={selectTab} />}

    {page?.type === 'guide' && <Sheet title="Priority guide" close={() => open(null)}><PriorityGuide /></Sheet>}

    {page?.type === 'mail' && picked && <Sheet key={id} title={picked.subject} close={() => open(null)}>
      <MessageDetail mail={picked} decision={decision} chosen={demo.renewal}
        choose={(value) => { setDemo((previous) => ({ ...previous, renewal: value })); setNotice('Choice saved in this demo.'); }}
        draft={draft} draftAction={action} draftFeedback={draftFeedback[draftKey]} messages={messages}
        reply={(upgrade) => createReply(undefined, upgrade)} improve={createReply} starterReply={starterReply} toggleSpam={toggleSpam}
        openGmail={openGmail} getDraft={getDraft} edit={editDraft} copy={() => { if (draft) copyDraft(draft.text); }}
        canRunLive={!!connection.url} busy={busy} resolution={resolutions[id]} toggleHandled={() => {
          const value = resolutions[id] === 'open' ? 'resolved' : 'open';
          if (picked.source === 'gmail') setGmailResolution((previous) => ({ ...previous, [id]: value }));
          else setDemo((previous) => ({ ...previous, resolution: { ...previous.resolution, [id]: value } }));
        }} calendar={() => openEvent(id, true)} proposalDismissed={dismissed.includes(id)} restoreProposal={() => setDismissed(id, false)}
        openThread={openMail} notice={notice} calendarEntries={entries} />
    </Sheet>}
    {page?.type === 'event' && selectedEvent && <Sheet key={`event-${id}-${selectedEvent.source}`} title={selectedEvent.title}
      back={page.fromMail} close={() => page.fromMail ? openMail(id) : open(null)}>
      <EventPreview entry={selectedEvent} mail={picked} decision={decision} resolution={resolutions[id]} entries={[...entries, ...proposals]}
        generateDinnerReply={id === 'dinner' && connection.url ? requestDinnerReply : undefined}
        confirm={confirmEvent} dismiss={() => { setDismissed(id, true); if (page.fromMail) openMail(id); else open(null); }}
        openMail={() => openMail(id)} openEvent={openEvent} openGmail={openGmail} copy={copyDraft} />
      {!!notice && <Text accessibilityLiveRegion="polite" style={s.caption}>{notice}</Text>}
    </Sheet>}
    {page?.type === 'briefing' && <Sheet key="briefing" title={briefing.title} close={() => open(null)}>
      <BriefingSheet playing={playback.playing} duration={playback.duration} position={playback.currentTime}
        toggle={() => { if (!readyAudio) setPage({ type: 'briefing', sample: true }); toggleAudio(); }}
        briefing={briefing} restart={() => { if (!readyAudio) setPage({ type: 'briefing', sample: true }); restartAudio(); }}
        reset={resetBriefing}
        messages={messages} sampleAllowed={sampleAllowed} showSample={showSample} agendaEvents={agendaEvents} briefingDay={briefingDay} openEvent={openEvent}
        source={openMail} live={!!readyAudio} generate={connection.url ? synthesize : undefined} busy={busy} message={notice} blocked={blocked} />
    </Sheet>}
    {page?.type === 'settings' && <Sheet key="settings" title="Settings" closeOnlyWithButton close={() => open(null)}>
      <SettingsSheet connection={connection} suggestedUrl={suggestedServerUrl()} save={saveConnection} test={testConnection} analyze={() => analyze()} usage={usage} busy={busy} live={mode === 'demo' && demoHasLiveDecisions}
        savedStatus={lastTest?.settings.url === connection.url && lastTest.settings.code === connection.code ? lastTest.text : undefined}
        sources={sources} analysis={progress} running={!!job}
        address={address} setAddress={(value) => { useBundledAudio(); setDemo((previous) => ({ ...previous, address: value })); }}
        useFixture={() => {
          setLiveDecisions((previous) => previous && Object.fromEntries(Object.entries(previous).filter(([id]) => id.startsWith('gmail:'))));
          setNotice('Using fixture decisions.');
        }} message={notice}
        score={`${demoHasLiveDecisions ? 'OpenAI' : 'Fixture baseline'} · ${score.exact}/${score.total} exact priorities · ${score.found}/${score.actionable} priority recall · ${score.safety}/${score.total} safety labels`} />
    </Sheet>}
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><DemoClock><YourInboxPilot /></DemoClock></SafeAreaProvider>;
}

const app = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { width: '100%', maxWidth: 1200, alignSelf: 'center', padding: 17, paddingBottom: 30, gap: 15 },
  contentWide: { paddingHorizontal: 25, paddingTop: 28, gap: 19 },
  progressTrack: { height: 6, backgroundColor: colors.line, borderRadius: 9, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.green },
});
