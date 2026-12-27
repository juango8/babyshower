// Textos de los regalos que comparten la página del invitado y el panel.

export interface OfferPrice {
  store: string
  price: number | null
}

export interface GiftSummary {
  approxPrice: number | null
  /** Sin ofertas es una idea general: se compra en cualquier tienda. */
  offers: OfferPrice[]
}

/** "S/ 79", "S/ 1,150.40" */
export function formatPrice(value: number): string {
  const digits = Number.isInteger(value) ? 0 : 2
  return `S/ ${value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

/** "S/ 79", "Desde S/ 189" con varias tiendas o "Aprox. S/ 60" en ideas generales. Vacío si no hay precio. */
export function priceText({ approxPrice, offers }: GiftSummary): string {
  if (offers.length === 0) return approxPrice === null ? '' : `Aprox. ${formatPrice(approxPrice)}`
  const prices = offers.map((o) => o.price).filter((p): p is number => p !== null)
  if (prices.length === 0) return ''
  return `${offers.length > 1 ? 'Desde ' : ''}${formatPrice(Math.min(...prices))}`
}

/** "Infanti", "3 tiendas" o "De cualquier tienda" */
export function storesText({ offers }: GiftSummary): string {
  if (offers.length === 0) return 'De cualquier tienda'
  return offers.length === 1 ? offers[0].store : `${offers.length} tiendas`
}

export const storeQuestion = (giftName: string) => `Hola, ¿tienen disponible este producto? ${giftName}`

export function photoUrl(path: string | null): string | null {
  return path && `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/gifts/${path}`
}
