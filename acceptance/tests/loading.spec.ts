import {
  chooseSort,
  chooseStatus,
  expect,
  expectOrder,
  expectVisibleText,
  failApi,
  holdApi,
  selectedLabel,
  task,
  test,
  ui,
} from './fixtures'

const LOADING_TEXT = 'タスク管理 読み込み中...'
const ERROR_TEXT = 'タスク管理 タスクを取得できませんでした。 再読み込み'

test.describe('読み込み', () => {
  test('L-1 タスクの取得が終わるまで、見出しと「読み込み中...」だけを表示する', async ({ page, setup }) => {
    await setup({ tasks: [task({ title: '牛乳を買う' })], open: false })
    const hold = await holdApi(page, { method: 'GET', path: '/api/tasks' })
    await page.goto('/')
    await hold.arrived
    await expect(ui.heading(page)).toBeVisible()
    await expect(page.getByText('読み込み中...', { exact: true })).toBeVisible()
    await expectVisibleText(page, LOADING_TEXT)
    await expect(page.getByRole('button')).toHaveCount(0)
    await expect(page.getByRole('textbox')).toHaveCount(0)
    await expect(page.getByRole('combobox')).toHaveCount(0)
    hold.release()
    await expect(ui.item(page, '牛乳を買う')).toBeVisible()
    await expect(page.getByText('読み込み中...', { exact: true })).toHaveCount(0)
  })

  test('L-1 メンバーの取得が終わるまで、見出しと「読み込み中...」だけを表示する', async ({ page, setup }) => {
    await setup({ tasks: [task({ title: '牛乳を買う' })], open: false })
    const hold = await holdApi(page, { method: 'GET', path: '/api/members' })
    const tasksDone = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/tasks')
    await page.goto('/')
    await hold.arrived
    await tasksDone
    await expectVisibleText(page, LOADING_TEXT)
    await expect(page.getByRole('button')).toHaveCount(0)
    hold.release()
    await expect(ui.item(page, '牛乳を買う')).toBeVisible()
  })

  test('L-2 タスクの取得が 500 なら、見出しとエラーと「再読み込み」だけを表示する', async ({ page, setup }) => {
    await setup({ tasks: [task({ title: '牛乳を買う' })], open: false })
    await failApi(page, { method: 'GET', path: '/api/tasks' }, 500)
    await page.goto('/')
    await expect(page.getByRole('alert')).toContainText('タスクを取得できませんでした。')
    await expectVisibleText(page, ERROR_TEXT)
    await expect(page.getByRole('button')).toHaveCount(1)
    await expect(page.getByRole('button', { name: '再読み込み', exact: true })).toBeVisible()
    await expect(page.getByRole('textbox')).toHaveCount(0)
    await expect(page.getByRole('combobox')).toHaveCount(0)
  })

  test('L-2 メンバーの取得が通信の失敗なら、見出しとエラーと「再読み込み」だけを表示する', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: [task({ title: '牛乳を買う' })], open: false })
    await failApi(page, { method: 'GET', path: '/api/members' }, 'abort')
    await page.goto('/')
    await expect(page.getByRole('alert')).toContainText('タスクを取得できませんでした。')
    await expectVisibleText(page, ERROR_TEXT)
    await expect(page.getByRole('button')).toHaveCount(1)
  })

  test('L-2 メンバーの取得が 200 以外（404）なら、エラーの表示にする', async ({ page, setup }) => {
    await setup({ tasks: [task({ title: '牛乳を買う' })], open: false })
    await failApi(page, { method: 'GET', path: '/api/members' }, 404)
    await page.goto('/')
    await expect(page.getByRole('alert')).toContainText('タスクを取得できませんでした。')
    await expectVisibleText(page, ERROR_TEXT)
  })

  test('L-3 「再読み込み」を押すと読み込み中の表示に戻り、取得し直して一覧を表示する', async ({ page, setup }) => {
    const log = await setup({ tasks: [task({ title: '牛乳を買う' })], open: false })
    await failApi(page, { method: 'GET', path: '/api/tasks' }, 500, 1)
    await page.goto('/')
    await expect(page.getByRole('button', { name: '再読み込み', exact: true })).toBeVisible()
    const tasksBefore = log.count('GET', '/api/tasks')
    const membersBefore = log.count('GET', '/api/members')
    const hold = await holdApi(page, { method: 'GET', path: '/api/tasks' })
    await page.getByRole('button', { name: '再読み込み', exact: true }).click()
    await hold.arrived
    await expectVisibleText(page, LOADING_TEXT)
    hold.release()
    await expect(ui.item(page, '牛乳を買う')).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
    expect(log.count('GET', '/api/tasks')).toBe(tasksBefore + 1)
    expect(log.count('GET', '/api/members')).toBe(membersBefore + 1)
  })

  test('L-3 エラーの表示になる前の絞り込みと並び順の指定を、再読み込みのあとも保つ', async ({ page, setup, serverApi }) => {
    await setup({
      tasks: [
        task({ id: 'a', title: 'Report A', status: 'doing' }),
        task({ id: 'b', title: 'Report B', status: 'todo' }),
        task({ id: 'c', title: 'Memo C', status: 'doing' }),
        task({ id: 'd', title: 'Report D', status: 'todo' }),
      ],
    })
    await chooseSort(page, 'タイトル順')
    await chooseStatus(page, '進行中')
    await ui.keyword(page).fill('report')
    await expectOrder(page, ['Report A'])
    // Refetch after a 404 fails, which shows the error screen (R-2).
    await serverApi.remove('a')
    await failApi(page, { method: 'GET', path: '/api/tasks' }, 500, 1)
    await ui.item(page, 'Report A').getByRole('button', { name: '完了にする', exact: true }).click()
    await expect(page.getByRole('button', { name: '再読み込み', exact: true })).toBeVisible()
    await serverApi.patch('b', { status: 'doing' })
    await serverApi.patch('d', { status: 'doing' })
    await page.getByRole('button', { name: '再読み込み', exact: true }).click()
    await expect(ui.list(page)).toBeVisible()
    expect(await selectedLabel(ui.statusFilter(page))).toBe('進行中')
    expect(await selectedLabel(ui.sort(page))).toBe('タイトル順')
    await expect(ui.keyword(page)).toHaveValue('report')
    await expectOrder(page, ['Report B', 'Report D'])
    await expect(ui.count(page, 2)).toBeVisible()
  })

  test('L-4 タスクが 0 件なら「タスクはまだありません。」と「0 件」を表示し、一覧を表示しない', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: [] })
    await expect(page.getByText('タスクはまだありません。', { exact: true })).toBeVisible()
    await expect(ui.count(page, 0)).toBeVisible()
    await expect(ui.list(page)).toHaveCount(0)
    await expect(page.getByText('条件に合うタスクはありません。', { exact: true })).toHaveCount(0)
  })

  test('L-4 タスクが 0 件なら、絞り込みを指定しても「タスクはまだありません。」を表示する', async ({
    page,
    setup,
  }) => {
    await setup({ tasks: [] })
    await chooseStatus(page, '完了')
    await ui.keyword(page).fill('abc')
    await expect(page.getByText('タスクはまだありません。', { exact: true })).toBeVisible()
    await expect(page.getByText('条件に合うタスクはありません。', { exact: true })).toHaveCount(0)
    await expect(ui.count(page, 0)).toBeVisible()
    await expect(ui.list(page)).toHaveCount(0)
  })
})

