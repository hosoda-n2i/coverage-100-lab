import type { Page } from '@playwright/test'
import {
  BULK_BUTTONS,
  chooseMenuItem,
  chooseStatus,
  expect,
  expectChecked,
  expectDisabled,
  expectOrder,
  expectOutsideInert,
  failApi,
  holdApi,
  isChecked,
  task,
  test,
  ui,
} from './fixtures'

const at = (day: number) => `2026-01-${String(day).padStart(2, '0')}T00:00:00.000Z`
// Shown newest first: A, B, C, D.
const tasks = () => [
  task({ id: 'a', title: 'A 未着手', status: 'todo', createdAt: at(4) }),
  task({ id: 'b', title: 'B 進行中', status: 'doing', createdAt: at(3) }),
  task({ id: 'c', title: 'C 完了', status: 'done', createdAt: at(2) }),
  task({ id: 'd', title: 'D 未着手', status: 'todo', createdAt: at(1) }),
]
const TITLES = ['A 未着手', 'B 進行中', 'C 完了', 'D 未着手']

async function select(page: Page, ...titles: string[]) {
  for (const title of titles) await ui.checkbox(page, title).check()
}

const mutationPaths = (log: { mutations: () => { method: string; path: string; body: unknown }[] }) =>
  log
    .mutations()
    .map(({ method, path, body }) => ({ method, path, body }))
    .sort((x, y) => (x.path < y.path ? -1 : 1))

