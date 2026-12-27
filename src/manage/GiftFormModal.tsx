import { useEffect, useMemo, useRef, useState } from 'react'
import { Field, GiftPhoto, INPUT, LINK, Modal, Notice, OUTLINE, PRIMARY } from './giftUi'
import { shrinkPhoto } from './photo'
import { parseLink, readProduct } from './readProduct'
import type { AdminGift, GiftInput, Store } from './useGifts'

interface OfferDraft {
  key: number
  store: string
  url: string
  price: string
}

type NoticeText = { tone: 'ok' | 'warn'; text: string }

/** "189", "1,150.40" o "79,90". undefined si no se entiende; null si está vacío. */
function parsePrice(text: string): number | null | undefined {
  let raw = text.replace(/s\/\.?/i, '').replace(/\s/g, '')
  if (!raw) return null
  raw = /,\d{1,2}$/.test(raw) ? raw.replace(/\./g, '').replace(',', '.') : raw.replace(/,/g, '')
  const value = Number(raw)
  return /^\d+(\.\d{1,2})?$/.test(raw) && value > 0 && value < 1e8 ? value : undefined
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function GiftFormModal({
  initial,
  stores,
  onSave,
  onClose,
}: {
  initial: AdminGift | null
  stores: Store[]
  onSave: (input: GiftInput) => Promise<boolean>
  onClose: () => void
}) {
  const nextKey = useRef(0)
  const [step, setStep] = useState<'link' | 'form'>(initial ? 'form' : 'link')
  const [name, setName] = useState(initial?.name ?? '')
  const [detail, setDetail] = useState(initial?.detail ?? '')
  const [approx, setApprox] = useState(initial?.approxPrice?.toString() ?? '')
  const [quantity, setQuantity] = useState(String(initial?.quantity ?? 1))
  const [offers, setOffers] = useState<OfferDraft[]>(
    () =>
      initial?.offers.map((o) => ({
        key: nextKey.current++,
        store: o.store,
        url: o.url ?? '',
        price: o.price?.toString() ?? '',
      })) ?? [],
  )
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [adding, setAdding] = useState(false) // pegando el link de otra tienda
  const [link, setLink] = useState('')
  const [reading, setReading] = useState(false)
  const [manual, setManual] = useState<{ url: URL; store: string } | null>(null) // no se pudo leer ahora
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<NoticeText | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const preview = useMemo(() => photo && URL.createObjectURL(photo), [photo])
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview],
  )

  const warn = (text: string) => setNotice({ tone: 'warn', text })

  /** Suma la tienda al regalo. false si ya estaba. */
  const addOffer = (store: string, url: URL, price: number | null): boolean => {
    if (offers.some((o) => same(o.store, store))) {
      warn(`${store} ya está en este regalo. Cambia su link o su precio más abajo.`)
      return false
    }
    // Si la tienda ya está guardada, se respeta cómo está escrita.
    const known = stores.find((s) => same(s.name, store))?.name ?? store
    setOffers([...offers, { key: nextKey.current++, store: known, url: url.href, price: price?.toString() ?? '' }])
    setStep('form')
    setAdding(false)
    setLink('')
    setManual(null)
    return true
  }

  const completeByHand = (store: string, url: URL) => {
    if (addOffer(store, url, null)) warn(`${store} no deja leer el producto. Guardamos el link: completa tú lo demás.`)
  }

  const load = async () => {
    const url = parseLink(link)
    if (!url) return warn('Ese link no parece válido. Cópialo completo desde la página del producto.')
    setReading(true)
    setNotice(null)
    setManual(null)
    const result = await readProduct(url)
    if (result.kind === 'unreadable') {
      completeByHand(result.store, url)
    } else if (result.kind !== 'loaded') {
      setManual({ url, store: result.store })
      warn(
        result.kind === 'busy'
          ? `${result.store} está ocupada. Espera un minuto y vuelve a intentarlo, o completa los datos a mano.`
          : 'No pudimos cargar los datos. Revisa tu conexión y vuelve a intentarlo, o complétalos a mano.',
      )
    } else {
      const { product } = result
      if (addOffer(product.store, url, product.price)) {
        // Solo llena lo que está vacío: otra tienda no pisa el nombre ni la foto.
        if (!name.trim() && product.name) setName(product.name)
        if (!photo && !initial?.photoPath && product.image) setPhoto(await shrinkPhoto(product.image))
        const missing = [!product.name && 'el nombre', !product.price && 'el precio', !product.image && 'la foto'].filter(Boolean)
        setNotice(
          missing.length > 0
            ? { tone: 'warn', text: `Cargamos los datos desde ${product.store}, pero falta ${missing.join(' y ')}.` }
            : { tone: 'ok', text: `Datos cargados desde ${product.store}. Revísalos antes de guardar.` },
        )
      }
    }
    setReading(false)
  }

  const pickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // permite elegir la misma foto otra vez
    if (!file) return
    const small = await shrinkPhoto(file)
    if (small) setPhoto(small)
    else warn('No pudimos leer esa foto. Prueba con otra, en JPG o PNG.')
  }

  const save = async () => {
    if (!name.trim()) return warn('Escribe el nombre del regalo.')
    const parsed: GiftInput['offers'] = []
    for (const offer of offers) {
      const store = offer.store.trim()
      if (!store) return warn('Escribe el nombre de cada tienda.')
      if (parsed.some((o) => same(o.store, store))) return warn(`${store} está dos veces. Quita una.`)
      const url = offer.url.trim() ? parseLink(offer.url) : null
      if (offer.url.trim() && !url) return warn(`Revisa el link de ${store}.`)
      const price = parsePrice(offer.price)
      if (price === undefined) return warn(`Revisa el precio de ${store}.`)
      parsed.push({ store, url: url?.href ?? null, price })
    }
    const approxPrice = offers.length === 0 ? parsePrice(approx) : null
    if (approxPrice === undefined) return warn('Revisa el precio aproximado.')
    const units = Number(quantity)
    if (!/^\d+$/.test(quantity.trim()) || units < 1 || units > 99) return warn('La cantidad debe ser un número del 1 al 99.')
    const reserved = initial?.reservations.reduce((sum, r) => sum + r.quantity, 0) ?? 0
    if (units < reserved) return warn(`Ya hay ${reserved} reservados. La cantidad no puede ser menor.`)
    setSaving(true)
    setNotice(null)
    const ok = await onSave({ name: name.trim(), detail: detail.trim() || null, approxPrice, quantity: units, offers: parsed, newPhoto: photo })
    setSaving(false)
    if (ok) onClose()
    else warn('No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.')
  }

  const linkForm = (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        void load()
      }}
    >
      <Field label="Link del producto">
        {(id) => (
          <input
            id={id}
            inputMode="url"
            autoComplete="off"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://"
            className={INPUT}
          />
        )}
      </Field>
      <button type="submit" disabled={reading || !link.trim()} className={`${PRIMARY} w-full`}>
        {reading ? 'Cargando…' : 'Cargar datos del producto'}
      </button>
      {manual && (
        <button type="button" onClick={() => completeByHand(manual.store, manual.url)} className={`${OUTLINE} w-full`}>
          Completar a mano
        </button>
      )}
    </form>
  )

  const message = notice && <Notice tone={notice.tone}>{notice.text}</Notice>
  const title = initial ? 'Editar regalo' : 'Agregar regalo'

  if (step === 'link') {
    return (
      <Modal title={title} onClose={onClose}>
        {message}
        {linkForm}
        <p className="text-sm">Traemos el nombre, el precio, la foto y la tienda. Después puedes corregirlos.</p>
        <hr className="border-sand" />
        <p className="text-sm">Para algo que se compra en cualquier tienda, como pañales, no hace falta un link.</p>
        <button
          type="button"
          onClick={() => {
            setNotice(null)
            setStep('form')
          }}
          className={`${OUTLINE} w-full`}
        >
          Escribir una idea general
        </button>
      </Modal>
    )
  }

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <button type="button" disabled={saving || reading} onClick={() => void save()} className={`${PRIMARY} w-full`}>
          {saving ? 'Guardando…' : 'Guardar regalo'}
        </button>
      }
    >
      {/* Queda a la vista aunque el formulario esté desplazado. */}
      {message && <div className="sticky top-0 z-10">{message}</div>}

      <div className="flex items-center gap-3">
        <GiftPhoto path={initial?.photoPath ?? null} preview={preview} className="h-24 w-24" />
        <button type="button" onClick={() => fileRef.current?.click()} className={OUTLINE}>
          {photo || initial?.photoPath ? 'Cambiar la foto' : 'Subir una foto'}
        </button>
        <input ref={fileRef} type="file" accept="image/*" aria-label="Foto del regalo" className="hidden" onChange={(e) => void pickPhoto(e)} />
      </div>

      <Field label="Nombre">
        {(id) => (
          <input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Como lo verá el invitado" className={INPUT} />
        )}
      </Field>
      <Field label="Detalle, opcional">
        {(id) => (
          <input id={id} value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Talla, color, marca" className={INPUT} />
        )}
      </Field>
      <Field label="Cantidad que necesitan">
        {(id) => (
          <input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className={`${INPUT} !w-28`}
          />
        )}
      </Field>

      {offers.length === 0 ? (
        <Field label="Precio aproximado por unidad, opcional">
          {(id) => (
            <input
              id={id}
              inputMode="decimal"
              value={approx}
              onChange={(e) => setApprox(e.target.value)}
              placeholder="S/"
              className={INPUT}
            />
          )}
        </Field>
      ) : (
        <>
          <h3 className="pt-1 text-lg font-extrabold">Tiendas, link y precio por unidad</h3>
          {offers.map((offer) => {
            const update = (patch: Partial<OfferDraft>) =>
              setOffers(offers.map((o) => (o.key === offer.key ? { ...o, ...patch } : o)))
            return (
              <div key={offer.key} className="space-y-2 rounded-2xl bg-warm-light p-3">
                <div className="flex items-center justify-between gap-3">
                  <input
                    aria-label="Nombre de la tienda"
                    list="tiendas-guardadas"
                    value={offer.store}
                    onChange={(e) => update({ store: e.target.value })}
                    placeholder="Nombre de la tienda"
                    className="min-w-0 flex-1 !rounded-lg border-b-2 border-dashed border-sand bg-transparent px-1 py-1 text-base font-extrabold focus:border-sage focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={`Quitar tienda ${offer.store}`}
                    onClick={() => setOffers(offers.filter((o) => o.key !== offer.key))}
                    className={`${LINK} shrink-0`}
                  >
                    Quitar tienda
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    aria-label={`Link en ${offer.store}`}
                    inputMode="url"
                    value={offer.url}
                    onChange={(e) => update({ url: e.target.value })}
                    placeholder="Link, opcional"
                    className={`${INPUT} flex-1`}
                  />
                  <input
                    aria-label={`Precio en ${offer.store}`}
                    inputMode="decimal"
                    value={offer.price}
                    onChange={(e) => update({ price: e.target.value })}
                    placeholder="S/"
                    className={`${INPUT} !w-28 shrink-0`}
                  />
                </div>
              </div>
            )
          })}
          <datalist id="tiendas-guardadas">
            {stores.map((s) => (
              <option key={s.id} value={s.name} />
            ))}
          </datalist>
        </>
      )}

      {adding ? (
        linkForm
      ) : (
        <button
          type="button"
          onClick={() => {
            setNotice(null)
            setAdding(true)
          }}
          className={`${OUTLINE} w-full`}
        >
          {offers.length === 0 ? 'Agregar una tienda con su link' : 'Agregar otra tienda con su link'}
        </button>
      )}
    </Modal>
  )
}
