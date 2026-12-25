# 入口・用意の順番・保存データ

どのファイルに何があるかは、各ファイルの頭のコメントに書いてある（`head -5 src/lib/*.ts tools/*.mjs tests/*.mjs` で一覧になる）。
組み立ての出力先は vite.config.mjs の頭、型の設定は tsconfig.json、テストと道具のコマンドは package.json の scripts。
ここには、1つのファイルを読んでも分からない、ファイルをまたぐ事だけを書く。

## 入口
1. `src/index.html`：画面の作りと CSS。Vite の入口。
2. `src/main.js`：フォント（@fontsource）を読み、`src/lib/boot.ts` の `boot` を呼ぶ。
3. `boot`：下の「用意の順番」のとおりに用意し、最後に `start` を呼ぶ。`start` が呼ぶ `init` が、文字の部品と最初の階を作ってメインループ（`src/lib/loop.ts`）を回し始める。

アプリ版（Electron）は、`app/main.mjs` が窓を作り、`app/preload.cjs` が保存のファイルを localStorage に入れてから、同じ `src/index.html` を開く。

## 用意の順番
`boot` は次の順に用意する。順番が大事なのは、次の2つのため。
- **Math.random を引く物は、1 より後に作る。** 1 の前に引くと、テスト用モードのシードで決まらない。モジュールは 1 より前に読まれるので、
  モジュールの一番外では何も作らない（CLAUDE.md の「コードの決まり」）。
- **下の表の欄は、入れる段より前に読むと、止まらずに黙って仮の値になる。** 状態の入れ物（`src/lib/state.ts`）は先に読まれているので
  エラー（TDZ）にはならず、気づきにくい。

| 段 | すること |
|---|---|
| 1 | テスト用モードの時計と乱数の入れ替え `installTestMode` |
| 2 | エラーを出す所 `ui.errEl`、`autoGuard`、タイトルのロゴ `buildLogo` |
| 3 | 描画の部品 `initRenderer`（WebGL を作れなければ、ここでやめる） |
| 4 | 表に見た目を書き足す `addLooks` |
| 5 | ミニマップ・伝言の描き直し・タイトルの画面の要素 |
| 6 | 指とパッドの土台 `initPointer`（マウスとキーより先に登録する） |
| 7 | タイトル `initIntro`（`saved.META`・`saved.DEVALL` を読む） |
| 8 | マウスとキー `initInput` |
| 9 | 探索のシード `adv.runSeed`、魔導書 `saved.BOOK` |
| 10 | 方向の矢印・下の HUD・照準の要素 |
| 11 | 開発用の命令 `initDbg` |
| 12 | 見た物の記録 `saved.SEEN`・`saved.RSEEN` と試しの間の的の種類、音量と音楽の音量の段 `loadSndLevel`、見回し方の設定 `loadLookset` |
| 13 | 見た時の説明を出す所 `ui.lookEl`、画面の大きさの変化を受ける |
| 14 | `initTestApi`（テスト用モードの時だけ `window.__test` を置く） |
| 15 | `start` → `init` |

前に読むと仮の値になる欄：
| 欄 | 入れる所 | 前に読んだ時の値 |
|---|---|---|
| `gfx.camera` | initRenderer（段 3） | 位置 0,0,0 の仮のカメラ（行列は単位行列のまま、更新しても何もしない） |
| `gfx.pixelRatio` | initRenderer | 1 |
| `gfx.canvas`・`gfx.scene`・`gfx.renderer`・`gfx.U`・`gfx.composer`・`gfx.bloom`・`gfx.finalPass`・`gfx.dynGeo` など | initRenderer | null か undefined |
| `gfx.cellTex` | initRenderer | needsUpdate だけの仮の物 |
| `gfx.staticMat`・`gfx.occMat`・`gfx.dynMat`・`gfx.ptMat` | init（段 15） | null か undefined |
| `gfx.waterTex`・`gfx.waterLTex` | init が呼ぶ `src/lib/render.ts` の makeWater | null か undefined |
| `ui.mapC`・`ui.mctx`・`ui.introEl`・`ui.arrowCv`・`ui.arrowCtx`・`ui.hotbarEl`・`ui.crossEl`・`ui.lookEl` | boot（段 5・10・13） | null |

正確な順番と欄は `src/lib/boot.ts` の `boot` と `src/lib/render.ts` の `initRenderer`。順番を変えたら、この節も直す。

## 保存データ（localStorage）
探索をまたいで残る物。鍵の名前を変えると、遊んでいる人の記録が消える。
遊びの記録（`al_meta`・`al_book`・`al_beasts`・`al_runes`・`al_seen`・`al_run`）は、文字を化かして書く（`src/lib/save.ts` の `encode`。頭の印 `REC_PRE` が違う物と読めない物は、無かった事にする）。
アプリ版では、この全部を1つのファイルに写す（`app/savefile.mjs`。鍵の名前は `al_` と小文字だけにする。ほかの名前は写さない）。
設定（下の表の `al_look` から後ろ）は、そのままの文字。化かした記録の中身は、開発用モードのコンソールで `dbg.saves()` を呼ぶと見られる。
テストで記録を作る・読む時は、`encode`・`decode` を通す（単体テストは tests/unit/ui-cases.mjs の `sealed`・`plain`）。
| 鍵 | 中身 |
|---|---|
| `al_meta` | 伝承・解放・墓・試練・済んだ始めの案内（src/lib/guide.ts の一言ごと） |
| `al_book` | 魔導書（記した反応） |
| `al_beasts` | 忘れられた獣 |
| `al_runes` | 見たルーン |
| `al_seen` | 見た生き物 |
| `al_run` | 探索の途中（`src/lib/runsave.ts`。毎フレームの終わりに、中身が変わっていれば書く。形の版 `RUN_VER` が違えば捨てる） |
| `al_pid` | 遊ぶ人ごとの名無しの番号（そのままの文字。送るのは、オンラインをつないだ時だけ。自分の記録を消すと、番号も作り直す） |
| `al_online` | オンラインをつなぐか（無ければ、まだ選んでいない。`src/lib/online.ts`） |
| `al_out` | 送れていない残り火・書き置き・印（次につながった時に送る。`src/lib/online.ts`） |
| `al_look` | 指で遊ぶ時の見回す速さの段 |
| `al_mouse` | マウスの見回す速さの段 |
| `al_flip` | 上下の見回しを逆にするか（指・マウス・パッドのどれでも） |
| `al_padlook`・`al_padcurve`・`al_paddead`・`al_padassist`・`al_padrumble` | パッドの見回す速さ・スティックの効き方・遊び・狙いの手助け・振動の段 |
| `al_text` | 文字の大きさの段 |
| `al_calm` | 揺れと光の段（無ければ、端末の「動きを減らす」の設定に合わせる。`src/lib/calm.ts`） |
| `al_lang` | 選んだ言葉（無ければ端末の言葉） |
| `al_snd` | 音量の段 |
| `al_bgm` | 音楽の音量の段 |
| `al_dev` | 開発用モード（オンだと全部解放済みに見えるので、解放を確かめる時は `0` にする） |

読み書きは `src/lib/save.ts`（探索の途中は `src/lib/runsave.ts`）。
