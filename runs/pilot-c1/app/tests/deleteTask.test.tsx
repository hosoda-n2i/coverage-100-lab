import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { chooseMenuItem, getItem, getMenuButton, hasExactText, makeTask, renderApp, shownTitles } from './helpers'
import { jsonResponse, networkError } from './mockApi'

const DELETE_FAILED = '削除に失敗しました。時間をおいて再度お試しください。'

async function openDeleteDialog(user: Parameters<typeof chooseMenuItem>[0], title: string) {
  await chooseMenuItem(user, title, '削除')
  return screen.getByRole('alertdialog', { name: 'タスクを削除' })
}

describe('削除', () => {
  it('D-1: 「削除」を選ぶと、確認のダイアログを開く', async () => {
    const { user } = await renderApp({ tasks: [makeTask({ id: '1', title: '牛乳を買う' })] })
    const dialog = await openDeleteDialog(user, '牛乳を買う')
    expect(within(dialog).getByText('「牛乳を買う」を削除します。この操作は取り消せません。')).toBeInTheDocument()
    expect(dialog).toHaveAccessibleDescription('「牛乳を買う」を削除します。この操作は取り消せません。')
    expect(within(dialog).getAllByRole('button').map((b) => b.textContent)).toEqual(['キャンセル', '削除する'])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('D-2: 「キャンセル」で削除せずに閉じる', async () => {
    const { api, user } = await renderApp()
    const dialog = await openDeleteDialog(user, '議事録をまとめる')
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(api.requestsOf('DELETE')).toHaveLength(0)
    expect(shownTitles()).toContain('議事録をまとめる')
    expect(getMenuButton('議事録をまとめる')).toHaveFocus()
  })

  it('D-2: Esc キーで削除せずに閉じる。外をクリックしても閉じない', async () => {
    const { api, user } = await renderApp()
    await openDeleteDialog(user, '議事録をまとめる')
    await user.click(document.body)
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(api.requestsOf('DELETE')).toHaveLength(0)
  })

  it('D-3: 「削除する」で DELETE を送り、一覧から消してメッセージを表示する。GET は呼ばない', async () => {
    const { api, user } = await renderApp()
    const dialog = await openDeleteDialog(user, '議事録をまとめる')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(api.requestsOf('DELETE')).toEqual([{ method: 'DELETE', path: '/api/tasks/1', body: undefined }])
    expect(shownTitles()).not.toContain('議事録をまとめる')
    expect(screen.getByText(/^6 件$/)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/^タスクを削除しました。$/)
    expect(api.requestsOf('GET', '/api/tasks')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toHaveFocus()
  })

  it('D-3: 最後の 1 件を消すと「タスクはまだありません。」を表示する', async () => {
    const { user } = await renderApp({ tasks: [makeTask({ id: '1', title: '牛乳を買う' })] })
    const dialog = await openDeleteDialog(user, '牛乳を買う')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    expect(await screen.findByText('タスクはまだありません。')).toBeInTheDocument()
    expect(screen.getByText(/^0 件$/)).toBeInTheDocument()
  })

  it('D-4: 応答が返るまで「削除中...」にして押せなくし、キャンセルも押せず、Esc でも閉じない', async () => {
    const { api, user } = await renderApp()
    const response = api.hold('DELETE', '/api/tasks/1')
    const dialog = await openDeleteDialog(user, '議事録をまとめる')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))

    expect(within(dialog).getByRole('button', { name: '削除中...' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()

    response.pass()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  })

  it.each([
    ['500', () => jsonResponse(500)],
    ['通信の失敗', networkError],
  ] as const)('D-5: %s なら、開いたままダイアログの中にエラーを表示し、ボタンはまた押せる', async (_, responder) => {
    const { api, user } = await renderApp()
    api.once('DELETE', '/api/tasks/1', responder)
    const dialog = await openDeleteDialog(user, '議事録をまとめる')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(new RegExp(`^${DELETE_FAILED}$`))
    expect(within(dialog).getByRole('button', { name: '削除する' })).toBeEnabled()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeEnabled()
    expect(shownTitles()).toContain('議事録をまとめる')

    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(shownTitles()).not.toContain('議事録をまとめる')
  })

  it('D-7: エラーは次に「削除する」を押したときに消す', async () => {
    const { api, user } = await renderApp()
    api.once('DELETE', '/api/tasks/1', () => jsonResponse(500))
    const dialog = await openDeleteDialog(user, '議事録をまとめる')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    await within(dialog).findByRole('alert')

    api.hold('DELETE', '/api/tasks/1')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('D-7: エラーはダイアログを閉じたときに消す', async () => {
    const { api, user } = await renderApp()
    api.once('DELETE', '/api/tasks/1', () => jsonResponse(500))
    let dialog = await openDeleteDialog(user, '議事録をまとめる')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    await within(dialog).findByRole('alert')
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))

    dialog = await openDeleteDialog(user, '議事録をまとめる')
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('D-6: 404 なら、閉じてエラーのメッセージを表示し、再取得する', async () => {
    const { api, user } = await renderApp()
    const dialog = await openDeleteDialog(user, '議事録をまとめる')
    await api.serverRequest('PATCH', '/api/tasks/2', { status: 'done' })
    await api.serverRequest('DELETE', '/api/tasks/1')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/^このタスクは既に削除されています。$/)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await waitFor(() => expect(api.requestsOf('GET', '/api/tasks')).toHaveLength(2))
    // 再取得した内容（ほかの利用者の変更）を表示する
    await waitFor(() => expect(hasExactText(getItem('請求書を送る'), '完了')).toBe(true))
    expect(shownTitles()).not.toContain('議事録をまとめる')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
