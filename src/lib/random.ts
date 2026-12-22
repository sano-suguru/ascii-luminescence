// 乱数（mr・mpick・rand・R・RI・pick など）。
//   見た目の乱数（mr・mpick）：Math.random。テスト用モードでは、シードで決まる物に入れ替わる。withVisualRand の間だけ、渡した並びになる（図鑑で生き物を出している間と、生き物の形と初めの値を作る間）。
//     tick の段の中の見た目だけの所は、look で包むと、段の見た目用の並び（withLookRand）から引く
//   迷宮の乱数（rand・R・RI・pick）：迷宮の生成が、階ごとのシードで setRand して使う。同じシードなら同じ迷宮になる
//   出来事ごとの乱数（keyedRand）：祭壇の中身・レベルアップの選択肢など、遊びの中身を選ぶ所が、出来事の鍵から作る。見た目の乱数の並びに左右されない
//   音の乱数（sndRand）：音だけが使う、見た目の乱数とは別の並び。音を足したり変えたりしても、見た目の乱数の並びは変わらない
//   音楽の乱数（musRand）：音楽（src/lib/music.ts）だけが使う、効果音の乱数ともまた別の並び
import { nth } from './array.ts';
import { mulberry32, mulberryOn } from './rng.ts';

// 今の見た目の乱数。ふだんは Math.random を呼ぶ。呼んだ時の Math.random を使う（テスト用モードは、ゲームの最初に Math.random をシードで決まる物に入れ替える。
// このモジュールはそれより先に読まれるので、読んだ時の Math.random を覚えておくと、入れ替える前の物を使ってしまう）
const viaMath = (): number => Math.random();
let visual: () => number = viaMath;

/** 見た目の乱数（0 以上 1 未満）。ふだんは Math.random、withVisualRand の間は渡した並び */
export const mr = (): number => visual();
/**
 * fn を呼ぶ間だけ、見た目の乱数 mr() が f を読む（終わると、例外の時も元に戻す。入れ子にできる。f が mr なら、今の並びのまま呼ぶ）。
 * 生き物の形と初めの値を作る間（src/lib/monsters.ts の makeMonster）と、図鑑で生き物を出している間（src/lib/gallery.ts の showBeast・src/lib/loop.ts の stepTick）に包む。
 * そうすると、ほかの所で見た目の乱数を引く回数が変わっても、生き物の形と初めの値・図鑑の写真は変わらない。Math.random を直に呼ぶ所は変わらない
 */
export const withVisualRand = <T>(f: () => number, fn: () => T): T => {
  if (f === mr) return fn(); // visual を mr にすると、mr が自分を呼び続けて止まらない
  const old = visual;
  visual = f;
  try {
    return fn();
  } finally {
    visual = old;
  }
};

/**
 * 生き物 m が初めて描かれる時に作って覚える見た目（眠った姿・まわりの飾りなど）を、m だけの並び m.rnd で作る（fn を呼ぶ間だけ mr() が m.rnd を読む。
 * m.rnd が無ければ、今の並びのまま呼ぶ）。いつ初めて描かれるか、それまでに見た目の乱数を何回引いたかで、見た目が変わらないように。
 * m.rnd は見た目だけに使う。遊びの値（当たり・動き・体力など）は引かない（形を作る時に引く回数につられて、ずれるため。遊びの値は keyedRand で作る）
 */
export const withMobRand = <T>(m: { rnd?: () => number }, fn: () => T): T => (m.rnd ? withVisualRand(m.rnd, fn) : fn());

// tick の段の見た目用の並びを作る物（withLookRand の間だけ。作るのは、段の中で初めて look を呼んだ時）と、作った並び
let lookMake: (() => () => number) | null = null;
let lookRand: (() => number) | null = null;
/**
 * fn を呼ぶ間、look が使う見た目用の並びを make で作る物にする（src/lib/loop.ts の inPhase・inMobPhase が、段ごとに包む。入れ子にできる）。
 * 段の中の mr() は、遊び（動き・当たり）と見た目（粒・飾り）が1本の並びを分け合う。見た目の所を look で包むと、そこは別の並びから引くので、
 * 粒を足したり減らしたりしても、続く遊びの乱数がずれない
 */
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
 * 見た目だけの所（粒を出す・飾りを揺らす）を包む。fn を呼ぶ間、mr() は段の見た目用の並びから引く。
 * 段の外（withLookRand の外。単体テストが関数を直に呼ぶ時など）では、今の並びのまま呼ぶ。中で遊びの値を変えないこと
 */
export const look = <T>(fn: () => T): T => {
  if (!lookMake) return fn();
  lookRand ??= lookMake();
  return withVisualRand(lookRand, fn);
};
/** look(mr) と同じ値を、並びを入れ替えずに1つ引く（粒子を出す spawn のように、何度も呼ばれる所に） */
export const lookMr = (): number => {
  if (!lookMake) return mr();
  lookRand ??= lookMake();
  return lookRand();
};

/** 配列から1つ選ぶ（mr を使う）。空の配列は渡さないこと */
export const mpick = <T>(a: readonly T[]): T => nth(a, Math.floor(mr() * a.length));

// 今の迷宮の乱数。初めは見た目の乱数と同じ（迷宮の生成が、階ごとに seedRand で入れ替える）
let current: () => number = mr;
// 今の迷宮の乱数が、シードからの並び（seedRand）なら、どこまで引いたか
let seeded: { a: number } | null = null;

/** 迷宮の乱数（0 以上 1 未満） */
export const rand = (): number => current();
/** 迷宮の乱数を入れ替える（例：setRand(mulberry32(seed))） */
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
export const R = (a: number, b: number): number => a + rand() * (b - a);
/** a 以上 b 以下の整数（迷宮の乱数） */
export const RI = (a: number, b: number): number => Math.floor(a + rand() * (b - a + 1));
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
export const sndRand = (): number => sound();
/** 音の乱数を入れ替え、前の物を返す（例：setSoundRand(mulberry32(seed))。テストは、返った物で元に戻す） */
export const setSoundRand = (f: () => number): (() => number) => {
  const old = sound;
  sound = f;
  return old;
};

// 音楽の乱数。効果音の sndRand とも分ける：音楽は小節ごとにたくさん引くので、同じ並びにすると、効果音の鳴り方や
// 詠唱の声の音節の時刻（詠唱の円の文字が光る時刻）が、音楽を変えただけでずれる。テスト用モードは、ゲームの最初に setMusicRand でシードで決める
let music: () => number = mulberry32((firstSeed() ^ 0x2545f491) >>> 0);

/** 音楽の乱数（0 以上 1 未満）。src/lib/music.ts だけが使う */
export const musRand = (): number => music();
/** 音楽の乱数を入れ替え、前の物を返す */
export const setMusicRand = (f: () => number): (() => number) => {
  const old = music;
  music = f;
  return old;
};

/** a 以上 b 以下の整数（見た目の乱数 mr） */
export const roll = (a: number, b: number): number => a + Math.floor(mr() * (b - a + 1));
