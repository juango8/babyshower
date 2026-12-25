# CLAUDE.md

Invitación al baby shower de Juango y Mafer (23 ene 2027) con panel de invitados. Lee `README.md` para la
arquitectura, los comandos y la configuración de Supabase y Google.

- Todo el texto visible va en español. Sin emojis y sin azul: solo salvia, marrón y arena. Iconos en SVG.
- Los mensajes de WhatsApp no cuentan que es niño: se descubre al raspar la nube.
- `npm run dev` usa el Supabase real (`.env`): lo que se confirme en local queda guardado.
- El repo es público: no subas correos, teléfonos de invitados, el nombre del bebé, la dirección exacta, la wishlist ni la clave secret de Supabase.
- Cambios de base de datos: una migración nueva en `supabase/migrations/`, sin editar las ya aplicadas.
- No hay tests automáticos. Verifica con `npm run build` y `npm run lint`.
- La publicación es manual hasta que Juango apruebe la revisión en local (`deploy.yml`, solo `workflow_dispatch`).
