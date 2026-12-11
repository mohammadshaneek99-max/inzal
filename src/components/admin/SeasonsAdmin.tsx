import { useState } from 'react';
import { View } from 'react-native';
import { adminSaveSeason, fetchAdminSeasons, seasonKindNames, type AdminSeason, type SeasonKind } from '../../data/api';
import { useQuery } from '../../lib/useQuery';
import { colors, space } from '../../theme';
import { Chip, EmptyState, Field } from '../kit';
import { Card, Label, Pill } from '../ui';
import { Act, adminStyles, type AdminAct } from './parts';

const kinds = Object.keys(seasonKindNames) as SeasonKind[];
// Jordan has stayed on UTC+3 all year since 2022, so a fixed offset gives the local calendar day.
const JO_OFFSET_MS = 3 * 3600_000;
const day = (iso: string) => new Date(Date.parse(iso) + JO_OFFSET_MS).toISOString().slice(0, 10);
/** Keeps a date like 2026-12-31 in left-to-right order inside Arabic text. */
const ltr = (t: string) => `\u2066${t}\u2069`;
const validDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

type Draft = { id: string | null; kind: SeasonKind; title: string; starts: string; ends: string };
const blank = (): Draft => {
  const today = day(new Date().toISOString());
  return { id: null, kind: 'popularity_battle', title: '', starts: today, ends: today };
};

/**
 * Seasons drive the countdowns shown in the app (for example the popularity battle on its
 * category page). Dates are whole days in Jordan time: a season starts at 00:00 on its first
 * day and ends at 23:59 on its last.
 */
export function SeasonsAdmin({ act }: { act: AdminAct }) {
  const { data: seasons, reload } = useQuery(fetchAdminSeasons, [] as AdminSeason[]);
  const [d, setD] = useState<Draft>(blank);
  const [err, setErr] = useState<string | null>(null);
  const now = Date.now();

  const save = () => {
    setErr(null);
    if (d.title.trim().length < 3) { setErr('أدخل عنواناً للموسم (3 أحرف على الأقل).'); return; }
    if (!validDay(d.starts) || !validDay(d.ends)) { setErr('أدخل التاريخ بهذه الصيغة: 2026-12-31'); return; }
    if (d.ends < d.starts) { setErr('تاريخ النهاية يجب أن يكون بعد تاريخ البداية.'); return; }
    act(async () => {
      await adminSaveSeason({
        id: d.id, kind: d.kind, title: d.title.trim(),
        startsAt: `${d.starts}T00:00:00+03:00`, endsAt: `${d.ends}T23:59:59+03:00`,
      });
      setD(blank());
      await reload();
    });
  };

  return (
    <View style={{ gap: space(3) }}>
      <Card style={{ gap: space(2) }}>
        <Label size={15} weight="heavy">{d.id ? 'تعديل موسم' : 'موسم جديد'}</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {kinds.map((k) => <Chip key={k} label={seasonKindNames[k]} active={d.kind === k} onPress={() => setD({ ...d, kind: k })} />)}
        </View>
        <Field label="العنوان" placeholder="مثلاً: حرب الشعبية - الموسم 18" value={d.title} onChangeText={(v) => setD({ ...d, title: v })} />
        <View style={{ flexDirection: 'row', gap: space(2) }}>
          <View style={{ flex: 1 }}><Field label="من" placeholder="2026-12-01" autoCapitalize="none" value={d.starts} onChangeText={(v) => setD({ ...d, starts: v.trim() })} /></View>
          <View style={{ flex: 1 }}><Field label="حتى" placeholder="2026-12-31" autoCapitalize="none" value={d.ends} onChangeText={(v) => setD({ ...d, ends: v.trim() })} /></View>
        </View>
        {err && <Label size={12} color={colors.danger}>{err}</Label>}
        <View style={adminStyles.acts}>
          <Act label={d.id ? 'حفظ التعديل' : 'إضافة الموسم'} tone="ok" onPress={save} />
          {d.id && <Act label="إلغاء" tone="no" onPress={() => { setD(blank()); setErr(null); }} />}
        </View>
      </Card>

      {seasons.length === 0 && <EmptyState text="لا توجد مواسم بعد" icon="calendar-outline" />}
      {seasons.map((s) => {
        const live = Date.parse(s.startsAt) <= now && Date.parse(s.endsAt) > now;
        const past = Date.parse(s.endsAt) <= now;
        return (
          <Card key={s.id} style={{ gap: space(2), opacity: past ? 0.6 : 1 }}>
            <View style={adminStyles.top}>
              <View style={{ flex: 1, gap: 2 }}>
                <Label size={15} weight="heavy">{s.title}</Label>
                <Label size={12} color={colors.muted}>{`${seasonKindNames[s.kind]} • من ${ltr(day(s.startsAt))} حتى ${ltr(day(s.endsAt))}`}</Label>
              </View>
              {live && <Pill tone="gold" icon="radio-button-on">يعمل</Pill>}
              {past && <Pill icon="time-outline">انتهى</Pill>}
            </View>
            <View style={adminStyles.acts}>
              <Act label="عدّل" tone="plain" onPress={() => setD({ id: s.id, kind: s.kind, title: s.title, starts: day(s.startsAt), ends: day(s.endsAt) })} />
              {live && (
                <Act label="إنهاؤه الآن" tone="no" onPress={() => act(async () => {
                  await adminSaveSeason({ id: s.id, kind: s.kind, title: s.title, startsAt: s.startsAt, endsAt: new Date().toISOString(), banner: s.banner });
                  await reload();
                })} />
              )}
            </View>
          </Card>
        );
      })}
    </View>
  );
}
