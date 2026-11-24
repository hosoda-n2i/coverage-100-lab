import { describe, expect, it } from 'vitest'
import { daysBetween, formatDate, todayString } from '../src/dates'
import { buildSearch, parseFilters } from '../src/query'
import { assigneeLabel, dueWarnings, sortTasks } from '../src/tasks'
import type { Task } from '../src/types'
import { MEMBERS, makeTask } from './helpers'

describe('dates', () => {
  it('数える日数は暦の上の日数', () => {
    expect(daysBetween('2027-02-27', '2027-03-01')).toBe(2)
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
    expect(daysBetween('2027-01-01', '2026-12-31')).toBe(-1)
  })

  it('ローカルの日付で今日を作る', () => {
    expect(todayString(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })

  it('YYYY/MM/DD で表示する', () => {
    expect(formatDate('2026-12-01')).toBe('2026/12/01')
  })
})

describe('期限の注意', () => {
  const today = '2026-11-24'
  const warn = (dueDate: string | null, status: Task['status'] = 'todo') =>
    dueWarnings(makeTask({ dueDate, status }), today)

  it.each([
    ['2026-11-23', ['期限切れ', '1 日超過']],
    ['2025-11-24', ['期限切れ', '365 日超過']],
    ['2026-11-24', ['今日まで']],
    ['2026-11-25', ['あと 1 日']],
    ['2026-12-01', ['あと 7 日']],
    ['2026-12-02', []],
  ])('期限 %s', (dueDate, expected) => {
    expect(warn(dueDate)).toEqual(expected)
  })

  it('完了と期限なしには表示しない', () => {
    expect(warn('2026-11-01', 'done')).toEqual([])
    expect(warn(null)).toEqual([])
  })
})

describe('担当', () => {
  it.each([
    [null, '担当なし'],
    ['m1', '担当 山田 太郎'],
    ['m2', '担当 no-name@example.com'],
    ['m9', '担当 不明なメンバー'],
  ])('%s', (assigneeId, expected) => {
    expect(assigneeLabel(makeTask({ assigneeId }), MEMBERS)).toBe(expected)
  })
})

describe('sortTasks', () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString()
  const tasks = [
    makeTask({ id: 'a', title: 'beta', dueDate: '2026-12-01', createdAt: at(1) }),
    makeTask({ id: 'b', title: 'Alpha', dueDate: null, createdAt: at(2) }),
    makeTask({ id: 'c', title: 'alpha', dueDate: '2026-12-01', createdAt: at(3) }),
    makeTask({ id: 'd', title: 'gamma', dueDate: null, createdAt: at(4) }),
    makeTask({ id: 'e', title: 'Beta', dueDate: '2026-11-30', createdAt: at(3) }),
    makeTask({ id: 'f', title: 'beta', dueDate: '2026-11-30', createdAt: at(3) }),
  ]
  const ids = (sorted: Task[]) => sorted.map((t) => t.id).join('')

  it('期限の早い順。期限なしは後ろ。同じなら作成の新しい順、さらに id 順', () => {
    expect(ids(sortTasks(tasks, 'due'))).toBe('efcadb')
  })

  it('作成の新しい順。同じなら id 順', () => {
    expect(ids(sortTasks(tasks, 'created'))).toBe('dcefba')
  })

  it('タイトル順は小文字にして比べる。同じなら作成の新しい順、さらに id 順', () => {
    expect(ids(sortTasks(tasks, 'title'))).toBe('cbefad')
  })
})

describe('URL のクエリ', () => {
  it('読み取る。知らない値は初期値、重複は最初の値', () => {
    expect(parseFilters('?status=doing&q=%20a%20&sort=title')).toEqual({ status: 'doing', q: ' a ', sort: 'title' })
    expect(parseFilters('?status=bad&sort=due')).toEqual({ status: 'all', q: '', sort: 'due' })
    expect(parseFilters('?status=done&status=todo&sort=created&sort=title')).toEqual({
      status: 'done',
      q: '',
      sort: 'created',
    })
  })

  it('決まりの形なら null を返す', () => {
    expect(buildSearch('?x=1&status=todo', { status: 'todo', q: '', sort: 'due' })).toBeNull()
    expect(buildSearch('', { status: 'all', q: '', sort: 'due' })).toBeNull()
  })

  it('ほかのパラメータを残して直す', () => {
    expect(buildSearch('?x=1&status=all&sort=due&y=2', { status: 'all', q: '', sort: 'due' })).toBe('?x=1&y=2')
    expect(buildSearch('?q=a&q=b', { status: 'all', q: 'a', sort: 'due' })).toBe('?q=a')
    expect(buildSearch('?status=all', { status: 'all', q: '', sort: 'due' })).toBe('')
  })
})
