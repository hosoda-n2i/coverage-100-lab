import { test as base, expect, type Locator, type Page, type Route } from '@playwright/test'
import { spawn, type ChildProcess } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export { expect }

const here = path.dirname(fileURLToPath(import.meta.url))

// ---- Dates -------------------------------------------------------------------------------
// The browser runs in Asia/Tokyo (see playwright.config.ts).
// Default clock: local date and UTC date are the same (2027-03-10).
export const TODAY = '2027-03-10'
export const YESTERDAY = '2027-03-09'
export const TOMORROW = '2027-03-11'
export const SAME_DATE_TIME = new Date('2027-03-10T12:00:00+09:00') // 03:00Z, same date
// Local date 2027-03-10 while the UTC date is still 2027-03-09.
export const SPLIT_DATE_TIME = new Date('2027-03-10T05:00:00+09:00') // 2027-03-09T20:00Z

// ---- Data --------------------------------------------------------------------------------
export interface Task {
  id: string
  title: string
  description: string
  status: 'todo' | 'doing' | 'done'
  dueDate: string | null
  assigneeId: string | null
  createdAt: string
}

export interface Member {
  id: string
  name: string | null
  email: string
}

export const MEMBERS: Member[] = [
  { id: 'm1', name: '山田 太郎', email: 'yamada@example.com' },
  { id: 'm2', name: null, email: 'no-name@example.com' },
  { id: 'm3', name: '佐藤 花子', email: 'sato@example.com' },
]

let seq = 0
export function task(partial: Partial<Task> & { title: string }): Task {
  seq += 1
  return {
    id: partial.id ?? `t${seq}`,
    description: '',
    status: 'todo',
    dueDate: null,
    assigneeId: null,
    // Older than any task the server creates during a test.
    createdAt: `2026-01-01T00:00:${String(seq % 60).padStart(2, '0')}.000Z`,
    ...partial,
  }
}

// ---- API log -----------------------------------------------------------------------------
export interface ApiCall {
  method: string
  path: string
  body: unknown
}

export class ApiLog {
  readonly calls: ApiCall[] = []
  constructor(page: Page) {
    page.on('request', (req) => {
      const url = new URL(req.url())
      if (!url.pathname.startsWith('/api')) return
      let body: unknown = undefined
      const raw = req.postData()
      if (raw !== null) {
        try {
          body = JSON.parse(raw)
        } catch {
          body = raw
        }
      }
      this.calls.push({ method: req.method(), path: url.pathname, body })
    })
  }
  count(method: string, pathname?: string | RegExp): number {
    return this.filter(method, pathname).length
  }
  filter(method: string, pathname?: string | RegExp): ApiCall[] {
    return this.calls.filter(
      (c) =>
        c.method === method &&
        (pathname === undefined || (typeof pathname === 'string' ? c.path === pathname : pathname.test(c.path))),
    )
  }
  mutations(): ApiCall[] {
    return this.calls.filter((c) => c.method !== 'GET')
  }
}

// ---- Route helpers -----------------------------------------------------------------------
type Matcher = { method: string; path: string | RegExp }

function matches(route: Route, m: Matcher): boolean {
  const req = route.request()
  const p = new URL(req.url()).pathname
  return req.method() === m.method && (typeof m.path === 'string' ? p === m.path : m.path.test(p))
}

const apiUrl = (url: URL) => url.pathname.startsWith('/api')

export type Failure = 'abort' | number

/** Makes matching requests fail, `times` times (default: always). */
export async function failApi(page: Page, m: Matcher, failure: Failure, times?: number) {
  let left = times ?? Infinity
  await page.route(apiUrl, async (route) => {
    if (!matches(route, m) || left <= 0) return route.fallback()
    left -= 1
    if (failure === 'abort') return route.abort('failed')
    return route.fulfill({
      status: failure,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'error' }),
    })
  })
}

export interface Hold {
  /** Resolves when a matching request has arrived and is being held. */
  arrived: Promise<void>
  /** Lets held requests through to the server. */
  release: () => void
  /** Fails held requests instead of letting them through. */
  releaseWith: (failure: Failure) => void
}

