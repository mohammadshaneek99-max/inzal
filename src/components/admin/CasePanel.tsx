import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  adminReopenVerification, adminSetPlayerId, adminSetPlayerLevel, adminSetUserBanned, closeTicket, fetchAdminCase,
  reportReasonNames, type AdminCase, type ReportReason,
} from '../../data/api';
import { errorText } from '../../lib/errors';
import { useQuery } from '../../lib/useQuery';
import { colors, radius, space } from '../../theme';
import { ConfirmDialog, Field } from '../kit';
import { Card, Label, Num, Pill, usd } from '../ui';
import { Act } from './parts';
import { UserProfile } from './UserProfile';

const reportStatus: Record<string, string> = {
  open: 'جديد', under_review: 'قيد المراجعة', resolved_banned: 'حُظر المتجر', resolved_no_action: 'بدون إجراء', rejected_false: 'بلاغ كاذب',
};
const verificationName: Record<string, string> = { approved: 'موثّق', pending: 'توثيق بانتظار المراجعة', rejected: 'توثيق مرفوض' };
const orderStatus: Record<string, string> = {
  paid: 'مدفوع', accepted: 'مقبول', delivered: 'مُسلَّم', completed: 'مكتمل', disputed: 'نزاع', refunded: 'مُسترد', cancelled: 'ملغي',
};

type Tool = 'level' | 'pid' | 'verify' | null;

/**
 * Beside a support conversation, staff see who they are talking to and can act on it right
 * there: fix the player's level or ID after checking the proof in the chat, ban or unban,
 * reopen identity verification, open their reports, orders and store, or close the case.
 */
