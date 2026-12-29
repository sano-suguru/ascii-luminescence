// ほかのモジュールが参照を持つので、入れ物を丸ごと差し替えずに欄を更新する。
import { must } from './array.ts';
import { type MonsterType } from './creatures.ts';
import {
  type BranchPlace,
  type Fixture,
  type InterPlace,
  type Item,
  type Level,
  type LevelLight,
  type RealmPlace,
  type Web,
} from './generate.ts';
import { META_DEF, type Meta } from './progress.ts';
import type { Recital } from './oracle.ts';
import { type History } from './history.ts';
import type { HandsSnap, Spec } from './gear.ts';
import type { LoreResult } from './results.ts';
import type { Debris } from './debris.ts';
import type { Act } from './acts.ts';
import type { FoeShot } from './foeshots.ts';
import type { Body, Glyph } from './bodies/kit.ts';
import { type Rune } from './runes.ts';
import type {
  Box3,
  BufferAttribute,
  BufferGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  DataTexture,
  Mesh,
  Scene,
  ShaderMaterial,
  Texture,
  WebGLRenderer,
} from 'three';
import { Euler, Matrix4, Vector3 } from 'three';
import type { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { QualityRun } from './quality.ts';
import { DUST_COUNT } from './shaders.ts';
import {
  type Layout,
  CELL_COUNT,
  MAX_DYNAMIC_LIGHTS,
  MAX_FOOT_SHADOWS,
  MAX_BODY_SHADOWS,
  MAX_STATIC_LIGHTS,
  CELL_ROWS,
  MAP_WIDTH,
} from './world.ts';
import type { Ember, Note, Trace, World } from './wire.ts';

/** 稲妻の光り（灯りの1つとして描く。t は残りの秒。900 より大きいと消えない） */
export interface ZapFlash {
  x: number;
  y: number;
  z: number;
  col: readonly number[];
  t: number;
  r: number;
}

export const TEST = (() => {
  try {
    return new URLSearchParams(location.search).get('test') === '1';
  } catch {
    return false;
  }
})();

/** advance は仮想時間内のタイマーも発火させる。実時間で待つ場合は realTimeout を使う。 */
export interface TestClock {
  advance(ms: number): void;
  realTimeout: (fn: () => void, ms: number) => number;
}
export interface Clock {
  // 探索を始め直してもリセットしない。溜めやヒットストップ中は実時間より遅く進む。
  gameTimeSeconds: number;
  // 描画を省いた更新も乱数の再現に数える。
  tickCount: number;
  lastFrameSeconds: number;
  visibilityElapsedSeconds: number;
  minimapElapsedSeconds: number;
  sampleSeconds: number;
  sampledFrameCount: number;
  warmupSeconds: number;
  testClock: TestClock | null;
  testBootStatus: boolean | string;
}
export const clock: Clock = {
  gameTimeSeconds: 0,
  tickCount: 0,
  lastFrameSeconds: 0,
  visibilityElapsedSeconds: 0,
  minimapElapsedSeconds: 0,
  sampleSeconds: 0,
  sampledFrameCount: 0,
  warmupSeconds: 0,
  testClock: null,
  testBootStatus: false,
};
export const TEST_STEP_SECONDS = 1 / 30;
export const testFrames: { remaining: number; resolve: (() => void) | null } = { remaining: 0, resolve: null };
export const tickNoise = { extraDraws: 0 };
export const skipPhases = new Set<string>();

/** expo は目の慣れによる露出、ambK は場所による明るさの補正。slowFx は詠唱中の演出の強さ（0 から 1）。 */
export interface Vfx {
  shake: number;
  flash: number;
  hurtFlash: number;
  /** 攻撃の方向は右が x、前が y。強さは 0 から 1、方向が無ければ 0。 */
  hurtX: number;
  hurtY: number;
  hpFlash: number;
  zapFlash: ZapFlash | null;
  expo: number;
  /** 周囲の明るさに目が慣れた時の露出。 */
  expoT: number;
  ambK: number;
  slowFx: number;
}
export const vfx: Vfx = {
  shake: 0,
  flash: 0,
  hurtFlash: 0,
  hurtX: 0,
  hurtY: 0,
  hpFlash: 0,
  zapFlash: null,
  expo: 1.1,
  expoT: 1.1,
  ambK: 1,
  slowFx: 0,
};

/** 忘れられた獣・主・王の影には図鑑専用の種類がある。 */
export interface GalleryEntry {
  key: string;
  ty: MonsterType;
}
/** dir はカメラを向ける開けた向き、far はその向きに床が続く距離。 */
export interface GalleryRoom {
  cx: number;
  cz: number;
  x: number;
  z: number;
  dir?: number;
  far?: number;
}
/** 図鑑のカメラ（プレイヤーが動かす view と、__test.galleryShow が止める fix の共通の欄） */
export interface GalleryCamera {
  /** 寄る・引く（距離を 1/zoom 倍） */
  zoom: number;
  /** 見下ろす角度（null：図鑑が生き物の大きさから決める高さ） */
  pitch: number | null;
  /** 見下ろし開始時の距離を 1 とする。 */
  stretch?: number;
  /** 寄った時に止まる球を数えた形と、見ている点の高さと、球の半径 */
  bodyFor?: Body;
  bodyAt?: number;
  bodyR?: number;
  /** 体の高さの真ん中（見ている点からの高さ） */
  midOff?: number;
}
/** __test.galleryShow が止める向きと姿 */
export interface GalleryFix extends GalleryCamera {
  /** 向き（0 でこちらを向く） */
  yaw: number;
  /** 'stand'・'walk'・'sleep' */
  pose: string;
  /** 体の高さの真ん中を画面の真ん中に写すか */
  center: boolean;
}
export interface GalleryView extends GalleryCamera {
  /** 最後に動かした時の g.t */
  t: number;
  /** なめらかに動かしている、見ている点の高さと距離 */
  aimS: number | undefined;
  rS: number | undefined;
  /** 体の高さの真ん中を数えた形 */
  midFor?: Body;
}
export interface GalleryDummy {
  k: string;
  x: number;
  z: number;
  m?: Mob;
  respawn?: number;
}
export interface Gallery {
  mode: 'beast' | 'range';
  /** 部屋（作る前に ui.gallery を入れるので、作るまでは null） */
  room?: GalleryRoom | null;
  /** 図鑑：見せる一覧と、図鑑の全部の数・今の番号・出している生き物・出してからの秒 */
  list?: GalleryEntry[];
  all?: number;
  idx?: number;
  m?: Mob | null;
  t?: number;
  /** 図鑑を開いた時の備品と灯り（生き物を出すたびに戻す） */
  still?: { fixtures: Fixture[]; lights: LevelLight[] };
  /** 止めた向きと姿（__test.galleryShow だけ）と、プレイヤーが動かすカメラ */
  fix?: GalleryFix | null;
  view?: GalleryView | null;
  /** マウスで回している間（押した所） */
  drag?: { x: number; y: number } | null;
  /** 今のカメラが見ている点の高さ・距離・角度・見ている点からの距離の割合 */
  aimY?: number | undefined;
  rNow?: number | undefined;
  tiltNow?: number;
  stretchNow?: number;
  /** 出している生き物の見た目の乱数の並び */
  rnd?: () => number;
  /** 水に住む生き物か（水のさざ波を描く） */
  water?: boolean;
  /** 今出している説明が眠っている時の物か */
  shownSleep?: boolean;
  /** 高さが足りない画面では枠を左に置く。 */
  side?: boolean;
  /** 図鑑での体の大きさ。 */
  span?: number;
  /** 試しの間の的 */
  dummies?: GalleryDummy[];
  /** 1 はカメラの配置待ち、2 は次の更新で露出と霧を即時に合わせる。 */
  settle?: number;
}
export type LevelUpOption = { kind: 'bless'; k: string } | { kind: 'rune'; ru: Rune };
export interface Ui {
  /** 探索が始まったか（タイトルの画面を閉じたか） */
  started: boolean;
  invOpen: boolean;
  menuOpen: boolean;
  helpOn: boolean;
  /** マウスを捕まえているか（ポインタロック） */
  locked: boolean;
  /** このページで一度でもマウスを捕まえられたか（それからは、続けて3回失敗するまで、捕まえられないとは決めない） */
  lockedOnce: boolean;
  /** 最後に捕まえてから、捕まえようとした回数（捕まえると0に戻る。外れてから1.5秒の間の分は数えない） */
  lockTries: number;
  /** マウスが最後に外れた時刻（performance.now の値） */
  unlockedAt: number;
  /** Esc のキーを処理している間か（その間は tryLock が捕まえにいかない） */
  escKey: boolean;
  errEl: HTMLElement | null;
  /** マウスを捕まえていない時に、描く画面を押してドラッグしているか と、前のマウスの位置（見回す） */
  dragging: boolean;
  lastMouseX: number;
  lastMouseY: number;
  /** タイトルの画面に出している物（'main'：タイトル、'unlock'：解放の画面） */
  introMode: 'main' | 'folio' | 'unlock' | 'set' | 'world' | 'lic';
  /** ［自分の記録を消す］を押した後の、ボタンに出す一言 */
  forget: string;
  /** タッチ操作中はポインタをロックしない。 */
  touch: boolean;
  /** 最後に使った入力機器にボタン表示とポインタロックを合わせる。 */
  pad: boolean;
  /** パッドがつながっているか（設定の画面に、パッドの設定を出す） */
  padOn: boolean;
  /** ボタンの呼び名を決める。 */
  padKind: 'xbox' | 'ps' | 'nin' | 'deck';
  /** 結果の画面を描き直す処理（遊び方が変わった時に、ボタンの表示を書き直す。無ければ null） */
  endDraw: (() => void) | null;
  /** 縦持ちの案内中は探索を止める。 */
  portrait: boolean;
  /** 一度有効にしたら、無効に戻してもページを閉じるまで設定を表示する。 */
  devSeen: boolean;
  /** Artifact の持ち主だけが実機診断を記録できる。 */
  owner: boolean;
  /** タップ1回目は選択、同じ項目の2回目で確定。 */
  tapArm: string;
  /** レベルアップの画面 */
  lvlOpen: boolean;
  /** 画面を開いた直後の誤入力と、前の画面のタップを除く。 */
  levelUpOpenedAtMs: number;
  lvlOpts: LevelUpOption[];
  /** 祭壇の画面 */
  altarOpen: boolean;
  /** 祭壇の画面を開いた時刻（performance.now の値。指で選ぶ時の、開くたびに変わる鍵 confirmTap） */
  altarOpenedAtMs: number;
  /** その場で閉じた祭壇は離れるまで開き直さない。 */
  altarDismissed: string | null;
  /** 今いる近くの、灯った祭壇の組（祭壇の真ん中の台から1.5より近い時。無ければ null。祭壇の画面が開いている間は、開いた時の組のまま） */
  altarNear: string | null;
  /** 装備の画面で選んでいるルーン（袋から選んだ物か、手の枠 h・s から選んだ物。無ければ null） */
  packSel: { ru: Rune; from: 'bag' } | { ru: Rune; from: 'slot'; h: 'L' | 'R' | 'B'; s: string } | null;
  /** 装備の画面で、マウスを乗せているルーン（下の説明の5行に出す） */
  packHover: Rune | null;
  /** 装備の画面で、袋のルーンを最後に押した時（ルーンの番号 u と時刻 t。続けて押すと、自動ではめる） */
  packClick: { u: number; t: number };
  /** 装備の画面の袋の、種類ごとの今のページと、ページの数 */
  bagPage: Record<string, number>;
  bagPageN: Record<string, number>;
  /** 群れ（'g' と群れの番号）か1体（'m' と並びの番号）ごとに、「気づいた」の伝言を出したゲームの時刻（同じ群れには12秒あける） */
  noticeMsgT: Record<string, number>;
  /** 画面の下の一言（同じ時は書き直さない） */
  hintHTML: string;
  /** 古いタイマーが新しい案内を消さないための番号。 */
  hintSeq: number;
  /** 空文字はメニューの一覧。 */
  menuPage: string;
  /** タイトルの画面で選んだ、始める深さ（開発用モードの「開始する層」。ふだんは 1） */
  startDepth: number;
  introEl: HTMLElement | null;
  minimapCanvas: HTMLCanvasElement | null;
  minimapContext: CanvasRenderingContext2D | null;
  arrowCanvas: HTMLCanvasElement | null;
  arrowCtx: CanvasRenderingContext2D | null;
  /** 方向の矢印を前のフレームに描いたか（描いた時だけ消す） */
  arrowsDrawn: boolean;
  /** 同じ内容で DOM を再描画しないための鍵。 */
  crossKey: string;
  /** メニューの「タイトルへ」「新しい探索」の、もう一度押して確かめる待ちが終わる時刻（待っていなければ 0） */
  titleArm: number;
  newRunArm: number;
  /** タイトルの［迷宮に入る］の、もう一度押して確かめる待ちが終わる時刻（保存してある探索がある時。待っていなければ 0） */
  restartConfirmUntilMs: number;
  /** デバッグの画面（F2） */
  dbgOpen: boolean;
  /** 年代記の画面 */
  chronOn: boolean;
  /** 表示の量（0：全部、1：少し、2：なし） */
  uiMode: number;
  /** 速さの表示 */
  perfOn: boolean;
  /** 図鑑の獣を見ている間・試しの間の状態（どちらでもなければ null） */
  gallery: Gallery | null;
  secondsUntilSeenCheck: number;
  /** マウスを捕まえられないと決めたか（決めた後は捕まえようとしない。捕まえていない時は、ドラッグで視点を動かし、Esc でメニューを開く） */
  plFailed: boolean;
  /** 装備の画面を開けた時の両手（handsKey の key と、写し snap）。閉じた時に変わっていれば、付け替えの詠唱をする。閉じている間は null */
  packSnap: { key: string; snap: HandsSnap } | null;
  aimMon: Mob | null;
  /** 視界の次の更新を待つ間に、説明が古くなったか。 */
  lookChanged: (() => boolean) | null;
  /** 視線を動かすたびに説明が切り替わらないよう、同じ対象を見続けてから表示する。 */
  lookPend: string;
  lookPendT: number;
  lookHTML: string;
  lookEl: HTMLElement | null;
  crossEl: HTMLElement | null;
  /** 同じ案内が続かないよう、最後に出したゲーム時刻を覚える。 */
  fleeMsgT: number;
  shriekMsgT: number;
  /** 盾と光の矢の案内も、それぞれ間隔を空ける。 */
  clangMsgT: number;
  shotDodgeMsgT: number;
  shotHitMsgT: number;
  /** 斬り返しの案内を最後に出したゲーム時刻。 */
  shotParryMsgT: number;
  /** 草を食べる生き物が灯りに驚いた伝言を出したか（探索の間に一度だけ） */
  grazeMsg: boolean;
  /** 照準の探索結果は短時間再利用する。 */
  targetCheckedAtSeconds: number;
  crossMon: Mob | null;
  /** 墓に遺す物の選択で 0 は何も遺さない。 */
  graveCands: Rune[];
  graveSel: number;
  /** 開発用：ダメージを受けない（dbg.god） */
  godMode: boolean;
  /** 背の高い茂みに入った伝言を出したか（階ごとに戻す） */
  tallMsg: boolean;
}
export const ui: Ui = {
  started: false,
  invOpen: false,
  menuOpen: false,
  helpOn: false,
  locked: false,
  lockedOnce: false,
  lockTries: 0,
  unlockedAt: -1e9,
  escKey: false,
  errEl: null,
  dragging: false,
  lastMouseX: 0,
  lastMouseY: 0,
  introMode: 'main',
  forget: '',
  touch: false,
  pad: false,
  padOn: false,
  padKind: 'xbox',
  endDraw: null,
  portrait: false,
  devSeen: false,
  owner: false,
  tapArm: '',
  lvlOpen: false,
  levelUpOpenedAtMs: 0,
  lvlOpts: [],
  altarOpen: false,
  altarOpenedAtMs: 0,
  altarDismissed: null,
  altarNear: null,
  packSel: null,
  packHover: null,
  packClick: { u: 0, t: 0 },
  bagPage: { atk: 0, elem: 0, trig: 0 },
  bagPageN: { atk: 1, elem: 1, trig: 1 },
  noticeMsgT: {},
  hintHTML: '',
  hintSeq: 0,
  menuPage: '',
  startDepth: 1,
  introEl: null,
  minimapCanvas: null,
  minimapContext: null,
  arrowCanvas: null,
  arrowCtx: null,
  arrowsDrawn: false,
  crossKey: '',
  titleArm: 0,
  newRunArm: 0,
  restartConfirmUntilMs: 0,
  dbgOpen: false,
  chronOn: false,
  uiMode: 0,
  perfOn: false,
  gallery: null,
  secondsUntilSeenCheck: 0,
  plFailed: false,
  packSnap: null,
  aimMon: null,
  lookChanged: null,
  lookPend: '',
  lookPendT: 0,
  lookHTML: '',
  lookEl: null,
  crossEl: null,
  fleeMsgT: -10,
  clangMsgT: -10,
  shotDodgeMsgT: -10,
  shotHitMsgT: -10,
  shotParryMsgT: -10,
  shriekMsgT: -99,
  grazeMsg: false,
  targetCheckedAtSeconds: 0,
  crossMon: null,
  graveCands: [],
  graveSel: 0,
  godMode: false,
  tallMsg: false,
};

/** pending は、まだ選んでいない加護の数。strata は入った層。 */
export interface LevelProgress {
  n: number;
  exp: number;
  pending: number;
  bless: Record<string, number>;
  strata: Set<string>;
  /** 最初の選択だけ、それまでの行動を考慮する。 */
  firstDone?: boolean;
}
export interface RunStats {
  kills: number;
  startedAtSeconds: number;
  /** この探索で新しく記録した忘れられた獣の数 */
  beastsNew?: number;
  maxDepth?: number;
  initialReactionCount?: number;
  cause?: string;
  loreRes?: LoreResult;
}
export interface RunState {
  /** 取得済みの物と倒した敵の番号を保つ。0 は寄り道の追加前、1 は中庭の追加前、2 は入り江の追加前、3 は支道の配置を独立させる前、4 は主の足場、5 は廃墟と砦の柱を見直す前。未指定は新しく始めた探索。 */
  layout?: Layout;
  rubbings?: import('./rubbings.ts').Rubbing[];
  trades?: import('./workshops.ts').Trade[];
  lanterns?: Record<string, import('./lanterns.ts').Lanterns>;
  startChosen: boolean;
  altar1: boolean;
  taken: Set<string>;
  lordsDone: Set<string>;
  /** 開いた体の枠の数（0 から 2） */
  bodyOpen?: number;
  /** 再訪時の復活を防ぐ。階のシードと生成順で初期配置の敵を識別する。 */
  slain?: Set<string>;
  /** 枠の選択を保留している祭壇の組。離れるか次の枠を拾うと確定する。 */
  slotPend?: string | null;
  /** 別の階に置いてきた追加アイテム。戻った分は階の持ち物に移し、ここから除く。 */
  left?: Record<string, Item[]>;
}
export interface AdventureState {
  /** テスト用の乱数に切り替わるまでシードを決めない。 */
  runSeed: number;
  progress: LevelProgress;
  dead: boolean;
  runStats: RunStats;
  runState: RunState;
  runTrials: string[];
  maxHp: number;
  won: boolean;
  /** 表示している体力（変わった時だけ描き直すため） */
  hpShown: number;
  /** 年代記は迷宮の生成時に確定する。 */
  history: History | null;
  historySeed: number;
  /** 同じ探索で祭壇の組が重複しないようにする。 */
  slotPairSequence: number;
  /** 連射の散らばりと星の柱の位置を再現するため、シードの変更時にリセットする。 */
  shotSequence: number;
  /** 「同じ世界」の探索なら、その週の番号（ふだんの探索では無い） */
  week?: number | undefined;
  /** 「同じ世界」で済ませた事（経験を受け取った残り火 'l12'・討った残り火 'd12'・遺した物を受け取った場所 'gd3'・「助かった」を付けた書き置き 't5'） */
  echo?: Set<string> | undefined;
}
export const adventure: AdventureState = {
  runSeed: 0,
  progress: { n: 1, exp: 0, pending: 0, bless: {}, strata: new Set() },
  dead: false,
  runStats: { kills: 0, startedAtSeconds: 0 },
  runState: { startChosen: false, altar1: false, taken: new Set(), lordsDone: new Set() },
  runTrials: [],
  maxHp: 40,
  won: false,
  hpShown: -1,
  history: null,
  historySeed: -1,
  slotPairSequence: 0,
  shotSequence: 0,
};

export function elapsedRunSeconds(): number {
  return clock.gameTimeSeconds - adventure.runStats.startedAtSeconds;
}

/** 今いる場所に残っている残り火（跡は、近づいた時に読む。asked は、もう頼んだか） */
export interface HereEmber extends Ember {
  x: number;
  z: number;
  trace: Trace | null;
  asked: boolean;
  /** 幻を、今どこまで再生したか（秒）。離れている間は進まない */
  play: number;
}
export interface HereNote extends Note {
  x: number;
  z: number;
}
export interface OnlineState {
  /** つなぐか。null は、まだ選んでいない（何も送らず、問い合わせない） */
  consent: boolean | null;
  /** まだ試していない・つながった・つながらない */
  connection: 'idle' | 'ok' | 'down';
  /** 続けて失敗した数と、次に試してよい時刻（本物の時計のミリ秒） */
  consecutiveFailures: number;
  retryAtMs: number;
  loadingWorld: boolean;
  world: World | null;
  worldLoadedAtMs: number;
  /** 自分が受け取った「助かった」と、自分の残り火を討ってもらった数 */
  thanks: number;
  avenged: number;
  /** 今の階の形の指紋と、今の階に残っている物 */
  shape: number;
  embers: HereEmber[];
  notes: HereNote[];
  /** 残り火から出た仇 */
  foe: { m: Mob; id: number } | null;
  /** 残り火に触れて、討つと誓った物：その階に初めからいる主など（討てば、その残り火が報われる） */
  vows: { m: Mob; id: number }[];
  /** 足元の書き置き */
  nearbyNote: HereNote | null;
  /** これから残す書き置きの、文と言葉の番号 */
  noteDraft: { t: number; w: number };
}
export const onlineState: OnlineState = {
  consent: null,
  connection: 'idle',
  consecutiveFailures: 0,
  retryAtMs: 0,
  loadingWorld: false,
  world: null,
  worldLoadedAtMs: 0,
  thanks: 0,
  avenged: 0,
  shape: 0,
  embers: [],
  notes: [],
  foe: null,
  vows: [],
  nearbyNote: null,
  noteDraft: { t: 0, w: 0 },
};

export const thumb: {
  /** スティックの倒し具合（アナログの時だけ。左右 x・前後 y、どちらも -1 から 1。前が -y。無ければ null で、キー WASD を使う） */
  stick: [number, number] | null;
} = { stick: null };

export interface Player {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  pitch: number;
  bob: number;
  eye: number;
  hp: number;
  /** 取り戻せる体力（受けたダメージの一部。攻撃を当てると戻る） */
  rally?: number;
  /** 立ち止まっている秒と、最後に辺りを調べたマス（立ち止まると、隠された罠や化けた生き物が見つかる） */
  stillT: number;
  searchedAt: number;
  /** 一度の転がりで同じ敵に二度当たらないようにする。t は経過秒数。 */
  roll?: { t: number; dx: number; dz: number; hit?: Set<Mob> } | null;
  /** 護符の効果。runT は走った秒数、ほかは効果が切れるか回復するゲーム時刻。 */
  runT?: number;
  runEnd?: number;
  runHit?: number;
  wardAt?: number;
  /** 武器を振った残りの秒（0.22 から減る）と、振りの線の色（無ければ決まった色）、波を撃つ途中か（その間は振りの線を描かない） */
  swing?: number;
  swingCol?: readonly number[] | undefined;
  swingWave?: boolean;
  /** 網にかかっている残り秒数。 */
  netT?: number;
  /** 凍る息で足が鈍る残り秒数。 */
  numbT?: number;
  /** 最後に移動を阻んだ物。 */
  blockType: string;
  /** 取り戻せる体力が戻る速さ（1秒あたり） */
  rallyRate?: number;
  /** 最後にダメージを受けたゲームの時刻 */
  lastHurt?: number;
  /** 攻撃の後の立ち直りの残りの秒（その間は次の攻撃ができない） */
  recover?: number;
  /** 加護の効く間：反撃（ctrUntil）・持ち替えの直後（swapEdgeUntil）・倒した勢い（momUntil）・素早い詠唱（qcUntil）のゲームの時刻 */
  ctrUntil?: number;
  swapEdgeUntil?: number;
  momUntil?: number;
  qcUntil?: number;
  /** 突進（経った秒 t・かかる秒 dur・向き dx・dz・速さ sp と、突進の間に切る物 cut） */
  lunge?: Lunge | null;
  /** 次に転がれるまでの秒 */
  rollCd?: number;
  /** 水を歩いた時の水しぶきの溜め */
  splash?: number;
  /** 足音の溜め（地面を歩いた道のり。歩幅を越えると足音を鳴らす）と、次が右足か */
  step?: number;
  stepR?: boolean;
  /** 落ちて次の階へ行く途中（着いた時に落下のダメージ） */
  fall?: boolean;
  /** 炎の上にいた秒（0.5 秒ごとにダメージ） */
  fireT?: number;
  /** 火の中に続けている秒 */
  burnT?: number;
  /** 最後にいたマス（マスが変わった時だけ、茂みと硫黄を調べる） */
  lastCell?: number;
}
/** 突進の sp は速さ、cut.sp は術。cut.link は切った時に立ち直るかどうか。 */
export interface Lunge {
  t: number;
  dur: number;
  dx: number;
  dz: number;
  sp: number;
  cut: { sp: Spec; hit: Set<Mob>; w: number; dK: number; link: boolean };
}
export const player: Player = {
  x: 0,
  z: 0,
  vx: 0,
  vz: 0,
  yaw: 0,
  pitch: -0.04,
  bob: 0,
  eye: 1.62,
  hp: 40,
  stillT: 0,
  searchedAt: -1,
  blockType: '',
};

/** Hand は枠だけを扱う。こちらは装備中の武器と性質・発動のルーンも持つ。 */
export interface HandState {
  atk: Rune | null;
  slots: (Rune | null)[];
  slotN: number;
  turn: number;
  /** 次に放つ性質と発動のルーン（両手持ちの時は、実際に使う手の物を写す。無い時は null か undefined） */
  elem: Rune | null | undefined;
  trig: Rune | null | undefined;
}
export interface Hands {
  L: HandState;
  R: HandState;
  B: { b0: Rune | null; b1: Rune | null };
}
export interface CastState {
  h: 'L' | 'R';
  t: number;
  need: number;
  full: boolean;
  hold: number;
  beam: boolean;
  firing: boolean;
  tick: number;
  beamT: number;
  /** 詠唱中の音節番号。 */
  syl?: number;
  /** 今の音節が鳴った時刻（詠唱の見た目が、鳴った直後だけ文字を光らせる） */
  sylT?: number;
}
export interface SwapState {
  t: number;
  dur: number;
  snap: HandsSnap;
  last: number;
}
/** atk と slots は持ち物の uid。空きは 0。 */
export interface Build {
  L: { atk: number; slots: number[] };
  R: { atk: number; slots: number[] };
}
/** n は #hint の番号。walked は距離、ran は秒数。shot は教えていた攻撃を実際に放ったか。 */
export interface Guide {
  id: string;
  t: number;
  n: number;
  gap: number;
  walked: number;
  ran: number;
  shot: boolean;
  x: number;
  z: number;
}
export const guide: Guide = { id: '', t: 0, n: 0, gap: 1.2, walked: 0, ran: 0, shot: false, x: 0, z: 0 };

export interface Gear {
  /** 両手。探索が始まるまでは null */
  hands: Hands | null;
  /** 持ち物のルーン */
  bag: Rune[];
  castSt: CastState | null;
  /** 詠唱待ちの手はボタンを押した順に扱う。 */
  want: ('L' | 'R')[];
  swapSt: SwapState | null;
  builds: (Build | null)[];
  /** 今の組み合わせ（-1 はどれでもない） */
  buildIdx: number;
  /** 同じ探索内でルーンを識別する連番。 */
  runeUid: number;
  humNode: ChantVoice | null;
}
export interface ChantVoice {
  tick(k: number, isFull: boolean): void;
  stop(): void;
}
export const gear: Gear = {
  hands: null,
  bag: [],
  castSt: null,
  want: [],
  swapSt: null,
  builds: [null, null],
  buildIdx: -1,
  runeUid: 1,
  humNode: null,
};

/** 階を移るたびに作り直す。匂いとガスは火とは別に初期化する。 */
export interface Blaze {
  /** マスごとの火の強さ */
  fire: Float32Array;
  /** マスごとの燃える物の量 */
  fuel: Float32Array;
  /** 燃え尽きて灰になったか */
  burnt: Uint8Array;
  /** マスごとの変わり方の種類（0：何も無い、20：踏まれた背の高い草や茸、30：食べられた光る苔、50：水になった、70：溶岩が流れ出した、100：動き出した像、200：崩れて崖になった床） */
  cellFlag: Uint8Array;
  /** マスごとの火の明かり */
  fireLight: Float32Array;
  /** プレイヤーの匂い（付いた時のゲームの時刻。0は匂い無し。猟犬が追う） */
  scent: Float32Array;
  /** 燃えているマスの一覧 */
  burning: number[];
  /** どこかにガスがあるか */
  gasAny: boolean;
  /** 溶けるまでの秒数と、解凍後に戻す液体と床。 */
  frozen: Map<number, { t: number; liq: number; surf: number }>;
  /** 踏み分けたマスとそのゲーム時刻。 */
  trampled: [number, number][];
  /** 燃えるガスが触れると発火するマス。 */
  fireSrc: number[];
  /** 沼のガスが爆ぜた伝言を最後に出したゲームの時刻（3秒あける） */
  lastBoom: number;
  /** ガスの拡散計算用。 */
  gasTmp: Float32Array;
  /** 沼のマスごとの、次にガスを出してよいゲームの時刻（近くで爆ぜた後、しばらく出さない） */
  bogRest: Float32Array;
  /** 硫黄の回復までの経過秒数。 */
  brimT: number;
}
export const blaze: Blaze = {
  fire: new Float32Array(CELL_COUNT),
  fuel: new Float32Array(CELL_COUNT),
  burnt: new Uint8Array(CELL_COUNT),
  cellFlag: new Uint8Array(CELL_COUNT),
  fireLight: new Float32Array(CELL_COUNT),
  scent: new Float32Array(CELL_COUNT),
  burning: [],
  gasAny: false,
  frozen: new Map(),
  trampled: [],
  fireSrc: [],
  lastBoom: -10,
  gasTmp: new Float32Array(CELL_COUNT),
  bogRest: new Float32Array(CELL_COUNT),
  brimT: 0,
};

/** 光線の一切れ（点の並び・色・残りの秒） */
export interface BeamSegment {
  pts: [number, number, number][];
  col: readonly number[];
  t: number;
}
export interface Cloud {
  x: number;
  z: number;
  r: number;
  t: number;
  tick: number;
}
/** 場にいる間、性質を繰り返し受ける。 */
export interface Zone {
  x: number;
  z: number;
  r: number;
  r0: number;
  /** 術の中身 */
  sp: Spec;
  el: string | null;
  t: number;
  tick: number;
  grow: boolean;
}
export interface Later {
  t: number;
  fn: () => void;
  done?: boolean;
}
/** 降り注ぐ雨（n 粒を iv 秒ごとに。left は残りの粒） */
export interface Rain {
  x: number;
  z: number;
  r: number;
  n: number;
  left: number;
  iv: number;
  tick: number;
  /** 術の中身 */
  sp: Spec;
  follow: boolean;
  elemK: number;
  again: boolean;
  done?: boolean;
}
/** 床の目印（雨や落ちてくる物の、落ちる場所） */
export interface Mark {
  x: number;
  z: number;
  r: number;
  t: number;
  c: readonly number[];
  star?: boolean;
}
export interface BeamRun {
  h: 'L' | 'R';
  /** 撃ち始めたゲームの時刻（籠手の姿が、撃ち始めの押し返しと震えを数える） */
  at: number;
  t: number;
  tick: number;
  auto: boolean;
  dir: readonly [number, number, number] | null;
}
export interface Bolt {
  a: readonly [number, number, number];
  b: readonly [number, number, number];
  col: readonly number[];
  /** 描き方（'thunder'・'fire'・'ice'、水面を這う雷 'water'、水面に広がる輪 'ripple'・水の中を歩いた輪 'wake'・反応の輪 'burst'（縮む物は 'sink'）（a が真ん中、amp が広がりきった半径）と、ほか） */
  style: string;
  /** 反応の輪に並べる文字 */
  chars?: string;
  amp: number;
  /** 省略時は RIPPLE_SPEED。 */
  spd?: number;
  t: number;
  life: number;
  /** ぎざぎざの線を引き直すまでの秒 */
  re: number;
  pts: (readonly [number, number, number])[];
  /** 水面を這う雷の枝（引き直すたびに作り直す） */
  br?: (readonly [number, number, number])[][];
}
/** t は発射からの経過秒数。 */
export interface Projectile {
  kind: 'bolt' | 'orb';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  t: number;
  sp: Spec;
  bounce: number;
  homing: number;
  hit: Set<Mob>;
  /** 消えるまでの秒（無ければ 4） */
  maxT?: number;
  /** 自動で撃った物（発動のルーン） */
  auto?: boolean;
  /** 風の刃（剣の波・突き）・大きい・波の形・突きの形・幅・当たりの太さ */
  wind?: boolean;
  big?: boolean;
  wave?: boolean;
  thrust?: boolean;
  cw?: number;
  rad?: number;
  /** 加速と最高の速さ */
  accel?: number;
  vmax?: number;
  /** ダメージの幅と倍率、貫く残りの数と、貫いても弱らないか、壁を抜ける残りの数と、壁を抜けている途中か */
  dmg?: readonly number[] | undefined;
  dmgK?: number;
  pierce?: number;
  keep?: boolean;
  wallPass?: number;
  passing?: boolean;
  /** 光の月：大きさ・引き寄せ・引き寄せた生き物、重さが効かない */
  moon?: number;
  tide?: number;
  pulled?: Set<Mob>;
  noGrav?: boolean;
  /** 消える印 */
  dead?: boolean;
}
export interface Fight {
  /** 飛ぶ物（矢・術の弾など） */
  projs: Projectile[];
  beamSegs: BeamSegment[];
  clouds: Cloud[];
  zones: Zone[];
  laters: Later[];
  rains: Rain[];
  marks: Mark[];
  beamRun: BeamRun | null;
  /** ヒットストップが終わる時刻（実時間の performance.now） */
  hitStopUntil: number;
  /** 今の当たりの元の位置（押し返しの向きを決める） */
  hitSrcPoint: [number, number] | null;
  /** 手ごとの、発動のルーンが次に効くまでの秒 */
  trigCd: { L: number; R: number };
  /** 光線が最後に火をつけた時刻（ゲームの時刻 clock.gameTimeSeconds） */
  beamIgT: number;
  boltFx: Bolt[];
  /** 少しずつ遅れて落ちる稲妻（t 秒後に fn。済んだら done） */
  zapQueue: { t: number; fn: () => void; done?: boolean }[];
  /** 回復の粒は敵から手元へ飛ぶ。 */
  rallyMotes: RallyMote[];
  /** 回復音を最後に鳴らしたゲーム時刻。 */
  rallyChime: number;
  rockfall: Rockfall | null;
  debris: Debris[];
  foeShots: FoeShot[];
}
/** 落石（経った秒 t、崩れる秒 dur、石が落ちうる床のマス cells、落ちている石 rocks（位置・落ち始めてからの秒・落ちきったか）、次の石までの秒 next） */
export interface Rockfall {
  t: number;
  dur: number;
  cells: number[];
  rocks: { x: number; z: number; t: number; hit?: boolean }[];
  next: number;
}
/** 立ち直りの光の粒（出た所 x0・y0・z0、経った秒 t（初めは負で、少し遅れて出る）、飛ぶ秒 dur、戻す体力 amt、色 c、揺れの位相 wob） */
export interface RallyMote {
  x0: number;
  y0: number;
  z0: number;
  t: number;
  dur: number;
  amt: number;
  c: readonly number[];
  wob: number;
  /** 着地時の回復を一度だけ適用する。 */
  done?: boolean;
}
export const fight: Fight = {
  projs: [],
  beamSegs: [],
  clouds: [],
  zones: [],
  laters: [],
  rains: [],
  marks: [],
  beamRun: null,
  hitStopUntil: 0,
  hitSrcPoint: null,
  trigCd: { L: 0, R: 0 },
  beamIgT: -9,
  boltFx: [],
  zapQueue: [],
  rallyMotes: [],
  rallyChime: 0,
  rockfall: null,
  debris: [],
  foeShots: [],
};

/** 階を移る途中（out：暗くなって出ていく、in：明るくなって入る。go は行き先の種類） */
export interface LevelTransition {
  phase: 'out' | 'in';
  t: number;
  regen?: boolean;
  go?: string;
  /** 暗転が完了した時点で次の探索を始める。 */
  run?: boolean;
}
/** 今の階に、生成の後から足す欄 */
export interface LevelExtra {
  reflection?: { a: number; b: number };
  rubbing?: { key: import('./rubbings.ts').Rubbing; paired: boolean; until: number };
  lanterns?: import('./lanterns.ts').Lanterns;
  finalVault?: boolean;
  /**
   * 深さ1・特別な階・最深部には経路上の祭壇を置かない。
   * 始まりのマスから各マスへの歩数（行けないマスは -1）
   */
  dS?: Int32Array;
  /** 始まりから階段までの歩数（階段が無い・行けない時は 0） */
  pathL?: number;
  /** 十字路（本道の真ん中あたりの一番大きい部屋の番号 ri と、その真ん中 cx・cz） */
  hub?: { ri: number; cx: number; cz: number };
  /** 十字路から矢印が届く所にある、寄り道の場所の数 */
  hubNear?: number;
  /** 強敵の部屋を置いたかの手がかり（dbg が見せる。部屋の数・本道から5以上外れた部屋の数・選んだ部屋があるか・強敵の種類・引いた乱数） */
  eliteWhy?: { rooms: number; far: number; er: boolean; key: string | null; roll: number };
  /** 階段の前の部屋で待つ群れの番号（この群れが倒れるまで、階段は封じられる） */
  stairGuard?: number;
  /** 石碑のマス i と刻んだ文字 g。 */
  steles?: { i: number; g: string }[];
  crackMsg?: boolean;
  collapsed?: boolean;
  /** 崩落で開いた穴は 1。 */
  pit?: Uint8Array;
  webAt?: Map<number, Web>;
  /** 灯した祭壇は組の名前で識別し、単独ならマスを使う。 */
  lit?: Set<string | number>;
  omen?: Omen;
  /** 封じた階段で次に音を出せるゲーム時刻。 */
  sealSnd?: number;
  sealOpenMsg?: boolean;
  /** 壁の彫刻を見つけた伝言・深い水に入った伝言・氷の上の伝言を出したか（その階で一度だけ） */
  engrSeen?: boolean;
  swimMsg?: boolean;
  iceMsg?: boolean;
  teleMsg?: boolean;
}
/** sndT は場所ごとに次の音を鳴らせるゲーム時刻。 */
export interface Omen {
  stairs: { kind: 'special' | 'stratum'; key: string } | { kind: 'branch'; key: string; strong: boolean } | null;
  branch: { key: string; cell: number } | null;
  portal: { key: string; cell: number } | null;
  traces: { x: number; z: number; key: string; r: number; a: number }[];
  sndT: Record<string, number>;
}
export interface LogMessage {
  html: string;
  t: number;
  /** 同じ伝言が続いた数（1つだけなら無い） */
  n?: number;
}
/** 新しい伝言が末尾。 */
export const logMessages: LogMessage[] = [];
export interface Monster {
  x: number;
  z: number;
  /** 足もとの高さ */
  y?: number;
  ty: MonsterType;
  /** 今見えているか（見えるマスにいて、隠れていない） */
  visible?: boolean;
  dead?: boolean;
  /** 群れの番号 */
  g?: number | undefined;
  /** 水から出ている度合い（うなぎ。0 なら潜っている） */
  surf?: number;
  /** 気づいている度合い（0 から 1.25。0.35 を超えると、眠りから覚める）と、気づいたか・眠っているか */
  aware?: number;
  noticed?: boolean;
  sleep?: boolean;
  /** 起きた後、動き出すまでの秒 */
  wait?: number;
  /** 化けている（巻物の姿の幻影）。revealNow で正体を現す */
  hidden?: boolean;
  revealNow?: boolean;
  /** 警報を鳴らしたか（監視の機械）・遠吠えを上げたか（野営の群れ・猟犬）・目を覚ましたか（忘れられた獣） */
  alarmed?: boolean;
  howled?: boolean;
  woke?: boolean;
  /** 頭の上の印（v ?）を出してからの秒 */
  mark?: number;
  /** 向き（ラジアン）と、歩いている度合い（0 から 1） */
  yaw?: number;
  moving?: number;
  /** 体力と、その最大 */
  hp?: number;
  maxHp?: number;
  form?: Body;
  /** 姿を変える途中（前の姿の点 from、始めたゲームの時刻 t0、かかる秒 dur。王の影は、元の点の番号の組 pairs も） */
  morph?: { from: Glyph[]; t0: number; dur: number; pairs?: Int32Array } | null;
  /** 王の影：二つ目の姿になったか、攻撃が効かない残りの秒 */
  phase2?: boolean;
  invulnT?: number;
  /** 個体ごとに初めて描いた姿や残像を保持する。 */
  swords?: { x: number; z: number; tx: number; tz: number; h: number }[];
  hoard?: { x: number; z: number; y: number; ch: string }[];
  lamps?: [number, number, number][];
  ghosts?: { x: number; y: number; z: number; yaw: number; t: number }[];
  ghostT?: number;
  /** 次に低い音・息の音を鳴らせるゲームの時刻（不死の王・ナーガの女王） */
  droneT?: number;
  hissT?: number;
  /** 向かう所（x・z）と、そこを目指すのをやめるゲームの時刻（クモの巣に触れた時など） */
  goal?: [number, number];
  goalT?: number;
  /** 当たって光る残りの秒 */
  hitT?: number;
  /** 見えない生き物の姿が現れている、終わりの時刻 */
  showT?: number;
  /** 体の明るさ（生き物の処理が入れる） */
  glow?: number;
  /** 図鑑の展示中は動きを止める。 */
  galShow?: boolean;
  /** 'final' は王の影。ph は揺れ、walk は歩きの位相。 */
  key?: string;
  ph?: number;
  walk?: number;
  alert?: number;
  /** 深みの主の、水から出ている度合い（0 なら触手を描かない） */
  rise?: number;
  /** 近接の攻撃の溜めの残りの秒（頭の上に ! を出す） */
  wind?: number;
  /** __test.hideMonster：しばらく描かない（灯りは残る） */
  drawHide?: boolean;
  /** __test.hold：その場に止める（歩かず・攻撃せず、向きは yaw へ回る。walk なら足踏みする）。null か無ければ、ふだんどおり動く */
  hold?: { yaw?: number; walk?: boolean } | null;
  /** のけぞる向きと強さ、被弾したゲーム時刻。 */
  lurch?: { x: number; z: number; k: number; t: number };
  /** 当たってひるむのが終わるゲームの時刻（それまで体が震える） */
  flinchUntil?: number;
  /** 眠っている姿（竜と忘れられた獣。初めて描く時に作る）と、前に描いた時に眠っていたか、今描く姿（眠っている時は眠っている姿、ほかは null） */
  formSleep?: Body;
  wasSleep?: boolean;
  drawForm?: Body | null;
  /** 初めて描く順番に姿が左右されないよう、個体ごとに乱数を分ける。 */
  rnd?: () => number;
  /** 強い個体（足もとに輪を描く） */
  elite?: boolean;
  /** 剣を操る者のまわりの剣 */
  blades?: { a: number; x: number; y: number; z: number }[];
  /** 驚いて逃げている残りの秒（小さな生き物） */
  flee?: number;
  /** 照準の先読みに使う速度。 */
  vlx?: number;
  vlz?: number;
  plx?: number;
  plz?: number;
  /** 直前の攻撃と吹き飛ばす強さ。 */
  lastAtk?: string | undefined;
  lastKnock?: number | undefined;
  /** 性質の跡を最後に残したゲームの時刻（火・冷気・稲妻・連鎖。0.5 秒あける） */
  fireT2?: number;
  iceT?: number;
  chainT?: number;
  chainT2?: number;
  /** 沼と深みの物が姿を現した伝言を出したか・ノームが最後に話したゲームの時刻・重い足音の溜め */
  riseMsg?: boolean;
  talkT?: number;
  stepT?: number;
  /** 試しの間の的：受けた傷の合計と、それを出しておく残りの秒 */
  dsum?: number;
  dT?: number;
  /** 吹き飛ばされている速さ */
  kx?: number;
  kz?: number;
  /** 最後にプレイヤーの攻撃が当たったゲームの時刻（立ち直りに使う） */
  playerT?: number;
}
/** 生成途中の生き物と区別するため、makeMonster が必ず埋める欄を必須にする。 */
export interface Mob extends Monster {
  /** 出てはいけない部屋の外（その部屋の番号）・見回りの道のマスと、次に向かう番号・野営の火のマス */
  home?: number | undefined;
  route?: number[] | undefined;
  ri: number;
  camp?: number | undefined;
  /** 支道の主の見回り。出発時刻、往路か、今回は降り口へ向かうか。 */
  watch?: { leave: number; out: boolean; gate: boolean };
  key: string;
  /** いるマス cx・cz と、向かっているマス tx・tz、向かう向き dir（上下左右の1つ。初めは [0, 0]） */
  cx: number;
  cz: number;
  tx: number;
  tz: number;
  dir: readonly [number, number];
  yaw: number;
  /** 進む向き（ラジアン。体は少しずつこちらへ回る） */
  dirYaw: number;
  wait: number;
  alert: number;
  /** 見たか（初めて見た時の伝言を出したか） */
  seen: boolean;
  visible: boolean;
  walk: number;
  moving: number;
  ph: number;
  form: Body;
  /** 光の尾・うなぎの波紋を出すまでの溜め */
  acc: number;
  glow: number;
  y: number;
  /** 群れの頭か、群れの頭（頭は null） */
  isLead?: boolean | undefined;
  leader: Mob | null;
  dead: boolean;
  aware: number;
  noticed: boolean;
  sleep: boolean;
  mark: number;
  surf: number;
  /** うなぎが次に水から出るまでの秒 */
  surfT: number;
  /** 飛ぶ生き物の速さと、飛ぶ高さ fy、次に向きを変えるまでの秒 flitT */
  vx: number;
  vz: number;
  vy: number;
  fy: number;
  flitT: number;
  rnd: () => number;
  /** 個体の乱数を決める生成順。乱数列を直接渡す場合は -1。 */
  seq: number;
  /** 次の近接攻撃までの秒数。 */
  atkCd?: number;
  /** 掃除機・修復機：している仕事（片付ける灰のマス、作り直す扉の番号。無ければ -1）・仕事をした秒・最後に仕事を探したゲームの時刻 */
  job?: number;
  work?: number;
  scanT?: number;
  /** 最後に叫んだゲーム時刻。 */
  shriekT?: number;
  anchor?: number;
  /** 魚：次に跳ねるまでの秒と、跳ねている途中（0 から 1。跳ねていなければ 0） */
  jumpT?: number;
  jump?: number;
  /** 猟犬の群れの頭：匂いを嗅ぎつけたか */
  tracked?: boolean;
  /** 剣を操る者：剣が回り始めた伝言を出したか */
  bladeMsg?: boolean;
  /** 状態異常（残りの秒など。死ぬと null） */
  st?: MonsterStatus | null;
  /** 骨の山から起き上がる生き物（骸骨兵）：崩れて骨の山になっている間の、起き上がるまでの秒（倒れていなければ無い）・
   * 復活時は崩れた体の動きを逆再生する。 */
  down?: number | undefined;
  risen?: boolean;
  pile?: Debris | null;
  /** 撃つ生き物（天使）：撃つまでに溜める残りの秒（溜めていなければ 0 か無い） */
  charge?: number;
  act?: Act | undefined;
  mvAt?: number[];
  actAt?: number;
  lastMv?: number;
  dizzyT?: number;
  /** 主：体力が半分を切って、攻めが激しくなったか。蜘蛛の女王が、次に糸の火で目を回せるゲームの時刻 */
  enraged?: boolean;
  burnAt?: number;
}
/** 状態異常は残り秒数、pinCd は次に動けなくなりうるゲーム時刻。pt と bt は毒と燃えの傷の溜め。 */
export interface MonsterStatus {
  burn?: number;
  chill?: number;
  poison?: number;
  shock?: number;
  pin?: number;
  pinCd?: number;
  scorched?: boolean;
  pt?: number;
  bt?: number;
}
export interface LocationState {
  monsters: Mob[];
  depth: number;
  branch: BranchPlace | null;
  realm: RealmPlace | null;
  inter: InterPlace | null;
  /** 階の備品と同じ配列を共有する。 */
  fixtures: Fixture[];
  transition: LevelTransition | null;
  /** 着いた所（'stairs'・'portal' など。普通に入った時は null） */
  arrive: string | null;
  /** 階に入った時の暗さ */
  fade: number;
  /** 図鑑の見本の階を作っているか */
  showroomGen: boolean;
  /** 最初の階を生成するまでは null。 */
  level: (Level & LevelExtra) | null;
  explored: Uint8Array;
  /** 吊り橋の板に最初に足を置いた時刻。別の階から帰ってきても、地図と一緒に覚えている。 */
  bridgeSteps: Map<number, number>;
  /** マスごとの覚えた色（マスの数×3） */
  mem: Float32Array;
  /** fovStamp と一致するマスだけが現在の視界に入っている。 */
  visibleCellStamps: Uint32Array;
  fovStamp: number;
  events: RoomEvent[];
  riverCells: number[];
  finalEncounter: FinalState | null;
  /** 階ごとに一度だけ出す案内。 */
  webMsg: boolean;
  webBurnMsg: boolean;
  repairMsg: boolean;
  brimMsg: boolean;
  /** 階内での生成順。個体ごとの乱数の鍵にも使う。 */
  nextMonsterSequence: number;
  // 再訪時の復活を防ぐため、初期配置の敵だけ撃破を記録する。
  initialMonsterCount: number;
  // 追加アイテムだけを途中保存に含める。
  initialItemCount: number;
  /** 着いた時に立っていた階段や門のマス（離れるまで、踏んでも階を移らない。離れたら -1） */
  lockCell: number;
  /** その階で入った部屋（初めて入った時に部屋の伝言を出す）と、下り階段を見つけた伝言を出したか */
  visitedRooms: Set<number>;
  stairsSeen: boolean;
  /** 前の階の層（層が変わった時に、層の名前を出す） */
  lastStratum: Level['stratum'] | null;
}
// collapse の state は待機・揺れ・崩落、erupt は待機・あふれる・とどまる・引くの順に 0 から数える。
// 罠から出た水は ri が -2。tele の lock は到着直後の再転移を防ぐ陣（-1 は無し）。
// haunt の t は入室前だけ -1。
export type RoomEvent =
  | { type: 'statue'; cell: number; done: boolean; active: boolean; t: number; chimed?: boolean }
  | { type: 'collapse'; cells: number[] | undefined; ri: number; state: number; t: number }
  | { type: 'oracle'; cell: number; done: boolean; recital?: Recital }
  | {
      type: 'flood' | 'lavaflow';
      ri: number;
      order: number[];
      src: number | undefined;
      state: number;
      t: number;
      k: number;
      /** 溶岩が流れなかったマスの再試行用。 */
      tries?: Map<number, number>;
      retry?: number[];
      wait?: number[];
    }
  | { type: 'tele'; a: number; b: number; lock: number; wait?: { from: number; t: number } }
  | {
      type: 'erupt';
      src: number;
      order: number[];
      state: number;
      t: number;
      k: number;
      /** 溶岩が引いた時に元の液体と印を復元する。 */
      tries?: Map<number, number>;
      retry?: number[];
      wait?: number[];
      poured?: Map<number, [number, number]>;
    }
  | { type: 'haunt'; ri: number; tombs: number[]; done: boolean; t: number; chimed?: boolean };
/** 王の影が現れる c0 は天井が一番高いマス。 */
export interface FinalState {
  c0: number;
  boss: Mob | null;
  bossT: number;
  summonT: number;
  said: boolean;
  /** 王の影を倒した地点と経過秒数。 */
  won?: { x: number; z: number; t: number };
}
export const currentLocation: LocationState = {
  monsters: [],
  depth: 1,
  branch: null,
  realm: null,
  inter: null,
  fixtures: [],
  transition: null,
  arrive: null,
  fade: 0,
  showroomGen: false,
  level: null,
  explored: new Uint8Array(CELL_COUNT),
  bridgeSteps: new Map(),
  mem: new Float32Array(CELL_COUNT * 3),
  visibleCellStamps: new Uint32Array(CELL_COUNT),
  fovStamp: 1,
  events: [],
  riverCells: [],
  finalEncounter: null,
  webMsg: false,
  webBurnMsg: false,
  repairMsg: false,
  brimMsg: false,
  nextMonsterSequence: 0,
  initialMonsterCount: 0,
  initialItemCount: 0,
  lockCell: -1,
  visitedRooms: new Set(),
  stairsSeen: false,
  lastStratum: null,
};
export function currentLevel(): Level & LevelExtra {
  return must(currentLocation.level, '今の階');
}

/** 場所ごとに、見えた範囲とその時の色を覚えておく。 */
export const explorationByPlace = new Map<string, Pick<LocationState, 'explored' | 'mem' | 'bridgeSteps'>>();

export interface LegendItem {
  name: string;
  lore: string;
  branch: string | undefined;
  kind: string;
}
/** 探索で初めて伝説の物を参照した時に作る。 */
export interface Legend {
  seed: number;
  /** 物の種類（LEGEND_ORDER の candle・bell・mirror）→ 物 */
  items: Record<string, LegendItem>;
  have: Set<string>;
}
/** 読み込み前は仮の値。伝説の物の取得状況は途中保存に含める。 */
export interface SaveState {
  progress: Meta;
  /** 起動処理を通らないテストでは書き込まない。 */
  runSavingEnabled: boolean;
  /** 時間だけの変化を検知できるよう、前回の内容と時刻を別々に持つ。 */
  runId: string;
  lastRunSnapshot: string;
  lastSaveSeconds: number;
  knownReactions: Set<string>;
  seenRunes: Set<string>;
  seenCreatures: Set<string>;
  unlockAll: boolean;
  legend: Legend | null;
}
export const saved: SaveState = {
  progress: { ...META_DEF, unl: [], trials: [] },
  runSavingEnabled: false,
  runId: '',
  lastRunSnapshot: '',
  lastSaveSeconds: 0,
  knownReactions: new Set(),
  seenRunes: new Set(),
  seenCreatures: new Set(),
  unlockAll: false,
  legend: null,
};

/** 鳴り続ける雑音（大きさ g と、濾す部品 f） */
export interface SoundLoop {
  pan?: StereoPannerNode;
  g: GainNode;
  f: BiquadFilterNode;
}
/** 鳴り続ける低い音（大きさ g と、3つの波 o） */
export interface DroneLoop {
  g: GainNode;
  o: OscillatorNode[];
}
/** 鳴り続ける音の一覧（音の部品を作るまでは空） */
export interface SoundLoops {
  rumble?: SoundLoop;
  water?: SoundLoop;
  fire?: SoundLoop;
  wind?: SoundLoop;
  drone?: DroneLoop;
}
/** タイトルで準備した音の部品がここに入るのは、初めて音を鳴らす時。 */
export interface SoundState {
  volumeLevel: number;
  ctx: AudioContext | null;
  on: boolean;
  master: GainNode | null;
  input: GainNode | null;
  wet: GainNode | null;
  noise: AudioBuffer | null;
  ambientLoops: SoundLoops;
  /** 連続した衝突音を間引くためのオーディオ時刻。 */
  lastHitSeconds: number;
  /** 最後に画面の音（sTick）を鳴らした、音の時計の時刻（1つの操作で続けて鳴らさない） */
  lastUiTickSeconds: number;
  /** 溜めが途切れたら対象の音も止める。 */
  winds: WeakMap<object, GainNode>;
  secondsUntilAmbientUpdate: number;
  /** まわりの音の様子（水・溶岩・崖・沼・水晶・燃えている所・火の強さと位置・洞窟か・滝の近さ）。sndUpdate が数え直す。
   * 滝 fall はその時に初めて入る。洞窟か cave は、部屋の外では部屋の欄が無いので undefined になりうる */
  env: {
    water: number;
    bank?: number | undefined;
    lava: number;
    chasm: number;
    bog: number;
    xtal: number;
    burn: number;
    fire: number;
    fx: number;
    fz: number;
    cave?: boolean | undefined;
    fall?: number;
  };
}
export const soundState: SoundState = {
  volumeLevel: 1,
  ctx: null,
  on: true,
  master: null,
  input: null,
  wet: null,
  noise: null,
  ambientLoops: {},
  lastHitSeconds: -1,
  lastUiTickSeconds: -1,
  winds: new WeakMap(),
  secondsUntilAmbientUpdate: 0,
  env: { water: 0, lava: 0, chasm: 0, bog: 0, xtal: 0, burn: 0, fire: 0, fx: 0, fz: 0, cave: false },
};

/** 音楽の楽器（3半音おきに作った音 buf と、その高さ keys。逆回しの音 rev は、深淵で初めて使う時に作る） */
export interface MusicInstrument {
  buf: Record<number, AudioBuffer>;
  keys: number[];
  sustain: boolean;
  gain: number;
  rev?: Record<number, AudioBuffer>;
}
/** 音楽の旋律の1音（句の初めからの拍 b・長さ len・旋律の主音から数えた度数 d。rev は前に逆回しの音を置く） */
export interface MusicNote {
  m: number;
  d: number;
  b: number;
  len: number;
  vel: number;
  rev?: boolean;
}
export interface MusicPhrase {
  kind: string;
  chords: number[];
  notes: MusicNote[];
  bars: number;
}
/** 予約した音（場面が変わった時に止めるため、鳴り終わるまで覚えておく） */
export interface MusicLive {
  src: AudioScheduledSourceNode;
  g: GainNode;
}
export interface MusicVoice {
  release: (t: number, rel: number) => void;
}
export interface MusicParts {
  out: GainNode;
  mix: GainNode;
  send: GainNode;
  bus: { mel: GainNode; acc: GainNode; pad: GainNode; sig: GainNode; cmb: GainNode };
  echoIn: GainNode;
  delay: DelayNode;
  noise: AudioBuffer;
}
/** 音量は設定画面からも変わる。 */
export interface MusicState {
  volumeLevel: number;
  parts: MusicParts | null;
  /** 作り始めた楽器と、作り終えた楽器 */
  pendingInstruments: Record<string, Promise<MusicInstrument>>;
  ready: Record<string, MusicInstrument>;
  /** 再生中の場面番号。 */
  scene: number;
  root: number | null;
  /** 場面の響き（入れ替える時に、前の物を消していく） */
  wet: GainNode | null;
  convolver: ConvolverNode | null;
  wave: PeriodicWave | null;
  /** 次の小節の時刻（音の時計。用意が済むまでは Infinity）・句の中の小節・句を数えた数・今の句と和音 */
  nextBar: number;
  bar: number;
  cycle: number;
  phrase: MusicPhrase | null;
  chordDegree: number | null;
  /** 和音の持続音の、前の高さ（声ごとに近い高さへ移るため）と、鳴らしている声 */
  prev: number[];
  voices: MusicVoice[];
  /** 予約した旋律・伴奏・打つ音（鳴り終わると消える） */
  live: Set<MusicLive>;
  nextSignalSeconds: number;
  // 戦闘音の段階は 0 が平常、1 が発見、2 が主との戦い。
  combat: number;
  activeCombatLevel: number;
  combatUntilSeconds: number;
  nextCombatStepSeconds: number;
  step: number;
  combatInput: GainNode | null;
  /** 音の予約遅れを同じ更新で二度数えない。最大の遅れはミリ秒。 */
  late: { n: number; max: number; seen: number; from: number; ok: boolean };
}
export const musicState: MusicState = {
  volumeLevel: 1,
  parts: null,
  pendingInstruments: {},
  ready: {},
  scene: -1,
  root: null,
  wet: null,
  convolver: null,
  wave: null,
  nextBar: Infinity,
  bar: 0,
  cycle: 0,
  phrase: null,
  chordDegree: null,
  prev: [],
  voices: [],
  live: new Set(),
  nextSignalSeconds: 0,
  combat: 0,
  activeCombatLevel: 0,
  combatUntilSeconds: 0,
  nextCombatStepSeconds: 0,
  step: 0,
  combatInput: null,
  late: { n: 0, max: 0, seen: -Infinity, from: -Infinity, ok: false },
};
/** level は見つかりやすさの段、range は物音の届く距離。 */
export interface Stealth {
  lum: number;
  level: number;
  range: number;
  sneak: boolean;
  hudKey: string;
  /** 初めて判定するまでは未定。 */
  seen?: boolean;
}
export const stealth: Stealth = { lum: 0, level: 1, range: 8, sneak: false, hudKey: '' };
/** 手元の灯りが届く距離 r と強さ k。 */
export const lantern = { r: 8.2, k: 1 };
/** rallyShown は表示が変わった時だけ描き直すための前回値。 */
export const hudInfo = { explored: 0, glyphCount: 0, chunksDrawn: 0, framesInSample: 0, fpsElapsedSeconds: 0, fps: 0, rallyShown: -1 };
/** dn はこのフレームの文字数。pN は生きている粒子の数。 */
export interface RenderCounts {
  dynamicGlyphCount: number;
  particleCount: number;
}
export const renderCounts: RenderCounts = { dynamicGlyphCount: 0, particleCount: 0 };
export interface CameraView {
  readonly position: Vector3;
  readonly rotation: Euler;
  aspect: number;
  readonly fov: number;
  readonly projectionMatrix: Matrix4;
  readonly matrixWorldInverse: Matrix4;
  /** 図鑑では画面のずれも考慮する。 */
  readonly view: { readonly enabled: boolean; readonly offsetX: number; readonly fullWidth: number; readonly fullHeight: number } | null;
  setViewOffset(fullWidth: number, fullHeight: number, x: number, y: number, width: number, height: number): void;
  clearViewOffset(): void;
  updateProjectionMatrix(): void;
  updateMatrixWorld(): void;
}
export interface CellTexture {
  needsUpdate: boolean;
}
/** camera と cellTexture は描画の初期化まで仮の値。drawBodyOnly は体だけを比較するテスト用。 */
export interface GraphicsState {
  camera: CameraView;
  cellTexture: CellTexture;
  drawBodyOnly: boolean;
  /** WebGL の初期化に失敗したらゲームは開始しない。 */
  renderer: WebGLRenderer | undefined;
  canvas: HTMLCanvasElement | null;
  scene: Scene | null;
  /** 描画の全部の部品が分け合う値（シェーダーの uniform） */
  uniforms: Uniforms | null;
  staticMaterial: ShaderMaterial | undefined;
  occlusionMaterial: ShaderMaterial | undefined;
  /** 画面の最後の後処理（露出・熱のゆらぎ・水中・傷の赤み・詠唱の間の色） */
  finalPass: ShaderPass | null;
  /** 描画負荷に応じて下げる画素比。 */
  pixelRatio: number;
  sizedAs: string;
  /** 後処理をつなぐ部品と、光のにじみ（遅い端末では切る） */
  composer: EffectComposer | null;
  bloom: UnrealBloomPass | null;
  qualityRun: QualityRun;
  dynamicGlyphGeometry: InstancedBufferGeometry | null;
  glyphPositionAttribute: InstancedBufferAttribute | null;
  glyphColorAttribute: InstancedBufferAttribute | null;
  glyphParamsAttribute: InstancedBufferAttribute | null;
  dynamicGlyphMaterial: ShaderMaterial | undefined;
  pointMaterial: ShaderMaterial | undefined;
  /** 水面 */
  waterMesh: Mesh | null;
  /** 別の階に移ったら撮影用カメラを破棄する。 */
  testCamera: { pos: [number, number, number]; at: [number, number, number]; level: Level | null } | null;
  chunks: Chunk[];
  occlusionMesh: Mesh | null;
  shafts: Mesh | null;
  /** 水面の深さ・流れ・湖・藻と、映り込む灯りの番号と重み。 */
  waterTexture: DataTexture | null;
  waterLightTexture: DataTexture | null;
  /** その階の霧の濃さの基 */
  fogBase: number;
  pointGeometry: BufferGeometry | null;
  pointPositionAttribute: BufferAttribute | null;
  pointColorAttribute: BufferAttribute | null;
  pointGlyphAttribute: BufferAttribute | null;
}
/** 区切り1つ：文字を包む箱 box と、遠くで省く段ごとの文字の数 ends（その段までの合計。最後が全部の数）、文字に面した床のマス refs（どれも見通せなければ描かない）、見通せるか seen */
export interface Chunk {
  mesh: Mesh;
  box: Box3;
  ends: [number, number, number];
  bounds: Float32Array;
  refs: Int16Array;
  seen: boolean;
}
export interface Uniforms {
  uCell: { value: unknown };
  uCollT: { value: number };
  /** 波の半径（m、負なら無効）と縁の強さ。 */
  uDawn: { value: { x: number; y: number } };
  /** x と y は迷宮の x と z。z は半径（m）、w は強さ（0 で無効）。 */
  uDay: { value: { x: number; y: number; z: number; w: number } };
  uAtlas: { value: Texture | null };
  uTime: { value: number };
  uSL: { value: Float32Array };
  uDLP: { value: Float32Array };
  uDLC: { value: Float32Array };
  uSh: { value: Float32Array };
  uShN: { value: number };
  uFoot: { value: Float32Array };
  uFootN: { value: number };
  uCamP: { value: Vector3 };
  uCutP: { value: Vector3 };
  uCut: { value: number };
  uFogDen: { value: number };
  uFogColor: { value: Vector3 };
  uScale: { value: number };
  uRamp: { value: Float32Array };
  uAmb: { value: number };
  /** 0 は通常表示。測定時は対象を白く描き、1 では遮る物を黒く、2 では対象だけを描く。 */
  uPick: { value: number };
  /** 初回の測定まで不要。 */
  uPickMask: { value: Texture | null };
}
export const graphics: GraphicsState = {
  // 本物のカメラは作成時に乱数を使うので、テスト用の乱数に切り替わるまで待つ。
  // Vector3・Euler・Matrix4 は乱数を引かない）
  camera: {
    position: new Vector3(),
    rotation: new Euler(),
    aspect: 1,
    fov: 74,
    projectionMatrix: new Matrix4(),
    matrixWorldInverse: new Matrix4(),
    view: null,
    setViewOffset: () => undefined,
    clearViewOffset: () => undefined,
    updateProjectionMatrix: () => undefined,
    updateMatrixWorld: () => undefined,
  },
  cellTexture: { needsUpdate: false },
  drawBodyOnly: false,
  renderer: undefined,
  canvas: null,
  scene: null,
  uniforms: null,
  staticMaterial: undefined,
  occlusionMaterial: undefined,
  finalPass: null,
  pixelRatio: 1,
  sizedAs: '',
  composer: null,
  bloom: null,
  qualityRun: { q: { pr: 1, bloom: true }, prev: null, done: false },
  dynamicGlyphGeometry: null,
  glyphPositionAttribute: null,
  glyphColorAttribute: null,
  glyphParamsAttribute: null,
  dynamicGlyphMaterial: undefined,
  pointMaterial: undefined,
  waterMesh: null,
  testCamera: null,
  chunks: [],
  occlusionMesh: null,
  shafts: null,
  waterTexture: null,
  waterLightTexture: null,
  fogBase: 0.05,
  pointGeometry: null,
  pointPositionAttribute: null,
  pointColorAttribute: null,
  pointGlyphAttribute: null,
};
/** マスの4成分は火の明かり・強さ・灰・変化の種類。下の行の赤成分は灯りから壁までの距離（最大 255）。 */
export const cellData = new Uint8Array(MAP_WIDTH * CELL_ROWS * 4);
/** 薄い氷に乗っていた秒数。階をまたいで持ち越さない。 */
export const secondsOnIce = new Map<number, number>();
// 位置の4成分目は照明の範囲。動く光源の先頭は手元、末尾は稲妻に予約する。
export const staticLightColors = new Float32Array(MAX_STATIC_LIGHTS * 3),
  /** 水面に映す灯りの位置と範囲。 */
  staticLightPositions = new Float32Array(MAX_STATIC_LIGHTS * 4),
  dynamicLightPositions = new Float32Array(MAX_DYNAMIC_LIGHTS * 4),
  dynamicLightColors = new Float32Array(MAX_DYNAMIC_LIGHTS * 3);
// 体の影は中心と光源番号、向きと濃さ、光源の相対位置と奥行きの3組。足元の影は x、z、半径、濃さ。
export const bodyShadowData = new Float32Array(MAX_BODY_SHADOWS * 12),
  footShadowData = new Float32Array(MAX_FOOT_SHADOWS * 4),
  shadowCounts = { sh: { value: 0 }, foot: { value: 0 } };
export const keys: { KeyW?: boolean; KeyA?: boolean; KeyS?: boolean; KeyD?: boolean; [code: string]: boolean | undefined } = {};
/** 手元の武器が跳ねたゲーム時刻。 */
export const weaponKickTime = { L: -9, R: -9 };
/** 弓を戻す時の引き具合。溜めて放った時が 1。 */
export const bowReleaseDraw = { L: 1, R: 1 };
/** 溜めを中断しても構えが跳ばないよう、描いた姿とゲーム時刻を覚えておく。照準もこの姿に合わせるが、発射位置を描画に依存させない。 */
export const wandPose = { L: { k: 0, t: -9 }, R: { k: 0, t: -9 } };
/** 剣を振り始めたゲーム時刻。見た目専用で、当たり判定は player.swing を使う。 */
export const swingStartTime = { L: -9, R: -9 };
/** 素手の性質が次へ移っても、衝撃波は殴った時の色で描く。 */
export const punchElement: { L: string | null; R: string | null } = { L: null, R: null };
/** hold は続けた秒数、last は最後に撃った時刻。 */
export const beamHold = { L: { hold: 0, last: -9 }, R: { hold: 0, last: -9 } };
/** 漂う塵の ph は揺れの位相、g は文字、s は大きさ。 */
export const dust = {
  x: new Float32Array(DUST_COUNT),
  y: new Float32Array(DUST_COUNT),
  z: new Float32Array(DUST_COUNT),
  ph: new Float32Array(DUST_COUNT),
  g: new Float32Array(DUST_COUNT),
  s: new Float32Array(DUST_COUNT),
};
/** 通れない所に押し当てた秒数 t と、離してからの秒数 idle。hint は塞がれた時の案内の番号。 */
export const edge = { t: 0, k: '', idle: 0, hint: 0 };
