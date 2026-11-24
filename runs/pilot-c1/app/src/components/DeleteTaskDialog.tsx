import { useId, useState } from 'react'
import type { Task } from '../types'
import { Modal } from './Modal'

interface DeleteTaskDialogProps {
  task: Task
  /** 削除する。ダイアログを閉じる（または閉じられる）なら `true`、削除に失敗したら `false` */
  onDelete: () => Promise<boolean>
  onClose: () => void
}

const DELETE_FAILED_MESSAGE = '削除に失敗しました。時間をおいて再度お試しください。'

export function DeleteTaskDialog({ task, onDelete, onClose }: DeleteTaskDialogProps) {
  const id = useId()
  const headingId = `${id}-heading`
  const bodyId = `${id}-body`
  const [deleting, setDeleting] = useState(false)
  const [failed, setFailed] = useState(false)

  async function handleDelete() {
    if (deleting) return
    setFailed(false)
    setDeleting(true)
    const closed = await onDelete()
    if (!closed) {
      setDeleting(false)
      setFailed(true)
    }
  }

  return (
    <Modal role="alertdialog" labelledBy={headingId} describedBy={bodyId} busy={deleting} onClose={onClose}>
      <h2 id={headingId}>タスクを削除</h2>
      <p id={bodyId}>{`「${task.title}」を削除します。この操作は取り消せません。`}</p>
      {failed && (
        <p role="alert" className="dialog-error">
          {DELETE_FAILED_MESSAGE}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" onClick={onClose} disabled={deleting} autoFocus>
          キャンセル
        </button>
        <button type="button" className="danger" onClick={handleDelete} disabled={deleting}>
          {deleting ? '削除中...' : '削除する'}
        </button>
      </div>
    </Modal>
  )
}
