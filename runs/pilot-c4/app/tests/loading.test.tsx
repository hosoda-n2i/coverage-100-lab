import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '../src/App'
import { renderApp, visibleTitles } from './helpers/app'
import { deferred, errorResponse, gated, jsonResponse, networkError, startServer } from './helpers/server'

function expectOnlyHeadingAnd(text: string) {
  expect(screen.getByRole('heading', { level: 1, name: 'タスク管理' })).toBeInTheDocument()
  expect(screen.getAllByRole('heading')).toHaveLength(1)
  expect(document.body.textContent).toBe(`タスク管理${text}`)
}

function expectLoadError() {
  expect(screen.getByRole('alert')).toHaveTextContent(/^タスクを取得できませんでした。$/)
  expect(screen.getByRole('button', { name: '再読み込み' })).toBeInTheDocument()
  expect(screen.getAllByRole('button')).toHaveLength(1)
  expectOnlyHeadingAnd('タスクを取得できませんでした。再読み込み')
}

describe('読み込み', () => {
  it('L-1：取得が両方終わるまで、見出しと「読み込み中...」だけを表示する', async () => {
    const server = startServer()
    const tasksGate = deferred()
    const membersGate = deferred()
    server.once('GET', '/api/tasks', gated(tasksGate))
    server.once('GET', '/api/members', gated(membersGate))
    render(<App />)

    expectOnlyHeadingAnd('読み込み中...')
    expect(server.requests.map((r) => `${r.method} ${r.path}`)).toEqual(['GET /api/tasks', 'GET /api/members'])

    tasksGate.resolve()
    await new Promise((r) => setTimeout(r, 10))
    expectOnlyHeadingAnd('読み込み中...')

    membersGate.resolve()
    expect(await screen.findByRole('list', { name: 'タスク一覧' })).toBeInTheDocument()
    expect(screen.getByText('7 件')).toBeInTheDocument()
  })

  it('画面を開いたときに呼ぶ API は GET の 2 つだけ', async () => {
    const server = startServer()
    await renderApp()
    expect(server.fetch).toHaveBeenCalledTimes(2)
    expect(server.fetch).toHaveBeenCalledWith('/api/tasks')
    expect(server.fetch).toHaveBeenCalledWith('/api/members')
  })

  it.each([
    ['タスクの取得が 500', '/api/tasks', () => errorResponse(500)],
    ['メンバーの取得が 500', '/api/members', () => errorResponse(500)],
    ['タスクの取得が 404', '/api/tasks', () => errorResponse(404)],
    ['メンバーの取得が 409', '/api/members', () => errorResponse(409)],
    ['タスクの取得が通信の失敗', '/api/tasks', networkError],
    ['メンバーの取得が通信の失敗', '/api/members', networkError],
    ['タスクの取得が 200 で本文が JSON でない', '/api/tasks', () => new Response('oops', { status: 200 })],
    ['タスクの取得が 200 で本文が配列でない', '/api/tasks', () => jsonResponse(200, { tasks: [] })],
    ['メンバーの取得が 200 で本文が配列でない', '/api/members', () => jsonResponse(200, null)],
    ['タスクの取得が 201', '/api/tasks', () => jsonResponse(201, [])],
  ])('L-2：%s なら、見出しとエラーと「再読み込み」だけを表示する', async (_, path, respond) => {
    const server = startServer()
    server.once('GET', path, respond)
    render(<App />)
    await screen.findByRole('alert')
    expectLoadError()
  })

  it('L-3：「再読み込み」を押すと読み込み中に戻り、成功すれば一覧を表示する', async () => {
    const server = startServer()
    server.once('GET', '/api/tasks', () => errorResponse(500))
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('alert')

    const gate = deferred()
    server.once('GET', '/api/members', gated(gate))
    await user.click(screen.getByRole('button', { name: '再読み込み' }))
    expectOnlyHeadingAnd('読み込み中...')
    expect(server.requests).toHaveLength(4)
    expect(server.requests.slice(2).map((r) => r.path).sort()).toEqual(['/api/members', '/api/tasks'])

    gate.resolve()
    expect(await screen.findByRole('list', { name: 'タスク一覧' })).toBeInTheDocument()
  })

  it('L-3：もう一度失敗したら、またエラーを表示する', async () => {
    const server = startServer()
    server.once('GET', '/api/tasks', () => errorResponse(500))
    server.once('GET', '/api/tasks', networkError)
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: '再読み込み' }))
    await screen.findByRole('alert')
    expectLoadError()
  })

  it('L-4：タスクが 0 件なら「タスクはまだありません。」と「0 件」を表示し、一覧は表示しない', async () => {
    startServer({ tasks: [] })
    await renderApp()
    expect(screen.getByText('タスクはまだありません。')).toBeInTheDocument()
    expect(screen.getByText('0 件')).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByText('条件に合うタスクはありません。')).not.toBeInTheDocument()
  })
})

