import { Pressable, StyleSheet, Text, View } from 'react-native';
import { APP_NAME } from './branding';
import { CalendarCard } from './Calendar';
import { formatOverlap, formatTime, isPriority, localDay, matchesInboxFilter, overlapTimes, sortByDeadline, type CalendarEntry, type CalendarOverlap, type Decisions, type InboxFilter, type InboxMode, type Resolution } from './domain';
import { DEMO_NOW, TIME_ZONE_LABEL, type Mail, type Priority } from './fixtures';
import { useInboxNow } from './DemoClock';
import { colors, Icon, MailRow, PriorityTag, s, SectionHeading, TextButton, Waveform, type IconName } from './ui';

export type Tab = 'Today' | 'Inbox' | 'Calendar';

const priorityGuide: { priority: Priority; detail: string }[] = [
  { priority: 'urgent', detail: 'A personal action or reply is due within 48 hours of analysis. Demo mail uses the demo snapshot.' },
  { priority: 'important', detail: 'A meaningful action or appointment deserves attention, with less immediate time pressure.' },
  { priority: 'review', detail: 'Check ambiguous, suspicious, or potentially harmful mail yourself. Today counts these under To review.' },
  { priority: 'normal', detail: 'An update worth keeping, with no immediate action identified.' },
  { priority: 'low', detail: 'Bulk mail, newsletters, or promotions with no personal obligation.' },
];

export function PriorityGuide() {
  return <>
    <View style={d.guideList}>
      {priorityGuide.map(({ priority, detail }) => <View key={priority} style={d.guideItem}>
        <View style={d.guideTag}><PriorityTag decision={{ priority }} /></View>
        <Text style={[s.caption, s.flex]}>{detail}</Text>
      </View>)}
    </View>
    <View style={s.block}>
      <Text accessibilityRole="header" style={s.h3}>Other inbox labels</Text>
      <Text style={s.caption}><Text style={s.fieldLabel}>Deadlines</Text> · An open action or offer has a specific date.</Text>
      <Text style={s.caption}><Text style={s.fieldLabel}>Not analyzed</Text> · Select the email to run AI analysis.</Text>
      <Text style={s.caption}><Text style={s.fieldLabel}>Resolved</Text> · You marked it handled. <Text style={s.fieldLabel}>Likely resolved</Text> · Older mail with no outstanding action found.</Text>
      <Text style={s.caption}><Text style={s.fieldLabel}>Spam</Text> · Gmail flagged it or you tagged it in {APP_NAME}.</Text>
    </View>
  </>;
}

const tabs: { label: Tab; icon: IconName }[] = [
  { label: 'Today', icon: 'sunny-outline' }, { label: 'Inbox', icon: 'mail-outline' },
  { label: 'Calendar', icon: 'calendar-outline' },
];

export function Navigation({ tab, select, mobile }: { tab: Tab; select: (tab: Tab) => void; mobile?: boolean }) {
  return <View accessibilityRole="tablist" style={[d.nav, mobile && d.mobileNav]}>
    {tabs.map(({ label, icon }) => <Pressable key={label} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: tab === label }}
      onPress={() => select(label)} style={[d.navButton, mobile && d.mobileNavButton, tab === label && d.navActive]}>
      <Icon name={icon} size={mobile ? 20 : 17} color={tab === label ? colors.green : colors.muted} />
      <Text style={[d.navText, tab === label && d.navTextActive]}>{label}</Text>
    </Pressable>)}
  </View>;
}

export function Header({ tab, wide, select, settings, mode }: { tab: Tab; wide: boolean; select: (tab: Tab) => void; settings: () => void; mode: InboxMode }) {
  return <View style={d.header}>
    <View style={d.headerInner}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${APP_NAME} home`} onPress={() => select('Today')} style={[s.row, d.brandLink]}>
        <View style={d.logo}><Icon name="paper-plane" size={17} color="#eef8e7" /></View>
        <Text style={d.brand} numberOfLines={1}>{APP_NAME}</Text>
      </Pressable>
      {wide && <Navigation tab={tab} select={select} />}
      <View style={s.row}>
        <View style={d.mode}><View style={d.dot} /><Text style={d.modeText}>{mode === 'demo' ? 'Demo inbox' : mode === 'gmail' ? 'Gmail' : 'Combined'}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={settings} style={d.profile}>
          <Text style={d.profileText}>MM</Text>
        </Pressable>
      </View>
    </View>
  </View>;
}

function Stat({ icon, value, label, accent = false, wide, onPress }: {
  icon: IconName; value: number; label: string; accent?: boolean; wide: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${value} ${label}`} onPress={onPress}
    style={[d.stat, wide && d.statWide, accent && d.statAccent]}>
    <View style={d.statMetric}>
      <View style={[d.statIcon, wide && d.statIconWide, accent && d.statIconAccent]}>
        <Icon name={icon} size={wide ? 21 : 17} color={accent ? colors.clay : colors.green} />
      </View>
      <Text style={[d.statValue, wide && d.statValueWide]}>{value}</Text>
    </View>
    <Text style={[d.statLabel, wide && d.statLabelWide]}>{label}</Text>
  </Pressable>;
}

