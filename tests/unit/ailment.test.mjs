import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { nth } from '../../src/lib/array.ts';
import { AIL_BLINK, AIL_FADE, AIL_MARK, AIL_TINT, ailK, drawAilMarks, tintCol } from '../../src/lib/bodies/draw.ts';
import { glyphIndex } from '../../src/lib/glyphs.ts';
import { initFire } from '../../src/lib/ground.ts';
import { markHeight } from '../../src/lib/hud.ts';
import { makeMonster } from '../../src/lib/monsters.ts';
import { glyphColors, glyphParams, glyphPositions } from '../../src/lib/particles.ts';
import { updateStatuses } from '../../src/lib/projs.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { blaze, renderCounts, clock, fight, graphics, currentLocation, player } from '../../src/lib/state.ts';
import { CELL, MAP_WIDTH, CELL_COUNT, SF_FOLIAGE } from '../../src/lib/world.ts';
import { fakeDom } from './fight-cases.mjs';
import { PLACES, gen, loadEnv } from './gen-places.ts';
import { swapGlobals } from './ui-cases.mjs';

const TY = { scale: 1, form: 'humanoid' };
/** 今までに置いた文字の番号の並び */
const placed = () => Array.from({ length: renderCounts.dynamicGlyphCount }, (_, k) => glyphParams[k * 4]);
const mob = (st, more = {}) => ({ key: 'g', x: 10, z: 10, y: 0, cx: 5, cz: 5, ty: TY, st, ...more });
/** 置いた文字の明るさ（3つの和） */
const lum = (k) => glyphColors[k * 3] + glyphColors[k * 3 + 1] + glyphColors[k * 3 + 2];

beforeEach(() => {
  renderCounts.dynamicGlyphCount = 0;
  player.x = 14;
  player.z = 10;
  // 茂みかを読む小さな階（床だけ。茂みのテストで1マスを茂みにする）
  currentLocation.level = { surface: new Uint8Array(CELL_COUNT), liquid: new Uint8Array(CELL_COUNT) };
  blaze.cellFlag = new Uint8Array(CELL_COUNT);
  blaze.burnt = new Uint8Array(CELL_COUNT);
});

describe('頭の上の状態異常の印（drawAilMarks）', () => {
  it('かかっている状態ごとに1つ、燃える ^・毒 o・凍える * を、この順に置く', () => {
    expect(drawAilMarks(mob({ chill: 2 }), 0)).toBe(1);
    expect(placed()).toEqual([glyphIndex('*')]);
    renderCounts.dynamicGlyphCount = 0;
    expect(drawAilMarks(mob({ chill: 2, burn: 1, poison: 3 }), 0)).toBe(3);
    expect(placed()).toEqual(AIL_MARK.map(([, g]) => glyphIndex(g)));
  });
  it('印は立てて（こちらを向く描き方）、ほかの頭の上の印より上に置き、2つ以上なら横に並べる', () => {
    drawAilMarks(mob({ burn: 2, poison: 2 }), 0);
    for (let k = 0; k < 2; k++) {
      expect(glyphParams[k * 4 + 2]).toBe(0);
      expect(glyphPositions[k * 3 + 1]).toBeGreaterThan(markHeight(TY) + 0.2);
    }
    expect(Math.hypot(glyphPositions[0] - glyphPositions[3], glyphPositions[2] - glyphPositions[5])).toBeGreaterThan(0.25);
  });
  it('残りが AIL_BLINK 秒を切ると瞬き、それまでは時刻で明るさが変わらない', () => {
    const at = (v, t) => {
      renderCounts.dynamicGlyphCount = 0;
      drawAilMarks(mob({ poison: v }), t);
      return lum(0);
    };
    expect(at(3, 0)).toBeCloseTo(at(3, 0.3));
    const blink = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3].map((t) => at(AIL_BLINK / 2, t));
    expect(Math.max(...blink) - Math.min(...blink)).toBeGreaterThan(at(3, 0) * 0.5);
  });
  it('何もかかっていない・切れた・倒れた・化けている・見えない生き物には、何も置かない', () => {
    for (const m of [
      mob({}),
      mob(null),
      mob({ chill: 0, burn: -0.03 }),
      mob({ chill: 2 }, { dead: true }),
      mob({ chill: 2 }, { hidden: true }),
      mob({ chill: 2 }, { ty: { ...TY, invisible: true } }),
    ]) {
      expect(drawAilMarks(m, 0)).toBe(0);
      expect(renderCounts.dynamicGlyphCount).toBe(0);
    }
  });
  it('体が描かれない所（遠い・潜ったうなぎ・沈んだ沼の物・遠い茂みの中）では置かず、姿を見せれば置く', () => {
    const st = () => ({ burn: 2 });
    expect(drawAilMarks(mob(st(), { x: 60 }), 0)).toBe(0);
    expect(drawAilMarks(mob(st(), { ty: { ...TY, form: 'eel' }, surf: 0 }), 0)).toBe(0);
    expect(drawAilMarks(mob(st(), { ty: { ...TY, habitat: 'bog' }, rise: 0.1 }), 0)).toBe(0);
    currentLocation.level.surface[5 * MAP_WIDTH + 5] = SF_FOLIAGE;
    player.x = 15; // 茂みから 5
    expect(drawAilMarks(mob(st()), 0)).toBe(0);
    expect(renderCounts.dynamicGlyphCount).toBe(0);
    player.x = 12; // 茂みから 2：見える
    expect(drawAilMarks(mob(st()), 0)).toBe(1);
    currentLocation.level.surface[5 * MAP_WIDTH + 5] = 0;
    expect(drawAilMarks(mob(st(), { ty: { ...TY, form: 'eel' }, surf: 0.5 }), 0)).toBe(1);
    expect(drawAilMarks(mob(st(), { ty: { ...TY, habitat: 'bog' }, rise: 0.5 }), 0)).toBe(1);
  });
});

