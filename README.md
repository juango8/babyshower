# Invitación al baby shower

Invitación web con un enlace por persona, confirmación de asistencia y panel de invitados.
Lista de regalos con reserva. Mismo backend que `wedding-invitation`, sin servidor propio: GitHub Pages + Supabase.

| Página | Archivos | Qué hace |
|---|---|---|
| `/babyshower/?g=<token>` | `index.html`, `src/invitation/`, `src/lib/api.ts` | Invitación. Sin React ni supabase-js: solo llama a `get_guest`, `get_event_details`, `get_gifts` y `submit_rsvp`. |
| `/babyshower/regalos.html?g=<token>` | `regalos.html`, `src/gifts/`, `src/lib/gifts.ts` | Regalos: el invitado reserva las unidades que quiera o cancela su reserva. Tampoco usa React ni supabase-js. |
| `/babyshower/manage.html` (o `#/manage`) | `manage.html`, `src/manage/` | Panel con login de Google: invitados, CSV, mensajes de WhatsApp, regalos, tiendas, administradores. |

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

El esquema está en `supabase/migrations/`. La invitación y los regalos (rol `anon`) no pueden leer
tablas, solo ejecutar funciones que piden un token. El panel depende de RLS: entra quien esté en `admins`.

El primer administrador se agrega por SQL. No subas correos a este repo, es público:

```sql
insert into public.admins (email) values ('cuenta@gmail.com');
```

El nombre del bebé, la dirección exacta y el punto del mapa son privados: están en `event_details` y solo los recibe quien abre un enlace válido. Se cargan y editan en Supabase, nunca en este repo (`wishlist_url` ya no se usa, pero es obligatoria):

```sql
insert into public.event_details (baby_name, street, area, map_point, wishlist_url)
values ('Nombre', 'Calle 123', 'Sector, Urbanización', '-16.0,-71.0', 'https://...');
```

`.env` se sube a propósito: solo tiene la URL y la clave *publishable*, que son públicas.

## Regalos

Se cargan en el panel, pestaña Regalos. Si no hay ninguno, la invitación no muestra la tarjeta.

- `stores`, `gifts` y `gift_offers`: una tienda se guarda una vez y sirve para todos los regalos. Un regalo sin
  ofertas es una idea general, que se compra en cualquier tienda.
- Un regalo puede pedir varias unidades (`gifts.quantity`). Cada invitado reserva las que quiera y se guardan en
  `gift_reservations`. `reserve_gift` bloquea el regalo mientras cuenta: aunque reserven a la vez, nunca se pasa de la cantidad.
  El invitado ve "Faltan 3 de 4" o "Reservado", nunca quién reservó. En el panel el nombre está oculto hasta tocar el ojo.
- Las fotos van reducidas al bucket `gifts`, con nombre aleatorio. El panel borra las que dejan de usarse.

La función `read-product` (`supabase/functions/`) lee nombre, precio y foto desde el link de la tienda. Solo la puede
usar un administrador y solo lee las tiendas de `stores.ts`. Ripley y Mercado Libre no dejan leer: se guarda el link
y lo demás se completa a mano. Falabella y Cuzka tienen reglas propias en `parse.ts`, porque sus datos estándar
traen un precio distinto del que se paga.

## Probar sin tocar la base real

`npm run dev` usa el Supabase real. Para probar con uno local hace falta Docker:

```
npx supabase start       # aplica las migraciones y sirve read-product
VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_ANON_KEY=<PUBLISHABLE_KEY> npm run dev -- --port 5174
npx supabase stop
```

La clave local la muestra `npx supabase status`. Si cambias `read-product`, reinicia Supabase para que tome el cambio.

## Login de Google (una sola vez)

1. Google Cloud, Credentials: crea un OAuth client de tipo Web con el redirect URI
   `https://dwowmakujskufdjrfjot.supabase.co/auth/v1/callback`.
2. Supabase, Authentication, Sign In / Providers: activa Google con ese Client ID y Secret, y desactiva Email.
3. Supabase, Authentication, URL Configuration: Site URL `https://juango8.github.io/babyshower/` y redirect URLs
   `https://juango8.github.io/babyshower/**` y `http://localhost:5173/**`.

## Publicación

Si hay cambios en Supabase, van antes que el sitio: primero la migración nueva, después `read-product` y al final la página.

Por ahora es manual: Actions, `Publicar en GitHub Pages`, Run workflow (antes: Settings, Pages, Source: GitHub Actions).
`keepalive.yml` consulta Supabase dos veces por semana, porque el plan gratis pausa el proyecto tras 7 días sin uso.
