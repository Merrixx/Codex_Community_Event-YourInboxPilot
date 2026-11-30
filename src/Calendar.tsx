import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  calendarDayRange, calendarMonth, calendarWeeks, formatCalendarDay, formatDate,
  formatOverlap, formatTime, localDay, overlapTimes, type CalendarEntry, type CalendarOverlap,
} from './domain';
import { TIME_ZONE_LABEL } from './fixtures';
import { useInboxNow } from './DemoClock';
import { colors, Icon, s, SectionHeading, TextButton } from './ui';

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function eventStatus(entry: CalendarEntry) {
  if (entry.source === 'suggested') return 'Suggested from email';
  if (entry.source === 'simulated' && entry.id !== 'dinner') return 'Confirmed in demo';
  return 'On calendar';
}

export function CalendarCard({ entries, open, compact = false, today }: {
  entries: CalendarEntry[]; open: (id: string) => void; compact?: boolean; today?: string;
}) {
  return <View style={s.panel}>
    {entries.map((entry) => {
      const startDay = localDay(entry.start);
      const weekday = formatCalendarDay(startDay, { weekday: 'short' });
      const end = localDay(entry.end) === startDay ? formatTime(entry.end) : formatDate(entry.end);
      const past = !!today && calendarDayRange(entry).last < today;
      return <Pressable key={entry.id} accessibilityRole="button" onPress={() => open(entry.id)} style={[c.eventRow, past && c.pastDay]}>
        <View style={[c.dateTile, past && c.pastFill]}>
          <Text style={c.dateDay}>{weekday}</Text>
          <Text style={c.dateNumber}>{Number(startDay.slice(-2))}</Text>
        </View>
        <View style={s.flex}>
          <Text style={s.subject}>{entry.title}</Text>
          <Text style={s.caption}>{formatTime(entry.start)}–{end}{entry.location ? ` · ${entry.location}` : ''}</Text>
          {!compact && <Text style={[c.eventStatus, !past && entry.source === 'suggested' && c.suggestedText]}>
            {past ? 'Past event' : eventStatus(entry)}
          </Text>}
        </View>
        <Icon name="chevron-forward" size={16} color={colors.muted} />
      </Pressable>;
    })}
  </View>;
}

function ConflictPair({ overlap, onEvent }: {
  overlap: CalendarOverlap; onEvent: (id: string) => void;
}) {
  const { first, second } = overlap;
  return <View style={c.conflictPanel}>
    <View style={c.conflictHeader}>
      <Icon name="alert-circle-outline" size={18} color={colors.clay} />
      <Text style={[c.overlapLabel, s.flex]}>Overlap · {formatOverlap(first, second)} · {TIME_ZONE_LABEL}</Text>
    </View>
    {[first, second].map((entry, index) => <Pressable key={entry.id} accessibilityRole="button"
      onPress={() => onEvent(entry.id)} style={({ pressed }) => [c.conflictRow, pressed && c.conflictFill]}>
      <View accessible={false} aria-hidden style={c.conflictTrack}>
        <View style={[c.conflictStem, index === 0 ? c.conflictStemAfter : c.conflictStemBefore]} />
        <View style={c.conflictDot} />
      </View>
      <View style={c.conflictEvent}>
        <Text style={s.subject}>{entry.title}</Text>
        <Text style={s.caption}>{formatTime(entry.start)}–{formatTime(entry.end)}</Text>
        <Text style={c.conflictTime}>{eventStatus(entry)}</Text>
      </View>
      <View style={c.conflictChevron}><Icon name="chevron-forward" size={16} color={colors.clay} /></View>
    </Pressable>)}
  </View>;
}

