export type Status = 'todo' | 'doing' | 'done'

export interface Task {
  id: string
  title: string
  description: string
  status: Status
  dueDate: string | null
  assigneeId: string | null
  createdAt: string
}

export interface Member {
  id: string
  name: string | null
  email: string
}

export type StatusFilter = Status | 'all'

export type SortKey = 'due' | 'created' | 'title'

export interface Filters {
  status: StatusFilter
  keyword: string
  sort: SortKey
}

export interface TaskInput {
  title: string
  description: string
  dueDate: string | null
  assigneeId: string | null
}
