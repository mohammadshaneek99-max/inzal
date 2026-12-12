import { storeStatusName } from './StoreClosing';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import {
  adminResolveFlag, adminSetPlayerId, adminUserConversations, adminUserOrders, adminUserProfile, ago, docTypeNames,
  type AdminConv, type AdminUserOrder, type AdminUserProfile,
} from '../../data/api';
import { signedUrls } from '../../lib/upload';
import { useQuery } from '../../lib/useQuery';
import { colors, radius, space } from '../../theme';
import { Field } from '../kit';
import { Card, Label, Num, Pill, Tap, usd } from '../ui';
import { Act, type AdminAct } from './parts';

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const statusAr: Record<string, string> = {
  paid: 'مدفوع', accepted: 'مقبول', delivered: 'مسلّم', completed: 'مكتمل', disputed: 'نزاع', refunded: 'مُسترَد', cancelled: 'ملغي',
};

function Section({ title, icon, children }: { title: string; icon: 'person' | 'game-controller' | 'finger-print' | 'wallet' | 'storefront' | 'globe' | 'phone-portrait' | 'receipt' | 'chatbubbles' | 'warning'; children: React.ReactNode }) {
  return (
    <Card style={{ gap: space(2) }}>
      <View style={styles.row}>
        <Ionicons name={icon} size={17} color={colors.primary} />
        <Label size={15} weight="heavy">{title}</Label>
      </View>
      {children}
    </Card>
  );
}

function Line({ k, v, mono }: { k: string; v: string | number | null | undefined; mono?: boolean }) {
  return (
    <View style={styles.line}>
      <Label size={13} color={colors.muted}>{k}</Label>
      <View style={{ flex: 1 }} />
      {mono ? <Num size={13}>{String(v ?? '—')}</Num> : <Label size={13} weight="bold" style={{ flexShrink: 1 }}>{String(v ?? '—')}</Label>}
    </View>
  );
}

/**
 * Everything about one user for the admin: account, PUBG identity with the profile screenshot,
 * identity check with the document and video, wallet, store, sign-ins (IP and device), devices,
 * orders, conversations (opening one is logged) and open flags. Changing a Player ID needs a reason.
 */
