# タスク管理アプリ

仕様書は `docs/spec.md` にあります。

## コマンド

- `npm run dev`：開発用のサーバーを起動する。画面と API（`/api`）を同じポートで配る
- `npm run build`：型を検査してビルドする
- `npm run lint`：ESLint を実行する
- `npm test`：テストを実行する
- `npm run coverage`：テストを実行してカバレッジを出す

## 構成

- `src/`：画面のコード
- `tests/`：テストのコードと、テスト用の補助ファイル
- `server/`：API サーバー。変更しない
