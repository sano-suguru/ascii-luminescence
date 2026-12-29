import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as AIM from '../../src/lib/aim.ts';
import * as DRAW from '../../src/lib/bodies/draw.ts';
import * as FIX from '../../src/lib/fixtures.ts';
import * as LM from '../../src/lib/lightmap.ts';
import * as LOOK from '../../src/lib/look.ts';
import { LIGHT_TYPES, PARTS, lookName, viewCases } from './view-cases.mjs';
import { glyphIndex } from '../../src/lib/glyphs.ts';
import { glyphColors } from '../../src/lib/particles.ts';
import { blaze, renderCounts, graphics, currentLocation, player } from '../../src/lib/state.ts';
import { MAP_WIDTH, CELL_COUNT } from '../../src/lib/world.ts';

const NAMES = [
  'drawMonster',
  'drawMonster1',
  'drawMonster0',
  'drawTentacles',
  'drawTraps',
  'look',
  'flicker',
  'updateLights',
  'aimOrigin',
  'viewDir',
  'hittable',
  'handUp',
  'aimPoint',
  'centerPoint',
  'castPoint',
  'handPoint',
  'drawSwing',
];

describe('まわりの明かりの頭打ち（LIT_MAX）', () => {
  it('litScale は、一番強い色が LIT_MAX 以下なら 1、越えたら一番強い色をちょうど LIT_MAX にする', () => {
    expect(LM.litScale([0, 0, 0])).toBe(1);
    expect(LM.litScale([2, 0.5, 0.1])).toBe(1);
    expect(LM.litScale([-1, 0, 0])).toBe(1);
    for (const l of [
      [10, 4.5, 1.2],
      [0.3, 8, 0.2],
      [3, 3, 3],
    ]) {
      const k = LM.litScale(l);
      expect(Math.max(...l.map((v) => v * k))).toBeCloseTo(LM.LIT_MAX, 10);
    }
  });
  // 体の文字1つだけの生き物を、灯りの無い階のマス (5,5) に置き、そのマスの火の明かり fireLight を変えて描く。体の文字の色（glyphColors）を返す
  const colorAt = (fl) => {
    const keep = {
        D: currentLocation.level,
        fireLight: blaze.fireLight,
        dn: renderCounts.dynamicGlyphCount,
        px: player.x,
        pz: player.z,
        body: graphics.drawBodyOnly,
      },
      i = 5 * MAP_WIDTH + 5;
    try {
      currentLocation.level = { cellLI: new Float32Array(CELL_COUNT * 3).fill(-1), cellLW: new Float32Array(CELL_COUNT * 3), lights: [] };
      blaze.fireLight = new Float32Array(CELL_COUNT);
      blaze.fireLight[i] = fl;
      Object.assign(player, { x: 11, z: 6 });
      graphics.drawBodyOnly = true;
      renderCounts.dynamicGlyphCount = 0;
      const m = {
        ty: { col: [0.5, 0.6, 0.4], scale: 1, form: 'test' },
        form: [{ x: 0, y: 1, z: 0, g: glyphIndex('%'), s: 0.2, b: 1, part: 'body', ph: 0 }],
        x: 11,
        z: 11,
        y: 0,
        yaw: 0,
        ph: 0,
        walk: 0,
        moving: 0,
        glow: 1,
      };
      DRAW.drawMonster0(m, 0);
      expect(renderCounts.dynamicGlyphCount).toBe(1);
      return Array.from(glyphColors.subarray(0, 3));
    } finally {
      currentLocation.level = keep.D;
      blaze.fireLight = keep.fireLight;
      renderCounts.dynamicGlyphCount = keep.dn;
      Object.assign(player, { x: keep.px, z: keep.pz });
      graphics.drawBodyOnly = keep.body;
    }
  };
  it('火の明かりが強さ LIT_MAX を越えても、体の文字はそれより明るくならず、色の比は保つ', () => {
    expect(LM.LIT_MAX).toBe(2);
    // cellLight の火の明かりは、一番強い赤が fireLight の 2.2 倍。赤が LIT_MAX になる fireLight と、その5倍（燃えているマスが固まった所）
    const flCap = LM.LIT_MAX / 2.2,
      none = colorAt(0),
      cap = colorAt(flCap),
      hot = colorAt(flCap * 5),
      below = colorAt(flCap / 2);
    for (let k = 0; k < 3; k++) expect(hot[k]).toBeCloseTo(cap[k], 5);
    // 頭打ちより弱い明かりは、そのまま 0.12 倍を足す（赤は 2.2 倍、緑は 0.99 倍、青は 0.26 倍）
    const add = [2.2, 0.99, 0.26].map((c) => c * (flCap / 2) * 0.12);
    for (let k = 0; k < 3; k++) expect(below[k] - none[k]).toBeCloseTo(add[k], 5);
    // 火の中では、体は橙色に染まる（赤が一番多く足される）
    expect(hot[0] - none[0]).toBeGreaterThan(hot[1] - none[1]);
  });
});

