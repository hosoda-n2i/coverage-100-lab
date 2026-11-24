import {
  TODAY,
  TOMORROW,
  YESTERDAY,
  chooseMenuItem,
  expect,
  expectDisabled,
  expectOrder,
  expectOutsideInert,
  failApi,
  holdApi,
  optionLabels,
  selectedLabel,
  task,
  test,
  ui,
} from './fixtures'
import type { Locator, Page } from '@playwright/test'

const FIELDS = ['タイトル', '説明', '期限', '担当者'] as const
const SAVE_FAILED = '保存に失敗しました。時間をおいて再度お試しください。'

async function openEdit(page: Page, title: string): Promise<Locator> {
  await chooseMenuItem(page, title, '編集')
  const dialog = ui.editDialog(page)
  await expect(dialog).toBeVisible()
  return dialog
}

const save = (dialog: Locator) => dialog.getByRole('button', { name: '保存', exact: true }).click()

const base = () =>
  task({
    id: 'e1',
    title: '編集するタスク',
    description: '元の説明',
    status: 'doing',
    dueDate: '2027-03-20',
    assigneeId: 'm3',
  })

test.describe('編集', () => {
  test('E-1 「編集」を選ぶと、ダイアログ「タスクを編集」を開く。入力欄とボタンは追加と同じで、初期値はいまの値', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: [base()] })
    const dialog = await openEdit(page, '編集するタスク')
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await expect(ui.field(dialog, 'タイトル')).toHaveValue('編集するタスク')
    await expect(ui.field(dialog, '説明')).toHaveValue('元の説明')
    await expect(ui.field(dialog, '期限')).toHaveValue('2027-03-20')
    expect(await selectedLabel(ui.field(dialog, '担当者'))).toBe('佐藤 花子')
    expect(await optionLabels(ui.field(dialog, '担当者'))).toEqual([
      '担当なし',
      '山田 太郎',
      'no-name@example.com',
      '佐藤 花子',
    ])
    await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'キャンセル', exact: true })).toBeVisible()
    const kind = (l: Locator) => l.evaluate((el) => [el.tagName, (el as HTMLInputElement).type])
    expect(await kind(ui.field(dialog, 'タイトル'))).toEqual(['INPUT', 'text'])
    expect((await kind(ui.field(dialog, '説明')))[0]).toBe('TEXTAREA')
    expect(await kind(ui.field(dialog, '期限'))).toEqual(['INPUT', 'date'])
    expect((await kind(ui.field(dialog, '担当者')))[0]).toBe('SELECT')
  })

  test('E-1 期限も担当者もないタスクの初期値は、期限が空、担当者が「担当なし」', async ({ page, setup }) => {
    await setup({ tasks: [task({ title: '空のタスク', dueDate: null, assigneeId: null })] })
    const dialog = await openEdit(page, '空のタスク')
    await expect(ui.field(dialog, '期限')).toHaveValue('')
    await expect(ui.field(dialog, '説明')).toHaveValue('')
    expect(await selectedLabel(ui.field(dialog, '担当者'))).toBe('担当なし')
  })

  test('E-2 assigneeId がメンバーの一覧にない値なら、選択肢の最後に「不明なメンバー」を足して選ぶ', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: [task({ title: '不明な担当', assigneeId: 'm404' })] })
    const dialog = await openEdit(page, '不明な担当')
    expect(await optionLabels(ui.field(dialog, '担当者'))).toEqual([
      '担当なし',
      '山田 太郎',
      'no-name@example.com',
      '佐藤 花子',
      '不明なメンバー',
    ])
    expect(await selectedLabel(ui.field(dialog, '担当者'))).toBe('不明なメンバー')
  })

  test('E-2 「不明なメンバー」を選んだまま保存すると、assigneeId は元の値を送る', async ({ page, setup }) => {
    const log = await setup({ tasks: [task({ id: 'u1', title: '不明な担当', assigneeId: 'm404' })] })
    const dialog = await openEdit(page, '不明な担当')
    await ui.field(dialog, 'タイトル').fill('不明な担当（改）')
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    expect(log.filter('PATCH').map((c) => (c.body as { assigneeId: string }).assigneeId)).toEqual(['m404'])
    await expect(ui.item(page, '不明な担当（改）').getByText('担当 不明なメンバー', { exact: true })).toBeVisible()
  })

  test('E-2 担当者が一覧にいるタスクでは「不明なメンバー」を足さない', async ({ page, setup }) => {
    await setup({ tasks: [base()] })
    const dialog = await openEdit(page, '編集するタスク')
    expect(await optionLabels(ui.field(dialog, '担当者'))).not.toContain('不明なメンバー')
  })

  test('E-3 タイトルと説明の検査は追加と同じ', async ({ page, setup }) => {
    const log = await setup({ tasks: [base()] })
    const dialog = await openEdit(page, '編集するタスク')
    await ui.field(dialog, 'タイトル').fill('   ')
    await ui.field(dialog, '説明').fill('d'.repeat(501))
    await save(dialog)
    await expect(ui.field(dialog, 'タイトル')).toHaveAccessibleDescription(/タイトルを入力してください。/)
    await expect(ui.field(dialog, '説明')).toHaveAccessibleDescription(/説明は500文字以内で入力してください。/)
    await ui.field(dialog, 'タイトル').fill('t'.repeat(51))
    await expect(dialog.getByText('タイトルを入力してください。', { exact: true })).toBeVisible()
    await save(dialog)
    await expect(dialog.getByText('タイトルは50文字以内で入力してください。', { exact: true })).toBeVisible()
    await expect(dialog.getByText('タイトルを入力してください。', { exact: true })).toHaveCount(0)
    expect(log.mutations()).toEqual([])
    const attrs = await ui.field(dialog, 'タイトル').evaluate((el) =>
      ['maxlength', 'minlength', 'required', 'pattern'].filter((a) => el.hasAttribute(a)),
    )
    expect(attrs).toEqual([])
    await ui.field(dialog, 'タイトル').fill(` ${'t'.repeat(50)} `)
    await ui.field(dialog, '説明').fill('d'.repeat(500))
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    expect(log.filter('PATCH')).toHaveLength(1)
  })

  test('E-3 期限が開いたときの値と同じなら、今日より前でも通す', async ({ page, setup }) => {
    const log = await setup({ tasks: [task({ id: 'p1', title: '期限切れのタスク', dueDate: '2027-01-15' })] })
    const dialog = await openEdit(page, '期限切れのタスク')
    await ui.field(dialog, '説明').fill('説明だけ変える')
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    expect(log.filter('PATCH').map((c) => (c.body as { dueDate: string }).dueDate)).toEqual(['2027-01-15'])
  })

  test('E-3 期限を開いたときと違う、今日より前の日付にすると V-4 のメッセージを表示する', async ({ page, setup }) => {
    const log = await setup({ tasks: [task({ id: 'p1', title: '期限切れのタスク', dueDate: '2027-01-15' })] })
    const dialog = await openEdit(page, '期限切れのタスク')
    await ui.field(dialog, '期限').fill(YESTERDAY)
    await save(dialog)
    await expect(dialog.getByText('期限は今日以降の日付を入力してください。', { exact: true })).toBeVisible()
    await expect(ui.field(dialog, '期限')).toHaveAccessibleDescription(/期限は今日以降の日付を入力してください。/)
    expect(log.mutations()).toEqual([])
    await ui.field(dialog, '期限').fill(TODAY)
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    expect(log.filter('PATCH').map((c) => (c.body as { dueDate: string }).dueDate)).toEqual([TODAY])
  })

  test('E-3 期限のなかったタスクに今日より前の期限を入れると V-4 のメッセージを表示する', async ({ page, setup }) => {
    const log = await setup({ tasks: [task({ title: '期限のないタスク' })] })
    const dialog = await openEdit(page, '期限のないタスク')
    await ui.field(dialog, '期限').fill(YESTERDAY)
    await save(dialog)
    await expect(dialog.getByText('期限は今日以降の日付を入力してください。', { exact: true })).toBeVisible()
    expect(log.mutations()).toEqual([])
  })

  test('E-4 PATCH で title・description・dueDate・assigneeId の 4 つを送る。何も変えていなくても送る', async ({
    page,
    setup,
  }) => {
    const log = await setup({ tasks: [base()] })
    const dialog = await openEdit(page, '編集するタスク')
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    expect(log.mutations()).toEqual([
      {
        method: 'PATCH',
        path: '/api/tasks/e1',
        body: { title: '編集するタスク', description: '元の説明', dueDate: '2027-03-20', assigneeId: 'm3' },
      },
    ])
  })

  test('E-4 値の作り方は追加と同じ（タイトルの空白を除く、空の期限と担当なしは null）', async ({ page, setup }) => {
    const log = await setup({ tasks: [base()] })
    const dialog = await openEdit(page, '編集するタスク')
    await ui.field(dialog, 'タイトル').fill('  新しいタイトル  ')
    await ui.field(dialog, '説明').fill('  空白も残す  ')
    await ui.field(dialog, '期限').fill('')
    await ui.field(dialog, '担当者').selectOption({ label: '担当なし' })
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    expect(log.filter('PATCH').map((c) => c.body)).toEqual([
      { title: '新しいタイトル', description: '  空白も残す  ', dueDate: null, assigneeId: null },
    ])
  })

  test('E-4 「タイトル」で Enter キーを押すと保存する', async ({ page, setup }) => {
    const log = await setup({ tasks: [base()] })
    const dialog = await openEdit(page, '編集するタスク')
    await ui.field(dialog, 'タイトル').fill('Enter で更新')
    await ui.field(dialog, 'タイトル').press('Enter')
    await expect(dialog).toHaveCount(0)
    expect(log.filter('PATCH').map((c) => (c.body as { title: string }).title)).toEqual(['Enter で更新'])
  })

  test('E-5 成功したらダイアログを閉じ、表示を変え、並び順と絞り込みを当て直し、「タスクを更新しました。」を表示する', async ({
    page,
    setup,
  }) => {
    const log = await setup({
      tasks: [
        task({ title: '先頭', dueDate: TOMORROW }),
        base(),
        task({ title: '期限のないタスク' }),
      ],
    })
    await expectOrder(page, ['先頭', '編集するタスク', '期限のないタスク'])
    const getsBefore = log.count('GET')
    const dialog = await openEdit(page, '編集するタスク')
    await ui.field(dialog, 'タイトル').fill('更新したタスク')
    await ui.field(dialog, '期限').fill(TODAY)
    await ui.field(dialog, '担当者').selectOption({ label: '山田 太郎' })
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    await expectOrder(page, ['更新したタスク', '先頭', '期限のないタスク'])
    const item = ui.item(page, '更新したタスク')
    await expect(item.getByText('期限 2027/03/10', { exact: true })).toBeVisible()
    await expect(item.getByText('今日まで', { exact: true })).toBeVisible()
    await expect(item.getByText('担当 山田 太郎', { exact: true })).toBeVisible()
    await expect(item.getByText('進行中', { exact: true })).toBeVisible()
    await expect(ui.status(page)).toContainText('タスクを更新しました。')
    expect(log.count('GET')).toBe(getsBefore)
    await ui.keyword(page).fill('更新')
    await expectOrder(page, ['更新したタスク'])
  })

  test('E-6 404 なら、ダイアログを閉じ、「このタスクは既に削除されています。」を表示し、再取得する', async ({
    page,
    setup,
    serverApi,
  }) => {
    const log = await setup({ tasks: [base(), task({ title: '残るタスク' })] })
    const dialog = await openEdit(page, '編集するタスク')
    await serverApi.remove('e1')
    const getsBefore = log.count('GET', '/api/tasks')
    await ui.field(dialog, 'タイトル').fill('消えている')
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    await expect(ui.notice(page, 'このタスクは既に削除されています。')).toBeVisible()
    await expect(page.getByRole('button', { name: 'メッセージを閉じる', exact: true })).toBeVisible()
    await expectOrder(page, ['残るタスク'])
    expect(log.count('GET', '/api/tasks')).toBe(getsBefore + 1)
  })
})

