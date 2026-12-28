import { lookup, nth } from './array.ts';
import { say } from './lang.ts';
import { clamp } from './rng.ts';
import { css, cssOf } from './color.ts';
import { ALTAR_W } from './hud.ts';
import { visW, wrapPlain } from './text.ts';

/** 特性の段（0 から 5）。特性の説明 traitDescription は、範囲の外の段では空を返す */
export type TraitLv = 0 | 1 | 2 | 3 | 4 | 5;
/** 段の一覧（0 から 5） */
export const TRAIT_LVS: readonly TraitLv[] = [0, 1, 2, 3, 4, 5];
type Six = readonly [number, number, number, number, number, number];
/** 特性の段（0 から 5）ごとの値 */
export const TRAIT_VALUES = {
  count: [0, 1, 1, 2, 2, 3],
  pierce: [0, 1, 1, 2, 3, 3],
  bounce: [0, 1, 2, 2, 3, 3],
  homing: [0, 10, 15, 20, 25, 30],
  range: [1, 1.2, 1.35, 1.5, 1.65, 1.8],
  speed: [1, 1.15, 1.25, 1.35, 1.45, 1.6],
  width: [0, 0.15, 0.25, 0.35, 0.45, 0.6],
  knock: [1, 1.5, 1.8, 2.1, 2.4, 2.8],
  stagger: [0, 0.3, 0.45, 0.6, 0.75, 0.9],
  charge: [1, 0.9, 0.82, 0.75, 0.68, 0.6],
  length: [1, 1.2, 1.35, 1.5, 1.65, 1.8],
  focus: [0, 0.2, 0.4, 0.6, 0.8, 1.0],
  size: [1, 1.15, 1.3, 1.45, 1.6, 1.8],
  pull: [0, 2.5, 3, 3.5, 4, 4.5],
  fall: [1, 0.85, 0.75, 0.65, 0.55, 0.45],
  stride: [0, 0.6, 1.0, 1.4, 1.8, 2.2],
  link: [1, 0.85, 0.75, 0.65, 0.55, 0.45],
  after: [0, 1, 1, 2, 2, 3],
  area: [1, 1.15, 1.3, 1.45, 1.6, 1.8],
  span: [1, 1.25, 1.5, 1.75, 2, 2.3],
  accuracy: [0, 1, 2, 3, 4, 5],
  parry: [0, 1, 1.25, 1.5, 1.75, 2],
} satisfies Record<string, Six>;
/** 特性「速さ」の、増えた速さのうち傷に足す割合 */
export const SPEED_HIT = 0.7;
export type TraitKey = keyof typeof TRAIT_VALUES;
/** 1 を基準にした割合を、増える % にする（1.2 → 20） */
export const pct = (v: number): number => Math.round((v - 1) * 100);
/** 特性の説明（段 lv、増える物の名前 what） */
export const TRAIT_DESCRIPTIONS: Record<TraitKey, (lv: TraitLv, what?: string) => string> = {
  count: (lv, what) => say`${what}が ${TRAIT_VALUES.count[lv]} つ増える`,
  pierce: (lv) => (lv === 5 ? say`敵を ${TRAIT_VALUES.pierce[lv]} 体と壁か柱を一度貫く` : say`敵を ${TRAIT_VALUES.pierce[lv]} 体貫く`),
  bounce: (lv) => say`壁で ${TRAIT_VALUES.bounce[lv]} 回跳ねる`,
  homing: (lv) => say`飛びながら敵の方へ曲がる（${TRAIT_VALUES.homing[lv]}度）`,
  range: (lv) => say`${pct(TRAIT_VALUES.range[lv])}% 遠くまで飛ぶ`,
  speed: (lv) => say`${pct(TRAIT_VALUES.speed[lv])}% 速く飛び、${Math.round((TRAIT_VALUES.speed[lv] - 1) * SPEED_HIT * 100)}% 強く刺さる`,
  width: (lv) => say`当たる幅が ${Math.round(TRAIT_VALUES.width[lv] * 100)}cm 広がる`,
  knock: (lv) => say`${TRAIT_VALUES.knock[lv]}倍強く押し返し、壁に当てると傷つける`,
  stagger: (lv) => say`当たった敵の攻撃の構えを、${Math.round(TRAIT_VALUES.stagger[lv] * 100)}% で崩す`,
  charge: (lv) => say`詠唱が ${Math.round((1 - TRAIT_VALUES.charge[lv]) * 100)}% 速い`,
  length: (lv) => say`帯が ${pct(TRAIT_VALUES.length[lv])}% 長く届く`,
  focus: (lv) => say`照らし続けるほど強まる（最大 +${Math.round(TRAIT_VALUES.focus[lv] * 100)}%）`,
  size: (lv) => say`${pct(TRAIT_VALUES.size[lv])}% 大きい`,
  pull: (lv) => say`周りの敵を引き寄せる（${TRAIT_VALUES.pull[lv]}m）`,
  fall: (lv) => say`降るまでが ${Math.round((1 - TRAIT_VALUES.fall[lv]) * 100)}% 短い`,
  stride: (lv) => say`駆ける距離が ${TRAIT_VALUES.stride[lv]}m 伸びる`,
  link: (lv) => say`次に駆けるまでの間が ${Math.round((1 - TRAIT_VALUES.link[lv]) * 100)}% 短い`,
  after: (lv) => say`駆けた跡に、刃の残像が ${TRAIT_VALUES.after[lv]} つ残って当たる`,
  area: (lv) => say`雨の範囲が ${pct(TRAIT_VALUES.area[lv])}% 広い`,
  span: (lv) => say`雨が ${pct(TRAIT_VALUES.span[lv])}% 長く降る`,
  accuracy: (lv) => say`ばらつきが ${16 * lv}% 小さく、少し敵へ曲がる`,
  parry: (lv) => say`振った刃で光の矢を撃ち手へ斬り返す（傷 ${TRAIT_VALUES.parry[lv]}倍）`,
};
/** 武器の特性（名前と、段ごとの説明） */
export interface Trait {
  name: string;
  d: (lv: TraitLv) => string;
}
export const defineTrait = (k: TraitKey, name: string, what?: string): Trait => ({ name, d: (lv) => TRAIT_DESCRIPTIONS[k](lv, what) });
/** 武器ごとに付きうる特性 */
export const TRAITS: Record<string, Partial<Record<TraitKey, Trait>>> = {
  blade: {
    count: defineTrait('count', '数', '風の刃'),
    range: defineTrait('range', '飛距離'),
    width: defineTrait('width', '刃の幅'),
    knock: defineTrait('knock', '押し返し'),
    parry: defineTrait('parry', '返し刃'),
  },
  dash: {
    stride: defineTrait('stride', '駆ける距離'),
    link: defineTrait('link', '駆ける間'),
    after: defineTrait('after', '残像'),
    range: defineTrait('range', '突きの飛距離'),
  },
  gsword: {
    width: defineTrait('width', '刃の幅'),
    charge: defineTrait('charge', '溜めの速さ'),
    knock: defineTrait('knock', '押し返し'),
    stagger: defineTrait('stagger', 'よろめき'),
  },
  bolt: {
    count: defineTrait('count', '数', '矢'),
    pierce: defineTrait('pierce', '貫き'),
    homing: defineTrait('homing', 'ホーミング'),
    speed: defineTrait('speed', '矢の速さ'),
  },
  rain: {
    area: defineTrait('area', '雨の広さ'),
    charge: defineTrait('charge', '引きの速さ'),
    span: defineTrait('span', '降る長さ'),
    count: defineTrait('count', '数', '矢'),
  },
  rapid: {
    count: defineTrait('count', '数', '矢'),
    accuracy: defineTrait('accuracy', '精密'),
    charge: defineTrait('charge', '装填の速さ'),
    knock: defineTrait('knock', '押し返し'),
  },
  orb: {
    count: defineTrait('count', '数', '弾'),
    bounce: defineTrait('bounce', '跳ね返り'),
    speed: defineTrait('speed', '弾の速さ'),
    knock: defineTrait('knock', '押し返し'),
  },
  beam: { length: defineTrait('length', '帯の長さ'), bounce: defineTrait('bounce', '跳ね返り'), focus: defineTrait('focus', '収束') },
  star: {
    count: defineTrait('count', '数', '光の柱'),
    size: defineTrait('size', '柱の大きさ'),
    fall: defineTrait('fall', '降る速さ'),
    pull: defineTrait('pull', '引き寄せ'),
  },
  mstaff: {
    charge: defineTrait('charge', '満ちる速さ'),
    size: defineTrait('size', '月の大きさ'),
    pull: defineTrait('pull', '潮'),
    count: defineTrait('count', '数', '光の弾'),
  },
};

