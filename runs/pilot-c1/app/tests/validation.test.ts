import { describe, expect, it } from 'vitest'
import { MESSAGES, toTaskInput, validateTaskForm, type TaskFormValues } from '../src/validation'

const base: TaskFormValues = { title: 'タスク', description: '', dueDate: '', assigneeId: '' }
const today = '2026-11-24'

describe('validateTaskForm', () => {
  it('正しい入力ならエラーなし', () => {
    expect(validateTaskForm(base, { today })).toEqual({})
  })

  it('タイトル', () => {
    expect(validateTaskForm({ ...base, title: ' \n ' }, { today }).title).toBe(MESSAGES.titleRequired)
    expect(validateTaskForm({ ...base, title: ` ${'a'.repeat(50)} ` }, { today }).title).toBeUndefined()
    expect(validateTaskForm({ ...base, title: 'a'.repeat(51) }, { today }).title).toBe(MESSAGES.titleTooLong)
  })

  it('説明は前後の空白も数える', () => {
    expect(validateTaskForm({ ...base, description: ' '.repeat(500) }, { today }).description).toBeUndefined()
    expect(validateTaskForm({ ...base, description: ' '.repeat(501) }, { today }).description).toBe(
      MESSAGES.descriptionTooLong,
    )
  })

  it('期限（追加）', () => {
    expect(validateTaskForm({ ...base, dueDate: '2026-11-23' }, { today }).dueDate).toBe(MESSAGES.dueDateInPast)
    expect(validateTaskForm({ ...base, dueDate: '2026-11-24' }, { today }).dueDate).toBeUndefined()
  })

  it('期限（編集）: 開いたときの値と同じなら過去でも通す', () => {
    const options = { today, initialDueDate: '2026-11-01' }
    expect(validateTaskForm({ ...base, dueDate: '2026-11-01' }, options).dueDate).toBeUndefined()
    expect(validateTaskForm({ ...base, dueDate: '2026-11-02' }, options).dueDate).toBe(MESSAGES.dueDateInPast)
    expect(validateTaskForm({ ...base, dueDate: '' }, options).dueDate).toBeUndefined()
  })
})

describe('toTaskInput', () => {
  it('タイトルは前後の空白を除き、空の期限と担当者は null にする', () => {
    expect(toTaskInput({ title: ' a ', description: ' b ', dueDate: '', assigneeId: '' })).toEqual({
      title: 'a',
      description: ' b ',
      dueDate: null,
      assigneeId: null,
    })
    expect(toTaskInput({ title: 'a', description: '', dueDate: '2026-12-01', assigneeId: 'm1' })).toEqual({
      title: 'a',
      description: '',
      dueDate: '2026-12-01',
      assigneeId: 'm1',
    })
  })
})
