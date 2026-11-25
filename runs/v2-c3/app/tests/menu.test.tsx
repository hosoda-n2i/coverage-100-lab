import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { task } from './helpers/data'
import { item, menuButton, renderApp } from './helpers/render'

const tasks = () => [task({ id: '1', title: 'A' }), task({ id: '2', title: 'B' })]

describe('メニュー', () => {
  it('M-1、K-6：開くと「編集」「削除」を表示し、「編集」にフォーカスを移す', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    expect(menuButton('A')).toHaveAttribute('aria-expanded', 'false')
    await user.click(menuButton('A'))
    const menu = within(item('A')).getByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['編集', '削除'])
    expect(within(menu).getByRole('menuitem', { name: '編集' })).toHaveFocus()
    expect(menuButton('A')).toHaveAttribute('aria-expanded', 'true')
  })

  it('K-6：↓ ↑ Home End で項目を移る', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await user.click(menuButton('A'))
    const edit = screen.getByRole('menuitem', { name: '編集' })
    const del = screen.getByRole('menuitem', { name: '削除' })
    await user.keyboard('{ArrowDown}')
    expect(del).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(edit).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(del).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(edit).toHaveFocus()
    await user.keyboard('{End}')
    expect(del).toHaveFocus()
    await user.keyboard('{Home}')
    expect(edit).toHaveFocus()
    await user.keyboard('a')
    expect(edit).toHaveFocus()
  })

  it('K-6：項目にフォーカスがないときの ↑ は最後の項目へ', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await user.click(menuButton('A'))
    const menu = screen.getByRole('menu')
    menu.tabIndex = -1
    menu.focus()
    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('menuitem', { name: '削除' })).toHaveFocus()
  })

  it('M-2：同じボタンをもう一度押すと閉じる', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await user.click(menuButton('A'))
    await user.click(menuButton('A'))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('M-2、K-7：Esc で閉じ、メニューを開くボタンにフォーカスを戻す', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await user.click(menuButton('A'))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(menuButton('A')).toHaveFocus()
  })

  it('M-2：外をクリックすると閉じ、クリックした要素の操作も行う', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await user.click(menuButton('A'))
    await user.click(screen.getByRole('menu'))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await user.click(within(item('B')).getByRole('checkbox'))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(within(item('B')).getByRole('checkbox')).toBeChecked()
    await user.click(menuButton('A'))
    await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'タスクを追加' })).toBeInTheDocument()
  })

  it('M-3：ほかのタスクのメニューを開くと、開いていたメニューは閉じる', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await user.click(menuButton('A'))
    await user.click(menuButton('B'))
    expect(screen.getAllByRole('menu')).toHaveLength(1)
    expect(within(item('B')).getByRole('menu')).toBeInTheDocument()
  })

  it('M-4：項目を選ぶとメニューを閉じる', async () => {
    const { user } = await renderApp({ tasks: tasks() })
    await user.click(menuButton('A'))
    await user.click(screen.getByRole('menuitem', { name: '削除' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('alertdialog', { name: 'タスクを削除' })).toBeInTheDocument()
  })
})