/** ルーンに付いた特性（種類 k と段 lv） */
export interface RuneTrait {
  k: string;
  lv: number;
}
/** ルーン（武器も、性質・発動・効き方・護符も） */
export interface Rune {
  /** 探索の中で通しの番号（makeRune が付ける） */
  uid: number;
  type: string;
  strong?: boolean;
  traits?: RuneTrait[];
  named?: unknown;
}
/** 特性の名前（武器 w に無い特性なら、種類の名前のまま） */
export const traitName = (w: string, t: { k: string; lv?: number }): string => {
  const tw: Partial<Record<string, Trait>> | undefined = TRAITS[w],
    tr = tw && tw[t.k];
  return tr ? say(tr.name) : t.k;
};
/** 術（sp）の特性 k の段（無ければ 0） */
export const traitLevel = (sp: { tr?: Partial<Record<string, number>> } | null | undefined, k: string): number =>
  (sp && sp.tr && sp.tr[k]) || 0;
/** 術（sp）の特性 k の値 */
export const traitValue = (sp: Parameters<typeof traitLevel>[0], k: TraitKey): number | undefined => TRAIT_VALUES[k][traitLevel(sp, k)];
/** ルーンの特性の一覧（無ければ空） */
export const runeTraits = (ru: Rune | null | undefined): RuneTrait[] => (ru && ru.traits) || [];
/** 特性の段の色（並：白、1：青、3：緑、5：金） */
export const TIER_COL: [number, number, number][] = [
  [0.9, 0.9, 0.95],
  [0.45, 0.72, 1.0],
  [0.45, 1.0, 0.55],
  [1.0, 0.82, 0.3],
];
/** 武器の名前の色（特性が無ければ ''、段5か名のある武器なら金） */
export const weaponCol = (ru: Rune | null | undefined): string => {
  const tr = runeTraits(ru);
  if (!tr.length) return '';
  return tr.some((t) => t.lv >= 5) || ru?.named ? css(nth(TIER_COL, 3)) : '#9fdcf0';
};

