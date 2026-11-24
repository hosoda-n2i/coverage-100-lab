import {
  MEMBERS,
  SPLIT_DATE_TIME,
  TODAY,
  TOMORROW,
  YESTERDAY,
  chooseStatus,
  expect,
  expectDisabled,
  expectOrder,
  failApi,
  holdApi,
  optionLabels,
  selectedLabel,
  task,
  test,
  ui,
  expectOutsideInert,
  type ApiLog,
} from './fixtures'
import type { Locator, Page } from '@playwright/test'

const FIELDS = ['タイトル', '説明', '期限', '担当者'] as const
const SAVE_FAILED = '保存に失敗しました。時間をおいて再度お試しください。'

async function openAdd(page: Page): Promise<Locator> {
  await ui.addButton(page).click()
  const dialog = ui.addDialog(page)
  await expect(dialog).toBeVisible()
  return dialog
}

const save = (dialog: Locator) => dialog.getByRole('button', { name: '保存', exact: true }).click()
const posts = (log: ApiLog) => log.filter('POST', '/api/tasks')

test.describe('追加', () => {
  test('A-1 「タスクを追加」を押すと、ダイアログ「タスクを追加」を開く。入力欄とボタンと初期値', async ({ page, setup }) => {
    await setup({ tasks: [task({ title: '既存' })] })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const dialog = await openAdd(page)
    await expect(page.getByRole('dialog')).toHaveCount(1)
    for (const label of FIELDS) await expect(ui.field(dialog, label)).toBeVisible()
    await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'キャンセル', exact: true })).toBeVisible()
    await expect(ui.field(dialog, 'タイトル')).toHaveValue('')
    await expect(ui.field(dialog, '説明')).toHaveValue('')
    await expect(ui.field(dialog, '期限')).toHaveValue('')
    expect(await selectedLabel(ui.field(dialog, '担当者'))).toBe('担当なし')
  })

  test('A-2 「タイトル」は text の input、「説明」は textarea、「期限」は date の input、「担当者」は select', async ({
    page,
    setup,
  }) => {
    await setup()
    const dialog = await openAdd(page)
    const kind = (l: Locator) => l.evaluate((el) => [el.tagName, (el as HTMLInputElement).type])
    expect(await kind(ui.field(dialog, 'タイトル'))).toEqual(['INPUT', 'text'])
    expect((await kind(ui.field(dialog, '説明')))[0]).toBe('TEXTAREA')
    expect(await kind(ui.field(dialog, '期限'))).toEqual(['INPUT', 'date'])
    expect((await kind(ui.field(dialog, '担当者')))[0]).toBe('SELECT')
  })

  test('A-3 「担当者」の選択肢は「担当なし」と API が返した順のメンバー。名前が null ならメールアドレス', async ({
    page,
    setup,
  }) => {
    const members = [MEMBERS[2], MEMBERS[1], MEMBERS[0]]
    await setup({ members })
    const dialog = await openAdd(page)
    expect(await optionLabels(ui.field(dialog, '担当者'))).toEqual([
      '担当なし',
      '佐藤 花子',
      'no-name@example.com',
      '山田 太郎',
    ])
  })

  test('A-4 「保存」で POST を送る。タイトルは前後の空白を除き、説明は入力のまま、未入力の期限と担当なしは null', async ({
    page,
    setup,
  }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('  牛乳を買う  ')
    await ui.field(dialog, '説明').fill('  低脂肪\nではないもの  ')
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    expect(log.mutations()).toEqual([
      {
        method: 'POST',
        path: '/api/tasks',
        body: { title: '牛乳を買う', description: '  低脂肪\nではないもの  ', dueDate: null, assigneeId: null },
      },
    ])
  })

  test('A-4 期限と担当者を選ぶと、その値を送る', async ({ page, setup }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('請求書')
    await ui.field(dialog, '期限').fill(TOMORROW)
    await ui.field(dialog, '担当者').selectOption({ label: 'no-name@example.com' })
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    expect(posts(log).map((c) => c.body)).toEqual([
      { title: '請求書', description: '', dueDate: TOMORROW, assigneeId: 'm2' },
    ])
  })

  test('A-4 「タイトル」の入力欄で Enter キーを押すと、「保存」と同じ動きをする', async ({ page, setup }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('Enter で保存')
    await ui.field(dialog, 'タイトル').press('Enter')
    await expect(dialog).toHaveCount(0)
    expect(posts(log).map((c) => c.body)).toEqual([
      { title: 'Enter で保存', description: '', dueDate: null, assigneeId: null },
    ])
  })

  test('A-4 「タイトル」で Enter キーを押したときも入力を検査する', async ({ page, setup }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('   ')
    await ui.field(dialog, 'タイトル').press('Enter')
    await expect(dialog.getByText('タイトルを入力してください。', { exact: true })).toBeVisible()
    expect(log.mutations()).toEqual([])
  })

  test('A-5 成功したらダイアログを閉じ、並び順に従って一覧に表示し、「タスクを追加しました。」を表示する', async ({
    page,
    setup,
  }) => {
    const log = await setup({
      tasks: [
        task({ title: '明日・古い', dueDate: TOMORROW, createdAt: '2026-01-01T00:00:00.000Z' }),
        task({ title: '来月', dueDate: '2027-04-10' }),
        task({ title: '期限のないタスク' }),
      ],
    })
    const getsBefore = log.count('GET')
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('明日・新しい')
    await ui.field(dialog, '期限').fill(TOMORROW)
    await ui.field(dialog, '担当者').selectOption({ label: '山田 太郎' })
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    await expectOrder(page, ['明日・新しい', '明日・古い', '来月', '期限のないタスク'])
    await expect(ui.item(page, '明日・新しい').getByText('未着手', { exact: true })).toBeVisible()
    await expect(ui.item(page, '明日・新しい').getByText('担当 山田 太郎', { exact: true })).toBeVisible()
    await expect(ui.status(page)).toContainText('タスクを追加しました。')
    await expect(ui.count(page, 4)).toBeVisible()
    expect(log.count('GET')).toBe(getsBefore)
  })

  test('A-5 追加したタスクは絞り込みに従って表示する', async ({ page, setup }) => {
    await setup({ tasks: [task({ title: '牛乳' })] })
    await ui.keyword(page).fill('牛乳')
    let dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('パンを買う')
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    await expectOrder(page, ['牛乳'])
    dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('牛乳をもう一本')
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    await expect(ui.items(page)).toHaveCount(2)
    await expect(ui.item(page, '牛乳をもう一本')).toBeVisible()
    await chooseStatus(page, '進行中')
    await expect(ui.count(page, 0)).toBeVisible()
  })

  test('A-5 タスクが 0 件のときに追加すると、一覧を表示する', async ({ page, setup }) => {
    await setup({ tasks: [] })
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('最初のタスク')
    await save(dialog)
    await expectOrder(page, ['最初のタスク'])
    await expect(page.getByText('タスクはまだありません。', { exact: true })).toHaveCount(0)
    await expect(ui.count(page, 1)).toBeVisible()
  })
})

