// オンラインでやりとりする物の形と、届いた物を確かめる関数。サーバー（worker/）とゲームの両方が使う。
// どちらの側も、相手を信じない：形・大きさ・範囲が決まりに合わない物は、直さずに捨てる（null）。知らない欄は読まない。
// 形を変える時：欄を足すだけなら、そのまま（古いアプリは読み飛ばす）。意味を変える・消す時は、API_V を上げて、前の版の道（/api/v1）も残す。
import { lookup } from './array.ts';
import { MTYPES } from './creatures.ts';
import { RUNE_DEF } from './runes.ts';
import { BRANCHES, FINAL_DEPTH, NCELL, REALMS } from './world.ts';

/** API の版。道の頭（/api/v1）になる */
export const API_V = 1;
/** 1つの送り物の大きさの上限（バイト） */
export const BODY_MAX = 6000;
/** 1つの場所（階）に残る残り火と書き置きの数。多ければ、残り火は古い物から、書き置きは「助かった」の少ない物から消える */
export const PER_PLACE = 8;

/** 週の番号（世界の時刻の月曜 0 時に変わる） */
export const weekOf = (ms: number): number => Math.floor((ms / 864e5 - 4) / 7);
/** その週が終わる時刻（ミリ秒） */
export const weekEnd = (week: number): number => ((week + 1) * 7 + 4) * 864e5;
/** その週の「同じ世界」の、探索のシード（週の番号だけで決まるので、つながらなくても同じ迷宮になる） */
export function weekSeed(week: number): number {
  let h = Math.imul(week ^ 0x5bd1e995, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) % 1e9;
}

// ---- 書き置き。文と言葉の番号だけを送るので、読む人の言葉で出る。番号は送った後も使われるので、途中に足さず、消さず、いつも最後に足す
/** 書き置きの文（{0} に言葉が入る） */
export const NOTE_T = [
  '{0}に気をつけろ',
  'この先、{0}',
  '近くに{0}がある',
  '{0}が効く',
  '{0}はこわくない',
  '{0}を試せ',
  '{0}を信じるな',
  '{0}は後回しでいい',
  'ああ、{0}',
  '{0}に救われた',
] as const;
/** 書き置きの言葉 */
export const NOTE_W = [
  '罠',
  '強敵',
  '群れ',
  '不意打ち',
  '宝',
  '祭壇',
  '泉',
  '階段',
  '近道',
  '隠された物',
  '落とし穴',
  '爆発',
  '溶岩',
  '水',
  '炎',
  '氷',
  '雷',
  '毒',
  '闇',
  '光',
  '剣',
  '弓',
  '杖',
  'かわすこと',
  '溜めきること',
  '背後',
  '頭の上',
  '足元',
  '寄り道',
  '休むこと',
  '勇気',
  '美しい眺め',
] as const;

// ---- 確かめる部品
type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const int = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
const U32 = 0xffffffff;

/** 遊ぶ人の番号として読めるか */
export const okPid = (x: unknown): x is string => typeof x === 'string' && /^[0-9A-Za-z-]{16,64}$/.test(x);

/**
 * 場所の名前の全部。本道は 'd5'、特別な階・異界・支道は 'd2.town'・'d5.ice'・'d2.crypt1'（最後の数は支道の何階目か）。数は、本道のどの深さから入ったか。
 * ゲームが場所のシードを決める物（src/lib/levels.ts の levelSeed）と同じだけの事を表す。実際に行ける所だけを入れる（特別な階の深さは interAt）
 */
const levelsOf = (d: number, b: { key: string; len: number }): string[] =>
  Array.from({ length: b.len }, (_, i) => `d${d}.${b.key}${i + 1}`);
