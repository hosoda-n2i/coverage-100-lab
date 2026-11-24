import { useEffect, useId, useState, type ReactNode } from 'react'

interface ModalProps {
  role: 'dialog' | 'alertdialog'
  title: string
  /** 本文の要素の id（aria-describedby） */
  describedBy?: string
  /** Esc キーで呼ぶ。busy の間は呼ばない */
  onCancel: () => void
  busy: boolean
  children: ReactNode
}

/**
 * モーダルのダイアログ。外側のクリックでは閉じない（C-2）。
 * 外側の要素を操作できなくするのは、呼び出し側が背後の要素に付ける inert の役目（C-4）。
 */
export function Modal({ role, title, describedBy, onCancel, busy, children }: ModalProps) {
  const titleId = useId()
  // 開く前にフォーカスがあった要素。閉じたらそこへ戻す
  const [opener] = useState(() => document.activeElement as HTMLElement)

  useEffect(
    () => () => {
      if (opener.isConnected) opener.focus()
    },
    [opener],
  )

  useEffect(() => {
    if (busy) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCancel()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [busy, onCancel])

  return (
    <div className="modal-backdrop">
      <div className="modal" role={role} aria-modal="true" aria-labelledby={titleId} aria-describedby={describedBy}>
        <h2 id={titleId} className="modal-title">
          {title}
        </h2>
        {children}
      </div>
    </div>
  )
}