describe('状態異常の体の色（ailK・tintCol）', () => {
  it('その状態でなければ 0、残りが AIL_FADE 秒より長ければ山、短くなると 0 へ下がる', () => {
    for (const kind of ['burn', 'poison', 'chill']) {
      const k = AIL_TINT[kind].k;
      expect(ailK(mob({}), kind)).toBe(0);
      expect(ailK(mob({ [kind]: 0 }), kind)).toBe(0);
      expect(ailK(mob({ [kind]: 2 }, { dead: true }), kind)).toBe(0);
      expect(ailK(mob({ [kind]: AIL_FADE * 2 }), kind)).toBe(k);
      expect(ailK(mob({ [kind]: AIL_FADE / 2 }), kind)).toBeCloseTo(k / 2);
    }
  });
  it('寄せても明るさ（3つの平均）は変わらず、寄せきると、その状態の色と同じ比になる', () => {
    for (const { col, k } of Object.values(AIL_TINT))
      for (const c of [
        [0.4, 0.9, 0.3],
        [1.2, 0.5, 0.3],
        [0.7, 0.7, 0.7],
      ]) {
        const avg = (v) => (v[0] + v[1] + v[2]) / 3;
        expect(avg(tintCol(c, col, k))).toBeCloseTo(avg(c));
        const full = tintCol(c, col, 1);
        expect(full[2] / full[0]).toBeCloseTo(col[2] / col[0]);
        expect(full[1] / full[0]).toBeCloseTo(col[1] / col[0]);
        expect(tintCol(c, col, 0)).toEqual(c);
      }
  });
  it('寄せる色は、燃えるは赤、毒は緑、凍えるは青が一番強い', () => {
    const top = (c) => c.indexOf(Math.max(...c));
    expect(top(AIL_TINT.burn.col)).toBe(0);
    expect(top(AIL_TINT.poison.col)).toBe(1);
    expect(top(AIL_TINT.chill.col)).toBe(2);
  });
});

describe('状態異常の粒と傷（updateStatuses）', () => {
  // 本物の階（場所の一覧の1つ目）に、燃える・毒のトロルを2体置き、updateStatuses を直に呼ぶ
  let restore = null,
    keepRandom = null;
  beforeEach(async () => {
    const D = gen(await loadEnv(), 7, nth(PLACES, 0)).level;
    Object.assign(currentLocation, {
      level: D,
      fixtures: [],
      events: [],
      monsters: [],
      visibleCellStamps: new Uint32Array(CELL_COUNT),
      fovStamp: 1,
    });
    initFire();
    Object.assign(blaze, { frozen: new Map(), trampled: [] });
    Object.assign(fight, { laters: [], zones: [], rains: [], clouds: [], marks: [] });
    graphics.cellTexture = { needsUpdate: false };
    clock.gameTimeSeconds = 100;
    keepRandom = Math.random;
    restore = swapGlobals({ document: fakeDom().document, performance: { now: () => clock.gameTimeSeconds * 1000 } });
  });
  afterEach(() => {
    restore?.();
    Math.random = keepRandom;
  });
  /** 2体を燃やして毒にし、3秒進めた時の、1歩ごとの体力の並び（visible で、粒を出す・出さないを変える） */
  const hpSteps = (visible) => {
    Math.random = mulberry32(1);
    clock.tickCount = 0;
    currentLocation.monsters = [];
    renderCounts.particleCount = 0;
    const r = currentLocation.level.rooms[0],
      ms = [0, 1].map((k) => {
        const cx = r.x + 1 + k,
          cz = r.y + 1,
          m = makeMonster({ key: 'T', cx, cz, g: -1 });
        Object.assign(m, { x: (cx + 0.5) * CELL, z: (cz + 0.5) * CELL, visible, st: { burn: 3, poison: 3 } });
        currentLocation.monsters.push(m);
        return m;
      });
    Object.assign(player, { x: ms[0].x + 3, z: ms[0].z });
    const out = [];
    for (let q = 0; q < 90; q++) {
      clock.tickCount++;
      clock.gameTimeSeconds += 1 / 30;
      updateStatuses(1 / 30);
      out.push(ms.map((m) => m.hp));
    }
    return { out, particles: renderCounts.particleCount };
  };
  it('粒を出しても出さなくても、燃える・毒の傷は同じ（粒は傷と別の乱数の並びで引く）', () => {
    const seen = hpSteps(true),
      unseen = hpSteps(false);
    // 見えていない時も、傷の数字などの粒は出る。見えている時だけ、状態異常の粒が足される
    expect(seen.particles).toBeGreaterThan(unseen.particles);
    expect(seen.out).toEqual(unseen.out);
    expect(nth(seen.out, 89)[0]).toBeLessThan(nth(seen.out, 0)[0]);
  });
});
