import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Chip, ConfirmDialog, EmptyState, Field, LoadMore, requireAuth } from '../src/components/kit';
import { Card, Label, Num, Pill, Screen, ScreenHeader, usd } from '../src/components/ui';
import {
  adminSearchListings, adminSearchStores, adminSetCliqAlias, fetchCliqDeposit, fetchOwnershipQueue, fetchPlayerIdConflicts, reviewOwnership, type OwnershipReview, type PlayerIdConflict, setStoreCountry, type AdminStore, adminSetPaymentMethod, adminUpdateListing, decideWithdrawal, fetchAdminQueues, fetchApplications,
  fetchFxRates, fetchPaymentMethods, fetchVerifications, revealNationalId, reviewApplication, reviewTopup, reviewVerification,
  setFxRate, fetchRareItems, saveRareItem, type AdminListing, type Application, type PaymentMethod, type RareItem, type Verification,
} from '../src/data/api';
import { adminQueues as demoQueues } from '../src/data/mock';
import { ar } from '../src/i18n/ar';
import { useAuth } from '../src/lib/auth';
import { errorText } from '../src/lib/errors';
import { isLive } from '../src/lib/supabase';
import { AdminMfaGate } from '../src/components/AdminMfaGate';
import { pickMedia, publicUrl, signedUrls, uploadFile } from '../src/lib/upload';
import { usePaged } from '../src/lib/usePaged';
import { useQuery } from '../src/lib/useQuery';
import { colors, radius, space } from '../src/theme';
import { countries, countryName, INTERNATIONAL_PRICE_CAP } from '../src/data/countries';

const emptyQueues: typeof demoQueues = { topups: [], withdrawals: [], disputes: [], largeOrders: [] };

type Tab = 'ownership' | 'topups' | 'withdrawals' | 'disputes' | 'verify' | 'stores' | 'shops' | 'listings' | 'rares' | 'methods' | 'fx' | 'large';

function Act({ label, tone, onPress }: { label: string; tone: 'ok' | 'no' | 'plain'; onPress?: () => void }) {
  const bg = tone === 'ok' ? colors.success : tone === 'no' ? 'transparent' : colors.primary;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.act, { backgroundColor: bg }, tone === 'no' && { borderWidth: 1, borderColor: colors.danger }]}>
      <Label size={13} weight="bold" color={tone === 'no' ? colors.danger : colors.text} align="center">{label}</Label>
    </Pressable>
  );
}

function Row({ title, sub, amount, children }: { title: string; sub: string; amount?: number; children?: ReactNode }) {
  return (
    <Card style={{ gap: space(3) }}>
      <View style={styles.top}>
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={15} weight="heavy">{title}</Label>
          <Label size={12} color={colors.muted}>{sub}</Label>
        </View>
        {amount != null && <Num size={18} color={colors.gold}>{usd(amount)}</Num>}
      </View>
      {children && <View style={styles.acts}>{children}</View>}
    </Card>
  );
}

function WithdrawalRow({ w, methodName, onPay, onReject }: {
  w: { id: string; user: string; address: string; when: string; amount: number; fee: number; method: string };
  methodName: (k: string) => string; onPay: (ref: string) => void; onReject: () => void;
}) {
  const [ref, setRef] = useState('');
  return (
    <Row title={w.user} sub={`${methodName(w.method)} • ${w.address} • الرسوم ${usd(w.fee)} • يستلم ${usd(w.amount - w.fee)} • ${w.when}`} amount={w.amount}>
      <View style={{ flex: 1, gap: space(2) }}>
        <Field placeholder="رقم عملية التحويل" value={ref} onChangeText={setRef} autoCapitalize="none" />
        <View style={styles.acts}>
          <Act label={ar.admin.pay} tone="ok" onPress={() => onPay(ref.trim())} />
          <Act label={ar.admin.reject} tone="no" onPress={onReject} />
        </View>
      </View>
    </Row>
  );
}

