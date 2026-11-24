import { useId, useRef, useState, type FormEvent } from 'react'
import { memberLabel, todayString, UNKNOWN_MEMBER_LABEL } from '../tasks'
import type { Member, Task, TaskInput } from '../types'
import {
  hasErrors,
  toTaskInput,
  validateTaskForm,
  type TaskFormErrors,
  type TaskFormValues,
} from '../validation'
import { Modal } from './Modal'

interface TaskFormDialogProps {
  /** 編集するタスク。追加なら `null` */
  task: Task | null
  members: Member[]
  /** 保存する。ダイアログを閉じる（または閉じられる）なら `true`、保存に失敗したら `false` */
  onSave: (input: TaskInput) => Promise<boolean>
  onClose: () => void
}

const SAVE_FAILED_MESSAGE = '保存に失敗しました。時間をおいて再度お試しください。'

function initialValues(task: Task | null): TaskFormValues {
  return {
    title: task?.title ?? '',
    description: task?.description ?? '',
    dueDate: task?.dueDate ?? '',
    assigneeId: task?.assigneeId ?? '',
  }
}

export function TaskFormDialog({ task, members, onSave, onClose }: TaskFormDialogProps) {
  const id = useId()
  const ids = {
    heading: `${id}-heading`,
    title: `${id}-title`,
    description: `${id}-description`,
    dueDate: `${id}-due-date`,
    assignee: `${id}-assignee`,
  }
  const errorId = (field: keyof TaskFormErrors) => `${id}-${field}-error`

  const [values, setValues] = useState(() => initialValues(task))
  const [errors, setErrors] = useState<TaskFormErrors>({})
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const descriptionRef = useRef<HTMLTextAreaElement>(null)
  const dueDateRef = useRef<HTMLInputElement>(null)

  const heading = task ? 'タスクを編集' : 'タスクを追加'
  const assigneeIsUnknown =
    task !== null && task.assigneeId !== null && !members.some((m) => m.id === task.assigneeId)

  function update(field: keyof TaskFormValues, value: string) {
    setValues((prev) => ({ ...prev, [field]: value }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaveFailed(false)
    const nextErrors = validateTaskForm(values, {
      today: todayString(),
      initialDueDate: task ? (task.dueDate ?? '') : undefined,
    })
    setErrors(nextErrors)
    if (hasErrors(nextErrors)) {
      const fieldRefs = { title: titleRef, description: descriptionRef, dueDate: dueDateRef }
      const firstInvalid = (['title', 'description', 'dueDate'] as const).find((field) => nextErrors[field])
      if (firstInvalid) fieldRefs[firstInvalid].current?.focus()
      return
    }
    setSaving(true)
    const closed = await onSave(toTaskInput(values))
    if (!closed) {
      setSaving(false)
      setSaveFailed(true)
    }
  }

  function fieldProps(field: keyof TaskFormErrors) {
    const error = errors[field]
    return {
      id: ids[field],
      disabled: saving,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': error ? errorId(field) : undefined,
    }
  }

  function renderError(field: keyof TaskFormErrors) {
    const error = errors[field]
    return error ? (
      <p id={errorId(field)} className="field-error">
        {error}
      </p>
    ) : null
  }

  return (
    <Modal role="dialog" labelledBy={ids.heading} busy={saving} onClose={onClose}>
      <h2 id={ids.heading}>{heading}</h2>
      <form noValidate onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor={ids.title}>タイトル</label>
          <input
            {...fieldProps('title')}
            ref={titleRef}
            type="text"
            autoFocus
            value={values.title}
            onChange={(e) => update('title', e.target.value)}
          />
          {renderError('title')}
        </div>
        <div className="field">
          <label htmlFor={ids.description}>説明</label>
          <textarea
            {...fieldProps('description')}
            ref={descriptionRef}
            rows={4}
            value={values.description}
            onChange={(e) => update('description', e.target.value)}
          />
          {renderError('description')}
        </div>
        <div className="field">
          <label htmlFor={ids.dueDate}>期限</label>
          <input
            {...fieldProps('dueDate')}
            ref={dueDateRef}
            type="date"
            value={values.dueDate}
            onChange={(e) => update('dueDate', e.target.value)}
          />
          {renderError('dueDate')}
        </div>
        <div className="field">
          <label htmlFor={ids.assignee}>担当者</label>
          <select
            id={ids.assignee}
            disabled={saving}
            value={values.assigneeId}
            onChange={(e) => update('assigneeId', e.target.value)}
          >
            <option value="">担当なし</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {memberLabel(member)}
              </option>
            ))}
            {/* 値は元の assigneeId のままにして、選んだまま保存すると元の値を送る */}
            {assigneeIsUnknown && <option value={task.assigneeId ?? ''}>{UNKNOWN_MEMBER_LABEL}</option>}
          </select>
        </div>
        {saveFailed && (
          <p role="alert" className="dialog-error">
            {SAVE_FAILED_MESSAGE}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" onClick={onClose} disabled={saving}>
            キャンセル
          </button>
          <button type="submit" className="primary" disabled={saving}>
            {saving ? '保存中...' : '保存'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
