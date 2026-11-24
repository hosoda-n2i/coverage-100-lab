import { useId, useState, type FormEvent } from 'react'
import { createTask, updateTask } from '../api'
import { MESSAGES } from '../messages'
import { memberLabel, todayString } from '../taskUtils'
import type { Member, Task, TaskInput } from '../types'
import { validateTaskForm, type TaskFormErrors, type TaskFormValues } from '../validation'
import { Modal } from './Modal'

interface TaskFormDialogProps {
  /** 編集するタスク。追加では null */
  task: Task | null
  members: Member[]
  onClose: () => void
  onSaved: (task: Task) => void
  /** 編集で 404 が返ったとき */
  onGone: () => void
}

function initialValues(task: Task | null): TaskFormValues {
  if (task === null) return { title: '', description: '', dueDate: '', assigneeId: '' }
  return {
    title: task.title,
    description: task.description,
    dueDate: task.dueDate ?? '',
    assigneeId: task.assigneeId ?? '',
  }
}

export function TaskFormDialog({ task, members, onClose, onSaved, onGone }: TaskFormDialogProps) {
  const id = useId()
  const [values, setValues] = useState(() => initialValues(task))
  const [errors, setErrors] = useState<TaskFormErrors>({})
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  // メンバーの一覧にない担当者（E-2）。選択肢の値には元の id をそのまま使う
  const unknownAssigneeId =
    task !== null && task.assigneeId !== null && !members.some((m) => m.id === task.assigneeId)
      ? task.assigneeId
      : null

  function update(field: keyof TaskFormValues, value: string) {
    setValues((prev) => ({ ...prev, [field]: value }))
  }

  function errorProps(field: keyof TaskFormErrors) {
    return errors[field] ? { 'aria-invalid': true, 'aria-describedby': `${id}-${field}-error` } : {}
  }

  function errorText(field: keyof TaskFormErrors) {
    return (
      errors[field] && (
        <p id={`${id}-${field}-error`} className="field-error">
          {errors[field]}
        </p>
      )
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFailed(false)
    const nextErrors = validateTaskForm(values, {
      today: todayString(),
      initialDueDate: task === null ? null : task.dueDate,
    })
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    const input: TaskInput = {
      title: values.title.trim(),
      description: values.description,
      dueDate: values.dueDate === '' ? null : values.dueDate,
      assigneeId: values.assigneeId === '' ? null : values.assigneeId,
    }
    setSaving(true)
    const result = await (task === null ? createTask(input) : updateTask(task.id, input))
    if (result.ok) {
      onSaved(result.data)
      return
    }
    if (task !== null && result.reason === 'notFound') {
      onGone()
      return
    }
    setSaving(false)
    setFailed(true)
  }

  return (
    <Modal role="dialog" title={task === null ? 'タスクを追加' : 'タスクを編集'} onCancel={onClose} busy={saving}>
      <form className="task-form" noValidate onSubmit={handleSubmit}>
        {failed && (
          <p role="alert" className="form-alert">
            {MESSAGES.saveFailed}
          </p>
        )}
        <div className="field">
          <label htmlFor={`${id}-title`}>タイトル</label>
          <input
            id={`${id}-title`}
            type="text"
            value={values.title}
            onChange={(e) => update('title', e.target.value)}
            disabled={saving}
            autoFocus
            {...errorProps('title')}
          />
          {errorText('title')}
        </div>
        <div className="field">
          <label htmlFor={`${id}-description`}>説明</label>
          <textarea
            id={`${id}-description`}
            rows={4}
            value={values.description}
            onChange={(e) => update('description', e.target.value)}
            disabled={saving}
            {...errorProps('description')}
          />
          {errorText('description')}
        </div>
        <div className="field">
          <label htmlFor={`${id}-dueDate`}>期限</label>
          <input
            id={`${id}-dueDate`}
            type="date"
            value={values.dueDate}
            onChange={(e) => update('dueDate', e.target.value)}
            disabled={saving}
            {...errorProps('dueDate')}
          />
          {errorText('dueDate')}
        </div>
        <div className="field">
          <label htmlFor={`${id}-assignee`}>担当者</label>
          <select
            id={`${id}-assignee`}
            value={values.assigneeId}
            onChange={(e) => update('assigneeId', e.target.value)}
            disabled={saving}
          >
            <option value="">担当なし</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {memberLabel(member)}
              </option>
            ))}
            {unknownAssigneeId !== null && <option value={unknownAssigneeId}>不明なメンバー</option>}
          </select>
        </div>
        <div className="dialog-actions">
          <button type="submit" className="primary" disabled={saving}>
            {saving ? '保存中...' : '保存'}
          </button>
          <button type="button" onClick={onClose} disabled={saving}>
            キャンセル
          </button>
        </div>
      </form>
    </Modal>
  )
}
