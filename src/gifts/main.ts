import { fetchGifts, hasBackend, releaseGift, reserveGift } from '../lib/api'
import { formatPrice, photoUrl, priceText, storeQuestion, storesText } from '../lib/gifts'
import type { Gift, GiftOffer } from '../types/gifts'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const token = new URLSearchParams(location.search).get('g')?.trim() ?? ''

let gifts: Gift[] = []

// ---------------------------------------------------------------------------
// Elementos. Siempre con textContent: los textos vienen de la base.

type Child = Node | string | null

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  node.append(...children.filter((c): c is Node | string => c !== null))
  return node
}

function icon(name: string): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('class', 'i')
  svg.setAttribute('aria-hidden', 'true')
  const use = document.createElementNS(ns, 'use')
  use.setAttribute('href', `#i-${name}`)
  svg.append(use)
  return svg
}

/** La foto es decorativa: el nombre siempre va al lado. */
function photo(gift: Gift, ...extra: Child[]) {
  const url = photoUrl(gift.photoPath)
  const box = el('span', 'foto')
  if (url) {
    const img = el('img', '')
    img.alt = ''
    img.loading = 'lazy'
    img.onerror = () => img.replaceWith(icon('gift'))
    img.src = url
    box.append(img)
  } else {
    box.append(icon('gift'))
  }
  box.append(...extra.filter((c): c is Node | string => c !== null))
  return box
}

function button(className: string, text: string, onClick: (button: HTMLButtonElement) => void) {
  const node = el('button', className, text)
  node.type = 'button'
  node.addEventListener('click', () => onClick(node))
  return node
}

// ---------------------------------------------------------------------------
// Catálogo

type View = 'cargando' | 'aviso' | 'lista'

function show(view: View) {
  for (const v of ['cargando', 'aviso', 'lista'] as const) $(v).hidden = v !== view
  $('intro').hidden = view === 'aviso'
}

function notice(title: string, body: string, retry = false) {
  $('aviso-titulo').textContent = title
  $('aviso-texto').textContent = body
  $('reintentar').hidden = !retry
  show('aviso')
}

/** El precio es de una unidad: se aclara cuando se piden varias. */
const each = (gift: Gift) => (gift.quantity > 1 ? ' c/u' : '')
const remainingText = ({ available, quantity }: Gift) => `${available === 1 ? 'Falta' : 'Faltan'} ${available} de ${quantity}`

function card(gift: Gift): HTMLLIElement {
  const price = priceText(gift)
  const data = el(
    'span',
    'datos',
    el('span', 'nombre', gift.name),
    price ? el('span', 'precio', price + each(gift)) : null,
    el('span', 'tienda', storesText(gift)),
    gift.quantity > 1 && gift.available > 0 ? el('span', 'faltan', remainingText(gift)) : null,
  )
  if (gift.status === 'taken') {
    return el('li', '', el('div', 'regalo reservado', photo(gift, el('span', 'estado', 'Reservado')), data))
  }
  const mine = gift.status === 'mine'
  const open = button(`regalo${mine ? ' mio' : ''}`, '', () => openSheet(gift.id))
  open.dataset.id = gift.id
  open.setAttribute('aria-haspopup', 'dialog')
  open.append(photo(gift, mine ? el('span', 'insignia', gift.quantity > 1 ? `Reservaste ${gift.mine}` : 'Es tuyo') : null), data)
  return el('li', '', open)
}

function renderList() {
  if (gifts.length === 0) return notice('Todavía no hay regalos', 'Estamos armando la lista. Vuelve a mirar en unos días.')
  $('lista').replaceChildren(...gifts.map(card))
  show('lista')
}

async function load() {
  if (!token || !hasBackend) {
    return notice('Esta lista es personal', 'Para ver los regalos, abre el enlace de tu invitación.')
  }
  show('cargando')
  const result = await fetchGifts(token)
  if (result.kind === 'invalid') {
    notice('No encontramos tu invitación', 'Revisa que el enlace esté completo.')
  } else if (result.kind === 'error') {
    notice('No pudimos cargar los regalos', 'Parece un problema de conexión.', true)
  } else {
    gifts = result.gifts
    renderList()
  }
}

/** Actualiza sin tapar lo que se está viendo. Si falla, queda la lista que había. */
async function refresh() {
  const result = await fetchGifts(token)
  if (result.kind !== 'found') return
  gifts = result.gifts
  renderList()
}

/** Refleja una reserva propia ya guardada, sin esperar a recargar la lista. */
function setMine(id: string, mine: number) {
  gifts = gifts.map((g) => {
    if (g.id !== id) return g
    const available = g.available + g.mine - mine
    return { ...g, mine, available, status: mine > 0 ? 'mine' : available > 0 ? 'free' : 'taken' }
  })
  renderList()
}

// ---------------------------------------------------------------------------
// Detalle: hoja modal. Sin <dialog>, que no existe en iOS anterior a 15.4.

