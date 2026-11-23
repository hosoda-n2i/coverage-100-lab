import type { Member, StatusFilter, Task, TaskStatus } from './types'

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: '未着手',
  doing: '進行中',
  done: '完了',
}

export const STATUS_ACTIONS: Record<TaskStatus, { label: string; next: TaskStatus }[]> = {
  todo: [{ label: '着手する', next: 'doing' }],
  doing: [
    { label: '完了にする', next: 'done' },
    { label: '未着手に戻す', next: 'todo' },
  ],
  done: [{ label: '進行中に戻す', next: 'doing' }],
}

export const TITLE_MAX = 50
export const DESCRIPTION_MAX = 500

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** Today's date in the browser's local time zone, as YYYY-MM-DD. */
export function localToday(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.dueDate !== b.dueDate) {
      if (a.dueDate === null) return 1
      if (b.dueDate === null) return -1
      return a.dueDate < b.dueDate ? -1 : 1
    }
    return Date.parse(b.createdAt) - Date.parse(a.createdAt)
  })
}

export function filterTasks(tasks: Task[], status: StatusFilter, keyword: string): Task[] {
  const kw = keyword.trim().toLowerCase()
  return tasks.filter(
    (task) => (status === 'all' || task.status === status) && (kw === '' || task.title.toLowerCase().includes(kw)),
  )
}

export function formatDueDate(dueDate: string | null): string {
  return dueDate === null ? '期限なし' : `期限 ${dueDate.replaceAll('-', '/')}`
}

export function dueWarning(task: Task, today: string): '期限切れ' | '今日まで' | null {
  if (task.status === 'done' || task.dueDate === null) return null
  if (task.dueDate < today) return '期限切れ'
  if (task.dueDate === today) return '今日まで'
  return null
}

export function memberLabel(member: Member): string {
  return member.name ?? member.email
}

export function assigneeLabel(task: Task, members: Member[]): string {
  if (task.assigneeId === null) return '担当なし'
  const member = members.find((m) => m.id === task.assigneeId)
  return member ? `担当 ${memberLabel(member)}` : '担当 不明なメンバー'
}

export interface FormValues {
  title: string
  description: string
  dueDate: string
}

export interface FormErrors {
  title?: string
  description?: string
  dueDate?: string
}

export function validateForm(
  values: FormValues,
  options: { today: string; originalDueDate?: string | null },
): FormErrors {
  const errors: FormErrors = {}
  const title = values.title.trim()
  if (title === '') errors.title = 'タイトルを入力してください。'
  else if (title.length > TITLE_MAX) errors.title = 'タイトルは50文字以内で入力してください。'
  if (values.description.length > DESCRIPTION_MAX) errors.description = '説明は500文字以内で入力してください。'
  const dueDate = values.dueDate === '' ? null : values.dueDate
  const unchanged = options.originalDueDate !== undefined && dueDate === options.originalDueDate
  if (dueDate !== null && !unchanged && dueDate < options.today) {
    errors.dueDate = '期限は今日以降の日付を入力してください。'
  }
  return errors
}

export function hasErrors(errors: FormErrors): boolean {
  return Object.keys(errors).length > 0
}
