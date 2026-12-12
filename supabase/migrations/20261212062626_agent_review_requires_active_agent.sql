-- A top-up agent who was switched off (or whose account is frozen) can still reject a pending
-- request but can no longer approve one. Before this, a deactivated agent kept approving.
-- Rollback: restore agent_review_topup without the agent_active check.
create or replace function public.agent_review_topup(p_topup_id uuid, p_approve boolean, p_reason text default null::text) returns void
language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := private.require_user();
  t public.topups;
  agent_active boolean;
begin
  select t2.* into t from public.topups t2 join public.topup_agents a on a.id = t2.agent_id
  where t2.id = p_topup_id and a.user_id = uid for update of t2;
  if t.id is null or t.status <> 'pending' then
    raise exception 'top-up not pending' using errcode = 'check_violation', hint = 'not_pending';
  end if;
  select a.is_active into agent_active from public.topup_agents a where a.id = t.agent_id;
  if p_approve and (not coalesce(agent_active, false) or private.on_hold(uid)) then
    raise exception 'agent is not active' using errcode = 'insufficient_privilege', hint = 'agent_inactive';
  end if;

  if p_approve then
    perform private.credit_topup(t.id, uid);
  end if;
  update public.topups set status = case when p_approve then 'confirmed'::public.topup_status else 'rejected' end,
    reviewed_at = now(), reject_reason = case when p_approve then null else left(p_reason, 300) end
  where id = t.id;
  insert into public.notifications (user_id, kind, payload)
  values (t.user_id, 'topup_update', jsonb_build_object('reference', t.reference,
          'status', case when p_approve then 'confirmed' else 'rejected' end));
end $$;
