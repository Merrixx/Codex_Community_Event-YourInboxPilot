import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  DEMO_NOW, expectedLabels, fixtureDrafts, inbox, mailById, renewal,
} from '../src/fixtures.ts';
import {
  addCalendarEntry, allCalendarEntries, calendarConflicts, calendarDayRange, calendarDraft, calendarOverview, calendarWeeks, deadlineTimeLeft,
  evaluate, getFixtureDecisions, groupInboxBySent, localDay, messageDeadlines, relativeDue, resolutionFor, sortByDeadline, validateCalendar,
} from '../src/domain.ts';
import { briefingEvents, buildBriefing, buildPersonalBriefing, defaultAddress, formsOfAddress, staticVoiceLines } from '../src/voice.ts';
import { appointmentAction, schedulePolicy, suggestsNewTime } from '../src/scheduling.ts';
import { unpackWav } from '../server/pcm.mjs';
import { AUDIO_SAMPLE_RATE } from '../server/providers.mjs';

const decisions = getFixtureDecisions();

test('the 30 independent expected labels match the fixture baseline', () => {
  assert.equal(inbox.length, 30);
  assert.equal(new Set(inbox.map(({ id }) => id)).size, 30);
  assert.equal(Object.keys(expectedLabels).length, 30);
  assert.deepEqual(evaluate(decisions), { exact: 30, total: 30, found: 11, actionable: 11, safety: 30 });
  for (const mail of inbox) {
    assert.match(mail.address, /\.example$/);
    for (const fact of [mail.deadline, mail.appointment]) {
      if (fact) assert.ok(mail.body.includes(fact.evidence), mail.id);
    }
  }
  assert.equal(inbox.filter(({ thread }) => thread === 'northstar').length, 2);
});

test('A: interview has source evidence, a conflict and one editable calendar entry', () => {
  const decision = decisions.interview;
  assert.equal(decision.priority, 'important');
  assert.equal(decision.deadline.at, '2026-11-30T12:00:00+01:00');
  const draft = calendarDraft(decision.appointment);
  assert.equal(draft.start, '2026-12-01 14:00');
  assert.deepEqual(calendarConflicts(allCalendarEntries([]), decision.appointment, 'interview').map(({ id }) => id), ['group']);
  assert.ok(validateCalendar({ ...draft, end: draft.start }, decision.appointment).error);
  assert.ok(validateCalendar({ ...draft, start: '2026-12-01 25:00' }, decision.appointment).error);
  const edited = { ...draft, title: 'Northstar interview' };
  const saved = addCalendarEntry([], 'interview', edited, decision.appointment);
  assert.equal(saved[0].source, 'simulated');
  assert.equal(saved[0].title, 'Northstar interview');
  assert.equal(addCalendarEntry(saved, 'interview', edited, decision.appointment).length, 1);
  assert.match(fixtureDrafts['interview-confirm'], /Tuesday, December 1 at 14:00 CET/);
  assert.match(fixtureDrafts['interview-reschedule'], /existing commitment/);
});

test('both demo calendar months have appointments each week and preserve three linked conflicts', () => {
  const entries = allCalendarEntries([]);
  assert.equal(entries.length, 39);
  assert.equal(new Set(entries.map(({ id }) => id)).size, entries.length);
  assert.ok(entries.every(({ start, end }) => Date.parse(end) > Date.parse(start)));
  assert.equal(entries.filter(({ end }) => Date.parse(end) < Date.parse(DEMO_NOW)).length, 14);
  const scheduledDays = new Set(entries.map(({ start }) => localDay(start)));
  for (const month of ['2026-11-01', '2026-12-01']) {
    assert.ok(calendarWeeks(month).every((week) => week.some((day) => day.slice(0, 7) === month.slice(0, 7) && scheduledDays.has(day))));
  }
  assert.equal(entries.filter(({ start }) => start >= '2026-12-16').length, 6);
  assert.deepEqual(allCalendarEntries([], false), []);
  const { overlaps } = calendarOverview(entries, decisions);
  assert.deepEqual(overlaps.map(({ first, second }) => [first.id, second.id]), [
    ['group', 'interview'], ['train', 'volunteer-orientation'], ['research-workshop', 'maintenance-visit'],
  ]);
});

