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

export type StatusFilter = 'all' | TaskStatus

export type SortKey = 'due' | 'created' | 'title'
