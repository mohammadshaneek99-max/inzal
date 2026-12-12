import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  adminCreateSection, adminFetchSections, adminReorderSections, adminReorderSubsections, adminSaveSection, adminSaveSubsection,
  adminSetCategoryActive, type AdminSection, type AdminSub,
} from '../../data/api';
import { sectionIcon } from '../../data/sections';
import { categoryKeyFor } from '../../data/filters';
import { pickMedia, uploadFile } from '../../lib/upload';
import { supabase } from '../../lib/supabase';
import { useQuery } from '../../lib/useQuery';
import { colors, radius, space } from '../../theme';
import { Chip, ConfirmDialog, EmptyState, Field } from '../kit';
import { Card, Label, Toggle } from '../ui';
import { Act, type AdminAct } from './parts';

/** Icons the admin can give a sub-section without uploading a picture. */
const ICONS = [
  'pricetag', 'star', 'flash', 'diamond', 'trophy', 'medal', 'ribbon', 'gift', 'car-sport', 'airplane', 'shirt', 'flame',
  'cube', 'albums', 'people', 'person', 'megaphone', 'school', 'color-palette', 'briefcase', 'construct', 'qr-code',
  'card', 'time', 'calendar', 'sparkles', 'game-controller', 'rocket', 'heart', 'shield-checkmark',
];
const DELIVERY: { key: string; label: string }[] = [
  { key: 'by_player_id', label: 'شحن على المعرّف (ID)' }, { key: 'gift_friendship', label: 'هدية بعد صداقة' },
  { key: 'account_handover', label: 'تسليم حساب' }, { key: 'service_session', label: 'جلسة خدمة' },
  { key: 'redeem_code', label: 'رمز استرداد' }, { key: 'in_match', label: 'داخل المباراة' }, { key: 'file', label: 'ملف' },
];

const pic = (path: string | null) => (path && supabase ? { uri: supabase.storage.from('listing-media').getPublicUrl(path).data.publicUrl } : null);
/** Turns an Arabic or English name into a safe English link (the admin can still edit it). */
const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);

async function uploadIcon(): Promise<string | null> {
  const [p] = await pickMedia();
  if (!p) return null;
  return uploadFile('listing-media', 'site', p, { png: true });
}

/**
 * Sections and sub-sections as people see them: name, picture, hint, order, shown or hidden, on
 * the home screen or not. Changes reach every phone right away, with no app update.
 */
export function SectionsAdmin({ act }: { act: AdminAct }) {
  const { data: rows, reload, loading } = useQuery(adminFetchSections, [] as AdminSection[]);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const order = rows.map((r) => r.slug);
    [order[i], order[j]] = [order[j], order[i]];
    act(async () => { await adminReorderSections(order); await reload(); });
  };

  return (
    <View style={{ gap: space(3) }}>
      <Label size={13} color={colors.textSoft}>
        رتّب الأقسام بالأسهم، واضغط على أي قسم لتعديل اسمه وصورته وأقسامه الفرعية. التغيير يظهر عند الناس فوراً.
      </Label>
      {adding ? <NewSection act={act} onDone={async (slug) => { setAdding(false); await reload(); if (slug) setOpen(slug); }} />
        : <Act label="إضافة قسم جديد" tone="ok" onPress={() => setAdding(true)} />}
      {!loading && rows.length === 0 && <EmptyState text="لا توجد أقسام" icon="grid-outline" />}
      {rows.map((s, i) => (
        <Card key={s.slug} style={{ gap: space(3), opacity: s.active ? 1 : 0.75 }}>
          <View style={styles.row}>
            <View style={{ gap: 2 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`انقل ${s.name} للأعلى`} hitSlop={6} onPress={() => move(i, -1)} disabled={i === 0}>
                <Ionicons name="chevron-up" size={20} color={i === 0 ? colors.line : colors.textSoft} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`انقل ${s.name} للأسفل`} hitSlop={6} onPress={() => move(i, 1)} disabled={i === rows.length - 1}>
                <Ionicons name="chevron-down" size={20} color={i === rows.length - 1 ? colors.line : colors.textSoft} />
              </Pressable>
            </View>
            <Image source={sectionIcon({ key: categoryKeyFor(s.slug) ?? s.slug, iconPath: s.iconPath })} style={styles.icon} contentFit="contain" />
            <Pressable accessibilityRole="button" style={{ flex: 1, gap: 2 }} onPress={() => setOpen(open === s.slug ? null : s.slug)}>
              <Label size={15} weight="heavy">{s.name}</Label>
              <Label size={12} color={s.active ? colors.success : colors.warn}>
                {`${s.active ? 'ظاهر للناس' : 'مخفي'}${s.active && !s.onHome ? ' • ليس في الرئيسية' : ''} • ${s.subs.length ? `${s.subs.length} قسم فرعي` : 'بدون أقسام فرعية'}`}
              </Label>
            </Pressable>
            <Ionicons name={open === s.slug ? 'chevron-up-circle' : 'create-outline'} size={22} color={colors.primaryBright} />
          </View>
          {open === s.slug && <SectionEditor s={s} act={act} onDone={reload} />}
        </Card>
      ))}
    </View>
  );
}