function Hero({ play, wide, blocked, duration, needsAudio, sampleAudio, time }: {
  play: (audio: boolean) => void; wide: boolean; blocked: boolean; duration: number; needsAudio: boolean; sampleAudio: boolean; time: string;
}) {
  const seconds = Math.floor(duration || 41);
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return <View style={[d.hero, wide && d.heroWide]}>
    <View style={d.heroText}>
      {wide && <View style={s.row}><Icon name="headset-outline" size={16} color={colors.light} /><Text style={d.heroLabel}>{TIME_ZONE_LABEL.toUpperCase()} · {time}</Text></View>}
      <Text accessibilityRole="header" style={[d.heroTitle, !wide && { fontSize: 27 }]}>Morning briefing</Text>
      <Text style={d.heroCaption}>Upcoming appointments and open obligations.</Text>
      <View style={[s.actions, { alignItems: 'center' }]}>
        {!blocked && !needsAudio && <Pressable accessibilityRole="button" onPress={() => play(true)} style={({ pressed }) => [d.play, pressed && s.dimmed]}>
          <Icon name="play" size={16} color={colors.deep} /><Text style={d.playText}>{sampleAudio ? 'Play email sample' : 'Play Briefing'}</Text>
        </Pressable>}
        <Pressable accessibilityRole="button" onPress={() => play(false)} style={({ pressed }) => [d.play, d.viewBriefing, pressed && s.dimmed]}>
          <Icon name="document-text-outline" size={16} color={colors.light} /><Text style={d.viewBriefingText}>View Briefing</Text>
        </Pressable>
        {!needsAudio && !blocked && <Text style={d.duration}>{clock}</Text>}
      </View>
    </View>
    {wide && <View style={d.heroWave}><Waveform decorative /></View>}
  </View>;
}