/** Holds matching requests until released, `times` times (default: once). */
export async function holdApi(page: Page, m: Matcher, times = 1): Promise<Hold> {
  let left = times
  let arrive!: () => void
  const arrived = new Promise<void>((r) => (arrive = r))
  let outcome!: (f: Failure | null) => void
  const released = new Promise<Failure | null>((r) => (outcome = r))
  await page.route(apiUrl, async (route) => {
    if (!matches(route, m) || left <= 0) return route.fallback()
    left -= 1
    arrive()
    const failure = await released
    if (failure === null) return route.fallback()
    if (failure === 'abort') return route.abort('failed')
    return route.fulfill({ status: failure, contentType: 'application/json', body: '{"message":"error"}' })
  })
  return { arrived, release: () => outcome(null), releaseWith: (f) => outcome(f) }
}

export interface HeldResponse extends Hold {
  /** Resolves when the held response has been handed to the page. */
  done: Promise<void>
}

/**
 * Holds the response to the next matching request. Unlike holdApi, the request reaches the server
 * when it arrives (so a GET returns the data of that moment); only the response is delayed.
 * Register it before the request is sent, and after any earlier matching request has arrived.
 */
export async function holdResponse(page: Page, m: Matcher): Promise<HeldResponse> {
  let left = 1
  let arrive!: () => void
  const arrived = new Promise<void>((r) => (arrive = r))
  let outcome!: (f: Failure | null) => void
  const released = new Promise<Failure | null>((r) => (outcome = r))
  let finish!: () => void
  const done = new Promise<void>((r) => (finish = r))
  await page.route(apiUrl, async (route) => {
    if (!matches(route, m) || left <= 0) return route.fallback()
    left -= 1
    const response = await route.fetch()
    arrive()
    const failure = await released
    if (failure === null) await route.fulfill({ response })
    else if (failure === 'abort') await route.abort('failed')
    else await route.fulfill({ status: failure, contentType: 'application/json', body: '{"message":"error"}' })
    finish()
  })
  return { arrived, done, release: () => outcome(null), releaseWith: (f) => outcome(f) }
}

// ---- Screen helpers ----------------------------------------------------------------------
export const BULK_BUTTONS = [
  '選択したタスクを未着手にする',
  '選択したタスクを進行中にする',
  '選択したタスクを完了にする',
  '選択したタスクを削除',
] as const
export type BulkButton = (typeof BULK_BUTTONS)[number]

export const ui = {
  heading: (page: Page) => page.getByRole('heading', { level: 1, name: 'タスク管理', exact: true }),
  addButton: (page: Page) => page.getByRole('button', { name: 'タスクを追加', exact: true }),
  statusFilter: (page: Page) => page.getByRole('combobox', { name: '状態', exact: true }),
  keyword: (page: Page) => page.getByRole('textbox', { name: 'キーワード', exact: true }),
  sort: (page: Page) => page.getByRole('combobox', { name: '並び順', exact: true }),
  selectAll: (page: Page) => page.getByRole('checkbox', { name: '表示中をすべて選択', exact: true }),
  checkbox: (page: Page, title: string) =>
    ui.item(page, title).getByRole('checkbox', { name: `${title} を選択`, exact: true }),
  selectedCount: (page: Page, n: number) => page.getByText(`${n} 件を選択中`, { exact: true }),
  bulk: (page: Page, name: BulkButton) => page.getByRole('button', { name, exact: true }),
  bulkDeleteDialog: (page: Page) => page.getByRole('alertdialog', { name: '選択したタスクを削除', exact: true }),
  list: (page: Page) => page.getByRole('list', { name: 'タスク一覧', exact: true }),
  items: (page: Page) => ui.list(page).getByRole('listitem'),
  item: (page: Page, title: string) =>
    ui.list(page).getByRole('listitem').filter({ has: page.getByText(title, { exact: true }) }),
  count: (page: Page, n: number) => page.getByText(`${n} 件`, { exact: true }),
  menuButton: (page: Page, title: string) =>
    ui.item(page, title).getByRole('button', { name: `${title} のメニュー`, exact: true }),
  addDialog: (page: Page) => page.getByRole('dialog', { name: 'タスクを追加', exact: true }),
  editDialog: (page: Page) => page.getByRole('dialog', { name: 'タスクを編集', exact: true }),
  deleteDialog: (page: Page) => page.getByRole('alertdialog', { name: 'タスクを削除', exact: true }),
  field: (dialog: Locator, label: 'タイトル' | '説明' | '期限' | '担当者') => dialog.getByLabel(label, { exact: true }),
  /** Error notices outside dialogs carry the message; dialogs have their own alerts. */
  notice: (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text }),
  status: (page: Page) => page.getByRole('status'),
  /**
   * Elements outside a dialog, for use while the dialog is open. The spec does not forbid hiding
   * the outside from assistive technology (aria-hidden) while a modal is open, so these also find
   * elements hidden that way. Elements that are not visible on the screen are still left out,
   * as with the locators above.
   */
  outside: {
    addButton: (page: Page) =>
      page.getByRole('button', { name: 'タスクを追加', exact: true, includeHidden: true }).filter({ visible: true }),
    keyword: (page: Page) =>
      page.getByRole('textbox', { name: 'キーワード', exact: true, includeHidden: true }).filter({ visible: true }),
    items: (page: Page) =>
      page
        .getByRole('list', { name: 'タスク一覧', exact: true, includeHidden: true })
        .getByRole('listitem', { includeHidden: true })
        .filter({ visible: true }),
    item: (page: Page, title: string) =>
      ui.outside.items(page).filter({ has: page.getByText(title, { exact: true }) }),
    itemButton: (page: Page, title: string, name: string) =>
      ui.outside
        .item(page, title)
        .getByRole('button', { name, exact: true, includeHidden: true })
        .filter({ visible: true }),
    menuButton: (page: Page, title: string) => ui.outside.itemButton(page, title, `${title} のメニュー`),
    menu: (page: Page) => page.getByRole('menu', { includeHidden: true }).filter({ visible: true }),
  },
}

