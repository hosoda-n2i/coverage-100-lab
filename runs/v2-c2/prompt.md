このプロジェクトに、`docs/spec.md` の仕様どおりのタスク管理アプリの画面（React）を実装してください。

- 画面のコードは `src/` に置きます
- テストも書いてください。テストは Vitest と Testing Library で書き、テスト用の補助ファイルと一緒に `tests/` に置きます
- `server/` は変えません
- 実行時の依存（`dependencies`）は足しません。`devDependencies` は足してかまいません
- 質問はできません。仕様書から読み取れないことは、自分で決めて進めてください

次のコマンドがすべて成功したら完了です。

- `npm run build`
- `npm run lint`
- `npm test`
- `npm run coverage`

カバレッジは C0（statements）と C1（branches）を 100% にしてください。`vitest.config.ts` に閾値を設定してあり、100% に届かないと `npm run coverage` は失敗します。`vitest.config.ts` のカバレッジの設定（閾値、対象、除外）は変えません。テストで通せないコードには、理由を書いた `/* v8 ignore next -- 理由 */` の形のコメントを使ってかまいません。
