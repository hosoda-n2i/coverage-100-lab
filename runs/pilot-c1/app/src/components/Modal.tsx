import { useEffect, type ReactNode } from 'react'

interface ModalProps {
  role: 'dialog' | 'alertdialog'
  labelledBy: string
  describedBy?: string
  /** 処理中は Esc キーで閉じない */
  busy: boolean
  onClose: () => void
  children: ReactNode
}

/** 画面の上に重ねるダイアログ。外側をクリックしても閉じない */
export function Modal({ role, labelledBy, describedBy, busy, onClose, children }: ModalProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      if (!busy) onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [busy, onClose])

  return (
    <div className="modal-backdrop">
      <div
        className="modal"
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
      >
        {children}
      </div>
    </div>
  )
}