export function CasePanel({ ticketId, open, onChanged }: { ticketId: string; open: boolean; onChanged: () => void }) {
  const { data: c, reload, loading: cLoading, error: cError } = useQuery(() => fetchAdminCase(ticketId), null as AdminCase | null, [ticketId]);
  const [expanded, setExpanded] = useState(true);
  const [tool, setTool] = useState<Tool>(null);
  const [profile, setProfile] = useState(false);
  const [level, setLevel] = useState('');
  const [name, setName] = useState('');
  const [pid, setPid] = useState('');
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; message: string; label: string; danger?: boolean; run: () => Promise<unknown> } | null>(null);

  const run = async (fn: () => Promise<unknown>, done = 'تم.') => {
    setBusy(true); setMsg(null);
    try { await fn(); await reload(); onChanged(); setMsg({ ok: true, text: done }); setTool(null); setWhy(''); }
    catch (e) { setMsg({ ok: false, text: errorText(e) }); }
    finally { setBusy(false); }
  };
  const act = async (fn: () => Promise<void>) => { await run(fn); };

  if (!c) {
    return (
      <Card style={{ gap: space(2), alignItems: 'center' }}>
        <Label size={13} color={cLoading ? colors.muted : colors.danger} align="center">
          {cLoading ? 'تحميل ملف الحالة...' : cError ? errorText(cError) : 'تعذّر تحميل ملف الحالة.'}
        </Label>
        {!cLoading && <Act label="أعد المحاولة" tone="plain" onPress={reload} />}
      </Card>
    );
  }
  if (profile) {
    return (
      <View style={{ maxHeight: 520 }}>
        <UserProfile userId={c.user.id} act={act} onClose={() => { setProfile(false); reload(); }} />
      </View>
    );
  }
  const u = c.user;
  const toggle = (t: Tool) => { setMsg(null); setWhy(''); setTool(tool === t ? null : t); };

  return (
    <Card style={{ gap: space(2), borderColor: colors.primary + '55' }}>
      <Pressable accessibilityRole="button" onPress={() => setExpanded(!expanded)} style={styles.row}>
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={15} weight="heavy" numberOfLines={1}>{u.name || 'بدون اسم'}</Label>
          <Label size={11} color={colors.muted}>{`${u.username ? `@${u.username} • ` : ''}انضم ${u.joined}`}</Label>
        </View>
        {u.banned && <Pill tone="primary">محظور</Pill>}
        {u.onHold && <Pill tone="gold">مجمّد</Pill>}
        <Pill tone={c.verification === 'approved' ? 'success' : 'gold'}>{verificationName[c.verification ?? ''] ?? 'غير موثّق'}</Pill>
      </Pressable>

      {expanded && (
        <>
          <View style={styles.facts}>
            {c.player
              ? <Label size={12} color={colors.textSoft}>{`اللاعب: ${c.player.gameName} • ليفل ${c.player.level} • ID ${c.player.playerId}`}</Label>
              : <Label size={12} color={colors.muted}>لم يربط حساب ببجي بعد.</Label>}
            {c.wallet && <Label size={12} color={colors.textSoft}>{`المحفظة: ${usd(c.wallet.available)} متاح • ${usd(c.wallet.escrow)} محجوز`}</Label>}
            {c.store && (
              <Pressable accessibilityRole="link" onPress={() => router.push(`/store/${c.store!.id}`)}>
                <Label size={12} weight="bold" color={colors.primaryBright}>{`متجره: ${c.store.name}`}</Label>
              </Pressable>
            )}
            {c.openTickets > 1 && <Label size={12} color={colors.warn}>{`عنده ${c.openTickets} محادثات دعم مفتوحة.`}</Label>}
          </View>

          {c.report && (
            <View style={styles.linked}>
              <Label size={12} weight="heavy">{`مرتبطة بالبلاغ ${c.report.code}`}</Label>
              <Label size={12} color={colors.muted}>{`${reportReasonNames[c.report.reason as ReportReason] ?? c.report.reason} • ${reportStatus[c.report.status] ?? c.report.status}`}</Label>
              {c.report.details ? <Label size={12} color={colors.textSoft} numberOfLines={3}>{c.report.details}</Label> : null}
            </View>
          )}

          {c.order && (
            <Pressable accessibilityRole="link" style={styles.linked}
              onPress={() => router.push(c.order!.status === 'disputed' ? `/admin-dispute/${c.order!.number}` : `/order/${c.order!.number}`)}>
              <View style={styles.row}>
                <Label size={12} weight="heavy" style={{ flex: 1 }}>{`عن الطلب ${c.order.number} • ${c.order.buyer ? 'هو المشتري' : 'هو البائع'}`}</Label>
                <Num size={12} color={colors.gold}>{usd(c.order.total)}</Num>
              </View>
              <Label size={12} color={colors.muted} numberOfLines={1}>{`${c.order.title} • ${orderStatus[c.order.status] ?? c.order.status}`}</Label>
              {c.order.status === 'disputed' && <Label size={12} weight="bold" color={colors.primaryBright}>افتح ملف النزاع ←</Label>}
            </Pressable>
          )}

          {/* actions on the person, right here */}
          <View style={styles.acts}>
            <Act label="ملفه الكامل" tone="plain" onPress={() => setProfile(true)} />
            <Act label="الليفل والاسم" tone="plain" onPress={() => toggle('level')} />
            <Act label="معرّف اللاعب" tone="plain" onPress={() => toggle('pid')} />
            <Act label="إعادة التوثيق" tone="plain" onPress={() => toggle('verify')} />
            {u.role !== 'admin' && (u.banned
              ? <Act label="فك الحظر" tone="ok" onPress={() => setConfirm({ title: `فك حظر ${u.name}؟`, message: 'يرجع يقدر يدخل ويستعمل التطبيق.', label: 'فك الحظر', run: () => adminSetUserBanned(u.id, false) })} />
              : <Act label="حظر" tone="no" onPress={() => setConfirm({ title: `حظر ${u.name}؟`, message: 'ما رح يقدر يستعمل التطبيق حتى تفك الحظر.', label: 'احظر', danger: true, run: () => adminSetUserBanned(u.id, true) })} />)}
            {open && <Act label="إغلاق الحالة" tone="ok" onPress={() => setConfirm({ title: 'إغلاق المحادثة؟', message: 'تنتقل إلى المنتهية. يقدر يفتح محادثة جديدة إذا احتاج.', label: 'أغلق', run: () => closeTicket(ticketId) })} />}
          </View>

          {tool === 'level' && (
            <View style={styles.tool}>
              <Label size={12} color={colors.muted}>{`الحالي: ليفل ${c.player?.level ?? '—'}${c.player ? ` • ${c.player.gameName}` : ''}. تأكد من الصورة اللي بعتها بالمحادثة.`}</Label>
              <View style={styles.row}>
                <View style={{ flex: 0.7 }}><Field placeholder="الليفل" keyboardType="number-pad" value={level} onChangeText={setLevel} /></View>
                <View style={{ flex: 1.4 }}><Field placeholder="الاسم (اختياري)" value={name} onChangeText={setName} /></View>
              </View>
              <Field placeholder="السبب (يُسجَّل)" value={why} onChangeText={setWhy} />
              <Act label={busy ? '...' : 'احفظ الليفل'} tone="ok" onPress={busy || !c.player ? undefined : () => run(() => adminSetPlayerLevel(u.id, Number(level), name.trim() || null, why.trim() || 'تعديل من الدعم بعد إثبات'), 'تم تعديل الليفل.')} />
            </View>
          )}
          {tool === 'pid' && (
            <View style={styles.tool}>
              <Field placeholder="معرّف اللاعب الجديد (أرقام فقط)" keyboardType="number-pad" value={pid} onChangeText={setPid} />
              <Field placeholder="السبب (5 أحرف أو أكثر)" value={why} onChangeText={setWhy} />
              <Act label={busy ? '...' : 'احفظ المعرّف'} tone="ok" onPress={busy ? undefined : () => run(() => adminSetPlayerId(u.id, pid.trim(), why.trim()), 'تم تغيير المعرّف.')} />
            </View>
          )}
          {tool === 'verify' && (
            <View style={styles.tool}>
              <Label size={12} color={colors.muted}>يُطلب منه رفع الهوية والفيديو من جديد.</Label>
              <Field placeholder="السبب يصله (5 أحرف أو أكثر)" value={why} onChangeText={setWhy} />
              <Act label={busy ? '...' : 'أعد فتح التوثيق'} tone="no" onPress={busy ? undefined : () => run(() => adminReopenVerification(u.id, why.trim()), 'طُلب منه التوثيق من جديد.')} />
            </View>
          )}
          {msg && <Label size={13} color={msg.ok ? colors.success : colors.danger} align="center">{msg.text}</Label>}

          {c.reports.length > 0 && (
            <View style={{ gap: 4 }}>
              <Label size={12} weight="heavy" color={colors.muted}>البلاغات</Label>
              {c.reports.map((r) => (
                <Label key={r.id} size={12} color={colors.textSoft}>
                  {`${r.code} • ${r.against ? 'على متجره' : 'قدّمه هو'} • ${reportReasonNames[r.reason as ReportReason] ?? r.reason} • ${reportStatus[r.status] ?? r.status} • ${r.when}`}
                </Label>
              ))}
            </View>
          )}
          {c.orders.length > 0 && (
            <View style={{ gap: 4 }}>
              <Label size={12} weight="heavy" color={colors.muted}>آخر الطلبات</Label>
              {c.orders.map((o) => (
                <Pressable key={o.number} accessibilityRole="link" style={styles.row}
                  onPress={() => router.push(o.status === 'disputed' ? `/admin-dispute/${o.number}` : `/order/${o.number}`)}>
                  <Label size={12} color={colors.primaryBright} style={{ flex: 1 }}>{`${o.number} • ${o.seller ? 'باع' : 'اشترى'} • ${orderStatus[o.status] ?? o.status} • ${o.when}`}</Label>
                  <Num size={12} color={colors.gold}>{usd(o.total)}</Num>
                </Pressable>
              ))}
            </View>
          )}
        </>
      )}
      <ConfirmDialog visible={!!confirm} danger={confirm?.danger} title={confirm?.title ?? ''} message={confirm?.message}
        confirmLabel={confirm?.label ?? 'تأكيد'} onCancel={() => setConfirm(null)}
        onConfirm={() => { const k = confirm!; setConfirm(null); run(k.run); }} />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  facts: { gap: 4 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  tool: { gap: space(2), padding: space(3), borderRadius: radius.md, backgroundColor: colors.surface },
  linked: { gap: 2, padding: space(3), borderRadius: radius.md, backgroundColor: colors.goldSoft, borderWidth: 1, borderColor: colors.gold + '44' },
});
