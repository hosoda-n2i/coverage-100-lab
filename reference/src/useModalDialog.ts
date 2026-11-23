import { useEffect, useRef } from 'react'

/**
 * Opens a native <dialog> as a modal while mounted. The page outside becomes inert.
 * Escape and the cancel event never close the dialog by themselves; `onRequestClose`
 * is called instead unless `busy` is true.
 */
export function useModalDialog(busy: boolean, onRequestClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null)
  const state = useRef({ busy, onRequestClose })

  useEffect(() => {
    state.current = { busy, onRequestClose }
  })

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()

    const onCancel = (event: Event) => {
      event.preventDefault()
      if (!state.current.busy) state.current.onRequestClose()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      if (!state.current.busy) state.current.onRequestClose()
    }
    dialog.addEventListener('cancel', onCancel)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      dialog.removeEventListener('cancel', onCancel)
      document.removeEventListener('keydown', onKeyDown)
      if (dialog.open) dialog.close()
    }
  }, [])

  return ref
}
