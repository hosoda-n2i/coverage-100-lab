import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { task } from './helpers/data'
import { item, menuButton, renderApp, titles } from './helpers/render'
import { errorResponse, json } from './helpers/server'

const checkbox = (title: string) => within(item(title)).getByRole('checkbox', { name: `${title} を選択` })
const selectAll = () => screen.getByRole('checkbox', { name: '表示中をすべて選択' })
const bulkButton = (name: string) => screen.getByRole('button', { name })
const TODO = '選択したタスクを未着手にする'
const DOING = '選択したタスクを進行中にする'
const DONE = '選択したタスクを完了にする'
const DELETE = '選択したタスクを削除'

const tasks = () => [
  task({ id: '1', title: 'A', status: 'todo', dueDate: '2026-12-01' }),
  task({ id: '2', title: 'B', status: 'doing', dueDate: '2026-12-02' }),
  task({ id: '3', title: 'C', status: 'done', dueDate: '2026-12-03' }),
]

describe('複数選択', () => {
  it('B-2、B-3、B-5：すべて選択と、選択中の件数とボタン', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    expect(selectAll()).not.toBeChecked()
    expect(screen.queryByText(/件を選択中/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: DELETE })).not.toBeInTheDocument()
    await user.click(checkbox('A'))
    expect(screen.getByText('1 件を選択中')).toBeInTheDocument()
    for (const name of [TODO, DOING, DONE, DELETE]) expect(bulkButton(name)).toBeInTheDocument()
    expect(selectAll()).not.toBeChecked()
    await user.click(selectAll())
    expect(screen.getByText('3 件を選択中')).toBeInTheDocument()
    expect(selectAll()).toBeChecked()
    await user.click(checkbox('B'))
    expect(selectAll()).not.toBeChecked()
    await user.click(checkbox('B'))
    expect(selectAll()).toBeChecked()
    await user.click(selectAll())
    expect(screen.queryByText(/件を選択中/)).not.toBeInTheDocument()
    expect(checkbox('A')).not.toBeChecked()
  })

  it('B-4：絞り込みで表示されなくなったら選択から外し、また表示されても戻さない', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await user.click(selectAll())
    await user.selectOptions(screen.getByRole('combobox', { name: '状態' }), '未着手')
    expect(screen.getByText('1 件を選択中')).toBeInTheDocument()
    expect(selectAll()).toBeChecked()
    await user.selectOptions(screen.getByRole('combobox', { name: '状態' }), 'すべて')
    expect(screen.getByText('1 件を選択中')).toBeInTheDocument()
    expect(checkbox('B')).not.toBeChecked()
  })

  it('B-4：状態の変更で表示されなくなったら選択から外す', async () => {
    const { user } = await renderApp({ url: '/?status=todo', tasks: tasks() })
    await user.click(checkbox('A'))
    await user.click(within(item('A')).getByRole('button', { name: '着手する' }))
    await screen.findByText('条件に合うタスクはありません。')
    await user.selectOptions(screen.getByRole('combobox', { name: '状態' }), 'すべて')
    expect(checkbox('A')).not.toBeChecked()
  })
})

