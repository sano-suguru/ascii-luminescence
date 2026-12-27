import { beforeEach, describe, expect, it } from 'vitest';
import { ICE_CRACK, ICE_N, drawFrozen, iceCrackKey } from '../../src/lib/fx.ts';
import { glyphIndex } from '../../src/lib/glyphs.ts';
import { chillMob } from '../../src/lib/ground.ts';
import { glyphParams } from '../../src/lib/particles.ts';
import { blaze, renderCounts, currentLocation, player } from '../../src/lib/state.ts';
import { MAP_WIDTH, CELL_COUNT } from '../../src/lib/world.ts';

/** 今までに置いた文字の番号の並び */
const placed = () => Array.from({ length: renderCounts.dynamicGlyphCount }, (_, k) => glyphParams[k * 4]);
const count = (g) => placed().filter((v) => v === glyphIndex(g)).length;

beforeEach(() => {
  renderCounts.dynamicGlyphCount = 0;
  currentLocation.level = { surface: new Uint8Array(CELL_COUNT), liquid: new Uint8Array(CELL_COUNT) };
  blaze.cellFlag = new Uint8Array(CELL_COUNT);
  blaze.burnt = new Uint8Array(CELL_COUNT);
});

describe('冷えを付ける（chillMob）', () => {
  it('今の残りより長い時だけ、残りを書き直す', () => {
    const st = {};
    chillMob(st, 2.5);
    expect(st).toEqual({ chill: 2.5 });
    st.chill = 1;
    chillMob(st, 0.8); // 短い：変えない
    expect(st).toEqual({ chill: 1 });
    chillMob(st, 4);
    expect(st).toEqual({ chill: 4 });
  });
});

describe('凍らせた水（drawFrozen・iceCrackKey）', () => {
  // 2×2 マスの凍らせた水（左上のマスの番号 i0）
  const i0 = 20 * MAP_WIDTH + 20,
    block = [i0, i0 + 1, i0 + MAP_WIDTH, i0 + MAP_WIDTH + 1];
  const freeze = (t) => {
    blaze.frozen = new Map(block.map((i) => [i, { t, liq: 1, surf: 0 }]));
    player.x = 41;
    player.z = 41;
  };
  const cracks = () => count('/') + count('\\');
  it('1マスに ICE_N×ICE_N の文字を床に寝かせて置き、水と同じ = は使わない', () => {
    freeze(25);
    drawFrozen(0);
    expect(renderCounts.dynamicGlyphCount).toBe(block.length * ICE_N * ICE_N);
    expect(count('=')).toBe(0);
    expect(count('#') + count('+')).toBe(renderCounts.dynamicGlyphCount);
    expect(placed().every((_, k) => glyphParams[k * 4 + 2] === 1)).toBe(true);
  });
  it('残りが ICE_CRACK 秒より長い間は、ひびが無い', () => {
    for (const t of [25, 15, ICE_CRACK]) {
      renderCounts.dynamicGlyphCount = 0;
      freeze(t);
      drawFrozen(0);
      expect(cracks()).toBe(0);
    }
  });
  it('ひびの割合は 1 から 残り/ICE_CRACK を引いた物ほどで、残りが減るほど増え、縁の側から入る', () => {
    const N = 2 * ICE_N,
      edge = 4 * N - 4; // 2×2 マスの外周の文字
    let prev = 0;
    for (const t of [9, 7.5, 6, 5, 4, 2, 1, 0.01]) {
      renderCounts.dynamicGlyphCount = 0;
      freeze(t);
      drawFrozen(0);
      const n = cracks(),
        want = (1 - t / ICE_CRACK) * N * N;
      expect(n).toBeGreaterThanOrEqual(prev);
      expect(Math.abs(n - want)).toBeLessThanOrEqual(N * N * 0.2);
      // 半分より前は外周の文字だけ、半分ちょうどで外周の文字が全部ひびになる
      if (t >= 5) expect(n).toBeLessThanOrEqual(edge);
      if (t === 5) expect(n).toBe(edge);
      prev = n;
    }
    expect(prev).toBe(N * N);
  });
  it('ひびの順番の鍵：凍っていないマスに接する辺の文字は 0.5 より小さく、内の文字は 0.5 以上', () => {
    freeze(25);
    for (const i of block)
      for (let a = 0; a < ICE_N; a++)
        for (let b = 0; b < ICE_N; b++) {
          const x = (i % MAP_WIDTH) - 20,
            z = Math.floor(i / MAP_WIDTH) - 20,
            outer = (x === 0 && a === 0) || (x === 1 && a === ICE_N - 1) || (z === 0 && b === 0) || (z === 1 && b === ICE_N - 1),
            k = iceCrackKey(i, a, b);
          expect(k).toBeGreaterThanOrEqual(0);
          expect(k).toBeLessThan(1);
          expect(k < 0.5).toBe(outer);
        }
  });
  it('行の端のマスの横は、隣の行に凍ったマスがあっても、縁と見る', () => {
    const left = 21 * MAP_WIDTH,
      prevEnd = left - 1; // 前の行の右の端
    blaze.frozen = new Map([left, prevEnd].map((i) => [i, { t: 25, liq: 1, surf: 0 }]));
    expect(iceCrackKey(left, 0, 1)).toBeLessThan(0.5);
    expect(iceCrackKey(prevEnd, ICE_N - 1, 1)).toBeLessThan(0.5);
  });
  it('30 より遠いマスは描かない', () => {
    freeze(25);
    player.x = 41 + 40;
    drawFrozen(0);
    expect(renderCounts.dynamicGlyphCount).toBe(0);
  });
});
