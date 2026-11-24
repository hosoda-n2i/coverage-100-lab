import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp, taskItem, visibleTitles } from './helpers/app'
import { dayOffset, makeTask } from './helpers/fixtures'
import { startServer } from './helpers/server'

/** タスク 1 件の表示を、要素ごとの文字の並びで返す（ボタンを除く） */
function itemTexts(title: string): string[] {
  const item = taskItem(title)
  return Array.from(item.querySelectorAll('h2, span')).map((el) => el.textContent ?? '')
}

describe('一覧の表示', () => {
  it('L-5：期限の早い順。期限なしはあと。同じ期限どうし・期限なしどうしは作成日時の新しい順', async () => {
    startServer({
      tasks: [
        makeTask({ title: '期限なし・古い', dueDate: null, createdAt: '2026-01-01T00:00:00.000Z' }),
        makeTask({ title: '期限遅い', dueDate: '2030-05-01', createdAt: '2026-01-02T00:00:00.000Z' }),
        makeTask({ title: '期限早い・古い', dueDate: '2030-01-01', createdAt: '2026-01-03T00:00:00.000Z' }),
        makeTask({ title: '期限なし・新しい', dueDate: null, createdAt: '2026-01-04T00:00:00.000Z' }),
        makeTask({ title: '期限早い・新しい', dueDate: '2030-01-01', createdAt: '2026-01-05T00:00:00.000Z' }),
        makeTask({ title: '期限過去', dueDate: '2020-12-31', createdAt: '2026-01-06T00:00:00.000Z' }),
      ],
    })
    await renderApp()
    expect(visibleTitles()).toEqual([
      '期限過去',
      '期限早い・新しい',
      '期限早い・古い',
      '期限遅い',
      '期限なし・新しい',
      '期限なし・古い',
    ])
  })

  it('L-5：作成日時は時刻まで比べる', async () => {
    startServer({
      tasks: [
        makeTask({ title: '朝', createdAt: '2026-03-01T01:00:00.000Z' }),
        makeTask({ title: '夜', createdAt: '2026-03-01T13:00:00.000Z' }),
        makeTask({ title: '昼', createdAt: '2026-03-01T05:30:00.000Z' }),
      ],
    })
    await renderApp()
    expect(visibleTitles()).toEqual(['夜', '昼', '朝'])
  })

  it('タスク 1 件にタイトル、状態、期限、期限の注意、担当を、それぞれ 1 つの要素で表示する', async () => {
    startServer()
    await renderApp()
    expect(itemTexts('議事録をまとめる')).toEqual([
      '議事録をまとめる',
      '未着手',
      `期限 ${dayOffset(-3).replaceAll('-', '/')}`,
      '期限切れ',
      '担当 山田 太郎',
    ])
    const item = taskItem('議事録をまとめる')
    expect(within(item).getByText('議事録をまとめる')).toBeInTheDocument()
    expect(within(item).getByText('期限切れ')).toBeInTheDocument()
    expect(within(item).getByRole('button', { name: '議事録をまとめる のメニュー' })).toBeInTheDocument()
  })

  it('L-6：期限は「期限 YYYY/MM/DD」、なければ「期限なし」', async () => {
    startServer({
      tasks: [
        makeTask({ title: 'A', dueDate: '2099-12-01' }),
        makeTask({ title: 'B', dueDate: null }),
      ],
    })
    await renderApp()
    expect(within(taskItem('A')).getByText('期限 2099/12/01')).toBeInTheDocument()
    expect(within(taskItem('B')).getByText('期限なし')).toBeInTheDocument()
  })

  it('L-7〜L-9：期限の注意', async () => {
    startServer({
      tasks: [
        makeTask({ title: '昨日・未着手', status: 'todo', dueDate: dayOffset(-1) }),
        makeTask({ title: '昨日・進行中', status: 'doing', dueDate: dayOffset(-1) }),
        makeTask({ title: '昨日・完了', status: 'done', dueDate: dayOffset(-1) }),
        makeTask({ title: '今日・未着手', status: 'todo', dueDate: dayOffset(0) }),
        makeTask({ title: '今日・進行中', status: 'doing', dueDate: dayOffset(0) }),
        makeTask({ title: '今日・完了', status: 'done', dueDate: dayOffset(0) }),
        makeTask({ title: '明日・未着手', status: 'todo', dueDate: dayOffset(1) }),
        makeTask({ title: '期限なし・未着手', status: 'todo', dueDate: null }),
      ],
    })
    await renderApp()
    const warnings = (title: string) =>
      ['期限切れ', '今日まで'].filter((w) => within(taskItem(title)).queryByText(w) !== null)
    expect(warnings('昨日・未着手')).toEqual(['期限切れ'])
    expect(warnings('昨日・進行中')).toEqual(['期限切れ'])
    expect(warnings('昨日・完了')).toEqual([])
    expect(warnings('今日・未着手')).toEqual(['今日まで'])
    expect(warnings('今日・進行中')).toEqual(['今日まで'])
    expect(warnings('今日・完了')).toEqual([])
    expect(warnings('明日・未着手')).toEqual([])
    expect(warnings('期限なし・未着手')).toEqual([])
  })

  it('L-10〜L-13：担当', async () => {
    startServer()
    await renderApp()
    expect(within(taskItem('備品を注文する')).getByText('担当なし')).toBeInTheDocument()
    expect(within(taskItem('議事録をまとめる')).getByText('担当 山田 太郎')).toBeInTheDocument()
    expect(within(taskItem('請求書を送る')).getByText('担当 no-name@example.com')).toBeInTheDocument()
    expect(within(taskItem('デザインの確認')).getByText('担当 不明なメンバー')).toBeInTheDocument()
  })

  it('状態の表示名', async () => {
    startServer()
    await renderApp()
    expect(within(taskItem('議事録をまとめる')).getByText('未着手')).toBeInTheDocument()
    expect(within(taskItem('請求書を送る')).getByText('進行中')).toBeInTheDocument()
    expect(within(taskItem('備品を注文する')).getByText('完了')).toBeInTheDocument()
  })

  it('S-1：状態を変えるボタン', async () => {
    startServer()
    await renderApp()
    const buttons = (title: string) =>
      within(taskItem(title))
        .getAllByRole('button')
        .map((b) => b.textContent)
        .filter((t) => t !== '…')
    expect(buttons('議事録をまとめる')).toEqual(['着手する'])
    expect(buttons('請求書を送る')).toEqual(['完了にする', '未着手に戻す'])
    expect(buttons('備品を注文する')).toEqual(['進行中に戻す'])
  })

  it('一覧の中の listitem はタスクだけ', async () => {
    startServer()
    await renderApp()
    const list = screen.getByRole('list', { name: 'タスク一覧' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(7)
  })
})
