import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import App from '../src/App'
import type { Member, Task } from '../src/types'
import { setupApi } from './mockApi'

/** テストの「今日」。ローカルの日付で 2026-11-24 */
export const TODAY = new Date(2026, 10, 24, 10, 0, 0)

export const members: Member[] = [
  { id: 'm1', name: '山田 太郎', email: 'yamada@example.com' },
  { id: 'm2', name: null, email: 'no-name@example.com' },
  { id: 'm3', name: '佐藤 花子', email: 'sato@example.com' },
]

export function makeTask(overrides: Partial<Task> & Pick<Task, 'id' | 'title'>): Task {
  return {
    description: '',
    status: 'todo',
    dueDate: null,
    assigneeId: null,
    createdAt: '2026-11-01T00:00:00.000Z',
    ...overrides,
  }
}

/**
 * 並び順（期限の早い順、同じ期限と期限なしは作成の新しい順）は
 * 議事録 → 古い資料 → 請求書 → Release notes → デザイン → 来月の予定 → 備品
 */
export const tasks: Task[] = [
  makeTask({
    id: '1',
    title: '議事録をまとめる',
    description: '先週の定例の議事録',
    dueDate: '2026-11-21',
    assigneeId: 'm1',
    createdAt: '2026-11-14T00:00:00.000Z',
  }),
  makeTask({
    id: '2',
    title: '請求書を送る',
    status: 'doing',
    dueDate: '2026-11-24',
    assigneeId: 'm2',
    createdAt: '2026-11-15T01:00:00.000Z',
  }),
  makeTask({
    id: '3',
    title: 'デザインの確認',
    description: '新しい画面のデザインを確認する',
    dueDate: '2026-11-29',
    assigneeId: 'm9',
    createdAt: '2026-11-16T02:00:00.000Z',
  }),
  makeTask({
    id: '4',
    title: '備品を注文する',
    status: 'done',
    createdAt: '2026-11-17T03:00:00.000Z',
  }),
  makeTask({
    id: '5',
    title: 'Release notes を書く',
    status: 'doing',
    dueDate: '2026-11-29',
    assigneeId: 'm3',
    createdAt: '2026-11-18T04:00:00.000Z',
  }),
  makeTask({
    id: '6',
    title: '古い資料を片付ける',
    status: 'done',
    dueDate: '2026-11-23',
    assigneeId: 'm1',
    createdAt: '2026-11-19T05:00:00.000Z',
  }),
  makeTask({
    id: '7',
    title: '来月の予定を立てる',
    createdAt: '2026-11-20T06:00:00.000Z',
  }),
]

/** 「今日」だけを固定する。タイマーは本物のまま */
export function fixToday() {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(TODAY)
}

interface RenderOptions {
  tasks?: Task[]
  members?: Member[]
  /** 一覧の表示を待たない */
  waitForLoad?: boolean
  user?: ReturnType<typeof userEvent.setup>
}

export async function renderApp(options: RenderOptions = {}) {
  const api = setupApi({ tasks: options.tasks ?? tasks, members: options.members ?? members })
  const user = options.user ?? userEvent.setup()
  const result = render(<App />)
  if (options.waitForLoad !== false) await screen.findByText(/^\d+ 件$/)
  return { api, user, ...result }
}

export function getList() {
  return screen.getByRole('list', { name: 'タスク一覧' })
}

export function getItems() {
  return within(getList()).getAllByRole('listitem')
}

const MENU_SUFFIX = ' のメニュー'

/** 一覧に表示しているタイトルを、表示の順に返す */
export function shownTitles(): string[] {
  if (!screen.queryByRole('list', { name: 'タスク一覧' })) return []
  return getItems().map((item) => {
    const name = within(item).getByRole('button', { name: /のメニュー$/ }).getAttribute('aria-label') ?? ''
    return name.slice(0, -MENU_SUFFIX.length)
  })
}

export function getItem(title: string) {
  const button = within(getList()).getByRole('button', { name: `${title}${MENU_SUFFIX}` })
  const item = button.closest('li')
  if (!item) throw new Error(`listitem for ${title} not found`)
  return item
}

export function getMenuButton(title: string) {
  return screen.getByRole('button', { name: `${title}${MENU_SUFFIX}` })
}

export function getCount() {
  return screen.getByText(/^\d+ 件$/)
}

/** 前後に文字を付けずに、その文言だけを持つ要素があるか */
export function hasExactText(container: HTMLElement, text: string): boolean {
  return within(container).queryAllByText(text, { exact: true }).length > 0
}

type User = ReturnType<typeof userEvent.setup>

export function getDialog(name: 'タスクを追加' | 'タスクを編集') {
  return screen.getByRole('dialog', { name })
}

export function getField(dialog: HTMLElement, label: 'タイトル' | '説明' | '期限' | '担当者') {
  return within(dialog).getByLabelText(label)
}

export interface FormValues {
  title?: string
  description?: string
  dueDate?: string
  assignee?: string
}

/** ダイアログの入力欄を、与えた値で置き換える */
export async function fillForm(user: User, dialog: HTMLElement, values: FormValues) {
  if (values.title !== undefined) await replaceText(user, getField(dialog, 'タイトル'), values.title)
  if (values.description !== undefined) await replaceText(user, getField(dialog, '説明'), values.description)
  if (values.dueDate !== undefined) {
    const input = getField(dialog, '期限')
    await user.clear(input)
    if (values.dueDate !== '') await user.type(input, values.dueDate)
  }
  if (values.assignee !== undefined) await user.selectOptions(getField(dialog, '担当者'), values.assignee)
}

/** 入力欄の文字を置き換える。長い文字列も速く入れるために貼り付けを使う */
export async function replaceText(user: User, input: HTMLElement, text: string) {
  await user.clear(input)
  if (text !== '') {
    await user.click(input)
    await user.paste(text)
  }
}

export async function openAddDialog(user: User) {
  await user.click(screen.getByRole('button', { name: 'タスクを追加' }))
  return getDialog('タスクを追加')
}

export async function openMenu(user: User, title: string) {
  await user.click(getMenuButton(title))
  return screen.getByRole('menu')
}

export async function chooseMenuItem(user: User, title: string, item: '編集' | '削除') {
  const menu = await openMenu(user, title)
  await user.click(within(menu).getByRole('menuitem', { name: item }))
}