export function CalendarScreen({ entries, proposals, overlaps, dismissedProposals, restore, open, wide, demo, focusDay }: {
  entries: CalendarEntry[]; proposals: CalendarEntry[]; overlaps: CalendarOverlap[]; dismissedProposals: CalendarEntry[];
  open: (id: string) => void; restore: (id: string) => void; wide: boolean; demo: boolean; focusDay?: string;
}) {
  const now = useInboxNow(demo ? 'demo' : 'gmail');
  const today = localDay(new Date(now).toISOString());
  const [selectedDay, select] = useState<string | undefined>(focusDay);
  const selected = selectedDay ?? today;
  const month = calendarMonth(selected);
  const weeks = calendarWeeks(month);
  const events = [...entries, ...proposals].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const eventDays = events.map((entry) => ({ entry, ...calendarDayRange(entry) }));
  const conflictDays = overlaps.map((pair) => ({ pair, ...calendarDayRange(overlapTimes(pair.first, pair.second)) }));
  const eventsOn = (day: string) => eventDays.filter(({ first, last }) => first <= day && day <= last).map(({ entry }) => entry);
  const conflictsOn = (day: string) => day < today ? [] : conflictDays.filter(({ first, last }) => first <= day && day <= last).map(({ pair }) => pair);
  const dayEvents = eventsOn(selected);
  const dayConflicts = conflictsOn(selected);
  const linkedIds = new Set(dayConflicts.flatMap(({ first, second }) => [first.id, second.id]));
  const otherEvents = dayEvents.filter(({ id }) => !linkedIds.has(id));
  const nextConflict = conflictDays.filter(({ first }) => first > today).sort((a, b) => a.first.localeCompare(b.first))[0];
  const monthLabel = formatCalendarDay(month, { month: 'long', year: 'numeric' });

  return <>
    <View style={[c.intro, !wide && c.mobileIntro]}>
      {wide && <Text style={s.eyebrow}>SIMULATED CALENDAR · {TIME_ZONE_LABEL.toUpperCase()}</Text>}
      <Text accessibilityRole="header" style={c.title}>Calendar</Text>
      {!wide && <Text style={[s.eyebrow, c.mobileLabel]}>SIMULATED · {TIME_ZONE_LABEL.toUpperCase()}</Text>}
    </View>
    <View style={[c.layout, wide && c.layoutWide]}>
      <View style={[s.panel, wide && c.monthWide]}>
        <View style={c.monthHeader}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => select(calendarMonth(month, -1))}
            style={c.arrow}><Icon name="chevron-back" size={19} color={colors.green} /></Pressable>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[s.h3, s.flex, c.monthTitle]}>{monthLabel}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => select(calendarMonth(month, 1))}
            style={c.arrow}><Icon name="chevron-forward" size={19} color={colors.green} /></Pressable>
        </View>
        <View style={c.weekRow}>
          {weekdays.map((day) => <Text key={day} style={c.weekLabel}>{day}</Text>)}
        </View>
        {weeks.map((week) => <View key={week[0]} style={c.weekRow}>
          {week.map((day) => {
            const inMonth = day.slice(0, 7) === month.slice(0, 7);
            const items = eventsOn(day);
            const past = day < today && items.length > 0;
            const collisions = conflictsOn(day);
            const conflictIds = new Set(collisions.flatMap(({ first, second }) => [first.id, second.id]));
            const chosen = day === selected;
            const dateLabel = formatCalendarDay(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
            const label = `${dateLabel}${day === today ? ', today' : ''}, ${items.length} ${items.length === 1 ? 'event' : 'events'}${collisions.length ? `, ${collisions.length} ${collisions.length === 1 ? 'conflict' : 'conflicts'}` : ''}`;
            return <Pressable key={day} accessibilityRole="button" accessibilityLabel={label}
              accessibilityState={{ selected: chosen }} onPress={() => select(day)}
              style={[c.day, wide && c.dayWide, !inMonth && c.adjacentDay,
                chosen && c.selectedDay, past && c.pastDay, !!collisions.length && c.conflictDay, chosen && !!collisions.length && c.selectedConflictDay]}>
              <View style={[c.dayNumberWrap, day === today && c.todayNumber, chosen && c.selectedNumber,
                chosen && !!collisions.length && c.conflictNumber]}>
                <Text style={[c.dayNumber, !inMonth && c.adjacentNumber, chosen && c.selectedNumberText]}>
                  {Number(day.slice(-2))}
                </Text>
              </View>
              {items.slice(0, 2).map((entry) => {
                const conflict = conflictIds.has(entry.id);
                const suggested = entry.source === 'suggested';
                const time = localDay(entry.start) === day ? formatTime(entry.start) : 'Ongoing';
                return <Text key={entry.id} numberOfLines={1} style={[c.eventChip, suggested && c.suggestedFill,
                  suggested && c.suggestedText, past && c.pastFill, past && c.pastText, conflict && c.conflictFill, conflict && c.conflictTime]}>
                  {time}{wide ? ` ${entry.title}` : ''}
                </Text>;
              })}
              {items.length > 2 && <Text style={c.moreEvents}>+{items.length - 2}</Text>}
            </Pressable>;
          })}
        </View>)}
        <View style={c.monthFooter}>
          <View style={c.legend}>
            <View style={c.legendItem}><View style={c.legendDot} /><Text style={c.legendText}>Scheduled</Text></View>
            <View style={c.legendItem}><View style={[c.legendDot, c.suggestedDot]} /><Text style={c.legendText}>Suggested</Text></View>
            <View style={c.legendItem}><View style={[c.legendDot, c.overlapDot]} /><Text style={c.legendText}>Overlap</Text></View>
            <View style={c.legendItem}><View style={[c.legendDot, c.pastDot]} /><Text style={c.legendText}>Past</Text></View>
          </View>
          <TextButton label="Today" icon="locate-outline" onPress={() => select(undefined)} />
        </View>
      </View>
      <View style={[c.agenda, wide && c.agendaWide]}>
        <SectionHeading title={formatCalendarDay(selected)} subtitle={`${dayEvents.length} ${dayEvents.length === 1 ? 'event' : 'events'}`} />
        {dayConflicts.length > 0 && <View style={c.conflictList}>
          <Text accessibilityRole="header" style={c.agendaHeading}>Calendar conflicts</Text>
          {dayConflicts.map((overlap) => <ConflictPair key={`${overlap.first.id}:${overlap.second.id}`}
            overlap={overlap} onEvent={open} />)}
        </View>}
        {otherEvents.length > 0 && <>
          {dayConflicts.length > 0 && <Text accessibilityRole="header" style={c.agendaHeading}>Other events</Text>}
          <CalendarCard entries={otherEvents} open={open} today={today} />
        </>}
        {!dayEvents.length && <View style={s.panel}><Text style={c.empty}>No events on this day.</Text></View>}
        {selected === today && nextConflict && <TextButton label={`Next conflict · ${formatCalendarDay(nextConflict.first)}`}
          icon="alert-circle-outline" onPress={() => select(nextConflict.first)} />}
        {dismissedProposals.length > 0 && <View style={s.block}>
          <Text accessibilityRole="header" style={c.agendaHeading}>Dismissed proposals</Text>
          {dismissedProposals.map((entry) => <TextButton key={entry.id} label={`Restore ${entry.title}`} icon="arrow-undo-outline"
            onPress={() => { restore(entry.id); select(localDay(entry.start)); }} />)}
        </View>}
      </View>
    </View>
  </>;
}

