// 乱数を引く順番も再現条件になる。迷宮、出来事、演出、効果音、音楽の間で並びを共有しない。
import { nth } from './array.ts';
import { mulberry32, mulberryOn } from './rng.ts';

// 読み込み時に Math.random を覚えると、起動時にテスト用の乱数に差し替えても効かなくなる。
const viaMath = (): number => Math.random();
let visual: () => number = viaMath;

/** 見た目の乱数（0 以上 1 未満）。ふだんは Math.random、withVisualRand の間は渡した並び */
export const visualRandom = (): number => visual();
// 図鑑を開く順番や別の演出での乱数の消費が姿に響かないようにする。Math.random の直呼びには効かない。
export const withVisualRand = <T>(f: () => number, fn: () => T): T => {
  if (f === visualRandom) return fn(); // visual を visualRandom にすると、visualRandom が自分を呼び続けて止まらない
  const old = visual;
  visual = f;
  try {
    return fn();
  } finally {
    visual = old;
  }
};

// 姿を生成する時期が違っても同じ個体に見えるようにする。戦闘の値には使わない。
export const withMobRand = <T>(m: { rnd?: () => number }, fn: () => T): T => (m.rnd ? withVisualRand(m.rnd, fn) : fn());

// 演出のない段では乱数生成器を作らない。
let lookMake: (() => () => number) | null = null;
let lookRand: (() => number) | null = null;
export const withLookRand = <T>(make: () => () => number, fn: () => T): T => {
  const oldMake = lookMake,
    oldRand = lookRand;
  lookMake = make;
  lookRand = null;
  try {
    return fn();
  } finally {
    lookMake = oldMake;
    lookRand = oldRand;
  }
};
/**
 * 見た目だけの所（粒を出す・飾りを揺らす）を包む。fn を呼ぶ間、visualRandom() は段の見た目用の並びから引く。
 * 段の外（withLookRand の外。単体テストが関数を直に呼ぶ時など）では、今の並びのまま呼ぶ。中で遊びの値を変えないこと
 */
export const look = <T>(fn: () => T): T => {
  if (!lookMake) return fn();
  lookRand ??= lookMake();
  return withVisualRand(lookRand, fn);
};
/** look(visualRandom) と同じ値を、並びを入れ替えずに1つ引く（粒子を出す spawn のように、何度も呼ばれる所に） */
export const lookRandom = (): number => {
  if (!lookMake) return visualRandom();
  lookRand ??= lookMake();
  return lookRand();
};

/** 配列から1つ選ぶ（visualRandom を使う）。空の配列は渡さないこと */
export const pickVisual = <T>(a: readonly T[]): T => nth(a, Math.floor(visualRandom() * a.length));

// 今の迷宮の乱数。初めは見た目の乱数と同じ（迷宮の生成が、階ごとに seedRand で入れ替える）
let current: () => number = visualRandom;
// 今の迷宮の乱数が、シードからの並び（seedRand）なら、どこまで引いたか
let seeded: { a: number } | null = null;

/** 迷宮の乱数（0 以上 1 未満） */
export const rand = (): number => current();
export const setRand = (f: () => number): void => {
  current = f;
  seeded = null;
};
/** 迷宮の乱数を、シードからの並びにする（mulberry32 と同じ並び。今どこまで引いたかを randAt で読めて、withRandAt で戻れる） */
export const seedRand = (seed: number): void => {
  seeded = { a: seed };
  current = mulberryOn(seeded);
};
/** 迷宮の乱数の、今の所（seedRand の並びでなければ null） */
export const randAt = (): number | null => seeded && seeded.a;
/** fn の間だけ、迷宮の乱数を at（randAt の値）の所から引く。終わったら、元の所に戻す */
export const withRandAt = (at: number, fn: () => void): void => {
  const f = current,
    s = seeded;
  seedRand(at);
  try {
    fn();
  } finally {
    current = f;
    seeded = s;
  }
};
/** a 以上 b 未満の数（迷宮の乱数） */
export const randomRange = (a: number, b: number): number => a + rand() * (b - a);
/** a 以上 b 以下の整数（迷宮の乱数） */
export const randomInt = (a: number, b: number): number => Math.floor(a + rand() * (b - a + 1));
/** 配列から1つ選ぶ（迷宮の乱数）。空の配列は渡さないこと */
export const pick = <T>(a: readonly T[]): T => nth(a, Math.floor(rand() * a.length));
/**
 * 配列をその場で混ぜて、同じ配列を返す（フィッシャー・イェーツ。乱数を配列の長さより1回少なく引く）。
 * 混ぜるのに .sort(() => r() - 0.5) は使わない：でたらめな値を返す比べる関数での並びは、JS の決まりでは
 * エンジン次第で、Chromium では最適化の前と後でも変わる（同じシードで違う迷宮になっていた）
 */
