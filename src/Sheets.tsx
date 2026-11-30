import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { APP_NAME } from './branding';
import { CalendarCard } from './Calendar';
import {
  calendarConflicts, calendarDraft, formatDate, formatOverlap, messageDeadlines, relativeDue, type CalendarEdit, type CalendarEntry,
  isPriority, type AnalysisProgress, type Decision, type EventReply, type InboxMode, type Resolution, type RenewalChoice, validateCalendar,
} from './domain';
import { DEMO_NOW, TIME_ZONE_LABEL, demoEventDetails, fixtureDrafts, renewal, type Appointment, type DraftAction, type Mail } from './fixtures';
import { useInboxNow } from './DemoClock';
import { scheduleGuidance, schedulePolicy } from './scheduling';
import { formsOfAddress, type Address, type buildBriefing } from './voice';
import { Button, colors, DeadlineLine, Field, Icon, MailAvatar, MailBadges, Notice, s, TextButton, Waveform } from './ui';

export type SavedDraft = { text: string; source: 'fixture' | 'openai' };
export type DraftFeedback = { state: 'loading' | 'fallback' | 'held'; message: string };
export type Connection = { url: string; code: string };
export type Usage = { estimatedUsd: number; capUsd: number; paidCalls: number };
export type DraftImprovement = 'Make it shorter' | 'Use a warmer tone' | 'Make it more formal';
export type SourceSettings = {
  mode: InboxMode; setMode: (mode: InboxMode) => void; connected: boolean;
  connect: () => void; check: () => void; disconnect: () => void;
  approval?: 'ready' | 'waiting'; approve: () => void; cancelApproval: () => void;
};

function CalendarConflictNotice({ appointment, collisions }: { appointment: Appointment; collisions: CalendarEntry[] }) {
  if (!collisions.length) return null;
  return <Notice kind="conflict" title={collisions.length === 1 ? 'Calendar conflict' : 'Calendar conflicts'}>
    {collisions.map((entry) => `${entry.title} · ${formatOverlap(appointment, entry)}`).join('\n')}
  </Notice>;
}

