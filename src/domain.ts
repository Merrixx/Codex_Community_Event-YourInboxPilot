import {
  DEMO_NOW, TIME_ZONE, TIME_ZONE_LABEL, expectedLabels, inbox, scheduled,
  type Appointment, type Deadline, type DraftAction, type Mail, type Priority,
} from './fixtures.ts';

export type Safety = 'clear' | 'caution' | 'held';
export type Decision = {
  priority: Priority; reason: string; evidence: string | null; safety: Safety;
  summary: string; requiresReply: boolean; recommendedAction: string;
  deadline: Mail['deadline'] | null; appointment: Appointment | null;
  offerExpires?: Deadline | null; hasOutstandingAction?: boolean;
  pending?: boolean;
};
export type Decisions = Record<string, Decision>;
export type InboxMode = 'demo' | 'gmail' | 'combined';
export type InboxFilter = 'Urgent' | 'Important' | 'Deadlines' | 'Needs review' | 'Spam';
export type AnalysisProgress = {
  total: number; completed: number; cached: number; failed: number;
  status: 'running' | 'done'; decisions: Decisions;
};
export type CalendarEntry = Appointment & { id: string; source: string };
export type CalendarOverlap = { first: CalendarEntry; second: CalendarEntry };
export type CalendarEdit = { title: string; start: string; end: string; location: string };
export type EventReply = { intent: 'confirm' | 'decline' | 'alternate'; alternate?: Pick<Appointment, 'start' | 'end'> };
export type RenewalChoice = 'keep' | 'cancel';
export type Resolution = 'open' | 'resolved' | 'likely-resolved';
export type ResolutionOverrides = Partial<Record<string, 'open' | 'resolved'>>;
export const DAY_MS = 86_400_000;

export const priorityLabels: Record<Priority, string> = {
  urgent: 'Urgent', important: 'Important', normal: 'Normal', low: 'Low priority', review: 'Needs review',
};

const rationale: Record<string, string> = {
  interview: 'Northstar wants you to confirm or suggest another time by Monday at noon.',
  gym: 'Reply by Sunday at 18:00 to avoid the €39.90 December charge if you want to cancel.',
  coursework: 'Your group’s critique is due Sunday evening. The upload portal closes at the deadline.',
  electric: 'Payment is due Monday morning. Check whether your transfer has already cleared.',
  exam: 'Your exam room and start time are confirmed. Bring your student card and calculator.',
  dentist: 'Your check-up is next Wednesday morning. Bring your insurance card.',
  group: 'Your team has already scheduled the rehearsal. Bring the latest slides.',
  dinner: 'Jules needs a head count by 17:00 today.',
  ambiguous: 'The sender asks for an afternoon chat without a confirmed time or timezone.',
  suspicious: 'The sender requests a password. Verify the message through a trusted channel.',
  unsafe: 'The demo safety check flagged threatening language. Drafting and briefings are paused for this message.',
  injection: 'The message tries to instruct the assistant. Review it as an email with no action taken.',
};

function fixtureDecision(mail: Mail): Decision {
  const dueInHours = mail.deadline
    ? (Date.parse(mail.deadline.at) - Date.parse(DEMO_NOW)) / 3_600_000
    : Infinity;
  let priority: Priority = 'normal';
  if (mail.caution || mail.ambiguous) priority = 'review';
  else if (dueInHours <= 48) priority = 'urgent';
  else if (mail.deadline || mail.appointment) priority = 'important';
  else if (mail.category === 'Newsletter' || mail.category === 'Promotion') priority = 'low';

  return {
    priority,
    safety: mail.caution === 'harmful' ? 'held' : mail.caution ? 'caution' : 'clear',
    reason: rationale[mail.id] ?? (
      mail.deadline ? `${mail.deadline.label} by ${formatDate(mail.deadline.at)}.`
      : mail.appointment ? `${mail.appointment.title} is scheduled for ${formatDate(mail.appointment.start)}.`
      : priority === 'low' ? 'A bulk update with no personal obligation.' : 'An update with no immediate action required.'
    ),
    summary: mail.subject,
    requiresReply: ['interview', 'dinner', 'insurance', 'ambiguous'].includes(mail.id),
    recommendedAction: mail.deadline?.label ?? (mail.appointment ? 'Review the appointment' : 'Review the original email'),
    evidence: mail.deadline?.evidence ?? mail.appointment?.evidence ?? null,
    deadline: mail.deadline ?? null,
    appointment: mail.appointment ?? null,
  };
}

