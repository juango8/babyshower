import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const BUCKET = 'gifts'

export interface Store {
  id: string
  name: string
  whatsapp: string | null
  address: string | null
  maps_url: string | null
}

export interface AdminOffer {
  store: string
  url: string | null
  price: number | null
}

/** Solo el id del invitado: el nombre se pide al revelarlo (fetchGuestName). */
export interface Reservation {
  guestId: string
  quantity: number
}

export interface AdminGift {
  id: string
  name: string
  detail: string | null
  approxPrice: number | null
  photoPath: string | null
  quantity: number
  reservations: Reservation[]
  offers: AdminOffer[]
}

export interface GiftInput {
  name: string
  detail: string | null
  approxPrice: number | null
  quantity: number
  offers: AdminOffer[]
  /** Foto nueva ya reducida. null = queda la que había. */
  newPhoto: Blob | null
}

interface GiftRow {
  id: string
  name: string
  detail: string | null
  approx_price: number | null
  photo_path: string | null
  quantity: number
  gift_reservations: { guest_id: string; quantity: number; created_at: string }[]
  gift_offers: { url: string | null; price: number | null; stores: { name: string } }[]
}

/** Nombre aleatorio: la foto es pública para quien tenga su dirección. */
function randomPhotoName(): string {
  // crypto.randomUUID() no existe en iOS anterior a 15.4.
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') + '.jpg'
}

async function removePhoto(path: string | null) {
  if (supabase && path) await supabase.storage.from(BUCKET).remove([path])
}

export async function fetchGuestName(id: string): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.from('guests').select('full_name').eq('id', id).maybeSingle()
  return (data?.full_name as string | undefined) ?? null
}

/** Regalos y tiendas del panel. RLS limita todo a los administradores. Cada cambio recarga la lista. */
export function useGifts() {
  const [data, setData] = useState<{ gifts: AdminGift[]; stores: Store[] } | null>(null)
  const [loadError, setLoadError] = useState(false)

  const refresh = useCallback(async () => {
    if (!supabase) return
    setLoadError(false)
    const [gifts, stores] = await Promise.all([
      supabase
        .from('gifts')
        .select(
          'id, name, detail, approx_price, photo_path, quantity, gift_reservations(guest_id, quantity, created_at), gift_offers(url, price, stores(name))',
        )
        .order('created_at')
        .order('id'),
      supabase.from('stores').select('id, name, whatsapp, address, maps_url').order('name'),
    ])
    if (gifts.error || stores.error) {
      setLoadError(true)
      return
    }
    setData({
      gifts: (gifts.data as unknown as GiftRow[]).map((row) => ({
        id: row.id,
        name: row.name,
        detail: row.detail,
        approxPrice: row.approx_price,
        photoPath: row.photo_path,
        quantity: row.quantity,
        reservations: row.gift_reservations
          .sort((a, b) => a.created_at.localeCompare(b.created_at))
          .map((r) => ({ guestId: r.guest_id, quantity: r.quantity })),
        offers: row.gift_offers
          .map(({ url, price, stores: store }) => ({ store: store.name, url, price }))
          .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity) || a.store.localeCompare(b.store, 'es')),
      })),
      stores: stores.data as Store[],
    })
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const saveGift = useCallback(
    async (current: AdminGift | null, input: GiftInput): Promise<boolean> => {
      if (!supabase) return false
      const oldPath = current?.photoPath ?? null
      let path = oldPath
      if (input.newPhoto) {
        path = randomPhotoName()
        const { error } = await supabase.storage.from(BUCKET).upload(path, input.newPhoto, { contentType: 'image/jpeg' })
        if (error) return false
      }
      const { error } = await supabase.rpc('save_gift', {
        p_id: current?.id ?? null,
        p_name: input.name,
        p_detail: input.detail,
        p_approx_price: input.approxPrice,
        p_photo_path: path,
        p_offers: input.offers,
        p_quantity: input.quantity,
      })
      if (path !== oldPath) await removePhoto(error ? path : oldPath)
      if (error) return false
      await refresh()
      return true
    },
    [refresh],
  )

  const deleteGift = useCallback(
    async (gift: AdminGift): Promise<boolean> => {
      if (!supabase) return false
      const { error } = await supabase.from('gifts').delete().eq('id', gift.id)
      if (error) return false
      await removePhoto(gift.photoPath)
      await refresh()
      return true
    },
    [refresh],
  )

  /** Libera solo la reserva que se estaba viendo, no la de otra persona. */
  const releaseGift = useCallback(
    async (gift: AdminGift, reservation: Reservation): Promise<boolean> => {
      if (!supabase) return false
      const { error } = await supabase
        .from('gift_reservations')
        .delete()
        .eq('gift_id', gift.id)
        .eq('guest_id', reservation.guestId)
      if (error) return false
      await refresh()
      return true
    },
    [refresh],
  )

  const saveStore = useCallback(
    async (id: string, input: Omit<Store, 'id'>): Promise<'ok' | 'duplicate' | 'error'> => {
      if (!supabase) return 'error'
      const { error } = await supabase.from('stores').update(input).eq('id', id)
      if (error) return error.code === '23505' ? 'duplicate' : 'error'
      await refresh()
      return 'ok'
    },
    [refresh],
  )

  const deleteStore = useCallback(
    async (id: string): Promise<boolean> => {
      if (!supabase) return false
      const { error } = await supabase.from('stores').delete().eq('id', id)
      if (error) return false
      await refresh()
      return true
    },
    [refresh],
  )

  return {
    gifts: data?.gifts ?? [],
    stores: data?.stores ?? [],
    loading: data === null && !loadError,
    loadError,
    refresh,
    saveGift,
    deleteGift,
    releaseGift,
    saveStore,
    deleteStore,
  }
}