export function MessageDetail({
  mail, decision, chosen, choose, draft, draftAction, draftFeedback, getDraft, edit, copy, canRunLive,
  busy, resolution, toggleHandled, toggleSpam, calendar, proposalDismissed, restoreProposal, openThread, notice, calendarEntries, messages,
  reply, improve, openGmail, starterReply,
}: {
  mail: Mail; decision: Decision; chosen?: RenewalChoice; choose: (value: RenewalChoice) => void;
  draft?: SavedDraft; draftAction?: DraftAction; draftFeedback?: DraftFeedback;
  getDraft: (action: DraftAction, upgrade?: boolean) => void;
  edit: (text: string) => void; copy: () => void; canRunLive: boolean; busy: boolean;
  resolution: Resolution; toggleHandled: () => void; toggleSpam: () => void; calendar: () => void;
  proposalDismissed: boolean; restoreProposal: () => void;
  openThread: (id: string) => void; notice: string; calendarEntries: CalendarEntry[]; messages: Mail[];
  reply: (upgrade?: boolean) => void; improve: (instruction: DraftImprovement) => void; openGmail: () => void; starterReply?: string;
}) {
  const related = messages.filter((item) => item.thread === mail.thread && item.id !== mail.id);
  const now = useInboxNow(mail.source);
  const clear = decision.safety === 'clear';
  const saved = calendarEntries.find((entry) => entry.id === mail.id);
  const appointment = saved ?? decision.appointment;
  const collisions = appointment ? calendarConflicts(calendarEntries, appointment, mail.id) : [];
  const canUpgrade = canRunLive && draft?.source === 'fixture' && draft.text === (draftAction ? fixtureDrafts[draftAction] : starterReply);
  const replyEligible = clear && !draftAction && decision.requiresReply && isPriority(decision.priority);
  const interview = clear && mail.id === 'interview';
  const interviewCanReschedule = interview && schedulePolicy(mail, appointment) === 'flexible';
  const membership = clear && mail.id === 'gym';
  const showDraft = interview || (membership && chosen === 'cancel') || replyEligible;
  const deadlines = messageDeadlines(mail, decision);
  const evidence = decision.evidence && mail.body.includes(decision.evidence) && decision.evidence.length <= 94
    && !deadlines.some((due) => due.evidence === decision.evidence) && appointment?.evidence !== decision.evidence
    ? decision.evidence.trim() : '';
  const verifiedTopic = mail.id === 'interview' ? 'Interview invitation'
    : mail.id === 'gym' ? 'Membership renewal'
    : appointment?.title ?? (evidence && !decision.requiresReply ? evidence.replace(/[.!]$/, '') : undefined);
  const facts = clear ? [verifiedTopic, decision.requiresReply && 'Response required',
    ...deadlines.map((due) => `${due.kind === 'offer' || due.kind === 'cancellation' ? due.label : 'Deadline'} · ${relativeDue(due.at, now)}`),
    collisions.length > 0 && 'Calendar conflict detected',
    decision.requiresReply && !verifiedTopic && !deadlines.length && evidence].filter(Boolean) : [];

  return <>
    <View style={[s.row, g.messageSender]}>
      <MailAvatar mail={mail} />
      <View style={s.flex}><Text style={s.h3}>{mail.name}</Text><Text style={s.caption} numberOfLines={1}>{mail.address}</Text></View>
      <MailBadges mail={mail} decision={decision} deadlines={deadlines} resolution={resolution} />
    </View>
    {mail.gmailSpam && <Notice kind="warn" title="Gmail Spam">Gmail routed this message to its Spam folder.</Notice>}
    {facts.length > 0 && <View style={s.block}>
      <View style={s.row}><Icon name="sparkles-outline" color={colors.green} size={18} /><Text style={s.h3}>Why this surfaced</Text></View>
      {[...new Set(facts)].map((fact) => <View key={String(fact)} style={s.row}>
        <Icon name="checkmark-outline" size={14} color={colors.green} /><Text style={[s.fieldLabel, s.flex]}>{fact}</Text>
      </View>)}
    </View>}
    {!clear && <Notice kind="warn" title={decision.safety === 'held' ? 'Safety review' : 'Suspicious message'}>
      {decision.safety === 'held'
        ? 'This message stays visible for review. Drafting and audio are paused.'
        : 'Verify requests through a trusted channel. The assistant will take no action from this message.'}
    </Notice>}
    <View style={g.original}>
      <View style={g.originalHeader}>
        <Text accessibilityRole="header" style={s.h3}>Original email</Text>
        <Text style={s.caption}>Sent {formatDate(mail.sent)} · {TIME_ZONE_LABEL}</Text>
      </View>
      <Text selectable style={g.originalBody}>{mail.body}</Text>
    </View>
    {(showDraft || membership) && <View style={[s.block, g.replyPanel]}>
      <View style={s.row}>
        <Icon name={membership ? 'card-outline' : 'create-outline'} color={colors.green} size={18} />
        <Text accessibilityRole="header" style={s.h3}>{membership ? 'Keep or cancel?' : 'Prepare a reply'}</Text>
      </View>
      {membership && <>
        <Text style={s.body}>{renewal.price} · Renews {renewal.renews}</Text>
        <Text style={s.caption}>{renewal.terms}</Text>
        <View style={s.actions}>
          <Button label="Keep membership" secondary={chosen !== 'keep'} onPress={() => choose('keep')} />
          <Button label="Plan to cancel" secondary={chosen !== 'cancel'} onPress={() => choose('cancel')} />
        </View>
        {chosen && <Text style={s.body}>{renewal[chosen]}</Text>}
        {chosen === 'cancel' && <Button label="Prepare cancellation draft" icon="create-outline"
          secondary disabled={busy} onPress={() => getDraft('gym-cancel')} />}
      </>}
      {interview && <>
        <Text style={s.caption}>Confirm the proposed time or request a different slot.</Text>
        <View style={s.actions}>
          <Button label="Draft a confirmation" icon="create-outline" secondary disabled={busy} onPress={() => getDraft('interview-confirm')} />
          {interviewCanReschedule && <Button label="Ask to reschedule" secondary disabled={busy} onPress={() => getDraft('interview-reschedule')} />}
        </View>
      </>}
      {replyEligible && !draft && <Button label="Draft a reply" icon="create-outline"
        disabled={(!canRunLive && !starterReply) || busy} onPress={() => reply()} />}
      {replyEligible && !canRunLive && !starterReply && <Text style={s.caption}>Connect the server in Settings to generate a reply.</Text>}
      {showDraft && canRunLive && !draft && <Text style={s.caption}>New drafts use OpenAI.</Text>}
      {showDraft && draftFeedback && <Text accessibilityLiveRegion="polite"
        style={draftFeedback.state === 'held' ? g.warning : s.caption}>{draftFeedback.message}</Text>}
      {showDraft && draft && draftFeedback?.state !== 'held' && <View style={g.replyEditor}>
        <Field label="Editable draft" value={draft.text} onChangeText={edit} multiline maxLength={2000} />
        <Text style={s.caption}>{draft.source === 'openai' ? 'OpenAI draft' : 'Fixture draft'} · Copy into your email app when ready.</Text>
        {canRunLive && <View style={s.actions}>
          {(['Make it shorter', 'Use a warmer tone', 'Make it more formal'] as const).map((instruction) => <Button
            key={instruction} label={instruction} secondary disabled={busy || !draft.text.trim()} onPress={() => improve(instruction)} />)}
        </View>}
        <View style={s.actions}>
          <Button label="Copy draft" icon="copy-outline" disabled={!draft.text.trim()} onPress={copy} />
          <Button label="Open Gmail" icon="open-outline" secondary onPress={openGmail} />
        </View>
      </View>}
      {showDraft && canUpgrade && <Button label="Try an OpenAI draft" icon="sparkles-outline" secondary
        disabled={busy} onPress={() => draftAction ? getDraft(draftAction, true) : reply(true)} />}
      {showDraft && !!notice && <Text accessibilityLiveRegion="polite" style={g.success}>{notice}</Text>}
    </View>}
    {clear && !!appointment && <View style={s.block}>
      <View style={s.row}><Icon name="calendar-outline" color={colors.green} size={19} /><Text style={[s.h3, s.flex]}>{appointment.title}</Text></View>
      <Text style={s.caption}>{formatDate(appointment.start)} · {TIME_ZONE_LABEL}</Text>
      <CalendarConflictNotice appointment={appointment} collisions={collisions} />
      {saved && <Text style={g.success}>Already on the simulated calendar</Text>}
      {proposalDismissed && !saved ? <Button label="Restore proposal" secondary onPress={restoreProposal} />
        : <Button label={saved ? 'Review calendar event' : mail.id === 'dinner' ? 'Review dinner invitation' : 'Preview calendar event'}
          icon="calendar-outline" onPress={calendar} />}
    </View>}
    {related.length > 0 && <View style={g.message}><Text style={s.h3}>In this thread</Text>
      {related.map((item) => <TextButton key={item.id} label={item.subject} icon="arrow-forward" onPress={() => openThread(item.id)} />)}
    </View>}
    {!showDraft && !!notice && <Text accessibilityLiveRegion="polite" style={g.success}>{notice}</Text>}
    <View style={[g.message, s.actions]}>
      <Button label={resolution === 'open' ? 'Mark as handled' : 'Mark as open'}
        icon={resolution === 'open' ? 'checkmark-outline' : 'refresh-outline'} secondary onPress={toggleHandled} />
      {(!mail.gmailSpam || mail.localSpam) && <Button label={mail.localSpam ? 'Remove spam tag' : 'Mark as spam'}
        icon={mail.localSpam ? 'pricetag-outline' : 'flag-outline'} secondary onPress={toggleSpam} />}
    </View>
  </>;
}

