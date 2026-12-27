import { beforeAll, describe, expect, it } from 'vitest';
import { must } from '../../src/lib/array.ts';
import type { GenEnv, GenResult } from '../../src/lib/generate.ts';
import { FINAL_DEPTH } from '../../src/lib/world.ts';
import { PLACES, type Place, gen as gen0, loadEnv } from './gen-places.ts';
import { caseOut } from './case-out.mjs';

let env: GenEnv;
beforeAll(async () => {
  env = await loadEnv();
});
const gen = (seed: number, place: Place, runSeed?: number): GenResult => gen0(env, seed, place, runSeed);
// 階を文字列にする。ルーンの番号 uid は、全体の数え上げなので除く。日本語の文（伝言・名前・碑文など）も、言い回しを直すたびに
// 指紋が変わらないように、印に置き換える（かなを含むか、漢字が2字以上の文字列。1字の漢字は、画面に描く字（字形）のことがあるので残す）。
// オブジェクトの欄は名前の順に並べ直す。欄の並び（部屋を作る時にどの欄から書いたか など）は迷宮に関係しないので、指紋も並びによらない
const PROSE = /[\u3040-\u30ff]|[\u4e00-\u9fff].*[\u4e00-\u9fff]/u;
/** 型付き配列（Uint8Array など。DataView は除く） */
const isTyped = (v: unknown): v is ArrayLike<number> => ArrayBuffer.isView(v) && !(v instanceof DataView);
/** ふつうのオブジェクト（配列・型付き配列・Map・Set 以外） */
const isPlain = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !ArrayBuffer.isView(v) && !(v instanceof Map) && !(v instanceof Set);
const sortKeys = (o: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.keys(o)
      .sort()
      .map((k) => [k, o[k]]),
  );
const text = (r: unknown): string =>
  JSON.stringify(r, (k: string, v: unknown): unknown =>
    k === 'uid'
      ? 0
      : typeof v === 'string' && PROSE.test(v)
        ? '文'
        : isTyped(v)
          ? Array.from(v)
          : v instanceof Map
            ? [...v]
            : v instanceof Set
              ? [...v]
              : isPlain(v)
                ? sortKeys(v)
                : v,
  );
const fnv = (s: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16);
};

describe('迷宮の生成', () => {
  // ブラウザで続けて生成すると、シード 777 の蛇の穴 2 階などで、同じシードなのに違う迷宮になることがあった。生成に隠れた入力が無いことを確かめる
  it('同じ入力なら、同じ迷宮になる（ほかの階を間に挟んでも、順番を変えても）', () => {
    const first = PLACES.map((pl) => text(gen(777, pl)));
    for (const [i, pl] of [...PLACES.entries()].reverse()) expect(text(gen(777, pl)), `場所 ${JSON.stringify(pl)}`).toBe(first[i]);
  }, 30000);
  it('生き物の表に書き込まない（その階の主と忘れられた獣は、結果として返す）', () => {
    const before = JSON.stringify(env.monsterTypes);
    const lords = PLACES.filter((p) => p.branch && p.branch.lvl === p.branch.len).map((p) => gen(5, p));
    expect(JSON.stringify(env.monsterTypes)).toBe(before);
    expect(lords.every((r) => r.lordType && r.lordType.boss)).toBe(true);
    expect(PLACES.some((p) => gen(5, p).beastType)).toBe(true);
  });
  it('どの階にも、始まりの場所と下り階段がある', () => {
    for (const [i, pl] of PLACES.entries()) {
      const { level } = gen(11 + i, pl);
      expect(level.tile.length).toBe(level.liquid.length);
      expect(level.start).toBeGreaterThanOrEqual(0);
      expect(level.stairs).toBeGreaterThanOrEqual(0);
    }
  });
  it('本道のどの階にも、見どころ（部屋の出来事・特別な部屋・脇の小部屋・泉・支道や異界の口）が2つ以上ある', () => {
    const few: string[] = [];
    for (let depth = 1; depth <= 12; depth++)
      for (let q = 0; q < 12; q++) {
        const { level } = gen(q * 101 + depth + 9000, { depth }, q);
        const n =
          level.rooms.filter((r) => r.machine || r.vault || r.rkind || r.sanct || r.kindMsg).length +
          level.fixtures.filter((f) => f.type === 'spring').length +
          (level.bstairs ? 1 : 0) +
          (level.portal ? 1 : 0);
        if (n < 2) few.push(`深度${depth} の ${q} 番目：${n}`);
      }
    expect(few).toEqual([]);
  }, 60000);
  it('最深部には、異界の門も支道への口も無い（その先の階へ抜けない）。手前の階には門がある物もある', () => {
    const at = (depth: number) => Array.from({ length: 30 }, (_, q) => gen(q * 77 + 5, { depth }, q).level);
    expect(at(FINAL_DEPTH).filter((L) => L.portal || L.bstairs)).toEqual([]);
    expect(at(FINAL_DEPTH - 1).some((L) => L.portal)).toBe(true);
  }, 60000);
  // 全部の場所の生成の指紋（日本語の文は除き、欄の並びによらない）。ブラウザ（Chromium）の __test.gen でも同じ値になる。
  // 生成を変えると変わる。意図して変えた時は、ブラウザでも同じ値になることを確かめてから作り直す
  it('支道の一番下の階には、落とし戸の罠が無い（落ちて、主と伝説の物を逃さない）', () => {
    let up = 0;
    for (const pl of PLACES.filter((p) => p.branch))
      for (let seed = 1; seed <= 12; seed++) {
        const n = gen(seed, pl).level.traps.filter((t) => t.type === 'trapdoor').length;
        if (must(pl.branch).lvl === must(pl.branch).len) expect(n).toBe(0);
        else up += n;
      }
    expect(up).toBeGreaterThan(0);
  }, 30000);
  it('抜け道を増やす前からの探索は、すべての場所で以前と同じ地形、敵、品の並びを再現する', () => {
    let all = '';
    for (const pl of PLACES) all += text(gen0(env, 202, pl, 42, true));
    expect([fnv(all), all.length]).toEqual(['db30cb7d', 20238816]);
  }, 30000);
  it('今の迷宮と同じになる（全部の場所の指紋）', () => {
    let all = '';
    for (const pl of PLACES) all += text(gen(202, pl));
    caseOut('generate', all);
    expect([fnv(all), all.length]).toEqual(['358abbad', 20213498]);
  }, 30000);
});
