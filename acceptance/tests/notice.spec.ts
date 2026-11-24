import { expect, failApi, task, test, ui } from './fixtures'
import type { Page } from '@playwright/test'

const T0 = new Date('2027-03-10T12:00:00+09:00')
// Fake time keeps flowing until paused; pause well after page load (load time varies by machine).
const PAUSE_AFTER = 5 * 60_000
const STATUS_FAILED = '状態を変更できませんでした。時間をおいて再度お試しください。'

async function add(page: Page, title: string) {
  await ui.addButton(page).click()
  const dialog = ui.addDialog(page)
  await ui.field(dialog, 'タイトル').fill(title)
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(dialog).toHaveCount(0)
}

test.describe('お知らせ', () => {
  test('N-1 成功のメッセージは役割 status で表示し、3 秒後に要素ごと消す', async ({ page, setup }) => {
    await setup({ clock: 'install', time: T0 })
    await page.clock.pauseAt(new Date(T0.getTime() + PAUSE_AFTER))
    await expect(ui.status(page)).toHaveCount(0)
    await add(page, '一件目')
    await expect(ui.status(page)).toContainText('タスクを追加しました。')
    await page.clock.runFor(2900)
    await expect(ui.status(page)).toContainText('タスクを追加しました。')
    await page.clock.runFor(200)
    await expect(ui.status(page)).toHaveCount(0)
    await expect(page.getByText('タスクを追加しました。')).toHaveCount(0)
  })

  test('N-1 消す前に次の成功のメッセージが出たら置き換え、そこから、置き換えたメッセージの秒数のあとに消す（削除は 5 秒）', async ({
    page,
    setup,
  }) => {
    await setup({ clock: 'install', time: T0, tasks: [task({ id: 'a', title: '消すタスク' })] })
    await page.clock.pauseAt(new Date(T0.getTime() + PAUSE_AFTER))
    await add(page, '一件目')
    await expect(ui.status(page)).toContainText('タスクを追加しました。')
    await page.clock.runFor(2000)
    await ui.menuButton(page, '消すタスク').click()
    await page.getByRole('menuitem', { name: '削除', exact: true }).click()
    await ui.deleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
    await expect(ui.deleteDialog(page)).toHaveCount(0)
    await expect(ui.status(page)).toHaveCount(1)
    await expect(ui.status(page)).toContainText('タスクを削除しました。')
    await expect(page.getByText('タスクを追加しました。')).toHaveCount(0)
    await page.clock.runFor(4900)
    await expect(ui.status(page)).toContainText('タスクを削除しました。')
    await page.clock.runFor(200)
    await expect(ui.status(page)).toHaveCount(0)
  })

  test('N-1 削除のメッセージを、追加のメッセージに置き換えたら、そこから 3 秒後に消す', async ({ page, setup }) => {
    await setup({ clock: 'install', time: T0, tasks: [task({ id: 'a', title: '消すタスク' })] })
    await page.clock.pauseAt(new Date(T0.getTime() + PAUSE_AFTER))
    await ui.menuButton(page, '消すタスク').click()
    await page.getByRole('menuitem', { name: '削除', exact: true }).click()
    await ui.deleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
    await expect(ui.status(page)).toContainText('タスクを削除しました。')
    await page.clock.runFor(1000)
    await add(page, '二件目')
    await expect(ui.status(page)).toHaveCount(1)
    await expect(ui.status(page)).toContainText('タスクを追加しました。')
    await page.clock.runFor(2900)
    await expect(ui.status(page)).toContainText('タスクを追加しました。')
    await page.clock.runFor(200)
    await expect(ui.status(page)).toHaveCount(0)
  })

  test('N-2 エラーのメッセージは役割 alert で「メッセージを閉じる」を添え、押すまで表示する', async ({
    page,
    setup,
  }) => {
    await setup({ clock: 'install', time: T0, tasks: [task({ id: 'a', title: '対象' })] })
    await page.clock.pauseAt(new Date(T0.getTime() + PAUSE_AFTER))
    await expect(page.getByRole('alert')).toHaveCount(0)
    await failApi(page, { method: 'PATCH', path: '/api/tasks/a' }, 500)
    await ui.item(page, '対象').getByRole('button', { name: '着手する', exact: true }).click()
    await expect(ui.notice(page, STATUS_FAILED)).toBeVisible()
    await page.clock.runFor(60_000)
    await expect(ui.notice(page, STATUS_FAILED)).toBeVisible()
    await page.getByRole('button', { name: 'メッセージを閉じる', exact: true }).click()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.getByText(STATUS_FAILED)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'メッセージを閉じる', exact: true })).toHaveCount(0)
  })

  test('N-2 新しいエラーのメッセージが出たら、それに置き換える', async ({ page, setup, serverApi }) => {
    await setup({ tasks: [task({ id: 'a', title: '失敗する' }), task({ id: 'b', title: '消されている' })] })
    await failApi(page, { method: 'PATCH', path: '/api/tasks/a' }, 500)
    await ui.item(page, '失敗する').getByRole('button', { name: '着手する', exact: true }).click()
    await expect(ui.notice(page, STATUS_FAILED)).toBeVisible()
    await serverApi.remove('b')
    await ui.item(page, '消されている').getByRole('button', { name: '着手する', exact: true }).click()
    await expect(ui.notice(page, 'このタスクは既に削除されています。')).toBeVisible()
    await expect(page.getByText(STATUS_FAILED)).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'メッセージを閉じる', exact: true })).toHaveCount(1)
  })

  test('N-3 成功のメッセージとエラーのメッセージは別々に扱い、同時に表示することがある', async ({ page, setup }) => {
    await setup({ clock: 'install', time: T0, tasks: [task({ id: 'a', title: '対象' })] })
    await page.clock.pauseAt(new Date(T0.getTime() + PAUSE_AFTER))
    await add(page, '追加した')
    await expect(ui.status(page)).toContainText('タスクを追加しました。')
    await failApi(page, { method: 'PATCH', path: '/api/tasks/a' }, 500)
    await ui.item(page, '対象').getByRole('button', { name: '着手する', exact: true }).click()
    await expect(ui.notice(page, STATUS_FAILED)).toBeVisible()
    await expect(ui.status(page)).toContainText('タスクを追加しました。')
    // Closing the error keeps the success message; the success message timing out keeps the error.
    await page.getByRole('button', { name: 'メッセージを閉じる', exact: true }).click()
    await expect(ui.status(page)).toContainText('タスクを追加しました。')
    await ui.item(page, '対象').getByRole('button', { name: '着手する', exact: true }).click()
    await expect(ui.notice(page, STATUS_FAILED)).toBeVisible()
    await page.clock.runFor(3100)
    await expect(ui.status(page)).toHaveCount(0)
    await expect(ui.notice(page, STATUS_FAILED)).toBeVisible()
  })
})
