import type { Gift } from '../types/gifts'
import type { EventDetails, GuestInfo, GuestStatus } from '../types/rsvp'

// La invitación usa fetch directo a los RPC: así no carga supabase-js en el celular del invitado.
const URL_BASE = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
const TIMEOUT_MS = 8000

/** false si el sitio se compiló sin las variables de Supabase. */
export const hasBackend = Boolean(URL_BASE && KEY)

async function rpc<T>(name: string, body: Record<string, unknown>): Promise<T> {
  // AbortSignal.timeout() no existe en iOS 15.
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(`${URL_BASE}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: KEY!, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: abort.signal,
    })
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`)
    return (await res.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

export type GuestLookup =
  | { kind: 'found'; guest: GuestInfo }
  | { kind: 'invalid' } // el token no existe (distinto de una falla de red)
  | { kind: 'error' }

export async function fetchGuest(token: string): Promise<GuestLookup> {
  try {
    const rows = await rpc<{ full_name: string; status: GuestStatus; message: string | null }[]>('get_guest', {
      p_token: token,
    })
    if (rows.length === 0) return { kind: 'invalid' }
    const { full_name, status, message } = rows[0]
    return { kind: 'found', guest: { fullName: full_name, status, message } }
  } catch {
    return { kind: 'error' }
  }
}

export type EventLookup = { kind: 'found'; event: EventDetails } | { kind: 'invalid' } | { kind: 'error' }

export async function fetchEventDetails(token: string): Promise<EventLookup> {
  try {
    const rows = await rpc<{ baby_name: string; street: string; area: string; map_point: string }[]>(
      'get_event_details',
      { p_token: token },
    )
    if (rows.length === 0) return { kind: 'invalid' }
    const { baby_name, street, area, map_point } = rows[0]
    return { kind: 'found', event: { babyName: baby_name, street, area, mapPoint: map_point } }
  } catch {
    return { kind: 'error' }
  }
}

export type SubmitResult = 'ok' | 'not_found' | 'error'

export async function submitRsvp(token: string, attending: boolean, message: string): Promise<SubmitResult> {
  try {
    const saved = await rpc<boolean>('submit_rsvp', {
      p_token: token,
      p_attending: attending,
      p_message: message.trim() || null,
    })
    return saved ? 'ok' : 'not_found'
  } catch {
    return 'error'
  }
}

// ---------------------------------------------------------------------------
// Lista de regalos

interface GiftRow {
  id: string
  name: string
  detail: string | null
  approx_price: number | null
  photo_path: string | null
  quantity: number
  mine: number
  available: number
  status: Gift['status']
  offers: {
    store: string
    url: string | null
    price: number | null
    whatsapp: string | null
    address: string | null
    maps_url: string | null
  }[]
}

export type GiftsLookup = { kind: 'found'; gifts: Gift[] } | { kind: 'invalid' } | { kind: 'error' }

export async function fetchGifts(token: string): Promise<GiftsLookup> {
  try {
    const rows = await rpc<GiftRow[] | null>('get_gifts', { p_token: token })
    if (rows === null) return { kind: 'invalid' }
    const gifts = rows.map(({ approx_price, photo_path, offers, ...gift }) => ({
      ...gift,
      approxPrice: approx_price,
      photoPath: photo_path,
      offers: offers.map(({ maps_url, ...offer }) => ({ ...offer, mapsUrl: maps_url })),
    }))
    return { kind: 'found', gifts }
  } catch {
    return { kind: 'error' }
  }
}

export type ReserveResult = 'ok' | 'taken' | 'not_found' | 'error'

/** quantity es el total que el invitado quiere tener reservado, no lo que se suma. */
export async function reserveGift(token: string, giftId: string, quantity: number): Promise<ReserveResult> {
  try {
    return await rpc<Exclude<ReserveResult, 'error'>>('reserve_gift', {
      p_token: token,
      p_gift_id: giftId,
      p_quantity: quantity,
    })
  } catch {
    return 'error'
  }
}

/** false si no se pudo contactar al servidor. Si la reserva ya no existía, el resultado es el mismo: está libre. */
export async function releaseGift(token: string, giftId: string): Promise<boolean> {
  try {
    await rpc<boolean>('release_gift', { p_token: token, p_gift_id: giftId })
    return true
  } catch {
    return false
  }
}