describe('画面の構成', () => {
  it('見出し、追加のボタン、絞り込み、件数、一覧を表示する', async () => {
    startServer()
    await renderApp()
    expect(screen.getByRole('heading', { level: 1, name: 'タスク管理' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toBeInTheDocument()

    const status = screen.getByLabelText('状態')
    expect(status.tagName).toBe('SELECT')
    expect(status).toHaveValue('all')
    expect(within(status).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'すべて',
      '未着手',
      '進行中',
      '完了',
    ])
    expect(screen.getByRole('option', { name: 'すべて', selected: true })).toBeInTheDocument()

    const keyword = screen.getByLabelText('キーワード')
    expect(keyword).toHaveAttribute('type', 'text')
    expect(keyword).toHaveValue('')

    expect(screen.getByText('7 件')).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'タスク一覧' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(7)
    expect(screen.getAllByRole('list')).toHaveLength(1)
    expect(screen.getAllByRole('listitem')).toHaveLength(7)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('説明は一覧に表示しない', async () => {
    startServer()
    await renderApp()
    expect(screen.queryByText('先週の定例の議事録')).not.toBeInTheDocument()
    expect(visibleTitles()).toContain('議事録をまとめる')
  })
})

describe('再取得', () => {
  it('R-1：取得が終わるまでいまの一覧を表示したままにし、終わったら一覧を更新する', async () => {
    const server = startServer()
    const { user } = await renderApp()
    server.once('PATCH', '/api/tasks/1', () => errorResponse(409))
    const tasksGate = deferred()
    server.once('GET', '/api/tasks', gated(tasksGate, () => jsonResponse(200, [])))

    await user.click(screen.getAllByRole('button', { name: '着手する' })[0])
    await screen.findByRole('alert')
    expect(screen.queryByText('読み込み中...')).not.toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'タスク一覧' })).toBeInTheDocument()
    expect(screen.getByText('7 件')).toBeInTheDocument()

    tasksGate.resolve()
    expect(await screen.findByText('タスクはまだありません。')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('状態がほかで変更されています。最新の内容を表示しました。')
  })

  it('R-1：メンバーも取り直す', async () => {
    const server = startServer()
    const { user } = await renderApp()
    expect(screen.getAllByText('担当 山田 太郎')).toHaveLength(2)
    server.once('PATCH', '/api/tasks/1', () => errorResponse(404))
    server.once('GET', '/api/members', () =>
      jsonResponse(200, [{ id: 'm1', name: '山田 一郎', email: 'yamada@example.com' }]),
    )
    await user.click(screen.getAllByRole('button', { name: '着手する' })[0])
    expect(await screen.findAllByText('担当 山田 一郎')).toHaveLength(2)
    expect(server.requests.filter((r) => r.method === 'GET')).toHaveLength(4)
  })

  it('R-2：再取得が失敗したら、表示中のメッセージを消してエラーの表示にする', async () => {
    const server = startServer()
    const { user } = await renderApp()
    // 成功のメッセージを出しておく
    await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
    await user.type(screen.getByLabelText('タイトル'), '新しいタスク')
    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByRole('status')).toHaveTextContent('タスクを追加しました。')

    server.once('PATCH', '/api/tasks/1', () => errorResponse(409))
    server.once('GET', '/api/members', () => errorResponse(500))
    await user.click(screen.getAllByRole('button', { name: '着手する' })[0])

    await waitFor(() => expect(screen.queryByRole('button', { name: 'タスクを追加' })).not.toBeInTheDocument())
    expectLoadError()
  })

  it('R-2 のあと「再読み込み」で戻ると、絞り込みの指定を保っている（L-3）', async () => {
    const server = startServer()
    const { user } = await renderApp()
    await user.selectOptions(screen.getByLabelText('状態'), 'todo')
    await user.type(screen.getByLabelText('キーワード'), 'る')
    server.once('PATCH', '/api/tasks/1', () => errorResponse(404))
    server.once('GET', '/api/tasks', networkError)
    await user.click(screen.getAllByRole('button', { name: '着手する' })[0])
    await screen.findByRole('button', { name: '再読み込み' })

    await user.click(screen.getByRole('button', { name: '再読み込み' }))
    await screen.findByRole('list', { name: 'タスク一覧' })
    expect(screen.getByLabelText('状態')).toHaveValue('todo')
    expect(screen.getByLabelText('キーワード')).toHaveValue('る')
    expect(visibleTitles()).toEqual(['議事録をまとめる', '来月の予定を立てる'])
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('R-2 のあと「再読み込み」で戻ると、再取得の前に出ていた成功のメッセージは残っていない', async () => {
    const server = startServer()
    const { user } = await renderApp()
    await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
    await user.type(screen.getByLabelText('タイトル'), '新しいタスク{Enter}')
    expect(await screen.findByRole('status')).toHaveTextContent('タスクを追加しました。')

    server.once('PATCH', '/api/tasks/1', () => errorResponse(409))
    server.once('GET', '/api/tasks', () => errorResponse(500))
    await user.click(screen.getAllByRole('button', { name: '着手する' })[0])
    await user.click(await screen.findByRole('button', { name: '再読み込み' }))

    await screen.findByRole('list', { name: 'タスク一覧' })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByText('タスクを追加しました。')).not.toBeInTheDocument()
  })

  it('R-2 のあと「再読み込み」で戻ると、再取得の間に開いたダイアログは残っていない', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const gate = deferred()
    server.once('PATCH', '/api/tasks/1', () => errorResponse(409))
    server.once('GET', '/api/tasks', gated(gate, () => errorResponse(500)))
    await user.click(screen.getAllByRole('button', { name: '着手する' })[0])
    await screen.findByRole('alert')

    await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
    expect(screen.getByRole('dialog', { name: 'タスクを追加' })).toBeInTheDocument()
    gate.resolve()
    await user.click(await screen.findByRole('button', { name: '再読み込み' }))

    await screen.findByRole('list', { name: 'タスク一覧' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('R-2 のあと「再読み込み」で戻ると、再取得の間に開いたメニューは閉じている', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const gate = deferred()
    server.once('PATCH', '/api/tasks/1', () => errorResponse(409))
    server.once('GET', '/api/tasks', gated(gate, () => errorResponse(500)))
    await user.click(screen.getAllByRole('button', { name: '着手する' })[0])
    await screen.findByRole('alert')

    await user.click(screen.getByRole('button', { name: '請求書を送る のメニュー' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    gate.resolve()
    await user.click(await screen.findByRole('button', { name: '再読み込み' }))

    await screen.findByRole('list', { name: 'タスク一覧' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '請求書を送る のメニュー' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('再取得が重なったら、あとから始めた取得の結果だけを使う', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const firstGate = deferred()
    server.once('PATCH', '/api/tasks/1', () => errorResponse(409))
    server.once('GET', '/api/tasks', gated(firstGate, () => jsonResponse(200, [])))
    server.once('PATCH', '/api/tasks/3', () => errorResponse(409))

    const [first, second] = screen.getAllByRole('button', { name: '着手する' })
    await user.click(first)
    await waitFor(() => expect(server.requests.filter((r) => r.method === 'GET')).toHaveLength(4))
    await user.click(second)
    await waitFor(() => expect(server.requests.filter((r) => r.method === 'GET')).toHaveLength(6))
    // 2 回目の取得（本物のサーバーの 7 件）が先に終わる
    await waitFor(() => expect(screen.getAllByRole('button', { name: '着手する' })[1]).toBeEnabled())

    firstGate.resolve()
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByText('7 件')).toBeInTheDocument()
    expect(screen.queryByText('タスクはまだありません。')).not.toBeInTheDocument()
  })
})
