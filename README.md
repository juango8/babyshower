# Invitación al baby shower

Invitación web con un enlace por persona, confirmación de asistencia y panel de invitados.
Mismo backend que `wedding-invitation`, sin servidor propio: GitHub Pages + Supabase.

| Página | Archivos | Qué hace |
|---|---|---|
| `/babyshower/?g=<token>` | `index.html`, `src/invitation/`, `src/lib/api.ts` | Invitación. Sin React ni supabase-js: solo llama a `get_guest`, `get_event_details` y `submit_rsvp`. |
| `/babyshower/manage.html` (o `#/manage`) | `manage.html`, `src/manage/` | Panel con login de Google: invitados, CSV, mensajes de WhatsApp, administradores. |

## Comandos

```
npm install
npm run dev      # http://localhost:5173/babyshower/
npm run build
npm run lint
```

## Qué editar

- `src/config.ts`: WhatsApp de contacto, fecha límite y URL pública.
- `index.html`, objeto `CONFIG`: fecha y zona general. La fecha y el lugar también van en
  `public/baby-shower.ics` (calendario de Apple, horas en UTC).
- `src/manage/messages.ts`: textos que se envían por WhatsApp.
- `docs/plantilla-invitados.csv`: ejemplo para importar invitados.

## Base de datos

El esquema está en `supabase/migrations/`. La invitación (rol `anon`) no puede leer tablas, solo ejecutar
tres funciones que piden un token. El panel depende de RLS: entra quien esté en `admins`.

El primer administrador se agrega por SQL. No subas correos a este repo, es público:

```sql
insert into public.admins (email) values ('cuenta@gmail.com');
```

El nombre del bebé, la dirección exacta, el punto del mapa y la wishlist son privados: están en `event_details`
y solo los recibe quien abre un enlace válido. Se cargan y editan en Supabase, nunca en este repo:

```sql
insert into public.event_details (baby_name, street, area, map_point, wishlist_url)
values ('Nombre', 'Calle 123', 'Sector, Urbanización', '-16.0,-71.0', 'https://...');
```

`.env` se sube a propósito: solo tiene la URL y la clave *publishable*, que son públicas.

## Login de Google (una sola vez)

1. Google Cloud, Credentials: crea un OAuth client de tipo Web con el redirect URI
   `https://dwowmakujskufdjrfjot.supabase.co/auth/v1/callback`.
2. Supabase, Authentication, Sign In / Providers: activa Google con ese Client ID y Secret, y desactiva Email.
3. Supabase, Authentication, URL Configuration: Site URL `https://juango8.github.io/babyshower/` y redirect URLs
   `https://juango8.github.io/babyshower/**` y `http://localhost:5173/**`.

## Publicación

Por ahora es manual: Actions, `Publicar en GitHub Pages`, Run workflow (antes: Settings, Pages, Source: GitHub Actions).
`keepalive.yml` consulta Supabase dos veces por semana, porque el plan gratis pausa el proyecto tras 7 días sin uso.
