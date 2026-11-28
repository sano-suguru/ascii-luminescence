# テストと確かめる道具

## コマンドの一覧（Node 26・pnpm 12）
```
pnpm install --frozen-lockfile   # 依存を入れる（クラウドのセッションでは SessionStart hook が Node・pnpm ごと自動で行う）
pnpm check            # 構文 + lint（エラーだけ。型の情報も使う） + 型（tsc） + 整形の確かめ + 単体テスト（Vite の組み立ても試す） + 使う文字 + 組み立て（公開用と Artifact 版）。段は tools/check.mjs が同時に走らせる。40秒ほど（4コアのクラウドの環境では1分15秒ほど。単体テストの階の比べ合わせ level.test.mjs が長い。半分ほどは本物の buildWorld）。編集のたびにこれ
pnpm lint             # 警告も含めて lint を見る
pnpm fmt              # 整形する（Oxfmt。index.html 以外）
pnpm typecheck        # 型を確かめる（TypeScript 7 の tsc。src/lib/ と tests/unit/*.ts。1秒かからない）
pnpm test:unit        # 単体テスト（Vitest。tests/unit/）
pnpm where index-D0mETEmY.js:4321:12   # 組み立てた JS のその場所が、src/lib/ のどこか（行だけも可。--test でテスト版）
pnpm test             # スモーク・タイトル・自動で試す・サンドボックスの iframe・画面写真の比較・図鑑・世界とのやり取り・指で遊ぶ時・装備の画面・全部の階・同じ結果・枠（tests/run.mjs が同時に3つずつ走らせる。オフラインで動く。3分ほど。1つだけは node tests/smoke.mjs など）
pnpm test:visual      # 画面写真の比較だけ（1分ほど）。違えば tests/out/visual/ に違いの画像
pnpm shots [名前…]    # 図鑑の生き物を見やすい角度で写す（既定は竜・主たちの12枚（tools/shots.mjs の PICK）。--all で全部、--bare で図鑑の枠を隠す、--out で置き場所、
                      #   --views で生き物ごとに角度の一揃いの7枚（枠を隠し、真ん中の 540×540。形や色を直す時に。例：pnpm shots トロル --views）と、体のまわりを大きくして並べた1枚
                      #   -views.png。--compare <前に --views で写した置き場所> で、前と今を同じ枠で上下に並べた -compare.png）
node tools/case-diff.mjs [テストの名前…] [--rev 版]   # 指紋のテストの書き出しを、前の版の src/ と今の src/ で比べてまとめる（指紋を作り直す前に。2分ほど）
node tools/case-diff.mjs --update [テストの名前…]     # 比べ合わせで確かめた後、落ちた指紋の値を今の値に書き換える
node tools/feel.mjs [aim|walk]   # 手触りの試し打ち（見回す速さ・8方向とアナログのスティックを比べる。4分ほど。--look・--trials・--routes）
pnpm field <名前…>    # 生き物を本物の階で、向かってくるところを距離ごとに写す（--scenes 1:202,3:7 で階、--rev origin/main で前の版と並べる。--kill で倒して時間を追って写す。見た目を直す時の最後に。4分ほど）
pnpm lords [場所…]    # 主たちを本当にいる場所で、目の高さから写し、大きさと眩しさを数で出す（crypt・lair・sunken・nest・snake・final。--dist で距離（既定 8））
pnpm glare [名前…]    # 敵に攻撃を当てた時の眩しさを数で出す（既定はゴブリン・トロル・レイスを小剣と光弾で。--weapons・--scene 1:202・--hide hands,swing。40秒ほど）
pnpm zap [名前]       # 雷が水を伝わるところを、時間を追って写す（既定は蛇の穴の水場。--scene 4:202 で階を変える。--rev origin/main で前の版と並べる。見え方1つで2分ほど）
pnpm scene <見る物…>  # 迷宮の見た目を、物にふさがれずによく見える角度から写す（水・深い水・川・溶岩・沼・氷・茂み・灯り。--rev origin/main で前の版と並べる。見る物1つで1分ほど）
pnpm frost [名前]     # 凍るところ（凍えた敵・凍らせた水が解けるまで・踏み割った薄い氷）を、時間を追って写す（--cases floor,water,thin。--rev origin/main で前の版と並べる。全部で5分ほど）
pnpm ailment [名前]   # 状態異常（燃える・毒・凍える・痺れる）の見え方を、性質と距離ごとに時間を追って写して並べる（--elems fire,poison・--dist 4,9。--rev origin/main で前の版と並べる。1分ほど）
node tools/transitions.mjs [--rate 1,4]   # 場面が切り替わる時の確かめ（Artifact 版を本物の時計で通し、診断の記録を表にする。1つの速さで3分ほど）
node tools/diag-report.mjs <フォルダ>     # 診断の記録（ArtifactData の道具で保存した JSON）を表にする（--compare 前.json 今.json で、自動で試した段を並べる）
node tools/auto-run.mjs [--cond lowpower]  # 自動で試す台本を、スマホの遅さを真似て流す（条件ごとに5分ほど）
node tests/visual.mjs --update [--only 場面]   # 基準の画像を作り直す（見た目を意図して変えた時だけ）
node tests/levels.mjs --seed 202               # 1つのシードだけ（--seeds 100 で数を変える）
node tests/smoke.mjs --prod                    # 公開用の版（dist/）で起動（JetBrains Mono の所の日本語はシステムのフォント）。タイトルの画面は node tests/title.mjs --prod
pnpm verify           # check + test
pnpm dev              # Vite の開発用サーバー（http://localhost:5173/。src/ を変えると読み直す）
pnpm build            # 公開用を dist/ に組み立てる（pnpm build:test でテスト用を .build/test/ に）
pnpm build:artifact   # claude.ai の Artifact 用を .build/artifact/index.html に組み立てる（HTML 1つ。公開は下の「Artifact に公開する」）
pnpm serve            # dist/ を組み立てて http://127.0.0.1:8000/ で配信
pnpm run deploy       # 手元から Cloudflare に公開（ふだんは Workers Builds が git から公開する）。pnpm deploy は pnpm 組み込みの別のコマンドなので使わない
```