const backdrop = $('fondo')
const sheet = $('hoja')
let openId: string | null = null
let chosen = 1 // unidades marcadas en la hoja
let scrollTop = 0

function openSheet(id: string) {
  const gift = gifts.find((g) => g.id === id)
  if (!gift) return
  openId = id
  chosen = Math.max(gift.mine, 1)
  renderSheet(gift)
  $('hoja-cuerpo').scrollTop = 0
  scrollTop = window.scrollY
  document.body.style.top = `-${scrollTop}px`
  document.body.classList.add('fijo')
  $('pagina').setAttribute('aria-hidden', 'true')
  backdrop.hidden = false
  sheet.focus()
}

function closeSheet() {
  if (openId === null) return
  const id = openId
  openId = null
  backdrop.hidden = true
  $('pagina').removeAttribute('aria-hidden')
  document.body.classList.remove('fijo')
  document.body.style.top = ''
  window.scrollTo(0, scrollTop)
  // El foco vuelve a la tarjeta. Si ya no se puede abrir, queda en la lista.
  const opener = document.querySelector<HTMLElement>(`[data-id="${id}"]`)
  opener?.focus({ preventScroll: true })
}

function link(className: string, href: string, iconName: string, text: string) {
  const a = el('a', className, icon(iconName), el('span', '', text))
  a.href = href
  a.target = '_blank'
  a.rel = 'noopener'
  return a
}

/** Cada tienda es un puesto: el toldo lleva el nombre y el precio, y debajo van solo sus acciones. */
function offerBlock(gift: Gift, offer: GiftOffer) {
  const buy = offer.url ? link('comprar', offer.url, 'cart', 'Comprar en la web') : null
  buy?.setAttribute('aria-label', `Comprar en la web de ${offer.store}`)
  const map = offer.address && offer.mapsUrl ? link('accion', offer.mapsUrl, 'pin', 'Cómo llegar') : null
  map?.setAttribute('aria-label', `Cómo llegar a ${offer.store}`)
  const chat = offer.whatsapp
    ? link('accion', `https://wa.me/${offer.whatsapp}?text=${encodeURIComponent(storeQuestion(gift.name))}`, 'chat', 'Dudas por WhatsApp')
    : null
  chat?.setAttribute('aria-label', `Dudas por WhatsApp a ${offer.store}`)
  return el(
    'section',
    'puesto',
    el('div', 'toldo', el('h4', '', offer.store), offer.price === null ? null : el('span', '', formatPrice(offer.price) + each(gift))),
    el(
      'div',
      'puesto-cuerpo',
      el('p', '', offer.address ?? 'Solo online'),
      buy,
      map || chat ? el('div', 'acciones', map, chat) : null,
    ),
  )
}

/** Menos, número y más. El tope son las libres y las que ya son del invitado. */
function quantityPicker(gift: Gift, onChange: () => void) {
  const max = gift.available + gift.mine
  const value = el('output', '', String(chosen))
  const step = (delta: number, name: string, label: string) => {
    const node = button('paso', '', () => {
      chosen = Math.min(max, Math.max(1, chosen + delta))
      update()
    })
    node.append(icon(name))
    node.setAttribute('aria-label', label)
    return node
  }
  const less = step(-1, 'minus', 'Uno menos')
  const more = step(1, 'plus', 'Uno más')
  const update = () => {
    value.textContent = String(chosen)
    // aria-disabled y no disabled: el botón no pierde el foco al llegar al tope.
    less.setAttribute('aria-disabled', String(chosen <= 1))
    more.setAttribute('aria-disabled', String(chosen >= max))
    onChange()
  }
  update()
  const title = el('span', '', el('b', '', '¿Cuántos quieres regalar?'), gift.available > 0 ? remainingText(gift) : 'No quedan más')
  const box = el('div', 'cantidad', title, el('div', 'pasos', less, value, more))
  box.setAttribute('role', 'group')
  box.setAttribute('aria-label', '¿Cuántos quieres regalar?')
  return box
}

function footer(gift: Gift): HTMLElement[] {
  const mine = gift.status === 'mine'
  const several = gift.quantity > 1
  const cancelLink = button('enlace', 'Cancelar mi reserva', (b) => void cancel(gift.id, b))
  if (mine && !several) return [cancelLink]

  const save = button('btn', 'Reservar este regalo', (b) => void reserve(gift.id, b))
  const hint = el('p', '', 'Resérvalo antes de comprarlo, para que no se repita.')
  if (!several) return [save, hint]

  const picker = quantityPicker(gift, () => {
    save.textContent = mine ? `Cambiar a ${chosen}` : `Reservar ${chosen}`
    save.hidden = mine && chosen === gift.mine
  })
  return mine ? [picker, save, cancelLink] : [picker, save, hint]
}

