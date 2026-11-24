import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { listedTitles, makeTask, menuButton, setup, taskItem } from './helpers'

describe('状態の変更', () => {
  it('S-2：status だけを送り、表示を変える。GET は呼ばない', async () => {
    const task = makeTask({ title: 'A', status: 'doing' })
    const { user, server } = await setup({ tasks: [task] })
    const gets = server.gets().length
    await user.click(within(taskItem('A')).getByRole('button', { name: '完了にする' }))
    expect(await within(taskItem('A')).findByText('完了')).toBeInTheDocument()
    expect(within(taskItem('A')).getByRole('button', { name: '進行中に戻す' })).toBeInTheDocument()
    expect(server.writes()).toEqual([{ method: 'PATCH', path: `/api/tasks/${task.id}`, body: { status: 'done' } }])
    expect(server.gets()).toHaveLength(gets)
  })

  it('S-3：応答が返るまで、そのタスクのボタンとメニューだけ押せない', async () => {
    const { user, server } = await setup({ tasks: [makeTask({ title: 'A' }), makeTask({ title: 'B' })] })
    const gate = server.hold('PATCH', /.*/)
    await user.click(within(taskItem('A')).getByRole('button', { name: '着手する' }))
    expect(within(taskItem('A')).getByRole('button', { name: '着手する' })).toBeDisabled()
    expect(menuButton('A')).toBeDisabled()
    expect(within(taskItem('B')).getByRole('button', { name: '着手する' })).toBeEnabled()
    expect(menuButton('B')).toBeEnabled()
    await act(async () => gate.release())
    expect(await within(taskItem('A')).findByRole('button', { name: '完了にする' })).toBeEnabled()
    expect(menuButton('A')).toBeEnabled()
  })

  it.each([
    ['通信の失敗', 'network-error'],
    ['500', { status: 500 }],
    ['400', { status: 400 }],
  ] as const)('S-4：%s ならエラーを表示し、表示は変えない', async (_, reply) => {
    const { user, server } = await setup({ tasks: [makeTask({ title: 'A' })] })
    const gets = server.gets().length
    server.reply('PATCH', /.*/, reply)
    await user.click(screen.getByRole('button', { name: '着手する' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '状態を変更できませんでした。時間をおいて再度お試しください。',
    )
    expect(within(taskItem('A')).getByText('未着手')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '着手する' })).toBeEnabled()
    expect(server.gets()).toHaveLength(gets)
  })

  it('S-5：409 ならエラーを表示して再取得する', async () => {
    const task = makeTask({ title: 'A' })
    const { user, server } = await setup({ tasks: [task] })
    await server.patch(task.id, { status: 'doing' })
    await user.click(screen.getByRole('button', { name: '着手する' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '状態がほかで変更されています。最新の内容を表示しました。',
    )
    expect(await within(taskItem('A')).findByText('進行中')).toBeInTheDocument()
    expect(server.gets()).toHaveLength(4)
  })

  it('S-6：404 ならエラーを表示して再取得する', async () => {
    const task = makeTask({ title: 'A' })
    const { user, server } = await setup({ tasks: [task, makeTask({ title: 'B' })] })
    await server.remove(task.id)
    await user.click(within(taskItem('A')).getByRole('button', { name: '着手する' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('このタスクは既に削除されています。')
    await waitFor(() => expect(listedTitles()).toEqual(['B']))
  })

  it('N-2：エラーは「メッセージを閉じる」まで表示し、新しいエラーで置き換える', async () => {
    const { user, server } = await setup({ tasks: [makeTask({ title: 'A' })] })
    server.reply('PATCH', /.*/, { status: 500 })
    await user.click(screen.getByRole('button', { name: '着手する' }))
    await screen.findByText('状態を変更できませんでした。時間をおいて再度お試しください。')

    server.reply('PATCH', /.*/, { status: 409 })
    await user.click(screen.getByRole('button', { name: '着手する' }))
    await screen.findByText('状態がほかで変更されています。最新の内容を表示しました。')
    expect(screen.getAllByRole('alert')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'メッセージを閉じる' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('G-2：状態の変更のあとに始めた再取得の結果を使っていたら、応答で置き換えない', async () => {
    const a = makeTask({ title: 'A' })
    const b = makeTask({ title: 'B' })
    const { user, server } = await setup({ tasks: [a, b] })

    const gate = server.hold('PATCH', `/api/tasks/${a.id}`)
    await user.click(within(taskItem('A')).getByRole('button', { name: '着手する' }))
    await gate.reached

    // Another task's 409 triggers a refetch, which finishes first.
    await server.patch(a.id, { title: 'A2' })
    server.reply('PATCH', `/api/tasks/${b.id}`, { status: 409 })
    await user.click(within(taskItem('B')).getByRole('button', { name: '着手する' }))
    await screen.findByText('A2')

    await act(async () => gate.release())
    await waitFor(() => expect(within(taskItem('A2')).getByRole('button', { name: '着手する' })).toBeEnabled())
    expect(within(taskItem('A2')).getByText('未着手')).toBeInTheDocument()
  })

  it('G-2：状態の変更より前に始めた再取得なら、応答で置き換える', async () => {
    const a = makeTask({ title: 'A' })
    const b = makeTask({ title: 'B' })
    const { user, server } = await setup({ tasks: [a, b] })

    server.reply('PATCH', `/api/tasks/${b.id}`, { status: 409 })
    const refetch = server.hold('GET', '/api/tasks')
    await user.click(within(taskItem('B')).getByRole('button', { name: '着手する' }))
    await refetch.reached

    await user.click(within(taskItem('A')).getByRole('button', { name: '着手する' }))
    await within(taskItem('A')).findByText('進行中')
    await act(async () => refetch.release())
    await waitFor(() => expect(server.gets()).toHaveLength(4))
    expect(within(taskItem('A')).getByText('進行中')).toBeInTheDocument()
  })
})
