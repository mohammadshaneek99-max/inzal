import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { adminOpenTicketFor, decideReport, fetchAdminReports, reportReasonNames, resolveAppeal, type AdminReport, type ReportReason } from '../../data/api';
import { signedUrls } from '../../lib/upload';
import { useQuery } from '../../lib/useQuery';
import { colors, radius, space } from '../../theme';
import { EmptyState, Field, Segmented } from '../kit';
import { Card, Label, Pill } from '../ui';
import { Act } from './parts';
import { storeStatusName } from './StoreClosing';

type Run = (fn: () => Promise<void>) => Promise<void>;

const statusNames: Record<string, string> = {
  open: 'جديد', under_review: 'قيد المراجعة', resolved_banned: 'حُظر المتجر', resolved_no_action: 'بدون إجراء', rejected_false: 'بلاغ كاذب',
};

/** Evidence photos attached to a report, opened on demand from the private bucket. */
function Evidence({ paths }: { paths: string[] }) {
  const [urls, setUrls] = useState<string[] | null>(null);
  if (paths.length === 0) return <Label size={12} color={colors.muted}>بدون صور إثبات.</Label>;
  if (!urls) return <Act label={`عرض الإثباتات (${paths.length})`} tone="plain" onPress={async () => setUrls(await signedUrls('evidence', paths))} />;
  return (
    <View style={styles.shots}>
      {urls.map((u, i) => (u
        ? <Pressable key={i} accessibilityRole="imagebutton" accessibilityLabel={`إثبات ${i + 1}`} onPress={() => Linking.openURL(u)}><Image source={{ uri: u }} style={styles.shot} contentFit="cover" /></Pressable>
        : <Label key={i} size={12} color={colors.danger}>تعذّر فتحها</Label>))}
    </View>
  );
}

function ReportCard({ r, run }: { r: AdminReport; run: (fn: () => Promise<void>) => void }) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  // Talk to either side without leaving the report: the reporter's conversation stays tied to
  // this report, so deciding it also answers them there.
  const message = (to: 'reporter' | 'owner') => run(async () => {
    const body = note.trim() || `مرحباً، نتابع معك بخصوص البلاغ ${r.code}.`;
    const id = to === 'reporter'
      ? await adminOpenTicketFor(r.reporterId, `بخصوص بلاغك ${r.code}`, body, r.id)
      : await adminOpenTicketFor(r.storeOwnerId as string, `بخصوص بلاغ على متجرك ${r.code}`, body, null);
    setNote('');
    router.push(`/support/${id}`);
  });
  const waiting = r.status === 'open' || r.status === 'under_review';
  return (
    <Card style={{ gap: space(2) }}>
      <View style={styles.row}>
        <Label size={15} weight="heavy" style={{ flex: 1 }}>{reportReasonNames[r.reason as ReportReason] ?? r.reason}</Label>
        <Pill tone={r.status === 'resolved_banned' ? 'primary' : waiting ? 'gold' : 'success'}>{statusNames[r.status] ?? r.status}</Pill>
      </View>
      <Label size={12} color={colors.muted}>{`${r.code} • ${r.when}`}</Label>

      <Pressable accessibilityRole="link" onPress={() => router.push(`/store/${r.storeId}`)}>
        <Label size={14} weight="bold" color={colors.primaryBright}>{`المتجر: ${r.store} (${storeStatusName(r.storeStatus)})`}</Label>
      </Pressable>
      <Label size={12} color={r.storeBans > 0 || r.storeReports - r.storeFalse > 2 ? colors.warn : colors.muted}>
        {`بلاغات على هذا المتجر: ${r.storeReports} • كاذبة: ${r.storeFalse} • انتهت بالحظر: ${r.storeBans}`}
      </Label>
      <Label size={13} color={colors.textSoft}>{`المبلّغ: ${r.reporter || 'بدون اسم'}`}</Label>
      <Label size={12} color={r.reporterFalse > 0 ? colors.warn : colors.muted}>{`بلاغاته كلها: ${r.reporterReports} • منها كاذبة: ${r.reporterFalse}`}</Label>
      {r.listingId && (
        <Pressable accessibilityRole="link" onPress={() => router.push(`/listing/${r.listingId}`)}>
          <Label size={13} color={colors.primaryBright}>{`المنتج: ${r.listingTitle ?? 'فتح المنتج'}`}</Label>
        </Pressable>
      )}
      {r.details ? <Label size={13} color={colors.textSoft}>{r.details}</Label> : null}
      <Evidence paths={r.evidence} />

      <Field placeholder="رسالة للمبلّغ أو لصاحب المتجر (اختياري)" value={note} onChangeText={setNote} multiline />
      <View style={styles.acts}>
        <Act label="راسل المبلّغ" tone="plain" onPress={() => message('reporter')} />
        {r.storeOwnerId && <Act label="راسل صاحب المتجر" tone="plain" onPress={() => message('owner')} />}
      </View>

      {waiting ? (
        <>
          <Field placeholder="سبب الحظر (يظهر للعموم، 5 أحرف أو أكثر)" value={reason} onChangeText={setReason} />
          <View style={styles.acts}>
            {r.status === 'open' && <Act label="قيد المراجعة" tone="plain" onPress={() => run(() => decideReport(r.id, 'under_review', ''))} />}
            <Act label="حظر المتجر" tone="no" onPress={reason.trim().length < 5 ? undefined : () => run(() => decideReport(r.id, 'resolved_banned', reason.trim(), reason.trim()))} />
            <Act label="بدون إجراء" tone="plain" onPress={() => run(() => decideReport(r.id, 'resolved_no_action', ''))} />
            <Act label="بلاغ كاذب (يُحظر المبلّغ)" tone="plain" onPress={() => run(() => decideReport(r.id, 'rejected_false', 'بلاغ كاذب'))} />
          </View>
        </>
      ) : (
        <Label size={12} color={colors.muted}>{`القرار ${r.decidedWhen ?? ''}${r.decisionNote ? `: ${r.decisionNote}` : ''}`}</Label>
      )}
    </Card>
  );
}

