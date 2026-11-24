# ミューテーションテストの結果

`npx mutator --reporter agent`（`--since` なし、プロジェクト全体）で調べ、テストの穴を埋めました。

| | 最初の実行 | 最後の実行 |
|---|---|---|
| ミュータント | 655 | 655 |
| Killed | 616 | 627 |
| RuntimeError（検出に数える） | 3 | 3 |
| Survived | 35 | 1 |
| NoCoverage | 1 | 0 |
| Ignored（同値として記録） | 0 | 24 |
| スコア | 94.5% | 99.8% |

## 検出できるようにしたミュータント：11

| 場所 | ミュータント | 足した・直したテスト |
|---|---|---|
| `src/api.ts:26` | `{ 'Content-Type': 'application/json' }` → `{}` | `tests/add.test.tsx`「A-4：本文は JSON として送る（Content-Type: application/json）」 |
| `src/api.ts:26` | `'application/json'` → `''` | 同上 |
| `src/App.tsx:42` | 取得の失敗で `setSuccess(null)` を呼ばない | `tests/loading.test.tsx`「R-2 のあと「再読み込み」で戻ると、再取得の前に出ていた成功のメッセージは残っていない」 |
| `src/App.tsx:43` | 取得の失敗で `setDialog(null)` を呼ばない | `tests/loading.test.tsx`「R-2 のあと「再読み込み」で戻ると、再取得の間に開いたダイアログは残っていない」 |
| `src/App.tsx:44` | 取得の失敗で `setOpenMenuId(null)` を呼ばない | `tests/loading.test.tsx`「R-2 のあと「再読み込み」で戻ると、再取得の間に開いたメニューは閉じている」 |
| `src/main.tsx:5` | `'root'` → `''`（どのテストも通っていなかった） | `tests/main.test.tsx`（新規）「index.html の #root に画面を表示する」 |
| `src/components/Modal.tsx:34` | Esc キーの `event.preventDefault()` を消す | `tests/add.test.tsx`「C-1：Esc キーで閉じたときは、そのキーの既定の動作を取り消す」 |
| `src/components/TaskFormDialog.tsx:25` | 担当者なしの初期値 `''` → `'Stryker was here!'` | `tests/edit.test.tsx`「E-4：期限も担当者もないタスクを何も変えずに保存すると、どちらも null で送る」 |
| `src/components/TaskFormDialog.tsx:61` | submit の `event.preventDefault()` を消す | `tests/add.test.tsx`「A-4：保存しても、フォームの既定の送信（ページの移動）はしない」 |
| `src/components/TaskMenu.tsx:46` | 項目を選んだときの `onClose()` を消す | `tests/menu.test.tsx`「M-4：項目を選ぶとメニューを閉じる」を直した（下記） |
| `src/components/TaskMenu.tsx:53` | 矢印キーの `event.preventDefault()` を消す | `tests/menu.test.tsx`「上下の矢印キーで項目を移るとき、キーの既定の動作（ページのスクロール）を取り消す」 |

M-4 のテストの直し：ダイアログが開くと背後は `aria-hidden` になるため、`queryByRole('menu')` は開いたままのメニューを見落としていました。背後のメニューは半透明の背景越しに見えます。`{ hidden: true }` を付けて、メニューが DOM から消え、ボタンの `aria-expanded` が `false` であることを確かめるようにしました。

## 同値として記録したミュータント：24

`mutator.accepted.json` に理由を付けて記録しました。

