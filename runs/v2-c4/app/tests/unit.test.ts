import { describe, expect, it, vi } from 'vitest'
import { api } from '../src/api'
import { daysBetween, formatDate, todayString } from '../src/dates'
import { buildSearch, DEFAULT_FILTERS, parseFilters } from '../src/query'
import { assigneeLabel, dueNotes, visibleTasks } from '../src/tasks'
import { members, task } from './helpers/data'
import { setupServer } from './helpers/server'

describe('dates', () => {
  it('暦の上の日数を数える', () => {
    expect(daysBetween('2027-02-27', '2027-03-01')).toBe(2)
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
    expect(daysBetween('2027-01-01', '2026-12-31')).toBe(-1)
    // 夏時間の切り替えをまたいでも整数になる
    expect(daysBetween('2026-03-01', '2026-04-01')).toBe(31)
  })

  it('ローカルの日付で今日を返す', () => {
    expect(todayString(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    expect(todayString()).toBe('2026-11-24')
  })

  it('期限を YYYY/MM/DD で書く', () => {
    expect(formatDate('2026-12-01')).toBe('2026/12/01')
  })
})

describe('query', () => {
  it('初期値はパラメータを付けない', () => {
    expect(buildSearch('', DEFAULT_FILTERS)).toBe('')
    expect(buildSearch('?status=all&sort=due&q=', DEFAULT_FILTERS)).toBe('')
  })

  it('ほかのパラメータは書き方も位置も変えない', () => {
    const filters = { status: 'doing', keyword: ' a b ', sort: 'title' } as const
    expect(buildSearch('?x=%20y&status=todo&y=1&status=done', filters)).toBe(
      '?x=%20y&status=doing&y=1&q=+a+b+&sort=title',
    )
    expect(buildSearch('?a&&b=2', DEFAULT_FILTERS)).toBe('?a&b=2')
  })

  it('先頭の ? はなくてもよく、値の中の ? は残す', () => {
    expect(buildSearch('x=?1', DEFAULT_FILTERS)).toBe('?x=?1')
    expect(buildSearch('?x=?1', { ...DEFAULT_FILTERS, sort: 'created' })).toBe('?x=?1&sort=created')
  })

  it('+ を含む名前は空白として読む。q とは別のパラメータなので残す', () => {
    expect(parseFilters('?+q=a').keyword).toBe('')
    expect(buildSearch('?+q=a', { ...DEFAULT_FILTERS, keyword: 'b' })).toBe('?+q=a&q=b')
  })

  it('名前がエンコードされていても見分ける。デコードできない名前はそのまま残す', () => {
    expect(buildSearch('?%73ort=title&%E0=1', DEFAULT_FILTERS)).toBe('?%E0=1')
  })

  it('知らない値と、複数あるときの 2 つ目以降は使わない', () => {
    expect(parseFilters('?status=x&sort=y')).toEqual(DEFAULT_FILTERS)
    expect(parseFilters('?status=done&status=todo&q=a+b&q=c&sort=created&sort=title')).toEqual({
      status: 'done',
      keyword: 'a b',
      sort: 'created',
    })
  })

  it('Q-4：オブジェクトのプロパティ名と同じ値も、知らない値として扱う', () => {
    for (const value of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(parseFilters(`?status=${value}&sort=${value}`)).toEqual(DEFAULT_FILTERS)
    }
  })
})

describe('tasks', () => {
  const today = '2026-11-24'

  it('期限の注意', () => {
    expect(dueNotes(task({ dueDate: '2026-11-20' }), today)).toEqual(['期限切れ', '4 日超過'])
    expect(dueNotes(task({ dueDate: '2026-11-24', status: 'doing' }), today)).toEqual(['今日まで'])
    expect(dueNotes(task({ dueDate: '2026-11-25' }), today)).toEqual(['あと 1 日'])
    expect(dueNotes(task({ dueDate: '2026-12-01' }), today)).toEqual(['あと 7 日'])
    expect(dueNotes(task({ dueDate: '2026-12-02' }), today)).toEqual([])
    expect(dueNotes(task({ dueDate: '2026-11-20', status: 'done' }), today)).toEqual([])
    expect(dueNotes(task({ dueDate: null }), today)).toEqual([])
  })

  it('担当', () => {
    expect(assigneeLabel(task({ assigneeId: null }), members)).toBe('担当なし')
    expect(assigneeLabel(task({ assigneeId: 'm1' }), members)).toBe('担当 山田 太郎')
    expect(assigneeLabel(task({ assigneeId: 'm2' }), members)).toBe('担当 no-name@example.com')
    expect(assigneeLabel(task({ assigneeId: 'zz' }), members)).toBe('担当 不明なメンバー')
  })

  it('作成日時まで同じなら id の小さい順', () => {
    const createdAt = '2026-11-01T00:00:00.000Z'
    const list = [
      task({ id: 'b', title: 'x', createdAt, dueDate: '2026-12-01' }),
      task({ id: 'a', title: 'X', createdAt, dueDate: '2026-12-01' }),
      task({ id: 'c', title: 'x', createdAt, dueDate: '2026-12-01' }),
    ]
    for (const sort of ['due', 'created', 'title'] as const) {
      expect(visibleTasks(list, { ...DEFAULT_FILTERS, sort }).map((t) => t.id)).toEqual(['a', 'b', 'c'])
    }
  })
})

describe('api', () => {
  it('成功の応答の本文が JSON でなければ失敗として扱う', async () => {
    const server = setupServer({ tasks: [], members })
    server.reply('GET', '/api/tasks', new Response('not json', { status: 200 }))
    expect(await api.getTasks()).toEqual({ ok: false, status: 0 })
  })

  it('通信に失敗したら status は 0', async () => {
    const server = setupServer({ tasks: [], members })
    server.reply('GET', '/api/members', 'network')
    expect(await api.getMembers()).toEqual({ ok: false, status: 0 })
  })

  it('本文を送るときだけ JSON の Content-Type を付ける', async () => {
    setupServer({ tasks: [task({ id: 'a' })], members })
    const headersOf = () => {
      const calls = vi.mocked(fetch).mock.calls
      return calls[calls.length - 1][1]!.headers
    }
    await api.changeStatus('a', 'doing')
    expect(headersOf()).toEqual({ 'Content-Type': 'application/json' })
    await api.createTask({ title: 'x', description: '', dueDate: null, assigneeId: null })
    expect(headersOf()).toEqual({ 'Content-Type': 'application/json' })
    await api.getTasks()
    expect(headersOf()).toBeUndefined()
    await api.deleteTask('a')
    expect(headersOf()).toBeUndefined()
    await api.restoreTask('a')
    expect(headersOf()).toBeUndefined()
  })

  it('id をエンコードして送る', async () => {
    const server = setupServer({ tasks: [], members })
    expect(await api.deleteTask('a/b')).toEqual({ ok: false, status: 404 })
    expect(server.requests[0].path).toBe('/api/tasks/a%2Fb')
  })
})
