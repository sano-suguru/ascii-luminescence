# ファイルと組み立て

どのファイルに何があるか。各ファイルの頭のコメントにも、そのファイルの役割を書いている。

```
src/index.html       画面の作りとCSS（Vite の入口）
src/main.js          ページの入口のモジュール（フォント（@fontsource の CSS）を読み、ゲームの用意 src/lib/boot.ts の boot を呼ぶ。開発用サーバーでテスト用モードの時に、すぐ読み直す処理も）
src/icons/*.png       ホーム画面のアイコン（公開用の組み立てが出す。作り方は tools/icons.mjs）
src/lib/*.ts         ゲーム本体（TypeScript）。厳しい型で確かめ、整形もする
                     array：配列と表を読む nth・lookup・must（無ければその場で止まる。as の代わり）、
                     rng：シードの乱数を作る mulberry32 と clamp、
                     random：見た目の乱数 mr・mpick（一時的な入れ替えは withVisualRand、生き物の並びへの入れ替えは withMobRand）と迷宮の乱数 rand・R・RI・pick（入れ替えは setRand）と音の乱数 sndRand（入れ替えは setSoundRand）と出来事ごとの乱数 keyedRand と混ぜる shuffle、
                     glyphs：文字の絵の表（アトラス）の番号 G と飾りの文字の並び、
                     color：3つの数の組の色の型 Color・css・表の色を css にする cssOf・hsl2rgb、
                     math：角度・稲妻の線など、
                     text：パネルの文字の幅と枠・幅に合わせて HTML を切る clipHtml、
                     history：年代記、
                     world：迷宮の大きさ・タイル・液体と地面・支道と異界・深さごとの係数（depthProfile）と深さごとに順に使う霧の色（FOGS）・岩、
                     light：灯りの計算、
                     runes：ルーンの定義 RUNE_DEF・性質の効き目 RES・特性・反応・手の枠・ルーンの名前と色と付けられるか（表だけに頼る物）、
                     gear：手と持ち物の処理（makeRune・randomRuneType・effHand・isTwo・canPutAt・武器を持つ equipWeapon・空いた枠 freeSlotFor・墓のルーン graveRune・術の中身 specOf と型 Spec・探索の始めの手に戻す resetRunes・枠を開ける applyOpen など。状態 gear に頼る物）、
                     progress：経験・伝承・解放・加護 BLESS（表。状態の入れ物は読まない）、
                     unlocks：解放の確かめ（unlocked・lockedOf・weaponPool。状態 saved に頼る物）と試練（trialOn）と使える伝承 loreLeft、
                     altars：祭壇とルーンを置く（階ごとに置く placeRunesForLevel・mainPathAltars、祭壇の中身 altarFill・番人・鍛え方・泉・石碑のそばか nearStele・祭壇の画面の1行と説明、拾ったルーンを手か袋に入れる takeRune）、
                     pickup：足元の物を拾う pickupItems・物を取る grabItem・宝物庫の褒美を取った時 vaultSprung・落石 updateRockfall・空の枠を拾った時 openSlot・伝説の物を手にした時 pickLegend、
                     levels：階のシード levelSeed と最深部か isFinal と特別な階の場所 interAt・interAfter と、階を移る処理（新しい階 newLevel・次の場所へ進む advance・場所の名前 placeKey・階を作る generate・最深部の支度 setupFinal・最深部を進める updateFinal・王の影を立ち上がらせる spawnFinalBoss・層の名前 showStratum・部屋の出来事 initEvents・見えるマス computeFOV・階の中の出来事 checkEvents・層で強くなる strataGrowth・選ばれなかった枠 settleSlotPick・死んだ時 die・新しい探索 newRun）、
                     monsters：生き物の処理（強さ statOf・作る makeMonster・歩いて行けるか canStep・歩いて何歩で行けるか walkSteps（掃除機と修復機が、行ける仕事を選び、道なりに向かうのに使う）・次に向かうマス chooseNext・critterStep・猟犬が追う匂い houndScent・近くの火 fireNear・敵か hostile・攻撃の的か foe・呼び出す summon・生き物の動き updateMonster・視界の中でも体が描かれないか bodyUnseen（m.visible と目の慣れが使う））と加護の段 BL、
                     ground：地面と小さな生き物（小さな生き物の動き updateCritter・掃除機と修復機の仕事 machineWork・水しぶき splash・火をつける ignite・マスの絵を描画に渡す uploadCells・氷が割れる crackIce・茂み tallAt・trample・硫黄が燃え上がる brimFlare・生き物を冷えさせる chillMob・冷気 chillArea・凍らせた水が溶ける updateFrozen・階に入った時の燃える物のマス initFire・火を進める stepFire・ガスが広がる stepGas・踏み分けた茂みが戻る regrow・燃えた硫黄が戻る brimRecover）、
                     hands：手元の武器の文字と形と色の表（武器ごとの形 VM_MODELS・部位ごとの色と明るさ・弦を引く手 VM_FIST）、
                     held：手元の武器を描く drawViewWeapons（壁が近いと縮め、詠唱・振る・撃った跳ねで動かし、性質の火花を出す）、
                     creatures：生き物の表 MTYPES（探索の途中で種類が足される）と強さの表 MSTAT、
                     strata：層・テーマ・特別な階・支道と異界の中身・地形・群れ、
                     noise：ノイズ（種は setNoiseSeed）、
                     vaults：洞窟と宝物庫の絵と壁の絵 ARTS、
                     shaders：描画のシェーダーのソースと、描画用の配列の大きさ（水面は、止まった水を向きと速さの違う3つの波の重ねで揺らし、流れのある水の文字は流れの向きに沿って置く。文字の間をごく暗い水の色で半透明に塗り（水面より下の魚や底の文字がうっすら透ける）、近い灯り（まわりの4マスの灯りを混ぜる）の光が目へ跳ね返る所の文字を明るくして光の筋にし、低い目線の遠くほど霧の色を映す。迷宮の動かない文字・水面・置いた文字のシェーダーは、測る描画の uPick に応える。GLSL_COMMON の pickOf と部品の印 PICK_STATIC・PICK_WATER・PICK_DYN）、
                     title：タイトルのロゴ（絵 LOGO_ART と、描く buildLogo。絵が無い時の点の字 buildDotLogo も）、
                     intro：タイトルの画面（記録を読む loadMeta・解放の画面 buildUnlockPanel・タイトルの枠 buildIntroPanel・後から描き直す redrawIntroLater・初めて迷宮に入った時の案内 firstTip（マウスなら操作の案内を25秒、指なら左下の一言。記録 META の mouseTip・touchTip で、遊び方ごとに1回だけ）と、用意する initIntro（記録を読み、タイトルを描き、[迷宮に入る] を受け取る））、
                     input：入力（マウスを捕まえた知らせと指の土台を用意する initPointer・マウスとキーの処理を用意する initInput（診断の記録もここで始める）・キーの処理 onKeyDown・次のビルドに持ち替える nextBuild・装備の画面とメニューの開け閉め togglePack・toggleMenu）、
                     debug：開発用の命令 dbg（F2 の画面 setDbg・renderDbg と window.dbg が同じ物を使う。window.dbg に置く initDbg は、開発用モードがオフなら命令を動かさない）と URL の指定 dbgUrl、
                     testapi：テスト用モードの道具 window.__test（initTestApi。docs/TESTING.md の「テスト用モード」）、
                     testmode：テスト用モードの時計と乱数の入れ替え installTestMode（docs/TESTING.md の「テスト用モード」）、
                     measure：測る描画（見たい物（描く部品 PICK_PARTS（迷宮の動かない文字 static・水面 water・置いた文字 dyn）×マス）が、画面に占める割合と、手前の物に隠された割合を、同じカメラで小さな絵に2回描いて数える measure。
                     奥行きの比べはふだんの描画と同じなので、隠す物の一覧は持たない。粒子は数えない。見る物の種類（水・溶岩・灯りなど）のマスのまとまりを大きい順に探す findPatches。__test.measure・__test.find が使う）、
                     boot：ページの用意とゲームを始める（src/main.js が呼ぶ boot が、下の「用意の順番」の順に用意し、最後に start を呼ぶ。文字の部品と最初の階を作ってメインループを回し始める init と、それを呼ぶ start。テスト用モードでは用意ができたら URL の指定を当てて __test.ready に知らせ、そうでなければ自動で試す用意をする）、
                     hud：表示の大きさ（ミニマップ・装備の画面など）と頭の上の印の高さ（MARK_H・markHeight）、
                     minimap：ミニマップ（キャンバスの大きさを画面の倍率に合わせる sizeMap・描く drawMap。今見えているマスの色を here.mem に覚える）、
                     names：名前と説明の表（見た時の説明・罠・伝説の物・図鑑の主・図鑑で眠っている間の説明 GALLERY_SLEEP・部屋の仕掛けの伝言 MACHINE_INFO）、
                     sound：音の小さな表と道具、
                     audio：音を鳴らす（Web Audio。音の部品（タイトルを出した時に先に作って止めておく sndPrep、迷宮に入る時などに鳴らし始める sndInit、状態 sndState）・効果音・術を放つ音 castSound・まわりの音 sndUpdate。状態 SND に頼る物）、
                     log：伝言 msg、
                     hotbar：下の HUD renderHotbar（指の操作の [持ち替え] の出し分けも）と持ち替えられるビルド buildsHave、
                     save：保存 saveSet・saveMeta と保存した集まりを読む loadSet と忘れられた獣の記録 loadBeasts・recordBeast、
                     loop：大きさとメインループ（画面の大きさに合わせる applySize・毎フレームの frame・テスト用モードの1歩 testTick・ゲームの一歩 stepTick・tick・tick の段ごとの見た目の乱数 inPhase・inMobPhase・テスト用モードの __test.cam で置いたカメラ withTestCam・画質を変える setQuality）、
                     render：描画の土台の処理（文字の絵の表 buildAtlas・置いた文字の数を描画に渡す flushDyn・水面を作る makeWater・見える区切りだけを描く cullChunks と、描画の部品そのもの（描く画面・描画する部品・場面・カメラ・後処理と光のにじみ・マスの絵・分け合う値・置いた文字と粒子の形）を作って gfx に入れる initRenderer。どれも作る時に乱数を引くので、テスト用モードの入れ替えの後に boot が呼ぶ）、
                     gallery：見た物の記録 trackSeen・図鑑（一覧 galleryList・部屋 showroom・開く openBestiary・生き物を出す showBeast・ホイールとドラッグと指で動かすカメラ galleryWheel・galleryDrag・galleryZoom・galleryHold・galleryReset・galleryView・一歩 updateGallery・パネル renderGallery・説明の行 galleryDesc・galleryLine。背の低い画面（高さ 520px 以下。指でもマウスでも）か galSide なら、枠を左に縦に置き、説明は4行、生き物は枠の右の空いた所の真ん中に写す（カメラの向きは変えず、絵を右にずらす shiftView。上下も真ん中）。それ以外は枠を下に置き、説明は2行、生き物を少し上に写す）・試しの間（部屋 galleryRoom・的 spawnDummy・開く openRange）・図鑑と試しの間の世界の中の文字 drawGallery、
                     inventory：装備の画面 renderInv（中のボタンの処理・ビルドの呼び出し applyBuild も）と、開け閉め setInv・付け替えの詠唱 startSwap、
                     panels：レベルアップの画面（選択肢 levelChoices・開く openLevelUp・選ぶ chooseLevel）と祭壇の画面（開く openAltar・閉じる closeAltar・選ぶ chooseAltar・毎フレーム開け閉めする updateAltarPanel）。どちらも #altarp に描き、指なら選択肢は2回押して決める（confirmTap）、
                     menu：メニュー（描く renderMenu・開け閉め setMenu・項目を押した menuAct・確かめ待ちを4秒で戻す menuArmReset。指で遊ぶ時は、操作の案内・年代記・魔導書をメニューの中に開き、見回す速さの項目も出す）とタイトルへ戻る returnToTitle、
                     status：状態の表示 renderStatus・明るさと気配 updateStealth・年代記・操作の案内・魔導書（枠の行 chronRows・helpRows・bookRows。操作の案内は指で遊ぶ時は指の操作の説明）・表示の量・見つかった時 onNoticed・物音 makeNoise・立ち止まって調べる updateSearch・止まっているか isPaused・場所の名前 placeLabel・下の一言 showHint（自分で消す一言は flashHint、出した一言だけ消すのは clearHint）・頭の上の印 drawMark、
                     layout：画面の大きさに合わせる（タイトルの枠を zoom で縮めて画面に収める fitIntro。指で遊ぶ時のパネル（装備・メニュー・祭壇とレベルアップ・結果）も、[装備] [メニュー] の下から画面の下までに縮め、入らない分は中を送る fitPanels。下限 FIT_MIN）、
                     touch：指で遊ぶ時の土台（指で触れたら指の遊び方 setTouch。指の後にブラウザが出すマウスの事件を止める（iPhone は pointerdown の preventDefault で止まらないので、指の事件から COMPAT_MS 以内のマウスの事件も止める）。タッチのボタン [全画面] [装備] [メニュー] initTouch。パネルの選択肢を指で押した時の2段階（1回目で選んで説明、2回目で決める）confirmTap。操作の説明を遊び方で書き分ける byInput。指で遊んでいて縦向きかを決める updatePortrait（その間は、探索を止めて横にする案内 #turn を出す。図鑑も、枠が画面に入らないので案内を出す（CSS だけ））。タイトルにホーム画面に置く案内を出すか homeHint（iPhone・iPad の Safari で、指で触れる端末で、ホーム画面から開いていない時だけ）。遊び方が変わった時に文言を書き直す処理（initTouch の changed。図鑑の案内）。ゲームのマウスの処理より先に src/lib/input.ts の initPointer が呼ぶ）、
                     touchpad：指の操作（試して合わせる値 TUNE（見回す速さ look（メニューで遅い・ふつう・速いから選ぶ段 LOOK・cycleLook。選んだ段は al_look に残す）・アナログか analog。アナログなら倒し具合を thumb.stick に入れ、src/lib/player.ts がキーの代わりに向きと速さに使う）・左半分に触れた所に出るスティックで移動・右半分のドラッグで見回す・[右手] [左手] で詠唱・[持ち替え]（ビルドを2つ以上保存した時だけ出る）・[回避]・図鑑では1本指のドラッグで回し・見下ろし、2本指でつまんで寄る・引く initTouchpad。ページが隠れた時に、触れている指（図鑑の指も）を離したことにし、溜めている詠唱を放たずに散らす releaseTouch。描く画面は touch-action を既定のままにし、touchmove の preventDefault で送りと拡大を止める。touch-action: none の上で指を動かすと、Chromium は直後のボタンのタップを click にしないため）、
                     diag：診断の記録（claude.ai の Artifact の中で、持ち主が開いた時だけ、端末・速さ・できごと（開け閉め・溜めている手・飛ぶ物があるか・音の部品の状態（先に作った部品も。記録を始めた時の状態も書く）・ボタンと描く画面を押した）・場面が切り替わる時の処理にかかった時間・遅いフレーム・メニューで押した項目（押し間違いの目安）・自動で試した記録・エラーを Artifact のデータベースの diag に書く initDiag。Claude が ArtifactData の道具で読む。window.claude.use が無い所では何もしない。書けると分かったら ui.owner を入れ、呼んだ src/lib/input.ts の initInput が渡す redrawIntroLater がタイトルを描き直して［開発用モード］と［自動で試す］を出す）、
                     took：かかった時間を診断の記録に渡す took（記録していない時は何もしない。levels.ts などが diag.ts を直に読むと輪になるので、間に置く）、
                     auto：自動で試す（タイトルの［自動で試す］（Artifact の中で持ち主が開いた時だけ、［開発用モード］の真下に出す canOfferAuto。押すと startAuto。ゲームの用意ができてから（initAuto の後）出し、開発用モードがオフでも出す。流している間は［開発用モード］とどちらも隠す。AUTO_LAPS 周。claude.ai はリンクに付けた ?auto をゲームのページに渡さないので、iPhone ではこちら）と、URL の ?auto=<周の数 1〜9>・?auto=quick（道具とテストが使う）。台本 AUTO_STEPS（迷宮に入る・歩く・見回す・生き物を置いて撃つ・階段を下りる・メニュー・装備・死んで新しい探索へ）を、ページの中で合成した指の事件で、本物の時計で流す。段ごとのフレームの数・平均・一番遅い1回・遅いフレームの数を autoSt に貯め、診断の記録が欄 auto に書く。自動の間はゲームの保存（al_ で始まる名前）を localStorage に書かない（autoGuard。boot の初めの方で呼ぶ）。開発用モードはオンにせず、dbg の中身を直に呼ぶ（AutoHooks。src/lib/boot.ts の start が渡す）。1周目のシードは AUTO_SEED。生き物は、前と左右斜めの向きに床が続く所だけに置く（壁の向こうに置かない）。死ぬ段の前までは不死。縦向き・隠れている間は待って数えない（隠れている間はフレームが来ないので、visibilitychange で数え直す）。ゲームの中で着くのを待つ所（階段まで歩く・階を移る・新しい探索）と撃つ段は、ゲームの時刻で待つ（遅い端末では1フレームで進むゲームの時間に上限があるため）。撃つ段は、右手を溜めきる（gear.castSt.full）まで押し、左手は前の一撃の戻りと転がりが終わってから押し、飛ぶ物と遅れて起きる当たりが済んでから当たりを数える（短い台本は1回、ふつうは3回）。右手で放てない・左手で撃てない・当たらない時は、うまくいかなかったと書く。レベルアップの画面は1つ目を選び、祭壇の画面は閉じる（段の shut に回数）。止めた時・例外の時も、置いた指は全部離す。Wake Lock を頼む。テスト用モードでは動かない。合成した指の事件なので手触りは、自動再生の決まりで音は、確かめない）、
                     screens：マウスを捕まえる tryLock（指で遊んでいる間は捕まえにいかない）・失敗した時 lockFailed（一度も捕まえていないか、最後に捕まえてから3回続けて失敗したら（外れてから1.5秒の間の分は数えない）、捕まえられないと決め、ドラッグの案内を1回出す。それまでは、次のクリックでまた捕まえる。Esc のキーを処理している間 ui.escKey は捕まえにいかない）・捕まえる遊び方で探索中なのにマウスが外れているか lockLost・描く画面を押した時に、lockLost なら捕まえ直すだけにする relockClick・外れた時にメニューを開くか menuOnUnlock・ページが隠れた時（アプリの切り替えなど。指で遊ぶ時はマウスが外れないので、こちらで止める）にメニューを開くか menuOnHide（どちらも探索中で、止まっている画面が開いていない時だけ）・「クリックで視点操作に戻る」の一言 updateResume（lockLost の時だけ出す。止まっている間・死んだ時・タイトルでは CSS が隠す）・音量 sndToggle（選んだ段は al_snd に残し、ページを開いた時に loadSndLevel で読む）、
                     particles：粒子を出す spawn・消す killP と、世界の中に文字を置く dyn（配列も。描き方 mode は、こちらを向く・床に寝かせる（1 を越えた分は文字を起こす角度）・立てる）と、漂う塵を置く initDust・respawnDust と、描く粒子の配列 ptPos・ptCol・ptSize・ptGly、
                     motes：粒子を動かす（塵・沼のガスの粒 updateGasPoints・川のさざ波 riverFX・粒子と火の粉を動かして GPU に渡す数を書く updateParticles）、
                     camera：霧と目の慣れ updateAtmosphere・その点が岩の中か rockAt・階の場所ごとの空気 updateSectionAir（分かれ道は明るく、階段へ向かう道は暗く）、
                     debris：倒れた生き物が崩れる（倒れた時の体を写し取る crumble。文字が上から順に外れて落ち、床に寝て小山に積もり、1つずつ縮んで消える。動かして描く updateDebris は tick の段 debris。ばらつきは生き物ごとの鍵の乱数 keyedRand('fall'…) で先に決め、見た目の乱数 mr() は引かない。数の上限：1体に残す文字は、ふつう120・主と大きな物250・試しの間の的40、崩れる体は12・残る文字は全体で3000。テスト用の様子 debrisInfo）、
                     legend：今の探索の伝説の物 getLegend と状態の表示の1行・伝説の物の読み方（legendOfBranch・legendAll・descentSealed）と世界の中に描く drawLegendWorld と神託所の手がかり oracleLegendHints、
                     lightmap：マスの明るさ cellLight と、生き物の体・倒れて崩れた文字・扉に足す時の頭打ち LIT_MAX・litScale と天井の高さ ceilAt・灯りの揺らぎ flicker と灯りを描画に渡す配列を書き直す updateLights（状態に頼る。灯りの計算そのものは light）、
                     fixtures：階に置いてある物を描く（灯りの備品 drawFixtures・扉 drawDoors・泉 drawSprings・墓 drawGraves・クモの巣 drawWebs・罠と鉄格子 drawTraps・床と台と祭壇のルーンと石碑と宝物庫の兆し drawRunesWorld（光線・飛ぶ物・詠唱している手の前と付け替えの間のルーンも））と巣に触れた時 webTouch、
                     arrows：方向の矢印（行き先 arrowTargets・見通せるか inPlainSight・画面に重ねた 2D のキャンバス #arrows に描く drawArrows。キャンバスと下の HUD は boot が ui に入れる）、
                     chantfx：詠唱の見た目（術が飛ぶ道 simPath・手の前の円と飛ぶ道と落ちる所 drawCastFx・照準の文字 #cross と詠唱の間の画面の色 updateCross）、
                     fx：火と術の跡を描く（火 drawFire・凍らせた水 drawFrozen（解ける 10 秒前から縁の側からひびが入る。順番は iceCrackKey）・稲妻 addBolt・sparkCrown・drawBoltFx（水面を這う雷と、水面に広がる輪 addRipple・水の中を歩いた輪 addWake と wakeOf・足元から上る火花 shockRise も）・床の目印と魔法の場 drawZones）、
                     omens：先にある物の手がかり（表 STRATUM_OMEN など・computeOmen・omenOf・drawOmens）と階段の封（stairsGuarded・drawStairSeal）、
                     look：見た時の説明 look（照準の先の生き物 ui.aimMon も入れる）、
                     aim：照準（目の位置と向き aimOrigin・viewDir・handUp、攻撃が当たる生き物か hittable、照準の先の点 aimPoint、手の前の点 centerPoint・handPoint、詠唱の円の位置 castPoint、武器を振った線 drawSwing、照準の先の生き物 aimTarget・狙いを助ける点 assistPoint・撃つ所と向き shotFrame・beamFrame、閉じた扉 doorBlock・見通し losClear・地面に落とす所 groundPoint・跳ね返る向き reflectDir）、
                     combat：詠唱と当たり（術を放つ castNow と武器の種類ごとの撃ち方 meleeCast・dashCast・fireBeam・castStar・castRapid・startRain・fireWave、玉が弾ける orbBurst、当たり applyHit・性質を移す applyElem・反応 react・稲妻 chainLightning・水を伝わる雷 conductWater（倒した一撃でも。輪が届いた近い順に、遅れて当たる）、火 burstFire・ガスが爆ぜる boom、生き物の傷 damageMonster・プレイヤーの傷 hurtPlayer、生き物の近接の攻撃 monsterStrike、発動のルーン onKilledBy・かわした時 onDodged（かわした時の加護の効く間も始める）、立ち直り rallyOnHit・updateRally、命の一歩 updateLife（火の中で焼ける・体力の表示）、主が倒れた時 dropRune・lordFell、経験 gainExp、遅れて起きること later、魔法の場 addZone など）、
                     chant：詠唱と転がり（ゲームの時間の速さ timeScale・溜め始める beginCast・溜めが散る fizzle・放つ releaseCast・溜めを進める updateCast・転がる startRoll）、
                     projs：飛ぶ物と、毎フレーム続く戦いの跡を進める（飛ぶ物 updateProjs と光の月が弾ける moonBurst、状態異常 updateStatuses（状態異常の粒 ailFx は、傷の乱数とずれないよう、生き物と状態ごとの別の並びで引き、フレームが遅くても1秒あたりの数を保つ）・生き物の時間の速さ monTimeK、遅れて起きることと魔法の場 updateZones・雨 updateRains、毒の霧に火が届く cloudsMeetFire）、
                     events：部屋の出来事を進める updateEvents と罠（踏んだ時 triggerTrap・見つける・網・鉄格子のレバー updateTraps）、
                     results：結果の画面（場所・伝承 runLore・awardLore・loreRows・墓に遺す物 graveCandidates・graveRows・saveGrave・勝った時 victory・結果の画面から暗くして新しい探索へ startNewRun）、
                     player：プレイヤーの動き updatePlayer・通れない所の当たり判定 solidAt、
                     build：世界の組み立て（階の文字 buildWorld（文字を置く間の作業用の配列は、階ごとに作らず使い回す。持ち続けるのは13万字分だけで、それより多い階では組み立ての間だけ伸ばす）・霧の色 setFog・水面の絵と階の灯りの位置 updateWater と、水が凍った・解けた・薄い氷が割れた時に1マスだけ書き直す updateWaterCell）、
                     three：three.js と後処理の部品 T と霧の色 fogCol（作る時に乱数を引く物は置かない）、
                     quality：速さに合わせて画質を下げる段の決め方 nextQuality と、下げ方を進める stepQuality と、数えるのが途切れた時の holdQuality（探索中の平均が 48fps を割ると、1段ずつ、描く細かさを 1 まで → 光のにじみを切る → 描く細かさを下限 0.75 まで。1 より下げると文字がぼやけるので、光のにじみを先に切る。1段下げても、フレームの時間が1割も縮まなければ（低電力モードの iPhone のように、端末が書き換えを1秒に30回までに抑えている時）、その1段を戻して、それからは変えない。変えた後は3秒おいてから数え、比べる前に数えるのが途切れたら（階を移る・止まる）、下げた1段を戻して下げ直す。src/lib/loop.ts の frame が呼ぶ。テスト用モードでは呼ばない）
src/lib/state.ts     ゲームの状態の入れ物（分野ごと：clock＝時計（ゲームの時刻 time と、tick が進んだ回数 frame と、前のフレームの時刻 last・見えるマスとミニマップの溜め fovT・mapT・画質を決めるために数える perfT・perfAcc・perfN・warm と、テスト用モードの時計 TESTCLK と、テスト用モードの用意ができたか testBoot）、blaze＝火と地面のマス（fire・fuel・burnt・scent・凍らせた水 frozen・踏み分けた茂み trampled など）、fight＝戦い（飛ぶ物 projs・光線・毒の霧・魔法の場・遅れて起きること・雨・床の目印・ヒットストップ・稲妻・宝物庫の落石 rockfall・倒れた生き物が崩れて積もった文字 debris など）、vfx＝揺れと光りと目の慣れ expo と階の場所ごとの空気 ambK と詠唱の間の画面の遅さ slowFx、ui＝画面の開け閉め（started・invOpen・エラーを出す所 errEl・マウスを捕まえていない時のドラッグ dragging と前の位置 lmx・lmy・タイトルに出している物 introMode（タイトルか解放の画面か）・ミニマップのキャンバス mapC と描き手 mctx・方向の矢印のキャンバス arrowCv と描き手 arrowCtx と下の HUD hotbarEl（矢印が避ける。上の端を覚える hotbarTop）・照準の文字を書く所 crossEl とその前の中身 crossKey・レベルアップの選択肢 lvlOpts・近くの祭壇 altarNear・プレイヤーが閉じた祭壇 altarDismissed・メニューの中に開いている物 menuPage・タイトルで選んだ始める深さ startDepth・タイトルの画面 introEl・装備の画面で選んでいるルーン packSel・下の一言 hintHTML とそれを出した回数 hintSeq・メニューの確かめ待ち・マウスを捕まえられないと決めたか plFailed・一度でも捕まえたか lockedOnce・最後に捕まえてから捕まえようとした回数 lockTries・最後に外れた時刻 unlockedAt・Esc のキーを処理している間か escKey・指で遊んでいるか touch・指で遊んでいて縦向きか portrait・タイトルに［開発用モード］を出すか devSeen（このページで一度でもオンだった）・Artifact の持ち主か owner・指でパネルの選択肢を1回押して選んだだけの物 tapArm・装備の画面を開けた時の両手 packSnap・照準の先の生き物 aimMon・見た時の説明 lookPend・lookPendT・lookHTML と出す所 lookEl・炎から逃げた・叫んだ・草を食べる物が驚いた伝言の時刻と旗 fleeMsgT・shriekMsgT・grazeMsg・照準の先を探した時刻と生き物 aimT・crossMon・墓に遺せる物 graveCands・graveSel・図鑑と試しの間の状態 gallery（src/lib/gallery.ts）・見た物を次に数えるまでの秒 seenT・開発用の godMode・茂みの伝言の旗 tallMsg など）、gfx＝描画の部品（描く画面 canvas・描く細かさ pixelRatio と作り直した大きさ sizedAs・後処理をつなぐ部品 composer と光のにじみ bloom・画質を下げる途中の状態 qRun・置いた文字の形と属性 dynGeo・aPos・aCol・aPar と部品 dynMat・粒子の部品 ptMat・水面 waterMesh・テスト用モードの __test.cam で置いたカメラ testCam、three.js のカメラ camera とマスの絵 cellTex（TS の側の型は、TS が使う欄だけ）、場面 scene・描画する部品 renderer・分け合う値 U・後処理 finalPass・文字の部品 staticMat・occMat・区切りごとの文字 chunks・隠す板 occMesh・水面の絵 waterTex・waterLTex・霧の濃さの基 fogBase・粒子を描く形 ptGeo と属性 bpPos・bpCol・bpSize・bpGly。描く画面と本当の値は src/lib/render.ts の initRenderer（boot が呼ぶ）と src/lib/boot.ts の init（start が呼ぶ。水面は init が呼ぶ src/lib/render.ts の makeWater）がその場で入れる）と、生き物の体だけを描くか drawBodyOnly、adv＝今の探索（runSeed・lvl・dead・年代記 HIST など）、gear＝手と詠唱（hands・bag・castSt など）、here＝今いる場所と階の中身（D・depth・branch・monsters・見えたマス・部屋の出来事 events・川のマス riverCells・最深部の状態 finalSt・その階で一度だけの巣・修復機・硫黄の伝言の旗 webMsg・brimMsg・その階で作った生き物の数 mobSeq・着いた階段のマス lockCell・入った部屋 visitedRooms・前の階の層 lastStratum など。monsters の型は makeMonster が必ず入れる欄を必ずある物にした Mob）、saved＝保存する記録（META・BOOK・RSEEN・SEEN・DEVALL と、今の探索の伝説の物 LEGEND）、player・指の操作の入力 thumb（アナログのスティックの倒し具合 stick）・placeMem・伝言の一覧 msgs・音 SND・忍び足 stealth・手元の灯り lantern・表示の数 hudInfo（今の階の見たマスの割合 explored・速さの表示の数・立ち直りの表示の数 rallyShown）・押しているキー keys・描く物の数 buf（置いた文字の数 dn・生きている粒子の数 pN）・灯りを描画に渡す配列 SL・SLP（階の灯りの位置。水面に映る灯りの筋に使う）・DLP・DLC・マスの絵の中身 cellData・薄い氷に乗っていた秒 iceT・漂う塵 dust・通れない所に押し当てた記録 edge・手元の武器が跳ねた時刻 vmKick・光線を撃ち続けた記録 beamHold。状態は clock.time・vfx.shake・ui.started・gfx.camera のように欄で読み書きする。player から keys までと SL・SLP・DLP・DLC・cellData・iceT・dust・edge・vmKick・beamHold は丸ごと入れ替えないので名前のまま。buf は入れ物。テスト用モードの1歩の秒 TEST_STEP と、__test が使う TESTQ（描いて進める残りの数）・tickNoise・skipPhases もここ）
src/lib/generate.ts  迷宮の生成（generateLevel。「入力 → 結果」の形。入力 GenInput・外から渡す物 GenEnv・結果 GenResult と、部屋 Room などの型）
src/lib/bodies/*.ts  生き物の形（draw：生き物を描く drawMonster・drawMonster1・drawMonster0（状態異常（燃える・毒・凍える）の体は、その色に寄せ（ailK・tintCol）、頭の上に状態ごとの印 drawAilMarks）と深みの主の触手 drawTentacles とクラーケンの立ち上がる腕 krakenArms、build：種類から形を選んで作る buildForm と、人型・四つ足の見た目の特徴、表 MTYPES に見た目を書き足す addLooks、kit：点の型と道具 q2・q3、
                     small・beasts・lords：各生き物の形と忘れられた獣（図鑑の見本 beastSamples も）、bosses：主の形（不死の王・蜘蛛の女王・ナーガの女王・古竜・深みの主・王の影の二つ目の姿）、
                     auras：主と一部の生き物のまわりの飾り（lichAura など）・王の影の変身 transformShadow・姿を変える途中 drawMorph）
tsconfig.json        TypeScript 7 の設定（strict・noUncheckedIndexedAccess・exactOptionalPropertyTypes など）。対象は src/lib/ と tests/unit/*.ts
vite.config.mjs      組み立て（Vite 8）。公開用は dist/、テスト用（--mode test）は .build/test/、claude.ai の Artifact 用（--mode artifact）は .build/artifact/index.html
tools/vite-plugins.mjs  Vite のプラグイン：testPage（テスト版。JetBrains Mono を指定した所の日本語を決まったフォントで描く面 cjkFallback を足す）・privateMaps（ソースマップを公開物の外へ）・fontCss（@fontsource の CSS を絞る：woff を外し、BIZ UDGothic は BIZ_CHARS を含む面だけ）・homeScreen（公開用：ホーム画面に置くための宣言 manifest.webmanifest とアイコンを出し、HTML から読む。display は standalone）・inlineAll（Artifact 版：JS と CSS を HTML の中に書き込み、HTML 1つにする。16MB 手前の ARTIFACT_MAX を越えたら止める）
tools/icons.mjs      ホーム画面のアイコン src/icons/icon-192.png・icon-512.png を作る（タイトルのロゴの光る「A」。絵を変える時だけ走らせ、PNG を git に入れる）
tools/sourcemap.mjs  ソースマップを読む小さな道具（tools/where.mjs と tests/lib.mjs のエラーの場所と、単体テスト build.test.mjs が使う）
tools/check.mjs      pnpm check の中身：構文と lint・型・整形・単体テスト・使う文字・組み立てを同時に走らせる（単体テストを先にし、ほかの段は優先度を下げて空いたコアで。通った段は1行、落ちた段は出力を全部出す）
tools/where.mjs      組み立てた JS の場所 → src/lib/ のどのファイルの何行目か（ソースマップで戻す。読む道具は tools/sourcemap.mjs）
tools/serve.mjs      静的ファイルの小さなサーバー（テストでは CORS の見出しを付ける。サンドボックスの iframe は起源が null になり、付けないと JS・CSS・フォントを読めない）
tools/shots.mjs      図鑑の生き物を、見やすい角度で写す（pnpm shots。向き・寄る引く・見下ろす角度は形ごとの表。--views で、生き物ごとに角度の一揃い（正面・斜め前・横・後ろ・上から・歩く姿・遠くの7枚）と、
                     7枚を体のまわりで切り抜いて大きくし横に並べた1枚。--compare で、前に写した物と同じ枠で上下に並べた1枚。写真は tests/out/shots/。切り抜いて並べる処理は tools/sheet.mjs）
tools/case-diff.mjs  指紋を取る単体テストの「場合の書き出し」を、前の版（--rev、既定 origin/main）の src/ と今の src/ で比べ、どのテストの、どの呼び出し・どの生き物の・どの欄が違うかと、
                     行ごとの最初の違いをまとめる（指紋を作り直す前に、違いがねらった所とそれに続く物だけかを確かめる。テストは書き出しの道具 tests/unit/case-out.mjs を使う。
                     まとめは tests/out/case-diff/summary.txt。2分ほど）。--update で、比べ合わせはせず、落ちた指紋の値だけを今の値に書き換える（caseOut のすぐ後の行で、
                     期待していた値がその行の値と同じ時だけ。ほかの失敗は触らない）。単体テストは tests/unit/case-diff.test.mjs
tools/feel.mjs       手触りの試し打ち（node tools/feel.mjs [aim|walk]。人の指のくせを仮に置いた自動の操作で、750×312 のスマホの真似で課題をやらせ、設定ごとの成績を比べる。
                     狙う：見回す速さ（--look）と合わせる幅（--win。照準の助けが効く角度を比べる時に）ごとの、向きを合わせるまでの時間・行き過ぎ・持ち替え。歩く：8方向とアナログのスティックの、道なりに着くまでの時間・壁に押し当てた割合・
                     道からのずれ。指のくせの値はファイルの頭の HAND。比べ合いにだけ使い、気持ちよさは本物の指で確かめる。CI には入れない。結果は tests/out/feel/summary.json）
tools/field.mjs      生き物を本物の階（既定は深さ 1 と 3）に置き、向かってくるところを 4m・3m・2.5m で写し、3m ほどで照準を合わせた1枚も写す（pnpm field <名前>。照準が当たると明るく描くので、ふだんは少し横を見る）。
                     体のまわりで切り抜いて並べた <名前>-field.png。--rev <版> で、src/ だけを前の版にした一時的な作業場所でも写し、階ごとに前・今を同じ枠で上下に並べる。写真は tests/out/field/。
                     見た目を直す時の最後の確かめ（迷宮の灯りの下では図鑑より明るく見える）。主・忘れられた獣は pnpm lords
                     --kill [1,4,10,30,90,240,330] で、距離ごとの代わりに、4m（大きな物は体の大きさの2倍）で倒して、倒してからのフレーム数ごとに写し、時間の順に横に並べた <名前>-kill.png
                     （倒した後は体が無いので、倒す直前の体の範囲を 1.6 倍に広げた枠で切り抜く。積もった文字に重なる、見た時の説明と行く先の矢印は隠す。倒れ方を直す時に）
tools/glare.mjs      敵に攻撃を当てた時の眩しさを数える（pnpm glare [名前…]。本物の階で生き物に照準を合わせ（tests/lib.mjs の aimAt）、近接（blade）と飛ぶ物（bolt）で当て（strike）、
                     当てる前の1枚と、当たった次のフレームから光り終わる（hitT が 0 になる）フレームまでを1枚ずつ写す（場合ごとに自分のページで、3つずつ同時に）。--hide 段,…（tick の段の名前。例：hands,swing。体は 'mob draw'、剣の波は飛ぶ物の 'projs'）で、
                     その段を止めて（__test.skipPhase）撃った数も、止めない時と並べて出す（何が光っているかの切り分けに）。体の範囲の白飛び（3つの色がどれも 245 以上）・眩しさ（明るさ 200 以上）・明るさの平均と、画面全体の眩しさ、写した時の hitT・glow・照準の先かを出す。
                     画面に重ねた表示は隠す（--hud で写して数える。summary.json の hud）。写真・体のまわりを切り抜いて並べた glare.png・summary.json は tests/out/glare/。CI には入れない）
tools/zap.mjs        雷が水を伝わるところを写す（pnpm zap [名前]。場面は tests/lib.mjs の waterScene：水のマスが固まっている所に生き物を何体か置いて止め、右手を雷の武器にして1体に当てる。
                     目の高さ（eye）と、__test.cam で置いた真上に近い高い所（high）・横（side）のカメラから、当てる前と当たったフレームから1フレームずつ写す。
                     水面の線と輪の文字の向きは、遊ぶ人の目から選ぶので、high・side では向きが合わない。画面に重ねた表示は隠す（--hud で写す）。
                     --scene（深さ:シードか URL の指定。既定は seed=202&branch=snake）・--n（水の中の数）・--dry（水の外にも1体）・--weapon・--frames・--views・--hide（tick の段を止める）・
                     --rev <版>（src/ と組み立てを前の版にした一時的な作業場所でも同じ場面・同じカメラで写し、6枚ごとに前と今を上下に並べる）。
                     写真・置いた所のまわりを切り抜いて時間の順に並べた eye.png・high.png・side.png・フレームごとの体力と稲妻の数の summary.json は tests/out/zap/。CI には入れない）
tools/frost.mjs      凍るところを、時間を追って写す（pnpm frost [名前]。既定はトロル。場合 --cases は、floor：水から離れた床（まわりの8マスも床）に立つ1体に氷の武器を当て、冷えが切れるまで、
                     water：水の中に立つ3体の1体に当て、まわりの水が凍って解ける 26 秒まで、thin：氷の洞窟の薄い氷を踏み割り、4 離れた所へ戻って割れた所。場面は tests/lib.mjs の waterScene（elem: 'ice'）。
                     目の高さ（eye）と、__test.cam で置いた高い所（high）・横（side）から写す（tests/lib.mjs の sceneCam）。--at（当たってから写すゲームの秒）・--scene・--n・--weapon・--views・--hide・--hud・
                     --rev <版>（src/ と組み立てを前の版にした一時的な作業場所でも写し、6枚ごとに前と今を上下に並べる。同じ所に置くため、src/lib/testapi.ts は今の物を使う）。
                     写真・置いた所のまわりを切り抜いて時間の順に並べた <場合>-<見え方>.png・写した時刻ごとの体力と冷えの残りの秒と凍らせた水のマスの数と残りの秒の summary.json は tests/out/frost/。CI には入れない）
tools/scene.mjs      迷宮の見た目を、見る物（水・深い水・川・溶岩・沼・氷・茂み・灯り）ごとに、本物の階で、物にふさがれずによく見える角度から写す（pnpm scene 水。見る物ごとの階の表 KINDS。
                     階ごとに一番大きなまとまり（__test.find）を選び、見え方（eye：岸から目の高さ・across：岸から向こうを水平に近く見渡す・high：岸の上の高い所から）ごとに、tests/lib.mjs の pickView で角度を選ぶ
                     （測る描画で、隠された割合が --max-hidden（0.2）以下・画面に占める割合が --min-cover（0.02。灯りは 0.003）以上の中で、一番大きく写る角度。high は一番高い角度）。
                     選んだ角度は新しいページで置き直して写し（手元の武器と詠唱の円は止める。--hands で写す。生き物は消す。--mobs で残す。表示は隠す。--hud で写す）、写した後に測り直して、見えている所の明るさも出す。
                     --scene（URL の指定。, で区切る）・--seed・--views・--rev <版>（src/ と組み立てを前の版にした一時的な作業場所で、今の版で選んだ角度のまま写し、場所ごとに前と今を上下に並べる）。
                     写真・並べた sheet.png・試した角度と捨てたわけと数の summary.json は tests/out/scene/<見る物>/。見た目を直す時に。CI には入れない）
tools/ailment.mjs    生き物の状態異常（燃える・毒・凍える・痺れる）の見え方を比べる（pnpm ailment [名前]。既定はトロル。場面は tests/lib.mjs の waterScene（floor）：水から離れた床に1体を置いて止め、
                     性質ごと（--elems fire,poison,ice,thunder）に右手の武器（--weapon、既定は小剣）でその性質を近くから当て、写す距離（--dist、既定 4,9。生き物までの間が全部床の所）へ下がり、
                     当てる前と、当たってから決めた時刻（--at）ごとに目の高さで写す。燃えや毒で倒れたら、そこで写すのをやめる。その状態にならなかった（効き目が弱いなど）時は、そう書き出す。
                     --away で照準を外して写す（照準の先は明るく描くため）。--scene・--hud・--rev <版>（前の版でも写し、性質と距離ごとに前と今を上下に並べる）。
                     写真・体のまわりを切り抜いて、行を性質と距離、列を時刻にして並べた ailment.png・写した時刻ごとの体力と状態異常の残りの秒の summary.json は tests/out/ailment/。CI には入れない）
tools/sheet.mjs      写真を体のまわり（__test.monsterView の画面の範囲）で切り抜いて大きくし、枡に並べた1枚にする（cropRect・writeSheet。写真を丸ごと並べる時は、長方形の枠も渡せる。shots.mjs・field.mjs・glare.mjs・zap.mjs・frost.mjs・scene.mjs・ailment.mjs が使う）
tools/lords.mjs      主たちを本当にいる場所（支道の奥の階・最深部）に置き、プレイヤーの目の高さから写す（pnpm lords。主の体が描かれた画面の範囲・はみ出し・
                     主の体が足した眩しい画素の割合を出す。画面に重ねた表示は隠す（--hud で写す。summary.json の hud）。写真・眩しい所を赤く塗った写真・summary.json は tests/out/lords/）
tools/transitions.mjs  場面が切り替わる時の確かめ（node tools/transitions.mjs [--rate 1,4]。Artifact 版をテスト用モードでなく 750×312 で開き、偽の window.claude の持ち主として、
                     迷宮に入る → 階段で3回下りる → 死ぬ → ［新しい探索へ］ → 画面の向きを変えて戻す、を本物の時計で通す。書かれた診断の記録を diag-report.mjs の表で出し、
                     自動再生を許さないブラウザの真似で音の部品が押した時に動き出すか・かかった時間が場面ごとに書かれるか・同じ大きさの resize で作り直さないかを確かめる。
                     時間は CPU で描くこの環境の値。CI には入れない（数分かかる）。記録は tests/out/transitions/）
tools/title-shots.mjs  タイトルの画面を、開き方（ふつうの人・共有された Artifact・持ち主・?dev=1・持ち主で開発用モードがオン）と画面（750×312・iPhone 13 横・1280×720）ごとに写す
                     （node tools/title-shots.mjs [--keep]。Artifact 版をテスト用モードでなく開く。開発用の物が誰に見えるかと、送らずに見えるか・倍率を出す。写真と summary.json は tests/out/title-shots/。CI には入れない。1分半ほど）
tools/auto-run.mjs   自動で試す台本（?auto）を、この環境でスマホの遅さを真似て流す（node tools/auto-run.mjs [--cond lowpower,slow] [--rate 4] [--laps n]。既定は短い台本 ?auto=quick で、条件ごとに5分ほど。--laps n でふつうの台本を n 周（1周で20分を越える）。CI には入れない）。
                     Artifact 版を 750×312 の指の端末として、偽の window.claude の持ち主で開く。CPU を --rate 倍遅くし、ページの performance.now と rAF の時刻を「見かけの時計」にする
                     （この環境は CPU で描くので1秒に数フレームしか出ない。本当にかかった時間を K で割り、K は自動で試さないページのタイトルで測って、見かけの速さが条件の fps になるように決める。Date.now も見かけの時計。
                     lowpower は 50fps を1秒に30回までに抑える＝低電力モードの iPhone、slow は 35fps。どちらも1秒に60回より速くはしない）。記録を diag-report の表で出し、tests/out/auto/<条件>.json に置いて、
                     前の結果（<条件>.prev.json）と段ごとに並べる。確かめること：エラーが無い・全部の段を通る・lowpower では画質を下げても戻して止まる・slow では戻さない
tools/diag-report.mjs  診断の記録を表にする（node tools/diag-report.mjs <ファイルかフォルダ…>。ArtifactData の道具の list に out_dir を付けて保存した JSON。
                     音の部品の移り変わり・かかった時間の名前ごとの回数と中央と最大・遅いフレームを近くの処理ごとに・メニューの押し方（menuRows。1.5秒以内に別の項目を押した・切り替えを押し戻した回数）・自動で試した段の表（autoRows）・画質の移り変わり（qualitySteps）・時刻の順の一覧。--compare で、自動で試した段と画質を前と今で並べる（compareRows））
tests/lib.mjs        テストの共通部分（組み立て・配信・ブラウザ（描き方の引数 GL_ARGS）・テスト用モードのページ・ゲームの文言を含む文 gameText（src/index.html と src/lib/ の .ts。文字を調べる glyphs.mjs・panels.mjs が使う）。newPage の device で、Playwright の端末の名前（スマホの真似）で開ける。newPage の hud: false で、画面に重ねた表示（描く画面 #gl のほか全部）を隠す（世界の見た目を写す道具 field・glare・lords・zap・frost・scene・ailment が使い、どれも --hud を付けた時だけ表示を出す）。ページはポインタロックを差し替えて止める（realLock で止めない）。環境変数 AL_PREBUILT が 1 なら、組み立て済みとして組み立てない。withBrowser の root で、別の作業場所を組み立てて配信する（tools/field.mjs の --rev）。
                     生き物を撃つ部品：aimAt(pg, 鍵) は、照準の先（__test.mob(n).aimed）になるまで dbg.look で体の高さの真ん中を向いて 1/30 秒ずつ進める（12 回でなれなければ Error）。
                     strike(pg, 手, 鍵) は、押して、近接ならすぐ当たり、溜める武器なら cast.full まで待って向き直してから離し、体力が減るまで描かずに 1/30 秒ずつ進める（{hit, frame} を返す。150 フレームで当たらなければ Error）。
                     tools/glare.mjs と tests/world.mjs の 18・20 が使う）。
                     waterScene(pg, {key, count, dry, weapon, elem, floor}) は、生き物を水の中（floor なら水から離れた床）に置き、右手を性質 elem（既定は雷）の武器にする場面を作る
                     （tools/zap.mjs・tools/frost.mjs・tools/ailment.mjs と tests/world.mjs の 22 が使う）。sceneCam(pg, 場面, 'high'|'side') は、その場面を写すカメラを __test.cam で置く（zap・frost が使う）。
                     pickView(pg, まとまり, 部品, 見え方, {maxHidden, minCover, lookY}) は、__test.find のまとまりを見る角度を、まわりの岸から8つの向きで試し、測る描画（__test.measure）で、
                     ふさがれず一番大きく写る角度を選ぶ（試した角度と捨てたわけも返す）。setView(pg, 角度) はその角度に置き直す（プレイヤーを立たせて向かせ、カメラを置き、見えるマスを数え直す）。tools/scene.mjs と tests/world.mjs の 23 が使う
tests/run.mjs        ブラウザのテストをまとめて走らせる（pnpm test）：テスト版と Artifact 版を1回だけ組み立て、12のテスト（画面写真の比較 visual も。一覧はおよその秒の表 SEC。tests/ に SEC にも部品の一覧 NOT_TESTS にも無い .mjs があれば止める）を同時に3つずつ走らせる（--jobs で数、名前を挙げるとそれだけ、--shard i/n で n 組に分けた i 組目だけ。分け方はおよその秒の表 SEC で、組ごとの合計が近くなるように決める）。
                     どのテストも自分のブラウザと空いているポートを使うので、ぶつからない。出力（標準出力と標準エラー）はテストごとにまとめて出し、行の頭にテストを始めてからの秒を付ける（smoke・frame は段の始めに「■ 段」の行を出すので、CI でどの段が遅いかが分かる）。1つが10分を越えたら止めて、それまでの出力を出す。
                     同じ出力を tests/out/run/<名前>.log にも書く（走らせ始める時に前の回の物を書き直し、出力が来るたびに書き足すので、時間切れ・シグナル・この道具ごと止められた時も、そこまでが残る。
                     頭に始めた・終わった日時と終わり方（終わりのコード・時間切れ・シグナル・走っている途中）。走らせなかったテストの前の回のログは残る。ログが書けない時は、そのテストで1回知らせて、テストと画面への出力は続ける。CI では、tests/out/ ごとアーティファクト test-out-<組> に上げる）。失敗した時は「失敗：…」の行の後にそのログのパスを出す
tests/smoke.mjs      開発用の探索で dbg が動くか ＋ 探索の始め直しで前の場所や状態が残らないか ＋ メニューの「もう一度押して確かめる」待ちが4秒で消えるか ＋ 図鑑を開いても探索の記録が変わらないか ＋ 閉じた祭壇の画面が、装備の画面やメニューを開いて閉じても、離れるまで開かないか ＋ 起きている竜を見た時の伝言 ＋ 最深部で伝説の物を3つ持つと王の影が出て、背の高さと画面への収まりが決めたとおりか、体力を減らすと二つ目の姿になり、大きさが天井に合うか ＋ 伝説の物が揃っていない時は、12階の異界を抜けても最深部に出ないか（画面写真は tests/out/）
tests/auto.mjs       自動で試す（?auto=quick）を、テスト用モードでなく本物の時計で流し、エラーが無い・全部の段を通る・うまくいかなかった段が無い（撃って当たったかも）・診断の記録の欄 auto・
                     ゲームの保存を localStorage に書かない（ほかの名前は書ける）・終わった印を10秒ごとの書き込みを待たずにその場で書く・途中で開かせたレベルアップの画面を閉じて進む・25秒隠れていた間（フレームを挟まずに時計を進めて真似る）を最長のフレームに数えない、
                     を確かめる ＋ タイトルの［自動で試す］と［開発用モード］が持ち主の時だけ出て（共有された Artifact を持ち主でない人が開いた時は出ない）、［自動で試す］を押すと3周で始まり、歩いている途中で［止める］を押すと、台本の指が離れてスティックが消えるか（この環境で2分ほど）
tests/title.mjs      タイトルの画面（どれもテスト用モードでない時のページ）：タイトルの画面が出るか（遊ぶ人には［開発用モード］・［自動で試す］が出ない）＋ 開発用モードのまま読み直した時・保存が使えない時（持ち主として開き、遅れて出る［開発用モード］をオン・オフする）のタイトル ＋
                     自動再生を許さないブラウザの真似で、音の部品がタイトルでは動かず、［迷宮に入る］を押すと動き出すか（診断の記録で見る）（画面写真は tests/out/）
tests/page-fakes.mjs  テストと道具の部品：偽の window.claude（fakeClaude）・自動再生を許さないブラウザの音の部品の真似（strictAudio。本物の操作の事件を処理している間に作るか resume した時だけ動く。
                     navigator.userActivation は Playwright の evaluate も操作として数えるので使わない）・診断の記録を今すぐ書かせて読む readDiag
tests/frame.mjs      サンドボックス付きの iframe の中（allow-scripts だけ。claude.ai の Artifact より厳しく、localStorage にさわると SecurityError、ポインタロックは断られる）で、
                     タイトル → 探索 → ドラッグで見回す → Esc でメニュー → レベルアップ → 祭壇 → 死 → 始め直し → タイトル → 図鑑 → 探索が、ページのエラーなしで通るか ＋
                     requestPointerLock が無い・呼んでも何も起きない・音の部品を作れないブラウザ（初めに動く台本で作る）でも、Esc でメニューが開き、ドラッグで見回せるか ＋
                     はじめの流れを Artifact 版（.build/artifact/index.html）でも通し、ほかのファイルを読まないか ＋ Artifact 版を、テスト用モードでなく開いてもタイトルが出るか
tests/touch.mjs      指で遊ぶ時の土台（スマホの真似で、テスト用モード）：タイトルの枠がどの端末でも画面に収まるか（縮める下限まで縮めても収まらない時だけ縦に送る。開発用モードでなければ、ホーム画面に置く案内と試練が出ても、スマホの横向きで送らずに収まる）＋
                     指で「迷宮に入る」を押すとマウスを捕まえにいかずに始まるか ＋ 描く画面を指で押しても左手の詠唱が始まらないか（iPhone と同じ順番の事件（指の後に mousedown）でも）＋ [装備] [メニュー] で開け閉めできるか・
                     [全画面] はタイトルで全画面にできる時だけ出るか ＋ マウスを動かすとタッチのボタンが消えるか ＋ 探索中のタッチのボタンと指の操作のボタンが、状態の表示・ミニマップ・下の HUD・互いと重ならないか（本物の大きさ 750×312 も）＋
                     指の操作（CDP の Input.dispatchTouchEvent で2本の指）：スティックで進む・離すと止まる・右半分で見回す・同時に・拡大されない・見回した直後もボタンが効く・
                     [右手] で溜めて、ずらすと見回し、離すと終わる・指を取り逃しても終わる・[回避]・ページが隠れるとメニューが開いて止まり、触れている指は離したことになり、溜めきった詠唱も放たない・メニューの間は動かない・レベルアップと祭壇は2回押して決まる ＋
                     本物の大きさ 750×312 で：左下の伝言と下の HUD が重ならない・初めて指で入った時の一言・メニュー・装備の画面・レベルアップ・祭壇・結果の画面が画面に収まる（装備の画面は中を送れて、
                     中を書き直しても送った所が残り、袋のルーンを選ぶと、はめられる枠が見える所まで送る）・メニューの中に開く操作の案内と魔導書・メニューの見回す速さ（押すと段が回り、開き直したページにも残る）・ビルドを2つ保存すると [持ち替え] が出て持ち替える（溜めている間は持ち替えない）・
                     レベルアップと祭壇の間は [装備] [メニュー] が隠れる・指の時の案内の文言・パネルの行のボタン（タイトル・メニュー・装備・レベルアップ・祭壇・結果・図鑑）の押せる範囲が文字の外まで広がり、隣のボタンを覆わない ＋ 縦向きの間は探索を止めて横にする案内を出す（図鑑でも出す。タイトルとマウスの時は出さない。縦のまま死んでも、結果の画面から新しい探索へ進める）＋ ホーム画面に置く案内（iPhone の Safari で、ホーム画面から開いていない時だけ。指で触れない端末では出さない）＋ iPhone の横向きの切り欠きとホームの棒（CDP で safe-area-inset を真似る）を、端の表示とボタンが避けるか ＋
                     図鑑を指で動かす（1本指で回す・2本指でつまんで寄る・[向きを戻す]・背の低い画面では枠が左に収まり、生き物が枠の右の空いた所の真ん中に切れずに写る（横向きの年老いた竜も）・とても背の低い画面でも枠が画面に収まり、送って一番下のボタンまで出せる・縦にすると横にする案内が出て、戻すと左に置く枠に戻る・マウスで開いた後に指で触ると案内が変わる・離れた知らせを取り逃した指が残っても回せる・回している途中に隠れても、戻ればひとりでに回る）＋
                     診断の記録：偽の window.claude（tests/page-fakes.mjs）で、持ち主なら端末・できごと・速さ・かかった時間・遅いフレーム（40件を越えたら短い物から捨てる）・メニューで押した項目とその前の項目からの秒（閉じて、すぐ開き直しても前の項目を持たない）を書き、持ち主でなければ書かないか・書き込みの途中に頼まれた分も後で書くか
tests/gallery.mjs    図鑑：全部の生き物を立つ・歩く・眠るの姿で出して、例外・描いた文字の数・NaN を確かめる ＋ 図鑑を手で動かす（ホイールで寄る・引く、ドラッグで回す・見下ろす、離すとしばらく止まってまた回る、R と ← → で戻る、ドラッグが外れる、背の高い生き物に寄ると狙う点が上がる） ＋ ほかの所で見た目の乱数を余分に引いても、前に別の生き物を出しても、図鑑の写真（画面写真の比較の4体）が変わらないか（違えば、3つのページの画面写真を tests/out/gallery-rand/ に残す。走らせるたびに空にする） ＋ 出してすぐ __test.galleryDraw で覗いても、後の描いた物が変わらないか
tests/gallery-specimens.mjs  画面写真の比較で写す図鑑の4体と写し方（visual.mjs と gallery.mjs が使う）
tests/world.mjs      世界とのやり取り：扉・火・氷と冷気・小さな生き物（修復機・清掃機・猟犬）がマスや扉を変える処理（扉が視界を遮る・燃え尽きる・修復機が作り直す、階に残る物が階を移ると消える、猟犬が匂いの無いマスを追わない、硫黄・氷・冷気と火、凍った水のマスは水面を描かず解けると戻る、薄い氷を踏み割ると水面を描く、薄い氷に乗っていた秒が階を移ると0に戻る、火口が噴き上がって溶岩が流れ、引き、また噴き上がる、溶岩の上に立つ生き物がいない・引き始める前に生き物のいないマスの穴が残らない、吹き飛ばされた生き物が溶岩の手前で止まる、攻撃を転がってかわすとかわした時の加護が効き、ただ転がっただけでは効かない、宝物庫の落石がゲームの時刻で進む（溜めている間は半分、止まっている間は進まない、階段を下りて暗くなり始めたら進まない）・階を移ると消える）、倒れた生き物が崩れて積もる（残す文字の数の上限・光とみなしてすぐ消す文字は半分より少ない・床より下に沈まない・高い塔にならない・倒れた所の近く・しばらくして全部消える・同時にたくさん倒れても崩れる体は12まで）、敵に攻撃を当てても画面が白く飛ばない（トロルに照準を合わせ、すぐ近くで小剣を当てた時、画面全体の眩しい画素が 25% 以下で、体は当てる前より明るくなる）、反応と火が重なっても画面が白く飛ばない（大洞窟で、凍えさせたトロルに炎の樫の杖を当て、蒸気の反応と枯れ草の火が起きた時、当たって 2〜8 フレームの間、画面全体の眩しい画素が 25% 以下・体の範囲の白飛びが 12% 以下で、体は当てる前より明るくなる）、気づいた敵に照準を合わせて当てても体が白く飛ばない（同じ場所のトロルに氷の樫の杖を両手で当てた時、当たって光っている間の体の範囲の白飛びが 5% 以下、光り終わった後（照準の先のまま）が 2% 以下で、当たって光っている間は光り終わった後より明るい）、雷が水を伝わる（蛇の穴の水場で、水の中のコボルトを雷の短弓で一撃で倒すと、水の中のほかの3体に、当たったフレームより後に、近い順に伝わり、水の外の1体には伝わらない）、場面を作る道具（__test.elem で性質を付け替えられる・__test.hold で止めた生き物は隣でも歩かず攻撃せず言った向きへ回り、放すとまた動く・__test.cam で目と同じ所に置いたカメラは目と同じに写し、前へ出すと見ている点を真ん中にしたまま大きく写し、null で目に戻る。岩の中には置かない・ほかの階へ移ると目に戻る。置いている間も術はプレイヤーから出て当たる。小さな生き物は止められない）、測る描画（大洞窟の湖を岸から見ると水は写って隠されず、カメラと水の間にトロルを置くと隠された割合が大きく増える。どの描く部品を見たい物にしても白が出て、応えない部品は無い）。生き物は全部消してから、要る物だけ置く
tests/determinism.mjs  同じシードで同じ結果になるか ＋ tick の段の終わりごとと tick の外で見た目の乱数を余分に引いても、戦いと生き物の動き・伝言・画面写真が変わらないか（__test.tickNoise）＋
                     描くだけの段（hands・swing・mob draw）を止めても、戦いと生き物の動き・伝言が変わらず、画面写真は変わるか（__test.skipPhase）＋
                     見た目の乱数を余分に進めても、眠っている生き物・祭壇の中身・レベルアップの選択肢・代わりのルーン・宝物庫の番人の場所と、
                     生き物の形と初めの値（階の生き物・途中で呼び出した生き物・宝物庫の番人。__test.mobLooks）が変わらないか ＋ 世界を組み立てる間に見た目の乱数 mr() を引かないか（__test.worldDraws）
tests/levels.mjs     全部の階（20シード×30か所）をブラウザで生成し、例外と、歩いて行けるかを確かめる
tests/reach.mjs      歩いて行けるかの調べ方（levels.mjs と tests/unit/reach.test.ts が使う。型は reach.d.mts）
tests/visual.mjs     画面写真の比較（16場面：層ごとの世界・手元の武器・パネル、図鑑の生き物4体（1280×720。枠を隠し、__test.galleryShow で向きと姿を止め、寄って真ん中に写す）。基準は tests/baseline/）
tests/inventory.mjs  装備の画面のテスト：持ち物の用意を3通り（全部開ける・何も開けない・一部だけ）にして、ボタンをシードの乱数で押し（選ぶ・はめる・外す・ページ送り・
                     ビルド・ダブルクリックとゆっくり2回・マウスを乗せる・右クリック）、押すたびの装備の画面と下の HUD の HTML の指紋を、基準 tests/baseline/inventory.json と比べる
                     （違えば何回目からかを出す。記録は tests/out/inventory-<用意>.log。--update で基準を作り直す）
tests/panels.mjs     枠のテスト（全部の文字の幅が visW どおりか、操作・装備・メニュー・レベルアップ・祭壇・結果の縦線と、一覧の名前の列が揃うか）＋
                     十字の下の並び（「クリックで視点操作に戻る」は説明があってもなくても同じ場所、説明と、行く手を塞がれた時などの一言は、その下に 8px ずつあけて並ぶ）＋
                     十字の下の一言が消える時（表示・音量・ビルドの持ち替えの一言は自分の時計の後に消え、後から出た一言は消さない。行く手を塞がれた時の一言は、塞がれなくなって 0.9 秒ほどで消える）
tests/unit/generate.test.ts  迷宮の生成の単体テスト（同じ入力なら同じ迷宮・生き物の表に書き込まない・全部の場所の指紋。Node で数秒）。
                     歩いて行けるか（5シード）は reach.test.ts（ファイルを分けて、並べて走らせる）。共通部分（全部の場所・gen）は gen-places.ts
tests/unit/altars.test.mjs  祭壇とルーンを置く処理の単体テスト。たくさんの場合を作る altar-cases.mjs（テストの中で小さな階を作る）を使う
tests/unit/choices.test.mjs  遊びの中身を選ぶ所（祭壇の中身・レベルアップの選択肢）が、見た目の乱数を引かないか・鍵が同じなら順番によらず同じ選択肢か・主の祭壇はほかの祭壇と別の名前の乱数か・選び方が乱数を分ける前と同じか
tests/unit/place.test.ts  階ごとに祭壇とルーンを置く処理と、階のシード・生き物の強さ・墓のルーン・試練の単体テスト。たくさんの場合を作る place-cases.ts（Node で本物の迷宮を生成する。
                     迷宮の生成を変えると、この指紋も変わる）を使う
tests/unit/ui.test.mjs  伝言・下の HUD・手の枠・保存・ルーンの説明・拾ったルーンを入れる処理の単体テスト。偽の画面の部品と偽の localStorage で、
                     たくさんの場合を作る ui-cases.mjs を使う
tests/unit/status.test.mjs  状態の表示・気配・年代記・操作の案内・魔導書・見つかった時・物音・立ち止まって調べる・伝説の物・マスの明るさの単体テスト。
                     たくさんの場合を作る status-cases.mjs（Node で本物の迷宮を生成し、偽の画面の部品に書く。迷宮の生成を変えると、この指紋も変わる）を使う
tests/unit/draw.test.mjs  階に置いてある物と、火と術の跡を描く処理・先にある物の手がかりと階段の封・伝説の物の読み方と描く処理・特別な階の場所・天井の高さの単体テスト。
                     たくさんの場合を作る draw-cases.mjs（Node で本物の迷宮を生成し、全部の種類の備品・巣・床の物・稲妻・生き物を足す。迷宮の生成を変えると、この指紋も変わる）を使う
tests/unit/monsters.test.mjs  生き物を作る・歩いて行けるか・次に向かうマスと、小さな生き物と地面の処理・叫び声の音の単体テスト。たくさんの場合を作る monsters-cases.mjs
                     （Node で本物の迷宮を生成し、表の全部の種類の生き物をいろいろな湧き方で作り、火・灰・匂い・焼け落ちた扉・苔・茂み・硫黄・薄い氷・水を足して、何歩か続ける。
                     分かれ道ごとの場面（叫ぶ・扉を直し終える・匂いを嗅ぎつける・行き止まり・硫黄がまとめて燃える）も通す。迷宮の生成を変えると、この指紋も変わる）を使う
tests/unit/mob-rand.test.mjs  生き物が初めて描かれる時に作って覚える見た目（眠った姿・不死の王の剣・古竜の宝・深みの主の灯り）と王の影の二つ目の姿が、それまでに見た目の乱数を何回引いたかで変わらないか
tests/unit/fight.test.mjs  詠唱と当たり・反応・ダメージ・プレイヤーの傷・照準と線・術の中身・結果の画面・プレイヤーと生き物の動きの単体テスト。たくさんの場合を作る fight-cases.mjs
                     （Node で本物の迷宮を生成し、表の全部の種類の生き物と、両手の武器・枠・特性・加護をいろいろにして、武器の種類ごとの詠唱・反応ごとの当たり・分かれ道ごとの場面・崩れた体の上限を越えるまで続けて倒す場面を通す。場面の初めに、たまるだけで読まない飛ぶ物・稲妻の跡・崩れた体を片付ける（呼ぶたびに取る状態の指紋を小さくするため）。
                     遅れて起きることと setTimeout は、時計を進めながらここで流す。偽の画面の部品 fakeDom・偽の setTimeout fakeTimers も。迷宮の生成を変えると、この指紋も変わる）を使う
tests/unit/step.test.mjs  詠唱と転がり・飛ぶ物と戦いの跡を進める処理・詠唱の声・剣の波を描く・火とガスと地面を進める処理・部屋の出来事と罠・神託所の手がかりの単体テスト。たくさんの場合を作る step-cases.mjs
                     （Node で本物の迷宮を生成し、両手の武器と特性と加護をいろいろにして、詠唱を始めて溜める・離す・溜めすぎる、転がる、的へ向いて撃った飛ぶ物を何歩も進める、状態異常・魔法の場・雨・毒の霧、
                     火とガス、部屋の出来事の種類ごと（火口の噴き上がりは最後まで）、罠の種類ごとの場面を通す。溶岩の流れる道に通れない所があれば、場合の前提が崩れたとして止まる。迷宮の生成を変えると、この指紋も変わる）を使う
tests/unit/pickup.test.mjs  足元の物を拾う処理・宝物庫の褒美と落石・立ち直りの光の粒・最深部（王の影）の単体テスト。たくさんの場合を作る pickup-cases.mjs
                     （Node で本物の迷宮を生成し、拾う物の種類ごとの物と生き物を置いて、拾える距離の内と外・番人が倒れる・鍛える・枠を開ける・癒す・開ける枠の数ごと・
                     番人が起きる・天井が崩れて石が当たる・光の粒が着く・王の影が二つ目の姿になり亡霊を呼ぶ、の場面を通す。迷宮の生成を変えると、この指紋も変わる）を使う
tests/unit/panels.test.mjs  レベルアップ・祭壇・メニューのパネルと、命の一歩 updateLife の単体テスト。たくさんの場合を作る panels-cases.mjs
                     （Node で本物の迷宮を生成し、祭壇の組の種類ごと（ルーン・主・鍛え・空の枠・癒し・番人のいる物）と生き物を置いて、レベルアップの画面（説明・開いてすぐのクリック・
                     恩恵とルーン・続けてもう一度・指の2回押し）・祭壇の画面（開く距離・やめる・右クリック・離れるまで開かない・止まっている間・選ぶ）・メニューの全部の項目と
                     確かめ待ちが4秒で戻る・タイトルに戻る・火の中で焼ける、の場面を通す。偽の画面の部品は、書いた HTML からボタンと説明の欄を読み取り、listener に偽のイベントを渡す。
                     新しい階・新しい探索・装備の画面の開け閉めは vi.mock で、呼んだ記録だけ取る物にする。迷宮の生成を変えると、この指紋も変わる）を使う
tests/unit/machines.test.mjs  掃除機と修復機の単体テスト。本物の階に壁で囲んだ区画を書き込み、壁の向こうの近い仕事より手前の行ける仕事を選ぶか・U字の壁の奥からも回り込むか・
                     向かう途中で道に火が回ると仕事を手放し、火が消えればまた向かうか・向かっている仕事をほかの物が先に片付けたら着く前に手放すか・2台が近くにいても、ほかの機械が向かっている仕事は選ばず別の仕事をするか・壁の無い所の仕事を今までどおりこなすかを、updateCritter を直に呼んで確かめる
tests/unit/lava.test.mjs  溶岩の流れ（火口の噴き上がりと部屋の出来事の流れ）と吹き飛ばしの単体テスト。Node で生成した火山の異界の階に、壁で囲んだ床の区画を書き込み、
                     生き物・出来事を置いて updateEvents・updateStatuses を直に呼ぶ（updateMonster は呼ばないので、生き物は置いた所から動かない）。溶岩に住む生き物のマスに流す・
                     重なる2つの火口がずれて噴き上がる・部屋の出来事の流れと噴き上がりが重なる・速さが 0 になるフレームに壁や溶岩へ入る・両側に溶岩がある・体の真ん中が溶岩に入っている、の場面
tests/unit/level.test.mjs  階を移る処理（newLevel・advance・checkEvents・die・newRun）と世界の組み立て（buildWorld・setFog・updateWater）の単体テスト。たくさんの場合を作る level-cases.mjs
                     （探索を始め、進む向きと場所と着く所を変えて階を移り、階段・門・穴・封じられた階段を踏み、死んで結果の画面のボタンを押す。three.js の物は Node でも本物を作り、
                     描画する部品だけ偽物。迷宮の生成を変えると、この指紋も変わる。単独で15秒ほど、ほかのテストと同時なら25秒ほど。ほとんどは本物の newLevel・buildWorld の時間）を使う
tests/unit/frost.test.mjs  凍る見た目の決まり：冷えを付ける chillMob（長い時だけ書き直す）・凍らせた水 drawFrozen（1マスに4×4、= を使わない、残り10秒からひびが縁の側から入る）
tests/unit/ailment.test.mjs  状態異常（燃える・毒・凍える）の見た目の決まり：頭の上の印 drawAilMarks（状態ごとに1つ、決まった順と文字、立てて、ほかの頭の上の印より上に横に並べる、残りが短いと瞬く。
                     かかっていない・倒れた・化けている物と、体が描かれない所（遠い・潜ったうなぎ・沈んだ沼の物・遠い茂みの中）には置かない）・体の色 ailK・tintCol（明るさを変えない、残りが短いと元へ戻る） ＋ 状態異常の粒（updateStatuses の ailFx。生き物と状態ごとの別の乱数の並びで引く）を出しても出さなくても、燃える・毒の傷が同じか（本物の階で2体を3秒）
tests/unit/traits.test.mjs  特性を名前で読む所（TL・tv・wTL）が、どれも特性の表（src/lib/runes.ts の TRAITS）にある名前か（src/lib/ の .ts を構文の木で調べる）
tests/unit/case-out.mjs  指紋の元の文を書き出す caseOut と、状態の指紋 stateFp（環境変数 AL_CASES_OUT がある時だけ、書き出し、状態を欄ごと・生き物ごとの指紋にする。tools/case-diff.mjs が使う）。
                     指紋を取るテストを足す時は、指紋を比べる行の前に caseOut('名前', 文) を置く
tests/unit/view.test.mjs  カメラから見て描く・調べる処理（生き物を描く・罠と鉄格子を描く・見た時の説明・灯りの揺らぎと灯りの配列・照準）の単体テスト。まわりの明かりの頭打ち（src/lib/lightmap.ts の LIT_MAX・litScale）で、生き物の体に足す明かりが強さ LIT_MAX を越えず、色の比を保つか（火が固まった所で体が白く飛ばないように）も。たくさんの場合を作る view-cases.mjs
                     （Node で本物の迷宮を生成し、全部の種類の生き物・罠・床の物・灯りの種類を足し、偽のカメラ（位置だけ）を物へ向ける。説明の分かれ道ごとの場面も通す。
                     迷宮の生成を変えると、この指紋も変わる）を使う
tests/unit/motes.test.mjs  粒子を動かす処理（塵・沼のガスの粒・川のさざ波・粒子と火の粉、GPU に渡す数）の単体テスト。たくさんの場合を作る motes-cases.mjs
                     （Node で本物の迷宮を生成し、降る物・川のマス・ガスの濃さ（境の値と上限に届く沼）・火の明かり・遠い塵や天井より上の塵・動き方ごとの粒子（尽きる物・数の上限の近く）を変えて、
                     何フレームか進める。迷宮の生成を変えると、この指紋も変わる）を使う ＋ 濃い沼でガスの粒が上限に届いても、プレイヤーに近い所から埋まるか ＋ 上限に届かない時は、ガスのあるマスごとに濃さどおりの数の粒が出るか
tests/unit/hints.test.mjs  方向の矢印・階の場所ごとの空気・床のルーンと置いてある物の光・術が飛ぶ道・詠唱の見た目・照準の文字の単体テスト。たくさんの場合を作る hints-cases.mjs
                     （Node で本物の迷宮を生成し、祭壇の組・台・主の褒美・宝物庫の褒美・空の枠・泉・墓・石碑を、矢印や描く距離の境の前後にも置き、分かれ道・階段までの距離・光線・飛ぶ物・生き物・
                     両手の武器と性質・溜め・付け替え・見たマス・矢印のキャンバスの大きさと画面の倍率・下の HUD の位置を変える。偽の描き手にした全部のことと照準の文字・後処理の uniform に書いた物も記録する。
                     迷宮の生成を変えると、この指紋も変わる）を使う
tests/unit/hands.test.mjs  手元の武器（形と色の表・弦を引く手・描く処理 drawViewWeapons）の単体テスト。たくさんの場合を作る hands-cases.mjs
                     （Node で本物の迷宮を生成し、壁・扉・マップの外へいろいろな距離で向け、画面の比・両手の武器・性質・詠唱・振る・撃った跳ね・速さと、描かずに戻る分かれ道を変える。
                     置いた文字と出した粒子を丸めずに記録する。迷宮の生成を変えると、この指紋も変わる）を使う
tests/unit/camera.test.mjs  霧と目の慣れ・岩の中かの単体テスト。たくさんの場合を作る camera-cases.mjs（Node で本物の迷宮を生成し、層の種類と洞窟の部屋・
                     近くの生き物と備品（溶岩・火口）・図鑑の目を合わせる段・目の高さを変える。偽の uniform を使う。迷宮の生成を変えると、この指紋も変わる）を使う ＋ 描かれない生き物（見えない・化けている・潜ったうなぎ・沼に沈んだ・3 より遠い茂みの中）を、目の慣れの明るさに数えないか ＋ bodyUnseen の境（うなぎ 0.08・沼 0.25・茂み 3）
tests/unit/gallery.test.mjs  見た物の記録・図鑑・試しの間の単体テスト。たくさんの場合を作る gallery-cases.mjs（Node で本物の迷宮を生成し、見た生き物・開発用モード・忘れられた獣の記録を変えて図鑑を開き、
                     生き物を切り替え、ホイール・ドラッグ・つまむ・向きと姿を止める・描くを混ぜて一歩ずつ進め、見た物を記録し、試しの間で的を倒して起こす。迷宮の生成を変えると、この指紋も変わる）を使う
tests/unit/loop.test.mjs  大きさとメインループ（src/lib/loop.ts）と描画の土台（src/lib/render.ts）の単体テスト。たくさんの場合を作る loop-cases.mjs（Node で本物の迷宮を生成し、tick を何十回も進めながら、
                     止める・階を移る・置いたカメラ・止めた段・余分に引く乱数・画面の大きさ・画質（遅いフレームを続けて下げ、効かずに戻す）・体力を変える。描画する部品・後処理・光のにじみは偽物。
                     tick はほとんどの処理を呼ぶので、それらを変えても、迷宮の生成を変えても、この指紋は変わる）を使う
tests/unit/minimap.test.mjs  ミニマップ（キャンバスの大きさと描く処理）の単体テスト ＋ 燃えている枯れ草と飾りのマスは火、燃え尽きた枯れ草は灰で描くか。たくさんの場合を作る minimap-cases.mjs（偽の描き手が、欄に書いた値と呼んだ関数を全部記録する。
                     Node で本物の迷宮を生成し、地面・液体・扉・火・灰・毒の霧・備品・床の物・罠・鉄格子・クモの巣・生き物を散らし、見たマスと今見えているマスとプレイヤーの位置を変える。
                     迷宮の生成を変えると、この指紋も変わる）を使う
tests/unit/screens.test.mjs  粒子と置く文字・頭の上の印・装備の画面の開け閉めと付け替えの詠唱・マウスを捕まえる・音量の単体テスト。たくさんの場合を作る screens-cases.mjs
                     （偽の画面の部品が、したことを記録する。マウスを捕まえる時の返し方も変える）を使う
tests/unit/intro.test.mjs  タイトルの画面・入力・開発用の命令（src/lib/intro.ts・input.ts・debug.ts）の単体テスト。たくさんの場合を作る intro-cases.mjs（偽の画面の部品が、innerHTML に書いたボタンと入力欄を読み取り、
                     click を親へ伝える。タイトルの用意・ボタン・シード・描き直し・[迷宮に入る]、キー・マウス・ホイール・離れる・隠れる・マウスを捕まえた知らせ・指の操作のボタンを乱数で混ぜる。
                     開発用の命令は、Node で本物の迷宮を生成し、dbg の全部の命令・F2 の画面とそのボタン・URL の指定を通す。ここで移さない処理は vi.mock で、呼んだ記録だけ取る。迷宮の生成を変えると、この指紋も変わる）を使う
tests/unit/bodies.test.ts  生き物の形の性質（点の座標が有限か・文字の番号が表の中か・眠った獣の形・深みの主の触手）と、src/lib/bodies/ の各生き物の形の指紋（形と、形を作る時に見た目の乱数を引く順番が、思わず変わっていないか）
tests/unit/bodies-legacy.test.mjs  形を選んで作る処理（buildForm と見た目の特徴）・まわりの飾りと王の影の変身・図鑑の見本の獣・忘れられた獣の記録の指紋（思わず変わっていないか）。
                     たくさんの場合を作る bodies-legacy-cases.mjs（全部の種類と主・古い形・年代記の獣の形、見た目の特徴を直接足す、まわりの飾りを何フレームか続けて呼ぶ、
                     偽の Web Audio と偽の localStorage）を使う。頭の上の印の高さ（src/lib/hud.ts の MARK_H と markHeight）が、表のどの種類でも体の一番上より 0.1 から 0.7 上か
                     （水から出入りする魚・ウナギ・クラーケン、主・忘れられた獣、印を出さない種類は除く）
tests/unit/auto.test.ts  自動で試す（src/lib/auto.ts）の URL の読み方と、台本の段の並び
tests/unit/diag-report.test.mjs  診断の記録の表（tools/diag-report.mjs）の単体テスト（メニューの押し方の数え方・画質の移り変わり・前と今の比べ方）
tests/unit/inline-all.test.mjs  Artifact 版の組み立て（inlineAll）が、JS と CSS を中に書き、壊れる形（</script・<!--・</style）・HTML の外に残るファイル・大きすぎる物を止めるか（出力の束の小さな偽物で）
tests/unit/build.test.mjs  組み立ての単体テスト：ソースマップを読む道具（tools/sourcemap.mjs）・公開用と同じ設定の Vite の組み立て（ソースマップを出力に残さない・組み立てた JS の関数の名前が src/lib の同じ場所に戻る・ホーム画面に置く宣言）・src/ にでたらめな比べる関数での並べ替えが無いか
tests/unit/modules.test.mjs  src/lib のどのモジュールも、単独で読めるか（読み込みが輪になって、まだ作っていない値を使っていないか。ファイルごとに別の Node で読む）
tests/unit/audio.test.mjs  音を鳴らす処理と詠唱の声（chantStart）の単体テスト（音を鳴らす所が見た目の乱数を引かないかを、src/ を構文の木で調べる sound-random-check.mjs も）。偽の Web Audio（fake-audio.mjs。作った部品・値・つなぎ方・鳴らす時刻を全部記録する。Node には Web Audio が無い）と、
                     たくさんの場合を作る audio-cases.mjs を使う
tests/glyphs.mjs     使う文字が、パネルのフォント（M PLUS 1 Code ＋ BIZ UDGothic の補い）に字形があるか（ブラウザ不要）
.oxlintrc.json       lint（Oxlint）の設定（エラー＝不具合、警告＝整理の候補）
.oxfmtrc.json        整形（Oxfmt）の設定。index.html と文書と生成物は整形しない
vitest.config.mjs    単体テスト（Vitest）の設定。テストは tests/unit/*.test.{mjs,ts}
package.json         スクリプトと依存。packageManager で pnpm の版を固定（pnpm@12.22.0）
pnpm-workspace.yaml  pnpm のサプライチェーン対策（公開24時間未満は入れない、信頼の低下を拒む、インストール時のスクリプトは承認制）
.node-version        Node の版（26.13.1）。CI・SessionStart hook・Cloudflare が読む
wrangler.jsonc       Cloudflare Workers（静的アセット）の設定。公開は dist/
.claude/settings.json  権限と hooks
.github/workflows/ci.yml  確かめるだけの CI。pnpm check（ジョブ static）と、ブラウザのテストと画面写真の比較
                     （ジョブ browser。3台のランナーに --shard で3分の1ずつ。Chromium は headless shell だけ入れる）を別のランナーで同時に走らせ、ジョブ check が結果をまとめる（ブランチの保護で必須にするのは check だけでよい）。どれも違えば失敗
.github/workflows/dependency-review.yml  PR で増える依存の脆弱性とライセンス
.github/workflows/codeql.yml  CodeQL（JavaScript の静的解析。PR と毎週）
.github/dependabot.yml  依存の更新の PR（Dependabot。毎週。公開から1日たった版だけ。three.js と Playwright は minor 以上を手で上げる）
docs/DESIGN.md       設計の全体、決めた方針、残っている課題
```
組み立ては Vite 8。入口は `src/index.html` → `src/main.js` → `src/lib/boot.ts`。公開物は `dist/index.html` と `dist/assets/index-<hash>.js`。
- Vite（Rolldown）は TypeScript の型を外し、JS を書き直して出す（字下げ・引用符・`undefined`→`void 0` など。縮めはしない。コメントは `/** */` の物と、ファイルの境の印 `// src/lib/….ts` だけ残る）。使っていないコードは消え、一部の数や文字列の定数は使う所に値で書き込まれる（Rolldown の既定）。なので、組み立てた JS の行は元のファイルと違う。
  場所はソースマップで戻す。ソースマップは**公開しない**ので、出力には残さず `.build/maps/<mode>/` に移している（privateMaps）。
