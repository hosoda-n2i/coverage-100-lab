import type { Page } from '@playwright/test'
import {
  chooseSort,
  chooseStatus,
  expect,
  expectOrder,
  selectedLabel,
  task,
  test,
  ui,
  urlParams,
} from './fixtures'

const tasks = () => [
  task({ id: 'a', title: 'report A', status: 'todo', createdAt: '2026-01-01T00:00:00.000Z' }),
  task({ id: 'b', title: 'Report B', status: 'doing', createdAt: '2026-01-02T00:00:00.000Z' }),
  task({ id: 'c', title: 'memo C', status: 'doing', createdAt: '2026-01-03T00:00:00.000Z' }),
  task({ id: 'd', title: 'report D', status: 'doing', createdAt: '2026-01-04T00:00:00.000Z' }),
]

async function openAt(page: Page, query: string) {
  await page.goto(`/${query}`)
  await expect(ui.list(page)).toBeVisible()
}

const historyLength = (page: Page) => page.evaluate(() => window.history.length)

/** The three parameters of Q-1, each as the list of its values. */
function viewParams(page: Page) {
  const p = urlParams(page)
  return { status: p.getAll('status'), q: p.getAll('q'), sort: p.getAll('sort') }
}

test.describe('URL のクエリ', () => {
  test('Q-1 「状態」「キーワード」「並び順」を変えるたびに、URL のクエリをすぐ変える', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    expect(viewParams(page)).toEqual({ status: [], q: [], sort: [] })
    await chooseStatus(page, '未着手')
    await expect.poll(() => viewParams(page)).toEqual({ status: ['todo'], q: [], sort: [] })
    await chooseStatus(page, '完了')
    await expect.poll(() => viewParams(page).status).toEqual(['done'])
    await chooseStatus(page, '進行中')
    await expect.poll(() => viewParams(page).status).toEqual(['doing'])
    await ui.keyword(page).fill(' re port ')
    await expect.poll(() => viewParams(page).q).toEqual([' re port '])
    await chooseSort(page, '作成の新しい順')
    await expect.poll(() => viewParams(page).sort).toEqual(['created'])
    await chooseSort(page, 'タイトル順')
    await expect.poll(() => viewParams(page)).toEqual({ status: ['doing'], q: [' re port '], sort: ['title'] })
    expect(new URL(page.url()).pathname).toBe('/')
  })

  test('Q-1 初期値に戻したパラメータは付けない', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await chooseStatus(page, '未着手')
    await ui.keyword(page).fill('a')
    await chooseSort(page, 'タイトル順')
    await expect.poll(() => viewParams(page)).toEqual({ status: ['todo'], q: ['a'], sort: ['title'] })
    await chooseStatus(page, 'すべて')
    await ui.keyword(page).fill('')
    await chooseSort(page, '期限の早い順')
    await expect.poll(() => [...urlParams(page).keys()]).toEqual([])
    expect(new URL(page.url()).pathname).toBe('/')
  })

  test('Q-1 この 3 つ以外のパラメータは、変えずに残す', async ({ page, setup }) => {
    await setup({ tasks: tasks(), open: false })
    await openAt(page, '?from=mail&tag=a&tag=b')
    await chooseStatus(page, '進行中')
    await ui.keyword(page).fill('rep')
    await expect.poll(() => viewParams(page)).toEqual({ status: ['doing'], q: ['rep'], sort: [] })
    expect(urlParams(page).getAll('from')).toEqual(['mail'])
    expect(urlParams(page).getAll('tag')).toEqual(['a', 'b'])
    await chooseStatus(page, 'すべて')
    await ui.keyword(page).fill('')
    await expect.poll(() => viewParams(page)).toEqual({ status: [], q: [], sort: [] })
    expect(urlParams(page).getAll('tag')).toEqual(['a', 'b'])
  })

  test('Q-2 URL を変えても、ブラウザの履歴の数を増やさない', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    const before = await historyLength(page)
    await chooseStatus(page, '未着手')
    await ui.keyword(page).fill('re')
    await chooseSort(page, 'タイトル順')
    await chooseStatus(page, 'すべて')
    await expect.poll(() => viewParams(page)).toEqual({ status: [], q: ['re'], sort: ['title'] })
    expect(await historyLength(page)).toBe(before)
  })

  test('Q-3 画面を開いたときは、URL のクエリで初期値を決める', async ({ page, setup }) => {
    await setup({ tasks: tasks(), open: false })
    await openAt(page, '?status=doing&q=%20REP%20&sort=title')
    expect(await selectedLabel(ui.statusFilter(page))).toBe('進行中')
    await expect(ui.keyword(page)).toHaveValue(' REP ')
    expect(await selectedLabel(ui.sort(page))).toBe('タイトル順')
    await expectOrder(page, ['Report B', 'report D'])
  })

  test('Q-3 再読み込みしても、同じ指定で表示する', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await chooseStatus(page, '進行中')
    await ui.keyword(page).fill('o')
    await chooseSort(page, '作成の新しい順')
    await expectOrder(page, ['report D', 'memo C', 'Report B'])
    await expect.poll(() => viewParams(page).sort).toEqual(['created'])
    await page.reload()
    await expect(ui.list(page)).toBeVisible()
    expect(await selectedLabel(ui.statusFilter(page))).toBe('進行中')
    await expect(ui.keyword(page)).toHaveValue('o')
    expect(await selectedLabel(ui.sort(page))).toBe('作成の新しい順')
    await expectOrder(page, ['report D', 'memo C', 'Report B'])
  })

  test('Q-4 知らない値は初期値として扱い、URL から外す。履歴の数は増やさない', async ({ page, setup }) => {
    await setup({ tasks: tasks(), open: false })
    expect(await historyLength(page)).toBe(1)
    await openAt(page, '?status=all&sort=due&q=&keep=1')
    expect(await selectedLabel(ui.statusFilter(page))).toBe('すべて')
    await expect(ui.keyword(page)).toHaveValue('')
    expect(await selectedLabel(ui.sort(page))).toBe('期限の早い順')
    await expect(ui.items(page)).toHaveCount(4)
    await expect.poll(() => viewParams(page)).toEqual({ status: [], q: [], sort: [] })
    expect(urlParams(page).getAll('keep')).toEqual(['1'])
    expect(await historyLength(page)).toBe(2)
  })

  test('Q-4 大文字の違う値も知らない値として扱う', async ({ page, setup }) => {
    await setup({ tasks: tasks(), open: false })
    await openAt(page, '?status=Doing&sort=TITLE')
    expect(await selectedLabel(ui.statusFilter(page))).toBe('すべて')
    expect(await selectedLabel(ui.sort(page))).toBe('期限の早い順')
    await expect.poll(() => viewParams(page)).toEqual({ status: [], q: [], sort: [] })
  })

  test('Q-4 同じ名前のパラメータが複数あれば最初の値を使い、1 つに直す', async ({ page, setup }) => {
    await setup({ tasks: tasks(), open: false })
    await openAt(page, '?status=todo&status=doing&q=report&q=memo&sort=title&sort=created')
    expect(await selectedLabel(ui.statusFilter(page))).toBe('未着手')
    await expect(ui.keyword(page)).toHaveValue('report')
    expect(await selectedLabel(ui.sort(page))).toBe('タイトル順')
    await expectOrder(page, ['report A'])
    await expect.poll(() => viewParams(page)).toEqual({ status: ['todo'], q: ['report'], sort: ['title'] })
    expect(await historyLength(page)).toBe(2)
  })
})
