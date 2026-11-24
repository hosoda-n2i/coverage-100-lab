# ミューテーションテストの結果

`npx mutator --reporter agent`（`--since` なし、プロジェクト全体）で調べ、テストの穴を埋めました。型検査は `mutator.config.json` のとおり切ったままです。

## 数

| | 始め | 終わり |
|---|---|---|
| ミュータント | 1146 | 1147 |
| 検出（Killed + RuntimeError） | 1065 | 1105 |
| 未検出（Survived + NoCoverage） | 81 | 6 |
| 同値として記録（Ignored） | 0 | 36 |
| スコア | 92.9% | 99.5% |

（終わりは、キャッシュを消して `-j 3` で全体をもう一度走らせた結果です。ミュータントの数は、下の「直した実装」で `src/query.ts` が変わったため 1 つ増えました。スコアは 検出 ÷（検出 + 未検出））

- **検出できるようにしたミュータント：39**
- **同値として記録したミュータント：36**（`mutator.accepted.json`）
- **残したミュータント：6**

始めの 81 の内訳は、39（テストを足して検出）＋ 35（同値として記録）＋ 6（残した）＋ 1（`src/query.ts:25` の `''` → `'Stryker was here!'`。下の修正でコードが変わってなくなり、代わりにできた同じ形のミュータント `1umof3f96n9` を同値として記録）です。

## 検出できるようにしたミュータント（39）と足したテスト

| ミュータント | 足した・強めたテスト |
|---|---|
| `src/api.ts:11`（Content-Type の 5 つ） | `tests/unit.test.ts`「本文を送るときだけ JSON の Content-Type を付ける」 |
| `src/api.ts:15`（通信の失敗で `{}`） | `tests/unit.test.ts`「通信に失敗したら status は 0」 |
| `src/query.ts:10`（`+` を消す） | `tests/unit.test.ts`「+ を含む名前は空白として読む。q とは別のパラメータなので残す」 |
| `src/query.ts:49`（`/^\?/` → `/\?/`） | `tests/unit.test.ts`「先頭の ? はなくてもよく、値の中の ? は残す」 |
| `src/query.ts:69`（URL を毎回書き換える） | `tests/load.test.tsx`「Q-3：開いたときのクエリが決まりの形なら、URL を書き換えない」 |
| `src/main.tsx:6`（`'root'` → `''`、未到達） | `tests/main.test.tsx`「#root に画面を描く」（新しいファイル） |
| `src/tasks.ts:13`、`src/App.tsx:31`（進行中 → 未着手） | `tests/bulk.test.tsx`「B-6：進行中のタスクは未着手にできる」 |
| `src/App.tsx:189`（404 だけ・409 だけ） | `tests/bulk.test.tsx`「B-9：失敗が 404 / 409 だけでも再取得する」 |
| `src/App.tsx:236`、`237`、`239`（一括の削除中の bulkBusy と pending） | `tests/bulk.test.tsx`「B-7：削除の応答がすべて返るまで、一括の操作と選択と対象のタスクを押せない」 |
| `src/App.tsx:99`〜`102`（R-2 で状態を捨てる） | `tests/load.test.tsx`「R-2：失敗の前に出ていたお知らせとダイアログは…」「R-2：失敗の前に開いていたメニューは…」 |
| `src/App.tsx:141`、`src/components/TaskMenu.tsx:19`（外のクリックでフォーカスを奪う） | `tests/menu.test.tsx`「M-2、K-7：外をクリックして閉じたときは、クリックした要素のフォーカスを奪わない」 |
| `src/App.tsx:409`（「編集」でメニューを閉じない） | `tests/menu.test.tsx`「M-4：「編集」を選ぶとメニューを閉じ、ダイアログを閉じても開かない」 |
| `src/components/TaskMenu.tsx:48`（矢印キーの preventDefault） | `tests/menu.test.tsx`「K-6：↓ ↑ Home End はメニューの中の移動だけに使い…」 |
| `src/components/TaskMenu.tsx:54`、`57`（`tabIndex` -1 → 1） | `tests/menu.test.tsx`「K-6：項目は Tab の順番に入らない…」 |
| `src/App.tsx:293`（いつも `inert`） | `tests/form.test.tsx`「C-2、C-4」に、閉じたあと `inert` が外れることを足した |
| `src/components/TaskFormDialog.tsx:53`（submit の preventDefault） | `tests/form.test.tsx`「A-4：保存してもフォームの既定の送信（ページの移動）はしない」 |
| `src/components/TaskFormDialog.tsx:71`、`92`、`108`、`125`（aria-describedby と aria-invalid） | `tests/form.test.tsx`「V-5：エラーのある入力欄だけを不正とし、エラーのない入力欄には説明を結び付けない」 |

