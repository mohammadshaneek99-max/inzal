-- Several server functions write notification kinds that the check constraint did not allow,
-- so the whole call failed: USDT top-up requests (topup_review), opening and answering support
-- tickets (ticket_new, ticket_reply) and admin listing moderation (listing_moderated).
-- Rollback: recreate notifications_kind_check without the four kinds added here.
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind = any (array[
  'new_message', 'saved_search_match', 'request_offer', 'deal_proposed', 'deal_completed', 'new_review',
  'report_update', 'application_update', 'store_status', 'order_new', 'order_update', 'dispute_update',
  'topup_update', 'withdrawal_update', 'large_order',
  'topup_review', 'ticket_new', 'ticket_reply', 'listing_moderated'
]));