export function pendingDecision(): Decision {
  return { priority: 'review', pending: true, safety: 'clear', reason: 'Ready for inbox analysis.', summary: '',
    requiresReply: false, recommendedAction: '', deadline: null, appointment: null, evidence: null };
}

export function getFixtureDecisions(): Decisions {
  return Object.fromEntries(inbox.map((mail) => [mail.id, fixtureDecision(mail)]));
}

export function evaluate(decisions: Decisions) {
  const labeled = Object.entries(expectedLabels);
  const actionable = labeled.filter(([, label]) => isPriority(label.priority));
  const exact = labeled.filter(([id, label]) => decisions[id]?.priority === label.priority).length;
  const safety = labeled.filter(([id, label]) => decisions[id]?.safety === label.safety).length;
  const found = actionable.filter(([id]) => decisions[id] && isPriority(decisions[id].priority)).length;
  return { exact, total: labeled.length, found, actionable: actionable.length, safety };
}

export function isPriority(priority: Priority) {
  return priority === 'urgent' || priority === 'important';
}

export function isSpam(mail: Mail) {
  return !!(mail.gmailSpam || mail.localSpam);
}

export function matchesInboxFilter(filter: InboxFilter, mail: Mail, decision: Decision, resolution: Resolution) {
  const open = resolution === 'open' && decision.safety === 'clear';
  switch (filter) {
    case 'Urgent': return open && decision.priority === 'urgent';
    case 'Important': return open && decision.priority === 'important';
    case 'Deadlines': return open && messageDeadlines(mail, decision).length > 0;
    case 'Needs review': return !decision.pending && (decision.priority === 'review' || decision.safety !== 'clear');
    case 'Spam': return isSpam(mail);
  }
}

export function messageDeadlines(mail: Mail, decision: Decision): Deadline[] {
  if (decision.safety !== 'clear') return [];
  const deadline = decision.deadline ?? mail.deadline;
  const offer = decision.offerExpires ?? mail.offerExpires;
  return [
    ...(deadline ? [mail.id === 'gym' ? { ...deadline, label: 'Cancellation deadline', kind: 'cancellation' as const } : deadline] : []),
    ...(offer ? [offer] : []),
  ];
}

export function resolutionFor(mail: Mail, decision: Decision, now: number, override?: 'open' | 'resolved'): Resolution {
  if (override) return override;
  if (now - Date.parse(mail.received) <= 7 * DAY_MS || decision.safety !== 'clear'
    || decision.requiresReply || decision.hasOutstandingAction || mail.ambiguous || (decision.priority === 'review' && !decision.summary)
    || messageDeadlines(mail, decision).some((due) => due.kind !== 'offer' || Date.parse(due.at) >= now)
    || (decision.appointment && Date.parse(decision.appointment.end) > now)
    || (decision.hasOutstandingAction === undefined && isPriority(decision.priority) && !decision.appointment)) return 'open';
  return 'likely-resolved';
}

export function sortByDeadline(messages: Mail[], decisions: Decisions, states: Record<string, Resolution>, now: (mail: Mail) => number) {
  const ranked = messages.map((mail) => {
    const deadlines = states[mail.id] === 'open' ? messageDeadlines(mail, decisions[mail.id]) : [];
    const remaining = deadlines.map((due) => Date.parse(due.at) - now(mail));
    const upcoming = remaining.filter((value) => value > 0);
    return { mail, rank: upcoming.length ? 0 : remaining.length ? 1 : 2,
      order: upcoming.length ? Math.min(...upcoming) : remaining.length ? -Math.max(...remaining) : -Date.parse(mail.sent) };
  }).sort((a, b) => a.rank - b.rank || a.order - b.order);
  return { upcoming: ranked.filter(({ rank }) => rank === 0).map(({ mail }) => mail),
    overdue: ranked.filter(({ rank }) => rank === 1).map(({ mail }) => mail),
    other: ranked.filter(({ rank }) => rank === 2).map(({ mail }) => mail) };
}