/** 性質の反応（二つの性質が重なった時） */
export const REACT: Record<string, { name: string; pair: string; desc: string }> = {
  steam: { name: '蒸気', pair: '火 × 氷', desc: '凍えたものを焼くと、蒸気が噴き出して周りを巻き込む' },
  blast: { name: '爆炎', pair: '火 × 毒', desc: '毒に蝕まれたものに火をつけると、弾けて燃え広がる' },
  overload: { name: '過熱', pair: '火 × 雷', desc: '燃えるものと雷が重なると、周りを吹き飛ばす' },
  shatter: { name: '砕氷', pair: '氷 × 雷', desc: '凍えたものに雷を落とすと、氷ごと砕ける' },
  frostbite: { name: '凍える毒', pair: '氷 × 毒', desc: '凍えと毒が重なると、毒が長く深く残る' },
  contagion: { name: '毒の伝播', pair: '雷 × 毒', desc: '毒に蝕まれたものに雷が走ると、毒が周りへ移る' },
};

/** 手の枠の数の上限 */
export const SLOT_MAX = 4;
/** 両手持ちの武器の枠の数 */
export const TWO_SLOTS = 6;
// the same element twice or more in one hand resonates
/** 同じ性質のルーンの数（0 から 4）ごとの強さ */
export const ELEM_POW = [1, 1, 1.4, 1.7, 1.9];
/** 手（左手・右手） */
export interface Hand {
  slots?: (Rune | null | undefined)[];
  slotN?: number;
}
/** 手に付けたルーン（使える枠の分だけ、空きを除く） */
export const handRunes = (H: Hand): Rune[] => (H.slots || []).slice(0, H.slotN || 2).filter((r): r is Rune => Boolean(r));
/** 手に付けた、性質 el のルーンの数 */
export const elemCount = (H: Hand, el: string): number => handRunes(H).filter((r) => r.type === el).length;

/** ルーンの種類（武器・性質・発動・効き方・護符） */
export const RUNE_TYPES = {
  atk: ['blade', 'bolt', 'orb', 'beam', 'dash', 'rain', 'rapid', 'star', 'gsword', 'mstaff'],
  elem: ['fire', 'ice', 'thunder', 'poison'],
  trig: ['dodge', 'kill'],
  mod: ['m_chain', 'm_area', 'm_dur'],
  body: ['swift', 'roll', 'quick', 'lamp', 'mend', 'linger', 'hush', 'ward'],
};
/** ルーン文字を描くフォント */
export const RUNE_FONT = '"Noto Sans Runic","Segoe UI Historic","Segoe UI Symbol",FreeMono,Unifont,serif';
/** 保存したルーン（墓の記録などに書く形。前の版の記録には、strong・traits が無いこともある） */
export interface SavedRune {
  type: string;
  strong?: boolean;
  traits?: RuneTrait[];
}
/** ルーンを保存する形（種類・強い印・特性） */
export const serializeRune = (ru: Rune): { type: string; strong: boolean; traits: RuneTrait[] } => ({
  type: ru.type,
  strong: !!ru.strong,
  traits: (ru.traits || []).map((t) => ({ k: t.k, lv: t.lv })),
});

/** 装備の画面：ルーンの種類ごとの括弧と名前 */
export const CAT_BR: Record<string, [string, string]> = {
  atk: ['', ''],
  elem: ['(', ')'],
  trig: ['&lt;', '&gt;'],
  mod: ['{', '}'],
  body: ['', ''],
};
export const CAT_NAME: Record<string, string> = { atk: '武器', elem: '性質', trig: '発動', mod: '効き方', body: '護符' };
/** 装備の画面：空きの枠のボタン */
export function emptyChip(cat: string, attrs: string): string {
  const br = cat === 'atk' ? ['', ''] : cat === 'body' ? ['"', ''] : cat === 'rune' ? ['[', ']'] : CAT_BR[cat] || ['', ''];
  return say`<button class="row rs empty" ${attrs}><span class="mk"> </span><span class="dim">${br[0]} 空き ${br[1]}</span></button>`;
}

