import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { task } from './helpers/data'
import { item, renderApp, taskList, titles } from './helpers/render'

const texts = (title: string) =>
  Array.from(item(title).querySelectorAll('span'))
    .filter((el) => el.children.length === 0)
    .map((el) => el.textContent)

describe('一覧の表示', () => {
  it('タスク 1 件の表示。説明は出さない', async () => {
    await renderApp({
      tasks: [
        task({
          title: '議事録',
          description: '説明の文',
          status: 'doing',
          dueDate: '2026-11-20',
          assigneeId: 'm1',
        }),
      ],
    })
    expect(texts('議事録')).toEqual(['議事録', '進行中', '期限 2026/11/20', '期限切れ', '4 日超過', '担当 山田 太郎'])
    expect(screen.queryByText('説明の文')).not.toBeInTheDocument()
    const row = within(item('議事録'))
    expect(row.getByRole('checkbox', { name: '議事録 を選択' })).not.toBeChecked()
    expect(row.getByRole('button', { name: '議事録 のメニュー' })).toBeInTheDocument()
    expect(within(taskList()).getAllByRole('listitem')).toHaveLength(1)
  })

  it('L-6〜L-15：期限、期限の注意、担当', async () => {
    await renderApp({
      tasks: [
        task({ title: '今日', dueDate: '2026-11-24', assigneeId: 'm2' }),
        task({ title: '明日', dueDate: '2026-11-25', assigneeId: 'm9' }),
        task({ title: '7日後', dueDate: '2026-12-01' }),
        task({ title: '8日後', dueDate: '2026-12-02' }),
        task({ title: '昨日', dueDate: '2026-11-23' }),
        task({ title: '完了', status: 'done', dueDate: '2026-11-01' }),
        task({ title: 'なし' }),
      ],
    })
    expect(texts('今日')).toEqual(['今日', '未着手', '期限 2026/11/24', '今日まで', '担当 no-name@example.com'])
    expect(texts('明日')).toEqual(['明日', '未着手', '期限 2026/11/25', 'あと 1 日', '担当 不明なメンバー'])
    expect(texts('7日後')).toEqual(['7日後', '未着手', '期限 2026/12/01', 'あと 7 日', '担当なし'])
    expect(texts('8日後')).toEqual(['8日後', '未着手', '期限 2026/12/02', '担当なし'])
    expect(texts('昨日')).toEqual(['昨日', '未着手', '期限 2026/11/23', '期限切れ', '1 日超過', '担当なし'])
    expect(texts('完了')).toEqual(['完了', '完了', '期限 2026/11/01', '担当なし'])
    expect(texts('なし')).toEqual(['なし', '未着手', '期限なし', '担当なし'])
  })

  it('S-1：状態ごとのボタン', async () => {
    await renderApp({
      tasks: [task({ title: 'T' }), task({ title: 'D', status: 'doing' }), task({ title: 'F', status: 'done' })],
    })
    const buttons = (title: string) =>
      within(item(title))
        .getAllByRole('button')
        .map((b) => b.textContent)
    expect(buttons('T')).toEqual(['着手する', '⋯'])
    expect(buttons('D')).toEqual(['完了にする', '未着手に戻す', '⋯'])
    expect(buttons('F')).toEqual(['進行中に戻す', '⋯'])
  })
})

describe('並び順', () => {
  const tasks = () => [
    task({ id: '1', title: 'banana', dueDate: '2026-12-10', createdAt: '2026-11-01T00:00:00.000Z' }),
    task({ id: '2', title: 'Apple', dueDate: null, createdAt: '2026-11-02T00:00:00.000Z' }),
    task({ id: '3', title: 'cherry', dueDate: '2026-12-01', createdAt: '2026-11-03T00:00:00.000Z' }),
    task({ id: '4', title: 'apple', dueDate: '2026-12-10', createdAt: '2026-11-04T00:00:00.000Z' }),
    task({ id: '5', title: 'Date', dueDate: null, createdAt: '2026-11-05T00:00:00.000Z' }),
  ]

  it('L-5、O-1：期限の早い順。期限のないものは後ろ、同じ期限は作成の新しい順', async () => {
    await renderApp({ tasks: tasks() })
    expect(titles()).toEqual(['cherry', 'apple', 'banana', 'Date', 'Apple'])
  })

  it('O-2、O-3、O-5：選ぶたびにすぐ並べ替える', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    const sort = screen.getByRole('combobox', { name: '並び順' })
    await user.selectOptions(sort, '作成の新しい順')
    expect(titles()).toEqual(['Date', 'apple', 'cherry', 'Apple', 'banana'])
    await user.selectOptions(sort, 'タイトル順')
    expect(titles()).toEqual(['apple', 'Apple', 'banana', 'cherry', 'Date'])
  })
})

describe('絞り込み', () => {
  const tasks = () => [
    task({ title: 'Write Report', status: 'todo' }),
    task({ title: 'report の確認', status: 'doing' }),
    task({ title: '買い物', status: 'done' }),
  ]

  it('F-1〜F-4：状態とキーワードで絞り込み、件数を変える', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    expect(screen.getByText('3 件')).toBeInTheDocument()
    await user.selectOptions(screen.getByRole('combobox', { name: '状態' }), '完了')
    expect(titles()).toEqual(['買い物'])
    expect(screen.getByText('1 件')).toBeInTheDocument()
    await user.selectOptions(screen.getByRole('combobox', { name: '状態' }), 'すべて')
    await user.type(screen.getByRole('textbox', { name: 'キーワード' }), '  REPORT ')
    expect(titles()).toEqual(['report の確認', 'Write Report'])
    expect(screen.getByText('2 件')).toBeInTheDocument()
    await user.selectOptions(screen.getByRole('combobox', { name: '状態' }), '未着手')
    expect(titles()).toEqual(['Write Report'])
  })

  it('F-2：空白だけのキーワードでは絞り込まない', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await user.type(screen.getByRole('textbox', { name: 'キーワード' }), '   ')
    expect(titles()).toHaveLength(3)
  })

  it('F-5：合うタスクがなければ「条件に合うタスクはありません。」', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await user.type(screen.getByRole('textbox', { name: 'キーワード' }), 'zzz')
    expect(screen.getByText('条件に合うタスクはありません。')).toBeInTheDocument()
    expect(screen.getByText('0 件')).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByText('タスクはまだありません。')).not.toBeInTheDocument()
  })
})