test.describe('複数選択と一括の操作', () => {
  test('B-1 タスクごとに、名前「{タイトル} を選択」のチェックボックスを置き、初めはどれも選んでいない', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: tasks() })
    for (const title of TITLES) {
      const box = ui.checkbox(page, title)
      await expect(box).toHaveCount(1)
      expect(await box.evaluate((el) => [el.tagName, (el as HTMLInputElement).type])).toEqual(['INPUT', 'checkbox'])
      expect(await isChecked(box)).toBe(false)
    }
  })

  test('B-2 「表示中をすべて選択」は一覧を表示している間だけ表示する', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await expect(ui.selectAll(page)).toHaveCount(1)
    expect(await ui.selectAll(page).evaluate((el) => (el as HTMLInputElement).type)).toBe('checkbox')
    await ui.keyword(page).fill('該当なし')
    await expect(page.getByText('条件に合うタスクはありません。', { exact: true })).toBeVisible()
    await expect(ui.selectAll(page)).toHaveCount(0)
    await ui.keyword(page).fill('')
    await expect(ui.selectAll(page)).toHaveCount(1)
  })

  test('B-2 「表示中をすべて選択」は、表示中のタスクがすべて選ばれているときだけチェックが入る', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: tasks() })
    await expectChecked(ui.selectAll(page), false)
    await select(page, 'A 未着手', 'B 進行中', 'C 完了')
    await expectChecked(ui.selectAll(page), false)
    await select(page, 'D 未着手')
    await expectChecked(ui.selectAll(page), true)
    await ui.checkbox(page, 'B 進行中').uncheck()
    await expectChecked(ui.selectAll(page), false)
    await chooseStatus(page, '未着手')
    await expectChecked(ui.selectAll(page), true)
  })

  test('B-2 タスクが 0 件のときは「表示中をすべて選択」を表示しない', async ({ page, setup }) => {
    await setup({ tasks: [] })
    await expect(page.getByText('タスクはまだありません。', { exact: true })).toBeVisible()
    await expect(ui.selectAll(page)).toHaveCount(0)
  })

  test('B-3 「表示中をすべて選択」で表示中のタスクをすべて選び、もう一度押すとすべて外す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await chooseStatus(page, '未着手')
    await ui.selectAll(page).click()
    await expect(ui.selectedCount(page, 2)).toBeVisible()
    await chooseStatus(page, 'すべて')
    await expectChecked(ui.checkbox(page, 'A 未着手'), true)
    await expectChecked(ui.checkbox(page, 'D 未着手'), true)
    await expectChecked(ui.checkbox(page, 'B 進行中'), false)
    await expectChecked(ui.selectAll(page), false)
    await ui.selectAll(page).click()
    await expect(ui.selectedCount(page, 4)).toBeVisible()
    for (const title of TITLES) await expectChecked(ui.checkbox(page, title), true)
    await ui.selectAll(page).click()
    for (const title of TITLES) await expectChecked(ui.checkbox(page, title), false)
    await expect(page.getByText(/件を選択中/)).toHaveCount(0)
  })

  test('B-4 絞り込みで表示されなくなったタスクは選択から外し、もう一度表示されても選んだ状態に戻さない', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: tasks() })
    await select(page, 'A 未着手', 'B 進行中')
    await expect(ui.selectedCount(page, 2)).toBeVisible()
    await chooseStatus(page, '未着手')
    await expect(ui.selectedCount(page, 1)).toBeVisible()
    await chooseStatus(page, 'すべて')
    await expectChecked(ui.checkbox(page, 'B 進行中'), false)
    await expect(ui.selectedCount(page, 1)).toBeVisible()
    await ui.keyword(page).fill('D')
    await expect(page.getByText(/件を選択中/)).toHaveCount(0)
    await ui.keyword(page).fill('')
    await expectChecked(ui.checkbox(page, 'A 未着手'), false)
  })

  test('B-4 状態の変更と削除で表示されなくなったタスクは選択から外す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await chooseStatus(page, '未着手')
    await select(page, 'A 未着手', 'D 未着手')
    await ui.item(page, 'A 未着手').getByRole('button', { name: '着手する', exact: true }).click()
    await expectOrder(page, ['D 未着手'])
    await expect(ui.selectedCount(page, 1)).toBeVisible()
    await chooseStatus(page, 'すべて')
    await expectChecked(ui.checkbox(page, 'A 未着手'), false)
    await select(page, 'B 進行中')
    await expect(ui.selectedCount(page, 2)).toBeVisible()
    await chooseMenuItem(page, 'B 進行中', '削除')
    await ui.deleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
    await expect(ui.deleteDialog(page)).toHaveCount(0)
    await expect(ui.selectedCount(page, 1)).toBeVisible()
  })

  test('B-4 再取得で表示されなくなったタスクは選択から外す', async ({ page, setup, serverApi }) => {
    await setup({ tasks: tasks() })
    await select(page, 'B 進行中', 'C 完了')
    await serverApi.remove('b')
    await serverApi.remove('a')
    // A was removed on the server: 404, then refetch.
    await ui.item(page, 'A 未着手').getByRole('button', { name: '着手する', exact: true }).click()
    await expectOrder(page, ['C 完了', 'D 未着手'])
    await expect(ui.selectedCount(page, 1)).toBeVisible()
    await expectChecked(ui.checkbox(page, 'C 完了'), true)
  })

  test('B-5 1 件以上選んでいる間だけ、選択中の件数と一括の操作のボタン 4 つを表示する', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await expect(page.getByText(/件を選択中/)).toHaveCount(0)
    for (const name of BULK_BUTTONS) await expect(ui.bulk(page, name)).toHaveCount(0)
    await select(page, 'C 完了')
    await expect(ui.selectedCount(page, 1)).toBeVisible()
    for (const name of BULK_BUTTONS) await expect(ui.bulk(page, name)).toBeVisible()
    await select(page, 'A 未着手')
    await expect(ui.selectedCount(page, 2)).toBeVisible()
    await ui.checkbox(page, 'A 未着手').uncheck()
    await ui.checkbox(page, 'C 完了').uncheck()
    await expect(page.getByText(/件を選択中/)).toHaveCount(0)
    for (const name of BULK_BUTTONS) await expect(ui.bulk(page, name)).toHaveCount(0)
  })

  test('B-6 その状態に変えられるタスクにだけ、1 件につき 1 回 PATCH で status を送る', async ({ page, setup }) => {
    const log = await setup({ tasks: tasks() })
    const getsBefore = log.count('GET')
    await select(page, 'A 未着手', 'B 進行中', 'C 完了')
    await ui.bulk(page, '選択したタスクを進行中にする').click()
    await expect(ui.item(page, 'A 未着手').getByText('進行中', { exact: true })).toBeVisible()
    await expect(ui.item(page, 'C 完了').getByText('進行中', { exact: true })).toBeVisible()
    expect(mutationPaths(log)).toEqual([
      { method: 'PATCH', path: '/api/tasks/a', body: { status: 'doing' } },
      { method: 'PATCH', path: '/api/tasks/c', body: { status: 'doing' } },
    ])
    expect(log.count('GET')).toBe(getsBefore)
  })

  test('B-6 いまの状態と違っても、サーバーが認めない変更（未着手→完了）は送らない', async ({ page, setup }) => {
    const log = await setup({ tasks: tasks() })
    await select(page, 'A 未着手', 'B 進行中')
    await ui.bulk(page, '選択したタスクを完了にする').click()
    await expect(ui.item(page, 'B 進行中').getByText('完了', { exact: true })).toBeVisible()
    await expect(ui.status(page)).toHaveText(
      '1 件の状態を変更しました。1 件はその状態に変えられないため、変更していません。',
    )
    expect(mutationPaths(log)).toEqual([{ method: 'PATCH', path: '/api/tasks/b', body: { status: 'done' } }])
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('B-6 変えられるタスクが 1 件もない状態のボタンは押せない', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await select(page, 'C 完了')
    await expectDisabled(ui.bulk(page, '選択したタスクを未着手にする'))
    await expectDisabled(ui.bulk(page, '選択したタスクを完了にする'))
    await expectDisabled(ui.bulk(page, '選択したタスクを進行中にする'), false)
    await expectDisabled(ui.bulk(page, '選択したタスクを削除'), false)
    await ui.checkbox(page, 'C 完了').uncheck()
    await select(page, 'B 進行中')
    await expectDisabled(ui.bulk(page, '選択したタスクを進行中にする'))
    await expectDisabled(ui.bulk(page, '選択したタスクを未着手にする'), false)
    await expectDisabled(ui.bulk(page, '選択したタスクを完了にする'), false)
    await select(page, 'A 未着手')
    await expectDisabled(ui.bulk(page, '選択したタスクを進行中にする'), false)
  })

  test('B-7 応答がすべて返るまで、一括の操作のボタン、チェックボックス、対象のタスクのボタンは押せない', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: tasks() })
    const hold = await holdApi(page, { method: 'PATCH', path: /^\/api\/tasks\/(a|c)$/ }, 2)
    await select(page, 'A 未着手', 'B 進行中', 'C 完了')
    await ui.bulk(page, '選択したタスクを進行中にする').click()
    await hold.arrived
    for (const name of BULK_BUTTONS) await expectDisabled(ui.bulk(page, name))
    await expectDisabled(ui.selectAll(page))
    for (const title of TITLES) await expectDisabled(ui.checkbox(page, title))
    await expectDisabled(ui.item(page, 'A 未着手').getByRole('button', { name: '着手する', exact: true }))
    await expectDisabled(ui.menuButton(page, 'A 未着手'))
    await expectDisabled(ui.item(page, 'C 完了').getByRole('button', { name: '進行中に戻す', exact: true }))
    await expectDisabled(ui.menuButton(page, 'C 完了'))
    // B was not sent, so it stays usable.
    await expectDisabled(ui.item(page, 'B 進行中').getByRole('button', { name: '完了にする', exact: true }), false)
    await expectDisabled(ui.menuButton(page, 'B 進行中'), false)
    hold.release()
    await expect(ui.item(page, 'A 未着手').getByText('進行中', { exact: true })).toBeVisible()
    await expectDisabled(ui.checkbox(page, 'A 未着手'), false)
    await expectDisabled(ui.selectAll(page), false)
  })

  test('B-8 成功したタスクを応答で置き換え、「{n} 件の状態を変更しました。」を表示する', async ({ page, setup }) => {
    const log = await setup({ tasks: tasks() })
    const getsBefore = log.count('GET')
    await select(page, 'A 未着手', 'D 未着手')
    await ui.bulk(page, '選択したタスクを進行中にする').click()
    await expect(ui.status(page)).toHaveText('2 件の状態を変更しました。')
    await expect(ui.item(page, 'A 未着手').getByText('進行中', { exact: true })).toBeVisible()
    await expect(ui.item(page, 'D 未着手').getByText('進行中', { exact: true })).toBeVisible()
    await expect(ui.item(page, 'D 未着手').getByRole('button', { name: '完了にする', exact: true })).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
    expect(log.count('GET')).toBe(getsBefore)
  })

  test('B-8 送らなかったタスクがあれば、その件数を同じメッセージの続きに足す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await select(page, 'A 未着手', 'B 進行中', 'C 完了')
    await ui.bulk(page, '選択したタスクを進行中にする').click()
    await expect(ui.status(page)).toHaveText(
      '2 件の状態を変更しました。1 件はその状態に変えられないため、変更していません。',
    )
  })

  test('B-8 成功のあと、並び順と絞り込みを当て直す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await chooseStatus(page, '未着手')
    await ui.selectAll(page).click()
    await ui.bulk(page, '選択したタスクを進行中にする').click()
    await expect(page.getByText('条件に合うタスクはありません。', { exact: true })).toBeVisible()
    await chooseStatus(page, '進行中')
    await expectOrder(page, ['A 未着手', 'B 進行中', 'D 未着手'])
  })

  test('B-9 失敗があれば「{k} 件の状態を変更できませんでした。」を表示し、成功のメッセージも出す。500 では再取得しない', async ({
    page,
    setup,
  }) => {
    const log = await setup({ tasks: tasks() })
    await failApi(page, { method: 'PATCH', path: '/api/tasks/a' }, 500, 1)
    await select(page, 'A 未着手', 'D 未着手')
    const getsBefore = log.count('GET')
    await ui.bulk(page, '選択したタスクを進行中にする').click()
    await expect(ui.notice(page, '1 件の状態を変更できませんでした。')).toBeVisible()
    await expect(page.getByRole('button', { name: 'メッセージを閉じる', exact: true })).toBeVisible()
    await expect(ui.status(page)).toHaveText('1 件の状態を変更しました。')
    await expect(ui.item(page, 'A 未着手').getByText('未着手', { exact: true })).toBeVisible()
    await expect(ui.item(page, 'D 未着手').getByText('進行中', { exact: true })).toBeVisible()
    expect(log.count('GET')).toBe(getsBefore)
  })

  test('B-9 すべて失敗したら、成功のメッセージは出さない', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await failApi(page, { method: 'PATCH', path: /^\/api\/tasks\/(a|d)$/ }, 'abort')
    await select(page, 'A 未着手', 'D 未着手')
    await ui.bulk(page, '選択したタスクを進行中にする').click()
    await expect(ui.notice(page, '2 件の状態を変更できませんでした。')).toBeVisible()
    await expect(ui.status(page)).toHaveCount(0)
  })

  test('B-9 失敗に 404 か 409 があれば、応答がすべて返ったあとに 1 回だけ再取得する', async ({
    page,
    setup,
    serverApi,
  }) => {
    const log = await setup({ tasks: tasks() })
    await select(page, 'A 未着手', 'C 完了', 'D 未着手')
    await serverApi.patch('a', { status: 'doing' })
    await serverApi.remove('d')
    const getsBefore = log.count('GET', '/api/tasks')
    await ui.bulk(page, '選択したタスクを進行中にする').click()
    await expect(ui.notice(page, '2 件の状態を変更できませんでした。')).toBeVisible()
    await expect(ui.status(page)).toHaveText('1 件の状態を変更しました。')
    await expectOrder(page, ['A 未着手', 'B 進行中', 'C 完了'])
    await expect(ui.item(page, 'A 未着手').getByText('進行中', { exact: true })).toBeVisible()
    await expect(ui.item(page, 'C 完了').getByText('進行中', { exact: true })).toBeVisible()
    expect(log.count('GET', '/api/tasks')).toBe(getsBefore + 1)
  })

  test('B-10 一括の状態の変更のあと、失敗したタスクだけを選んだ状態に残す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await failApi(page, { method: 'PATCH', path: '/api/tasks/a' }, 500, 1)
    await select(page, 'A 未着手', 'B 進行中', 'D 未着手')
    await ui.bulk(page, '選択したタスクを進行中にする').click()
    await expect(ui.notice(page, '1 件の状態を変更できませんでした。')).toBeVisible()
    await expect(ui.selectedCount(page, 1)).toBeVisible()
    await expectChecked(ui.checkbox(page, 'A 未着手'), true)
    await expectChecked(ui.checkbox(page, 'B 進行中'), false)
    await expectChecked(ui.checkbox(page, 'D 未着手'), false)
  })

  test('B-10 すべて成功したら、選択をすべて外す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await select(page, 'A 未着手', 'B 進行中')
    await ui.bulk(page, '選択したタスクを進行中にする').click()
    await expect(ui.status(page)).toContainText('1 件の状態を変更しました。')
    await expect(page.getByText(/件を選択中/)).toHaveCount(0)
    for (const title of TITLES) await expectChecked(ui.checkbox(page, title), false)
  })

  test('B-10 一括の削除のあと、失敗したタスクだけを選んだ状態に残す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await failApi(page, { method: 'DELETE', path: '/api/tasks/b' }, 500, 1)
    await select(page, 'A 未着手', 'B 進行中')
    await ui.bulk(page, '選択したタスクを削除').click()
    await ui.bulkDeleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
    await expect(ui.bulkDeleteDialog(page)).toHaveCount(0)
    await expect(ui.selectedCount(page, 1)).toBeVisible()
    await expectChecked(ui.checkbox(page, 'B 進行中'), true)
  })

  test('B-11 「選択したタスクを削除」で、確認のダイアログ「選択したタスクを削除」を開く', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await select(page, 'A 未着手', 'C 完了')
    await ui.bulk(page, '選択したタスクを削除').click()
    const dialog = ui.bulkDeleteDialog(page)
    await expect(dialog).toBeVisible()
    await expect(page.getByRole('alertdialog')).toHaveCount(1)
    await expect(dialog.getByText('2 件のタスクを削除します。', { exact: true })).toBeVisible()
    await expect(dialog.getByRole('button', { name: '削除する', exact: true })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'キャンセル', exact: true })).toBeVisible()
  })

  test('B-11 「キャンセル」と Esc キーは削除せずに閉じ、外をクリックしても閉じない', async ({ page, setup }) => {
    const log = await setup({ tasks: tasks() })
    await select(page, 'A 未着手')
    const dialog = ui.bulkDeleteDialog(page)
    await ui.bulk(page, '選択したタスクを削除').click()
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await ui.bulk(page, '選択したタスクを削除').click()
    await page.mouse.click(3, 3)
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(log.mutations()).toEqual([])
    await expect(ui.items(page)).toHaveCount(4)
  })

  test('B-11 応答がすべて返るまで「削除中...」で押せず、「キャンセル」も押せず、Esc でも閉じない', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: tasks() })
    const hold = await holdApi(page, { method: 'DELETE', path: /^\/api\/tasks\/(a|b)$/ }, 2)
    await select(page, 'A 未着手', 'B 進行中')
    await ui.bulk(page, '選択したタスクを削除').click()
    const dialog = ui.bulkDeleteDialog(page)
    await dialog.getByRole('button', { name: '削除する', exact: true }).click()
    await hold.arrived
    await expectDisabled(dialog.getByRole('button', { name: '削除中...', exact: true }))
    await expectDisabled(dialog.getByRole('button', { name: 'キャンセル', exact: true }))
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
    hold.release()
    await expect(dialog).toHaveCount(0)
    await expectOrder(page, ['C 完了', 'D 未着手'])
  })

  test('B-12 選んだタスクに 1 件につき 1 回 DELETE を送り、閉じて一覧から消し、「{n} 件のタスクを削除しました。」を表示する', async ({
    page,
    setup,
    serverApi,
  }) => {
    const log = await setup({ tasks: tasks() })
    const getsBefore = log.count('GET')
    await select(page, 'A 未着手', 'C 完了')
    await ui.bulk(page, '選択したタスクを削除').click()
    await ui.bulkDeleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
    await expect(ui.bulkDeleteDialog(page)).toHaveCount(0)
    await expectOrder(page, ['B 進行中', 'D 未着手'])
    await expect(ui.status(page)).toContainText('2 件のタスクを削除しました。')
    await expect(page.getByRole('alert')).toHaveCount(0)
    expect(mutationPaths(log)).toEqual([
      { method: 'DELETE', path: '/api/tasks/a', body: undefined },
      { method: 'DELETE', path: '/api/tasks/c', body: undefined },
    ])
    expect(log.count('GET')).toBe(getsBefore)
    expect((await serverApi.tasks()).map((t) => t.id).sort()).toEqual(['b', 'd'])
  })

  test('B-12 失敗があれば閉じたうえで「{k} 件のタスクを削除できませんでした。」を表示する。500 では再取得しない', async ({
    page,
    setup,
  }) => {
    const log = await setup({ tasks: tasks() })
    await failApi(page, { method: 'DELETE', path: '/api/tasks/a' }, 500, 1)
    await select(page, 'A 未着手', 'B 進行中', 'C 完了')
    const getsBefore = log.count('GET')
    await ui.bulk(page, '選択したタスクを削除').click()
    await ui.bulkDeleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
    await expect(ui.bulkDeleteDialog(page)).toHaveCount(0)
    await expect(ui.notice(page, '1 件のタスクを削除できませんでした。')).toBeVisible()
    await expect(ui.status(page)).toContainText('2 件のタスクを削除しました。')
    await expectOrder(page, ['A 未着手', 'D 未着手'])
    expect(log.count('GET')).toBe(getsBefore)
  })

  test('B-12 すべて失敗しても閉じる。成功のメッセージは出さない', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await failApi(page, { method: 'DELETE', path: /^\/api\/tasks\/(a|b)$/ }, 'abort')
    await select(page, 'A 未着手', 'B 進行中')
    await ui.bulk(page, '選択したタスクを削除').click()
    await ui.bulkDeleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
    await expect(ui.bulkDeleteDialog(page)).toHaveCount(0)
    await expect(ui.notice(page, '2 件のタスクを削除できませんでした。')).toBeVisible()
    await expect(ui.status(page)).toHaveCount(0)
    await expect(ui.items(page)).toHaveCount(4)
  })

  test('B-12 失敗に 404 があれば、応答がすべて返ったあとに 1 回だけ再取得する', async ({ page, setup, serverApi }) => {
    const log = await setup({ tasks: tasks() })
    await select(page, 'A 未着手', 'B 進行中', 'C 完了')
    await serverApi.remove('a')
    await serverApi.remove('b')
    await serverApi.patch('d', { status: 'doing' })
    const getsBefore = log.count('GET', '/api/tasks')
    await ui.bulk(page, '選択したタスクを削除').click()
    await ui.bulkDeleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
    await expect(ui.notice(page, '2 件のタスクを削除できませんでした。')).toBeVisible()
    await expect(ui.status(page)).toContainText('1 件のタスクを削除しました。')
    await expectOrder(page, ['D 未着手'])
    await expect(ui.item(page, 'D 未着手').getByText('進行中', { exact: true })).toBeVisible()
    expect(log.count('GET', '/api/tasks')).toBe(getsBefore + 1)
  })

  test('C-4 一括の削除の確認のダイアログが開いている間、外の要素は操作できない', async ({ page, setup }) => {
    const log = await setup({ tasks: tasks() })
    await select(page, 'B 進行中')
    await ui.bulk(page, '選択したタスクを削除').click()
    await expectOutsideInert(page, log, 'A 未着手')
    await expect(ui.bulkDeleteDialog(page)).toBeVisible()
  })
})
