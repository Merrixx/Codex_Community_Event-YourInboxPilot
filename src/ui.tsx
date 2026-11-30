import type { ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { deadlineTimeLeft, formatDate, isSpam, messageDeadlines, priorityLabels, relativeDue, type Decision, type Resolution } from './domain';
import { useInboxNow } from './DemoClock';
import { TIME_ZONE_LABEL, type Deadline, type Mail } from './fixtures';

export const colors = {
  page: '#f6f7f2', card: '#ffffff', line: '#e2e6dc', ink: '#172a23', muted: '#526258',
  green: '#1c503e', deep: '#163e32', pale: '#e9f2e7', light: '#cceea7', dim: '#bdd4c4',
  purple: '#624a83', warm: '#fff2df', ochre: '#754a0d', rose: '#fbe9e5', clay: '#963e2e',
};

export type IconName = keyof typeof Ionicons.glyphMap;

export function Icon({ name, size = 20, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} accessible={false} aria-hidden importantForAccessibility="no" />;
}

export function Button({ label, icon, onPress, secondary, disabled, compact }: {
  label: string; icon?: IconName; onPress: () => void; secondary?: boolean; disabled?: boolean; compact?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.button, compact && s.buttonCompact, secondary && s.buttonSecondary, (pressed || disabled) && s.dimmed]}>
    {icon && <Icon name={icon} size={compact ? 15 : 17} color={secondary ? colors.green : '#fff'} />}
    <Text style={[s.buttonText, compact && s.buttonCompactText, secondary && s.buttonSecondaryText]}>{label}</Text>
  </Pressable>;
}

export function TextButton({ label, icon, onPress }: { label: string; icon?: IconName; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.textButton, pressed && s.dimmed]}>
    <Text style={s.link}>{label}</Text>
    {icon && <Icon name={icon} size={15} color={colors.green} />}
  </Pressable>;
}