export function Today({ wide, messages, mode, decisions, resolutions, entries, overlaps, open, openEvent, selectInbox, calendar, play, stats, briefingBlocked, briefingDuration, needsAudio, sampleAudio, showGuide }: {
  wide: boolean; decisions: Decisions; resolutions: Record<string, Resolution>; entries: CalendarEntry[];
  open: (id: string) => void; openEvent: (id: string) => void;
  messages: Mail[]; mode: InboxMode;
  overlaps: CalendarOverlap[];
  selectInbox: (filter?: InboxFilter) => void; calendar: (day?: string) => void; play: (audio: boolean) => void; stats: string; briefingBlocked: boolean; briefingDuration: number; needsAudio: boolean;
  sampleAudio: boolean; showGuide: () => void;
}) {
  const demoNow = useInboxNow();
  const liveNow = useInboxNow('gmail');
  const now = mode === 'demo' ? demoNow : liveNow;
  const upcomingEntries = entries.filter(({ end }) => Date.parse(end) > now);
  const upcomingOverlaps = overlaps.filter(({ first, second }) => Math.min(Date.parse(first.end), Date.parse(second.end)) > now);
  const openPriority = messages.filter((item) => decisions[item.id].safety === 'clear'
    && isPriority(decisions[item.id].priority) && resolutions[item.id] === 'open');
  const ranked = sortByDeadline(openPriority, decisions, resolutions, (item) => item.source === 'demo' ? demoNow : liveNow);
  const focus = [...ranked.upcoming, ...ranked.overdue, ...ranked.other];
  const count = (filter: InboxFilter) => messages.filter((mail) => matchesInboxFilter(filter, mail, decisions[mail.id], resolutions[mail.id])).length;

  return <>
    <View style={d.intro}>
      <View style={[s.row, !wide && d.introMeta]}><Icon name="sunny-outline" size={16} color={colors.green} /><Text style={s.eyebrow}>{mode === 'demo' ? 'SATURDAY, NOVEMBER 28' : 'INBOX REVIEW'}</Text></View>
      <Text accessibilityRole="header" style={[d.title, wide && d.titleWide]}>{mode === 'demo' ? 'Good morning, Malik.' : 'Your inbox today'}</Text>
      <Text style={d.subtitle}>{focus.length} messages need your attention.</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Priority guide" onPress={showGuide}
        style={({ pressed }) => [d.guide, wide && d.guideWide, pressed && s.dimmed]}>
        <Icon name="help-circle-outline" size={20} color={colors.green} />
        {wide && <Text style={d.guideLabel}>Priority guide</Text>}
      </Pressable>
    </View>
    <Hero play={play} wide={wide} blocked={briefingBlocked} duration={briefingDuration} needsAudio={needsAudio} sampleAudio={sampleAudio}
      time={formatTime(mode === 'demo' ? DEMO_NOW : new Date(liveNow).toISOString())} />
    <View style={d.stats}>
      <Stat icon="flash-outline" label="Urgent" value={count('Urgent')} wide={wide} accent onPress={() => selectInbox('Urgent')} />
      <Stat icon="time-outline" label="Deadlines" value={count('Deadlines')} wide={wide} onPress={() => selectInbox('Deadlines')} />
      <Stat icon="shield-checkmark-outline" label="To review" value={count('Needs review')} wide={wide} onPress={() => selectInbox('Needs review')} />
    </View>
    <View style={[d.columns, wide && d.columnsWide]}>
      <View style={wide ? d.focusColumn : undefined}>
        <SectionHeading title="Needs your attention" action={<TextButton label="All mail" icon="arrow-forward" onPress={() => selectInbox()} />} />
        <View style={s.panel}>
          {focus.slice(0, 5).map((mail) => <MailRow key={mail.id} mail={mail} decision={decisions[mail.id]} showSource={mode === 'combined'} onPress={() => open(mail.id)} />)}
          {!focus.length && <Text style={d.empty}>You’re caught up.</Text>}
        </View>
      </View>
      <View style={wide ? d.sidebar : undefined}>
        <SectionHeading title="On the calendar" action={<TextButton label="View" icon="arrow-forward" onPress={() => calendar()} />} />
        {upcomingOverlaps.length > 0 && <Pressable accessibilityRole="button"
          onPress={() => calendar(localDay(overlapTimes(upcomingOverlaps[0].first, upcomingOverlaps[0].second).start))} style={d.conflictShortcut}>
          <Icon name="alert-circle-outline" color={colors.clay} size={20} />
          <View style={s.flex}>
            <Text style={d.overlapLabel}>{upcomingOverlaps.length} calendar {upcomingOverlaps.length === 1 ? 'conflict' : 'conflicts'}</Text>
            <Text style={d.conflictTime}>{formatOverlap(upcomingOverlaps[0].first, upcomingOverlaps[0].second)}</Text>
          </View>
          <Icon name="chevron-forward" color={colors.clay} size={16} />
        </Pressable>}
        {upcomingEntries.length > 0 ? <CalendarCard entries={upcomingEntries.slice(0, 3)} open={openEvent} compact />
          : <Text style={s.caption}>No upcoming events.</Text>}
        <View style={d.footerNote}>
          <Icon name="flask-outline" size={19} color={colors.green} />
          <View style={s.flex}><Text style={d.calendarLabel}>{stats}</Text><Text style={s.caption}>{mode === 'demo' ? 'Fictional mail · simulated calendar' : 'Local calendar proposals'}</Text></View>
        </View>
      </View>
    </View>
  </>;
}