/** Reports against stores: what is waiting, what was decided, and each side's history. */
export function ReportsAdmin({ act }: { act: Run }) {
  const [view, setView] = useState<'open' | 'done'>('open');
  const [q, setQ] = useState('');
  const { data, reload } = useQuery(() => fetchAdminReports(view), { reports: [], appeals: [] } as Awaited<ReturnType<typeof fetchAdminReports>>, [view]);
  const run = (fn: () => Promise<void>) => { act(async () => { await fn(); await reload(); }); };
  const term = q.trim().toLowerCase();
  const reports = term
    ? data.reports.filter((r) => [r.code, r.store, r.reporter].some((v) => v.toLowerCase().includes(term)))
    : data.reports;
  return (
    <View style={{ gap: space(3) }}>
      <Segmented value={view} onChange={setView} options={[{ key: 'open', label: 'بانتظار قرار' }, { key: 'done', label: 'المنتهية' }]} />
      <Field placeholder="ابحث برقم البلاغ أو اسم المتجر أو المبلّغ" icon="search" value={q} onChangeText={setQ} />
      {view === 'open' && data.appeals.map((a) => (
        <Card key={a.storeId} style={{ gap: space(2), borderColor: colors.gold }}>
          <Label size={15} weight="heavy">{`اعتراض على حظر: ${a.store}`}</Label>
          <Label size={12} color={colors.muted}>{`سبب الحظر: ${a.reason} • ${a.when}`}</Label>
          {a.note ? <Label size={13} color={colors.textSoft}>{a.note}</Label> : null}
          <View style={styles.acts}>
            <Act label="رفع الحظر" tone="ok" onPress={() => run(() => resolveAppeal(a.storeId, true))} />
            <Act label="تثبيت الحظر" tone="no" onPress={() => run(() => resolveAppeal(a.storeId, false))} />
          </View>
        </Card>
      ))}
      {reports.length === 0 && (view === 'done' || data.appeals.length === 0) && (
        <EmptyState text={view === 'open' ? 'لا توجد بلاغات ولا اعتراضات' : 'لا توجد بلاغات منتهية'} icon="flag-outline" />
      )}
      {reports.map((r) => <ReportCard key={r.id} r={r} run={run} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  shots: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  shot: { width: 84, height: 84, borderRadius: radius.md, backgroundColor: colors.surface },
});
