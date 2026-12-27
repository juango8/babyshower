// Únicas tiendas que se pueden leer. Incluye sus subdominios.
const STORES: Record<string, string> = {
  'infanti.com.pe': 'Infanti',
  'babymania.com.pe': 'Babymania',
  'babyprimeperu.com': 'Baby Prime',
  'carestino.com.pe': 'Carestino',
  'nua.pe': 'Nua',
  'maternelle.pe': 'Maternelle',
  'falabella.com.pe': 'Falabella',
  'stokke.com.pe': 'Stokke',
  'ripley.com.pe': 'Ripley',
  'cuzka.com': 'Cuzka',
}

/** Nombre de la tienda, o null si el dominio no está en la lista. */
export function storeOf(url: URL): string | null {
  const host = url.hostname
  const domain = Object.keys(STORES).find((d) => host === d || host.endsWith(`.${d}`))
  return domain ? STORES[domain] : null
}
