// 生き物の表 MTYPES と、生き物の強さの表 MSTAT。
// MTYPES は、探索の途中で種類が足される（その階の主 lord・忘れられた獣 X・王の影 final・図鑑の見本 __gal・試しの間の的）ので、表そのものは書き換えてよい。
// 足された種類は、次に置き換えられるまで残る（前の階・前の探索の lord も残る）。読む側は、今の階の主かどうかを here.D などで見ること。
// 足された種類も、初めからある種類と同じ MTYPES[key] で読むので、状態の入れ物ではなく、この表のモジュールに置く。

import type { Color } from './color.ts';
import type { BeastBody } from './bodies/lords.ts';
import { DUMMY_KINDS } from './names.ts';

/** 生き物の種類。表に初めからある42種と、探索の途中で足される種類（主・王の影・忘れられた獣・試しの間の的）が持つ欄 */
export interface MonsterType {
  /** 地図に出る文字 */
  ch: string;
  name: string;
  col: Color;
  /** 灯りの色（体の色と違う時。火と氷の猟犬） */
  lcol?: Color;
  /** 形（bodies の組み立てを選ぶ） */
  form: string;
  scale: number;
  speed: number;
  /** 浮く高さ */
  fl: number;
  /** 灯りの強さ */
  light: number;
  /** 光の尾の長さ */
  trail: number;
  /** 見た時の様子（起きている時。探索の中で初めて見た時の伝言と、図鑑の説明） */
  verb: string;
  /** 小さな生き物の役目（fish・grazer・shrieker・mimic・cleaner・engineer） */
  critter?: string;
  aquatic?: boolean;
  spider?: boolean;
  /** 猟犬の種類（fire・ice・light） */
  hound?: string;
  snap?: boolean;
  watcher?: boolean;
  /** 住む所（bog・amph・lava・deep） */
  habitat?: string;
  heavy?: boolean;
  /** 体の内側に暗い地を敷いて、文字の間から後ろが透けないようにする（src/lib/bodies/backing.ts） */
  solid?: boolean;
  golem?: boolean;
  dragon?: boolean;
  lich?: boolean;
  hop?: boolean;
  conj?: boolean;
  flier?: boolean;
  peaceful?: boolean;
  invisible?: boolean;
  /** 倒れても、骨の山から一度だけ起き上がる（骸骨兵。火で倒れた時と、骨の山を打たれた時は起き上がらない。src/lib/combat.ts の damageMonster） */
  rise?: boolean;
  /** 打たれるたびに、残った体力を分け合って2つに分かれる（ピンクゼリー。火で受けた傷では分かれない。src/lib/combat.ts の splitBody） */
  split?: boolean;
  /** 正面からの攻撃が通りにくい（動く鎧。上から落ちる攻撃は通る。向き直るのが遅い。src/lib/combat.ts の applyHit） */
  guard?: boolean;
  /** 体力が半分を切ると、この鍵の種類に変わる（人狼が狼の姿に。src/lib/monsters.ts の shapeShift。呼ぶのは src/lib/combat.ts の damageMonster） */
  shift?: string;
  /** 近づいて殴る代わりに、離れて光の矢を撃つ（天使。src/lib/foeshots.ts の shooterStep。間を保って動く。src/lib/monsters.ts の chooseNext） */
  shooter?: boolean;
  /** 見た目（形の上に足す特徴。人型・四つ足・死者・主。src/lib/bodies/build.ts の addLooks が足し、人型の主は元の生き物から引き継ぐ） */
  look?: string | null | undefined;
  /** ここから下は、探索の途中で足される種類（その階の主 lord・王の影 final・忘れられた獣 X と図鑑の見本・試しの間の的）だけが持つ欄 */
  /** 主：元の生き物の記号（王の影は 'final'） */
  sk?: string;
  /** 主と王の影 */
  boss?: boolean;
  /** 忘れられた獣（src/lib/bodies/lords.ts の makeBeastType） */
  beast?: boolean;
  /** 忘れられた獣の体の作り（翼・脚・目など） */
  spec?: BeastBody;
  /** 忘れられた獣の言い伝え */
  lore?: string;
  /** 試しの間の的 */
  dummy?: boolean;
  /** 支道の主（主の祭壇を残す） */
  lord?: boolean;
}

