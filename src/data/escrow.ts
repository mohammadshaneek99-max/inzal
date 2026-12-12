// The escrow ("الوسيط المضمون") flow as the buyer sees it, and the inspection checklist.
// Checklist keys must match private.required_checklist in the database
// (supabase/migrations/20261210174529_phase3_escrow_flow.sql): the server refuses to confirm
// an order unless every required key is sent.
import type { OrderStatus } from './mock';

export type ChecklistItem = { key: string; label: string; hint: string };

const accountItems: ChecklistItem[] = [
  { key: 'specs_match', label: 'المواصفات مطابقة للإعلان', hint: 'الرتبة والمستوى والبدلات والأسلحة مطابقة لما هو مكتوب.' },
  { key: 'player_id_match', label: 'معرّف اللاعب (ID) مطابق', hint: 'الرقم نفسه الظاهر لك في شاشة الطلب، أي الحساب المعروض نفسه.' },
  { key: 'founding_link', label: 'استلمت طريقة التأسيس (أول ربط)', hint: 'البريد أو الحساب الذي أُنشئ به الحساب أول مرة أصبح لك. هذا أهم بند ضد الاسترجاع.' },
  { key: 'social_unbound', label: 'فككت ربط فيسبوك وتويتر وجوجل الخاص بالبائع', hint: 'من إعدادات الحساب داخل اللعبة ← الربط.' },
  { key: 'seller_email_removed', label: 'أزلت بريد البائع', hint: 'لم يبقَ أي بريد للبائع مربوطاً بالحساب.' },
  { key: 'email_phone_changed', label: 'ربطت بريدي ورقم هاتفي', hint: 'البريد والهاتف الجديدان لك أنت.' },
  { key: 'no_old_links', label: 'تأكدت من عدم وجود أي ربط قديم', hint: 'ولا Game Center ولا VK ولا أي ربط آخر من البائع.' },
  { key: 'password_changed', label: 'غيّرت كلمة المرور', hint: 'كلمة مرور جديدة لا يعرفها أحد غيرك.' },
];
const serviceItems: ChecklistItem[] = [
  { key: 'service_done', label: 'نُفّذت الخدمة كاملة', hint: 'وصلت الرتبة أو النتيجة المتفق عليها.' },
  { key: 'account_secured', label: 'غيّرت كلمة المرور بعد الخدمة', hint: 'لم يعد البائع قادراً على دخول حسابك.' },
];
const defaultItems: ChecklistItem[] = [
  { key: 'received', label: 'استلمت الطلب في حسابي', hint: 'تأكدت داخل اللعبة من وصوله.' },
  { key: 'matches_description', label: 'الكمية والنوع مطابقان', hint: 'مطابق تماماً لما اشتريته.' },
];

export function checklistFor(deliveryMethod: string): ChecklistItem[] {
  if (deliveryMethod === 'account_handover') return accountItems;
  if (deliveryMethod === 'service_session') return serviceItems;
  return defaultItems;
}

/** Stepper stages: محجوز بالوسيط → تم التسليم (فحص) → مكتمل أو نزاع. */
export type StageKey = 'held' | 'delivered' | 'final';
export type StageState = 'done' | 'current' | 'todo' | 'problem';
export type Stage = { key: StageKey; title: string; sub: string | null; state: StageState };

export function stagesFor(p: {
  status: OrderStatus; accepted: boolean; inspectionHours: number | null; isBuyer: boolean;
}): Stage[] {
  const { status, accepted } = p;
  const inspection = p.inspectionHours ? `فترة فحص ${p.inspectionHours} ساعة` : 'فترة الفحص';

  const heldSub = status === 'paid'
    ? (p.isBuyer ? 'المبلغ محجوز، بانتظار قبول البائع' : 'بانتظار قبولك للطلب')
    : status === 'accepted'
      ? (p.isBuyer ? 'قبل البائع الطلب وهو يجهّزه' : 'جهّز الطلب وسلّمه')
      : accepted ? 'كان المبلغ محجوزاً لدى إنزال' : null;

  const held: Stage = {
    key: 'held', title: 'محجوز لدى الوسيط', sub: heldSub,
    state: status === 'paid' || status === 'accepted' ? 'current' : status === 'cancelled' ? 'problem' : 'done',
  };
  const delivered: Stage = {
    key: 'delivered', title: `تم التسليم (${inspection})`,
    sub: status === 'delivered' ? (p.isBuyer ? 'افحص الطلب وأكّد الاستلام' : 'بانتظار فحص المشتري') : null,
    state: status === 'delivered' ? 'current'
      : status === 'completed' || status === 'refunded' || status === 'disputed' ? 'done' : 'todo',
  };
  const final: Stage = status === 'disputed'
    ? { key: 'final', title: 'نزاع', sub: 'المبلغ مجمّد و«دعم إنزال» يراجع', state: 'problem' }
    : status === 'refunded'
      ? { key: 'final', title: 'أُعيد المبلغ', sub: 'حُسم النزاع لصالح المشتري', state: 'problem' }
      : status === 'cancelled'
        ? { key: 'final', title: 'أُلغي الطلب', sub: 'عاد المبلغ إلى المحفظة', state: 'problem' }
        : { key: 'final', title: 'مكتمل', sub: status === 'completed' ? 'حُوّل المبلغ إلى البائع' : null, state: status === 'completed' ? 'done' : 'todo' };

  // A cancelled order never reached delivery.
  if (status === 'cancelled') delivered.state = 'todo';
  return [held, delivered, final];
}
