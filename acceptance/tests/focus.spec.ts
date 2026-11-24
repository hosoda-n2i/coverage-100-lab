import type { Locator, Page } from '@playwright/test'
import { chooseMenuItem, expect, openMenu, task, test, ui } from './fixtures'

const at = (day: number) => `2026-01-${String(day).padStart(2, '0')}T00:00:00.000Z`
// Shown newest first: A, B, C.
const tasks = () => [
  task({ id: 'a', title: 'タスクA', createdAt: at(3) }),
  task({ id: 'b', title: 'タスクB', createdAt: at(2) }),
  task({ id: 'c', title: 'タスクC', createdAt: at(1) }),
]

/**
 * Index of the focused element among the elements that Tab can reach in the dialog, in document
 * order: -1 when the focus is inside the dialog on something else, null when it is outside.
 */
async function focusIndexIn(dialog: Locator): Promise<number | null> {
  return dialog.evaluate((root) => {
    const active = document.activeElement
    if (!active || !root.contains(active)) return null
    const items = Array.from(
      root.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'),
    ).filter((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length > 0)
    return items.indexOf(active as HTMLElement)
  })
}

async function tabbableCount(dialog: Locator): Promise<number> {
  return dialog.evaluate(
    (root) =>
      Array.from(root.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')).filter(
        (el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length > 0,
      ).length,
  )
}

async function focusTabbable(dialog: Locator, index: number) {
  await dialog.evaluate((root, i) => {
    const items = Array.from(
      root.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'),
    ).filter((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length > 0)
    items[i < 0 ? items.length + i : i].focus()
  }, index)
}

async function expectWrap(page: Page, dialog: Locator) {
  const n = await tabbableCount(dialog)
  expect(n).toBeGreaterThan(1)
  await focusTabbable(dialog, -1)
  await page.keyboard.press('Tab')
  await expect.poll(() => focusIndexIn(dialog)).toBe(0)
  await page.keyboard.press('Shift+Tab')
  await expect.poll(() => focusIndexIn(dialog)).toBe(n - 1)
  // Going all the way round never leaves the dialog.
  for (let i = 0; i < n + 2; i += 1) {
    await page.keyboard.press('Shift+Tab')
    expect(await focusIndexIn(dialog), `outside the dialog after ${i + 1} Shift+Tab`).not.toBeNull()
  }
}

const menuItem = (page: Page, name: '編集' | '削除') =>
  page.getByRole('menu').getByRole('menuitem', { name, exact: true })

test.describe('フォーカス', () => {
  test('K-1 追加と編集のダイアログを開いたら「タイトル」にフォーカスを移す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await ui.addButton(page).click()
    await expect(ui.field(ui.addDialog(page), 'タイトル')).toBeFocused()
    await page.keyboard.press('Escape')
    await chooseMenuItem(page, 'タスクB', '編集')
    await expect(ui.field(ui.editDialog(page), 'タイトル')).toBeFocused()
  })

  test('K-1 削除の確認のダイアログを開いたら「キャンセル」にフォーカスを移す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await chooseMenuItem(page, 'タスクB', '削除')
    await expect(ui.deleteDialog(page).getByRole('button', { name: 'キャンセル', exact: true })).toBeFocused()
    await page.keyboard.press('Escape')
    await ui.checkbox(page, 'タスクA').check()
    await ui.bulk(page, '選択したタスクを削除').click()
    await expect(ui.bulkDeleteDialog(page).getByRole('button', { name: 'キャンセル', exact: true })).toBeFocused()
  })

  test('K-2 追加のダイアログを閉じたら「タスクを追加」にフォーカスを戻す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await ui.addButton(page).click()
    await ui.addDialog(page).getByRole('button', { name: 'キャンセル', exact: true }).click()
    await expect(ui.addButton(page)).toBeFocused()
    await ui.keyword(page).click()
    await ui.addButton(page).click()
    await ui.field(ui.addDialog(page), 'タイトル').fill('新しいタスク')
    await ui.addDialog(page).getByRole('button', { name: '保存', exact: true }).click()
    await expect(ui.addDialog(page)).toHaveCount(0)
    await expect(ui.addButton(page)).toBeFocused()
  })

  test('K-2 編集のダイアログを閉じたら、そのタスクのメニューを開くボタンにフォーカスを戻す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await chooseMenuItem(page, 'タスクB', '編集')
    await page.keyboard.press('Escape')
    await expect(ui.editDialog(page)).toHaveCount(0)
    await expect(ui.menuButton(page, 'タスクB')).toBeFocused()
    await chooseMenuItem(page, 'タスクB', '編集')
    await ui.field(ui.editDialog(page), 'タイトル').fill('タスクB2')
    await ui.editDialog(page).getByRole('button', { name: '保存', exact: true }).click()
    await expect(ui.editDialog(page)).toHaveCount(0)
    await expect(ui.menuButton(page, 'タスクB2')).toBeFocused()
  })

  test('K-2 編集で一覧に表示されなくなったら「タスクを追加」にフォーカスを移す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await ui.keyword(page).fill('タスク')
    await chooseMenuItem(page, 'タスクB', '編集')
    await ui.field(ui.editDialog(page), 'タイトル').fill('別の名前')
    await ui.editDialog(page).getByRole('button', { name: '保存', exact: true }).click()
    await expect(ui.editDialog(page)).toHaveCount(0)
    await expect(ui.addButton(page)).toBeFocused()
  })

  test('K-2 削除の確認を閉じたら、メニューを開くボタンか「選択したタスクを削除」にフォーカスを戻す', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: tasks() })
    await chooseMenuItem(page, 'タスクC', '削除')
    await ui.deleteDialog(page).getByRole('button', { name: 'キャンセル', exact: true }).click()
    await expect(ui.menuButton(page, 'タスクC')).toBeFocused()
    await ui.checkbox(page, 'タスクA').check()
    await ui.bulk(page, '選択したタスクを削除').click()
    await page.keyboard.press('Escape')
    await expect(ui.bulkDeleteDialog(page)).toHaveCount(0)
    await expect(ui.bulk(page, '選択したタスクを削除')).toBeFocused()
  })

  test('K-3 削除したあとは、すぐ後ろに並んでいたタスクのメニューを開くボタンにフォーカスを移す', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: tasks() })
    await chooseMenuItem(page, 'タスクB', '削除')
    await ui.deleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
    await expect(ui.deleteDialog(page)).toHaveCount(0)
    await expect(ui.menuButton(page, 'タスクC')).toBeFocused()
  })

  test('K-3 最後のタスクを削除したら、すぐ前のタスク。ほかになければ「タスクを追加」', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await ui.keyword(page).fill('タスク')
    await chooseMenuItem(page, 'タスクC', '削除')
    await ui.deleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
    await expect(ui.deleteDialog(page)).toHaveCount(0)
    await expect(ui.menuButton(page, 'タスクB')).toBeFocused()
    await ui.keyword(page).fill('A')
    await chooseMenuItem(page, 'タスクA', '削除')
    await ui.deleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
    await expect(ui.deleteDialog(page)).toHaveCount(0)
    await expect(ui.addButton(page)).toBeFocused()
  })

  test('K-4 一括の削除のあとは「タスクを追加」にフォーカスを移す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await ui.checkbox(page, 'タスクA').check()
    await ui.bulk(page, '選択したタスクを削除').click()
    await ui.bulkDeleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
    await expect(ui.bulkDeleteDialog(page)).toHaveCount(0)
    await expect(ui.addButton(page)).toBeFocused()
  })

  test('K-4 404 で編集と削除のダイアログを閉じたあとは「タスクを追加」にフォーカスを移す', async ({
    page,
    setup,
    serverApi,
  }) => {
    await setup({ tasks: tasks() })
    await chooseMenuItem(page, 'タスクB', '編集')
    await serverApi.remove('b')
    await ui.editDialog(page).getByRole('button', { name: '保存', exact: true }).click()
    await expect(ui.editDialog(page)).toHaveCount(0)
    await expect(ui.addButton(page)).toBeFocused()
    await chooseMenuItem(page, 'タスクC', '削除')
    await serverApi.remove('c')
    await ui.deleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
    await expect(ui.deleteDialog(page)).toHaveCount(0)
    await expect(ui.addButton(page)).toBeFocused()
  })

  test('K-5 追加と編集のダイアログでは、Tab と Shift+Tab が端で反対の端へ移り、外に出ない', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await ui.addButton(page).click()
    await expectWrap(page, ui.addDialog(page))
    await page.keyboard.press('Escape')
    await chooseMenuItem(page, 'タスクA', '編集')
    await expectWrap(page, ui.editDialog(page))
  })

  test('K-5 削除の確認のダイアログでも、Tab と Shift+Tab が端で反対の端へ移り、外に出ない', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await chooseMenuItem(page, 'タスクA', '削除')
    await expectWrap(page, ui.deleteDialog(page))
    await page.keyboard.press('Escape')
    await ui.checkbox(page, 'タスクB').check()
    await ui.bulk(page, '選択したタスクを削除').click()
    await expectWrap(page, ui.bulkDeleteDialog(page))
  })

  test('K-6 メニューを開いたら「編集」にフォーカスを移す（クリックでも Enter キーでも）', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await openMenu(page, 'タスクA')
    await expect(menuItem(page, '編集')).toBeFocused()
    await ui.menuButton(page, 'タスクA').click()
    await expect(page.getByRole('menu')).toHaveCount(0)
    await ui.menuButton(page, 'タスクB').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menu')).toBeVisible()
    await expect(menuItem(page, '編集')).toBeFocused()
  })

  test('K-6 ↓ ↑ キーで項目を移り、端では反対の端へ。Home と End で最初と最後へ', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await openMenu(page, 'タスクA')
    await expect(menuItem(page, '編集')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(menuItem(page, '削除')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(menuItem(page, '編集')).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await expect(menuItem(page, '削除')).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await expect(menuItem(page, '編集')).toBeFocused()
    await page.keyboard.press('End')
    await expect(menuItem(page, '削除')).toBeFocused()
    await page.keyboard.press('Home')
    await expect(menuItem(page, '編集')).toBeFocused()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await expect(ui.deleteDialog(page)).toBeVisible()
  })

  test('K-7 Esc キーでメニューを閉じたら、メニューを開くボタンにフォーカスを戻す', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await openMenu(page, 'タスクB')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(ui.menuButton(page, 'タスクB')).toBeFocused()
  })
})
