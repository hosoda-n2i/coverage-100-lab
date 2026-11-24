import { useEffect, useEffectEvent, useId, useRef, type ReactNode, type RefObject } from 'react'

const FOCUSABLE = 'button, input, select, textarea, [href], [tabindex]:not([tabindex="-1"])'

interface ModalProps {
  role: 'dialog' | 'alertdialog'
  title: string
  /** 開いたときにフォーカスを移す要素（K-1） */
  initialFocusRef: RefObject<HTMLElement | null>
  /** Esc キーを押したとき */
  onEscape: () => void
  describedBy?: string
  children: ReactNode
}

/** 画面の上に重ねるダイアログ。外のクリックでは閉じない（C-2） */
function Modal({ role, title, initialFocusRef, onEscape, describedBy, children }: ModalProps) {
  const titleId = useId()
  const ref = useRef<HTMLDivElement>(null)

  // K-5：フォーカスをダイアログの中で循環させ、外へ出さない
  const trapFocus = (event: KeyboardEvent) => {
    const items = Array.from(ref.current!.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => !el.matches(':disabled'),
    )
    if (items.length === 0) {
      event.preventDefault()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    const index = items.indexOf(document.activeElement as HTMLElement)
    if (event.shiftKey && index <= 0) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (index === -1 || index === items.length - 1)) {
      event.preventDefault()
      first.focus()
    }
  }

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape') onEscape()
    else if (event.key === 'Tab') trapFocus(event)
  })

  useEffect(() => {
    initialFocusRef.current!.focus()
  }, [initialFocusRef])

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  return (
    <div className="modal-backdrop">
      <div
        ref={ref}
        className="modal"
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
      >
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </div>
  )
}

export default Modal
