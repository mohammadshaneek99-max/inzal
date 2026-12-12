-- Sending a chat message failed for everyone ("permission denied for function conversation_other"):
-- the before-insert trigger ran with the sender's rights and called private helpers the sender may not
-- execute (conversation_other, blocked_between, redact_in_order). It now runs with the owner's rights;
-- who may write in a conversation is still decided by the table's row-level security.
-- Rollback: alter function private.before_message_insert() security invoker;
alter function private.before_message_insert() security definer;
