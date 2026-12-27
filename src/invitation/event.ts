import { fetchEventDetails, fetchGifts } from '../lib/api'

// Datos privados del evento. index.html trae la versión general; esto la completa si el token es válido.
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const CITY = 'Socabaya, Arequipa'

function notice(text: string, retry = false) {
  $('lugar-aviso').hidden = !text
  $('lugar-aviso-texto').textContent = text
  $('lugar-reintentar').hidden = !retry
}

export async function loadEvent(token: string) {
  const result = token ? await fetchEventDetails(token) : ({ kind: 'invalid' } as const)
  if (result.kind === 'invalid') return notice('Para ver la dirección exacta, abre el enlace que te enviamos.')
  if (result.kind === 'error') return notice('No pudimos cargar la dirección exacta.', true)
  const { babyName, street, area, mapPoint } = result.event

  const name = $('premio-nombre')
  name.replaceChildren(
    ...babyName.split(/\s+/).map((word) => {
      const line = document.createElement('span')
      line.className = 'script'
      line.textContent = word
      return line
    }),
  )
  name.hidden = false
  $('premio-general').hidden = true

  $('lugar-calle').textContent = street
  $('lugar-zona').textContent = area
  $('lugar-zona').hidden = false
  $<HTMLAnchorElement>('mapa').href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapPoint)}`

  // Google Calendar recibe la dirección en el enlace. El .ics de Apple es un archivo público: se queda con la zona.
  const cal = $<HTMLAnchorElement>('cal')
  const url = new URL(cal.href)
  if (url.hostname === 'calendar.google.com') {
    url.searchParams.set('location', `${street}, ${area}, ${CITY}, Perú`)
    cal.href = url.href
  }

  notice('')
}

/** La tarjeta de regalos solo aparece si hay alguno cargado. */
export async function loadWishlist(token: string) {
  const result = token ? await fetchGifts(token) : null
  if (result?.kind !== 'found' || result.gifts.length === 0) return
  $<HTMLAnchorElement>('wishlist').href = `regalos.html?g=${encodeURIComponent(token)}`
  $('wishlist-tarjeta').hidden = false
}