- 開発用サーバー（`pnpm dev`）は、src/ が変わるとページを読み直す（ゲームは HMR に対応していない）。テスト用モード（`?test=1`）は時計が止まっていて
  Vite の読み直し（setTimeout を使う）が動かないので、src/main.js が、開発用サーバーの時だけ「すぐ読み直す」処理を置いている。
- Artifact 版（`--mode artifact`）は、公開用と同じ組み立ての、フォントを CSS の data URI にし（`assetsInlineLimit`）、JS と CSS を `index.html` の中に書き込んだ物（inlineAll）。
  Artifact は外から読める物が決まっていて、同じ所に置いたファイルを読めるかは決まりに無いため、HTML 1つにしている（約7MB）。ソースマップは出さない（中に書くと行が合わない）。
`dist/` と `.build/` は生成物なので git に入れない。直接編集もしない（権限で止めている）。

## 保存データ（localStorage）
`al_meta`（伝承・解放・墓・試練・マウスと指それぞれで始めの案内を出したか）、`al_book`（魔導書：記した反応）、`al_beasts`（忘れられた獣）、
`al_runes`（見たルーン）、`al_seen`（見た生き物）、`al_look`（指で遊ぶ時の見回す速さの段）、`al_snd`（音量の段）、`al_dev`（開発用モード）