function NewSection({ act, onDone }: { act: AdminAct; onDone: (slug: string | null) => void }) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [delivery, setDelivery] = useState('by_player_id');
  return (
    <Card style={{ gap: space(3), borderColor: colors.gold }}>
      <Label size={15} weight="heavy">قسم جديد</Label>
      <Field label="اسم القسم (يظهر للناس)" value={name} onChangeText={setName} maxLength={40} placeholder="مثلاً: حسابات فري فاير" />
      <Field label="رابط القسم بالإنجليزية" value={slug} autoCapitalize="none" autoCorrect={false}
        onChangeText={(t) => setSlug(slugify(t))} placeholder="free-fire" />
      <Label size={12} color={colors.muted}>الرابط لا يتغيّر بعد الإنشاء. أحرف إنجليزية صغيرة وأرقام وشرطة.</Label>
      <Label size={14} weight="bold">طريقة التسليم في هذا القسم</Label>
      <View style={styles.wrap}>{DELIVERY.map((d) => <Chip key={d.key} label={d.label} active={delivery === d.key} onPress={() => setDelivery(d.key)} />)}</View>
      <Label size={12} color={colors.muted}>
        يُنشأ القسم مخفياً، بعمولة 10% وإعدادات الخدمات. أضف صورته وأقسامه الفرعية، ثم شغّل «ظاهر للناس». العمولة والمدد تعدّلها من «إعدادات الأقسام».
      </Label>
      <View style={styles.wrap}>
        <Act label="إنشاء القسم" tone="ok" onPress={name.trim() && slug.length >= 3
          ? () => act(async () => { await adminCreateSection(name.trim(), slug, delivery); onDone(slug); }) : undefined} />
        <Act label="تراجع" tone="plain" onPress={() => onDone(null)} />
      </View>
    </Card>
  );
}

