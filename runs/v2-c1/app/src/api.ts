import type { Member, Status, Task, TaskInput } from './types'

/** `status` is `null` when the request itself failed (network error or unreadable body). */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number | null }

async function request<T>(method: string, path: string, expected: number, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (res.status !== expected) return { ok: false, status: res.status }
    const data = expected === 204 ? undefined : await res.json()
    return { ok: true, data: data as T }
  } catch {
    return { ok: false, status: null }
  }
}

const taskPath = (id: string) => `/tasks/${encodeURIComponent(id)}`

export const api = {
  getTasks: () => request<Task[]>('GET', '/tasks', 200),
  getMembers: () => request<Member[]>('GET', '/members', 200),
  createTask: (input: TaskInput) => request<Task>('POST', '/tasks', 201, input),
  updateTask: (id: string, input: TaskInput) => request<Task>('PATCH', taskPath(id), 200, input),
  changeStatus: (id: string, status: Status) => request<Task>('PATCH', taskPath(id), 200, { status }),
  deleteTask: (id: string) => request<void>('DELETE', taskPath(id), 204),
  restoreTask: (id: string) => request<Task>('POST', `${taskPath(id)}/restore`, 200),
}
