import type { Page } from '@playwright/test'
import {
  chooseMenuItem,
  chooseStatus,
  expect,
  expectChecked,
  expectOrder,
  failApi,
  holdApi,
  task,
  test,
  ui,
} from './fixtures'

const T0 = new Date('2027-03-10T12:00:00+09:00')
// Fake time keeps flowing until paused; pause well after page load (load time varies by machine).
const PAUSE_AFTER = 5 * 60_000
const at = (day: number) => `2026-01-${String(day).padStart(2, '0')}T00:00:00.000Z`

const tasks = () => [
  task({ id: 'x', title: 'X 3月12日', dueDate: '2027-03-12', createdAt: at(1) }),
  task({ id: 'y', title: 'Y 3月15日', dueDate: '2027-03-15', createdAt: at(2) }),
  task({ id: 'z', title: 'Z 期限なし', dueDate: null, createdAt: at(3) }),
]

async function deleteOne(page: Page, title: string) {
  await chooseMenuItem(page, title, '削除')
  await ui.deleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
  await expect(ui.deleteDialog(page)).toHaveCount(0)
}

async function deleteSelected(page: Page, ...titles: string[]) {
  for (const title of titles) await ui.checkbox(page, title).check()
  await ui.bulk(page, '選択したタスクを削除').click()
  await ui.bulkDeleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
  await expect(ui.bulkDeleteDialog(page)).toHaveCount(0)
}

const undoButton = (page: Page) => ui.status(page).getByRole('button', { name: '元に戻す', exact: true })

async function setupPaused(setup: (o: object) => Promise<unknown>, page: Page) {
  await setup({ clock: 'install', time: T0, tasks: tasks() })
  await page.clock.pauseAt(new Date(T0.getTime() + PAUSE_AFTER))
}

