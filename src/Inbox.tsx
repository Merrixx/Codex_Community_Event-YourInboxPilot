import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  formatDate, formatTime, groupInboxBySent, localDay, matchesInboxFilter, messageDeadlines, newestFirst, sortByDeadline,
  type Decisions, type InboxFilter, type InboxMode, type Resolution,
} from './domain';
import { useInboxNow } from './DemoClock';
import type { Mail } from './fixtures';
import { Button, colors, Icon, MailRow, s, type IconName } from './ui';

const categories: { name: InboxFilter; icon: IconName }[] = [
  { name: 'Urgent', icon: 'flash-outline' },
  { name: 'Important', icon: 'flag-outline' },
  { name: 'Deadlines', icon: 'time-outline' },
  { name: 'Needs review', icon: 'shield-checkmark-outline' },
  { name: 'Spam', icon: 'alert-circle-outline' },
];
const orders = ['Deadlines first', 'Newest'] as const;

export function InboxScreen({ messages, mode, decisions, filters, setFilters, open, resolutions, selection, wide, connection, progress, status }: {
  decisions: Decisions; filters: InboxFilter[]; setFilters: (filters: InboxFilter[]) => void; open: (id: string) => void;
  resolutions: Record<string, Resolution>; messages: Mail[]; mode: InboxMode;
  wide: boolean; connection?: ReactNode; progress?: ReactNode; status?: string;
  selection: { ids: string[]; disabled: boolean; toggle: (id: string) => void; set: (ids: string[]) => void;
    clear: () => void; analyze?: () => void; connect: () => void };
}) {
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<typeof orders[number]>('Deadlines first');
  const demoNow = useInboxNow();
  const liveNow = useInboxNow('gmail');
  const now = { demo: demoNow, gmail: liveNow };
  const today = { demo: localDay(new Date(demoNow).toISOString()), gmail: localDay(new Date(liveNow).toISOString()) };
  const search = query.trim().toLowerCase();
  const newest = order === 'Newest';
  const singleFilter = filters.length === 1 ? filters[0] : undefined;
  const title = singleFilter ?? (newest && !filters.length ? 'Newest' : 'Inbox');
  const itemName = singleFilter === 'Deadlines' ? 'open deadline' : singleFilter === 'Urgent' ? 'urgent message' : 'message';
  const searched = search ? messages.filter((mail) => `${mail.subject} ${mail.name} ${mail.address} ${mail.body}`.toLowerCase().includes(search)) : messages;
  const visible = filters.length ? searched.filter((mail) => filters.some((filter) => matchesInboxFilter(filter, mail, decisions[mail.id], resolutions[mail.id]))) : searched;
  const visibleIds = new Set(visible.map(({ id }) => id));
  const hiddenSelection = selection.ids.filter((id) => !visibleIds.has(id)).length;
  const referenceTime = new Date(mode === 'demo' ? demoNow : liveNow).toISOString();
  let groups: ReturnType<typeof groupInboxBySent>;
  if (newest) {
    groups = [{ label: '', daily: false, messages: [...visible].sort(newestFirst) }];
  } else {
    const { upcoming, overdue, other } = sortByDeadline(visible, decisions, resolutions, (mail) => mail.source === 'demo' ? demoNow : liveNow);
    groups = [
      ...(upcoming.length ? [{ label: 'Upcoming deadlines', daily: false, messages: upcoming }] : []),
      ...(overdue.length ? [{ label: 'Overdue deadlines', daily: false, messages: overdue }] : []),
      ...groupInboxBySent(other, referenceTime),
    ];
  }

  return <>
    <View style={i.heading}>
      <View style={i.headingIcon}><Icon name="mail-outline" color={colors.green} size={25} /></View>
      <Text accessibilityRole="header" style={i.title}>{title}</Text>
    </View>
    <View style={[i.layout, wide && i.layoutWide]}>
      <View style={[i.rail, wide && i.railWide]}>
        <View style={i.filterCard}>
          <View style={i.filterHeader}>
            <Icon name="options-outline" color={colors.green} size={17} />
            <Text accessibilityRole="header" style={s.fieldLabel}>Filters</Text>
          </View>
          <View style={[i.filterList, wide && i.filterListWide]}>
            <Pressable accessibilityRole="button" accessibilityLabel="All mail" onPress={() => setFilters([])}
              style={[i.filter, !wide && i.filterNarrow, !filters.length && i.filterActive]}>
              <Icon name="albums-outline" size={17} color={colors.green} />
              <Text style={[i.filterLabel, s.flex]}>All mail</Text>
              <Text style={i.filterCount}>{searched.length}</Text>
            </Pressable>
            {categories.map(({ name, icon }) => {
              const checked = filters.includes(name);
              const count = searched.filter((mail) => matchesInboxFilter(name, mail, decisions[mail.id], resolutions[mail.id])).length;
              return <Pressable key={name} accessibilityRole="checkbox" accessibilityLabel={name} aria-checked={checked}
                onPress={() => setFilters(checked ? filters.filter((value) => value !== name) : [...filters, name])}
                style={[i.filter, !wide && i.filterNarrow, checked && i.filterActive]}>
                <Icon name={checked ? 'checkmark-circle' : icon} size={17} color={checked ? colors.green : colors.muted} />
                <Text style={[i.filterLabel, s.flex, checked && i.filterLabelActive]}>{name}</Text>
                <Text style={i.filterCount}>{count}</Text>
              </Pressable>;
            })}
          </View>
        </View>
      </View>
      <View style={[i.list, wide && s.flex]}>
        <View style={[i.toolbar, wide && i.toolbarWide]}>
          <View style={[i.search, wide && s.flex]}>
            <Icon name="search-outline" size={19} color={colors.muted} />
            <TextInput accessibilityLabel="Search inbox" value={query} onChangeText={setQuery} placeholder="Search inbox"
              placeholderTextColor={colors.muted} style={i.searchInput} />
            {!!query && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} style={i.clearSearch}>
              <Icon name="close-circle-outline" color={colors.muted} size={19} />
            </Pressable>}
          </View>
          <View accessibilityRole="tablist" accessibilityLabel="Message order" style={i.orders}>
            {orders.map((value) => <Pressable key={value} accessibilityRole="tab" aria-selected={order === value}
              onPress={() => setOrder(value)} style={[i.order, !wide && s.flex, order === value && i.orderActive]}>
              <Text style={[i.filterLabel, order === value && i.filterLabelActive]}>{value}</Text>
            </Pressable>)}
          </View>
        </View>
        {connection}
        {(selection.ids.length > 0 || selection.analyze) && <View style={i.selectionPanel}>
          <View style={i.selectionHeading}>
            <Icon name="sparkles-outline" size={17} color={colors.green} />
            <Text style={s.fieldLabel} accessibilityLiveRegion="polite">{selection.ids.length} selected</Text>
            {hiddenSelection > 0 && <Text style={s.caption}>· {hiddenSelection} outside this view</Text>}
          </View>
          {!!selection.ids.length && selection.analyze && <Text style={s.caption}>Analyze selected sends these messages to OpenAI.</Text>}
          <View style={s.actions}>
            {selection.analyze ? <Button label="Analyze selected" disabled={selection.disabled || !selection.ids.length} onPress={selection.analyze} />
              : <Button label="Connect AI" onPress={selection.connect} />}
            <Button label="Select newest 5" secondary disabled={selection.disabled || !visible.length}
              onPress={() => selection.set([...visible].sort(newestFirst).slice(0, 5).map(({ id }) => id))} />
            {!!selection.ids.length && <Button label="Clear selection" secondary disabled={selection.disabled} onPress={selection.clear} />}
          </View>
        </View>}
        {!!status && <Text accessibilityLiveRegion="polite" style={s.caption}>{status}</Text>}
        {progress}
        <View style={i.results}>
          <Text style={i.resultsCount} accessibilityLiveRegion="polite">{visible.length} {itemName}{visible.length === 1 ? '' : 's'}</Text>
          {filters.length > 1 && <Text style={s.caption}>Matches any selected filter</Text>}
        </View>
        {visible.length ? groups.map(({ label, daily, messages: grouped }) => {
          const upcoming = label === 'Upcoming deadlines';
          const overdue = label === 'Overdue deadlines';
          return <View key={label || 'newest'} style={i.group}>
            {!!label && <View style={[i.groupHeading, upcoming && i.upcoming, overdue && i.overdue]}>
              <Icon name={upcoming ? 'time-outline' : overdue ? 'alert-circle-outline' : 'calendar-outline'}
                size={17} color={overdue ? colors.clay : colors.green} />
              <Text accessibilityRole="header" style={[i.groupTitle, overdue && i.overdueTitle]}>{label}</Text>
              <Text style={i.filterCount}>{grouped.length}</Text>
            </View>}
            {grouped.map((mail, index) => {
              const checked = selection.ids.includes(mail.id);
              const decision = decisions[mail.id];
              const resolution = resolutions[mail.id];
              const deadlines = messageDeadlines(mail, decision);
              const earlier = deadlines.length ? deadlines.every(({ at }) => localDay(at) < today[mail.source])
                : localDay(mail.received) < today[mail.source];
              const overdue = resolution === 'open' && deadlines.some(({ at, kind }) => kind !== 'offer' && Date.parse(at) <= now[mail.source]);
              return <View key={mail.id} style={[i.message, (index > 0 || !!label) && i.messageRule,
                earlier && i.messageEarlier, overdue && i.messageOverdue, checked && i.messageSelected]}>
                <Pressable accessibilityRole="checkbox" accessibilityLabel={`Select ${mail.subject} for analysis`}
                  aria-checked={checked} disabled={selection.disabled}
                  onPress={() => selection.toggle(mail.id)} style={i.selectBox}>
                  <Icon name={checked ? 'checkbox' : 'square-outline'} color={colors.green} size={20} />
                </Pressable>
                <View style={s.flex}>
                  <MailRow inbox mail={mail} decision={decision} resolution={resolution} showDeadline
                    sentLabel={newest ? formatDate(mail.received) : daily ? formatTime(mail.sent) : formatDate(mail.sent)}
                    received={newest} showSource={mode === 'combined'} onPress={() => open(mail.id)} />
                </View>
              </View>;
            })}
          </View>;
        }) : <View style={i.empty}>
          <Icon name="mail-open-outline" size={26} color={colors.muted} />
          <Text style={s.h3}>{search ? 'No messages match your search.' : `No ${itemName}s.`}</Text>
          {filters.length > 0 && <Button label="Clear filters" secondary onPress={() => setFilters([])} />}
        </View>}
      </View>
    </View>
  </>;
}

