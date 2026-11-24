import type { Page } from '@playwright/test'
import { expect, expectDisabled, holdResponse, task, test, ui, type HeldResponse } from './fixtures'

const at = (day: number) => `2026-01-${String(day).padStart(2, '0')}T00:00:00.000Z`
const tasks = () => [
  task({ id: 'a', title: 'タスクA', status: 'todo', createdAt: at(2) }),
  task({ id: 'b', title: 'タスクB', status: 'todo', createdAt: at(1) }),
]
const startButton = (page: Page, title: string) =>
  ui.outside.itemButton(page, title, '着手する')

/** Waits until a held response has reached the page and the page has had time to use it. */
async function settled(page: Page, held: HeldResponse) {
  await held.done
  await page.waitForTimeout(500)
}

type ServerApi = { patch: (id: string, body: object) => Promise<number> }

/**
 * Starts two refetches whose GET /api/tasks responses are held. The first returns タスクA renamed to
 * 「一回目」, the second to 「二回目」. Both are started by a 409 on a status change.
 */
async function twoRefetches(page: Page, serverApi: ServerApi) {
  await serverApi.patch('a', { status: 'doing', title: 'タスクA 一回目' })
  const first = await holdResponse(page, { method: 'GET', path: '/api/tasks' })
  // The UI still shows todo: doing -> doing is a 409, then refetch.
  await startButton(page, 'タスクA').click()
  await first.arrived
  await serverApi.patch('a', { title: 'タスクA 二回目' })
  await serverApi.patch('b', { status: 'doing' })
  const second = await holdResponse(page, { method: 'GET', path: '/api/tasks' })
  await startButton(page, 'タスクB').click()
  await second.arrived
  return { first, second }
}

test.describe('古い応答', () => {
  test('G-1 あとから始めた再取得が先に返ったら、前の再取得の結果はあとで返っても使わない', async ({
    page,
    setup,
    serverApi,
  }) => {
    await setup({ tasks: tasks() })
    const { first, second } = await twoRefetches(page, serverApi)
    second.release()
    await expect(ui.item(page, 'タスクA 二回目')).toBeVisible()
    first.release()
    await settled(page, first)
    await expect(ui.item(page, 'タスクA 二回目')).toBeVisible()
    await expect(page.getByText('タスクA 一回目')).toHaveCount(0)
    await expect(ui.item(page, 'タスクB').getByText('進行中', { exact: true })).toBeVisible()
  })

  test('G-1 前に始めた再取得が先に返っても、その結果は使わない', async ({ page, setup, serverApi }) => {
    await setup({ tasks: tasks() })
    const { first, second } = await twoRefetches(page, serverApi)
    first.release()
    await settled(page, first)
    await expect(page.getByText('タスクA 一回目')).toHaveCount(0)
    await expect(ui.item(page, 'タスクA')).toBeVisible()
    second.release()
    await expect(ui.item(page, 'タスクA 二回目')).toBeVisible()
  })

  test('G-1 前に始めた再取得の失敗は使わない（取得失敗の表示にしない）', async ({ page, setup, serverApi }) => {
    await setup({ tasks: tasks() })
    const { first, second } = await twoRefetches(page, serverApi)
    first.releaseWith(500)
    await settled(page, first)
    await expect(page.getByRole('button', { name: '再読み込み', exact: true })).toHaveCount(0)
    await expect(ui.list(page)).toBeVisible()
    second.release()
    await expect(ui.item(page, 'タスクA 二回目')).toBeVisible()
    await expect(page.getByText('タスクを取得できませんでした。')).toHaveCount(0)
  })

  test('G-1 最後に始めた再取得が失敗したら、そのあとに返った前の再取得の成功は使わない', async ({
    page,
    setup,
    serverApi,
  }) => {
    await setup({ tasks: tasks() })
    const { first, second } = await twoRefetches(page, serverApi)
    second.releaseWith('abort')
    await expect(page.getByRole('button', { name: '再読み込み', exact: true })).toBeVisible()
    first.release()
    await settled(page, first)
    await expect(page.getByRole('button', { name: '再読み込み', exact: true })).toBeVisible()
    await expect(ui.list(page)).toHaveCount(0)
    await expect(page.getByText('タスクA 一回目')).toHaveCount(0)
  })

  test('G-2 状態の変更の応答より先に、あとから始めた再取得の結果を使っていたら、その応答で置き換えない', async ({
    page,
    setup,
    serverApi,
  }) => {
    await setup({ tasks: tasks() })
    const patch = await holdResponse(page, { method: 'PATCH', path: '/api/tasks/a' })
    await startButton(page, 'タスクA').click()
    // The server has made A doing; the response is held.
    await patch.arrived
    await serverApi.patch('a', { status: 'done' })
    await serverApi.patch('b', { status: 'doing' })
    // B: doing -> doing is a 409, then a refetch that starts after A's change.
    await startButton(page, 'タスクB').click()
    await expect(ui.item(page, 'タスクA').getByText('完了', { exact: true })).toBeVisible()
    patch.release()
    await settled(page, patch)
    await expectDisabled(ui.item(page, 'タスクA').getByRole('button', { name: '進行中に戻す', exact: true }), false)
    await expect(ui.item(page, 'タスクA').getByText('完了', { exact: true })).toBeVisible()
    await expect(ui.item(page, 'タスクA').getByText('進行中', { exact: true })).toHaveCount(0)
  })

  test('G-2 あとから始めた再取得の結果をまだ使っていなければ、状態の変更の応答で置き換える', async ({
    page,
    setup,
    serverApi,
  }) => {
    await setup({ tasks: tasks() })
    const patch = await holdResponse(page, { method: 'PATCH', path: '/api/tasks/a' })
    await startButton(page, 'タスクA').click()
    await patch.arrived
    await serverApi.patch('b', { status: 'doing' })
    const refetch = await holdResponse(page, { method: 'GET', path: '/api/tasks' })
    await startButton(page, 'タスクB').click()
    await refetch.arrived
    await serverApi.patch('a', { status: 'done' })
    patch.release()
    await expect(ui.item(page, 'タスクA').getByText('進行中', { exact: true })).toBeVisible()
    // The refetch read the server before A became done.
    refetch.release()
    await settled(page, refetch)
    await expect(ui.item(page, 'タスクA').getByText('進行中', { exact: true })).toBeVisible()
    await expect(ui.item(page, 'タスクB').getByText('進行中', { exact: true })).toBeVisible()
  })

  test('G-2 一括の状態の変更でも、あとから始めた再取得の結果を使っていたら、応答で置き換えない', async ({
    page,
    setup,
    serverApi,
  }) => {
    await setup({ tasks: tasks() })
    const patch = await holdResponse(page, { method: 'PATCH', path: '/api/tasks/a' })
    await ui.checkbox(page, 'タスクA').check()
    await ui.bulk(page, '選択したタスクを進行中にする').click()
    await patch.arrived
    await serverApi.patch('a', { status: 'done' })
    await serverApi.patch('b', { status: 'doing' })
    await startButton(page, 'タスクB').click()
    await expect(ui.item(page, 'タスクA').getByText('完了', { exact: true })).toBeVisible()
    patch.release()
    await expect(ui.status(page)).toHaveText('1 件の状態を変更しました。')
    await settled(page, patch)
    await expect(ui.item(page, 'タスクA').getByText('完了', { exact: true })).toBeVisible()
  })
})
