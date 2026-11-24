import type { Member, Task, TaskInput, TaskStatus } from './types'

export type ApiFailure = 'notFound' | 'conflict' | 'failed'

export type ApiResult<T> = { ok: true; data: T } | { ok: false; reason: ApiFailure }

async function request<T>(path: string, expectedStatus: number, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const response = await (init ? fetch(path, init) : fetch(path))
    if (response.status === expectedStatus) {
      const data = expectedStatus === 204 ? undefined : await response.json()
      return { ok: true, data: data as T }
    }
    if (response.status === 404) return { ok: false, reason: 'notFound' }
    if (response.status === 409) return { ok: false, reason: 'conflict' }
    return { ok: false, reason: 'failed' }
  } catch {
    // 通信の失敗と、本文が JSON でない応答
    return { ok: false, reason: 'failed' }
  }
}

function jsonInit(method: string, body: object): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }
}

function taskPath(id: string): string {
  return `/api/tasks/${encodeURIComponent(id)}`
}

export interface Board {
  tasks: Task[]
  members: Member[]
}

/** タスクとメンバーを取得する。どちらかが失敗したら null */
export async function fetchBoard(): Promise<Board | null> {
  const [tasks, members] = await Promise.all([
    request<Task[]>('/api/tasks', 200),
    request<Member[]>('/api/members', 200),
  ])
  if (tasks.ok && members.ok && Array.isArray(tasks.data) && Array.isArray(members.data)) {
    return { tasks: tasks.data, members: members.data }
  }
  return null
}

export function createTask(input: TaskInput): Promise<ApiResult<Task>> {
  return request<Task>('/api/tasks', 201, jsonInit('POST', input))
}

export function updateTask(id: string, changes: TaskInput | { status: TaskStatus }): Promise<ApiResult<Task>> {
  return request<Task>(taskPath(id), 200, jsonInit('PATCH', changes))
}

export function deleteTask(id: string): Promise<ApiResult<void>> {
  return request<void>(taskPath(id), 204, { method: 'DELETE' })
}
