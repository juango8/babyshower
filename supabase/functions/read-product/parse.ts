export interface ProductData {
  name: string | null
  price: number | null
  imageUrl: string | null
}

type Json = Record<string, unknown>

/** Lee el producto de la página. Lo que no se encuentra queda en null: nunca se adivina. */
export function parseProduct(html: string, pageUrl: URL, store: string): ProductData {
  const product = findProduct(html, pageUrl)
  const meta = readMeta(html)
  const metaPrice = priceFrom(
    meta['product:sale_price:amount'] ?? meta['product:price:amount'] ?? meta['og:price:amount'],
    meta['product:sale_price:currency'] ?? meta['product:price:currency'] ?? meta['og:price:currency'],
  )
  // En la portada o en una categoría, og:title es el nombre de la tienda, no el de un producto.
  const isProductPage = product !== null || metaPrice !== null || /^(og:)?product/i.test(meta['og:type'] ?? '')
  if (!isProductPage) return { name: null, price: null, imageUrl: null }

  let ownPrice: number | null | undefined
  if (store === 'Falabella') ownPrice = falabellaPrice(html, pageUrl)
  if (store === 'Cuzka') ownPrice = cuzkaPrice(html)
  return {
    name: cleanName(text(product?.name) ?? meta['og:title'], store),
    price: ownPrice !== undefined ? ownPrice : ((product && productPrice(product, pageUrl)) ?? metaPrice),
    imageUrl: imageFrom(product?.image) ?? meta['og:image:secure_url'] ?? meta['og:image'] ?? null,
  }
}

// ---------------------------------------------------------------------------
// JSON-LD

function findProduct(html: string, pageUrl: URL): Json | null {
  const products: Json[] = []
  const collect = (value: unknown) => {
    for (const node of list(value)) {
      if (isType(node, 'Product') || isType(node, 'ProductGroup')) products.push(node)
      collect(node['@graph'])
      collect(node.mainEntity)
    }
  }
  for (const body of scripts(html, /application\/ld\+json/i)) collect(parseJson(body))
  // Si hay varios (relacionados, por ejemplo), manda el que apunta a esta página.
  const samePage = (p: Json) => {
    const url = toUrl(p.url ?? p['@id'], pageUrl)
    return url !== null && trimSlash(url.pathname) === trimSlash(pageUrl.pathname)
  }
  return products.find(samePage) ?? (products.length === 1 ? products[0] : null)
}

function productPrice(product: Json, pageUrl: URL): number | null {
  const variants = list(product.hasVariant)
  let offers = [product, ...variants].flatMap((item) =>
    list(item.offers).map((offer) => ({ offer, url: toUrl(offer.url ?? item.url, pageUrl) })),
  )
  // Si el link elige una variante (?variant=123), solo cuenta el precio de esa.
  const chosen = offers.filter(({ url }) => {
    const params = [...(url?.searchParams ?? [])]
    return params.length > 0 && params.every(([key, value]) => pageUrl.searchParams.get(key) === value)
  })
  if (chosen.length > 0) offers = chosen
  const inStock = offers.filter(({ offer }) => /InStock/i.test(text(offer.availability) ?? ''))
  if (inStock.length > 0) offers = inStock

  const prices = offers.map(({ offer }) => offerPrice(offer)).filter((price) => price !== null)
  return prices.length > 0 ? Math.min(...prices) : null
}

function offerPrice(offer: Json): number | null {
  const direct = priceFrom(offer.price ?? offer.lowPrice, offer.priceCurrency)
  if (direct !== null) return direct
  // WooCommerce publica aquí el precio de lista (tachado) junto al que se paga. Sin IGV no es lo que se paga.
  const specs = list(offer.priceSpecification).filter(
    (spec) => spec.valueAddedTaxIncluded !== false && !/ListPrice|StrikethroughPrice|SRP/i.test(text(spec.priceType) ?? ''),
  )
  const prices = specs.map((s) => priceFrom(s.price, s.priceCurrency ?? offer.priceCurrency)).filter((p) => p !== null)
  return prices.length > 0 ? Math.min(...prices) : null
}

// ---------------------------------------------------------------------------
// Falabella: su JSON-LD mezcla el precio normal, el tachado y el que exige tarjeta CMR.
// undefined: no están sus datos propios, se usa la lectura general.

function falabellaPrice(html: string, pageUrl: URL): number | null | undefined {
  const [raw = ''] = scripts(html, /id="__NEXT_DATA__"/)
  const next = list(parseJson(raw))[0] as
    | { props?: { pageProps?: { productData?: { currentVariant?: unknown; variants?: unknown } } } }
    | undefined
  const data = next?.props?.pageProps?.productData
  const variants = list(data?.variants)
  const inLink = pageUrl.pathname.split('/')
  const variant =
    variants.find((v) => inLink.includes(String(v.id))) ?? variants.find((v) => v.id === data?.currentVariant)
  if (!variant) return undefined
  const prices = list(variant.prices)
    .filter((p) => p.crossed !== true && p.type !== 'cmrPrice')
    .map((p) => priceFrom(Array.isArray(p.price) ? p.price[0] : p.price, 'PEN'))
    .filter((p) => p !== null)
  return prices.length > 0 ? Math.min(...prices) : null
}