// ---------------------------------------------------------------- 立て直し・眠っている相手・ルーンの定義
/** 立て直し（rally）で体力が戻る、当たりの種類 */
export const RALLY_FROM = new Set(['blade', 'magic', 'fire', 'thunder', 'poison', 'ice']);
/** 眠っている相手への倍率 */
export const SLEEP_MULT = 3;

/** ルーンの定義（武器・性質・発動・効き方・護符など） */
export interface RuneDef {
  /** 種類（atk 武器・sub・elem 性質・trig 発動・body 護符・open・mod 効き方） */
  cat: string;
  /** 文字 */
  ch?: string;
  name: string;
  /** 武器の種類の名前（剣・弓・杖など） */
  wk?: string;
  /** 詠唱の秒 */
  chant?: number;
  dmg?: readonly number[];
  /** 立ち直りの秒 */
  rec?: number;
  /** 効く効き方（連鎖・範囲など。効き方のルーンの mk。modWorks が見る） */
  aff: readonly string[];
  desc?: string;
  /** 両手で持つ（左右で別の撃ち方 L・R） */
  two?: boolean;
  L?: string;
  R?: string;
  reach?: number;
  arc?: number;
  pre?: string;
  col?: readonly number[];
  short?: string;
  sh?: string;
  nm?: string;
  unit?: string;
  /** 効き方のルーンの種類 */
  mk?: string;
  val?: number;
}
/** ルーンの定義（種類 → 定義） */
export const RUNE_DEF: Record<string, RuneDef> = {
  blade: {
    cat: 'atk',
    ch: ')',
    name: '小剣',
    wk: '剣',
    chant: 0,
    dmg: [4, 6],
    rec: 0.42,
    aff: ['count'],
    desc: '目の前を薙ぐ。詠唱はいらない',
  },
  bolt: {
    cat: 'atk',
    ch: '}',
    name: '短弓',
    wk: '弓',
    two: true,
    L: 'bolt',
    R: 'bpower',
    chant: 0.4,
    dmg: [3, 5],
    rec: 0.12,
    aff: ['count', 'bounce', 'homing'],
    desc: '左：素早く射る　右：引き絞って、強く貫く一矢',
  },
  orb: {
    cat: 'atk',
    ch: '/',
    name: '樫の小杖',
    wk: '杖',
    chant: 0.8,
    dmg: [5, 8],
    rec: 0.15,
    aff: ['count', 'bounce', 'homing'],
    desc: '光の弾を放つ。弧を描いて飛び、落ちた所で弾ける',
  },
  beam: {
    cat: 'atk',
    ch: '/',
    name: '水晶の籠手',
    wk: '籠手',
    chant: 0.3,
    dmg: [1, 2],
    rec: 0.25,
    aff: ['count', 'bounce'],
    desc: '溜めて放つと、しばらく光の帯で照らし続ける',
  },
  dash: {
    cat: 'atk',
    ch: ')',
    name: '風走りの細剣',
    wk: '剣',
    chant: 0,
    dmg: [4, 6],
    rec: 0.55,
    aff: [],
    desc: '斬りながら、前へ駆け抜ける。通り抜けた敵を斬る',
  },
  rain: {
    cat: 'atk',
    ch: '}',
    name: '雨降らしの長弓',
    wk: '弓',
    two: true,
    L: 'rshot',
    R: 'rain',
    chant: 0.9,
    dmg: [2, 3],
    rec: 0.3,
    aff: ['count', 'bounce', 'homing'],
    desc: '左：遠くへ射る　右：狙った所に、壁を越えて矢の雨を降らせる',
  },
  bpower: { cat: 'sub', name: '強弓', chant: 0.8, dmg: [6, 9], rec: 0.4, aff: ['count', 'bounce', 'homing'] },
  rshot: { cat: 'sub', name: '遠矢', chant: 0.5, dmg: [4, 6], rec: 0.3, aff: ['count', 'bounce', 'homing'] },
  rapid: {
    cat: 'atk',
    ch: '}',
    name: '早撃ちの連弩',
    wk: '弓',
    chant: 0.3,
    dmg: [2, 3],
    rec: 0.35,
    aff: ['count', 'bounce', 'homing'],
    desc: '矢を、素早く3本続けて撃つ',
  },
  star: {
    cat: 'atk',
    ch: '/',
    name: '隕鉄の小杖',
    wk: '杖',
    chant: 0.7,
    dmg: [6, 9],
    rec: 0.25,
    aff: ['count'],
    desc: '狙った所に、少し遅れて光の柱が降る',
  },
  gsword: {
    cat: 'atk',
    ch: ')',
    name: '遠鳴りの両手剣',
    wk: '剣',
    two: true,
    L: 'gsweep',
    R: 'gwave',
    chant: 0,
    dmg: [7, 10],
    rec: 0.8,
    aff: ['count'],
    desc: '左：大きく薙ぐ　右：溜めて、加速する大きな風の刃を飛ばす',
  },
  mstaff: {
    cat: 'atk',
    ch: '/',
    name: '満ち月の長杖',
    wk: '杖',
    two: true,
    L: 'mshot',
    R: 'mmoon',
    chant: 0.3,
    dmg: [3, 4],
    rec: 0.25,
    aff: ['count', 'bounce', 'homing'],
    desc: '左：光の弾を撃つ　右：溜めるほど大きな光の月を放つ',
  },
  gsweep: { cat: 'sub', name: '薙ぎ', chant: 0, dmg: [7, 10], rec: 0.8, reach: 2.7, arc: 0.75, aff: ['count'] },
  gwave: { cat: 'sub', name: '遠鳴りの刃', chant: 1.0, dmg: [8, 12], rec: 0.6, aff: ['count'] },
  mshot: { cat: 'sub', name: '光の弾', chant: 0.3, dmg: [3, 4], rec: 0.25, aff: ['count', 'bounce', 'homing'] },
  mmoon: { cat: 'sub', name: '光の月', chant: 0.8, dmg: [6, 9], rec: 0.5, aff: ['count'] },
  fire: {
    cat: 'elem',
    ch: 'ᚲ',
    name: '火',
    pre: '炎の',
    col: [1.0, 0.5, 0.16],
    aff: ['chain', 'area', 'dur'],
    desc: '燃え移り、草や干し草にも火をつける',
  },
  ice: {
    cat: 'elem',
    ch: 'ᛁ',
    name: '氷',
    pre: '氷の',
    col: [0.55, 0.86, 1.0],
    aff: ['chain', 'area', 'dur'],
    desc: '凍えさせ、動きを鈍らせる',
  },
  thunder: {
    cat: 'elem',
    ch: 'ᛊ',
    name: '雷',
    pre: '雷の',
    col: [1.0, 0.92, 0.45],
    aff: ['chain', 'area', 'dur'],
    desc: '痺れさせ、近くの敵へ跳ぶ。水の中の敵によく通る',
  },
  poison: { cat: 'elem', ch: 'ᚾ', name: '毒', pre: '毒の', col: [0.45, 1.0, 0.35], aff: ['chain', 'area', 'dur'], desc: 'じわじわと蝕む' },
  dodge: {
    cat: 'trig',
    ch: 'ᚱ',
    name: '攻撃をかわした時',
    short: 'かわした時',
    aff: [],
    desc: '敵の攻撃を転がってかわした瞬間、この手の攻撃が、かわした相手へひとりでに放たれる',
  },
  kill: {
    cat: 'trig',
    ch: 'ᚺ',
    name: '敵を倒した時',
    short: '倒した時',
    aff: [],
    desc: '敵を倒した時、この手の攻撃が近くの敵へひとりでに放たれる',
  },
  swift: {
    cat: 'body',
    ch: '"',
    col: [1.0, 0.86, 0.62],
    name: '疾風の護符',
    aff: [],
    desc: '走るのが速くなる。1.5秒走り続けると勢いが乗り、次の一撃の傷が 1.7倍になる',
  },
  roll: {
    cat: 'body',
    ch: '"',
    col: [1.0, 0.86, 0.62],
    name: '身軽の護符',
    aff: [],
    desc: '転がる距離が伸び、転がってぶつかった敵を、傷つけて押しのける',
  },
  quick: { cat: 'body', ch: '"', col: [1.0, 0.86, 0.62], name: '早口の護符', aff: [], desc: '詠唱の時間が 30% 短くなる' },
  lamp: {
    cat: 'body',
    ch: '"',
    col: [1.0, 0.86, 0.62],
    name: '灯火の護符',
    aff: [],
    desc: '灯りが遠くまで届き、灯りに照らされた近くの敵の動きが鈍る',
  },
  mend: {
    cat: 'body',
    ch: '"',
    col: [1.0, 0.86, 0.62],
    name: '癒しの護符',
    aff: [],
    desc: '取り戻せる体力が長く残り、攻めて取り戻す量も増える',
  },
  linger: {
    cat: 'body',
    ch: '"',
    col: [1.0, 0.86, 0.62],
    name: '余韻の護符',
    aff: [],
    desc: '燃焼・凍え・毒が長く続く。倒した敵にかかっていた物は、近くの敵へ移る',
  },
  hush: {
    cat: 'body',
    ch: '"',
    col: [1.0, 0.86, 0.62],
    name: '忍び足の護符',
    aff: [],
    desc: '敵に気づかれにくくなり、まだ気づいていない敵への一撃の傷が 2.2倍になる',
  },
  slotopt: { cat: 'open', ch: '{', col: [1.0, 0.9, 0.6], name: '枠', aff: [], desc: '' },
  forgeopt: { cat: 'open', ch: 'T', col: [0.7, 0.85, 1.0], name: '鍛え', aff: [], desc: '' },
  m_count: {
    cat: 'mod',
    sh: '数',
    nm: '数',
    unit: '',
    ch: 'ᚷ',
    col: [0.85, 0.8, 1.0],
    name: '数 +1',
    mk: 'count',
    val: 1,
    aff: [],
    desc: 'その手の攻撃の数が 1 増える。短弓なら矢が2本、樫の小杖なら弾が2つ、小剣なら2度薙ぐ',
  },
  m_bounce: {
    cat: 'mod',
    sh: '跳返',
    nm: '跳ね返り',
    unit: '',
    ch: 'ᚢ',
    col: [0.85, 0.8, 1.0],
    name: '跳ね返り +2',
    mk: 'bounce',
    val: 2,
    aff: [],
    desc: '壁で 2 回多く跳ねる',
  },
  m_homing: {
    cat: 'mod',
    sh: '追尾',
    nm: 'ホーミング',
    unit: '度',
    ch: 'ᛉ',
    col: [0.85, 0.8, 1.0],
    name: 'ホーミング +20度',
    mk: 'homing',
    val: 20,
    aff: [],
    desc: '飛びながら、敵の方へ曲がる',
  },
  m_chain: {
    cat: 'mod',
    sh: '連鎖',
    nm: '連鎖',
    unit: '',
    ch: 'ᚹ',
    col: [0.85, 0.8, 1.0],
    name: '連鎖 +1',
    mk: 'chain',
    val: 1,
    aff: [],
    desc: '性質の連鎖が 1 増える。雷なら、もう1体へ跳ぶ',
  },
  m_area: {
    cat: 'mod',
    ch: 'ᛈ',
    col: [0.85, 0.8, 1.0],
    sh: '広さ',
    nm: '広がり',
    unit: '%',
    name: '広がり +30%',
    mk: 'area',
    val: 30,
    aff: [],
    desc: '性質の効果が広がる。炎の燃え広がりや、霧の広さなど',
  },
  m_dur: {
    cat: 'mod',
    ch: 'ᚠ',
    col: [0.85, 0.8, 1.0],
    sh: '長さ',
    nm: '長さ',
    unit: '%',
    name: '長さ +50%',
    mk: 'dur',
    val: 50,
    aff: [],
    desc: '性質の効果が長く続く。燃焼や凍えなど',
  },
  ward: {
    cat: 'body',
    ch: '"',
    col: [1.0, 0.86, 0.62],
    name: '守りの護符',
    aff: [],
    desc: '9秒ごとに光の輪がまとわり、次に受ける傷を半分にして、近くの敵を押し返す',
  },
};
/** 生き物ごとの、性質の効き目の倍率（種類 → 性質 → 倍率。試しの間の的は boot が足す） */
export const ELEMENT_MULTIPLIERS: Record<string, Record<string, number>> = {
  L: { poison: 0.2, fire: 2 },
  x: { poison: 0.2 },
  M: { poison: 0.2, thunder: 2 },
  lord: { poison: 0.5 },
  Y: { poison: 0.2, thunder: 2 },
  Rc: { poison: 0.2, thunder: 2 },
  Re: { poison: 0.2, thunder: 2 },
  Rw: { poison: 0.2, thunder: 2 },
  l: { fire: 0.2, ice: 2 },
  Zf: { fire: 0.2, ice: 2 },
  D: { fire: 0.2, ice: 1.5 },
  Zi: { ice: 0.2, fire: 2 },
  Zl: { thunder: 0.2 },
  N: { fire: 0.5, thunder: 2 },
  K: { fire: 0.5, thunder: 2 },
  f: { thunder: 2 },
  n: { poison: 0.25 },
  B: { poison: 0.2, fire: 2 },
  S: { fire: 2 },
  j: {},
  T: { fire: 1.5 },
};

