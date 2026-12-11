import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../theme';
import { Button, Card, Label, Num, usd } from '../ui';

export type AdminAct = (fn: () => Promise<void>) => Promise<void>;

/**
 * A compact action button for admin rows, in the same language as the app's Button:
 * green to approve, soft red to refuse or remove, quiet surface for everything else.
 */
export function Act({ label, tone, onPress }: { label: string; tone: 'ok' | 'no' | 'plain'; onPress?: () => void }) {
  return (
    <Button label={label} size="sm" variant={tone === 'ok' ? 'success' : tone === 'no' ? 'danger' : 'secondary'} onPress={onPress}
      style={adminStyles.act} />
  );
}

/** A queue item: title, one line of detail, an optional amount, and its actions underneath. */
export function Row({ title, sub, amount, children }: { title: string; sub: string; amount?: number; children?: ReactNode }) {
  return (
    <Card style={{ gap: space(3) }}>
      <View style={adminStyles.top}>
        <View style={{ flex: 1, gap: 2 }}>
          <Label size={15} weight="heavy">{title}</Label>
          <Label size={12} color={colors.muted}>{sub}</Label>
        </View>
        {amount != null && <Num size={18} color={colors.gold}>{usd(amount)}</Num>}
      </View>
      {children && <View style={adminStyles.acts}>{children}</View>}
    </Card>
  );
}

export const adminStyles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  act: { flexGrow: 1, minWidth: 96 },
  thumb: { width: 64, height: 64, borderRadius: radius.md },
  proof: { width: '100%', height: 320, borderRadius: radius.sm, backgroundColor: colors.bg },
});
