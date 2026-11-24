import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { openEditDialog, renderApp, taskItem, visibleTitles } from './helpers/app'
import { dayOffset, makeTask } from './helpers/fixtures'
import { deferred, errorResponse, gated, networkError, startServer, type Responder } from './helpers/server'

function field(dialog: HTMLElement, label: string) {
  return within(dialog).getByLabelText(label)
}

describe('編集', () => {
  it('E-1：「編集」でダイアログを開き、初期値はそのタスクのいまの値', async () => {
    startServer()
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, '議事録をまとめる')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(field(dialog, 'タイトル')).toHaveValue('議事録をまとめる')
    expect(field(dialog, 'タイトル')).toHaveFocus()
    expect(field(dialog, '説明')).toHaveValue('先週の定例の議事録')
    expect(field(dialog, '期限')).toHaveValue(dayOffset(-3))
    expect(field(dialog, '担当者')).toHaveValue('m1')
    expect(within(dialog).getByRole('option', { name: '山田 太郎', selected: true })).toBeInTheDocument()
    expect(within(dialog).getAllByRole('button').map((b) => b.textContent)).toEqual(['保存', 'キャンセル'])
    expect(within(field(dialog, '担当者')).getAllByRole('option').map((o) => o.textContent)).toEqual([
      '担当なし',
      '山田 太郎',
      'no-name@example.com',
      '佐藤 花子',
    ])
  })

  it('E-1：期限と担当者がなければ、空と「担当なし」', async () => {
    startServer()
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, '備品を注文する')
    expect(field(dialog, '期限')).toHaveValue('')
    expect(field(dialog, '担当者')).toHaveValue('')
    expect(within(dialog).getByRole('option', { name: '担当なし', selected: true })).toBeInTheDocument()
  })

  it('E-2：担当者がメンバーにないなら、最後に「不明なメンバー」を足して選び、保存では元の値を送る', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, 'デザインの確認')
    const options = within(field(dialog, '担当者')).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual([
      '担当なし',
      '山田 太郎',
      'no-name@example.com',
      '佐藤 花子',
      '不明なメンバー',
    ])
    expect(within(dialog).getByRole('option', { name: '不明なメンバー', selected: true })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await screen.findByRole('status')
    expect(server.mutations()[0].body).toMatchObject({ assigneeId: 'm9' })
  })

  it('E-2：「不明なメンバー」からほかのメンバーに変えられる', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, 'デザインの確認')
    await user.selectOptions(field(dialog, '担当者'), '佐藤 花子')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await screen.findByRole('status')
    expect(server.mutations()[0].body).toMatchObject({ assigneeId: 'm3' })
    expect(within(taskItem('デザインの確認')).getByText('担当 佐藤 花子')).toBeInTheDocument()
  })

  it('E-4：何も変えなくても 4 つの項目を PATCH で送る', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, '議事録をまとめる')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await screen.findByRole('status')
    expect(server.mutations()).toEqual([
      {
        method: 'PATCH',
        path: '/api/tasks/1',
        body: { title: '議事録をまとめる', description: '先週の定例の議事録', dueDate: dayOffset(-3), assigneeId: 'm1' },
      },
    ])
  })

  it('E-4：期限も担当者もないタスクを何も変えずに保存すると、どちらも null で送る', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, '備品を注文する')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await screen.findByRole('status')
    expect(server.mutations()).toEqual([
      {
        method: 'PATCH',
        path: '/api/tasks/4',
        body: { title: '備品を注文する', description: '', dueDate: null, assigneeId: null },
      },
    ])
    expect(within(taskItem('備品を注文する')).getByText('担当なし')).toBeInTheDocument()
  })

  it('E-4, E-5：変えた値を送り、閉じて表示を変え、並び順を当て直し、成功のメッセージを出す', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, '議事録をまとめる')
    const title = field(dialog, 'タイトル')
    await user.clear(title)
    await user.type(title, '  議事録を共有する  ')
    await user.clear(field(dialog, '説明'))
    fireEvent.change(field(dialog, '期限'), { target: { value: '' } })
    await user.selectOptions(field(dialog, '担当者'), '担当なし')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    expect(await screen.findByRole('status')).toHaveTextContent(/^タスクを更新しました。$/)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(server.mutations()[0].body).toEqual({
      title: '議事録を共有する',
      description: '',
      dueDate: null,
      assigneeId: null,
    })
    expect(server.requests.filter((r) => r.method === 'GET')).toHaveLength(2)
    expect(visibleTitles()).toEqual([
      '古い資料を片付ける',
      '請求書を送る',
      'Release notes を書く',
      'デザインの確認',
      '来月の予定を立てる',
      '備品を注文する',
      '議事録を共有する',
    ])
    const item = taskItem('議事録を共有する')
    expect(within(item).getByText('期限なし')).toBeInTheDocument()
    expect(within(item).getByText('担当なし')).toBeInTheDocument()
    expect(within(item).queryByText('期限切れ')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '議事録を共有する のメニュー' })).toHaveFocus()
  })

  it('E-4：「タイトル」で Enter キーを押すと保存する', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, '請求書を送る')
    await user.type(field(dialog, 'タイトル'), '（至急）{Enter}')
    await screen.findByRole('status')
    expect(server.mutations()[0].body).toMatchObject({ title: '請求書を送る（至急）' })
  })

  it('E-3：V-1〜V-3 は追加と同じ', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, '請求書を送る')
    await user.clear(field(dialog, 'タイトル'))
    await user.click(field(dialog, '説明'))
    await user.paste('y'.repeat(501))
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(field(dialog, 'タイトル')).toHaveAccessibleDescription('タイトルを入力してください。')
    expect(field(dialog, '説明')).toHaveAccessibleDescription('説明は500文字以内で入力してください。')

    await user.click(field(dialog, 'タイトル'))
    await user.paste('z'.repeat(51))
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(field(dialog, 'タイトル')).toHaveAccessibleDescription('タイトルは50文字以内で入力してください。')
    expect(server.mutations()).toEqual([])
  })

  it('E-3：期限が開いたときの値と同じなら、今日より前でも通す', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, '議事録をまとめる')
    await user.type(field(dialog, 'タイトル'), '!')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await screen.findByRole('status')
    expect(server.mutations()[0].body).toMatchObject({ dueDate: dayOffset(-3) })
  })

  it('E-3：開いたときの値と違い、今日より前ならエラー。今日は通す', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, '議事録をまとめる')
    fireEvent.change(field(dialog, '期限'), { target: { value: dayOffset(-2) } })
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(field(dialog, '期限')).toHaveAccessibleDescription('期限は今日以降の日付を入力してください。')
    expect(server.mutations()).toEqual([])

    fireEvent.change(field(dialog, '期限'), { target: { value: dayOffset(0) } })
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await screen.findByRole('status')
    expect(server.mutations()[0].body).toMatchObject({ dueDate: dayOffset(0) })
  })

  it('E-3：期限のなかったタスクに過去の日付を入れるとエラー', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, '備品を注文する')
    fireEvent.change(field(dialog, '期限'), { target: { value: dayOffset(-1) } })
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(field(dialog, '期限')).toHaveAccessibleDescription('期限は今日以降の日付を入力してください。')
    expect(server.mutations()).toEqual([])
  })

  it('E-6：404 なら閉じてエラーを出し、再取得する', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, '議事録をまとめる')
    server.once('PATCH', '/api/tasks/1', async (passthrough) => {
      await fetch('/api/tasks/1', { method: 'DELETE' })
      return passthrough()
    })
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/^このタスクは既に削除されています。$/)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'メッセージを閉じる' })).toBeInTheDocument()
    await waitFor(() => expect(visibleTitles()).not.toContain('議事録をまとめる'))
    expect(server.requests.filter((r) => r.method === 'GET')).toHaveLength(4)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it.each<[string, Responder]>([
    ['500', () => errorResponse(500)],
    ['409', () => errorResponse(409)],
    ['通信の失敗', networkError],
  ])('P-2：%s なら、開いたままダイアログの中にエラーを出す', async (_, respond) => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, '議事録をまとめる')
    server.once('PATCH', '/api/tasks/1', respond)
    await user.type(field(dialog, 'タイトル'), '!')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /^保存に失敗しました。時間をおいて再度お試しください。$/,
    )
    expect(field(dialog, 'タイトル')).toHaveValue('議事録をまとめる!')
    expect(field(dialog, 'タイトル')).toBeEnabled()
    expect(server.requests.filter((r) => r.method === 'GET')).toHaveLength(2)
  })

  it('P-1：保存中は操作できず、Esc でも閉じない', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, '議事録をまとめる')
    const gate = deferred()
    server.once('PATCH', '/api/tasks/1', gated(gate))
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(within(dialog).getByRole('button', { name: '保存中...' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeDisabled()
    expect(field(dialog, 'タイトル')).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'タスクを編集' })).toBeInTheDocument()
    gate.resolve()
    await screen.findByRole('status')
  })

  it('C-1, C-3：キャンセルで閉じ、もう一度開くといまの値に戻っている', async () => {
    const server = startServer()
    const { user } = await renderApp()
    let dialog = await openEditDialog(user, '議事録をまとめる')
    await user.clear(field(dialog, 'タイトル'))
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '議事録をまとめる のメニュー' })).toHaveFocus()

    dialog = await openEditDialog(user, '議事録をまとめる')
    expect(field(dialog, 'タイトル')).toHaveValue('議事録をまとめる')
    expect(field(dialog, 'タイトル')).not.toHaveAttribute('aria-describedby')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(server.mutations()).toEqual([])
  })

  it('ほかのタスクに影響しない', async () => {
    startServer({
      tasks: [makeTask({ id: 'a', title: 'A' }), makeTask({ id: 'b', title: 'B', createdAt: '2025-01-01T00:00:00Z' })],
    })
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, 'B')
    await user.type(field(dialog, 'タイトル'), '2{Enter}')
    await screen.findByRole('status')
    expect(visibleTitles()).toEqual(['A', 'B2'])
  })
})
