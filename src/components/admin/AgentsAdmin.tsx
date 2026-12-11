import { useState } from 'react';
import { View } from 'react-native';
import {
  adminRegisterAgent, adminSearchUsers, adminSetAgentActive, fetchAdminAgents, fetchPaymentMethods,
  type AdminAgent, type AdminUser, type PaymentMethod,
} from '../../data/api';
import { countries, countryName, LOCAL_COUNTRY } from '../../data/countries';
import { useQuery } from '../../lib/useQuery';
import { colors, space } from '../../theme';
import { Chip, ConfirmDialog, EmptyState, Field } from '../kit';
import { Card, Label, Pill } from '../ui';
import { Act, adminStyles, type AdminAct } from './parts';

type Account = Pick<AdminUser, 'id' | 'email' | 'name'>;
type Draft = { user: Account | null; name: string; country: string; methods: string[]; fee: string; instructions: string };
const blank: Draft = { user: null, name: '', country: LOCAL_COUNTRY, methods: [], fee: '0', instructions: '' };

/**
 * Top-up agents receive local payments (CliQ, wallets) from users and credit their Inzal balance
 * from their own. An agent is an existing account: find it by email, then fill in the details.
 * Saving again for the same account updates it and turns it back on.
 */
export function AgentsAdmin({ act }: { act: AdminAct }) {
  const { data: agents, reload } = useQuery(fetchAdminAgents, [] as AdminAgent[]);
  const { data: methods } = useQuery(fetchPaymentMethods, [] as PaymentMethod[]);
  const local = methods.filter((m) => m.channel === 'local');
  const [d, setD] = useState<Draft>(blank);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<AdminUser[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [stopping, setStopping] = useState<AdminAgent | null>(null);

  const search = () => act(async () => { setFound(await adminSearchUsers(q)); });
  const toggleMethod = (k: string) => setD((x) => ({ ...x, methods: x.methods.includes(k) ? x.methods.filter((m) => m !== k) : [...x.methods, k] }));
  const edit = (a: AdminAgent) => {
    setD({ user: { id: a.userId, email: a.email, name: a.name }, name: a.name, country: a.country, methods: a.methods, fee: String(a.fee), instructions: a.instructions });
    setFound([]); setErr(null);
  };
  const save = () => {
    setErr(null);
    const fee = Number(d.fee.replace(',', '.'));
    if (!d.user) { setErr('اختر الحساب أولاً.'); return; }
    if (d.name.trim().length < 2) { setErr('أدخل اسم الوكيل الذي يراه المستخدمون.'); return; }
    if (d.methods.length === 0) { setErr('اختر طريقة دفع واحدة على الأقل.'); return; }
    if (!Number.isFinite(fee) || fee < 0 || fee > 10) { setErr('العمولة بين 0 و 10٪.'); return; }
    if (d.instructions.trim().length < 5) { setErr('أدخل تعليمات الدفع (مثلاً اسم CliQ أو رقم المحفظة).'); return; }
    act(async () => {
      await adminRegisterAgent({ userId: d.user!.id, name: d.name.trim(), country: d.country, methods: d.methods, fee, instructions: d.instructions.trim() });
      setD(blank); setQ(''); setFound([]);
      await reload();
    });
  };

  return (
    <View style={{ gap: space(3) }}>
      <ConfirmDialog visible={!!stopping} danger title={`إيقاف الوكيل ${stopping?.name ?? ''}؟`} confirmLabel="أوقف"
        message="لن يظهر للمستخدمين خياراً للشحن. تبقى الطلبات المعلّقة لديه كما هي."
        onCancel={() => setStopping(null)}
        onConfirm={() => { const a = stopping!; setStopping(null); act(async () => { await adminSetAgentActive(a.id, false); await reload(); }); }} />

      <Card style={{ gap: space(2) }}>
        <Label size={15} weight="heavy">{d.user && agents.some((a) => a.userId === d.user!.id) ? 'تعديل وكيل' : 'وكيل جديد'}</Label>
        {d.user ? (
          <View style={adminStyles.top}>
            <Label size={13} style={{ flex: 1 }}>{`الحساب: ${d.user.name || '—'} • ${d.user.email}`}</Label>
            <Act label="غيّر" tone="no" onPress={() => setD({ ...d, user: null })} />
          </View>
        ) : (
          <>
            <Field placeholder="ابحث عن الحساب بالبريد الإلكتروني أو الاسم" icon="search" autoCapitalize="none" value={q} onChangeText={setQ}
              returnKeyType="search" onSubmitEditing={search} />
            {found.map((u) => (
              <Act key={u.id} label={`${u.name || '—'} • ${u.email}`} tone="plain"
                onPress={() => { setD({ ...d, user: u, name: d.name || u.name }); setFound([]); }} />
            ))}
          </>
        )}
        <Field label="اسم الوكيل (يظهر للمستخدمين)" value={d.name} onChangeText={(v) => setD({ ...d, name: v })} />
        <Label size={13} weight="bold" color={colors.textSoft}>طرق الدفع التي يستقبلها</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {local.map((m) => <Chip key={m.key} label={m.name} active={d.methods.includes(m.key)} onPress={() => toggleMethod(m.key)} />)}
        </View>
        <Label size={13} weight="bold" color={colors.textSoft}>البلد</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {countries.slice(0, 8).map((c) => <Chip key={c.code} label={c.name} active={d.country === c.code} onPress={() => setD({ ...d, country: c.code })} />)}
        </View>
        <Field label="عمولة الوكيل ٪" keyboardType="decimal-pad" value={d.fee} onChangeText={(v) => setD({ ...d, fee: v })} />
        <Field label="تعليمات الدفع" multiline placeholder="مثلاً: حوّل عبر CliQ إلى الاسم ... واكتب رقم الطلب في الملاحظة" value={d.instructions}
          onChangeText={(v) => setD({ ...d, instructions: v })} />
        {err && <Label size={12} color={colors.danger}>{err}</Label>}
        <View style={adminStyles.acts}>
          <Act label="حفظ الوكيل" tone="ok" onPress={save} />
          {(d.user || d.name) && <Act label="إلغاء" tone="no" onPress={() => { setD(blank); setErr(null); }} />}
        </View>
      </Card>

      {agents.length === 0 && <EmptyState text="لا يوجد وكلاء شحن بعد" icon="people-outline" />}
      {agents.map((a) => (
        <Card key={a.id} style={{ gap: space(2), opacity: a.active ? 1 : 0.6 }}>
          <View style={adminStyles.top}>
            <View style={{ flex: 1, gap: 2 }}>
              <Label size={15} weight="heavy">{a.name}</Label>
              <Label size={12} color={colors.muted}>
                {`${a.email} • ${countryName(a.country)} • عمولة ${a.fee}٪ • ${a.methods.map((k) => local.find((m) => m.key === k)?.name ?? k).join('، ')}`}
              </Label>
            </View>
            <Pill tone={a.active ? 'gold' : undefined} icon={a.active ? 'checkmark-circle' : 'pause-circle'}>{a.active ? 'يعمل' : 'موقوف'}</Pill>
          </View>
          <View style={adminStyles.acts}>
            <Act label="عدّل" tone="plain" onPress={() => edit(a)} />
            {a.active
              ? <Act label="أوقف" tone="no" onPress={() => setStopping(a)} />
              : <Act label="شغّل" tone="ok" onPress={() => act(async () => { await adminSetAgentActive(a.id, true); await reload(); })} />}
          </View>
        </Card>
      ))}
    </View>
  );
}
