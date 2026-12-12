// Lock-screen text for each notification kind. Deliberately generic: an order number at most,
// never amounts, references, codes or message content (anyone can read a lock screen).
// The full text stays inside the app (describeNotification in src/data/api.ts).
type P = Record<string, any>;
const MORE = 'افتح إنزال لعرض التفاصيل.';
export function describe(kind: string, p: P): { title: string; body: string; href: string | null } {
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
