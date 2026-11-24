import { describe, expect, it } from 'vitest'
import {
  assigneeLabel,
  compareTasks,
  dueWarning,
  filterTasks,
  formatDueDate,
  toDateString,
  visibleTasks,
} from '../src/tasks'
import { makeTask, members } from './helpers'

describe('tasks', () => {
  it('toDateString はローカルの日付を YYYY-MM-DD で返す', () => {
    expect(toDateString(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })

  it('formatDueDate', () => {
    expect(formatDueDate('2026-12-01')).toBe('期限 2026/12/01')
    expect(formatDueDate(null)).toBe('期限なし')
  })

  it('dueWarning', () => {
    const today = '2026-11-24'
    expect(dueWarning(makeTask({ id: '1', title: 'a', dueDate: '2026-11-23' }), today)).toBe('期限切れ')
    expect(dueWarning(makeTask({ id: '1', title: 'a', dueDate: '2026-11-24', status: 'doing' }), today)).toBe(
      '今日まで',
    )
    expect(dueWarning(makeTask({ id: '1', title: 'a', dueDate: '2026-11-25' }), today)).toBeNull()
    expect(dueWarning(makeTask({ id: '1', title: 'a', dueDate: '2026-11-01', status: 'done' }), today)).toBeNull()
    expect(dueWarning(makeTask({ id: '1', title: 'a', dueDate: null }), today)).toBeNull()
  })

  it('assigneeLabel', () => {
    expect(assigneeLabel(null, members)).toBe('担当なし')
    expect(assigneeLabel('m1', members)).toBe('担当 山田 太郎')
    expect(assigneeLabel('m2', members)).toBe('担当 no-name@example.com')
    expect(assigneeLabel('zzz', members)).toBe('担当 不明なメンバー')
  })

  it('compareTasks: 期限の早い順、期限なしは後ろ、同じなら作成の新しい順', () => {
    const tasks = [
      makeTask({ id: 'a', title: 'a', dueDate: null, createdAt: '2026-01-01T00:00:00.000Z' }),
      makeTask({ id: 'b', title: 'b', dueDate: '2026-12-01', createdAt: '2026-01-01T00:00:00.000Z' }),
      makeTask({ id: 'c', title: 'c', dueDate: null, createdAt: '2026-01-02T00:00:00.000Z' }),
      makeTask({ id: 'd', title: 'd', dueDate: '2026-11-30', createdAt: '2026-01-01T00:00:00.000Z' }),
      makeTask({ id: 'e', title: 'e', dueDate: '2026-12-01', createdAt: '2026-01-03T00:00:00.000Z' }),
    ]
    expect([...tasks].sort(compareTasks).map((t) => t.id)).toEqual(['d', 'e', 'b', 'c', 'a'])
  })

  it('filterTasks', () => {
    const tasks = [
      makeTask({ id: '1', title: 'Write Docs', status: 'todo' }),
      makeTask({ id: '2', title: 'review docs', status: 'doing' }),
      makeTask({ id: '3', title: '買い物', status: 'done' }),
    ]
    expect(filterTasks(tasks, 'all', '').map((t) => t.id)).toEqual(['1', '2', '3'])
    expect(filterTasks(tasks, 'doing', '').map((t) => t.id)).toEqual(['2'])
    expect(filterTasks(tasks, 'all', '  DOCS ').map((t) => t.id)).toEqual(['1', '2'])
    expect(filterTasks(tasks, 'todo', 'docs').map((t) => t.id)).toEqual(['1'])
    expect(filterTasks(tasks, 'all', ' \t ').map((t) => t.id)).toEqual(['1', '2', '3'])
    expect(filterTasks(tasks, 'done', 'docs')).toEqual([])
  })

  it('visibleTasks は元の配列を変えない', () => {
    const tasks = [
      makeTask({ id: '1', title: 'a', dueDate: null }),
      makeTask({ id: '2', title: 'b', dueDate: '2026-12-01' }),
    ]
    expect(visibleTasks(tasks, 'all', '').map((t) => t.id)).toEqual(['2', '1'])
    expect(tasks.map((t) => t.id)).toEqual(['1', '2'])
  })
})