export function EventPreview({ entry, mail, decision, resolution, entries, confirm, dismiss, openMail, openEvent, openGmail, copy, generateDinnerReply }: {
  entry: CalendarEntry; mail?: Mail; decision?: Decision; resolution?: Resolution; entries: CalendarEntry[];
  confirm: (edit: CalendarEdit) => void; dismiss: () => void; openMail: () => void; openEvent: (id: string) => void;
  openGmail: () => void; copy: (draft: string) => void;
  generateDinnerReply?: (reply: EventReply) => Promise<string>;
}) {
  const [fields, setFields] = useState(() => calendarDraft(entry));
  const [conflictOkay, setConflictOkay] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string>();
  const [draftLoading, setDraftLoading] = useState(false);
  const [draftError, setDraftError] = useState<string>();
  const now = useInboxNow(mail?.source);
  const proposed = entry.source === 'suggested';
  const schedule = schedulePolicy(mail, entry);
  const bookingOrExam = schedule === 'booking' || schedule === 'exam';
  const canDraftReply = !!mail && decision?.safety === 'clear' && !bookingOrExam;
  const canRequestAlternative = canDraftReply && schedule === 'flexible';
  const dinner = mail?.id === 'dinner';
  const draftDisabled = dinner && (!generateDinnerReply || draftLoading);
  const metadata = mail?.source === 'demo' ? demoEventDetails[entry.id] : undefined;
  const organizer = entry.organizer ?? metadata?.organizer;
  const participants = entry.participants ?? metadata?.participants;
  const description = entry.description ?? metadata?.description;
  const deadlines = mail && decision ? messageDeadlines(mail, decision) : [];
  const { event, error } = validateCalendar(fields, entry);
  const adjusted = !!event && (Date.parse(event.start) !== Date.parse(entry.start) || Date.parse(event.end) !== Date.parse(entry.end));
  const collisions = calendarConflicts(entries, editing && event ? event : entry, entry.id);
  const expired = Date.parse(entry.start) <= now || (resolution !== 'resolved' && deadlines.some((due) =>
    due.kind !== 'offer' && Date.parse(due.at) <= now));
  function update(key: keyof CalendarEdit, value: string) {
    setFields((previous) => ({ ...previous, [key]: value }));
    setConflictOkay(false);
  }
  async function prepareReply(action: EventReply['intent'], alternative?: Appointment) {
    if (dinner) {
      if (!generateDinnerReply || draftLoading) return;
      setDraftLoading(true);
      setDraftError(undefined);
      setDraft(undefined);
      try {
        setDraft(await generateDinnerReply({ intent: action, ...(alternative && { alternate: { start: alternative.start, end: alternative.end } }) }));
      } catch (error) {
        setDraftError(error instanceof Error ? error.message : 'OpenAI could not generate your reply.');
      } finally {
        setDraftLoading(false);
      }
      return;
    }
    const recipient = organizer || mail?.name;
    const greeting = recipient ? `Hello ${recipient},` : 'Hello,';
    const original = `${entry.title} on ${formatDate(entry.start)} ${TIME_ZONE_LABEL} time`;
    const sentence = action === 'decline' ? (proposed ? `Thank you for inviting me to ${original}. I’m unable to attend at the scheduled time.`
      : `I’m sorry, but I need to cancel my attendance at ${original}. Please let me know if there’s anything else I should do.`)
      : alternative ? `Would it be possible to move ${original} to ${formatDate(alternative.start)}–${formatDate(alternative.end)} ${TIME_ZONE_LABEL} time?`
      : `Thank you for arranging ${original}. Would it be possible to find another time? Please let me know what works for you.`;
    setDraft(`${greeting}\n\n${sentence}\n\nThank you${mail?.source === 'demo' ? ',\nMalik Morgan' : '.'}`);
  }

  return <>
    <View style={s.block}>
      <Text style={s.eyebrow}>{proposed ? 'Proposed' : 'Confirmed'} · Simulated calendar</Text>
      {description && <Text style={s.body}>{description}</Text>}
      <Text style={s.fieldLabel}>Starts · {formatDate(entry.start)} · {TIME_ZONE_LABEL}</Text>
      <Text style={s.fieldLabel}>Ends · {formatDate(entry.end)} · {TIME_ZONE_LABEL}</Text>
      {!!entry.location && <Text style={s.caption}>{entry.location}</Text>}
      {!!organizer && <Text style={s.caption}>Organizer · {organizer}</Text>}
      {!!participants?.length && <Text style={s.caption}>Participants · {participants.join(', ')}</Text>}
      {mail && <TextButton label={mail.subject} icon="mail-outline" onPress={openMail} />}
      {mail && schedule && schedule !== 'flexible' && (proposed || bookingOrExam) && <Text style={s.caption}>{scheduleGuidance(schedule)}</Text>}
    </View>
    {deadlines.map((due) => <DeadlineLine key={due.kind ?? due.at} label={due.label} at={due.at} source={mail?.source}
      resolved={resolution === 'resolved'} expiration={due.kind === 'offer'} />)}
    {collisions.length > 0 && <>
      <CalendarConflictNotice appointment={editing && event ? event : entry} collisions={collisions} />
      {collisions.map((other) => <TextButton key={other.id} label={`Review ${other.title}`} icon="arrow-forward" onPress={() => openEvent(other.id)} />)}
    </>}
    {editing && canRequestAlternative && <View style={s.block}>
      <Text style={s.h3}>{proposed ? 'Adjust proposed time' : 'Suggest an alternative time'}</Text>
      {proposed && <Field label="Event title" value={fields.title} onChangeText={(v) => update('title', v)} maxLength={100} />}
      <Field label="Starts" value={fields.start} onChangeText={(v) => update('start', v)} hint="YYYY-MM-DD HH:mm" maxLength={16} />
      <Field label="Ends" value={fields.end} onChangeText={(v) => update('end', v)} hint="YYYY-MM-DD HH:mm" maxLength={16} />
      {proposed && <Field label="Location" value={fields.location} onChangeText={(v) => update('location', v)} maxLength={150} />}
      {!!error && <Text style={g.warning}>{error}</Text>}
      {(adjusted || !proposed) && <Button label="Draft request for this time" disabled={draftDisabled || !adjusted || !event || Date.parse(event.start) <= now || decision?.safety !== 'clear'}
        onPress={() => event && prepareReply('alternate', event)} />}
      <Button label="Cancel adjustment" secondary onPress={() => { setEditing(false); setFields(calendarDraft(entry)); setConflictOkay(false); }} />
    </View>}
    {proposed && !adjusted && collisions.length > 0 &&
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: conflictOkay }} onPress={() => setConflictOkay(!conflictOkay)} style={s.row}>
        <Icon name={conflictOkay ? 'checkbox' : 'square-outline'} color={colors.green} size={24} />
        <Text style={[s.body, s.flex]}>I’ve reviewed the overlap</Text>
      </Pressable>}
    {proposed && expired && <Text style={g.warning}>Proposal expired</Text>}
    <View style={s.actions}>
      {proposed && !adjusted && <Button label={bookingOrExam ? 'Add to simulated calendar' : 'Accept proposed time'} icon="checkmark-outline"
        disabled={!event || expired || (!!collisions.length && !conflictOkay)} onPress={() => confirm(fields)} />}
      {canDraftReply && dinner && !adjusted && !expired
        && <Button label="Draft dinner confirmation" secondary disabled={draftDisabled} onPress={() => prepareReply('confirm')} />}
      {!editing && canRequestAlternative && <Button label={proposed ? 'Adjust proposed time' : 'Suggest alternative time'} secondary onPress={() => setEditing(true)} />}
      {canRequestAlternative && <Button label={proposed ? 'Draft alternative request' : 'Draft rescheduling reply'}
        secondary disabled={draftDisabled} onPress={() => prepareReply('alternate')} />}
      {proposed && canDraftReply && !canRequestAlternative && decision?.requiresReply
        && <Button label="Draft decline reply" secondary disabled={draftDisabled} onPress={() => prepareReply('decline')} />}
      {proposed ? <Button label="Dismiss proposal" secondary onPress={dismiss} />
        : canDraftReply && <Button label="Draft cancellation reply" secondary disabled={draftDisabled} onPress={() => prepareReply('decline')} />}
    </View>
    {dinner && canDraftReply && !generateDinnerReply && <Text style={s.caption}>Connect the server in Settings to generate a reply.</Text>}
    {draftLoading && <Text accessibilityLiveRegion="polite" style={s.caption}>Generating reply with OpenAI…</Text>}
    {draftError && <Text accessibilityLiveRegion="polite" style={g.warning}>{draftError}</Text>}
    {draft !== undefined && <View style={s.block}>
      <Field label="Editable event reply" value={draft} onChangeText={setDraft} multiline maxLength={2000} />
      <View style={s.actions}>
        <Button label="Copy draft" disabled={!draft.trim()} onPress={() => copy(draft)} />
        <Button label="Open Gmail" secondary onPress={openGmail} />
      </View>
    </View>}
  </>;
}