// ---------------------------------------------------------------- ルーンの名前・色・付け方。表だけに頼る物
// 表の先頭が武器を代表する特性になる。並べ替えも武器の性能に影響する。
export const WEAPON_SIG = (t: string): string[] => Object.keys(TRAITS[t] || {}).slice(0, 2);
export function rollTraits<T extends Rune | null | undefined>(ru: T, d: number, bonus?: number): T {
  if (!ru || lookup(RUNE_DEF, ru.type).cat !== 'atk' || !TRAITS[ru.type]) return ru;
  const tier = Math.min(4, clamp(Math.floor(((d || 1) - 1) / 3), 0, 3) + (bonus || 0));
  ru.traits = tier > 0 ? WEAPON_SIG(ru.type).map((k) => ({ k, lv: tier })) : [];
  return ru;
}
/** ルーンの色（強い物は金、色の決まったルーンはその色、ほかは並の色） */
export const runeColor = (ru: Rune): readonly number[] | undefined => {
  if (ru.strong) return TIER_COL[3]; // 表を引く前に見る
  return lookup(RUNE_DEF, ru.type).col || TIER_COL[0];
};
/** 効き方のルーンの値（強い物は2倍。効き方でないルーンは、値 val が無いので NaN） */
export const modifierValue = (ru: Rune): number => (lookup(RUNE_DEF, ru.type).val ?? NaN) * (ru.strong ? 2 : 1);
/** ルーンの名前（効き方のルーンは「連鎖 +1」のように値も） */
export const runeName = (ru: Rune): string => {
  const d = lookup(RUNE_DEF, ru.type);
  return d.cat === 'mod' ? say`${d.nm} +${modifierValue(ru)}${d.unit}` : say(d.name);
};
/** 手に入れた時の呼び方（武器と護符は名前、ほかは名前のあとに「のルーン」） */
export const thingLabel = (ru: Rune): string => {
  const d = lookup(RUNE_DEF, ru.type);
  return d.cat === 'atk' || d.cat === 'body' ? say(d.name) : say`${runeName(ru)}のルーン`;
};
/** ルーンの短い名前 */
export const runeShort = (ru: Rune): string => {
  const d = lookup(RUNE_DEF, ru.type);
  return d.cat === 'mod' ? say`${d.sh} +${modifierValue(ru)}${d.unit === '%' ? '%' : ''}` : say(d.short || d.name);
};
/** 手の名前（性質の前置きと武器の名前。武器が無ければ素手） */
export function handName(H: { atk: Rune | null; elem?: Rune | null | undefined }): string {
  const w = H.atk ? lookup(RUNE_DEF, H.atk.type).name : '素手';
  return H.elem ? say`${lookup(RUNE_DEF, H.elem.type).pre}${w}` : say(w);
}
/** 性質の色（性質が無ければ白っぽい紫） */
export const elementColor = (el: string | null | undefined): readonly number[] | undefined =>
  el ? lookup(RUNE_DEF, el).col : [0.85, 0.8, 1.0];
