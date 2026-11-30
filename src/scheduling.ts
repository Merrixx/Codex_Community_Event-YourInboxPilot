import type { Appointment, Mail } from './fixtures.ts';

type SchedulePolicy = 'booking' | 'exam' | 'set' | 'flexible';

const transport = /\b(?:train|rail|flight|ferry)\b/i;
const bookingSubject = /\b(?:train|rail|flight|ferry|bus|coach)\s+(?:to|from|ticket|booking|reservation|departure|confirmation)\b/i;
const exam = /\b(?:exam|examination|final assessment)\b/i;
const fixedSlot = /\b(?:no (?:other|alternative|alternate) (?:times?|slots?)|only (?:available )?(?:slot|time)|fixed (?:time|slot)|(?:cannot|can['’]t|may not) (?:be )?(?:rescheduled?|mov(?:e|ed)|chang(?:e|ed)))\b/i;
const alternative = /\b(?:(?:suggest|propose|offer) (?:another|an alternative|a different) (?:time|slot|appointment)|(?:you may|you can|we can|happy to) reschedule|if (?:this|the) (?:time|slot) (?:does not|doesn['’]t|won['’]t) work,?\s+(?:please )?(?:reply|contact|let us know|let me know))\b/i;
const selfService = /\breschedule (?:online|through|via|using|in (?:the|your))\b/i;

export function schedulePolicy(mail?: Pick<Mail, 'subject' | 'body'>, appointment?: Pick<Appointment, 'title'> | null): SchedulePolicy | undefined {
  const subject = mail?.subject ?? '';
  const title = appointment?.title ?? '';
  if (transport.test(title) || bookingSubject.test(`${subject}\n${title}`)) return 'booking';
  if (exam.test(subject) || exam.test(title)) return 'exam';
  const evidence = `${subject}\n${mail?.body ?? ''}`;
  if (fixedSlot.test(evidence) || selfService.test(evidence)) return 'set';
  if (alternative.test(evidence)) return 'flexible';
  if (appointment || /\b(?:interview|appointment|meeting|rehearsal)\b/i.test(subject)) return 'set';
}

export function suggestsNewTime(text: string) {
  return /\b(?:reschedul(?:e|es|ing)|(?:another|a different|an alternative|an earlier|a later|a new) (?:time|slot|date|appointment)|(?:move|change|shift|postpone|push back) (?:it|our|your|this|the) (?:\w+\s+){0,3}(?:time|slot|appointment|interview|meeting|exam|train|flight|booking|reservation|rehearsal)|(?:move|shift) (?:it|this|that) to|(?:meet|call|interview|schedule)\b[^.!?\n]{1,55}\binstead)\b/i.test(text);
}

export function scheduleGuidance(policy: Exclude<SchedulePolicy, 'flexible'>) {
  switch (policy) {
    case 'booking': return 'Check the carrier’s rebooking options if needed.';
    case 'exam': return 'Check the exam office’s attendance policy.';
    case 'set': return 'Review the scheduled time before confirming.';
  }
}

export function appointmentAction(mail: Mail, appointment: Appointment | null, action: string) {
  const policy = schedulePolicy(mail, appointment);
  return policy && policy !== 'flexible' && suggestsNewTime(action) ? scheduleGuidance(policy) : action;
}
