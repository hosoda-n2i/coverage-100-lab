import { useId, useRef, useState } from 'react'
import { useModalDialog } from './useModalDialog'

interface Props {
  heading: string
  body: string
  onClose: () => void
  /** Deletes. 'failed' keeps the dialog open with the failure message; otherwise the parent closes it. */
  onConfirm: () => Promise<'failed' | 'done'>
}

export function DeleteDialog({ heading, body, onClose, onConfirm }: Props) {
  const id = useId()
  const [deleting, setDeleting] = useState(false)
  const [failed, setFailed] = useState(false)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useModalDialog(deleting, onClose, cancelRef)

  async function handleDelete() {
    if (deleting) return
    setFailed(false)
    setDeleting(true)
    const outcome = await onConfirm()
    setDeleting(false)
    if (outcome === 'failed') setFailed(true)
  }

  return (
    <dialog
      ref={dialogRef}
      role="alertdialog"
      aria-labelledby={`${id}-heading`}
      aria-describedby={`${id}-body`}
    >
      <h2 id={`${id}-heading`}>{heading}</h2>
      <p id={`${id}-body`}>{body}</p>
      {failed && <p role="alert">削除に失敗しました。時間をおいて再度お試しください。</p>}
      <div>
        <button type="button" disabled={deleting} onClick={handleDelete}>
          {deleting ? '削除中...' : '削除する'}
        </button>
        <button ref={cancelRef} type="button" disabled={deleting} onClick={onClose}>
          キャンセル
        </button>
      </div>
    </dialog>
  )
}