## ブラウザのテストの決まり
- ヘッドレスのChromiumは、`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist` で動く。
  とても遅い（960x540で1秒に1フレームくらい）。**テストはテスト用モードで書き、実時間では待たない**。
  例外は tests/title.mjs だけ。1つ目の「テスト用モードでない時に、タイトルの画面が出るか」は、ゲームを止めて進められないので、背景の迷宮を描いたフレームが2つ進むのを待つ。
  2つ目・3つ目（開発用モードのまま読み直した時・保存が使えない時のタイトル）も、`?test=1` を付けずにページを開く（テスト用モードは開発用モードを必ずオンにするので、
  その場面を作れない）。待つのはタイトルが出るまでだけで、時間がたつのは待たない。
  4つ目（音の部品）だけは、本物の音の部品と時計が要るので（テスト用モードの音の部品はいつも動いている扱い）、診断の記録が始まるまでの 1.5 秒と、
  ［迷宮に入る］を押してから音の部品が動いたと記録されるまで（できごとを 0.25 秒ごとに見るので、0.3 秒ごとに最大 6 秒）を、実時間で待つ。
  画面写真には `timeout: 90000` を付ける。
- three.js（r147）は、npm の `three` を組み立てに入れる（`src/lib/three.ts` で、画面の後処理の4つの部品（EffectComposer・RenderPass・ShaderPass・光のにじみの UnrealBloomPass）と一緒に `T` にする）。CDN からは読まない。
- フォントも、npm の @fontsource を組み立てに入れる（`src/main.js` で読む。Google Fonts は読まない）。テスト版（`vite build --mode test`。テストが自分で組み立てる）も同じ。
  テストのブラウザには、システムのフォントを見せない（`tests/fonts.conf`、指定したフォントに無い文字の代わり（fallback）は、npm パッケージの DejaVu だけ）。
  JetBrains Mono を指定した所の日本語は、テスト版のほか（公開用の版・開発用サーバー）ではシステムの日本語フォントで描画されるが、テスト版では M PLUS 1 Code
  （全角の ！？ などは BIZ UDGothic）を組み合わせて描く（`tools/vite-plugins.mjs` の `cjkFallback`）。マシンが違っても同じ画素になる。
