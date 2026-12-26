-- لقمة: اسم الصنف وسعره من الداتابيز — العميل ميقدرش يزوّر اسم في شاشة المطبخ
create or replace function almenu.place_order(
  p_table int, p_code text, p_items jsonb, p_note text default '', p_client_ref text default null
) returns table(code text, total int)
language plpgsql security definer set search_path = almenu, public as $$
declare
  v_code text;
  v_item jsonb;
  v_qty int;
  v_price int;
  v_name text;
  v_sub int := 0;
  v_recent int;
  v_id uuid;
  v_ref text;
  v_items jsonb := '[]'::jsonb;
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
    v_name := null; v_price := null;
    if coalesce(v_item->>'size', '') <> '' then
      select v.name, v.price into v_name, v_price from almenu.menu_variants v
       where v.item_id = (v_item->>'id') and v.size = (v_item->>'size');
    end if;
    if v_price is null then
      select m.name, m.price into v_name, v_price from almenu.menu_items m
       where m.id = (v_item->>'id') and m.active;
    end if;
    if v_price is null or v_name is null then raise exception 'BAD_ITEM' using errcode = 'P0001'; end if;
    v_sub := v_sub + v_price * v_qty;
    v_items := v_items || jsonb_build_array(
      jsonb_build_object('id', v_item->>'id', 'name', v_name, 'price', v_price, 'qty', v_qty,
                         'opt', coalesce(v_item->>'opt', ''), 'choices', coalesce(v_item->'choices', '[]'::jsonb))
      || case when coalesce(v_item->>'size', '') <> '' then jsonb_build_object('size', v_item->>'size') else '{}'::jsonb end
    );
  end loop;

  v_code := 'TB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  insert into almenu.orders (code, table_no, items, note, subtotal, total, client_ref)
  values (v_code, p_table, v_items, left(coalesce(p_note, ''), 300), v_sub, v_sub, v_ref)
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

create or replace function almenu.place_delivery_order(
  p_mode text, p_items jsonb, p_name text, p_phone text,
  p_address text default null, p_note text default '', p_slot int default null, p_code text default null
) returns table(code text, total int)
language plpgsql security definer set search_path = almenu, public as $$
#variable_conflict use_column
declare
  v_item  jsonb;
  v_ch    jsonb;
  v_qty   int;
  v_base  int;
  v_extra int;
  v_unit  int;
  v_iname text;
  v_sub   int := 0;
  v_fee   int := 0;
  v_recent int;
  v_id    uuid;
  v_code  text;
  v_items jsonb := '[]'::jsonb;
begin
  if p_mode is null or p_mode not in ('delivery', 'pickup') then
    raise exception 'BAD_MODE' using errcode = 'P0001';
  end if;
  if p_name is null or length(btrim(p_name)) < 2 then raise exception 'BAD_NAME' using errcode = 'P0001'; end if;
  if p_phone is null or btrim(p_phone) !~ '^0?1[0-9]{9}$' then raise exception 'BAD_PHONE' using errcode = 'P0001'; end if;
  if p_mode = 'delivery' and (p_address is null or length(btrim(p_address)) < 5) then
    raise exception 'BAD_ADDRESS' using errcode = 'P0001';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    raise exception 'BAD_ITEMS' using errcode = 'P0001';
  end if;

  select count(*) into v_recent from almenu.orders o
   where o.customer_phone = btrim(p_phone) and o.created_at > now() - interval '1 minute';
  if v_recent >= 3 then raise exception 'RATE_LIMIT_MINUTE' using errcode = 'P0001'; end if;
  select count(*) into v_recent from almenu.orders o
   where o.customer_phone = btrim(p_phone) and o.created_at > now() - interval '1 hour';
  if v_recent >= 10 then raise exception 'RATE_LIMIT_HOUR' using errcode = 'P0001'; end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item->>'qty')::int, 0);
    if v_qty < 1 or v_qty > 20 then raise exception 'BAD_QTY' using errcode = 'P0001'; end if;
    select m.name, m.price into v_iname, v_base from almenu.menu_items m where m.id = (v_item->>'id') and m.active;
    if v_base is null or v_iname is null then raise exception 'BAD_ITEM' using errcode = 'P0001'; end if;
    v_unit := v_base;
    for v_ch in select * from jsonb_array_elements(coalesce(v_item->'choices', '[]'::jsonb)) loop
      select c.extra into v_extra from almenu.menu_choices c
       where c.item_id = (v_item->>'id') and c.group_label = (v_ch->>'group') and c.choice_name = (v_ch->>'name');
      if v_extra is null then raise exception 'BAD_CHOICE' using errcode = 'P0001'; end if;
      v_unit := v_unit + v_extra;
    end loop;
    v_sub := v_sub + v_unit * v_qty;
    v_items := v_items || jsonb_build_array(
      jsonb_build_object('id', v_item->>'id', 'name', v_iname, 'price', v_unit, 'qty', v_qty,
                         'opt', coalesce(v_item->>'opt', ''), 'choices', coalesce(v_item->'choices', '[]'::jsonb))
    );
  end loop;

  if p_mode = 'delivery' then
    select s.value into v_fee from almenu.settings s where s.key = 'delivery_fee';
    v_fee := coalesce(v_fee, 0);
  end if;

  v_code := btrim(coalesce(p_code, ''));
  if v_code !~ '^TB-[A-Z0-9]{6,12}$' then
    v_code := 'TB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  end if;

  insert into almenu.orders (code, table_no, items, note, subtotal, total, mode, customer_name, customer_phone, customer_address, slot_minutes, fee)
  values (v_code, null, v_items, left(coalesce(p_note, ''), 300), v_sub, v_sub + v_fee, p_mode,
          left(btrim(p_name), 80), btrim(p_phone), left(btrim(coalesce(p_address, '')), 300), p_slot, v_fee)
  on conflict (code) do nothing
  returning id into v_id;

  if v_id is null then
    return query select o.code, o.total from almenu.orders o where o.code = v_code;
    return;
  end if;

  insert into almenu.order_status_events (order_id, status) values (v_id, 'new');
  return query select v_code, v_sub + v_fee;
end $$;
revoke all on function almenu.place_delivery_order(text, jsonb, text, text, text, text, int, text) from public;
grant execute on function almenu.place_delivery_order(text, jsonb, text, text, text, text, int, text) to anon, authenticated;
