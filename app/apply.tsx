import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Chip, Field, requireAuth } from '../src/components/kit';
import { Button, Card, Label, Screen, ScreenHeader } from '../src/components/ui';
import { errorText } from '../src/lib/errors';
import { useAuth } from '../src/lib/auth';
import { useQuery } from '../src/lib/useQuery';
import { fetchMyApplication, type MyApplication } from '../src/data/api';
import { isLive, supabase } from '../src/lib/supabase';
import { colors, space } from '../src/theme';
import { countries, INTERNATIONAL_PRICE_CAP, LOCAL_COUNTRY } from '../src/data/countries';

const kinds = [
  { key: 'account', label: 'حسابات' }, { key: 'uc', label: 'شدات' }, { key: 'popularity', label: 'شعبية' },
  { key: 'metro_gear', label: 'مترو رويال' }, { key: 'x_suit', label: 'بدلات X' }, { key: 'coop_card', label: 'سيارات' },
  { key: 'service', label: 'خدمات ورفع كونكر' }, { key: 'clan', label: 'كلانات' },
];

function ApplyScreen() {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [links, setLinks] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [country, setCountry] = useState(LOCAL_COUNTRY);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { session, profile, refreshProfile } = useAuth();
  const { data: app, loading: appLoading } = useQuery(() => fetchMyApplication(session?.user.id), null as MyApplication, [session?.user.id]);
  // An approval may have happened since this session loaded the profile.
  useEffect(() => { if (app?.status === 'approved' && !profile?.store_id) refreshProfile(); }, [app?.status, profile?.store_id, refreshProfile]);
  const toggle = (k: string) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));

  const submit = async () => {
    if (!isLive || !supabase) { setDone(true); return; }
    setBusy(true); setError(null);
    try {
      const contact = links.split(/\s+/).filter(Boolean).slice(0, 6);
      const { error: e } = await supabase.rpc('submit_store_application', {
        p_store_name: name.trim(), p_slug: slug.trim().toLowerCase(), p_contact_links: contact,
        p_sales_proof_paths: [], p_categories: picked, p_note: note.trim() || null, p_country: country,
      });
      if (e) throw e;
      setDone(true);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  if (profile?.store_id) {
    return (
      <Screen>
        <ScreenHeader title="افتح متجرك" />
        <Card style={{ alignItems: 'center', gap: space(3), marginTop: space(6) }}>
          <Ionicons name="storefront" size={48} color={colors.success} />
          <Label size={17} weight="heavy" align="center">عندك متجر مفعّل</Label>
          <Button label="روح للوحة متجري" icon="speedometer" onPress={() => router.replace('/seller')} style={{ alignSelf: 'stretch' }} />
        </Card>
      </Screen>
    );
  }
  if (!done && app?.status === 'pending') {
    return (
      <Screen>
        <ScreenHeader title="افتح متجرك" />
        <Card style={{ alignItems: 'center', gap: space(3), marginTop: space(6) }}>
          <Ionicons name="time-outline" size={48} color={colors.gold} />
          <Label size={17} weight="heavy" align="center">طلبك قيد المراجعة</Label>
          <Label size={13} color={colors.textSoft} align="center">{`بعثته ${app.when}. بيوصلك إشعار أول ما الإدارة ترد.`}</Label>
        </Card>
      </Screen>
    );
  }
  if (appLoading && !done) return <Screen><ScreenHeader title="افتح متجرك" /><Label color={colors.muted} align="center">...</Label></Screen>;

  if (done) {
    return (
      <Screen>
        <ScreenHeader title="افتح متجرك" />
        <Card style={{ alignItems: 'center', gap: space(3), marginTop: space(6) }}>
          <Ionicons name="checkmark-circle" size={52} color={colors.success} />
          <Label size={18} weight="heavy" align="center">وصل طلبك</Label>
          <Label size={14} color={colors.textSoft} align="center">الإدارة بتراجع الطلب وبنبلغك أول ما يتفعّل متجرك.</Label>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title="افتح متجرك" />
      <Label size={14} color={colors.textSoft}>فتح المتجر مجاني. بتدفع عمولة بس على كل بيعة.</Label>
      {app?.status === 'rejected' && (
        <Card style={{ gap: space(1), marginTop: space(3), borderColor: colors.danger }}>
          <Label size={14} weight="heavy" color={colors.danger}>انرفض طلبك السابق</Label>
          {app.reason && <Label size={13} color={colors.textSoft}>{app.reason}</Label>}
          <Label size={12} color={colors.muted}>عدّل اللي لازم وقدّم من جديد.</Label>
        </Card>
      )}
      <View style={{ gap: space(4), marginTop: space(4) }}>
        <Field label="اسم المتجر" icon="storefront-outline" value={name} onChangeText={setName} />
        <Field label="رابط المتجر (أحرف إنجليزية)" icon="link-outline" autoCapitalize="none" value={slug} onChangeText={setSlug} placeholder="nakhba" />
        <Field label="روابط صفحاتك أو قناتك (اختياري)" icon="globe-outline" autoCapitalize="none" value={links} onChangeText={setLinks} />
        <Label size={14} weight="bold" color={colors.textSoft}>بلد المتجر</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {countries.map((c) => <Chip key={c.code} label={`${c.flag} ${c.name}`} active={country === c.code} onPress={() => setCountry(c.code)} />)}
        </View>
        {country !== LOCAL_COUNTRY && (
          <Card style={{ flexDirection: 'row', gap: space(3), alignItems: 'flex-start', borderColor: colors.warn }}>
            <Ionicons name="earth" size={22} color={colors.warn} />
            <Label size={13} color={colors.textSoft} style={{ flex: 1 }}>
              {`متجرك رح يكون «تاجر دولي». لحد ما توثّق بهوية أردنية: سعر المنتج الواحد بحد أعلى $${INTERNATIONAL_PRICE_CAP}، وأرباحك بتضل محجوزة ضعف مدة الضمان قبل ما تقدر تسحبها.`}
            </Label>
          </Card>
        )}
        <Label size={14} weight="bold" color={colors.textSoft}>شو بتبيع؟</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {kinds.map((k) => <Chip key={k.key} label={k.label} active={picked.includes(k.key)} onPress={() => toggle(k.key)} />)}
        </View>
        <Field label="ملاحظات (اختياري)" multiline value={note} onChangeText={setNote} />
      </View>
      {error && <Label size={14} color={colors.danger} align="center" style={{ marginTop: space(3) }}>{error}</Label>}
      <Button label={busy ? '...' : 'أرسل الطلب'} icon="send" variant="gold" style={{ marginTop: space(5) }} onPress={busy ? undefined : submit} />
    </Screen>
  );
}

export default requireAuth(ApplyScreen, 'افتح متجرك');
