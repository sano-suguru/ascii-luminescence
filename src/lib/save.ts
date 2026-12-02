// 保存。localStorage に書く。保存が使えない時（保存を止めたブラウザなど）は、何もしない。
// 遊びの記録（伝承・解放・魔導書・見た物・忘れられた獣・探索の途中）は、文字を化かして書く（encode・decode。開発者の道具で一目では読めないように。
// 元に戻すのはたやすいので、守る力は無い）。化かす形の印 REC_PRE が違う物と、読めない物は、無かった事にする（前の形を読み替えない）。
// 設定（音量・音楽・見回す速さ・開発用モード）は、そのままの文字で書く。
import type { MonsterType } from './creatures.ts';
import { mulberry32 } from './rng.ts';
import { adv, saved } from './state.ts';

/** 化かした記録の頭の印（形を変えたら数を上げる。上げると、前の記録は読めなくなって消える） */
export const REC_PRE = 'AL1.';
/** バイトの並び b に、決まった並びの乱数を重ねる（2回重ねると元に戻る） */
function mask(b: Uint8Array): Uint8Array {
  const r = mulberry32(0x5a17c0de);
  return b.map((x) => x ^ ((r() * 256) | 0));
}
/** 値 v を、化かした文字にする（JSON にして、乱数を重ね、Base64 にする） */
export function encode(v: unknown): string {
  let bin = '';
  for (const x of mask(new TextEncoder().encode(JSON.stringify(v)))) bin += String.fromCharCode(x);
  return REC_PRE + btoa(bin);
}
/** 化かした文字 s を値に戻す。無い・印が違う・読めない時は undefined */
export function decode(s: string | null): unknown {
  if (!s || !s.startsWith(REC_PRE)) return undefined;
  try {
    const bin = atob(s.slice(REC_PRE.length));
    return JSON.parse(new TextDecoder().decode(mask(Uint8Array.from(bin, (c) => c.charCodeAt(0)))));
  } catch {
    return undefined;
  }
}
/** 名前 k の記録を読む。無い・読めない時は undefined */
export function readRec(k: string): unknown {
  try {
    return decode(localStorage.getItem(k));
  } catch {
    return undefined;
  }
}
/** 名前 k に、値 v を化かして書く */
export function writeRec(k: string, v: unknown): void {
  try {
    localStorage.setItem(k, encode(v));
  } catch {
    // 保存が使えない時は、何もしない
  }
}
/** 名前 k の記録を消す */
export function dropRec(k: string): void {
  try {
    localStorage.removeItem(k);
  } catch {
    // 保存が使えない時は、何もしない
  }
}

/** 集まり s（見たルーン・見た生き物など）を、名前 k で保存する */
export const saveSet = (k: string, s: Iterable<unknown>): void => writeRec(k, [...s]);
/** 伝承・解放・墓・試練の記録 META を保存する */
export function saveMeta(): void {
  writeRec('al_meta', saved.META);
}
/** 魔導書に記した反応 BOOK を保存する */
export function saveBook(): void {
  saveSet('al_book', saved.BOOK);
}

/** 出会った忘れられた獣の記録（探索をまたいで残る。図鑑が名前ごとに並べる）。読めない時は空。中身は確かめずに返す */
export function loadBeasts(): unknown {
  return readRec('al_beasts') ?? [];
}
/**
 * 忘れられた獣 ty に出会ったことを記録する（同じ探索の同じ名前は1回だけ。新しく記した数を今の探索の記録に足す。残すのは新しい60まで）。
 * 記録が配列でない時と、中に null がある時は、何もしない
 */
export function recordBeast(ty: Pick<MonsterType, 'name' | 'col' | 'spec' | 'lore' | 'scale' | 'fl' | 'flier'>): void {
  try {
    const all = loadBeasts();
    if (!Array.isArray(all)) return;
    const met = all.some((b: unknown) => {
      if (b === null || b === undefined) throw new TypeError('獣の記録に null がある');
      return typeof b === 'object' && 'seed' in b && b.seed === adv.runSeed && 'name' in b && b.name === ty.name;
    });
    if (met) return;
    all.push({ seed: adv.runSeed, name: ty.name, col: ty.col, spec: ty.spec, lore: ty.lore, scale: ty.scale, fl: ty.fl, flier: ty.flier });
    if (adv.runStats) adv.runStats.beastsNew = (adv.runStats.beastsNew || 0) + 1;
    writeRec('al_beasts', all.slice(-60));
  } catch {
    // 保存が使えない時は、何もしない
  }
}
/** 名前 k で保存した集まり（魔導書・見た生き物・見たルーン）を読む。無い・読めない時は空。文字でない物は飛ばす */
export function loadSet(k: string): Set<string> {
  const v = readRec(k);
  return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
}
