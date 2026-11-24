import { describe, expect, it } from 'vitest'
import {
  assigneeLabel,
  compareTasks,
  dueWarning,
  filterTasks,
  formatDueDate,
  sortTasks,
  toDateString,
} from '../src/taskUtils'
import { makeTask } from './helpers/fixtures'

describe('taskUtils', () => {
  it('toDateString はローカルの日付を YYYY-MM-DD にする', () => {
    expect(toDateString(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    expect(toDateString(new Date(2026, 11, 31, 0, 0))).toBe('2026-12-31')
  })

  it('formatDueDate', () => {
    expect(formatDueDate('2026-12-01')).toBe('期限 2026/12/01')
    expect(formatDueDate(null)).toBe('期限なし')
  })

  it('dueWarning', () => {
    const today = '2026-06-15'
    expect(dueWarning(makeTask({ dueDate: '2026-06-14' }), today)).toBe('期限切れ')
    expect(dueWarning(makeTask({ dueDate: '2025-12-31', status: 'doing' }), today)).toBe('期限切れ')
    expect(dueWarning(makeTask({ dueDate: '2026-06-15' }), today)).toBe('今日まで')
    expect(dueWarning(makeTask({ dueDate: '2026-06-16' }), today)).toBeNull()
    expect(dueWarning(makeTask({ dueDate: '2026-06-14', status: 'done' }), today)).toBeNull()
    expect(dueWarning(makeTask({ dueDate: null }), today)).toBeNull()
  })

  it('assigneeLabel', () => {
    const members = [
      { id: 'a', name: '山田 太郎', email: 'a@example.com' },
      { id: 'b', name: null, email: 'b@example.com' },
    ]
    expect(assigneeLabel(null, members)).toBe('担当なし')
    expect(assigneeLabel('a', members)).toBe('担当 山田 太郎')
    expect(assigneeLabel('b', members)).toBe('担当 b@example.com')
    expect(assigneeLabel('z', members)).toBe('担当 不明なメンバー')
  })

  it('compareTasks と sortTasks（L-5）', () => {
    const early = makeTask({ dueDate: '2026-01-01' })
    const late = makeTask({ dueDate: '2026-02-01' })
    const none = makeTask({ dueDate: null })
    expect(compareTasks(early, late)).toBeLessThan(0)
    expect(compareTasks(late, early)).toBeGreaterThan(0)
    expect(compareTasks(none, early)).toBeGreaterThan(0)
    expect(compareTasks(early, none)).toBeLessThan(0)

    const older = makeTask({ dueDate: null, createdAt: '2026-01-01T00:00:00.000Z' })
    const newer = makeTask({ dueDate: null, createdAt: '2026-01-01T00:00:01.000Z' })
    expect(sortTasks([older, late, newer, early]).map((t) => t.id)).toEqual([early.id, late.id, newer.id, older.id])
  })

  it('sortTasks は元の配列を変えない', () => {
    const tasks = [makeTask({ dueDate: null }), makeTask({ dueDate: '2026-01-01' })]
    const copy = [...tasks]
    sortTasks(tasks)
    expect(tasks).toEqual(copy)
  })

  it('filterTasks（F-1〜F-3）', () => {
    const tasks = [
      makeTask({ title: 'Write README', status: 'todo' }),
      makeTask({ title: 'review readme', status: 'doing' }),
      makeTask({ title: '買い物', status: 'todo' }),
    ]
    const titles = (status: Parameters<typeof filterTasks>[1], keyword: string) =>
      filterTasks(tasks, status, keyword).map((t) => t.title)
    expect(titles('all', '')).toEqual(['Write README', 'review readme', '買い物'])
    expect(titles('all', '　 \t')).toEqual(['Write README', 'review readme', '買い物'])
    expect(titles('all', ' ReadMe ')).toEqual(['Write README', 'review readme'])
    expect(titles('todo', '')).toEqual(['Write README', '買い物'])
    expect(titles('todo', 'readme')).toEqual(['Write README'])
    expect(titles('done', '')).toEqual([])
  })
})
