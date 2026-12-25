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
    const rows = await rpc<
      { baby_name: string; street: string; area: string; map_point: string; wishlist_url: string }[]
    >('get_event_details', { p_token: token })
    if (rows.length === 0) return { kind: 'invalid' }
    const { baby_name, street, area, map_point, wishlist_url } = rows[0]
    return { kind: 'found', event: { babyName: baby_name, street, area, mapPoint: map_point, wishlistUrl: wishlist_url } }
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
