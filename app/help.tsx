import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Label, Screen, ScreenHeader } from '../src/components/ui';
import { colors, space } from '../src/theme';

const faq: { q: string; a: string }[] = [
  { q: 'شو يعني «الوسيط المضمون»؟', a: 'لما تشتري، المبلغ بينحجز عند إنزال مش عند البائع. البائع بيسلّم، وانت بتفحص، وبس لما تأكد الاستلام (أو تخلص فترة الفحص) المبلغ بيوصل للبائع.' },
  { q: 'كم مدة فترة الفحص؟', a: 'حسب القسم: الحسابات 72 ساعة، الشدات والشعبية ساعة، رفع الكونكر 7 أيام، وأغلب الأقسام 24 ساعة. العداد بيبيّن بشاشة الطلب.' },
  { q: 'شو لازم أفحص قبل ما أأكد الاستلام؟', a: 'بالحسابات: إنه المواصفات مطابقة، وغيّرت كلمة السر، وفكّيت ارتباطات البائع وربطت حسابك. التطبيق ما بيسمحلك تأكد قبل ما تأشّر على هالبنود.' },
  { q: 'إذا صار في مشكلة؟', a: 'افتح نزاع من شاشة الطلب قبل ما تخلص فترة الفحص. المبلغ بيتجمّد فوراً، و«دعم إنزال» بينضم لمحادثة الطلب وبيحكم بعد ما يسمع الطرفين.' },
  { q: 'ليش رقم الهاتف والروابط بتختفي بالمحادثة؟', a: 'قبل الدفع ما بنسمح بتبادل وسائل تواصل، عشان ما حدا يسحبك تدفع برّا التطبيق وتخسر الحماية. بعد ما يندفع الطلب بتقدروا تتبادلوا اللي بيحتاجه التسليم.' },
  { q: 'هل بقدر أدفع للبائع مباشرة؟', a: 'لا. أي دفع برّا إنزال ما عليه حماية ولا بنقدر نرجعلك فلوسك. ادفع دايماً من محفظتك بالتطبيق.' },
  { q: 'كيف بشحن وبسحب؟', a: 'من المحفظة: كليك (من أي بنك أو زين كاش أو أورنج موني، بعد مراجعة الإدارة) أو USDT (تأكيد تلقائي). الرسوم والحد الأدنى مكتوبين قبل ما تأكد، وبتتابع حالة كل طلب بسجل المعاملات.' },
  { q: 'ليش لازم أستنى 48 ساعة لما أغيّر وجهة السحب؟', a: 'حماية لحسابك: لو حدا سرق حسابك وغيّر الوجهة، عندك وقت تكتشف وتتواصل معنا قبل ما يقدر يسحب.' },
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
        <Label size={14} color={colors.textSoft} style={{ flex: 1 }}>ما لقيت جوابك؟ افتح تذكرة وفريق الدعم بيرد عليك.</Label>
      </Card>
      <Button label="تذاكر الدعم" icon="chatbubbles-outline" style={{ marginTop: space(3) }} onPress={() => router.push('/support')} />
    </Screen>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: space(3) } });