export function SectionHeading({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return <View style={s.sectionHeading}>
    <View style={s.flex}>
      <Text accessibilityRole="header" style={s.h2}>{title}</Text>
      {!!subtitle && <Text style={s.caption}>{subtitle}</Text>}
    </View>
    {action}
  </View>;
}

const tags = {
  urgent: [colors.rose, colors.clay], important: [colors.pale, colors.green],
  normal: ['#eef0ec', colors.muted], low: ['#eef0ec', colors.muted], review: [colors.warm, colors.ochre],
};

export function PriorityTag({ decision }: { decision: Pick<Decision, 'priority' | 'pending'> }) {
  const [backgroundColor, color] = tags[decision.pending ? 'normal' : decision.priority];
  return <View style={[s.tag, { backgroundColor }]}>
    <Text style={[s.tagText, { color }]}>{decision.pending ? 'Not analyzed' : priorityLabels[decision.priority]}</Text>
  </View>;
}

const avatars = {
  teal: ['#e2f0e7', '#245941'], clay: ['#f8e7df', '#8a412d'],
  violet: ['#eee8f8', '#614780'], sand: ['#f6eedc', '#795715'], slate: ['#e8edf0', '#435865'],
};

export function MailAvatar({ mail }: { mail: Mail }) {
  const [backgroundColor, color] = avatars[mail.tone];
  const initials = mail.name.split(' ').slice(0, 2).map((word) => word[0]).join('');
  return <View style={[s.mailAvatar, { backgroundColor }]}><Text style={[s.avatarText, { color }]}>{initials}</Text></View>;
}

export function MailBadges({ mail, decision, deadlines, resolution }: {
  mail: Mail; decision: Decision; deadlines: Deadline[]; resolution?: Resolution;
}) {
  return <View style={s.mailBadges}>
    {isSpam(mail) && <Text style={[s.tag, s.tagText, s.spamTag]}>Spam</Text>}
    {resolution && resolution !== 'open'
      ? <Text style={[s.tag, s.tagText, s.resolutionTag]}>{resolution === 'resolved' ? 'Resolved' : 'Likely resolved'}</Text>
      : <PriorityTag decision={decision} />}
    {resolution !== 'resolved' && deadlines.map((due) => <DeadlineCountdown key={due.kind ?? due.at} at={due.at}
      source={mail.source} expiration={due.kind === 'offer'}
      prefix={deadlines.length > 1 ? due.kind === 'offer' ? 'Offer' : due.kind === 'cancellation' ? 'Cancel' : 'Due' : undefined} />)}
  </View>;
}

export function MailRow({ mail, decision, onPress, resolution, showDeadline, sentLabel, showSource, inbox, received }: {
  mail: Mail; decision: Decision; onPress: () => void; resolution?: Resolution; showDeadline?: boolean;
  sentLabel?: string; showSource?: boolean; inbox?: boolean; received?: boolean;
}) {
  const deadlines = messageDeadlines(mail, decision);
  const hint = [sentLabel && `${received ? 'Received' : 'Sent'} ${sentLabel}`,
    ...deadlines.map(({ at }) => `Due ${formatDate(at)} ${TIME_ZONE_LABEL}`)].filter(Boolean).join('. ');
  const preview = inbox && decision.safety === 'clear'
    ? mail.body.replace(/^(?:hi|hello|hey|dear)\b[^\r\n]*\r?\n\s*\r?\n/i, '').replace(/\s+/g, ' ').trim().slice(0, 180)
    : '';
  return <Pressable accessibilityRole="button" accessibilityLabel={mail.subject} accessibilityHint={hint || undefined} onPress={onPress}
    style={({ pressed }) => [s.mailRow, inbox && s.inboxMailRow, pressed && { backgroundColor: '#f5f9f3' }]}>
    <MailAvatar mail={mail} />
    <View style={s.flex}>
      <View style={s.mailMeta}>
        <View style={s.senderMeta}>
          <Text style={[s.sender, inbox && s.inboxSender]} numberOfLines={1}>{mail.name}</Text>
          {sentLabel && <Text style={s.mailSent}>{sentLabel}</Text>}
          {showSource && <Text style={[s.sourceTag, mail.source === 'gmail' && s.sourceGmail]}>{mail.source === 'gmail' ? 'Gmail' : 'Demo'}</Text>}
        </View>
        <MailBadges mail={mail} decision={decision} deadlines={deadlines} resolution={resolution} />
      </View>
      <Text style={[s.subject, inbox && s.inboxSubject]} numberOfLines={2}>{mail.subject}</Text>
      {!!preview && <Text style={s.inboxPreview} numberOfLines={1}>{preview}</Text>}
      {deadlines.filter((due) => showDeadline || due.kind).map((due) => <View key={due.kind ?? due.at} style={s.dueGroup}>
        <Text style={s.dueText}>{due.kind ? `${due.label} · ` : 'Due '}{formatDate(due.at)} · {TIME_ZONE_LABEL}</Text>
      </View>)}
      {decision.safety !== 'clear' && <Text style={s.mailReason} numberOfLines={2}>{decision.reason}</Text>}
    </View>
    <Icon name="chevron-forward" size={16} color="#63786b" />
  </Pressable>;
}

const noticeColors = {
  info: { backgroundColor: colors.pale, color: colors.green },
  warn: { backgroundColor: colors.warm, color: colors.ochre },
  conflict: { backgroundColor: colors.rose, color: colors.clay },
};

export function Notice({ title, children, kind = 'info' }: { title: string; children: ReactNode; kind?: keyof typeof noticeColors }) {
  const { backgroundColor, color } = noticeColors[kind];
  return <View style={[s.notice, { backgroundColor }]}>
    <Icon name={kind === 'info' ? 'information-circle-outline' : 'alert-circle-outline'} size={20} color={color} />
    <View style={s.flex}>
      <Text style={[s.noticeTitle, { color }]}>{title}</Text>
      <Text style={[s.caption, kind !== 'info' && { color }]}>{children}</Text>
    </View>
  </View>;
}

export function Field({ label, value, onChangeText, hint, secret, multiline, maxLength, editable }: {
  label: string; value: string; onChangeText: (text: string) => void;
  hint?: string; secret?: boolean; multiline?: boolean; maxLength?: number; editable?: boolean;
}) {
  return <View style={s.field}>
    <Text style={s.fieldLabel}>{label}</Text>
    <TextInput accessibilityLabel={label} style={[s.input, multiline && s.multiline]}
      autoCapitalize="none" autoCorrect={false} value={value} onChangeText={onChangeText}
      secureTextEntry={secret} multiline={multiline} placeholder={hint} placeholderTextColor="#65766b"
      maxLength={maxLength} editable={editable} />
  </View>;
}

const ignoreClose = () => {};

export function Sheet({ title, close, children, back, closeOnlyWithButton }: {
  title: string; close: () => void; children: ReactNode; back?: boolean; closeOnlyWithButton?: boolean;
}) {
  return <Modal animationType="fade" transparent onRequestClose={closeOnlyWithButton ? ignoreClose : close} visible>
    <SafeAreaView style={s.overlay}>
      {!closeOnlyWithButton && <Pressable accessible={false} onPress={close} style={StyleSheet.absoluteFill} />}
      <View role="dialog" aria-modal accessibilityViewIsModal style={s.sheet}>
        <View style={s.sheetHeader}>
          <Text accessibilityRole="header" style={[s.h2, s.flex]}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={back ? 'Back to email' : 'Close'}
            onPress={close} style={s.closeButton}>
            <Icon name={back ? 'arrow-back' : 'close'} size={23} />
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.sheetContent}>{children}</ScrollView>
      </View>
    </SafeAreaView>
  </Modal>;
}

