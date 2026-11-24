import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { getItem, getItems, hasExactText, makeTask, renderApp, shownTitles } from './helpers'

describe('一覧の表示', () => {
  it('タスク 1 件が listitem 1 つになる', async () => {
    await renderApp()
    expect(getItems()).toHaveLength(7)
  })

  it('L-5: 期限の早い順。期限なしは後ろ。同じ期限どうし、期限なしどうしは作成の新しい順', async () => {
    await renderApp()
    expect(shownTitles()).toEqual([
      '議事録をまとめる',
      '古い資料を片付ける',
      '請求書を送る',
      'Release notes を書く',
      'デザインの確認',
      '来月の予定を立てる',
      '備品を注文する',
    ])
  })

  it('タイトル、状態の表示名、期限、担当を、それぞれその文言だけの要素で表示する。説明は表示しない', async () => {
    await renderApp()
    const item = getItem('議事録をまとめる')
    for (const text of ['議事録をまとめる', '未着手', '期限 2026/11/21', '期限切れ', '担当 山田 太郎']) {
      expect(hasExactText(item, text)).toBe(true)
    }
    expect(within(item).queryByText(/先週の定例の議事録/)).not.toBeInTheDocument()
    expect(screen.queryByText(/先週の定例の議事録/)).not.toBeInTheDocument()
  })

  it.each([
    ['請求書を送る', '進行中'],
    ['備品を注文する', '完了'],
    ['来月の予定を立てる', '未着手'],
  ])('状態の表示名: %s は「%s」', async (title, label) => {
    await renderApp()
    expect(hasExactText(getItem(title), label)).toBe(true)
  })

  it('L-6: 期限があれば「期限 YYYY/MM/DD」、なければ「期限なし」', async () => {
    await renderApp()
    expect(hasExactText(getItem('デザインの確認'), '期限 2026/11/29')).toBe(true)
    expect(hasExactText(getItem('備品を注文する'), '期限なし')).toBe(true)
  })

  it('L-7: 完了でなく、期限が今日より前なら「期限切れ」', async () => {
    await renderApp()
    const item = getItem('議事録をまとめる')
    expect(hasExactText(item, '期限切れ')).toBe(true)
    expect(within(item).queryByText('今日まで')).not.toBeInTheDocument()
  })

  it('L-8: 完了でなく、期限が今日なら「今日まで」', async () => {
    await renderApp()
    const item = getItem('請求書を送る')
    expect(hasExactText(item, '今日まで')).toBe(true)
    expect(within(item).queryByText('期限切れ')).not.toBeInTheDocument()
  })

  it('L-9: 完了、期限が明日以降、期限なしのタスクには、期限の注意を出さない', async () => {
    await renderApp({
      tasks: [
        makeTask({ id: '1', title: '完了で過去', status: 'done', dueDate: '2026-11-01' }),
        makeTask({ id: '2', title: '完了で今日', status: 'done', dueDate: '2026-11-24' }),
        makeTask({ id: '3', title: '明日', status: 'doing', dueDate: '2026-11-25' }),
        makeTask({ id: '4', title: '期限なし', dueDate: null }),
      ],
    })
    expect(screen.queryByText('期限切れ')).not.toBeInTheDocument()
    expect(screen.queryByText('今日まで')).not.toBeInTheDocument()
  })

  it('L-10〜L-13: 担当の表示', async () => {
    await renderApp()
    expect(hasExactText(getItem('備品を注文する'), '担当なし')).toBe(true)
    expect(hasExactText(getItem('議事録をまとめる'), '担当 山田 太郎')).toBe(true)
    expect(hasExactText(getItem('請求書を送る'), '担当 no-name@example.com')).toBe(true)
    expect(hasExactText(getItem('デザインの確認'), '担当 不明なメンバー')).toBe(true)
  })

  it('件数はその文言だけの要素で表示する', async () => {
    await renderApp()
    expect(hasExactText(document.body, '7 件')).toBe(true)
  })

  it('メニューを開くボタンの名前は「{タイトル} のメニュー」', async () => {
    await renderApp()
    const button = within(getItem('Release notes を書く')).getByRole('button', {
      name: 'Release notes を書く のメニュー',
    })
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })
})