function renderSheet(gift: Gift) {
  const price = priceText(gift)
  const name = el('h2', '', gift.name)
  name.id = 'hoja-nombre'
  const mine = gift.status === 'mine'
  const banner = mine
    ? el('p', 'franja', gift.quantity > 1 ? `Reservaste ${gift.mine} de ${gift.quantity}. ¡Gracias!` : 'Reservado para ti. ¡Gracias!')
    : null
  banner?.setAttribute('role', 'status')
  const blocks: (HTMLElement | null)[] = [
    el('div', 'resumen', photo(gift), el('div', '', name, price ? el('b', '', price + each(gift)) : null, gift.detail ? el('p', '', gift.detail) : null)),
    banner,
    el('h3', '', 'Dónde comprarlo'),
    ...(gift.offers.length > 0
      ? gift.offers.map((offer) => offerBlock(gift, offer))
      : [el('p', '', 'En la tienda que prefieras. Llévalo al baby shower.')]),
  ]
  $('hoja-cuerpo').replaceChildren(...blocks.filter((b): b is HTMLElement => b !== null))
  $('hoja-pie').replaceChildren(...footer(gift))
}

/** El regalo ya no se puede reservar: se explica en la hoja y la lista de atrás se actualiza. */
function renderGone(text: string) {
  const banner = el('p', 'franja arena', text)
  banner.setAttribute('role', 'alert')
  const summary = document.querySelector('#hoja-cuerpo .resumen')
  $('hoja-cuerpo').replaceChildren(...(summary ? [summary, banner] : [banner]))
  const other = button('btn', 'Ver otros regalos', closeSheet)
  $('hoja-pie').replaceChildren(other)
  other.focus()
}

function footerError(text: string) {
  $('hoja-pie').querySelector('.error')?.remove()
  const error = el('p', 'error', text)
  error.setAttribute('role', 'alert')
  $('hoja-pie').prepend(error)
}

/** Vuelve a dibujar la hoja, si el invitado no la cerró ni abrió otra mientras tanto. */
function redraw(id: string) {
  const gift = gifts.find((g) => g.id === id)
  if (openId !== id || !gift) return
  chosen = Math.max(gift.mine, 1)
  renderSheet(gift)
  $('hoja-cuerpo').scrollTop = 0
  sheet.focus()
}

async function reserve(id: string, pressed: HTMLButtonElement) {
  const quantity = chosen
  const label = pressed.textContent
  // Mientras se guarda no se puede cambiar la cantidad ni cancelar.
  const controls = $('hoja-pie').querySelectorAll('button')
  controls.forEach((b) => (b.disabled = true))
  pressed.textContent = 'Reservando…'
  const result = await reserveGift(token, id, quantity)
  if (result === 'ok') {
    setMine(id, quantity)
    redraw(id)
    return refresh()
  }
  if (result === 'error') {
    controls.forEach((b) => (b.disabled = false))
    pressed.textContent = label
    if (openId === id) footerError('No pudimos guardar tu reserva. Revisa tu conexión e inténtalo de nuevo.')
    return
  }
  await refresh()
  if (openId !== id) return
  const gift = gifts.find((g) => g.id === id)
  const left = gift ? gift.available + gift.mine : 0
  if (result === 'taken' && left > 0) {
    // Quedan menos de las que pidió, o alguien acaba de liberar: puede volver a intentarlo.
    redraw(id)
    footerError(`Otra persona reservó un momento antes. ${left < quantity ? `Ahora puedes reservar hasta ${left}.` : 'Inténtalo de nuevo.'}`)
    return
  }
  renderGone(
    result === 'taken'
      ? 'Otra persona lo reservó un momento antes. Elige otro regalo.'
      : 'Este regalo ya no está en la lista. Elige otro.',
  )
}

async function cancel(id: string, pressed: HTMLButtonElement) {
  const controls = $('hoja-pie').querySelectorAll('button')
  controls.forEach((b) => (b.disabled = true))
  pressed.textContent = 'Cancelando…'
  if (await releaseGift(token, id)) {
    setMine(id, 0)
    redraw(id)
    return refresh()
  }
  controls.forEach((b) => (b.disabled = false))
  pressed.textContent = 'Cancelar mi reserva'
  if (openId === id) footerError('No pudimos cancelar tu reserva. Revisa tu conexión e inténtalo de nuevo.')
}

$('cerrar').addEventListener('click', closeSheet)
backdrop.addEventListener('click', (e) => e.target === backdrop && closeSheet())
document.addEventListener('keydown', (e) => {
  if (openId === null) return
  if (e.key === 'Escape') return closeSheet()
  if (e.key !== 'Tab') return
  // El foco no sale de la hoja.
  const items = [...sheet.querySelectorAll<HTMLElement>('a[href],button:not(:disabled)')]
  const first = items[0]
  const last = items[items.length - 1]
  const active = document.activeElement
  if (e.shiftKey && (active === first || active === sheet)) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && (active === last || !sheet.contains(active))) {
    e.preventDefault()
    first.focus()
  }
})

$('reintentar').addEventListener('click', () => void load())
if (token) $<HTMLAnchorElement>('volver').href = `./?g=${encodeURIComponent(token)}`
void load()
