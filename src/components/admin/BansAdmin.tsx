import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import {
  adminClearUserFlag, adminLiftBanIncident, fetchBanIncidents, fetchFlaggedUsers, type BanIncident, type FlaggedUser,
} from '../../data/api';
import { useQuery } from '../../lib/useQuery';
import { colors, space } from '../../theme';
import { ConfirmDialog, EmptyState } from '../kit';
import { Card, Label, Pill } from '../ui';
import { Act, adminStyles, type AdminAct } from './parts';

const plural = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

/**
 * Every scammer ban with what it reached (accounts, devices, networks, PUBG IDs, national ID),
 * and the accounts held for review because they appeared on a scammer's network. Lifting a ban
 * here is the only way to undo it.
 */
export function BansAdmin({ act }: { act: AdminAct }) {
  const { data: incidents, reload } = useQuery(fetchBanIncidents, [] as BanIncident[]);
  const { data: flagged, reload: reloadFlagged } = useQuery(fetchFlaggedUsers, [] as FlaggedUser[]);
  const [lifting, setLifting] = useState<BanIncident | null>(null);

  return (
    <View style={{ gap: space(3) }}>
      <ConfirmDialog visible={!!lifting} title={`رفع الحظر عن ${lifting?.user ?? ''}؟`} confirmLabel="فك الحظر"
        message="يُرفع الحظر عن جميع الحسابات والأجهزة والشبكات ومعرّفات ببجي التي حُظرت في هذه القضية، ويعود متجره كما كان."
        onCancel={() => setLifting(null)}
        onConfirm={() => { const b = lifting!; setLifting(null); act(async () => { await adminLiftBanIncident(b.id); await reload(); }); }} />

      <Label size={15} weight="heavy">حسابات قيد المراجعة</Label>
      <Label size={12} color={colors.muted}>
        حسابات فُتحت من شبكة محتال محظور نفسها. يمكنها الشراء خارج المترو، لكنها لا تستطيع البيع أو التعامل في المترو إلى أن تسمح لها.
      </Label>
      {flagged.length === 0 && <Label size={13} color={colors.muted}>لا توجد حسابات قيد المراجعة.</Label>}
      {flagged.map((f) => (
        <Card key={f.userId} style={{ gap: space(2) }}>
          <Label size={14} weight="heavy">{f.user}</Label>
          <Label size={12} color={colors.muted}>{`${f.email} • ${f.when}`}</Label>
          <View style={adminStyles.acts}>
            <Act label="اسمحله" tone="ok" onPress={() => act(async () => { await adminClearUserFlag(f.userId); await reloadFlagged(); })} />
          </View>
        </Card>
      ))}

      <Label size={15} weight="heavy" style={{ marginTop: space(3) }}>قضايا الحظر</Label>
      {incidents.length === 0 && <EmptyState text="لا يوجد حظر بعد" icon="shield-checkmark-outline" />}
      {incidents.map((b) => (
        <Card key={b.id} style={{ gap: space(2), borderColor: b.lifted ? undefined : colors.danger, opacity: b.lifted ? 0.6 : 1 }}>
          <View style={adminStyles.top}>
            <View style={{ flex: 1, gap: 2 }}>
              <Label size={15} weight="heavy">{b.user}</Label>
              <Label size={12} color={colors.muted}>{`${b.email} • ${b.when}${b.orderNumber ? ` • ${b.orderNumber}` : ''}`}</Label>
            </View>
            <Pill tone={b.lifted ? undefined : 'gold'} icon={b.lifted ? 'lock-open' : 'ban'}>{b.lifted ? 'انفك' : 'محظور'}</Pill>
          </View>
          <Label size={13}>{`السبب: ${b.reason}`}</Label>
          <Label size={12} color={colors.textSoft}>
            {[plural(b.counts.accounts, 'حساب', 'حسابات'), plural(b.counts.devices, 'جهاز', 'أجهزة'),
              plural(b.counts.networks, 'شبكة', 'شبكات'), plural(b.counts.playerIds, 'معرّف ببجي', 'معرّفات ببجي')]
              .concat(b.counts.nationalIds ? [plural(b.counts.nationalIds, 'هوية', 'هويات')] : []).join(' • ')}
          </Label>
          <View style={adminStyles.acts}>
            {b.orderNumber && <Act label="فتح الطلب" tone="plain" onPress={() => router.push(`/order/${b.orderNumber}`)} />}
            {!b.lifted && <Act label="فك الحظر" tone="no" onPress={() => setLifting(b)} />}
          </View>
        </Card>
      ))}
    </View>
  );
}
