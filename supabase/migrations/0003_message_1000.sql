-- El mensaje para los papás admite 1000 caracteres (antes 500). Lo demás queda igual.
-- "create or replace" conserva los permisos otorgados en 0001.
create or replace function public.submit_rsvp(p_token text, p_attending boolean, p_message text default null)
returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp
as $$
begin
  if p_attending is null then
    return false;
  end if;
  update public.guests
     set status = case when p_attending then 'accepted'::public.guest_status else 'declined'::public.guest_status end,
         message = nullif(left(trim(coalesce(p_message, '')), 1000), ''),
         responded_at = now()
   where token = trim(coalesce(p_token, ''));
  return found;
end $$;
