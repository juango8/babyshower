-- Lista de regalos con reserva: tiendas, regalos, ofertas, fotos y funciones.
--
-- Modelo de seguridad, igual que en 0001:
--  * anon (la página de regalos) no lee tablas. Solo ejecuta get_gifts, reserve_gift y release_gift,
--    que piden el token del invitado. Ninguna devuelve quién reservó un regalo.
--  * authenticated (el panel) llega a las tablas y a las fotos solo si is_admin().
-- Este repo es público: los regalos y las tiendas se cargan desde el panel, no aquí.

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = trim(name) and name <> ''),
  whatsapp text check (whatsapp ~ '^[0-9]{8,15}$'),          -- con código de país, ej. 51987654321
  address text check (trim(address) <> ''),
  maps_url text check (maps_url like 'https://%')
);
-- "Infanti" e "infanti" son la misma tienda.
create unique index stores_name_key on public.stores (lower(name));

create table public.gifts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = trim(name) and name <> ''),
  detail text check (trim(detail) <> ''),
  approx_price numeric(10, 2) check (approx_price > 0),      -- solo para ideas generales
  photo_path text check (photo_path ~ '^[0-9a-f]{32}\.jpg$'),   -- archivo del bucket gifts
  reserved_by uuid references public.guests (id) on delete set null,
  created_at timestamptz not null default now()
);
create index gifts_reserved_by_idx on public.gifts (reserved_by);

-- Un regalo sin ofertas es una idea general: se compra en cualquier tienda.
create table public.gift_offers (
  gift_id uuid not null references public.gifts (id) on delete cascade,
  store_id uuid not null references public.stores (id),
  url text check (url like 'https://%'),
  price numeric(10, 2) check (price > 0),
  primary key (gift_id, store_id)
);
create index gift_offers_store_id_idx on public.gift_offers (store_id);

-- ---------------------------------------------------------------------------
-- Funciones públicas

-- null si el token no existe; [] si todavía no hay regalos.
create function public.get_gifts(p_token text) returns jsonb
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
         'status', case when g.reserved_by is null then 'free' when g.reserved_by = u.id then 'mine' else 'taken' end,
         'offers', coalesce(
           (select jsonb_agg(
              jsonb_build_object('store', s.name, 'url', o.url, 'price', o.price,
                                 'whatsapp', s.whatsapp, 'address', s.address, 'maps_url', s.maps_url)
              order by o.price nulls last, s.name)
            from public.gift_offers o join public.stores s on s.id = o.store_id
            where o.gift_id = g.id),
           '[]'::jsonb)
       ) order by g.created_at, g.id)
     from public.gifts g),
    '[]'::jsonb)
  from public.guests u
  where u.token = trim(coalesce(p_token, ''));
$$;

-- 'ok', 'taken' o 'not_found' (el token o el regalo no existen).
-- Un solo update condicional: si dos personas reservan a la vez, la segunda espera a la primera y ya no cumple
-- la condición. Repetir la reserva propia da 'ok', por si se perdió la respuesta anterior.
create function public.reserve_gift(p_token text, p_gift_id uuid) returns text
language plpgsql volatile security definer set search_path = public, pg_temp
as $$
declare
  v_guest uuid;
begin
  select id into v_guest from public.guests where token = trim(coalesce(p_token, ''));
  if v_guest is null then
    return 'not_found';
  end if;
  update public.gifts set reserved_by = v_guest
   where id = p_gift_id and (reserved_by is null or reserved_by = v_guest);
  if found then
    return 'ok';
  end if;
  return case when exists (select 1 from public.gifts where id = p_gift_id) then 'taken' else 'not_found' end;
end $$;

-- Cancela solo la reserva propia. false si no había ninguna que cancelar.
create function public.release_gift(p_token text, p_gift_id uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp
as $$
begin
  update public.gifts g set reserved_by = null
    from public.guests u
   where u.token = trim(coalesce(p_token, '')) and g.id = p_gift_id and g.reserved_by = u.id;
  return found;
end $$;

-- ---------------------------------------------------------------------------
-- Panel

-- Guarda el regalo con sus ofertas en una sola transacción y crea las tiendas que falten.
-- Sin "security definer": se aplican las políticas RLS de quien la llama. No toca la reserva.
-- p_offers: [{ "store": "Infanti", "url": "https://...", "price": 199 }]
create function public.save_gift(
  p_id uuid, p_name text, p_detail text, p_approx_price numeric, p_photo_path text, p_offers jsonb
) returns uuid
language plpgsql volatile set search_path = public, pg_temp
as $$
declare
  v_id uuid := p_id;
begin
  if v_id is null then
    insert into public.gifts (name, detail, approx_price, photo_path)
    values (p_name, p_detail, p_approx_price, p_photo_path)
    returning id into v_id;
  else
    update public.gifts
       set name = p_name, detail = p_detail, approx_price = p_approx_price, photo_path = p_photo_path
     where id = v_id;
    if not found then
      raise exception 'gift_not_found';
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

alter table public.stores enable row level security;
alter table public.gifts enable row level security;
alter table public.gift_offers enable row level security;

revoke all on table public.stores, public.gifts, public.gift_offers from anon, authenticated;
grant select, insert, update, delete on table public.stores, public.gifts, public.gift_offers to authenticated;

create policy stores_admin_all on public.stores for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy gifts_admin_all on public.gifts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy gift_offers_admin_all on public.gift_offers for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on function public.get_gifts(text), public.reserve_gift(text, uuid), public.release_gift(text, uuid),
  public.save_gift(uuid, text, text, numeric, text, jsonb) from public, anon, authenticated;
grant execute on function public.get_gifts(text), public.reserve_gift(text, uuid), public.release_gift(text, uuid)
  to anon, authenticated;
grant execute on function public.save_gift(uuid, text, text, numeric, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Fotos: cualquiera con la dirección puede ver una, pero el nombre es aleatorio y solo un administrador las lista.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gifts', 'gifts', true, 1048576, array['image/jpeg']);

create policy gifts_photos_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'gifts' and public.is_admin());
create policy gifts_photos_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'gifts' and public.is_admin());
create policy gifts_photos_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'gifts' and public.is_admin());
