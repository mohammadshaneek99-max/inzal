import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { adminSetSiteConfig, defaultChatReminders, fetchChatReminders } from '../../lib/siteConfig';
import { useQuery } from '../../lib/useQuery';
import { colors, space } from '../../theme';
import { Field } from '../kit';
import { Button, Card, Label } from '../ui';
import { type AdminAct } from './parts';

/** How often each side may send a reminder from an order chat (whole hours, 1 to 72). */
export function ChatRemindersAdmin({ act }: { act: AdminAct }) {
  const { data: saved, reload } = useQuery(fetchChatReminders, defaultChatReminders);
  const [buyer, setBuyer] = useState(String(saved.buyer_hours));
  const [seller, setSeller] = useState(String(saved.seller_hours));
  useEffect(() => { setBuyer(String(saved.buyer_hours)); setSeller(String(saved.seller_hours)); }, [saved]);
  const b = Number(buyer); const s = Number(seller);
  const ok = Number.isInteger(b) && Number.isInteger(s) && b >= 1 && b <= 72 && s >= 1 && s <= 72;
  const dirty = b !== saved.buyer_hours || s !== saved.seller_hours;
  return (
    <Card style={{ gap: space(3) }}>
      <Label size={15} weight="heavy">مواعيد التذكير في محادثات الطلبات</Label>
      <Label size={13} color={colors.textSoft}>
        زر «ذكّر البائع» يظهر للمشتري وهو ينتظر التسليم، وزر «ذكّر المشتري» يظهر للبائع بعد التسليم. حدّد كل كم ساعة يُسمح بتذكير واحد (من 1 إلى 72).
      </Label>
      <View style={{ flexDirection: 'row', gap: space(3) }}>
        <View style={{ flex: 1 }}><Field label="المشتري يذكّر البائع كل (ساعة)" value={buyer} onChangeText={setBuyer} keyboardType="number-pad" maxLength={2} /></View>
        <View style={{ flex: 1 }}><Field label="البائع يذكّر المشتري كل (ساعة)" value={seller} onChangeText={setSeller} keyboardType="number-pad" maxLength={2} /></View>
      </View>
      {!ok && <Label size={12} color={colors.danger}>أدخل عدد ساعات صحيحاً بين 1 و72.</Label>}
      <Button label="حفظ" size="md" onPress={ok && dirty ? () => act(async () => {
        await adminSetSiteConfig('chat_reminders', { buyer_hours: b, seller_hours: s }); await reload();
      }) : undefined} />
    </Card>
  );
}