const c = StyleSheet.create({
  intro: { gap: 6, paddingBottom: 2 },
  mobileIntro: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' },
  mobileLabel: { fontSize: 10, letterSpacing: 1 },
  title: { fontSize: 35, lineHeight: 42, fontWeight: '800', color: colors.ink, letterSpacing: -1.55 },
  layout: { gap: 18 },
  layoutWide: { flexDirection: 'row', alignItems: 'flex-start' },
  monthWide: { flex: 3, minWidth: 0 },
  monthHeader: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 5 },
  monthTitle: { textAlign: 'center' },
  arrow: { minHeight: 42, minWidth: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.page, borderRadius: 8 },
  weekRow: { flexDirection: 'row' },
  weekLabel: { flex: 1, textAlign: 'center', color: colors.muted, fontSize: 11, fontWeight: '700', paddingVertical: 7, backgroundColor: '#f7f9f5' },
  day: { flex: 1, minWidth: 0, minHeight: 44, borderTopWidth: 1, borderRightWidth: StyleSheet.hairlineWidth, borderColor: colors.line, paddingHorizontal: 2, paddingVertical: 3, gap: 2 },
  dayWide: { minHeight: 72, paddingHorizontal: 4, paddingVertical: 5, gap: 3 },
  adjacentDay: { backgroundColor: '#f7f8f4' },
  selectedDay: { backgroundColor: '#eaf2e5', borderTopColor: '#80a78b' },
  pastDay: { backgroundColor: '#edf6e9' },
  pastFill: { backgroundColor: '#dcefd6' },
  pastText: { color: colors.green },
  conflictDay: { backgroundColor: '#fff5f1' },
  selectedConflictDay: { backgroundColor: '#fdeee9', borderTopColor: colors.clay },
  dayNumberWrap: { alignSelf: 'flex-start', width: 21, height: 21, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  dayNumber: { fontSize: 12, fontWeight: '700', color: colors.ink },
  adjacentNumber: { color: colors.muted },
  todayNumber: { backgroundColor: colors.light },
  selectedNumber: { backgroundColor: colors.green },
  conflictNumber: { backgroundColor: colors.clay },
  selectedNumberText: { color: colors.card },
  eventChip: { paddingHorizontal: 2, paddingVertical: 1, borderRadius: 3, color: colors.green, backgroundColor: colors.pale,
    fontSize: 9, fontWeight: '700', fontVariant: ['tabular-nums'] },
  suggestedFill: { backgroundColor: '#eee8f8' },
  suggestedText: { color: colors.purple },
  moreEvents: { paddingHorizontal: 2, color: colors.muted, fontSize: 9, fontWeight: '700' },
  monthFooter: { borderTopWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 4, paddingHorizontal: 9 },
  legend: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: 7, rowGap: 3 },
  legendItem: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  legendDot: { width: 6, height: 6, borderRadius: 4, backgroundColor: colors.green },
  suggestedDot: { backgroundColor: colors.purple },
  overlapDot: { backgroundColor: colors.clay },
  pastDot: { backgroundColor: '#92b58a' },
  legendText: { color: colors.muted, fontSize: 10, fontWeight: '600' },
  agenda: { gap: 8 },
  agendaWide: { flex: 2, minWidth: 0 },
  agendaHeading: { color: colors.ink, fontWeight: '700', fontSize: 15 },
  eventRow: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  dateTile: { width: 42, minHeight: 45, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.pale },
  dateDay: { color: colors.green, fontSize: 9, textTransform: 'uppercase', fontWeight: '800' },
  dateNumber: { color: colors.green, fontSize: 18, fontWeight: '800' },
  eventStatus: { fontSize: 12, fontWeight: '700', color: colors.green, marginTop: 2 },
  conflictList: { gap: 9 },
  conflictPanel: { borderWidth: 1, borderColor: '#d9a095', backgroundColor: '#fffafa', borderRadius: 15, overflow: 'hidden' },
  conflictHeader: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 13, paddingVertical: 9, backgroundColor: colors.rose },
  overlapLabel: { color: colors.clay, fontSize: 13, fontWeight: '800' },
  conflictRow: { flexDirection: 'row', minHeight: 61 },
  conflictTrack: { width: 38, alignItems: 'center', justifyContent: 'center' },
  conflictStem: { position: 'absolute', width: 2, left: 18, backgroundColor: colors.clay },
  conflictStemBefore: { top: 0, bottom: '50%' },
  conflictStemAfter: { top: '50%', bottom: 0 },
  conflictDot: { width: 11, height: 11, borderRadius: 6, borderWidth: 2, borderColor: colors.clay, backgroundColor: '#fffafa' },
  conflictEvent: { flex: 1, minWidth: 0, paddingVertical: 7 },
  conflictTime: { color: colors.clay, fontWeight: '700' },
  conflictFill: { backgroundColor: colors.rose },
  conflictChevron: { justifyContent: 'center', paddingHorizontal: 13 },
  empty: { padding: 15, color: colors.muted, fontSize: 14 },
});