// ---------------------------------------------------------------------------
// Cuzka: su JSON-LD trae el precio sin IGV. El que se paga solo está en la página.

function cuzkaPrice(html: string): number | null {
  const start = html.indexOf('<p class="price">', html.indexOf('product_title'))
  const end = html.indexOf('</p>', start)
  if (start < 0 || end < 0) return null
  const current = html.slice(start, end).replace(/<del\b[\s\S]*?<\/del>/g, '') // sin el tachado
  const prices = [...current.matchAll(/currencySymbol">S\/<\/span>([\d.,]+)/g)]
    .map(([, amount]) => priceFrom(amount, 'PEN'))
    .filter((price) => price !== null)
  return prices.length > 0 ? Math.min(...prices) : null
}

// ---------------------------------------------------------------------------
// Metaetiquetas y utilidades

/** Contenido de los <script> cuyos atributos coinciden. Recorre la página una sola vez. */
function scripts(html: string, attrs: RegExp): string[] {
  const found: string[] = []
  const opening = /<script\b([^<>]*)>/gi
  for (let match = opening.exec(html); match; match = opening.exec(html)) {
    const end = html.indexOf('</script', opening.lastIndex)
    if (end < 0) break
    if (attrs.test(match[1])) found.push(html.slice(opening.lastIndex, end))
    opening.lastIndex = end
  }
  return found
}

function readMeta(html: string): Record<string, string> {
  const meta: Record<string, string> = {}
  for (const [tag] of html.matchAll(/<meta\b(?:"[^"<]*"|'[^'<]*'|[^'"<>])*>/gi)) {
    const attrs: Record<string, string> = {}
    for (const [, name, double, single] of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      attrs[name.toLowerCase()] = double ?? single
    }
    const key = (attrs.property ?? attrs.name)?.toLowerCase()
    const content = decodeEntities(attrs.content ?? '').trim()
    if (key && content) meta[key] ??= content
  }
  return meta
}

/** Precio en soles. Null si está en otra moneda, es cero o no se entiende. */
export function priceFrom(value: unknown, currency: unknown): number | null {
  if (text(currency) && !/^(PEN|S\/\.?)$/i.test(text(currency)!)) return null
  if (typeof value === 'number') return validPrice(value)
  let raw = (text(value) ?? '').replace(/^(S\/\.?|PEN)\s*/i, '').replace(/\s/g, '')
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw)) raw = raw.replaceAll(',', '') // 1,199.00
  else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw)) raw = raw.replaceAll('.', '').replace(',', '.') // 1.199,00
  else if (/^\d+,\d{1,2}$/.test(raw)) raw = raw.replace(',', '.') // 79,90
  return /^\d+(\.\d+)?$/.test(raw) ? validPrice(Number(raw)) : null
}

function validPrice(value: number): number | null {
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : null
}

function imageFrom(value: unknown): string | null {
  const first = Array.isArray(value) ? value[0] : value
  if (typeof first === 'string') return text(first)
  return isObject(first) ? text(first.contentUrl ?? first.url) : null
}

/** Quita el nombre de la tienda al final: "Bolso pañalero | Maternelle". */
function cleanName(value: string | null | undefined, store: string): string | null {
  const name = decodeEntities(value ?? '').replace(/\s+/g, ' ').trim()
  const cut = Math.max(name.lastIndexOf(' | '), name.lastIndexOf(' - '), name.lastIndexOf(' – '))
  const isStore = cut > 0 && name.slice(cut + 3).toLowerCase().startsWith(store.toLowerCase())
  return (isStore ? name.slice(0, cut).trim() : name) || null
}

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }

function decodeEntities(value: string): string {
  return value.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (match, hex, dec, name) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? match
    const code = hex ? parseInt(hex, 16) : Number(dec)
    return code <= 0x10ffff ? String.fromCodePoint(code) : match
  })
}

function parseJson(value: string): unknown {
  try {
    // Algunas tiendas dejan saltos de línea sin escapar dentro de los textos.
    // eslint-disable-next-line no-control-regex
    return JSON.parse(value.replace(/[\u0000-\u001f]+/g, ' '))
  } catch {
    return null
  }
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function list(value: unknown): Json[] {
  return (Array.isArray(value) ? value : [value]).filter(isObject)
}

function isType(node: Json, type: string): boolean {
  const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']]
  return types.some((t) => typeof t === 'string' && t.replace(/^https?:\/\/schema\.org\//, '') === type)
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function toUrl(value: unknown, base: URL): URL | null {
  try {
    return text(value) ? new URL(text(value)!, base) : null
  } catch {
    return null
  }
}

function trimSlash(path: string): string {
  return path.replace(/\/+$/, '')
}
