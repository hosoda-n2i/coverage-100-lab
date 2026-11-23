import { useId, useState } from 'react'
import { deleteTask } from './api'
import type { Task } from './types'
import { useModalDialog } from './useModalDialog'

interface Props {
  task: Task
  onClose: () => void
  onDeleted: (id: string) => void
  onNotFound: () => void
}

export function DeleteDialog({ task, onClose, onDeleted, onNotFound }: Props) {
  const id = useId()
  const [deleting, setDeleting] = useState(false)
  const [failed, setFailed] = useState(false)
  const dialogRef = useModalDialog(deleting, onClose)

  async function handleDelete() {
    if (deleting) return
    setFailed(false)
    setDeleting(true)
    const result = await deleteTask(task.id)
    setDeleting(false)
    if (result.ok) onDeleted(task.id)
    else if (result.status === 404) onNotFound()
    else setFailed(true)
  }

  return (
    <dialog
      ref={dialogRef}
      role="alertdialog"
      aria-labelledby={`${id}-heading`}
      aria-describedby={`${id}-body`}
    >
      <h2 id={`${id}-heading`}>タスクを削除</h2>
      <p id={`${id}-body`}>「{task.title}」を削除します。この操作は取り消せません。</p>
      {failed && <p role="alert">削除に失敗しました。時間をおいて再度お試しください。</p>}
      <div>
        <button type="button" disabled={deleting} onClick={handleDelete}>
          {deleting ? '削除中...' : '削除する'}
        </button>
        <button type="button" disabled={deleting} onClick={onClose}>
          キャンセル
        </button>
      </div>
    </dialog>
  )
}
