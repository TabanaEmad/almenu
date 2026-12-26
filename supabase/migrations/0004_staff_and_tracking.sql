alter table almenu.orders drop constraint if exists orders_status_check;
alter table almenu.orders add constraint orders_status_check
  check (status in ('new','cooking','ready','out','done','rejected'));

create or replace function almenu.set_order_status(p_id uuid, p_status text)
returns void
language plpgsql security definer set search_path = almenu, public as $$
begin
  if not almenu.is_staff(auth.uid()) then
    raise exception 'NOT_STAFF' using errcode = 'P0001';
  end if;
  if p_status not in ('new','cooking','ready','out','done','rejected') then
    raise exception 'BAD_STATUS' using errcode = 'P0001';
  end if;
  update almenu.orders set status = p_status, updated_at = now() where id = p_id;
  insert into almenu.order_status_events (order_id, status, actor) values (p_id, p_status, auth.uid());
end $$;
revoke all on function almenu.set_order_status(uuid, text) from public;
grant execute on function almenu.set_order_status(uuid, text) to authenticated;

create or replace function almenu.get_order_status(p_code text)
returns table(code text, mode text, table_no int, status text, total int, items jsonb, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = almenu, public as $$
  select o.code, o.mode, o.table_no, o.status, o.total, o.items, o.created_at, o.updated_at
    from almenu.orders o
   where o.code = upper(btrim(p_code))
   limit 1;
$$;
revoke all on function almenu.get_order_status(text) from public;
grant execute on function almenu.get_order_status(text) to anon, authenticated;
