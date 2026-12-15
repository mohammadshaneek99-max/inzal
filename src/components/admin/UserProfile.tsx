import { storeStatusName } from './StoreClosing';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import {
  adminResolveFlag, adminSetPlayerId, adminSetStoreBadge, adminUserConversations, adminUserExtra, adminUserOrders, adminUserProfile, ago,
  docTypeNames, ledgerTitle, storeBadgeNames, type AdminConv, type AdminUserExtra, type AdminUserOrder, type AdminUserProfile, type StoreBadge,
} from '../../data/api';
import { errorText } from '../../lib/errors';
import { signedUrls } from '../../lib/upload';
import { useQuery } from '../../lib/useQuery';
import { colors, radius, space } from '../../theme';
import { Chip, Field } from '../kit';
import { Card, Label, Num, Pill, Tap, usd } from '../ui';
import { Act, type AdminAct } from './parts';
import { dirIcon } from '../../lib/rtl';

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const moneyStatus: Record<string, string> = {
  pending: 'قيد المراجعة', confirmed: 'أُضيف', rejected: 'مرفوض', paid: 'حُوّل', expired: 'انتهى', cancelled: 'ملغي', awaiting_payment: 'بانتظار التحويل',
};
const ticketStatus: Record<string, string> = { open: 'مفتوحة', answered: 'تم الرد', closed: 'مغلقة' };
const statusAr: Record<string, string> = {
  paid: 'مدفوع', accepted: 'مقبول', delivered: 'مسلّم', completed: 'مكتمل', disputed: 'نزاع', refunded: 'مُسترَد', cancelled: 'ملغي',
};

