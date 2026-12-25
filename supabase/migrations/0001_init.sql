-- Baby shower: tabla de invitados, funciones públicas y permisos.
--
-- Modelo de seguridad:
--  * anon (la invitación) NO tiene acceso a las tablas. Solo puede ejecutar get_guest y submit_rsvp,
--    que buscan una única fila por su token. Nadie puede listar a los invitados.
--  * authenticated (el panel) llega a las tablas solo si su correo de Google está en `admins` (RLS).
--  * Los correos de los administradores se insertan aparte (ver README): este repo es público.

create extension if not exists pgcrypto with schema extensions;

create type public.guest_status as enum ('pending', 'accepted', 'declined');

create table public.guests (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,                 -- código del enlace ?g=<token>, lo genera el trigger
  full_name text not null check (length(trim(full_name)) > 0),
  phone text,                                 -- con código de país, ej. 51987654321
  group_label text,                           -- ej. "Familia Pérez"
  status public.guest_status not null default 'pending',
  message text,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.admins (
  email text primary key
);

-- ---------------------------------------------------------------------------
-- Triggers

-- 10 caracteres, sin los que se confunden (0/O, 1/l/I, i, o).
create function public.gen_guest_token() returns text
language plpgsql volatile security definer set search_path = public, pg_temp
as $$
declare
  alphabet constant text := '23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ';
  result text;
begin
  loop
    select string_agg(substr(alphabet, (get_byte(extensions.gen_random_bytes(1), 0) % length(alphabet)) + 1, 1), '')
      into result
      from generate_series(1, 10);
    exit when not exists (select 1 from public.guests where token = result);
  end loop;
  return result;
end $$;

create function public.set_guest_token() returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if new.token is null or length(trim(new.token)) = 0 then
    new.token := public.gen_guest_token();
  end if;
  return new;
end $$;

create trigger guests_set_token before insert on public.guests
  for each row execute function public.set_guest_token();

create function public.set_updated_at() returns trigger
language plpgsql set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger guests_set_updated_at before update on public.guests
  for each row execute function public.set_updated_at();

create function public.normalize_admin_email() returns trigger
language plpgsql set search_path = public, pg_temp
as $$
begin
  new.email := lower(trim(new.email));
  return new;
end $$;

create trigger admins_normalize_email before insert or update on public.admins
  for each row execute function public.normalize_admin_email();

-- ---------------------------------------------------------------------------
-- Funciones públicas

create function public.get_guest(p_token text)
returns table (full_name text, status public.guest_status, message text)
language sql stable security definer set search_path = public, pg_temp
as $$
  select g.full_name, g.status, g.message
  from public.guests g
  where g.token = trim(coalesce(p_token, ''));
$$;

-- Devuelve false si el token no existe.
create function public.submit_rsvp(p_token text, p_attending boolean, p_message text default null)
returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp
as $$
begin
  if p_attending is null then
    return false;
  end if;
  update public.guests
     set status = case when p_attending then 'accepted'::public.guest_status else 'declined'::public.guest_status end,
         message = nullif(left(trim(coalesce(p_message, '')), 500), ''),
         responded_at = now()
   where token = trim(coalesce(p_token, ''));
  return found;
end $$;

-- El panel la usa para decidir qué mostrar. La protección real son las políticas RLS.
create function public.is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.admins a
    where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ---------------------------------------------------------------------------
-- Permisos

alter table public.guests enable row level security;
alter table public.admins enable row level security;

revoke all on table public.guests, public.admins from anon, authenticated;
grant select, insert, update, delete on table public.guests to authenticated;
grant select, insert, delete on table public.admins to authenticated;

create policy guests_admin_all on public.guests for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy admins_admin_read on public.admins for select to authenticated
  using (public.is_admin());
create policy admins_admin_insert on public.admins for insert to authenticated
  with check (public.is_admin());
-- Nadie puede quitarse a sí mismo, así el panel nunca queda sin administrador.
create policy admins_admin_delete on public.admins for delete to authenticated
  using (public.is_admin() and email <> lower(coalesce(auth.jwt() ->> 'email', '')));

-- Supabase da EXECUTE a anon y authenticated por defecto: se quita todo y se otorga lo justo.
revoke all on function public.gen_guest_token(), public.set_guest_token(), public.set_updated_at(),
  public.normalize_admin_email(), public.get_guest(text), public.submit_rsvp(text, boolean, text),
  public.is_admin() from public, anon, authenticated;
grant usage on schema public to anon, authenticated;
grant execute on function public.get_guest(text), public.submit_rsvp(text, boolean, text) to anon, authenticated;
grant execute on function public.is_admin() to authenticated;
