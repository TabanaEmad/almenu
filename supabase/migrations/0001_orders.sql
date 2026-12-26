-- لقمة — مسار الطلبات على Supabase: schema منفصل اسمه almenu
-- قرارات معتمدة: schema جوه مشروع موجود · أكواد الترابيزات نص صريح + RLS · السعر من السيرفر

create extension if not exists pgcrypto;

create schema if not exists almenu;

create table if not exists almenu.staff (
  user_id    uuid primary key,
  name       text,
  created_at timestamptz not null default now()
);

create table if not exists almenu.table_codes (
  table_no   int primary key check (table_no between 1 and 200),
  code       text not null unique,
  active     boolean not null default true,
  rotated_at timestamptz not null default now()
);

create table if not exists almenu.menu_items (
  id         text primary key,
  name       text not null,
  price      int  not null check (price >= 0),
  active     boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists almenu.menu_variants (
  item_id text not null references almenu.menu_items(id) on delete cascade,
  size    text not null,
  price   int  not null check (price >= 0),
  primary key (item_id, size)
);

create table if not exists almenu.orders (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  table_no   int  not null references almenu.table_codes(table_no),
  items      jsonb not null,
  note       text check (char_length(note) <= 300),
  subtotal   int  not null check (subtotal >= 0),
  total      int  not null check (total >= 0),
  status     text not null default 'new' check (status in ('new','cooking','ready','done','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_table_time on almenu.orders (table_no, created_at desc);
create index if not exists orders_time on almenu.orders (created_at desc);

create table if not exists almenu.order_status_events (
  id       bigserial primary key,
  order_id uuid not null references almenu.orders(id) on delete cascade,
  status   text not null,
  actor    uuid,
  at       timestamptz not null default now()
);

alter table almenu.staff               enable row level security;
alter table almenu.table_codes         enable row level security;
alter table almenu.menu_items          enable row level security;
alter table almenu.menu_variants       enable row level security;
alter table almenu.orders              enable row level security;
alter table almenu.order_status_events enable row level security;

grant usage on schema almenu to anon, authenticated;

-- الأسعار عامة (زي ما هي منشورة في الموقع أصلاً)
grant select on almenu.menu_items, almenu.menu_variants to anon, authenticated;
create policy menu_items_read    on almenu.menu_items    for select to anon, authenticated using (true);
create policy menu_variants_read on almenu.menu_variants for select to anon, authenticated using (true);

-- مفيش أي صلاحية مباشرة على orders/table_codes؛ كلها عبر الدوال
revoke all on almenu.orders, almenu.table_codes, almenu.order_status_events, almenu.staff from anon, authenticated;

create or replace function almenu.is_staff(uid uuid) returns boolean
language sql stable security definer set search_path = almenu, public as $$
  select exists (select 1 from almenu.staff s where s.user_id = uid);
$$;

grant select on almenu.orders, almenu.order_status_events, almenu.table_codes to authenticated;
create policy orders_staff_read      on almenu.orders              for select to authenticated using (almenu.is_staff(auth.uid()));
create policy events_staff_read      on almenu.order_status_events for select to authenticated using (almenu.is_staff(auth.uid()));
create policy table_codes_staff_read on almenu.table_codes         for select to authenticated using (almenu.is_staff(auth.uid()));

-- إدخال الطلب: تحقق من الترابيزة والكود + rate limit + السعر من السيرفر
create or replace function almenu.place_order(p_table int, p_code text, p_items jsonb, p_note text default '')
returns table(code text, total int)
language plpgsql security definer set search_path = almenu, public as $$
declare
  v_code   text;
  v_item   jsonb;
  v_qty    int;
  v_price  int;
  v_sub    int := 0;
  v_recent int;
  v_id     uuid;
begin
  select t.code into v_code
    from almenu.table_codes t
   where t.table_no = p_table and t.active;
  if v_code is null then
    raise exception 'TABLE_NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_code is null or lower(trim(p_code)) <> lower(v_code) then
    raise exception 'BAD_CODE' using errcode = 'P0001';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    raise exception 'BAD_ITEMS' using errcode = 'P0001';
  end if;

  select count(*) into v_recent from almenu.orders o
   where o.table_no = p_table and o.created_at > now() - interval '1 minute';
  if v_recent >= 3 then
    raise exception 'RATE_LIMIT_MINUTE' using errcode = 'P0001';
  end if;
  select count(*) into v_recent from almenu.orders o
   where o.table_no = p_table and o.created_at > now() - interval '1 hour';
  if v_recent >= 10 then
    raise exception 'RATE_LIMIT_HOUR' using errcode = 'P0001';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item->>'qty')::int, 0);
    if v_qty < 1 or v_qty > 20 then
      raise exception 'BAD_QTY' using errcode = 'P0001';
    end if;
    v_price := null;
    if coalesce(v_item->>'size', '') <> '' then
      select v.price into v_price
        from almenu.menu_variants v
       where v.item_id = (v_item->>'id') and v.size = (v_item->>'size');
    end if;
    if v_price is null then
      select m.price into v_price
        from almenu.menu_items m
       where m.id = (v_item->>'id') and m.active;
    end if;
    if v_price is null then
      raise exception 'BAD_ITEM' using errcode = 'P0001';
    end if;
    v_sub := v_sub + v_price * v_qty;
  end loop;

  v_code := 'TB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  insert into almenu.orders (code, table_no, items, note, subtotal, total)
  values (v_code, p_table, p_items, left(coalesce(p_note, ''), 300), v_sub, v_sub)
  returning id into v_id;

  insert into almenu.order_status_events (order_id, status) values (v_id, 'new');

  return query select v_code, v_sub;
end $$;

revoke all on function almenu.place_order(int, text, jsonb, text) from public;
grant execute on function almenu.place_order(int, text, jsonb, text) to anon, authenticated;

create or replace function almenu.set_order_status(p_id uuid, p_status text)
returns void
language plpgsql security definer set search_path = almenu, public as $$
begin
  if not almenu.is_staff(auth.uid()) then
    raise exception 'NOT_STAFF' using errcode = 'P0001';
  end if;
  if p_status not in ('new','cooking','ready','done','rejected') then
    raise exception 'BAD_STATUS' using errcode = 'P0001';
  end if;
  update almenu.orders set status = p_status, updated_at = now() where id = p_id;
  insert into almenu.order_status_events (order_id, status, actor) values (p_id, p_status, auth.uid());
end $$;

revoke all on function almenu.set_order_status(uuid, text) from public;
grant execute on function almenu.set_order_status(uuid, text) to authenticated;
