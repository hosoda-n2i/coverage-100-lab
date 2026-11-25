import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { task } from './helpers/data'
import { item, menuButton, renderApp, titles } from './helpers/render'
import { errorResponse, json } from './helpers/server'

const button = (title: string, name: string) => within(item(title)).getByRole('button', { name })

describe('状態の変更', () => {
  it('S-2：status だけを送り、状態の表示名とボタンを変え、絞り込みを当て直す', async () => {
    const { user, server } = await renderApp({
      url: '/?status=doing',
      tasks: [task({ id: '1', title: 'A', status: 'doing' }), task({ id: '2', title: 'B', status: 'doing' })],
    })
    await user.click(button('A', '未着手に戻す'))
    await waitFor(() => expect(titles()).toEqual(['B']))
    expect(server.requests.at(-1)).toEqual({ method: 'PATCH', path: '/api/tasks/1', body: { status: 'todo' } })
    await user.selectOptions(screen.getByRole('combobox', { name: '状態' }), 'すべて')
    expect(within(item('A')).getByText('未着手')).toBeInTheDocument()
    await user.click(button('A', '着手する'))
    await waitFor(() => expect(within(item('A')).getByText('進行中')).toBeInTheDocument())
    await user.click(button('A', '完了にする'))
    await waitFor(() => expect(within(item('A')).getByText('完了')).toBeInTheDocument())
    await user.click(button('A', '進行中に戻す'))
    await waitFor(() => expect(button('A', '完了にする')).toBeInTheDocument())
    expect(server.count('GET', '/api/tasks')).toBe(1)
    expect(server.count('PATCH')).toBe(4)
  })

  it('S-2：応答で返ったタスクで置き換え、並び順を当て直す', async () => {
    const a = task({ id: '1', title: 'A' })
    const { user, server } = await renderApp({ url: '/?sort=title', tasks: [a, task({ id: '2', title: 'B' })] })
    // ほかでタイトルが変えられていれば、応答には変えたあとのタイトルが入る
    server.reply('PATCH', '/api/tasks/1', json(200, { ...a, status: 'doing', title: 'C' }))
    await user.click(button('A', '着手する'))
    await waitFor(() => expect(titles()).toEqual(['B', 'C']))
    expect(within(item('C')).getByText('進行中')).toBeInTheDocument()
  })

  it('S-3：応答が返るまで、そのタスクのボタンとメニューを押せない。ほかは押せる', async () => {
    const { user, server } = await renderApp({
      tasks: [task({ id: '1', title: 'A' }), task({ id: '2', title: 'B' })],
    })
    const held = server.hold('PATCH', '/api/tasks/1')
    await user.click(button('A', '着手する'))
    expect(button('A', '着手する')).toBeDisabled()
    expect(menuButton('A')).toBeDisabled()
    expect(button('B', '着手する')).toBeEnabled()
    expect(menuButton('B')).toBeEnabled()
    held.release()
    await waitFor(() => expect(button('A', '完了にする')).toBeEnabled())
    expect(menuButton('A')).toBeEnabled()
  })

  it.each([
    ['500', errorResponse(500)],
    ['400', errorResponse(400)],
    ['通信の失敗', 'network' as const],
  ])('S-4：%s なら、エラーを表示し、表示を変えず、また押せる', async (_, reply) => {
    const { user, server } = await renderApp({ tasks: [task({ id: '1', title: 'A' })] })
    server.reply('PATCH', '/api/tasks/1', reply)
    await user.click(button('A', '着手する'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '状態を変更できませんでした。時間をおいて再度お試しください。',
    )
    expect(button('A', '着手する')).toBeEnabled()
    expect(within(item('A')).getByText('未着手')).toBeInTheDocument()
    expect(server.count('GET', '/api/tasks')).toBe(1)
  })

  it('S-5：409 なら、エラーを表示して再取得する', async () => {
    const { user, server } = await renderApp({ tasks: [task({ id: '1', title: 'A' })] })
    server.reply('PATCH', '/api/tasks/1', errorResponse(409))
    server.reply('GET', '/api/tasks', json(200, [task({ id: '1', title: 'A', status: 'done' })]))
    await user.click(button('A', '着手する'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '状態がほかで変更されています。最新の内容を表示しました。',
    )
    await waitFor(() => expect(button('A', '進行中に戻す')).toBeEnabled())
    expect(server.count('GET', '/api/tasks')).toBe(2)
  })

  it('S-6：404 なら、エラーを表示して再取得する', async () => {
    const { user, server } = await renderApp({ tasks: [task({ id: '1', title: 'A' })] })
    server.reply('PATCH', '/api/tasks/1', errorResponse(404))
    server.reply('GET', '/api/tasks', json(200, []))
    await user.click(button('A', '着手する'))
    expect(await screen.findByRole('alert')).toHaveTextContent('このタスクは既に削除されています。')
    expect(await screen.findByText('タスクはまだありません。')).toBeInTheDocument()
  })

  it('G-2：始めたあとに始めた再取得を使っていたら、成功の応答で置き換えない', async () => {
    const { user, server } = await renderApp({
      tasks: [task({ id: '1', title: 'A' }), task({ id: '2', title: 'B' })],
    })
    const held = server.hold('PATCH', '/api/tasks/1')
    await user.click(button('A', '着手する'))
    await held.arrived
    server.reply('PATCH', '/api/tasks/2', errorResponse(404))
    server.reply('GET', '/api/tasks', json(200, [task({ id: '1', title: 'A', status: 'done' })]))
    await user.click(button('B', '着手する'))
    await waitFor(() => expect(titles()).toEqual(['A']))
    held.release()
    await waitFor(() => expect(menuButton('A')).toBeEnabled())
    expect(within(item('A')).getByText('完了')).toBeInTheDocument()
  })

  it('G-2：再取得が始める前のものなら、成功の応答で置き換える', async () => {
    const { user, server } = await renderApp({
      tasks: [task({ id: '1', title: 'A' }), task({ id: '2', title: 'B' })],
    })
    server.reply('PATCH', '/api/tasks/2', errorResponse(409))
    const refetch = server.hold('GET', '/api/tasks')
    await user.click(button('B', '着手する'))
    await refetch.arrived
    const held = server.hold('PATCH', '/api/tasks/1')
    await user.click(button('A', '着手する'))
    await held.arrived
    refetch.release()
    await waitFor(() => expect(server.count('GET', '/api/members')).toBe(2))
    held.release()
    await waitFor(() => expect(within(item('A')).getByText('進行中')).toBeInTheDocument())
  })
})