describe('状態の一括変更', () => {
  it('B-6：変えられるタスクがなければ、そのボタンは押せない', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await user.click(checkbox('A'))
    expect(bulkButton(TODO)).toBeDisabled()
    expect(bulkButton(DOING)).toBeEnabled()
    expect(bulkButton(DONE)).toBeDisabled()
    await user.click(checkbox('C'))
    expect(bulkButton(TODO)).toBeDisabled()
    expect(bulkButton(DOING)).toBeEnabled()
    expect(bulkButton(DONE)).toBeDisabled()
  })

  it('B-6：進行中のタスクは未着手にできる', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    await user.click(checkbox('B'))
    expect(bulkButton(TODO)).toBeEnabled()
    expect(bulkButton(DOING)).toBeDisabled()
    expect(bulkButton(DONE)).toBeEnabled()
    await user.click(bulkButton(TODO))
    expect(await screen.findByRole('status')).toHaveTextContent(/^1 件の状態を変更しました。$/)
    expect(server.requests.at(-1)).toEqual({ method: 'PATCH', path: '/api/tasks/2', body: { status: 'todo' } })
    expect(within(item('B')).getByText('未着手')).toBeInTheDocument()
  })

  it('B-6、B-8、B-10：変えられるタスクにだけ送り、メッセージを出し、選択を外す', async () => {
    const { user, server } = await renderApp({
      tasks: [...tasks(), task({ id: '4', title: 'D', status: 'doing', dueDate: '2026-12-04' })],
    })
    await user.click(selectAll())
    await user.click(bulkButton(DOING))
    expect(await screen.findByRole('status')).toHaveTextContent(
      '2 件の状態を変更しました。2 件はその状態に変えられないため、変更していません。',
    )
    expect(screen.getByRole('status').firstChild!.textContent).toBe(
      '2 件の状態を変更しました。2 件はその状態に変えられないため、変更していません。',
    )
    expect(
      server.requests.filter((r) => r.method === 'PATCH').map((r) => [r.path, r.body]),
    ).toEqual([
      ['/api/tasks/1', { status: 'doing' }],
      ['/api/tasks/3', { status: 'doing' }],
    ])
    expect(within(item('A')).getByText('進行中')).toBeInTheDocument()
    expect(within(item('C')).getByText('進行中')).toBeInTheDocument()
    expect(screen.queryByText(/件を選択中/)).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('B-8：送らなかったタスクがなければ、続きを足さない', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await user.click(checkbox('B'))
    await user.click(bulkButton(DONE))
    expect(await screen.findByRole('status')).toHaveTextContent(/^1 件の状態を変更しました。$/)
  })

  it('B-7：応答がすべて返るまで、一括の操作と選択と対象のタスクを押せない', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    const held = server.hold('PATCH', '/api/tasks/2')
    await user.click(checkbox('A'))
    await user.click(checkbox('B'))
    await user.click(bulkButton(DONE))
    for (const name of [TODO, DOING, DONE, DELETE]) expect(bulkButton(name)).toBeDisabled()
    expect(selectAll()).toBeDisabled()
    for (const title of ['A', 'B', 'C']) expect(checkbox(title)).toBeDisabled()
    expect(menuButton('B')).toBeDisabled()
    expect(within(item('B')).getByRole('button', { name: '完了にする' })).toBeDisabled()
    expect(menuButton('A')).toBeEnabled()
    expect(menuButton('C')).toBeEnabled()
    held.release()
    await screen.findByRole('status')
    expect(selectAll()).toBeEnabled()
    expect(menuButton('B')).toBeEnabled()
  })

  it('B-9、B-10：失敗したタスクは選んだまま残し、404 か 409 があれば 1 回だけ再取得する', async () => {
    const { user, server } = await renderApp({
      tasks: [
        task({ id: '1', title: 'A', dueDate: '2026-12-01' }),
        task({ id: '2', title: 'B', dueDate: '2026-12-02' }),
        task({ id: '3', title: 'C', dueDate: '2026-12-03' }),
        task({ id: '4', title: 'D', dueDate: '2026-12-04' }),
      ],
    })
    server.reply('PATCH', '/api/tasks/2', errorResponse(404))
    server.reply('PATCH', '/api/tasks/3', errorResponse(409))
    server.reply('PATCH', '/api/tasks/4', 'network')
    const refetch = server.hold('GET', '/api/tasks')
    await user.click(selectAll())
    await user.click(bulkButton(DOING))
    expect(await screen.findByRole('alert')).toHaveTextContent('3 件の状態を変更できませんでした。')
    expect(screen.getByRole('status')).toHaveTextContent('1 件の状態を変更しました。')
    expect(screen.getByText('3 件を選択中')).toBeInTheDocument()
    expect(checkbox('A')).not.toBeChecked()
    await refetch.arrived
    refetch.respond(json(200, [task({ id: '3', title: 'C', status: 'doing' }), task({ id: '4', title: 'D' })]))
    await waitFor(() => expect(titles()).toEqual(['D', 'C']))
    expect(screen.getByText('2 件を選択中')).toBeInTheDocument()
    expect(server.count('GET', '/api/tasks')).toBe(2)
  })

  it.each([['404'], ['409']])('B-9：失敗が %s だけでも再取得する', async (code) => {
    const { user, server } = await renderApp({ tasks: tasks() })
    server.reply('PATCH', '/api/tasks/1', errorResponse(Number(code)))
    await user.click(checkbox('A'))
    await user.click(bulkButton(DOING))
    expect(await screen.findByRole('alert')).toHaveTextContent('1 件の状態を変更できませんでした。')
    await waitFor(() => expect(server.count('GET', '/api/tasks')).toBe(2))
    expect(server.count('GET', '/api/members')).toBe(2)
  })

  it('B-9：500 だけなら再取得しない。成功が 0 件なら成功のメッセージは出さない', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    server.reply('PATCH', '/api/tasks/1', errorResponse(500))
    await user.click(checkbox('A'))
    await user.click(bulkButton(DOING))
    expect(await screen.findByRole('alert')).toHaveTextContent('1 件の状態を変更できませんでした。')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(checkbox('A')).toBeChecked()
    expect(server.count('GET', '/api/tasks')).toBe(1)
  })

  it('G-2：一括の変更のあとに始めた再取得を使っていたら、応答で置き換えない', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    const held = server.hold('PATCH', '/api/tasks/1')
    await user.click(checkbox('A'))
    await user.click(bulkButton(DOING))
    await held.arrived
    server.reply('PATCH', '/api/tasks/2', errorResponse(404))
    server.reply('GET', '/api/tasks', json(200, [task({ id: '1', title: 'A', status: 'done' })]))
    await user.click(within(item('B')).getByRole('button', { name: '完了にする' }))
    await waitFor(() => expect(titles()).toEqual(['A']))
    held.release()
    await screen.findByRole('status')
    expect(within(item('A')).getByText('完了')).toBeInTheDocument()
  })

  it('S-3、B-7：同じタスクの変更が重なっても、すべて返るまで押せない', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    const single = server.hold('PATCH', '/api/tasks/1')
    await user.click(within(item('A')).getByRole('button', { name: '着手する' }))
    await single.arrived
    const bulk = server.hold('PATCH', '/api/tasks/1')
    await user.click(checkbox('A'))
    await user.click(bulkButton(DOING))
    await bulk.arrived
    bulk.respond(errorResponse(500))
    await screen.findByRole('alert')
    expect(menuButton('A')).toBeDisabled()
    single.release()
    await waitFor(() => expect(menuButton('A')).toBeEnabled())
  })
})