/** Identity documents are in a private bucket; admins get short-lived links. */
function VerificationCard({ v, onDecide }: { v: Verification; onDecide: (approve: boolean) => void }) {
  const paths = [v.docPath, v.selfiePath].filter(Boolean) as string[];
  const { data: urls } = useQuery(() => signedUrls('verification', paths), [] as string[], [paths.join('|')]);
  const [nid, setNid] = useState<string | null>(null);
  // The video opens in the system player through a short-lived signed link.
  const playVideo = async () => {
    if (!v.videoPath) return;
    const [u] = await signedUrls('verification', [v.videoPath]);
    if (u) Linking.openURL(u);
  };
  return (
    <Card style={{ gap: space(3) }}>
      <View style={styles.top}>
        <Label size={15} weight="heavy" style={{ flex: 1 }}>{v.storeName}</Label>
        <Label size={12} color={colors.muted}>{v.when}</Label>
      </View>
      {v.legalName && <Label size={13} color={colors.textSoft}>{`الاسم على الهوية: ${v.legalName}`}</Label>}
      <Label size={13} color={v.country === 'JO' ? colors.textSoft : colors.warn}>{`بلد المتجر: ${countryName(v.country)}${v.country === 'JO' ? '' : ' (دولي)'}`}</Label>
      <View style={{ flexDirection: 'row', gap: space(2) }}>
        {urls.map((u, i) => u ? <Image key={u} source={{ uri: u }} style={styles.doc} contentFit="cover" accessibilityLabel={i === 0 ? 'صورة الهوية' : 'سيلفي مع الهوية'} /> : null)}
      </View>
      {v.videoPath
        ? <Act label="شغّل فيديو التحقق" tone="plain" onPress={playVideo} />
        : <Label size={12} color={colors.danger}>بدون فيديو (طلب قديم)</Label>}
      <View style={styles.top}>
        <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>{nid ? `الرقم الوطني: ${nid}` : `الرقم الوطني ينتهي بـ ${v.last4}`}</Label>
        {!nid && (
          <Pressable accessibilityRole="button" onPress={async () => { try { setNid(await revealNationalId(v.storeId)); } catch { setNid('—'); } }}>
            <Label size={12} weight="bold" color={colors.primaryBright}>اكشف (بينسجّل)</Label>
          </Pressable>
        )}
      </View>
      <View style={styles.acts}>
        <Act label="وثّق المتجر" tone="ok" onPress={() => onDecide(true)} />
        <Act label="ارفض" tone="no" onPress={() => onDecide(false)} />
      </View>
    </Card>
  );
}