const time = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

export function BriefingSheet({
  briefing, playing, duration, position, toggle, restart, reset, source, live, generate, busy, message, blocked,
  messages, sampleAllowed, showSample, agendaEvents, briefingDay, openEvent,
}: {
  briefing: ReturnType<typeof buildBriefing>;
  playing: boolean; duration: number; position: number; toggle: () => void; source: (id: string) => void;
  restart: () => void; reset: () => void; messages: Mail[]; sampleAllowed: boolean; showSample: boolean;
  agendaEvents: CalendarEntry[]; briefingDay: string; openEvent: (id: string) => void;
  live: boolean; generate?: () => void; busy: boolean; message: string; blocked: boolean;
}) {
  if (blocked) return <Notice kind="warn" title="Briefing paused">One of the source messages needs a safety review.</Notice>;
  if (!briefing.sourceIds.length && !agendaEvents.length) return <Notice title="No briefing yet">Analyze your inbox to find recent important updates.</Notice>;
  return <>
    {(sampleAllowed || live) && <View style={g.player}>
      <Text style={g.playerLabel}>{live ? 'OPENAI REALTIME · AI VOICE' : 'BUNDLED DEMO · MARIN AI VOICE'}</Text>
      <Waveform progress={duration > 0 ? position / duration : 0} />
      <View style={s.row}>
        <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'}
          onPress={toggle} style={g.playRound}><Icon name={playing ? 'pause' : 'play'} color={colors.deep} size={19} /></Pressable>
        <Text style={g.playerTime}>{time(position)} / {time(duration || (!live ? 41 : 0))}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Restart briefing" onPress={restart} style={g.restart}>
          <Icon name="refresh-outline" size={19} color={colors.light} />
        </Pressable>
      </View>
    </View>}
    {(generate || live) && <View style={s.actions}>
      {generate && <Button label={busy ? 'Generating audio…' : live ? 'Refresh briefing audio' : 'Generate with OpenAI'} icon="sparkles-outline" secondary
        disabled={busy} onPress={generate} />}
      {live && <Button label="Reset briefing" icon="arrow-undo-outline" secondary disabled={busy} onPress={reset} />}
    </View>}
    {sampleAllowed && !live && <Text style={s.caption}>Play uses the bundled email sample.{generate ? ' Generate audio to hear the current email and calendar recap.' : ''}</Text>}
    {!!message && <Text accessibilityLiveRegion="polite" style={s.caption}>{message}</Text>}
    <View style={g.briefingCalendar}>
      <Text accessibilityRole="header" style={s.h3}>Calendar · Today and the next two days</Text>
      {agendaEvents.length > 0 ? <CalendarCard entries={agendaEvents} open={openEvent} today={briefingDay} />
        : <Text style={s.caption}>No calendar events in this window.</Text>}
    </View>
    {!!briefing.script && <>
      <Text style={s.h3}>Transcript</Text>
      {showSample && <Text style={s.caption}>{formatDate(DEMO_NOW)} · {TIME_ZONE_LABEL} email snapshot</Text>}
      <Text selectable style={s.body}>{briefing.script}</Text>
    </>}
    {briefing.sourceIds.length > 0 && <Text style={s.h3}>Source emails</Text>}
    {briefing.sourceIds.flatMap((id) => {
      const mail = messages.find((item) => item.id === id);
      return mail ? [<TextButton key={id} label={mail.subject} icon="arrow-forward" onPress={() => source(id)} />] : [];
    })}
  </>;
}

