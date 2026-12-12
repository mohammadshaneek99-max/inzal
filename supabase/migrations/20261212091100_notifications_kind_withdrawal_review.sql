-- request_withdrawal now tells the admins about every request (kind 'withdrawal_review'); the kind has
-- to be in the table's allowed list, otherwise the insert (and the whole withdrawal) is refused.
-- Rollback: recreate the check without 'withdrawal_review' (after removing such rows).
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind = any (array['new_message', 'saved_search_match', 'request_offer', 'deal_proposed', 'deal_completed', 'new_review', 'report_update', 'application_update', 'store_status', 'order_new', 'order_update', 'dispute_update', 'topup_update', 'withdrawal_update', 'large_order', 'topup_review', 'ticket_new', 'ticket_reply', 'listing_moderated', 'ownership_review', 'ownership_update', 'player_id_conflict', 'verification_update', 'withdrawal_review']));
