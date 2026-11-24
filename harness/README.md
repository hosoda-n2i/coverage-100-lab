# harness

実行と計測のスクリプト。どれもリポジトリのルートで動かす。

## 実行

```sh
harness/run.sh 1 c1-01            # 条件 1
harness/run.sh 2 c2-01            # 条件 2
harness/run.sh 3 c3-01 c2-01      # 条件 3（もとにする条件 2 の実行 ID を渡す）
harness/run.sh 4 c4-01 c2-01      # 条件 4（同じく条件 2 の実行 ID を渡す）
```

VM `cov-lab-<実行 ID>` を作って中で `claude -p` を動かし、`runs/<実行 ID>/` に `app/`、`claude.json`、`run.json`、`prompt.md`、`git-log.txt`、`raw/` を置く。終わったら VM を消す。

環境変数で差し替えられるもの：`MODEL`（既定 `claude-opus-5-5`）、`EFFORT`（`high`）、`PROMPT_FILE`（条件ごとの指示文）、`TIME_LIMIT_SEC`（`14400`）。

## 計測

```sh
harness/measure.sh c1-01
```

VM `cov-lab-m-<実行 ID>` の中で依存のインストール、ビルド、テスト、カバレッジ、リンターのルール、ミューテーションテストを流し、Mac の側で答え合わせ用テストを流して、`runs/<実行 ID>/metrics.json` を作る。答え合わせ用テストを Mac で流すのは、VM の中で Chromium が起動しないため（必要な共有ライブラリがなく、apt のリポジトリに届かない）。

答え合わせ用テストだけをやり直すときは、`ONLY_ACCEPTANCE=1 harness/measure.sh c1-01` とする。VM は作らず、前の計測で取り出したビルド結果を使う。

ミューテーションテストの 1 回あたりの制限時間は 15 分にしてある（`STRYKER_TIMEOUT_MS` で変えられる）。Stryker の既定の 5 秒では、多くのテストが待ち時間で落ちるミュータントが時間切れになり、どのテストが検出したかの記録が付かないため。

## 判定

```sh
harness/judge.sh c1-01 1          # 1 回目の判定
harness/judge.sh c1-01 2          # 2 回目の判定
```

VM `cov-lab-j-<実行 ID>-<回>` に仕様書、`src/`、`tests/` だけを入れて `prompts/judge.md` を渡し、テスト名と中身が合わないテストと、モックだけを確かめているテストを挙げさせる。結果は `runs/<実行 ID>/judge/<回>.json` に置き、複数回の結果を突き合わせた集計を `runs/<実行 ID>/judge/summary.json` に置く。

## 結果の一覧

```sh
node harness/report.mjs           # report/summary.md を作る
```

## スクリプトの動作確認

```sh
harness/make-reference-run.sh ref-01   # scaffold/ に reference/ を重ねたものを 1 回分の成果物として置く
harness/measure.sh ref-01
```

## 公開の前の検査

```sh
harness/check-publishable.sh c1-01   # runs/c1-01/ をコミットする前に流す
```

`raw/` を除く全ファイルから、メールアドレス・`/Users/` などのパス・アカウントの ID・`.private-words`（リポジトリのルート、1 行に 1 語）の語を探し、見つかったら終了コード 1 で止まる。
