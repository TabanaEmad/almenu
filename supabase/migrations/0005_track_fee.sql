-- لقمة: get_order_status بترجّع كمان الأصناف قبل الرسوم والرسوم والملاحظات — صفحة المتابعة بتعرض الإجمالي صح
drop function if exists almenu.get_order_status(text);

create or replace function almenu.get_order_status(p_code text)
returns table(code text, mode text, table_no int, status text, subtotal int, fee int, total int,
              items jsonb, note text, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = almenu, public as $$
  select o.code, o.mode, o.table_no, o.status, o.subtotal, o.fee, o.total,
         o.items, o.note, o.created_at, o.updated_at
    from almenu.orders o
   where o.code = upper(btrim(p_code))
   limit 1;
$$;
revoke all on function almenu.get_order_status(text) from public;
grant execute on function almenu.get_order_status(text) to anon, authenticated;
