import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { getItem, getMenuButton, hasExactText, renderApp, shownTitles } from './helpers'
import { jsonResponse, networkError } from './mockApi'

const STATUS_FAILED = '状態を変更できませんでした。時間をおいて再度お試しください。'
const CONFLICT = '状態がほかで変更されています。最新の内容を表示しました。'
const ALREADY_DELETED = 'このタスクは既に削除されています。'

function statusButtons(title: string) {
  return within(getItem(title))
    .getAllByRole('button')
    .filter((b) => !b.hasAttribute('aria-haspopup'))
    .map((b) => b.textContent)
}

describe('状態の変更', () => {
  it('S-1: 状態ごとに状態を変えるボタンを表示する', async () => {
    await renderApp()
    expect(statusButtons('議事録をまとめる')).toEqual(['着手する'])
    expect(statusButtons('請求書を送る')).toEqual(['完了にする', '未着手に戻す'])
    expect(statusButtons('備品を注文する')).toEqual(['進行中に戻す'])
  })

  it('S-2: PATCH で status だけを送り、応答で表示を変える。GET は呼ばない', async () => {
    const { api, user } = await renderApp()
    await user.click(within(getItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))

    await waitFor(() => expect(hasExactText(getItem('議事録をまとめる'), '進行中')).toBe(true))
    expect(statusButtons('議事録をまとめる')).toEqual(['完了にする', '未着手に戻す'])
    expect(api.requestsOf('PATCH')).toEqual([{ method: 'PATCH', path: '/api/tasks/1', body: { status: 'doing' } }])
    expect(api.requestsOf('GET', '/api/tasks')).toHaveLength(1)
  })

  it.each([
    ['請求書を送る', '完了にする', 'done', '完了'],
    ['請求書を送る', '未着手に戻す', 'todo', '未着手'],
    ['備品を注文する', '進行中に戻す', 'doing', '進行中'],
  ])('S-2: %s で「%s」を押すと %s にする', async (title, button, status, label) => {
    const { api, user } = await renderApp()
    await user.click(within(getItem(title)).getByRole('button', { name: button }))
    await waitFor(() => expect(hasExactText(getItem(title), label)).toBe(true))
    expect(api.requestsOf('PATCH')[0].body).toEqual({ status })
  })

  it('S-2: 成功したら絞り込みを当て直す', async () => {
    const { user } = await renderApp()
    await user.selectOptions(screen.getByLabelText('状態'), '未着手')
    await user.click(within(getItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))
    await waitFor(() => expect(shownTitles()).toEqual(['デザインの確認', '来月の予定を立てる']))
    expect(screen.getByText(/^2 件$/)).toBeInTheDocument()
  })

  it('S-3: 応答が返るまで、そのタスクのボタンとメニューを開くボタンは押せない。ほかのタスクは操作できる', async () => {
    const { api, user } = await renderApp()
    const response = api.hold('PATCH', '/api/tasks/2')
    await user.click(within(getItem('請求書を送る')).getByRole('button', { name: '完了にする' }))

    for (const button of within(getItem('請求書を送る')).getAllByRole('button')) expect(button).toBeDisabled()
    expect(getMenuButton('請求書を送る')).toBeDisabled()
    for (const button of within(getItem('議事録をまとめる')).getAllByRole('button')) expect(button).toBeEnabled()

    // ほかのタスクの状態は変えられる
    await user.click(within(getItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))
    await waitFor(() => expect(hasExactText(getItem('議事録をまとめる'), '進行中')).toBe(true))
    expect(getMenuButton('請求書を送る')).toBeDisabled()

    response.pass()
    await waitFor(() => expect(hasExactText(getItem('請求書を送る'), '完了')).toBe(true))
    expect(getMenuButton('請求書を送る')).toBeEnabled()
    expect(within(getItem('請求書を送る')).getByRole('button', { name: '進行中に戻す' })).toBeEnabled()
  })

  it.each([
    ['500', () => jsonResponse(500)],
    ['400', () => jsonResponse(400)],
    ['通信の失敗', networkError],
  ] as const)('S-4: %s なら、エラーを表示し、表示は変えず、ボタンはまた押せる', async (_, responder) => {
    const { api, user } = await renderApp()
    api.once('PATCH', '/api/tasks/1', responder)
    await user.click(within(getItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(new RegExp(`^${STATUS_FAILED}$`))
    expect(hasExactText(getItem('議事録をまとめる'), '未着手')).toBe(true)
    expect(within(getItem('議事録をまとめる')).getByRole('button', { name: '着手する' })).toBeEnabled()
    expect(getMenuButton('議事録をまとめる')).toBeEnabled()
    expect(api.requestsOf('GET', '/api/tasks')).toHaveLength(1)
  })

  it('S-5: 409 なら、エラーを表示し、再取得して最新の内容を表示する', async () => {
    const { api, user } = await renderApp()
    // ほかの利用者が先に状態を変えた
    await api.serverRequest('PATCH', '/api/tasks/1', { status: 'doing' })
    await user.click(within(getItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(new RegExp(`^${CONFLICT}$`))
    await waitFor(() => expect(hasExactText(getItem('議事録をまとめる'), '進行中')).toBe(true))
    expect(api.requestsOf('GET', '/api/tasks')).toHaveLength(2)
    expect(api.requestsOf('GET', '/api/members')).toHaveLength(2)
  })

  it('S-6: 404 なら、エラーを表示し、再取得する', async () => {
    const { api, user } = await renderApp()
    await api.serverRequest('DELETE', '/api/tasks/1')
    await user.click(within(getItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(new RegExp(`^${ALREADY_DELETED}$`))
    await waitFor(() => expect(shownTitles()).not.toContain('議事録をまとめる'))
    expect(screen.getByText(/^6 件$/)).toBeInTheDocument()
  })
})

describe('再取得', () => {
  it('R-1: 取得が終わるまで、いまの一覧を表示したままにする', async () => {
    const { api, user } = await renderApp()
    await api.serverRequest('PATCH', '/api/tasks/1', { status: 'doing' })
    const refetch = api.hold('GET', '/api/tasks')
    await user.click(within(getItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))

    await screen.findByText(CONFLICT)
    expect(api.requestsOf('GET', '/api/tasks')).toHaveLength(2)
    expect(screen.queryByText('読み込み中...')).not.toBeInTheDocument()
    expect(shownTitles()).toHaveLength(7)
    expect(hasExactText(getItem('議事録をまとめる'), '未着手')).toBe(true)

    refetch.pass()
    await waitFor(() => expect(hasExactText(getItem('議事録をまとめる'), '進行中')).toBe(true))
    expect(screen.getByText(CONFLICT)).toBeInTheDocument()
  })

  it('R-2: 再取得が失敗したら、エラーのメッセージを消し、取得の失敗の表示にする', async () => {
    const { api, user } = await renderApp()
    api.once('PATCH', '/api/tasks/1', () => jsonResponse(409))
    const refetch = api.hold('GET', '/api/tasks')
    await user.click(within(getItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))
    await screen.findByText(CONFLICT)

    refetch.respond(500)
    expect(await screen.findByRole('button', { name: '再読み込み' })).toBeInTheDocument()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('alert')).toHaveTextContent(/^タスクを取得できませんでした。$/)
    expect(screen.queryByText(CONFLICT)).not.toBeInTheDocument()
  })

  it('L-3 / F-6: 取得の失敗の表示から再読み込みしても、絞り込みの指定を保つ', async () => {
    const { api, user } = await renderApp()
    await user.selectOptions(screen.getByLabelText('状態'), '完了')
    await user.type(screen.getByLabelText('キーワード'), '備品')
    api.once('PATCH', '/api/tasks/4', () => jsonResponse(409))
    api.once('GET', '/api/tasks', () => jsonResponse(500))
    await user.click(within(getItem('備品を注文する')).getByRole('button', { name: '進行中に戻す' }))

    await user.click(await screen.findByRole('button', { name: '再読み込み' }))
    await screen.findByRole('list', { name: 'タスク一覧' })
    expect(screen.getByLabelText('状態')).toHaveDisplayValue('完了')
    expect(screen.getByLabelText('キーワード')).toHaveValue('備品')
    expect(shownTitles()).toEqual(['備品を注文する'])
  })

  it('F-6: 再取得のあとも絞り込みの指定を保つ', async () => {
    const { api, user } = await renderApp()
    await user.selectOptions(screen.getByLabelText('状態'), '未着手')
    await api.serverRequest('PATCH', '/api/tasks/1', { status: 'doing' })
    await user.click(within(getItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))

    await screen.findByText(CONFLICT)
    await waitFor(() => expect(shownTitles()).toEqual(['デザインの確認', '来月の予定を立てる']))
    expect(screen.getByLabelText('状態')).toHaveDisplayValue('未着手')
  })
})
