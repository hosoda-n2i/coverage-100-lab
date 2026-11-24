import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { openMenu, renderApp, taskItem } from './helpers/app'
import { startServer } from './helpers/server'

describe('メニュー', () => {
  it('M-1：メニューを開くと「編集」「削除」を表示する', async () => {
    startServer()
    const { user } = await renderApp()
    const button = screen.getByRole('button', { name: '議事録をまとめる のメニュー' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveAttribute('aria-haspopup', 'menu')

    const menu = await openMenu(user, '議事録をまとめる')
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['編集', '削除'])
    expect(within(taskItem('議事録をまとめる')).getByRole('menu')).toBe(menu)
    expect(within(menu).getByRole('menuitem', { name: '編集' })).toHaveFocus()
  })

  it('M-2：同じボタンをもう一度押すと閉じる', async () => {
    startServer()
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    await user.click(screen.getByRole('button', { name: '議事録をまとめる のメニュー' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('M-2：Esc キーで閉じ、メニューのボタンにフォーカスを戻す', async () => {
    startServer()
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '議事録をまとめる のメニュー' })).toHaveFocus()
  })

  it('M-2：ほかのキーでは閉じない', async () => {
    startServer()
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    await user.keyboard('a')
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })

  it('M-2：外をクリックすると閉じる', async () => {
    startServer()
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    await user.click(screen.getByRole('heading', { level: 1 }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('M-2：外をクリックしたときは、クリックした要素の操作もそのまま行う', async () => {
    startServer()
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'タスクを追加' })).toBeInTheDocument()
  })

  it('M-2：外の入力欄をクリックすると、閉じたうえでその入力欄に入力できる', async () => {
    startServer()
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    await user.click(screen.getByLabelText('キーワード'))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await user.keyboard('請求')
    expect(screen.getByText('1 件')).toBeInTheDocument()
  })

  it('M-2：同じタスクの状態を変えるボタンを押すと、閉じたうえで状態を変える', async () => {
    startServer()
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    await user.click(within(taskItem('議事録をまとめる')).getByRole('button', { name: '着手する' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(await within(taskItem('議事録をまとめる')).findByText('進行中')).toBeInTheDocument()
  })

  it('メニューの中をクリックしても閉じない', async () => {
    startServer()
    const { user } = await renderApp()
    const menu = await openMenu(user, '議事録をまとめる')
    fireEvent.click(menu)
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })

  it('M-3：ほかのタスクのメニューを開くと、開いていたメニューは閉じる', async () => {
    startServer()
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    await user.click(screen.getByRole('button', { name: '請求書を送る のメニュー' }))
    expect(screen.getAllByRole('menu')).toHaveLength(1)
    expect(within(taskItem('請求書を送る')).getByRole('menu')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '議事録をまとめる のメニュー' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
  })

  it('M-4：項目を選ぶとメニューを閉じる', async () => {
    startServer()
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    await user.click(screen.getByRole('menuitem', { name: '編集' }))
    // 背後は aria-hidden になるので、hidden の要素も含めて確かめる（背後のメニューはダイアログ越しに見える）
    expect(screen.queryByRole('menu', { hidden: true })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '議事録をまとめる のメニュー', hidden: true })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    await user.click(screen.getByRole('button', { name: 'キャンセル' }))

    await openMenu(user, '議事録をまとめる')
    await user.click(screen.getByRole('menuitem', { name: '削除' }))
    expect(screen.queryByRole('menu', { hidden: true })).not.toBeInTheDocument()
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  it('上下の矢印キーで項目を移るとき、キーの既定の動作（ページのスクロール）を取り消す', async () => {
    startServer()
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    const edit = screen.getByRole('menuitem', { name: '編集' })
    const del = screen.getByRole('menuitem', { name: '削除' })
    expect(fireEvent.keyDown(edit, { key: 'ArrowDown' })).toBe(false)
    expect(del).toHaveFocus()
    expect(fireEvent.keyDown(del, { key: 'ArrowUp' })).toBe(false)
    expect(edit).toHaveFocus()
    expect(fireEvent.keyDown(edit, { key: 'Tab' })).toBe(true)
  })

  it('上下の矢印キーで項目を移る', async () => {
    startServer()
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    const edit = screen.getByRole('menuitem', { name: '編集' })
    const del = screen.getByRole('menuitem', { name: '削除' })
    await user.keyboard('{ArrowDown}')
    expect(del).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(edit).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(del).toHaveFocus()
    await user.keyboard('{Tab}')
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })

  it('キーボードで項目を選べる', async () => {
    startServer()
    const { user } = await renderApp()
    screen.getByRole('button', { name: '議事録をまとめる のメニュー' }).focus()
    await user.keyboard('{Enter}')
    await user.keyboard('{ArrowDown}{Enter}')
    expect(screen.getByRole('alertdialog', { name: 'タスクを削除' })).toBeInTheDocument()
  })
})