/** Stores: search, and change a store's country (local Jordan vs international). */
function StoresAdmin({ act }: { act: (fn: () => Promise<void>) => Promise<void> }) {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const { data: rows, reload } = useQuery(() => adminSearchStores(query), [] as AdminStore[], [query]);
  const [editing, setEditing] = useState<string | null>(null);
  const [picked, setPicked] = useState<string>('JO');
  const save = (s: AdminStore) => act(async () => { await setStoreCountry(s.id, picked); setEditing(null); await reload(); });
  return (
    <View style={{ gap: space(3) }}>
      <Field placeholder="ابحث باسم المتجر أو رابطه" icon="search" value={q} onChangeText={setQ} returnKeyType="search" onSubmitEditing={() => setQuery(q)} />
      {rows.length === 0 && <EmptyState text="ما في متاجر" icon="storefront-outline" />}
      {rows.map((s) => {
        const international = s.country !== 'JO';
        return (
          <Card key={s.id} style={{ gap: space(3) }}>
            <Pressable accessibilityRole="button" onPress={() => router.push(`/store/${s.id}`)} style={styles.top}>
              <View style={{ flex: 1, gap: 4 }}>
                <Label size={15} weight="heavy">{s.name}</Label>
                <Label size={12} color={colors.muted}>{`@${s.slug} • ${s.status === 'active' ? 'مفعّل' : s.status}`}</Label>
                <View style={[styles.top, { flexWrap: 'wrap' }]}>
                  <Pill tone={international ? 'gold' : 'success'} icon="earth">{`${countryName(s.country)}${international ? ' • دولي' : ' • محلي'}`}</Pill>
                  {s.idVerified && <Pill tone="success" icon="finger-print">موثق بالهوية</Pill>}
                </View>
              </View>
            </Pressable>
            {editing === s.id ? (
              <View style={{ gap: space(2) }}>
                <Label size={13} weight="bold" color={colors.textSoft}>اختار البلد الجديد</Label>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                  {countries.map((c) => <Chip key={c.code} label={`${c.flag} ${c.name}`} active={picked === c.code} onPress={() => setPicked(c.code)} />)}
                </View>
                {picked !== 'JO' && !s.idVerified && (
                  <Label size={12} color={colors.warn}>{`كدولي غير موثّق: حد $${INTERNATIONAL_PRICE_CAP} للمنتج، والأرباح محجوزة ضعف مدة الضمان. المنتجات المنشورة فوق الحد بتضل، بس أي تعديل عليها لازم يلتزم بالحد.`}</Label>
                )}
                <View style={styles.acts}>
                  <Act label={picked === s.country ? 'نفس البلد' : `احفظ: ${countryName(picked)}`} tone="ok" onPress={picked === s.country ? undefined : () => save(s)} />
                  <Act label="إلغاء" tone="no" onPress={() => setEditing(null)} />
                </View>
              </View>
            ) : (
              <Act label="تغيير بلد المتجر" tone="plain" onPress={() => { setPicked(s.country); setEditing(s.id); }} />
            )}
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
      {rows.length === 0 && <EmptyState text="ما في منتجات" icon="cube-outline" />}
      {rows.map((l) => (
        <Card key={l.id} style={{ gap: space(3) }}>
          <Pressable accessibilityRole="button" onPress={() => router.push(`/listing/${l.id}`)} style={styles.top}>
            <Image source={l.image} style={styles.thumb} contentFit="cover" />
            <View style={{ flex: 1, gap: 2 }}>
              <Label size={14} weight="heavy" numberOfLines={2}>{l.title}</Label>
              <Label size={12} color={colors.muted}>{`${l.store} • ${l.category}`}</Label>
              <View style={styles.top}>
                <Num size={15} color={colors.gold}>{usd(l.price)}</Num>
                <Pill tone={l.status === 'active' ? 'success' : 'gold'}>{l.status === 'active' ? 'منشور' : l.status === 'paused' ? 'موقوف' : l.status === 'sold' ? 'انباع' : l.status}</Pill>
              </View>
            </View>
          </Pressable>
          {l.status !== 'sold' && (
            <View style={{ flexDirection: 'row', gap: space(2), alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Field placeholder="سعر جديد $" keyboardType="decimal-pad" value={price[l.id] ?? ''} onChangeText={(v) => setPrice((p) => ({ ...p, [l.id]: v }))} />
              </View>
              <Act label="غيّر السعر" tone="plain" onPress={() => { const n = Number(price[l.id]); if (n > 0) run(() => adminUpdateListing(l.id, { price: n, reason: 'تعديل سعر من الإدارة' })); }} />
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
        </Card>
      ))}
      <LoadMore hasMore={hasMore} loading={loading && rows.length > 0} onPress={loadMore} />
      <ConfirmDialog visible={!!removing} danger title="تحذف المنتج؟" message={removing?.title} confirmLabel="احذف"
        onCancel={() => setRemoving(null)}
        onConfirm={() => { const l = removing; setRemoving(null); if (l) run(() => adminUpdateListing(l.id, { status: 'removed', reason: 'حذف من الإدارة' })); }} />
    </View>
  );
}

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
      <Label size={12} color={colors.muted}>التعديلات بتظهر للمستخدمين لما يفتحوا التطبيق من جديد.</Label>
      {rares.map((r, i) => (
        <Card key={r.key} style={{ gap: space(2) }}>
          <View style={styles.top}>
            {r.image ? <Image source={{ uri: r.image }} style={styles.thumb} contentFit="cover" /> : <View style={[styles.thumb, { backgroundColor: colors.surface }]} />}
            <View style={{ flex: 1 }}><Field value={names[r.key] ?? r.name} onChangeText={(v) => setNames((n) => ({ ...n, [r.key]: v }))} /></View>
          </View>
          <View style={styles.acts}>
            <Act label="صورة" tone="plain" onPress={() => pickImage(r, i)} />
            <Act label="احفظ الاسم" tone="ok" onPress={() => act(() => saveRareItem({ key: r.key, name: names[r.key] ?? r.name, image: r.image, sort: i, active: true }))} />
            <Act label="أخفِ" tone="no" onPress={() => act(() => saveRareItem({ key: r.key, name: r.name, image: r.image, sort: i, active: false }))} />
          </View>
        </Card>
      ))}
      <Card style={{ gap: space(2) }}>
        <Label size={14} weight="heavy">نادرة جديدة</Label>
        <Field placeholder="المفتاح بالإنجليزي (مثل: pharaoh_x)" autoCapitalize="none" value={newKey} onChangeText={setNewKey} />
        <Field placeholder="الاسم بالعربي" value={newName} onChangeText={setNewName} />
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
      <Act label={open ? 'خبّي صورة الإثبات' : 'شوف صورة الإثبات'} tone="plain" onPress={show} />
      {open && (url
        ? <Pressable onPress={() => Linking.openURL(url)}><Image source={{ uri: url }} style={styles.proof} contentFit="contain" /></Pressable>
        : <Label size={12} color={colors.danger}>ما قدرنا نفتح الصورة.</Label>)}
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
      <Label size={12} color={colors.muted}>هاد اللي بيحوّل عليه المشتري. بدونه شاشة الشحن بكليك بتطلع «قريباً».</Label>
      <Field label="Alias" icon="at-outline" autoCapitalize="characters" autoCorrect={false} value={alias} onChangeText={setAlias} />
      <Act label="احفظ الاسم المستعار" tone="ok" onPress={() => onSave(alias)} />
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
        <Switch value={flags.active} onValueChange={(v) => setFlags((x) => ({ ...x, active: v }))} trackColor={{ true: colors.success, false: colors.surfaceHigh }} thumbColor="#fff" />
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
function FxRates({ onSave }: { onSave: (code: 'JOD' | 'SAR', perUsd: number) => void }) {
  const { data: rates, reload } = useQuery(fetchFxRates, {} as Record<string, number>);
  const [draft, setDraft] = useState<Record<string, string>>({});
  return (
    <Card style={{ gap: space(4) }}>
      <Label size={13} color={colors.muted}>كم يساوي الدولار الواحد. بيأثر على العرض بس، الرصيد والدفع بالدولار.</Label>
      {(['JOD', 'SAR'] as const).map((c) => (
        <View key={c} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space(3) }}>
          <View style={{ flex: 1 }}>
            <Field label={c === 'JOD' ? `دينار أردني (حالياً ${rates[c] ?? '-'})` : `ريال سعودي (حالياً ${rates[c] ?? '-'})`} keyboardType="decimal-pad"
              value={draft[c] ?? ''} onChangeText={(v) => setDraft((d) => ({ ...d, [c]: v }))} />
          </View>
          <Act label="احفظ" tone="ok" onPress={() => {
            const n = Number(draft[c]);
            if (n > 0) { onSave(c, n); setTimeout(reload, 600); setDraft((d) => ({ ...d, [c]: '' })); }
          }} />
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
  const { profile } = useAuth();
  const [mfaOk, setMfaOk] = useState(false);
  const [tab, setTab] = useState<Tab>('disputes');
  const { data: q, reload: reloadQueues } = useQuery(fetchAdminQueues, isLive ? emptyQueues : demoQueues);
  const { data: apps, reload: reloadApps } = useQuery(fetchApplications, [] as Application[]);
  const { data: verifs, reload: reloadVerifs } = useQuery(fetchVerifications, [] as Verification[]);
  const { data: methods, reload: reloadMethods } = useQuery(fetchPaymentMethods, [] as PaymentMethod[]);
  const { data: owners, reload: reloadOwnersQueue } = useQuery(fetchOwnershipQueue, [] as OwnershipReview[]);
  const { data: conflicts, reload: reloadConflicts } = useQuery(fetchPlayerIdConflicts, [] as PlayerIdConflict[]);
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

  if (isLive && profile?.role !== 'admin') {
    return <Screen><ScreenHeader title={ar.admin.title} /><EmptyState text="هاي الصفحة للإدارة بس" icon="lock-closed-outline" /></Screen>;
  }
  if (isLive && !mfaOk) {
    return <AdminMfaGate title={ar.admin.title}><MfaPassed onPass={() => { setMfaOk(true); reload(); }} /></AdminMfaGate>;
  }

  const tabs: { key: Tab; label: string; badge?: number }[] = [
    { key: 'disputes', label: 'نزاعات', badge: q.disputes.length },
    { key: 'topups', label: 'شحن', badge: q.topups.length },
    { key: 'withdrawals', label: 'سحب', badge: q.withdrawals.length },
    { key: 'verify', label: 'توثيق', badge: verifs.length },
    { key: 'stores', label: 'طلبات متاجر', badge: apps.length },
    { key: 'ownership', label: 'الملكية', badge: owners.length + conflicts.length },
    { key: 'shops', label: 'المتاجر' },
    { key: 'listings', label: 'المنتجات' },
    { key: 'rares', label: 'النوادر' },
    { key: 'methods', label: 'طرق الدفع' },
    { key: 'fx', label: 'الصرف' },
    { key: 'large', label: 'طلبات كبيرة', badge: q.largeOrders.length },
  ];

  return (
    <Screen>
      <ScreenHeader title={ar.admin.title} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space(4) }}
        contentContainerStyle={{ gap: space(2), paddingHorizontal: space(4) }}>
        {tabs.map((t) => <Chip key={t.key} label={t.badge ? `${t.label} (${t.badge})` : t.label} active={tab === t.key} onPress={() => setTab(t.key)} />)}
      </ScrollView>
      {error && <Label size={14} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}
      {ok && !error && <Label size={13} color={colors.success} align="center" style={{ marginTop: space(3) }}>{ok}</Label>}
      <View style={{ gap: space(3), marginTop: space(4) }}>
        {tab === 'disputes' && (q.disputes.length === 0 ? <EmptyState text="ما في نزاعات مفتوحة" icon="shield-checkmark-outline" /> : q.disputes.map((d) => (
          <Row key={d.id} title={d.order} sub={`${d.reason} • ${d.when}`} amount={d.amount}>
            <Act label="افتح ملف النزاع" tone="plain" onPress={() => router.push(`/admin-dispute/${d.order}`)} />
          </Row>
        )))}
        {tab === 'ownership' && conflicts.map((c) => (
          <Card key={c.playerId} style={{ gap: space(2), borderColor: colors.danger }}>
            <Label size={15} weight="heavy" color={colors.danger}>{`Player ID مكرر: ${c.playerId}`}</Label>
            <Label size={12} color={colors.muted}>نفس الحساب معروض عند أكثر من بائع. ممكن يكون نصب أو حساب انباع وانعرض من جديد.</Label>
            {c.listings.map((l) => (
              <Pressable key={l.id} accessibilityRole="link" onPress={() => router.push(`/listing/${l.id}`)}>
                <Label size={13} weight="bold" color={colors.primaryBright}>{`${l.title} • ${l.store}`}</Label>
              </Pressable>
            ))}
          </Card>
        ))}
        {tab === 'ownership' && (owners.length === 0 ? (conflicts.length ? null : <EmptyState text="ما في إثباتات ملكية ولا تكرار" icon="shield-outline" />) : owners.map((o) => (
          <Row key={o.listingId} title={o.title} sub={`${o.store} • الكود المطلوب: ${o.code}${o.playerId ? ` • Player ID ${o.playerId}` : ''} • ${o.when}`}>
            <ProofImage path={o.proofPath} />
            <Act label="افتح الإعلان" tone="plain" onPress={() => router.push(`/listing/${o.listingId}`)} />
            <Act label="وثّق" tone="ok" onPress={() => act(() => reviewOwnership(o.listingId, true))} />
            <Act label="ارفض" tone="no" onPress={() => act(() => reviewOwnership(o.listingId, false, 'الكود مش باين بالصورة أو الصورة مش من الحساب'))} />
          </Row>
        )))}
        {tab === 'topups' && (q.topups.length === 0 ? <EmptyState text="ما في طلبات شحن" icon="arrow-down-circle-outline" /> : q.topups.map((t) => (
          <Row key={t.id} title={t.user} sub={`${t.method} • ${ar.admin.ref}: ${t.ref} • ${t.when}`} amount={t.amount}>
            {t.proofPath && <ProofImage path={t.proofPath} />}
            <Act label={ar.admin.approve} tone="ok" onPress={() => act(() => reviewTopup(t.id, true))} />
            <Act label={ar.admin.reject} tone="no" onPress={() => act(() => reviewTopup(t.id, false))} />
          </Row>
        )))}
        {tab === 'withdrawals' && (q.withdrawals.length === 0 ? <EmptyState text="ما في طلبات سحب" icon="arrow-up-circle-outline" /> : q.withdrawals.map((w) => (
          <WithdrawalRow key={w.id} w={w} methodName={methodName} onPay={(ref) => act(() => decideWithdrawal(w.id, true, ref))}
            onReject={() => act(() => decideWithdrawal(w.id, false))} />
        )))}
        {tab === 'verify' && (verifs.length === 0 ? <EmptyState text="ما في طلبات توثيق" icon="id-card-outline" /> : verifs.map((v) => (
          <VerificationCard key={v.storeId} v={v} onDecide={(a) => act(() => reviewVerification(v.storeId, a))} />
        )))}
        {tab === 'stores' && (apps.length === 0 ? <EmptyState text="ما في طلبات متاجر" icon="storefront-outline" /> : apps.map((a) => (
          <Row key={a.id} title={a.name} sub={`inzal/${a.slug} • ${a.when}`}>
            <Act label={ar.admin.approve} tone="ok" onPress={() => act(() => reviewApplication(a.id, true))} />
            <Act label={ar.admin.reject} tone="no" onPress={() => act(() => reviewApplication(a.id, false))} />
          </Row>
        )))}
        {tab === 'shops' && <StoresAdmin act={act} />}
        {tab === 'listings' && <ListingsAdmin act={act} />}
        {tab === 'rares' && <RaresAdmin act={act} />}
        {tab === 'methods' && <CliqAliasEditor onSave={(a) => act(() => adminSetCliqAlias(a))} />}
        {tab === 'methods' && methods.map((m) => <MethodEditor key={m.key} m={m} onSave={(x) => act(() => adminSetPaymentMethod(x))} />)}
        {tab === 'fx' && <FxRates onSave={(c, r) => act(() => setFxRate(c, r))} />}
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
  proof: { width: '100%', height: 320, borderRadius: radius.sm, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  acts: { flexDirection: 'row', gap: space(2) },
  act: { flex: 1, minHeight: 40, paddingHorizontal: space(2), borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  doc: { flex: 1, height: 140, borderRadius: radius.md, backgroundColor: colors.surface },
  thumb: { width: 64, height: 64, borderRadius: radius.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space(1) },
  cell: { width: '50%', padding: space(1) },
});

export default requireAuth(AdminScreen, 'لوحة الإدارة');