- ポインタロックは、テストでは `HTMLCanvasElement.prototype.requestPointerLock` を差し替えて止める（tests/lib.mjs）。tests/frame.mjs だけは差し替えず、サンドボックスの iframe でブラウザ本来の動きのまま断られる。
  iframe の中のキー入力は、iframe の中を一度クリックしてから届く。
- Playwright は 1.63.0 に固定（クラウド環境の /opt/pw-browsers の Chromium と版を合わせている）。上げる時はそろえること。
  上げると描き方が少し変わりうるので、`pnpm test:visual` が落ちたら、違いの画像を見てから基準を作り直す（コミットを分ける）。
- CI では画面写真の比較も失敗にする。CI とクラウド環境の差は数画素（0.01%以下）で、失敗の基準は0.2%。

## テスト用モード（`?test=1`）
同じ手順なら、いつも同じ結果になるモード。開発用モードも含む（`seed=`・`depth=`・`god=1` などがそのまま使える）。
テスト用モードでない時（`?test=1` なし）の動きには影響しない（テスト用モードかを `src/lib/state.ts` の `TEST` で見て、`src/lib/testmode.ts` の installTestMode（`src/lib/boot.ts` の boot が一番初めに呼ぶ）が時計と乱数を入れ替える）。
- `Math.random` はシードで決まる。時計（`performance.now`・`setTimeout`・`setInterval`・音の時計 `AudioContext.currentTime`）は、ゲームが進む時だけ進む。
  音の部品はいつも動いている扱い（`state` が `'running'`）。詠唱の円の文字は、詠唱の声の音節の時刻（音の時計）で光り、声は部品が動いている時だけ鳴るので、
  どちらかが実時間で変わると、絵がずれるため。音の速さ（`sampleRate`）は 44100。始めに作る響きと雑音は音の速さの数だけ音の乱数を引くので、
  マシンで変わると、その後の音がマシンごとに違うため。
- 音は、見た目の乱数（`mr`・`Math.random`）を引かず、音の乱数 `sndRand`（src/lib/random.ts。テスト用モードではシードで決まる）を使う。ゲームの側で
  「この音を鳴らすか」「次にいつ鳴らすか」を音だけのために決める所も `sndRand` で決める。なので、音を足したり鳴らす頻度を変えたりしても、見た目の乱数の並びは変わらない
  （単体テスト audio.test.mjs が、src/ を構文の木で調べて止める。調べる形は tests/unit/sound-random-check.mjs の頭）。
  ただし、音と一緒に見た目やゲームのことも決める時計（間欠泉が噴き上がる時刻 `f.next`、魚が跳ねる時刻 `m.jumpT` など）は、見た目の乱数で決める
  （`sndRand` で決めると、別の所で音を足しただけで、噴き上がる時刻などの見た目がずれるため。確かめる道具も、こういう時計は止めない）。
- 遊びの中身を選ぶ所（祭壇の中身・鍛え方・レベルアップの選択肢・開ける枠が無い時の代わりのルーン・宝物庫の番人の場所・階に入った時に眠っている生き物）も、
  見た目の乱数を引かず、出来事ごとの乱数 `keyedRand(何の出来事か, 鍵…)`（src/lib/random.ts）で選ぶ。鍵は、階のシード `levelSeed()` とマス、探索のシードと何レベル目か、など。
  鍵が同じなら同じ並びなので、見た目だけの変更でも、ほかの出来事の順番でも、選択肢は変わらない（同じ階なら、離れて戻っても、眠っている生き物と宝物庫の番人の場所は同じ、祭壇は手と体力が同じなら同じ中身）。
  新しくこういう所を作る時も keyedRand を使う（単体テスト choices.test.mjs と tests/determinism.mjs が確かめる）
