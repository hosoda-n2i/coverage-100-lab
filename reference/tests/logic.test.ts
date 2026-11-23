import { describe, expect, it } from 'vitest'
import {
  assigneeLabel,
  dueWarning,
  filterTasks,
  formatDueDate,
  localToday,
  sortTasks,
  validateForm,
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

describe('dueWarning', () => {
  it('完了でないタスクの期限が今日より前なら期限切れ、今日なら今日まで、完了なら出さない', () => {
    expect(dueWarning(task({ dueDate: '2026-03-09' }), '2026-03-10')).toBe('期限切れ')
    expect(dueWarning(task({ dueDate: '2026-03-10' }), '2026-03-10')).toBe('今日まで')
    expect(dueWarning(task({ dueDate: '2026-03-11' }), '2026-03-10')).toBeNull()
    expect(dueWarning(task({ dueDate: '2026-03-09', status: 'done' }), '2026-03-10')).toBeNull()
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
