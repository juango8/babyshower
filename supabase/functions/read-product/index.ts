// Lee nombre, precio y foto de un producto a partir de su link. Solo para administradores.
//
// POST { url } -> { name, price, image, store }
//  * price: soles. image: data URL. Lo que no se pudo leer va en null.
//  * Errores: { error } con 400 bad_request, 401 unauthorized, 403 forbidden,
//    422 store_not_allowed, 503 store_busy (la tienda pidió esperar) o 500 server_error.

import { downloadImage, downloadPage, parseHttps, StoreBusyError } from './download.ts'
import { parseProduct } from './parse.ts'
import { storeOf } from './stores.ts'

const ORIGINS = ['https://juango8.github.io', 'http://localhost:5173']

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? ''
  const headers = {
    'access-control-allow-origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
    'access-control-allow-methods': 'POST',
    vary: 'origin',
  }
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers })

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return reply({ error: 'bad_request' }, 405)

  try {
    const auth = await checkAdmin(req.headers.get('authorization') ?? '')
    if (auth !== 'ok') return reply({ error: auth }, auth === 'forbidden' ? 403 : 401)

    const body = await req.json().catch(() => null)
    const url = typeof body?.url === 'string' && body.url.length <= 2000 ? parseHttps(body.url.trim()) : null
    if (!url) return reply({ error: 'bad_request' }, 400)
    const store = storeOf(url)
    if (!store) return reply({ error: 'store_not_allowed' }, 422)

    const page = await downloadPage(url)
    if (!page) return reply({ name: null, price: null, image: null, store })
    const { name, price, imageUrl } = parseProduct(page.html, page.url, store)
    // Hay tiendas que publican la foto con http aunque también la sirven por https.
    const photo = imageUrl && parseHttps(imageUrl.replace(/^http:/i, 'https:'), page.url)
    const image = photo ? await downloadImage(photo).catch(() => null) : null
    return reply({ name, price, image, store })
  } catch (error) {
    if (error instanceof StoreBusyError) return reply({ error: 'store_busy' }, 503)
    console.error(error)
    return reply({ error: 'server_error' }, 500)
  }
})

/** PostgREST valida la firma del JWT y is_admin() comprueba el correo contra `admins`. */
async function checkAdmin(authorization: string): Promise<'ok' | 'unauthorized' | 'forbidden'> {
  if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization)) return 'unauthorized'
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/is_admin`, {
    method: 'POST',
    headers: { authorization, apikey: publishableKey(), 'content-type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(5_000),
  })
  if (res.ok) return (await res.json()) === true ? 'ok' : 'forbidden'
  await res.body?.cancel()
  if (res.status === 401) return 'unauthorized' // también anon, que no puede ejecutar is_admin()
  if (res.status === 403) return 'forbidden'
  throw new Error(`is_admin respondió ${res.status}`)
}

function publishableKey(): string {
  const keys = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')
  return (keys && JSON.parse(keys).default) || Deno.env.get('SUPABASE_ANON_KEY') || ''
}
