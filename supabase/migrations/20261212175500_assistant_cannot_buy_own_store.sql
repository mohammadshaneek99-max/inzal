-- A store assistant can no longer buy from the store they work for (same rule as the owner: hint own_store),
-- so nobody inside a store can place fake orders to raise its sales or ratings.
-- Tested (rolled back): assistant buying the test listing -> own_store.
-- Rollback: remove " or private.acts_for_store(st.id, p_uid)" from private.create_order.
do $m$
declare def text;
begin
  select pg_get_functiondef('private.create_order'::regproc) into def;
  if position('private.acts_for_store(st.id, p_uid)' in def) = 0 then
    if position($a$  if st.owner_id = p_uid then$a$ in def) = 0 then raise exception 'pattern'; end if;
    execute replace(def, $a$  if st.owner_id = p_uid then$a$, $a$  if st.owner_id = p_uid or private.acts_for_store(st.id, p_uid) then$a$);
  end if;
end $m$;
