import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { listedTitles, makeTask, menuButton, setup, taskItem } from './helpers'

const check = (title: string) => screen.getByRole('checkbox', { name: `${title} を選択` })
const selectAll = () => screen.getByRole('checkbox', { name: '表示中をすべて選択' })
const bulkButton = (name: string) => screen.getByRole('button', { name })

describe('複数選択', () => {
  it('B-1〜B-3、B-5：選ぶと件数と一括の操作を表示する', async () => {
    const { user } = await setup({ tasks: [makeTask({ title: 'A' }), makeTask({ title: 'B' })] })
    expect(check('A')).not.toBeChecked()
    expect(selectAll()).not.toBeChecked()
    expect(screen.queryByText(/件を選択中/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '選択したタスクを削除' })).not.toBeInTheDocument()

    await user.click(check('A'))
    expect(screen.getByText('1 件を選択中')).toBeInTheDocument()
    for (const name of [
      '選択したタスクを未着手にする',
      '選択したタスクを進行中にする',
      '選択したタスクを完了にする',
      '選択したタスクを削除',
    ]) {
      expect(bulkButton(name)).toBeInTheDocument()
    }
    expect(selectAll()).not.toBeChecked()

    await user.click(check('B'))
    expect(selectAll()).toBeChecked()

    await user.click(selectAll())
    expect(check('A')).not.toBeChecked()
    expect(check('B')).not.toBeChecked()
    expect(screen.queryByText(/件を選択中/)).not.toBeInTheDocument()

    await user.click(selectAll())
    expect(screen.getByText('2 件を選択中')).toBeInTheDocument()
  })

  it('B-3：表示中だけを選ぶ', async () => {
    const { user } = await setup({ tasks: [makeTask({ title: 'apple' }), makeTask({ title: 'banana' })] })
    await user.type(screen.getByLabelText('キーワード'), 'app')
    await user.click(selectAll())
    expect(screen.getByText('1 件を選択中')).toBeInTheDocument()
  })

  it('B-4：表示されなくなったタスクは選択から外し、また表示されても戻さない', async () => {
    const { user } = await setup({ tasks: [makeTask({ title: 'apple' }), makeTask({ title: 'banana' })] })
    await user.click(selectAll())
    await user.type(screen.getByLabelText('キーワード'), 'app')
    expect(screen.getByText('1 件を選択中')).toBeInTheDocument()
    expect(selectAll()).toBeChecked()
    await user.clear(screen.getByLabelText('キーワード'))
    expect(check('banana')).not.toBeChecked()
    expect(check('apple')).toBeChecked()
  })

  it('B-6：変えられるタスクがなければ押せない', async () => {
    const { user } = await setup({ tasks: [makeTask({ title: 'A', status: 'todo' })] })
    await user.click(check('A'))
    expect(bulkButton('選択したタスクを未着手にする')).toBeDisabled()
    expect(bulkButton('選択したタスクを完了にする')).toBeDisabled()
    expect(bulkButton('選択したタスクを進行中にする')).toBeEnabled()
  })

  it('B-6、B-8、B-10：変えられるタスクにだけ送り、件数のメッセージを出す', async () => {
    const tasks = [
      makeTask({ title: 'A', status: 'todo' }),
      makeTask({ title: 'B', status: 'done' }),
      makeTask({ title: 'C', status: 'doing' }),
    ]
    const { user, server } = await setup({ tasks })
    await user.click(selectAll())
    await user.click(bulkButton('選択したタスクを進行中にする'))
    expect(await screen.findByRole('status')).toHaveTextContent(
      /^2 件の状態を変更しました。1 件はその状態に変えられないため、変更していません。$/,
    )
    expect(server.writes()).toEqual([
      { method: 'PATCH', path: `/api/tasks/${tasks[0].id}`, body: { status: 'doing' } },
      { method: 'PATCH', path: `/api/tasks/${tasks[1].id}`, body: { status: 'doing' } },
    ])
    for (const title of ['A', 'B', 'C']) expect(within(taskItem(title)).getByText('進行中')).toBeInTheDocument()
    expect(screen.queryByText(/件を選択中/)).not.toBeInTheDocument()
    expect(server.gets()).toHaveLength(2)
  })

  it('B-7：応答がすべて返るまで一括の操作と選択、対象のタスクのボタンを押せない', async () => {
    const tasks = [makeTask({ title: 'A' }), makeTask({ title: 'B' }), makeTask({ title: 'C' })]
    const { user, server } = await setup({ tasks })
    const gate = server.hold('PATCH', `/api/tasks/${tasks[1].id}`)
    await user.click(check('A'))
    await user.click(check('B'))
    await user.click(bulkButton('選択したタスクを進行中にする'))

    for (const name of [
      '選択したタスクを未着手にする',
      '選択したタスクを進行中にする',
      '選択したタスクを完了にする',
      '選択したタスクを削除',
    ]) {
      expect(bulkButton(name)).toBeDisabled()
    }
    expect(selectAll()).toBeDisabled()
    expect(check('C')).toBeDisabled()
    expect(menuButton('B')).toBeDisabled()
    expect(within(taskItem('B')).getByRole('button', { name: '着手する' })).toBeDisabled()
    expect(menuButton('C')).toBeEnabled()
    expect(within(taskItem('C')).getByRole('button', { name: '着手する' })).toBeEnabled()

    await act(async () => gate.release())
    await screen.findByText('2 件の状態を変更しました。')
    expect(selectAll()).toBeEnabled()
    expect(menuButton('B')).toBeEnabled()
  })

  it('B-9、B-10：失敗の件数を出し、失敗したタスクだけ選択に残す。404/409 なら 1 回だけ再取得', async () => {
    const tasks = [makeTask({ title: 'A' }), makeTask({ title: 'B' }), makeTask({ title: 'C' })]
    const { user, server } = await setup({ tasks })
    server.reply('PATCH', `/api/tasks/${tasks[1].id}`, { status: 409 })
    server.reply('PATCH', `/api/tasks/${tasks[2].id}`, { status: 404 })
    await user.click(selectAll())
    await user.click(bulkButton('選択したタスクを進行中にする'))

    expect(await screen.findByRole('alert')).toHaveTextContent('2 件の状態を変更できませんでした。')
    expect(screen.getByRole('status')).toHaveTextContent(/^1 件の状態を変更しました。$/)
    await waitFor(() => expect(server.gets()).toHaveLength(4))
    expect(check('A')).not.toBeChecked()
    expect(check('B')).toBeChecked()
    expect(check('C')).toBeChecked()
  })

  it('B-9：404/409 以外の失敗では再取得しない', async () => {
    const tasks = [makeTask({ title: 'A' }), makeTask({ title: 'B' })]
    const { user, server } = await setup({ tasks })
    server.reply('PATCH', `/api/tasks/${tasks[0].id}`, 'network-error')
    server.reply('PATCH', `/api/tasks/${tasks[1].id}`, { status: 500 })
    await user.click(selectAll())
    await user.click(bulkButton('選択したタスクを進行中にする'))
    expect(await screen.findByRole('alert')).toHaveTextContent('2 件の状態を変更できませんでした。')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(server.gets()).toHaveLength(2)
    expect(screen.getByText('2 件を選択中')).toBeInTheDocument()
  })
})