export const PLACES: readonly string[] = [
  ...Array.from({ length: FINAL_DEPTH }, (_, i) => `d${i + 1}`),
  'd2.town',
  'd3.bigroom',
  'd4.bigroom',
  'd5.oracle',
  'd9.fortress',
  'd10.fortress',
  // 支道は、at の範囲のどれかの深さから入る。伝説の物を取り残した支道は、最深部の手前の階に、口がもう一度開く（levels.ts の openLostBranch）
  ...Object.values(BRANCHES).flatMap((b) => {
    const [lo, hi] = b.at,
      ds = new Set([...Array.from({ length: hi - lo + 1 }, (_, i) => lo + i), FINAL_DEPTH - 1]);
    return [...ds].flatMap((d) => levelsOf(d, b));
  }),
  // 最深部には、異界の門が無い
  ...Object.values(REALMS).flatMap((r) => Array.from({ length: FINAL_DEPTH - r.minD }, (_, i) => `d${r.minD + i}.${r.key}`)),
];
export const okPlace = (x: unknown): x is string => typeof x === 'string' && PLACES.includes(x);

/** 生き物ではない死因 */
export const HAZARDS = ['@fire', '@blast', '@fall', '@rock', '@?'] as const;
const MADE = ['lord', 'X', 'final'];
/** 倒した物：生き物の種類の記号か、HAZARDS のどれか。lord・X・final は、迷宮ごとに作る主と獣と、王の影（サーバーの表には無い） */
export const okKiller = (x: unknown): x is string =>
  typeof x === 'string' && (MADE.includes(x) || Object.hasOwn(MTYPES, x) || HAZARDS.some((h) => h === x));
/** 遺した物：武器でないルーンか護符の種類。無ければ '' */
export const okGift = (x: unknown): x is string =>
  x === '' || (typeof x === 'string' && Object.hasOwn(RUNE_DEF, x) && ['elem', 'trig', 'mod', 'body'].includes(lookup(RUNE_DEF, x).cat));

// ---- 最期の数秒の跡
/** 跡の、出来事の種類：自分の攻撃・爆発・敵の攻撃・倒した敵 */
export const ACT = { swing: 0, blast: 1, foe: 2, kill: 3 } as const;
/** 足跡の間（秒）と、覚えておく長さ（秒） */
export const STEP_SEC = 0.25,
  TRACE_SEC = 10;
/** 足跡と出来事の数の上限。足跡は x・z の組、出来事は 時刻・種類・x・z・行き先の x・z・色 の7つ組 */
const STEPS = TRACE_SEC / STEP_SEC + 2,
  ACTS = 36,
  ACT_N = 7;
/** 最期の跡。長さは 0.1 m、時刻は死ぬ前の 0.01 秒、色は 12 ビット（0xRGB） */
export interface Trace {
  p: number[];
  a: number[];
}
export function readTrace(x: unknown): Trace | null {
  if (!isObj(x)) return null;
  const p = x['p'],
    a = x['a'];
  if (!Array.isArray(p) || !Array.isArray(a)) return null;
  if (p.length % 2 || p.length > STEPS * 2 || a.length % ACT_N || a.length > ACTS * ACT_N) return null;
  const far = (v: unknown): v is number => int(v, 0, 2000),
    top = [TRACE_SEC * 100 + 50, 3, 2000, 2000, 2000, 2000, 0xfff];
  if (!p.every(far) || !a.every((v, i) => int(v, 0, top[i % ACT_N] ?? 0))) return null;
  return { p: [...p], a: [...a] };
}