export function SettingsSheet({ connection, suggestedUrl, save, test, savedStatus, analyze, usage, score, message, busy, live, useFixture, address, setAddress, sources, analysis, running }: {
  connection: Connection; suggestedUrl: string; save: (value: Connection) => { settings: Connection; message: string };
  test: (value: Connection) => Promise<string>; savedStatus?: string; analyze: () => void; usage: Usage | undefined;
  score: string; message: string; busy: boolean; live: boolean; useFixture: () => void;
  address: Address; setAddress: (value: Address) => void; sources: SourceSettings;
  analysis?: AnalysisProgress; running: boolean;
}) {
  const [form, setForm] = useState(() => ({ ...connection, url: connection.url || suggestedUrl }));
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  const [savedMessage, setSavedMessage] = useState('');
  const dirty = form.url !== connection.url || form.code !== connection.code;
  function update(field: keyof Connection, value: string) {
    setForm((previous) => ({ ...previous, [field]: value }));
    setStatus(undefined);
    setSavedMessage('');
  }
  async function verify() {
    setTesting(true);
    setStatus(undefined);
    try { setStatus({ text: await test(form) }); }
    catch (error) { setStatus({ text: (error as Error).message, error: true }); }
    finally { setTesting(false); }
  }
  function commit() {
    try {
      const result = save(form);
      setSavedMessage(result.message);
      setForm(result.settings);
      if (status?.error) setStatus(undefined);
    } catch (error) { setStatus({ text: (error as Error).message, error: true }); }
  }
  return <>
    <View style={[s.panel, settings.card]}>
      <Text accessibilityRole="header" style={s.h3}>Inbox Mode</Text>
      <View style={settings.addresses}>
        {(['demo', 'gmail', 'combined'] as const).map((mode) => <Pressable key={mode} accessibilityRole="button"
          accessibilityState={{ selected: sources.mode === mode, disabled: busy }}
          onPress={() => sources.setMode(mode)} disabled={busy}
          style={[settings.addressButton, mode === sources.mode && settings.addressSelected]}>
          <Text style={[settings.addressText, mode === sources.mode && settings.addressSelectedText]}
            >{mode === 'demo' ? 'Demo Mode' : mode === 'gmail' ? 'Gmail Mode' : 'Combined Mode'}</Text>
        </Pressable>)}
      </View>
      <Text style={s.caption}>Demo works offline. Combined labels each message by source.</Text>
    </View>
    <View style={[s.panel, settings.card]}>
      <Text accessibilityRole="header" style={s.h3}>Account and Gmail</Text>
      <Text style={s.caption}>{sources.connected ? 'Connected · Read-only access' : connection.url ? 'Gmail is disconnected.' : 'Save a server configuration to connect Gmail.'}</Text>
      {!!connection.url && <>
        {sources.approval === 'waiting' && <Text accessibilityLiveRegion="polite" style={s.caption}>
          Waiting for Google approval. Sign in with the demo account, then return to {APP_NAME}.
        </Text>}
        <View style={s.actions}>
          {!sources.connected && !sources.approval && <Button label="Connect Gmail" secondary disabled={busy} onPress={sources.connect} />}
          {sources.approval === 'ready' && <Button label="Continue with Google" onPress={sources.approve} />}
          {sources.approval && <Button label="Cancel sign-in" secondary onPress={sources.cancelApproval} />}
          {sources.approval !== 'waiting' && <Button label={sources.connected ? 'Disconnect Gmail' : 'Check Gmail'} secondary disabled={busy}
            onPress={sources.connected ? sources.disconnect : sources.check} />}
        </View>
      </>}
    </View>
    <View style={[s.panel, settings.card]}>
      <View style={s.row}>
        <View style={settings.icon}><Icon name="link-outline" color={colors.green} /></View>
        <Text accessibilityRole="header" style={[s.h3, s.flex]}>AI and Server Connection</Text>
      </View>
      <View style={settings.credentials} pointerEvents={testing ? 'none' : 'auto'}>
        <Field label="Server URL" value={form.url} onChangeText={(url) => update('url', url)}
          hint="http://127.0.0.1:8787" maxLength={200} editable={!testing} />
        <Field label="Server access code" value={form.code} onChangeText={(code) => update('code', code)}
          hint="If required by your server" secret maxLength={160} editable={!testing} />
      </View>
      <Text accessibilityLiveRegion="polite" style={status?.error ? g.warning : s.caption}>
        {testing ? 'Testing connection…' : status?.text ?? (dirty ? 'Unsaved configuration' : connection.url ? savedStatus ?? 'Saved · Connection untested' : 'Offline demo')}
      </Text>
      <View style={s.actions}>
        <Button label="Test Connection" icon="pulse-outline" secondary disabled={busy || testing} onPress={() => void verify()} />
        <Button label="Save Configuration" icon="save-outline" disabled={busy || testing || running} onPress={commit} />
      </View>
      {!!savedMessage && <Text accessibilityLiveRegion="polite" style={g.success}>{savedMessage}</Text>}
      {!!message && <Text accessibilityLiveRegion="polite" style={s.caption}>{message}</Text>}
    </View>
    <View style={[s.panel, settings.card]}>
      <View style={s.row}>
        <View style={settings.icon}><Icon name="headset-outline" color={colors.green} /></View>
        <View style={s.flex}>
          <Text accessibilityRole="header" style={s.h3}>Voice and Audio</Text>
          <Text style={s.caption}>Marin · Offline recordings included</Text>
        </View>
      </View>
      <Text style={s.fieldLabel}>Form of address</Text>
      <View style={settings.addresses}>
        {(Object.keys(formsOfAddress) as Address[]).map((value) => <Pressable key={value}
          accessibilityRole="button" accessibilityState={{ selected: address === value, disabled: busy }}
          disabled={busy} onPress={() => setAddress(value)}
          style={[settings.addressButton, address === value && settings.addressSelected]}>
          <Text style={[settings.addressText, address === value && settings.addressSelectedText]}>{formsOfAddress[value]}</Text>
        </Pressable>)}
      </View>
      <Text style={s.caption}>Live briefings reuse available recordings automatically.</Text>
    </View>
    <View style={[s.panel, settings.card]}>
      <Text accessibilityRole="header" style={s.h3}>Data and API Usage</Text>
      <Text style={s.caption}>{score}</Text>
      {usage && <Text style={s.caption}>${usage.estimatedUsd.toFixed(4)} USD of ${usage.capUsd.toFixed(2)} USD reserved or spent · {usage.paidCalls} paid requests</Text>}
      <Button label={running ? 'Analyzing…' : 'Run OpenAI analysis'} icon="sparkles-outline" compact
        disabled={!connection.url || busy || running || (sources.mode !== 'demo' && !sources.connected)} onPress={analyze} />
      {running && analysis && <Text accessibilityLiveRegion="polite" style={s.caption}>{analysis.completed} of {analysis.total} emails processed</Text>}
      {live && <Button label="Use fixture decisions" secondary disabled={busy} onPress={useFixture} />}
    </View>
  </>;
}

