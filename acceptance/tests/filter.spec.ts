import {
  chooseMenuItem,
  chooseSort,
  chooseStatus,
  expect,
  expectOrder,
  optionLabels,
  selectedLabel,
  task,
  test,
  ui,
} from './fixtures'

const tasks = () => [
  task({ id: 'a', title: 'Write Report', status: 'todo', createdAt: '2026-01-05T00:00:00.000Z' }),
  task({ id: 'b', title: 'report review', status: 'doing', createdAt: '2026-01-04T00:00:00.000Z' }),
  task({ id: 'c', title: '買い物', status: 'doing', createdAt: '2026-01-03T00:00:00.000Z' }),
  task({ id: 'd', title: 'REPORT 提出', status: 'done', createdAt: '2026-01-02T00:00:00.000Z' }),
  task({ id: 'e', title: '掃除', status: 'todo', createdAt: '2026-01-01T00:00:00.000Z' }),
]

test.describe('絞り込み', () => {
  test('F-1 「状態」はラベル付きのセレクトで、選択肢は「すべて」「未着手」「進行中」「完了」、初期値は「すべて」', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: tasks() })
    const select = ui.statusFilter(page)
    expect(await select.evaluate((el) => el.tagName)).toBe('SELECT')
    expect(await optionLabels(select)).toEqual(['すべて', '未着手', '進行中', '完了'])
    expect(await selectedLabel(select)).toBe('すべて')
    await expect(ui.items(page)).toHaveCount(5)
    await expect(ui.count(page, 5)).toBeVisible()
  })

  test('F-1 「すべて」以外を選ぶと、その状態のタスクだけを表示する', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await chooseStatus(page, '未着手')
    await expectOrder(page, ['Write Report', '掃除'])
    await chooseStatus(page, '進行中')
    await expectOrder(page, ['report review', '買い物'])
    await chooseStatus(page, '完了')
    await expectOrder(page, ['REPORT 提出'])
    await chooseStatus(page, 'すべて')
    await expect(ui.items(page)).toHaveCount(5)
  })

  test('F-2 「キーワード」は type="text" の入力欄', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    const input = ui.keyword(page)
    expect(await input.evaluate((el) => [el.tagName, (el as HTMLInputElement).type])).toEqual(['INPUT', 'text'])
    await expect(input).toHaveValue('')
  })

  test('F-2 前後の空白を除いたキーワードを、英字の大文字と小文字を区別せずにタイトルから探す', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: tasks() })
    await ui.keyword(page).fill('  rEpOrT　')
    await expectOrder(page, ['Write Report', 'report review', 'REPORT 提出'])
    await ui.keyword(page).fill('買い')
    await expectOrder(page, ['買い物'])
    await ui.keyword(page).fill('t r')
    await expectOrder(page, ['report review'])
  })

  test('F-2 キーワードが空、または空白だけなら絞り込まない', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await ui.keyword(page).fill('   ')
    await expect(ui.items(page)).toHaveCount(5)
    await expect(ui.count(page, 5)).toBeVisible()
    await ui.keyword(page).fill('')
    await expect(ui.items(page)).toHaveCount(5)
  })

  test('F-3 「状態」と「キーワード」の両方に合うタスクだけを表示する', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await chooseStatus(page, '進行中')
    await ui.keyword(page).fill('report')
    await expectOrder(page, ['report review'])
    await expect(ui.count(page, 1)).toBeVisible()
  })

  test('F-4 入力のたびにすぐ反映し、件数は絞り込んだあとの件数', async ({ page, setup }) => {
    // Fake timers are paused: an update that waits for a timer (debounce) never shows up.
    await setup({ tasks: tasks(), clock: 'install' })
    await page.clock.pauseAt(new Date('2027-03-10T12:05:00+09:00'))
    await expect(ui.count(page, 5)).toBeVisible()
    await ui.keyword(page).pressSequentially('w')
    await expect(ui.count(page, 2)).toBeVisible()
    await expect(ui.items(page)).toHaveCount(2)
    await ui.keyword(page).pressSequentially('r')
    await expect(ui.count(page, 1)).toBeVisible()
    await expectOrder(page, ['Write Report'])
    await chooseStatus(page, '完了')
    await expect(ui.count(page, 0)).toBeVisible()
    await chooseStatus(page, '未着手')
    await expect(ui.count(page, 1)).toBeVisible()
  })

  test('F-5 タスクがあり絞り込みに合うタスクが 0 件なら「条件に合うタスクはありません。」と「0 件」を表示し、一覧を表示しない', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: tasks() })
    await ui.keyword(page).fill('存在しない')
    await expect(page.getByText('条件に合うタスクはありません。', { exact: true })).toBeVisible()
    await expect(ui.count(page, 0)).toBeVisible()
    await expect(ui.list(page)).toHaveCount(0)
    await expect(page.getByText('タスクはまだありません。', { exact: true })).toHaveCount(0)
    await ui.keyword(page).fill('')
    await chooseStatus(page, '完了')
    await ui.keyword(page).fill('掃除')
    await expect(page.getByText('条件に合うタスクはありません。', { exact: true })).toBeVisible()
  })

  test('F-6 追加のあとも絞り込みの指定を保つ', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await chooseStatus(page, '進行中')
    await ui.keyword(page).fill('re')
    await ui.addButton(page).click()
    const dialog = ui.addDialog(page)
    await ui.field(dialog, 'タイトル').fill('review again')
    await dialog.getByRole('button', { name: '保存', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    expect(await selectedLabel(ui.statusFilter(page))).toBe('進行中')
    await expect(ui.keyword(page)).toHaveValue('re')
    await expectOrder(page, ['report review'])
  })

  test('F-6 編集のあとも絞り込みの指定を保つ', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await ui.keyword(page).fill('report')
    await chooseMenuItem(page, 'report review', '編集')
    const dialog = ui.editDialog(page)
    await ui.field(dialog, 'タイトル').fill('見直し')
    await dialog.getByRole('button', { name: '保存', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(ui.keyword(page)).toHaveValue('report')
    await expectOrder(page, ['Write Report', 'REPORT 提出'])
  })

  test('F-6 削除のあとも絞り込みの指定を保つ', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await chooseStatus(page, '未着手')
    await chooseMenuItem(page, '掃除', '削除')
    await ui.deleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
    await expect(ui.deleteDialog(page)).toHaveCount(0)
    expect(await selectedLabel(ui.statusFilter(page))).toBe('未着手')
    await expectOrder(page, ['Write Report'])
  })

  test('F-6 状態の変更のあとも絞り込みの指定を保つ', async ({ page, setup }) => {
    await setup({ tasks: tasks() })
    await chooseStatus(page, '未着手')
    await ui.item(page, '掃除').getByRole('button', { name: '着手する', exact: true }).click()
    await expectOrder(page, ['Write Report'])
    expect(await selectedLabel(ui.statusFilter(page))).toBe('未着手')
  })

  test('F-6 再取得のあとも絞り込みの指定を保つ', async ({ page, setup, serverApi }) => {
    await setup({ tasks: tasks() })
    await chooseStatus(page, '進行中')
    await ui.keyword(page).fill('買')
    await expectOrder(page, ['買い物'])
    await serverApi.patch('c', { status: 'todo' })
    await serverApi.patch('e', { status: 'doing' })
    await serverApi.patch('e', { title: '買い出し' })
    // The UI still shows doing; todo -> done on the server: 409, then refetch.
    await ui.item(page, '買い物').getByRole('button', { name: '完了にする', exact: true }).click()
    await expect(ui.notice(page, '状態がほかで変更されています。最新の内容を表示しました。')).toBeVisible()
    await expectOrder(page, ['買い出し'])
    expect(await selectedLabel(ui.statusFilter(page))).toBe('進行中')
    await expect(ui.keyword(page)).toHaveValue('買')
  })

  test('F-6 並び順の指定も、追加・削除・元に戻す・状態の変更・再取得のあとも保つ', async ({ page, setup, serverApi }) => {
    await setup({ tasks: tasks() })
    await chooseSort(page, 'タイトル順')
    await ui.keyword(page).fill('re')
    await ui.addButton(page).click()
    const dialog = ui.addDialog(page)
    await ui.field(dialog, 'タイトル').fill('a report')
    await dialog.getByRole('button', { name: '保存', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expectOrder(page, ['a report', 'report review', 'REPORT 提出', 'Write Report'])
    await chooseMenuItem(page, 'report review', '削除')
    await ui.deleteDialog(page).getByRole('button', { name: '削除する', exact: true }).click()
    await expectOrder(page, ['a report', 'REPORT 提出', 'Write Report'])
    await ui.status(page).getByRole('button', { name: '元に戻す', exact: true }).click()
    await expectOrder(page, ['a report', 'report review', 'REPORT 提出', 'Write Report'])
    await ui.item(page, 'Write Report').getByRole('button', { name: '着手する', exact: true }).click()
    await expect(ui.item(page, 'Write Report').getByText('進行中', { exact: true })).toBeVisible()
    await expectOrder(page, ['a report', 'report review', 'REPORT 提出', 'Write Report'])
    await serverApi.patch('b', { title: 'Z report review' })
    await serverApi.patch('a', { status: 'todo' })
    // The UI shows doing; todo -> todo on the server is a 409, then refetch.
    await ui.item(page, 'Write Report').getByRole('button', { name: '未着手に戻す', exact: true }).click()
    await expectOrder(page, ['a report', 'REPORT 提出', 'Write Report', 'Z report review'])
    expect(await selectedLabel(ui.sort(page))).toBe('タイトル順')
    await expect(ui.keyword(page)).toHaveValue('re')
  })
})
