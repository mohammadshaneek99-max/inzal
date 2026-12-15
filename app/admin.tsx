import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Chip, ConfirmDialog, EmptyState, Field, LoadMore, requireAuth } from '../src/components/kit';
import { Card, Label, Num, Pill, Screen, ScreenHeader, Toggle, usd } from '../src/components/ui';
import {
  adminSearchListings, adminSetupTelegram, fetchAdminCategories, adminSetCategory, adminSetCategoryActive, adminSetCategoryHold, fetchAuditLog, type AdminCategory, type AuditEntry, adminSearchStores, adminSetCliqAlias, fetchCliqDeposit, fetchOwnershipQueue, fetchPlayerIdConflicts, fetchAdminStats, adminSearchUsers, adminSetUserBanned, adminBanScammer, fetchAdminTickets, setStoreTier, promoteListing,
  type AdminStats, type AdminUser, type AdminTicket, reviewOwnership, type OwnershipReview, type PlayerIdConflict, setStoreCountry, type AdminStore, adminSetPaymentMethod, adminUpdateListing, decideWithdrawal, fetchAdminQueues, fetchApplications,
  fetchFxRates, fetchPaymentMethods, fetchVerifications, docTypeNames, revealNationalId, reviewApplication, reviewTopup, reviewVerification,
  setFxRate, fetchFxPinned, unpinFxRate, fetchRareItems, saveRareItem, type AdminListing, type Application, type PaymentMethod, type RareItem, type Verification,
} from '../src/data/api';
import { adminQueues as demoQueues } from '../src/data/mock';
import { ar } from '../src/i18n/ar';
import { errorText } from '../src/lib/errors';
import { isLive } from '../src/lib/supabase';
import { AdminMfaGate } from '../src/components/AdminMfaGate';
import { AgentsAdmin } from '../src/components/admin/AgentsAdmin';
import { MoneyRules, Switches } from '../src/components/admin/Switches';
import { Health } from '../src/components/admin/Health';
import { BansAdmin } from '../src/components/admin/BansAdmin';
import { MetroAdmin } from '../src/components/admin/MetroAdmin';
import { UsdtUnmatched } from '../src/components/admin/UsdtUnmatched';
import { ApplicationCard } from '../src/components/admin/ApplicationCard';
import { Act, Row } from '../src/components/admin/parts';
import { CloseRequests, StoreCloseControl, storeStatusName } from '../src/components/admin/StoreClosing';
import { UserProfile } from '../src/components/admin/UserProfile';
import { StaffAdmin } from '../src/components/admin/StaffAdmin';
import { useStaff } from '../src/lib/staff';
import { ReportsAdmin } from '../src/components/admin/ReportsAdmin';
import { SectionsAdmin } from '../src/components/admin/SectionsAdmin';
import { HomeLayoutAdmin } from '../src/components/admin/HomeLayoutAdmin';
import { TextsAdmin } from '../src/components/admin/TextsAdmin';
import { TranslationsAdmin } from '../src/components/admin/TranslationsAdmin';
import { ThemeAdmin } from '../src/components/admin/ThemeAdmin';
import { ChatRemindersAdmin } from '../src/components/admin/ChatRemindersAdmin';
import { RatingsAdmin } from '../src/components/admin/RatingsAdmin';
import { BannersAdmin } from '../src/components/admin/BannersAdmin';
import { AdminDrawer, type DrawerGroup } from '../src/components/admin/AdminDrawer';
import { SeasonsAdmin } from '../src/components/admin/SeasonsAdmin';
import { SuspiciousAdmin } from '../src/components/admin/SuspiciousAdmin';
import { pickMedia, publicUrl, signedUrls, uploadFile } from '../src/lib/upload';
import { usePaged } from '../src/lib/usePaged';
import { useQuery } from '../src/lib/useQuery';
import { colors, radius, space } from '../src/theme';
import { countries, countryName, INTERNATIONAL_PRICE_CAP } from '../src/data/countries';
import { daysAr } from '../src/lib/arabic';
import { dirIcon } from '../src/lib/rtl';

const emptyQueues: typeof demoQueues = { topups: [], withdrawals: [], disputes: [], largeOrders: [], openReports: 0, openTickets: 0 };

type Tab = 'chats' | 'ratings' | 'theme' | 'texts' | 'translations' | 'home' | 'sections' | 'staff' | 'banners' | 'metro' | 'bans' | 'seasons' | 'agents' | 'suspicious' | 'cats' | 'audit' | 'stats' | 'users' | 'support' | 'reports' | 'ownership' | 'topups' | 'withdrawals' | 'disputes' | 'verify' | 'stores' | 'shops' | 'listings' | 'rares' | 'methods' | 'fx' | 'large';

