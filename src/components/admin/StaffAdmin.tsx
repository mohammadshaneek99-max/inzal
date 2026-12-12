import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { adminSearchUsers, adminSetStaff, fetchStaffList, type AdminUser, type StaffMember, type StaffSection } from '../../data/api';
import { useQuery } from '../../lib/useQuery';
import { colors, space } from '../../theme';
import { Chip, ConfirmDialog, EmptyState, Field } from '../kit';
import { Button, Card, Label } from '../ui';

type Section = Exclude<StaffSection, 'owner'>;
const names: Record<Section, string> = {
  support: 'الدعم والبلاغات', money: 'الشحن والسحب', verify: 'التوثيق والمتاجر', disputes: 'النزاعات',
};
const order: Section[] = ['support', 'verify', 'disputes', 'money'];

function Sections({ value, onChange }: { value: Section[]; onChange: (v: Section[]) => void }) {
  return (
    <View style={styles.chips}>
      {order.map((s) => (
        <Chip key={s} label={names[s]} active={value.includes(s)}
          onPress={() => onChange(value.includes(s) ? value.filter((x) => x !== s) : [...value, s])} />
      ))}
    </View>
  );
}

/** Owner only: who works in the panel and on which sections. */
export function StaffAdmin({ act }: { act: (fn: () => Promise<void>) => Promise<void> }) {
  const { data: staff, reload } = useQuery(fetchStaffList, [] as StaffMember[]);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 350); return () => clearTimeout(t); }, [text]);
  const { data: found } = useQuery(() => (q.length >= 2 ? adminSearchUsers(q) : Promise.resolve([] as AdminUser[])), [] as AdminUser[], [q]);
  const [picked, setPicked] = useState<AdminUser | null>(null);
  const [secs, setSecs] = useState<Section[]>([]);
  const [editing, setEditing] = useState<Record<string, Section[]>>({});
  const [removing, setRemoving] = useState<StaffMember | null>(null);

  return (
    <View style={{ gap: space(3) }}>
      <Card style={{ gap: space(2) }}>
        <Label size={15} weight="heavy">كيف تعمل صلاحيات الموظفين؟</Label>
        <Label size={13} color={colors.textSoft}>الموظف يدخل لوحة الإدارة من حسابه ويرى الأقسام التي تختارها له فقط. يلزمه التحقق بخطوتين، وكل ما يفعله يُسجَّل باسمه في سجل الإدارة</Label>
        <Label size={13} color={colors.textSoft}>لا يستطيع أي موظف: الإعدادات، طرق الدفع، الحظر، الأرقام، إضافة موظفين، ولا البتّ في طلب يخصّه هو</Label>
        <Label size={13} color={colors.warn}>«الشحن والسحب» أخطر قسم: صاحبه يعتمد إضافة أرصدة. لا تعطه إلا لمن تثق به تماماً، وراجع سجل الإدارة</Label>
      </Card>

      <Label size={13} color={colors.muted}>{`الموظفون (${staff.length})`}</Label>
      {staff.length === 0 && <EmptyState text="لا يوجد موظفون بعد" icon="people-outline" />}
      {staff.map((m) => {
        const cur = editing[m.userId] ?? (m.sections as Section[]);
        const dirty = [...cur].sort().join() !== [...m.sections].sort().join();
        return (
          <Card key={m.userId} style={{ gap: space(3) }}>
            <View style={styles.head}>
              <Label size={15} weight="bold" style={{ flex: 1 }}>{m.name || 'مستخدم'}</Label>
              <Pressable accessibilityRole="button" onPress={() => setRemoving(m)} hitSlop={8}>
                <Label size={13} weight="bold" color={colors.danger}>إزالة</Label>
              </Pressable>
            </View>
            <Sections value={cur} onChange={(v) => setEditing((e) => ({ ...e, [m.userId]: v }))} />
            {dirty && cur.length > 0 && (
              <Button size="sm" variant="success" label="حفظ الصلاحيات"
                onPress={() => act(async () => { await adminSetStaff(m.userId, cur); setEditing((e) => { const n = { ...e }; delete n[m.userId]; return n; }); await reload(); })} />
            )}
          </Card>
        );
      })}

      <Card style={{ gap: space(3) }}>
        <Label size={15} weight="heavy">إضافة موظف</Label>
        {picked ? (
          <>
            <View style={styles.head}>
              <Label size={15} weight="bold" style={{ flex: 1 }}>{`${picked.name} • ${picked.email}`}</Label>
              <Pressable accessibilityRole="button" onPress={() => { setPicked(null); setSecs([]); }} hitSlop={8}>
                <Label size={13} weight="bold" color={colors.primaryBright}>تغيير</Label>
              </Pressable>
            </View>
            <Label size={13} color={colors.textSoft}>اختر الأقسام التي يراها</Label>
            <Sections value={secs} onChange={setSecs} />
            <Button label="إضافة كموظف" onPress={secs.length === 0 ? undefined : () =>
              act(async () => { await adminSetStaff(picked.id, secs); setPicked(null); setSecs([]); setText(''); await reload(); })} />
          </>
        ) : (
          <>
            <Field label="ابحث عن حسابه بالاسم أو البريد" icon="search-outline" value={text} onChangeText={setText} autoCapitalize="none" />
            {found.filter((u) => u.role !== 'admin' && !staff.some((m) => m.userId === u.id)).slice(0, 6).map((u) => (
              <Pressable key={u.id} accessibilityRole="button" onPress={() => setPicked(u)} style={styles.found}>
                <Label size={14} weight="bold" style={{ flex: 1 }}>{u.name || 'مستخدم'}</Label>
                <Label size={12} color={colors.muted}>{u.email}</Label>
              </Pressable>
            ))}
          </>
        )}
      </Card>

      <ConfirmDialog visible={!!removing} danger title={`إزالة ${removing?.name ?? ''} من الموظفين؟`}
        message="يفقد فوراً الدخول إلى لوحة الإدارة" confirmLabel="أزل" onCancel={() => setRemoving(null)}
        onConfirm={() => { const m = removing!; setRemoving(null); act(async () => { await adminSetStaff(m.userId, []); await reload(); }); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  head: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  found: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(2), borderTopWidth: 1, borderTopColor: colors.line },
});
