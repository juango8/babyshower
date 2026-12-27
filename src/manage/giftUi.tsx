import { useEffect, useId, useRef } from 'react'
import { photoUrl } from '../lib/gifts'

// Piezas de la lista de regalos. "!" porque panel.css fija 12px de radio en botones e inputs.

export const PRIMARY =
  '!rounded-full bg-sage px-6 py-3 text-sm font-extrabold text-white transition-colors hover:bg-sage-dark disabled:opacity-50 disabled:cursor-not-allowed'
export const OUTLINE =
  '!rounded-full border-2 border-sage px-6 py-2.5 text-sm font-extrabold text-sage-dark transition-colors hover:bg-sage-light disabled:opacity-50'
export const LINK = 'py-1.5 text-sm font-bold text-warm-text underline underline-offset-4 hover:text-sage disabled:opacity-50'
export const INPUT =
  'w-full min-w-0 !rounded-2xl border-2 border-sand bg-warm-light px-4 py-2.5 text-base text-warm-text placeholder:text-sand-dark focus:border-sage focus:outline-none'

export function Field({ label, children }: { label: string; children: (id: string) => React.ReactNode }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold text-warm-text">
        {label}
      </label>
      {children(id)}
    </div>
  )
}

export function Notice({ tone, children }: { tone: 'ok' | 'warn'; children: React.ReactNode }) {
  return (
    <p
      role={tone === 'ok' ? 'status' : 'alert'}
      className={`rounded-2xl px-4 py-3 text-sm font-bold ${tone === 'ok' ? 'bg-sage-light text-sage-dark' : 'bg-sand text-warm-text'}`}
    >
      {children}
    </p>
  )
}

export function GiftPhoto({ path, preview, className }: { path: string | null; preview?: string | null; className: string }) {
  const url = preview ?? photoUrl(path)
  if (!url) {
    return (
      <span className={`flex shrink-0 items-center justify-center rounded-2xl border-2 border-dashed border-rose-blush text-center text-xs ${className}`}>
        Sin foto
      </span>
    )
  }
  return (
    <span className={`block shrink-0 overflow-hidden rounded-2xl bg-sand-light ${className}`}>
      <img src={url} alt="" className="h-full w-full object-contain p-1.5 mix-blend-multiply" />
    </span>
  )
}

/** Ventana del panel: ocupa toda la pantalla en el celular. Se cierra con Escape y el foco vuelve a donde estaba. */
export function Modal({
  title,
  onClose,
  footer,
  compact = false,
  children,
}: {
  title: string
  onClose: () => void
  footer?: React.ReactNode
  /** Centrada y del alto de su texto, para confirmaciones. */
  compact?: boolean
  children: React.ReactNode
}) {
  const titleId = useId()
  const box = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    box.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return close.current()
      if (e.key !== 'Tab' || !box.current) return
      const items = [
        ...box.current.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input:not([type=file]):not(:disabled)'),
      ]
      const [first, last] = [items[0], items[items.length - 1]]
      const active = document.activeElement
      if (e.shiftKey && (active === first || active === box.current)) {
        e.preventDefault()
        last?.focus()
      } else if (!e.shiftKey && (active === last || !box.current.contains(active))) {
        e.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      previous?.focus()
    }
  }, [])

  return (
    <div className={`fixed inset-0 z-50 !m-0 flex justify-center bg-warm-text/60 sm:items-center sm:p-6 ${compact ? 'items-center p-4' : ''}`}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`flex max-h-full w-full max-w-md flex-col bg-paper focus:outline-none sm:rounded-3xl ${compact ? 'rounded-3xl' : ''}`}
      >
        <div className="flex shrink-0 items-center justify-between gap-4 px-5 pb-3 pt-5">
          <h2 id={titleId} className="text-2xl font-extrabold text-warm-text">
            {title}
          </h2>
          <button type="button" onClick={onClose} className={LINK}>
            Cerrar
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="shrink-0 space-y-3 px-5 pb-5 pt-2">{footer}</div>}
      </div>
    </div>
  )
}

export function ConfirmModal({
  title,
  body,
  action,
  busy,
  failed,
  onConfirm,
  onClose,
}: {
  title: string
  body: string
  action: string
  busy: boolean
  failed: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Modal
      compact
      title={title}
      onClose={onClose}
      footer={
        <button type="button" disabled={busy} onClick={onConfirm} className={`${PRIMARY} w-full`}>
          {busy ? 'Un momento…' : action}
        </button>
      }
    >
      <p>{body}</p>
      {failed && <Notice tone="warn">No se pudo completar. Revisa tu conexión e inténtalo de nuevo.</Notice>}
    </Modal>
  )
}
