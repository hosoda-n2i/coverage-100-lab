import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { task } from './helpers/data'
import { item, menuButton, renderApp, titles } from './helpers/render'
import { errorResponse } from './helpers/server'

const dialog = () => screen.getByRole('dialog')
const field = (name: string) => within(dialog()).getByLabelText(name)
const saveButton = () => within(dialog()).getByRole('button', { name: '保存' })
const cancelButton = () => within(dialog()).getByRole('button', { name: 'キャンセル' })
const addButton = () => screen.getByRole('button', { name: 'タスクを追加' })

async function openEdit(user: Awaited<ReturnType<typeof renderApp>>['user'], title: string) {
  await user.click(menuButton(title))
  await user.click(screen.getByRole('menuitem', { name: '編集' }))
}

describe('追加', () => {
  it('A-1、A-2、A-3、K-1：ダイアログの入力欄、初期値、フォーカス', async () => {
    const { user } = await renderApp()
    await user.click(addButton())
    expect(screen.getByRole('dialog', { name: 'タスクを追加' })).toHaveAttribute('aria-modal', 'true')
    expect(field('タイトル')).toHaveAttribute('type', 'text')
    expect(field('タイトル')).toHaveValue('')
    expect(field('タイトル')).toHaveFocus()
    expect(field('説明').tagName).toBe('TEXTAREA')
    expect(field('説明')).toHaveValue('')
    expect(field('期限')).toHaveAttribute('type', 'date')
    expect(field('期限')).toHaveValue('')
    const assignee = field('担当者') as HTMLSelectElement
    expect(assignee.tagName).toBe('SELECT')
    expect(Array.from(assignee.options).map((o) => o.text)).toEqual([
      '担当なし',
      '山田 太郎',
      'no-name@example.com',
      '佐藤 花子',
    ])
    expect(assignee.selectedOptions[0].text).toBe('担当なし')
    expect(saveButton()).toBeEnabled()
    expect(cancelButton()).toBeEnabled()
    for (const el of within(dialog()).getAllByRole('textbox')) {
      expect(el).not.toHaveAttribute('maxlength')
      expect(el).not.toHaveAttribute('required')
    }
  })

  it('A-4、A-5、K-2：保存で POST し、一覧に表示し、成功のメッセージを出す', async () => {
    const { user, server } = await renderApp({
      url: '/?sort=title',
      tasks: [task({ title: 'b' }), task({ title: 'd' })],
    })
    await user.click(addButton())
    await user.type(field('タイトル'), '  c  ')
    await user.type(field('説明'), ' 説明 ')
    await user.type(field('期限'), '2026-11-24')
    await user.selectOptions(field('担当者'), 'no-name@example.com')
    await user.click(saveButton())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(server.requests.at(-1)).toEqual({
      method: 'POST',
      path: '/api/tasks',
      body: { title: 'c', description: ' 説明 ', dueDate: '2026-11-24', assigneeId: 'm2' },
    })
    expect(titles()).toEqual(['b', 'c', 'd'])
    expect(screen.getByRole('status')).toHaveTextContent('タスクを追加しました。')
    expect(addButton()).toHaveFocus()
    expect(server.count('GET', '/api/tasks')).toBe(1)
  })

  it('A-4：未入力の期限と「担当なし」は null。タイトルで Enter を押しても保存する', async () => {
    const { user, server } = await renderApp()
    await user.click(addButton())
    await user.type(field('タイトル'), '牛乳を買う{Enter}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(server.requests.at(-1)!.body).toEqual({
      title: '牛乳を買う',
      description: '',
      dueDate: null,
      assigneeId: null,
    })
    expect(titles()).toEqual(['牛乳を買う'])
  })

  it('A-5：絞り込みに合わない追加は一覧に出さない', async () => {
    const { user } = await renderApp({ url: '/?status=done', tasks: [task({ title: 'x', status: 'done' })] })
    await user.click(addButton())
    await user.type(field('タイトル'), 'new{Enter}')
    await screen.findByRole('status')
    expect(titles()).toEqual(['x'])
  })
})