/** 生き物の表（種類の記号 → 種類） */
export const MTYPES: Record<string, MonsterType> = {
  r: {
    ch: 'r',
    name: 'ネズミ',
    col: [0.8, 0.66, 0.52],
    form: 'quad',
    scale: 0.55,
    speed: 1.9,
    fl: 0,
    light: 3.2,
    trail: 0.5,
    verb: '物陰をちょろちょろと走り回っている',
  },
  k: {
    ch: 'k',
    name: 'コボルト',
    col: [0.9, 0.55, 0.3],
    form: 'humanoid',
    scale: 0.62,
    speed: 1.3,
    fl: 0,
    light: 3,
    trail: 1,
    verb: '小さな槍を抱えて、辺りを嗅ぎ回っている',
  },
  j: {
    ch: 'j',
    name: 'ジャッカル',
    col: [1.0, 0.74, 0.36],
    form: 'quad',
    scale: 0.85,
    speed: 2.4,
    fl: 0,
    light: 3.2,
    trail: 0.5,
    verb: '群れをなして素早く駆けていく',
  },
  f: {
    ch: 'f',
    name: 'ヒカリウオ',
    col: [0.4, 0.95, 1.0],
    form: 'fish',
    scale: 0.55,
    speed: 1.3,
    fl: 0,
    light: 0,
    trail: 0,
    critter: 'fish',
    aquatic: true,
    verb: '水面の下を、光の帯になって泳いでいる',
  },
  h: {
    ch: 'h',
    name: 'コケハミ',
    col: [0.7, 1.0, 0.55],
    form: 'quad',
    scale: 0.58,
    speed: 0.5,
    fl: 0,
    light: 0,
    trail: 0,
    critter: 'grazer',
    verb: '光る苔を、もそもそと食んでいる',
  },
  p: {
    ch: 'p',
    name: 'サケビダケ',
    col: [0.85, 0.55, 1.0],
    form: 'shroom',
    scale: 0.85,
    speed: 0.35,
    fl: 0,
    light: 0,
    trail: 0,
    critter: 'shrieker',
    verb: 'ぼんやりと光りながら、暗がりをよちよち歩いている',
  },
  q: {
    ch: 'q',
    name: 'ギタイムシ',
    col: [0.95, 0.8, 0.45],
    form: 'crab',
    scale: 0.5,
    speed: 1.4,
    fl: 0,
    light: 0,
    trail: 0,
    critter: 'mimic',
    verb: '脚を生やして、すばしこく走り回っている',
  },
  S: {
    ch: 'S',
    name: '洞窟蜘蛛',
    col: [0.82, 0.7, 1.0],
    form: 'spider',
    scale: 0.9,
    speed: 1.5,
    fl: 0,
    light: 2,
    trail: 0,
    spider: true,
    verb: '光る糸の陰で、じっと獲物を待っている',
  },
  Zf: {
    ch: 'Z',
    name: '炎のハウンド',
    col: [1.0, 0.45, 0.18],
    form: 'quad',
    scale: 0.8,
    speed: 2.3,
    fl: 0,
    light: 3,
    trail: 3,
    hound: 'fire',
    verb: '鼻を鳴らし、熱い息を吐きながら辺りを嗅ぎ回っている',
  },
  Zi: {
    ch: 'Z',
    name: '氷のハウンド',
    col: [0.55, 0.85, 1.0],
    form: 'quad',
    scale: 0.8,
    speed: 2.3,
    fl: 0,
    light: 3,
    trail: 3,
    hound: 'ice',
    verb: '白い息を吐きながら、地面の匂いを追っている',
  },
  Zl: {
    ch: 'Z',
    name: '光のハウンド',
    col: [1.0, 0.92, 0.5],
    form: 'quad',
    scale: 0.8,
    speed: 2.4,
    fl: 0,
    light: 3.5,
    trail: 3,
    hound: 'light',
    verb: '灯りの気配に、耳をぴんと立てている',
  },
  s: {
    ch: 's',
    name: 'ハイエナびと',
    col: [0.88, 0.68, 0.42],
    form: 'humanoid',
    scale: 0.82,
    speed: 1.4,
    fl: 0,
    light: 2.5,
    trail: 0.5,
    snap: true,
    solid: true,
    verb: 'ハイエナのような頭を揺らし、焚き火のそばでくつろいでいる',
  },
  sw: {
    ch: 's',
    name: 'ハイエナびとの見張り',
    col: [0.95, 0.55, 0.35],
    form: 'humanoid',
    scale: 0.85,
    speed: 1.2,
    fl: 0,
    light: 2.5,
    trail: 0.5,
    snap: true,
    solid: true,
    verb: '野営地の周りを、油断なく見回っている',
  },
  Rc: {
    ch: 'R',
    name: '清掃機',
    col: [0.5, 1.0, 0.6],
    form: 'robot',
    scale: 0.7,
    speed: 0.9,
    fl: 0,
    light: 2,
    trail: 0,
    critter: 'cleaner',
    verb: '燃えた跡や灰を、黙々と片付けている',
  },
  Re: {
    ch: 'R',
    name: '修復機',
    col: [1.0, 0.85, 0.35],
    form: 'robot',
    scale: 0.75,
    speed: 0.9,
    fl: 0,
    light: 2,
    trail: 0,
    critter: 'engineer',
    verb: '壊れた扉を探して、ゆっくりと巡回している',
  },
  Rw: {
    ch: 'R',
    name: '監視機',
    col: [1.0, 0.35, 0.3],
    form: 'robot',
    scale: 0.8,
    speed: 0.8,
    fl: 0,
    light: 3,
    trail: 0,
    watcher: true,
    verb: '赤い単眼で、辺りをゆっくりと見回している',
  },
  B: {
    ch: 'B',
    name: '沼の怪物',
    col: [0.55, 0.75, 0.3],
    form: 'bog',
    scale: 1.3,
    speed: 0.8,
    fl: 0,
    light: 0,
    trail: 0,
    habitat: 'bog',
    verb: '沼の底に沈み、泡だけを吐いている',
  },
  N: {
    ch: 'N',
    name: 'ナーガ',
    col: [0.35, 0.9, 0.75],
    form: 'naga',
    scale: 1.6,
    speed: 1.1,
    fl: 0,
    light: 3,
    trail: 1,
    habitat: 'amph',
    verb: '深い水辺を、ゆったりと這い回っている',
  },
  l: {
    ch: 'l',
    name: 'サラマンダー',
    col: [1.0, 0.48, 0.15],
    form: 'quad',
    scale: 0.95,
    speed: 1.2,
    fl: 0,
    light: 4,
    trail: 6,
    habitat: 'lava',
    verb: '溶岩の中を泳ぎ、ときどき岸へ這い上がってくる',
  },
  K: {
    ch: 'K',
    name: 'クラーケン',
    col: [0.45, 0.55, 0.95],
    form: 'kraken',
    scale: 2.6,
    speed: 0.7,
    fl: 0,
    light: 0,
    trail: 0,
    habitat: 'deep',
    verb: '深い水の底から、触手だけを水面に出している',
  },
  T: {
    ch: 'T',
    name: 'トロル',
    col: [0.6, 0.75, 0.55],
    form: 'troll',
    scale: 1.6,
    speed: 1.1,
    fl: 0,
    light: 3,
    trail: 1,
    heavy: true,
    solid: true,
    verb: '重い足音で床を揺らしながら歩いている',
  },
  Y: {
    ch: 'Y',
    name: 'ゴーレム',
    col: [0.75, 0.72, 0.85],
    form: 'golem',
    scale: 1.5,
    speed: 0.7,
    fl: 0,
    light: 3.5,
    trail: 0,
    heavy: true,
    golem: true,
    verb: '石の体をきしませ、決まった道筋を巡回している',
  },
  D: {
    ch: 'D',
    name: '竜',
    col: [0.95, 0.5, 0.35],
    form: 'dragon',
    scale: 3.0,
    speed: 0.9,
    fl: 0,
    light: 5,
    trail: 3,
    heavy: true,
    dragon: true,
    verb: '大きな翼を広げ、熱い息を吐きながら辺りを見回している',
  },
  L: {
    ch: 'L',
    name: 'リッチ',
    col: [0.6, 0.85, 1.0],
    form: 'wraith',
    scale: 1.3,
    speed: 0.8,
    fl: 0.15,
    light: 4,
    trail: 6,
    lich: true,
    verb: '青白い光をまとい、音もなく漂っている',
  },
  n: {
    ch: 'n',
    name: 'ヘビ',
    col: [0.6, 0.85, 0.4],
    form: 'snake',
    scale: 0.75,
    speed: 1.6,
    fl: 0,
    light: 1.5,
    trail: 0,
    verb: '乾いた砂の上を、するすると這っている',
  },
  e: {
    ch: 'e',
    name: 'ウナギ',
    col: [0.35, 0.95, 0.78],
    form: 'eel',
    scale: 1,
    speed: 1.6,
    fl: 0,
    light: 3.5,
    trail: 0,
    verb: '深い水の中から、ぬるりと身を躍らせた',
  },
  m: {
    ch: 'm',
    name: 'ショウジョウ',
    col: [0.92, 0.2, 0.07],
    form: 'humanoid',
    scale: 0.6,
    speed: 1.7,
    fl: 0,
    light: 2.5,
    trail: 0.5,
    hop: true,
    verb: '赤く長い毛を振り乱し、こぶしをついて跳ね回っている',
  },
  b: {
    ch: 'b',
    name: 'ブロート',
    col: [0.68, 1.0, 0.36],
    form: 'bloat',
    scale: 1,
    speed: 0.35,
    fl: 1.7,
    light: 3.5,
    trail: 2,
    verb: '腐食性のガスを溜め込み、ふわふわと漂っている',
  },
  g: {
    ch: 'g',
    name: 'ゴブリン',
    col: [1.0, 0.3, 0.13],
    form: 'humanoid',
    scale: 0.82,
    speed: 1.15,
    fl: 0,
    light: 4.5,
    trail: 1.5,
    verb: '闇の向こうからこちらを窺っている',
  },
  c: {
    ch: 'g',
    name: 'ゴブリンの呪術師',
    col: [0.82, 0.45, 1.0],
    form: 'humanoid',
    scale: 0.8,
    speed: 1.0,
    fl: 0,
    light: 5,
    trail: 2,
    conj: true,
    verb: '霊剣を呼び出し、宙に舞わせている',
  },
  J: {
    ch: 'J',
    name: 'ピンクゼリー',
    col: [1.0, 0.45, 0.75],
    form: 'jelly',
    scale: 1.35,
    speed: 0.5,
    fl: 0,
    light: 4.5,
    trail: 1,
    split: true,
    verb: 'ぶよぶよと震えながら這っている',
  },
  v: {
    ch: 'v',
    name: '吸血コウモリ',
    col: [0.9, 0.25, 0.38],
    form: 'bat',
    scale: 1,
    speed: 3.2,
    fl: 2.0,
    light: 3,
    trail: 2,
    flier: true,
    verb: '不規則な軌道で飛び回っている',
  },
  O: {
    ch: 'O',
    name: 'オーガ',
    col: [1.0, 0.6, 0.15],
    form: 'humanoid',
    scale: 1.32,
    speed: 0.7,
    fl: 0,
    light: 5.5,
    trail: 1.5,
    solid: true,
    verb: '重い足音を響かせながら徘徊している',
  },
  w: {
    ch: 'w',
    name: 'ウィル・オ・ウィスプ',
    col: [0.3, 0.92, 1.0],
    form: 'orb',
    scale: 1,
    speed: 1.45,
    fl: 1.4,
    light: 5.5,
    trail: 9,
    verb: 'ゆらゆらと宙を漂っている',
  },
  W: {
    ch: 'W',
    name: 'レイス',
    col: [0.66, 0.38, 1.0],
    form: 'wraith',
    scale: 1,
    speed: 0.9,
    fl: 0.12,
    light: 5,
    trail: 5,
    verb: '音もなく滑るように彷徨っている',
  },
  G: {
    ch: 'G',
    name: 'ノーム',
    col: [0.95, 0.78, 0.5],
    form: 'humanoid',
    scale: 0.6,
    speed: 0.9,
    fl: 0,
    light: 3,
    trail: 0.5,
    peaceful: true,
    verb: '町の通りを、のんびりと歩いている',
  },
  x: {
    ch: 'x',
    name: '骸骨兵',
    col: [0.86, 0.84, 0.74],
    lcol: [0.55, 0.8, 1.0],
    form: 'humanoid',
    scale: 0.95,
    speed: 1.1,
    fl: 0,
    light: 3.5,
    trail: 0,
    rise: true,
    verb: '骨を鳴らしながら、錆びた剣を手に歩き回っている',
  },
  M: {
    ch: 'M',
    name: '動く鎧',
    col: [0.62, 0.66, 0.74],
    lcol: [1.0, 0.35, 0.2],
    form: 'humanoid',
    scale: 1.15,
    speed: 0.8,
    fl: 0,
    light: 2.5,
    trail: 0,
    heavy: true,
    guard: true,
    verb: '空っぽの兜の奥に赤い光を灯し、盾を構えて歩いている',
  },
  U: {
    ch: 'U',
    name: '人狼',
    col: [0.6, 0.5, 0.4],
    form: 'humanoid',
    scale: 1.0,
    speed: 0.95,
    fl: 0,
    light: 3,
    trail: 0,
    shift: 'Uw',
    verb: '背を丸め、鼻を鳴らして何かの匂いを嗅いでいる',
  },
  Uw: {
    ch: 'U',
    name: '狼になった人狼',
    col: [0.55, 0.5, 0.46],
    form: 'quad',
    scale: 1.35,
    speed: 2.1,
    fl: 0,
    light: 3,
    trail: 0,
    verb: '牙をむき、低くうなりながら駆けてくる',
  },
  A: {
    ch: 'A',
    name: '天使',
    col: [1.0, 0.92, 0.7],
    form: 'humanoid',
    scale: 1.1,
    speed: 1.0,
    fl: 0.45,
    light: 6,
    trail: 1.5,
    shooter: true,
    verb: '光の輪をいただき、翼をゆっくりと打って宙に浮かんでいる',
  },
  P: {
    ch: 'P',
    name: 'ファントム',
    col: [0.7, 0.8, 1.0],
    form: 'wraith',
    scale: 1.1,
    speed: 1.1,
    fl: 0.2,
    light: 0,
    trail: 0,
    invisible: true,
    verb: '姿は見えず、空気だけが揺らいでいる',
  },
};

