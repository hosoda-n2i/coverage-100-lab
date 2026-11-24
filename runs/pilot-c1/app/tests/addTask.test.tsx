import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  fillForm,
  getField,
  getItem,
  getMenuButton,
  hasExactText,
  openAddDialog,
  renderApp,
  replaceText,
  shownTitles,
} from './helpers'
import { jsonResponse, networkError } from './mockApi'

const SAVE_FAILED = '保存に失敗しました。時間をおいて再度お試しください。'

function saveButton(dialog: HTMLElement) {
  return within(dialog).getByRole('button', { name: '保存' })
}

function errorOf(input: HTMLElement) {
  const id = input.getAttribute('aria-describedby')
  return id ? document.getElementById(id)?.textContent : undefined
}

describe('追加', () => {
  it('A-1 / A-2: ダイアログを開き、入力欄とボタンを初期値で表示する', async () => {
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)

    const title = getField(dialog, 'タイトル')
    const description = getField(dialog, '説明')
    const dueDate = getField(dialog, '期限')
    const assignee = getField(dialog, '担当者')
    expect(title.tagName).toBe('INPUT')
    expect(title).toHaveAttribute('type', 'text')
    expect(description.tagName).toBe('TEXTAREA')
    expect(dueDate).toHaveAttribute('type', 'date')
    expect(assignee.tagName).toBe('SELECT')

    expect(title).toHaveValue('')
    expect(description).toHaveValue('')
    expect(dueDate).toHaveValue('')
    expect(assignee).toHaveDisplayValue('担当なし')

    expect(within(dialog).getByRole('button', { name: '保存' })).toBeEnabled()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeEnabled()
    expect(title).toHaveFocus()
  })

  it('A-3: 担当者の選択肢は「担当なし」と API の順のメンバー。名前がなければメールアドレス', async () => {
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    const options = within(getField(dialog, '担当者')).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['担当なし', '山田 太郎', 'no-name@example.com', '佐藤 花子'])
  })

  it('A-4 / A-5: 保存すると POST を送り、ダイアログを閉じて、並び順に従って一覧に表示する', async () => {
    const { api, user } = await renderApp()
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, {
      title: '  見積もりを作る  ',
      description: '  先方に送る  ',
      dueDate: '2026-11-25',
      assignee: 'no-name@example.com',
    })
    await user.click(saveButton(dialog))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(api.requestsOf('POST')).toEqual([
      {
        method: 'POST',
        path: '/api/tasks',
        body: { title: '見積もりを作る', description: '  先方に送る  ', dueDate: '2026-11-25', assigneeId: 'm2' },
      },
    ])
    expect(screen.getByRole('status')).toHaveTextContent(/^タスクを追加しました。$/)
    expect(shownTitles()).toEqual([
      '議事録をまとめる',
      '古い資料を片付ける',
      '請求書を送る',
      '見積もりを作る',
      'Release notes を書く',
      'デザインの確認',
      '来月の予定を立てる',
      '備品を注文する',
    ])
    const item = getItem('見積もりを作る')
    expect(hasExactText(item, '未着手')).toBe(true)
    expect(hasExactText(item, '期限 2026/11/25')).toBe(true)
    expect(hasExactText(item, '担当 no-name@example.com')).toBe(true)
    expect(screen.getByText(/^8 件$/)).toBeInTheDocument()
    expect(api.requestsOf('GET', '/api/tasks')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toHaveFocus()
  })

  it('A-4: 未入力の期限と「担当なし」は null で送る', async () => {
    const { api, user } = await renderApp()
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: '電話する' })
    await user.click(saveButton(dialog))
    await waitFor(() => expect(api.requestsOf('POST')).toHaveLength(1))
    expect(api.requestsOf('POST')[0].body).toEqual({
      title: '電話する',
      description: '',
      dueDate: null,
      assigneeId: null,
    })
  })

  it('A-4: タイトルの入力欄で Enter キーを押すと保存する', async () => {
    const { api, user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.type(getField(dialog, 'タイトル'), '電話する{Enter}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(api.requestsOf('POST')).toHaveLength(1)
  })

  it('A-4: タイトルの入力欄で Enter キーを押したときも入力を検査する', async () => {
    const { api, user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.type(getField(dialog, 'タイトル'), '   {Enter}')
    expect(errorOf(getField(dialog, 'タイトル'))).toBe('タイトルを入力してください。')
    expect(api.requestsOf('POST')).toHaveLength(0)
  })

  it('F-6: 追加のあとも絞り込みの指定を保ち、合わないタスクは表示しない', async () => {
    const { user } = await renderApp()
    await user.selectOptions(screen.getByLabelText('状態'), '完了')
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: '電話する' })
    await user.click(saveButton(dialog))
    await screen.findByRole('status')
    expect(screen.getByLabelText('状態')).toHaveDisplayValue('完了')
    expect(shownTitles()).toEqual(['古い資料を片付ける', '備品を注文する'])
  })

  it('タスクが 0 件のときに追加すると、一覧を表示する', async () => {
    const { user } = await renderApp({ tasks: [] })
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: '最初のタスク' })
    await user.click(saveButton(dialog))
    await screen.findByRole('status')
    expect(shownTitles()).toEqual(['最初のタスク'])
    expect(screen.queryByText('タスクはまだありません。')).not.toBeInTheDocument()
  })
})