test.describe('入力の検査', () => {
  test('V-1 タイトルが空なら「タイトルを入力してください。」を表示する', async ({ page, setup }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    await save(dialog)
    await expect(dialog.getByText('タイトルを入力してください。', { exact: true })).toBeVisible()
    await expect(ui.field(dialog, 'タイトル')).toHaveAccessibleDescription(/タイトルを入力してください。/)
    expect(log.mutations()).toEqual([])
  })

  test('V-1 タイトルが空白だけなら「タイトルを入力してください。」を表示する', async ({ page, setup }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill(' 　\t ')
    await save(dialog)
    await expect(dialog.getByText('タイトルを入力してください。', { exact: true })).toBeVisible()
    expect(log.mutations()).toEqual([])
  })

  test('V-2 前後の空白を除いたタイトルが 51 文字以上なら「タイトルは50文字以内で入力してください。」を表示する', async ({
    page,
    setup,
  }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('あ'.repeat(51))
    await save(dialog)
    await expect(dialog.getByText('タイトルは50文字以内で入力してください。', { exact: true })).toBeVisible()
    await expect(ui.field(dialog, 'タイトル')).toHaveAccessibleDescription(/タイトルは50文字以内で入力してください。/)
    expect(log.mutations()).toEqual([])
  })

  test('V-2 前後の空白を除いて 50 文字のタイトルは通す', async ({ page, setup }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill(`   ${'a'.repeat(50)}   `)
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    expect(posts(log).map((c) => (c.body as { title: string }).title)).toEqual(['a'.repeat(50)])
  })

  test('V-2 文字数は length で数える（サロゲートペアは 2 文字）', async ({ page, setup }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    // 26 emoji = 52 UTF-16 code units
    await ui.field(dialog, 'タイトル').fill('😀'.repeat(26))
    await save(dialog)
    await expect(dialog.getByText('タイトルは50文字以内で入力してください。', { exact: true })).toBeVisible()
    expect(log.mutations()).toEqual([])
  })

  test('V-3 説明が 501 文字以上なら「説明は500文字以内で入力してください。」を表示する', async ({ page, setup }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('説明が長い')
    await ui.field(dialog, '説明').fill('x'.repeat(501))
    await save(dialog)
    await expect(dialog.getByText('説明は500文字以内で入力してください。', { exact: true })).toBeVisible()
    await expect(ui.field(dialog, '説明')).toHaveAccessibleDescription(/説明は500文字以内で入力してください。/)
    expect(log.mutations()).toEqual([])
  })

  test('V-3 500 文字の説明は通す', async ({ page, setup }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('説明が 500 文字')
    await ui.field(dialog, '説明').fill('x'.repeat(500))
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    expect(posts(log)).toHaveLength(1)
  })

  test('V-4 追加のとき、期限が今日より前なら「期限は今日以降の日付を入力してください。」を表示する', async ({
    page,
    setup,
  }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('過去の期限')
    await ui.field(dialog, '期限').fill(YESTERDAY)
    await save(dialog)
    await expect(dialog.getByText('期限は今日以降の日付を入力してください。', { exact: true })).toBeVisible()
    await expect(ui.field(dialog, '期限')).toHaveAccessibleDescription(/期限は今日以降の日付を入力してください。/)
    expect(log.mutations()).toEqual([])
  })

  test('V-4 期限が今日なら通す', async ({ page, setup }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('今日の期限')
    await ui.field(dialog, '期限').fill(TODAY)
    await save(dialog)
    await expect(dialog).toHaveCount(0)
    expect(posts(log).map((c) => (c.body as { dueDate: string }).dueDate)).toEqual([TODAY])
  })

  test('V-4 「今日」はブラウザのローカルの日付（UTC ではまだ前日の時刻）', async ({ page, setup }) => {
    // Local: 2027-03-10 05:00 (Asia/Tokyo), UTC: 2027-03-09 20:00
    const log = await setup({ time: SPLIT_DATE_TIME })
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('ローカルの昨日')
    await ui.field(dialog, '期限').fill(YESTERDAY)
    await save(dialog)
    await expect(dialog.getByText('期限は今日以降の日付を入力してください。', { exact: true })).toBeVisible()
    expect(log.mutations()).toEqual([])
  })

  test('V-5 合わない入力欄が複数あれば、すべてに表示し、API を呼ばない', async ({ page, setup }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('t'.repeat(60))
    await ui.field(dialog, '説明').fill('d'.repeat(600))
    await ui.field(dialog, '期限').fill('2027-01-01')
    await save(dialog)
    await expect(ui.field(dialog, 'タイトル')).toHaveAccessibleDescription(/タイトルは50文字以内で入力してください。/)
    await expect(ui.field(dialog, '説明')).toHaveAccessibleDescription(/説明は500文字以内で入力してください。/)
    await expect(ui.field(dialog, '期限')).toHaveAccessibleDescription(/期限は今日以降の日付を入力してください。/)
    await expect(dialog.getByText('タイトルは50文字以内で入力してください。', { exact: true })).toBeVisible()
    await expect(dialog.getByText('説明は500文字以内で入力してください。', { exact: true })).toBeVisible()
    await expect(dialog.getByText('期限は今日以降の日付を入力してください。', { exact: true })).toBeVisible()
    expect(log.mutations()).toEqual([])
  })

  test('V-5 エラーは、合わない入力欄にだけ結び付ける', async ({ page, setup }) => {
    await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, '説明').fill('d'.repeat(501))
    await save(dialog)
    await expect(ui.field(dialog, 'タイトル')).toHaveAccessibleDescription(/タイトルを入力してください。/)
    await expect(ui.field(dialog, 'タイトル')).not.toHaveAccessibleDescription(/説明は500文字以内/)
    await expect(ui.field(dialog, '説明')).not.toHaveAccessibleDescription(/タイトルを入力してください。/)
    await expect(ui.field(dialog, '期限')).not.toHaveAccessibleDescription(/入力してください/)
  })

  test('V-6 入力を変えただけではエラーの表示を消さない', async ({ page, setup }) => {
    await setup()
    const dialog = await openAdd(page)
    await save(dialog)
    await expect(dialog.getByText('タイトルを入力してください。', { exact: true })).toBeVisible()
    await ui.field(dialog, 'タイトル').fill('入力した')
    await ui.field(dialog, '説明').fill('説明')
    await expect(dialog.getByText('タイトルを入力してください。', { exact: true })).toBeVisible()
    await expect(ui.field(dialog, 'タイトル')).toHaveAccessibleDescription(/タイトルを入力してください。/)
  })

  test('V-6 エラーの表示は、次に「保存」を押したときの検査の結果で置き換える', async ({ page, setup }) => {
    await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, '説明').fill('d'.repeat(501))
    await save(dialog)
    await expect(dialog.getByText('タイトルを入力してください。', { exact: true })).toBeVisible()
    await expect(dialog.getByText('説明は500文字以内で入力してください。', { exact: true })).toBeVisible()
    await ui.field(dialog, 'タイトル').fill('t'.repeat(51))
    await ui.field(dialog, '説明').fill('ok')
    await save(dialog)
    await expect(dialog.getByText('タイトルは50文字以内で入力してください。', { exact: true })).toBeVisible()
    await expect(dialog.getByText('タイトルを入力してください。', { exact: true })).toHaveCount(0)
    await expect(dialog.getByText('説明は500文字以内で入力してください。', { exact: true })).toHaveCount(0)
    await expect(ui.field(dialog, '説明')).not.toHaveAccessibleDescription(/500文字/)
  })

  test('V-7 入力欄では文字数を制限せず、ブラウザ標準の入力の検査を使わない', async ({ page, setup }) => {
    await setup()
    const dialog = await openAdd(page)
    for (const label of FIELDS) {
      const attrs = await ui.field(dialog, label).evaluate((el) =>
        ['maxlength', 'minlength', 'required', 'pattern', 'min', 'max'].filter((a) => el.hasAttribute(a)),
      )
      expect(attrs, label).toEqual([])
    }
    await ui.field(dialog, 'タイトル').fill('t'.repeat(80))
    await ui.field(dialog, '説明').fill('d'.repeat(700))
    await expect(ui.field(dialog, 'タイトル')).toHaveValue('t'.repeat(80))
    await expect(ui.field(dialog, '説明')).toHaveValue('d'.repeat(700))
  })

  test('V-7 タイトルを空のまま保存しても、ブラウザ標準の検査ではなく画面のエラーを表示する', async ({ page, setup }) => {
    await setup()
    const dialog = await openAdd(page)
    await save(dialog)
    await expect(dialog.getByText('タイトルを入力してください。', { exact: true })).toBeVisible()
    const invalid = await dialog.evaluate((el) => Array.from(el.querySelectorAll(':invalid')).length)
    expect(invalid).toBe(0)
  })
})

