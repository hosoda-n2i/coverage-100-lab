import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { openDeleteDialog, renderApp, visibleTitles } from './helpers/app'
import { makeTask } from './helpers/fixtures'
import { deferred, errorResponse, gated, networkError, startServer, type Responder } from './helpers/server'

describe('削除', () => {
  it('D-1：「削除」で確認のダイアログを開く', async () => {
    startServer({ tasks: [makeTask({ id: 'milk', title: '牛乳を買う' })] })
    const { user } = await renderApp()
    const dialog = await openDeleteDialog(user, '牛乳を買う')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(within(dialog).getByText('「牛乳を買う」を削除します。この操作は取り消せません。')).toBeInTheDocument()
    expect(dialog).toHaveAccessibleDescription('「牛乳を買う」を削除します。この操作は取り消せません。')
    expect(within(dialog).getAllByRole('button').map((b) => b.textContent)).toEqual(['削除する', 'キャンセル'])
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toHaveFocus()
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('D-2：「キャンセル」で削除せずに閉じる', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openDeleteDialog(user, '議事録をまとめる')
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(server.mutations()).toEqual([])
    expect(visibleTitles()).toContain('議事録をまとめる')
    expect(screen.getByRole('button', { name: '議事録をまとめる のメニュー' })).toHaveFocus()
  })

  it('D-2：Esc キーで削除せずに閉じる。外をクリックしても閉じない', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openDeleteDialog(user, '議事録をまとめる')
    await user.click(dialog.parentElement!)
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(server.mutations()).toEqual([])
  })

  it('D-3：「削除する」で DELETE を送り、閉じて一覧から消し、成功のメッセージを出す', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openDeleteDialog(user, '請求書を送る')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))

    expect(await screen.findByRole('status')).toHaveTextContent(/^タスクを削除しました。$/)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(server.mutations()).toEqual([{ method: 'DELETE', path: '/api/tasks/2', body: undefined }])
    expect(server.requests.filter((r) => r.method === 'GET')).toHaveLength(2)
    expect(visibleTitles()).not.toContain('請求書を送る')
    expect(screen.getByText('6 件')).toBeInTheDocument()
  })

  it('D-3：最後の 1 件を消すと「タスクはまだありません。」', async () => {
    startServer({ tasks: [makeTask({ title: '最後' })] })
    const { user } = await renderApp()
    const dialog = await openDeleteDialog(user, '最後')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    await screen.findByRole('status')
    expect(screen.getByText('タスクはまだありません。')).toBeInTheDocument()
    expect(screen.getByText('0 件')).toBeInTheDocument()
  })

  it('D-4：応答が返るまで「削除中...」で押せず、キャンセルも押せない。Esc でも閉じない', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const gate = deferred()
    server.once('DELETE', '/api/tasks/1', gated(gate))
    const dialog = await openDeleteDialog(user, '議事録をまとめる')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))

    expect(within(dialog).getByRole('button', { name: '削除中...' })).toBeDisabled()
    expect(within(dialog).queryByRole('button', { name: '削除する' })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()

    gate.resolve()
    await screen.findByRole('status')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it.each<[string, Responder]>([
    ['500', () => errorResponse(500)],
    ['409', () => errorResponse(409)],
    ['200', () => errorResponse(200)],
    ['通信の失敗', networkError],
  ])('D-5：%s なら、開いたままダイアログの中にエラーを出し、ボタンはまた押せる', async (_, respond) => {
    const server = startServer()
    const { user } = await renderApp()
    server.once('DELETE', '/api/tasks/1', respond)
    const dialog = await openDeleteDialog(user, '議事録をまとめる')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /^削除に失敗しました。時間をおいて再度お試しください。$/,
    )
    expect(within(dialog).getByRole('button', { name: '削除する' })).toBeEnabled()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeEnabled()
    // 背後は aria-hidden なので、見出しの要素で確かめる
    expect(screen.getByText('議事録をまとめる', { selector: 'h2' })).toBeInTheDocument()
    expect(server.requests.filter((r) => r.method === 'GET')).toHaveLength(2)

    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    await screen.findByRole('status')
    expect(visibleTitles()).not.toContain('議事録をまとめる')
  })

  it('D-6：404 なら閉じてエラーを出し、再取得する', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openDeleteDialog(user, '議事録をまとめる')
    server.once('DELETE', '/api/tasks/1', async (passthrough) => {
      await passthrough()
      return passthrough()
    })
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/^このタスクは既に削除されています。$/)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await waitFor(() => expect(server.requests.filter((r) => r.method === 'GET')).toHaveLength(4))
    await waitFor(() => expect(visibleTitles()).not.toContain('議事録をまとめる'))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('D-7：D-5 のメッセージは次に「削除する」を押したときに消す', async () => {
    const server = startServer()
    const { user } = await renderApp()
    server.once('DELETE', '/api/tasks/1', () => errorResponse(500))
    const gate = deferred()
    server.once('DELETE', '/api/tasks/1', gated(gate, () => errorResponse(500)))
    const dialog = await openDeleteDialog(user, '議事録をまとめる')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    await within(dialog).findByRole('alert')

    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    gate.resolve()
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument()
  })

  it('D-7：ダイアログを閉じたときに消す', async () => {
    const server = startServer()
    const { user } = await renderApp()
    server.once('DELETE', '/api/tasks/1', () => errorResponse(500))
    let dialog = await openDeleteDialog(user, '議事録をまとめる')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    await within(dialog).findByRole('alert')
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))

    dialog = await openDeleteDialog(user, '議事録をまとめる')
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '削除する' })).toBeEnabled()
  })

  it('C-4：確認のダイアログが開いている間、外の要素は操作できない', async () => {
    startServer()
    const { user } = await renderApp()
    const background = screen.getByRole('button', { name: 'タスクを追加' }).closest('.app')!
    await openDeleteDialog(user, '議事録をまとめる')
    expect(background).toHaveAttribute('inert')
    expect(screen.queryByRole('button', { name: 'タスクを追加' })).not.toBeInTheDocument()
  })
})