function SectionEditor({ s, act, onDone }: { s: AdminSection; act: AdminAct; onDone: () => Promise<unknown> }) {
  const [name, setName] = useState(s.name);
  const [hint, setHint] = useState(s.hint ?? '');
  const [iconPath, setIconPath] = useState(s.iconPath);
  const [onHome, setOnHome] = useState(s.onHome);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [editingSub, setEditingSub] = useState<AdminSub | 'new' | null>(null);
  useEffect(() => { setName(s.name); setHint(s.hint ?? ''); setIconPath(s.iconPath); setOnHome(s.onHome); }, [s]);
  const dirty = name !== s.name || hint !== (s.hint ?? '') || iconPath !== s.iconPath || onHome !== s.onHome;

  const changeIcon = () => act(async () => {
    setBusy(true);
    try { const p = await uploadIcon(); if (p) setIconPath(p); } finally { setBusy(false); }
  });
  const moveSub = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= s.subs.length) return;
    const keys = s.subs.map((t) => t.key);
    [keys[i], keys[j]] = [keys[j], keys[i]];
    act(async () => { await adminReorderSubsections(s.slug, keys); await onDone(); });
  };

  return (
    <View style={{ gap: space(3) }}>
      <View style={styles.row}>
        <Image source={iconPath ? pic(iconPath)! : sectionIcon({ key: categoryKeyFor(s.slug) ?? s.slug, iconPath: null })} style={styles.bigIcon} contentFit="contain" />
        <View style={{ flex: 1, gap: space(2) }}>
          <Act label={busy ? 'جارٍ الرفع...' : 'تغيير الصورة'} tone="plain" onPress={busy ? undefined : changeIcon} />
          {iconPath && <Act label="الصورة الأصلية" tone="plain" onPress={() => setIconPath(null)} />}
        </View>
      </View>
      <Label size={12} color={colors.muted}>الأفضل صورة مربعة بخلفية شفافة (PNG).</Label>
      <Field label="اسم القسم" value={name} onChangeText={setName} maxLength={40} />
      <Field label="سطر تعريفي أعلى صفحة القسم (اختياري)" value={hint} onChangeText={setHint} maxLength={300} multiline />
      <Toggle label="يظهر في الصفحة الرئيسية" value={onHome} onValueChange={setOnHome} />
      <Act label="حفظ التعديلات" tone="ok" onPress={dirty && name.trim()
        ? () => act(async () => { await adminSaveSection({ slug: s.slug, name: name.trim(), iconPath, hint: hint.trim() || null, onHome }); await onDone(); }) : undefined} />
      <Act label={s.active ? 'إخفاء القسم عن الناس' : 'إظهار القسم للناس'} tone={s.active ? 'no' : 'ok'}
        onPress={() => (s.active ? setClosing(true) : act(async () => { await adminSetCategoryActive(s.slug, true); await onDone(); }))} />

      <View style={styles.divider} />
      <Label size={15} weight="heavy">الأقسام الفرعية</Label>
      {s.subs.length === 0 && <Label size={12} color={colors.muted}>لا توجد أقسام فرعية. يبيع التاجر في القسم مباشرة.</Label>}
      {s.subs.map((t, i) => (
        <View key={t.key} style={[styles.subRow, !t.active && { opacity: 0.5 }]}>
          <View style={{ gap: 2 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`انقل ${t.label} للأعلى`} hitSlop={6} onPress={() => moveSub(i, -1)} disabled={i === 0}>
              <Ionicons name="chevron-up" size={18} color={i === 0 ? colors.line : colors.textSoft} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`انقل ${t.label} للأسفل`} hitSlop={6} onPress={() => moveSub(i, 1)} disabled={i === s.subs.length - 1}>
              <Ionicons name="chevron-down" size={18} color={i === s.subs.length - 1 ? colors.line : colors.textSoft} />
            </Pressable>
          </View>
          {t.imagePath ? <Image source={pic(t.imagePath)!} style={{ width: 26, height: 26 }} contentFit="contain" />
            : <Ionicons name={(t.icon ?? 'pricetag') as never} size={22} color={colors.gold} />}
          <Label size={14} weight="bold" style={{ flex: 1 }}>{`${t.label}${t.active ? '' : ' (مخفي)'}`}</Label>
          <Pressable accessibilityRole="button" accessibilityLabel={`تعديل ${t.label}`} hitSlop={8} onPress={() => setEditingSub(t)}>
            <Ionicons name="create-outline" size={20} color={colors.primaryBright} />
          </Pressable>
        </View>
      ))}
      {editingSub ? (
        <SubEditor slug={s.slug} sub={editingSub === 'new' ? null : editingSub} act={act}
          onDone={async () => { setEditingSub(null); await onDone(); }} onCancel={() => setEditingSub(null)} />
      ) : <Act label="إضافة قسم فرعي" tone="plain" onPress={() => setEditingSub('new')} />}

      <ConfirmDialog visible={closing} danger title={`إخفاء «${s.name}»؟`} confirmLabel="أخفِ القسم"
        message="يختفي القسم ومنتجاته عن الناس ويتوقف الشراء منه. الطلبات المفتوحة تكمل عادي، ويمكنك إظهاره في أي وقت."
        onCancel={() => setClosing(false)}
        onConfirm={() => { setClosing(false); act(async () => { await adminSetCategoryActive(s.slug, false); await onDone(); }); }} />
    </View>
  );
}

