import type { Member, StatusFilter, Task, TaskStatus } from './types'

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: '未着手',
  doing: '進行中',
  done: '完了',
}

export const STATUS_FILTER_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'すべて' },
  { value: 'todo', label: STATUS_LABELS.todo },
  { value: 'doing', label: STATUS_LABELS.doing },
  { value: 'done', label: STATUS_LABELS.done },
]

/** 状態ごとの、状態を変えるボタン */
export const STATUS_ACTIONS: Record<TaskStatus, { to: TaskStatus; label: string }[]> = {
  todo: [{ to: 'doing', label: '着手する' }],
  doing: [
    { to: 'done', label: '完了にする' },
    { to: 'todo', label: '未着手に戻す' },
  ],
  done: [{ to: 'doing', label: '進行中に戻す' }],
}

export const UNKNOWN_MEMBER_LABEL = '不明なメンバー'

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** ブラウザのローカルの日付を `YYYY-MM-DD` で返す */
export function toDateString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function todayString(): string {
  return toDateString(new Date())
}

export function formatDueDate(dueDate: string | null): string {
  return dueDate === null ? '期限なし' : `期限 ${dueDate.replaceAll('-', '/')}`
}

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
  return `担当 ${member ? memberLabel(member) : UNKNOWN_MEMBER_LABEL}`
}

/** 期限の早い順。期限なしは後ろ。同じ期限どうし、期限なしどうしは作成日時の新しい順 */
export function compareTasks(a: Task, b: Task): number {
  if (a.dueDate !== b.dueDate) {
    if (a.dueDate === null) return 1
    if (b.dueDate === null) return -1
    return a.dueDate < b.dueDate ? -1 : 1
  }
  return Date.parse(b.createdAt) - Date.parse(a.createdAt)
}

export function filterTasks(tasks: Task[], status: StatusFilter, keyword: string): Task[] {
  const needle = keyword.trim().toLowerCase()
  return tasks.filter(
    (task) =>
      (status === 'all' || task.status === status) &&
      (needle === '' || task.title.toLowerCase().includes(needle)),
  )
}

export function visibleTasks(tasks: Task[], status: StatusFilter, keyword: string): Task[] {
  return filterTasks(tasks, status, keyword).sort(compareTasks)
}
