import type { Member, StatusFilter, Task, TaskStatus } from './types'

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: '未着手',
  doing: '進行中',
  done: '完了',
}

/** 状態を変えるボタン（S-1） */
export const STATUS_ACTIONS: Record<TaskStatus, { label: string; to: TaskStatus }[]> = {
  todo: [{ label: '着手する', to: 'doing' }],
  doing: [
    { label: '完了にする', to: 'done' },
    { label: '未着手に戻す', to: 'todo' },
  ],
  done: [{ label: '進行中に戻す', to: 'doing' }],
}

export const FILTER_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'すべて' },
  { value: 'todo', label: STATUS_LABELS.todo },
  { value: 'doing', label: STATUS_LABELS.doing },
  { value: 'done', label: STATUS_LABELS.done },
]

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** ローカルの日付を YYYY-MM-DD で返す */
export function toDateString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function todayString(): string {
  return toDateString(new Date())
}

export function formatDueDate(dueDate: string | null): string {
  return dueDate === null ? '期限なし' : `期限 ${dueDate.replaceAll('-', '/')}`
}

/** 期限の注意（L-7〜L-9）。`today` は YYYY-MM-DD */
export function dueWarning(task: Task, today: string): string | null {
  if (task.status === 'done' || task.dueDate === null) return null
  if (task.dueDate < today) return '期限切れ'
  if (task.dueDate === today) return '今日まで'
  return null
}

export function memberLabel(member: Member): string {
  return member.name ?? member.email
}

export function assigneeLabel(assigneeId: string | null, members: Member[]): string {
  if (assigneeId === null) return '担当なし'
  const member = members.find((m) => m.id === assigneeId)
  return `担当 ${member ? memberLabel(member) : '不明なメンバー'}`
}

/** 期限の早い順。期限なしは最後。同じなら作成日時の新しい順（L-5） */
export function compareTasks(a: Task, b: Task): number {
  if (a.dueDate !== b.dueDate) {
    if (a.dueDate === null) return 1
    if (b.dueDate === null) return -1
    return a.dueDate < b.dueDate ? -1 : 1
  }
  return Date.parse(b.createdAt) - Date.parse(a.createdAt)
}

export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort(compareTasks)
}

/** 状態とキーワードで絞り込む（F-1〜F-3） */
export function filterTasks(tasks: Task[], status: StatusFilter, keyword: string): Task[] {
  const needle = keyword.trim().toLowerCase()
  return tasks.filter(
    (task) => (status === 'all' || task.status === status) && task.title.toLowerCase().includes(needle),
  )
}