// ---- 送る物
/** 残り火（倒れた所） */
export interface EmberIn {
  week: number;
  place: string;
  /** 階の形の指紋。同じ形の迷宮を作った人にだけ見せる（ゲームの版で生成が変わっても、壁の中に出ない） */
  h: number;
  cell: number;
  by: string;
  gift: string;
  lv: number;
  trace: Trace | null;
}
export interface NoteIn {
  week: number;
  place: string;
  h: number;
  cell: number;
  t: number;
  w: number;
}
export function readEmber(x: unknown): EmberIn | null {
  if (!isObj(x)) return null;
  const { week, place, h, cell, by, gift, lv } = x;
  if (!int(week, 0, 1e5) || !okPlace(place) || !int(h, 0, U32) || !int(cell, 0, NCELL - 1)) return null;
  if (!okKiller(by) || !okGift(gift) || !int(lv, 1, 99)) return null;
  const trace = x['trace'] == null ? null : readTrace(x['trace']);
  if (x['trace'] != null && !trace) return null;
  return { week, place, h, cell, by, gift, lv, trace };
}
export function readNote(x: unknown): NoteIn | null {
  if (!isObj(x)) return null;
  const { week, place, h, cell, t, w } = x;
  if (!int(week, 0, 1e5) || !okPlace(place) || !int(h, 0, U32) || !int(cell, 0, NCELL - 1)) return null;
  if (!int(t, 0, NOTE_T.length - 1) || !int(w, 0, NOTE_W.length - 1)) return null;
  return { week, place, h, cell, t, w };
}

/** 印：書き置きに「助かった」を付ける・残り火の敵を討つ */
export const MARKS = ['thank', 'avenge'] as const;
export type Mark = (typeof MARKS)[number];
export function readMark(x: unknown): { kind: Mark; id: number } | null {
  if (!isObj(x)) return null;
  const kind = MARKS.find((k) => k === x['kind']),
    id = x['id'];
  return kind && int(id, 1, Number.MAX_SAFE_INTEGER) ? { kind, id } : null;
}

// ---- 届く物
/** 届いた残り火。avenged は討たれた数、tr は最期の跡があるか */
export interface Ember {
  id: number;
  place: string;
  h: number;
  cell: number;
  by: string;
  gift: string;
  lv: number;
  avenged: number;
  tr: boolean;
}
/** 届いた書き置き。mine は自分が書いた物か */
export interface Note {
  id: number;
  place: string;
  h: number;
  cell: number;
  t: number;
  w: number;
  thanks: number;
  mine: boolean;
}
/** その週の世界に残っている物と、自分が受け取った「助かった」と敵討ちの数 */
export interface World {
  week: number;
  embers: Ember[];
  notes: Note[];
  thanks: number;
  avenged: number;
}
const count = (x: unknown): number => (int(x, 0, 1e9) ? x : 0);
/** 並び xs の、読めた物だけ（読めない物が混じっていても、残りは使う） */
const eachOf = <T>(xs: unknown, read: (x: unknown) => T | null): T[] =>
  Array.isArray(xs)
    ? xs.slice(0, 4000).flatMap((x) => {
        const v = read(x);
        return v ? [v] : [];
      })
    : [];
/** サーバーの答えを読む。week が違う答えは捨てる */
export function readWorld(x: unknown, week: number): World | null {
  if (!isObj(x) || x['week'] !== week) return null;
  const embers = eachOf(x['embers'], (o): Ember | null => {
      const e = isObj(o) ? readEmber({ ...o, week, trace: null }) : null;
      return e && isObj(o) && int(o['id'], 1, Number.MAX_SAFE_INTEGER)
        ? {
            id: o['id'],
            place: e.place,
            h: e.h,
            cell: e.cell,
            by: e.by,
            gift: e.gift,
            lv: e.lv,
            avenged: count(o['avenged']),
            tr: !!o['tr'],
          }
        : null;
    }),
    notes = eachOf(x['notes'], (o): Note | null => {
      const n = isObj(o) ? readNote({ ...o, week }) : null;
      return n && isObj(o) && int(o['id'], 1, Number.MAX_SAFE_INTEGER)
        ? { id: o['id'], place: n.place, h: n.h, cell: n.cell, t: n.t, w: n.w, thanks: count(o['thanks']), mine: !!o['mine'] }
        : null;
    });
  return { week, embers, notes, thanks: count(x['thanks']), avenged: count(x['avenged']) };
}