export const shuffle = <T>(a: T[], r: () => number = rand): T[] => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const t = nth(a, i);
    a[i] = nth(a, j);
    a[j] = t;
  }
  return a;
};

/**
 * 出来事ごとの乱数を作る。何の出来事か what（'altar' など）と鍵 keys（階のシード・マス・何レベル目かなど）を混ぜたシードで、新しい並びを作る。
 * 鍵が同じなら、いつも同じ並びになり、見た目の乱数も、ほかの出来事の順番も関わらない。祭壇の中身・レベルアップの選択肢など、遊びの中身を選ぶ所で使う。
 * 鍵は 32bit の整数にする（>>> 0 で読むので、小数は切り捨てられ、2^32 以上は下の 32bit だけになる。時刻などの小数は鍵にしない）
 */
export const keyedRand = (what: string, ...keys: readonly number[]): (() => number) => {
  let h = 0x811c9dc5;
  const mix = (v: number): void => {
    h = Math.imul(h ^ v, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
  };
  for (let i = 0; i < what.length; i++) mix(what.charCodeAt(i));
  mix(0x10000); // 出来事の名前の終わり（文字の番号より大きい数）。名前と鍵の境目が1つに決まるので、違う名前と鍵の組が同じシードにならない
  for (const k of keys) mix(k >>> 0);
  return mulberry32(h >>> 0);
};

// 今の音の乱数。初めのシードは crypto で決める（crypto が無い環境では時刻）。Math.random は使わない：テスト用モードが
// Math.random を入れ替える前か後かによらず、見た目の乱数の並びを進めないため。テスト用モードは、ゲームの最初に setSoundRand でシードで決まる物に入れ替える
const firstSeed = (): number => {
  const c: Crypto | undefined = globalThis.crypto;
  return c ? (c.getRandomValues(new Uint32Array(1))[0] ?? 0) : Date.now() >>> 0;
};
let sound: () => number = mulberry32(firstSeed());

/** 音の乱数（0 以上 1 未満）。音の高さ・長さ・左右のゆらぎや、まわりの音を鳴らすかなど、音だけに使う */
export const soundRandom = (): number => sound();
/** 音の乱数を入れ替え、前の物を返す（例：setSoundRand(mulberry32(seed))。テストは、返った物で元に戻す） */
export const setSoundRand = (f: () => number): (() => number) => {
  const old = sound;
  sound = f;
  return old;
};

// 音楽の乱数。効果音の soundRandom とも分ける：音楽は小節ごとにたくさん引くので、同じ並びにすると、効果音の鳴り方や
// 詠唱の声の音節の時刻（詠唱の円の文字が光る時刻）が、音楽を変えただけでずれる。テスト用モードは、ゲームの最初に setMusicRand でシードで決める
let music: () => number = mulberry32((firstSeed() ^ 0x2545f491) >>> 0);

/** 効果音の有無で曲が変わらないよう、音楽だけの乱数を使う。 */
export const musicRandom = (): number => music();
export const setMusicRand = (f: () => number): (() => number) => {
  const old = music;
  music = f;
  return old;
};

/** a 以上 b 以下の整数（見た目の乱数 visualRandom） */
export const roll = (a: number, b: number): number => a + Math.floor(visualRandom() * (b - a + 1));
