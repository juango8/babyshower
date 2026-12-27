import { DEADLINE, WHATSAPP_PHONE } from '../config'
import { fetchGuest, hasBackend, submitRsvp } from '../lib/api'
import type { GuestInfo } from '../types/rsvp'
import { loadEvent, loadWishlist } from './event'

// Tarjeta "¿Nos acompañas?". Los bloques viven en index.html; aquí solo se decide cuál se ve.
type View = 'cargando' | 'aviso' | 'form' | 'resumen'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const token = new URLSearchParams(location.search).get('g')?.trim() ?? ''

const form = $<HTMLFormElement>('rsvp-form')
const yes = $<HTMLButtonElement>('rsvp-si')
const no = $<HTMLButtonElement>('rsvp-no')
const text = $<HTMLTextAreaElement>('rsvp-mensaje')
const send = $<HTMLButtonElement>('rsvp-enviar')

let guest: GuestInfo | null = null
let attending: boolean | null = null

function show(view: View) {
  for (const v of ['cargando', 'aviso', 'form', 'resumen'] as const) $(`rsvp-${v}`).hidden = v !== view
}

function setWhatsapp(message: string) {
  const href = `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(message)}`
  document.querySelectorAll<HTMLAnchorElement>('.rsvp-ws').forEach((a) => (a.href = href))
}

function notice(title: string, body: string, retry = false) {
  $('rsvp-aviso-titulo').textContent = title
  $('rsvp-aviso-texto').textContent = body
  $('rsvp-reintentar').hidden = !retry
  setWhatsapp('¡Hola! Quiero confirmar mi asistencia al baby shower de Juango y Mafer.')
  show('aviso')
}

function choose(value: boolean | null) {
  attending = value
  yes.setAttribute('aria-pressed', String(value === true))
  no.setAttribute('aria-pressed', String(value === false))
  send.disabled = value === null
  $('rsvp-error').hidden = true
}

/** El cuadro crece con el texto. Oculto mide 0: hay que llamarla con el formulario visible. */
function growMessage() {
  text.style.height = 'auto'
  text.style.height = `${text.scrollHeight + text.offsetHeight - text.clientHeight}px`
}

function showForm() {
  if (!guest) return
  $('rsvp-nombre').textContent = guest.fullName
  text.value = guest.message ?? ''
  choose(guest.status === 'pending' ? null : guest.status === 'accepted')
  show('form')
  growMessage()
}

function showSummary(title: string) {
  if (!guest) return
  $('rsvp-resumen-titulo').textContent = title
  $('rsvp-resumen-texto').textContent =
    guest.status === 'accepted' ? 'Confirmaste tu asistencia. ¡Te esperamos!' : 'Nos avisaste que no podrás venir. ¡Te vamos a extrañar!'
  $('rsvp-resumen-mensaje').textContent = guest.message ? `“${guest.message}”` : ''
  show('resumen')
}

async function load() {
  if (!token || !hasBackend) {
    notice('Esta invitación es personal', 'Para confirmar, abre el enlace que te enviamos. Si no lo tienes, escríbenos.')
    return
  }
  show('cargando')
  const result = await fetchGuest(token)
  if (result.kind === 'invalid') {
    notice('No encontramos tu invitación', 'Revisa que el enlace esté completo, o escríbenos.')
  } else if (result.kind === 'error') {
    notice('No pudimos cargar tu invitación', 'Parece un problema de conexión. Inténtalo de nuevo o escríbenos.', true)
  } else {
    guest = result.guest
    $('para').textContent = `¡Hola, ${guest.fullName}!`
    if (guest.status === 'pending') showForm()
    else showSummary(`Gracias, ${guest.fullName}`)
  }
}

yes.addEventListener('click', () => choose(true))
no.addEventListener('click', () => choose(false))
text.addEventListener('input', growMessage)
addEventListener('resize', () => form.hidden || growMessage())
$('rsvp-cambiar').addEventListener('click', showForm)
for (const id of ['rsvp-reintentar', 'lugar-reintentar'])
  $(id).addEventListener('click', () => {
    void loadEvent(token)
    void loadWishlist(token)
    if (!guest) void load() // sin esto, reintentar la dirección borraría lo que se está escribiendo
  })

form.addEventListener('submit', async (e) => {
  e.preventDefault()
  if (!guest || attending === null) return
  const answer = attending
  const message = text.value.trim()
  for (const el of [yes, no, text, send]) el.disabled = true
  send.textContent = 'Enviando…'
  const result = await submitRsvp(token, answer, message)
  for (const el of [yes, no, text, send]) el.disabled = false
  send.textContent = 'Enviar respuesta'
  if (result === 'ok') {
    guest = { ...guest, status: answer ? 'accepted' : 'declined', message: message || null }
    showSummary(`¡Gracias, ${guest.fullName}!`)
  } else {
    setWhatsapp(
      `¡Hola! Soy ${guest.fullName}. ` +
        (answer ? 'Confirmo mi asistencia al baby shower.' : 'Lamentablemente no podré ir al baby shower.'),
    )
    $('rsvp-error').hidden = false
  }
})

if (DEADLINE) $('limite').textContent = `Por favor confírmanos antes del ${DEADLINE}.`
void load()
void loadEvent(token)
void loadWishlist(token)
