# 公開・依存・hooks

公開と依存の追加は外に出す操作なので、ユーザーに確かめてから行う。

## 公開版の種類
| 公開先 | 誰が遊ぶ | 組み立て |
|---|---|---|
| Cloudflare Workers（ふだんの公開） | 誰でも | `pnpm build` → dist/ と、オンラインの API（worker/。`docs/ONLINE.md`） |
| claude.ai の Artifact | 持ち主と、共有した人。スマホの実機で速さを測るのにも使う | `pnpm build:artifact` → .build/artifact/index.html（JS・CSS・フォントを入れた HTML 1つ） |
| Steam（Windows・Linux） | 買った人 | `pnpm app:pack` → .build/release/（`docs/STEAM_APP.md`） |

## Cloudflare に公開する（ふだん）
1. 変更を PR にして、CI（`pnpm check` とブラウザのテスト）が通ってからマージする。
2. Cloudflare の Workers Builds が git の push を受けて、`pnpm build` で組み立て、`npx wrangler deploy` で dist/ と API を公開する。
   どの枝を公開するかは Cloudflare の設定で決まる（リポジトリには無い）。組み立ての結果は Cloudflare のダッシュボードの組み立ての記録で見る。
3. SNS に貼った時の絵（og:image）は、絶対の URL でないと読まない所が多い。Workers Builds の変数 `AL_SITE` に公開先の URL（例 `https://example.com`）を入れておくと、
   組み立ての時に絶対の URL にする（リポジトリには URL を書かない）。絵は `node tools/icons.mjs` で作り直す。
4. Node と pnpm の版を Workers Builds に合わせる時の注意は、wrangler.jsonc の頭のコメント。

手元から公開する時は `pnpm run deploy`（組み立ててから wrangler で公開する。Cloudflare へのログインが要る）。`pnpm deploy` は pnpm に組み込みの別のコマンドなので使わない。

## Artifact に公開する
1. `pnpm build:artifact` で組み立てる。
2. Artifact の道具で `.build/artifact/index.html` を公開する。上げ直す時は、今の公開先 https://claude.ai/artifact/SHDFv8eNiDcWgkmwWvmNn6 を `url` に渡す
   （渡さないと別の Artifact になる）。初めは非公開で、見せる相手はユーザーが共有の画面で決める。
3. 初めて公開する時だけ、capabilities に `{db: {rules: [{path: "diag", read: "owner", write: "owner"}]}, user: {}}` を渡す（診断の記録のため。上げ直す時に省くと、そのまま残る）。

### プレビューを見せる（作業中の版を、決まった状態で試してもらう）
claude.ai はリンクに付けた指定をゲームのページに渡さないので、開いた時の状態は組み立ての時に埋め込む。
1. 環境変数 `AL_PRESET` に URL の指定の形で書いて組み立てる。例：`AL_PRESET='dev=1&depth=1&hands=L:dash,R:orb&bag=gsword,fire' pnpm build:artifact`。
   使える指定は src/lib/debug.ts の `dbgUrl` の頭（`hands`：手に持つ武器。手を書かなければ右手、両手持ちはそのまま、`L:-` は素手。`bag`：袋に入れるルーン）。
   効くのは `dev=1` がある時だけ。表に無い鍵は飛ばして、コンソールにわけを出す。手から外れた武器は袋に入る。
   開くと、タイトルを飛ばして、その階（階の指定が無ければ深さ1）からその状態で始まる。
2. プレビュー用の Artifact https://claude.ai/artifact/UMsm2njJgTxe6NsrtqM6DQ を `url` に渡して上げ直す。いつもの公開先には上げない。
   上げ直した後は、ふだんの公開の前に `AL_PRESET` を付けずに組み立て直す（付けたままの組み立てを、いつもの公開先に上げない）。

### 実機の様子を読む（診断の記録）
持ち主が開いた時だけ、端末・フレームの速さ・遅いフレーム・場面の切り替えにかかった時間・音切れ・エラーなどを、Artifact のデータベースの diag に書く。
- 音切れは2つに分けて数える。音の出力の途切れ（音の処理が重い。新しい Chrome だけ取れる）と、曲の予約の遅れ（画面の処理が止まった）。
  同じ数は、メニューの「速度の表示」をオンにすると画面にも出る。
