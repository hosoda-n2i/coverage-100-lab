import {
  MEMBERS,
  SPLIT_DATE_TIME,
  TODAY,
  TOMORROW,
  YESTERDAY,
  expect,
  expectOrder,
  task,
  test,
  ui,
} from './fixtures'

test.describe('一覧の表示', () => {
  test('L-5 期限の早い順に並べ、期限のないタスクを最後に置く。同じ期限どうしは作成日時の新しい順', async ({
    page,
    setup,
  }) => {
    await setup({
      tasks: [
        task({ title: '期限なし・古い', dueDate: null, createdAt: '2026-01-01T00:00:00.000Z' }),
        task({ title: '4月1日・古い', dueDate: '2027-04-01', createdAt: '2026-01-02T00:00:00.000Z' }),
        task({ title: '3月20日', dueDate: '2027-03-20', createdAt: '2026-01-03T00:00:00.000Z' }),
        task({ title: '4月1日・新しい', dueDate: '2027-04-01', createdAt: '2026-01-04T00:00:00.000Z' }),
        task({ title: '期限なし・新しい', dueDate: null, createdAt: '2026-01-05T00:00:00.000Z' }),
        task({ title: '2月1日', dueDate: '2027-02-01', createdAt: '2026-01-06T00:00:00.000Z' }),
        task({ title: '12月31日', dueDate: '2026-12-31', createdAt: '2026-01-07T00:00:00.000Z' }),
      ],
    })
    await expectOrder(page, ['12月31日', '2月1日', '3月20日', '4月1日・新しい', '4月1日・古い', '期限なし・新しい', '期限なし・古い'])
  })

  test('L-5 作成日時は時刻まで比べる', async ({ page, setup }) => {
    await setup({
      tasks: [
        task({ title: '9時', dueDate: TOMORROW, createdAt: '2026-05-01T09:00:00.000Z' }),
        task({ title: '10時', dueDate: TOMORROW, createdAt: '2026-05-01T10:00:00.000Z' }),
        task({ title: '8時', dueDate: TOMORROW, createdAt: '2026-05-01T08:00:00.000Z' }),
      ],
    })
    await expectOrder(page, ['10時', '9時', '8時'])
  })

  test('L-5 一覧は役割 list・名前「タスク一覧」で、中の listitem はタスクだけ', async ({ page, setup }) => {
    await setup({ tasks: [task({ title: 'A' }), task({ title: 'B' }), task({ title: 'C' })] })
    await expect(ui.list(page)).toHaveCount(1)
    await expect(page.getByRole('list')).toHaveCount(1)
    await expect(ui.items(page)).toHaveCount(3)
    await expect(page.getByRole('listitem')).toHaveCount(3)
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
  })

  test('L-6 期限があれば「期限 YYYY/MM/DD」、なければ「期限なし」を表示する', async ({ page, setup }) => {
    await setup({
      tasks: [
        task({ title: '期限あり', dueDate: '2027-12-01' }),
        task({ title: '一桁の月日', dueDate: '2027-04-05' }),
        task({ title: '期限のないタスク' }),
      ],
    })
    await expect(ui.item(page, '期限あり').getByText('期限 2027/12/01', { exact: true })).toBeVisible()
    await expect(ui.item(page, '一桁の月日').getByText('期限 2027/04/05', { exact: true })).toBeVisible()
    await expect(ui.item(page, '期限のないタスク').getByText('期限なし', { exact: true })).toBeVisible()
  })

  test('L-6 タスクには、タイトルと状態の表示名をそれぞれ 1 つの要素で表示し、説明は表示しない', async ({
    page,
    setup,
  }) => {
    await setup({
      tasks: [
        task({ title: '未着手のタスク', status: 'todo', description: '説明の文' }),
        task({ title: '進行中のタスク', status: 'doing' }),
        task({ title: '完了のタスク', status: 'done' }),
      ],
    })
    await expect(ui.item(page, '未着手のタスク').getByText('未着手', { exact: true })).toBeVisible()
    await expect(ui.item(page, '進行中のタスク').getByText('進行中', { exact: true })).toBeVisible()
    await expect(ui.item(page, '完了のタスク').getByText('完了', { exact: true })).toBeVisible()
    await expect(page.getByText('説明の文')).toHaveCount(0)
  })

  test('L-7 状態が完了でなく、期限が今日より前なら「期限切れ」を表示する', async ({ page, setup }) => {
    await setup({
      tasks: [
        task({ title: '昨日・未着手', status: 'todo', dueDate: YESTERDAY }),
        task({ title: '昨年・進行中', status: 'doing', dueDate: '2026-03-10' }),
      ],
    })
    for (const title of ['昨日・未着手', '昨年・進行中']) {
      await expect(ui.item(page, title).getByText('期限切れ', { exact: true })).toBeVisible()
      await expect(ui.item(page, title).getByText('今日まで', { exact: true })).toHaveCount(0)
    }
  })

  test('L-7 「今日」はブラウザのローカルの日付（UTC ではまだ前日の時刻）', async ({ page, setup }) => {
    // Local: 2027-03-10 05:00 (Asia/Tokyo), UTC: 2027-03-09 20:00
    await setup({ time: SPLIT_DATE_TIME, tasks: [task({ title: 'ローカルの昨日', dueDate: YESTERDAY })] })
    await expect(ui.item(page, 'ローカルの昨日').getByText('期限切れ', { exact: true })).toBeVisible()
    await expect(ui.item(page, 'ローカルの昨日').getByText('今日まで', { exact: true })).toHaveCount(0)
  })

  test('L-8 状態が完了でなく、期限が今日なら「今日まで」を表示する', async ({ page, setup }) => {
    await setup({
      tasks: [
        task({ title: '今日・未着手', status: 'todo', dueDate: TODAY }),
        task({ title: '今日・進行中', status: 'doing', dueDate: TODAY }),
      ],
    })
    for (const title of ['今日・未着手', '今日・進行中']) {
      await expect(ui.item(page, title).getByText('今日まで', { exact: true })).toBeVisible()
      await expect(ui.item(page, title).getByText('期限切れ', { exact: true })).toHaveCount(0)
    }
  })

  test('L-8 「今日」はブラウザのローカルの日付（UTC ではまだ前日の時刻）', async ({ page, setup }) => {
    await setup({ time: SPLIT_DATE_TIME, tasks: [task({ title: 'ローカルの今日', dueDate: TODAY })] })
    await expect(ui.item(page, 'ローカルの今日').getByText('今日まで', { exact: true })).toBeVisible()
    await expect(ui.item(page, 'ローカルの今日').getByText('期限切れ', { exact: true })).toHaveCount(0)
  })

  test('L-9 完了のタスク、期限が明日以降のタスク、期限のないタスクには、期限の注意を表示しない', async ({
    page,
    setup,
  }) => {
    const titles = ['完了・昨日', '完了・今日', '明日', '来年', '期限のないタスク']
    await setup({
      tasks: [
        task({ title: '完了・昨日', status: 'done', dueDate: YESTERDAY }),
        task({ title: '完了・今日', status: 'done', dueDate: TODAY }),
        task({ title: '明日', status: 'todo', dueDate: TOMORROW }),
        task({ title: '来年', status: 'doing', dueDate: '2028-01-01' }),
        task({ title: '期限のないタスク', status: 'todo', dueDate: null }),
      ],
    })
    await expect(ui.items(page)).toHaveCount(titles.length)
    for (const title of titles) {
      await expect(ui.item(page, title).getByText('期限切れ', { exact: true })).toHaveCount(0)
      await expect(ui.item(page, title).getByText('今日まで', { exact: true })).toHaveCount(0)
    }
  })

  test('L-10 担当者がいなければ「担当なし」を表示する', async ({ page, setup }) => {
    await setup({ tasks: [task({ title: '担当者なし', assigneeId: null })] })
    await expect(ui.item(page, '担当者なし').getByText('担当なし', { exact: true })).toBeVisible()
  })

  test('L-11 担当者に名前があれば「担当 {名前}」を表示する', async ({ page, setup }) => {
    await setup({ tasks: [task({ title: '山田さん', assigneeId: 'm1' }), task({ title: '佐藤さん', assigneeId: 'm3' })] })
    await expect(ui.item(page, '山田さん').getByText('担当 山田 太郎', { exact: true })).toBeVisible()
    await expect(ui.item(page, '佐藤さん').getByText('担当 佐藤 花子', { exact: true })).toBeVisible()
  })

  test('L-12 担当者の名前が null なら「担当 {メールアドレス}」を表示する', async ({ page, setup }) => {
    await setup({ tasks: [task({ title: '名前なし', assigneeId: 'm2' })] })
    await expect(ui.item(page, '名前なし').getByText('担当 no-name@example.com', { exact: true })).toBeVisible()
  })

  test('L-13 assigneeId がメンバーの一覧にない値なら「担当 不明なメンバー」を表示する', async ({ page, setup }) => {
    await setup({ members: MEMBERS, tasks: [task({ title: '不明', assigneeId: 'm404' })] })
    await expect(ui.item(page, '不明').getByText('担当 不明なメンバー', { exact: true })).toBeVisible()
  })
})