describe('入力の検査', () => {
  it.each(['', '   '])('V-1: タイトルが「%s」ならエラーを表示し、API を呼ばない', async (title) => {
    const { api, user } = await renderApp()
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title })
    await user.click(saveButton(dialog))

    const input = getField(dialog, 'タイトル')
    expect(errorOf(input)).toBe('タイトルを入力してください。')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(within(dialog).getByText('タイトルを入力してください。')).toBeInTheDocument()
    expect(api.requestsOf('POST')).toHaveLength(0)
    expect(dialog).toBeInTheDocument()
  })

  it('V-2: 前後の空白を除いたタイトルが 51 文字以上ならエラー', async () => {
    const { api, user } = await renderApp()
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: 'あ'.repeat(51) })
    await user.click(saveButton(dialog))
    expect(errorOf(getField(dialog, 'タイトル'))).toBe('タイトルは50文字以内で入力してください。')
    expect(api.requestsOf('POST')).toHaveLength(0)
  })

  it('V-2: 50 文字は通す（前後の空白は数えない）', async () => {
    const { api, user } = await renderApp()
    const dialog = await openAddDialog(user)
    const title = 'a'.repeat(50)
    await fillForm(user, dialog, { title: `  ${title}  ` })
    await user.click(saveButton(dialog))
    await waitFor(() => expect(api.requestsOf('POST')).toHaveLength(1))
    expect(api.requestsOf('POST')[0].body).toMatchObject({ title })
  })

  it('V-3: 説明が 501 文字以上ならエラー', async () => {
    const { api, user } = await renderApp()
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: '電話する', description: 'x'.repeat(501) })
    await user.click(saveButton(dialog))
    expect(errorOf(getField(dialog, '説明'))).toBe('説明は500文字以内で入力してください。')
    expect(errorOf(getField(dialog, 'タイトル'))).toBeUndefined()
    expect(api.requestsOf('POST')).toHaveLength(0)
  })

  it('V-3: 500 文字は通す', async () => {
    const { api, user } = await renderApp()
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: '電話する', description: 'x'.repeat(500) })
    await user.click(saveButton(dialog))
    await waitFor(() => expect(api.requestsOf('POST')).toHaveLength(1))
  })

  it('V-4: 期限が今日より前ならエラー', async () => {
    const { api, user } = await renderApp()
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: '電話する', dueDate: '2026-11-23' })
    await user.click(saveButton(dialog))
    expect(errorOf(getField(dialog, '期限'))).toBe('期限は今日以降の日付を入力してください。')
    expect(api.requestsOf('POST')).toHaveLength(0)
  })

  it('V-4: 今日は通す', async () => {
    const { api, user } = await renderApp()
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: '電話する', dueDate: '2026-11-24' })
    await user.click(saveButton(dialog))
    await waitFor(() => expect(api.requestsOf('POST')).toHaveLength(1))
    expect(api.requestsOf('POST')[0].body).toMatchObject({ dueDate: '2026-11-24' })
  })

  it('V-5: 合わない入力欄が複数あれば、すべてにエラーを結び付ける', async () => {
    const { api, user } = await renderApp()
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: ' ', description: 'x'.repeat(501), dueDate: '2026-01-01' })
    await user.click(saveButton(dialog))

    expect(errorOf(getField(dialog, 'タイトル'))).toBe('タイトルを入力してください。')
    expect(errorOf(getField(dialog, '説明'))).toBe('説明は500文字以内で入力してください。')
    expect(errorOf(getField(dialog, '期限'))).toBe('期限は今日以降の日付を入力してください。')
    expect(getField(dialog, 'タイトル')).toHaveAccessibleDescription('タイトルを入力してください。')
    expect(api.requestsOf('POST')).toHaveLength(0)
  })

  it('V-6: エラーは入力を変えただけでは消さず、次に保存を押したときの結果で置き換える', async () => {
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: '', description: 'x'.repeat(501) })
    await user.click(saveButton(dialog))

    await fillForm(user, dialog, { title: 'あ'.repeat(51), description: 'ok' })
    expect(errorOf(getField(dialog, 'タイトル'))).toBe('タイトルを入力してください。')
    expect(errorOf(getField(dialog, '説明'))).toBe('説明は500文字以内で入力してください。')

    await user.click(saveButton(dialog))
    expect(errorOf(getField(dialog, 'タイトル'))).toBe('タイトルは50文字以内で入力してください。')
    expect(errorOf(getField(dialog, '説明'))).toBeUndefined()
    expect(within(dialog).queryByText('説明は500文字以内で入力してください。')).not.toBeInTheDocument()
  })

  it('V-7: 入力欄に文字数の制限やブラウザ標準の検査を付けない', async () => {
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    for (const label of ['タイトル', '説明', '期限', '担当者'] as const) {
      const field = getField(dialog, label)
      expect(field).not.toHaveAttribute('maxlength')
      expect(field).not.toHaveAttribute('required')
      expect(field).not.toHaveAttribute('pattern')
      expect(field).not.toHaveAttribute('min')
    }
    await replaceText(user, getField(dialog, 'タイトル'), 'あ'.repeat(60))
    expect(getField(dialog, 'タイトル')).toHaveValue('あ'.repeat(60))
  })
})

