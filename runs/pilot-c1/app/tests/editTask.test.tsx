import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  chooseMenuItem,
  fillForm,
  getDialog,
  getField,
  getItem,
  getMenuButton,
  hasExactText,
  renderApp,
  shownTitles,
} from './helpers'
import { jsonResponse, networkError } from './mockApi'

async function openEditDialog(user: Parameters<typeof chooseMenuItem>[0], title: string) {
  await chooseMenuItem(user, title, '編集')
  return getDialog('タスクを編集')
}

function saveButton(dialog: HTMLElement) {
  return within(dialog).getByRole('button', { name: '保存' })
}

function errorOf(input: HTMLElement) {
  const id = input.getAttribute('aria-describedby')
  return id ? document.getElementById(id)?.textContent : undefined
}

describe('編集', () => {
  it('E-1: 「編集」を選ぶと、そのタスクのいまの値でダイアログを開く', async () => {
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, '議事録をまとめる')

    expect(getField(dialog, 'タイトル')).toHaveValue('議事録をまとめる')
    expect(getField(dialog, '説明')).toHaveValue('先週の定例の議事録')
    expect(getField(dialog, '期限')).toHaveValue('2026-11-21')
    expect(getField(dialog, '担当者')).toHaveDisplayValue('山田 太郎')
    expect(within(dialog).getByRole('button', { name: '保存' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeInTheDocument()
  })

  it('E-1: 期限と担当者がなければ、空と「担当なし」', async () => {
    const { user } = await renderApp()
    const dialog = await openEditDialog(user, '備品を注文する')
    expect(getField(dialog, '期限')).toHaveValue('')
    expect(getField(dialog, '担当者')).toHaveDisplayValue('担当なし')
    const options = within(getField(dialog, '担当者')).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['担当なし', '山田 太郎', 'no-name@example.com', '佐藤 花子'])
  })

  it('E-2: 担当者がメンバーにないなら、最後に「不明なメンバー」を足して選び、保存すると元の値を送る', async () => {
    const { api, user } = await renderApp()
    const dialog = await openEditDialog(user, 'デザインの確認')
    const assignee = getField(dialog, '担当者')
    const options = within(assignee).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual([
      '担当なし',
      '山田 太郎',
      'no-name@example.com',
      '佐藤 花子',
      '不明なメンバー',
    ])
    expect(assignee).toHaveDisplayValue('不明なメンバー')

    await user.click(saveButton(dialog))
    await waitFor(() => expect(api.requestsOf('PATCH')).toHaveLength(1))
    expect(api.requestsOf('PATCH')[0].body).toMatchObject({ assigneeId: 'm9' })
  })

  it('E-2: 「不明なメンバー」からほかのメンバーに変えられる', async () => {
    const { api, user } = await renderApp()
    const dialog = await openEditDialog(user, 'デザインの確認')
    await fillForm(user, dialog, { assignee: '佐藤 花子' })
    await user.click(saveButton(dialog))
    await waitFor(() => expect(api.requestsOf('PATCH')).toHaveLength(1))
    expect(api.requestsOf('PATCH')[0].body).toMatchObject({ assigneeId: 'm3' })
    await waitFor(() => expect(hasExactText(getItem('デザインの確認'), '担当 佐藤 花子')).toBe(true))
  })

  it('E-3: 期限が開いたときと同じなら、今日より前でも通す', async () => {
    const { api, user } = await renderApp()
    const dialog = await openEditDialog(user, '議事録をまとめる')
    await user.click(saveButton(dialog))
    await waitFor(() => expect(api.requestsOf('PATCH')).toHaveLength(1))
  })

  it('E-3: 期限を今日より前のほかの日付に変えたらエラー', async () => {
    const { api, user } = await renderApp()
    const dialog = await openEditDialog(user, '議事録をまとめる')
    await fillForm(user, dialog, { dueDate: '2026-11-20' })
    await user.click(saveButton(dialog))
    expect(errorOf(getField(dialog, '期限'))).toBe('期限は今日以降の日付を入力してください。')
    expect(api.requestsOf('PATCH')).toHaveLength(0)
  })

  it('E-3: タイトルと説明の検査は追加と同じ', async () => {
    const { api, user } = await renderApp()
    const dialog = await openEditDialog(user, '議事録をまとめる')
    await fillForm(user, dialog, { title: '  ', description: 'x'.repeat(501) })
    await user.click(saveButton(dialog))
    expect(errorOf(getField(dialog, 'タイトル'))).toBe('タイトルを入力してください。')
    expect(errorOf(getField(dialog, '説明'))).toBe('説明は500文字以内で入力してください。')
    expect(api.requestsOf('PATCH')).toHaveLength(0)
  })

  it('E-4: 何も変えていなくても、4 つの項目を PATCH で送る', async () => {
    const { api, user } = await renderApp()
    const dialog = await openEditDialog(user, '備品を注文する')
    await user.click(saveButton(dialog))
    await waitFor(() => expect(api.requestsOf('PATCH')).toHaveLength(1))
    expect(api.requestsOf('PATCH')[0]).toEqual({
      method: 'PATCH',
      path: '/api/tasks/4',
      body: { title: '備品を注文する', description: '', dueDate: null, assigneeId: null },
    })
  })

  it('E-4: タイトルの入力欄で Enter キーを押すと保存する。値の作り方は追加と同じ', async () => {
    const { api, user } = await renderApp()
    const dialog = await openEditDialog(user, '請求書を送る')
    await fillForm(user, dialog, { title: '  請求書を再送する ', dueDate: '', assignee: '担当なし' })
    await user.type(getField(dialog, 'タイトル'), '{Enter}')
    await waitFor(() => expect(api.requestsOf('PATCH')).toHaveLength(1))
    expect(api.requestsOf('PATCH')[0].body).toEqual({
      title: '請求書を再送する',
      description: '',
      dueDate: null,
      assigneeId: null,
    })
  })

  it('E-5: 成功したら、閉じて表示を変え、並び順を当て直し、メッセージを表示する。GET は呼ばない', async () => {
    const { api, user } = await renderApp()
    const dialog = await openEditDialog(user, '来月の予定を立てる')
    await fillForm(user, dialog, { title: '来月の予定を決める', dueDate: '2026-11-24', assignee: '佐藤 花子' })
    await user.click(saveButton(dialog))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('status')).toHaveTextContent(/^タスクを更新しました。$/)
    expect(shownTitles()).toEqual([
      '議事録をまとめる',
      '古い資料を片付ける',
      // 期限が同じ「請求書を送る」より作成が新しい
      '来月の予定を決める',
      '請求書を送る',
      'Release notes を書く',
      'デザインの確認',
      '備品を注文する',
    ])
    const item = getItem('来月の予定を決める')
    expect(hasExactText(item, '期限 2026/11/24')).toBe(true)
    expect(hasExactText(item, '今日まで')).toBe(true)
    expect(hasExactText(item, '担当 佐藤 花子')).toBe(true)
    expect(api.requestsOf('GET', '/api/tasks')).toHaveLength(1)
    expect(getMenuButton('来月の予定を決める')).toHaveFocus()
  })

  it('E-5 / F-6: 成功したら絞り込みを当て直す', async () => {
    const { user } = await renderApp()
    await user.type(screen.getByLabelText('キーワード'), '議事録')
    const dialog = await openEditDialog(user, '議事録をまとめる')
    await fillForm(user, dialog, { title: '会議メモをまとめる' })
    await user.click(saveButton(dialog))

    expect(await screen.findByText('条件に合うタスクはありません。')).toBeInTheDocument()
    expect(screen.getByLabelText('キーワード')).toHaveValue('議事録')
  })

  it('E-6: 404 なら、閉じてエラーのメッセージを表示し、再取得する', async () => {
    const { api, user } = await renderApp()
    const dialog = await openEditDialog(user, '議事録をまとめる')
    await api.serverRequest('DELETE', '/api/tasks/1')
    await user.click(saveButton(dialog))

    expect(await screen.findByRole('alert')).toHaveTextContent(/^このタスクは既に削除されています。$/)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(shownTitles()).not.toContain('議事録をまとめる'))
    expect(api.requestsOf('GET', '/api/tasks')).toHaveLength(2)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it.each([
    ['500', () => jsonResponse(500)],
    ['409', () => jsonResponse(409)],
    ['通信の失敗', networkError],
  ] as const)('P-2: %s なら、ダイアログを開いたまま、エラーを表示する', async (_, responder) => {
    const { api, user } = await renderApp()
    api.once('PATCH', '/api/tasks/1', responder)
    const dialog = await openEditDialog(user, '議事録をまとめる')
    await fillForm(user, dialog, { title: '会議メモ' })
    await user.click(saveButton(dialog))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /^保存に失敗しました。時間をおいて再度お試しください。$/,
    )
    expect(getField(dialog, 'タイトル')).toHaveValue('会議メモ')
    expect(getField(dialog, 'タイトル')).toBeEnabled()
    expect(shownTitles()).toContain('議事録をまとめる')
    expect(api.requestsOf('GET', '/api/tasks')).toHaveLength(1)
  })

  it('P-1: 応答が返るまで操作できず、Esc でも閉じない', async () => {
    const { api, user } = await renderApp()
    const response = api.hold('PATCH', '/api/tasks/1')
    const dialog = await openEditDialog(user, '議事録をまとめる')
    await user.click(saveButton(dialog))

    expect(within(dialog).getByRole('button', { name: '保存中...' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeDisabled()
    expect(getField(dialog, 'タイトル')).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(getDialog('タスクを編集')).toBeInTheDocument()

    response.pass()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('C-1 / C-3: キャンセルで閉じ、もう一度開くといまの値に戻っている', async () => {
    const { api, user } = await renderApp()
    let dialog = await openEditDialog(user, '議事録をまとめる')
    await fillForm(user, dialog, { title: '' })
    await user.click(saveButton(dialog))
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getMenuButton('議事録をまとめる')).toHaveFocus()

    dialog = await openEditDialog(user, '議事録をまとめる')
    expect(getField(dialog, 'タイトル')).toHaveValue('議事録をまとめる')
    expect(getField(dialog, 'タイトル')).not.toHaveAttribute('aria-describedby')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.requestsOf('PATCH')).toHaveLength(0)
  })

  it('C-4: 編集のダイアログが開いている間、外の「タスクを追加」やメッセージを閉じるボタンは操作できない', async () => {
    const { api, user } = await renderApp()
    api.once('PATCH', '/api/tasks/2', () => jsonResponse(500))
    await user.click(within(getItem('請求書を送る')).getByRole('button', { name: '完了にする' }))
    await screen.findByRole('alert')

    const dialog = await openEditDialog(user, '議事録をまとめる')
    await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
    await user.click(screen.getByRole('button', { name: 'メッセージを閉じる' }))

    expect(screen.queryByRole('dialog', { name: 'タスクを追加' })).not.toBeInTheDocument()
    expect(getDialog('タスクを編集')).toBe(dialog)
    expect(screen.getByRole('alert')).toHaveTextContent('状態を変更できませんでした。')
  })
})
