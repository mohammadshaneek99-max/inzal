import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { cryptoAllowed } from '../src/lib/rtl';
import { Button, Card, Label, Screen, ScreenHeader } from '../src/components/ui';
import { colors, space } from '../src/theme';
import { STORE_EDITION } from '../src/lib/edition';

const faq: { q: string; a: string }[] = [
  { q: 'ما «الوسيط المضمون»؟', a: 'عند الشراء يُحجز المبلغ لدى إنزال لا لدى البائع. يسلّم البائع، وتفحص أنت، ولا يصل المبلغ إلى البائع إلا بعد تأكيدك الاستلام (أو انتهاء فترة الفحص).' },
  { q: 'ما مدة فترة الفحص؟', a: 'بحسب القسم: الحسابات 72 ساعة، والشدات والشعبية والمترو 3 ساعات، ورفع الكونكر 7 أيام، ومعظم الأقسام 24 ساعة. يظهر العدّاد في شاشة الطلب.' },
  { q: 'ما الذي يجب أن أفحصه قبل تأكيد الاستلام؟', a: 'في الحسابات: أن المواصفات مطابقة، وأنك غيّرت كلمة المرور، وفككت ارتباطات البائع وربطت حسابك. لا يسمح التطبيق بالتأكيد قبل التأشير على هذه البنود.' },
  { q: 'ماذا لو حدثت مشكلة؟', a: 'افتح نزاعاً من شاشة الطلب قبل انتهاء فترة الفحص. يُجمَّد المبلغ فوراً، وينضم «دعم إنزال» إلى محادثة الطلب ويصدر قراره بعد سماع الطرفين.' },
  { q: 'لماذا تُحجب أرقام الهواتف والروابط في المحادثة؟', a: 'حتى لا يستدرجك أحد للدفع خارج التطبيق فتفقد الحماية. أثناء طلب مدفوع يمكنكما تبادل ما يلزم للتسليم، مثل بريد الحساب وكلمة مروره، وتبقى أرقام الهواتف والروابط محجوبة.' },
  { q: 'هل يمكنني الدفع للبائع مباشرة؟', a: 'لا. أي دفع خارج إنزال غير مشمول بالحماية ولا يمكننا استرداده. ادفع دائماً من محفظتك داخل التطبيق.' },
  { q: 'كيف أشحن وأسحب؟', a: cryptoAllowed ? 'من المحفظة: كليك (من أي بنك أو زين كاش أو أورنج موني) أو USDT، وكلاهما يُضاف بعد مراجعة الإدارة. الرسوم والحد الأدنى معروضان قبل التأكيد، وتتابع حالة كل طلب في سجل المعاملات.'
    : 'من المحفظة عبر كليك (من أي بنك أو زين كاش أو أورنج موني)، ويُضاف بعد مراجعة الإدارة. الرسوم والحد الأدنى معروضان قبل التأكيد، وتتابع حالة كل طلب في سجل المعاملات.' },
  { q: 'ماذا يحدث إذا غيّرت وجهة السحب؟', a: 'تُراجَع طلبات السحب يدوياً. وإذا كانت الوجهة جديدة يتحقق فريق الدعم من أنها لصاحب الحساب قبل التحويل، حمايةً لك إن سُرق حسابك.' },
];

/** The App Store edition has no buying, wallet or orders, so it has its own questions. */
const iosFaq: { q: string; a: string }[] = [
  { q: 'ما هو إنزال؟', a: 'دليل لمتاجر مظاهر ألعاب المعركة الملكية في العالم العربي: تتصفح مجموعات المتاجر الموثّقة، وتقرأ مواصفات كل غرض، وتحفظ ما يعجبك، وتراسل المتجر.' },
  { q: 'هل يمكنني الشراء من التطبيق؟', a: 'لا. نسخة الآيفون للتصفح والتواصل فقط، ولا تتضمن أي شراء أو دفع أو محفظة.' },
  { q: 'كيف أتواصل مع متجر؟', a: 'افتح صفحة الغرض أو المتجر واضغط «تواصل مع المتجر» أو «مراسلة».' },
  { q: 'لماذا تُحجب أرقام الهواتف والروابط في المحادثة؟', a: 'لحمايتك من الاحتيال ومن محاولات استدراجك خارج التطبيق.' },
  { q: 'كيف أبلّغ عن محتوى أو أحظر شخصاً؟', a: 'في أسفل صفحة الإعلان أو المتجر زر «الإبلاغ»، ومن معلومات المحادثة يمكنك الإبلاغ أو الحظر. يراجع فريق الدعم كل بلاغ.' },
  { q: 'كيف أحذف حسابي؟', a: 'من «المزيد» ثم «الأمان» ثم «حذف الحساب».' },
];

export default function HelpScreen() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <Screen>
      <ScreenHeader title="مركز المساعدة" />
      <View style={{ gap: space(2) }}>
        {(STORE_EDITION ? iosFaq : faq).map((f, i) => (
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
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space(5), marginTop: space(5) }}>
        <Pressable accessibilityRole="link" onPress={() => router.push('/legal/terms')}><Label size={13} weight="bold" color={colors.primaryBright}>الشروط والأحكام</Label></Pressable>
        <Pressable accessibilityRole="link" onPress={() => router.push('/legal/privacy')}><Label size={13} weight="bold" color={colors.primaryBright}>سياسة الخصوصية</Label></Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: space(3) } });