function WithdrawalRow({ w, methodName, onPay, onReject, onUser }: {
  w: { id: string; user: string; address: string; when: string; amount: number; fee: number; method: string; reference?: string; destination?: string; holder?: string | null; userId?: string | null };
  methodName: (k: string) => string; onPay: (txRef: string) => void; onReject: () => void; onUser?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  // The transfer's own number (USDT TxID or the bank/CliQ reference) when the wallet shows one; optional,
  // since some transfers (e.g. Binance internal) show none. The audit log records «بدون رقم» then.
  const [txRef, setTxRef] = useState('');
  const dest = w.destination || w.address;
  const copy = async () => {
    await Clipboard.setStringAsync(dest);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  return (
    <Row title={w.user} sub={`${methodName(w.method)} • ${w.when}${w.reference ? ` • ${w.reference}` : ''}`} amount={w.amount}>
      <View style={{ flex: 1, gap: space(2) }}>
        <View style={styles.payBox}>
          <View style={styles.payLine}><Label size={13} color={colors.textSoft}>تحوّل له</Label><Num size={18} color={colors.gold}>{usd(w.amount - w.fee)}</Num></View>
          <View style={styles.payLine}><Label size={13} color={colors.textSoft}>الرسوم</Label><Num size={14}>{usd(w.fee)}</Num></View>
          {!!w.holder && <View style={styles.payLine}><Label size={13} color={colors.textSoft}>باسم</Label><Label size={14} weight="bold">{w.holder}</Label></View>}
          <Num size={13} color={colors.text}>{dest}</Num>
          <Pressable accessibilityRole="button" accessibilityLabel="نسخ عنوان السحب" onPress={copy} style={styles.copyBtn}>
            <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={18} color={colors.text} />
            <Label size={13} weight="bold">{copied ? 'نُسخ العنوان' : 'نسخ العنوان'}</Label>
          </Pressable>
        </View>
        <Field label={w.method === 'usdt_trc20' ? 'رقم العملية TxID (اختياري)' : 'رقم مرجع التحويل (اختياري)'} icon="receipt-outline"
          value={txRef} onChangeText={setTxRef} autoCapitalize="none" autoCorrect={false} maxLength={120}
          placeholder="إن ظهر لك رقم للعملية الصقه هنا" />
        <View style={styles.acts}>
          <Act label={ar.admin.pay} tone="ok" onPress={() => onPay(txRef.trim())} />
          <Act label={ar.admin.reject} tone="no" onPress={onReject} />
          {onUser && <Act label="ملف المستخدم" tone="plain" onPress={onUser} />}
        </View>
      </View>
    </Row>
  );
}

/** Identity documents are in a private bucket; admins get short-lived links. */
function VerificationCard({ v, onDecide }: { v: Verification; onDecide: (approve: boolean, reason?: string) => void }) {
  const { data: urls } = useQuery(() => signedUrls('verification', [v.docPath]), [] as string[], [v.docPath]);
  const [nid, setNid] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  // The video opens in the system player through a short-lived signed link.
  const playVideo = async () => {
    const [u] = await signedUrls('verification', [v.videoPath]);
    if (u) Linking.openURL(u);
  };
  return (
    <Card style={{ gap: space(3) }}>
      <View style={styles.top}>
        <Label size={15} weight="heavy">{v.legalName}</Label>
        <View style={{ flex: 1 }} />
        <Label size={12} color={colors.muted}>{v.when}</Label>
      </View>
      <Label size={13} color={colors.textSoft}>{`الحساب: ${v.name}${v.storeName ? ` • متجر ${v.storeName}` : ''}`}</Label>
      <Label size={13} color={colors.textSoft}>{`الوثيقة: ${docTypeNames[v.docType]}`}</Label>
      {v.playerId
        ? <Label size={13} color={colors.textSoft}>{`ببجي: ${v.playerId} • ${v.gameName ?? ''} (يجب أن ينطقها في الفيديو)`}</Label>
        : <Label size={13} color={colors.warn}>لم يسجّل معرّفه (ID) في ببجي بعد</Label>}
      {urls[0] ? <Image source={{ uri: urls[0] }} style={styles.doc} contentFit="cover" accessibilityLabel="صورة الوثيقة" /> : null}
      <Act label="تشغيل فيديو التحقق" tone="plain" onPress={playVideo} />
      <View style={styles.top}>
        <Label size={13} color={colors.textSoft}>{nid ? `رقم الوثيقة: ${nid}` : `رقم الوثيقة ينتهي بـ ${v.last4}`}</Label>
        <View style={{ flex: 1 }} />
        {!nid && (
          <Pressable accessibilityRole="button" onPress={async () => { try { setNid(await revealNationalId(v.userId)); } catch { setNid('—'); } }}>
            <Label size={12} weight="bold" color={colors.primaryBright}>كشف (يُسجَّل)</Label>
          </Pressable>
        )}
      </View>
      {rejecting ? (
        <View style={{ gap: space(2) }}>
          <Field label="سبب الرفض (يصل إليه)" value={reason} onChangeText={setReason} placeholder="مثلاً: الهوية غير واضحة في الفيديو" />
          <View style={styles.acts}>
            <Act label="تأكيد الرفض" tone="no" onPress={reason.trim().length >= 3 ? () => onDecide(false, reason.trim()) : undefined} />
            <Act label="تراجع" tone="plain" onPress={() => setRejecting(false)} />
          </View>
        </View>
      ) : (
        <View style={styles.acts}>
          <Act label="وثّق" tone="ok" onPress={() => onDecide(true)} />
          <Act label="ارفض" tone="no" onPress={() => setRejecting(true)} />
        </View>
      )}
    </Card>
  );
}

/** Stores: search, and change a store's country (local Jordan vs international). */
function StoresAdmin({ act, onUser }: { act: (fn: () => Promise<void>) => Promise<void>; onUser: (id: string) => void }) {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const { data: rows, reload } = useQuery(() => adminSearchStores(query), [] as AdminStore[], [query]);
  const [editing, setEditing] = useState<string | null>(null);
  const [picked, setPicked] = useState<string>('JO');
  const save = (s: AdminStore) => act(async () => { await setStoreCountry(s.id, picked); setEditing(null); await reload(); });
  return (
    <View style={{ gap: space(3) }}>
      <CloseRequests act={act} onChanged={reload} />
      <Field placeholder="ابحث باسم المتجر أو رابطه" icon="search" value={q} onChangeText={setQ} returnKeyType="search" onSubmitEditing={() => setQuery(q)} />
      {rows.length === 0 && <EmptyState text="لا توجد متاجر" icon="storefront-outline" />}
      {rows.map((s) => {
        const international = s.country !== 'JO';
        return (
          <Card key={s.id} style={{ gap: space(3) }}>
            <Pressable accessibilityRole="button" onPress={() => router.push(`/store/${s.id}`)} style={styles.top}>
              <View style={{ flex: 1, gap: 4 }}>
                <Label size={15} weight="heavy">{s.name}</Label>
                <Label size={12} color={colors.muted}>{`@${s.slug} • ${storeStatusName(s.status)}`}</Label>
                <View style={[styles.top, { flexWrap: 'wrap' }]}>
                  <Pill tone={international ? 'gold' : 'success'} icon="earth">{`${countryName(s.country)}${international ? ' • دولي' : ' • محلي'}`}</Pill>
                  {s.idVerified && <Pill tone="success" icon="finger-print">موثق بالهوية</Pill>}
                </View>
              </View>
            </Pressable>
            {s.ownerId && <Act label="ملف صاحب المتجر الكامل" tone="plain" onPress={() => onUser(s.ownerId!)} />}
            {editing === s.id ? (
              <View style={{ gap: space(2) }}>
                <Label size={13} weight="bold" color={colors.textSoft}>اختر البلد الجديد</Label>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                  {countries.map((c) => <Chip key={c.code} label={`${c.flag} ${c.name}`} active={picked === c.code} onPress={() => setPicked(c.code)} />)}
                </View>
                {picked !== 'JO' && !s.idVerified && (
                  <Label size={12} color={colors.warn}>{`بصفته دولياً غير موثّق: الحد \u2066$${INTERNATIONAL_PRICE_CAP}\u2069 للمنتج، والأرباح محجوزة ضعف مدة الضمان. تبقى المنتجات المنشورة فوق الحد، لكن أي تعديل عليها يجب أن يلتزم بالحد.`}</Label>
                )}
                <View style={styles.acts}>
                  <Act label={picked === s.country ? 'البلد نفسه' : `احفظ: ${countryName(picked)}`} tone="ok" onPress={picked === s.country ? undefined : () => save(s)} />
                  <Act label="إلغاء" tone="no" onPress={() => setEditing(null)} />
                </View>
              </View>
            ) : (
              <Act label="تغيير بلد المتجر" tone="plain" onPress={() => { setPicked(s.country); setEditing(s.id); }} />
            )}
            <View style={{ gap: space(2) }}>
              <Label size={12} weight="bold" color={colors.textSoft}>مستوى المتجر</Label>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                {(['new', 'verified', 'elite'] as const).map((t) => (
                  <Chip key={t} label={t === 'new' ? 'جديد' : t === 'verified' ? 'موثوق' : 'نخبة'} active={s.tier === t}
                    onPress={s.tier === t ? undefined : () => act(async () => { await setStoreTier(s.id, t); await reload(); })} />
                ))}
              </View>
            </View>
            <StoreCloseControl store={s} act={act} onChanged={reload} />
          </Card>
        );
      })}
    </View>
  );
}

function ListingsAdmin({ act }: { act: (fn: () => Promise<void>) => Promise<void> }) {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const { items: rows, reload, hasMore, loadMore, loading } = usePaged((offset, limit) => adminSearchListings(query, offset, limit), [query], (l) => l.id, 30);
  const [price, setPrice] = useState<Record<string, string>>({});
  const [removing, setRemoving] = useState<AdminListing | null>(null);
  const run = (fn: () => Promise<void>) => act(async () => { await fn(); await reload(); });
  return (
    <View style={{ gap: space(3) }}>
      <Field placeholder="ابحث باسم المنتج" icon="search" value={q} onChangeText={setQ} returnKeyType="search" onSubmitEditing={() => setQuery(q)} />
      {rows.length === 0 && <EmptyState text="لا توجد منتجات" icon="cube-outline" />}
      {rows.map((l) => (
        <Card key={l.id} style={{ gap: space(3) }}>
          <Pressable accessibilityRole="button" onPress={() => router.push(`/listing/${l.id}`)} style={styles.top}>
            <Image source={l.image} style={styles.thumb} contentFit="cover" />
            <View style={{ flex: 1, gap: 2 }}>
              <Label size={14} weight="heavy" numberOfLines={2}>{l.title}</Label>
              <Label size={12} color={colors.muted}>{`${l.store} • ${l.category}`}</Label>
              <View style={styles.top}>
                <Num size={15} color={colors.gold}>{usd(l.price)}</Num>
                <Pill tone={l.status === 'active' ? 'success' : 'gold'}>{l.status === 'active' ? 'منشور' : l.status === 'paused' ? 'موقوف' : l.status === 'sold' ? 'مُباع' : l.status}</Pill>
              </View>
            </View>
          </Pressable>
          {l.status !== 'sold' && (
            <View style={{ flexDirection: 'row', gap: space(2), alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Field placeholder="سعر جديد $" keyboardType="decimal-pad" value={price[l.id] ?? ''} onChangeText={(v) => setPrice((p) => ({ ...p, [l.id]: v }))} />
              </View>
              <Act label="تغيير السعر" tone="plain" onPress={() => { const n = Number(price[l.id]); if (n > 0) run(() => adminUpdateListing(l.id, { price: n, reason: 'تعديل سعر من الإدارة' })); }} />
            </View>
          )}
          {l.status !== 'sold' && (
            <View style={styles.acts}>
              {l.status === 'active'
                ? <Act label="أوقف" tone="plain" onPress={() => run(() => adminUpdateListing(l.id, { status: 'paused', reason: 'إيقاف من الإدارة' }))} />
                : <Act label="انشر" tone="ok" onPress={() => run(() => adminUpdateListing(l.id, { status: 'active' }))} />}
              <Act label="احذف" tone="no" onPress={() => setRemoving(l)} />
            </View>
          )}
          {l.status === 'active' && (
            <View style={styles.acts}>
              <Act label="تثبيت في أعلى القسم 7 أيام" tone="plain" onPress={() => run(() => promoteListing(l.id, 'list_top', 7).then(() => undefined))} />
              <Act label="مميز في الرئيسية 7 أيام" tone="plain" onPress={() => run(() => promoteListing(l.id, 'home_featured', 7).then(() => undefined))} />
            </View>
          )}
        </Card>
      ))}
      <LoadMore hasMore={hasMore} loading={loading && rows.length > 0} onPress={loadMore} />
      <ConfirmDialog visible={!!removing} danger title="حذف المنتج؟" message={removing?.title} confirmLabel="احذف"
        onCancel={() => setRemoving(null)}
        onConfirm={() => { const l = removing; setRemoving(null); if (l) run(() => adminUpdateListing(l.id, { status: 'removed', reason: 'حذف من الإدارة' })); }} />
    </View>
  );
}

const money2 = (n: number) => usd(n);

/** Numbers at a glance: today / 7 days / 30 days, plus what is waiting right now. */
function StatsAdmin({ onOpen }: { onOpen: (t: Tab) => void }) {
  const { data: s, loading, error } = useQuery(fetchAdminStats, null as AdminStats | null);
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('day');
  if (error != null) return <Label size={13} color={colors.danger}>{errorText(error)}</Label>;
  if (!s) return loading ? <Label size={13} color={colors.muted} align="center">…</Label> : <EmptyState text="لا توجد أرقام" icon="stats-chart-outline" />;
  const p = s.periods[period];
  const tile = (label: string, value: string, tone?: string) => (
    <Card key={label} style={styles.tile}>
      <Label size={12} color={colors.muted}>{label}</Label>
      <Num size={18} color={tone ?? colors.text}>{value}</Num>
    </Card>
  );
  const waiting: { label: string; n: number; tab: Tab }[] = [
    { label: 'نزاعات مفتوحة', n: s.now.open_disputes, tab: 'disputes' },
    { label: 'شحن بانتظار المراجعة', n: s.now.pending_topups, tab: 'topups' },
    { label: 'سحب بانتظار الدفع', n: s.now.pending_withdrawals, tab: 'withdrawals' },
    { label: 'تذاكر دعم مفتوحة', n: s.now.open_tickets, tab: 'support' },
    { label: 'بلاغات مفتوحة', n: s.now.open_reports, tab: 'reports' },
  ];
  return (
    <View style={{ gap: space(3) }}>
      <View style={{ flexDirection: 'row', gap: space(2) }}>
        {(['day', 'week', 'month'] as const).map((k) => <Chip key={k} label={k === 'day' ? 'آخر 24 ساعة' : k === 'week' ? '7 أيام' : '30 يوم'} active={period === k} onPress={() => setPeriod(k)} />)}
      </View>
      <View style={styles.tiles}>
        {tile('المبيعات المكتملة', money2(p.gmv), colors.gold)}
        {tile('العمولة', money2(p.commission), colors.success)}
        {tile('طلبات جديدة', String(p.orders))}
        {tile('طلبات مكتملة', String(p.completed))}
        {tile('نزاعات', String(p.disputes), p.disputes ? colors.danger : undefined)}
        {tile('مستخدمون جدد', String(p.signups))}
        {tile('شحن مؤكد', money2(p.topups))}
      </View>
      <Label size={15} weight="heavy">أنا بانتظارك الآن</Label>
      {waiting.map((w) => (
        <Pressable key={w.tab} accessibilityRole="button" onPress={() => onOpen(w.tab)} style={[styles.top, styles.waitRow]}>
          <Label size={14} style={{ flex: 1 }}>{w.label}</Label>
          <Num size={15} color={w.n ? colors.warn : colors.muted}>{String(w.n)}</Num>
          <Ionicons name={dirIcon('chevron-back')} size={16} color={colors.muted} />
        </Pressable>
      ))}
      <Label size={15} weight="heavy">الوضع العام</Label>
      <View style={styles.tiles}>
        {tile('المستخدمون', String(s.now.users))}
        {tile('متاجر فعّالة', String(s.now.stores))}
        {tile('منتجات منشورة', String(s.now.listings))}
        {tile('طلبات جارية', String(s.now.open_orders))}
        {tile('محجوز لدى الوسيط', money2(s.now.escrow_held), colors.gold)}
        {tile('أرصدة المستخدمين', money2(s.now.user_balances))}
      </View>
      {s.top.length > 0 && <Label size={15} weight="heavy">الأقسام الأكثر مبيعاً (30 يوماً)</Label>}
      {s.top.map((c) => (
        <View key={c.name} style={[styles.top, styles.waitRow]}>
          <Label size={14} style={{ flex: 1 }}>{c.name}</Label>
          <Label size={12} color={colors.muted}>{`${c.orders} طلب`}</Label>
          <Num size={14} color={colors.gold}>{money2(c.gmv)}</Num>
        </View>
      ))}
    </View>
  );
}

/** Find any user by email or name: balance, store, last sign-in; ban or unban (never admins). */
/** Registers the bot's webhook once the owner has put TELEGRAM_BOT_TOKEN in Supabase Secrets. */
function TelegramSetup() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async () => {
    setBusy(true); setMsg(null);
    try { const u = await adminSetupTelegram(); setMsg({ ok: true, text: `البوت @${u} يعمل. يستطيع التجار الربط من لوحة البائع.` }); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : errorText(e) }); }
    finally { setBusy(false); }
  };
  return (
    <Card style={{ gap: space(2) }}>
      <Label size={15} weight="heavy">بوت تيليجرام</Label>
      <Label size={12} color={colors.textSoft}>بعد إضافة TELEGRAM_BOT_TOKEN في Supabase Secrets، اضغط هنا مرة واحدة (وكلما غيّرت الرمز).</Label>
      <View style={styles.acts}><Act label={busy ? '...' : 'تفعيل البوت'} tone="ok" onPress={busy ? undefined : run} /></View>
      {msg && <Label size={12} color={msg.ok ? colors.success : colors.danger}>{msg.text}</Label>}
    </Card>
  );
}

function CategoryEditor({ c, onSave, onToggle }: { c: AdminCategory; onSave: (c: AdminCategory, holdDays: number) => void; onToggle: (active: boolean) => void }) {
  const [v, setV] = useState({
    commission: String(Math.round(c.commission * 1000) / 10), accept: String(c.acceptMinutes), deliver: String(c.deliverMinutes),
    confirm: String(c.autoConfirmMinutes), warranty: String(c.warrantyDays), hold: String(c.holdDays),
  });
  const [asking, setAsking] = useState(false);
  const [askToggle, setAskToggle] = useState(false);
  const set = (k: keyof typeof v) => (t: string) => setV((x) => ({ ...x, [k]: t }));
  const next: AdminCategory = {
    ...c, commission: (Number(v.commission) || 0) / 100, acceptMinutes: Math.round(Number(v.accept) || 0),
    deliverMinutes: Math.round(Number(v.deliver) || 0), autoConfirmMinutes: Math.round(Number(v.confirm) || 0), warrantyDays: Math.round(Number(v.warranty) || 0),
  };
  return (
    <Card style={{ gap: space(2) }}>
      <View style={styles.top}>
        <Label size={15} weight="heavy" style={{ flex: 1 }}>{c.name}</Label>
        <Label size={12} weight="heavy" color={c.active ? colors.success : colors.danger}>{c.active ? 'يعمل' : 'متوقف'}</Label>
      </View>
      <View style={styles.grid}>
        <View style={styles.cell}><Field label="العمولة %" keyboardType="decimal-pad" value={v.commission} onChangeText={set('commission')} /></View>
        <View style={styles.cell}><Field label="مهلة القبول (دقيقة)" keyboardType="number-pad" value={v.accept} onChangeText={set('accept')} /></View>
        <View style={styles.cell}><Field label="مهلة التسليم (دقيقة)" keyboardType="number-pad" value={v.deliver} onChangeText={set('deliver')} /></View>
        <View style={styles.cell}><Field label="مدة الفحص (دقيقة)" keyboardType="number-pad" value={v.confirm} onChangeText={set('confirm')} /></View>
        <View style={styles.cell}><Field label="الضمان الافتراضي (يوم)" keyboardType="number-pad" value={v.warranty} onChangeText={set('warranty')} /></View>
        <View style={styles.cell}><Field label="تعليق الأرباح (يوم)" keyboardType="number-pad" value={v.hold} onChangeText={set('hold')} /></View>
      </View>
      <Label size={11} color={colors.muted}>العمولة 0-30%، القبول 5-1440، التسليم 10-10080، الفحص 30-20160 دقيقة، الضمان 0-90 يوماً، تعليق الأرباح 0-90 يوماً (يتضاعف للمتجر الجديد). يسري التغيير على الطلبات الجديدة فقط.</Label>
      <View style={styles.acts}>
        <Act label="حفظ" tone="ok" onPress={() => setAsking(true)} />
        <Act label={c.active ? 'إيقاف القسم' : 'تشغيل القسم'} tone={c.active ? 'no' : 'plain'} onPress={() => setAskToggle(true)} />
      </View>
      <ConfirmDialog visible={askToggle} danger={c.active} title={c.active ? `إيقاف قسم ${c.name}؟` : `تشغيل قسم ${c.name}؟`} confirmLabel={c.active ? 'أوقف' : 'شغّل'}
        message={c.active ? 'تختفي منتجاته من التطبيق، ولا يُنشر فيه ولا يُشترى منه. الطلبات الجارية تكمل كالمعتاد.' : 'تعود منتجاته إلى الظهور ويُفتح النشر والشراء فيه.'}
        onCancel={() => setAskToggle(false)} onConfirm={() => { setAskToggle(false); onToggle(!c.active); }} />
      <ConfirmDialog visible={asking} title={`تغيّر إعدادات ${c.name}؟`} confirmLabel="احفظ"
        message={`العمولة ${v.commission}% • القبول ${v.accept} د • التسليم ${v.deliver} د • الفحص ${v.confirm} د • الضمان ${daysAr(Number(v.warranty))} • تعليق الأرباح ${v.hold} يوم`}
        onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); onSave(next, Math.round(Number(v.hold) || 0)); }} />
    </Card>
  );
}

