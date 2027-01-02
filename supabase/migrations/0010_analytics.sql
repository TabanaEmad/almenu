-- 0010: عدّاد زيارات + قمع الطلب
-- بيانات مجهولة: مفيش IP ومفيش كوكيز إعلانية — بس معرّف عشوائي في المتصفح + الصفحة + مصدر الزيارة.
-- القراءة مقفولة تمامًا على المتصفح: الكتابة بس عبر log_event، والقراءة عبر staff_analytics بتوكن موظف.

create table if not exists almenu.events (
  id        bigserial primary key,
  ts        timestamptz not null default now(),
  kind      text not null,
  page      text,
  path      text,
  visitor   uuid,
  referrer  text,
  is_bot    boolean not null default false,
  ua        text,
  meta      jsonb
);
create index if not exists events_ts_idx on almenu.events (ts desc);
create index if not exists events_kind_ts_idx on almenu.events (kind, ts desc);
create index if not exists events_visitor_idx on almenu.events (visitor, ts desc);

revoke all on almenu.events from anon, authenticated;
grant usage on schema almenu to anon;

-- كتابة الحدث: anon يناديها، مفيش قراءة ولا تعديل
create or replace function almenu.log_event(
  p_kind text,
  p_visitor uuid,
  p_page text default null,
  p_path text default null,
  p_referrer text default null,
  p_meta jsonb default null
) returns void
language plpgsql security definer set search_path = almenu, public as $$
declare
  v_ua text := '';
  v_bot boolean;
begin
  if p_visitor is null then return; end if;
  if p_kind is null or p_kind not in ('view','cart','checkout','order') then return; end if;

  -- منع التكرار: نفس الزائر ونفس الحدث خلال ٣ ثواني = حدث واحد
  if exists (select 1 from almenu.events e
              where e.visitor = p_visitor and e.kind = p_kind
                and e.ts > now() - interval '3 seconds') then
    return;
  end if;

  begin
    v_ua := coalesce((current_setting('request.headers', true))::json ->> 'user-agent', '');
  exception when others then v_ua := '';
  end;

  v_bot := v_ua ~* '(bot|crawl|spider|slurp|preview|headless|phantom|python-|curl/|wget|monitor|uptime|pingdom|lighthouse|pagespeed|facebookexternalhit|whatsapp|telegram|googlebot|bingbot|yandex|ahrefs|semrush|petalbot|applebot|embedly|quora link preview|skypeuripreview)';

  insert into almenu.events (ts, kind, page, path, visitor, referrer, is_bot, ua, meta)
  values (now(), p_kind, left(p_page, 60), left(p_path, 300), p_visitor,
          left(p_referrer, 300), v_bot, left(v_ua, 220), p_meta);
end $$;

grant execute on function almenu.log_event(text, uuid, text, text, text, jsonb) to anon, authenticated;

-- تقرير الزيارات والقمع — للمالك/المدير بس
create or replace function almenu.staff_analytics(p_token uuid, p_days int default 7)
returns jsonb
language plpgsql stable security definer set search_path = almenu, public, extensions as $$
declare
  s almenu.staff;
  v_days int := greatest(1, least(90, coalesce(p_days, 7)));
  v_since timestamptz;
  v_daily jsonb;
  v_sources jsonb;
  v_funnel jsonb;
  v_orders jsonb;
begin
  s := almenu.auth_staff(p_token, array['owner','manager']);
  v_since := ((now() at time zone 'Africa/Cairo')::date - (v_days - 1))::timestamp at time zone 'Africa/Cairo';

  select coalesce(jsonb_agg(to_jsonb(d) order by d.day), '[]'::jsonb) into v_daily from (
    select (e.ts at time zone 'Africa/Cairo')::date as day,
           count(*) filter (where e.kind = 'view' and not e.is_bot) as views,
           count(distinct e.visitor) filter (where e.kind = 'view' and not e.is_bot) as visitors,
           count(*) filter (where e.is_bot) as bots,
           count(distinct e.visitor) filter (where e.kind = 'cart' and not e.is_bot) as cart_visitors,
           count(distinct e.visitor) filter (where e.kind = 'checkout' and not e.is_bot) as checkout_visitors,
           count(distinct e.visitor) filter (where e.kind = 'order' and not e.is_bot) as order_visitors
      from almenu.events e
     where e.ts >= v_since
     group by 1
  ) d;

  select coalesce(jsonb_agg(to_jsonb(r) order by r.views desc), '[]'::jsonb) into v_sources from (
    select coalesce(nullif(split_part(split_part(e.referrer, '//', 2), '/', 1), ''), '(مباشر)') as source,
           count(*) as views,
           count(distinct e.visitor) as visitors
      from almenu.events e
     where e.ts >= v_since and e.kind = 'view' and not e.is_bot
     group by 1
  ) r;

  select jsonb_build_object(
           'views', count(*) filter (where e.kind = 'view' and not e.is_bot),
           'visitors', count(distinct e.visitor) filter (where e.kind = 'view' and not e.is_bot),
           'cart_visitors', count(distinct e.visitor) filter (where e.kind = 'cart' and not e.is_bot),
           'checkout_visitors', count(distinct e.visitor) filter (where e.kind = 'checkout' and not e.is_bot),
           'order_visitors', count(distinct e.visitor) filter (where e.kind = 'order' and not e.is_bot),
           'bot_hits', count(*) filter (where e.is_bot)
         ) into v_funnel
    from almenu.events e
   where e.ts >= v_since;

  select jsonb_build_object('count', count(*), 'last', max(o.created_at)) into v_orders
    from almenu.orders o
   where o.created_at >= v_since;

  return jsonb_build_object(
    'since', v_since,
    'days', v_daily,
    'sources', v_sources,
    'funnel', v_funnel,
    'orders', v_orders
  );
end $$;

grant execute on function almenu.staff_analytics(uuid, int) to authenticated;