/**
 * 生き物の強さ [体力, 最小のダメージ, 最大のダメージ, 攻撃の間の秒]（このゲームの数。段ごとに決めた）。
 * final・final2 は王の影の一つ目と二つ目の姿、dummy などは試しの間の的。表に無い種類は、src/lib/monsters.ts の statOf が並の強さにする
 */
export const MSTAT: Partial<Record<string, readonly [number, number, number, number]>> = {
  r: [5, 1, 3, 1.0],
  k: [6, 1, 4, 1.1],
  j: [7, 5, 9, 0.9],
  e: [15, 3, 7, 1.4],
  m: [10, 1, 5, 0.9],
  b: [3, 0, 0, 9],
  g: [13, 9, 16, 1.1],
  c: [8, 6, 11, 1.3],
  J: [42, 4, 9, 1.0],
  v: [15, 7, 14, 0.8],
  O: [47, 19, 27, 1.8],
  w: [8, 7, 13, 1.6],
  W: [42, 10, 22, 1.5],
  P: [17, 7, 16, 1.4],
  x: [14, 9, 17, 1.2],
  M: [68, 12, 22, 1.8],
  U: [38, 10, 17, 1.0],
  Uw: [38, 9, 17, 0.7],
  A: [51, 8, 15, 2.0],
  S: [17, 6, 14, 1.1],
  Zf: [21, 11, 18, 1.0],
  Zi: [21, 11, 18, 1.0],
  Zl: [21, 11, 18, 1.0],
  s: [15, 7, 14, 1.2],
  sw: [19, 5, 12, 1.2],
  B: [47, 6, 14, 1.6],
  N: [64, 10, 15, 1.5],
  l: [51, 7, 15, 1.4],
  K: [102, 11, 21, 2.0],
  T: [55, 17, 25, 1.7],
  Y: [255, 6, 11, 2.2],
  D: [128, 28, 42, 2.4],
  L: [30, 11, 20, 1.8],
  n: [10, 3, 7, 1.0],
  X: [200, 17, 28, 2.0],
  final: [320, 6, 11, 1.7],
  final2: [320, 8, 14, 1.25],
  // 試しの間の的（体力 60 で、攻撃しない）
  ...Object.fromEntries(DUMMY_KINDS.map((d) => [d.k, [60, 0, 0, 99] as const])),
};
/**
 * 主の体力（元の生き物の記号 sk → 値）。慣れた人が、そこまで進んだ体で30から90秒ほど戦う長さにする（はじめの技をひととおり見て、半分を切った後の技も見られる長さ。
 * 測り方は node tools/play.mjs --lord all --weapon all）
 */
export const LORD_HP: Partial<Record<string, number>> = { L: 160, D: 270, K: 200, S: 160, N: 240 };