function CategoriesAdmin({ act }: { act: (fn: () => Promise<void>) => Promise<void> }) {
  const { data: cats, reload } = useQuery(fetchAdminCategories, [] as AdminCategory[]);
  return (
    <View style={{ gap: space(3) }}>
      {cats.length === 0 && <EmptyState text="لا توجد أقسام" icon="grid-outline" />}
      {cats.map((c) => <CategoryEditor key={`${c.slug}:${c.active}:${c.holdDays}:${c.commission}:${c.acceptMinutes}:${c.deliverMinutes}:${c.autoConfirmMinutes}:${c.warrantyDays}`} c={c}
        onSave={(x, hold) => act(async () => { await adminSetCategory(x); if (hold !== c.holdDays) await adminSetCategoryHold(c.slug, hold); await reload(); })}
        onToggle={(a) => act(async () => { await adminSetCategoryActive(c.slug, a); await reload(); })} />)}
    </View>
  );
}

const auditLabels: Record<string, string> = {
  'category.settings': 'إعدادات قسم', 'category.active': 'تشغيل أو إيقاف قسم', 'category.hold': 'مدة تعليق الأرباح', 'switch.set': 'مفتاح طوارئ',
  'setting.set': 'قاعدة مال', 'staff.set': 'صلاحيات موظف', 'store.member_join': 'انضمام مساعد متجر', 'store.member_remove': 'إزالة مساعد متجر',
  'dispute.resolve': 'حكم نزاع', 'fraud.freeze': 'تجميد أو فك تجميد', 'flag.resolve': 'إغلاق تنبيه', 'user.flag_clear': 'إزالة تنبيه عن مستخدم',
  'withdrawal.paid': 'سحب مدفوع', 'withdrawal.reject': 'رفض سحب',
  'topup.approve': 'قبول شحن', 'topup.reject': 'رفض شحن', 'topup.auto_approve': 'شحن تلقائي', 'topup.auto_match': 'شحن USDT تلقائي',
  'topup.assign_unmatched': 'إسناد تحويل USDT', 'topup.card': 'شحن بالبطاقة', 'topup.card_mismatch': 'مبلغ بطاقة غير مطابق',
  'topups.approved': 'قبول شحن', 'topups.confirmed': 'قبول شحن', 'topups.rejected': 'رفض شحن',
  'store_applications.approved': 'قبول متجر', 'store_applications.rejected': 'رفض متجر', 'store.close': 'إغلاق متجر', 'store.reopen': 'إعادة فتح متجر',
  'store.tier': 'مستوى متجر', 'store.country': 'بلد متجر',
  'listing_ownership.approved': 'قبول ملكية', 'listing_ownership.rejected': 'رفض ملكية', 'listing.moderate': 'تعديل منتج', 'report.decide': 'قرار بلاغ',
  'verification.review': 'مراجعة توثيق متجر', 'user_verification.review': 'مراجعة توثيق هوية', 'user_verification.reveal': 'عرض وثيقة هوية',
  'user_verification.reopen': 'إعادة فتح توثيق', 'user.view': 'فتح ملف مستخدم', 'chat.view': 'قراءة محادثة', 'player_id_change': 'تغيير معرّف لاعب',
  'scammer.ban': 'حظر محتال', 'scammer.unban': 'رفع حظر',
  'payment_method.set': 'طريقة دفع', 'payment_method.cliq_alias': 'اسم كليك', 'fx.set': 'سعر صرف', 'fx.unpin': 'إلغاء تثبيت سعر صرف',
  'banner.review': 'مراجعة إعلان', 'banner.stop': 'إيقاف إعلان',
  'promotion.activate': 'ترويج', 'subscription.activate': 'اشتراك', 'rare_item.save': 'نادرة', 'metro_item.save': 'غرض مترو', 'metro_item.images': 'صور غرض مترو',
  'season.save': 'موسم', 'agent.register': 'وكيل',
  'timer.error': 'خطأ في المؤقتات',
};
const auditEntities: Record<string, string> = {
  topup: 'شحن', topups: 'شحن', withdrawal: 'سحب', withdrawals: 'سحب', order: 'طلب', orders: 'طلب', store: 'متجر', stores: 'متجر',
  user: 'مستخدم', profile: 'مستخدم', listing: 'منتج', listings: 'منتج', setting: 'إعداد', category: 'قسم', report: 'بلاغ',
  conversation: 'محادثة', payment_method: 'طريقة دفع', fx_rate: 'سعر صرف', store_applications: 'طلب متجر', banner: 'إعلان',
  listing_ownership: 'ملكية', user_verification: 'توثيق هوية', switch: 'مفتاح', season: 'موسم', agent: 'وكيل',
};
const auditKeys: Record<string, string> = {
  amount: 'المبلغ', fee: 'العمولة', before: 'قبل', after: 'بعد', refund: 'المُعاد للمشتري', reason: 'السبب', note: 'ملاحظة', sections: 'الأقسام',
  paused: 'موقوف', frozen: 'مجمّد', tx: 'رقم العملية', tx_ref: 'رقم العملية', approved: 'مقبول', status: 'الحالة', tier: 'المستوى', country: 'البلد',
  number: 'رقم الطلب', order: 'الطلب', per_usd: 'السعر', code: 'العملة', alias: 'الاسم المستعار', days: 'الأيام', active: 'يعمل', net: 'الصافي',
};
/** IDs of the person who acted or was acted on say nothing to a reader; they stay in the database. */
const auditHidden = new Set(['by', 'user', 'user_id', 'admin', 'actor', 'store_id', 'order_id', 'listing_id', 'topup_id']);
const auditSections: Record<string, string> = { support: 'الدعم', money: 'الشحن والسحب', verify: 'التوثيق', disputes: 'النزاعات' };
const isId = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(v);
function auditValue(k: string, v: unknown): string {
  if (v === true) return 'نعم';
  if (v === false) return 'لا';
  if (v === null || v === undefined) return 'لا شيء';
  if (Array.isArray(v)) return v.length ? v.map((x) => auditSections[String(x)] ?? String(x)).join('، ') : 'لا شيء';
  if (typeof v === 'number' && ['amount', 'fee', 'refund', 'net'].includes(k)) return usd(v);
  if (typeof v === 'object') return '…';
  return String(v);
}
function auditDetails(d: Record<string, unknown>): string {
  return Object.entries(d).filter(([k, v]) => !auditHidden.has(k) && !isId(v))
    .map(([k, v]) => `${auditKeys[k] ?? k}: ${auditValue(k, v)}`).join(' • ');
}
function AuditAdmin() {
  const { items, loading, hasMore, loadMore, error } = usePaged<AuditEntry>((o, l) => fetchAuditLog(o, l), [], (a) => a.id, 30);
  return (
    <View style={{ gap: space(2) }}>
      <Field placeholder="رقم طلب للمراجعة (INZ-…)" icon="search" autoCapitalize="characters" returnKeyType="go"
        onSubmitEditing={(e) => { const n = e.nativeEvent.text.trim().toUpperCase(); if (n) router.push(`/order/${n}`); }} />
      {!!error && <Label size={13} color={colors.danger}>{errorText(error)}</Label>}
      {!loading && items.length === 0 && <EmptyState text="السجل فارغ" icon="document-text-outline" />}
      {items.map((a) => (
        <Card key={a.id} style={{ gap: 4 }}>
          <View style={styles.top}>
            <Label size={14} weight="heavy" style={{ flex: 1 }}>{auditLabels[a.action] ?? a.action}</Label>
            <Label size={11} color={colors.muted}>{a.when}</Label>
          </View>
          <Label size={12} color={colors.textSoft}>{`${a.actor || 'النظام'} • ${auditEntities[a.entity] ?? a.entity}${a.entityId && !isId(a.entityId) ? ` ${a.entityId}` : ''}`}</Label>
          {a.details && !!auditDetails(a.details as Record<string, unknown>) && <Label size={12} color={colors.muted} numberOfLines={4}>{auditDetails(a.details as Record<string, unknown>)}</Label>}
        </Card>
      ))}
      <LoadMore hasMore={hasMore} loading={loading && items.length > 0} onPress={loadMore} />
    </View>
  );
}