const settings = StyleSheet.create({
  card: { padding: 15, gap: 11 },
  icon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' },
  addresses: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, backgroundColor: colors.page, borderRadius: 10, padding: 4 },
  addressButton: { flex: 1, minHeight: 42, minWidth: 56, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  addressSelected: { backgroundColor: colors.green },
  addressText: { fontSize: 13, fontWeight: '700', color: colors.green, textAlign: 'center' },
  addressSelectedText: { color: '#fff' },
  credentials: { padding: 12, gap: 11, borderRadius: 12, backgroundColor: colors.page },
});

const g = StyleSheet.create({
  briefingCalendar: { gap: 9 },
  messageSender: { flexWrap: 'wrap' },
  original: { gap: 0, borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.card, overflow: 'hidden' },
  originalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 6,
    paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.page, borderBottomWidth: 1, borderColor: colors.line },
  originalBody: { color: colors.ink, fontSize: 15, lineHeight: 23, padding: 14 },
  replyPanel: { backgroundColor: '#edf4eb' },
  replyEditor: { gap: 10, paddingTop: 6 },
  quote: { paddingLeft: 9, borderLeftWidth: 2, borderColor: '#9eb7a5', fontSize: 14, lineHeight: 22, color: colors.muted },
  message: { gap: 8, borderTopWidth: 1, borderColor: colors.line, paddingTop: 14 },
  success: { color: colors.green, fontWeight: '700', fontSize: 13 },
  warning: { color: colors.ochre, fontWeight: '700', fontSize: 13 },
  player: { borderRadius: 15, backgroundColor: colors.deep, padding: 15, gap: 8 },
  playerLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1, color: colors.light },
  playRound: { backgroundColor: colors.light, width: 44, height: 44, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  restart: { marginLeft: 'auto', width: 44, height: 44, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  playerTime: { color: '#e3efe5', fontSize: 13, fontVariant: ['tabular-nums'] },
});
