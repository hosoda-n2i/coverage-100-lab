import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { openAddDialog, renderApp, taskItem, visibleTitles } from './helpers/app'
import { dayOffset } from './helpers/fixtures'
import { deferred, errorResponse, gated, networkError, startServer, type Responder } from './helpers/server'

function field(dialog: HTMLElement, label: string) {
  return within(dialog).getByLabelText(label)
}

describe('追加', () => {
  it('A-1, A-2：「タスクを追加」でダイアログを開く。入力欄とボタンと初期値', async () => {
    startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    expect(dialog).toHaveAttribute('aria-modal', 'true')

    const title = field(dialog, 'タイトル')
    expect(title.tagName).toBe('INPUT')
    expect(title).toHaveAttribute('type', 'text')
    expect(title).toHaveValue('')
    expect(title).toHaveFocus()

    const description = field(dialog, '説明')
    expect(description.tagName).toBe('TEXTAREA')
    expect(description).toHaveValue('')

    const dueDate = field(dialog, '期限')
    expect(dueDate.tagName).toBe('INPUT')
    expect(dueDate).toHaveAttribute('type', 'date')
    expect(dueDate).toHaveValue('')

    const assignee = field(dialog, '担当者')
    expect(assignee.tagName).toBe('SELECT')
    expect(within(dialog).getByRole('option', { name: '担当なし', selected: true })).toBeInTheDocument()

    expect(within(dialog).getAllByRole('button').map((b) => b.textContent)).toEqual(['保存', 'キャンセル'])
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('A-3：担当者の選択肢は「担当なし」と、API の順のメンバー。名前がなければメールアドレス', async () => {
    startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    const options = within(field(dialog, '担当者')).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['担当なし', '山田 太郎', 'no-name@example.com', '佐藤 花子'])
    expect(within(dialog).queryByRole('option', { name: '不明なメンバー' })).not.toBeInTheDocument()
  })

  it('A-4, A-5：すべて入力して保存すると POST を送り、閉じて一覧に表示し、成功のメッセージを出す', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), '  牛乳を買う  ')
    await user.type(field(dialog, '説明'), '  低脂肪  ')
    fireEvent.change(field(dialog, '期限'), { target: { value: dayOffset(2) } })
    await user.selectOptions(field(dialog, '担当者'), 'no-name@example.com')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    expect(await screen.findByRole('status')).toHaveTextContent(/^タスクを追加しました。$/)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(server.mutations()).toEqual([
      {
        method: 'POST',
        path: '/api/tasks',
        body: { title: '牛乳を買う', description: '  低脂肪  ', dueDate: dayOffset(2), assigneeId: 'm2' },
      },
    ])
    expect(server.requests.filter((r) => r.method === 'GET')).toHaveLength(2)
    expect(screen.getByText('8 件')).toBeInTheDocument()
    // 期限が 2 日後なので、今日まで（請求書を送る）と 5 日後のあいだに入る
    expect(visibleTitles().indexOf('牛乳を買う')).toBe(3)
    const item = taskItem('牛乳を買う')
    expect(within(item).getByText('未着手')).toBeInTheDocument()
    expect(within(item).getByText('担当 no-name@example.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toHaveFocus()
  })

  it('A-4：未入力の期限と「担当なし」は null で送る。期限なしの中では新しいので先頭', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), '電話する')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await screen.findByRole('status')
    expect(server.mutations()[0].body).toEqual({ title: '電話する', description: '', dueDate: null, assigneeId: null })
    expect(visibleTitles().slice(-3)).toEqual(['電話する', '来月の予定を立てる', '備品を注文する'])
  })

  it('A-4：「タイトル」で Enter キーを押すと保存する', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), '会議室を予約する{Enter}')
    await screen.findByRole('status')
    expect(server.mutations()).toHaveLength(1)
    expect(visibleTitles()).toContain('会議室を予約する')
  })

  it('A-4：本文は JSON として送る（Content-Type: application/json）', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), '形式を確かめる{Enter}')
    await screen.findByRole('status')
    const post = server.fetch.mock.calls.find(([, init]) => init?.method === 'POST')!
    expect(new Headers(post[1].headers).get('Content-Type')).toBe('application/json')
  })

  it('A-4：保存しても、フォームの既定の送信（ページの移動）はしない', async () => {
    startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    const submits: Event[] = []
    const record = (event: Event) => submits.push(event)
    document.addEventListener('submit', record)
    try {
      await user.type(field(dialog, 'タイトル'), 'ページはそのまま')
      await user.click(within(dialog).getByRole('button', { name: '保存' }))
      await screen.findByRole('status')
    } finally {
      document.removeEventListener('submit', record)
    }
    expect(submits).toHaveLength(1)
    expect(submits[0].defaultPrevented).toBe(true)
  })

  it('A-5：絞り込みに合わないタスクは、追加しても表示しない', async () => {
    startServer()
    const { user } = await renderApp()
    await user.selectOptions(screen.getByLabelText('状態'), 'done')
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), '新規')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await screen.findByRole('status')
    expect(visibleTitles()).toEqual(['古い資料を片付ける', '備品を注文する'])
    expect(screen.getByText('2 件')).toBeInTheDocument()
  })

  it('タスクが 0 件のときに追加すると一覧を表示する', async () => {
    startServer({ tasks: [] })
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), '最初のタスク{Enter}')
    await screen.findByRole('status')
    expect(visibleTitles()).toEqual(['最初のタスク'])
    expect(screen.getByText('1 件')).toBeInTheDocument()
  })
})

