import { useState } from 'react'
import { storeQuestion } from '../lib/gifts'
import { Field, INPUT, LINK, Modal, Notice, PRIMARY } from './giftUi'
import { normalizePhone } from './phone'
import { parseLink } from './readProduct'
import type { Store } from './useGifts'

/** "51999888777" se muestra "999 888 777". */
function displayPhone(phone: string | null): string {
  return (phone ?? '').replace(/^51(9\d{2})(\d{3})(\d{3})$/, '$1 $2 $3')
}

export function StoreModal({
  store,
  giftName,
  onSave,
  onDelete,
  onClose,
}: {
  store: Store
  /** Un regalo de esta tienda, para el ejemplo del mensaje. null si no tiene ninguno. */
  giftName: string | null
  onSave: (input: Omit<Store, 'id'>) => Promise<'ok' | 'duplicate' | 'error'>
  onDelete: () => Promise<boolean>
  onClose: () => void
}) {
  const [name, setName] = useState(store.name)
  const [phone, setPhone] = useState(displayPhone(store.whatsapp))
  const [address, setAddress] = useState(store.address ?? '')
  const [maps, setMaps] = useState(store.maps_url ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    const whatsapp = normalizePhone(phone)
    const mapsUrl = maps.trim() ? parseLink(maps) : null
    if (!name.trim()) return setError('Escribe el nombre de la tienda.')
    if ((phone.trim() && !whatsapp) || (whatsapp && !/^\d{8,15}$/.test(whatsapp))) return setError('Revisa el número de WhatsApp.')
    if (maps.trim() && !mapsUrl) return setError('Revisa el link de Google Maps.')
    if (mapsUrl && !address.trim()) return setError('Escribe también la dirección: sin ella, el invitado verá "Solo online".')
    setBusy(true)
    setError(null)
    const result = await onSave({ name: name.trim(), whatsapp, address: address.trim() || null, maps_url: mapsUrl?.href ?? null })
    setBusy(false)
    if (result === 'ok') onClose()
    else setError(result === 'duplicate' ? 'Ya hay otra tienda con ese nombre.' : 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.')
  }

  const remove = async () => {
    setBusy(true)
    const ok = await onDelete()
    setBusy(false)
    if (ok) onClose()
    else setError('No se pudo eliminar. Revisa tu conexión e inténtalo de nuevo.')
  }

  return (
    <Modal
      title="Tienda"
      onClose={onClose}
      footer={
        <button type="button" disabled={busy} onClick={() => void save()} className={`${PRIMARY} w-full`}>
          Guardar tienda
        </button>
      }
    >
      <p>La guardas una vez y sirve para todos los regalos. Lo que dejes vacío no se muestra al invitado.</p>
      {error && <Notice tone="warn">{error}</Notice>}
      <Field label="Nombre">
        {(id) => <input id={id} value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />}
      </Field>
      <Field label="WhatsApp">
        {(id) => <input id={id} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={INPUT} />}
      </Field>
      <Field label="Dirección">
        {(id) => <input id={id} value={address} onChange={(e) => setAddress(e.target.value)} className={INPUT} />}
      </Field>
      <Field label="Link de Google Maps">
        {(id) => (
          <input
            id={id}
            inputMode="url"
            value={maps}
            onChange={(e) => setMaps(e.target.value)}
            placeholder="https://maps.app.goo.gl/"
            className={INPUT}
          />
        )}
      </Field>
      <div className="rounded-2xl bg-warm-light p-4 text-sm">
        <p className="mb-1 font-extrabold">Mensaje que se abre en WhatsApp</p>
        <p>{storeQuestion(giftName ?? '(nombre del regalo)')}</p>
      </div>
      {giftName === null && (
        <button type="button" disabled={busy} onClick={() => void remove()} className={LINK}>
          Eliminar esta tienda, no tiene regalos
        </button>
      )}
    </Modal>
  )
}
