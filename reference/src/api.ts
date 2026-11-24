import type { Member, Task, TaskStatus } from './types'

export type MutationResult<T> = { ok: true; value: T } | { ok: false; status: number | null }

export interface TaskInput {
  title: string
  description: string
  dueDate: string | null
  assigneeId: string | null
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path)
  if (res.status !== 200) throw new Error(`GET ${path} failed: ${res.status}`)
  return (await res.json()) as T
}

export async function fetchTasksAndMembers(): Promise<{ tasks: Task[]; members: Member[] }> {
  const [tasks, members] = await Promise.all([getJson<Task[]>('/api/tasks'), getJson<Member[]>('/api/members')])
  return { tasks, members }
}

async function send<T>(
  method: string,
  path: string,
  okStatus: number,
  body?: unknown,
  parse = true,
): Promise<MutationResult<T>> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    return { ok: false, status: null }
  }
  if (res.status !== okStatus) return { ok: false, status: res.status }
  if (!parse) return { ok: true, value: undefined as T }
  try {
    return { ok: true, value: (await res.json()) as T }
  } catch {
    return { ok: false, status: null }
  }
}

export function createTask(input: TaskInput): Promise<MutationResult<Task>> {
  return send<Task>('POST', '/api/tasks', 201, input)
}

export function updateTask(id: string, input: TaskInput): Promise<MutationResult<Task>> {
  return send<Task>('PATCH', `/api/tasks/${encodeURIComponent(id)}`, 200, input)
}

export function changeTaskStatus(id: string, status: TaskStatus): Promise<MutationResult<Task>> {
  return send<Task>('PATCH', `/api/tasks/${encodeURIComponent(id)}`, 200, { status })
}

export function deleteTask(id: string): Promise<MutationResult<void>> {
  return send<void>('DELETE', `/api/tasks/${encodeURIComponent(id)}`, 204, undefined, false)
}

export function restoreTask(id: string): Promise<MutationResult<Task>> {
  return send<Task>('POST', `/api/tasks/${encodeURIComponent(id)}/restore`, 200)
}
