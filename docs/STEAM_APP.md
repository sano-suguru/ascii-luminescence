# Steam 用のアプリ（Electron）

遊びの中身は Web 版と同じ物（`vite build --mode app`）を、app/ の小さな殻で1つの窓に出す。殻の仕組みは app/main.mjs・preload.cjs・savefile.mjs の頭、組み立ては tools/app.mjs の頭。
ゲームから殻へは `src/lib/shell.ts` だけを通す（Web 版では何も出ない）。

## 番号を入れる所
全部 `app/store.json`。0 と空のままでも組み立てられ、遊べる。
| 欄 | 中身 |
|---|---|
| `version` | アプリの版 |
| `steamAppId`・`steamDepots` | Steamworks で決まった番号（SteamPipe の台本を書く時に使う） |
| `api` | オンラインの API のある所（Web 版の公開先の URL。最後に / は付けない）。空なら、アプリにオンラインの行が出ない |

## 保存
| | 場所 | Steam Cloud |
|---|---|---|
| 遊びの記録と設定 | データの置き場の `save/save.json`（控えは `save.json.bak`） | 同期する |
| 窓の大きさ・全画面 | データの置き場の `window.json` | しない（機械ごとに違うため） |

データの置き場は、Windows が `%APPDATA%\ASCII LUMINESCENCE`、Linux が `~/.config/ASCII LUMINESCENCE`。

Steam Cloud は、プログラムを変えずに、Steamworks の Auto-Cloud に次を書く。
| Root | Subdirectory | Pattern | OS |
|---|---|---|---|
| `WinAppDataRoaming` | `ASCII LUMINESCENCE/save` | `save.json` | Windows |
| `LinuxXdgConfigHome` | `ASCII LUMINESCENCE/save` | `save.json` | Linux |

- Windows と Linux の間でも同期するには、Root Override で2つを同じ物と数える。
- 控えは同期しない（片方だけ古い物が混ざるのを避けるため）。
- 途中で落ちた時に失うのは、最後の 0.5 秒まで。2台で同時に遊んだ時は、Steam がどちらを残すかを聞く。

## 組み立てて上げる（持ち主がやる）
1. 出す：
   ```bash
   node tools/app.mjs --pack linux,win
   ```
2. SteamPipe の台本を書く（App ID とデポの番号が要る）：
   ```bash
   node tools/app.mjs --steam
   ```
3. steamcmd でログインして上げる：
   ```bash
   steamcmd +login <アカウント> +run_app_build "$PWD/.build/steam/app_build.vdf" +quit
   ```
4. Steamworks の起動の設定：Windows は `ascii-luminescence.exe`、Linux は `launch.sh`。

- Linux の実行の印（パーミッション）が要るので、Linux か macOS から上げる。
- Windows 版は署名していない。Steam から入れる分には警告は出ないが、直接配ると SmartScreen の警告が出る。

## 確かめている事と、いない事
`xvfb-run -a node tests/app.mjs` が、本物の Electron で、起動・保存・力ずくで落とした後の続き・読み直しと描く所が落ちた後の続き・壊れた保存・一時停止・全画面・終了と、外へつながない事を確かめる（`--packed` で、配る形の物）。
CI は、これを Linux と Windows の両方で走らせる（どちらも CPU で描く、小さい窓）。
Steam Deck の速さと Steam のオーバーレイ、Steam Cloud の同期、GPU ごとの違い、`launch.sh` は、自動では確かめていない。
