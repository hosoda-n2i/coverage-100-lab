import { act, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { openAddDialog, openEditDialog, renderApp, taskItem } from './helpers/app'
import { errorResponse, startServer } from './helpers/server'
import { useFakeTimers } from './helpers/timers'

async function addTask(user: Awaited<ReturnType<typeof renderApp>>['user'], title: string) {
  const dialog = await openAddDialog(user)
  await user.type(within(dialog).getByLabelText('タイトル'), `${title}{Enter}`)
}

describe('お知らせ', () => {
  it('N-1：成功のメッセージは 3 秒後に消す', async () => {
    useFakeTimers()
    startServer()
    const { user } = await renderApp({ advanceTimers: vi.advanceTimersByTime })
    await addTask(user, '新規')
    expect(await screen.findByRole('status')).toHaveTextContent('タスクを追加しました。')

    act(() => vi.advanceTimersByTime(2900))
    expect(screen.getByRole('status')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(100))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByText('タスクを追加しました。')).not.toBeInTheDocument()
  })

  it('N-1：3 秒たつ前に次の成功のメッセージが出たら置き換え、そこから 3 秒後に消す', async () => {
    useFakeTimers()
    startServer()
    const { user } = await renderApp({ advanceTimers: vi.advanceTimersByTime })
    await addTask(user, '一つめ')
    await screen.findByText('タスクを追加しました。')
    act(() => vi.advanceTimersByTime(2000))

    const dialog = await openEditDialog(user, '一つめ')
    await user.type(within(dialog).getByLabelText('タイトル'), '!{Enter}')
    expect(await screen.findByRole('status')).toHaveTextContent(/^タスクを更新しました。$/)
    expect(screen.getAllByRole('status')).toHaveLength(1)

    act(() => vi.advanceTimersByTime(2900))
    expect(screen.getByRole('status')).toHaveTextContent('タスクを更新しました。')
    act(() => vi.advanceTimersByTime(100))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('N-1：同じ文言のメッセージが続いたときも、あとのものから 3 秒数える', async () => {
    useFakeTimers()
    startServer()
    const { user } = await renderApp({ advanceTimers: vi.advanceTimersByTime })
    await addTask(user, '一つめ')
    await screen.findByText('タスクを追加しました。')
    act(() => vi.advanceTimersByTime(2000))
    await addTask(user, '二つめ')
    await screen.findByText('二つめ')

    act(() => vi.advanceTimersByTime(2900))
    expect(screen.getByRole('status')).toHaveTextContent('タスクを追加しました。')
    act(() => vi.advanceTimersByTime(100))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('N-2：エラーのメッセージは「メッセージを閉じる」を押すまで表示する', async () => {
    useFakeTimers()
    const server = startServer()
    const { user } = await renderApp({ advanceTimers: vi.advanceTimersByTime })
    server.once('PATCH', '/api/tasks/1', () => errorResponse(500))
    await user.click(within(taskItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))
    await screen.findByRole('alert')

    act(() => vi.advanceTimersByTime(60_000))
    expect(screen.getByRole('alert')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'メッセージを閉じる' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'メッセージを閉じる' })).not.toBeInTheDocument()
  })

  it('N-2：新しいエラーのメッセージが出たら置き換える', async () => {
    const server = startServer()
    const { user } = await renderApp()
    server.once('PATCH', '/api/tasks/1', () => errorResponse(500))
    await user.click(within(taskItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('状態を変更できませんでした。')

    server.once('PATCH', '/api/tasks/3', () => errorResponse(409))
    await user.click(within(taskItem('デザインの確認')).getByRole('button', { name: '着手する' }))
    expect(await screen.findByText('状態がほかで変更されています。最新の内容を表示しました。')).toBeInTheDocument()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'メッセージを閉じる' })).toHaveLength(1)
  })

  it('N-3：成功のメッセージとエラーのメッセージは同時に表示することがある', async () => {
    const server = startServer()
    const { user } = await renderApp()
    server.once('PATCH', '/api/tasks/1', () => errorResponse(500))
    await user.click(within(taskItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))
    await screen.findByRole('alert')

    await addTask(user, '新規')
    expect(await screen.findByRole('status')).toHaveTextContent('タスクを追加しました。')
    expect(screen.getByRole('alert')).toHaveTextContent('状態を変更できませんでした。')

    await user.click(screen.getByRole('button', { name: 'メッセージを閉じる' }))
    expect(screen.getByRole('status')).toBeInTheDocument()
  })
})
