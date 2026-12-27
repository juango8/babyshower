import { Buffer } from 'node:buffer'
import { storeOf } from './stores.ts'

const TIMEOUT_MS = 12_000
const MAX_BYTES = 5 * 1024 * 1024
const MAX_REDIRECTS = 5
const USER_AGENT = 'Mozilla/5.0 (compatible; read-product/1.0)'

/** La tienda pidió esperar (429): conviene reintentar, no llenar a mano. */
export class StoreBusyError extends Error {}

/** https, puerto normal y sin usuario ni contraseña en el link. */
export function parseHttps(value: string, base?: URL): URL | null {
  try {
    const url = new URL(value, base)
    return url.protocol === 'https:' && !url.port && !url.username && !url.password ? url : null
  } catch {
    return null
  }
}

/** Página del producto. Null si la tienda no deja leerla o sale de la lista de dominios. */
export async function downloadPage(url: URL): Promise<{ html: string; url: URL } | null> {
  const file = await download(url, 'text/html', (u) => Promise.resolve(storeOf(u) !== null))
  if (!file || !/^(text\/html|application\/xhtml)/i.test(file.type)) return null
  return { html: file.bytes.toString('utf8'), url: file.url }
}

/** Foto como data URL: el panel no puede bajarla directo de la tienda por CORS. */
export async function downloadImage(url: URL): Promise<string | null> {
  // Sin avif: iOS 15 no lo muestra.
  const file = await download(url, 'image/webp,image/jpeg,image/png', isPublicHost)
  const type = file && imageType(file.bytes)
  return type ? `data:${type};base64,${file.bytes.toString('base64')}` : null
}

async function download(start: URL, accept: string, isAllowed: (url: URL) => Promise<boolean>) {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  let url = start
  try {
    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      if (!(await isAllowed(url))) return null
      const res = await fetch(url, {
        redirect: 'manual',
        signal,
        headers: { 'user-agent': USER_AGENT, accept, 'accept-language': 'es-PE,es;q=0.9' },
      })
      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel()
        const next = parseHttps(res.headers.get('location') ?? '', url)
        if (!next) return null
        url = next
        continue
      }
      if (!res.ok) {
        await res.body?.cancel()
        if (res.status === 429) throw new StoreBusyError()
        return null
      }
      const bytes = await readLimited(res)
      return bytes && { bytes, url, type: res.headers.get('content-type') ?? '' }
    }
  } catch (error) {
    if (error instanceof StoreBusyError) throw error
    console.warn('No se pudo leer', url.hostname, error instanceof Error ? error.name : '')
  }
  return null
}

/** Corta la descarga al pasar el límite, sin confiar en content-length. */
async function readLimited(res: Response): Promise<Buffer | null> {
  if (!res.body) return null
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of res.body) {
    size += chunk.length
    if (size > MAX_BYTES) return null // salir del bucle cancela la descarga
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

/** El tipo sale del contenido, no de lo que declara el servidor. Sin SVG: puede llevar scripts. */
export function imageType(bytes: Buffer): string | null {
  const head = bytes.subarray(0, 12).toString('latin1')
  if (head.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (head.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (head.startsWith('RIFF') && head.endsWith('WEBP')) return 'image/webp'
  if (/^GIF8[79]a/.test(head)) return 'image/gif'
  return null
}

/** Todas las direcciones del dominio deben ser públicas. */
async function isPublicHost(url: URL): Promise<boolean> {
  const host = url.hostname
  if (host.startsWith('[') || /^[\d.]+$/.test(host)) return false
  const answers = await Promise.allSettled([Deno.resolveDns(host, 'A'), Deno.resolveDns(host, 'AAAA')])
  const ips = answers.flatMap((a) => (a.status === 'fulfilled' ? a.value : []))
  return ips.length > 0 && ips.every(isPublicIp)
}

export function isPublicIp(ip: string): boolean {
  if (ip.includes(':')) {
    // Solo unicast global (2000::/3), sin Teredo, documentación ni 6to4.
    const [first, second] = ip.split(':').map((part) => parseInt(part || '0', 16))
    if (first < 0x2000 || first > 0x3fff || first === 0x2002) return false
    return !(first === 0x2001 && (second < 0x200 || second === 0xdb8))
  }
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false
  const [a, b, c] = parts
  return !(
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b < 128) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) ||
    (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  )
}
