import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { getItem, getMenuButton, openMenu, renderApp } from './helpers'

describe('メニュー', () => {
  it('M-1: メニューを開くボタンを押すと、「編集」「削除」の項目を持つメニューを開く', async () => {
    const { user } = await renderApp()
    const menu = await openMenu(user, '議事録をまとめる')
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['編集', '削除'])
    expect(getMenuButton('議事録をまとめる')).toHaveAttribute('aria-expanded', 'true')
    expect(getItem('議事録をまとめる')).toContainElement(menu)
  })

  it('M-2: 同じボタンをもう一度押すと閉じる', async () => {
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    await user.click(getMenuButton('議事録をまとめる'))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(getMenuButton('議事録をまとめる')).toHaveAttribute('aria-expanded', 'false')
  })

  it('M-2: メニューの外をクリックすると閉じる', async () => {
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    await user.click(document.body)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('M-2: メニューの外の mousedown だけでも閉じる', async () => {
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    fireEvent.mouseDown(screen.getByRole('heading', { level: 1 }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('M-2: Esc キーを押すと閉じ、フォーカスをメニューを開くボタンに戻す', async () => {
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(getMenuButton('議事録をまとめる')).toHaveFocus()
  })

  it('M-2: 外をクリックしたときは、閉じたうえでクリックした要素の操作も行う', async () => {
    const { api, user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    await user.click(within(getItem('デザインの確認')).getByRole('button', { name: '着手する' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await waitFor(() => expect(api.requestsOf('PATCH')).toHaveLength(1))

    await openMenu(user, '議事録をまとめる')
    await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'タスクを追加' })).toBeInTheDocument()
  })

  it('M-2: 外の入力欄をクリックすると、閉じたうえで入力できる', async () => {
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    await user.type(screen.getByLabelText('キーワード'), '請求')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByLabelText('キーワード')).toHaveValue('請求')
  })

  it('M-3: ほかのタスクのメニューを開くと、開いていたメニューは閉じる', async () => {
    const { user } = await renderApp()
    await openMenu(user, '議事録をまとめる')
    await user.click(getMenuButton('請求書を送る'))

    const menus = screen.getAllByRole('menu')
    expect(menus).toHaveLength(1)
    expect(getItem('請求書を送る')).toContainElement(menus[0])
    expect(getMenuButton('議事録をまとめる')).toHaveAttribute('aria-expanded', 'false')
  })

  it.each(['編集', '削除'] as const)('M-4: 「%s」を選ぶと、メニューを閉じる', async (name) => {
    const { user } = await renderApp()
    const menu = await openMenu(user, '議事録をまとめる')
    await user.click(within(menu).getByRole('menuitem', { name }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('キーボードで項目を移動できる', async () => {
    const { user } = await renderApp()
    getMenuButton('議事録をまとめる').focus()
    await user.keyboard('{Enter}')
    const menu = screen.getByRole('menu')
    const [edit, remove] = within(menu).getAllByRole('menuitem')
    expect(edit).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(remove).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(edit).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(remove).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('alertdialog', { name: 'タスクを削除' })).toBeInTheDocument()
  })
})