## 用意の順番
ページの用意は src/lib/boot.ts の boot が順に行う（テスト用モードの時計と乱数の入れ替え `installTestMode` → エラーを出す所 `ui.errEl` → `autoGuard` → タイトルのロゴ `buildLogo` →
  描画の部品 `initRenderer`（WebGL を作れなければ、ここでやめる）→ 表に見た目を書き足す `addLooks` → ミニマップ `ui.mapC`・`ui.mctx`・伝言の1秒ごとの描き直し・タイトルの画面 `ui.introEl` →
  指の土台 `initPointer`（マウスとキーの処理より先に登録する）→ タイトル `initIntro`（`saved.META`・`saved.DEVALL` を読む）→ マウスとキー `initInput` → 探索のシード `adv.runSeed` →
  魔導書 `saved.BOOK` → 方向の矢印 `ui.arrowCv`・`ui.arrowCtx`・下の HUD `ui.hotbarEl`・照準の文字 `ui.crossEl` → 開発用の命令 `initDbg` → `saved.SEEN`・`saved.RSEEN` と試しの間の的の種類 →
  音量の段 `loadSndLevel` → 見た時の説明を出す所 `ui.lookEl` → resize を受ける → `initTestApi` → `start`）。Math.random を引く物は、入れ替えより後に作る。
  状態の入れ物（src/lib/state.ts）は先に読まれるので TDZ にはならないが、本当の初めの値をその場の代入で入れている欄（上の boot の欄と、描く画面 `gfx.canvas`・カメラ `gfx.camera`・マスの絵 `gfx.cellTex`・
  場面 `gfx.scene`・描画する部品 `gfx.renderer`・分け合う値 `gfx.U`・後処理 `gfx.finalPass`・描く細かさ `gfx.pixelRatio`・後処理をつなぐ部品 `gfx.composer`・光のにじみ `gfx.bloom`・
  置いた文字の形と属性 `gfx.dynGeo`・`gfx.aPos`・`gfx.aCol`・`gfx.aPar` は initRenderer、文字の部品 `gfx.staticMat`・`gfx.occMat`・`gfx.dynMat`・`gfx.ptMat` は start が呼ぶ init、
  水面の絵 `gfx.waterTex`・`gfx.waterLTex` は init が呼ぶ src/lib/render.ts の makeWater）は、それより前に読むと、止まらずに黙って仮の値（カメラは位置 0,0,0 の仮の物（行列は単位行列で、
  updateProjectionMatrix・updateMatrixWorld は何もしない）、描く細かさは 1、描く画面と three.js の物は null か undefined、マスの絵は needsUpdate だけの物、
  `ui.lookEl`・`ui.introEl`・`ui.mapC`・`ui.mctx`・`ui.arrowCv`・`ui.arrowCtx`・`ui.hotbarEl`・`ui.crossEl` は null）になる。