export function UserProfile({ userId, act, onClose }: { userId: string; act: AdminAct; onClose: () => void }) {
  const { data: u, reload } = useQuery(() => adminUserProfile(userId), null as AdminUserProfile | null, [userId]);
  const { data: orders } = useQuery(() => adminUserOrders(userId), [] as AdminUserOrder[], [userId]);
  const { data: convs } = useQuery(() => adminUserConversations(userId), [] as AdminConv[], [userId]);
  const shots = [u?.player?.screenshot, u?.verification?.docPath].filter(Boolean) as string[];
  const { data: urls } = useQuery(() => signedUrls('verification', shots), [] as string[], [shots.join('|')]);
  const [newId, setNewId] = useState('');
  const [why, setWhy] = useState('');

  if (!u) return <Label color={colors.muted} align="center">...</Label>;
  const shotUrl = u.player?.screenshot ? urls[0] : undefined;
  const docUrl = u.verification?.docPath ? urls[u.player?.screenshot ? 1 : 0] : undefined;

  return (
    <View style={{ gap: space(3) }}>
      <Tap label="العودة إلى القائمة" onPress={onClose} style={styles.back}>
        <Ionicons name="arrow-forward" size={18} color={colors.text} />
        <Label size={14} weight="bold">العودة إلى المستخدمين</Label>
      </Tap>

      <Section title="الحساب" icon="person">
        <View style={styles.row}>
          <Label size={18} weight="heavy">{u.name || '—'}</Label>
          {u.username && <Label size={13} color={colors.muted}>{`@${u.username}`}</Label>}
          <View style={{ flex: 1 }} />
          {u.banned && <Pill tone="gold" icon="ban">محظور</Pill>}
          {u.onHold && <Pill tone="gold" icon="pause">موقوف (بلاغ)</Pill>}
        </View>
        <Line k="البريد الإلكتروني" v={u.email} mono />
        <Line k="التليفون" v={u.phone} mono />
        <Line k="انضم" v={day(u.joined)} />
        <Line k="آخر دخول" v={day(u.lastSignIn)} />
        <Line k="طلبات شراء / بيع" v={`${u.counts.bought} / ${u.counts.sold}`} />
        <Line k="نزاعات / بلاغات احتيال عليه" v={`${u.counts.disputes} / ${u.counts.reportsAgainst}`} />
      </Section>

      {u.flags.length > 0 && (
        <Section title="علامات مفتوحة" icon="warning">
          {u.flags.map((f) => (
            <View key={f.id} style={styles.line}>
              <Label size={13} color={colors.warn}>{f.kind === 'level_drop' ? `حاول خفض المستوى من ${String(f.detail.from)} لـ ${String(f.detail.to)}` : f.kind === 'false_fraud_reports' ? `${String(f.detail.count)} بلاغات احتيال كاذبة (آخرها الطلب ${String(f.detail.order_number)})` : f.kind}</Label>
              <View style={{ flex: 1 }} />
              <Label size={11} color={colors.muted}>{ago(f.at)}</Label>
              <Act label="تمّت المراجعة" tone="plain" onPress={() => act(async () => { await adminResolveFlag(f.id); await reload(); })} />
            </View>
          ))}
        </Section>
      )}

      <Section title="حساب ببجي" icon="game-controller">
        {u.player ? <>
          <Line k="الـ ID" v={u.player.playerId} mono />
          <Line k="الاسم في اللعبة" v={u.player.gameName} />
          <Line k="المستوى" v={u.player.level} mono />
          {u.player.names.length > 0 && <Label size={12} color={colors.warn}>{`أسماء قديمة: ${u.player.names.map((n) => n.name).join('، ')}`}</Label>}
          {shotUrl ? <Image source={{ uri: shotUrl }} style={styles.shot} contentFit="contain" accessibilityLabel="لقطة شاشة ملف اللعبة" /> : null}
          <View style={{ gap: space(2), marginTop: space(2) }}>
            <Label size={13} weight="bold">تغيير المعرّف (ID) (عن طريق الدعم)</Label>
            <Field placeholder="المعرّف (ID) الجديد" keyboardType="number-pad" value={newId} onChangeText={(t) => setNewId(t.replace(/\D/g, ''))} />
            <Field placeholder="السبب (يُسجَّل)" value={why} onChangeText={setWhy} />
            <Act label="تغيير المعرّف (ID)" tone="no" onPress={/^\d{5,15}$/.test(newId) && why.trim().length >= 5
              ? () => act(async () => { await adminSetPlayerId(u.id, newId, why.trim()); setNewId(''); setWhy(''); await reload(); }) : undefined} />
          </View>
        </> : <Label size={13} color={colors.muted}>لم يسجّل حساب ببجي بعد.</Label>}
      </Section>

      <Section title="توثيق الهوية" icon="finger-print">
        {u.verification ? <>
          <Line k="الحالة" v={u.verification.status === 'approved' ? 'موثّق' : u.verification.status === 'pending' ? 'قيد المراجعة' : 'مرفوض'} />
          <Line k="الاسم الحقيقي" v={u.verification.legalName} />
          <Line k="الوثيقة" v={docTypeNames[u.verification.docType]} />
          {u.verification.rejectReason && <Line k="سبب الرفض" v={u.verification.rejectReason} />}
          {docUrl ? <Image source={{ uri: docUrl }} style={styles.shot} contentFit="cover" accessibilityLabel="صورة الوثيقة" /> : null}
          <Act label="تشغيل فيديو التحقق" tone="plain" onPress={async () => {
            const [v] = await signedUrls('verification', [u.verification!.videoPath]);
            if (v) Linking.openURL(v);
          }} />
        </> : <Label size={13} color={colors.muted}>لم يوثّق هويته.</Label>}
      </Section>

      {u.wallet && (
        <Section title="المحفظة" icon="wallet">
          <Line k="متاح" v={usd(u.wallet.available)} mono />
          <Line k="بالوسيط" v={usd(u.wallet.escrow)} mono />
          <Line k="أرباح معلّقة" v={usd(u.wallet.pending)} mono />
          <Line k="قيد السحب" v={usd(u.wallet.withdrawing)} mono />
        </Section>
      )}

      {u.store && (
        <Section title="المتجر" icon="storefront">
          <Tap label={u.store.name} onPress={() => router.push(`/store/${u.store!.id}`)}>
            <Label size={15} weight="heavy" color={colors.primaryBright}>{u.store.name}</Label>
          </Tap>
          <Line k="الحالة / المستوى" v={`${storeStatusName(u.store.status)} / ${({ new: 'جديد', bronze: 'برونزي', silver: 'فضي', gold: 'ذهبي', legend: 'أسطوري', standard: 'عادي', trusted: 'موثوق', elite: 'نخبة' } as Record<string, string>)[u.store.tier] ?? u.store.tier}`} />
          <Line k="صفقات / تقييم" v={`${u.store.deals} / ${u.store.rating.toFixed(1)}`} />
          <Line k="البلد" v={u.store.country} />
        </Section>
      )}

      <Section title="الدخول (IP والجهاز)" icon="globe">
        {u.sessions.length === 0 && <Label size={13} color={colors.muted}>لا توجد جلسات مسجّلة.</Label>}
        {u.sessions.map((s, i) => (
          <View key={i} style={styles.session}>
            <View style={styles.line}>
              <Num size={13}>{s.ip ?? '—'}</Num>
              <View style={{ flex: 1 }} />
              <Label size={11} color={colors.muted}>{day(s.at)}</Label>
            </View>
            <Label size={11} color={colors.textSoft} numberOfLines={2}>{s.agent ?? ''}</Label>
          </View>
        ))}
      </Section>

      <Section title="الأجهزة" icon="phone-portrait">
        {u.devices.length === 0 && <Label size={13} color={colors.muted}>لا توجد أجهزة مسجّلة.</Label>}
        {u.devices.map((d, i) => (
          <View key={i} style={styles.line}>
            <Label size={13} weight="bold">{d.platform}</Label>
            {d.trusted && <Pill tone="success" icon="shield-checkmark">موثوق</Pill>}
            <View style={{ flex: 1 }} />
            <Label size={11} color={colors.muted}>{`آخر مرة ${day(d.last)}`}</Label>
          </View>
        ))}
      </Section>

      <Section title="الطلبات" icon="receipt">
        {orders.length === 0 && <Label size={13} color={colors.muted}>لا توجد طلبات.</Label>}
        {orders.map((o) => (
          <Tap key={o.number} label={o.number} onPress={() => router.push(`/order/${o.number}`)} style={styles.line}>
            <Num size={13}>{o.number}</Num>
            <Label size={12} color={o.side === 'buy' ? colors.textSoft : colors.gold}>{o.side === 'buy' ? 'شراء' : 'بيع'}</Label>
            <Label size={12} numberOfLines={1} style={{ flex: 1 }}>{o.title}</Label>
            {o.fraud && <Ionicons name="warning" size={14} color={colors.danger} />}
            <Label size={11} color={colors.muted}>{statusAr[o.status] ?? o.status}</Label>
            <Num size={12} color={colors.gold}>{usd(o.total)}</Num>
          </Tap>
        ))}
      </Section>

      <Section title="المحادثات" icon="chatbubbles">
        <Label size={12} color={colors.warn}>كل محادثة تفتحها تُسجَّل في سجل الإدارة باسمك.</Label>
        {convs.length === 0 && <Label size={13} color={colors.muted}>لا توجد محادثات.</Label>}
        {convs.map((c) => (
          <Tap key={c.id} label={c.other} onPress={() => router.push({ pathname: '/chat/[id]', params: { id: c.id, admin: '1' } })} style={styles.line}>
            <Ionicons name="chatbubble-outline" size={15} color={colors.icon} />
            <Label size={13} weight="bold">{c.other}</Label>
            <Label size={11} color={colors.muted}>{c.asBuyer ? '(هو المشتري)' : '(هو البائع)'}</Label>
            <View style={{ flex: 1 }} />
            {c.order && <Num size={11} color={colors.muted}>{c.order}</Num>}
            <Label size={11} color={colors.muted}>{c.when}</Label>
          </Tap>
        ))}
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2), flexWrap: 'wrap' },
  line: { flexDirection: 'row', alignItems: 'center', gap: space(2), minHeight: 30 },
  back: { flexDirection: 'row', alignItems: 'center', gap: space(2), alignSelf: 'flex-start', paddingVertical: space(1) },
  shot: { width: '100%', height: 260, borderRadius: radius.md, backgroundColor: colors.bg },
  session: { gap: 2, paddingVertical: space(1), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
});