test.describe('保存中と保存の失敗（追加）', () => {
  test('P-1 応答が返るまで「保存中...」で押せず、「キャンセル」と入力欄も変えられず、Esc でも閉じない', async ({
    page,
    setup,
  }) => {
    await setup()
    const hold = await holdApi(page, { method: 'POST', path: '/api/tasks' })
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('保存中のタスク')
    await save(dialog)
    await hold.arrived
    const saving = dialog.getByRole('button', { name: '保存中...', exact: true })
    await expect(saving).toBeVisible()
    await expectDisabled(saving)
    await expect(dialog.getByRole('button', { name: '保存', exact: true })).toHaveCount(0)
    await expectDisabled(dialog.getByRole('button', { name: 'キャンセル', exact: true }))
    for (const label of FIELDS) await expectDisabled(ui.field(dialog, label))
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
    hold.release()
    await expect(dialog).toHaveCount(0)
    await expect(ui.item(page, '保存中のタスク')).toBeVisible()
  })

  for (const failure of ['abort', 500, 400] as const) {
    test(`P-2 ${failure === 'abort' ? '通信の失敗' : `${failure} の応答`}なら、ダイアログを開いたまま入力を保ち、ダイアログの中に alert を表示する`, async ({
      page,
      setup,
    }) => {
      await setup()
      await failApi(page, { method: 'POST', path: '/api/tasks' }, failure)
      const dialog = await openAdd(page)
      await ui.field(dialog, 'タイトル').fill('失敗する')
      await ui.field(dialog, '説明').fill('説明')
      await ui.field(dialog, '期限').fill(TOMORROW)
      await ui.field(dialog, '担当者').selectOption({ label: '佐藤 花子' })
      await save(dialog)
      await expect(dialog.getByRole('alert')).toContainText(SAVE_FAILED)
      await expect(dialog).toBeVisible()
      await expect(ui.field(dialog, 'タイトル')).toHaveValue('失敗する')
      await expect(ui.field(dialog, '説明')).toHaveValue('説明')
      await expect(ui.field(dialog, '期限')).toHaveValue(TOMORROW)
      expect(await selectedLabel(ui.field(dialog, '担当者'))).toBe('佐藤 花子')
      for (const label of FIELDS) await expectDisabled(ui.field(dialog, label), false)
      await expectDisabled(dialog.getByRole('button', { name: '保存', exact: true }), false)
      await expectDisabled(dialog.getByRole('button', { name: 'キャンセル', exact: true }), false)
      await expect(ui.outside.items(page)).toHaveCount(0)
    })
  }

  test('P-3 P-2 のメッセージは、次に「保存」を押したときに消す', async ({ page, setup }) => {
    await setup()
    await failApi(page, { method: 'POST', path: '/api/tasks' }, 500, 1)
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('二度目で成功')
    await save(dialog)
    await expect(dialog.getByRole('alert')).toContainText(SAVE_FAILED)
    const hold = await holdApi(page, { method: 'POST', path: '/api/tasks' })
    await save(dialog)
    await hold.arrived
    await expect(dialog.getByText(SAVE_FAILED)).toHaveCount(0)
    hold.release()
    await expect(dialog).toHaveCount(0)
  })

  test('P-3 P-2 のメッセージは、入力の検査に合わなかったときも消す', async ({ page, setup }) => {
    const log = await setup()
    await failApi(page, { method: 'POST', path: '/api/tasks' }, 500)
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('失敗する')
    await save(dialog)
    await expect(dialog.getByRole('alert')).toContainText(SAVE_FAILED)
    await ui.field(dialog, 'タイトル').fill('')
    await save(dialog)
    await expect(dialog.getByText('タイトルを入力してください。', { exact: true })).toBeVisible()
    await expect(dialog.getByText(SAVE_FAILED)).toHaveCount(0)
    expect(posts(log)).toHaveLength(1)
  })
})

