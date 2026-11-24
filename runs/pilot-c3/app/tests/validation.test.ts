import { describe, expect, it } from 'vitest'
import { validateTaskForm, type TaskFormValues } from '../src/validation'

const base: TaskFormValues = { title: 'タイトル', description: '', dueDate: '', assigneeId: '' }
const add = { today: '2026-06-15', initialDueDate: null }

describe('validateTaskForm', () => {
  it('合っていればエラーはない', () => {
    expect(validateTaskForm(base, add)).toEqual({})
  })

  it('タイトル（V-1, V-2）', () => {
    expect(validateTaskForm({ ...base, title: '' }, add).title).toBe('タイトルを入力してください。')
    expect(validateTaskForm({ ...base, title: ' \n　' }, add).title).toBe('タイトルを入力してください。')
    expect(validateTaskForm({ ...base, title: ` ${'a'.repeat(50)} ` }, add)).toEqual({})
    expect(validateTaskForm({ ...base, title: 'a'.repeat(51) }, add).title).toBe(
      'タイトルは50文字以内で入力してください。',
    )
  })

  it('説明（V-3）。前後の空白も数える', () => {
    expect(validateTaskForm({ ...base, description: ' '.repeat(500) }, add)).toEqual({})
    expect(validateTaskForm({ ...base, description: ' '.repeat(501) }, add).description).toBe(
      '説明は500文字以内で入力してください。',
    )
  })

  it('期限（V-4, E-3）', () => {
    const message = '期限は今日以降の日付を入力してください。'
    expect(validateTaskForm({ ...base, dueDate: '2026-06-14' }, add).dueDate).toBe(message)
    expect(validateTaskForm({ ...base, dueDate: '2026-06-15' }, add)).toEqual({})
    expect(validateTaskForm({ ...base, dueDate: '2026-06-16' }, add)).toEqual({})

    const edit = { today: '2026-06-15', initialDueDate: '2026-06-01' }
    expect(validateTaskForm({ ...base, dueDate: '2026-06-01' }, edit)).toEqual({})
    expect(validateTaskForm({ ...base, dueDate: '2026-06-02' }, edit).dueDate).toBe(message)
    expect(validateTaskForm({ ...base, dueDate: '' }, edit)).toEqual({})
  })

  it('合わない項目はすべて返す（V-5）', () => {
    expect(Object.keys(validateTaskForm({ title: '', description: 'x'.repeat(501), dueDate: '2000-01-01', assigneeId: '' }, add))).toEqual(
      ['title', 'description', 'dueDate'],
    )
  })
})
