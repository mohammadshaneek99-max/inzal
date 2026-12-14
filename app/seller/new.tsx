import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppOnlyNotice, Chip, Field, requireAuth } from '../../src/components/kit';
import { MetroSellPicker, MetroStashForm, type MetroChoice } from '../../src/components/metro/MetroSellPicker';
import { variantInfo, type MetroStash } from '../../src/data/metro';
import { Button, Card, Label, Screen, ScreenHeader } from '../../src/components/ui';
import { rankNames, type CategoryKey, type Rank } from '../../src/data/mock';
import { sectionFor, sectionIcon, sectionKeyFor, slugOf, subImage, type SectionKey } from '../../src/data/sections';
import { useSections } from '../../src/lib/useSections';
import {
  fetchMyStoreRole, type StoreRole,
  createListing, fetchListingForEdit, firstLinkNames, type FirstLink, fetchMyOwnership, fetchMyStoreIdentity, fetchRareItems, fetchMetroItems, MAX_LISTING_PHOTOS, updateListing, type MetroItem,
  type RareItem, attachListingDraft, fetchListingDraft, type ListingDraft,
} from '../../src/data/api';
import { parseVideoUrl, videoUrlProblem } from '../../src/lib/videoLinks';
import { subOptions, type PopularityType } from '../../src/data/filters';
import { firstPhotoWithGameId } from '../../src/lib/idScan';
import { pickMedia, type Picked } from '../../src/lib/upload';
import { COLLECTION_LEVEL_ERROR, MAX_COLLECTION_LEVEL, collectionLevelBad, gunCatalog, linkLabels, type LinkKind } from '../../src/data/filters';
import { useCurrency } from '../../src/lib/currency';
import { parseAd } from '../../src/lib/smartPaste';
import { useQuery } from '../../src/lib/useQuery';
import { ar } from '../../src/i18n/ar';
import { useAuth } from '../../src/lib/auth';
import { errorText } from '../../src/lib/errors';
import { isLive } from '../../src/lib/supabase';
import { router, useLocalSearchParams } from 'expo-router';
import { colors, radius, space } from '../../src/theme';

const ranks = Object.keys(rankNames) as Rank[];
type LinkState = 'changeable' | 'delayed' | 'locked' | 'none';
const linkStates: { key: LinkState; label: string }[] = [
  { key: 'changeable', label: 'بيتغيّر' }, { key: 'delayed', label: 'بعد فترة' }, { key: 'locked', label: 'مقفول' }, { key: 'none', label: 'غير مربوط' },
];

type Delivery = 'by_player_id' | 'gift_friendship' | 'in_match' | 'account_handover' | 'redeem_code' | 'clan_transfer' | 'service_session' | 'file';
const deliveryNames: Record<Delivery, string> = {
  by_player_id: 'شحن على المعرّف (ID)', gift_friendship: 'هدية بعد صداقة', in_match: 'داخل المباراة', account_handover: 'تسليم الحساب',
  redeem_code: 'رمز استرداد', clan_transfer: 'نقل كلان', service_session: 'جلسة خدمة', file: 'ملف',
};
/** Ways a seller may deliver in each category; the first one is the default. */
const builtInDelivery: Record<CategoryKey, Delivery[]> = {
  accounts: ['account_handover'], uc: ['by_player_id', 'redeem_code'], popularity: ['by_player_id', 'gift_friendship'],
  cars: ['gift_friendship', 'by_player_id'], xsuits: ['service_session', 'gift_friendship'], metro: ['in_match'],
  services: ['service_session', 'file'], conqueror: ['service_session'],
};
/** Sections the admin added use the delivery set on the section. */
const deliveryFor = (k: string): Delivery[] =>
  (builtInDelivery as Record<string, Delivery[]>)[k] ?? [(sectionFor(k)?.delivery ?? 'by_player_id') as Delivery];
/** Categories sold in units (packages with stock) by default. */
const packageByDefault: string[] = ['uc', 'popularity'];
/**
 * How many times a listing can sell (the server enforces the same rule):
 *  single  – one of a kind: an account, a name, a channel, a clan, a whole Metro stash;
 *  counted – Metro gear: the seller has real pieces, so the number is required;
 *  free    – the seller chooses, and may leave the quantity open (UC, popularity, services…).
 */
type QtyRule = 'single' | 'counted' | 'free';
function qtyRuleFor(cat: string, sub: string | null): QtyRule {
  if (['accounts', 'names', 'channels', 'clans'].includes(cat) || (cat === 'metro' && sub === 'stash')) return 'single';
  if (cat === 'metro' && sub === 'gear') return 'counted';
  return 'free';
}