describe('入力の検査', () => {
  it('V-1：タイトルが空なら API を呼ばず、エラーを入力欄に結び付ける', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    const title = field(dialog, 'タイトル')
    expect(title).toHaveAccessibleDescription('タイトルを入力してください。')
    expect(title).toHaveAttribute('aria-invalid', 'true')
    expect(within(dialog).getByText('タイトルを入力してください。')).toBeInTheDocument()
    expect(server.mutations()).toEqual([])
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('V-1：空白だけでもエラー', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), ' 　\t ')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(field(dialog, 'タイトル')).toHaveAccessibleDescription('タイトルを入力してください。')
    expect(server.mutations()).toEqual([])
  })

  it('V-2：前後の空白を除いて 51 文字以上ならエラー。50 文字は通す', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    const title = field(dialog, 'タイトル')
    await user.click(title)
    await user.paste(`  ${'あ'.repeat(51)}  `)
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(title).toHaveAccessibleDescription('タイトルは50文字以内で入力してください。')
    expect(server.mutations()).toEqual([])

    await user.clear(title)
    await user.paste(`  ${'あ'.repeat(50)}  `)
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await screen.findByRole('status')
    expect(server.mutations()[0].body).toMatchObject({ title: 'あ'.repeat(50) })
  })

  it('V-3：説明が 501 文字以上ならエラー。500 文字は通す', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), '説明の長さ')
    const description = field(dialog, '説明')
    await user.click(description)
    await user.paste('x'.repeat(501))
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(description).toHaveAccessibleDescription('説明は500文字以内で入力してください。')
    expect(field(dialog, 'タイトル')).not.toHaveAttribute('aria-describedby')
    expect(server.mutations()).toEqual([])

    await user.type(description, '{Backspace}')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await screen.findByRole('status')
    expect(server.mutations()[0].body).toMatchObject({ description: 'x'.repeat(500) })
  })

  it('V-4：期限が今日より前ならエラー', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), '過去の期限')
    fireEvent.change(field(dialog, '期限'), { target: { value: dayOffset(-1) } })
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(field(dialog, '期限')).toHaveAccessibleDescription('期限は今日以降の日付を入力してください。')
    expect(server.mutations()).toEqual([])
  })

  it('V-4：今日は通す', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), '今日の期限')
    fireEvent.change(field(dialog, '期限'), { target: { value: dayOffset(0) } })
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await screen.findByRole('status')
    expect(server.mutations()[0].body).toMatchObject({ dueDate: dayOffset(0) })
    expect(within(taskItem('今日の期限')).getByText('今日まで')).toBeInTheDocument()
  })

  it('V-5：合わない入力欄が複数あれば、すべてにエラーを表示する', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.click(field(dialog, '説明'))
    await user.paste('x'.repeat(501))
    fireEvent.change(field(dialog, '期限'), { target: { value: '2000-01-01' } })
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(field(dialog, 'タイトル')).toHaveAccessibleDescription('タイトルを入力してください。')
    expect(field(dialog, '説明')).toHaveAccessibleDescription('説明は500文字以内で入力してください。')
    expect(field(dialog, '期限')).toHaveAccessibleDescription('期限は今日以降の日付を入力してください。')
    expect(field(dialog, '担当者')).not.toHaveAttribute('aria-describedby')
    expect(server.mutations()).toEqual([])
  })

  it('V-6：入力を変えただけでは消さず、次に「保存」を押したときの結果で置き換える', async () => {
    startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    const title = field(dialog, 'タイトル')
    expect(title).toHaveAccessibleDescription('タイトルを入力してください。')

    await user.click(title)
    await user.paste('い'.repeat(51))
    expect(title).toHaveAccessibleDescription('タイトルを入力してください。')

    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(title).toHaveAccessibleDescription('タイトルは50文字以内で入力してください。')
    expect(within(dialog).queryByText('タイトルを入力してください。')).not.toBeInTheDocument()

    await user.clear(title)
    await user.type(title, 'ちょうどよい')
    fireEvent.change(field(dialog, '期限'), { target: { value: '2000-01-01' } })
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(title).not.toHaveAttribute('aria-describedby')
    expect(title).not.toHaveAttribute('aria-invalid')
    expect(within(dialog).queryByText('タイトルは50文字以内で入力してください。')).not.toBeInTheDocument()
    expect(field(dialog, '期限')).toHaveAccessibleDescription('期限は今日以降の日付を入力してください。')
  })

  it('V-7：入力欄で文字数を制限せず、ブラウザ標準の検査を使わない', async () => {
    startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    for (const label of ['タイトル', '説明', '期限', '担当者']) {
      const el = field(dialog, label)
      expect(el).not.toHaveAttribute('maxlength')
      expect(el).not.toHaveAttribute('required')
      expect(el).not.toHaveAttribute('pattern')
      expect(el).not.toHaveAttribute('min')
    }
    expect(dialog.querySelector('form')).toHaveAttribute('novalidate')
    const title = field(dialog, 'タイトル')
    await user.click(title)
    await user.paste('a'.repeat(80))
    expect(title).toHaveValue('a'.repeat(80))
  })
})

