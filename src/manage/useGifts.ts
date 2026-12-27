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

export interface AdminGift {
  id: string
  name: string
  detail: string | null
  approxPrice: number | null
  photoPath: string | null
  /** Solo el id: el nombre se pide al revelarlo (fetchGuestName). */
  reservedBy: string | null
  offers: AdminOffer[]
}

export interface GiftInput {
  name: string
  detail: string | null
  approxPrice: number | null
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
  reserved_by: string | null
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
        .select('id, name, detail, approx_price, photo_path, reserved_by, gift_offers(url, price, stores(name))')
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
        reservedBy: row.reserved_by,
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

  /** Libera solo la reserva que se estaba viendo, no una más nueva. */
  const releaseGift = useCallback(
    async (gift: AdminGift): Promise<boolean> => {
      if (!supabase || !gift.reservedBy) return false
      const { error } = await supabase
        .from('gifts')
        .update({ reserved_by: null })
        .eq('id', gift.id)
        .eq('reserved_by', gift.reservedBy)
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
