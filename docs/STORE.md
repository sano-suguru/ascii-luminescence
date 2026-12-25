# Steam のストアの素材

ストアに貼る文・タグ・申告の下書きと、絵の置き場所。Steam への登録と送信は、持ち主がやる（一番下の一覧）。
アプリを組み立てて上げる手順は `docs/STEAM_APP.md`、オンラインを始める手順は `docs/ONLINE.md`。

## 絵と動画
作り直す時は、台本（写真と下地は `tools/pv/shots.mjs`、予告編は `tools/pv/scenes.mjs`）を直して、次を走らせる。
見た目を変えただけで全部を作り直さない（git に入る絵が、変わるたびに積もる）。
```bash
node tools/store.mjs
```
```bash
node tools/pv.mjs --full
```
```bash
node tools/pv.mjs --full --lang en
```
予告編は git に入れない（tests/out/pv/ に出る）。音は、ゲームの音の部品をそのまま使い、絵に合わせてある（tools/pv/sound.mjs の頭）。

### 題名の絵（`store/art/`）
| ファイル | 載せる所 | 大きさ | 要るか |
|---|---|---|---|
| `header_capsule.png` | Header Capsule | 920×430 | 要る |
| `small_capsule.png` | Small Capsule | 462×174 | 要る |
| `main_capsule.png` | Main Capsule | 1232×706 | 要る |
| `vertical_capsule.png` | Vertical Capsule | 748×896 | 要る |
| `library_capsule.png` | Library Capsule | 600×900 | 要る |
| `library_header.png` | Library Header | 920×430 | 要る |
| `library_hero.png` | Library Hero（題名を載せない） | 3840×1240 | 要る |
| `library_logo.png` | Library Logo（背景が透ける） | 幅 1280 | 要る |
| `page_background.jpg` | Page Background | 1438×810 | 無くてもよい |
| `shortcut_icon.png` | Shortcut Icon | 256×256 | 要る |
| `app_icon.jpg` | App Icon | 184×184 | 要る |

- 大きさと「題名のほかの文を載せない」決まりは、Steamworks の Store Graphical Assets と Library Assets による（2026年12月に見た）。
  Main と Vertical の大きさ・写真の数の下限は、ページの要約でしか読めていないので、上げる時に画面の表示と照らし合わせる。
- 書き出した大きさは、単体テスト（tests/unit/store-art.test.mjs）が、この表と照らし合わせる。

### 写真（`store/screenshots/ja/`・`en/`。1920×1080。番号の順に並べる）
| 番号 | 何を見せるか |
|---|---|
| 01 | 溶岩の海の竜。文字で出来た大きな敵と、手元の両手剣 |
| 02 | 火が床と敵に燃え広がる戦い |
| 03 | 蛇の穴の主（ナーガの女王） |
| 04 | 両手剣の広い斬撃 |
| 05 | 墓所の主（不死の王） |
| 06 | 装備の画面（ルーンと武器の組み合わせ） |
| 07 | 蜘蛛の巣の主（蜘蛛の女王） |
| 08 | レベルアップの選択 |
| 09 | 水没神殿の主（深みの主） |
| 10 | 地下の町 |

どれも遊ぶ画面そのまま（初めての人への案内だけ消してある）で、王の影とその後は写していない。流血や性の表現は写っていないので、全部を「全年齢向け」の印にできる。

### 予告編
日英の2本。45秒ほど。初めの約10秒は、音が無くても分かる戦い（火・連弩・雷・両手剣）、次に場所、装備の組み替え、主、題名。結末は見せない。
カプセルの代わりに出る1枚は、写真の 01 か 02 を使う（動画の中の1枚を求められた時は、「竜」の場面）。

## 短い説明（Short Description。飾りの無い文だけ）
**日本語**
> 壁も敵も武器も、すべてが光る文字でできた、1人称視点のローグライト。暗闇に身を隠し、火を放ち、ルーンを組み替えて武器を作り変える。入るたびに変わる迷宮を降り、3つの秘宝を集めて、最深部を目指そう。

