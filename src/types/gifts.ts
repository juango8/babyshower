/** Lo que el invitado puede saber de un regalo: exactamente lo que devuelve get_gifts. */
export interface Gift {
  id: string
  name: string
  detail: string | null
  approxPrice: number | null
  photoPath: string | null
  /** taken: lo reservó otra persona, sin decir quién. */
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
