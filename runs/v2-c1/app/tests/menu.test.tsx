import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { listedTitles, makeTask, menuButton, setup } from './helpers'

const tasks = () => [makeTask({ title: 'A', dueDate: '2026-12-01' }), makeTask({ title: 'B', dueDate: '2026-12-02' })]

describe('メニュー', () => {
  it('M-1、K-6：開くと「編集」「削除」を表示し、「編集」にフォーカスする', async () => {
    const { user } = await setup({ tasks: tasks() })
    await user.click(menuButton('A'))
    const menu = screen.getByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['編集', '削除'])
    expect(within(menu).getByRole('menuitem', { name: '編集' })).toHaveFocus()
    expect(menuButton('A')).toHaveAttribute('aria-expanded', 'true')
  })

  it('K-6：矢印キー、Home、End で項目を移る', async () => {
    const { user } = await setup({ tasks: tasks() })
    await user.click(menuButton('A'))
    const edit = screen.getByRole('menuitem', { name: '編集' })
    const remove = screen.getByRole('menuitem', { name: '削除' })
    await user.keyboard('{ArrowDown}')
    expect(remove).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(edit).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(remove).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(edit).toHaveFocus()
    await user.keyboard('{End}')
    expect(remove).toHaveFocus()
    await user.keyboard('{Home}')
    expect(edit).toHaveFocus()
  })

  it('M-2：同じボタンをもう一度押すと閉じる', async () => {
    const { user } = await setup({ tasks: tasks() })
    await user.click(menuButton('A'))
    await user.click(menuButton('A'))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('M-2、K-7：Esc で閉じ、メニューを開くボタンにフォーカスを戻す', async () => {
    const { user } = await setup({ tasks: tasks() })
    await user.click(menuButton('A'))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(menuButton('A')).toHaveFocus()
  })

  it('M-2：外をクリックすると閉じ、クリックした要素の操作も行う', async () => {
    const { user } = await setup({ tasks: tasks() })
    await user.click(menuButton('A'))
    await user.selectOptions(screen.getByLabelText('並び順'), 'タイトル順')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(listedTitles()).toEqual(['A', 'B'])

    await user.click(menuButton('A'))
    await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'タスクを追加' })).toBeInTheDocument()
  })

  it('M-2：外の何もないところをクリックしても閉じる', async () => {
    const { user } = await setup({ tasks: tasks() })
    await user.click(menuButton('A'))
    await user.click(screen.getByRole('heading', { level: 1 }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('M-3：ほかのタスクのメニューを開くと、開いていたメニューは閉じる', async () => {
    const { user } = await setup({ tasks: tasks() })
    await user.click(menuButton('A'))
    await user.click(menuButton('B'))
    expect(screen.getAllByRole('menu')).toHaveLength(1)
    expect(menuButton('A')).toHaveAttribute('aria-expanded', 'false')
    expect(menuButton('B')).toHaveAttribute('aria-expanded', 'true')
  })

  it('M-4：項目を選ぶとメニューを閉じる', async () => {
    const { user } = await setup({ tasks: tasks() })
    await user.click(menuButton('A'))
    await user.click(screen.getByRole('menuitem', { name: '削除' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('alertdialog', { name: 'タスクを削除' })).toBeInTheDocument()
  })
})