describe('保存中と保存の失敗（追加）', () => {
  it('P-1: 応答が返るまで「保存中...」にして押せなくし、キャンセルと入力欄も操作できず、Esc でも閉じない', async () => {
    const { api, user } = await renderApp()
    const response = api.hold('POST', '/api/tasks')
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: '電話する' })
    await user.click(saveButton(dialog))

    expect(within(dialog).getByRole('button', { name: '保存中...' })).toBeDisabled()
    expect(within(dialog).queryByRole('button', { name: '保存' })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeDisabled()
    for (const label of ['タイトル', '説明', '期限', '担当者'] as const) {
      expect(getField(dialog, label)).toBeDisabled()
    }
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'タスクを追加' })).toBeInTheDocument()

    response.pass()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(api.requestsOf('POST')).toHaveLength(1)
  })

  it.each([
    ['500', () => jsonResponse(500)],
    ['400', () => jsonResponse(400)],
    ['通信の失敗', networkError],
  ] as const)('P-2: %s なら、ダイアログを開いたまま入力を保ち、ダイアログの中にエラーを表示する', async (_, responder) => {
    const { api, user } = await renderApp()
    api.once('POST', '/api/tasks', responder)
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: '電話する', description: 'メモ', dueDate: '2026-12-01', assignee: '山田 太郎' })
    await user.click(saveButton(dialog))

    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent(new RegExp(`^${SAVE_FAILED}$`))
    expect(getField(dialog, 'タイトル')).toHaveValue('電話する')
    expect(getField(dialog, '説明')).toHaveValue('メモ')
    expect(getField(dialog, '期限')).toHaveValue('2026-12-01')
    expect(getField(dialog, '担当者')).toHaveDisplayValue('山田 太郎')
    for (const label of ['タイトル', '説明', '期限', '担当者'] as const) expect(getField(dialog, label)).toBeEnabled()
    expect(saveButton(dialog)).toBeEnabled()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeEnabled()
    expect(shownTitles()).not.toContain('電話する')

    // もう一度保存できる
    await user.click(saveButton(dialog))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(shownTitles()).toContain('電話する')
  })

  it('P-3: エラーは次に保存を押したときに消す', async () => {
    const { api, user } = await renderApp()
    api.once('POST', '/api/tasks', () => jsonResponse(500))
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: '電話する' })
    await user.click(saveButton(dialog))
    await within(dialog).findByRole('alert')

    api.hold('POST', '/api/tasks')
    await user.click(saveButton(dialog))
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('P-3: 入力の検査に合わなかったときも消す', async () => {
    const { api, user } = await renderApp()
    api.once('POST', '/api/tasks', () => jsonResponse(500))
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: '電話する' })
    await user.click(saveButton(dialog))
    await within(dialog).findByRole('alert')

    await fillForm(user, dialog, { title: '' })
    await user.click(saveButton(dialog))
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    expect(errorOf(getField(dialog, 'タイトル'))).toBe('タイトルを入力してください。')
  })
})

