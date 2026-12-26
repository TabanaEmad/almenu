-- لقمة: منع تكرار الطلب لو العميل دوس مرتين (نفس السلة = نفس client_ref)
alter table almenu.orders add column if not exists client_ref text;
create unique index if not exists orders_client_ref_uniq on almenu.orders (client_ref) where client_ref is not null;

drop function if exists almenu.place_order(int, text, jsonb, text);

create or replace function almenu.place_order(
  p_table int, p_code text, p_items jsonb, p_note text default '', p_client_ref text default null
) returns table(code text, total int)
language plpgsql security definer set search_path = almenu, public as $$
declare
  v_code text;
  v_item jsonb;
  v_qty int;
  v_price int;
  v_sub int := 0;
  v_recent int;
  v_id uuid;
  v_ref text;
begin
  select t.code into v_code from almenu.table_codes t where t.table_no = p_table and t.active;
  if v_code is null then
    raise exception 'TABLE_NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_code is null or lower(trim(p_code)) <> lower(v_code) then
    raise exception 'BAD_CODE' using errcode = 'P0001';
  end if;

  v_ref := nullif(left(btrim(coalesce(p_client_ref, '')), 40), '');
  if v_ref is not null then
    return query select o.code, o.total from almenu.orders o where o.client_ref = v_ref limit 1;
    if found then return; end if;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    raise exception 'BAD_ITEMS' using errcode = 'P0001';
  end if;

  select count(*) into v_recent from almenu.orders o
   where o.table_no = p_table and o.created_at > now() - interval '1 minute';
  if v_recent >= 3 then raise exception 'RATE_LIMIT_MINUTE' using errcode = 'P0001'; end if;
  select count(*) into v_recent from almenu.orders o
   where o.table_no = p_table and o.created_at > now() - interval '1 hour';
  if v_recent >= 10 then raise exception 'RATE_LIMIT_HOUR' using errcode = 'P0001'; end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item->>'qty')::int, 0);
    if v_qty < 1 or v_qty > 20 then raise exception 'BAD_QTY' using errcode = 'P0001'; end if;
    v_price := null;
    if coalesce(v_item->>'size', '') <> '' then
      select v.price into v_price from almenu.menu_variants v
       where v.item_id = (v_item->>'id') and v.size = (v_item->>'size');
    end if;
    if v_price is null then
      select m.price into v_price from almenu.menu_items m
       where m.id = (v_item->>'id') and m.active;
    end if;
    if v_price is null then raise exception 'BAD_ITEM' using errcode = 'P0001'; end if;
    v_sub := v_sub + v_price * v_qty;
  end loop;

  v_code := 'TB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  insert into almenu.orders (code, table_no, items, note, subtotal, total, client_ref)
  values (v_code, p_table, p_items, left(coalesce(p_note, ''), 300), v_sub, v_sub, v_ref)
  on conflict do nothing
  returning id into v_id;

  if v_id is null then
    return query select o.code, o.total from almenu.orders o where o.client_ref = v_ref limit 1;
    return;
  end if;

  insert into almenu.order_status_events (order_id, status) values (v_id, 'new');
  return query select v_code, v_sub;
end $$;
revoke all on function almenu.place_order(int, text, jsonb, text, text) from public;
grant execute on function almenu.place_order(int, text, jsonb, text, text) to anon, authenticated;
