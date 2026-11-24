import { useId, useState } from 'react'
import { deleteTask } from '../api'
import { MESSAGES } from '../messages'
import type { Task } from '../types'
import { Modal } from './Modal'

interface DeleteDialogProps {
  task: Task
  onClose: () => void
  onDeleted: (id: string) => void
  /** 404 が返ったとき */
  onGone: () => void
}

export function DeleteDialog({ task, onClose, onDeleted, onGone }: DeleteDialogProps) {
  const bodyId = useId()
  const [deleting, setDeleting] = useState(false)
  const [failed, setFailed] = useState(false)

  async function handleDelete() {
    setFailed(false)
    setDeleting(true)
    const result = await deleteTask(task.id)
    if (result.ok) {
      onDeleted(task.id)
      return
    }
    if (result.reason === 'notFound') {
      onGone()
      return
    }
    setDeleting(false)
    setFailed(true)
  }

  return (
    <Modal role="alertdialog" title="タスクを削除" describedBy={bodyId} onCancel={onClose} busy={deleting}>
      <p id={bodyId}>{`「${task.title}」を削除します。この操作は取り消せません。`}</p>
      {failed && (
        <p role="alert" className="form-alert">
          {MESSAGES.deleteFailed}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="danger" onClick={handleDelete} disabled={deleting}>
          {deleting ? '削除中...' : '削除する'}
        </button>
        <button type="button" onClick={onClose} disabled={deleting} autoFocus>
          キャンセル
        </button>
      </div>
    </Modal>
  )
}
