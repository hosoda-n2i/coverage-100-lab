import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../src/App'

export type User = ReturnType<typeof userEvent.setup>

/** 画面を開き、一覧（またはタスクのない表示）が出るまで待つ */
export async function renderApp(options: Parameters<typeof userEvent.setup>[0] = {}) {
  const user = userEvent.setup(options)
  const result = render(<App />)
  await screen.findByText(/^\d+ 件$/)
  return { user, ...result }
}

export function taskList() {
  return screen.getByRole('list', { name: 'タスク一覧' })
}

/** 一覧に出ているタスクのタイトル（表示順） */
export function visibleTitles(): string[] {
  const list = screen.queryByRole('list', { name: 'タスク一覧' })
  if (list === null) return []
  return within(list)
    .getAllByRole('listitem')
    .map((item) => within(item).getByRole('heading').textContent ?? '')
}

export function taskItem(title: string) {
  const item = within(taskList())
    .getAllByRole('listitem')
    .find((li) => within(li).queryByRole('heading', { name: title }) !== null)
  if (!item) throw new Error(`task not found: ${title}`)
  return item
}

export async function openMenu(user: User, title: string) {
  await user.click(screen.getByRole('button', { name: `${title} のメニュー` }))
  return screen.getByRole('menu')
}

export async function openEditDialog(user: User, title: string) {
  await openMenu(user, title)
  await user.click(screen.getByRole('menuitem', { name: '編集' }))
  return screen.getByRole('dialog', { name: 'タスクを編集' })
}

export async function openDeleteDialog(user: User, title: string) {
  await openMenu(user, title)
  await user.click(screen.getByRole('menuitem', { name: '削除' }))
  return screen.getByRole('alertdialog', { name: 'タスクを削除' })
}

export async function openAddDialog(user: User) {
  await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
  return screen.getByRole('dialog', { name: 'タスクを追加' })
}
