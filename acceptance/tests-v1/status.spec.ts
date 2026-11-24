import {
  chooseStatus,
  expect,
  expectDisabled,
  expectOrder,
  failApi,
  holdApi,
  task,
  test,
  ui,
} from './fixtures'

const STATUS_BUTTONS = ['着手する', '完了にする', '未着手に戻す', '進行中に戻す'] as const

test.describe('状態の変更', () => {
  test('S-1 未着手なら「着手する」、進行中なら「完了にする」と「未着手に戻す」、完了なら「進行中に戻す」を表示する', async ({
    page,
    setup,
  }) => {
    await setup({
      tasks: [
        task({ title: '未着手のタスク', status: 'todo' }),
        task({ title: '進行中のタスク', status: 'doing' }),
        task({ title: '完了のタスク', status: 'done' }),
      ],
    })
    const expected: Record<string, string[]> = {
      未着手のタスク: ['着手する'],
      進行中のタスク: ['完了にする', '未着手に戻す'],
      完了のタスク: ['進行中に戻す'],
    }
    for (const [title, shown] of Object.entries(expected)) {
      for (const name of STATUS_BUTTONS) {
        await expect(ui.item(page, title).getByRole('button', { name, exact: true })).toHaveCount(
          shown.includes(name) ? 1 : 0,
        )
      }
    }
  })

  const transitions = [
    { from: 'todo', fromLabel: '未着手', button: '着手する', to: 'doing', toLabel: '進行中', next: ['完了にする', '未着手に戻す'] },
    { from: 'doing', fromLabel: '進行中', button: '完了にする', to: 'done', toLabel: '完了', next: ['進行中に戻す'] },
    { from: 'doing', fromLabel: '進行中', button: '未着手に戻す', to: 'todo', toLabel: '未着手', next: ['着手する'] },
    { from: 'done', fromLabel: '完了', button: '進行中に戻す', to: 'doing', toLabel: '進行中', next: ['完了にする', '未着手に戻す'] },
  ] as const

  for (const t of transitions) {
    test(`S-2 「${t.button}」を押すと PATCH で status だけを送り、表示名とボタンを変える（${t.fromLabel}→${t.toLabel}）`, async ({
      page,
      setup,
    }) => {
      const log = await setup({ tasks: [task({ id: 'x1', title: '対象', status: t.from }), task({ title: 'ほか' })] })
      const getsBefore = log.count('GET')
      await ui.item(page, '対象').getByRole('button', { name: t.button, exact: true }).click()
      await expect(ui.item(page, '対象').getByText(t.toLabel, { exact: true })).toBeVisible()
      for (const name of t.next) {
        await expect(ui.item(page, '対象').getByRole('button', { name, exact: true })).toBeVisible()
      }
      await expect(ui.item(page, '対象').getByRole('button', { name: t.button, exact: true })).toHaveCount(0)
      expect(log.mutations()).toEqual([{ method: 'PATCH', path: '/api/tasks/x1', body: { status: t.to } }])
      expect(log.count('GET')).toBe(getsBefore)
    })
  }

  test('S-2 成功したら絞り込みを当て直す', async ({ page, setup }) => {
    await setup({ tasks: [task({ title: 'A', status: 'todo' }), task({ title: 'B', status: 'todo' })] })
    await chooseStatus(page, '未着手')
    await ui.item(page, 'A').getByRole('button', { name: '着手する', exact: true }).click()
    await expectOrder(page, ['B'])
    await expect(ui.count(page, 1)).toBeVisible()
    await chooseStatus(page, '進行中')
    await expectOrder(page, ['A'])
  })

  test('S-3 応答が返るまで、そのタスクの状態を変えるボタンとメニューを開くボタンは押せない。ほかのタスクは操作できる', async ({
    page,
    setup,
  }) => {
    const log = await setup({
      tasks: [task({ id: 'a', title: '待つタスク', status: 'doing' }), task({ id: 'b', title: 'ほかのタスク', status: 'todo' })],
    })
    const hold = await holdApi(page, { method: 'PATCH', path: '/api/tasks/a' })
    const item = ui.item(page, '待つタスク')
    await item.getByRole('button', { name: '完了にする', exact: true }).click()
    await hold.arrived
    await expectDisabled(item.getByRole('button', { name: '完了にする', exact: true }))
    await expectDisabled(item.getByRole('button', { name: '未着手に戻す', exact: true }))
    await expectDisabled(ui.menuButton(page, '待つタスク'))
    const other = ui.item(page, 'ほかのタスク')
    await expectDisabled(other.getByRole('button', { name: '着手する', exact: true }), false)
    await expectDisabled(ui.menuButton(page, 'ほかのタスク'), false)
    await other.getByRole('button', { name: '着手する', exact: true }).click()
    await expect(other.getByText('進行中', { exact: true })).toBeVisible()
    expect(log.filter('PATCH', '/api/tasks/b')).toEqual([{ method: 'PATCH', path: '/api/tasks/b', body: { status: 'doing' } }])
    await expectDisabled(item.getByRole('button', { name: '完了にする', exact: true }))
    hold.release()
    await expect(item.getByText('完了', { exact: true })).toBeVisible()
    await expectDisabled(item.getByRole('button', { name: '進行中に戻す', exact: true }), false)
    await expectDisabled(ui.menuButton(page, '待つタスク'), false)
  })

  for (const failure of ['abort', 500, 400] as const) {
    test(`S-4 ${failure === 'abort' ? '通信の失敗' : `${failure} の応答`}なら、エラーのメッセージを表示し、タスクの表示は変えず、ボタンはまた押せる`, async ({
      page,
      setup,
    }) => {
      const log = await setup({ tasks: [task({ id: 'a', title: '対象', status: 'todo' })] })
      await failApi(page, { method: 'PATCH', path: '/api/tasks/a' }, failure, 1)
      const getsBefore = log.count('GET')
      const item = ui.item(page, '対象')
      await item.getByRole('button', { name: '着手する', exact: true }).click()
      const notice = ui.notice(page, '状態を変更できませんでした。時間をおいて再度お試しください。')
      await expect(notice).toBeVisible()
      await expect(page.getByRole('button', { name: 'メッセージを閉じる', exact: true })).toBeVisible()
      await expect(item.getByText('未着手', { exact: true })).toBeVisible()
      await expectDisabled(item.getByRole('button', { name: '着手する', exact: true }), false)
      await expectDisabled(ui.menuButton(page, '対象'), false)
      expect(log.count('GET')).toBe(getsBefore)
      // The button works again.
      await item.getByRole('button', { name: '着手する', exact: true }).click()
      await expect(item.getByText('進行中', { exact: true })).toBeVisible()
    })
  }

  test('S-5 409 なら「状態がほかで変更されています。最新の内容を表示しました。」を表示し、再取得する', async ({
    page,
    setup,
    serverApi,
  }) => {
    const log = await setup({ tasks: [task({ id: 'a', title: '対象', status: 'doing' })] })
    await serverApi.patch('a', { status: 'todo' })
    const getsBefore = log.count('GET', '/api/tasks')
    await ui.item(page, '対象').getByRole('button', { name: '完了にする', exact: true }).click()
    await expect(ui.notice(page, '状態がほかで変更されています。最新の内容を表示しました。')).toBeVisible()
    await expect(page.getByRole('button', { name: 'メッセージを閉じる', exact: true })).toBeVisible()
    await expect(ui.item(page, '対象').getByText('未着手', { exact: true })).toBeVisible()
    await expect(ui.item(page, '対象').getByRole('button', { name: '着手する', exact: true })).toBeVisible()
    expect(log.count('GET', '/api/tasks')).toBe(getsBefore + 1)
  })

  test('S-6 404 なら「このタスクは既に削除されています。」を表示し、再取得する', async ({ page, setup, serverApi }) => {
    const log = await setup({ tasks: [task({ id: 'a', title: '消されたタスク' }), task({ id: 'b', title: '残るタスク' })] })
    await serverApi.remove('a')
    const getsBefore = log.count('GET', '/api/tasks')
    await ui.item(page, '消されたタスク').getByRole('button', { name: '着手する', exact: true }).click()
    await expect(ui.notice(page, 'このタスクは既に削除されています。')).toBeVisible()
    await expect(page.getByRole('button', { name: 'メッセージを閉じる', exact: true })).toBeVisible()
    await expectOrder(page, ['残るタスク'])
    expect(log.count('GET', '/api/tasks')).toBe(getsBefore + 1)
  })
})