/** 効き方 mk のルーンが効く武器の名前（無ければ性質のルーン） */
export const modTargets = (mk: string): string => {
  const w = RUNE_TYPES.atk.filter((t) => lookup(RUNE_DEF, t).aff.includes(mk)).map((t) => say(lookup(RUNE_DEF, t).name));
  return w.length ? w.join(say('・')) : say('性質のルーン（炎・氷・雷・毒）');
};
/** 効き方 mk のルーンが、手 H で効くか（武器か、手の性質がその効き方を受ける時） */
export function modWorks(mk: string, H: Hand & { atk?: Rune | null }): boolean {
  const A = H.atk ? lookup(RUNE_DEF, H.atk.type) : null;
  if (A && A.aff.includes(mk)) return true;
  return handRunes(H).some((r) => lookup(RUNE_DEF, r.type).cat === 'elem' && lookup(RUNE_DEF, r.type).aff.includes(mk));
}
/** 手 H の枠 i に、ルーン ru を付けられるか（性質は2種類まで、発動は1つ、同じ効き方は2つまで） */
export function canPut(H: Hand, i: number, ru: Rune): boolean {
  const d = lookup(RUNE_DEF, ru.type);
  if (!['elem', 'trig', 'mod'].includes(d.cat) || i >= (H.slotN || 2)) return false;
  const others = (H.slots || []).slice(0, H.slotN || 2).filter((r, j): r is Rune => !!r && j !== i && r !== ru);
  return slotsAllow(others, ru, d.cat);
}
/** ほかのルーン others と並べて、ru を付けられるか（canPut と canPutAt の共通の決まり） */
export function slotsAllow(others: readonly Rune[], ru: Rune, cat: string): boolean {
  if (cat === 'elem') {
    const el = new Set(others.filter((r) => lookup(RUNE_DEF, r.type).cat === 'elem').map((r) => r.type));
    el.add(ru.type);
    if (el.size > 2) return false;
  }
  if (cat === 'trig' && others.some((r) => lookup(RUNE_DEF, r.type).cat === 'trig')) return false;
  if (cat === 'mod' && others.filter((r) => r.type === ru.type).length >= 2) return false;
  return true;
}
/** 手 H の、次に放つ性質（二つの性質は turn で交代）と、発動のルーンを決める */
export function syncHand(H: Hand & { turn?: number; elem?: Rune | null | undefined; trig?: Rune | null | undefined }): void {
  const rs = handRunes(H),
    els = [...new Set(rs.filter((r) => lookup(RUNE_DEF, r.type).cat === 'elem').map((r) => r.type))];
  const et = els.length ? els[(H.turn || 0) % els.length] : null;
  H.elem = et ? (rs.find((r) => r.type === et) ?? null) : null;
  H.trig = rs.find((r) => lookup(RUNE_DEF, r.type).cat === 'trig') || null;
}
/** 武器 w の特性 t の説明（その段の。無い特性と、段が 0 から 5 でない時は空） */
export const traitDescription = (w: string, t: { k: string | undefined; lv: number | undefined }): string => {
  const tw: Partial<Record<string, Trait>> | undefined = TRAITS[w],
    T = tw && t.k !== undefined ? tw[t.k] : undefined,
    lv = TRAIT_LVS.find((x) => x === t.lv);
  return T && lv !== undefined ? T.d(lv) : '';
};
/** 祭壇とレベルアップの画面の、下の説明の行の数（3つの選択肢の効き目を、2行ずつ並べられる） */
export const DETAIL_ROWS = 6;
/** 選択肢の名前・色・効き目（祭壇とレベルアップの画面で、どれも選んでいない時に並べる） */
export interface Gist {
  name: string;
  col: string;
  desc: string;
}
/** ルーン・護符・武器 ru の、名前と効き目 */
export function gistOf(ru: Rune): Gist {
  const d = lookup(RUNE_DEF, ru.type);
  return { name: runeName(ru), col: d.cat === 'atk' ? '#e6e0ff' : cssOf(runeColor(ru)), desc: say(String(d.desc)) };
}
/** 選択肢の名前と効き目を並べた行（1つにつき2行まで。HTML の文字列）。乗せて回らなくても、見比べて選べるように */
export function gistLines(list: readonly Gist[]): string[] {
  return list.flatMap((g) => {
    const text = g.name + say('：') + g.desc,
      wide = wrapPlain(text, ALTAR_W - 4),
      // 2行目が1、2文字だけになる時は、早めに折る
      ls = wide.length === 2 && visW(wide[1] ?? '') < 8 ? wrapPlain(text, ALTAR_W - 14) : wide;
    return ls.slice(0, 2).map((t, i) => {
      const cut = i === 1 && ls.length > 2 ? t.slice(0, -1) + '…' : t;
      return i
        ? `  <span class="lab">${cut}</span>`
        : `<span style="color:${g.col}">${g.name}</span><span class="lab">${cut.slice(g.name.length)}</span>`;
    });
  });
}
/** ルーン ru の説明の5行（装備の画面と祭壇の画面の下に出す。HTML の文字列） */
export function detailLines(ru: Rune): string[] {
  const d = lookup(RUNE_DEF, ru.type),
    desc = wrapPlain(say(String(d.desc)), ALTAR_W - 8),
    g = `<b class="rn" style="color:${cssOf(runeColor(ru))}">${String(d.ch)}</b>`;
  if (d.cat === 'atk') {
    const tr = runeTraits(ru);
    return [
      say`${d.name}　<span class="lab">（${d.two ? '両手・' : ''}${d.wk || '武器'}・${(d.chant ?? 0) > 0 ? say`詠唱 ${String(d.chant)}秒` : '詠唱なし'}）</span>`,
      say`    <span class="lab">攻撃　${String(d.desc)}</span>`,
      ...[0, 1, 2].map((i) => {
        const t = tr[i];
        return t
          ? say`    <span style="color:${cssOf(TIER_COL[1])}">特性　${traitName(ru.type, t)} Lv${t.lv}</span><span class="lab">：${traitDescription(ru.type, t)}</span>`
          : i === 0
            ? say('    <span class="dim">特性なし</span>')
            : '';
      }),
    ];
  }
  if (d.cat === 'body')
    return [
      `${g} ${say(d.name)}`,
      `    <span class="lab">${desc[0] || ''}</span>`,
      `    <span class="lab">${desc[1] || ''}</span>`,
      say`    <span class="dim">同じ護符を二つ着けると、効果が重なる</span>`,
      say`    <span class="lab">着ける所：身の護符の枠（開いている枠だけ。どのビルドでも共通）</span>`,
    ];
  if (d.cat === 'mod')
    return [
      say`${g} ${runeName(ru)}　<span class="lab">（効き方のルーン${ru.strong ? '・強い版' : ''}）</span>`,
      ...desc.slice(0, 2).map((t) => `    <span class="lab">${t}</span>`),
      // 効く武器が多いと2行になる。5行に入りきらない時は、最後の「はめる所」を出さない
      ...wrapPlain(say`効くもの：${modTargets(d.mk ?? '')}`, ALTAR_W - 8).map((t) => `    <span class="dim">${t}</span>`),
      say`    <span class="lab">はめる所：手のルーンの枠（同じ変化は1つの手に2つまで）</span>`,
    ].slice(0, 5);
  return [
    say`${g} ${d.name}のルーン　<span class="lab">（${String(CAT_NAME[d.cat])}）</span>`,
    `    <span class="lab">${desc[0] || ''}</span>`,
    `    <span class="lab">${desc[1] || ''}</span>`,
    d.cat === 'trig' ? '' : say`    <span class="dim">2種類なら交互に撃つ。同じ性質を重ねると強まる</span>`,
    say`    <span class="lab">はめる所：手のルーンの枠（${d.cat === 'trig' ? '発動は1つの手に1つまで' : '性質は1つの手に2種類まで'}）</span>`,
  ];
}