- ゲームの一歩（src/lib/loop.ts の tick）は段（プレイヤー・世界・灯り・描く物の種類ごと・粒子・火の広がり・飛ぶ物など）に分け、段ごとに、見た目の乱数 `mr()` が
  `keyedRand('tick '+段の名前, 探索のシード, 何回目の tick か)` を読む（`inPhase`。何回目かは `clock.frame`）。生き物は1体ずつ、動きと描画を `keyedRand('tick mob' か 'tick mob draw', levelSeed(), m.seq, 何回目か)` で読む（`inMobPhase`。
  `m.seq` は makeMonster が覚える、階で何体目か）。本番も同じ。なので、ある段で引く回数が変わっても、ほかの段・ほかの生き物と次の tick は変わらず、見た目だけの変更で
  戦い・生き物の動き・火の広がり・伝言はずれない（tests/determinism.mjs が `__test.tickNoise` で確かめる）。同じ段の中では、その tick の後の物がずれる。
  tick に処理を足す時は、どこかの段に入れる（段の外では Math.random の並びを読み、マウスやキーの処理・setTimeout とずれを分け合う）。図鑑で生き物を出している間は段に分けない（下の図鑑の項）
- 生き物の形と初めの値（向き・待つ秒・歩きと揺れの位相・うなぎが出るまでの秒・攻撃の間、ゴーレムの見回りの道）は、その生き物だけの見た目の乱数の並び `m.rnd` で決める（本番も同じ）。
  `makeMonster(湧く所, 並び)` が `withVisualRand` で包んで作り、並びを生き物に覚えさせる。並びを省くと `keyedRand('mob', levelSeed(), 階で何体目か)`
  （何体目かは `here.mobSeq`。newLevel が生き物を作る前に0に戻す。階に入った時の生き物は生成の順番、途中で湧く物は湧いた順番）。
  初めて描く時に作って覚える見た目（眠った竜と獣の姿 formSleep・不死の王の剣・古竜の宝・深みの主の灯り）と王の影の二つ目の姿も、`withMobRand(m, …)` で `m.rnd` から作る。
  なので、ほかの所で見た目の乱数を引く回数が変わっても、形と初めの値は変わらない（tests/determinism.mjs と単体テスト mob-rand.test.mjs が確かめる）。
  像（src/lib/build.ts の statueForm）も buildForm で作るので、`keyedRand('statue '+種類, levelSeed(), マス)` で包む（像の点の位置は見た目の乱数によらないが、
  包まないと、世界を組み立てる間に共有の見た目の乱数を引き、その後の粒子などが、形の作り方や像の数でずれる。世界の組み立ては見た目の乱数 `mr()` を引かない。tests/determinism.mjs が数える）。生き物が覚えておく見た目を新しく作る時も、`withMobRand` で包む。
  ただし、湧く順番が入れ替わると（戦いや生き物の動きを変えた時など）、途中で湧く物の形も入れ替わる
- 図鑑で生き物を出している間は、見た目の乱数 `mr()` が、その生き物の種類から作った並び（`keyedRand('gallery '+種類)`）を読む（本番も同じ）。
  出す時（showBeast：形・初めの値を作り、降る粒子を作り直す。生き物の並び `m.rnd` もこれにする）と、ゲームの一歩ごと（stepTick。tick の段には分けない）を `withVisualRand`（src/lib/random.ts）で包んでいる。
  出す時はプレイヤーを部屋の真ん中に置き（降る粒子はプレイヤーのまわりに作るので、前の生き物のカメラの位置に左右されないように）、部屋の備品と灯りを図鑑を開いた時の姿に戻し（備品と灯りには、プレイヤーが近い時だけ進む溜めがあるので）、カメラを置いた次の一歩で目の慣れ（露出）と霧をすぐ合わせる（updateAtmosphere）。図鑑の部屋（showroom）は、物・生き物と一緒に部屋の出来事も消す（プレイヤーが近づくと動き出し、マスを書き換えるので）。`__test.galleryDraw` は、いつも同じ別の並びで描き、描く時に生き物に増えた欄（初めて描く時に作る物）は終わると外す（呼んでも、生き物の並びを進めず、跡を残さない）。
  なので、図鑑を出す前や、ゲームの一歩の外で見た目の乱数を引く回数が変わっても、前にどの生き物を出していても、図鑑の写真は変わらない（tests/gallery.mjs が確かめる）。
  図鑑の部屋で毎フレーム動く処理（降る粒子・ランプの揺らぎなど）が乱数を引く回数を変えると、写真は変わる。`mr()` を通らずに `Math.random` を直に呼ぶ所は包まれない