test.describe('削除の取り消し', () => {
  test('U-1 削除の成功のメッセージに「元に戻す」を添え、5 秒後に消す', async ({ page, setup }) => {
    await setupPaused(setup, page)
    await deleteOne(page, 'Y 3月15日')
    await expect(ui.status(page)).toContainText('タスクを削除しました。')
    await expect(undoButton(page)).toBeVisible()
    await page.clock.runFor(4900)
    await expect(undoButton(page)).toBeVisible()
    await page.clock.runFor(200)
    await expect(ui.status(page)).toHaveCount(0)
    await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toHaveCount(0)
  })

  test('U-1 一括の削除の成功のメッセージにも「元に戻す」を添え、5 秒後に消す', async ({ page, setup }) => {
    await setupPaused(setup, page)
    await deleteSelected(page, 'X 3月12日', 'Z 期限なし')
    await expect(ui.status(page)).toContainText('2 件のタスクを削除しました。')
    await expect(undoButton(page)).toBeVisible()
    await page.clock.runFor(4900)
    await expect(undoButton(page)).toBeVisible()
    await page.clock.runFor(200)
    await expect(ui.status(page)).toHaveCount(0)
  })

  test('U-2 「元に戻す」を押すとメッセージを消し、消したタスクに POST /api/tasks/:id/restore を送る', async ({
    page,
    setup,
  }) => {
    const log = await setup({ tasks: tasks() })
    await deleteOne(page, 'Y 3月15日')
    const hold = await holdApi(page, { method: 'POST', path: '/api/tasks/y/restore' })
    const before = log.mutations().length
    await undoButton(page).click()
    await hold.arrived
    await expect(ui.status(page)).toHaveCount(0)
    await expect(page.getByText('タスクを削除しました。')).toHaveCount(0)
    expect(log.mutations().slice(before).map(({ method, path }) => ({ method, path }))).toEqual([
      { method: 'POST', path: '/api/tasks/y/restore' },
    ])
    hold.release()
    await expect(ui.item(page, 'Y 3月15日')).toBeVisible()
  })

  test('U-2 一括の削除では、消したタスク 1 件につき 1 回送る', async ({ page, setup }) => {
    const log = await setup({ tasks: tasks() })
    await deleteSelected(page, 'X 3月12日', 'Z 期限なし')
    const before = log.mutations().length
    await undoButton(page).click()
    await expect(ui.status(page)).toContainText('削除を取り消しました。')
    expect(
      log
        .mutations()
        .slice(before)
        .map(({ method, path }) => `${method} ${path}`)
        .sort(),
    ).toEqual(['POST /api/tasks/x/restore', 'POST /api/tasks/z/restore'])
  })

  test('U-3 成功したら、戻したタスクを並び順に従って表示し、「削除を取り消しました。」を表示する。GET は呼ばない', async ({
    page,
    setup,
    serverApi,
  }) => {
    const log = await setup({ tasks: tasks() })
    await deleteOne(page, 'Y 3月15日')
    await expectOrder(page, ['X 3月12日', 'Z 期限なし'])
    const getsBefore = log.count('GET')
    await undoButton(page).click()
    await expect(ui.status(page)).toContainText('削除を取り消しました。')
    await expect(undoButton(page)).toHaveCount(0)
    await expectOrder(page, ['X 3月12日', 'Y 3月15日', 'Z 期限なし'])
    await expect(ui.count(page, 3)).toBeVisible()
    expect(log.count('GET')).toBe(getsBefore)
    expect((await serverApi.tasks()).map((t) => t.id)).toEqual(['x', 'y', 'z'])
  })

  test('U-3 戻したタスクは絞り込みに従って表示し、選んでいない状態にする', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await deleteSelected(page, 'X 3月12日', 'Y 3月15日')
    await chooseStatus(page, '完了')
    await undoButton(page).click()
    await expect(ui.status(page)).toContainText('削除を取り消しました。')
    await expect(page.getByText('条件に合うタスクはありません。', { exact: true })).toBeVisible()
    await chooseStatus(page, 'すべて')
    await expectOrder(page, ['X 3月12日', 'Y 3月15日', 'Z 期限なし'])
    await expectChecked(ui.checkbox(page, 'X 3月12日'), false)
    await expectChecked(ui.checkbox(page, 'Y 3月15日'), false)
    await expect(page.getByText(/件を選択中/)).toHaveCount(0)
  })

  test('U-3 「削除を取り消しました。」は 3 秒後に消す', async ({ page, setup }) => {
    await setupPaused(setup, page)
    await deleteOne(page, 'X 3月12日')
    await undoButton(page).click()
    await expect(ui.status(page)).toContainText('削除を取り消しました。')
    await page.clock.runFor(2900)
    await expect(ui.status(page)).toContainText('削除を取り消しました。')
    await page.clock.runFor(200)
    await expect(ui.status(page)).toHaveCount(0)
  })

  test('U-4 失敗したら「削除を取り消せませんでした。」を表示し、再取得する', async ({ page, setup }) => {
    const log = await setup({ tasks: tasks() })
    await deleteOne(page, 'Y 3月15日')
    await failApi(page, { method: 'POST', path: '/api/tasks/y/restore' }, 500)
    const getsBefore = log.count('GET', '/api/tasks')
    await undoButton(page).click()
    await expect(ui.notice(page, '削除を取り消せませんでした。')).toBeVisible()
    await expect(page.getByRole('button', { name: 'メッセージを閉じる', exact: true })).toBeVisible()
    await expect.poll(() => log.count('GET', '/api/tasks')).toBe(getsBefore + 1)
    await expectOrder(page, ['X 3月12日', 'Z 期限なし'])
    await expect(ui.status(page)).toHaveCount(0)
  })

  test('U-4 一部だけ失敗しても、成功のメッセージは出さず、再取得で戻ったタスクを表示する', async ({ page, setup }) => {
    const log = await setup({ tasks: tasks() })
    await deleteSelected(page, 'X 3月12日', 'Z 期限なし')
    await failApi(page, { method: 'POST', path: '/api/tasks/z/restore' }, 'abort')
    const getsBefore = log.count('GET', '/api/tasks')
    await undoButton(page).click()
    await expect(ui.notice(page, '削除を取り消せませんでした。')).toBeVisible()
    await expect.poll(() => log.count('GET', '/api/tasks')).toBe(getsBefore + 1)
    await expectOrder(page, ['X 3月12日', 'Y 3月15日'])
    await expect(page.getByText('削除を取り消しました。')).toHaveCount(0)
  })

  test('U-5 続けて削除したら、「元に戻す」で戻すのは最後の削除で消したタスクだけ', async ({ page, setup, serverApi }) => {
    const log = await setup({ tasks: tasks() })
    await deleteOne(page, 'X 3月12日')
    await deleteOne(page, 'Z 期限なし')
    await expect(ui.status(page)).toHaveCount(1)
    await expect(undoButton(page)).toHaveCount(1)
    const before = log.mutations().length
    await undoButton(page).click()
    await expect(ui.status(page)).toContainText('削除を取り消しました。')
    expect(log.mutations().slice(before).map(({ method, path }) => `${method} ${path}`)).toEqual([
      'POST /api/tasks/z/restore',
    ])
    await expectOrder(page, ['Y 3月15日', 'Z 期限なし'])
    expect((await serverApi.tasks()).map((t) => t.id)).toEqual(['y', 'z'])
  })

  test('U-5 削除のメッセージがほかの成功のメッセージに置き換わったら、戻せない', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await deleteOne(page, 'X 3月12日')
    await expect(undoButton(page)).toBeVisible()
    await ui.item(page, 'Y 3月15日').getByRole('checkbox').check()
    await ui.bulk(page, '選択したタスクを進行中にする').click()
    await expect(ui.status(page)).toHaveText('1 件の状態を変更しました。')
    await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toHaveCount(0)
  })
})