**English**
> A first-person roguelite where walls, monsters and weapons are all made of glowing text. Hide in the dark, set the floor on fire, and slot runes to remake your weapons. Descend a dungeon that changes every run, claim three relics, and reach the bottom.

## 長い説明（About This Game）
Steam の書式（`[h2]`・`[list]`）で、そのまま貼れる形。

**日本語**
```
[h2]暗闇に光る、文字の迷宮[/h2]
壁は # で、水は ~ で、竜は何百もの文字でできている。ASCII LUMINESCENCE は、昔ながらの文字だけのローグライクの世界を、1人称視点で歩いて戦うアクションローグライトです。

[h2]溜めて、放つ[/h2]
左右の手に、それぞれ武器を持てます。押して詠唱し、満ちたら離して放つ。敵の「!」を見たら、転がってかわす。受けた傷の一部は、すぐに打ち返せば取り戻せます。

[h2]ルーンで、武器を作り変える[/h2]
[list]
[*]10種類の武器。小剣、両手剣、連弩、矢の雨を降らせる長弓、星を落とす杖など
[*]火、氷、雷と、解放していく毒のルーン。2つを合わせれば、蒸気や爆炎などの反応が起きる
[*]組み上げた装備を保存して、戦いの最中に持ち替えられる（初めは2つ、解放で3つ）
[/list]

[h2]迷宮そのものを使う[/h2]
草は燃え、水は雷を通し、凍らせればその上を歩けます。暗がりに立てば見つかりにくく、眠っている敵への一撃は3倍の重さになります。正面から戦うだけが道ではありません。

[h2]入るたびに違う迷宮[/h2]
[list]
[*]洞窟、廃墟、溶岩の海、深淵と、降りるほど姿を変える階層
[*]主が待つ5つの支道と、氷の洞窟や火山などの異界
[*]約40種類の敵。それぞれに癖があり、弱みがある
[*]1回の探索は1時間前後。途中でやめても、その階の入口から続けられる
[/list]
倒れても、集めた「伝承」で新しい武器や恩恵を解放して、次の探索へ。

[h2]同じ世界を、ひとりずつ[/h2]
毎週、全員が同じ形の迷宮に挑めます。オンラインにつなぐと、同じ迷宮で倒れた人の残り火、短い書き置き、最期の動きの幻が見えます。いっしょに遊ぶことも、待ち合わせも要りません。つながなくても、全部を遊べます。

[h2]遊びやすさ[/h2]
[list]
[*]マウスとキーボードでも、ゲームパッドだけでも、最初から最後まで遊べる
[*]文字の大きさ、見回す速さ、振動、画面の揺れと光の強さを変えられる
[*]日本語と英語に対応
[/list]
```

**English**
```
[h2]A dungeon of text, glowing in the dark[/h2]
Walls are made of #. Water is made of ~. A dragon is made of hundreds of letters. ASCII LUMINESCENCE takes the world of classic text roguelikes and lets you walk into it, in a first-person action roguelite.

[h2]Charge. Release. Dodge.[/h2]
Hold a weapon in each hand. Press to charge, and let go when it is ready. When a "!" appears, roll out of the way. Strike back quickly and you win back part of the health you just lost.

[h2]Remake your weapons with runes[/h2]
[list]
[*]10 weapons, from short swords and claymores to a repeater, a bow that rains arrows, and a wand that drops stars
[*]Fire, ice and shock runes, with poison to unlock. Combine two for reactions such as steam and explosions
[*]Save your builds and switch between them in the middle of a fight (two at first, a third to unlock)
[/list]

[h2]Use the dungeon itself[/h2]
Grass burns. Water carries lightning, and you can walk on it once it freezes. Stay in the dark to go unseen, and strike sleeping enemies for triple damage. You do not have to fight fair.

[h2]A new dungeon every run[/h2]
[list]
[*]Caves, ruins, a sea of lava, an abyss: the place changes as you go deeper
[*]Five side paths, each with its own lord, and otherworlds such as an ice cave and a volcano
[*]About 40 kinds of enemies, each with its own habits and weak points
[*]A run takes about an hour. Quit at any time and resume from the entrance of the floor you were on
[/list]
When you fall, spend the lore you gathered to unlock new weapons and boons for the next run.

[h2]The same world, one at a time[/h2]
Every week, everyone can take on a dungeon of the same shape. Go online to see the embers of those who fell there, their short notes, and echoes of their last moments. There is no matchmaking and nobody to wait for. The whole game is playable offline.

[h2]Play it your way[/h2]
[list]
[*]Play from start to finish with mouse and keyboard, or with only a gamepad
[*]Adjust text size, look speed, vibration, screen shake and flashes
[*]English and Japanese
[/list]
```

