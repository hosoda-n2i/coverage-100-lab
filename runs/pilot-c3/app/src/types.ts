export type TaskStatus = 'todo' | 'doing' | 'done'

export interface Task {
  id: string
  title: string
  description: string
  status: TaskStatus
  dueDate: string | null
  assigneeId: string | null
  createdAt: string
}

export interface Member {
  id: string
  name: string | null
  email: string
}

/** 追加と編集で送る項目 */
export interface TaskInput {
  title: string
  description: string
  dueDate: string | null
  assigneeId: string | null
}

export type StatusFilter = 'all' | TaskStatus
