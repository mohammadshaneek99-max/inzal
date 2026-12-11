import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import type { Application } from '../../data/api';
import { countryName, LOCAL_COUNTRY } from '../../data/countries';
import { storeKindName } from '../../data/filters';
import { colors, space } from '../../theme';
import { Field } from '../kit';
import { Card, Label, Pill } from '../ui';
import { Act, adminStyles } from './parts';

/** Opens only web links; anything else (a bare handle, a phone number) is shown as text. */
const asUrl = (s: string) => (/^https?:\/\//i.test(s) ? s : /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(s) ? `https://${s}` : null);

/** A pending store application with everything the admin needs before approving or refusing it. */
export function ApplicationCard({ a, onDecide }: { a: Application; onDecide: (approve: boolean, note: string | null) => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const international = a.country !== LOCAL_COUNTRY;
  return (
    <Card style={{ gap: space(2), borderColor: a.previousRejections > 0 ? colors.warn : undefined }}>
      <View style={adminStyles.top}>
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={16} weight="heavy">{a.name}</Label>
          <Label size={12} color={colors.muted}>{`inzal/${a.slug} • ${a.when}`}</Label>
        </View>
        <Pill tone={international ? 'gold' : 'primary'} icon="globe-outline">{`${countryName(a.country)}${international ? ' • دولي' : ''}`}</Pill>
      </View>

      <Label size={13} color={colors.textSoft}>
        {`صاحب الطلب: ${a.applicant}${a.applicantEmail ? ` • ${a.applicantEmail}` : ''} • حسابه ${a.applicantJoined}`}
      </Label>
      {a.previousRejections > 0 && (
        <Label size={12} weight="bold" color={colors.warn}>{`رُفض له ${a.previousRejections} طلب سابق`}</Label>
      )}

      <Label size={13} weight="bold" color={colors.textSoft}>يبيع</Label>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1) }}>
        {a.kinds.length === 0 ? <Label size={12} color={colors.muted}>لم يحدد</Label>
          : a.kinds.map((k) => <Pill key={k}>{storeKindName(k)}</Pill>)}
      </View>

      <Label size={13} weight="bold" color={colors.textSoft}>روابط التواصل والمبيعات</Label>
      {a.links.length === 0 && <Label size={12} color={colors.muted}>لم يضف روابط</Label>}
      {a.links.map((l) => {
        const url = asUrl(l);
        return url ? (
          <Pressable key={l} accessibilityRole="link" onPress={() => Linking.openURL(url)}>
            <Label size={13} weight="bold" color={colors.primaryBright} numberOfLines={1}>{l}</Label>
          </Pressable>
        ) : <Label key={l} size={13} numberOfLines={1}>{l}</Label>;
      })}
      {a.proofs.length > 0 && <Label size={12} color={colors.muted}>{`إثباتات مبيعات مرفوعة: ${a.proofs.length}`}</Label>}

      {!!a.note && (
        <>
          <Label size={13} weight="bold" color={colors.textSoft}>ملاحظته</Label>
          <Label size={13}>{a.note}</Label>
        </>
      )}

      {rejecting ? (
        <>
          <Field multiline placeholder="سبب الرفض (يصل إلى صاحب الطلب)" value={reason} onChangeText={setReason} />
          <View style={adminStyles.acts}>
            <Act label="تأكيد الرفض" tone="no" onPress={reason.trim().length >= 5 ? () => onDecide(false, reason.trim()) : undefined} />
            <Act label="تراجع" tone="plain" onPress={() => { setRejecting(false); setReason(''); }} />
          </View>
        </>
      ) : (
        <View style={adminStyles.acts}>
          <Act label="الموافقة وفتح المتجر" tone="ok" onPress={() => onDecide(true, null)} />
          <Act label="ارفض" tone="no" onPress={() => setRejecting(true)} />
        </View>
      )}
    </Card>
  );
}