test.describe('ダイアログを閉じる（追加）', () => {
  test('C-1 「キャンセル」を押すと、保存せず確認も出さずに閉じる', async ({ page, setup }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('保存しない')
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    expect(log.mutations()).toEqual([])
    await expect(page.getByText('タスクはまだありません。', { exact: true })).toBeVisible()
  })

  test('C-1 Esc キーを押すと、保存せず確認も出さずに閉じる', async ({ page, setup }) => {
    const log = await setup()
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('保存しない')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    expect(log.mutations()).toEqual([])
  })

  test('C-2 ダイアログの外をクリックしても閉じない', async ({ page, setup }) => {
    await setup({ tasks: [task({ title: '既存' })] })
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('入力中')
    const viewport = page.viewportSize()!
    await page.mouse.click(3, 3)
    await page.mouse.click(viewport.width - 3, viewport.height - 3)
    await expect(dialog).toBeVisible()
    await expect(ui.field(dialog, 'タイトル')).toHaveValue('入力中')
  })

  test('C-3 閉じたあとにもう一度開くと、前の入力、エラーの表示、保存の失敗のメッセージは残っていない', async ({
    page,
    setup,
  }) => {
    await setup()
    await failApi(page, { method: 'POST', path: '/api/tasks' }, 500)
    let dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('失敗する')
    await save(dialog)
    await expect(dialog.getByRole('alert')).toContainText(SAVE_FAILED)
    await ui.field(dialog, '説明').fill('d'.repeat(501))
    await ui.field(dialog, '期限').fill(TOMORROW)
    await ui.field(dialog, '担当者').selectOption({ label: '山田 太郎' })
    await save(dialog)
    await expect(dialog.getByText('説明は500文字以内で入力してください。', { exact: true })).toBeVisible()
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click()
    await expect(dialog).toHaveCount(0)

    dialog = await openAdd(page)
    await expect(ui.field(dialog, 'タイトル')).toHaveValue('')
    await expect(ui.field(dialog, '説明')).toHaveValue('')
    await expect(ui.field(dialog, '期限')).toHaveValue('')
    expect(await selectedLabel(ui.field(dialog, '担当者'))).toBe('担当なし')
    await expect(dialog.getByText('説明は500文字以内で入力してください。', { exact: true })).toHaveCount(0)
    await expect(dialog.getByText(SAVE_FAILED)).toHaveCount(0)
    await expect(dialog.getByRole('alert')).toHaveCount(0)

    // Same after closing with Escape, with a validation error shown.
    await save(dialog)
    await expect(dialog.getByText('タイトルを入力してください。', { exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    dialog = await openAdd(page)
    await expect(dialog.getByText('タイトルを入力してください。', { exact: true })).toHaveCount(0)
  })

  test('C-4 ダイアログが開いている間、ダイアログの外の要素は操作できない', async ({ page, setup }) => {
    const log = await setup({ tasks: [task({ id: 'a', title: '外のタスク' })] })
    const dialog = await openAdd(page)
    await ui.field(dialog, 'タイトル').fill('入力中')
    await expectOutsideInert(page, log, '外のタスク')
    await expect(dialog).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(1)
  })
})