describe('一括の削除', () => {
  it('B-11、K-1、K-2：確認のダイアログを開き、キャンセルでボタンにフォーカスを戻す', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    await user.click(checkbox('A'))
    await user.click(checkbox('C'))
    await user.click(bulkButton(DELETE))
    const dialog = screen.getByRole('alertdialog', { name: '選択したタスクを削除' })
    expect(dialog).toHaveAccessibleDescription('2 件のタスクを削除します。')
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toHaveFocus()
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(bulkButton(DELETE)).toHaveFocus()
    await user.click(bulkButton(DELETE))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(server.count('DELETE')).toBe(0)
  })

  it('K-2：戻す先のボタンが表示されていなければ「タスクを追加」', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    await user.click(checkbox('A'))
    server.reply('PATCH', '/api/tasks/2', errorResponse(409))
    server.reply('GET', '/api/tasks', json(200, tasks().slice(1)))
    const held = server.hold('GET', '/api/members')
    await user.click(within(item('B')).getByRole('button', { name: '完了にする' }))
    await held.arrived
    await user.click(bulkButton(DELETE))
    held.release()
    await waitFor(() => expect(screen.queryByText(/件を選択中/)).not.toBeInTheDocument())
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'キャンセル' }))
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toHaveFocus()
  })

  it('B-12、K-4、U-1：1 件につき 1 回送り、閉じて、成功と失敗のメッセージを出す', async () => {
    const { user, server } = await renderApp({
      tasks: [...tasks(), task({ id: '4', title: 'D', dueDate: '2026-12-04' })],
    })
    server.reply('DELETE', '/api/tasks/2', errorResponse(404))
    server.reply('DELETE', '/api/tasks/3', errorResponse(500))
    const refetch = server.hold('GET', '/api/tasks')
    const deleting = server.hold('DELETE', '/api/tasks/4')
    await user.click(selectAll())
    await user.click(bulkButton(DELETE))
    const dialog = screen.getByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: '削除する' }))
    expect(within(dialog).getByRole('button', { name: '削除中...' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(dialog).toBeInTheDocument()
    deleting.release()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(server.count('DELETE')).toBe(4)
    expect(titles()).toEqual(['B', 'C'])
    expect(screen.getByRole('status')).toHaveTextContent('2 件のタスクを削除しました。')
    expect(screen.getByRole('alert')).toHaveTextContent('2 件のタスクを削除できませんでした。')
    expect(screen.getByText('2 件を選択中')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toHaveFocus()
    await refetch.arrived
    refetch.respond(json(200, [task({ id: '3', title: 'C', dueDate: '2026-12-03' })]))
    await waitFor(() => expect(titles()).toEqual(['C']))
    expect(server.count('GET', '/api/tasks')).toBe(2)
    // U-2：「元に戻す」で戻すのは、このメッセージの削除で消したタスク
    await user.click(screen.getByRole('button', { name: '元に戻す' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('削除を取り消しました。'))
    expect(server.requests.filter((r) => r.method === 'POST').map((r) => r.path)).toEqual([
      '/api/tasks/1/restore',
      '/api/tasks/4/restore',
    ])
    expect(titles()).toEqual(['A', 'C', 'D'])
  })

  it('B-7：削除の応答がすべて返るまで、一括の操作と選択と対象のタスクを押せない', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    const held = server.hold('DELETE', '/api/tasks/2')
    server.reply('DELETE', '/api/tasks/1', errorResponse(500))
    await user.click(checkbox('A'))
    await user.click(checkbox('B'))
    await user.click(bulkButton(DELETE))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '削除する' }))
    await held.arrived
    for (const name of [TODO, DOING, DONE, DELETE]) expect(bulkButton(name)).toBeDisabled()
    expect(selectAll()).toBeDisabled()
    for (const title of ['A', 'B', 'C']) expect(checkbox(title)).toBeDisabled()
    expect(menuButton('A')).toBeDisabled()
    expect(within(item('A')).getByRole('button', { name: '着手する' })).toBeDisabled()
    expect(menuButton('B')).toBeDisabled()
    expect(within(item('B')).getByRole('button', { name: '完了にする' })).toBeDisabled()
    expect(menuButton('C')).toBeEnabled()
    expect(within(item('C')).getByRole('button', { name: '進行中に戻す' })).toBeEnabled()
    held.release()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    // 応答がすべて返ったら、また押せる
    expect(titles()).toEqual(['A', 'C'])
    expect(bulkButton(DOING)).toBeEnabled()
    expect(bulkButton(DELETE)).toBeEnabled()
    expect(selectAll()).toBeEnabled()
    for (const title of ['A', 'C']) expect(checkbox(title)).toBeEnabled()
    expect(menuButton('A')).toBeEnabled()
  })

  it('B-12：すべて成功なら、エラーのメッセージを出さず、再取得しない', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    await user.click(checkbox('A'))
    await user.click(checkbox('B'))
    await user.click(bulkButton(DELETE))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '削除する' }))
    expect(await screen.findByRole('status')).toHaveTextContent('2 件のタスクを削除しました。')
    expect(titles()).toEqual(['C'])
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText(/件を選択中/)).not.toBeInTheDocument()
    expect(server.count('GET', '/api/tasks')).toBe(1)
  })

  it('B-12：すべて失敗なら成功のメッセージを出さず、404 がなければ再取得しない', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    server.reply('DELETE', '/api/tasks/1', 'network')
    await user.click(checkbox('A'))
    await user.click(bulkButton(DELETE))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '削除する' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('1 件のタスクを削除できませんでした。')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(server.count('GET', '/api/tasks')).toBe(1)
    expect(checkbox('A')).toBeChecked()
  })
})
