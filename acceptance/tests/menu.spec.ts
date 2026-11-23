import { chooseMenuItem, expect, openMenu, task, test, ui } from './fixtures'

const twoTasks = () => [task({ id: 'a', title: 'タスクA' }), task({ id: 'b', title: 'タスクB' })]

test.describe('メニュー', () => {
  test('M-1 メニューを開くボタン「{タイトル} のメニュー」を押すと、メニューと項目「編集」「削除」を表示する', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: twoTasks() })
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(page.getByRole('menuitem')).toHaveCount(0)
    await ui.menuButton(page, 'タスクA').click()
    const menu = page.getByRole('menu')
    await expect(menu).toHaveCount(1)
    await expect(menu.getByRole('menuitem')).toHaveCount(2)
    await expect(menu.getByRole('menuitem', { name: '編集', exact: true })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: '削除', exact: true })).toBeVisible()
    await expect(page.getByRole('menuitem')).toHaveCount(2)
  })

  test('M-2 同じボタンをもう一度押すとメニューを閉じる', async ({ page, setup }) => {
    await setup({ tasks: twoTasks() })
    await openMenu(page, 'タスクA')
    await ui.menuButton(page, 'タスクA').click()
    await expect(page.getByRole('menu')).toHaveCount(0)
  })

  test('M-2 Esc キーを押すとメニューを閉じる', async ({ page, setup }) => {
    await setup({ tasks: twoTasks() })
    await openMenu(page, 'タスクA')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
  })

  test('M-2 メニューの外をクリックするとメニューを閉じる', async ({ page, setup }) => {
    await setup({ tasks: twoTasks() })
    await openMenu(page, 'タスクA')
    await ui.heading(page).click()
    await expect(page.getByRole('menu')).toHaveCount(0)
  })

  test('M-2 外をクリックしたときは、クリックした要素の操作もそのまま行う（タスクを追加）', async ({ page, setup }) => {
    await setup({ tasks: twoTasks() })
    await openMenu(page, 'タスクA')
    await ui.addButton(page).click()
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(ui.addDialog(page)).toBeVisible()
  })

  test('M-2 外をクリックしたときは、クリックした要素の操作もそのまま行う（状態の変更）', async ({ page, setup }) => {
    const log = await setup({ tasks: twoTasks() })
    await openMenu(page, 'タスクA')
    await ui.item(page, 'タスクB').getByRole('button', { name: '着手する', exact: true }).click()
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(ui.item(page, 'タスクB').getByText('進行中', { exact: true })).toBeVisible()
    expect(log.mutations()).toEqual([{ method: 'PATCH', path: '/api/tasks/b', body: { status: 'doing' } }])
  })

  test('M-2 外をクリックしたときは、クリックした要素の操作もそのまま行う（キーワードの入力）', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: twoTasks() })
    await openMenu(page, 'タスクA')
    await ui.keyword(page).click()
    await expect(page.getByRole('menu')).toHaveCount(0)
    await page.keyboard.type('B')
    await expect(ui.keyword(page)).toHaveValue('B')
    await expect(ui.items(page)).toHaveCount(1)
  })

  test('M-3 ほかのタスクのメニューを開くと、開いていたメニューは閉じる', async ({ page, setup }) => {
    await setup({ tasks: twoTasks() })
    await openMenu(page, 'タスクA')
    await ui.menuButton(page, 'タスクB').click()
    await expect(page.getByRole('menu')).toHaveCount(1)
    await expect(page.getByRole('menuitem', { name: '編集', exact: true })).toHaveCount(1)
    await page.getByRole('menuitem', { name: '編集', exact: true }).click()
    await expect(ui.field(ui.editDialog(page), 'タイトル')).toHaveValue('タスクB')
  })

  test('M-4 項目「編集」を選ぶと、メニューを閉じる', async ({ page, setup }) => {
    await setup({ tasks: twoTasks() })
    await chooseMenuItem(page, 'タスクA', '編集')
    await expect(ui.editDialog(page)).toBeVisible()
    await expect(page.getByRole('menu')).toHaveCount(0)
    await ui.editDialog(page).getByRole('button', { name: 'キャンセル', exact: true }).click()
    await expect(ui.editDialog(page)).toHaveCount(0)
    await expect(page.getByRole('menu')).toHaveCount(0)
  })

  test('M-4 項目「削除」を選ぶと、メニューを閉じる', async ({ page, setup }) => {
    await setup({ tasks: twoTasks() })
    await chooseMenuItem(page, 'タスクA', '削除')
    await expect(ui.deleteDialog(page)).toBeVisible()
    await expect(page.getByRole('menu')).toHaveCount(0)
    await ui.deleteDialog(page).getByRole('button', { name: 'キャンセル', exact: true }).click()
    await expect(ui.deleteDialog(page)).toHaveCount(0)
    await expect(page.getByRole('menu')).toHaveCount(0)
  })
})
