import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { getCount, renderApp, shownTitles } from './helpers'

describe('絞り込み', () => {
  it('F-1: 「状態」で選んだ状態のタスクだけを表示する', async () => {
    const { user } = await renderApp()
    const status = screen.getByLabelText('状態')

    await user.selectOptions(status, '進行中')
    expect(shownTitles()).toEqual(['請求書を送る', 'Release notes を書く'])
    expect(getCount()).toHaveTextContent(/^2 件$/)

    await user.selectOptions(status, '完了')
    expect(shownTitles()).toEqual(['古い資料を片付ける', '備品を注文する'])

    await user.selectOptions(status, '未着手')
    expect(shownTitles()).toEqual(['議事録をまとめる', 'デザインの確認', '来月の予定を立てる'])

    await user.selectOptions(status, 'すべて')
    expect(shownTitles()).toHaveLength(7)
  })

  it('F-2: 前後の空白を除いたキーワードをタイトルに含むタスクだけを表示する。大文字と小文字は区別しない', async () => {
    const { user } = await renderApp()
    const keyword = screen.getByLabelText('キーワード')

    await user.type(keyword, '  RELEASE  ')
    expect(shownTitles()).toEqual(['Release notes を書く'])
    expect(getCount()).toHaveTextContent(/^1 件$/)

    await user.clear(keyword)
    await user.type(keyword, '資料')
    expect(shownTitles()).toEqual(['古い資料を片付ける'])
  })

  it('F-2: キーワードが空、または空白だけなら絞り込まない', async () => {
    const { user } = await renderApp()
    const keyword = screen.getByLabelText('キーワード')
    await user.type(keyword, '   ')
    expect(shownTitles()).toHaveLength(7)
    expect(getCount()).toHaveTextContent(/^7 件$/)
  })

  it('F-3: 両方を指定すると、両方に合うタスクだけを表示する', async () => {
    const { user } = await renderApp()
    await user.selectOptions(screen.getByLabelText('状態'), '未着手')
    await user.type(screen.getByLabelText('キーワード'), 'を')
    expect(shownTitles()).toEqual(['議事録をまとめる', '来月の予定を立てる'])
    expect(getCount()).toHaveTextContent(/^2 件$/)
  })

  it('F-4: 入力のたびにすぐ反映し、件数は絞り込んだあとの件数', async () => {
    const { user } = await renderApp()
    const keyword = screen.getByLabelText('キーワード')
    await user.type(keyword, '請')
    expect(getCount()).toHaveTextContent(/^1 件$/)
    await user.type(keyword, 'x')
    expect(getCount()).toHaveTextContent(/^0 件$/)
    await user.type(keyword, '{Backspace}')
    expect(getCount()).toHaveTextContent(/^1 件$/)
  })

  it('F-5: 絞り込みに合うタスクが 0 件なら「条件に合うタスクはありません。」と「0 件」を表示し、一覧は表示しない', async () => {
    const { user } = await renderApp()
    await user.selectOptions(screen.getByLabelText('状態'), '完了')
    await user.type(screen.getByLabelText('キーワード'), 'デザイン')
    expect(screen.getByText('条件に合うタスクはありません。')).toBeInTheDocument()
    expect(getCount()).toHaveTextContent(/^0 件$/)
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByText('タスクはまだありません。')).not.toBeInTheDocument()
  })
})
