import { render, screen, waitFor, within } from '@testing-library/react'
import { StrictMode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { task } from './helpers/data'
import { item, menuButton, renderApp, taskList, titles } from './helpers/render'
import { errorResponse, json, setupServer, type Held } from './helpers/server'

const statusSelect = () => screen.getByRole('combobox', { name: '状態' })
const keywordInput = () => screen.getByRole('textbox', { name: 'キーワード' })
const sortSelect = () => screen.getByRole('combobox', { name: '並び順' })

/** 再取得を起こす：状態の変更で 404 を返す */
async function triggerRefetch(ctx: Awaited<ReturnType<typeof renderApp>>, id: string, title: string) {
  ctx.server.reply('PATCH', `/api/tasks/${id}`, errorResponse(404))
  await ctx.user.click(within(item(title)).getByRole('button', { name: '着手する' }))
}

describe('読み込み', () => {
  it('L-1：取得が両方終わるまで、見出しと「読み込み中...」だけを表示する', async () => {
    let held!: Held
    const ctx = await renderApp({
      noWait: true,
      tasks: [task({ title: 'A' })],
      prepare: (server) => {
        held = server.hold('GET', '/api/members')
      },
    })
    await held.arrived
    await waitFor(() => expect(ctx.server.count('GET', '/api/tasks')).toBe(1))
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByRole('heading', { level: 1, name: 'タスク管理' })).toBeInTheDocument()
    expect(screen.getByText('読み込み中...')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(document.querySelector('main')!.children).toHaveLength(2)
    held.release()
    await screen.findByRole('list', { name: 'タスク一覧' })
    expect(screen.queryByText('読み込み中...')).not.toBeInTheDocument()
  })

  it.each([
    ['タスクの 500', 'GET', '/api/tasks', errorResponse(500)],
    ['メンバーの 404', 'GET', '/api/members', errorResponse(404)],
    ['通信の失敗', 'GET', '/api/tasks', 'network' as const],
  ])('L-2：%s なら、見出しとエラーと「再読み込み」だけを表示する', async (_, method, path, reply) => {
    await renderApp({ noWait: true, prepare: (server) => server.reply(method, path, reply) })
    expect(await screen.findByRole('alert')).toHaveTextContent('タスクを取得できませんでした。')
    expect(screen.getByRole('alert').textContent).toBe('タスクを取得できませんでした。')
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['再読み込み'])
    expect(document.querySelector('main')!.children).toHaveLength(3)
  })

  it('L-3：「再読み込み」で取得し直し、絞り込みと並び順を保つ', async () => {
    const { server, user } = await renderApp({
      noWait: true,
      url: '/?status=todo&q=a&sort=title',
      tasks: [task({ title: 'b-a' }), task({ title: 'a' }), task({ title: 'x', status: 'done' })],
      prepare: (server) => server.reply('GET', '/api/tasks', errorResponse(500)),
    })
    await screen.findByRole('alert')
    const held = server.hold('GET', '/api/tasks')
    await user.click(screen.getByRole('button', { name: '再読み込み' }))
    expect(screen.getByText('読み込み中...')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    held.release()
    await screen.findByRole('list', { name: 'タスク一覧' })
    expect(titles()).toEqual(['a', 'b-a'])
    expect(statusSelect()).toHaveValue('todo')
    expect(keywordInput()).toHaveValue('a')
    expect(sortSelect()).toHaveValue('title')
    expect(server.count('GET', '/api/members')).toBe(2)
  })

  it('L-4：タスクが 0 件なら「タスクはまだありません。」と「0 件」を表示し、一覧を出さない', async () => {
    await renderApp()
    expect(screen.getByText('タスクはまだありません。')).toBeInTheDocument()
    expect(screen.getByText('0 件')).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: '表示中をすべて選択' })).not.toBeInTheDocument()
  })
})

