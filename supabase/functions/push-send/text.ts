// Lock-screen text for each notification kind. Deliberately generic: an order number at most,
// never amounts, references, codes or message content (anyone can read a lock screen).
// The full text stays inside the app (describeNotification in src/data/api.ts).
type P = Record<string, any>;
const MORE = 'افتح إنزال لعرض التفاصيل.';
type Text = { title: string; body: string; href: string | null };

/** The same notification in the language the phone shows the app in. */
export function describeIn(lang: string, kind: string, p: P): Text {
  const t = describe(kind, p);
  if (lang !== 'en') return t;
  const num = typeof p?.number === 'string' ? p.number : '';
  return { ...t, ...english(kind, p, num) };
}

const MORE_EN = 'Open Inzal to see the details.';
function english(kind: string, p: P, num: string): { title: string; body: string } {
  const orderBody = num ? `Order ${num}` : MORE_EN;
  switch (kind) {
    case 'order_new': return { title: 'New order on your store', body: orderBody };
    case 'order_update': return { title: num ? `Update on your order ${num}` : 'Update on your order', body: MORE_EN };
    case 'dispute_update': return { title: num ? `Update on dispute ${num}` : 'Update on the dispute', body: MORE_EN };
    case 'large_order': return { title: 'Large order to review', body: orderBody };
    case 'new_message': return { title: 'New message', body: MORE_EN };
    case 'topup_update': return { title: 'Update on your top-up', body: MORE_EN };
    case 'withdrawal_update': return { title: 'Update on your withdrawal', body: MORE_EN };
    case 'ticket_reply': case 'ticket_new': return { title: 'Update on your support ticket', body: MORE_EN };
    case 'topup_review': return { title: 'New top-up request to review', body: MORE_EN };
    case 'withdrawal_review': return { title: p?.new_destination ? 'New withdrawal request (new destination)' : 'New withdrawal request to review', body: MORE_EN };
    case 'verification_update': return { title: 'Update on your identity verification', body: MORE_EN };
    case 'report_update': return { title: 'Update on your report', body: MORE_EN };
    case 'saved_search_match': return { title: 'A new product matches your saved search', body: MORE_EN };
    case 'request_offer': return { title: 'New offer on your request', body: MORE_EN };
    case 'deal_proposed': return { title: 'New deal offer', body: MORE_EN };
    case 'deal_completed': return { title: 'Deal completed', body: MORE_EN };
    case 'ownership_review': return { title: 'Ownership proof to review', body: MORE_EN };
    case 'player_id_conflict': return { title: 'Warning: duplicate player ID across two stores', body: MORE_EN };
    case 'ownership_update': return { title: 'Update on your ownership verification', body: MORE_EN };
    case 'listing_moderated': return { title: 'Update on one of your products', body: MORE_EN };
    case 'application_update': return { title: 'Update on your store request', body: MORE_EN };
    case 'store_status': return { title: 'Update on your store', body: MORE_EN };
    case 'new_review': return { title: 'New review on your store', body: MORE_EN };
    case 'application_review': return { title: 'New store request to review', body: MORE_EN };
    case 'verification_review': return { title: 'New identity verification to review', body: MORE_EN };
    case 'report_review': return { title: 'New report to review', body: MORE_EN };
    default: return { title: 'Inzal', body: 'You have a new notification.' };
  }
}

export function describe(kind: string, p: P): Text {
  const num = typeof p?.number === 'string' ? p.number : '';
  const order = num ? `/order/${num}` : null;
  switch (kind) {
    case 'order_new': return { title: 'طلب جديد على متجرك', body: num ? `الطلب ${num}` : MORE, href: order };
    case 'order_update': return { title: num ? `تحديث على طلبك ${num}` : 'تحديث على طلبك', body: MORE, href: order };
    case 'dispute_update': return { title: num ? `تحديث على النزاع ${num}` : 'تحديث على النزاع', body: MORE, href: order };
    case 'large_order': return { title: 'طلب كبير للمراجعة', body: num ? `الطلب ${num}` : MORE, href: order };
    case 'new_message': return { title: 'رسالة جديدة', body: MORE, href: p?.conversation_id ? `/chat/${p.conversation_id}` : null };
    case 'topup_update': return { title: 'تحديث على طلب الشحن', body: MORE, href: '/transactions' };
    case 'withdrawal_update': return { title: 'تحديث على طلب السحب', body: MORE, href: '/transactions' };
    case 'ticket_reply': case 'ticket_new':
      return { title: 'تحديث على تذكرة الدعم', body: MORE, href: p?.ticket_id ? `/support/${p.ticket_id}` : '/support' };
    case 'topup_review': return { title: 'طلب شحن جديد للمراجعة', body: MORE, href: '/admin' };
    case 'withdrawal_review': return { title: p?.new_destination ? 'طلب سحب جديد (وجهة سحب جديدة)' : 'طلب سحب جديد للمراجعة', body: MORE, href: '/admin' };
    case 'verification_update': return { title: 'تحديث على توثيق هويتك', body: MORE, href: '/verify' };
    case 'report_update': return { title: 'تحديث على بلاغك', body: MORE, href: '/notifications' };
    case 'saved_search_match': return { title: 'منتج جديد يطابق بحثك المحفوظ', body: MORE, href: p?.listing_id ? `/listing/${p.listing_id}` : '/notifications' };
    case 'request_offer': return { title: 'عرض جديد على طلبك', body: MORE, href: '/notifications' };
    case 'deal_proposed': return { title: 'عرض صفقة جديد', body: MORE, href: p?.conversation_id ? `/chat/${p.conversation_id}` : '/notifications' };
    case 'deal_completed': return { title: 'اكتملت الصفقة', body: MORE, href: '/notifications' };
    case 'ownership_review': return { title: 'إثبات ملكية للمراجعة', body: MORE, href: '/admin' };
    case 'player_id_conflict': return { title: 'تنبيه: معرّف لاعب مكرر بين متجرين', body: MORE, href: '/admin' };
    case 'ownership_update': return { title: 'تحديث على توثيق الملكية', body: MORE, href: p?.listing_id ? `/seller/ownership/${p.listing_id}` : null };
    case 'listing_moderated': return { title: 'تحديث على أحد منتجاتك', body: MORE, href: p?.listing_id ? `/listing/${p.listing_id}` : null };
    case 'application_update': return { title: 'تحديث على طلب فتح المتجر', body: MORE, href: '/seller' };
    case 'store_status': return { title: 'تحديث على متجرك', body: MORE, href: '/seller' };
    case 'new_review': return { title: 'تقييم جديد على متجرك', body: MORE, href: '/seller' };
    case 'application_review': return { title: 'طلب فتح متجر جديد للمراجعة', body: MORE, href: '/admin' };
    case 'verification_review': return { title: 'طلب توثيق هوية جديد للمراجعة', body: MORE, href: '/admin' };
    case 'report_review': return { title: 'بلاغ جديد للمراجعة', body: MORE, href: '/admin' };
    default: return { title: 'إنزال', body: 'لديك إشعار جديد.', href: '/notifications' };
  }
}
