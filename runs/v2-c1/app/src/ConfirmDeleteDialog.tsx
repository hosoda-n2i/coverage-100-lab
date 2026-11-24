import { useId, useRef, useState } from 'react'
import { Modal } from './Modal'
import type { SaveOutcome } from './TaskFormDialog'

interface ConfirmDeleteDialogProps {
  heading: string
  message: string
  onCancel: () => void
  /** Resolves `'failed'` when the dialog should stay open and show D-5. */
  onConfirm: () => Promise<SaveOutcome>
}

export function ConfirmDeleteDialog({ heading, message, onCancel, onConfirm }: ConfirmDeleteDialogProps) {
  const id = useId()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const [deleting, setDeleting] = useState(false)
  const [failed, setFailed] = useState(false)

  async function confirm() {
    if (deleting) return
    setFailed(false)
    setDeleting(true)
    if ((await onConfirm()) === 'failed') {
      setDeleting(false)
      setFailed(true)
    }
  }

  return (
    <Modal
      role="alertdialog"
      labelledBy={`${id}-heading`}
      describedBy={`${id}-message`}
      initialFocus={cancelRef}
      onEscape={deleting ? null : onCancel}
    >
      <h2 id={`${id}-heading`}>{heading}</h2>
      <p id={`${id}-message`}>{message}</p>
      {failed && (
        <p role="alert" className="dialog-alert">
          削除に失敗しました。時間をおいて再度お試しください。
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="danger" disabled={deleting} onClick={() => void confirm()}>
          {deleting ? '削除中...' : '削除する'}
        </button>
        <button ref={cancelRef} type="button" disabled={deleting} onClick={onCancel}>
          キャンセル
        </button>
      </div>
    </Modal>
  )
}
