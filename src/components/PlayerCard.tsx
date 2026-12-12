import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { fetchMyPlayerIdentity, fetchStorePlayerIdentity, updateGameName, updatePlayerLevel, type PlayerIdentity } from '../data/api';
import { errorText } from '../lib/errors';
import { isLive } from '../lib/supabase';
import { useQuery } from '../lib/useQuery';
import { colors, radius, space } from '../theme';
import { Field } from './kit';
import { Button, Card, Label, Num, Tap } from './ui';
import { daysAr } from '../lib/arabic';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'numeric', year: 'numeric' });

/**
 * The PUBG identity as buyers see it on a store or a product: the in-game name, the level, and every
 * name the player used before. The Player ID is never shown here (it would let people deal outside
 * the app); each side sees the other's ID only inside a paid order.
 */
export function SellerPlayerCard({ storeId }: { storeId: string }) {
  const { data: p } = useQuery(() => fetchStorePlayerIdentity(storeId), null as PlayerIdentity | null, [storeId]);
  if (!p) return null;
  return (
    <Card style={{ gap: space(3) }}>
      <View style={styles.row}>
        <Ionicons name="game-controller" size={18} color={colors.primary} />
        <Label size={15} weight="heavy">هوية البائع في اللعبة</Label>
      </View>
      <IdentityRows p={p} showId={false} />
      <Label size={12} color={colors.muted}>حمايةً للطرفين، لا يظهر معرّف (ID) أي مستخدم لغيره.</Label>
    </Card>
  );
}

function IdentityRows({ p, showId = true }: { p: PlayerIdentity; showId?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <View style={{ gap: space(2) }}>
      {showId && <View style={styles.line}>
        <Label size={13} color={colors.muted}>المعرّف (ID)</Label>
        <View style={{ flex: 1 }} />
        <Num size={15}>{p.playerId}</Num>
        <Ionicons name="lock-closed" size={13} color={colors.gold} />
        <Tap label="نسخ المعرّف" onPress={() => { Clipboard.setStringAsync(p.playerId).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
          style={styles.copy} scaleTo={0.85}>
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={14} color={copied ? colors.success : colors.icon} />
        </Tap>
      </View>}
      <View style={styles.line}>
        <Label size={13} color={colors.muted}>الاسم في اللعبة</Label>
        <View style={{ flex: 1 }} />
        <Label size={15} weight="bold">{p.gameName}</Label>
      </View>
      <View style={styles.line}>
        <Label size={13} color={colors.muted}>المستوى</Label>
        <View style={{ flex: 1 }} />
        <Num size={15} color={colors.gold}>{String(p.level)}</Num>
      </View>
      {p.names.length > 0 && (
        <View style={styles.history}>
          <Label size={12} weight="bold" color={colors.warn}>{`تغيير اسمه ${p.names.length === 1 ? 'مرة' : `${p.names.length} مرات`}، الأسماء القديمة:`}</Label>
          {p.names.map((n, i) => (
            <View key={i} style={styles.line}>
              <Label size={13}>{n.name}</Label>
              <View style={{ flex: 1 }} />
              <Label size={11} color={colors.muted}>{`حتى ${day(n.until)}`}</Label>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/** The signed-in player's own identity on the profile page: the ID is locked; name and level can be updated. */
export function MyPlayerCard() {
  const { data: p, reload } = useQuery(fetchMyPlayerIdentity, null as PlayerIdentity | null);
  const [editing, setEditing] = useState<'name' | 'level' | null>(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!p) return null;
  const canRename = !p.nextNameChange || new Date(p.nextNameChange).getTime() <= Date.now();
  const daysLeft = p.nextNameChange ? Math.max(0, Math.ceil((new Date(p.nextNameChange).getTime() - Date.now()) / 864e5)) : 0;

  const open = (k: 'name' | 'level') => { setEditing(k); setValue(k === 'name' ? p.gameName : String(p.level)); setMsg(null); };
  const save = async () => {
    if (!isLive) { setEditing(null); return; }
    setBusy(true); setMsg(null);
    try {
      if (editing === 'name') {
        await updateGameName(value.trim());
        setMsg({ ok: true, text: 'تغيّر الاسم. يبقى الاسم القديم ظاهراً للمشترين.' });
      } else {
        const r = await updatePlayerLevel(Number(value));
        setMsg(r === 'flagged'
          ? { ok: false, text: 'المستوى لا ينخفض. لم يُحفظ الرقم، وأُحيل إلى الدعم للمراجعة.' }
          : { ok: true, text: 'حُفظ المستوى.' });
      }
      setEditing(null);
      reload();
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: space(3) }}>
      <View style={styles.row}>
        <Ionicons name="game-controller" size={18} color={colors.primary} />
        <Label size={15} weight="heavy">حسابي في ببجي</Label>
      </View>
      <IdentityRows p={p} />
      {editing ? (
        <View style={{ gap: space(2) }}>
          <Field label={editing === 'name' ? 'الاسم الجديد في اللعبة' : 'المستوى الجديد'} value={value} autoFocus
            keyboardType={editing === 'level' ? 'number-pad' : 'default'}
            onChangeText={(t) => setValue(editing === 'level' ? t.replace(/\D/g, '').slice(0, 3) : t.slice(0, 32))} />
          {editing === 'name' && <Label size={12} color={colors.warn}>بعد التغيير لا يمكنك تغييره مجدداً إلا بعد 30 يوماً.</Label>}
          <View style={styles.row}>
            <Button label={busy ? '...' : 'احفظ'} onPress={busy || !value.trim() ? undefined : save} style={{ flex: 1 }} />
            <Button label="إلغاء" variant="outline" onPress={() => setEditing(null)} style={{ flex: 1 }} />
          </View>
        </View>
      ) : (
        <View style={styles.row}>
          <Button label={canRename ? 'تغيير الاسم' : `بعد ${daysAr(daysLeft)}`} variant="outline" icon="create-outline"
            onPress={canRename ? () => open('name') : undefined} style={{ flex: 1 }} />
          <Button label="تحديث المستوى" variant="outline" icon="trending-up" onPress={() => open('level')} style={{ flex: 1 }} />
        </View>
      )}
      {msg && <Label size={13} color={msg.ok ? colors.success : colors.danger} align="center">{msg.text}</Label>}
      <Label size={12} color={colors.muted}>المعرّف (ID) مقفل. لتغييره راسل الدعم.</Label>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  line: { flexDirection: 'row', alignItems: 'center', gap: space(2), minHeight: 28 },
  copy: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  history: { gap: space(1), padding: space(3), borderRadius: radius.md, backgroundColor: colors.warnSoft },
});
