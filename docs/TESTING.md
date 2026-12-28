# 変更をどう確かめるか

実行の目安は [開発の進め方](../AGENTS.md#完了の判断)、実際の入力を再現する例は [操作による確認](../.claude/skills/verify/SKILL.md) にある。

## テスト用モード

- `?test=1` では実時間で待たず、描画が必要なら `__test.frames`、状態だけ進めるなら `__test.advance` を使う。CSS の動きと音楽の事前生成は仮想時計の外で進む。画面比較では CSS を止め、曲の開始時刻には依存しない。
- `seed` だけではタイトルの背後の階は作り直されない。特定の迷宮で始める時は `depth` も指定する。階に入った直後は暗いので、通常の明るさで写すなら `advance(2)` を挟む。溜めやヒットストップ中はゲーム内の時間が遅くなる。
- フォントは必要な文字が出るまで読み込まれない。幅を測る時は対象を表示してから `document.fonts.ready` を待つ。CPU 描画での撮影には `timeout: 90000` を見込む。
- 途中保存を含むテストには `save=1` が必要。解放条件を調べる時は開発用モードもテスト用モードも切り、端末に `al_dev` が残っていないか確認する。

タイトルの操作と音のテストは、背景の描画負荷がロゴの動作確認に影響しないよう WebGL の描画を省く。背景を含めた比較には `node tests/visual.mjs --only title`、公開版の撮影には `node tests/title.mjs --prod` を使う。

### 入口と道中の見え方を比べる

- `pnpm scene entry --scene all --seed 202` で `__test.places()` の全地点を写す。手元・表示・生き物を残し、無敵やカメラの移動は使わない。階を直接開くので、持ち物や直前の戦いを含めた確認には実際の操作を使う。
- `pnpm scene entry --scene depth=3,inter=town,branch=snake:2,realm=ice --seed 6 --walk 1 --low --rev origin/main` は、各入口で2秒待ってから1秒前進し、画素比0.75・にじみなしで比べる。`tests/out/scene/entry/sheet.png` は左が前、右が今。`summary.json` に位置・向き・体力と起動・撮影にかかった時間を残す。生成を変えた場合は同じシードでも位置や視界が違いうる。
- `pnpm scene river,light --scene depth=3 --views eye --hands --hud --mobs --rev origin/main` は、今の版で川・灯りがよく見える角度を探し、前の版でも同じ場所から写す。入口とは違い無敵で視点を固定する。詳しい指定は [scene](../tools/scene.mjs) を参照。

### 撮る場所を探す

- `pnpm scene find --scene depth=3 --site refuge:grove --seed 6 --span 20` は、6から25までを Node で生成し、片岸の森がある階の撮影コマンドを出す。候補とマス番号は `tests/out/scene/find.json`。対象は `landmark`・`gallery`・`court`・`refuge`・`path`・`circle`。例は `court:loom`、`path:chain`、`landmark:2`。見通しと立てる位置は撮影時に確認する。
- `pnpm scene find --scene depth=3 --site landmark:lotus --seed 202 --span 6` のように、本道の入口で最初に見える景色も名前で選べる。石の迷宮では `brazier`・`keel`・`lamps`、大洞窟では `canopy`・`vines`・`lotus`、古代の廃墟では `wheel`・`orbit`・`sundial`、溶岩の海では `anchor`・`flume`・`bell`。
- 支道の1階と2階は `--site landmark:形` で入口の形を指定できる。墓所は `pipes` と `scales-of-ash`、獣の巣は `ribs` と `antlers`、蜘蛛の巣は `spokes` と `cocoons`、蛇の穴は `coils` と `fangs`、水没神殿は `chimes` と `manta`。入口からの見え方は `pnpm scene entry --scene branch=crypt:1,branch=crypt:2 --seed 202` で確認する。
- `pnpm scene find --scene branch=sunken:2 --site court --seed 641 --span 12` は探索ごとの支道の入口を調べ、`--from-depth` も付けて出す。支道・異界で入口の深さが分かる場合は `entry`・`find` で直接指定できる。`find` は異界も本道に実際に門が開く深さをすべて調べる。門がなければ候補から外す。指定なしの `entry` と、深さを指定した場合は、門の有無にかかわらず再現用の階を使う。
- `pnpm scene entry --scene branch=sunken:2 --from-depth 6 --seed 25459 --site foe:lord` のように、敵と灯籠も撮影時には名前で選べる。名前の一致した最初の1件を使う。指定がなければ従来通り1件目。

### 同じ足場と入力で撮る

1. `pnpm scene entry --scene depth=1 --seed 202 --site lamp --steps W:18,W:18,Right:30,R:24,-:6` で、灯籠の手前に立って歩き、振り向き、詠唱して放す。最初の1枚と区間の終わりだけ描く。例えば `--steps W:60,Right:10 --every 2` は2歩ごとと区間の終わりに撮る（合計120区間まで）。`entry/replay.html` で場所・歩数を選び、コマ送り・再生・白黒表示ができる。`--rev` で比較元も撮ると、場所や視点のずれがあるコマにはその旨を表示する。手元・敵・HUDを残す。直接移動は到達可能性の証明には使わない。
2. `--site` はその階に実在する `landmark`（見せ場）、`gallery`（手すりの向こうの景色）、`formation`（獣の巣の肋骨、蜘蛛の巣の橋、蛇の穴の蛇行する浅瀬、氷の洞窟の裂け目。例 `pnpm scene find --scene branch=nest:1 --seed 202 --site formation:spindle`）、`crater`（火山の火口。`pnpm scene find --scene realm=volcano --from-depth 4 --seed 6 --span 1 --site crater` で噴火前後の再生コマンド）、`flag`（大広間の風の旗。`flag:2`で二本目）、`shop`（地下の町の工房。`shop:book`・`shop:bridge`・`shop:wick`）、`court`（廃墟・砦・水没神殿の中庭）、`refuge`（岸や岩壁から入る寄り道）、`path`（抜け道）、`lamp`（灯籠）、`circle`（転移陣）、`foe`（敵）。`--site foe:2` は2体目。立てる場所の候補を床から選ぶ。狙いが違う場合や版をまたいで再現するときは `summary.json` の `rows[].at` の順に、足元の x,z と見る点の x,y,z を `--at 35,33,35,0.95,37` で指定する。
3. `--warm 0.5` は最初の撮影まで0.5秒（既定2秒）。`--equip blade,orb:fire` は左手に刃、右手に火の玉。入力は `W A S D Shift Space Left Right Up Down L R` と休止 `-`。L と R は左右のマウスボタン。同時押しは `W+Shift:9`。数は秒の30分の1単位で、隣の区間で同じ入力が続けば押したままになる。
4. `--rev origin/main` を加えて比べる。今の階から選んだ位置を両版で使う。前の版で立てなければ止まる。目の位置・向き・階がずれた写真は `sameView: false` と記録する。移動中のすべてのフレームを描く時と粒子の残り方が違う場合がある。階をまたぐ実際の進行は `pnpm play --trace` または通常操作で確かめる。

途中で止まった連写は、最初から `--resume` を付けた同じコマンドで再開できる。入力は毎回やり直し、組み立て・撮影環境・その歩までの入力・写真を照合して、同じコマの描画だけを省く。位置・視線・体力・敵などが違えば比較を中断する。`--rev` でゲームを修正するたびに撮り直す場合、変わらなかった版の写真は使い回せる。撮影そのものを検査するときは `--resume` を外す。

### 時間とメモリ

`pnpm bench --detail --only cave,crowd,final2 --frames 24 --out before` を変更前に、同じ条件で `--out after --vs before` を変更後に実行する。`--low` は画素比0.75・にじみなし。1280×800で描画の完了を1枚ごとに待ち、準備の1枚を除いた所要時間を残す。回収後のJSヒープと外部バッファはChromiumの値で、GPUメモリや機器全体の使用量を含まない。描画後に同地域を連続32シードで生成する。`tests/out/bench/` のJSONには各回の時間も残る。ソフトウェア描画の結果から実機のfpsは判断しない。

## 再現性

見た目や音を変えても、同じ入力なら迷宮・戦闘・選択肢が変わらないこと。通信の到着順にも依存させない。

- 演出と戦闘で乱数列を共有すると、使っていない値を一つ消すだけで戦闘結果が変わる。
- 弾道や報酬は入力やタイマーの発火順に依存させず、出来事ごとに決める。攻撃の時刻に効果音の乱数を使わない。
- 生き物ごとの乱数を分けても、湧く順番を変えれば途中から現れる個体の姿が変わりうる。図鑑の再現だけで探索中の見た目を判断しない。

## 指の操作や英語表示を絞って確かめる

- `pnpm test touch --jobs 2` は前半（タイトルとボタンの位置、遊び始め、複数の指、狭い画面の装備と祭壇）と後半（図鑑、縦向きとホーム画面、切り欠き、診断の記録）を分け、両方を走らせる。
- 直した場所だけを見たい時は、例えば `node tests/touch.mjs --part 4/8` で狭い画面、`--part 5/8` で図鑑。順番は `tests/touch.mjs` の `CHECKS` を参照。`--part` を省くと順にすべて確認する。
- `pnpm test english --jobs 2` も同じく二組。`node tests/english.mjs --part 1/11` はタイトル、装備、設定、結果など。残る10組は1階ずつで、例えば `--part 2/11` は深度5、`--part 11/11` は氷の異界。`tests/english.mjs` の `LEVELS` 順で番号を振る。

## 差分の調べ方

迷宮を生成して使うテストでは、生成器の変更が別の機能の指紋にも波及する。単体テストで画面や音の一部だけを代用する場合は、本物の型に無理に合わせず `.mjs` を使っている。

1. `node tools/case-diff.mjs` で指紋の元データを比較し、演出とゲーム進行の差を切り分ける。迷宮生成を変えたら、同じ条件でブラウザの `__test.gen` と Node の結果も照合する。
2. 意図した差だけなら `node tools/case-diff.mjs --update` で更新する。競合時は main を基準に比較し直す。
3. `node tests/visual.mjs --only maze,cavern --sheet` は指定した場面を一回の組み立てで比較する。`*.compare.png` は左から基準・今回・差分を原寸で並べたもの。全件は `--only` を省く。
4. 画像は `tests/out/visual/` の差分と変更前後の原寸を確認する。意図した差だけなら `node tests/visual.mjs --only maze,cavern --update` のように対象を指定して基準画像を更新し、コードと分けてコミットする。Playwright 更新時も同様。

## 通しプレイの特定の歩を見る

写真を撮らない計測では、発見や明るさに関わる実や噴気孔を残して、備品の文字の組み立てを省く。`--draw` で絵作りの段も含めて同じ結果か確かめる。

長い計測が中断したら、同じ `--out` に `--resume` を付けて再実行する。例は `pnpm play --seed 641 --runs 40 --out route40 --resume`。組み立てたゲーム・ブラウザの版・操作の処理・周ごとの条件・必要な写真と経路が同じで、勝敗まで記録できた周だけを読み直す。周や並列数は増減できる。`--twice` と通常の実行は毎回遊び直す。

道に迷った区間を探す時は `pnpm play --skill expert --runs 1 --seed 659 --trace --out route`。端末に出た歩番号と、`tests/out/play/route/expert-659/trace.json` の `longest` を見る。`samples` は最初の歩、階が変わった時、30歩ごと、撮影する歩の、操作を決めた時の位置・向き・見えていた脅威・目標・押しているキーなど。

同じ条件で `--shots 30,60-90:5` を付けると、30歩目と60〜90歩目の5歩おきに、その入力を反映した画面を記録する。1周を同じシード・腕前・装備でやり直し、選んだ歩だけを撮る。移動の途中から撮っても直前30歩分の描画の処理を入れる。長く残る粒子などは連続描画と異なることがある。ほかの版で経路が変わった場合は同じ歩番号でも別の場面になるため、まず記録の場所と位置を比べる。

1歩はテスト時計の1回分で、装備を選ぶための考え時間を含む `seconds` からは逆算できない。撮影時は縦横比を保ったまま960×540に拡大する。

## 自動テストで判断できないこと

- 画像比較の対象は一部の場面に限られる。生き物の共通部品を変えたら `pnpm shots --all` で全種類を確認し、実際の階でも距離や照準による白飛びを調べる。
- CPU 描画・同梱フォント・疑似入力で通っても、端末の GPU、システムフォント、ポインタロック、初回操作での音の開始、振動の感触は実機で確認する。
- 操作感と難易度は [通しのプレイ](DESIGN.md#通しのプレイでの確認) で判断する。実機の自動試験は [性能の測定](OPERATIONS.md#実機の診断) に使う。
- 手元の D1 と通信異常のテストでは、本番の遅延や使用量は分からない。[公開先の確認](ONLINE.md) と [Steam からの起動確認](STEAM_APP.md) は別途行う。
