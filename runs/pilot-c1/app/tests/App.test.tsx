import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '../src/App'
import { getCount, getItem, getList, members, renderApp, shownTitles, tasks } from './helpers'
import { networkError, setupApi, jsonResponse } from './mockApi'

describe('読み込み', () => {
  it('L-1: 取得が両方終わるまで、見出しと「読み込み中...」だけを表示する', async () => {
    const api = setupApi({ tasks, members })
    const membersResponse = api.hold('GET', '/api/members')
    const { container } = render(<App />)

    expect(screen.getByRole('heading', { level: 1, name: 'タスク管理' })).toBeInTheDocument()
    expect(screen.getByText('読み込み中...')).toBeInTheDocument()
    // タスクの取得が終わっても、メンバーの取得が終わるまでは読み込み中のまま
    await act(async () => {})
    expect(container).toHaveTextContent(/^タスク管理読み込み中\.\.\.$/)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

    membersResponse.pass()
    expect(await screen.findByRole('list', { name: 'タスク一覧' })).toBeInTheDocument()
    expect(screen.queryByText('読み込み中...')).not.toBeInTheDocument()
  })

  it('画面を開いたとき、タスクとメンバーを 1 回ずつ取得する', async () => {
    const { api } = await renderApp()
    expect(api.requests).toEqual([
      { method: 'GET', path: '/api/tasks', body: undefined },
      { method: 'GET', path: '/api/members', body: undefined },
    ])
  })

  it('読み込んだあとの画面の構成', async () => {
    await renderApp()
    expect(screen.getByRole('heading', { level: 1, name: 'タスク管理' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toBeInTheDocument()

    const status = screen.getByLabelText('状態')
    expect(status.tagName).toBe('SELECT')
    expect(within(status).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'すべて',
      '未着手',
      '進行中',
      '完了',
    ])
    expect(status).toHaveDisplayValue('すべて')

    const keyword = screen.getByLabelText('キーワード')
    expect(keyword).toHaveAttribute('type', 'text')
    expect(keyword).toHaveValue('')

    expect(getCount()).toHaveTextContent(/^7 件$/)
    expect(getList()).toBeInTheDocument()
  })

  it.each([
    ['タスクの取得が 500', 'GET', '/api/tasks', () => jsonResponse(500)],
    ['メンバーの取得が 500', 'GET', '/api/members', () => jsonResponse(500)],
    ['タスクの取得が通信の失敗', 'GET', '/api/tasks', networkError],
    ['メンバーの取得が通信の失敗', 'GET', '/api/members', networkError],
    ['タスクの取得が 200 以外の成功', 'GET', '/api/tasks', () => jsonResponse(204, [])],
  ] as const)('L-2: %s なら、見出しとエラーと「再読み込み」だけを表示する', async (_, method, path, responder) => {
    const api = setupApi({ tasks, members })
    api.once(method, path, responder)
    const { container } = render(<App />)

    expect(await screen.findByRole('alert')).toHaveTextContent(/^タスクを取得できませんでした。$/)
    expect(screen.getByRole('heading', { level: 1, name: 'タスク管理' })).toBeInTheDocument()
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['再読み込み'])
    expect(container).toHaveTextContent(/^タスク管理タスクを取得できませんでした。再読み込み$/)
  })

  it('L-3: 「再読み込み」を押すと、読み込み中に戻り、もう一度取得して一覧を表示する', async () => {
    const api = setupApi({ tasks, members })
    api.once('GET', '/api/tasks', () => jsonResponse(500))
    render(<App />)
    const reload = await screen.findByRole('button', { name: '再読み込み' })

    const tasksResponse = api.hold('GET', '/api/tasks')
    await userEvent.click(reload)
    expect(await screen.findByText('読み込み中...')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()

    tasksResponse.pass()
    expect(await screen.findByRole('list', { name: 'タスク一覧' })).toBeInTheDocument()
    expect(shownTitles()).toHaveLength(7)
    expect(api.requestsOf('GET', '/api/tasks')).toHaveLength(2)
    expect(api.requestsOf('GET', '/api/members')).toHaveLength(2)
  })

  it('L-3: もう一度失敗したら、またエラーを表示する', async () => {
    const api = setupApi({ tasks, members })
    api.once('GET', '/api/tasks', () => jsonResponse(500))
    render(<App />)
    const reload = await screen.findByRole('button', { name: '再読み込み' })

    api.once('GET', '/api/members', networkError)
    await userEvent.click(reload)
    expect(await screen.findByRole('alert')).toHaveTextContent('タスクを取得できませんでした。')
  })

  it('L-4: タスクが 0 件なら、「タスクはまだありません。」と「0 件」を表示し、一覧は表示しない', async () => {
    await renderApp({ tasks: [] })
    expect(screen.getByText('タスクはまだありません。')).toBeInTheDocument()
    expect(getCount()).toHaveTextContent(/^0 件$/)
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('指定のない要素に、お知らせやメニューやダイアログの役割を持たせない', async () => {
    await renderApp()
    for (const role of ['alert', 'status', 'menu', 'menuitem', 'dialog', 'alertdialog']) {
      expect(screen.queryAllByRole(role)).toHaveLength(0)
    }
    expect(screen.getAllByRole('list')).toHaveLength(1)
    expect(within(getItem('議事録をまとめる')).queryAllByRole('list')).toHaveLength(0)
  })
})
