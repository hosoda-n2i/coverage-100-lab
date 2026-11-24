import {
  chooseMenuItem,
  chooseSort,
  expect,
  expectOrder,
  optionLabels,
  selectedLabel,
  task,
  test,
  ui,
} from './fixtures'

const at = (day: number) => `2026-01-${String(day).padStart(2, '0')}T00:00:00.000Z`

test.describe('並び順', () => {
  test('O-1 「並び順」はラベル付きのセレクトで、選択肢は 3 つ、初期値は「期限の早い順」', async ({ page, setup }) => {
    await setup({ tasks: [task({ title: 'A' })] })
    const select = ui.sort(page)
    expect(await select.evaluate((el) => el.tagName)).toBe('SELECT')
    expect(await optionLabels(select)).toEqual(['期限の早い順', '作成の新しい順', 'タイトル順'])
    expect(await selectedLabel(select)).toBe('期限の早い順')
  })

  test('O-1 選んだ順に並べ、「期限の早い順」に戻すと L-5 の順に戻す', async ({ page, setup }) => {
    await setup({
      tasks: [
        task({ title: 'b 期限なし', dueDate: null, createdAt: at(3) }),
        task({ title: 'a 来月', dueDate: '2027-04-01', createdAt: at(1) }),
        task({ title: 'c 明日', dueDate: '2027-03-11', createdAt: at(2) }),
      ],
    })
    await expectOrder(page, ['c 明日', 'a 来月', 'b 期限なし'])
    await chooseSort(page, 'タイトル順')
    await expectOrder(page, ['a 来月', 'b 期限なし', 'c 明日'])
    await chooseSort(page, '作成の新しい順')
    await expectOrder(page, ['b 期限なし', 'c 明日', 'a 来月'])
    await chooseSort(page, '期限の早い順')
    await expectOrder(page, ['c 明日', 'a 来月', 'b 期限なし'])
  })

  test('O-2 「作成の新しい順」は、期限によらず作成日時の新しい順（時刻まで比べる）', async ({ page, setup }) => {
    await setup({
      tasks: [
        task({ title: '9時', dueDate: '2027-03-11', createdAt: '2026-05-01T09:00:00.000Z' }),
        task({ title: '10時', dueDate: null, createdAt: '2026-05-01T10:00:00.000Z' }),
        task({ title: '8時', dueDate: '2027-03-10', createdAt: '2026-05-01T08:00:00.000Z' }),
        task({ title: '前の日', dueDate: '2027-03-09', createdAt: '2026-04-30T23:59:59.999Z' }),
      ],
    })
    await chooseSort(page, '作成の新しい順')
    await expectOrder(page, ['10時', '9時', '8時', '前の日'])
  })

  test('O-3 「タイトル順」は、小文字にしたタイトルを < で比べた小さい順', async ({ page, setup }) => {
    await setup({
      tasks: [
        task({ title: 'banana', createdAt: at(1) }),
        task({ title: 'Zebra', createdAt: at(2) }),
        task({ title: 'apple pie', createdAt: at(3) }),
        task({ title: 'éclair', createdAt: at(4) }),
        task({ title: 'fig', createdAt: at(5) }),
        task({ title: 'b', createdAt: at(6) }),
        task({ title: '日本', createdAt: at(7) }),
        task({ title: '_memo', createdAt: at(8) }),
        task({ title: 'Cherry', createdAt: at(9) }),
      ],
    })
    await chooseSort(page, 'タイトル順')
    await expectOrder(page, ['_memo', 'apple pie', 'b', 'banana', 'Cherry', 'fig', 'Zebra', 'éclair', '日本'])
  })

  test('O-3 小文字にして同じタイトルどうしは、作成日時の新しい順', async ({ page, setup }) => {
    await setup({
      tasks: [
        task({ title: 'Apple', createdAt: at(1) }),
        task({ title: 'APPLE', createdAt: at(3) }),
        task({ title: 'apple', createdAt: at(2) }),
        task({ title: 'Box', createdAt: at(4) }),
      ],
    })
    await chooseSort(page, 'タイトル順')
    await expectOrder(page, ['APPLE', 'apple', 'Apple', 'Box'])
  })

  test('O-4 作成日時まで同じタスクどうしは、id の小さい順（どの並び順でも）', async ({ page, setup }) => {
    const same = '2026-02-01T00:00:00.000Z'
    await setup({
      tasks: [
        task({ id: 'b', title: 'Same', dueDate: '2027-03-20', createdAt: same }),
        task({ id: 'c', title: 'same', dueDate: '2027-03-20', createdAt: same }),
        task({ id: 'a', title: 'SAME', dueDate: '2027-03-20', createdAt: same }),
      ],
    })
    await expectOrder(page, ['SAME', 'Same', 'same'])
    await chooseSort(page, '作成の新しい順')
    await expectOrder(page, ['SAME', 'Same', 'same'])
    await chooseSort(page, 'タイトル順')
    await expectOrder(page, ['SAME', 'Same', 'same'])
  })

  test('O-4 期限のないタスクどうしでも、作成日時まで同じなら id の小さい順', async ({ page, setup }) => {
    const same = '2026-02-01T00:00:00.000Z'
    await setup({
      tasks: [
        task({ id: 't10', title: 'ten', createdAt: same }),
        task({ id: 't9', title: 'nine', createdAt: same }),
        task({ id: 't1', title: 'one', createdAt: same }),
      ],
    })
    // Strings compare with <: "t1" < "t10" < "t9".
    await expectOrder(page, ['one', 'ten', 'nine'])
  })

  test('O-5 追加と編集のあとも、選んだ並び順で並べる', async ({ page, setup }) => {
    await setup({
      tasks: [task({ id: 'a', title: 'Alpha', createdAt: at(2) }), task({ id: 'c', title: 'Charlie', createdAt: at(1) })],
    })
    await chooseSort(page, 'タイトル順')
    await ui.addButton(page).click()
    const add = ui.addDialog(page)
    await ui.field(add, 'タイトル').fill('Bravo')
    await add.getByRole('button', { name: '保存', exact: true }).click()
    await expect(add).toHaveCount(0)
    await expectOrder(page, ['Alpha', 'Bravo', 'Charlie'])
    await chooseMenuItem(page, 'Alpha', '編集')
    const edit = ui.editDialog(page)
    await ui.field(edit, 'タイトル').fill('Delta')
    await edit.getByRole('button', { name: '保存', exact: true }).click()
    await expect(edit).toHaveCount(0)
    await expectOrder(page, ['Bravo', 'Charlie', 'Delta'])
    expect(await selectedLabel(ui.sort(page))).toBe('タイトル順')
  })

  test('O-5 状態の変更と再取得のあとも、選んだ並び順で並べる', async ({ page, setup, serverApi }) => {
    await setup({
      tasks: [
        task({ id: 'a', title: 'a 古い', createdAt: at(1), dueDate: '2027-03-11' }),
        task({ id: 'b', title: 'b 新しい', createdAt: at(2), dueDate: '2027-03-20' }),
      ],
    })
    await chooseSort(page, '作成の新しい順')
    await ui.item(page, 'a 古い').getByRole('button', { name: '着手する', exact: true }).click()
    await expect(ui.item(page, 'a 古い').getByText('進行中', { exact: true })).toBeVisible()
    await expectOrder(page, ['b 新しい', 'a 古い'])
    await serverApi.patch('b', { status: 'doing', title: 'c 新しい' })
    // The UI still shows todo; doing -> doing is a 409 on the server, then refetch.
    await ui.item(page, 'b 新しい').getByRole('button', { name: '着手する', exact: true }).click()
    await expectOrder(page, ['c 新しい', 'a 古い'])
  })
})
