import { describe, expect, it } from 'vitest'
import {
  assigneeLabel,
  canChangeStatus,
  daysBetween,
  dueNotes,
  filterTasks,
  formatDueDate,
  localToday,
  readViewSettings,
  sortTasks,
  validateForm,
  writeViewSettings,
} from '../src/logic'
import type { Member, Task } from '../src/types'

function task(overrides: Partial<Task>): Task {
  return {
    id: '1',
    title: 'タスク',
    description: '',
    status: 'todo',
    dueDate: null,
    assigneeId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const members: Member[] = [
  { id: 'm1', name: '山田 太郎', email: 'yamada@example.com' },
  { id: 'm2', name: null, email: 'no-name@example.com' },
]

describe('sortTasks', () => {
  it('期限の早い順に並べ、期限のないタスクを最後に置き、同じ期限は作成日時の新しい順にする', () => {
    const tasks = [
      task({ id: 'a', dueDate: null, createdAt: '2026-01-01T00:00:00.000Z' }),
      task({ id: 'b', dueDate: '2026-03-01', createdAt: '2026-01-01T00:00:00.000Z' }),
      task({ id: 'c', dueDate: '2026-02-01', createdAt: '2026-01-01T00:00:00.000Z' }),
      task({ id: 'd', dueDate: '2026-03-01', createdAt: '2026-01-02T00:00:00.000Z' }),
      task({ id: 'e', dueDate: null, createdAt: '2026-01-03T00:00:00.000Z' }),
    ]
    expect(sortTasks(tasks).map((t) => t.id)).toEqual(['c', 'd', 'b', 'e', 'a'])
  })

  it('作成の新しい順に並べ、作成日時が同じなら id の小さい順にする', () => {
    const tasks = [
      task({ id: 'b', createdAt: '2026-01-02T00:00:00.000Z' }),
      task({ id: 'c', createdAt: '2026-01-03T00:00:00.000Z' }),
      task({ id: 'a', createdAt: '2026-01-02T00:00:00.000Z' }),
    ]
    expect(sortTasks(tasks, 'created').map((t) => t.id)).toEqual(['c', 'a', 'b'])
  })

  it('タイトル順は小文字にした文字列の小さい順で、同じなら作成日時の新しい順にする', () => {
    const tasks = [
      task({ id: 'a', title: 'beta', createdAt: '2026-01-01T00:00:00.000Z' }),
      task({ id: 'b', title: 'Alpha', createdAt: '2026-01-01T00:00:00.000Z' }),
      task({ id: 'c', title: 'BETA', createdAt: '2026-01-02T00:00:00.000Z' }),
    ]
    expect(sortTasks(tasks, 'title').map((t) => t.id)).toEqual(['b', 'c', 'a'])
  })
})

describe('canChangeStatus', () => {
  it('サーバーが認める 4 つの変更だけを認める', () => {
    expect(canChangeStatus('todo', 'doing')).toBe(true)
    expect(canChangeStatus('doing', 'todo')).toBe(true)
    expect(canChangeStatus('todo', 'done')).toBe(false)
    expect(canChangeStatus('done', 'done')).toBe(false)
  })
})

describe('filterTasks', () => {
  const tasks = [
    task({ id: 'a', title: 'Write Report', status: 'todo' }),
    task({ id: 'b', title: 'report review', status: 'doing' }),
    task({ id: 'c', title: '買い物', status: 'doing' }),
  ]

  it('前後の空白を除いたキーワードを、大文字と小文字を区別せずにタイトルから探す', () => {
    expect(filterTasks(tasks, 'all', '  REPORT ').map((t) => t.id)).toEqual(['a', 'b'])
  })

  it('状態とキーワードの両方に合うタスクだけを返す', () => {
    expect(filterTasks(tasks, 'doing', 'report').map((t) => t.id)).toEqual(['b'])
  })
})

describe('formatDueDate', () => {
  it('期限を「期限 YYYY/MM/DD」、期限なしを「期限なし」にする', () => {
    expect(formatDueDate('2026-12-01')).toBe('期限 2026/12/01')
    expect(formatDueDate(null)).toBe('期限なし')
  })
})

describe('daysBetween', () => {
  it('月と年をまたいで暦の日数を数える', () => {
    expect(daysBetween('2027-02-27', '2027-03-01')).toBe(2)
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
    expect(daysBetween('2028-03-01', '2028-02-28')).toBe(-2)
  })
})

describe('dueNotes', () => {
  const today = '2026-03-10'

  it('期限切れと超過の日数、今日まで、7 日後までの残りの日数を返す', () => {
    expect(dueNotes(task({ dueDate: '2026-03-09' }), today)).toEqual(['期限切れ', '1 日超過'])
    expect(dueNotes(task({ dueDate: '2026-03-10' }), today)).toEqual(['今日まで'])
    expect(dueNotes(task({ dueDate: '2026-03-11' }), today)).toEqual(['あと 1 日'])
    expect(dueNotes(task({ dueDate: '2026-03-17' }), today)).toEqual(['あと 7 日'])
  })

  it('8 日後以降、期限なし、完了のタスクには何も返さない', () => {
    expect(dueNotes(task({ dueDate: '2026-03-18' }), today)).toEqual([])
    expect(dueNotes(task({ dueDate: null }), today)).toEqual([])
    expect(dueNotes(task({ dueDate: '2026-03-09', status: 'done' }), today)).toEqual([])
  })
})

describe('assigneeLabel', () => {
  it('担当者の名前、名前がなければメールアドレス、一覧になければ不明なメンバーを返す', () => {
    expect(assigneeLabel(task({ assigneeId: null }), members)).toBe('担当なし')
    expect(assigneeLabel(task({ assigneeId: 'm1' }), members)).toBe('担当 山田 太郎')
    expect(assigneeLabel(task({ assigneeId: 'm2' }), members)).toBe('担当 no-name@example.com')
    expect(assigneeLabel(task({ assigneeId: 'zz' }), members)).toBe('担当 不明なメンバー')
  })
})

describe('validateForm', () => {
  const today = '2026-03-10'

  it('タイトルの空と 51 文字以上、説明の 501 文字以上をエラーにする', () => {
    expect(validateForm({ title: '  ', description: '', dueDate: '' }, { today }).title).toBe(
      'タイトルを入力してください。',
    )
    expect(validateForm({ title: 'a'.repeat(51), description: 'b'.repeat(501), dueDate: '' }, { today })).toEqual({
      title: 'タイトルは50文字以内で入力してください。',
      description: '説明は500文字以内で入力してください。',
    })
    expect(validateForm({ title: 'a'.repeat(50), description: 'b'.repeat(500), dueDate: '' }, { today })).toEqual({})
  })

  it('追加では今日より前の期限をエラーにし、編集では開いたときと同じ期限なら通す', () => {
    expect(validateForm({ title: 'a', description: '', dueDate: '2026-03-09' }, { today }).dueDate).toBe(
      '期限は今日以降の日付を入力してください。',
    )
    expect(validateForm({ title: 'a', description: '', dueDate: '2026-03-10' }, { today })).toEqual({})
    expect(
      validateForm({ title: 'a', description: '', dueDate: '2026-03-01' }, { today, originalDueDate: '2026-03-01' }),
    ).toEqual({})
  })

  it('今日の日付をローカルの日付で返す', () => {
    expect(localToday(new Date(2026, 2, 10, 0, 30))).toBe('2026-03-10')
  })
})

describe('readViewSettings と writeViewSettings', () => {
  it('知らない値は初期値にし、同じ名前が複数あれば最初の値を使う', () => {
    expect(readViewSettings('?status=doing&status=todo&q=%20a&sort=title')).toEqual({
      status: 'doing',
      keyword: ' a',
      sort: 'title',
    })
    expect(readViewSettings('?status=all&sort=due')).toEqual({ status: 'all', keyword: '', sort: 'due' })
  })

  it('初期値のパラメータは付けず、ほかのパラメータは残す', () => {
    expect(writeViewSettings('?x=1&status=done', { status: 'all', keyword: '', sort: 'due' })).toBe('?x=1')
    expect(writeViewSettings('', { status: 'todo', keyword: 'a b', sort: 'created' })).toBe(
      '?status=todo&q=a+b&sort=created',
    )
    expect(writeViewSettings('?status=todo', { status: 'all', keyword: '', sort: 'due' })).toBe('')
  })
})
