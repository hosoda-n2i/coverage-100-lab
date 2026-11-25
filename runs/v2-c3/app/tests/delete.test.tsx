import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { task } from './helpers/data'
import { menuButton, renderApp, titles } from './helpers/render'
import { errorResponse, json } from './helpers/server'

const confirm = () => screen.getByRole('alertdialog')
const deleteButton = () => within(confirm()).getByRole('button', { name: '削除する' })
const cancelButton = () => within(confirm()).getByRole('button', { name: 'キャンセル' })
const addButton = () => screen.getByRole('button', { name: 'タスクを追加' })

async function openDelete(user: Awaited<ReturnType<typeof renderApp>>['user'], title: string) {
  await user.click(menuButton(title))
  await user.click(screen.getByRole('menuitem', { name: '削除' }))
}

const tasks = () => [
  task({ id: '1', title: 'A', dueDate: '2026-12-01' }),
  task({ id: '2', title: '牛乳を買う', dueDate: '2026-12-02' }),
  task({ id: '3', title: 'C', dueDate: '2026-12-03' }),
]

describe('削除', () => {
  it('D-1、K-1：確認のダイアログを開き、「キャンセル」にフォーカスを移す', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await openDelete(user, '牛乳を買う')
    const dialog = screen.getByRole('alertdialog', { name: 'タスクを削除' })
    expect(dialog).toHaveAccessibleDescription('「牛乳を買う」を削除します。')
    expect(within(dialog).getByText('「牛乳を買う」を削除します。')).toBeInTheDocument()
    expect(cancelButton()).toHaveFocus()
    expect(deleteButton()).toBeEnabled()
    expect(document.querySelector('main')).toHaveAttribute('inert')
  })

  it('D-2、K-2：「キャンセル」と Esc で削除せずに閉じ、メニューのボタンにフォーカスを戻す', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    await openDelete(user, 'A')
    await user.click(document.querySelector('.modal-backdrop')!)
    expect(confirm()).toBeInTheDocument()
    await user.click(cancelButton())
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(menuButton('A')).toHaveFocus()
    await openDelete(user, 'A')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(menuButton('A')).toHaveFocus()
    expect(server.count('DELETE')).toBe(0)
  })

  it('D-3、K-3：削除して一覧から消し、すぐ後ろのタスクにフォーカスを移す', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    await openDelete(user, '牛乳を買う')
    await user.click(deleteButton())
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(server.requests.at(-1)).toEqual({ method: 'DELETE', path: '/api/tasks/2', body: undefined })
    expect(titles()).toEqual(['A', 'C'])
    expect(screen.getByRole('status')).toHaveTextContent('タスクを削除しました。')
    expect(within(screen.getByRole('status')).getByRole('button', { name: '元に戻す' })).toBeInTheDocument()
    expect(menuButton('C')).toHaveFocus()
    expect(server.count('GET', '/api/tasks')).toBe(1)
  })

  it('K-3：後ろがなければすぐ前、どちらもなければ「タスクを追加」', async () => {
    const { user } = await renderApp({ tasks: tasks().slice(0, 2) })
    await openDelete(user, '牛乳を買う')
    await user.click(deleteButton())
    await waitFor(() => expect(menuButton('A')).toHaveFocus())
    await openDelete(user, 'A')
    await user.click(deleteButton())
    await screen.findByText('タスクはまだありません。')
    expect(addButton()).toHaveFocus()
  })

  it('D-4：応答が返るまで「削除中...」で押せず、Esc でも閉じない', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    const held = server.hold('DELETE', '/api/tasks/1')
    await openDelete(user, 'A')
    await user.click(deleteButton())
    expect(within(confirm()).getByRole('button', { name: '削除中...' })).toBeDisabled()
    expect(cancelButton()).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(confirm()).toBeInTheDocument()
    held.release()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  })

  it.each([
    ['500', errorResponse(500)],
    ['200', json(200, {})],
    ['通信の失敗', 'network' as const],
  ])('D-5、D-7：%s なら、開いたままエラーを出し、次に押したときと閉じたときに消す', async (_, reply) => {
    const { user, server } = await renderApp({ tasks: tasks() })
    server.reply('DELETE', '/api/tasks/1', reply)
    await openDelete(user, 'A')
    await user.click(deleteButton())
    expect(await within(confirm()).findByRole('alert')).toHaveTextContent(
      '削除に失敗しました。時間をおいて再度お試しください。',
    )
    expect(deleteButton()).toBeEnabled()
    expect(cancelButton()).toBeEnabled()
    const held = server.hold('DELETE', '/api/tasks/1')
    await user.click(deleteButton())
    await held.arrived
    expect(within(confirm()).queryByRole('alert')).not.toBeInTheDocument()
    held.respond(errorResponse(500))
    await within(confirm()).findByRole('alert')
    await user.click(cancelButton())
    await openDelete(user, 'A')
    expect(within(confirm()).queryByRole('alert')).not.toBeInTheDocument()
    expect(titles()).toEqual(['A', '牛乳を買う', 'C'])
  })

  it('D-6、K-4：404 なら閉じて、エラーを出し、再取得する', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    server.reply('DELETE', '/api/tasks/1', errorResponse(404))
    server.reply('GET', '/api/tasks', json(200, tasks().slice(1)))
    await openDelete(user, 'A')
    await user.click(deleteButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('このタスクは既に削除されています。')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(addButton()).toHaveFocus()
    await waitFor(() => expect(titles()).toEqual(['牛乳を買う', 'C']))
  })
})

