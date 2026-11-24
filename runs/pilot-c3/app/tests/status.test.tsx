import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp, taskItem, visibleTitles } from './helpers/app'
import { makeTask } from './helpers/fixtures'
import { deferred, errorResponse, gated, networkError, startServer, type Responder } from './helpers/server'

function statusButtons(title: string) {
  return within(taskItem(title))
    .getAllByRole('button')
    .filter((b) => !b.hasAttribute('aria-haspopup'))
    .map((b) => b.textContent)
}

describe('状態の変更', () => {
  it.each([
    ['未着手', '着手する', 'doing', '進行中', ['完了にする', '未着手に戻す']],
    ['進行中', '完了にする', 'done', '完了', ['進行中に戻す']],
    ['進行中', '未着手に戻す', 'todo', '未着手', ['着手する']],
    ['完了', '進行中に戻す', 'doing', '進行中', ['完了にする', '未着手に戻す']],
  ] as const)('S-2：%s で「%s」を押すと status だけを PATCH で送り、表示を変える', async (_, label, sent, shown, nextButtons) => {
    const from = { 未着手: 'todo', 進行中: 'doing', 完了: 'done' } as const
    const server = startServer({ tasks: [makeTask({ id: 'x', title: '対象', status: from[_] })] })
    const { user } = await renderApp()
    await user.click(within(taskItem('対象')).getByRole('button', { name: label }))
    await waitFor(() => expect(within(taskItem('対象')).getByText(shown)).toBeInTheDocument())
    expect(statusButtons('対象')).toEqual(nextButtons)
    expect(server.mutations()).toEqual([{ method: 'PATCH', path: '/api/tasks/x', body: { status: sent } }])
    expect(server.requests.filter((r) => r.method === 'GET')).toHaveLength(2)
  })

  it('S-2：成功したら並び順と絞り込みを当て直す', async () => {
    startServer()
    const { user } = await renderApp()
    await user.selectOptions(screen.getByLabelText('状態'), 'doing')
    expect(visibleTitles()).toEqual(['請求書を送る', 'Release notes を書く'])
    await user.click(within(taskItem('請求書を送る')).getByRole('button', { name: '完了にする' }))
    await waitFor(() => expect(visibleTitles()).toEqual(['Release notes を書く']))
    expect(screen.getByText('1 件')).toBeInTheDocument()

    // 状態を変えたタスクも、並び順（L-5）の位置に置く
    await user.selectOptions(screen.getByLabelText('状態'), 'all')
    await user.click(within(taskItem('来月の予定を立てる')).getByRole('button', { name: '着手する' }))
    await waitFor(() => expect(within(taskItem('来月の予定を立てる')).getByText('進行中')).toBeInTheDocument())
    expect(visibleTitles()).toEqual([
      '議事録をまとめる',
      '古い資料を片付ける',
      '請求書を送る',
      'Release notes を書く',
      'デザインの確認',
      '来月の予定を立てる',
      '備品を注文する',
    ])
  })

  it('S-3：応答が返るまで、そのタスクのボタンとメニューのボタンは押せない。ほかのタスクは操作できる', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const gate = deferred()
    server.once('PATCH', '/api/tasks/2', gated(gate))
    await user.click(within(taskItem('請求書を送る')).getByRole('button', { name: '完了にする' }))

    const item = taskItem('請求書を送る')
    expect(within(item).getByRole('button', { name: '完了にする' })).toBeDisabled()
    expect(within(item).getByRole('button', { name: '未着手に戻す' })).toBeDisabled()
    expect(within(item).getByRole('button', { name: '請求書を送る のメニュー' })).toBeDisabled()
    expect(within(item).getByText('進行中')).toBeInTheDocument()

    const other = taskItem('議事録をまとめる')
    expect(within(other).getByRole('button', { name: '着手する' })).toBeEnabled()
    expect(within(other).getByRole('button', { name: '議事録をまとめる のメニュー' })).toBeEnabled()
    await user.click(within(other).getByRole('button', { name: '着手する' }))
    await waitFor(() => expect(within(taskItem('議事録をまとめる')).getByText('進行中')).toBeInTheDocument())

    gate.resolve()
    await waitFor(() => expect(within(taskItem('請求書を送る')).getByText('完了')).toBeInTheDocument())
    expect(within(taskItem('請求書を送る')).getByRole('button', { name: '進行中に戻す' })).toBeEnabled()
    expect(within(taskItem('請求書を送る')).getByRole('button', { name: '請求書を送る のメニュー' })).toBeEnabled()
  })

  it.each<[string, Responder]>([
    ['500', () => errorResponse(500)],
    ['400', () => errorResponse(400)],
    ['通信の失敗', networkError],
  ])('S-4：%s ならエラーを表示し、表示は変えず、ボタンはまた押せる', async (_, respond) => {
    const server = startServer()
    const { user } = await renderApp()
    server.once('PATCH', '/api/tasks/1', respond)
    await user.click(within(taskItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/^状態を変更できませんでした。時間をおいて再度お試しください。$/)
    expect(screen.getByRole('button', { name: 'メッセージを閉じる' })).toBeInTheDocument()
    expect(within(taskItem('議事録をまとめる')).getByText('未着手')).toBeInTheDocument()
    expect(within(taskItem('議事録をまとめる')).getByRole('button', { name: '着手する' })).toBeEnabled()
    expect(server.requests.filter((r) => r.method === 'GET')).toHaveLength(2)

    // もう一度押せば成功する
    await user.click(within(taskItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))
    await waitFor(() => expect(within(taskItem('議事録をまとめる')).getByText('進行中')).toBeInTheDocument())
  })

  it('S-5：409 ならエラーを表示して再取得する', async () => {
    const server = startServer()
    const { user } = await renderApp()
    // ほかの人が進めた状態を、サーバー側で作っておく
    server.once('PATCH', '/api/tasks/1', async (passthrough) => {
      await fetch('/api/tasks/1', { method: 'PATCH', body: JSON.stringify({ status: 'doing' }) })
      return passthrough()
    })
    await user.click(within(taskItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^状態がほかで変更されています。最新の内容を表示しました。$/,
    )
    await waitFor(() => expect(within(taskItem('議事録をまとめる')).getByText('進行中')).toBeInTheDocument())
    expect(server.requests.filter((r) => r.method === 'GET')).toHaveLength(4)
  })

  it('S-6：404 ならエラーを表示して再取得する', async () => {
    const server = startServer()
    const { user } = await renderApp()
    server.once('PATCH', '/api/tasks/1', async (passthrough) => {
      await fetch('/api/tasks/1', { method: 'DELETE' })
      return passthrough()
    })
    await user.click(within(taskItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/^このタスクは既に削除されています。$/)
    await waitFor(() => expect(visibleTitles()).not.toContain('議事録をまとめる'))
    expect(screen.getByText('6 件')).toBeInTheDocument()
  })

  it('タスクの id は URL に使えるようにして送る', async () => {
    const server = startServer({ tasks: [makeTask({ id: 'a/b c', title: '記号' })] })
    const { user } = await renderApp()
    await user.click(screen.getByRole('button', { name: '着手する' }))
    await waitFor(() => expect(within(taskItem('記号')).getByText('進行中')).toBeInTheDocument())
    expect(server.mutations()[0].path).toBe('/api/tasks/a%2Fb%20c')
  })
})
