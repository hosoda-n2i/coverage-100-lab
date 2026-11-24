import type { Member, SortKey, StatusFilter, Task, TaskStatus } from './types'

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

/** Whether the server allows changing a task from `from` to `to`. */
export function canChangeStatus(from: TaskStatus, to: TaskStatus): boolean {
  return STATUS_ACTIONS[from].some((action) => action.next === to)
}

const byCreatedThenId = (a: Task, b: Task): number => {
  const created = Date.parse(b.createdAt) - Date.parse(a.createdAt)
  if (created !== 0) return created
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

const byDueDate = (a: Task, b: Task): number => {
  if (a.dueDate === b.dueDate) return 0
  if (a.dueDate === null) return 1
  if (b.dueDate === null) return -1
  return a.dueDate < b.dueDate ? -1 : 1
}

const byTitle = (a: Task, b: Task): number => {
  const x = a.title.toLowerCase()
  const y = b.title.toLowerCase()
  return x < y ? -1 : x > y ? 1 : 0
}

export function sortTasks(tasks: Task[], sort: SortKey = 'due'): Task[] {
  const first = sort === 'due' ? byDueDate : sort === 'title' ? byTitle : () => 0
  return [...tasks].sort((a, b) => first(a, b) || byCreatedThenId(a, b))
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

/** Calendar days from `from` to `to` (both YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  const utc = (date: string) => {
    const [y, m, d] = date.split('-').map(Number)
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((utc(to) - utc(from)) / 86_400_000)
}

/** Notes about the due date, each shown as its own element. */
export function dueNotes(task: Task, today: string): string[] {
  if (task.status === 'done' || task.dueDate === null) return []
  const days = daysBetween(today, task.dueDate)
  if (days < 0) return ['期限切れ', `${-days} 日超過`]
  if (days === 0) return ['今日まで']
  if (days <= 7) return [`あと ${days} 日`]
  return []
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

// ---- URL query ----------------------------------------------------------------------------

export interface ViewSettings {
  status: StatusFilter
  keyword: string
  sort: SortKey
}

const STATUS_PARAMS: readonly string[] = ['todo', 'doing', 'done']
const SORT_PARAMS: readonly string[] = ['created', 'title']

/** Settings from a query string. Unknown values become the initial values. */
export function readViewSettings(search: string): ViewSettings {
  const params = new URLSearchParams(search)
  const status = params.get('status')
  const sort = params.get('sort')
  return {
    status: status !== null && STATUS_PARAMS.includes(status) ? (status as TaskStatus) : 'all',
    keyword: params.get('q') ?? '',
    sort: sort !== null && SORT_PARAMS.includes(sort) ? (sort as SortKey) : 'due',
  }
}

/** The query string for the settings. Parameters other than status, q and sort are kept. */
export function writeViewSettings(search: string, settings: ViewSettings): string {
  const params = new URLSearchParams(search)
  params.delete('status')
  params.delete('q')
  params.delete('sort')
  if (settings.status !== 'all') params.append('status', settings.status)
  if (settings.keyword !== '') params.append('q', settings.keyword)
  if (settings.sort !== 'due') params.append('sort', settings.sort)
  const query = params.toString()
  return query === '' ? '' : `?${query}`
}
