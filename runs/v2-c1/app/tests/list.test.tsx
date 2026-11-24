import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { listedTitles, makeTask, setup, taskItem, taskList } from './helpers'

const at = (minute: number) => new Date(Date.UTC(2026, 9, 1, 0, minute)).toISOString()

describe('一覧の表示', () => {
  it('タスク 1 件に、チェックボックス、タイトル、状態、期限、担当、ボタンを表示する。説明は表示しない', async () => {
    await setup({
      tasks: [makeTask({ title: '牛乳を買う', description: '低脂肪', dueDate: '2026-12-01', assigneeId: 'm1' })],
    })
    const item = taskItem('牛乳を買う')
    expect(within(taskList()).getAllByRole('listitem')).toHaveLength(1)
    expect(within(item).getByRole('checkbox', { name: '牛乳を買う を選択' })).not.toBeChecked()
    expect(within(item).getByText('未着手')).toBeInTheDocument()
    expect(within(item).getByText('期限 2026/12/01')).toBeInTheDocument()
    expect(within(item).getByText('あと 7 日')).toBeInTheDocument()
    expect(within(item).getByText('担当 山田 太郎')).toBeInTheDocument()
    expect(within(item).getByRole('button', { name: '着手する' })).toBeInTheDocument()
    expect(within(item).getByRole('button', { name: '牛乳を買う のメニュー' })).toBeInTheDocument()
    expect(screen.queryByText('低脂肪')).not.toBeInTheDocument()
  })

  it('L-6〜L-15：期限、期限の注意、担当', async () => {
    await setup({
      tasks: [
        makeTask({ title: 'overdue', dueDate: '2026-11-21', assigneeId: 'm2' }),
        makeTask({ title: 'today', dueDate: '2026-11-24', status: 'doing', assigneeId: 'm9' }),
        makeTask({ title: 'soon', dueDate: '2026-11-25' }),
        makeTask({ title: 'later', dueDate: '2026-12-02' }),
        makeTask({ title: 'done', dueDate: '2026-11-01', status: 'done' }),
        makeTask({ title: 'none' }),
      ],
    })
    const overdue = taskItem('overdue')
    expect(within(overdue).getByText('期限 2026/11/21')).toBeInTheDocument()
    expect(within(overdue).getByText('期限切れ')).toBeInTheDocument()
    expect(within(overdue).getByText('3 日超過')).toBeInTheDocument()
    expect(within(overdue).getByText('担当 no-name@example.com')).toBeInTheDocument()

    expect(within(taskItem('today')).getByText('今日まで')).toBeInTheDocument()
    expect(within(taskItem('today')).getByText('担当 不明なメンバー')).toBeInTheDocument()
    expect(within(taskItem('soon')).getByText('あと 1 日')).toBeInTheDocument()

    for (const title of ['later', 'done', 'none']) {
      const item = taskItem(title)
      expect(within(item).queryByText(/期限切れ|今日まで|あと \d+ 日|\d+ 日超過/)).not.toBeInTheDocument()
    }
    expect(within(taskItem('none')).getByText('期限なし')).toBeInTheDocument()
    expect(within(taskItem('none')).getByText('担当なし')).toBeInTheDocument()
  })

  it('S-1：状態ごとのボタン', async () => {
    await setup({
      tasks: [
        makeTask({ title: 'todo', status: 'todo' }),
        makeTask({ title: 'doing', status: 'doing' }),
        makeTask({ title: 'done', status: 'done' }),
      ],
    })
    const names = (title: string) =>
      within(taskItem(title))
        .getAllByRole('button')
        .map((b) => b.textContent)
    expect(names('todo')).toEqual(['着手する', '⋯'])
    expect(names('doing')).toEqual(['完了にする', '未着手に戻す', '⋯'])
    expect(names('done')).toEqual(['進行中に戻す', '⋯'])
    expect(within(taskItem('doing')).getByText('進行中')).toBeInTheDocument()
    expect(within(taskItem('done')).getByText('完了')).toBeInTheDocument()
  })
})

describe('並び順', () => {
  const tasks = () => [
    makeTask({ id: 'a', title: 'beta', dueDate: '2026-12-01', createdAt: at(1) }),
    makeTask({ id: 'b', title: 'Alpha', dueDate: null, createdAt: at(2) }),
    makeTask({ id: 'c', title: 'alpha', dueDate: '2026-12-01', createdAt: at(3) }),
    makeTask({ id: 'd', title: 'Gamma', dueDate: '2026-11-30', createdAt: at(4) }),
  ]

  it('O-1〜O-3、O-5：選ぶたびにすぐ並べ替える', async () => {
    const { user } = await setup({ tasks: tasks() })
    const sort = screen.getByLabelText('並び順')
    expect(sort).toHaveDisplayValue('期限の早い順')
    expect(listedTitles()).toEqual(['Gamma', 'alpha', 'beta', 'Alpha'])

    await user.selectOptions(sort, '作成の新しい順')
    expect(listedTitles()).toEqual(['Gamma', 'alpha', 'Alpha', 'beta'])

    await user.selectOptions(sort, 'タイトル順')
    expect(listedTitles()).toEqual(['alpha', 'Alpha', 'beta', 'Gamma'])
  })

  it('O-5：追加したあとも選んだ並び順で並べる', async () => {
    const { user } = await setup({ tasks: tasks(), url: '/?sort=title' })
    await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
    await user.type(screen.getByLabelText('タイトル'), 'b{Enter}')
    await screen.findByText('タスクを追加しました。')
    expect(listedTitles()).toEqual(['alpha', 'Alpha', 'b', 'beta', 'Gamma'])
  })
})

