export const TITLE_MAX = 50
export const DESCRIPTION_MAX = 500

/** ダイアログの入力欄の値。期限と担当者は未入力なら空文字 */
export interface TaskFormValues {
  title: string
  description: string
  dueDate: string
  assigneeId: string
}

export type TaskFormErrors = Partial<Record<'title' | 'description' | 'dueDate', string>>

export interface ValidationContext {
  /** 今日（YYYY-MM-DD） */
  today: string
  /** 開いたときの期限。追加では null。この値と同じなら過去の日付でも通す */
  initialDueDate: string | null
}

export function validateTaskForm(values: TaskFormValues, { today, initialDueDate }: ValidationContext): TaskFormErrors {
  const errors: TaskFormErrors = {}
  const title = values.title.trim()
  if (title === '') {
    errors.title = 'タイトルを入力してください。'
  } else if (title.length > TITLE_MAX) {
    errors.title = 'タイトルは50文字以内で入力してください。'
  }
  if (values.description.length > DESCRIPTION_MAX) {
    errors.description = '説明は500文字以内で入力してください。'
  }
  if (values.dueDate !== '' && values.dueDate !== initialDueDate && values.dueDate < today) {
    errors.dueDate = '期限は今日以降の日付を入力してください。'
  }
  return errors
}
