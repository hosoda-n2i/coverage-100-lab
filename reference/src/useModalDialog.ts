import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE = 'button, input, select, textarea, [tabindex]:not([tabindex="-1"])'

function focusableIn(dialog: HTMLElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.matches(':disabled') && el.getClientRects().length > 0,
  )
}

/**
 * Opens a native <dialog> as a modal while mounted. The page outside becomes inert.
 * Escape and the cancel event never close the dialog by themselves; `onRequestClose`
 * is called instead unless `busy` is true. `initialFocus` gets the focus when it opens,
 * and Tab / Shift+Tab wrap around inside the dialog.
 */
export function useModalDialog(
  busy: boolean,
  onRequestClose: () => void,
  initialFocus: RefObject<HTMLElement | null>,
) {
  const ref = useRef<HTMLDialogElement>(null)
  const state = useRef({ busy, onRequestClose })

  useEffect(() => {
    state.current = { busy, onRequestClose }
  })

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    initialFocus.current?.focus()

    const onCancel = (event: Event) => {
      event.preventDefault()
      if (!state.current.busy) state.current.onRequestClose()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (!state.current.busy) state.current.onRequestClose()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusableIn(dialog)
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    dialog.addEventListener('cancel', onCancel)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      dialog.removeEventListener('cancel', onCancel)
      document.removeEventListener('keydown', onKeyDown)
      if (dialog.open) dialog.close()
    }
  }, [initialFocus])

  return ref
}
