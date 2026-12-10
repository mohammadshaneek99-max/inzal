// Arabic title/body/link for each notification kind. Mirrors describeNotification in the app
// (src/data/api.ts); keep both in step when a kind is added.
type P = Record<string, any>;
export function describe(kind: string, p: P): { title: string; body: string; href: string | null } {
  const order = p?.number ? `/order/${p.number}` : null;
  switch (kind) {
    case 'order_new': return { title: 'طلب جديد على متجرك', body: `الطلب ${p.number} بانتظار قبولك.`, href: order };
    case 'order_update': return {
      title: p.status === 'accepted' ? 'البائع قبل طلبك' : p.status === 'delivered' ? 'البائع سلّم طلبك' : p.status === 'completed' ? 'اكتمل الطلب' : 'تحديث على طلبك',
      body: p.status === 'delivered' ? `افحص الطلب ${p.number} وأكّد الاستلام.` : `الطلب ${p.number ?? ''}`, href: order };
    case 'dispute_update': return { title: p.status === 'opened' ? 'انفتح نزاع' : 'تحديث على النزاع', body: `الطلب ${p.number ?? ''}`, href: order };
    case 'new_message': return { title: 'رسالة جديدة', body: 'عندك رسالة جديدة بالمحادثات.', href: p?.conversation_id ? `/chat/${p.conversation_id}` : null };
    case 'topup_update': return { title: p.status === 'confirmed' ? 'انضاف الرصيد' : p.status === 'rejected' ? 'انرفض طلب الشحن' : 'طلب شحن', body: p.reference ?? '', href: '/transactions' };
    case 'withdrawal_update': return { title: p.status === 'paid' ? 'انحوّل السحب' : 'تحديث على السحب', body: p.reference ?? '', href: '/transactions' };
    case 'ticket_reply': return { title: 'ردّ الدعم على تذكرتك', body: p.number ?? '', href: p?.ticket_id ? `/support/${p.ticket_id}` : '/support' };
    case 'ticket_new': return { title: 'تذكرة دعم جديدة', body: p.number ?? '', href: p?.ticket_id ? `/support/${p.ticket_id}` : null };
    case 'topup_review': return p.method === 'cliq'
      ? { title: 'طلب شحن كليك للمراجعة', body: `${p.reference ?? ''} • ${p.local_amount ?? ''} دينار`, href: '/admin' }
      : { title: 'طلب شحن USDT للمراجعة', body: `${p.reference ?? ''} • $${p.amount ?? ''}`, href: '/admin' };
    case 'ownership_review': return { title: 'إثبات ملكية للمراجعة', body: p.title ?? '', href: '/admin' };
    case 'ownership_update': return {
      title: p.status === 'verified' ? 'انوثّقت ملكية حسابك' : 'انرفض إثبات الملكية',
      body: `${p.title ?? ''}${p.reason ? ` — ${p.reason}` : ''}`, href: p?.listing_id ? `/seller/ownership/${p.listing_id}` : null };
    case 'listing_moderated': return { title: 'الإدارة عدّلت منتجك', body: p.title ?? '', href: p?.listing_id ? `/listing/${p.listing_id}` : null };
    case 'large_order': return { title: 'طلب كبير', body: `${p.number}`, href: order };
    case 'application_update': return { title: 'تحديث على طلب فتح المتجر', body: '', href: '/seller' };
    case 'store_status': return { title: 'تحديث على متجرك', body: '', href: '/seller' };
    case 'new_review': return { title: 'تقييم جديد على متجرك', body: '', href: '/seller' };
    default: return { title: 'إنزال', body: 'عندك إشعار جديد.', href: '/notifications' };
  }
}
