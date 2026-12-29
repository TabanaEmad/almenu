-- لقمة — الأدوار الأربعة: عميل، كاشير، توصيل، مدير
-- كل حاجة جوه schema almenu، ومفيش أي وصول مباشر للجداول من المتصفح: كله عبر دوال بـtoken.
-- الدخول للموظفين بكود PIN قصير (أسهل من إيميل وباسورد في المطعم)، والجلسة صالحة ١٤ ساعة.

create extension if not exists pgcrypto;

-- ---------- الفروع ----------
create table if not exists almenu.branches (
  id         serial primary key,
  name       text not null,
  address    text,
  phone      text,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
insert into almenu.branches (id, name, address, phone)
select 1, 'الفرع الرئيسي', 'شارع الشبان المسلمين، أمام الغرفة التجارية، شبين الكوم، المنوفية', '01093960624'
where not exists (select 1 from almenu.branches where id = 1);
select setval(pg_get_serial_sequence('almenu.branches','id'),
              greatest(1, (select coalesce(max(id),1) from almenu.branches)));

-- ---------- الموظفين ----------
alter table almenu.staff add column if not exists name text;
alter table almenu.staff add column if not exists role text;
update almenu.staff set role = 'owner' where role is null;
alter table almenu.staff alter column role set default 'cashier';
alter table almenu.staff alter column role set not null;
alter table almenu.staff drop constraint if exists staff_role_check;
alter table almenu.staff add constraint staff_role_check check (role in ('owner','manager','cashier','driver'));
alter table almenu.staff add column if not exists branch_id int references almenu.branches(id) default 1;
alter table almenu.staff add column if not exists pin_hash text;
alter table almenu.staff add column if not exists phone text;
alter table almenu.staff add column if not exists active boolean not null default true;
alter table almenu.staff add column if not exists updated_at timestamptz not null default now();

-- ---------- جلسات ومحاولات دخول وورديات ----------
create table if not exists almenu.staff_sessions (
  token      uuid primary key default gen_random_uuid(),
  staff_id   uuid not null references almenu.staff(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 hours'
);
create index if not exists staff_sessions_staff on almenu.staff_sessions(staff_id);

create table if not exists almenu.login_fails (
  id bigserial primary key,
  at timestamptz not null default now()
);

create table if not exists almenu.shifts (
  id           bigserial primary key,
  staff_id     uuid,
  staff_name   text,
  branch_id    int default 1,
  opened_at    timestamptz not null default now(),
  closed_at    timestamptz,
  opening_cash int not null default 0,
  counted_cash int,
  orders_count int not null default 0,
  sales_total  int not null default 0
);

-- ---------- أعمدة الطلبات ----------
alter table almenu.orders add column if not exists branch_id int default 1;
alter table almenu.orders add column if not exists driver_id uuid;
alter table almenu.orders add column if not exists assigned_at timestamptz;
alter table almenu.orders add column if not exists delivered_at timestamptz;
alter table almenu.orders add column if not exists shift_id bigint;
alter table almenu.orders add column if not exists payment text default 'cash';
create index if not exists orders_driver on almenu.orders (driver_id, status);
create index if not exists orders_branch_time on almenu.orders (branch_id, created_at desc);

-- ---------- قفل الوصول المباشر ----------
alter table almenu.branches       enable row level security;
alter table almenu.staff_sessions enable row level security;
alter table almenu.shifts         enable row level security;
alter table almenu.login_fails    enable row level security;
revoke all on almenu.branches, almenu.staff_sessions, almenu.shifts, almenu.login_fails from anon, authenticated;
grant select on almenu.branches to anon, authenticated;
drop policy if exists branches_read on almenu.branches;
create policy branches_read on almenu.branches for select to anon, authenticated using (true);

-- ---------- الجلسة ----------
create or replace function almenu.session_staff(p_token uuid)
returns almenu.staff
language sql stable security definer set search_path = almenu, public, extensions as $$
  select s.*
    from almenu.staff s
    join almenu.staff_sessions ss on ss.staff_id = s.user_id
   where ss.token = p_token and ss.expires_at > now() and s.active
   limit 1;
$$;

create or replace function almenu.auth_staff(p_token uuid, p_roles text[])
returns almenu.staff
language plpgsql stable security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff;
begin
  s := almenu.session_staff(p_token);
  if s.user_id is null then raise exception 'NO_SESSION' using errcode = 'P0001'; end if;
  if p_roles is not null and not (s.role = any(p_roles)) then
    raise exception 'NO_PERM' using errcode = 'P0001';
  end if;
  return s;
end $$;

-- الدخول بالكود: أقصى ٢٥ محاولة فاشلة في ٥ دقايق على مستوى المحل كله
create or replace function almenu.staff_login(p_pin text)
returns table(token uuid, role text, name text, branch_id int)
language plpgsql security definer set search_path = almenu, public, extensions as $$
declare
  v_staff almenu.staff;
  v_token uuid;
  v_fails int;
begin
  if p_pin is null or length(btrim(p_pin)) < 4 then raise exception 'BAD_PIN' using errcode = 'P0001'; end if;
  select count(*) into v_fails from almenu.login_fails where at > now() - interval '5 minutes';
  if v_fails >= 25 then raise exception 'TOO_MANY' using errcode = 'P0001'; end if;

  select s.* into v_staff
    from almenu.staff s
   where s.active and s.pin_hash is not null
     and s.pin_hash = crypt(btrim(p_pin), s.pin_hash)
   limit 1;

  if v_staff.user_id is null then
    insert into almenu.login_fails default values;
    raise exception 'BAD_PIN' using errcode = 'P0001';
  end if;

  delete from almenu.staff_sessions where staff_id = v_staff.user_id and expires_at < now();
  insert into almenu.staff_sessions (staff_id) values (v_staff.user_id) returning staff_sessions.token into v_token;
  return query select v_token, v_staff.role, coalesce(v_staff.name, ''), coalesce(v_staff.branch_id, 1);
end $$;

create or replace function almenu.staff_logout(p_token uuid)
returns void language sql security definer set search_path = almenu, public, extensions as $$
  delete from almenu.staff_sessions where token = p_token;
$$;

-- ---------- طلبات الكاشير ----------
create or replace function almenu.staff_orders(p_token uuid, p_days int default 2)
returns setof almenu.orders
language plpgsql stable security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff;
begin
  s := almenu.auth_staff(p_token, array['owner','manager','cashier','driver']);
  return query
    select o.* from almenu.orders o
     where o.created_at > now() - make_interval(days => greatest(1, least(30, coalesce(p_days, 2))))
     order by o.created_at desc
     limit 300;
end $$;

create or replace function almenu.cashier_set_status(p_token uuid, p_order uuid, p_status text)
returns void
language plpgsql security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff;
begin
  s := almenu.auth_staff(p_token, array['owner','manager','cashier']);
  if p_status not in ('new','cooking','ready','out','done','rejected') then
    raise exception 'BAD_STATUS' using errcode = 'P0001';
  end if;
  update almenu.orders
     set status = p_status,
         updated_at = now(),
         delivered_at = case when p_status = 'done' then now() else delivered_at end
   where id = p_order;
  insert into almenu.order_status_events (order_id, status, actor) values (p_order, p_status, s.user_id);
end $$;

create or replace function almenu.staff_drivers(p_token uuid)
returns table(id uuid, name text, phone text, active boolean)
language plpgsql stable security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff;
begin
  s := almenu.auth_staff(p_token, array['owner','manager','cashier']);
  return query select st.user_id, coalesce(st.name,''), st.phone, st.active
    from almenu.staff st where st.role = 'driver' and st.active order by st.name;
end $$;

create or replace function almenu.cashier_assign(p_token uuid, p_order uuid, p_driver uuid)
returns void
language plpgsql security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff; v_role text;
begin
  s := almenu.auth_staff(p_token, array['owner','manager','cashier']);
  if p_driver is not null then
    select role into v_role from almenu.staff where user_id = p_driver and active;
    if v_role is null or v_role <> 'driver' then raise exception 'NOT_DRIVER' using errcode = 'P0001'; end if;
  end if;
  update almenu.orders
     set driver_id = p_driver,
         assigned_at = case when p_driver is null then null else now() end,
         updated_at = now()
   where id = p_order;
  insert into almenu.order_status_events (order_id, status, actor)
  values (p_order, case when p_driver is null then 'unassigned' else 'assigned' end, s.user_id);
end $$;

-- ---------- شاشة التوصيل ----------
create or replace function almenu.driver_my_orders(p_token uuid)
returns setof almenu.orders
language plpgsql stable security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff;
begin
  s := almenu.auth_staff(p_token, array['owner','manager','driver']);
  return query
    select o.* from almenu.orders o
     where (s.role <> 'driver' or o.driver_id = s.user_id)
       and (
         o.status in ('ready','out')
         or (o.status = 'done' and o.delivered_at > now() - interval '6 hours')
       )
     order by (o.status = 'done'), o.created_at
     limit 100;
end $$;

create or replace function almenu.driver_done(p_token uuid, p_order uuid)
returns void
language plpgsql security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff; v_driver uuid; v_status text;
begin
  s := almenu.auth_staff(p_token, array['owner','manager','driver']);
  select driver_id, status into v_driver, v_status from almenu.orders where id = p_order;
  if v_status is null then raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001'; end if;
  if s.role = 'driver' and v_driver is distinct from s.user_id then
    raise exception 'NOT_YOURS' using errcode = 'P0001';
  end if;
  update almenu.orders set status = 'done', delivered_at = now(), updated_at = now() where id = p_order;
  insert into almenu.order_status_events (order_id, status, actor) values (p_order, 'done', s.user_id);
end $$;

-- ---------- الورديات ----------
create or replace function almenu.shift_current(p_token uuid)
returns json
language plpgsql stable security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff; r json;
begin
  s := almenu.auth_staff(p_token, array['owner','manager','cashier']);
  select json_build_object(
    'id', sh.id, 'opened_at', sh.opened_at, 'opening_cash', sh.opening_cash,
    'orders_count', (select count(*) from almenu.orders o where o.created_at >= sh.opened_at and o.status <> 'rejected'),
    'sales_total', (select coalesce(sum(o.total),0) from almenu.orders o where o.created_at >= sh.opened_at and o.status = 'done'),
    'cash_total', (select coalesce(sum(o.total),0) from almenu.orders o where o.created_at >= sh.opened_at and o.status = 'done' and o.mode <> 'table')
  ) into r
  from almenu.shifts sh
  where sh.closed_at is null and sh.staff_id = s.user_id
  order by sh.opened_at desc limit 1;
  return r;
end $$;

create or replace function almenu.shift_open(p_token uuid, p_cash int default 0)
returns json
language plpgsql security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff; v_id bigint;
begin
  s := almenu.auth_staff(p_token, array['owner','manager','cashier']);
  if exists (select 1 from almenu.shifts where staff_id = s.user_id and closed_at is null) then
    raise exception 'SHIFT_OPEN' using errcode = 'P0001';
  end if;
  insert into almenu.shifts (staff_id, staff_name, branch_id, opening_cash)
  values (s.user_id, coalesce(s.name,''), coalesce(s.branch_id,1), greatest(0, coalesce(p_cash,0)))
  returning id into v_id;
  return json_build_object('id', v_id);
end $$;

create or replace function almenu.shift_close(p_token uuid, p_counted int)
returns json
language plpgsql security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff; v_shift almenu.shifts; v_count int; v_total int;
begin
  s := almenu.auth_staff(p_token, array['owner','manager','cashier']);
  select * into v_shift from almenu.shifts
   where staff_id = s.user_id and closed_at is null order by opened_at desc limit 1;
  if v_shift.id is null then raise exception 'NO_SHIFT' using errcode = 'P0001'; end if;
  select count(*), coalesce(sum(o.total),0) into v_count, v_total
    from almenu.orders o
   where o.created_at >= v_shift.opened_at and o.status = 'done';
  update almenu.shifts
     set closed_at = now(), counted_cash = greatest(0, coalesce(p_counted,0)),
         orders_count = v_count, sales_total = v_total
   where id = v_shift.id;
  return json_build_object(
    'id', v_shift.id, 'orders_count', v_count, 'sales_total', v_total,
    'opening_cash', v_shift.opening_cash, 'counted_cash', greatest(0, coalesce(p_counted,0)),
    'difference', greatest(0, coalesce(p_counted,0)) - (v_shift.opening_cash + v_total)
  );
end $$;

create or replace function almenu.mgr_shifts(p_token uuid)
returns setof almenu.shifts
language plpgsql stable security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff;
begin
  s := almenu.auth_staff(p_token, array['owner','manager']);
  return query select * from almenu.shifts order by opened_at desc limit 60;
end $$;

-- ---------- المدير ----------
create or replace function almenu.mgr_dashboard(p_token uuid, p_days int default 1)
returns json
language plpgsql stable security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff; d int; r json;
begin
  s := almenu.auth_staff(p_token, array['owner','manager']);
  d := greatest(1, least(90, coalesce(p_days, 1)));
  select json_build_object(
    'days', d,
    'orders', (select count(*) from almenu.orders o where o.created_at >= now() - make_interval(days => d) and o.status <> 'rejected'),
    'new', (select count(*) from almenu.orders o where o.created_at >= now() - make_interval(days => d) and o.status = 'new'),
    'cooking', (select count(*) from almenu.orders o where o.created_at >= now() - make_interval(days => d) and o.status = 'cooking'),
    'ready', (select count(*) from almenu.orders o where o.created_at >= now() - make_interval(days => d) and o.status = 'ready'),
    'out', (select count(*) from almenu.orders o where o.created_at >= now() - make_interval(days => d) and o.status = 'out'),
    'done', (select count(*) from almenu.orders o where o.created_at >= now() - make_interval(days => d) and o.status = 'done'),
    'revenue', (select coalesce(sum(o.total),0) from almenu.orders o where o.created_at >= now() - make_interval(days => d) and o.status = 'done'),
    'avg', (select coalesce(round(avg(o.total)),0) from almenu.orders o where o.created_at >= now() - make_interval(days => d) and o.status = 'done'),
    'delivery', (select count(*) from almenu.orders o where o.created_at >= now() - make_interval(days => d) and o.mode = 'delivery' and o.status <> 'rejected'),
    'pickup', (select count(*) from almenu.orders o where o.created_at >= now() - make_interval(days => d) and o.mode = 'pickup' and o.status <> 'rejected'),
    'table', (select count(*) from almenu.orders o where o.created_at >= now() - make_interval(days => d) and o.mode = 'table' and o.status <> 'rejected'),
    'top', (select coalesce(json_agg(t), '[]'::json) from (
        select it->>'name' as name, sum((it->>'qty')::int) as qty,
               sum(((it->>'price')::int) * ((it->>'qty')::int)) as total
          from almenu.orders o, jsonb_array_elements(o.items) it
         where o.created_at >= now() - make_interval(days => d) and o.status <> 'rejected'
         group by 1 order by 2 desc limit 6) t),
    'by_day', (select coalesce(json_agg(x), '[]'::json) from (
        select to_char(date_trunc('day', o.created_at), 'YYYY-MM-DD') as day,
               count(*) as n, coalesce(sum(o.total),0) as total
          from almenu.orders o
         where o.created_at >= now() - interval '7 days' and o.status = 'done'
         group by 1 order by 1) x)
  ) into r;
  return r;
end $$;

create or replace function almenu.mgr_items(p_token uuid)
returns table(id text, name text, price int, active boolean, section text)
language plpgsql stable security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff;
begin
  s := almenu.auth_staff(p_token, array['owner','manager']);
  return query select m.id, m.name, m.price, m.active, ''::text from almenu.menu_items m order by m.name;
end $$;

create or replace function almenu.mgr_set_price(p_token uuid, p_item text, p_price int)
returns void
language plpgsql security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff;
begin
  s := almenu.auth_staff(p_token, array['owner','manager']);
  if p_price is null or p_price < 0 or p_price > 100000 then raise exception 'BAD_PRICE' using errcode = 'P0001'; end if;
  update almenu.menu_items set price = p_price, updated_at = now() where id = p_item;
  if not found then raise exception 'BAD_ITEM' using errcode = 'P0001'; end if;
end $$;

create or replace function almenu.mgr_set_active(p_token uuid, p_item text, p_active boolean)
returns void
language plpgsql security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff;
begin
  s := almenu.auth_staff(p_token, array['owner','manager']);
  update almenu.menu_items set active = p_active, updated_at = now() where id = p_item;
  if not found then raise exception 'BAD_ITEM' using errcode = 'P0001'; end if;
end $$;

create or replace function almenu.mgr_staff_list(p_token uuid)
returns table(id uuid, name text, role text, phone text, active boolean, branch_id int, has_pin boolean)
language plpgsql stable security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff;
begin
  s := almenu.auth_staff(p_token, array['owner','manager']);
  return query select st.user_id, coalesce(st.name,''), st.role, st.phone, st.active,
                      coalesce(st.branch_id,1), (st.pin_hash is not null)
    from almenu.staff st order by st.role, st.name;
end $$;

create or replace function almenu.mgr_staff_save(
  p_token uuid, p_id uuid, p_name text, p_role text, p_pin text default null,
  p_phone text default null, p_branch int default 1, p_active boolean default true
) returns uuid
language plpgsql security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff; v_id uuid; v_pin text;
begin
  s := almenu.auth_staff(p_token, array['owner','manager']);
  if p_role not in ('owner','manager','cashier','driver') then raise exception 'BAD_ROLE' using errcode = 'P0001'; end if;
  if p_name is null or length(btrim(p_name)) < 2 then raise exception 'BAD_NAME' using errcode = 'P0001'; end if;
  if s.role = 'manager' and p_role = 'owner' then raise exception 'NO_PERM' using errcode = 'P0001'; end if;

  v_pin := nullif(btrim(coalesce(p_pin,'')), '');
  if v_pin is not null then
    if v_pin !~ '^[0-9]{4,8}$' then raise exception 'BAD_PIN_FORMAT' using errcode = 'P0001'; end if;
    if exists (select 1 from almenu.staff st where st.user_id is distinct from p_id
                and st.pin_hash is not null and st.pin_hash = crypt(v_pin, st.pin_hash)) then
      raise exception 'PIN_IN_USE' using errcode = 'P0001';
    end if;
  end if;

  if p_id is null then
    insert into almenu.staff (user_id, name, role, phone, branch_id, active, pin_hash)
    values (gen_random_uuid(), btrim(p_name), p_role, p_phone, coalesce(p_branch,1), coalesce(p_active,true),
            case when v_pin is null then null else crypt(v_pin, gen_salt('bf')) end)
    returning user_id into v_id;
  else
    update almenu.staff
       set name = btrim(p_name), role = p_role, phone = p_phone,
           branch_id = coalesce(p_branch,1), active = coalesce(p_active,true),
           pin_hash = case when v_pin is null then pin_hash else crypt(v_pin, gen_salt('bf')) end,
           updated_at = now()
     where user_id = p_id
     returning user_id into v_id;
    if v_id is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
    if coalesce(p_active,true) = false then delete from almenu.staff_sessions where staff_id = p_id; end if;
  end if;
  return v_id;
end $$;

create or replace function almenu.mgr_branches(p_token uuid)
returns setof almenu.branches
language plpgsql stable security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff;
begin
  s := almenu.auth_staff(p_token, array['owner','manager']);
  return query select * from almenu.branches order by id;
end $$;

create or replace function almenu.mgr_branch_save(
  p_token uuid, p_id int, p_name text, p_address text default null,
  p_phone text default null, p_active boolean default true
) returns int
language plpgsql security definer set search_path = almenu, public, extensions as $$
declare s almenu.staff; v_id int;
begin
  s := almenu.auth_staff(p_token, array['owner','manager']);
  if p_name is null or length(btrim(p_name)) < 2 then raise exception 'BAD_NAME' using errcode = 'P0001'; end if;
  if p_id is null then
    insert into almenu.branches (name, address, phone, active)
    values (btrim(p_name), p_address, p_phone, coalesce(p_active,true)) returning id into v_id;
  else
    update almenu.branches set name = btrim(p_name), address = p_address, phone = p_phone,
           active = coalesce(p_active,true) where id = p_id returning id into v_id;
    if v_id is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  end if;
  return v_id;
end $$;

-- ---------- الصلاحيات ----------
revoke all on function almenu.session_staff(uuid) from public;
revoke all on function almenu.auth_staff(uuid, text[]) from public;
revoke all on function almenu.staff_login(text) from public;
revoke all on function almenu.staff_logout(uuid) from public;
revoke all on function almenu.staff_orders(uuid, int) from public;
revoke all on function almenu.cashier_set_status(uuid, uuid, text) from public;
revoke all on function almenu.staff_drivers(uuid) from public;
revoke all on function almenu.cashier_assign(uuid, uuid, uuid) from public;
revoke all on function almenu.driver_my_orders(uuid) from public;
revoke all on function almenu.driver_done(uuid, uuid) from public;
revoke all on function almenu.shift_current(uuid) from public;
revoke all on function almenu.shift_open(uuid, int) from public;
revoke all on function almenu.shift_close(uuid, int) from public;
revoke all on function almenu.mgr_shifts(uuid) from public;
revoke all on function almenu.mgr_dashboard(uuid, int) from public;
revoke all on function almenu.mgr_items(uuid) from public;
revoke all on function almenu.mgr_set_price(uuid, text, int) from public;
revoke all on function almenu.mgr_set_active(uuid, text, boolean) from public;
revoke all on function almenu.mgr_staff_list(uuid) from public;
revoke all on function almenu.mgr_staff_save(uuid, uuid, text, text, text, text, int, boolean) from public;
revoke all on function almenu.mgr_branches(uuid) from public;
revoke all on function almenu.mgr_branch_save(uuid, int, text, text, text, boolean) from public;

grant execute on function almenu.staff_login(text) to anon, authenticated;
grant execute on function almenu.staff_logout(uuid) to anon, authenticated;
grant execute on function almenu.staff_orders(uuid, int) to anon, authenticated;
grant execute on function almenu.cashier_set_status(uuid, uuid, text) to anon, authenticated;
grant execute on function almenu.staff_drivers(uuid) to anon, authenticated;
grant execute on function almenu.cashier_assign(uuid, uuid, uuid) to anon, authenticated;
grant execute on function almenu.driver_my_orders(uuid) to anon, authenticated;
grant execute on function almenu.driver_done(uuid, uuid) to anon, authenticated;
grant execute on function almenu.shift_current(uuid) to anon, authenticated;
grant execute on function almenu.shift_open(uuid, int) to anon, authenticated;
grant execute on function almenu.shift_close(uuid, int) to anon, authenticated;
grant execute on function almenu.mgr_shifts(uuid) to anon, authenticated;
grant execute on function almenu.mgr_dashboard(uuid, int) to anon, authenticated;
grant execute on function almenu.mgr_items(uuid) to anon, authenticated;
grant execute on function almenu.mgr_set_price(uuid, text, int) to anon, authenticated;
grant execute on function almenu.mgr_set_active(uuid, text, boolean) to anon, authenticated;
grant execute on function almenu.mgr_staff_list(uuid) to anon, authenticated;
grant execute on function almenu.mgr_staff_save(uuid, uuid, text, text, text, text, int, boolean) to anon, authenticated;
grant execute on function almenu.mgr_branches(uuid) to anon, authenticated;
grant execute on function almenu.mgr_branch_save(uuid, int, text, text, text, boolean) to anon, authenticated;

-- ---------- الموظفين الافتراضيين ----------
-- المدير صاحب المحل، كاشير، وسواق. الأكواد مؤقتة وبتتغير من شاشة المدير.
insert into almenu.staff (user_id, name, role, phone, branch_id, active, pin_hash)
select gen_random_uuid(), 'عماد — صاحب المحل', 'owner', '01093960624', 1, true, crypt('2468', gen_salt('bf'))
where not exists (select 1 from almenu.staff where role = 'owner' and pin_hash is not null);

insert into almenu.staff (user_id, name, role, phone, branch_id, active, pin_hash)
select gen_random_uuid(), 'كاشير', 'cashier', null, 1, true, crypt('1357', gen_salt('bf'))
where not exists (select 1 from almenu.staff where role = 'cashier' and pin_hash is not null);

insert into almenu.staff (user_id, name, role, phone, branch_id, active, pin_hash)
select gen_random_uuid(), 'سواق', 'driver', null, 1, true, crypt('1122', gen_salt('bf'))
where not exists (select 1 from almenu.staff where role = 'driver' and pin_hash is not null);
