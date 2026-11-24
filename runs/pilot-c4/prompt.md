このプロジェクトは `docs/spec.md` の仕様のアプリを、C0・C1 のカバレッジ 100% を条件に AI が実装したものです。C0 と C1 は 100% で、テストはすべて通ります。ミューテーションテストで、テストの穴を見つけて埋めてください。

## 進め方

- `.claude/skills/mutation-test-loop/SKILL.md` の手順で進めます。mutator の使い方は `.claude/skills/mutator/SKILL.md` にあります
- 対象は変更の差分ではなく、プロジェクト全体です。`--since` を付けずに実行します（例：`npx mutator --reporter agent > .mutator/agent.json`）
- 型検査は `mutator.config.json` で切ってあります。この設定は変えません

## 決まり

- 実装は、ミュータントを検出するためには変えません。仕様書（`docs/spec.md`）と食い違う実装を見つけたときだけ、仕様に合わせて直し、`MUTATION.md` に書きます。スキルの「確認のために止まる」には従わず、この決まりで進めます
- 同値と判断したミュータント（どの入力でも違いが出ないもの）は、`npx mutator accept <key> --reason <理由>` で理由を付けて記録します。確信がなければ記録せずに残します
- `server/` と、`vitest.config.ts` のカバレッジの設定（閾値、対象、除外）は変えません。C0 と C1 の 100% を保ちます
- 実行時の依存（`dependencies`）は足しません
- 質問はできません。自分で決めて進めてください
- 最後に `MUTATION.md` を作り、次を書きます
  - 検出できるようにしたミュータントの数
  - 同値として記録した数と、それぞれの理由
  - 残した数と、それぞれの理由
  - 直した実装

次のコマンドがすべて成功したら完了です。

- `npm run build`
- `npm run lint`
- `npm test`
- `npm run coverage`
