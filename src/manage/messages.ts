// Mensajes de invitación que se envían desde el panel. No cuentan la noticia: se descubre al raspar la nube.
import { DEADLINE, SITE_URL } from '../config'

const EVENT = 'Baby shower · Sábado 23 de enero de 2027, 4:00 p. m.\nUrb. La Campiña, Socabaya, Arequipa'

export function inviteLink(token: string): string {
  return `${SITE_URL}?g=${token}`
}

export function inviteMessage(name: string, token: string): string {
  return (
    `¡Hola, ${name}!\n` +
    `Juango y Mafer tenemos una noticia y queremos celebrarla contigo.\n\n` +
    `${EVENT}\n\n` +
    `Esta es tu invitación personal. Ábrela para descubrir la sorpresa y confirmar tu asistencia:\n` +
    `${inviteLink(token)}\n\n` +
    (DEADLINE ? `Por favor confírmanos antes del ${DEADLINE}. ` : '') +
    `¡Te esperamos!`
  )
}

export function groupMessage(guests: { full_name: string; token: string }[]): string {
  const lines = guests.map((g) => `• ${g.full_name}: ${inviteLink(g.token)}`).join('\n')
  return (
    `¡Hola!\n` +
    `Juango y Mafer tenemos una noticia y queremos celebrarla con ustedes.\n\n` +
    `${EVENT}\n\n` +
    `Estas son sus invitaciones personales. Cada uno abre la suya para descubrir la sorpresa y confirmar:\n` +
    `${lines}\n\n` +
    (DEADLINE ? `Por favor confírmennos antes del ${DEADLINE}. ` : '') +
    `¡Los esperamos!`
  )
}

/** Abre WhatsApp con el número del invitado y el texto listo. */
export function waSendUrl(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`
}