describe('入力の検査', () => {
  it('V-1、V-3、V-4、V-5：合わない入力欄すべてにエラーを結び付け、API を呼ばない', async () => {
    const { user, server } = await renderApp()
    await user.click(addButton())
    await user.type(field('タイトル'), '   ')
    await user.click(field('説明'))
    await user.paste('あ'.repeat(501))
    await user.type(field('期限'), '2026-11-23')
    await user.click(saveButton())
    expect(field('タイトル')).toHaveAccessibleDescription('タイトルを入力してください。')
    expect(field('説明')).toHaveAccessibleDescription('説明は500文字以内で入力してください。')
    expect(field('期限')).toHaveAccessibleDescription('期限は今日以降の日付を入力してください。')
    expect(server.count('POST')).toBe(0)
  })

  it('V-5：エラーのある入力欄だけを不正とし、エラーのない入力欄には説明を結び付けない', async () => {
    const { user } = await renderApp()
    await user.click(addButton())
    for (const name of ['タイトル', '説明', '期限']) {
      expect(field(name)).toBeValid()
      expect(field(name)).not.toHaveAttribute('aria-describedby')
    }
    await user.click(saveButton())
    expect(field('タイトル')).toBeInvalid()
    expect(field('タイトル')).toHaveAccessibleDescription('タイトルを入力してください。')
    for (const name of ['説明', '期限']) {
      expect(field(name)).toBeValid()
      expect(field(name)).not.toHaveAttribute('aria-describedby')
    }
    await user.type(field('タイトル'), 'x')
    await user.click(field('説明'))
    await user.paste('あ'.repeat(501))
    await user.type(field('期限'), '2026-11-23')
    await user.click(saveButton())
    expect(field('タイトル')).toBeValid()
    expect(field('タイトル')).not.toHaveAttribute('aria-describedby')
    expect(field('説明')).toBeInvalid()
    expect(field('期限')).toBeInvalid()
  })

  it('V-2：前後の空白を除いて 51 文字以上はエラー、50 文字は通す', async () => {
    const { user, server } = await renderApp()
    await user.click(addButton())
    await user.click(field('タイトル'))
    await user.paste(` ${'a'.repeat(51)} `)
    await user.click(field('説明'))
    await user.paste('あ'.repeat(500))
    await user.click(saveButton())
    expect(field('タイトル')).toHaveAccessibleDescription('タイトルは50文字以内で入力してください。')
    expect(field('説明')).not.toHaveAccessibleDescription()
    expect(server.count('POST')).toBe(0)
    await user.clear(field('タイトル'))
    await user.paste(` ${'a'.repeat(50)} `)
    await user.click(saveButton())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(server.count('POST')).toBe(1)
  })

  it('V-6：エラーは入力を変えても消えず、次の「保存」で置き換える', async () => {
    const { user } = await renderApp()
    await user.click(addButton())
    await user.type(field('期限'), '2026-11-01')
    await user.click(saveButton())
    expect(field('タイトル')).toHaveAccessibleDescription('タイトルを入力してください。')
    await user.type(field('タイトル'), 'x')
    expect(field('タイトル')).toHaveAccessibleDescription('タイトルを入力してください。')
    await user.click(saveButton())
    expect(field('タイトル')).not.toHaveAccessibleDescription()
    expect(field('期限')).toHaveAccessibleDescription('期限は今日以降の日付を入力してください。')
  })
})

