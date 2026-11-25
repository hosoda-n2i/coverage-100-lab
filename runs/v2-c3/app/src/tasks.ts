import { daysBetween, formatDate } from './dates'
import type { Filters, Member, SortKey, Status, Task } from './types'

export const STATUS_LABELS: Record<Status, string> = {
  todo: '未着手',
  doing: '進行中',
  done: '完了',
}

/** サーバーが認める状態の変更 */
export const TRANSITIONS: Record<Status, Status[]> = {
  todo: ['doing'],
  doing: ['done', 'todo'],
  done: ['doing'],
}

export const STATUS_ACTIONS: Record<Status, { to: Status; label: string }[]> = {
  todo: [{ to: 'doing', label: '着手する' }],
  doing: [
    { to: 'done', label: '完了にする' },
    { to: 'todo', label: '未着手に戻す' },
  ],
  done: [{ to: 'doing', label: '進行中に戻す' }],
}

export function canChangeStatus(task: Task, to: Status): boolean {
  return TRANSITIONS[task.status].includes(to)
}

function compareString(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

/** 作成日時の新しい順、同じなら id の小さい順 */
function compareCreatedDesc(a: Task, b: Task): number {
  return Date.parse(b.createdAt) - Date.parse(a.createdAt) || compareString(a.id, b.id)
}

function compareDue(a: Task, b: Task): number {
  if (a.dueDate !== b.dueDate) {
    if (a.dueDate === null) return 1
    if (b.dueDate === null) return -1
    return compareString(a.dueDate, b.dueDate)
  }
  return compareCreatedDesc(a, b)
}

function compareTitle(a: Task, b: Task): number {
  return compareString(a.title.toLowerCase(), b.title.toLowerCase()) || compareCreatedDesc(a, b)
}

const COMPARATORS: Record<SortKey, (a: Task, b: Task) => number> = {
  due: compareDue,
  created: compareCreatedDesc,
  title: compareTitle,
}

/** 絞り込んで並べた、表示するタスク */
export function visibleTasks(tasks: Task[], filters: Filters): Task[] {
  const keyword = filters.keyword.trim().toLowerCase()
  return tasks
    .filter((task) => filters.status === 'all' || task.status === filters.status)
    .filter((task) => task.title.toLowerCase().includes(keyword))
    .sort(COMPARATORS[filters.sort])
}

export function dueLabel(task: Task): string {
  return task.dueDate === null ? '期限なし' : `期限 ${formatDate(task.dueDate)}`
}

/** 期限の注意（L-7、L-8、L-14、L-15） */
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
  return `担当 ${member ? memberLabel(member) : '不明なメンバー'}`
}