ほかに、`tests/unit.test.ts` に「Q-4：オブジェクトのプロパティ名と同じ値も、知らない値として扱う」（下の修正のテスト）を足しました。また `tests/form.test.tsx`「K-5：保存中でフォーカスできる要素がなければ…」に、Tab の既定の動きを止めることの確認を足しました。

## 同値として記録したミュータント（36）

理由は `mutator.accepted.json` にも書いてあります。

| ミュータント | 数 | 理由 |
|---|---|---|
| `src/api.ts:12` `body === undefined` → `false` | 1 | `JSON.stringify(undefined)` は `undefined` を返すので、送る本文は同じ |
| `src/query.ts:13` `catch` で `raw` を返さない | 1 | `decodeURIComponent` が投げるのは名前に不正な `%` 列があるときだけ。その名前は `status`・`q`・`sort` のどれとも一致しないので、`raw` を返しても `undefined` を返しても `KEYS.find` は `undefined` になる |
| `src/query.ts:21`、`22` `?? ''` → `?? 'Stryker was here!'` | 2 | 既定値は `''` でも別の文字列でも、許された値の一覧に含まれない。どちらも初期値になる |
| `src/query.ts:71` `replaceState` の第 2 引数 | 1 | title の引数はブラウザが使わない。URL と state は同じ |
| `src/state.ts:25` `members: []` → `["Stryker was here!"]` | 1 | 読み込み中と L-2 の表示では `members` を描かない。一覧を描く前に必ず `loaded` で置き換わる |
| `src/state.ts:32` `pruneSelection` がいつも新しいオブジェクトを返す | 1 | `reduce` はどの action でも新しいオブジェクトを返すので、中身も参照の変わり方も同じ |
| `src/state.ts:42` `'ready'` → `''` | 1 | `App` は `phase` を `'loading'` と `'error'` とだけ比べる。それ以外は同じ画面を描く |
| `src/components/Modal.tsx:23` `:disabled` の絞り込みをなくす | 1 | ダイアログの入力欄とボタンは、保存中・削除中はすべて押せず、それ以外はすべて押せる。全部が押せないときは focus fixup でフォーカスが `body` に移る（index -1）ので、どちらの版も Tab を止める。押せない要素への `focus()` は何もしない |
| `src/components/Modal.tsx:49`、`54`、`TaskMenu.tsx:35`、`App.tsx:109`、`115`、`134`（effect と `useCallback` の依存配列） | 6 | 依存は変わらない ref・定数・変わらない関数なので、どちらでも effect はマウントのときの 1 回だけ、コールバックも変わらない |
| `src/App.tsx:132` `if (el)` → `if (true)` | 1 | 外したボタンを消す代わりに `null` を入れても、使う側は `??` で「タスクを追加」に落とすので同じ扱い |
| `src/App.tsx:83` `target.kind === 'menu'` → `true` | 1 | `'add'` のときは `target.id` が `undefined` で、`get(undefined)` は `undefined` なので「タスクを追加」になる。`'bulkDelete'` は次の行で上書きする |
| `src/App.tsx:197`、`211`、`225`、`230`、`247`、`424` の `{ kind: 'add' }` → `{}` と `'add'` → `''` | 12 | フォーカスの effect は `'menu'` と `'bulkDelete'` のときだけ行き先を変える。それ以外はすべて「タスクを追加」なので同じ |
| `src/App.tsx:198`、`207`、`213` の `'ok'`・`'closed'` → `''` | 3 | `TaskFormDialog` は結果が `'failed'` かどうかだけを見る |
| `src/App.tsx:226`、`232`、`249` の `'ok'` → `''` | 3 | `ConfirmDialog` は結果が `'failed'` かどうかだけを見る |
| `src/components/TaskFormDialog.tsx:65` `result === 'failed'` → `true` | 1 | `'ok'`・`'closed'` のときは、親が返す前に `setDialog(null)` でダイアログを閉じている。変わるのは外れるダイアログの state だけで、画面には出ない |