function UsersAdmin({ act }: { act: (fn: () => Promise<void>) => Promise<void> }) {
  const [banning, setBanning] = useState<AdminUser | null>(null);
  const [scammer, setScammer] = useState<AdminUser | null>(null);
  const [scamReason, setScamReason] = useState('');
  const [scamOrder, setScamOrder] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const { data: rows, reload } = useQuery(() => adminSearchUsers(query), [] as AdminUser[], [query]);
  const [profileOf, setProfileOf] = useState<string | null>(null);
  if (profileOf) return <UserProfile userId={profileOf} act={act} onClose={() => setProfileOf(null)} />;
  return (
    <View style={{ gap: space(3) }}>
      <Field placeholder="ابحث بالبريد الإلكتروني أو الاسم" icon="search" autoCapitalize="none" value={q} onChangeText={setQ} returnKeyType="search" onSubmitEditing={() => setQuery(q)} />
      <ConfirmDialog visible={!!banning} danger title="حظر هذا المستخدم؟" confirmLabel="احظر"
        message={banning ? `${banning.name || banning.email}: لن يتمكن من الشراء أو البيع أو السحب إلى أن ترفع الحظر.` : undefined}
        onCancel={() => setBanning(null)}
        onConfirm={() => { const u = banning!; setBanning(null); act(async () => { await adminSetUserBanned(u.id, true); await reload(); }); }} />
      {scammer && (
        <Card style={{ gap: space(2), borderColor: colors.danger }}>
          <Label size={15} weight="heavy" color={colors.danger}>{`حظر محتال: ${scammer.name || scammer.email}`}</Label>
          <Label size={12} color={colors.textSoft}>
            يُحظر حسابه وكل حساب دخل من أجهزته، وتُحظر أجهزته كلها، وتُعلَّم شبكاته، وتُحظر معرّفاته في ببجي وهويته، ويُوقف متجره. يُرفع الحظر من تبويب «الحظر» فقط.
          </Label>
          <Field placeholder="ماذا فعل؟ (السبب)" value={scamReason} onChangeText={setScamReason} multiline />
          <Field placeholder="رقم الطلب (اختياري) مثل INZ-123456" autoCapitalize="characters" value={scamOrder} onChangeText={setScamOrder} />
          <View style={styles.acts}>
            <Act label="حظر الآن" tone="no" onPress={scamReason.trim().length < 5 ? undefined : () => {
              const u = scammer; setScammer(null);
              act(async () => { await adminBanScammer(u.id, scamReason.trim(), scamOrder.trim() || undefined); await reload(); });
            }} />
            <Act label="تراجع" tone="plain" onPress={() => setScammer(null)} />
          </View>
        </Card>
      )}
      {rows.length === 0 && <EmptyState text="لا توجد نتائج" icon="people-outline" />}
      {rows.map((u) => (
        <Card key={u.id} style={{ gap: space(2), borderColor: u.banned ? colors.danger : undefined }}>
          <View style={styles.top}>
            <View style={{ flex: 1, gap: 2 }}>
              <Label size={15} weight="heavy">{u.name || '—'}</Label>
              <Label size={12} color={colors.muted}>{u.email}</Label>
            </View>
            {u.role === 'admin' && <Pill tone="gold" icon="shield">مدير</Pill>}
            {u.banned && <Pill tone="gold" icon="ban">محظور</Pill>}
          </View>
          <Label size={12} color={colors.textSoft}>{`الرصيد ${money2(u.available)} • لدى الوسيط ${money2(u.escrow)} • انضم ${u.joined}${u.lastSeen ? ` • آخر دخول ${u.lastSeen}` : ''}`}</Label>
          {u.storeName && u.storeId && (
            <Pressable onPress={() => router.push(`/store/${u.storeId}`)}><Label size={13} weight="bold" color={colors.primaryBright}>{`متجر: ${u.storeName}`}</Label></Pressable>
          )}
          <Act label="الملف الكامل" tone="plain" onPress={() => setProfileOf(u.id)} />
          {u.role !== 'admin' && (
            <View style={styles.acts}>
              {u.banned
                ? <Act label="فك الحظر" tone="ok" onPress={() => act(async () => { await adminSetUserBanned(u.id, false); await reload(); })} />
                : <Act label="حظر المستخدم" tone="no" onPress={() => setBanning(u)} />}
              {!u.banned && <Act label="حظر محتال (جميع أجهزته)" tone="no" onPress={() => { setScammer(u); setScamReason(''); setScamOrder(''); }} />}
            </View>
          )}
        </Card>
      ))}
    </View>
  );
}

