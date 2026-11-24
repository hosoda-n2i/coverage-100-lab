import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { openAddDialog, openDeleteDialog, openEditDialog, renderApp, visibleTitles } from './helpers/app'
import { makeTask } from './helpers/fixtures'
import { errorResponse, jsonResponse, startServer } from './helpers/server'

const ALL = [
  '議事録をまとめる',
  '古い資料を片付ける',
  '請求書を送る',
  'Release notes を書く',
  'デザインの確認',
  '来月の予定を立てる',
  '備品を注文する',
]

describe('絞り込み', () => {
  it('F-1：状態で絞り込む。件数は絞り込んだあとの件数（F-4）', async () => {
    startServer()
    const { user } = await renderApp()
    const select = screen.getByLabelText('状態')

    await user.selectOptions(select, '未着手')
    expect(visibleTitles()).toEqual(['議事録をまとめる', 'デザインの確認', '来月の予定を立てる'])
    expect(screen.getByText('3 件')).toBeInTheDocument()

    await user.selectOptions(select, '進行中')
    expect(visibleTitles()).toEqual(['請求書を送る', 'Release notes を書く'])
    expect(screen.getByText('2 件')).toBeInTheDocument()

    await user.selectOptions(select, '完了')
    expect(visibleTitles()).toEqual(['古い資料を片付ける', '備品を注文する'])

    await user.selectOptions(select, 'すべて')
    expect(visibleTitles()).toEqual(ALL)
    expect(screen.getByText('7 件')).toBeInTheDocument()
  })

  it('F-2：キーワードは前後の空白を除いてタイトルに含むものを探す。大文字と小文字は区別しない', async () => {
    startServer()
    const { user } = await renderApp()
    const input = screen.getByLabelText('キーワード')

    await user.type(input, '  release ')
    expect(visibleTitles()).toEqual(['Release notes を書く'])
    expect(screen.getByText('1 件')).toBeInTheDocument()

    await user.clear(input)
    await user.type(input, 'NOTES')
    expect(visibleTitles()).toEqual(['Release notes を書く'])

    await user.clear(input)
    await user.type(input, 'を')
    expect(visibleTitles()).toEqual([
      '議事録をまとめる',
      '古い資料を片付ける',
      '請求書を送る',
      'Release notes を書く',
      '来月の予定を立てる',
      '備品を注文する',
    ])
  })

  it('F-2：空、または空白だけなら絞り込まない', async () => {
    startServer()
    const { user } = await renderApp()
    const input = screen.getByLabelText('キーワード')
    await user.type(input, '   ')
    expect(visibleTitles()).toEqual(ALL)
    expect(screen.getByText('7 件')).toBeInTheDocument()
    await user.clear(input)
    expect(visibleTitles()).toEqual(ALL)
  })

  it('F-3：状態とキーワードの両方に合うものだけ', async () => {
    startServer()
    const { user } = await renderApp()
    await user.selectOptions(screen.getByLabelText('状態'), 'done')
    await user.type(screen.getByLabelText('キーワード'), '片付')
    expect(visibleTitles()).toEqual(['古い資料を片付ける'])
    expect(screen.getByText('1 件')).toBeInTheDocument()
  })

  it('F-5：合うタスクが 0 件なら「条件に合うタスクはありません。」と「0 件」。一覧は表示しない', async () => {
    startServer()
    const { user } = await renderApp()
    await user.type(screen.getByLabelText('キーワード'), '存在しない')
    expect(screen.getByText('条件に合うタスクはありません。')).toBeInTheDocument()
    expect(screen.getByText('0 件')).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByText('タスクはまだありません。')).not.toBeInTheDocument()
  })

  it('F-6：追加・編集・削除・状態の変更・再取得のあとも絞り込みを保つ', async () => {
    const server = startServer({
      tasks: [
        makeTask({ id: 'a', title: '買い物 A', status: 'todo' }),
        makeTask({ id: 'b', title: '買い物 B', status: 'doing' }),
        makeTask({ id: 'c', title: '掃除', status: 'todo' }),
      ],
    })
    const { user } = await renderApp()
    await user.selectOptions(screen.getByLabelText('状態'), 'todo')
    await user.type(screen.getByLabelText('キーワード'), '買い物')
    expect(visibleTitles()).toEqual(['買い物 A'])

    // 追加：状態は未着手で、キーワードに合う
    await openAddDialog(user)
    await user.type(screen.getByLabelText('タイトル'), '買い物 C')
    await user.click(screen.getByRole('button', { name: '保存' }))
    await screen.findByText('タスクを追加しました。')
    expect(visibleTitles()).toEqual(['買い物 C', '買い物 A'])

    // 編集：キーワードに合わなくなる
    await openEditDialog(user, '買い物 C')
    await user.clear(screen.getByLabelText('タイトル'))
    await user.type(screen.getByLabelText('タイトル'), '洗濯')
    await user.click(screen.getByRole('button', { name: '保存' }))
    await screen.findByText('タスクを更新しました。')
    expect(visibleTitles()).toEqual(['買い物 A'])

    // 状態の変更：未着手でなくなる
    await user.click(screen.getByRole('button', { name: '着手する' }))
    await screen.findByText('条件に合うタスクはありません。')
    expect(screen.getByLabelText('状態')).toHaveValue('todo')
    expect(screen.getByLabelText('キーワード')).toHaveValue('買い物')

    // 削除
    await user.selectOptions(screen.getByLabelText('状態'), 'all')
    expect(visibleTitles()).toEqual(['買い物 A', '買い物 B'])
    await openDeleteDialog(user, '買い物 A')
    await user.click(screen.getByRole('button', { name: '削除する' }))
    await screen.findByText('タスクを削除しました。')
    expect(visibleTitles()).toEqual(['買い物 B'])

    // 再取得：取り直した一覧（キーワードに合うものと合わないものを含む）にも絞り込みを当てる
    server.once('PATCH', '/api/tasks/b', () => errorResponse(409))
    server.once('GET', '/api/tasks', () =>
      jsonResponse(200, [
        makeTask({ id: 'b', title: '買い物 B', status: 'done' }),
        makeTask({ id: 'd', title: '買い物 D', status: 'todo', createdAt: '2026-02-01T00:00:00.000Z' }),
        makeTask({ id: 'e', title: '掃除 2', status: 'todo' }),
      ]),
    )
    await user.click(screen.getByRole('button', { name: '完了にする' }))
    await screen.findByRole('alert')
    await waitFor(() => expect(visibleTitles()).toEqual(['買い物 D', '買い物 B']))
    expect(screen.getByText('2 件')).toBeInTheDocument()
    expect(screen.getByLabelText('状態')).toHaveValue('all')
    expect(screen.getByLabelText('キーワード')).toHaveValue('買い物')
  })
})
