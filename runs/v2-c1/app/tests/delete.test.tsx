import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { advance, listedTitles, makeTask, menuButton, setup } from './helpers'

const tasks = () => [
  makeTask({ title: 'A', dueDate: '2026-12-01' }),
  makeTask({ title: 'B', dueDate: '2026-12-02' }),
  makeTask({ title: 'C', dueDate: '2026-12-03' }),
]

async function openDelete(user: Awaited<ReturnType<typeof setup>>['user'], title: string) {
  await user.click(menuButton(title))
  await user.click(screen.getByRole('menuitem', { name: '削除' }))
  return screen.getByRole('alertdialog', { name: 'タスクを削除' })
}

describe('削除', () => {
  it('D-1、K-1：確認のダイアログを開き、「キャンセル」にフォーカスする', async () => {
    const { user } = await setup({ tasks: [makeTask({ title: '牛乳を買う' })] })
    const dialog = await openDelete(user, '牛乳を買う')
    expect(within(dialog).getByText('「牛乳を買う」を削除します。')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '削除する' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toHaveFocus()
  })

  it('D-2、K-2：キャンセルと Esc で閉じ、メニューのボタンにフォーカスを戻す', async () => {
    const { user, server } = await setup({ tasks: tasks() })
    let dialog = await openDelete(user, 'B')
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(menuButton('B')).toHaveFocus()

    dialog = await openDelete(user, 'B')
    await user.click(screen.getByRole('heading', { level: 1 }))
    expect(dialog).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(menuButton('B')).toHaveFocus()
    expect(server.writes()).toEqual([])
  })

  it('D-3、K-3：削除したら一覧から消し、すぐ後ろのタスクにフォーカスする', async () => {
    const list = tasks()
    const { user, server } = await setup({ tasks: list })
    const dialog = await openDelete(user, 'B')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    expect(await screen.findByRole('status')).toHaveTextContent('タスクを削除しました。')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(listedTitles()).toEqual(['A', 'C'])
    expect(menuButton('C')).toHaveFocus()
    expect(server.writes()).toEqual([{ method: 'DELETE', path: `/api/tasks/${list[1].id}`, body: undefined }])
    expect(server.gets()).toHaveLength(2)
  })

  it('K-3：後ろがなければすぐ前、どちらもなければ「タスクを追加」', async () => {
    const { user } = await setup({ tasks: tasks().slice(0, 2) })
    await user.click(within(await openDelete(user, 'B')).getByRole('button', { name: '削除する' }))
    await screen.findByText('タスクを削除しました。')
    expect(menuButton('A')).toHaveFocus()

    await user.click(within(await openDelete(user, 'A')).getByRole('button', { name: '削除する' }))
    await screen.findByText('タスクはまだありません。')
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toHaveFocus()
  })

  it('D-4：応答が返るまで「削除中...」で押せず、Esc でも閉じない', async () => {
    const { user, server } = await setup({ tasks: tasks() })
    const gate = server.hold('DELETE', /.*/)
    const dialog = await openDelete(user, 'A')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    expect(within(dialog).getByRole('button', { name: '削除中...' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    await act(async () => gate.release())
    await screen.findByText('タスクを削除しました。')
  })

  it('D-5、D-7：失敗したらダイアログの中にエラー。次に押したときと閉じたときに消す', async () => {
    const { user, server } = await setup({ tasks: tasks() })
    server.reply('DELETE', /.*/, { status: 500 })
    let dialog = await openDelete(user, 'A')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      '削除に失敗しました。時間をおいて再度お試しください。',
    )
    expect(within(dialog).getByRole('button', { name: '削除する' })).toBeEnabled()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeEnabled()

    const gate = server.hold('DELETE', /.*/, 'network-error')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    await act(async () => gate.release())
    await within(dialog).findByRole('alert')

    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))
    dialog = await openDelete(user, 'A')
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    expect(listedTitles()).toEqual(['A', 'B', 'C'])
  })

  it('D-6、K-4：404 ならダイアログを閉じ、エラーを表示して再取得する', async () => {
    const list = tasks()
    const { user, server } = await setup({ tasks: list })
    await server.remove(list[1].id)
    await server.patch(list[0].id, { title: 'A2' })
    const dialog = await openDelete(user, 'B')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('このタスクは既に削除されています。')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toHaveFocus()
    await waitFor(() => expect(listedTitles()).toEqual(['A2', 'C']))
  })
})

describe('削除の取り消しとお知らせ', () => {
  it('U-2、U-3：「元に戻す」で戻し、並び順に従って表示する', async () => {
    const list = tasks()
    const { user, server } = await setup({ tasks: list, url: '/?sort=title' })
    await user.click(within(await openDelete(user, 'B')).getByRole('button', { name: '削除する' }))
    await screen.findByText('タスクを削除しました。')
    await user.click(screen.getByRole('button', { name: '元に戻す' }))
    expect(await screen.findByRole('status')).toHaveTextContent('削除を取り消しました。')
    expect(screen.queryByText('タスクを削除しました。')).not.toBeInTheDocument()
    expect(listedTitles()).toEqual(['A', 'B', 'C'])
    expect(server.writes().at(-1)).toEqual({ method: 'POST', path: `/api/tasks/${list[1].id}/restore`, body: undefined })
    expect(server.gets()).toHaveLength(2)
  })

  it('U-4：失敗したらエラーを表示して再取得する', async () => {
    const { user, server } = await setup({ tasks: tasks() })
    await user.click(within(await openDelete(user, 'B')).getByRole('button', { name: '削除する' }))
    await screen.findByText('タスクを削除しました。')
    server.reply('POST', /restore$/, { status: 500 })
    await user.click(screen.getByRole('button', { name: '元に戻す' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('削除を取り消せませんでした。')
    await waitFor(() => expect(server.gets()).toHaveLength(4))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('U-1、N-1：削除のメッセージは 5 秒、ほかの成功のメッセージは 3 秒で消す', async () => {
    const { user } = await setup({ tasks: tasks(), fakeTimers: true })
    await user.click(within(await openDelete(user, 'A')).getByRole('button', { name: '削除する' }))
    await screen.findByText('タスクを削除しました。')
    await advance(4900)
    expect(screen.getByRole('status')).toBeInTheDocument()
    await advance(200)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '元に戻す' })).not.toBeInTheDocument()
  })

  it('N-1：成功のメッセージは 3 秒で消し、置き換えたらそこから数え直す', async () => {
    const { user } = await setup({ tasks: tasks(), fakeTimers: true })
    await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
    await user.type(screen.getByLabelText('タイトル'), 'X{Enter}')
    await screen.findByText('タスクを追加しました。')
    await advance(2000)

    await user.click(within(await openDelete(user, 'A')).getByRole('button', { name: '削除する' }))
    await screen.findByText('タスクを削除しました。')
    await advance(2000)
    expect(screen.getByRole('status')).toHaveTextContent('タスクを削除しました。')

    await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
    await user.type(screen.getByLabelText('タイトル'), 'Y{Enter}')
    await screen.findByText('タスクを追加しました。')
    await advance(2900)
    expect(screen.getByRole('status')).toBeInTheDocument()
    await advance(200)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('U-5：置き換わった削除のメッセージの削除は戻せない', async () => {
    const list = tasks()
    const { user, server } = await setup({ tasks: list })
    await user.click(within(await openDelete(user, 'A')).getByRole('button', { name: '削除する' }))
    await screen.findByText('タスクを削除しました。')
    await user.click(within(await openDelete(user, 'B')).getByRole('button', { name: '削除する' }))
    await waitFor(() => expect(listedTitles()).toEqual(['C']))
    await user.click(screen.getByRole('button', { name: '元に戻す' }))
    await screen.findByText('削除を取り消しました。')
    expect(listedTitles()).toEqual(['B', 'C'])
    expect(server.writes().filter((c) => c.path.endsWith('/restore'))).toEqual([
      { method: 'POST', path: `/api/tasks/${list[1].id}/restore`, body: undefined },
    ])
  })

  it('N-3：成功とエラーのメッセージは同時に表示できる', async () => {
    const { user, server } = await setup({ tasks: tasks() })
    server.reply('PATCH', /.*/, { status: 500 })
    await user.click(within(screen.getByRole('list')).getAllByRole('button', { name: '着手する' })[0])
    await screen.findByRole('alert')
    await user.click(within(await openDelete(user, 'C')).getByRole('button', { name: '削除する' }))
    expect(await screen.findByRole('status')).toHaveTextContent('タスクを削除しました。')
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })
})