function DeadlineCountdown({ at, source, resolved, expiration, prefix }: {
  at: string; source: Mail['source']; resolved?: boolean; expiration?: boolean; prefix?: string;
}) {
  const now = useInboxNow(source);
  const { label, soon, upcoming } = deadlineTimeLeft(at, now);
  const backgroundColor = resolved ? colors.pale : !upcoming ? colors.rose : soon ? colors.warm : '#edf3ed';
  const color = resolved ? colors.green : !upcoming ? colors.clay : soon ? colors.ochre : colors.green;
  return <View style={[s.countdown, { backgroundColor }]}>
    <Icon name={resolved ? 'checkmark-circle-outline' : upcoming ? 'hourglass-outline' : 'alert-circle-outline'} size={12} color={color} />
    <Text role="timer" style={[s.countdownText, { color }]}>{prefix ? `${prefix} · ` : ''}{resolved ? 'Resolved' : expiration && !upcoming ? label.replace('Overdue', 'Expired') : label}</Text>
  </View>;
}

export function DeadlineLine({ label, at, source = 'demo', resolved, expiration }: {
  label: string; at: string; source?: Mail['source']; resolved?: boolean; expiration?: boolean;
}) {
  const now = useInboxNow(source);
  return <View style={s.fact}>
    <Icon name="time-outline" size={19} color={colors.green} />
    <View style={s.flex}>
      <Text style={s.fieldLabel}>{label}</Text>
      <Text style={s.caption}>{relativeDue(at, now)} · {TIME_ZONE_LABEL}</Text>
      <View style={s.dueGroup}><DeadlineCountdown at={at} source={source} resolved={resolved} expiration={expiration} /></View>
    </View>
  </View>;
}

const waveform = [12, 20, 13, 34, 26, 53, 32, 63, 46, 32, 58, 74, 50, 28, 39, 60, 85, 67, 46, 54, 30, 48, 65, 87, 59, 37, 72, 53, 28, 46, 36, 62, 46, 25, 42, 21, 34, 18, 25, 13, 18];

export function Waveform({ progress = 0, decorative }: { progress?: number; decorative?: boolean }) {
  return <View accessible={false} style={[s.wave, decorative && s.decorativeWave]}>
    {waveform.map((bar, index) => <View key={index} style={[
      s.bar,
      { height: `${bar}%`, opacity: decorative ? 0.25 + bar / 145 : index / waveform.length <= progress ? 1 : 0.26 },
    ]} />)}
  </View>;
}

