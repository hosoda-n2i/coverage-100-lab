import { act, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { task } from './helpers/data'
import { item, renderApp } from './helpers/render'
import { errorResponse } from './helpers/server'

async function addTask(user: Awaited<ReturnType<typeof renderApp>>['user'], title: string) {
  await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
  await user.type(screen.getByLabelText('タイトル'), `${title}{Enter}`)
  await screen.findByText(title, { selector: '.task-title' })
}

describe('お知らせ', () => {
  it('N-1：成功のメッセージは 3 秒後に消す。次のメッセージが出たら、そこから数え直す', async () => {
    const { user } = await renderApp()
    await addTask(user, 'a')
    expect(screen.getByRole('status')).toHaveTextContent('タスクを追加しました。')
    act(() => vi.advanceTimersByTime(2000))
    await addTask(user, 'b')
    act(() => vi.advanceTimersByTime(2000))
    expect(screen.getByRole('status')).toHaveTextContent('タスクを追加しました。')
    act(() => vi.advanceTimersByTime(1100))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('N-1、U-5：削除のメッセージをほかの成功のメッセージに置き換えたら、3 秒後に消す', async () => {
    const { user } = await renderApp({ tasks: [task({ title: 'x' })] })
    await user.click(screen.getByRole('button', { name: 'x のメニュー' }))
    await user.click(screen.getByRole('menuitem', { name: '削除' }))
    await user.click(screen.getByRole('button', { name: '削除する' }))
    await screen.findByRole('button', { name: '元に戻す' })
    await addTask(user, 'a')
    expect(screen.queryByRole('button', { name: '元に戻す' })).not.toBeInTheDocument()
    act(() => vi.advanceTimersByTime(3100))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('N-2、N-3：エラーは閉じるまで表示し、新しいエラーで置き換え、成功と同時に出せる', async () => {
    const { user, server } = await renderApp({ tasks: [task({ id: '1', title: 'A' })] })
    server.reply('PATCH', '/api/tasks/1', errorResponse(500))
    await user.click(within(item('A')).getByRole('button', { name: '着手する' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('状態を変更できませんでした。時間をおいて再度お試しください。')
    act(() => vi.advanceTimersByTime(60000))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    server.reply('PATCH', '/api/tasks/1', errorResponse(409))
    await user.click(within(item('A')).getByRole('button', { name: '着手する' }))
    await screen.findByText('状態がほかで変更されています。最新の内容を表示しました。')
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    await addTask(user, 'b')
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await user.click(within(screen.getByRole('alert')).getByRole('button', { name: 'メッセージを閉じる' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toBeInTheDocument()
  })
})
