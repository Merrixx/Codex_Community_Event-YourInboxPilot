import { formatCalendarDay, isPriority, localDay, moveDay, type CalendarEntry, type Decisions } from './domain.ts';
import { TIME_ZONE, TIME_ZONE_LABEL, type Mail } from './fixtures.ts';
import { appointmentAction } from './scheduling.ts';

export const formsOfAddress = {
  sir: 'Sir',
  maam: 'Ma’am',
  malik: 'Malik',
  none: 'No title',
} as const;

export type Address = keyof typeof formsOfAddress;
export const defaultAddress: Address = 'sir';

export const voiceTemplates = {
  'greet-sir': 'Good morning, Sir.',
  'greet-maam': "Good morning, ma'am.",
  'greet-malik': 'Good morning, Malik.',
  'greet-none': 'Good morning.',
  count: 'You have three important updates today.',
  application: 'First, your job application.',
  interview: "Good news. You've been invited to an interview.",
  membership: 'Your membership is approaching its renewal date.',
  payment: "There's also an outstanding payment.",
  deadline: "Here's the deadline to keep in mind.",
  conflict: "There's a calendar conflict.",
  conclusion: 'Shall we go through them together?',
} as const;

export type VoiceLine = { kind: 'static' | 'detail'; id: string; text: string };
export type CalendarBriefing = { today: string; events: { title: string; start: string; proposed: boolean }[]; remaining: number };
export const MAX_SPOKEN_EVENTS = 10;
const BRIEFING_DAYS = 2;
type TemplateId = keyof typeof voiceTemplates;

const fixed = (id: TemplateId): VoiceLine => ({ kind: 'static', id, text: voiceTemplates[id] });
const detail = (id: string, text: string): VoiceLine => ({ kind: 'detail', id, text });

export const staticVoiceLines = (Object.keys(voiceTemplates) as TemplateId[]).map(fixed);

export function isAddress(value: unknown): value is Address {
  return typeof value === 'string' && Object.hasOwn(formsOfAddress, value);
}

export function buildBriefing(address: Address) {
  const lines = [
    fixed(`greet-${address}`),
    fixed('count'),
    fixed('application'),
    fixed('interview'),
    // Keep the script aligned with the four prerecorded demo briefings.
    detail('interview-time', 'Northstar Studio proposed Tuesday, December first, at two p.m. Berlin time. Reply by noon Monday.'),
    fixed('conflict'),
    detail('overlap', 'Your capstone rehearsal ends at two fifteen.'),
    fixed('membership'),
    detail('gym-terms', 'Motion Gym renews December third at thirty-nine euros and ninety cents a month.'),
    fixed('deadline'),
    detail('gym-deadline', 'Reply by six p.m. Sunday to cancel.'),
    fixed('payment'),
    detail('electric-balance', 'Havel Energy is waiting on twenty-seven euros and sixty cents by nine a.m. Monday.'),
    fixed('conclusion'),
  ];
  return {
    title: 'Morning briefing',
    updateIds: ['interview', 'gym', 'electric'],
    sourceIds: ['interview', 'gym', 'electric', 'group'],
    lines,
    script: lines.map((line) => line.text).join(' '),
  };
}
const spokenClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE, month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h23',
});
const units = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty'];
const dayOrdinals = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth',
  'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth'];

function speakNumber(value: number): string {
  return value < 20 ? units[value] : tens[Math.floor(value / 10)] + (value % 10 ? ' ' + units[value % 10] : '');
}

function speakDate(iso: string) {
  const date = Object.fromEntries(spokenClock.formatToParts(new Date(iso)).map(({ type, value }) => [type, value]));
  const hour = Number(date.hour);
  const minute = Number(date.minute);
  const day = Number(date.day);
  const ordinal = day <= 20 ? dayOrdinals[day] : day === 30 ? 'thirtieth' : `${tens[Math.floor(day / 10)]} ${dayOrdinals[day % 10]}`;
  const suffix = hour >= 12 ? 'p.m.' : 'a.m.';
  const time = speakNumber(hour % 12 || 12) + (minute ? (minute < 10 ? ' oh ' : ' ') + speakNumber(minute) : '');
  return `${date.month} ${ordinal} at ${time} ${suffix} ${TIME_ZONE_LABEL} time.`;
}

function startsInBriefingWindow(start: string, today: string) {
  const day = localDay(start);
  return day >= today && day <= moveDay(today, BRIEFING_DAYS);
}