| 場所 | ミュータント | 理由 |
|---|---|---|
| `src/api.ts:46` | `tasks.ok && members.ok` → `true` | 失敗した `ApiResult` は `data` を持たない。`ok` を見なくても、後ろの `Array.isArray(...data)` が false になり、`null` を返す |
| `src/api.ts:46` | `tasks.ok && members.ok` → `tasks.ok \|\| members.ok` | 同上 |
| `src/taskUtils.ts:45` | `task.dueDate === null` → `false` | `dueDate` が `null` なら、`null < 'YYYY-MM-DD'`（NaN との比較）も `null === today` も false で、同じく `null` を返す |
| `src/taskUtils.ts:64` | `a.dueDate === null` → `false` | `a.dueDate` が `null` で `b.dueDate` が文字列なら、`null < 'YYYY-MM-DD'` が false で、同じく `1` を返す |
| `src/taskUtils.ts:66` | `a.dueDate < b.dueDate` → `<=` | このブロックは `a.dueDate !== b.dueDate` のときだけ通るので、結果は常に同じ |
| `src/App.tsx:18` | `tasks` の初期値 `[]` → `["Stryker was here!"]` | 初期値は表示されない。一覧の表示（`ready`）になるのは `setTasks(board.tasks)` と同時だけ |
| `src/App.tsx:19` | `members` の初期値 `[]` → `["Stryker was here!"]` | 同上（`setMembers(board.members)`） |
| `src/App.tsx:32` | `++loadSeq.current` → `--loadSeq.current` | 取得ごとに違う値になればよく、等しいかどうかしか比べない。減らしても毎回違う値になる |
| `src/App.tsx:38` | `setView('ready')` → `setView('')` | 描画は `'loading'` と `'error'` だけを見るので、それ以外は一覧の表示になる |
| `src/App.tsx:47` | `useCallback` の依存配列 `[]` → `["Stryker was here!"]` | 定数の配列は変わらないので、関数は作り直されない |
| `src/App.tsx:51` | `useEffect` の依存配列 `[load]` → `[]` | `load` は依存のない `useCallback` で常に同じ関数なので、どちらでもマウント時に 1 回だけ動く |
| `src/App.tsx:54` | `success === null` → `false` | `null` のときにタイマーを置いても、3 秒後に同じ `null` を入れるだけで React は何もしない。`success` が変わればタイマーは片付けられる |
| `src/App.tsx:111` | `useCallback` の依存配列 `[]` → `["Stryker was here!"]` | 定数の配列は変わらないので、関数は作り直されない |
| `src/App.tsx:112` | 同上 | 同上 |
| `src/App.tsx:113` | 同上 | 同上 |
| `src/components/Modal.tsx:25` | `opener.isConnected` → `true` | 文書から外れた要素の `focus()` は何もしない（フォーカスできる領域でない） |
| `src/components/Modal.tsx:27` | 依存配列 `[opener]` → `[]` | `opener` は初期化関数だけで決まる `useState` の値で変わらない。どちらでもアンマウント時に 1 回だけ動く |
| `src/components/TaskFormDialog.tsx:38` | `task.assigneeId !== null` → `true` | `assigneeId` が `null` なら、メンバーの `id` は文字列なので `some(m => m.id === null)` は false。結果は `task.assigneeId`（`null`）で、元と同じ |
| `src/components/TaskMenu.tsx:56` | `event.key === 'ArrowDown'` → `true` | メニューの項目は常に「編集」「削除」の 2 つ。2 つの中では 1 つ進むのも 1 つ戻るのも同じ項目になる（フォーカスが項目にない `current = -1` でも、どちらも 0） |
| `src/components/TaskMenu.tsx:56` | `event.key === 'ArrowDown'` → `false` | 同上 |
| `src/components/TaskMenu.tsx:56` | `===` → `!==` | 同上 |
| `src/components/TaskMenu.tsx:56` | `'ArrowDown'` → `''` | 同上 |
| `src/components/TaskMenu.tsx:56` | `-1` → `+1` | 同上 |
| `src/components/TaskMenu.tsx:57` | `current + step` → `current - step` | 同上 |

## 残したミュータント：1

| 場所 | ミュータント | 理由 |
|---|---|---|
| `src/components/TaskItem.tsx:37` | 状態の表示名の `className` `` `badge badge-${task.status}` `` → `` `` `` | 変わるのは CSS による見た目（状態ごとの背景色）だけ。仕様書は見た目を決めておらず、jsdom では CSS が効かない。検出するには class の名前そのものを固定するテストが要るが、実装の細部を縛るだけなので書かなかった。見た目は変わるので、同値とはいえず記録しなかった |

（`src/components/TaskMenu.tsx:39〜41` の 3 つは `RuntimeError` で、検出に数えます。）

## 直した実装

なし。テストを足す途中で実装と仕様書を照らし合わせましたが、仕様書と食い違う実装は見つかりませんでした。`src/` は変えていません。

## 確認したコマンド

- `npm run build`：成功
- `npm run lint`：成功
- `npm test`：成功（12 ファイル、150 テスト）
- `npm run coverage`：成功（Statements・Branches・Functions・Lines とも 100%）
