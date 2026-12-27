# 公開と依存管理

Steam の配布は [アプリ](STEAM_APP.md)、申請は [ストア](STORE.md)、本番 D1 の準備は [オンライン](ONLINE.md) を参照。

## Cloudflare に公開する

CI が通った PR をマージする。Workers Builds の公開対象ブランチと実行結果は Cloudflare のダッシュボードで確認する。

- SNS 用の画像を絶対 URL で示すため、Workers Builds の `AL_SITE` に公開先 URL を設定する。画像の再生成には `node tools/icons.mjs` を使う。
- Node と pnpm の版が合わない場合は [Workers Builds の設定](../wrangler.jsonc) を確認する。
- 手元から公開する場合は Cloudflare にログインし、`pnpm run deploy` を使う。`pnpm deploy` は pnpm 内蔵の別コマンド。

## Artifact に公開する

`pnpm build:artifact` で作った `.build/artifact/index.html` を公開する。更新時は対象の URL を `url` に渡す。省くと別の Artifact が作られる。

- 本番は https://claude.ai/artifact/SHDFv8eNiDcWgkmwWvmNn6
- プレビューは https://claude.ai/artifact/UMsm2njJgTxe6NsrtqM6DQ

初回は非公開で作り、共有先は持ち主が決める。診断記録を持ち主だけに許可するため、初回の capabilities に `{db: {rules: [{path: "diag", read: "owner", write: "owner"}]}, user: {}}` を指定する。更新時は省略しても維持される。

### 開始状態を指定して試す

`AL_PRESET` に `dev=1` と[開始条件](../.claude/skills/verify/SKILL.md#場面への行き方)を指定する。

```sh
AL_PRESET='dev=1&depth=1&hands=L:dash,R:orb&bag=gsword,fire' pnpm build:artifact
```

このビルドはプレビュー専用。本番公開前に `AL_PRESET` を外して再ビルドする。

### 実機の診断
持ち主が Artifact を開くと診断結果が `diag` に残る。ArtifactData の list で `diag` を `out_dir` に保存し、`node tools/diag-report.mjs <フォルダ>` で集計する。

- 音声出力の途切れ（対応する Chrome のみ）と、描画が止まって曲の予約が遅れた場合を区別する。メニューの［速度の表示］でも確認できる。
- iPhone での自動計測は、持ち主がタイトルの［自動で試す］を押して横向きに置く。完了後に `auto` を確認する。操作感は[実際に遊んで確認](TESTING.md#自動テストで判断できないこと)する。

## クラウドでの開発

公開用の鍵は不要。Codex Cloud は[セットアップ手順](../AGENTS.md)で CI と同じ Chromium を取得するため、配布元への通信が必要。
Claude Code Cloud では開始時の hook が環境を用意し、ブラウザは同梱のものを使う。Claude Code の hooks と権限設定は Codex には適用されない。

## 依存
- 追加時は版を固定し、インストール時のスクリプトは中身を確認してから `pnpm approve-builds` で許可する。例外を判断する前に [依存の保護設定](../pnpm-workspace.yaml) を確認する。
- Dependabot の PR は自動マージしない。更新が来ない時は GitHub の Insights → Dependency graph → Dependabot で失敗を確認する。
- Playwright はClaude Code Cloud の Chromium（`/opt/pw-browsers`） と組で更新する。描画の差は [テスト](TESTING.md#差分の調べ方) を参照。
- Electron の更新では Chromium と Node も替わる。開発時の起動と [配布用のアプリ](STEAM_APP.md) の両方で保存と復帰を確認する。
- Node と pnpm は公開から24時間以上経過した版に手で更新する。`.node-version` と `package.json` の `packageManager` を確認し、`pnpm install` と `pnpm verify` を通して専用のコミットにする。