function Section({ title, icon, children }: { title: string; icon: 'person' | 'game-controller' | 'finger-print' | 'wallet' | 'storefront' | 'globe' | 'phone-portrait' | 'receipt' | 'chatbubbles' | 'warning' | 'cash' | 'gift' | 'help-buoy'; children: React.ReactNode }) {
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
  const { data: u, reload, loading: uLoading, error: uError } = useQuery(() => adminUserProfile(userId), null as AdminUserProfile | null, [userId]);
  const { data: orders } = useQuery(() => adminUserOrders(userId), [] as AdminUserOrder[], [userId]);
  const { data: convs } = useQuery(() => adminUserConversations(userId), [] as AdminConv[], [userId]);
  const { data: x, reload: reloadExtra } = useQuery(() => adminUserExtra(userId), null as AdminUserExtra | null, [userId]);
  const shots = [u?.player?.screenshot, u?.verification?.docPath].filter(Boolean) as string[];
  const { data: urls } = useQuery(() => signedUrls('verification', shots), [] as string[], [shots.join('|')]);
  const [newId, setNewId] = useState('');
  const [why, setWhy] = useState('');

  if (!u) {
    if (uLoading) return <Label color={colors.muted} align="center">...</Label>;
    return (
      <View style={{ gap: space(2), alignItems: 'center' }}>
        <Label size={13} color={colors.danger} align="center">{uError ? errorText(uError) : 'لم نعثر على هذا المستخدم.'}</Label>
        <Act label="أعد المحاولة" tone="plain" onPress={reload} />
        <Act label="العودة إلى القائمة" tone="plain" onPress={onClose} />
      </View>
    );
  }
  const shotUrl = u.player?.screenshot ? urls[0] : undefined;
  const docUrl = u.verification?.docPath ? urls[u.player?.screenshot ? 1 : 0] : undefined;

  return (
    <View style={{ gap: space(3) }}>
      <Tap label="العودة إلى القائمة" onPress={onClose} style={styles.back}>
        <Ionicons name={dirIcon('arrow-forward')} size={18} color={colors.text} />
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

      {(u.store || x?.store) && (
        <Section title={x?.store && !x.store.owner ? 'المتجر (مساعد فيه)' : 'المتجر'} icon="storefront">
          {(() => {
            const sid = u.store?.id ?? x?.store?.id ?? '';
            const sname = u.store?.name ?? x?.store?.name ?? '';
            return (
              <Tap label={sname} onPress={() => router.push(`/store/${sid}`)}>
                <Label size={15} weight="heavy" color={colors.primaryBright}>{sname}</Label>
              </Tap>
            );
          })()}
          {u.store && <>
            <Line k="الحالة / المستوى" v={`${storeStatusName(u.store.status)} / ${({ new: 'جديد', bronze: 'برونزي', silver: 'فضي', gold: 'ذهبي', legend: 'أسطوري', standard: 'عادي', trusted: 'موثوق', elite: 'نخبة' } as Record<string, string>)[u.store.tier] ?? u.store.tier}`} />
            <Line k="صفقات / تقييم" v={`${u.store.deals} / ${u.store.rating.toFixed(1)}`} />
            <Line k="البلد" v={u.store.country} />
          </>}
          {x?.store && <>
            {x.store.bio && <Label size={12} color={colors.textSoft}>{x.store.bio}</Label>}
            <Line k="فُتح في" v={day(x.store.created)} />
            <Line k="منتجات منشورة / موقوفة / مباعة" v={`${x.store.listings.active} / ${x.store.listings.paused} / ${x.store.listings.sold}`} mono />
            <Line k="طلبات مفتوحة الآن" v={x.store.openOrders} mono />
            <Line k="مكتملة / فيها نزاع" v={`${x.store.completed} / ${x.store.disputed}`} mono />
            <Line k="عدد التقييمات" v={x.store.reviews} mono />
            <Label size={13} weight="bold">شارة المتجر</Label>
            <View style={styles.row}>
              <Chip label="بدون" active={!x.store.badge} onPress={() => act(async () => { await adminSetStoreBadge(x.store!.id, null); await reloadExtra(); })} />
              {(Object.keys(storeBadgeNames) as StoreBadge[]).map((b) => (
                <Chip key={b} label={storeBadgeNames[b]} active={x.store!.badge === b}
                  onPress={() => act(async () => { await adminSetStoreBadge(x.store!.id, b); await reloadExtra(); })} />
              ))}
            </View>
            <Label size={13} weight="bold">{`فريق المتجر (${x.store.team.length})`}</Label>
            {x.store.team.length === 0 && <Label size={12} color={colors.muted}>لا يوجد مساعدون.</Label>}
            {x.store.team.map((m) => (
              <View key={m.id} style={styles.line}>
                <Ionicons name="person-outline" size={14} color={colors.icon} />
                <Label size={13} weight="bold">{m.name}</Label>
                <View style={{ flex: 1 }} />
                <Label size={11} color={colors.muted}>{`منذ ${day(m.since)}`}</Label>
              </View>
            ))}
          </>}
        </Section>
      )}

      {x && (
        <Section title="المال" icon="cash">
          <Line k="وجهة السحب" v={x.payout ? `${x.payout.method ?? ''} • ${x.payout.to}` : 'لم تُحدَّد'} />
          {x.payout && <Line k="حُدّدت في" v={day(x.payout.since)} />}
          <Label size={13} weight="bold">آخر طلبات الشحن</Label>
          {x.topups.length === 0 && <Label size={12} color={colors.muted}>لا يوجد.</Label>}
          {x.topups.map((t) => (
            <View key={t.ref} style={styles.line}>
              <Num size={12}>{t.ref}</Num>
              <Label size={12} color={colors.textSoft}>{`${t.method}${t.local ? ` • ${t.local} دينار` : ''}`}</Label>
              <View style={{ flex: 1 }} />
              <Label size={11} color={t.status === 'rejected' ? colors.danger : colors.muted}>{moneyStatus[t.status] ?? t.status}</Label>
              <Num size={12} color={colors.gold}>{usd(t.amount)}</Num>
            </View>
          ))}
          <Label size={13} weight="bold">آخر طلبات السحب</Label>
          {x.withdrawals.length === 0 && <Label size={12} color={colors.muted}>لا يوجد.</Label>}
          {x.withdrawals.map((w) => (
            <View key={w.ref} style={styles.line}>
              <Num size={12}>{w.ref}</Num>
              <Label size={12} color={colors.textSoft} numberOfLines={1} style={{ flexShrink: 1 }}>{w.to}</Label>
              <View style={{ flex: 1 }} />
              <Label size={11} color={w.status === 'rejected' ? colors.danger : colors.muted}>{moneyStatus[w.status] ?? w.status}</Label>
              <Num size={12} color={colors.gold}>{usd(w.amount)}</Num>
            </View>
          ))}
          <Label size={13} weight="bold">آخر حركات المحفظة</Label>
          {x.ledger.length === 0 && <Label size={12} color={colors.muted}>لا يوجد.</Label>}
          {x.ledger.map((l, i) => (
            <View key={i} style={styles.line}>
              <Label size={12}>{ledgerTitle(l.kind)}</Label>
              <Label size={11} color={colors.muted}>{l.bucket}</Label>
              <View style={{ flex: 1 }} />
              <Label size={11} color={colors.muted}>{day(l.at)}</Label>
              <Num size={12} color={l.amount > 0 ? colors.success : colors.danger}>{usd(l.amount, true)}</Num>
            </View>
          ))}
        </Section>
      )}

      {x && (
        <Section title="الدعوات والتقييمات" icon="gift">
          <Line k="رمز دعوته" v={x.referral.code} mono />
          <Line k="دعاه" v={x.referral.invitedBy?.name ?? '—'} />
          <Line k="سجّلوا برمزه" v={x.referral.invited} mono />
          <Line k="تقييمات كتبها" v={x.reviewsWritten} mono />
        </Section>
      )}

      {x && x.tickets.length > 0 && (
        <Section title="تذاكر الدعم" icon="help-buoy">
          {x.tickets.map((t) => (
            <Tap key={t.id} label={t.subject} onPress={() => router.push(`/support/${t.id}`)} style={styles.line}>
              <Num size={12}>{t.number}</Num>
              <Label size={12} numberOfLines={1} style={{ flex: 1 }}>{t.subject}</Label>
              <Label size={11} color={colors.muted}>{ticketStatus[t.status] ?? t.status}</Label>
            </Tap>
          ))}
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