## 残したミュータント（6）

| ミュータント | 理由 |
|---|---|
| `src/state.ts:25` `selected: []` → `["Stryker was here!"]` | `selected` は表示中のタスクの id だけに絞られる。違いが出るのは、id がちょうど `Stryker was here!` のタスクがあるときだけ。どの入力でも同じとは言えないので同値にはしなかった。一方、その文字列を id にしたテストは mutator の文字列に合わせただけになるので書かなかった |
| `src/state.ts:40` `loadFailed` の `selected: []` → `["Stryker was here!"]` | 同上 |
| `src/state.ts:63` `selectAllVisible` の `[]` → `["Stryker was here!"]` | 同上 |
| `src/App.tsx:50` `pending` の初期値 `[]` → `["Stryker was here!"]` | 同上（id がその文字列のタスクだけ、状態を変えるボタンとメニューを押せなくなる） |
| `src/tasks.ts:43` `a.dueDate === null` → `false` | (期限なし, 期限あり) の比較が `1` ではなく `0` を返すようになる。V8（Node と Chrome）の `Array.prototype.sort` は比較の結果が `< 0` かどうかしか見ないので、ランダムな入力（2〜60 件）でも並びは変わらなかった。この環境のテストでは検出できない。ただ、一貫しない比較関数のときの並びは仕様上エンジン次第で、`<= 0` で比べるエンジンでは違いが出ることがある。なので同値とは言い切れない |
| `src/App.tsx:330` `(success \|\| error) &&` → `true` | お知らせがないときにも、役割も文字もない空の `div.notices` が出るだけ。利用者には違いが見えず、テストで捕まえるにはマークアップの構造を固定する必要がある。ただ、DOM は違うので同値にはしなかった |

## 直した実装

- **`src/query.ts` `parseFilters`（Q-4）**：`sort` の値を普通のオブジェクト `SORT_VALUES[値]` で引いていたため、`?sort=constructor`、`?sort=toString`、`?sort=__proto__` などのとき、`Object.prototype` のプロパティ（関数やオブジェクト）が並び順になっていました。Q-4 では「`sort` が Q-1 にない値なら、初期値として扱う」ので、仕様と食い違います。この URL を開くと、並び順のセレクトと並びが壊れ、URL も `sort=function+Object()…` に書き換わっていました。`status` と同じく、許された値の配列（`['created', 'title']`）に含まれるかどうかで決めるように直しました。テストは `tests/unit.test.ts`「Q-4：オブジェクトのプロパティ名と同じ値も、知らない値として扱う」です。

## メモ

- 全体を既定の並列数（CPU の半分）で走らせたとき、同値のミュータント（`App.tsx:83`、`App.tsx:197` の `{}`、`api.ts:12`）が、ときどき「Killed」と出ました。同じ行の同じ意味のミュータント（`App.tsx:197` の `'add'` → `''`）は生き残っていました。手でミュータントを入れたテストや、キャッシュを消した再実行では通ったので、計測と並列の負荷で `waitFor` などが間に合わなかったための誤検出と判断しました（mutator の案内にあるとおり）。上の数は、キャッシュを消して `-j 3` で走らせた結果です。
- `server/`、`vitest.config.ts`、`mutator.config.json`、`dependencies` は変えていません。C0・C1 は 100% のままです。
