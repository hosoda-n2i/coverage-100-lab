import {
  chooseMenuItem,
  expect,
  expectDisabled,
  expectOrder,
  expectOutsideInert,
  failApi,
  holdApi,
  task,
  test,
  ui,
} from './fixtures'
import type { Locator, Page } from '@playwright/test'

const DELETE_FAILED = '削除に失敗しました。時間をおいて再度お試しください。'

async function openDelete(page: Page, title: string): Promise<Locator> {
  await chooseMenuItem(page, title, '削除')
  const dialog = ui.deleteDialog(page)
  await expect(dialog).toBeVisible()
  return dialog
}

const confirm = (dialog: Locator) => dialog.getByRole('button', { name: '削除する', exact: true }).click()
const tasks = () => [task({ id: 'd1', title: '牛乳を買う' }), task({ id: 'd2', title: 'パンを買う' })]

test.describe('削除', () => {
  test('D-1 「削除」を選ぶと、確認のダイアログ（alertdialog「タスクを削除」）を開く。本文とボタン', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: tasks() })
    const dialog = await openDelete(page, '牛乳を買う')
    await expect(page.getByRole('alertdialog')).toHaveCount(1)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(dialog.getByText('「牛乳を買う」を削除します。この操作は取り消せません。', { exact: true })).toBeVisible()
    await expect(dialog.getByRole('button', { name: '削除する', exact: true })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'キャンセル', exact: true })).toBeVisible()
  })

  test('D-2 「キャンセル」を押すと、削除せずに閉じる', async ({ page, setup }) => {
    const log = await setup({ tasks: tasks() })
    const dialog = await openDelete(page, '牛乳を買う')
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    expect(log.mutations()).toEqual([])
    await expect(ui.item(page, '牛乳を買う')).toBeVisible()
  })

  test('D-2 Esc キーを押すと、削除せずに閉じる', async ({ page, setup }) => {
    const log = await setup({ tasks: tasks() })
    const dialog = await openDelete(page, '牛乳を買う')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(log.mutations()).toEqual([])
    await expect(ui.items(page)).toHaveCount(2)
  })

  test('D-2 ダイアログの外をクリックしても閉じない', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    const dialog = await openDelete(page, '牛乳を買う')
    const viewport = page.viewportSize()!
    await page.mouse.click(3, 3)
    await page.mouse.click(viewport.width - 3, viewport.height - 3)
    await expect(dialog).toBeVisible()
  })

  test('D-3 「削除する」を押すと DELETE を送り、閉じて一覧から消し、「タスクを削除しました。」を表示する', async ({
    page,
    setup,
    serverApi,
  }) => {
    const log = await setup({ tasks: tasks() })
    const getsBefore = log.count('GET')
    const dialog = await openDelete(page, '牛乳を買う')
    await confirm(dialog)
    await expect(dialog).toHaveCount(0)
    await expectOrder(page, ['パンを買う'])
    await expect(ui.status(page)).toContainText('タスクを削除しました。')
    await expect(ui.count(page, 1)).toBeVisible()
    expect(log.mutations().map(({ method, path }) => ({ method, path }))).toEqual([{ method: 'DELETE', path: '/api/tasks/d1' }])
    expect(log.count('GET')).toBe(getsBefore)
    expect((await serverApi.tasks()).map((t) => t.id)).toEqual(['d2'])
  })

  test('D-3 最後の 1 件を消すと「タスクはまだありません。」を表示する', async ({ page, setup }) => {
    await setup({ tasks: [task({ title: '最後の 1 件' })] })
    await confirm(await openDelete(page, '最後の 1 件'))
    await expect(page.getByText('タスクはまだありません。', { exact: true })).toBeVisible()
    await expect(ui.count(page, 0)).toBeVisible()
  })

  test('D-4 応答が返るまで「削除中...」で押せず、「キャンセル」も押せず、Esc でも閉じない', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    const hold = await holdApi(page, { method: 'DELETE', path: '/api/tasks/d1' })
    const dialog = await openDelete(page, '牛乳を買う')
    await confirm(dialog)
    await hold.arrived
    await expectDisabled(dialog.getByRole('button', { name: '削除中...', exact: true }))
    await expect(dialog.getByRole('button', { name: '削除する', exact: true })).toHaveCount(0)
    await expectDisabled(dialog.getByRole('button', { name: 'キャンセル', exact: true }))
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
    hold.release()
    await expect(dialog).toHaveCount(0)
    await expectOrder(page, ['パンを買う'])
  })

  for (const failure of ['abort', 500, 409] as const) {
    test(`D-5 ${failure === 'abort' ? '通信の失敗' : `${failure} の応答`}なら、開いたままダイアログの中に alert を表示し、ボタンはまた押せる`, async ({
      page,
      setup,
    }) => {
      await setup({ tasks: tasks() })
      await failApi(page, { method: 'DELETE', path: '/api/tasks/d1' }, failure, 1)
      const dialog = await openDelete(page, '牛乳を買う')
      await confirm(dialog)
      await expect(dialog.getByRole('alert')).toContainText(DELETE_FAILED)
      await expect(dialog).toBeVisible()
      await expectDisabled(dialog.getByRole('button', { name: '削除する', exact: true }), false)
      await expectDisabled(dialog.getByRole('button', { name: 'キャンセル', exact: true }), false)
      await expect(ui.outside.item(page, '牛乳を買う')).toHaveCount(1)
      await confirm(dialog)
      await expect(dialog).toHaveCount(0)
      await expectOrder(page, ['パンを買う'])
    })
  }

  test('D-6 404 なら、閉じて「このタスクは既に削除されています。」を表示し、再取得する', async ({
    page,
    setup,
    serverApi,
  }) => {
    const log = await setup({ tasks: tasks() })
    const dialog = await openDelete(page, '牛乳を買う')
    await serverApi.remove('d1')
    await serverApi.patch('d2', { status: 'doing' })
    const getsBefore = log.count('GET', '/api/tasks')
    await confirm(dialog)
    await expect(dialog).toHaveCount(0)
    await expect(ui.notice(page, 'このタスクは既に削除されています。')).toBeVisible()
    await expect(page.getByRole('button', { name: 'メッセージを閉じる', exact: true })).toBeVisible()
    await expectOrder(page, ['パンを買う'])
    await expect(ui.item(page, 'パンを買う').getByText('進行中', { exact: true })).toBeVisible()
    expect(log.count('GET', '/api/tasks')).toBe(getsBefore + 1)
  })

  test('D-7 削除の失敗のメッセージは、次に「削除する」を押したときに消す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await failApi(page, { method: 'DELETE', path: '/api/tasks/d1' }, 500, 1)
    const dialog = await openDelete(page, '牛乳を買う')
    await confirm(dialog)
    await expect(dialog.getByRole('alert')).toContainText(DELETE_FAILED)
    const hold = await holdApi(page, { method: 'DELETE', path: '/api/tasks/d1' })
    await confirm(dialog)
    await hold.arrived
    await expect(dialog.getByText(DELETE_FAILED)).toHaveCount(0)
    hold.release()
    await expect(dialog).toHaveCount(0)
  })

  test('D-7 削除の失敗のメッセージは、ダイアログを閉じたときに消す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await failApi(page, { method: 'DELETE', path: '/api/tasks/d1' }, 500)
    let dialog = await openDelete(page, '牛乳を買う')
    await confirm(dialog)
    await expect(dialog.getByRole('alert')).toContainText(DELETE_FAILED)
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByText(DELETE_FAILED)).toHaveCount(0)
    dialog = await openDelete(page, '牛乳を買う')
    await expect(dialog.getByText(DELETE_FAILED)).toHaveCount(0)
    await confirm(dialog)
    await expect(dialog.getByRole('alert')).toContainText(DELETE_FAILED)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    dialog = await openDelete(page, 'パンを買う')
    await expect(dialog.getByText(DELETE_FAILED)).toHaveCount(0)
  })

  test('C-4 削除の確認のダイアログが開いている間、外の要素は操作できない', async ({ page, setup }) => {
    const log = await setup({ tasks: tasks() })
    const dialog = await openDelete(page, '牛乳を買う')
    await expectOutsideInert(page, log, 'パンを買う')
    await expect(dialog).toBeVisible()
  })
})
