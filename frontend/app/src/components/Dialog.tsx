import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IconX } from '@tabler/icons-react'
import { cx } from '../utils'

/** Prozor preko stranice; zatvara se na X, Esc ili klikom pored. */
export function Dialog({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const close = () => dialog.current?.close()

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  // Portal: prozor se otvara i iz omota i plejera, pa ne smije naslijediti njihov izgled
  return createPortal(
    <dialog
      ref={dialog}
      aria-label={title}
      // React šalje onClose i roditeljskom prozoru: zatvori samo onaj koji je stvarno zatvoren
      onClose={(e) => e.target === dialog.current && onClose()}
      onClick={(e) => e.target === dialog.current && close()}
      className={cx(
        'm-auto rounded-3xl border border-line bg-paper text-ink backdrop:bg-ink/40',
        wide ? 'w-[min(720px,calc(100%-40px))]' : 'w-[min(400px,calc(100%-40px))]',
      )}
    >
      <div className="p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-bold">{title}</h2>
          <button type="button" onClick={close} aria-label="Zatvori" className="cursor-pointer text-muted hover:text-ink">
            <IconX size={22} />
          </button>
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  )
}