test('only explicit scheduling flexibility permits an alternate time', () => {
  assert.equal(schedulePolicy(mailById.train, decisions.train.appointment), 'booking');
  assert.equal(schedulePolicy(mailById.exam, decisions.exam.appointment), 'exam');
  assert.equal(schedulePolicy(mailById.interview, decisions.interview.appointment), 'flexible');
  const fixedInterview = { ...mailById.interview, body: 'Please confirm by Friday. This is the only available slot.' };
  assert.equal(schedulePolicy(fixedInterview, decisions.interview.appointment), 'set');
  const change = 'Ask to move the interview to another time.';
  assert.ok(suggestsNewTime(change));
  assert.match(appointmentAction(fixedInterview, decisions.interview.appointment, change), /Review the scheduled time/);
  assert.equal(appointmentAction(mailById.interview, decisions.interview.appointment, change), change);
  assert.match(appointmentAction(mailById.train, decisions.train.appointment, 'Reschedule the departure.'), /rebooking options/);
  assert.equal(appointmentAction(mailById.exam, decisions.exam.appointment, 'Bring your student card.'), 'Bring your student card.');
});

test('B: the opt-out deadline is separate from renewal and the cancellation draft is grounded', () => {
  assert.equal(decisions.gym.priority, 'urgent');
  assert.equal(decisions.gym.deadline.at, '2026-11-29T18:00:00+01:00');
  assert.equal(decisions.gym.appointment, null);
  assert.ok(mailById.gym.body.includes(renewal.renews));
  assert.match(renewal.keep, /No reply needed/);
  assert.match(fixtureDrafts['gym-cancel'], /MG-48216/);
});

test('deadline countdown uses whole minutes and still distinguishes upcoming and overdue', () => {
  const due = decisions.gym.deadline.at;
  assert.deepEqual(deadlineTimeLeft(due, Date.parse('2026-11-28T09:00:00+01:00')), {
    upcoming: true, label: '1d 9h 0m left', soon: false,
  });
  assert.deepEqual(deadlineTimeLeft(due, Date.parse(due) - 1), { upcoming: true, label: '1m left', soon: true });
  assert.deepEqual(deadlineTimeLeft(due, Date.parse(due)), { upcoming: false, label: 'Overdue · just now', soon: false });
  assert.equal(deadlineTimeLeft(due, Date.parse(due) + 2 * 3600000).label, 'Overdue · 2h 0m ago');
  assert.equal(relativeDue('2026-10-25T00:30:00Z', Date.parse('2026-10-24T22:10:00Z')), 'Today, 02:30');
});

test('deadline ordering follows the clock and resolution preserves older obligations', () => {
  const now = Date.parse('2026-11-28T09:00:00+01:00');
  const old = { ...mailById.interview, received: '2026-11-01T09:00:00+01:00' };
  assert.equal(resolutionFor(old, decisions.interview, now), 'open');
  assert.equal(resolutionFor(mailById.campaign, decisions.campaign, now), 'likely-resolved');
  assert.equal(resolutionFor(mailById.campaign, decisions.campaign, now, 'open'), 'open');
  const states = { interview: 'open', gym: 'open', dinner: 'resolved' };
  assert.deepEqual(sortByDeadline([old, mailById.gym, mailById.dinner], decisions, states, () => now).upcoming.map(({ id }) => id), ['gym', 'interview']);
  const later = now + 34 * 3600000;
  const sorted = sortByDeadline([old, mailById.gym], decisions, states, () => later);
  assert.deepEqual(sorted.upcoming.map(({ id }) => id), ['interview']);
  assert.deepEqual(sorted.overdue.map(({ id }) => id), ['gym']);
  assert.deepEqual(messageDeadlines(mailById.gym, { ...decisions.gym, offerExpires: {
    at: '2026-11-30T18:00:00+01:00', evidence: 'Fixture for timer composition', kind: 'offer', label: 'Offer expires',
  } }).map(({ label }) => label), ['Cancellation deadline', 'Offer expires']);
});

