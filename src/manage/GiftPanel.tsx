import { useState } from 'react'
import { priceText, storesText } from '../lib/gifts'
import { GiftFormModal } from './GiftFormModal'
import { ConfirmModal, GiftPhoto, LINK, PRIMARY } from './giftUi'
import { StoreModal } from './StoreModal'
import { fetchGuestName, useGifts, type AdminGift, type Reservation, type Store } from './useGifts'

function summary(gift: AdminGift): string {
  const stores = gift.offers.length === 0 ? 'cualquier tienda' : storesText(gift)
  const price = priceText(gift)
  return [price && gift.quantity > 1 ? `${price} c/u` : price, stores].filter(Boolean).join(', ')
}

/** Quién reservó queda oculto hasta tocar el ojo, y se vuelve a ocultar al recargar. */
function ReservedBy({ gift, reservation, onRelease }: { gift: AdminGift; reservation: Reservation; onRelease: () => void }) {
  const [name, setName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const toggle = async () => {
    if (name !== null) return setName(null)
    setBusy(true)
    const found = await fetchGuestName(reservation.guestId)
    setBusy(false)
    setName(found)
    setFailed(found === null)
  }

  const units = gift.quantity > 1 ? ` (${reservation.quantity})` : ''

  return (
    <div className="flex max-w-full flex-col items-start">
      <button
        type="button"
        disabled={busy}
        aria-label={name === null ? `Reservado${units}. Mostrar quién reservó ${gift.name}` : `Reservado por ${name}${units}. Ocultar`}
        onClick={() => void toggle()}
        className="flex max-w-full items-center gap-2.5 rounded-xl bg-sage-light px-3.5 py-2 text-left text-sm font-bold text-sage-dark"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5 shrink-0" aria-hidden="true">
          <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
          <circle cx="12" cy="12" r="2.8" />
        </svg>
        <span className="min-w-0 break-words">{(name ?? '••••••••') + units}</span>
      </button>
      {failed && (
        <span role="alert" className="mt-1 text-xs">
          No se pudo mostrar. Inténtalo de nuevo.
        </span>
      )}
      <button type="button" aria-label={`Liberar reserva de ${gift.name}`} onClick={onRelease} className={LINK}>
        Liberar reserva
      </button>
    </div>
  )
}

type Pending = { kind: 'delete'; gift: AdminGift } | { kind: 'release'; gift: AdminGift; reservation: Reservation }

const reservedUnits = (gift: AdminGift) => gift.reservations.reduce((sum, r) => sum + r.quantity, 0)

export function GiftPanel() {
  const { gifts, stores, loading, loadError, refresh, saveGift, deleteGift, releaseGift, saveStore, deleteStore } = useGifts()
  const [form, setForm] = useState<{ gift: AdminGift | null } | null>(null)
  const [store, setStore] = useState<Store | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const confirm = async () => {
    if (!pending) return
    setBusy(true)
    const ok = await (pending.kind === 'delete' ? deleteGift(pending.gift) : releaseGift(pending.gift, pending.reservation))
    setBusy(false)
    setFailed(!ok)
    if (ok) setPending(null)
  }

  const ask = (next: Pending) => {
    setFailed(false)
    setPending(next)
  }

  if (loading) return <p className="animate-pulse py-16 text-center text-sm">Cargando regalos…</p>
  if (loadError) {
    return (
      <div className="space-y-4 rounded-3xl bg-paper p-8 text-center">
        <p>No se pudo cargar la lista de regalos.</p>
        <button type="button" onClick={() => void refresh()} className={PRIMARY}>
          Reintentar
        </button>
      </div>
    )
  }

  const reserved = gifts.reduce((sum, g) => sum + reservedUnits(g), 0)
  const needed = gifts.reduce((sum, g) => sum + g.quantity, 0)
  const giftOf = (name: string) => gifts.find((g) => g.offers.some((o) => o.store === name))?.name ?? null

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold leading-tight">Lista de regalos</h1>
          <p>
            {reserved} de {needed} {needed === 1 ? 'unidad reservada' : 'unidades reservadas'}
          </p>
        </div>
        <button type="button" onClick={() => setForm({ gift: null })} className={PRIMARY}>
          Agregar regalo
        </button>
      </div>

      {gifts.length === 0 ? (
        <p className="rounded-3xl bg-paper p-10 text-center">
          Aún no hay regalos. Mientras la lista esté vacía, la invitación no la muestra.
        </p>
      ) : (
        <ul className="rounded-3xl bg-paper px-4 sm:px-6">
          {gifts.map((gift) => (
            <li
              key={gift.id}
              className="grid grid-cols-[60px_minmax(0,1fr)] items-center gap-x-4 gap-y-2 border-b border-sand py-3 last:border-0 lg:grid-cols-[60px_minmax(0,1fr)_12rem_19rem]"
            >
              <GiftPhoto path={gift.photoPath} className="h-[60px] w-[60px]" />
              <div className="min-w-0">
                <p className="break-words font-extrabold leading-snug">{gift.name}</p>
                <p className="break-words text-sm">{summary(gift)}</p>
              </div>
              <div className="col-start-2 min-w-0 space-y-1 lg:col-start-auto">
                {(gift.quantity > 1 || gift.reservations.length === 0) && (
                  <p className="text-sm">
                    {gift.quantity > 1 ? `${reservedUnits(gift)} de ${gift.quantity} reservados` : 'Disponible'}
                  </p>
                )}
                {gift.reservations.map((r) => (
                  <ReservedBy key={r.guestId} gift={gift} reservation={r} onRelease={() => ask({ kind: 'release', gift, reservation: r })} />
                ))}
              </div>
              <div className="col-start-2 flex flex-wrap gap-x-4 lg:col-start-auto lg:justify-end">
                <button type="button" aria-label={`Editar regalo ${gift.name}`} onClick={() => setForm({ gift })} className={`${LINK} lg:order-last`}>
                  Editar regalo
                </button>
                <button type="button" aria-label={`Eliminar ${gift.name}`} onClick={() => ask({ kind: 'delete', gift })} className={LINK}>
                  Eliminar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {stores.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-extrabold">Tiendas</h2>
          <ul className="rounded-3xl bg-paper px-4 sm:px-6">
            {stores.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-4 border-b border-sand py-3 last:border-0">
                <div className="min-w-0">
                  <p className="break-words font-extrabold leading-snug">{s.name}</p>
                  <p className="break-words text-sm">
                    {[s.address ?? 'Solo online', s.whatsapp ? 'con WhatsApp' : 'sin WhatsApp'].join(', ')}
                  </p>
                </div>
                <button type="button" aria-label={`Editar tienda ${s.name}`} onClick={() => setStore(s)} className={`${LINK} shrink-0`}>
                  Editar tienda
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {form && (
        <GiftFormModal
          initial={form.gift}
          stores={stores}
          onSave={(input) => saveGift(form.gift, input)}
          onClose={() => setForm(null)}
        />
      )}
      {store && (
        <StoreModal
          store={store}
          giftName={giftOf(store.name)}
          onSave={(input) => saveStore(store.id, input)}
          onDelete={() => deleteStore(store.id)}
          onClose={() => setStore(null)}
        />
      )}
      {pending && (
        <ConfirmModal
          title={pending.kind === 'delete' ? '¿Eliminar este regalo?' : '¿Liberar esta reserva?'}
          body={
            pending.kind === 'delete'
              ? `${pending.gift.name} saldrá de la lista${pending.gift.reservations.length > 0 ? '. Alguien ya lo reservó y no recibirá ningún aviso' : ''}. No se puede deshacer.`
              : `${pending.gift.name}${pending.gift.quantity > 1 ? `: ${pending.reservation.quantity === 1 ? 'esta unidad quedará disponible' : `estas ${pending.reservation.quantity} unidades quedarán disponibles`}` : ' quedará disponible'} para todos. Quien lo reservó no recibirá ningún aviso.`
          }
          action={pending.kind === 'delete' ? 'Eliminar regalo' : 'Liberar reserva'}
          busy={busy}
          failed={failed}
          onConfirm={() => void confirm()}
          onClose={() => setPending(null)}
        />
      )}
    </div>
  )
}
