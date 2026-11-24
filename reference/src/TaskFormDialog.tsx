import { useId, useRef, useState, type FormEvent } from 'react'
import { createTask, updateTask, type MutationResult } from './api'
import { hasErrors, localToday, memberLabel, validateForm, type FormErrors } from './logic'
import type { Member, Task } from './types'
import { useModalDialog } from './useModalDialog'

const NO_ASSIGNEE = ''
const UNKNOWN_ASSIGNEE = '__unknown__'

interface Props {
  task: Task | null
  members: Member[]
  onClose: () => void
  onSaved: (task: Task) => void
  onNotFound: () => void
}

function initialAssignee(task: Task | null, members: Member[]): string {
  if (task === null || task.assigneeId === null) return NO_ASSIGNEE
  return members.some((m) => m.id === task.assigneeId) ? task.assigneeId : UNKNOWN_ASSIGNEE
}

export function TaskFormDialog({ task, members, onClose, onSaved, onNotFound }: Props) {
  const id = useId()
  const isEdit = task !== null
  const heading = isEdit ? 'タスクを編集' : 'タスクを追加'
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [dueDate, setDueDate] = useState(task?.dueDate ?? '')
  const [assignee, setAssignee] = useState(() => initialAssignee(task, members))
  const [errors, setErrors] = useState<FormErrors>({})
  const [saveFailed, setSaveFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const dialogRef = useModalDialog(saving, onClose, titleRef)
  const hasUnknownAssignee = task !== null && initialAssignee(task, members) === UNKNOWN_ASSIGNEE

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const nextErrors = validateForm(
      { title, description, dueDate },
      { today: localToday(), originalDueDate: isEdit ? task.dueDate : undefined },
    )
    setErrors(nextErrors)
    setSaveFailed(false)
    if (hasErrors(nextErrors)) return

    const input = {
      title: title.trim(),
      description,
      dueDate: dueDate === '' ? null : dueDate,
      assigneeId:
        assignee === NO_ASSIGNEE ? null : assignee === UNKNOWN_ASSIGNEE ? (task?.assigneeId ?? null) : assignee,
    }
    setSaving(true)
    const result: MutationResult<Task> = isEdit ? await updateTask(task.id, input) : await createTask(input)
    setSaving(false)
    if (result.ok) {
      onSaved(result.value)
    } else if (isEdit && result.status === 404) {
      onNotFound()
    } else {
      setSaveFailed(true)
    }
  }

  const errorId = (field: keyof FormErrors) => `${id}-${field}-error`
  const describedBy = (field: keyof FormErrors) => (errors[field] ? errorId(field) : undefined)

  return (
    <dialog ref={dialogRef} aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`}>{heading}</h2>
      <form noValidate onSubmit={handleSubmit}>
        <div>
          <label htmlFor={`${id}-title`}>タイトル</label>
          <input
            id={`${id}-title`}
            ref={titleRef}
            type="text"
            value={title}
            disabled={saving}
            aria-describedby={describedBy('title')}
            onChange={(e) => setTitle(e.target.value)}
          />
          {errors.title && <p id={errorId('title')}>{errors.title}</p>}
        </div>
        <div>
          <label htmlFor={`${id}-description`}>説明</label>
          <textarea
            id={`${id}-description`}
            value={description}
            disabled={saving}
            aria-describedby={describedBy('description')}
            onChange={(e) => setDescription(e.target.value)}
          />
          {errors.description && <p id={errorId('description')}>{errors.description}</p>}
        </div>
        <div>
          <label htmlFor={`${id}-due`}>期限</label>
          <input
            id={`${id}-due`}
            type="date"
            value={dueDate}
            disabled={saving}
            aria-describedby={describedBy('dueDate')}
            onChange={(e) => setDueDate(e.target.value)}
          />
          {errors.dueDate && <p id={errorId('dueDate')}>{errors.dueDate}</p>}
        </div>
        <div>
          <label htmlFor={`${id}-assignee`}>担当者</label>
          <select
            id={`${id}-assignee`}
            value={assignee}
            disabled={saving}
            onChange={(e) => setAssignee(e.target.value)}
          >
            <option value={NO_ASSIGNEE}>担当なし</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {memberLabel(m)}
              </option>
            ))}
            {hasUnknownAssignee && <option value={UNKNOWN_ASSIGNEE}>不明なメンバー</option>}
          </select>
        </div>
        {saveFailed && <p role="alert">保存に失敗しました。時間をおいて再度お試しください。</p>}
        <div>
          <button type="submit" disabled={saving}>
            {saving ? '保存中...' : '保存'}
          </button>
          <button type="button" disabled={saving} onClick={onClose}>
            キャンセル
          </button>
        </div>
      </form>
    </dialog>
  )
}
