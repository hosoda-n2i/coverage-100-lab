import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import App from '../../src/App'
import type { Member, Task } from '../../src/types'
import { members as defaultMembers } from './data'
import { setupServer, type FakeServer } from './server'

interface RenderOptions {
  tasks?: Task[]
  members?: Member[]
  url?: string
  /** 一覧の表示を待たない */
  noWait?: boolean
  /** 画面を開く前に、偽のサーバーを準備する */
  prepare?: (server: FakeServer) => void
}

export async function renderApp(options: RenderOptions = {}) {
  if (options.url) window.history.replaceState(null, '', options.url)
  const server = setupServer({ tasks: options.tasks ?? [], members: options.members ?? defaultMembers })
  options.prepare?.(server)
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  const result = render(<App />)
  if (!options.noWait) await screen.findByRole('button', { name: 'タスクを追加' })
  return { ...result, server, user }
}

export function taskList() {
  return screen.getByRole('list', { name: 'タスク一覧' })
}

/** 一覧に並んだタスクのタイトル */
export function titles(): string[] {
  return within(taskList())
    .getAllByRole('listitem')
    .map((item) => item.querySelector('.task-title')!.textContent!)
}

/** タイトルからタスクの listitem を探す */
export function item(title: string): HTMLElement {
  return within(taskList()).getByText(title, { selector: '.task-title' }).closest('li')!
}

export function menuButton(title: string): HTMLElement {
  return screen.getByRole('button', { name: `${title} のメニュー` })
}
