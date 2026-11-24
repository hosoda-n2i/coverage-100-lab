import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { todayString } from './dates'
import { Modal } from './Modal'
import { memberLabel } from './tasks'
import type { Member, Task, TaskInput } from './types'

export type SaveOutcome = 'done' | 'failed'

interface TaskFormDialogProps {
  /** The task to edit. Omit to add a new task. */
  task?: Task
  members: Member[]
  onCancel: () => void
  /** Resolves `'failed'` when the dialog should stay open and show P-2. */
  onSave: (input: TaskInput) => Promise<SaveOutcome>
}

interface FieldErrors {
  title?: string
  description?: string
  dueDate?: string
}

const NO_ASSIGNEE = 'none'
const UNKNOWN_ASSIGNEE = 'unknown'
const memberValue = (id: string) => `member:${id}`

function initialAssignee(task: Task | undefined, members: Member[]): string {
  if (!task || task.assigneeId === null) return NO_ASSIGNEE
  return members.some((m) => m.id === task.assigneeId) ? memberValue(task.assigneeId) : UNKNOWN_ASSIGNEE
}

export function TaskFormDialog({ task, members, onCancel, onSave }: TaskFormDialogProps) {
  const id = useId()
  const titleRef = useRef<HTMLInputElement>(null)
  const heading = task ? 'タスクを編集' : 'タスクを追加'
  const initialDueDate = task?.dueDate ?? ''
  const hasUnknownAssignee = initialAssignee(task, members) === UNKNOWN_ASSIGNEE

  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [dueDate, setDueDate] = useState(initialDueDate)
  const [assignee, setAssignee] = useState(() => initialAssignee(task, members))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)

  function validate(): FieldErrors {
    const result: FieldErrors = {}
    const trimmed = title.trim()
    if (trimmed === '') result.title = 'タイトルを入力してください。'
    else if (trimmed.length > 50) result.title = 'タイトルは50文字以内で入力してください。'
    if (description.length > 500) result.description = '説明は500文字以内で入力してください。'
    const dueDateChanged = !task || dueDate !== initialDueDate
    if (dueDate !== '' && dueDateChanged && dueDate < todayString()) {
      result.dueDate = '期限は今日以降の日付を入力してください。'
    }
    return result
  }

  function toAssigneeId(): string | null {
    if (assignee === NO_ASSIGNEE) return null
    if (assignee === UNKNOWN_ASSIGNEE) return task?.assigneeId ?? null
    return assignee.slice(memberValue('').length)
  }

  async function save() {
    if (saving) return
    setSaveFailed(false)
    const found = validate()
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setSaving(true)
    const outcome = await onSave({
      title: title.trim(),
      description,
      dueDate: dueDate === '' ? null : dueDate,
      assigneeId: toAssigneeId(),
    })
    if (outcome === 'failed') {
      setSaving(false)
      setSaveFailed(true)
    }
  }

  function handleTitleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    void save()
  }

  const fieldIds = {
    title: `${id}-title`,
    description: `${id}-description`,
    dueDate: `${id}-due`,
    assignee: `${id}-assignee`,
  }
  const errorId = (field: keyof FieldErrors) => (errors[field] ? `${fieldIds[field]}-error` : undefined)
  const errorText = (field: keyof FieldErrors) =>
    errors[field] && (
      <p id={`${fieldIds[field]}-error`} className="field-error">
        {errors[field]}
      </p>
    )

  return (
    <Modal role="dialog" labelledBy={`${id}-heading`} initialFocus={titleRef} onEscape={saving ? null : onCancel}>
      <h2 id={`${id}-heading`}>{heading}</h2>
      {saveFailed && (
        <p role="alert" className="dialog-alert">
          保存に失敗しました。時間をおいて再度お試しください。
        </p>
      )}
      <div className="field">
        <label htmlFor={fieldIds.title}>タイトル</label>
        <input
          ref={titleRef}
          id={fieldIds.title}
          type="text"
          value={title}
          disabled={saving}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errorId('title')}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={handleTitleKeyDown}
        />
        {errorText('title')}
      </div>
      <div className="field">
        <label htmlFor={fieldIds.description}>説明</label>
        <textarea
          id={fieldIds.description}
          rows={4}
          value={description}
          disabled={saving}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={errorId('description')}
          onChange={(e) => setDescription(e.target.value)}
        />
        {errorText('description')}
      </div>
      <div className="field">
        <label htmlFor={fieldIds.dueDate}>期限</label>
        <input
          id={fieldIds.dueDate}
          type="date"
          value={dueDate}
          disabled={saving}
          aria-invalid={errors.dueDate ? true : undefined}
          aria-describedby={errorId('dueDate')}
          onChange={(e) => setDueDate(e.target.value)}
        />
        {errorText('dueDate')}
      </div>
      <div className="field">
        <label htmlFor={fieldIds.assignee}>担当者</label>
        <select
          id={fieldIds.assignee}
          value={assignee}
          disabled={saving}
          onChange={(e) => setAssignee(e.target.value)}
        >
          <option value={NO_ASSIGNEE}>担当なし</option>
          {members.map((m) => (
            <option key={m.id} value={memberValue(m.id)}>
              {memberLabel(m)}
            </option>
          ))}
          {hasUnknownAssignee && <option value={UNKNOWN_ASSIGNEE}>不明なメンバー</option>}
        </select>
      </div>
      <div className="dialog-actions">
        <button type="button" className="primary" disabled={saving} onClick={() => void save()}>
          {saving ? '保存中...' : '保存'}
        </button>
        <button type="button" disabled={saving} onClick={onCancel}>
          キャンセル
        </button>
      </div>
    </Modal>
  )
}