function SubEditor({ slug, sub, act, onDone, onCancel }: {
  slug: string; sub: AdminSub | null; act: AdminAct; onDone: () => void; onCancel: () => void;
}) {
  const [label, setLabel] = useState(sub?.label ?? '');
  const [hint, setHint] = useState(sub?.hint ?? '');
  const [icon, setIcon] = useState(sub?.icon ?? 'pricetag');
  const [imagePath, setImagePath] = useState(sub?.imagePath ?? null);
  const [active, setActive] = useState(sub?.active ?? true);
  const [busy, setBusy] = useState(false);
  // New sub-sections get a fixed English key; listings store it, so it never changes.
  const key = sub?.key ?? `s_${Date.now().toString(36)}`;
  const save = () => act(async () => {
    await adminSaveSubsection(slug, { key, label: label.trim(), icon, imagePath, hint: hint.trim() || null, active });
    onDone();
  });
  return (
    <Card style={{ gap: space(3), borderColor: colors.primary, backgroundColor: colors.bg }}>
      <Label size={14} weight="heavy">{sub ? `تعديل «${sub.label}»` : 'قسم فرعي جديد'}</Label>
      <Field label="الاسم" value={label} onChangeText={setLabel} maxLength={40} />
      <Field label="شرح يظهر للتاجر عند اختياره (اختياري)" value={hint} onChangeText={setHint} maxLength={300} multiline />
      <Label size={13} weight="bold">الأيقونة</Label>
      <View style={styles.icons}>
        {ICONS.map((n) => (
          <Pressable key={n} accessibilityRole="radio" accessibilityState={{ selected: !imagePath && icon === n }} accessibilityLabel={n}
            onPress={() => { setIcon(n); setImagePath(null); }} style={[styles.iconPick, !imagePath && icon === n && styles.iconOn]}>
            <Ionicons name={n as never} size={20} color={!imagePath && icon === n ? colors.gold : colors.textSoft} />
          </Pressable>
        ))}
      </View>
      <View style={styles.row}>
        {imagePath && <Image source={pic(imagePath)!} style={{ width: 40, height: 40 }} contentFit="contain" />}
        <Act label={busy ? 'جارٍ الرفع...' : imagePath ? 'تغيير الصورة' : 'أو ارفع صورة'} tone="plain"
          onPress={busy ? undefined : () => act(async () => { setBusy(true); try { const p = await uploadIcon(); if (p) setImagePath(p); } finally { setBusy(false); } })} />
      </View>
      <Toggle label="ظاهر للناس" value={active} onValueChange={setActive} />
      <View style={styles.wrap}>
        <Act label="حفظ" tone="ok" onPress={label.trim() ? save : undefined} />
        <Act label="تراجع" tone="plain" onPress={onCancel} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  icon: { width: 44, height: 44 },
  bigIcon: { width: 72, height: 72, borderRadius: radius.md, backgroundColor: colors.bg },
  divider: { height: 1, backgroundColor: colors.line },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(1) },
  icons: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  iconPick: { width: 40, height: 40, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  iconOn: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
});
