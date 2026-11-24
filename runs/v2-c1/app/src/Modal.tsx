import { useEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react'

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

interface ModalProps {
  role: 'dialog' | 'alertdialog'
  labelledBy: string
  describedBy?: string
  initialFocus: RefObject<HTMLElement | null>
  /** Called on Esc. `null` while the dialog must stay open (saving, deleting). */
  onEscape: (() => void) | null
  children: ReactNode
}

/** Modal dialog. Keeps focus inside (K-5) and does not close on outside clicks (C-2). */
export function Modal({ role, labelledBy, describedBy, initialFocus, onEscape, children }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    initialFocus.current?.focus()
  }, [initialFocus])

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onEscape?.()
      return
    }
    if (event.key !== 'Tab' || !ref.current) return
    const items = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLE))
    if (items.length === 0) {
      event.preventDefault()
      ref.current.focus()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    const index = items.indexOf(document.activeElement as HTMLElement)
    if (event.shiftKey && (index <= 0)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (index === -1 || index === items.length - 1)) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div className="backdrop">
      <div
        ref={ref}
        className="modal"
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        {children}
      </div>
    </div>
  )
}
