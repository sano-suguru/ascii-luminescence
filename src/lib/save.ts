// 開発者の道具で記録が一目で読めないようにするだけで、内容の保護には使えない。
// 既存の保存キーは変えない。アプリ版では al_ に英小文字を続けたキーしか保存できない。
import type { MonsterType } from './creatures.ts';
import type { Rubbing } from './rubbings.ts';
import { mulberry32 } from './rng.ts';
import { adventure, saved } from './state.ts';

/** 化かした記録の頭の印（形を変えたら数を上げる。上げると、前の記録は読めなくなって消える） */
export const REC_PRE = 'AL1.';
function mask(b: Uint8Array): Uint8Array {
  const r = mulberry32(0x5a17c0de);
  return b.map((x) => x ^ ((r() * 256) | 0));
}
export function encode(v: unknown): string {
  let bin = '';
  for (const x of mask(new TextEncoder().encode(JSON.stringify(v)))) bin += String.fromCharCode(x);
  return REC_PRE + btoa(bin);
}
export function decode(s: string | null): unknown {
  if (!s || !s.startsWith(REC_PRE)) return undefined;
  try {
    const bin = atob(s.slice(REC_PRE.length));
    return JSON.parse(new TextDecoder().decode(mask(Uint8Array.from(bin, (c) => c.charCodeAt(0)))));
  } catch {
    return undefined;
  }
}
export function readRec(k: string): unknown {
  try {
    return decode(localStorage.getItem(k));
  } catch {
    return undefined;
  }
}
export function writeRec(k: string, v: unknown): void {
  try {
    localStorage.setItem(k, encode(v));
  } catch {
    // 保存が使えない時は、何もしない
  }
}
export function dropRec(k: string): void {
  try {
    localStorage.removeItem(k);
  } catch {
    // 保存が使えない時は、何もしない
  }
}

export const saveSet = (k: string, s: Iterable<unknown>): void => writeRec(k, [...s]);
export function saveMeta(): void {
  writeRec('al_meta', saved.progress);
}
/** 写した時点で残す。前の版の中断から戻った時も、まだ綴じていない分だけ足す。 */
export function keepRubbings(found: readonly Rubbing[]): void {
  const seen = saved.progress.folio ?? [];
  if (found.every((k) => seen.includes(k))) return;
  saved.progress.folio = Array.from(new Set([...seen, ...found]));
  saveMeta();
}
export function saveBook(): void {
  saveSet('al_book', saved.knownReactions);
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
      return typeof b === 'object' && 'seed' in b && b.seed === adventure.runSeed && 'name' in b && b.name === ty.name;
    });
    if (met) return;
    all.push({
      seed: adventure.runSeed,
      name: ty.name,
      col: ty.col,
      spec: ty.spec,
      lore: ty.lore,
      scale: ty.scale,
      fl: ty.fl,
      flier: ty.flier,
    });
    if (adventure.runStats) adventure.runStats.beastsNew = (adventure.runStats.beastsNew || 0) + 1;
    writeRec('al_beasts', all.slice(-60));
  } catch {
    // 保存が使えない時は、何もしない
  }
}
export function loadSet(k: string): Set<string> {
  const v = readRec(k);
  return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
}