function NewListing() {
  const [cat, setCat] = useState<SectionKey>('accounts');
  const { data: sectionList } = useSections();
  const catSubs = sectionList.find((s) => s.key === cat)?.subs;
  const subsHere = catSubs && catSubs.length ? catSubs : undefined;
  // Kept private with the listing: buyers only see this account's past sales and disputes on Inzal.
  const [gamePlayerId, setGamePlayerId] = useState('');
  const [delivery, setDelivery] = useState<Delivery>('account_handover');
  const [firstLink, setFirstLink] = useState<FirstLink | null>(null);
  const [listingType, setListingType] = useState<'single' | 'package'>('single');
  const [stock, setStock] = useState('');
  const [createdId, setCreatedId] = useState<string | null>(null);
  const pickCategory = (k: SectionKey) => {
    setCat(k); setSubcategory(null); setDelivery(deliveryFor(k)[0]); setListingType(packageByDefault.includes(k) ? 'package' : 'single'); setStock('');
  };
  const [rank, setRank] = useState<Rank>('conqueror');
  const { profile } = useAuth();
  const { data: storeRole } = useQuery(fetchMyStoreRole, 'owner' as StoreRole, [profile?.store_id]);
  const isAssistant = storeRole === 'assistant';
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [level, setLevel] = useState('');
  const [collection, setCollection] = useState('');
  const [xSuits, setXSuits] = useState('');
  const [guns, setGuns] = useState('');
  const [maxed, setMaxed] = useState('');
  const [vehicles, setVehicles] = useState('');
  const [rares, setRares] = useState<string[]>([]);
  const [pasted, setPasted] = useState('');
  const [pasteResult, setPasteResult] = useState<string | null>(null);
  const { data: rareList } = useQuery(fetchRareItems, [] as RareItem[]);
  const { data: metroList } = useQuery(() => fetchMetroItems(), [] as MetroItem[]);
  const [metro, setMetro] = useState<MetroChoice>({ item: null, variant: null, traits: [], rarity: 'gold' });
  const [stash, setStash] = useState<MetroStash>({});
  const { rates } = useCurrency();
  const [mythic, setMythic] = useState('');
  const [gunList, setGunList] = useState<string[]>([]);
  const [links, setLinks] = useState<Record<LinkKind, LinkState>>({ email: 'changeable', phone: 'changeable', facebook: 'none', twitter: 'none' });
  const [warranty, setWarranty] = useState('');
  const [eta, setEta] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [videoUrl, setVideoUrl] = useState('');
  const [existing, setExisting] = useState({ photos: 0, cover: false });
  const [subcategory, setSubcategory] = useState<PopularityType | null>(null);
  const qtyRule = qtyRuleFor(cat, subcategory);
  // The rule decides the listing type where the seller has no choice.
  useEffect(() => {
    if (qtyRule === 'single') setListingType('single');
    if (qtyRule === 'counted') { setListingType('package'); setStock((v) => (v.trim() ? v : '1')); }
  }, [qtyRule]);
  const [subOption, setSubOption] = useState<string | null>(null);
  const [ucAmount, setUcAmount] = useState('');
  const { data: myStore } = useQuery(() => fetchMyStoreIdentity(profile?.store_id), null, [profile?.store_id]);
  const international = !!myStore && myStore.country !== 'JO' && !myStore.idVerified;

  // ?id=… opens the same form to edit an existing listing.
  // ?copy=… fills the form from another listing (a new listing; photos and Player ID are not copied).
  // ?draft=… starts from an ad the seller sent to the Telegram bot (its photos and video attach on publish).
  const { id: editId, copy: copyId, draft: draftId } = useLocalSearchParams<{ id?: string; copy?: string; draft?: string }>();
  const [tgDraft, setTgDraft] = useState<ListingDraft | null>(null);
  const [draftAttached, setDraftAttached] = useState(false);
  useEffect(() => {
    if (!draftId || !isLive || editId) return;
    fetchListingDraft(draftId).then((d) => {
      if (!d) { setError('المسودة غير موجودة أو استُخدمت.'); return; }
      setTgDraft(d);
      const body = d.body.trim();
      if (body) {
        setDescription(body);
        setPasted(body);
        const first = body.split('\n').map((x) => x.trim()).find(Boolean) ?? '';
        setTitle(first.slice(0, 80));
      }
    }).catch((e) => setError(errorText(e)));
  }, [draftId, editId]);
  useEffect(() => {
    const source = editId ?? copyId;
    if (!source || !isLive) return;
    fetchListingForEdit(source).then((d) => {
      if (!d) return;
      const k = sectionKeyFor(d.category?.slug) ?? d.category?.slug; if (k) setCat(k);
      if (d.delivery_method) setDelivery(d.delivery_method as Delivery);
      if (d.listing_type) setListingType(d.listing_type);
      setStock(d.stock != null ? String(d.stock) : '');
      setTitle(d.title ?? ''); setPrice(String(d.price_usdt ?? '')); setDescription(d.description ?? '');
      setWarranty(d.warranty_days != null ? String(d.warranty_days) : ''); setEta(d.delivery_eta_minutes != null ? String(d.delivery_eta_minutes) : '');
      if (editId) { setExisting({ photos: (d.media ?? []).length, cover: !!d.cover_path }); setVideoUrl(d.video_url ?? ''); }
      setSubcategory((d.subcategory ?? null) as PopularityType | null);
      setSubOption(d.sub_option ?? null);
      setUcAmount(d.uc_amount != null ? String(d.uc_amount) : '');
      setMetro({ item: d.metro_item_key ?? null, variant: d.metro_variant ?? null, traits: d.metro_traits ?? [], rarity: d.metro_rarity ?? 'gold' });
      if (d.metro_stash) setStash(d.metro_stash as MetroStash);
      const sp = Array.isArray(d.specs) ? d.specs[0] : d.specs;
      if (sp) {
        setRank(sp.highest_rank ?? 'conqueror'); setLevel(String(sp.account_level ?? '')); setCollection(String(sp.collection_level ?? ''));
        setXSuits(String(sp.x_suits ?? '')); setGuns(String(sp.upgradable_guns ?? '')); setMaxed(String(sp.maxed_guns ?? '')); setVehicles(String(sp.upgraded_vehicles ?? '')); setRares(sp.rare_items ?? []);
        setMythic(String(sp.mythic_items ?? '')); setGunList(sp.upgraded_gun_list ?? []);
        setLinks({ email: sp.link_email, phone: sp.link_phone, facebook: sp.link_facebook, twitter: sp.link_twitter });
        setFirstLink((sp.first_link ?? null) as FirstLink | null);
      }
    }).catch((e) => setError(errorText(e)));
    if (editId) fetchMyOwnership(editId).then((o) => setGamePlayerId(o.playerId ?? '')).catch(() => undefined);
  }, [editId, copyId]);

  const videoProblem = videoUrlProblem(videoUrl);

  // A post forwarded to the bot fills the form by itself (same reader as «اللصق الذكي»).
  const draftFilled = useRef(false);

  // Fills every field the ad mentions; fields it does not mention are left as they are.
  const autofill = () => {
    const r = parseAd(pasted, rates);
    let filled = 0;
    const put = (v: number | undefined, set: (s: string) => void) => { if (v != null) { set(String(v)); filled += 1; } };
    put(r.collection, setCollection); put(r.level, setLevel); put(r.mythic, setMythic); put(r.xSuits, setXSuits);
    put(r.maxedGuns, setMaxed); put(r.upgradedGuns, setGuns); put(r.vehicles, setVehicles);
    if (r.rank && (ranks as string[]).includes(r.rank)) { setRank(r.rank as Rank); filled += 1; }
    if (r.rares.length) { setRares((l) => Array.from(new Set([...l, ...r.rares]))); filled += r.rares.length; }
    if (r.guns.length) { setGunList((l) => Array.from(new Set([...l, ...r.guns]))); filled += r.guns.length; }
    if (r.priceUsd != null) { setPrice(String(r.priceUsd)); filled += 1; }
    if (r.notes) setDescription((d) => (d.trim() ? `${d.trim()}\n${r.notes}` : r.notes));
    if (!title.trim() && r.collection) {
      setTitle([`حساب مجموعات ${r.collection}`, r.mythic ? `${r.mythic} ميثيك` : null, r.rares.length ? 'نوادر' : null].filter(Boolean).join(' • '));
    }
    const price = r.priceOriginal && r.priceOriginal.currency !== 'USD'
      ? ` السعر ${r.priceOriginal.amount} ${r.priceOriginal.currency === 'JOD' ? 'دينار' : 'ريال'} = \u2066$${r.priceUsd}\u2069.` : '';
    setPasteResult(`مُلئ ${filled === 1 ? 'حقل واحد' : filled === 2 ? 'حقلان' : `${filled} حقول`}.${price}${r.removedContacts ? ` وحُذفت ${r.removedContacts} من وسائل التواصل.` : ''} راجع الحقول قبل النشر.`);
  };
  useEffect(() => {
    if (!tgDraft || draftFilled.current || !pasted.trim()) return;
    draftFilled.current = true;
    autofill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tgDraft, pasted]);

  const addPhotos = async () => {
    const fromTg = tgDraft?.photos.length ?? 0;
    const left = MAX_LISTING_PHOTOS - existing.photos - fromTg - photos.length;
    if (left <= 0) return;
    const picked = await pickMedia({ max: left });
    setPhotos((p) => [...p, ...picked].slice(0, MAX_LISTING_PHOTOS - existing.photos - fromTg));
  };


  const publish = async () => {
    if (!isLive) return;
    if (!profile?.store_id) { setError('يجب أن يكون لديك متجر مفعّل أولاً.'); return; }
    // Metro gear shows the catalogue picture, so its own photos are optional; everything else needs one.
    const metroGearPick = cat === 'metro' && subcategory === 'gear';
    if (!editId && !metroGearPick && photos.length === 0 && !tgDraft?.photos.length) { setError('أضف صورة واحدة على الأقل للمنتج.'); return; }
    if (videoProblem) { setError(videoProblem); return; }
    const priceN = Number(price.replace(/[٫,]/g, '.'));
    if (!(priceN > 0)) { setError('أدخل سعراً صحيحاً أكبر من صفر.'); return; }
    if (qtyRule === 'counted' && !(Number(stock) >= 1)) { setError('أدخل كم قطعة لديك من هذا الغرض (1 أو أكثر).'); return; }
    if (listingType === 'package' && !(Number(eta) > 0)) { setError('أدخل وقت التسليم بالدقائق (مثلاً 15). يظهر للمشتري قبل الشراء.'); return; }
    if (listingType === 'package' && stock.trim() && !(Number(stock) >= 1)) { setError('الكمية المتوفرة يجب أن تكون 1 أو أكثر، أو اتركها فارغة إن كانت مفتوحة.'); return; }
    if (cat === 'accounts' && collectionLevelBad(collection)) { setError(`${COLLECTION_LEVEL_ERROR}. أعلى مستوى في اللعبة ${MAX_COLLECTION_LEVEL}.`); return; }
    const pid = gamePlayerId.replace(/\s/g, '');
    if (cat === 'accounts' && !firstLink) { setError('اختر طريقة التأسيس (أول ربط أُنشئ به الحساب). هذا يحمي المشتري من الاسترجاع.'); return; }
    if (cat === 'accounts' && !/^\d{5,15}$/.test(pid)) { setError('أدخل معرّف اللاعب (ID) للحساب (أرقام فقط، من 5 إلى 15 رقماً). لا يظهر للمشترين.'); return; }
    const subs = subsHere;
    if (subs && (!subcategory || !subs.some((t) => t.key === subcategory))) { setError(`اختر النوع داخل القسم: ${subs.map((t) => t.label).join('، ')}.`); return; }
    const ucPack = cat === 'uc' && (subcategory === 'uc_topup' || subcategory === 'uc_code');
    if (ucPack && !(Number(ucAmount) >= 10)) { setError('أدخل كمية الشدات بالأرقام (مثلاً 660).'); return; }
    const opts = subcategory ? subOptions[subcategory] : undefined;
    if (opts && (!subOption || !opts.some((o) => o.key === subOption))) { setError(`اختر التفصيل: ${opts.map((o) => o.label).join('، ')}.`); return; }
    const metroGear = cat === 'metro' && subcategory === 'gear';
    const metroStash = cat === 'metro' && subcategory === 'stash';
    if (metroGear && !metro.item) { setError('اختر الغرض الذي تبيعه من قائمة المترو.'); return; }
    if (metroStash && !Object.values(stash).some((n) => (n ?? 0) > 0)) { setError('أدخل محتويات المخزون (عدد الأسلحة أو الدروع أو غيرها).'); return; }
    // A photo that shows a game ID is refused: the ID lets people find each other and deal outside the app.
    setBusy(true); setError(null);
    const remote = (tgDraft?.photoUrls ?? []).map((u) => (typeof u === 'string' ? u : '')).filter(Boolean);
    const withId = await firstPhotoWithGameId([...remote, ...photos.map((ph) => ph.uri)]);
    if (withId) {
      setBusy(false);
      setError(`يظهر في الصورة رقم ${withId} معرّف (ID) أو رقم يشبهه. غطِّ المعرّف أو اقتطعه من الصورة، ثم أعد رفعها.`);
      return;
    }
    try {
      const fields = {
        title: title.trim(), price: priceN, description: description.trim() || undefined,
        warrantyDays: warranty.trim() ? Number(warranty) || 0 : undefined,
        etaMinutes: eta.trim() ? Number(eta) || 0 : undefined,
        specs: cat === 'accounts' ? {
          rank, level: Number(level) || 1, collection: Number(collection) || 0, xSuits: Number(xSuits) || 0, guns: Number(guns) || 0,
          region: 'global' as const, mythic: Number(mythic) || 0, gunList, links, maxed: Number(maxed) || 0,
          vehicles: Number(vehicles) || 0, rares, firstLink,
        } : undefined,
        photos, videoUrl: videoUrl.trim(),
        subcategory: subsHere && subcategory ? subcategory : undefined,
        subOption: subcategory && subOptions[subcategory] ? subOption : null,
        ucAmount: cat === 'uc' && (subcategory === 'uc_topup' || subcategory === 'uc_code') ? Math.floor(Number(ucAmount)) : null,
        deliveryMethod: delivery, listingType, stock: listingType === 'package' && stock.trim() ? Math.floor(Number(stock)) : null,
        playerId: cat === 'accounts' ? pid : undefined,
        metroItemKey: cat === 'metro' ? (metroGear ? metro.item : null) : undefined,
        metro: cat === 'metro' ? {
          variant: metroGear ? metro.variant : null, traits: metroGear ? metro.traits : [], rarity: metro.rarity,
          stash: metroStash ? Object.fromEntries(Object.entries(stash).filter(([, n]) => (n ?? 0) > 0)) as MetroStash : null,
        } : undefined,
      };
      let target = editId ?? createdId;
      if (target) await updateListing(target, { ...fields, hasCover: target === editId ? existing.cover : false });
      else target = await createListing({ storeId: profile.store_id, categorySlug: slugOf(cat), ...fields }, setCreatedId);
      if (tgDraft && !draftAttached && target) { await attachListingDraft(tgDraft.id, target); setDraftAttached(true); }
      router.back();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <ScreenHeader title={editId ? 'تعديل المنتج' : ar.newListing.title} />
      {!editId && <AppOnlyNotice text="نشر المنتجات متاح من تطبيق إنزال على الهاتف فقط، حمايةً للمشترين من المحتالين." />}
      <Label size={15} weight="heavy" style={{ marginBottom: space(3) }}>{ar.newListing.category}</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space(4) }}
        contentContainerStyle={{ gap: space(2), paddingHorizontal: space(4) }}>
        {sectionList.filter((s) => s.open || s.key === cat).map(({ key: k, ...s }) => (
          <Pressable key={k} accessibilityRole="radio" accessibilityState={{ selected: cat === k }} onPress={editId ? undefined : () => pickCategory(k)}>
            <Card active={cat === k} style={[styles.cat, !!editId && cat !== k && { opacity: 0.35 }]}>
              <Image source={sectionIcon({ key: k, iconPath: s.iconPath })} style={{ width: 44, height: 44 }} contentFit="contain" />
              <Label size={12} weight="bold" align="center">{s.name}</Label>
            </Card>
          </Pressable>
        ))}
      </ScrollView>

      <View style={{ gap: space(4), marginTop: space(5) }}>
        {subsHere && (
          <View style={{ gap: space(2) }}>
            <Label size={15} weight="heavy">{cat === 'popularity' ? 'نوع الشعبية' : 'النوع داخل القسم'}</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
              {subsHere.map((t) => (
                <Pressable key={t.key} accessibilityRole="radio" accessibilityState={{ selected: subcategory === t.key }}
                  accessibilityLabel={t.label} onPress={() => { setSubcategory(t.key); if (t.key !== subcategory) setSubOption(null); }} style={{ flexBasis: '30%', flexGrow: 1 }}>
                  <Card active={subcategory === t.key} style={styles.type}>
                    {subImage(t) ? <Image source={subImage(t)!} style={{ width: 28, height: 28 }} contentFit="contain" />
                      : <Ionicons name={t.icon as never} size={22} color={subcategory === t.key ? colors.gold : colors.textSoft} />}
                    <Label size={12} weight="bold" align="center" numberOfLines={2}>{t.label}</Label>
                  </Card>
                </Pressable>
              ))}
            </View>
            {subsHere.find((t) => t.key === subcategory)?.hint && <Label size={12} color={colors.gold}>{subsHere.find((t) => t.key === subcategory)!.hint}</Label>}
            {cat === 'uc' && (subcategory === 'uc_topup' || subcategory === 'uc_code') && (
              <Field label="كمية الشدات" icon="logo-usd" keyboardType="number-pad" value={ucAmount}
                onChangeText={(t) => setUcAmount(t.replace(/\D/g, '').slice(0, 6))} placeholder="مثلاً 660" />
            )}
            {subcategory && subOptions[subcategory] && (
              <View style={{ gap: space(2), marginTop: space(1) }}>
                <Label size={14} weight="bold">التفصيل</Label>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                  {subOptions[subcategory]!.map((o) => (
                    <Chip key={o.key} label={o.label} active={subOption === o.key} onPress={() => setSubOption(o.key)} />
                  ))}
                </View>
              </View>
            )}
          </View>
        )}
        {cat === 'metro' && subcategory === 'gear' && (
          <MetroSellPicker items={metroList} value={metro}
            onChange={(v) => {
              setMetro(v);
              const m = metroList.find((i) => i.key === v.item);
              const auto = (x: MetroChoice) => {
                const n = metroList.find((i) => i.key === x.item)?.name ?? '';
                return x.variant ? `${n} ${variantInfo[x.variant].label}` : n;
              };
              if (m && (!title.trim() || title === auto(metro))) setTitle(auto(v));
            }} />
        )}
        {cat === 'metro' && subcategory === 'stash' && (
          <MetroStashForm value={stash} onChange={setStash} />
        )}
        {cat === 'accounts' && (
          <Card style={{ gap: space(3), borderColor: colors.primaryBright }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
              <Ionicons name="sparkles" size={20} color={colors.gold} />
              <Label size={15} weight="heavy" style={{ flex: 1 }}>اللصق الذكي للمواصفات</Label>
            </View>
            <Label size={12} color={colors.muted}>الصق إعلان الحساب كما هو (تيليجرام أو واتساب) ونحن نملأ الحقول. تُزال وسائل التواصل تلقائياً.</Label>
            <Field multiline placeholder={'مثال:\nلفل المجموع 92\n420 ميثك\nاسلحة مطورة 56 و 4 ماكس\nالمومياء الصفراء\nالسعر 150 دينار'} value={pasted} onChangeText={setPasted} />
            <Button label="تعبئة تلقائية" icon="color-wand" variant="outline" onPress={pasted.trim() ? autofill : undefined} />
            {pasteResult && <Label size={12} color={colors.success}>{pasteResult}</Label>}
          </Card>
        )}
        <View style={{ gap: space(2) }}>
          {(photos.length > 0 || existing.photos > 0) && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }}>
              {photos.map((ph, i) => (
                <View key={ph.uri}>
                  <Image source={{ uri: ph.uri }} style={styles.thumb} contentFit="cover" />
                  <Pressable accessibilityRole="button" accessibilityLabel="إزالة الصورة" onPress={() => setPhotos((p) => p.filter((_, j) => j !== i))} style={styles.remove}>
                    <Ionicons name="close" size={14} color={colors.text} />
                  </Pressable>
                  {i === 0 && !existing.cover && <View style={styles.coverTag}><Label size={10} weight="bold" color={colors.onPrimary}>الغلاف</Label></View>}
                </View>
              ))}
            </ScrollView>
          )}
          {existing.photos > 0 && <Label size={12} color={colors.muted}>{`موجود ${existing.photos} صور سابقة`}</Label>}
          {tgDraft && (tgDraft.photos.length > 0 || tgDraft.videoSeconds != null) && (
            <Card style={{ gap: space(2), borderColor: '#38BDF8' }}>
              <Label size={13} weight="bold">{`من تيليجرام: ${tgDraft.photos.length} صورة${tgDraft.videoSeconds != null ? ' + فيديو' : ''}. تُضاف إلى المنتج عند النشر${photos.length ? '، والغلاف هو أول صورة تختارها هنا' : ''}.`}</Label>
              {tgDraft.photoUrls.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }}>
                  {tgDraft.photoUrls.map((u, i) => <Image key={i} source={u} style={styles.thumb} contentFit="cover" />)}
                </ScrollView>
              )}
            </Card>
          )}
          <Label size={11} color={colors.muted}>تُضغط الصور تلقائياً قبل الرفع (بحد أقصى 1080px). لا تُظهر المعرّف (ID) في أي صورة: الصورة التي يظهر فيها المعرّف تُرفض.</Label>
          <Field label="رابط فيديو المخزون (YouTube أو TikTok، اختياري)" icon="logo-youtube" autoCapitalize="none" autoCorrect={false}
            keyboardType="url" value={videoUrl} onChangeText={setVideoUrl} placeholder="https://youtube.com/watch?v=..." />
          {videoProblem
            ? <Label size={12} color={colors.danger}>{videoProblem}</Label>
            : videoUrl.trim() ? <Label size={12} color={colors.success}>{`رابط ${parseVideoUrl(videoUrl)?.provider === 'tiktok' ? 'TikTok' : 'YouTube'} صحيح، وسيعمل في صفحة المنتج.`}</Label> : null}
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <Pressable accessibilityRole="button" accessibilityLabel={ar.newListing.addPhotos} onPress={addPhotos} style={[styles.photos, { flex: 2 }]}>
              <Ionicons name="images-outline" size={26} color={colors.icon} />
              <Label size={13} weight="bold" color={colors.textSoft}>{`إضافة صور (${existing.photos + photos.length}/${MAX_LISTING_PHOTOS})`}</Label>
            </Pressable>

          </View>
        </View>
        <Field label={ar.newListing.name} placeholder="مثال: حساب كونكر مع 5 بدلات X" value={title} onChangeText={setTitle} />
        <Field label={ar.newListing.price} icon="logo-usd" keyboardType="decimal-pad" placeholder="0.00" value={price}
          onChangeText={(t) => setPrice(t.replace(/[٫,]/g, '.').replace(/[^0-9.]/g, '').replace(/^(\d*\.\d{0,2}).*$/, '$1').slice(0, 9))}
          editable={!isAssistant} />
        {isAssistant && <Label size={12} color={colors.muted}>السعر يغيّره صاحب المتجر فقط.</Label>}
        {international && (
          <Label size={12} color={Number(price) > 300 ? colors.danger : colors.warn}>
            متجرك دولي وغير موثّق بهوية أردنية: الحد الأعلى ⁦$300⁩ للمنتج، وتبقى أرباحك معلّقة ضعف مدة الضمان.
          </Label>
        )}

        {cat === 'accounts' && (
          <Card style={{ gap: space(4) }}>
            <Label size={15} weight="heavy">{ar.newListing.specs}</Label>
            <Field label="معرّف اللاعب (ID) للحساب (خاص، لا يظهر للمشترين)" icon="lock-closed-outline" keyboardType="number-pad"
              placeholder="5123456789" value={gamePlayerId} onChangeText={setGamePlayerId} />
            <Label size={12} color={colors.muted}>نستخدمه لنعرض للمشتري إن كان الحساب قد بيع سابقاً على إنزال أو كان عليه نزاع، دون كشف الرقم.</Label>
            <Label size={14} weight="bold" color={colors.textSoft}>طريقة التأسيس (أول ربط أُنشئ به الحساب)</Label>
            <View style={styles.wrap}>
              {(Object.keys(firstLinkNames) as FirstLink[]).map((k) => <Chip key={k} label={firstLinkNames[k]} active={firstLink === k} onPress={() => setFirstLink(k)} />)}
            </View>
            <Label size={12} color={colors.muted}>يجب تسليمها إلى المشتري مع الحساب. إن بقيت معك أمكنك استرجاع الحساب، وهذا يفتح نزاعاً ضدك.</Label>
            <View style={styles.two}>
              <View style={{ flex: 1 }}><Field label="مستوى المجموعات" keyboardType="number-pad" placeholder="92" value={collection} onChangeText={setCollection} /></View>
              <View style={{ flex: 1 }}><Field label="عدد الميثيك" keyboardType="number-pad" placeholder="0" value={mythic} onChangeText={setMythic} /></View>
            </View>
            {collectionLevelBad(collection) && <Label size={13} weight="bold" color={colors.danger}>{COLLECTION_LEVEL_ERROR}. أعلى مستوى في اللعبة {MAX_COLLECTION_LEVEL}.</Label>}
            <View style={styles.two}>
              <View style={{ flex: 1 }}><Field label="بدلات X" keyboardType="number-pad" placeholder="0" value={xSuits} onChangeText={setXSuits} /></View>
              <View style={{ flex: 1 }}><Field label="أسلحة ماكس" keyboardType="number-pad" placeholder="0" value={maxed} onChangeText={setMaxed} /></View>
            </View>
            <View style={styles.two}>
              <View style={{ flex: 1 }}><Field label="أسلحة مطوّرة" keyboardType="number-pad" placeholder="0" value={guns} onChangeText={setGuns} /></View>
              <View style={{ flex: 1 }}><Field label="سيارات مطوّرة" keyboardType="number-pad" placeholder="0" value={vehicles} onChangeText={setVehicles} /></View>
            </View>
            <Label size={13} color={colors.textSoft}>النوادر الموجودة في الحساب</Label>
            <View style={styles.wrap}>
              {rareList.map((r) => (
                <Chip key={r.key} label={r.name} icon="star" active={rares.includes(r.key)}
                  onPress={() => setRares((l) => (l.includes(r.key) ? l.filter((x) => x !== r.key) : [...l, r.key]))} />
              ))}
            </View>
            <Label size={13} color={colors.textSoft}>أسلحة مطوّرة بالاسم</Label>
            <View style={styles.wrap}>
              {gunCatalog.map((g) => (
                <Chip key={g.key} label={g.label} active={gunList.includes(g.key)}
                  onPress={() => setGunList((l) => (l.includes(g.key) ? l.filter((x) => x !== g.key) : [...l, g.key]))} />
              ))}
            </View>
            <Label size={13} color={colors.textSoft}>طرق الربط</Label>
            {(Object.keys(linkLabels) as LinkKind[]).map((k) => (
              <View key={k} style={{ gap: space(1) }}>
                <Label size={13} weight="bold">{linkLabels[k]}</Label>
                <View style={styles.wrap}>
                  {linkStates.map((st) => <Chip key={st.key} label={st.label} active={links[k] === st.key} onPress={() => setLinks((v) => ({ ...v, [k]: st.key }))} />)}
                </View>
              </View>
            ))}
            <Field label="مستوى الحساب" keyboardType="number-pad" placeholder="75" value={level} onChangeText={setLevel} />
            <Label size={13} color={colors.textSoft}>{ar.newListing.rank}</Label>
            <View style={styles.wrap}>{ranks.map((r) => <Chip key={r} label={rankNames[r]} active={rank === r} onPress={() => setRank(r)} />)}</View>
          </Card>
        )}

        <Card style={{ gap: space(3) }}>
          <Label size={15} weight="heavy">{ar.newListing.delivery}</Label>
          <View style={styles.wrap}>
            {deliveryFor(cat).map((d) => <Chip key={d} label={deliveryNames[d]} active={delivery === d} onPress={() => setDelivery(d)} />)}
          </View>
          {qtyRule === 'single' && (
            <Label size={12} color={colors.muted}>قطعة واحدة: يختفي المنتج من السوق بعد أول طلب. إن كان لديك أكثر من واحد فأضف كل واحد بإعلان مستقل.</Label>
          )}
          {qtyRule === 'counted' && (
            <>
              <Field label="كم قطعة لديك؟ *" keyboardType="number-pad" placeholder="مثلاً 1" value={stock} onChangeText={setStock} />
              <Label size={12} color={colors.muted}>يظهر للمشتري «متوفر» بعددها، وينقص مع كل طلب. عند النفاد يختفي المنتج ويصلك تنبيه، وتزيد الكمية من «منتجاتي».</Label>
            </>
          )}
          {qtyRule === 'free' && (
            <>
              <Label size={13} weight="bold" color={colors.textSoft}>نوع العرض</Label>
              <View style={styles.wrap}>
                <Chip label="قطعة واحدة" active={listingType === 'single'} onPress={() => setListingType('single')} />
                <Chip label="كمية (بيع متكرر)" active={listingType === 'package'} onPress={() => setListingType('package')} />
              </View>
              {listingType === 'package' && (
                <Field label="الكمية المتوفرة (فارغ = مفتوحة)" keyboardType="number-pad" placeholder="مثلاً 50" value={stock} onChangeText={setStock} />
              )}
              <Label size={12} color={colors.muted}>
                {listingType === 'single' ? 'يختفي المنتج من السوق بعد أول طلب.' : 'يختار المشتري الكمية، وينقص المخزون تلقائياً مع كل طلب.'}
              </Label>
            </>
          )}
        </Card>

        <View style={styles.two}>
          <View style={{ flex: 1 }}><Field label="الضمان (أيام)" keyboardType="number-pad" placeholder="7" value={warranty} onChangeText={setWarranty} /></View>
          <View style={{ flex: 1 }}><Field label={listingType === 'package' ? 'وقت التسليم (دقائق) *' : 'وقت التسليم (دقائق)'} keyboardType="number-pad" placeholder="مثلاً 15" value={eta} onChangeText={setEta} /></View>
        </View>
        <Label size={12} color={colors.muted}>التسليم خلال 15 دقيقة أو أقل يظهر للمشتري «تسليم فوري».</Label>
        <Field label={cat === 'accounts' ? 'مواصفات وملاحظات إضافية' : ar.newListing.description} multiline placeholder="أدخل تفاصيل المنتج وطريقة التسليم" value={description} onChangeText={setDescription} />
      </View>
      {error && <Label size={14} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}
      <Button label={busy ? '...' : editId ? 'حفظ التعديلات' : ar.newListing.publish} icon="cloud-upload" variant="gold" style={{ marginTop: space(5) }} onPress={busy ? undefined : publish} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  type: { alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 78, paddingHorizontal: 4 },
  cat: { width: 92, alignItems: 'center', gap: space(1), paddingVertical: space(3), paddingHorizontal: space(1) },
  thumb: { width: 84, height: 84, borderRadius: radius.md },
  remove: { position: 'absolute', top: 4, end: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' },
  coverTag: { position: 'absolute', bottom: 4, start: 4, backgroundColor: colors.primary, borderRadius: 6, paddingHorizontal: 6 },
  photos: {
    height: 110, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong,
    alignItems: 'center', justifyContent: 'center', gap: space(2), backgroundColor: colors.surface,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  two: { flexDirection: 'row', gap: space(3) },
});

export default requireAuth(NewListing, 'منتج جديد');