describe('保存中と保存の失敗', () => {
  it('A-4：保存してもフォームの既定の送信（ページの移動）はしない', async () => {
    const { user } = await renderApp()
    const prevented: boolean[] = []
    const listener = (event: Event) => prevented.push(event.defaultPrevented)
    document.addEventListener('submit', listener)
    await user.click(addButton())
    await user.click(saveButton())
    await user.type(field('タイトル'), 'x{Enter}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    document.removeEventListener('submit', listener)
    expect(prevented).toEqual([true, true])
  })

  it('P-1：応答が返るまで「保存中...」で、押せず、変えられず、Esc でも閉じない', async () => {
    const { user, server } = await renderApp()
    const held = server.hold('POST', '/api/tasks')
    await user.click(addButton())
    await user.type(field('タイトル'), 'x{Enter}')
    expect(within(dialog()).getByRole('button', { name: '保存中...' })).toBeDisabled()
    expect(cancelButton()).toBeDisabled()
    for (const name of ['タイトル', '説明', '期限', '担当者']) expect(field(name)).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(dialog()).toBeInTheDocument()
    held.release()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it.each([
    ['500', errorResponse(500)],
    ['400', errorResponse(400)],
    ['404', errorResponse(404)],
    ['通信の失敗', 'network' as const],
  ])('P-2、P-3：追加で %s なら、入力を保ち、ダイアログの中にエラーを出す', async (_, reply) => {
    const { user, server } = await renderApp()
    server.reply('POST', '/api/tasks', reply)
    await user.click(addButton())
    await user.type(field('タイトル'), 'x{Enter}')
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(
      '保存に失敗しました。時間をおいて再度お試しください。',
    )
    expect(field('タイトル')).toHaveValue('x')
    expect(field('タイトル')).toBeEnabled()
    expect(saveButton()).toBeEnabled()
    expect(cancelButton()).toBeEnabled()
    await user.clear(field('タイトル'))
    await user.click(saveButton())
    expect(within(dialog()).queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('ダイアログを閉じる', () => {
  it('C-1、C-3、K-2：「キャンセル」で保存せずに閉じ、次は空で開く', async () => {
    const { user, server } = await renderApp()
    server.reply('POST', '/api/tasks', errorResponse(500))
    await user.click(addButton())
    await user.type(field('タイトル'), 'x{Enter}')
    await within(dialog()).findByRole('alert')
    await user.clear(field('タイトル'))
    await user.click(saveButton())
    await user.type(field('タイトル'), 'y')
    await user.click(cancelButton())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(addButton()).toHaveFocus()
    await user.click(addButton())
    expect(field('タイトル')).toHaveValue('')
    expect(field('タイトル')).not.toHaveAccessibleDescription()
    expect(within(dialog()).queryByRole('alert')).not.toBeInTheDocument()
    expect(server.count('POST')).toBe(1)
  })

  it('C-1：Esc で閉じる', async () => {
    const { user } = await renderApp()
    await user.click(addButton())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(addButton()).toHaveFocus()
  })

  it('C-2、C-4：外をクリックしても閉じず、外の要素は操作できない', async () => {
    const { user } = await renderApp({ tasks: [task({ title: 'A' })] })
    await user.click(addButton())
    await user.click(document.querySelector('.modal-backdrop')!)
    expect(dialog()).toBeInTheDocument()
    expect(document.querySelector('main')).toHaveAttribute('inert')
    await user.click(addButton())
    expect(document.querySelector('main')).toHaveAttribute('inert')
    await user.keyboard('{Escape}')
    expect(document.querySelector('main')).not.toHaveAttribute('inert')
  })

  it('K-5：Tab と Shift+Tab でダイアログの中を循環する', async () => {
    const { user } = await renderApp()
    await user.click(addButton())
    await user.tab({ shift: true })
    expect(cancelButton()).toHaveFocus()
    await user.tab()
    expect(field('タイトル')).toHaveFocus()
    await user.tab()
    expect(field('説明')).toHaveFocus()
    await user.tab({ shift: true })
    expect(field('タイトル')).toHaveFocus()
    // フォーカスがダイアログの外にあっても中に戻す
    addButton().focus()
    await user.tab()
    expect(field('タイトル')).toHaveFocus()
    addButton().focus()
    await user.tab({ shift: true })
    expect(cancelButton()).toHaveFocus()
    // Tab 以外のキーは何もしない
    await user.keyboard('a')
    expect(cancelButton()).toHaveFocus()
  })

  it('K-5：保存中でフォーカスできる要素がなければ、フォーカスを動かさない', async () => {
    const { user, server } = await renderApp()
    const held = server.hold('POST', '/api/tasks')
    await user.click(addButton())
    await user.type(field('タイトル'), 'x{Enter}')
    const before = document.activeElement
    const prevented: boolean[] = []
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Tab') prevented.push(event.defaultPrevented)
    }
    document.addEventListener('keydown', listener)
    await user.tab()
    await user.tab({ shift: true })
    document.removeEventListener('keydown', listener)
    expect(document.activeElement).toBe(before)
    // Tab の既定の動きも止め、ブラウザがフォーカスをダイアログの外へ移さないようにする
    expect(prevented).toEqual([true, true])
    held.release()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('編集', () => {
  const tasks = () => [
    task({
      id: '1',
      title: 'A',
      description: '説明',
      dueDate: '2026-11-01',
      assigneeId: 'm9',
    }),
    task({ id: '2', title: 'B', assigneeId: 'm3' }),
  ]

  it('E-1、E-2、K-1：いまの値で開き、知らない担当者は「不明なメンバー」にする', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await openEdit(user, 'A')
    expect(screen.getByRole('dialog', { name: 'タスクを編集' })).toBeInTheDocument()
    expect(field('タイトル')).toHaveValue('A')
    expect(field('タイトル')).toHaveFocus()
    expect(field('説明')).toHaveValue('説明')
    expect(field('期限')).toHaveValue('2026-11-01')
    const assignee = field('担当者') as HTMLSelectElement
    expect(Array.from(assignee.options).map((o) => o.text)).toEqual([
      '担当なし',
      '山田 太郎',
      'no-name@example.com',
      '佐藤 花子',
      '不明なメンバー',
    ])
    expect(assignee.selectedOptions[0].text).toBe('不明なメンバー')
  })

  it('E-1：知っている担当者なら「不明なメンバー」を足さない', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await openEdit(user, 'B')
    const assignee = field('担当者') as HTMLSelectElement
    expect(assignee.options).toHaveLength(4)
    expect(assignee.selectedOptions[0].text).toBe('佐藤 花子')
    expect(field('期限')).toHaveValue('')
  })

  it('E-3、E-4、E-5、K-2：変えなくても 4 つを送り、過去の期限もそのままなら通す', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    await openEdit(user, 'A')
    await user.click(saveButton())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(server.requests.at(-1)).toEqual({
      method: 'PATCH',
      path: '/api/tasks/1',
      body: { title: 'A', description: '説明', dueDate: '2026-11-01', assigneeId: 'm9' },
    })
    expect(screen.getByRole('status')).toHaveTextContent('タスクを更新しました。')
    expect(menuButton('A')).toHaveFocus()
  })

  it('E-3：期限を変えて今日より前ならエラー', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    await openEdit(user, 'A')
    await user.clear(field('期限'))
    await user.type(field('期限'), '2026-11-02')
    await user.click(saveButton())
    expect(field('期限')).toHaveAccessibleDescription('期限は今日以降の日付を入力してください。')
    expect(server.count('PATCH')).toBe(0)
  })

  it('E-5、K-2：表示を変えて並べ直し、変えたあとのタイトルのメニューにフォーカスを戻す', async () => {
    const { user, server } = await renderApp({ url: '/?sort=title', tasks: tasks() })
    await openEdit(user, 'A')
    await user.clear(field('タイトル'))
    await user.type(field('タイトル'), 'C')
    await user.clear(field('期限'))
    await user.selectOptions(field('担当者'), '担当なし')
    await user.click(saveButton())
    await waitFor(() => expect(titles()).toEqual(['B', 'C']))
    expect(server.requests.at(-1)!.body).toEqual({
      title: 'C',
      description: '説明',
      dueDate: null,
      assigneeId: null,
    })
    expect(within(item('C')).getByText('担当なし')).toBeInTheDocument()
    expect(menuButton('C')).toHaveFocus()
  })

  it('K-2：編集で絞り込みに合わなくなったら「タスクを追加」にフォーカスを移す', async () => {
    const { user } = await renderApp({ url: '/?q=A', tasks: tasks() })
    await openEdit(user, 'A')
    await user.clear(field('タイトル'))
    await user.type(field('タイトル'), 'Z{Enter}')
    await screen.findByText('条件に合うタスクはありません。')
    expect(addButton()).toHaveFocus()
  })

  it('K-2：「キャンセル」でメニューを開くボタンにフォーカスを戻す', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await openEdit(user, 'B')
    await user.click(cancelButton())
    expect(menuButton('B')).toHaveFocus()
  })

  it('E-6、K-4：404 なら閉じて、エラーを出し、再取得する', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    server.reply('PATCH', '/api/tasks/1', errorResponse(404))
    await openEdit(user, 'A')
    await user.click(saveButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('このタスクは既に削除されています。')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(addButton()).toHaveFocus()
    await waitFor(() => expect(server.count('GET', '/api/tasks')).toBe(2))
  })

  it('P-2：編集で 500 なら、ダイアログの中にエラーを出す', async () => {
    const { user, server } = await renderApp({ tasks: tasks() })
    server.reply('PATCH', '/api/tasks/1', errorResponse(500))
    await openEdit(user, 'A')
    await user.click(saveButton())
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(
      '保存に失敗しました。時間をおいて再度お試しください。',
    )
  })
})
