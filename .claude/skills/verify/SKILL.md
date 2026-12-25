---
name: verify
description: このゲーム（ASCII LUMINESCENCE）を組み立てて、遊ぶ人と同じ入力（キー・マウス・指・ゲームパッド）で実際に動かし、写真・連続写真・画面の文字で確かめる手順。変更が本当に動くか確かめる時、画面写真を撮る時、コミットの前に使う。
---

# 実際に動かして確かめる

`pnpm verify`（テスト）とは別の確かめ。テストが通っても、遊んで困る所は残るので、**変えた所を、遊ぶ人と同じ入力で通して、写真を元の大きさで見る**。
文書とテストだけの変更では要らない。ここには、まっさらな状態から実行して動いた手順だけを書く（動かなくなったら、その場で直す）。

## 用意
依存はセッションの始めの hook が入れる。入っていなければ：
```bash
pnpm install --frozen-lockfile
```
Chromium は Playwright の物が入っている（`playwright install` はしない）。

## Web 版
`tools/drive.mjs` が、公開用の版（dist/）を組み立て、配信し、手順どおりに動かす。手順の書き方の全部は、そのファイルの頭。写真は tests/out/drive/。

歩く・見回す・攻撃する・装備の画面・メニュー（仮想の時計。同じ手順なら同じ絵になる）：
```bash
node tools/drive.mjs --query 'seed=202&depth=1&god=1' --do 'wait:2; click:#gl; mouse:300,0; hold:KeyW 1; down:left; seq:swing 6 0.05; up:left; key:Tab; text:#pack; shot:pack; key:Escape; key:Escape; shot:menu'
```
タイトルから始め、メニューで抜け、開き直して［続きから］が出るか（本物の時計。保存を書く）：
```bash
node tools/drive.mjs --real --size 960x600 --do 'wait:3; shot:title; click:#enter; wait:4; hold:KeyW 3; shot:play; key:Escape; wait:1; click:#menu button.row[data-k="title"]; wait:2; reload; wait:3; text:#intropanel; eval:Object.keys(localStorage).join()'
```
英語の端末としては `--lang en-US`。2回目からは `--keep` で組み立てを飛ばせる（src/ を変えたら付けない）。

気をつける事：
- CPU で描くので、1280x800 で1フレームに1秒ほどかかる。動きを見る時は、仮想の時計で `seq:` を使う（間の秒はゲームの秒なので、遅さの影響を受けない）。
- `--query` を付けると、テスト用モードで開発用モードもオンになる。解放や保存を確かめる時は `--real` で、`--query` を付けない。
- 1つの手順が30秒待っても終わらない時は止まり、その時の画面を stopped.png に残す。

## オンラインの API とデータベース
手元の本物の実行環境（workerd）と仮の D1 で動かす（外にはつながらず、本番には触らない）。裏で立ち上げ、`API とゲーム：` が出たら叩く：
```bash
node tools/api.mjs --port 8787 --dir .build/api
```
```bash
W=$(( ($(date +%s) / 86400 - 4) / 7 )); curl -s -X POST -d "{\"pid\":\"verify-player-0001\",\"week\":$W,\"place\":\"d1\",\"h\":1,\"cell\":99,\"by\":\"k\",\"gift\":\"fire\",\"lv\":2}" localhost:8787/api/v1/ember; curl -s -X POST -d "{\"pid\":\"verify-player-0002\",\"week\":$W}" localhost:8787/api/v1/world
```
ゲームをつないで遊ぶ時は、`--url` に API の出した住所を渡す（テスト用モード。初めから「つなぐ」にしておくのが `--init`）：
```bash
node tools/drive.mjs --url http://127.0.0.1:8787/ --init "localStorage.al_online='1'" --do 'wait:2; click:#worldB; wait:1; shot:world; click:#worldGo; wait:3; eval:__test.echoes(); shot:in'
```
- 二人目は、もう一度同じ物を走らせる（毎回まっさらなブラウザなので、別の番号になる）。残り火は、`eval:dbg.god(false)`・`eval:dbg.hurt(999)`・`wait:3` で残せる。
- API は世界を5分覚える。直前に送った物を見る時は、API を止めて、同じ `--dir` で立ち上げ直す。
- API を動かしたまま dist/ を組み立て直すと、答えなくなることがある。止めてから組み立てる。

データベースの無い、公開したままの姿は `--off`（どの道も 503 `{"error":"off"}`、ゲームのページは 200）。dist/ が無ければ先に `pnpm build`。

## 場面への行き方
`--query` に書く（全部は src/lib/debug.ts の `dbgUrl`）。中に入った後は `eval:` で `dbg.…`（`dbg.help()` で一覧）と `__test.…`（src/lib/testapi.ts）が使える。
| 場面 | 書き方 |
|---|---|
| 深さ・支道・異界 | `depth=4`・`branch=crypt:2`・`realm=ice` |
| 武器を持つ | `hands=L:dash,R:orb` |
| 祭壇・階段・主のそば | `eval:dbg.to("altar")`・`dbg.to("stairs")`・`dbg.to("lord")` |
| 王の影 | `depth=13&god=1` で始めて `eval:dbg.give("legends")`、`wait:4` |
| レベルアップの画面 | `eval:dbg.exp(500)`、`wait:1` |
| 死んだ時の結果 | `eval:dbg.hurt(9999)`、`wait:3` |
| 生き物1体だけ | `eval:__test.clearAll()` の後、`__test.summon(鍵, マス)` |
| 生き物の形・場面・主の写真 | `pnpm shots`・`pnpm scene`・`pnpm lords`（docs/TESTING.md の「用事から引く道具」） |

## ゲームパッド
まねのパッド（tools/pad.mjs）を、`pad:A`・`paddown:RT`・`stick:L 0,-1 1` のように押す。本物のパッドの手触りと振動は、ここでは確かめられない。

## アプリ版（Electron）
画面が無いので `xvfb-run` を付ける。起動・保存・力ずくで落とした後・全画面・終了まで、まとめて動かす（写真は tests/out/app-*.png）：
```bash
xvfb-run -a -s "-screen 0 1280x800x24" node tests/app.mjs
```
配る形（Linux）は、出してから `--packed` で動かす。Windows 用は、ここでは組み立てまで（起動は CI の Windows）：
```bash
node tools/app.mjs --pack linux,win && xvfb-run -a -s "-screen 0 1280x800x24" node tests/app.mjs --packed
```
Playwright のキーは、本体の側（F11 など）には届かない。`webContents.sendInputEvent` で送る。保存の置き場は `AL_DATA` で変えられる。

## 速さ
この環境は CPU で描くので、秒数そのものは本物の端末と違う。同じ場面で、変える前と後を比べる（ほかのテストを同時に走らせない）：
```bash
node tools/bench.mjs --out before
```
```bash
node tools/bench.mjs --vs before
```
どの関数・どの行に時間がかかっているかは `--prof final2`（場面の名前は、道具の頭）。1〜2割の差は、2回測って同じ向きかを見る。