- 何を書くかは src/lib/diag.ts。読むのは、ArtifactData の道具の list でコレクション diag を `out_dir` に保存し、`node tools/diag-report.mjs <フォルダ>` で表にする。
- 本物の iPhone で人が触らずに測る時は、公開先をユーザーに開いてもらい、タイトルの［自動で試す］（持ち主の時だけ出る）を押して横向きで置いてもらう。
  終わったら記録の欄 auto を読む。これは性能の計測で、操作感は分からない（`docs/TESTING.md`）。
- リンクに付けた `?auto` などは、claude.ai がゲームのページに渡さない（記録の device.query で見られる）。

## 依存
- **足す・上げる**：`pnpm add -D --save-exact 名前@版`（確認が出る）。公開から24時間未満の版は入らない（pnpm-workspace.yaml）。
  インストールの時にスクリプトを動かす依存は、中身を読んでから `pnpm approve-builds` で許す。npm では入れない（権限で止めている）。
- **Dependabot**：設定は .github/dependabot.yml。自動ではマージしない。
  - three.js と Playwright は minor 以上を止めている。Playwright は、中の Chromium の版が Claude Code Cloud の /opt/pw-browsers と合うかを確かめてから上げる（`docs/TESTING.md`）。
  - Dependabot は自分の pnpm で lockfile を作るので、合わない lockfile は CI の `pnpm install --frozen-lockfile` が止める。
    Dependabot の処理そのものの失敗は PR にならず、GitHub の Insights → Dependency graph → Dependabot にしか出ない。PR が長く来ない時はそこを見る。
- **Electron**：中の Chromium と Node ごと替わるので、上げたら `pnpm app:test` と、配る形（`docs/STEAM_APP.md`）を確かめる。CI も Linux と Windows で起動する。
- **Node（.node-version）と pnpm（package.json の packageManager）は手で上げる**：新しい版が公開から24時間以上たっているかを確かめ、版を書き換えて `pnpm install`、
  `pnpm verify` を通してから、専用のコミットにする。CI もクラウドのセッションも同じファイルを読む。
- ワークフローのアクションは、コミットのハッシュで固定する（`uses: owner/name@<40文字> # vX.Y.Z`）。単体テストが止める。

## クラウドで開発する

Node と pnpm の用意と依存のインストールは両方とも `tools/cloud-setup.sh` が行う。ゲームの開発とテストに公開用の秘密鍵は要らない。

- **Codex Cloud**：セットアップコマンドはリポジトリのルートで `bash tools/cloud-setup.sh`。新しいシェルでは
  `source .build/cloud-env.sh` を実行する。CI と同じ Chromium を取得できない時は、環境にある Chromium を `AL_CHROMIUM` で指定する。
  版によって描画に差が出るので、この場合は画面写真の基準を更新しない。通信設定を変えたらセットアップと `source` をやり直す。
- **Claude Code Cloud**：下の開始時の hook が呼び出し、`CLAUDE_ENV_FILE` に PATH を書く。ブラウザは用意済みの物を使う。

## Claude Code の hooks と権限
hooks の中身は .claude/hooks/、つなぎ方と権限は .claude/settings.json。
| いつ | すること | 飛ばす時 |
|---|---|---|
| セッションの始め（クラウドのみ） | .node-version の Node と packageManager の pnpm を用意し、依存を決めるファイルが前回から変わっていれば `pnpm install --frozen-lockfile` | Node を用意できない時は、環境の Node で続ける |
| 編集の直後（Edit・Write） | JS は構文と lint、TypeScript は型（tsc）と型の情報を使う lint。エラーなら差し戻す（警告では止めない） | JS・TS 以外、node_modules・dist などの下 |
| 終える前 | `pnpm check`。落ちたら差し戻す | 作業ツリーに変更が無い時（コミット済みも含む）・変更が docs/ と .md と画面写真の基準だけの時・差し戻しの後の2回目・依存が入っていない時 |

なので、hooks は「コミットした物で check が通る」ことを保証しない。コミットと push の前に自分で `pnpm check` を走らせ、ブラウザのテストは CI で見る。

権限：ふだんの読み書き・テスト・git の commit と push は確認なし。依存の追加と更新・公開・`rm -rf`・`git reset --hard` などの変更を捨てる操作は確認あり。
force push・リモートの枝の削除・npm でのインストール・dist/ と pnpm-lock.yaml の直接編集・.env を読むことは禁止。
権限は文字列の一致で見るだけなので、完全な安全柵ではない（別の書き方ならすり抜けうる）。
