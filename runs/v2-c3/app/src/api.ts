import type { Member, Status, Task, TaskInput } from './types'

/** status は応答のステータスコード。通信に失敗したときは 0 */
export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number }

async function request<T>(method: string, path: string, okStatus: number, body?: unknown): Promise<ApiResult<T>> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    return { ok: false, status: 0 }
  }
  if (res.status !== okStatus) return { ok: false, status: res.status }
  if (okStatus === 204) return { ok: true, status: res.status, data: undefined as T }
  try {
    return { ok: true, status: res.status, data: (await res.json()) as T }
  } catch {
    return { ok: false, status: 0 }
  }
}

const taskPath = (id: string) => `/api/tasks/${encodeURIComponent(id)}`

export const api = {
  getTasks: () => request<Task[]>('GET', '/api/tasks', 200),
  getMembers: () => request<Member[]>('GET', '/api/members', 200),
  createTask: (input: TaskInput) => request<Task>('POST', '/api/tasks', 201, input),
  updateTask: (id: string, input: TaskInput) => request<Task>('PATCH', taskPath(id), 200, input),
  changeStatus: (id: string, status: Status) => request<Task>('PATCH', taskPath(id), 200, { status }),
  deleteTask: (id: string) => request<void>('DELETE', taskPath(id), 204),
  restoreTask: (id: string) => request<Task>('POST', `${taskPath(id)}/restore`, 200),
}
