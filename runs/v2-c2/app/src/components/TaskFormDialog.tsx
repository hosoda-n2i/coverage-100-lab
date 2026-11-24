import { useId, useRef, useState, type FormEvent } from 'react'
import { todayString } from '../dates'
import { memberLabel } from '../tasks'
import type { Member, Task, TaskInput } from '../types'
import Modal from './Modal'

export type SaveResult = 'ok' | 'failed' | 'closed'

interface TaskFormDialogProps {
  /** 編集するタスク。追加では undefined */
  task?: Task
  members: Member[]
  /** 送信する。'failed' ならダイアログを開いたままにする */
  onSave: (input: TaskInput) => Promise<SaveResult>
  onCancel: () => void
}

interface Errors {
  title?: string
  description?: string
  dueDate?: string
}

function validate(title: string, description: string, dueDate: string, initialDueDate: string): Errors {
  const errors: Errors = {}
  const trimmed = title.trim()
  if (trimmed === '') errors.title = 'タイトルを入力してください。'
  else if (trimmed.length > 50) errors.title = 'タイトルは50文字以内で入力してください。'
  if (description.length > 500) errors.description = '説明は500文字以内で入力してください。'
  // E-3：開いたときと同じ期限は、今日より前でも通す
  if (dueDate !== '' && dueDate !== initialDueDate && dueDate < todayString()) {
    errors.dueDate = '期限は今日以降の日付を入力してください。'
  }
  return errors
}

function TaskFormDialog({ task, members, onSave, onCancel }: TaskFormDialogProps) {
  const id = useId()
  const titleRef = useRef<HTMLInputElement>(null)
  const initialDueDate = task?.dueDate ?? ''
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [dueDate, setDueDate] = useState(initialDueDate)
  const [assigneeId, setAssigneeId] = useState(task?.assigneeId ?? '')
  const [errors, setErrors] = useState<Errors>({})
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  const unknownAssignee =
    task?.assigneeId != null && !members.some((m) => m.id === task.assigneeId) ? task.assigneeId : null

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setFailed(false)
    const nextErrors = validate(title, description, dueDate, initialDueDate)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    setSaving(true)
    const result = await onSave({
      title: title.trim(),
      description,
      dueDate: dueDate === '' ? null : dueDate,
      assigneeId: assigneeId === '' ? null : assigneeId,
    })
    if (result === 'failed') {
      setSaving(false)
      setFailed(true)
    }
  }

  const errorId = (field: keyof Errors) => (errors[field] ? `${id}-${field}-error` : undefined)

  return (
    <Modal
      role="dialog"
      title={task ? 'タスクを編集' : 'タスクを追加'}
      initialFocusRef={titleRef}
      onEscape={() => {
        if (!saving) onCancel()
      }}
    >
      <form noValidate onSubmit={handleSubmit}>
        {failed && <p role="alert">保存に失敗しました。時間をおいて再度お試しください。</p>}
        <div className="field">
          <label htmlFor={`${id}-title`}>タイトル</label>
          <input
            ref={titleRef}
            id={`${id}-title`}
            type="text"
            value={title}
            disabled={saving}
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={errorId('title')}
            onChange={(e) => setTitle(e.target.value)}
          />
          {errors.title && (
            <p id={errorId('title')} className="field-error">
              {errors.title}
            </p>
          )}
        </div>
        <div className="field">
          <label htmlFor={`${id}-description`}>説明</label>
          <textarea
            id={`${id}-description`}
            value={description}
            disabled={saving}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={errorId('description')}
            onChange={(e) => setDescription(e.target.value)}
          />
          {errors.description && (
            <p id={errorId('description')} className="field-error">
              {errors.description}
            </p>
          )}
        </div>
        <div className="field">
          <label htmlFor={`${id}-due`}>期限</label>
          <input
            id={`${id}-due`}
            type="date"
            value={dueDate}
            disabled={saving}
            aria-invalid={errors.dueDate ? true : undefined}
            aria-describedby={errorId('dueDate')}
            onChange={(e) => setDueDate(e.target.value)}
          />
          {errors.dueDate && (
            <p id={errorId('dueDate')} className="field-error">
              {errors.dueDate}
            </p>
          )}
        </div>
        <div className="field">
          <label htmlFor={`${id}-assignee`}>担当者</label>
          <select
            id={`${id}-assignee`}
            value={assigneeId}
            disabled={saving}
            onChange={(e) => setAssigneeId(e.target.value)}
          >
            <option value="">担当なし</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {memberLabel(m)}
              </option>
            ))}
            {unknownAssignee !== null && <option value={unknownAssignee}>不明なメンバー</option>}
          </select>
        </div>
        <div className="actions">
          <button type="submit" disabled={saving}>
            {saving ? '保存中...' : '保存'}
          </button>
          <button type="button" disabled={saving} onClick={onCancel}>
            キャンセル
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default TaskFormDialog