/** Every open support ticket; opening one shows the thread, and replies go out as «الدعم». */
function SupportAdmin() {
  const { data: rows } = useQuery(fetchAdminTickets, [] as AdminTicket[]);
  if (rows.length === 0) return <EmptyState text="لا توجد تذاكر مفتوحة" icon="chatbubbles-outline" />;
  return (
    <View style={{ gap: space(3) }}>
      {rows.map((t) => (
        <Pressable key={t.id} accessibilityRole="button" onPress={() => router.push(`/support/${t.id}`)}>
          <Card style={{ gap: 4 }}>
            <View style={styles.top}>
              <Label size={14} weight="heavy" style={{ flex: 1 }} numberOfLines={1}>{t.subject || t.number}</Label>
              <Pill tone={t.status === 'open' ? 'gold' : 'success'}>{t.status === 'open' ? 'بانتظار رد' : 'تم الرد عليها'}</Pill>
            </View>
            <Label size={12} color={colors.muted}>{`${t.number} • ${t.user} • ${t.when}`}</Label>
          </Card>
        </Pressable>
      ))}
    </View>
  );
}

/** Reports against stores (ban, no action, or false report) and appeals from banned stores. */
/** Names and pictures of rare items (the picture is shown on product pages and filters). */
function RaresAdmin({ act }: { act: (fn: () => Promise<void>) => Promise<void> }) {
  const { data: rares } = useQuery(fetchRareItems, [] as RareItem[]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [newKey, setNewKey] = useState('');
  const [newName, setNewName] = useState('');
  const pickImage = (r: RareItem, i: number) => act(async () => {
    const [p] = await pickMedia();
    if (!p) return;
    const path = await uploadFile('listing-media', 'rares', p);
    await saveRareItem({ key: r.key, name: names[r.key] ?? r.name, image: publicUrl('listing-media', path), sort: i, active: true });
  });
  return (
    <View style={{ gap: space(3) }}>
      <Label size={12} color={colors.muted}>تظهر التعديلات للمستخدمين عند فتح التطبيق من جديد.</Label>
      {rares.map((r, i) => (
        <Card key={r.key} style={{ gap: space(2) }}>
          <View style={styles.top}>
            {r.image ? <Image source={{ uri: r.image }} style={styles.thumb} contentFit="cover" /> : <View style={[styles.thumb, { backgroundColor: colors.surface }]} />}
            <View style={{ flex: 1 }}><Field value={names[r.key] ?? r.name} onChangeText={(v) => setNames((n) => ({ ...n, [r.key]: v }))} /></View>
          </View>
          <View style={styles.acts}>
            <Act label="صورة" tone="plain" onPress={() => pickImage(r, i)} />
            <Act label="حفظ الاسم" tone="ok" onPress={() => act(() => saveRareItem({ key: r.key, name: names[r.key] ?? r.name, image: r.image, sort: i, active: true }))} />
            <Act label="أخفِ" tone="no" onPress={() => act(() => saveRareItem({ key: r.key, name: r.name, image: r.image, sort: i, active: false }))} />
          </View>
        </Card>
      ))}
      <Card style={{ gap: space(2) }}>
        <Label size={14} weight="heavy">نادرة جديدة</Label>
        <Field placeholder="المفتاح بالإنجليزية (مثل: pharaoh_x)" autoCapitalize="none" value={newKey} onChangeText={setNewKey} />
        <Field placeholder="الاسم بالعربية" value={newName} onChangeText={setNewName} />
        <Act label="أضف" tone="ok" onPress={() => /^[a-z0-9_]{2,40}$/.test(newKey) && newName.trim()
          ? act(async () => { await saveRareItem({ key: newKey, name: newName.trim(), image: null, sort: rares.length, active: true }); setNewKey(''); setNewName(''); })
          : undefined} />
      </Card>
    </View>
  );
}

/** CliQ top-up proof: a short-lived link to the screenshot in the private evidence bucket. */
function ProofImage({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const show = async () => {
    if (!open && !url) { const [u] = await signedUrls('evidence', [path]); setUrl(u || null); }
    setOpen((v) => !v);
  };
  return (
    <View style={{ gap: space(2), width: '100%' }}>
      <Act label={open ? 'إخفاء صورة الإثبات' : 'عرض صورة الإثبات'} tone="plain" onPress={show} />
      {open && (url
        ? <Pressable onPress={() => Linking.openURL(url)}><Image source={{ uri: url }} style={styles.proof} contentFit="contain" /></Pressable>
        : <Label size={12} color={colors.danger}>تعذّر فتح الصورة.</Label>)}
    </View>
  );
}

/** The platform's CliQ alias: shown to buyers on the top-up screen, kept in the database (the repo is public). */
function CliqAliasEditor({ onSave }: { onSave: (alias: string) => void }) {
  const { data } = useQuery(fetchCliqDeposit, null as Awaited<ReturnType<typeof fetchCliqDeposit>>);
  const [alias, setAlias] = useState('');
  useEffect(() => { if (data?.alias) setAlias(data.alias); }, [data?.alias]);
  return (
    <Card style={{ gap: space(3) }}>
      <Label size={15} weight="heavy">اسم كليك المستعار للمنصة</Label>
      <Label size={12} color={colors.muted}>هذا ما يحوّل إليه المشتري. من دونه تظهر شاشة الشحن عبر كليك بعبارة «غير متاح حالياً».</Label>
      <Field label="Alias" icon="at-outline" autoCapitalize="characters" autoCorrect={false} value={alias} onChangeText={setAlias} />
      <Act label="حفظ الاسم المستعار" tone="ok" onPress={() => onSave(alias)} />
    </Card>
  );
}

function MethodEditor({ m, onSave }: { m: PaymentMethod; onSave: (m: PaymentMethod) => void }) {
  const [d, setD] = useState({
    topupFee: String(m.topupFeePercent), topupMin: String(m.topupMin), wFee: String(m.withdrawFeePercent),
    wFixed: String(m.withdrawFeeFixed), wMin: String(m.withdrawMin),
  });
  const [flags, setFlags] = useState({ topup: m.topup, withdraw: m.withdraw, active: m.active });
  const f = (k: keyof typeof d) => (v: string) => setD((x) => ({ ...x, [k]: v }));
  return (
    <Card style={{ gap: space(3) }}>
      <View style={styles.top}>
        <Label size={15} weight="heavy" style={{ flex: 1 }}>{m.name}</Label>
        <Label size={12} color={colors.muted}>مفعّلة</Label>
        <Toggle label="مفعّلة" value={flags.active} onValueChange={(v) => setFlags((x) => ({ ...x, active: v }))} />
      </View>
      <View style={styles.top}>
        <Chip label="شحن" active={flags.topup} onPress={() => setFlags((x) => ({ ...x, topup: !x.topup }))} />
        <Chip label="سحب" active={flags.withdraw} onPress={() => setFlags((x) => ({ ...x, withdraw: !x.withdraw }))} />
      </View>
      <View style={styles.grid}>
        <View style={styles.cell}><Field label="عمولة الشحن %" keyboardType="decimal-pad" value={d.topupFee} onChangeText={f('topupFee')} /></View>
        <View style={styles.cell}><Field label="أقل شحن $" keyboardType="decimal-pad" value={d.topupMin} onChangeText={f('topupMin')} /></View>
        <View style={styles.cell}><Field label="عمولة السحب %" keyboardType="decimal-pad" value={d.wFee} onChangeText={f('wFee')} /></View>
        <View style={styles.cell}><Field label="رسوم سحب ثابتة $" keyboardType="decimal-pad" value={d.wFixed} onChangeText={f('wFixed')} /></View>
        <View style={styles.cell}><Field label="أقل سحب $ (20+)" keyboardType="decimal-pad" value={d.wMin} onChangeText={f('wMin')} /></View>
      </View>
      <Act label="احفظ" tone="ok" onPress={() => onSave({
        ...m, topupFeePercent: Number(d.topupFee) || 0, topupMin: Number(d.topupMin) || 1, withdrawFeePercent: Number(d.wFee) || 0,
        withdrawFeeFixed: Number(d.wFixed) || 0, withdrawMin: Number(d.wMin) || 20, topup: flags.topup, withdraw: flags.withdraw, active: flags.active,
      })} />
    </Card>
  );
}

/** Display-only exchange rates (balances stay in USD). */
function FxRates({ onSave, onUnpin }: { onSave: (code: 'JOD' | 'SAR', perUsd: number) => void; onUnpin: (code: 'JOD' | 'SAR') => void }) {
  const { data: rates, reload: reloadRates } = useQuery(fetchFxRates, {} as Record<string, number>);
  const { data: pinned, reload: reloadPinned } = useQuery(fetchFxPinned, {} as Record<string, boolean>);
  const reload = () => { reloadRates(); reloadPinned(); };
  const [draft, setDraft] = useState<Record<string, string>>({});
  return (
    <Card style={{ gap: space(4) }}>
      <Label size={13} color={colors.muted}>كم يساوي الدولار الواحد. يؤثر في العرض فقط؛ الرصيد والدفع بالدولار. يُحدَّث السعر تلقائياً كل يوم، وإذا أدخلت سعراً يدوياً يبقى ثابتاً إلى أن تعيده إلى التحديث التلقائي.</Label>
      {(['JOD', 'SAR'] as const).map((c) => (
        <View key={c} style={{ gap: space(2) }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space(2) }}>
            <Label size={14} weight="heavy" style={{ flex: 1 }}>{c === 'JOD' ? 'دينار أردني' : 'ريال سعودي'}</Label>
            <Label size={12} color={colors.muted}>الحالي:</Label>
            <Num size={14} color={colors.gold}>{rates[c] != null ? String(rates[c]) : '-'}</Num>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
            <View style={{ flex: 1 }}>
              <Field placeholder="سعر جديد" keyboardType="decimal-pad"
                value={draft[c] ?? ''} onChangeText={(v) => setDraft((d) => ({ ...d, [c]: v }))} />
            </View>
            <View style={{ width: 96 }}>
              <Act label="احفظ" tone="ok" onPress={Number(draft[c]) > 0 ? () => {
                onSave(c, Number(draft[c])); setTimeout(reload, 600); setDraft((d) => ({ ...d, [c]: '' }));
              } : undefined} />
            </View>
          </View>
          {pinned[c] ? (
            <View style={{ gap: space(2) }}>
              <Label size={12} weight="bold" color={colors.gold}>مثبّت يدوياً، ولا يغيّره التحديث اليومي.</Label>
              <Act label="إعادته إلى التحديث التلقائي" tone="plain" onPress={() => { onUnpin(c); setTimeout(reload, 600); }} />
            </View>
          ) : <Label size={12} color={colors.muted}>تلقائي: يُحدَّث كل يوم.</Label>}
        </View>
      ))}
    </Card>
  );
}

/** Rendered by the gate once two-step verification passes; hands control back to the panel. */
function MfaPassed({ onPass }: { onPass: () => void }) {
  useEffect(() => { onPass(); }, [onPass]);
  return null;
}

function AdminScreen() {
  
  const [mfaOk, setMfaOk] = useState(false);
  const [tabState, setTab] = useState<Tab>('stats');
  const staff = useStaff();
  // Staff see only the sections the owner gave them; the owner sees everything.
  const allowed = (t: Tab) => staff.isOwner
    || (staff.can('support') && (t === 'support' || t === 'reports'))
    || (staff.can('money') && (t === 'topups' || t === 'withdrawals'))
    || (staff.can('verify') && (t === 'verify' || t === 'stores' || t === 'ownership'))
    || (staff.can('disputes') && t === 'disputes')
    || (staff.isStaff && t === 'users');
  const firstAllowed = (['disputes', 'topups', 'withdrawals', 'verify', 'stores', 'support', 'reports', 'users'] as Tab[]).find(allowed) ?? 'users';
  const tab: Tab = allowed(tabState) ? tabState : firstAllowed;
  const [viewUser, setViewUser] = useState<string | null>(null);
  // Staff queues need two-step verification; asking before it passes only earns refusals and slow retries.
  const ready = !isLive || mfaOk;
  const once = <T,>(load: () => Promise<T>, empty: T) => () => (ready ? load() : Promise.resolve(empty));
  const { data: q, reload: reloadQueues } = useQuery(once(fetchAdminQueues, emptyQueues), isLive ? emptyQueues : demoQueues, [ready]);
  const { data: apps, reload: reloadApps } = useQuery(once(fetchApplications, [] as Application[]), [] as Application[], [ready]);
  const { data: verifs, reload: reloadVerifs } = useQuery(once(fetchVerifications, [] as Verification[]), [] as Verification[], [ready]);
  const { data: methods, reload: reloadMethods } = useQuery(fetchPaymentMethods, [] as PaymentMethod[]);
  const { data: owners, reload: reloadOwnersQueue } = useQuery(once(fetchOwnershipQueue, [] as OwnershipReview[]), [] as OwnershipReview[], [ready]);
  const { data: conflicts, reload: reloadConflicts } = useQuery(once(fetchPlayerIdConflicts, [] as PlayerIdConflict[]), [] as PlayerIdConflict[], [ready]);
  const reloadOwners = useCallback(async () => { await Promise.all([reloadOwnersQueue(), reloadConflicts()]); }, [reloadOwnersQueue, reloadConflicts]);
  const methodName = (k: string) => methods.find((m) => m.key === k)?.name ?? (k === 'usdt_trc20' ? 'USDT (TRC20)' : k);
  const reload = useCallback(async () => { await Promise.all([reloadQueues(), reloadApps(), reloadVerifs(), reloadMethods(), reloadOwners()]); }, [reloadQueues, reloadApps, reloadVerifs, reloadMethods, reloadOwners]);
  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const act = async (fn: () => Promise<void>) => {
    if (!isLive) return;
    setError(null); setOk(null);
    try { await fn(); await reload(); setOk('تم.'); } catch (e) { setError(errorText(e)); }
  };
  // Money and trust decisions always ask once more, showing what will happen.
  const [confirming, setConfirming] = useState<{ title: string; message: string; label: string; danger?: boolean; run: () => Promise<void> } | null>(null);
  const confirmAct = (title: string, message: string, label: string, run: () => Promise<void>, danger = false) =>
    setConfirming({ title, message, label, run, danger });

  if (isLive && !staff.isStaff) {
    return <Screen><ScreenHeader title={ar.admin.title} />{staff.loading ? <Label color={colors.muted} align="center">...</Label> : <EmptyState text="هذه الصفحة للإدارة فقط" icon="lock-closed-outline" />}</Screen>;
  }
  if (isLive && !mfaOk) {
    return <AdminMfaGate title={ar.admin.title}><MfaPassed onPass={() => setMfaOk(true)} /></AdminMfaGate>;
  }

  // One place per kind of work: decisions waiting first, then each area of the market.
  const allGroups: DrawerGroup<Tab>[] = [
    { title: 'بانتظار قرارك', items: [
      { key: 'reports', label: 'البلاغات', icon: 'flag-outline', badge: q.openReports },
      { key: 'disputes', label: 'النزاعات', icon: 'shield-half-outline', badge: q.disputes.length },
      { key: 'support', label: 'الدعم الفني', icon: 'chatbubbles-outline', badge: q.openTickets },
      { key: 'topups', label: 'طلبات الشحن', icon: 'arrow-down-circle-outline', badge: q.topups.length },
      { key: 'withdrawals', label: 'طلبات السحب', icon: 'arrow-up-circle-outline', badge: q.withdrawals.length },
      { key: 'verify', label: 'توثيق الهوية', icon: 'id-card-outline', badge: verifs.length },
      { key: 'stores', label: 'طلبات فتح متجر', icon: 'storefront-outline', badge: apps.length },
      { key: 'ownership', label: 'إثبات الملكية', icon: 'key-outline', badge: owners.length + conflicts.length },
      { key: 'large', label: 'طلبات كبيرة', icon: 'cash-outline', badge: q.largeOrders.length },
      { key: 'suspicious', label: 'طلبات مشبوهة', icon: 'warning-outline' },
    ] },
    { title: 'المتاجر', items: [
      { key: 'shops', label: 'كل المتاجر', icon: 'business-outline' },
      { key: 'ratings', label: 'التقييمات والشارات', icon: 'star-half-outline' },
    ] },
    { title: 'المنتجات والأقسام', items: [
      { key: 'listings', label: 'كل المنتجات', icon: 'pricetags-outline' },
      { key: 'rares', label: 'النوادر', icon: 'star-outline' },
      { key: 'metro', label: 'أغراض المترو', icon: 'cube-outline' },
      { key: 'sections', label: 'الأقسام والأقسام الفرعية', icon: 'grid-outline' },
      { key: 'cats', label: 'العمولة والمدد لكل قسم', icon: 'options-outline' },
      { key: 'seasons', label: 'المواسم', icon: 'calendar-outline' },
    ] },
    { title: 'المستخدمون والأمان', items: [
      { key: 'users', label: 'المستخدمون', icon: 'people-outline' },
      { key: 'bans', label: 'الحظر', icon: 'ban-outline' },
      { key: 'staff', label: 'الموظفون والصلاحيات', icon: 'key-outline' },
      { key: 'audit', label: 'سجل الإدارة', icon: 'document-text-outline' },
    ] },
    { title: 'المالية', items: [
      { key: 'methods', label: 'طرق الدفع والطوارئ', icon: 'card-outline' },
      { key: 'fx', label: 'أسعار الصرف', icon: 'swap-horizontal-outline' },
      { key: 'agents', label: 'وكلاء الشحن', icon: 'person-circle-outline' },
    ] },
    { title: 'شكل التطبيق', items: [
      { key: 'home', label: 'ترتيب الصفحة الرئيسية', icon: 'home-outline' },
      { key: 'banners', label: 'الإعلانات (البنرات)', icon: 'megaphone-outline' },
      { key: 'texts', label: 'نصوص التطبيق', icon: 'text-outline' },
      { key: 'translations', label: 'الترجمة الإنجليزية', icon: 'language-outline' },
      { key: 'theme', label: 'ألوان التطبيق', icon: 'color-palette-outline' },
      { key: 'chats', label: 'إعدادات المحادثات', icon: 'chatbubbles-outline' },
    ] },
    { title: 'الأرقام', items: [
      { key: 'stats', label: 'الأرقام وصحة النظام', icon: 'stats-chart-outline' },
    ] },
  ];
  const groups = allGroups.map((g) => ({ ...g, items: g.items.filter((i) => allowed(i.key)) })).filter((g) => g.items.length > 0);

  if (viewUser) {
    return (
      <Screen>
        <ScreenHeader title={ar.admin.title} back={false} />
        <UserProfile userId={viewUser} act={act} onClose={() => setViewUser(null)} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title={ar.admin.title} />
      <AdminDrawer groups={groups} value={tab} onChange={setTab} />
      {error && <Label size={14} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}
      {ok && !error && <Label size={13} color={colors.success} align="center" style={{ marginTop: space(3) }}>{ok}</Label>}
      <View style={{ gap: space(3), marginTop: space(4) }}>
        {tab === 'staff' && <StaffAdmin act={act} />}
        {tab === 'disputes' && (q.disputes.length === 0 ? <EmptyState text="لا توجد نزاعات مفتوحة" icon="shield-checkmark-outline" /> : q.disputes.map((d) => (
          <Row key={d.id} title={d.order} sub={`${d.reason} • ${d.when}`} amount={d.amount}>
            <Act label="فتح ملف النزاع" tone="plain" onPress={() => router.push(`/admin-dispute/${d.order}`)} />
          </Row>
        )))}
        {tab === 'ownership' && conflicts.map((c) => (
          <Card key={c.playerId} style={{ gap: space(2), borderColor: colors.danger }}>
            <Label size={15} weight="heavy" color={colors.danger}>{`معرّف لاعب مكرر: ${c.playerId}`}</Label>
            <Label size={12} color={colors.muted}>الحساب نفسه معروض لدى أكثر من بائع. قد يكون احتيالاً أو حساباً بيع ثم عُرض من جديد.</Label>
            {c.listings.map((l) => (
              <Pressable key={l.id} accessibilityRole="link" onPress={() => router.push(`/listing/${l.id}`)}>
                <Label size={13} weight="bold" color={colors.primaryBright}>{`${l.title} • ${l.store}`}</Label>
              </Pressable>
            ))}
          </Card>
        ))}
        {tab === 'ownership' && (owners.length === 0 ? (conflicts.length ? null : <EmptyState text="لا توجد إثباتات ملكية ولا تكرار" icon="shield-outline" />) : owners.map((o) => (
          <Row key={o.listingId} title={o.title} sub={`${o.store} • الرمز المطلوب: ${o.code}${o.playerId ? ` • معرّف اللاعب ${o.playerId}` : ''} • ${o.when}`}>
            <ProofImage path={o.proofPath} />
            <Act label="فتح الإعلان" tone="plain" onPress={() => router.push(`/listing/${o.listingId}`)} />
            <Act label="وثّق" tone="ok" onPress={() => act(() => reviewOwnership(o.listingId, true))} />
            <Act label="ارفض" tone="no" onPress={() => act(() => reviewOwnership(o.listingId, false, 'الرمز غير ظاهر في الصورة أو الصورة ليست من الحساب'))} />
          </Row>
        )))}
        {tab === 'topups' && <UsdtUnmatched act={act} />}
        {tab === 'topups' && (q.topups.length === 0 ? <EmptyState text="لا توجد طلبات شحن" icon="arrow-down-circle-outline" /> : q.topups.map((t) => (
          <Row key={t.id} title={t.user} sub={`${t.method} • ${ar.admin.ref}: ${t.ref} • ${t.when}`} amount={t.amount}>
            {t.proofPath && <ProofImage path={t.proofPath} />}
            <Act label={ar.admin.approve} tone="ok" onPress={() => confirmAct(`اعتماد شحن ${usd(t.amount)}؟`,
              `لـ ${t.user}. تأكد من وصول المبلغ فعلاً من كشف الحساب أو المحفظة، لا من الصورة فقط. يُضاف ${usd(t.amount)} مخصوماً منه عمولة الشحن.`,
              'اعتمد', () => reviewTopup(t.id, true))} />
            <Act label={ar.admin.reject} tone="no" onPress={() => confirmAct('رفض طلب الشحن؟', `${t.user} • ${usd(t.amount)}`, 'ارفض',
              () => reviewTopup(t.id, false), true)} />
            {t.userId && <Act label="ملف المستخدم" tone="plain" onPress={() => setViewUser(t.userId as string)} />}
          </Row>
        )))}
        {tab === 'withdrawals' && (q.withdrawals.length === 0 ? <EmptyState text="لا توجد طلبات سحب" icon="arrow-up-circle-outline" /> : q.withdrawals.map((w) => (
          <WithdrawalRow key={w.id} w={w} methodName={methodName}
            onUser={w.userId ? () => setViewUser(w.userId as string) : undefined}
            onPay={(txRef) => confirmAct(`حوّلت ${usd(w.amount - w.fee)} لـ ${w.user}؟`,
              `على ${methodName(w.method)}: ${w.address}.${txRef ? ` رقم العملية: ${txRef}.` : ' بدون رقم عملية.'} اضغط «تم التحويل» بعد خروج التحويل فعلاً فقط.`,
              'تم التحويل', () => decideWithdrawal(w.id, true, txRef || undefined))}
            onReject={() => confirmAct('رفض طلب السحب؟', `${w.user} • ${usd(w.amount)}. يعود المبلغ إلى محفظته.`, 'ارفض',
              () => decideWithdrawal(w.id, false), true)} />
        )))}
        {tab === 'verify' && (verifs.length === 0 ? <EmptyState text="لا توجد طلبات توثيق" icon="id-card-outline" /> : verifs.map((v) => (
          <VerificationCard key={v.userId} v={v} onDecide={(a, why) => confirmAct(a ? `توثيق هوية ${v.legalName}؟` : 'رفض التوثيق؟',
            a ? 'تأكد من وضوح الوجه والوثيقة، ومن مطابقة الاسم والرقم والمعرّف (ID) لما قيل في الفيديو. يُقفل الاسم بعد التوثيق.' : `السبب الذي يصل إليه: ${why ?? ''}`,
            a ? 'وثّق' : 'ارفض', () => reviewVerification(v.userId, a, why), !a)} />
        )))}
        {tab === 'stores' && (apps.length === 0 ? <EmptyState text="لا توجد طلبات متاجر" icon="storefront-outline" /> : apps.map((a) => (
          <ApplicationCard key={a.id} a={a} onDecide={(approve, note) => act(() => reviewApplication(a.id, approve, note))} />
        )))}
        <ConfirmDialog visible={!!confirming} danger={confirming?.danger} title={confirming?.title ?? ''}
          message={confirming?.message} confirmLabel={confirming?.label ?? 'تأكيد'}
          onCancel={() => setConfirming(null)}
          onConfirm={() => { const c = confirming!; setConfirming(null); act(c.run); }} />
        {tab === 'seasons' && <SeasonsAdmin act={act} />}
        {tab === 'banners' && <BannersAdmin act={act} />}
        {tab === 'bans' && <BansAdmin act={act} />}
        {tab === 'agents' && <AgentsAdmin act={act} />}
        {tab === 'suspicious' && <SuspiciousAdmin />}
        {tab === 'stats' && <Health />}
        {tab === 'stats' && <StatsAdmin onOpen={setTab} />}
        {tab === 'users' && <UsersAdmin act={act} />}
        {tab === 'support' && <SupportAdmin />}
        {tab === 'reports' && <ReportsAdmin act={act} />}
        {tab === 'shops' && <StoresAdmin act={act} onUser={setViewUser} />}
        {tab === 'listings' && <ListingsAdmin act={act} />}
        {tab === 'rares' && <RaresAdmin act={act} />}
        {tab === 'metro' && <MetroAdmin act={act} />}
        {tab === 'methods' && <Switches act={act} />}
        {tab === 'methods' && <MoneyRules act={act} />}
        {tab === 'methods' && <TelegramSetup />}
        {tab === 'methods' && <CliqAliasEditor onSave={(a) => act(() => adminSetCliqAlias(a))} />}
        {tab === 'methods' && methods.map((m) => <MethodEditor key={m.key} m={m} onSave={(x) => act(() => adminSetPaymentMethod(x))} />)}
        {tab === 'fx' && <FxRates onSave={(c, r) => act(() => setFxRate(c, r))} onUnpin={(c) => act(() => unpinFxRate(c))} />}
        {tab === 'home' && <HomeLayoutAdmin act={act} />}
        {tab === 'texts' && <TextsAdmin act={act} />}
        {tab === 'translations' && <TranslationsAdmin act={act} />}
        {tab === 'theme' && <ThemeAdmin act={act} />}
        {tab === 'ratings' && <RatingsAdmin act={act} />}
        {tab === 'chats' && <ChatRemindersAdmin act={act} />}
        {tab === 'sections' && <SectionsAdmin act={act} />}
        {tab === 'cats' && <CategoriesAdmin act={act} />}
        {tab === 'audit' && <AuditAdmin />}
        {tab === 'large' && q.largeOrders.length === 0 && <EmptyState text="لا توجد طلبات كبيرة بانتظار المراجعة" icon="alert-circle-outline" />}
        {tab === 'large' && q.largeOrders.map((l) => (
          <Row key={l.id} title={l.order} sub={`${l.title} • ${l.when}`} amount={l.amount}>
            <Act label={ar.admin.review} tone="plain" onPress={() => router.push(`/order/${l.order}`)} />
          </Row>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  payBox: { gap: space(2), padding: space(3), borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  payLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(3) },
  copyBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(2), paddingHorizontal: space(3), height: 40, borderRadius: radius.sm, backgroundColor: colors.surfaceHigh },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  tile: { flexBasis: '47%', flexGrow: 1, gap: 4, paddingVertical: space(3) },
  waitRow: { paddingVertical: space(3), paddingHorizontal: space(3), borderRadius: radius.md, backgroundColor: colors.surface, gap: space(2) },
  proof: { width: '100%', height: 320, borderRadius: radius.sm, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  act: { flex: 1, minHeight: 40, paddingHorizontal: space(2), borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  doc: { flex: 1, height: 140, borderRadius: radius.md, backgroundColor: colors.surface },
  thumb: { width: 64, height: 64, borderRadius: radius.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space(1) },
  cell: { width: '50%', padding: space(1) },
});

export default requireAuth(AdminScreen, 'لوحة الإدارة');