describe('たくさんの場合', () => {
  it('描く・調べる処理（240の場合、17の関数）が止まらず、中身を通る', { timeout: 60000 }, async () => {
    const all = await viewCases({ ...AIM, ...DRAW, ...FIX, ...LM, ...LOOK }, 240),
      calls = all.flatMap((c) => c.calls);
    // 場合が中身を通っているか：17の関数が全部呼ばれ、文字を置き、粒子を出し、どれも止まらない
    expect(new Set(calls.map((c) => c.name))).toEqual(new Set(NAMES));
    expect(calls.filter((c) => c.dn > 0).length).toBeGreaterThan(2000);
    expect(calls.filter((c) => c.pN > 0).length).toBeGreaterThan(50);
    expect(calls.filter((c) => c.threw).length).toBe(0);
    const src = readFileSync(join(import.meta.dirname, '../../src/lib/look.ts'), 'utf8'),
      want = [...src.matchAll(/lookLine\(\s*'[^']*',\s*(?:\[[^\]]*\]|[\w.()]+),\s*say\('([^']+)'\)/g)].map((m) => m[1]),
      seen = new Set(calls.filter((c) => c.look).map((c) => lookName(c.look[2])));
    const shimmer = calls.filter((c) => c.inSight !== undefined && lookName(c.look[2]) === '空気の揺らぎ');
    expect(shimmer.some((c) => c.inSight)).toBe(true);
    expect(shimmer.some((c) => !c.inSight)).toBe(false);
    const flags = calls.filter((c) => c.flag && lookName(c.look[2]) === '風の旗');
    expect(flags.some((c) => c.flag === 'hidden')).toBe(false);
    expect(flags.some((c) => c.flag === 'ready' && c.look[2].includes('すぐまた転がれる'))).toBe(true);
    expect(flags.some((c) => c.flag === 'spent' && c.look[2].includes('鳴りやんだ'))).toBe(true);
    const webs = calls.filter((c) => c.look && lookName(c.look[2]) === '糸巻き柱');
    expect(webs.some((c) => c.look[2].includes('左右の橋'))).toBe(true);
    expect(webs.some((c) => c.look[2].includes('一本の橋'))).toBe(true);
    const seats = calls.filter((c) => c.look && lookName(c.look[2]) === '神託の座');
    expect(seats.some((c) => c.look[2].includes('水の縁'))).toBe(true);
    expect(seats.some((c) => c.look[2].includes('年代記'))).toBe(true);
    const spans = calls.filter((c) => c.look && lookName(c.look[2]) === '吊り橋');
    expect(spans.some((c) => c.look[2].includes('板の隙間'))).toBe(true);
    expect(spans.some((c) => c.look[2].includes('地図の三本線'))).toBe(true);
    expect(want.length).toBe(56);
    expect(want.filter((w) => !seen.has(w))).toEqual([]);
    expect(calls.filter((c) => c.look && c.look[1] && c.look[1] !== 'old').length).toBeGreaterThan(300);
    // 生き物の形の部位：drawMonster0 が動かし方を分ける部位が全部描かれる
    const parts = new Set(calls.flatMap((c) => c.parts));
    expect(PARTS.filter((p) => !parts.has(p))).toEqual([]);
    // 灯りの揺らぎ：全部の種類
    expect(LIGHT_TYPES.filter((t) => !calls.some((c) => c.light === t))).toEqual([]);
  });
});