describe('保存中と保存の失敗', () => {
  it('P-1：応答が返るまで「保存中...」で押せず、キャンセルも入力欄も操作できない。Esc でも閉じない', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const gate = deferred()
    server.once('POST', '/api/tasks', gated(gate))
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), '保存中のタスク')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    expect(within(dialog).getByRole('button', { name: '保存中...' })).toBeDisabled()
    expect(within(dialog).queryByRole('button', { name: '保存' })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeDisabled()
    for (const label of ['タイトル', '説明', '期限', '担当者']) {
      expect(field(dialog, label)).toBeDisabled()
    }
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    gate.resolve()
    await screen.findByRole('status')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(server.mutations()).toHaveLength(1)
  })

  it.each<[string, Responder]>([
    ['500', () => errorResponse(500)],
    ['400', () => errorResponse(400)],
    ['404', () => errorResponse(404)],
    ['200', () => errorResponse(200)],
    ['通信の失敗', networkError],
  ])('P-2：%s なら、開いたまま入力を保ち、ダイアログの中にエラーを出す', async (_, respond) => {
    const server = startServer()
    const { user } = await renderApp()
    server.once('POST', '/api/tasks', respond)
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), '失敗するタスク')
    await user.type(field(dialog, '説明'), 'メモ')
    await user.selectOptions(field(dialog, '担当者'), 'm3')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent(/^保存に失敗しました。時間をおいて再度お試しください。$/)
    expect(screen.getByRole('dialog', { name: 'タスクを追加' })).toBe(dialog)
    expect(field(dialog, 'タイトル')).toHaveValue('失敗するタスク')
    expect(field(dialog, '説明')).toHaveValue('メモ')
    expect(field(dialog, '担当者')).toHaveValue('m3')
    for (const label of ['タイトル', '説明', '期限', '担当者']) {
      expect(field(dialog, label)).toBeEnabled()
    }
    expect(within(dialog).getByRole('button', { name: '保存' })).toBeEnabled()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeEnabled()
    expect(visibleTitles()).not.toContain('失敗するタスク')
    expect(server.requests.filter((r) => r.method === 'GET')).toHaveLength(2)

    // もう一度保存すれば成功する
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await screen.findByRole('status')
    expect(visibleTitles()).toContain('失敗するタスク')
  })

  it('P-3：P-2 のメッセージは次に「保存」を押したときに消す', async () => {
    const server = startServer()
    const { user } = await renderApp()
    server.once('POST', '/api/tasks', () => errorResponse(500))
    const gate = deferred()
    server.once('POST', '/api/tasks', gated(gate, () => errorResponse(500)))
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), 'A')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await within(dialog).findByRole('alert')

    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    gate.resolve()
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument()
  })

  it('P-3：入力の検査に合わなかったときも消す', async () => {
    const server = startServer()
    const { user } = await renderApp()
    server.once('POST', '/api/tasks', () => errorResponse(500))
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), 'A')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await within(dialog).findByRole('alert')

    await user.clear(field(dialog, 'タイトル'))
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    expect(field(dialog, 'タイトル')).toHaveAccessibleDescription('タイトルを入力してください。')
  })
})

