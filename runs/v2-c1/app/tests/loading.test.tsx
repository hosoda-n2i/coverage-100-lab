import { act, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { listedTitles, makeTask, setup } from './helpers'

describe('読み込み', () => {
  it('L-1：タスクとメンバーの取得が両方終わるまで、見出しと「読み込み中...」だけを表示する', async () => {
    let members!: { release: () => void }
    await setup({
      skipLoad: true,
      tasks: [makeTask({ title: 'A' })],
      prepare: (server) => (members = server.hold('GET', '/api/members')),
    })
    expect(screen.getByText('読み込み中...')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'タスク管理' })).toBeInTheDocument()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByText('A')).not.toBeInTheDocument()

    await act(async () => members.release())
    expect(await screen.findByText('A')).toBeInTheDocument()
    expect(screen.queryByText('読み込み中...')).not.toBeInTheDocument()
  })

  it.each([
    ['tasks', { status: 500 }],
    ['tasks', 'network-error'],
    ['members', { status: 404 }],
    ['members', 'network-error'],
  ] as const)('L-2：%s の取得が失敗したら（%j）、見出しとエラーと「再読み込み」だけを表示する', async (which, reply) => {
    await setup({ skipLoad: true, prepare: (server) => server.reply('GET', `/api/${which}`, reply) })
    expect(await screen.findByRole('alert')).toHaveTextContent(/^タスクを取得できませんでした。$/)
    expect(screen.getByRole('heading', { level: 1, name: 'タスク管理' })).toBeInTheDocument()
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['再読み込み'])
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByText('読み込み中...')).not.toBeInTheDocument()
  })

  it('L-2、L-3：失敗したら「再読み込み」で取り直す。絞り込みと並び順は保つ', async () => {
    const tasks = [makeTask({ title: 'b' }), makeTask({ title: 'a' }), makeTask({ title: 'c', status: 'done' })]
    const { user, server } = await setup({ tasks, url: '/?sort=title&status=todo' })
    expect(listedTitles()).toEqual(['a', 'b'])

    // A failed refetch (S-5) leads to the L-2 screen.
    server.reply('PATCH', /.*/, { status: 409 })
    server.reply('GET', '/api/tasks', { status: 500 })
    await user.click(screen.getAllByRole('button', { name: '着手する' })[0])

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('タスクを取得できませんでした。')
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['再読み込み'])
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()

    const gate = server.hold('GET', '/api/tasks')
    await user.click(screen.getByRole('button', { name: '再読み込み' }))
    expect(screen.getByText('読み込み中...')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await act(async () => gate.release())

    await screen.findByRole('list', { name: 'タスク一覧' })
    expect(listedTitles()).toEqual(['a', 'b'])
    expect(screen.getByLabelText('並び順')).toHaveDisplayValue('タイトル順')
    expect(screen.getByLabelText('状態')).toHaveDisplayValue('未着手')
  })

  it('L-4：タスクが 0 件なら「タスクはまだありません。」', async () => {
    await setup({ tasks: [] })
    expect(screen.getByText('タスクはまだありません。')).toBeInTheDocument()
    expect(screen.getByText('0 件')).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('表示中をすべて選択')).not.toBeInTheDocument()
  })
})

describe('再取得と古い応答', () => {
  it('R-1：再取得の間はいまの一覧を表示したまま', async () => {
    const { user, server } = await setup({ tasks: [makeTask({ title: 'A' })] })
    server.reply('PATCH', /.*/, { status: 409 })
    const gate = server.hold('GET', '/api/tasks')
    await user.click(screen.getByRole('button', { name: '着手する' }))
    await gate.reached
    expect(screen.getByRole('list', { name: 'タスク一覧' })).toBeInTheDocument()
    expect(screen.queryByText('読み込み中...')).not.toBeInTheDocument()
    await act(async () => gate.release())
  })

  it('R-2：再取得が失敗したら、エラーのメッセージを消して L-2 の表示にする', async () => {
    const { user, server } = await setup({ tasks: [makeTask({ title: 'A' })] })
    server.reply('PATCH', /.*/, { status: 409 })
    server.reply('GET', '/api/members', 'network-error')
    await user.click(screen.getByRole('button', { name: '着手する' }))
    await screen.findByText('タスクを取得できませんでした。')
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.queryByText('状態がほかで変更されています。最新の内容を表示しました。')).not.toBeInTheDocument()
  })

  it('G-1：重なった再取得は最後に始めたものだけを使う', async () => {
    const tasks = [makeTask({ title: 'A' }), makeTask({ title: 'B' })]
    const { user, server } = await setup({ tasks })
    // First refetch: held, and will fail.
    server.reply('PATCH', /.*/, { status: 409 })
    const first = server.hold('GET', '/api/tasks', { status: 500 })
    await user.click(screen.getAllByRole('button', { name: '着手する' })[0])
    await first.reached

    // Second refetch: returns the renamed task.
    await server.patch(tasks[1].id, { title: 'B2' })
    server.reply('PATCH', /.*/, { status: 409 })
    await user.click(screen.getAllByRole('button', { name: '着手する' })[1])
    await screen.findByText('B2')

    await act(async () => first.release())
    await waitFor(() => expect(server.gets()).toHaveLength(6))
    expect(screen.getByText('B2')).toBeInTheDocument()
    expect(screen.queryByText('タスクを取得できませんでした。')).not.toBeInTheDocument()
  })
})