describe('削除の取り消し', () => {
  it('U-1：削除の成功のメッセージは 5 秒後に消す', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await openDelete(user, 'A')
    await user.click(deleteButton())
    await screen.findByRole('status')
    act(() => vi.advanceTimersByTime(4900))
    expect(screen.getByRole('status')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(200))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('U-2、U-3、O-5：「元に戻す」でメッセージを消して戻し、並び順に従って表示する', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    await openDelete(user, 'A')
    await user.click(deleteButton())
    const held = server.hold('POST', '/api/tasks/1/restore')
    await user.click(await screen.findByRole('button', { name: '元に戻す' }))
    await held.arrived
    // 応答を待たずに、押したときにメッセージを消す
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    held.release()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('削除を取り消しました。'))
    expect(server.requests.at(-1)).toEqual({ method: 'POST', path: '/api/tasks/1/restore', body: undefined })
    expect(titles()).toEqual(['A', '牛乳を買う', 'C'])
    expect(screen.queryByText(/件を選択中/)).not.toBeInTheDocument()
    expect(server.count('GET', '/api/tasks')).toBe(1)
  })

  it('U-4：1 件でも失敗したら、エラーを出して再取得する', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    // 2 件をまとめて削除し、戻すときに 1 件だけ失敗させる
    await user.click(screen.getByRole('checkbox', { name: 'A を選択' }))
    await user.click(screen.getByRole('checkbox', { name: 'C を選択' }))
    await user.click(screen.getByRole('button', { name: '選択したタスクを削除' }))
    await user.click(deleteButton())
    server.reply('POST', '/api/tasks/3/restore', errorResponse(404))
    await user.click(await screen.findByRole('button', { name: '元に戻す' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('削除を取り消せませんでした。')
    await waitFor(() => expect(server.count('GET', '/api/tasks')).toBe(2))
    expect(server.count('POST')).toBe(2)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    // 一覧は応答ではなく再取得の結果で表示する（サーバーで戻ったのは A だけ）
    await waitFor(() => expect(titles()).toEqual(['A', '牛乳を買う']))
  })

  it('U-5：続けて削除したら、前の削除は戻せない', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    await openDelete(user, 'A')
    await user.click(deleteButton())
    await screen.findByRole('status')
    await openDelete(user, 'C')
    await user.click(deleteButton())
    await waitFor(() => expect(titles()).toEqual(['牛乳を買う']))
    expect(screen.getAllByRole('status')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: '元に戻す' }))
    await waitFor(() => expect(titles()).toEqual(['牛乳を買う', 'C']))
    expect(server.count('POST')).toBe(1)
  })
})