describe('一括の削除', () => {
  it('B-11、K-1、K-2：確認のダイアログ。キャンセルで「選択したタスクを削除」に戻る', async () => {
    const { user, server } = await setup({ tasks: [makeTask({ title: 'A' }), makeTask({ title: 'B' })] })
    await user.click(selectAll())
    await user.click(bulkButton('選択したタスクを削除'))
    const dialog = screen.getByRole('alertdialog', { name: '選択したタスクを削除' })
    expect(within(dialog).getByText('2 件のタスクを削除します。')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(bulkButton('選択したタスクを削除')).toHaveFocus()
    expect(server.writes()).toEqual([])
  })

  it('B-12、B-10、K-4、U-3：1 件ずつ DELETE を送り、結果のメッセージを出す。元に戻せる', async () => {
    const tasks = [makeTask({ title: 'A' }), makeTask({ title: 'B' }), makeTask({ title: 'C' })]
    const { user, server } = await setup({ tasks })
    server.reply('DELETE', `/api/tasks/${tasks[2].id}`, { status: 500 })
    await user.click(selectAll())
    const gate = server.hold('DELETE', `/api/tasks/${tasks[0].id}`)
    await user.click(bulkButton('選択したタスクを削除'))
    const dialog = screen.getByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    expect(within(dialog).getByRole('button', { name: '削除中...' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeDisabled()
    await act(async () => gate.release())

    expect(await screen.findByRole('status')).toHaveTextContent('2 件のタスクを削除しました。')
    expect(screen.getByRole('alert')).toHaveTextContent('1 件のタスクを削除できませんでした。')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(listedTitles()).toEqual(['C'])
    expect(check('C')).toBeChecked()
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toHaveFocus()
    expect(server.gets()).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: '元に戻す' }))
    await screen.findByText('削除を取り消しました。')
    expect(listedTitles().sort()).toEqual(['A', 'B', 'C'])
    expect(check('A')).not.toBeChecked()
    expect(check('B')).not.toBeChecked()
  })

  it('B-12：失敗に 404 があれば 1 回だけ再取得する', async () => {
    const tasks = [makeTask({ title: 'A' }), makeTask({ title: 'B' })]
    const { user, server } = await setup({ tasks })
    await server.remove(tasks[0].id)
    await user.click(selectAll())
    await user.click(bulkButton('選択したタスクを削除'))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '削除する' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('1 件のタスクを削除できませんでした。')
    await waitFor(() => expect(server.gets()).toHaveLength(4))
    expect(listedTitles()).toEqual([])
    expect(screen.getByText('タスクはまだありません。')).toBeInTheDocument()
  })
})
