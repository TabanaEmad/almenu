-- لقمة: مسار التوصيل والاستلام في نفس الجدول — السعر والرسوم من السيرفر، والكود هو كود العميل نفسه

create table if not exists almenu.settings (
  key        text primary key,
  value      int  not null,
  updated_at timestamptz not null default now()
);
insert into almenu.settings (key, value) values ('delivery_fee', 15) on conflict (key) do nothing;
alter table almenu.settings enable row level security;
grant select on almenu.settings to anon, authenticated;
drop policy if exists settings_read on almenu.settings;
create policy settings_read on almenu.settings for select to anon, authenticated using (true);

alter table almenu.orders alter column table_no drop not null;
alter table almenu.orders add column if not exists mode text not null default 'table';
alter table almenu.orders add column if not exists customer_name text;
alter table almenu.orders add column if not exists customer_phone text;
alter table almenu.orders add column if not exists customer_address text;
alter table almenu.orders add column if not exists slot_minutes int;
alter table almenu.orders add column if not exists fee int not null default 0;
create index if not exists orders_phone_time on almenu.orders (customer_phone, created_at desc);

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
  v_sub   int := 0;
  v_fee   int := 0;
  v_recent int;
  v_id    uuid;
  v_code  text;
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
    select m.price into v_base from almenu.menu_items m where m.id = (v_item->>'id') and m.active;
    if v_base is null then raise exception 'BAD_ITEM' using errcode = 'P0001'; end if;
    v_unit := v_base;
    for v_ch in select * from jsonb_array_elements(coalesce(v_item->'choices', '[]'::jsonb)) loop
      select c.extra into v_extra from almenu.menu_choices c
       where c.item_id = (v_item->>'id') and c.group_label = (v_ch->>'group') and c.choice_name = (v_ch->>'name');
      if v_extra is null then raise exception 'BAD_CHOICE' using errcode = 'P0001'; end if;
      v_unit := v_unit + v_extra;
    end loop;
    v_sub := v_sub + v_unit * v_qty;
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
  values (v_code, null, p_items, left(coalesce(p_note, ''), 300), v_sub, v_sub + v_fee, p_mode,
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

revoke all on almenu.settings from anon, authenticated;
grant select on almenu.settings to anon, authenticated;
