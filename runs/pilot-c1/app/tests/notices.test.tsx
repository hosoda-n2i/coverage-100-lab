import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { chooseMenuItem, fillForm, getItem, openAddDialog, renderApp, TODAY } from './helpers'
import { jsonResponse } from './mockApi'

const advanceTimers = (ms: number) => {
  vi.advanceTimersByTime(ms)
}

/**
 * setTimeout も偽物にして、時間を進められるようにする。
 * Testing Library は `jest` があるときだけ偽のタイマーを進めて待つので、`jest` を `vi` につなぐ。
 */
async function renderWithFakeClock() {
  vi.useRealTimers()
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(TODAY)
  vi.stubGlobal('jest', { advanceTimersByTime: advanceTimers })
  return renderApp({ user: userEvent.setup({ advanceTimers }) })
}

async function addTask(user: ReturnType<typeof userEvent.setup>, title: string) {
  const dialog = await openAddDialog(user)
  await fillForm(user, dialog, { title })
  await user.click(within(dialog).getByRole('button', { name: '保存' }))
  await act(async () => {})
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

describe('お知らせ', () => {
  it('N-1: 成功のメッセージは役割 status で表示し、3 秒後に消す', async () => {
    const { user } = await renderWithFakeClock()
    await addTask(user, '電話する')

    expect(screen.getByRole('status')).toHaveTextContent(/^タスクを追加しました。$/)
    advance(2999)
    expect(screen.getByRole('status')).toBeInTheDocument()
    advance(1)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByText('タスクを追加しました。')).not.toBeInTheDocument()
  })

  it('N-1: 3 秒たつ前に次の成功のメッセージが出たら置き換え、そこから 3 秒後に消す', async () => {
    const { user } = await renderWithFakeClock()
    await addTask(user, '電話する')
    advance(2000)

    await chooseMenuItem(user, '電話する', '削除')
    await user.click(screen.getByRole('button', { name: '削除する' }))
    await act(async () => {})
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getByRole('status')).toHaveTextContent(/^タスクを削除しました。$/)

    advance(2000)
    expect(screen.getByRole('status')).toHaveTextContent('タスクを削除しました。')
    advance(1000)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('N-2: エラーのメッセージは「メッセージを閉じる」を押すまで表示する', async () => {
    const { api, user } = await renderWithFakeClock()
    api.once('PATCH', '/api/tasks/1', () => jsonResponse(500))
    await user.click(within(getItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))
    await act(async () => {})

    expect(screen.getByRole('alert')).toHaveTextContent(
      /^状態を変更できませんでした。時間をおいて再度お試しください。$/,
    )
    advance(60_000)
    expect(screen.getByRole('alert')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'メッセージを閉じる' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'メッセージを閉じる' })).not.toBeInTheDocument()
  })

  it('N-2: 新しいエラーのメッセージが出たら置き換える', async () => {
    const { api, user } = await renderApp()
    api.once('PATCH', '/api/tasks/1', () => jsonResponse(500))
    await user.click(within(getItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))
    await screen.findByText('状態を変更できませんでした。時間をおいて再度お試しください。')

    await api.serverRequest('DELETE', '/api/tasks/2')
    await user.click(within(getItem('請求書を送る')).getByRole('button', { name: '完了にする' }))
    await screen.findByText('このタスクは既に削除されています。')
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'メッセージを閉じる' })).toHaveLength(1)
  })

  it('N-3: 成功のメッセージとエラーのメッセージは同時に表示できる', async () => {
    const { api, user } = await renderApp()
    api.once('PATCH', '/api/tasks/1', () => jsonResponse(500))
    await user.click(within(getItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))
    await screen.findByRole('alert')

    await addTask(user, '電話する')
    expect(await screen.findByRole('status')).toHaveTextContent('タスクを追加しました。')
    expect(screen.getByRole('alert')).toHaveTextContent('状態を変更できませんでした。')
  })
})