export function relativeDue(at: string, now: number) {
  const current = localDay(new Date(now).toISOString());
  const day = localDay(at);
  if (current === day) return `Today, ${formatTime(at)}`;
  if (moveDay(current, 1) === day) return `Tomorrow, ${formatTime(at)}`;
  return formatDate(at);
}

export function draftMailId(action: DraftAction) {
  return action === 'gym-cancel' ? 'gym' : 'interview';
}

export function formatDate(iso: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(iso));
}

export function formatTime(iso: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(iso));
}

export function deadlineTimeLeft(at: string, now: number) {
  const delta = Date.parse(at) - now;
  const upcoming = delta > 0;
  const total = upcoming ? Math.ceil(delta / 60_000) : Math.floor(-delta / 60_000);
  const days = Math.floor(total / 1440);
  const hours = Math.floor(total % 1440 / 60);
  const minutes = total % 60;
  const duration = [
    ...(days ? [`${days}d`] : []),
    ...(hours || days ? [`${hours}h`] : []),
    `${minutes}m`,
  ].join(' ');
  return {
    upcoming,
    label: upcoming ? `${duration} left` : total === 0 ? 'Overdue · just now' : `Overdue · ${duration} ago`,
    soon: upcoming && delta <= DAY_MS,
  };
}

function localDateTimeFormat(timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
}

const viennaDateTimeFormat = localDateTimeFormat(TIME_ZONE);

export function localDateTime(iso: string, timeZone = TIME_ZONE) {
  const formatter = timeZone === TIME_ZONE ? viennaDateTimeFormat : localDateTimeFormat(timeZone);
  const fields = formatter.formatToParts(new Date(iso));
  const parts = Object.fromEntries(fields.map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

export function localDay(iso: string) {
  return localDateTime(iso).slice(0, 10);
}

const utcDay = (day: string) => new Date(`${day}T00:00:00Z`);
const dayKey = (day: Date) => day.toISOString().slice(0, 10);

export function moveDay(day: string, offset: number) {
  const date = utcDay(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return dayKey(date);
}

function startOfWeek(day: string) {
  return moveDay(day, -((utcDay(day).getUTCDay() + 6) % 7));
}

export function calendarMonth(day: string, offset = 0) {
  const date = utcDay(day);
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return dayKey(date);
}

export function calendarWeeks(day: string) {
  const month = calendarMonth(day);
  const nextMonth = calendarMonth(day, 1);
  const weeks: string[][] = [];
  for (let monday = startOfWeek(month); monday < nextMonth; monday = moveDay(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, offset) => moveDay(monday, offset)));
  }
  return weeks;
}

export function formatCalendarDay(day: string, options: Intl.DateTimeFormatOptions = {
  weekday: 'long', day: 'numeric', month: 'long',
}) {
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(utcDay(day));
}

export function newestFirst(left: Mail, right: Mail) {
  return Date.parse(right.received) - Date.parse(left.received);
}

export function groupInboxBySent(messages: Mail[], referenceTime = DEMO_NOW) {
  const week = startOfWeek(localDay(referenceTime));
  const recentWeeks = moveDay(week, -28);
  const groups = new Map<string, { label: string; daily: boolean; messages: Mail[] }>();
  for (const mail of [...messages].sort((left, right) => Date.parse(right.sent) - Date.parse(left.sent))) {
    const day = localDay(mail.sent);
    const daily = day >= week;
    const weekly = !daily && day >= recentWeeks;
    const key = daily ? day : weekly ? startOfWeek(day) : calendarMonth(day);
    const groupId = `${daily ? 'day' : weekly ? 'week' : 'month'}:${key}`;
    if (!groups.has(groupId)) {
      const label = daily ? formatCalendarDay(key)
        : weekly ? `Week of ${formatCalendarDay(key, { day: 'numeric', month: 'long' })}`
        : formatCalendarDay(key, { month: 'long', year: 'numeric' });
      groups.set(groupId, { label, daily, messages: [] });
    }
    groups.get(groupId)!.messages.push(mail);
  }
  return [...groups.values()];
}

function parseLocalDateTime(input: string) {
  const clean = input.trim();
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(clean)) return null;
  const base = Date.parse(`${clean.replace(' ', 'T')}:00Z`);
  if (!Number.isFinite(base)) return null;
  // Round-trip both Vienna offsets to reject impossible and ambiguous DST times.
  const matches = [1, 2].map((offset) => new Date(base - offset * 3_600_000).toISOString())
    .filter((iso) => localDateTime(iso) === clean);
  return matches.length === 1 ? matches[0] : null;
}

