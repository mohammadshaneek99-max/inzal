// The database raises errors with stable hint codes; this maps them to Arabic for the user.
const messages: Record<string, string> = {
  auth_required: 'سجّل دخولك أول.',
  account_banned: 'حسابك موقوف. تواصل مع الدعم.',
  admin_only: 'هاي الصفحة للإدارة بس.',
  insufficient_balance: 'رصيدك ما بكفي. اشحن محفظتك وارجع.',
  listing_unavailable: 'المنتج مش متوفر هسه.',
  store_unavailable: 'المتجر مش متاح هسه.',
  own_store: 'ما بتقدر تشتري من متجرك.',
  out_of_stock: 'الكمية المطلوبة مش متوفرة.',
  player_id_required: 'اكتب الـ ID تبعك بببجي (أرقام بس).',
  popularity_must_be_open: 'لازم تكون الشعبية مفتوحة عندك قبل الطلب.',
  invalid_schedule: 'وقت الجدولة مش صحيح.',
  order_state: 'ما بتقدر تعمل هالخطوة على الطلب هسه.',
  order_not_found: 'الطلب مش موجود.',
  proof_required: 'ارفع إثبات التسليم أول.',
  dispute_closed: 'انتهت مدة فتح النزاع على هالطلب.',
  duplicate_request: 'الطلب قيد التنفيذ، استنى ثانية.',
  protected_field: 'هالمعلومة بتتعدّل من الإدارة بس.',
  ledger_immutable: 'سجل القيود ما بينعدّل.',
  invalid_destination: 'اكتب الاسم المستعار أو رقم المحفظة بشكل صحيح.',
  topup_below_minimum: 'المبلغ أقل من الحد الأدنى للشحن بهالطريقة.',
  invalid_rate: 'سعر الصرف مش صحيح.',
  checklist_required: 'أشّر على كل بنود الفحص قبل تأكيد الاستلام.',
  reason_required: 'اشرح المشكلة بـ 10 أحرف على الأقل.',
  invalid_decision: 'القرار مش صحيح.',
  below_minimum: 'المبلغ أقل من الحد الأدنى للسحب بهالطريقة.',
  no_destination: 'حط عنوان السحب أول.',
  destination_cooldown: 'عنوان السحب الجديد بيتفعّل بعد 48 ساعة لحمايتك.',
  withdrawal_pending: 'عندك طلب سحب لسا ما انتهى.',
  open_disputes: 'في نزاع مفتوح على متجرك. لازم ينحل قبل السحب.',
  purchase_required: 'لازم تشتري إشي قبل ما تسحب.',
  method_mismatch: 'السحب بيكون بنفس الطريقة اللي شحنت فيها.',
  invalid_address: 'عنوان USDT (TRC20) مش صحيح.',
  agent_unavailable: 'الوكيل مش متاح هسه.',
  method_unavailable: 'الوكيل ما بيستقبل بهالطريقة.',
  transfer_ref_required: 'اكتب رقم التحويل.',
  transfer_ref_used: 'رقم التحويل هاد مستعمل قبل.',
  too_many_pending: 'عندك 3 طلبات شحن لسا ما تأكدت.',
  not_pending: 'الطلب انعالج قبل.',
  tx_ref_required: 'اكتب رقم عملية التحويل.',
  not_reviewable: 'ما بتقدر تقيّم هالطلب.',
  already_reviewed: 'قيّمت هالطلب قبل.',
  max_listing_price: 'السعر أعلى من الحد المسموح لمستوى متجرك.',
  max_active_listings: 'وصلت الحد الأعلى للمنتجات المنشورة.',
  account_specs_required: 'عبّي مواصفات الحساب قبل النشر.',
  name_too_similar: 'اسم المتجر قريب كثير من متجر موجود.',
  slug_taken: 'الرابط مستعمل، جرّب غيره.',
};

export function errorText(e: unknown): string {
  const err = e as { hint?: string; message?: string } | null;
  if (err?.hint && messages[err.hint]) return messages[err.hint];
  if (err?.message?.includes('Invalid login credentials')) return 'البريد أو كلمة السر غلط.';
  if (err?.message?.includes('Email not confirmed')) return 'افتح بريدك وأكّد الحساب أول.';
  if (err?.message?.includes('User already registered')) return 'في حساب بهالبريد. سجّل دخول.';
  if (err?.message?.includes('Password should be')) return 'كلمة السر لازم تكون 8 أحرف على الأقل.';
  return 'صار خطأ. جرّب كمان مرة.';
}