describe('再取得', () => {
  it('R-1：取得が終わるまでいまの一覧を表示し、終わったら更新する', async () => {
    const ctx = await renderApp({ tasks: [task({ id: '1', title: 'A' })] })
    const held = ctx.server.hold('GET', '/api/tasks')
    await triggerRefetch(ctx, '1', 'A')
    await held.arrived
    expect(titles()).toEqual(['A'])
    expect(screen.queryByText('読み込み中...')).not.toBeInTheDocument()
    held.respond(json(200, [task({ id: '1', title: 'A2' }), task({ id: '9', title: 'B' })]))
    await waitFor(() => expect(titles()).toEqual(['B', 'A2']))
    expect(ctx.server.count('GET', '/api/members')).toBe(2)
  })

  it('R-2：再取得が失敗したら、エラーのメッセージを消して L-2 の表示にする', async () => {
    const ctx = await renderApp({ tasks: [task({ id: '1', title: 'A' })] })
    ctx.server.reply('GET', '/api/members', 'network')
    await triggerRefetch(ctx, '1', 'A')
    await screen.findByRole('button', { name: '再読み込み' })
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('alert')).toHaveTextContent('タスクを取得できませんでした。')
  })

  it('R-2：失敗の前に出ていたお知らせとダイアログは、「再読み込み」のあとにも出さない', async () => {
    const ctx = await renderApp({
      tasks: [task({ id: '1', title: 'A' }), task({ id: '2', title: 'B' })],
    })
    const members = ctx.server.hold('GET', '/api/members')
    ctx.server.reply('PATCH', '/api/tasks/2', errorResponse(404))
    await ctx.user.click(screen.getByRole('checkbox', { name: '表示中をすべて選択' }))
    await ctx.user.click(screen.getByRole('button', { name: '選択したタスクを進行中にする' }))
    await members.arrived
    expect(screen.getByRole('status')).toHaveTextContent('1 件の状態を変更しました。')
    expect(screen.getByRole('alert')).toHaveTextContent('1 件の状態を変更できませんでした。')
    await ctx.user.click(screen.getByRole('button', { name: 'タスクを追加' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    members.respond(errorResponse(500))
    await ctx.user.click(await screen.findByRole('button', { name: '再読み込み' }))
    await screen.findByRole('list', { name: 'タスク一覧' })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText(/件を選択中/)).not.toBeInTheDocument()
  })

  it('R-2：失敗の前に開いていたメニューは、「再読み込み」のあとに開かない', async () => {
    const ctx = await renderApp({
      tasks: [task({ id: '1', title: 'A' }), task({ id: '2', title: 'B' })],
    })
    const members = ctx.server.hold('GET', '/api/members')
    await triggerRefetch(ctx, '1', 'A')
    await members.arrived
    await ctx.user.click(menuButton('B'))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    members.respond(errorResponse(500))
    await ctx.user.click(await screen.findByRole('button', { name: '再読み込み' }))
    await screen.findByRole('list', { name: 'タスク一覧' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(menuButton('B')).toHaveAttribute('aria-expanded', 'false')
  })

  it('G-1：重なった再取得は、最後に始めたものの結果だけを使う', async () => {
    const ctx = await renderApp({
      tasks: [task({ id: '1', title: 'A' }), task({ id: '2', title: 'B' })],
    })
    const first = ctx.server.hold('GET', '/api/tasks')
    await triggerRefetch(ctx, '1', 'A')
    await first.arrived
    const second = ctx.server.hold('GET', '/api/tasks')
    ctx.server.reply('PATCH', '/api/tasks/2', errorResponse(409))
    await ctx.user.click(within(item('B')).getByRole('button', { name: '着手する' }))
    await second.arrived
    second.respond(json(200, [task({ id: '2', title: '新しい' })]))
    await waitFor(() => expect(titles()).toEqual(['新しい']))
    // 先に始めた再取得は、あとから返っても失敗しても使わない
    first.respond(errorResponse(500))
    await new Promise((r) => setTimeout(r, 50))
    expect(titles()).toEqual(['新しい'])
    expect(screen.queryByRole('button', { name: '再読み込み' })).not.toBeInTheDocument()
  })
})

describe('URL のクエリ', () => {
  it('Q-1、Q-2：変えるたびにクエリを変え、履歴の数を増やさない', async () => {
    const ctx = await renderApp({ url: '/?keep=1', tasks: [task({ title: 'A' })] })
    const length = window.history.length
    await ctx.user.selectOptions(statusSelect(), '進行中')
    expect(window.location.search).toBe('?keep=1&status=doing')
    await ctx.user.type(keywordInput(), ' a')
    expect(window.location.search).toBe('?keep=1&status=doing&q=+a')
    await ctx.user.selectOptions(sortSelect(), '作成の新しい順')
    expect(window.location.search).toBe('?keep=1&status=doing&q=+a&sort=created')
    await ctx.user.selectOptions(sortSelect(), 'タイトル順')
    expect(window.location.search).toBe('?keep=1&status=doing&q=+a&sort=title')
    await ctx.user.selectOptions(statusSelect(), 'すべて')
    await ctx.user.clear(keywordInput())
    await ctx.user.selectOptions(sortSelect(), '期限の早い順')
    expect(window.location.search).toBe('?keep=1')
    expect(window.location.pathname).toBe('/')
    expect(window.history.length).toBe(length)
  })

  it('Q-3：開いたときにクエリで初期値を決める', async () => {
    await renderApp({ url: '/?status=done&q=x&sort=created' })
    expect(statusSelect()).toHaveValue('done')
    expect(keywordInput()).toHaveValue('x')
    expect(sortSelect()).toHaveValue('created')
    expect(window.location.search).toBe('?status=done&q=x&sort=created')
  })

  it('Q-3：開いたときのクエリが決まりの形なら、URL を書き換えない', async () => {
    window.history.replaceState(null, '', '/?status=done&q=x')
    const replaceState = vi.spyOn(window.history, 'replaceState')
    const { user } = await renderApp()
    expect(replaceState).not.toHaveBeenCalled()
    await user.selectOptions(statusSelect(), 'すべて')
    expect(replaceState).toHaveBeenCalledTimes(1)
    expect(window.location.search).toBe('?q=x')
    replaceState.mockRestore()
  })

  it('Q-4：決まりの形と違えば、履歴を増やさずに直す', async () => {
    window.history.replaceState(null, '', '/?status=all&sort=bad&q=&q=b&other=1#top')
    const length = window.history.length
    await renderApp()
    expect(statusSelect()).toHaveValue('all')
    expect(sortSelect()).toHaveValue('due')
    expect(keywordInput()).toHaveValue('')
    expect(window.location.search).toBe('?other=1')
    expect(window.location.hash).toBe('#top')
    expect(window.history.length).toBe(length)
  })
})

describe('画面の構成', () => {
  it('StrictMode でも、開いたときの取得は 1 回だけ', async () => {
    const server = setupServer({ tasks: [], members: [] })
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
    await screen.findByText('タスクはまだありません。')
    expect(server.count('GET', '/api/tasks')).toBe(1)
    expect(server.count('GET', '/api/members')).toBe(1)
  })

  it('入力欄とセレクトの選択肢と初期値', async () => {
    await renderApp({ tasks: [task({ title: 'A' })] })
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toBeInTheDocument()
    expect(statusSelect()).toHaveValue('all')
    expect(Array.from((statusSelect() as HTMLSelectElement).options).map((o) => o.text)).toEqual([
      'すべて',
      '未着手',
      '進行中',
      '完了',
    ])
    expect(keywordInput()).toHaveAttribute('type', 'text')
    expect(Array.from((sortSelect() as HTMLSelectElement).options).map((o) => o.text)).toEqual([
      '期限の早い順',
      '作成の新しい順',
      'タイトル順',
    ])
    expect(screen.getByText('1 件')).toBeInTheDocument()
    expect(taskList().tagName).toBe('UL')
    expect(menuButton('A')).toBeInTheDocument()
  })
})
