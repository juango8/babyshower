import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

export interface ProductData {
  name: string | null
  price: number | null
  /** data URL */
  image: string | null
  store: string
}

export type ReadResult =
  | { kind: 'loaded'; product: ProductData }
  | { kind: 'unreadable'; store: string } // la tienda no deja leer: se completa a mano
  | { kind: 'busy'; store: string } // la tienda pidió esperar: conviene reintentar
  | { kind: 'error'; store: string }

/** Link https del producto. Acepta que lo peguen sin "https://". Null si no parece un link. */
export function parseLink(value: string): URL | null {
  const text = value.trim()
  if (!text || /\s/.test(text)) return null
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text.replace(/^http:/i, 'https:') : `https://${text}`)
    return url.protocol === 'https:' && url.hostname.includes('.') ? url : null
  } catch {
    return null
  }
}

/** Nombre provisional cuando la función no conoce la tienda: "articulo.mercadolibre.com.pe" es "Mercado Libre". */
function storeFromHost(host: string): string {
  if (/(^|\.)mercadolibre\./.test(host)) return 'Mercado Libre'
  const parts = host.replace(/^www\./, '').split('.')
  // El dominio va antes de ".com.pe", ".com" o ".pe".
  while (parts.length > 1 && /^(com|pe|net|org|store|shop|gob|edu)$/.test(parts[parts.length - 1])) parts.pop()
  const name = parts[parts.length - 1]
  return name.charAt(0).toUpperCase() + name.slice(1)
}

export async function readProduct(url: URL): Promise<ReadResult> {
  const store = storeFromHost(url.hostname)
  if (!supabase) return { kind: 'error', store }
  const { data, error } = await supabase.functions.invoke<ProductData>('read-product', { body: { url: url.href } })
  if (error || !data) {
    const status = error instanceof FunctionsHttpError ? (error.context as Response).status : 0
    if (status === 422) return { kind: 'unreadable', store }
    if (status === 503) return { kind: 'busy', store }
    return { kind: 'error', store }
  }
  const isEmpty = data.name === null && data.price === null && data.image === null
  return isEmpty ? { kind: 'unreadable', store: data.store } : { kind: 'loaded', product: data }
}