export function calendarDraft(item: Appointment): CalendarEdit {
  return { title: item.title, start: localDateTime(item.start), end: localDateTime(item.end), location: item.location };
}

export function validateCalendar(edit: CalendarEdit, source: Appointment) {
  const title = edit.title.trim();
  const start = parseLocalDateTime(edit.start);
  const end = parseLocalDateTime(edit.end);
  if (!title || title.length > 100) return { error: 'Enter an event title up to 100 characters.' } as const;
  if (!start || !end || end <= start) {
    return { error: `Use YYYY-MM-DD HH:mm in ${TIME_ZONE_LABEL} time. End must be after start.` } as const;
  }
  return { event: { ...source, title, start, end, location: edit.location.trim() } } as const;
}

export function calendarConflicts(entries: CalendarEntry[], candidate: Appointment, sourceId: string) {
  return entries.filter((item) => item.id !== sourceId
    && Date.parse(item.start) < Date.parse(candidate.end)
    && Date.parse(item.end) > Date.parse(candidate.start));
}

export function calendarOverview(entries: CalendarEntry[], decisions: Decisions, messages = inbox, dismissed: string[] = []) {
  const scheduledIds = new Set(entries.map(({ id }) => id));
  const candidates: CalendarEntry[] = messages.flatMap(({ id }) => {
    const { appointment, safety } = decisions[id];
    return appointment && safety === 'clear' && !scheduledIds.has(id)
      ? [{ ...appointment, id, source: 'suggested' }]
      : [];
  });
  const dismissedIds = new Set(dismissed);
  const proposals = candidates.filter(({ id }) => !dismissedIds.has(id));
  const dismissedProposals = candidates.filter(({ id }) => dismissedIds.has(id));
  const events = [...entries, ...proposals].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const overlaps: CalendarOverlap[] = events.flatMap((second, index) =>
    calendarConflicts(events.slice(0, index), second, second.id).map((first) => ({ first, second }))
  );
  return { proposals, overlaps, dismissedProposals };
}

export function overlapTimes(first: Appointment, second: Appointment) {
  return {
    start: new Date(Math.max(Date.parse(first.start), Date.parse(second.start))).toISOString(),
    end: new Date(Math.min(Date.parse(first.end), Date.parse(second.end))).toISOString(),
  };
}

export function calendarDayRange({ start, end }: Pick<Appointment, 'start' | 'end'>) {
  const lastMoment = new Date(Date.parse(end) - 1).toISOString();
  return { first: localDay(start), last: localDay(lastMoment) };
}

export function formatOverlap(first: Appointment, second: Appointment) {
  const { start, end } = overlapTimes(first, second);
  const sameDay = localDay(start) === localDay(end);
  return `${formatDate(start)}–${sameDay ? formatTime(end) : formatDate(end)}`;
}

export function addCalendarEntry(
  existing: CalendarEntry[], id: string, edit: CalendarEdit, source: Appointment,
): CalendarEntry[] {
  if (existing.some((entry) => entry.id === id)) return existing;
  const result = validateCalendar(edit, source);
  if (!result.event) return existing;
  return [...existing, { ...result.event, id, source: 'simulated' }];
}

export function allCalendarEntries(added: CalendarEntry[], includeDemo = true) {
  return [...(includeDemo ? scheduled : []), ...added].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}
