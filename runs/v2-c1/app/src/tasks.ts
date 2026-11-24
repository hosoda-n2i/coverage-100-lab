import { daysBetween, formatDate } from './dates'
import type { Filters, Member, SortKey, Status, Task } from './types'

export const STATUS_LABELS: Record<Status, string> = {
  todo: '未着手',
  doing: '進行中',
  done: '完了',
}

const TRANSITIONS: Record<Status, Status[]> = {
  todo: ['doing'],
  doing: ['done', 'todo'],
  done: ['doing'],
}

export function canChangeStatus(from: Status, to: Status): boolean {
  return TRANSITIONS[from].includes(to)
}

export const STATUS_ACTIONS: Record<Status, { to: Status; label: string }[]> = {
  todo: [{ to: 'doing', label: '着手する' }],
  doing: [
    { to: 'done', label: '完了にする' },
    { to: 'todo', label: '未着手に戻す' },
  ],
  done: [{ to: 'doing', label: '進行中に戻す' }],
}

export function matchesFilters(task: Task, filters: Filters): boolean {
  if (filters.status !== 'all' && task.status !== filters.status) return false
  const keyword = filters.q.trim().toLowerCase()
  return keyword === '' || task.title.toLowerCase().includes(keyword)
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

function compareCreatedDesc(a: Task, b: Task): number {
  return Date.parse(b.createdAt) - Date.parse(a.createdAt)
}

function compareDue(a: Task, b: Task): number {
  if (a.dueDate === b.dueDate) return 0
  if (a.dueDate === null) return 1
  if (b.dueDate === null) return -1
  return compareStrings(a.dueDate, b.dueDate)
}

function compareTitle(a: Task, b: Task): number {
  return compareStrings(a.title.toLowerCase(), b.title.toLowerCase())
}

const PRIMARY: Record<SortKey, ((a: Task, b: Task) => number) | null> = {
  due: compareDue,
  created: null,
  title: compareTitle,
}

export function sortTasks(tasks: Task[], sort: SortKey): Task[] {
  const primary = PRIMARY[sort]
  return [...tasks].sort(
    (a, b) => (primary?.(a, b) || 0) || compareCreatedDesc(a, b) || compareStrings(a.id, b.id),
  )
}

export function visibleTasks(tasks: Task[], filters: Filters): Task[] {
  return sortTasks(
    tasks.filter((t) => matchesFilters(t, filters)),
    filters.sort,
  )
}

export function dueLabel(task: Task): string {
  return task.dueDate === null ? '期限なし' : `期限 ${formatDate(task.dueDate)}`
}

/** Due-date warnings (L-7, L-8, L-14, L-15). */
export function dueWarnings(task: Task, today: string): string[] {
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
