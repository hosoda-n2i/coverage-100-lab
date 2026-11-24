import type { Member, Task, TaskInput, TaskStatus } from './types'

/** API の失敗。`status` は応答のステータスコード。通信の失敗や応答を読めなかったときは `null` */
export class ApiError extends Error {
  readonly status: number | null

  constructor(status: number | null) {
    super(status === null ? 'network error' : `unexpected status ${status}`)
    this.name = 'ApiError'
    this.status = status
  }
}

export function errorStatus(error: unknown): number | null {
  return error instanceof ApiError ? error.status : null
}

async function send(path: string, init: RequestInit | undefined, expectedStatus: number): Promise<Response> {
  let response: Response
  try {
    response = await fetch(path, init)
  } catch {
    throw new ApiError(null)
  }
  if (response.status !== expectedStatus) throw new ApiError(response.status)
  return response
}

async function readJson<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T
  } catch {
    throw new ApiError(null)
  }
}

function jsonInit(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }
}

function taskPath(id: string): string {
  return `/api/tasks/${encodeURIComponent(id)}`
}

async function getArray<T>(path: string): Promise<T[]> {
  const data = await readJson<unknown>(await send(path, undefined, 200))
  if (!Array.isArray(data)) throw new ApiError(null)
  return data as T[]
}

export function fetchTasks(): Promise<Task[]> {
  return getArray<Task>('/api/tasks')
}

export function fetchMembers(): Promise<Member[]> {
  return getArray<Member>('/api/members')
}

export async function createTask(input: TaskInput): Promise<Task> {
  return readJson<Task>(await send('/api/tasks', jsonInit('POST', input), 201))
}

export async function updateTask(id: string, changes: Partial<TaskInput> | { status: TaskStatus }): Promise<Task> {
  return readJson<Task>(await send(taskPath(id), jsonInit('PATCH', changes), 200))
}

export async function deleteTask(id: string): Promise<void> {
  await send(taskPath(id), { method: 'DELETE' }, 204)
}