- ゲームは自分では進まない。`__test.advance(秒)`（描かずに進める。速い）か `__test.frames(n)`（描いて進める）で進める。1フレーム＝ゲームの1/30秒。
- `window.__test`：`ready()`、`error()`、`advance(秒)`、`frames(n)`、`state()`（時刻 time・シード seed・場所 place・深さ depth・始まったか started・死んだか dead・体力 hp・位置 pos・向き yaw・レベル lvl・生き物 monsters（種類・位置・体力・眠っているか・攻撃の溜めの残り）・飛ぶ物の数 projs・階を移る途中 trans・届いた深さ maxDepth・溜め cast・立ち直り recover・止まっているか paused・転がっているか roll・かわした時の加護が切れる時刻 quick（身軽な詠唱）・counter（返しの一撃））、
  `equip(手, 武器)`（例：`equip('L','bolt')`）・`elem(手, 性質)`（手に性質（`'fire'`・`'ice'`・`'thunder'`・`'poison'`）を付ける。手の性質のルーンを外してから空いた枠に入れる。入らなければ外したルーンを戻し、わけの文を返す。null で外すだけ）・`open(枠)`（手のルーンの枠 `'slotL'`・`'slotR'` か体の枠 `'body'` を1つ開ける）、`bless(n)`（全部の加護を n 段目にする）、`width(文字列)`（visW）、`press(手)`・`release(手)`（ボタンを押す・離す）、`doors()`（扉の一覧）・`cell(i)`（マスの真ん中・床か・今見えているか・灰の印・硫黄か氷の床か・薄い氷か・薄い氷に乗っていた秒・水か・溶岩か・沼か bog・背の高い茂みか tall・描いている水面の深さ wave（無ければ 0）・火の強さ・燃える物）・`size()`（マップの横と縦のマスの数）・`ignite(i, gas)`（火をつける。gas は燃えるガスのように燃える物を少し残す）・`chill(i, r)`（マスの周りに冷気）・`burning(i)`（燃えているマスの一覧に何回入っているか）・`rockfall(on)`（on ならプレイヤーのまわりの床で落石を始める。今の落石の経った秒 t と落ちている石の数。無ければ null）・`debris()`（倒れた生き物が崩れて積もった文字：崩れる体ごとの、文字の数・残す数・消えていない数・様子ごとの数・積もった文字の高さの範囲と倒れた所からの距離・一番高い所）・`events()`（部屋の出来事の一覧（種類・火口のマス・状態・時計・何マス目か・流れる順のマス・終わったか）と、溶岩が流れ込んだマスの数）・`tickNoise(n)`（毎 tick、どの段も終わりに見た目の乱数を n 回余分に引く）・`skipPhase(名前の配列)`（tick の段を名前で飛ばす。段は `inPhase('hands', …)` などと生き物の描画の `inMobPhase('mob draw', …)`。tick に無い名前は受け付けない。空の配列で元に戻す。今止めている名前の一覧を返す）・`touchTune({look, analog})`（指の操作の、試して合わせる値を変える。src/lib/touchpad.ts の TUNE）・`quality({pr, bloom})`（遅い端末で下げる画質（描く細かさと光のにじみ）を、その値にする。テスト用モードではふだんは変わらない。今の値を返す）・`mobLooks(n)`（n 体目から後の生き物の、種類・形の指紋・初めの値）・`worldDraws()`（世界を組み立て直し、その間に見た目の乱数 `mr()` を引いた回数（`Math.random` を直に引く所は数えない。three.js が物の名前に引く）と、階の像の数。迷宮の乱数を使うので、ページの最後に）・`clearAll()`（生き物を全部消す）・`knock(n, kx, kz)`（n 番目（0 から。`state().monsters` の順）の生き物を、当たった時の吹き飛ばしのように速さ kx kz で吹き飛ばす）・`hold(n, {yaw, walk})`（n 番目の生き物をその場に止める。歩かず攻撃せず、向きは yaw（体の向き。無ければそのまま）へ回り、walk なら足踏みする。止めた時に攻撃の溜めも捨てる。気づく・ひるむ・吹き飛ぶ・燃える・ブロートが近くで弾けるなどはふだんどおり。小さな生き物（魚・清掃機など）は止められず、わけの文を返す。null で放す）・`cam({pos, at})`（描く時のカメラを pos に置いて at を見る。ゲームの一歩の間は目のカメラのままなので、術の出る所・手元の灯り・照準はプレイヤーの目から。手元の武器と詠唱の円は目の前に描くので、離れたカメラからは宙に浮く（要らなければ `skipPhase(['hands','castfx'])`）。岩の中か、横に 0.4 以内に壁がある所には置かず、わけの文を返す。置いたら `{pos, at, clear}`（clear は at までの線が岩を通らないか）。null で目に戻す。ほかの階へ移っても目に戻る。引数なしなら、目のカメラの位置と向きと、置いているカメラ placed（無ければ null）。`monsterView` の画面の範囲は、置いたカメラで数える）・`measure({cells, parts, w})`（測る描画：マス cells の上の部品 parts（`'static'`・`'water'`・`'dyn'`）を見たい物にして、描いたカメラで、画面に占める割合 cover と手前の物に隠された割合 hidden と、見えている所 mask（横 w 画素の小さな絵）。置いた文字は最後に描いたフレームの物なので、`frames` で描いてから呼ぶ。測る描画に応えない部品があれば unknown に名前）・`find(種類, max)`（見る物の種類（water・deep・river・lava・bog・ice・tall・light）のマスのまとまりを大きい順に：マス・真ん中・まわりの歩ける床 shore と、測る部品 parts・見る点の高さ lookY）・`mob(n)`（n 番目の生き物のマス・行き先のマス・体の大きさ・位置・体の向き yaw・吹き飛びの速さ・当たって光る残りの秒 hitT・明るさの倍率 glow・気づいている度合い alert・照準の先か aimed・状態異常の写し st）・`frozen()`（凍らせた水のマスの一覧：マス・解けるまでの秒・元の液体）・`hideMonster(鍵, true|false)`（その鍵の生き物を1体、一時的に描かない・また描く。階には残るので灯りは消えない）・`project(点の配列)`（世界の点 [x,y,z] が、描いたカメラ（置いていればそのカメラ）で画面のどこに写るか。CSS の画素 [x, y]、カメラの後ろなら null）・`monsterView(鍵)`（その鍵の生き物の体（まわりの飾りの粒子や頭の上の印は含めない）が描かれた所：形 form・大きさ scale・世界の中の高さの範囲・真上の天井の高さ・画面の範囲・画面の外に出た文字の割合 cut）・`summon(種類, マス, {unseen})`（生き物を置く。例：`summon('Re', i)`。unseen を true にすると、まだ見ていない物として置き、初めて見た時の伝言が出る）・`fov()`（見えるマスを今すぐ数え直す。ゲームは0.1秒ごと）・`addTraces()`・`traces()`（階に残る物：魔法の場・遅れて当たる攻撃・雨・床の目印・撃っている途中の光線・稲妻・稲妻の光・崩れる体（氷のハウンド（Zi）を作って崩す。階の生き物には足さない）を置く、数える。発動のルーンの待ち時間も置く）・`failLater(文)`（遅れて起きることの中で例外を起こす。テスト用モードではページのエラーになる。テスト用モードでない時は、コンソールに出して続ける）、`gallery()`（タイトルから図鑑を開き、一覧 `[{n,key,name,form,scale}]` を返す。scale は体の大きさ）・`galleryShow(n, {yaw, pose, zoom, pitch, center})`（n 番目を、向きと姿を止めて出す。yaw は0でこちらを向き、＋でこちらから見て右へ回る。pose は `'stand'`・`'walk'`・`'sleep'`。zoom は寄る・引く（距離を 1/zoom 倍。0.5〜3。書かなければ 1。部屋の壁より外には引かず、寄っても体の外で止まる）。pitch は見下ろす角度（ラジアン。0 で真横から、＋で上から。-0.3〜1.3。天井より上には出ない。書かなければ、図鑑が生き物の大きさから決める高さ）。center は true で体の高さの真ん中を画面の真ん中に写す（書かなければ、図鑑の枠の上に立つように少し上に写す））・`galleryDraw()`（出している生き物の、カメラから見た向き turn と、描く物：文字の数 glyphs・火花の数 sparks・数でない値の混じった文字と火花の数 bad・描いた物の指紋 hash・目の慣れ（露出）exposure・描いた範囲 box・カメラの床の上の距離・高さ・角度・狙う点までの距離と、天井の高さ・部屋の壁までの距離・寄った時に体を包む球の半径 camera）、`places()`、`gen(シード, 場所)`（生成だけ。描画の状態を壊すので専用のページで）