describe('ダイアログを閉じる', () => {
  it('C-1：「キャンセル」で保存せずに閉じる', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), '捨てる')
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(server.mutations()).toEqual([])
    expect(visibleTitles()).not.toContain('捨てる')
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toHaveFocus()
  })

  it('C-1：Esc キーで保存せずに閉じる', async () => {
    const server = startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), '捨てる')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(server.mutations()).toEqual([])
  })

  it('C-1：Esc キーで閉じたときは、そのキーの既定の動作を取り消す', async () => {
    startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    const notCanceled = fireEvent.keyDown(field(dialog, 'タイトル'), { key: 'Escape' })
    expect(notCanceled).toBe(false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('C-2：ダイアログの外をクリックしても閉じない', async () => {
    startServer()
    const { user } = await renderApp()
    const dialog = await openAddDialog(user)
    await user.click(dialog.parentElement!)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('C-3：閉じたあとにもう一度開くと、前の入力もエラーもメッセージも残っていない', async () => {
    const server = startServer()
    const { user } = await renderApp()
    server.once('POST', '/api/tasks', () => errorResponse(500))
    server.once('POST', '/api/tasks', () => errorResponse(500))
    let dialog = await openAddDialog(user)
    await user.type(field(dialog, 'タイトル'), '残らない')
    fireEvent.change(field(dialog, '期限'), { target: { value: dayOffset(3) } })
    await user.selectOptions(field(dialog, '担当者'), 'm1')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await within(dialog).findByRole('alert')
    await user.clear(field(dialog, 'タイトル'))
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(within(dialog).getByText('タイトルを入力してください。')).toBeInTheDocument()
    await user.type(field(dialog, 'タイトル'), 'x')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await within(dialog).findByRole('alert')
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))

    dialog = await openAddDialog(user)
    expect(field(dialog, 'タイトル')).toHaveValue('')
    expect(field(dialog, '期限')).toHaveValue('')
    expect(field(dialog, '担当者')).toHaveValue('')
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    expect(field(dialog, 'タイトル')).not.toHaveAttribute('aria-describedby')
  })

  it('C-4：ダイアログが開いている間、外の要素は操作できない', async () => {
    startServer()
    const { user } = await renderApp()
    const addButton = screen.getByRole('button', { name: 'タスクを追加' })
    const background = addButton.closest('.app')!
    expect(background).not.toHaveAttribute('inert')

    await openAddDialog(user)
    expect(background).toHaveAttribute('inert')
    expect(background).toHaveAttribute('aria-hidden', 'true')
    expect(background.contains(screen.getByRole('dialog'))).toBe(false)
    expect(screen.queryByRole('button', { name: 'タスクを追加' })).not.toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(background).not.toHaveAttribute('inert')
    await waitFor(() => expect(screen.getByRole('list')).toBeInTheDocument())
  })
})