describe('絞り込み', () => {
  const tasks = () => [
    makeTask({ title: 'Write report', status: 'todo' }),
    makeTask({ title: 'Review REPORT', status: 'doing' }),
    makeTask({ title: 'Lunch', status: 'done' }),
  ]

  it('F-1、F-4：状態で絞り込み、件数を変える', async () => {
    const { user } = await setup({ tasks: tasks() })
    const status = screen.getByLabelText('状態')
    expect(status).toHaveDisplayValue('すべて')
    expect(within(status).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'すべて',
      '未着手',
      '進行中',
      '完了',
    ])
    expect(screen.getByText('3 件')).toBeInTheDocument()
    await user.selectOptions(status, '進行中')
    expect(listedTitles()).toEqual(['Review REPORT'])
    expect(screen.getByText('1 件')).toBeInTheDocument()
  })

  it('F-2、F-3：キーワードは前後の空白を除き、大文字と小文字を区別しない', async () => {
    const { user } = await setup({ tasks: tasks() })
    const keyword = screen.getByLabelText('キーワード')
    await user.type(keyword, '  report ')
    expect(listedTitles().sort()).toEqual(['Review REPORT', 'Write report'])
    expect(screen.getByText('2 件')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('状態'), '未着手')
    expect(listedTitles()).toEqual(['Write report'])

    await user.clear(keyword)
    await user.type(keyword, '   ')
    expect(listedTitles()).toEqual(['Write report'])
    await user.selectOptions(screen.getByLabelText('状態'), 'すべて')
    expect(listedTitles()).toHaveLength(3)
  })

  it('F-5：合うタスクがなければ「条件に合うタスクはありません。」', async () => {
    const { user } = await setup({ tasks: tasks() })
    await user.type(screen.getByLabelText('キーワード'), 'zzz')
    expect(screen.getByText('条件に合うタスクはありません。')).toBeInTheDocument()
    expect(screen.getByText('0 件')).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('表示中をすべて選択')).not.toBeInTheDocument()
  })

  it('F-6：状態の変更のあとも絞り込みを保ち、合わなくなったタスクを外す', async () => {
    const { user } = await setup({ tasks: tasks(), url: '/?status=todo' })
    await user.click(screen.getByRole('button', { name: '着手する' }))
    await screen.findByText('条件に合うタスクはありません。')
    expect(screen.getByLabelText('状態')).toHaveDisplayValue('未着手')
  })
})

describe('URL のクエリ', () => {
  it('Q-1、Q-2：変えるたびに履歴を増やさずにクエリを変える。ほかのパラメータは残す', async () => {
    const { user } = await setup({ tasks: [makeTask()], url: '/?foo=1' })
    const length = window.history.length

    await user.selectOptions(screen.getByLabelText('状態'), '完了')
    expect(window.location.search).toBe('?foo=1&status=done')
    await user.type(screen.getByLabelText('キーワード'), ' a b')
    expect(new URLSearchParams(window.location.search).get('q')).toBe(' a b')
    await user.selectOptions(screen.getByLabelText('並び順'), '作成の新しい順')
    expect(new URLSearchParams(window.location.search).get('sort')).toBe('created')
    await user.selectOptions(screen.getByLabelText('並び順'), 'タイトル順')
    expect(new URLSearchParams(window.location.search).get('sort')).toBe('title')

    await user.selectOptions(screen.getByLabelText('状態'), 'すべて')
    await user.clear(screen.getByLabelText('キーワード'))
    await user.selectOptions(screen.getByLabelText('並び順'), '期限の早い順')
    expect(window.location.pathname).toBe('/')
    expect(window.location.search).toBe('?foo=1')
    expect(window.history.length).toBe(length)
  })

  it('Q-3：開いたときにクエリで初期値を決める', async () => {
    await setup({
      tasks: [makeTask({ title: 'apple', status: 'doing' }), makeTask({ title: 'Apricot', status: 'doing' })],
      url: '/?status=doing&q=%20ap&sort=title',
    })
    expect(screen.getByLabelText('状態')).toHaveDisplayValue('進行中')
    expect(screen.getByLabelText('キーワード')).toHaveValue(' ap')
    expect(screen.getByLabelText('並び順')).toHaveDisplayValue('タイトル順')
    expect(listedTitles()).toEqual(['apple', 'Apricot'])
  })

  it('Q-4：決まりの形でなければ、履歴を増やさずに直す', async () => {
    const length = window.history.length
    await setup({ tasks: [makeTask()], url: '/?status=all&x=1&sort=due&q=&status=todo&q=k&sort=bad' })
    expect(screen.getByLabelText('状態')).toHaveDisplayValue('すべて')
    expect(screen.getByLabelText('並び順')).toHaveDisplayValue('期限の早い順')
    expect(screen.getByLabelText('キーワード')).toHaveValue('')
    expect(window.location.search).toBe('?x=1')
    expect(window.history.length).toBe(length)
  })

  it('Q-4：重複したパラメータは最初の値を使う', async () => {
    await setup({ tasks: [makeTask()], url: '/?sort=created&q=a&sort=title&q=b' })
    expect(screen.getByLabelText('並び順')).toHaveDisplayValue('作成の新しい順')
    expect(screen.getByLabelText('キーワード')).toHaveValue('a')
    expect(window.location.search).toBe('?sort=created&q=a')
  })
})