## タグ（優先順。Steam は前から20個までを使う）
| 順 | タグ | 理由 |
|---|---|---|
| 1 | Action Roguelike | 一番近い棚。遊ぶ人がこの名前で探す |
| 2 | Roguelite | 倒れても解放が残る |
| 3 | First-Person | 同じ棚の多くは見下ろし。違いがすぐ伝わる |
| 4 | Dungeon Crawler | 迷宮を1階ずつ降りる |
| 5 | Stylized | 文字だけで描く見た目が、一番の特徴 |
| 6 | Atmospheric | 暗闇と光が、遊びにも雰囲気にも効いている |
| 7 | Procedural Generation | 入るたびに迷宮が変わる |
| 8 | Dark Fantasy | 不死の王・竜・深淵 |
| 9 | Magic | 詠唱して放つ、火・氷・雷・毒 |
| 10 | Action RPG | レベルと装備で育てる |
| 11 | Perma Death | 倒れたら、その探索は終わる |
| 12 | Roguelike | 文字の迷宮の見た目に引かれる人が、この棚にいる |
| 13 | Loot | ルーンと武器を拾って組む |
| 14 | Stealth | 暗がりに隠れて、眠っている敵を3倍の重さで打てる |
| 15 | Exploration | 支道・異界・宝物庫を探す |
| 16 | Replay Value | 解放・試練・週ごとの迷宮 |
| 17 | Difficult | 初めは倒れる作り |
| 18 | Singleplayer | ひとりで遊ぶ |
| 19 | 3D | 文字のゲームでも、平らな画面ではないと伝える |
| 20 | Indie | 広い棚。弱いので最後 |

- 「Text-Based」は付けない（文を読んで進むゲームの棚で、期待を外す）。「Co-op」「Multiplayer」も付けない（いっしょには遊べない）。
- Steamworks の「機能」の欄：Single-player・Full controller support・Steam Cloud。オンラインは、ほかの人の跡が見えるだけなので、Multi-player は選ばない。

## 申告の下書き
### 生成 AI の利用（AI Content Disclosure）
Steam が聞くのは、遊ぶ人の目や耳に触れる物に、AI の助けで作った物があるか（Pre-Generated）と、遊んでいる間に AI が作るか（Live-Generated）。
このゲームは、文・翻訳・形・音を鳴らす式・題名の絵を、Claude Code（Anthropic の AI）と作っているので、**Pre-Generated は「はい」、Live-Generated は「いいえ」**。
公開される文の案（事実と違う所があれば、出す前に持ち主が直す）：

> **日本語** 開発に Claude Code（Anthropic の AI）を使っています。プログラムのほか、ゲーム内の文章と英訳、文字で組んだ敵や迷宮の形、効果音と音楽を合成する式、題名の絵、ストアの文も、開発者の指示のもとで AI の助けを借りて作り、確かめています。画像・音声・音楽を生成する AI で作った素材は使っていません。遊んでいる間に AI が何かを作ることはありません。

