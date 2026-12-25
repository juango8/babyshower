-- Datos privados del evento: nombre del bebé, dirección exacta, punto del mapa y wishlist.
--
-- Solo los recibe quien abre la invitación con un token válido, y el panel si es administrador.
-- Este repo es público: los valores NO van aquí, se cargan aparte (ver README).

create table public.event_details (
  id boolean primary key default true check (id),   -- una sola fila
  baby_name text not null,
  street text not null,                             -- calle y número
  area text not null,                               -- sector y urbanización
  map_point text not null check (map_point ~ '^-?[0-9.]+,-?[0-9.]+$'),   -- latitud,longitud
  wishlist_url text not null check (wishlist_url like 'https://%')
);

create function public.get_event_details(p_token text)
returns table (baby_name text, street text, area text, map_point text, wishlist_url text)
language sql stable security definer set search_path = public, pg_temp
as $$
  select e.baby_name, e.street, e.area, e.map_point, e.wishlist_url
  from public.event_details e
  where exists (select 1 from public.guests g where g.token = trim(coalesce(p_token, '')));
$$;

alter table public.event_details enable row level security;

-- El panel solo lee. Los valores se editan en Supabase.
revoke all on table public.event_details from anon, authenticated;
grant select on table public.event_details to authenticated;
create policy event_details_admin_read on public.event_details for select to authenticated
  using (public.is_admin());

revoke all on function public.get_event_details(text) from public, anon, authenticated;
grant execute on function public.get_event_details(text) to anon, authenticated;
