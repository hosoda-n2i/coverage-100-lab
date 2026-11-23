import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'

const tasks = [
  {
    id: '1',
    title: '牛乳を買う',
    description: '',
    status: 'todo',
    dueDate: null,
    assigneeId: 'm1',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
]
const members = [{ id: 'm1', name: '山田 太郎', email: 'yamada@example.com' }]

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('App', () => {
  it('取得が終わるまで見出しと「読み込み中...」を表示する', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'タスク管理' })).toBeInTheDocument()
    expect(screen.getByText('読み込み中...')).toBeInTheDocument()
  })

  it('取得したタスクを一覧に表示する', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => Promise.resolve(jsonResponse(url === '/api/tasks' ? tasks : members))),
    )
    render(<App />)
    const list = await screen.findByRole('list', { name: 'タスク一覧' })
    const item = within(list).getByRole('listitem')
    expect(within(item).getByText('牛乳を買う')).toBeInTheDocument()
    expect(within(item).getByText('担当 山田 太郎')).toBeInTheDocument()
    expect(screen.getByText('1 件')).toBeInTheDocument()
  })

  it('取得に失敗したら再読み込みでもう一度取得する', async () => {
    const fetchMock = vi.fn((url: string) => Promise.resolve(jsonResponse(url === '/api/tasks' ? tasks : members)))
    fetchMock.mockImplementationOnce(() => Promise.resolve(jsonResponse({ message: 'x' }, 500)))
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent('タスクを取得できませんでした。')
    await userEvent.click(screen.getByRole('button', { name: '再読み込み' }))
    expect(await screen.findByRole('list', { name: 'タスク一覧' })).toBeInTheDocument()
  })
})