test.describe('再取得', () => {
  test('R-1 再取得が終わるまで、いまの一覧を表示したままにする', async ({ page, setup, serverApi }) => {
    const log = await setup({
      tasks: [task({ id: 'a', title: '牛乳を買う', status: 'doing' }), task({ id: 'b', title: 'パンを買う' })],
    })
    await serverApi.patch('a', { status: 'todo' })
    const hold = await holdApi(page, { method: 'GET', path: '/api/tasks' })
    const before = log.count('GET', '/api/tasks')
    // doing -> done is now todo -> done on the server: 409, then refetch.
    await ui.item(page, '牛乳を買う').getByRole('button', { name: '完了にする', exact: true }).click()
    await hold.arrived
    expect(log.count('GET', '/api/tasks')).toBe(before + 1)
    await expect(ui.item(page, '牛乳を買う')).toBeVisible()
    await expect(ui.item(page, 'パンを買う')).toBeVisible()
    await expect(page.getByText('読み込み中...', { exact: true })).toHaveCount(0)
    await expect(ui.item(page, '牛乳を買う').getByText('進行中', { exact: true })).toBeVisible()
    hold.release()
    await expect(ui.item(page, '牛乳を買う').getByText('未着手', { exact: true })).toBeVisible()
    await expect(ui.item(page, '牛乳を買う').getByRole('button', { name: '着手する', exact: true })).toBeVisible()
  })

  test('R-1 再取得でメンバーも取得し直す', async ({ page, setup, serverApi }) => {
    const log = await setup({ tasks: [task({ id: 'a', title: '牛乳を買う', status: 'doing' })] })
    await serverApi.patch('a', { status: 'todo' })
    const before = log.count('GET', '/api/members')
    await ui.item(page, '牛乳を買う').getByRole('button', { name: '完了にする', exact: true }).click()
    await expect(ui.item(page, '牛乳を買う').getByText('未着手', { exact: true })).toBeVisible()
    await expect.poll(() => log.count('GET', '/api/members')).toBe(before + 1)
  })

  test('R-2 再取得が失敗したら、エラーのメッセージを消して取得失敗の表示にする', async ({
    page,
    setup,
    serverApi,
  }) => {
    await setup({ tasks: [task({ id: 'a', title: '牛乳を買う' })] })
    await serverApi.remove('a')
    await failApi(page, { method: 'GET', path: '/api/members' }, 500)
    await ui.item(page, '牛乳を買う').getByRole('button', { name: '着手する', exact: true }).click()
    await expect(page.getByRole('button', { name: '再読み込み', exact: true })).toBeVisible()
    await expectVisibleText(page, ERROR_TEXT)
    await expect(page.getByRole('alert')).toHaveCount(1)
    await expect(page.getByRole('alert')).toContainText('タスクを取得できませんでした。')
    await expect(page.getByText('このタスクは既に削除されています。', { exact: true })).toHaveCount(0)
  })
})