test('calendar weeks start Monday and events ending at midnight stay on the previous day', () => {
  const weeks = calendarWeeks('2026-12-01');
  assert.ok(weeks.every((week) => week.length === 7));
  assert.equal(weeks[0][0], '2026-11-30');
  assert.equal(weeks.at(-1).at(-1), '2027-01-03');
  assert.deepEqual(calendarDayRange({
    start: '2026-12-01T23:00:00+01:00', end: '2026-12-02T00:00:00+01:00',
  }), { first: '2026-12-01', last: '2026-12-01' });
});

test('the inbox groups Vienna send dates by current-week day, recent week and archived month', () => {
  const groups = groupInboxBySent(inbox);
  assert.match(groups[0].label, /^Saturday,? 28 November$/);
  assert.equal(groups[0].messages[0].id, 'interview');
  assert.deepEqual(groups.filter(({ daily }) => !daily).map(({ label }) => label), [
    'Week of 16 November', 'Week of 9 November', 'Week of 2 November', 'October 2026', 'September 2026',
  ]);
  assert.equal(groups.flatMap(({ messages }) => messages).length, 30);
  assert.match(groupInboxBySent([{ ...mailById.cloud, sent: '2026-11-22T23:30:00Z' }])[0].label, /^Monday,? 23 November$/);
});

test('C: the playable bundled template briefing has three updates and cites the overlap', () => {
  const briefing = buildBriefing(defaultAddress);
  assert.deepEqual(briefing.updateIds, ['interview', 'gym', 'electric']);
  assert.equal(briefing.sourceIds.length, 4);
  for (const id of briefing.sourceIds) {
    assert.ok(['urgent', 'important'].includes(decisions[id].priority));
    assert.equal(decisions[id].safety, 'clear');
  }
  assert.match(briefing.script, /^Good morning, Sir\. You have three important updates today\./);
  assert.match(briefing.script, /Northstar Studio.*calendar conflict.*Motion Gym.*Havel Energy/);
  assert.equal(briefing.lines.filter(({ kind }) => kind === 'detail').length, 5);
  assert.equal(briefing.lines.filter(({ kind }) => kind === 'static').length, 9);
  assert.equal(staticVoiceLines.length, 12);
  for (const address of Object.keys(formsOfAddress)) {
    const path = new URL(`../assets/briefing-${address}.wav`, import.meta.url);
    const pcm = unpackWav(readFileSync(path), AUDIO_SAMPLE_RATE);
    assert.ok(pcm.length > 40 * AUDIO_SAMPLE_RATE * 2);
    assert.ok(pcm.length < 65 * AUDIO_SAMPLE_RATE * 2);
    assert.deepEqual(buildBriefing(address).lines.slice(1), briefing.lines.slice(1));
  }
});

test('the briefing uses Vienna dates, includes upcoming obligations, and ends the calendar at day two', () => {
  const markers = [
    { id: 'yesterday', start: '2026-11-27T22:59:59Z' },
    { id: 'today', start: '2026-11-27T23:00:00Z' },
    { id: 'day-two', start: '2026-11-30T22:59:59Z' },
    { id: 'day-three', start: '2026-11-30T23:00:00Z' },
  ];
  assert.deepEqual(briefingEvents(markers, '2026-11-28').map(({ id }) => id), ['today', 'day-two']);
  const laterExam = buildPersonalBriefing('sir', [mailById.exam], decisions, [], '2026-11-28');
  assert.deepEqual(laterExam.sourceIds, []);
  assert.deepEqual(buildPersonalBriefing('sir', [mailById.exam], decisions, [], '2026-12-08').sourceIds, ['exam']);
  assert.deepEqual(buildPersonalBriefing('sir', [mailById.insurance], decisions, [], '2026-12-05').sourceIds, ['insurance']);
});

test('unclear dates and untrusted instructions never yield calendar proposals', () => {
  for (const id of ['ambiguous', 'unsafe', 'suspicious', 'injection']) {
    assert.equal(decisions[id].priority, 'review');
    assert.equal(decisions[id].appointment, null);
  }
  assert.equal(decisions.unsafe.safety, 'held');
  assert.equal(decisions.suspicious.safety, 'caution');
});