test.describe('保存中・保存の失敗・閉じる（編集）', () => {
  test('P-1 編集でも、応答が返るまで「保存中...」で押せず、入力欄も変えられず、Esc でも閉じない', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: [base()] })
    const hold = await holdApi(page, { method: 'PATCH', path: '/api/tasks/e1' })
    const dialog = await openEdit(page, '編集するタスク')
    await save(dialog)
    await hold.arrived
    await expectDisabled(dialog.getByRole('button', { name: '保存中...', exact: true }))
    await expectDisabled(dialog.getByRole('button', { name: 'キャンセル', exact: true }))
    for (const label of FIELDS) await expectDisabled(ui.field(dialog, label))
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
    hold.release()
    await expect(dialog).toHaveCount(0)
  })

  for (const failure of ['abort', 500, 409] as const) {
    test(`P-2 編集で${failure === 'abort' ? '通信の失敗' : ` ${failure} の応答`}なら、ダイアログを開いたまま入力を保ち、alert を表示する`, async ({
      page,
      setup,
    }) => {
      await setup({ tasks: [base()] })
      await failApi(page, { method: 'PATCH', path: '/api/tasks/e1' }, failure)
      const dialog = await openEdit(page, '編集するタスク')
      await ui.field(dialog, 'タイトル').fill('変えたタイトル')
      await save(dialog)
      await expect(dialog.getByRole('alert')).toContainText(SAVE_FAILED)
      await expect(ui.field(dialog, 'タイトル')).toHaveValue('変えたタイトル')
      for (const label of FIELDS) await expectDisabled(ui.field(dialog, label), false)
      await expectDisabled(dialog.getByRole('button', { name: '保存', exact: true }), false)
      await expectDisabled(dialog.getByRole('button', { name: 'キャンセル', exact: true }), false)
      await expect(ui.outside.item(page, '編集するタスク')).toHaveCount(1)
    })
  }

  test('C-1 編集で「キャンセル」と Esc キーは、保存せずに閉じる', async ({ page, setup }) => {
    const log = await setup({ tasks: [base()] })
    let dialog = await openEdit(page, '編集するタスク')
    await ui.field(dialog, 'タイトル').fill('保存しない')
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    dialog = await openEdit(page, '編集するタスク')
    await ui.field(dialog, 'タイトル').fill('保存しない')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(log.mutations()).toEqual([])
    await expect(ui.item(page, '編集するタスク')).toBeVisible()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
  })

  test('C-2 編集のダイアログの外をクリックしても閉じない', async ({ page, setup }) => {
    await setup({ tasks: [base()] })
    const dialog = await openEdit(page, '編集するタスク')
    await page.mouse.click(3, 3)
    await expect(dialog).toBeVisible()
  })

  test('C-3 編集を閉じてもう一度開くと、前の入力とエラーの表示は残っていない', async ({ page, setup }) => {
    await setup({ tasks: [base()] })
    let dialog = await openEdit(page, '編集するタスク')
    await ui.field(dialog, 'タイトル').fill('')
    await save(dialog)
    await expect(dialog.getByText('タイトルを入力してください。', { exact: true })).toBeVisible()
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click()
    dialog = await openEdit(page, '編集するタスク')
    await expect(ui.field(dialog, 'タイトル')).toHaveValue('編集するタスク')
    await expect(dialog.getByText('タイトルを入力してください。', { exact: true })).toHaveCount(0)
  })

  test('C-4 編集のダイアログが開いている間、外の要素は操作できない', async ({ page, setup }) => {
    const log = await setup({ tasks: [task({ title: '外のタスク' }), base()] })
    const dialog = await openEdit(page, '編集するタスク')
    await expectOutsideInert(page, log, '外のタスク')
    await expect(dialog).toBeVisible()
  })
})
