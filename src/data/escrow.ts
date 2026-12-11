// The escrow ("الوسيط المضمون") flow as the buyer sees it, and the inspection checklist.
// Checklist keys must match private.required_checklist in the database
// (supabase/migrations/20261210174529_phase3_escrow_flow.sql): the server refuses to confirm
// an order unless every required key is sent.
import type { OrderStatus } from './mock';

export type ChecklistItem = { key: string; label: string; hint: string };

const accountItems: ChecklistItem[] = [
  { key: 'specs_match', label: 'المواصفات مطابقة للإعلان', hint: 'الرتبة، المستوى، البدلات والأسلحة زي ما هي مكتوبة.' },
  { key: 'player_id_match', label: 'الـ Player ID مطابق', hint: 'نفس الرقم اللي ظاهرلك بشاشة الطلب، يعني نفس الحساب المعروض.' },
  { key: 'founding_link', label: 'استلمت طريقة التأسيس (أول ربط)', hint: 'الإيميل أو الحساب اللي انعمل فيه الحساب أول مرة صار إلك. هاد أهم بند ضد الاسترجاع.' },
  { key: 'social_unbound', label: 'فكّيت ربط فيسبوك وتويتر وجوجل تبع البائع', hint: 'من إعدادات الحساب داخل اللعبة ← الربط.' },
  { key: 'seller_email_removed', label: 'شلت إيميل البائع', hint: 'ما ضل أي إيميل للبائع مربوط بالحساب.' },
  { key: 'email_phone_changed', label: 'ربطت إيميلي ورقم جوالي', hint: 'الإيميل والجوال الجداد إلك أنت.' },
  { key: 'no_old_links', label: 'تأكدت ما في أي ربط قديم', hint: 'ولا Game Center ولا VK ولا أي ربط ثاني من البائع.' },
  { key: 'password_changed', label: 'غيّرت كلمة السر', hint: 'كلمة سر جديدة ما حدا بيعرفها غيرك.' },
];
const serviceItems: ChecklistItem[] = [
  { key: 'service_done', label: 'الخدمة انعملت كاملة', hint: 'وصلت الرتبة أو النتيجة المتفق عليها.' },
  { key: 'account_secured', label: 'غيّرت كلمة السر بعد الخدمة', hint: 'البائع ما عاد يقدر يدخل حسابك.' },
];
const defaultItems: ChecklistItem[] = [
  { key: 'received', label: 'استلمت الطلب بحسابي', hint: 'تأكدت داخل اللعبة إنه وصل.' },
  { key: 'matches_description', label: 'الكمية والنوع مطابقين', hint: 'نفس اللي اشتريته بالضبط.' },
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
      ? (p.isBuyer ? 'البائع قبل وبيجهّز الطلب' : 'جهّز الطلب وسلّمه')
      : accepted ? 'المبلغ كان محجوز عند إنزال' : null;

  const held: Stage = {
    key: 'held', title: 'محجوز بالوسيط', sub: heldSub,
    state: status === 'paid' || status === 'accepted' ? 'current' : status === 'cancelled' ? 'problem' : 'done',
  };
  const delivered: Stage = {
    key: 'delivered', title: `تم التسليم (${inspection})`,
    sub: status === 'delivered' ? (p.isBuyer ? 'افحص الطلب وأكّد الاستلام' : 'بانتظار فحص المشتري') : null,
    state: status === 'delivered' ? 'current'
      : status === 'completed' || status === 'refunded' || status === 'disputed' ? 'done' : 'todo',
  };
  const final: Stage = status === 'disputed'
    ? { key: 'final', title: 'نزاع', sub: 'المبلغ مجمّد و«دعم إنزال» بيراجع', state: 'problem' }
    : status === 'refunded'
      ? { key: 'final', title: 'انرجع المبلغ', sub: 'انحل النزاع لصالح المشتري', state: 'problem' }
      : status === 'cancelled'
        ? { key: 'final', title: 'انلغى الطلب', sub: 'المبلغ رجع للمحفظة', state: 'problem' }
        : { key: 'final', title: 'مكتمل', sub: status === 'completed' ? 'المبلغ انحوّل للبائع' : null, state: status === 'completed' ? 'done' : 'todo' };

  // A cancelled order never reached delivery.
  if (status === 'cancelled') delivered.state = 'todo';
  return [held, delivered, final];
}