export const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, alignItems: 'center' },
  h2: { color: colors.ink, fontWeight: '700', letterSpacing: -0.55, fontSize: 23 },
  h3: { color: colors.ink, fontWeight: '700', fontSize: 17, letterSpacing: -0.17 },
  body: { color: colors.ink, fontSize: 15, lineHeight: 23 },
  caption: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  eyebrow: { color: colors.green, fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  panel: { backgroundColor: colors.card, borderColor: colors.line, borderWidth: 1, borderRadius: 18, overflow: 'hidden' },
  block: { padding: 16, gap: 10, borderRadius: 14, backgroundColor: '#f4f7f1', borderWidth: 1, borderColor: colors.line },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between', marginBottom: 12 },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, borderRadius: 9, paddingHorizontal: 15, paddingVertical: 10, backgroundColor: colors.green },
  buttonCompact: { flex: 1, minWidth: 123, gap: 5, paddingHorizontal: 6 },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  buttonCompactText: { flexShrink: 1, fontSize: 12, textAlign: 'center' },
  buttonSecondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd9ce' },
  buttonSecondaryText: { color: colors.green },
  dimmed: { opacity: 0.66 },
  textButton: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 40 },
  link: { fontWeight: '700', fontSize: 13, color: colors.green },
  tag: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5 },
  tagText: { fontWeight: '700', fontSize: 11 },
  mailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  inboxMailRow: { borderBottomWidth: 0, paddingVertical: 13, alignItems: 'flex-start' },
  mailMeta: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 },
  mailBadges: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 5, maxWidth: '76%' },
  senderMeta: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 7, rowGap: 2 },
  mailAvatar: { width: 43, height: 43, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 13, fontWeight: '800' },
  sender: { flexShrink: 1, color: colors.muted, fontSize: 12, fontWeight: '600' },
  inboxSender: { color: colors.ink, fontWeight: '700' },
  mailSent: { color: colors.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
  sourceTag: { color: colors.green, fontSize: 10, fontWeight: '800', backgroundColor: colors.pale, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2 },
  sourceGmail: { color: colors.purple, backgroundColor: '#eee8f8' },
  spamTag: { color: colors.clay, backgroundColor: colors.rose },
  resolutionTag: { color: colors.green, backgroundColor: colors.pale },
  subject: { color: colors.ink, fontSize: 15, lineHeight: 19, fontWeight: '700', marginTop: 2 },
  inboxSubject: { marginTop: 4, fontSize: 16, lineHeight: 21 },
  inboxPreview: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 3 },
  dueGroup: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5, marginTop: 5 },
  dueBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.pale, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4 },
  dueText: { flexShrink: 1, color: colors.green, fontSize: 12, fontWeight: '700' },
  countdown: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 5, paddingHorizontal: 7, paddingVertical: 4 },
  countdownText: { fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
  mailReason: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 3 },
  notice: { borderRadius: 11, padding: 12, flexDirection: 'row', gap: 9, backgroundColor: colors.pale },
  noticeTitle: { color: colors.green, fontWeight: '800', fontSize: 13, marginBottom: 3 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, borderRadius: 10, backgroundColor: colors.pale },
  field: { gap: 5 },
  fieldLabel: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#cbd9ce', backgroundColor: '#fff', borderRadius: 9, paddingHorizontal: 11, paddingVertical: 11, color: colors.ink, fontSize: 15, minHeight: 45 },
  multiline: { minHeight: 155, lineHeight: 22, textAlignVertical: 'top' },
  overlay: { flex: 1, backgroundColor: '#11271fa6', padding: 12, justifyContent: 'center', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 620, maxHeight: '94%', backgroundColor: colors.card, borderRadius: 21, overflow: 'hidden' },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 19, borderBottomWidth: 1, borderColor: colors.line },
  sheetContent: { padding: 18, gap: 15 },
  closeButton: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: colors.page },
  wave: { flexDirection: 'row', height: 54, gap: 3, alignItems: 'center', justifyContent: 'center' },
  decorativeWave: { height: 135, flex: 1 },
  bar: { borderRadius: 8, flex: 1, maxWidth: 9, backgroundColor: colors.light },
});