> **English** This game was developed with Claude Code, an AI tool by Anthropic. Under the developer's direction, it helped write the program, the in-game text and its English translation, the shapes of monsters and places built from characters, the synthesis code for the sound effects and music, the title art, and this store page. No assets come from image, voice or music generators. Nothing is generated by AI while you play.

### 内容の質問（Mature Content Survey）
| 問われること | 答えの案 | 根拠 |
|---|---|---|
| 暴力 | ある（ファンタジー。軽い） | 剣・魔法・火で怪物を倒す。倒れた敵は文字に崩れ、傷や流血の絵は無い。床の飾りに「血だまり」（赤い `~`）と、「血と骨と炭が散らばる、陰惨な部屋」という文がある |
| 恐怖 | 軽くある | 暗い迷宮、怪物、不死の王 |
| 性の表現・裸 | 無い | |
| 薬物・酒・賭け | 無い | |
| 強い言葉 | 無い | |
| 遊ぶ人どうしのやりとり | 限られてある（つないだ時だけ） | 書き置きは、決まった文と言葉から選ぶだけで、自由な文は書けない。話す・名前を見せる仕組みは無い |
| 個人の情報 | 集めない | 残す物は `docs/ONLINE.md` の「残す物と、残さない物」 |
| ゲームの中での買い物・広告 | 無い | |

光の点滅：爆発や雷で画面が明るくなる。設定の「揺れと光」で弱められる。発作への注意の一文を、説明の終わりに足すことを勧める。
> 日本語：光や点滅の表現があります。 / English: This game contains bright and flashing lights.

### 動作環境（案。実機で確かめるまでの仮の値）
| | 最低 | 推奨 |
|---|---|---|
| OS | Windows 10 64bit / Ubuntu 22.04 相当（SteamOS 3） | Windows 11 / SteamOS 3 |
| CPU | 2コア 2 GHz | 4コア 3 GHz |
| メモリ | 4 GB | 8 GB |
| GPU | WebGL 2 が動く内蔵 GPU | 2016年以降の独立 GPU か、同じ程度の内蔵 GPU |
| 空き | 500 MB | 500 MB |

画面の描き方は、遅い時に自動で軽くなる（src/lib/quality.ts）。ここでは GPU の無い機械でしか測れていないので、最低の値は、低い性能の実機で遊んでから決める。

## 持ち主がやる手続き（上から順に）
1. Steamworks に登録する（契約・税・銀行・本人確認）。
2. Steam Direct の料金（1つのゲームに 100 ドル）を払い、App ID を受け取る。待つ日数があるかは、その時の画面で確かめる。
3. `app/store.json` に、App ID とデポの番号を入れる。オンラインを始めるなら `docs/ONLINE.md` の手順でデータベースを作り、`api` に公開先の URL を入れる。
4. ストアのページを埋める：この文書の説明・タグ・絵・写真・予告編（日英）。値段と発売日は持ち主が決める。
5. 申告（生成 AI・内容の質問）に答える。上の下書きが、事実と合っているかを確かめてから。
6. ストアのページを審査に出す。公開したい日の7営業日より前に。
7. 「近日登場」で公開する。**発売の2週間以上前**が決まり。
8. `docs/STEAM_APP.md` の手順で、アプリを組み立てて上げる。起動の設定と Auto-Cloud も入れる。
9. 自分の機械（Windows）と Steam Deck で、Steam から入れて遊ぶ（起動・音・パッドの手触り・オーバーレイ・クラウドの同期・速さ）。
10. ビルドを審査に出す（ストアのページの審査の後でないと出せない）。
11. Deck の互換の確認（Deck Verified）を頼む。
12. 発売のボタンを押す。

日数は、Steamworks の Coming Soon・Release Process・Review Process のページによる（2026年12月に見た）。
