/** Lo que el invitado puede saber de un regalo: exactamente lo que devuelve get_gifts. */
export interface Gift {
  id: string
  name: string
  detail: string | null
  approxPrice: number | null
  photoPath: string | null
  /** Unidades que se necesitan. */
  quantity: number
  /** Unidades que reservó este invitado. */
  mine: number
  /** Unidades que nadie ha reservado. */
  available: number
  /** taken: otras personas reservaron todas, sin decir quiénes. */
  status: 'free' | 'mine' | 'taken'
  offers: GiftOffer[]
}

export interface GiftOffer {
  store: string
  url: string | null
  price: number | null
  whatsapp: string | null
  address: string | null
  mapsUrl: string | null
}
