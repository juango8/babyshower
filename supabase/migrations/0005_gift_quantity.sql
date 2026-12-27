-- Regalos de varias unidades: cada invitado reserva las que quiera, hasta completar la cantidad.
--
-- La reserva pasa de gifts.reserved_by a una tabla propia, porque ahora varias personas comparten un regalo.
-- Las reservas que ya existan se conservan. La seguridad no cambia: anon sigue sin leer tablas ni saber quién reservó.

alter table public.gifts add column quantity integer not null default 1 check (quantity between 1 and 99);

create table public.gift_reservations (
  gift_id uuid not null references public.gifts (id) on delete cascade,
  guest_id uuid not null references public.guests (id) on delete cascade,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now(),
  primary key (gift_id, guest_id)
);
create index gift_reservations_guest_id_idx on public.gift_reservations (guest_id);

insert into public.gift_reservations (gift_id, guest_id, quantity)
select id, reserved_by, 1 from public.gifts where reserved_by is not null;

alter table public.gifts drop column reserved_by;

-- ---------------------------------------------------------------------------
-- Funciones públicas

-- null si el token no existe; [] si todavía no hay regalos.
-- quantity: las que se necesitan. mine: las que reservó este invitado. available: las que quedan libres.
create or replace function public.get_gifts(p_token text) returns jsonb
language sql stable security definer set search_path = public, pg_temp
as $$
  select coalesce(
    (select jsonb_agg(
       jsonb_build_object(
         'id', g.id,
         'name', g.name,
         'detail', g.detail,
         'approx_price', g.approx_price,
         'photo_path', g.photo_path,
         'quantity', g.quantity,
         'mine', r.mine,
         'available', g.quantity - r.total,
         'status', case when r.mine > 0 then 'mine' when r.total < g.quantity then 'free' else 'taken' end,
         'offers', coalesce(
           (select jsonb_agg(
              jsonb_build_object('store', s.name, 'url', o.url, 'price', o.price,
                                 'whatsapp', s.whatsapp, 'address', s.address, 'maps_url', s.maps_url)
              order by o.price nulls last, s.name)
            from public.gift_offers o join public.stores s on s.id = o.store_id
            where o.gift_id = g.id),
           '[]'::jsonb)
       ) order by g.created_at, g.id)
     from public.gifts g
     cross join lateral (
       select coalesce(sum(x.quantity), 0)::int as total,
              coalesce(sum(x.quantity) filter (where x.guest_id = u.id), 0)::int as mine
       from public.gift_reservations x
       where x.gift_id = g.id
     ) r),
    '[]'::jsonb)
  from public.guests u
  where u.token = trim(coalesce(p_token, ''));
$$;

-- 'ok', 'taken' (no quedan tantas) o 'not_found' (el token o el regalo no existen).
-- p_quantity es el total que el invitado quiere tener, no lo que suma: repetir la llamada no reserva de más.
-- "for update" pone en fila a quienes reservan el mismo regalo a la vez, así la cuenta siempre es la última.
drop function public.reserve_gift(text, uuid);
create function public.reserve_gift(p_token text, p_gift_id uuid, p_quantity integer default 1) returns text
language plpgsql volatile security definer set search_path = public, pg_temp
as $$
declare
  v_guest uuid;
  v_needed integer;
  v_others integer;
begin
  select id into v_guest from public.guests where token = trim(coalesce(p_token, ''));
  if v_guest is null then
    return 'not_found';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'invalid_quantity';
  end if;
  select quantity into v_needed from public.gifts where id = p_gift_id for update;
  if not found then
    return 'not_found';
  end if;
  select coalesce(sum(quantity), 0) into v_others
    from public.gift_reservations where gift_id = p_gift_id and guest_id <> v_guest;
  if p_quantity > v_needed - v_others then
    return 'taken';
  end if;
  insert into public.gift_reservations (gift_id, guest_id, quantity)
  values (p_gift_id, v_guest, p_quantity)
  on conflict (gift_id, guest_id) do update set quantity = excluded.quantity;
  return 'ok';
end $$;

-- Cancela toda la reserva propia. false si no había ninguna que cancelar.
create or replace function public.release_gift(p_token text, p_gift_id uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp
as $$
begin
  delete from public.gift_reservations r
   using public.guests u
   where u.token = trim(coalesce(p_token, '')) and r.gift_id = p_gift_id and r.guest_id = u.id;
  return found;
end $$;

-- ---------------------------------------------------------------------------
-- Panel

-- Igual que en 0004, más la cantidad. Sin p_quantity, un regalo nuevo pide 1 y uno existente conserva la suya.
drop function public.save_gift(uuid, text, text, numeric, text, jsonb);
create function public.save_gift(
  p_id uuid, p_name text, p_detail text, p_approx_price numeric, p_photo_path text, p_offers jsonb,
  p_quantity integer default null
) returns uuid
language plpgsql volatile set search_path = public, pg_temp
as $$
declare
  v_id uuid := p_id;
begin
  if v_id is null then
    insert into public.gifts (name, detail, approx_price, photo_path, quantity)
    values (p_name, p_detail, p_approx_price, p_photo_path, coalesce(p_quantity, 1))
    returning id into v_id;
  else
    update public.gifts
       set name = p_name, detail = p_detail, approx_price = p_approx_price, photo_path = p_photo_path,
           quantity = coalesce(p_quantity, quantity)
     where id = v_id;
    if not found then
      raise exception 'gift_not_found';
    end if;
    -- El update ya bloqueó el regalo: nadie reserva entre esta cuenta y el final.
    if (select coalesce(sum(r.quantity), 0) from public.gift_reservations r where r.gift_id = v_id)
       > (select g.quantity from public.gifts g where g.id = v_id) then
      raise exception 'quantity_below_reserved';
    end if;
  end if;

  insert into public.stores (name)
  select o.store from jsonb_to_recordset(p_offers) as o(store text)
  on conflict do nothing;

  delete from public.gift_offers where gift_id = v_id;
  insert into public.gift_offers (gift_id, store_id, url, price)
  select v_id, s.id, o.url, o.price
    from jsonb_to_recordset(p_offers) as o(store text, url text, price numeric)
    join public.stores s on lower(s.name) = lower(o.store);
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Permisos

alter table public.gift_reservations enable row level security;
revoke all on table public.gift_reservations from anon, authenticated;
-- El panel solo ve y libera reservas. Reservar es siempre con reserve_gift.
grant select, delete on table public.gift_reservations to authenticated;
create policy gift_reservations_admin_select on public.gift_reservations for select to authenticated
  using (public.is_admin());
create policy gift_reservations_admin_delete on public.gift_reservations for delete to authenticated
  using (public.is_admin());

revoke all on function public.reserve_gift(text, uuid, integer),
  public.save_gift(uuid, text, text, numeric, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.reserve_gift(text, uuid, integer) to anon, authenticated;
grant execute on function public.save_gift(uuid, text, text, numeric, text, jsonb, integer) to authenticated;