describe('ダイアログを閉じる（追加）', () => {
  it('C-1: 「キャンセル」を押すと、保存せずに閉じる', async () => {
    const { api, user } = await renderApp()
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: '電話する' })
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.requestsOf('POST')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toHaveFocus()
  })

  it('C-1: Esc キーを押すと、保存せずに閉じる', async () => {
    const { api, user } = await renderApp()
    const dialog = await openAddDialog(user)
    await fillForm(user, dialog, { title: '電話する' })
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.requestsOf('POST')).toHaveLength(0)
  })

  it('C-2: ダイアログの外をクリックしても閉じない', async () => {
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.click(dialog.parentElement ?? document.body)
    await user.click(document.body)
    expect(screen.getByRole('dialog', { name: 'タスクを追加' })).toBeInTheDocument()
  })

  it('C-3: 閉じたあとにもう一度開くと、前の入力とエラーは残っていない', async () => {
    const { api, user } = await renderApp()
    api.once('POST', '/api/tasks', () => jsonResponse(500))
    let dialog = await openAddDialog(user)
    await fillForm(user, dialog, { description: 'x'.repeat(501) })
    await user.click(saveButton(dialog))
    await fillForm(user, dialog, { title: '電話する', description: 'メモ', dueDate: '2026-12-01', assignee: '佐藤 花子' })
    await user.click(saveButton(dialog))
    await within(dialog).findByRole('alert')
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))

    dialog = await openAddDialog(user)
    expect(getField(dialog, 'タイトル')).toHaveValue('')
    expect(getField(dialog, '説明')).toHaveValue('')
    expect(getField(dialog, '期限')).toHaveValue('')
    expect(getField(dialog, '担当者')).toHaveDisplayValue('担当なし')
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    expect(getField(dialog, '説明')).not.toHaveAttribute('aria-describedby')
  })

  it('C-4: ダイアログが開いている間、外の要素は操作できない', async () => {
    const { api, user } = await renderApp()
    await openAddDialog(user)
    const outside = screen.getByRole('heading', { level: 1 }).closest('[inert]')
    expect(outside).not.toBeNull()
    expect(outside).toContainElement(getMenuButton('議事録をまとめる'))

    await user.click(getMenuButton('議事録をまとめる'))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await user.click(within(getItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))
    await act(async () => {})
    expect(api.requestsOf('PATCH')).toHaveLength(0)

    await user.selectOptions(screen.getByLabelText('状態'), '完了')
    expect(screen.getByLabelText('状態')).toHaveDisplayValue('すべて')

    await user.type(screen.getByLabelText('キーワード'), '請求')
    expect(screen.getByLabelText('キーワード')).toHaveValue('')

    await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(getField(screen.getByRole('dialog'), 'タイトル')).toHaveValue('')

    await user.keyboard('{Escape}')
    expect(screen.getByRole('heading', { level: 1 }).closest('[inert]')).toBeNull()
  })
})