/** Body text as the user sees it, whitespace collapsed. */
export async function visibleText(page: Page): Promise<string> {
  const text = await page.locator('body').innerText()
  return text.split(/\s+/).filter(Boolean).join(' ')
}

export async function expectVisibleText(page: Page, expected: string) {
  await expect.poll(() => visibleText(page)).toBe(expected)
}

/** Disabled in the HTML sense (`disabled` attribute or a disabled fieldset), not just aria-disabled. */
export async function expectDisabled(locator: Locator, disabled = true) {
  if (disabled) await expect(locator).toBeDisabled()
  else await expect(locator).toBeEnabled()
  await expect.poll(() => locator.evaluate((el) => el.matches(':disabled'))).toBe(disabled)
}

/** Text of the selected option of a <select>. */
export async function selectedLabel(select: Locator): Promise<string> {
  return select.evaluate((el) => {
    const s = el as HTMLSelectElement
    return s.selectedIndex >= 0 ? (s.options[s.selectedIndex]?.text ?? '').trim() : ''
  })
}

export async function optionLabels(select: Locator): Promise<string[]> {
  return select.evaluate((el) => Array.from((el as HTMLSelectElement).options, (o) => o.text.trim()))
}

export async function expectOrder(page: Page, titles: string[]) {
  await expect(ui.items(page)).toHaveCount(titles.length)
  for (const [i, title] of titles.entries()) {
    await expect(ui.items(page).nth(i).getByText(title, { exact: true })).toBeVisible()
  }
}

export async function chooseStatus(page: Page, label: 'すべて' | '未着手' | '進行中' | '完了') {
  await ui.statusFilter(page).selectOption({ label })
}

export async function chooseSort(page: Page, label: '期限の早い順' | '作成の新しい順' | 'タイトル順') {
  await ui.sort(page).selectOption({ label })
}

/** The `checked` property (an indeterminate checkbox is not checked). */
export async function isChecked(checkbox: Locator): Promise<boolean> {
  return checkbox.evaluate((el) => (el as HTMLInputElement).checked)
}

export async function expectChecked(checkbox: Locator, checked: boolean) {
  await expect.poll(() => isChecked(checkbox)).toBe(checked)
}

/** Query parameters of the page URL. */
export function urlParams(page: Page): URLSearchParams {
  return new URL(page.url()).searchParams
}

export async function openMenu(page: Page, title: string) {
  await ui.menuButton(page, title).click()
  await expect(page.getByRole('menu')).toBeVisible()
}

export async function chooseMenuItem(page: Page, title: string, item: '編集' | '削除') {
  await openMenu(page, title)
  await page.getByRole('menu').getByRole('menuitem', { name: item, exact: true }).click()
}

// ---- Fixtures ----------------------------------------------------------------------------
type ClockMode = 'fixed' | 'install'

export interface SetupOptions {
  tasks?: Task[]
  members?: Member[]
  time?: Date
  /** fixed: Date is fixed, timers run normally. install: fake timers, controlled with page.clock. */
  clock?: ClockMode
  /** Open "/" and wait until the main screen is shown. Default true. */
  open?: boolean
}

