import type { TaskInput } from './types'

export const TITLE_MAX_LENGTH = 50
export const DESCRIPTION_MAX_LENGTH = 500

export const MESSAGES = {
  titleRequired: 'タイトルを入力してください。',
  titleTooLong: `タイトルは${TITLE_MAX_LENGTH}文字以内で入力してください。`,
  descriptionTooLong: `説明は${DESCRIPTION_MAX_LENGTH}文字以内で入力してください。`,
  dueDateInPast: '期限は今日以降の日付を入力してください。',
} as const

/** 入力欄の値。期限は未入力なら空文字、担当者は「担当なし」なら空文字 */
export interface TaskFormValues {
  title: string
  description: string
  dueDate: string
  assigneeId: string
}

export type TaskFormErrors = Partial<Record<'title' | 'description' | 'dueDate', string>>

export interface ValidateOptions {
  /** `YYYY-MM-DD` */
  today: string
  /** 編集のとき、開いたときの期限。この値のままなら過去の日付でも通す */
  initialDueDate?: string
}

export function validateTaskForm(values: TaskFormValues, { today, initialDueDate }: ValidateOptions): TaskFormErrors {
  const errors: TaskFormErrors = {}
  const title = values.title.trim()
  if (title === '') errors.title = MESSAGES.titleRequired
  else if (title.length > TITLE_MAX_LENGTH) errors.title = MESSAGES.titleTooLong

  if (values.description.length > DESCRIPTION_MAX_LENGTH) errors.description = MESSAGES.descriptionTooLong

  const { dueDate } = values
  if (dueDate !== '' && dueDate !== initialDueDate && dueDate < today) errors.dueDate = MESSAGES.dueDateInPast

  return errors
}

export function hasErrors(errors: TaskFormErrors): boolean {
  return Object.keys(errors).length > 0
}

export function toTaskInput(values: TaskFormValues): TaskInput {
  return {
    title: values.title.trim(),
    description: values.description,
    dueDate: values.dueDate === '' ? null : values.dueDate,
    assigneeId: values.assigneeId === '' ? null : values.assigneeId,
  }
}
