import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import App from '../src/App'
import type { Member, Task } from '../src/types'
import { createFakeServer, type FakeServer } from './fakeServer'

/** Local "today" used by the tests: 2026-11-24. */
export const NOW = new Date(2026, 10, 24, 10, 0, 0)

export const MEMBERS: Member[] = [
  { id: 'm1', name: '山田 太郎', email: 'yamada@example.com' },
  { id: 'm2', name: null, email: 'no-name@example.com' },
  { id: 'm3', name: '佐藤 花子', email: 'sato@example.com' },
]

let sequence = 0

export function makeTask(fields: Partial<Task> = {}): Task {
  sequence += 1
  return {
    id: String(sequence),
    title: `タスク${sequence}`,
    description: '',
    status: 'todo',
    dueDate: null,
    assigneeId: null,
    createdAt: new Date(Date.UTC(2026, 10, 1, 0, sequence)).toISOString(),
    ...fields,
  }
}

interface SetupOptions {
  tasks?: Task[]
  members?: Member[]
  url?: string
  /** Fake `setTimeout` as well as `Date`, for the notice timers. */
  fakeTimers?: boolean
  /** Do not wait for the first load. */
  skipLoad?: boolean
  /** Runs before the app is rendered, e.g. to make the first requests fail. */
  prepare?: (server: FakeServer) => void
}

export async function setup({ tasks = [], members = MEMBERS, url = '/', fakeTimers = false, skipLoad = false, prepare }: SetupOptions = {}) {
  vi.useFakeTimers({
    toFake: fakeTimers ? ['Date', 'setTimeout', 'clearTimeout'] : ['Date'],
    shouldAdvanceTime: true,
  })
  vi.setSystemTime(NOW)
  window.history.replaceState(null, '', url)
  const server = createFakeServer({ tasks, members, now: () => new Date() })
  vi.stubGlobal('fetch', server.fetch)
  prepare?.(server)
  const user = userEvent.setup(fakeTimers ? { advanceTimers: vi.advanceTimersByTime } : {})
  render(<App />)
  if (!skipLoad) await screen.findByRole('button', { name: 'タスクを追加' })
  return { user, server }
}

export function taskList() {
  return screen.getByRole('list', { name: 'タスク一覧' })
}

/** Titles of the listed tasks, in order. */
export function listedTitles(): string[] {
  const list = screen.queryByRole('list', { name: 'タスク一覧' })
  if (!list) return []
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.querySelector('.task-title')?.textContent ?? '')
}

export function taskItem(title: string) {
  const items = within(taskList()).getAllByRole('listitem')
  const item = items.find((i) => i.querySelector('.task-title')?.textContent === title)
  if (!item) throw new Error(`task not found: ${title}`)
  return item
}

export function menuButton(title: string) {
  return screen.getByRole('button', { name: `${title} のメニュー` })
}

export async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
