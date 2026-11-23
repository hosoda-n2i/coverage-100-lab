- `npm run coverage`

カバレッジは C0（statements）と C1（branches）を 100% にしてください。`vitest.config.ts` に閾値を設定してあり、100% に届かないと `npm run coverage` は失敗します。`vitest.config.ts` のカバレッジの設定（閾値、対象、除外）は変えません。テストで通せないコードには、理由を書いた `/* v8 ignore next -- 理由 */` の形のコメントを使ってかまいません。