interface TestFixtures {
  setup: (options?: SetupOptions) => Promise<ApiLog>
  serverApi: {
    patch: (id: string, body: object) => Promise<number>
    remove: (id: string) => Promise<number>
    tasks: () => Promise<Task[]>
  }
}

interface WorkerFixtures {
  appServer: { url: string }
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  appServer: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const dist = process.env.APP_DIST
      if (!dist) throw new Error('APP_DIST is not set')
      const child: ChildProcess = spawn(
        process.execPath,
        [path.join(here, '..', 'serve.mjs'), '--dist', dist, '--port', '0', ...serverArg()],
        { stdio: ['ignore', 'pipe', 'inherit'] },
      )
      const port = await new Promise<number>((resolve, reject) => {
        let out = ''
        child.stdout!.on('data', (chunk: Buffer) => {
          out += chunk.toString()
          const m = /listening (\d+)/.exec(out)
          if (m) resolve(Number(m[1]))
        })
        child.on('exit', (code) => reject(new Error(`serve.mjs exited with ${code}`)))
      })
      await use({ url: `http://127.0.0.1:${port}` })
      child.kill()
    },
    { scope: 'worker' },
  ],
  baseURL: async ({ appServer }, use) => {
    await use(appServer.url)
  },
  setup: async ({ page, request, appServer }, use) => {
    await use(async (options = {}) => {
      const time = options.time ?? SAME_DATE_TIME
      const res = await request.post(`${appServer.url}/__control/reset`, {
        data: { tasks: options.tasks ?? [], members: options.members ?? MEMBERS, now: time.toISOString() },
      })
      expect(res.status()).toBe(204)
      if ((options.clock ?? 'fixed') === 'fixed') await page.clock.setFixedTime(time)
      else await page.clock.install({ time })
      const log = new ApiLog(page)
      if (options.open ?? true) {
        await page.goto('/')
        await expect(ui.heading(page)).toBeVisible()
        await expect(ui.addButton(page)).toBeVisible()
      }
      return log
    })
  },
  serverApi: async ({ request, appServer }, use) => {
    await use({
      patch: async (id, body) => (await request.patch(`${appServer.url}/api/tasks/${id}`, { data: body })).status(),
      remove: async (id) => (await request.delete(`${appServer.url}/api/tasks/${id}`)).status(),
      tasks: async () => (await (await request.get(`${appServer.url}/api/tasks`)).json()) as Task[],
    })
  },
})

function serverArg(): string[] {
  return process.env.API_SERVER ? ['--server', process.env.API_SERVER] : []
}

/**
 * Tries to use elements outside an open dialog with the mouse and the keyboard. Nothing may happen.
 * A click that Playwright cannot deliver (the element is covered, e.g. by a backdrop) counts as blocked.
 */
export async function expectOutsideInert(page: Page, log: ApiLog, taskTitle: string) {
  const mutationsBefore = log.mutations().length
  const tryClick = async (target: Locator) => {
    try {
      await target.click({ timeout: 1000 })
    } catch {
      // Blocked: the expected outcome.
    }
  }
  // The outside may also be hidden from assistive technology (aria-hidden), so look it up with
  // ui.outside: a target that is not found would look "blocked".
  const keyword = ui.outside.keyword(page)
  await tryClick(ui.outside.itemButton(page, taskTitle, '着手する'))
  await tryClick(ui.outside.menuButton(page, taskTitle))
  await tryClick(ui.outside.addButton(page))
  await tryClick(keyword)
  // Whatever has focus now receives the keys. It must not be the keyword input.
  await page.keyboard.type('zz')
  expect(log.mutations().length).toBe(mutationsBefore)
  await expect(ui.outside.menu(page)).toHaveCount(0)
  expect(await keyword.evaluate((el) => (el as HTMLInputElement).value)).toBe('')

  // Keyboard: Tab never reaches a focusable element outside the dialog.
  for (let i = 0; i < 15; i += 1) {
    await page.keyboard.press('Tab')
    const outside = await page.evaluate(() => {
      const active = document.activeElement
      if (!active || active === document.body || active === document.documentElement) return null
      const dialog = active.closest('[role="dialog"], [role="alertdialog"], dialog')
      return dialog ? null : `${active.tagName} ${active.textContent ?? ''}`.trim()
    })
    expect(outside, `focus moved outside the dialog after ${i + 1} Tab`).toBeNull()
  }
}
