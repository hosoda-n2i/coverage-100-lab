import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { listedTitles, makeTask, menuButton, setup, taskItem } from './helpers'

async function openAdd(user: Awaited<ReturnType<typeof setup>>['user']) {
  await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
  return screen.getByRole('dialog', { name: 'タスクを追加' })
}

async function openEdit(user: Awaited<ReturnType<typeof setup>>['user'], title: string) {
  await user.click(menuButton(title))
  await user.click(screen.getByRole('menuitem', { name: '編集' }))
  return screen.getByRole('dialog', { name: 'タスクを編集' })
}

describe('追加', () => {
  it('A-1〜A-3、K-1：入力欄と初期値。「タイトル」にフォーカスする', async () => {
    const { user } = await setup()
    const dialog = await openAdd(user)
    const title = within(dialog).getByLabelText('タイトル')
    expect(title).toHaveAttribute('type', 'text')
    expect(title).toHaveValue('')
    expect(title).toHaveFocus()
    expect(within(dialog).getByLabelText('説明').tagName).toBe('TEXTAREA')
    expect(within(dialog).getByLabelText('期限')).toHaveAttribute('type', 'date')
    const assignee = within(dialog).getByLabelText('担当者')
    expect(assignee.tagName).toBe('SELECT')
    expect(assignee).toHaveDisplayValue('担当なし')
    expect(within(assignee).getAllByRole('option').map((o) => o.textContent)).toEqual([
      '担当なし',
      '山田 太郎',
      'no-name@example.com',
      '佐藤 花子',
    ])
    expect(within(dialog).getByRole('button', { name: '保存' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeInTheDocument()
    expect(title).not.toHaveAttribute('maxlength')
    expect(title).not.toBeRequired()
  })

  it('A-4、A-5、K-2：保存すると POST を送り、一覧に表示する', async () => {
    const { user, server } = await setup()
    const dialog = await openAdd(user)
    await user.type(within(dialog).getByLabelText('タイトル'), '  牛乳を買う  ')
    await user.type(within(dialog).getByLabelText('説明'), ' 低脂肪 ')
    await user.type(within(dialog).getByLabelText('期限'), '2026-11-30')
    await user.selectOptions(within(dialog).getByLabelText('担当者'), 'no-name@example.com')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    expect(await screen.findByRole('status')).toHaveTextContent('タスクを追加しました。')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(server.writes()).toEqual([
      {
        method: 'POST',
        path: '/api/tasks',
        body: { title: '牛乳を買う', description: ' 低脂肪 ', dueDate: '2026-11-30', assigneeId: 'm2' },
      },
    ])
    expect(within(taskItem('牛乳を買う')).getByText('担当 no-name@example.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toHaveFocus()
    expect(server.gets()).toHaveLength(2)
  })

  it('A-4：未入力の期限と「担当なし」は null を送る。Enter でも保存する', async () => {
    const { user, server } = await setup()
    const dialog = await openAdd(user)
    await user.type(within(dialog).getByLabelText('タイトル'), 'A{Enter}')
    await screen.findByText('タスクを追加しました。')
    expect(server.writes()[0].body).toEqual({ title: 'A', description: '', dueDate: null, assigneeId: null })
  })

  it('A-5、F-6：絞り込みに合わなければ一覧に出さない', async () => {
    const { user } = await setup({ tasks: [makeTask({ title: 'B', status: 'done' })], url: '/?status=done' })
    const dialog = await openAdd(user)
    await user.type(within(dialog).getByLabelText('タイトル'), 'A{Enter}')
    await screen.findByText('タスクを追加しました。')
    expect(listedTitles()).toEqual(['B'])
  })
})

describe('入力の検査', () => {
  it('V-1、V-3、V-4、V-5：すべての合わない入力欄にエラーを結び付け、API を呼ばない', async () => {
    const { user, server } = await setup()
    const dialog = await openAdd(user)
    await user.type(within(dialog).getByLabelText('タイトル'), '   ')
    await user.click(within(dialog).getByLabelText('説明'))
    await user.paste('x'.repeat(501))
    await user.type(within(dialog).getByLabelText('期限'), '2026-11-23')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    expect(within(dialog).getByLabelText('タイトル')).toHaveAccessibleDescription('タイトルを入力してください。')
    expect(within(dialog).getByLabelText('説明')).toHaveAccessibleDescription('説明は500文字以内で入力してください。')
    expect(within(dialog).getByLabelText('期限')).toHaveAccessibleDescription('期限は今日以降の日付を入力してください。')
    expect(server.writes()).toEqual([])
  })

  it('V-2：前後の空白を除いて 51 文字以上はエラー。50 文字は通す', async () => {
    const { user, server } = await setup()
    const dialog = await openAdd(user)
    const title = within(dialog).getByLabelText('タイトル')
    await user.click(title)
    await user.paste(` ${'a'.repeat(51)} `)
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(title).toHaveAccessibleDescription('タイトルは50文字以内で入力してください。')

    await user.clear(title)
    await user.paste(` ${'a'.repeat(50)} `)
    await user.click(within(dialog).getByLabelText('説明'))
    await user.paste('x'.repeat(500))
    await user.type(within(dialog).getByLabelText('期限'), '2026-11-24')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await screen.findByText('タスクを追加しました。')
    expect(server.writes()).toHaveLength(1)
  })

  it('V-6：エラーは入力を変えただけでは消さず、次の保存で置き換える', async () => {
    const { user } = await setup()
    const dialog = await openAdd(user)
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    const title = within(dialog).getByLabelText('タイトル')
    await user.type(title, 'a'.repeat(51))
    expect(title).toHaveAccessibleDescription('タイトルを入力してください。')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(title).toHaveAccessibleDescription('タイトルは50文字以内で入力してください。')
  })
})

describe('保存中と保存の失敗', () => {
  it('P-1：応答が返るまで「保存中...」で押せず、入力も Esc も効かない', async () => {
    const { user, server } = await setup()
    const gate = server.hold('POST', '/api/tasks')
    const dialog = await openAdd(user)
    await user.type(within(dialog).getByLabelText('タイトル'), 'A')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    expect(within(dialog).getByRole('button', { name: '保存中...' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeDisabled()
    for (const label of ['タイトル', '説明', '期限', '担当者']) {
      expect(within(dialog).getByLabelText(label)).toBeDisabled()
    }
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await act(async () => gate.release())
    await screen.findByText('タスクを追加しました。')
  })

  it('P-2、P-3：失敗したら入力を保ってエラーを表示し、次の保存で消す', async () => {
    const { user, server } = await setup()
    server.reply('POST', '/api/tasks', { status: 500 })
    const dialog = await openAdd(user)
    await user.type(within(dialog).getByLabelText('タイトル'), 'A')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      '保存に失敗しました。時間をおいて再度お試しください。',
    )
    expect(within(dialog).getByLabelText('タイトル')).toHaveValue('A')
    expect(within(dialog).getByLabelText('タイトル')).toBeEnabled()
    expect(within(dialog).getByRole('button', { name: '保存' })).toBeEnabled()
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeEnabled()

    await user.clear(within(dialog).getByLabelText('タイトル'))
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()

    server.reply('POST', '/api/tasks', 'network-error')
    await user.type(within(dialog).getByLabelText('タイトル'), 'B')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument()
  })
})

describe('ダイアログを閉じる', () => {
  it('C-1、C-3、K-2：キャンセルと Esc で閉じ、開き直すと入力が残っていない', async () => {
    const { user, server } = await setup()
    server.reply('POST', '/api/tasks', { status: 500 })
    let dialog = await openAdd(user)
    await user.type(within(dialog).getByLabelText('タイトル'), 'A')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await within(dialog).findByRole('alert')
    await user.clear(within(dialog).getByLabelText('タイトル'))
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await user.type(within(dialog).getByLabelText('説明'), 'memo')
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toHaveFocus()

    dialog = await openAdd(user)
    expect(within(dialog).getByLabelText('説明')).toHaveValue('')
    expect(within(dialog).queryByText('タイトルを入力してください。')).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()

    await user.type(within(dialog).getByLabelText('タイトル'), 'B')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(server.writes()).toHaveLength(1)
  })

  it('C-2、C-4：外をクリックしても閉じず、外の要素は操作できない', async () => {
    const { user } = await setup({ tasks: [makeTask({ title: 'A' })] })
    const dialog = await openAdd(user)
    const board = screen.getByRole('heading', { level: 1 }).parentElement!
    expect(board).toHaveAttribute('inert')
    await user.click(screen.getByRole('heading', { level: 1 }))
    await user.click(screen.getByRole('button', { name: '着手する' }))
    await user.selectOptions(screen.getByLabelText('状態'), '完了')
    expect(dialog).toBeInTheDocument()
    expect(screen.getByLabelText('状態')).toHaveDisplayValue('すべて')
    expect(within(taskItem('A')).getByText('未着手')).toBeInTheDocument()
  })

  it('K-5：Tab と Shift+Tab はダイアログの中で循環する', async () => {
    const { user } = await setup()
    const dialog = await openAdd(user)
    const title = within(dialog).getByLabelText('タイトル')
    const cancel = within(dialog).getByRole('button', { name: 'キャンセル' })
    expect(title).toHaveFocus()
    await user.tab({ shift: true })
    expect(cancel).toHaveFocus()
    await user.tab()
    expect(title).toHaveFocus()
    for (let i = 0; i < 6; i++) await user.tab()
    expect(title).toHaveFocus()
  })
})

describe('編集', () => {
  const task = () =>
    makeTask({ title: '牛乳を買う', description: 'メモ', dueDate: '2026-11-01', assigneeId: 'm3', status: 'doing' })

  it('E-1、E-3、E-4、E-5、K-2：いまの値で開き、4 項目を送って表示を変える', async () => {
    const original = task()
    const { user, server } = await setup({ tasks: [original, makeTask({ title: 'Z' })] })
    const dialog = await openEdit(user, '牛乳を買う')
    expect(within(dialog).getByLabelText('タイトル')).toHaveValue('牛乳を買う')
    expect(within(dialog).getByLabelText('タイトル')).toHaveFocus()
    expect(within(dialog).getByLabelText('説明')).toHaveValue('メモ')
    expect(within(dialog).getByLabelText('期限')).toHaveValue('2026-11-01')
    expect(within(dialog).getByLabelText('担当者')).toHaveDisplayValue('佐藤 花子')

    // The past due date is accepted because it is unchanged.
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await screen.findByText('タスクを更新しました。')
    expect(server.writes()).toEqual([
      {
        method: 'PATCH',
        path: `/api/tasks/${original.id}`,
        body: { title: '牛乳を買う', description: 'メモ', dueDate: '2026-11-01', assigneeId: 'm3' },
      },
    ])
    expect(menuButton('牛乳を買う')).toHaveFocus()

    const again = await openEdit(user, '牛乳を買う')
    await user.clear(within(again).getByLabelText('タイトル'))
    await user.type(within(again).getByLabelText('タイトル'), 'ABC{Enter}')
    await screen.findByText('タスクを更新しました。')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(listedTitles()).toEqual(['ABC', 'Z'])
    expect(within(taskItem('ABC')).getByText('進行中')).toBeInTheDocument()
    expect(menuButton('ABC')).toHaveFocus()
  })

  it('E-3：期限を変えて今日より前にしたらエラー', async () => {
    const { user, server } = await setup({ tasks: [task()] })
    const dialog = await openEdit(user, '牛乳を買う')
    const due = within(dialog).getByLabelText('期限')
    await user.clear(due)
    await user.type(due, '2026-11-02')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(due).toHaveAccessibleDescription('期限は今日以降の日付を入力してください。')
    expect(server.writes()).toEqual([])
  })

  it('E-2：メンバーにない担当者は「不明なメンバー」を選び、元の値を送る', async () => {
    const original = makeTask({ title: 'A', assigneeId: 'gone' })
    const { user, server } = await setup({ tasks: [original] })
    const dialog = await openEdit(user, 'A')
    const assignee = within(dialog).getByLabelText('担当者')
    expect(assignee).toHaveDisplayValue('不明なメンバー')
    expect(within(assignee).getAllByRole('option').at(-1)).toHaveTextContent('不明なメンバー')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    await screen.findByText('タスクを更新しました。')
    expect(server.writes()[0].body).toMatchObject({ assigneeId: 'gone' })
  })

  it('E-5：絞り込みに合わなくなったら外し、フォーカスは「タスクを追加」', async () => {
    const { user } = await setup({ tasks: [makeTask({ title: 'apple' })], url: '/?q=app' })
    const dialog = await openEdit(user, 'apple')
    await user.clear(within(dialog).getByLabelText('タイトル'))
    await user.type(within(dialog).getByLabelText('タイトル'), 'banana{Enter}')
    await screen.findByText('条件に合うタスクはありません。')
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toHaveFocus()
  })

  it('E-6、K-4：404 ならダイアログを閉じ、エラーを表示して再取得する', async () => {
    const original = makeTask({ title: 'A' })
    const { user, server } = await setup({ tasks: [original, makeTask({ title: 'B' })] })
    const dialog = await openEdit(user, 'A')
    await server.remove(original.id)
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('このタスクは既に削除されています。')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toHaveFocus()
    await waitFor(() => expect(listedTitles()).toEqual(['B']))
  })

  it('P-2：編集の失敗でもダイアログの中にエラー', async () => {
    const { user, server } = await setup({ tasks: [makeTask({ title: 'A' })] })
    server.reply('PATCH', /.*/, { status: 400 })
    const dialog = await openEdit(user, 'A')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      '保存に失敗しました。時間をおいて再度お試しください。',
    )
  })

  it('C-1、K-2：キャンセルするとメニューのボタンにフォーカスを戻す', async () => {
    const { user } = await setup({ tasks: [makeTask({ title: 'A' })] })
    await openEdit(user, 'A')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(menuButton('A')).toHaveFocus()
  })
})
