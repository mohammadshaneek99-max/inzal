import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Label, Screen, ScreenHeader } from '../src/components/ui';
import { colors, space } from '../src/theme';

const faq: { q: string; a: string }[] = [
  { q: 'ما «الوسيط المضمون»؟', a: 'عند الشراء يُحجز المبلغ لدى إنزال لا لدى البائع. يسلّم البائع، وتفحص أنت، ولا يصل المبلغ إلى البائع إلا بعد تأكيدك الاستلام (أو انتهاء فترة الفحص).' },
  { q: 'ما مدة فترة الفحص؟', a: 'بحسب القسم: الحسابات 72 ساعة، الشدات والشعبية ساعة، رفع الكونكر 7 أيام، ومعظم الأقسام 24 ساعة. يظهر العدّاد في شاشة الطلب.' },
  { q: 'ما الذي يجب أن أفحصه قبل تأكيد الاستلام؟', a: 'في الحسابات: أن المواصفات مطابقة، وأنك غيّرت كلمة المرور، وفككت ارتباطات البائع وربطت حسابك. لا يسمح التطبيق بالتأكيد قبل التأشير على هذه البنود.' },
  { q: 'ماذا لو حدثت مشكلة؟', a: 'افتح نزاعاً من شاشة الطلب قبل انتهاء فترة الفحص. يُجمَّد المبلغ فوراً، وينضم «دعم إنزال» إلى محادثة الطلب ويصدر قراره بعد سماع الطرفين.' },
  { q: 'لماذا تُحجب أرقام الهواتف والروابط في المحادثة؟', a: 'لا نسمح بتبادل وسائل التواصل قبل الدفع، حتى لا يستدرجك أحد للدفع خارج التطبيق فتفقد الحماية. بعد دفع الطلب يمكنكما تبادل ما يلزم للتسليم.' },
  { q: 'هل يمكنني الدفع للبائع مباشرة؟', a: 'لا. أي دفع خارج إنزال غير مشمول بالحماية ولا يمكننا استرداده. ادفع دائماً من محفظتك داخل التطبيق.' },
  { q: 'كيف أشحن وأسحب؟', a: 'من المحفظة: كليك (من أي بنك أو زين كاش أو أورنج موني، بعد مراجعة الإدارة) أو USDT (تأكيد تلقائي). الرسوم والحد الأدنى معروضان قبل التأكيد، وتتابع حالة كل طلب في سجل المعاملات.' },
  { q: 'لماذا أنتظر 48 ساعة عند تغيير وجهة السحب؟', a: 'حمايةً لحسابك: لو سُرق حسابك وغُيّرت الوجهة، يكون لديك وقت لاكتشاف ذلك والتواصل معنا قبل أن يتمكن السارق من السحب.' },
];

export default function HelpScreen() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <Screen>
      <ScreenHeader title="مركز المساعدة" />
      <View style={{ gap: space(2) }}>
        {faq.map((f, i) => (
          <Pressable key={f.q} accessibilityRole="button" accessibilityState={{ expanded: open === i }} onPress={() => setOpen(open === i ? null : i)}>
            <Card style={{ gap: space(2) }}>
              <View style={styles.row}>
                <Label size={15} weight="bold" style={{ flex: 1 }}>{f.q}</Label>
                <Ionicons name={open === i ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
              </View>
              {open === i && <Label size={14} color={colors.textSoft}>{f.a}</Label>}
            </Card>
          </Pressable>
        ))}
      </View>
      <Card style={[styles.row, { marginTop: space(5) }]}>
        <Ionicons name="help-buoy" size={26} color={colors.gold} />
        <Label size={14} color={colors.textSoft} style={{ flex: 1 }}>لم تجد إجابتك؟ افتح تذكرة وسيرد عليك فريق الدعم.</Label>
      </Card>
      <Button label="تذاكر الدعم" icon="chatbubbles-outline" style={{ marginTop: space(3) }} onPress={() => router.push('/support')} />
    </Screen>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: space(3) } });