- 気をつけること：
  - 溜めている間は、ゲームの時間が半分の速さで進む。ヒットストップ中は1/20。
  - 階に入ると、約1.25秒かけて明るくなる。写す前に `advance(2)` する。
  - CSS のアニメーション（タイトルが消える、など）は実時間で進む。画面写真の比較では止めている（`newPage(…, {still:true})`）。
  - `let`/`const` の変数は `window` から見えない。テストに必要な物は `__test` に足す。
  - 祭壇の画面は、祭壇から1.5以内でないと開かない（`dbg.to('altar')` は2マス手前）。tests/lib.mjs の `nearAltar(pg)` を使う。
  - パネルの文字の幅を測る時は、`document.fonts.ready` を待つ（文字の範囲ごとのフォントは、使う時に読まれる）。

## 開発用の道具
**URLの指定**：`?dev=1`（開発用モード：すべて解放済み、dbg が使える）、`seed=`、`depth=`、`god=1`、
`branch=`、`realm=`、`to=`、`give=`、`reveal=`
`?auto=<周の数>`・`?auto=quick`（自動で試す。開発用モードとは別。src/lib/auto.ts。claude.ai の Artifact では届かないので、タイトルの［自動で試す］を使う）

**dbg（F2の画面と window.dbg）**：
`dbg.help()`、`info()`、`go(深度)`、`inter(key)`（地下の町 town / 大広間 bigroom / 神託所 oracle / 砦 fortress）、
`branch(key,階)`、`realm(key)`、
`to("stairs"|"branch"|"portal"|"lord"|"altar"|"vault"|"hub"|"spring"|"forge")`、`god(on)`、`heal()`、`reveal()`、
`give("slot"|"body"|"runes"|"legends")`、`kill("lord"|"near")`、`open()`、`step(x,z)`、`look(x,y,z)`、`items()`、`clear()`、
`hurt(n)`、`hit(n)`、`hp()`、`exp(n)`（経験）、`lore(n)`（伝承）

**タイトルのボタン**：`#galB`（図鑑）、`#galR`（試しの間：見つけた武器とルーン、特性Lv3/Lv5の武器、起き上がる的）、`#unlockB`（解放）、
`#galDev`（開発用モードのオン・オフ。このページで一度でも開発用モードがオンだった時（`?dev=1`・`al_dev`）か、Artifact の持ち主の時だけ出す。遊ぶ人には出さない）、
`#autoB`（自動で試す。Artifact の持ち主の時だけ、`#galDev` の真下）