const i = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 2 },
  headingIcon: { width: 46, height: 46, borderRadius: 13, backgroundColor: '#e4efe2', alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.ink, fontSize: 34, lineHeight: 40, letterSpacing: -1.35, fontWeight: '800' },
  layout: { gap: 14 },
  layoutWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 21 },
  rail: { gap: 13 },
  railWide: { width: 228 },
  filterCard: { borderRadius: 15, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, padding: 10, gap: 6 },
  filterHeader: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 8, paddingTop: 3, paddingBottom: 5 },
  filterList: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 5 },
  filterListWide: { flexDirection: 'column', flexWrap: 'nowrap', gap: 3 },
  filter: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 42, paddingHorizontal: 8, borderRadius: 9, borderWidth: 1, borderColor: 'transparent' },
  filterNarrow: { width: '48%' },
  filterActive: { backgroundColor: '#e7f0e5', borderColor: '#d4e4d5' },
  filterLabel: { fontSize: 13, fontWeight: '700', color: colors.muted },
  filterLabelActive: { color: colors.green },
  filterCount: { fontVariant: ['tabular-nums'], fontSize: 12, fontWeight: '700', color: colors.muted },
  list: { gap: 13 },
  toolbar: { gap: 9 },
  toolbarWide: { flexDirection: 'row', alignItems: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 9, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, paddingHorizontal: 13, borderRadius: 11, minHeight: 47 },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 11, fontSize: 15, color: colors.ink },
  clearSearch: { minWidth: 38, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  orders: { flexDirection: 'row', alignItems: 'center', gap: 3, padding: 3, borderWidth: 1, borderColor: colors.line, borderRadius: 11, backgroundColor: '#edf1e9' },
  order: { minHeight: 38, paddingHorizontal: 13, justifyContent: 'center', alignItems: 'center', borderRadius: 8 },
  orderActive: { backgroundColor: colors.card },
  selectionPanel: { borderRadius: 13, borderWidth: 1, borderColor: '#d8e6d9', backgroundColor: '#f0f6ee', padding: 12, gap: 8 },
  selectionHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  selectBox: { minWidth: 40, minHeight: 44, justifyContent: 'center', alignItems: 'center', marginLeft: 4 },
  results: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 5, paddingHorizontal: 2 },
  resultsCount: { fontSize: 13, fontWeight: '800', color: colors.ink },
  group: { borderRadius: 15, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', backgroundColor: colors.card },
  groupHeading: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f3f6ef', paddingHorizontal: 14, paddingVertical: 10, gap: 8 },
  groupTitle: { flex: 1, color: colors.green, fontSize: 13, fontWeight: '800' },
  upcoming: { backgroundColor: '#e8f1e4' },
  overdue: { backgroundColor: colors.rose },
  overdueTitle: { color: colors.clay },
  message: { flexDirection: 'row', alignItems: 'center' },
  messageRule: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  messageEarlier: { backgroundColor: '#eff5ec' },
  messageOverdue: { backgroundColor: '#fff3f0' },
  messageSelected: { backgroundColor: '#dcebdd' },
  empty: { borderRadius: 15, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, padding: 22, gap: 12, alignItems: 'center' },
});