export function briefingEvents(entries: CalendarEntry[], today: string) {
  return entries.filter(({ start }) => startsInBriefingWindow(start, today))
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

export function calendarBriefing(events: CalendarEntry[], today: string): CalendarBriefing {
  return { today, events: events.slice(0, MAX_SPOKEN_EVENTS).map(({ title, start, source }) => ({
    title: title.trim(), start, proposed: source === 'suggested',
  })), remaining: Math.max(0, events.length - MAX_SPOKEN_EVENTS) };
}

export function addCalendarBriefing(address: Address, email: ReturnType<typeof buildBriefing>, agenda: CalendarBriefing) {
  const calendarDays = new Map<string, string[]>();
  for (const { title, start, proposed } of agenda.events) {
    if (!startsInBriefingWindow(start, agenda.today)) continue;
    const day = localDay(start);
    const titles = calendarDays.get(day) ?? [];
    titles.push(`${proposed ? 'proposed ' : ''}${title.replace(/\s+/g, ' ').split(' ').slice(0, 6).join(' ')}`);
    calendarDays.set(day, titles);
  }
  if (!calendarDays.size) return email;
  const weekdays = [...calendarDays].map(([day, titles]) => {
    const label = day === agenda.today ? 'Today' : day === moveDay(agenda.today, 1) ? 'Tomorrow'
      : formatCalendarDay(day, { weekday: 'long' });
    return `${label}: ${titles.join(' and ')}.`;
  });
  const highlights = agenda.remaining ? ' Open the calendar list for the remaining events.' : '';
  const lines = email.lines.length ? email.lines.slice(0, -1) : [fixed(`greet-${address}`)];
  for (let day = 0; day < weekdays.length; day += 2) {
    const introduction = day === 0 ? 'Here’s your calendar for today and the next two days. ' : '';
    const following = day + 2 >= weekdays.length ? highlights : '';
    lines.push(detail(`calendar-window-${day}`, `${introduction}${weekdays.slice(day, day + 2).join(' ')}${following}`));
  }
  lines.push(fixed('conclusion'));
  return { ...email, lines, script: lines.map(({ text }) => text).join(' ') };
}

export function buildPersonalBriefing(address: Address, messages: Mail[], decisions: Decisions, handled: string[] = [], today?: string) {
  const selected = messages.filter(({ id, received }) => {
    const decision = decisions[id];
    if (!decision || decision.safety !== 'clear' || !isPriority(decision.priority) || handled.includes(id)) return false;
    if (!today) return true;
    const receivedDay = localDay(received);
    const recent = receivedDay >= moveDay(today, -BRIEFING_DAYS) && receivedDay <= today;
    const dueSoon = decision.deadline && startsInBriefingWindow(decision.deadline.at, today);
    const appointmentSoon = decision.appointment && startsInBriefingWindow(decision.appointment.start, today);
    if (decision.appointment && !appointmentSoon && !dueSoon && !decision.requiresReply && !decision.hasOutstandingAction) return false;
    return recent || dueSoon || appointmentSoon;
  }).sort((a, b) => Number(decisions[b.id].priority === 'urgent') - Number(decisions[a.id].priority === 'urgent')
    || Date.parse(b.received) - Date.parse(a.received)).slice(0, 3);
  const sentence = (text: string, limit: number) => {
    const value = text.trim().split(/\s+/).slice(0, limit).join(' ').replace(/[,;:]$/, '');
    return value && (/[.!?]$/.test(value) ? value : value + '.');
  };
  const lines = selected.length ? [fixed(`greet-${address}`)] : [];
  if (selected.length === 3) lines.push(fixed('count'));
  for (const [index, mail] of selected.entries()) {
    const decision = decisions[mail.id];
    const subjectAndSummary = `${mail.subject} ${decision.summary}`.toLowerCase();
    if (decision.appointment && /interview/.test(subjectAndSummary) && /invite|invitation/.test(subjectAndSummary)) lines.push(fixed('interview'));
    else if (/renew/.test(subjectAndSummary) && /membership|subscription/.test(subjectAndSummary)) lines.push(fixed('membership'));
    else if (index > 0 && /payment due|outstanding (payment|balance)/.test(subjectAndSummary) && decision.deadline) lines.push(fixed('payment'));
    else if (index === 0 && /job application/.test(subjectAndSummary)) lines.push(fixed('application'));
    else if (decision.deadline) lines.push(fixed('deadline'));
    const parts = [sentence(decision.summary || mail.subject, 12), sentence(decision.reason, 8),
      sentence(appointmentAction(mail, decision.appointment, decision.recommendedAction), 8)].filter(Boolean);
    const dates = [
      decision.appointment && (!today || startsInBriefingWindow(decision.appointment.start, today)) && `Starts ${speakDate(decision.appointment.start)}`,
      decision.deadline && `Due ${speakDate(decision.deadline.at)}`,
    ].filter(Boolean);
    const unique = new Map(parts.map((line) => [line.toLowerCase(), line]));
    lines.push(detail('update-' + mail.id, [...unique.values(), ...dates].join(' ')));
  }
  if (lines.length) lines.push(fixed('conclusion'));
  const sourceIds = selected.map(({ id }) => id);
  return { title: 'Morning briefing', updateIds: sourceIds, sourceIds, lines, script: lines.map(({ text }) => text).join(' ') };
}