const d = StyleSheet.create({
  header: { backgroundColor: '#fff', borderBottomWidth: 1, borderColor: colors.line },
  headerInner: { minHeight: 67, paddingHorizontal: 18, width: '100%', maxWidth: 1220, alignSelf: 'center', gap: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  logo: { width: 34, height: 34, borderRadius: 10, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.green },
  brandLink: { flexShrink: 1, minWidth: 0 },
  brand: { flexShrink: 1, color: colors.ink, fontSize: 20, fontWeight: '800', letterSpacing: -0.6 },
  mode: { backgroundColor: colors.pale, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 5 },
  modeText: { color: colors.green, fontSize: 11, fontWeight: '700' },
  dot: { backgroundColor: '#56865f', borderRadius: 20, width: 6, height: 6 },
  profile: { backgroundColor: '#f0ecde', width: 36, height: 36, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  profileText: { color: '#5f4e2a', fontSize: 12, fontWeight: '800' },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  mobileNav: { backgroundColor: '#fff', borderTopWidth: 1, borderColor: colors.line, justifyContent: 'space-around', padding: 7 },
  navButton: { alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 13 },
  mobileNavButton: { minWidth: 82, flexDirection: 'column', gap: 3, paddingVertical: 6 },
  navActive: { backgroundColor: colors.pale },
  navText: { fontSize: 13, fontWeight: '600', color: colors.muted },
  navTextActive: { color: colors.green, fontWeight: '800' },
  intro: { gap: 6, paddingBottom: 2 },
  introMeta: { minHeight: 34 },
  guide: { position: 'absolute', right: 0, top: -3, minHeight: 44, minWidth: 44, borderRadius: 22,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  guideWide: { top: 18, paddingHorizontal: 14 },
  guideLabel: { color: colors.green, fontSize: 13, fontWeight: '700' },
  guideList: { borderWidth: 1, borderColor: colors.line, borderRadius: 13, backgroundColor: colors.page, paddingHorizontal: 12 },
  guideItem: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 10, gap: 8 },
  guideTag: { width: 99 },
  title: { fontSize: 35, lineHeight: 42, fontWeight: '800', color: colors.ink, letterSpacing: -1.55 },
  titleWide: { fontSize: 46, lineHeight: 53, letterSpacing: -2.25 },
  subtitle: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  hero: { padding: 19, borderRadius: 19, overflow: 'hidden', backgroundColor: colors.deep, flexDirection: 'row', alignItems: 'center' },
  heroWide: { paddingVertical: 26, paddingHorizontal: 28, borderRadius: 21 },
  heroText: { flex: 1, gap: 8, zIndex: 1 },
  heroWave: { flex: 1, marginHorizontal: 32, flexDirection: 'row' },
  heroLabel: { color: colors.light, fontWeight: '800', fontSize: 10, letterSpacing: 1.35 },
  heroTitle: { color: '#f6fbf4', fontWeight: '800', fontSize: 36, letterSpacing: -0.9 },
  heroCaption: { color: '#d3e4d9', fontSize: 13, lineHeight: 19 },
  play: { backgroundColor: colors.light, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, minHeight: 42, alignItems: 'center', flexDirection: 'row', gap: 7, marginTop: 3 },
  playText: { color: colors.deep, fontWeight: '800', fontSize: 13 },
  viewBriefing: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#7fa68a' },
  viewBriefingText: { color: colors.light, fontWeight: '800', fontSize: 13 },
  duration: { fontSize: 13, color: '#d3e4d9', fontVariant: ['tabular-nums'] },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 88,
    paddingVertical: 8, paddingHorizontal: 6, borderWidth: 1, borderColor: colors.line, borderRadius: 13, backgroundColor: '#fff' },
  statWide: { minHeight: 103, gap: 5 },
  statMetric: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  statAccent: { borderColor: '#ecded6', backgroundColor: '#fffafa' },
  statIcon: { width: 27, height: 27, borderRadius: 7, backgroundColor: colors.pale, justifyContent: 'center', alignItems: 'center' },
  statIconWide: { width: 35, height: 35, borderRadius: 9 },
  statIconAccent: { backgroundColor: colors.rose },
  statValue: { fontSize: 28, lineHeight: 34, color: colors.ink, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statValueWide: { fontSize: 40, lineHeight: 45 },
  statLabel: { color: colors.muted, fontSize: 15, lineHeight: 20, fontWeight: '700', textAlign: 'center' },
  statLabelWide: { fontSize: 18, lineHeight: 23 },
  columns: { gap: 22 },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  focusColumn: { flex: 3, minWidth: 0 },
  sidebar: { flex: 2, minWidth: 0 },
  calendarLabel: { fontSize: 12, fontWeight: '700', color: colors.green, marginTop: 2 },
  conflictShortcut: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 11, marginBottom: 9, borderRadius: 11, backgroundColor: colors.rose },
  overlapLabel: { color: colors.clay, fontSize: 13, fontWeight: '800' },
  conflictTime: { color: colors.clay, fontSize: 12, fontWeight: '600' },
  footerNote: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 12, marginTop: 9 },
  empty: { padding: 18, fontSize: 15, color: colors.muted },
});
