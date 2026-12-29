import { afterAll, describe, expect, it } from 'vitest';
import { knownAisle } from '../../src/lib/dais.ts';
import * as MM from '../../src/lib/minimap.ts';
import { MINIMAP_CELL_HEIGHT, MINIMAP_CELL_WIDTH, MINIMAP_COLUMNS, MINIMAP_ROWS, MINIMAP_PADDING } from '../../src/lib/hud.ts';
import { clamp } from '../../src/lib/rng.ts';
import { blaze, currentLocation, player, ui } from '../../src/lib/state.ts';
import { CELL, MAP_HEIGHT, MAP_WIDTH, CELL_COUNT, SF_DEAD, TILE_FLOOR } from '../../src/lib/world.ts';
import { PLACES, gen, loadEnv } from './gen-places.ts';
import { fakeCanvas, minimapCases, readBars } from './minimap-cases.mjs';
import { caseOut } from './case-out.mjs';

const fnv = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
};
const keep = { minimapCanvas: ui.minimapCanvas, minimapContext: ui.minimapContext };
afterAll(() => Object.assign(ui, keep));

describe('指紋', () => {
  it('ミニマップ（画面の倍率9通りと、120の階）の指紋', { timeout: 60000 }, async () => {
    const fake = fakeCanvas();
    Object.assign(ui, { minimapCanvas: fake.canvas, minimapContext: fake.ctx });
    const body = await minimapCases(MM, fake, 120);
    caseOut('minimap', body);
    expect([fnv(body), body.length]).toEqual(['617379dc', 19366915]);
    // 場合が中身を通っているか：マスの分かれ道と、上に重ねる物の文字が全部出る
    const drawn = new Set([...body.matchAll(/^fillText\((.),/gm)].map((m) => m[1]));
    expect('#0:=~,"*^\'+.$%?@/'.split('').filter((ch) => !drawn.has(ch))).toEqual([]);
    // 毒の霧・化けている生き物（?）・鉄格子を描く。透明な生き物を薄い色で知らせない。
    expect(body).toMatch(/^fillStyle=rgba\(120,190,60,/m);
    expect(body).not.toMatch(/^shadowColor=rgb\(92,103,125\)/m);
    expect(body).toMatch(/^shadowColor=#ffd48a/m);
  });
});

it('姿を見せた間だけ地図に映り、そばでも透明な間は座標も文字も分からない', async () => {
  const before = { ...currentLocation };
  const pos = { ...player };
  const canvas = { minimapCanvas: ui.minimapCanvas, minimapContext: ui.minimapContext };
  try {
    const level = gen(await loadEnv(), 1234, PLACES[0]).level;
    Object.assign(currentLocation, {
      level,
      monsters: [],
      explored: new Uint8Array(CELL_COUNT).fill(1),
      mem: new Float32Array(CELL_COUNT * 3),
      visibleCellStamps: new Uint32Array(CELL_COUNT).fill(2),
      fovStamp: 2,
    });
    Object.assign(player, { x: 21, z: 21, yaw: 0 });
    const mob = { x: 23, z: 21, cx: 11, cz: 10, ty: { invisible: true, ch: 'P', col: [0.6, 0.7, 1] }, visible: false };
    const draw = () => {
      const fake = fakeCanvas();
      Object.assign(ui, { minimapCanvas: fake.canvas, minimapContext: fake.ctx });
      MM.drawMap();
      return fake.log.join('\n');
    };
    const empty = draw();
    currentLocation.monsters.push(mob);
    expect(draw()).toBe(empty);
    mob.visible = true;
    expect(draw()).toContain('fillText(P,');
    mob.visible = false;
    expect(draw()).toBe(empty);
    currentLocation.visibleCellStamps.fill(1);
    const behind = draw();
    currentLocation.monsters.length = 0;
    expect(draw()).toBe(behind);
  } finally {
    Object.assign(currentLocation, before);
    Object.assign(player, pos);
    Object.assign(ui, canvas);
  }
});

describe('火と灰', () => {
  it('燃えている枯れ草と飾りのマスは火（^）、燃え尽きた枯れ草は灰（,）で描く', async () => {
    const keep = {
      currentLocation: {
        level: currentLocation.level,
        monsters: currentLocation.monsters,
        explored: currentLocation.explored,
        mem: currentLocation.mem,
        visibleCellStamps: currentLocation.visibleCellStamps,
        fovStamp: currentLocation.fovStamp,
      },
      blaze: { fire: blaze.fire, burnt: blaze.burnt, cellFlag: blaze.cellFlag, fireLight: blaze.fireLight },
      player: { ...player },
    };
    const fake = fakeCanvas();
    Object.assign(ui, { minimapCanvas: fake.canvas, minimapContext: fake.ctx });
    try {
      const D = gen(await loadEnv(), 1234, PLACES[0]).level;
      Object.assign(currentLocation, {
        level: D,
        monsters: [],
        explored: new Uint8Array(CELL_COUNT).fill(1),
        mem: new Float32Array(CELL_COUNT * 3),
        visibleCellStamps: new Uint32Array(CELL_COUNT).fill(1),
        fovStamp: 1,
      });
      Object.assign(blaze, {
        fire: new Float32Array(CELL_COUNT),
        burnt: new Uint8Array(CELL_COUNT),
        cellFlag: new Uint8Array(CELL_COUNT),
        fireLight: new Float32Array(CELL_COUNT),
      });
      D.items = [];
      D.traps = [];
      D.webs = [];
      D.gate = null;
      // ただの床のマス（備品・飾り・扉・液体・橋・穴が無い）
      const plain = [];
      for (let i = 0; i < CELL_COUNT; i++)
        if (
          D.tile[i] === TILE_FLOOR &&
          !D.liquid[i] &&
          !D.bridge[i] &&
          D.doorAt[i] < 0 &&
          !D.fixCell.has(i) &&
          !D.decoCell.has(i) &&
          !D.pit?.[i]
        )
          plain.push(i);
      const p = plain[Math.floor(plain.length / 2)];
      Object.assign(player, { x: ((p % MAP_WIDTH) + 0.5) * CELL, z: (Math.floor(p / MAP_WIDTH) + 0.5) * CELL, yaw: 0 });
      const pcx = player.x / CELL,
        pcz = player.z / CELL,
        ox = clamp(Math.floor(pcx) - (MINIMAP_COLUMNS >> 1), 0, MAP_WIDTH - MINIMAP_COLUMNS),
        oy = clamp(Math.floor(pcz) - (MINIMAP_ROWS >> 1), 0, MAP_HEIGHT - MINIMAP_ROWS);
      const near = plain.filter(
        (i) =>
          i !== p &&
          (i % MAP_WIDTH) - ox >= 0 &&
          (i % MAP_WIDTH) - ox < MINIMAP_COLUMNS &&
          Math.floor(i / MAP_WIDTH) - oy >= 0 &&
          Math.floor(i / MAP_WIDTH) - oy < MINIMAP_ROWS,
      );
      const [deadFire, deadBurnt, decoFire, deco, dead] = near;
      for (const i of [deadFire, deadBurnt, dead]) D.surface[i] = SF_DEAD;
      blaze.fire[deadFire] = 0.8;
      blaze.burnt[deadBurnt] = 1;
      for (const i of [decoFire, deco]) D.decoCell.set(i, { ch: '%', col: [0.9, 0.88, 0.75] });
      blaze.fire[decoFire] = 0.8;
      MM.drawMap();
      const log = readBars(fake.log, MM.BARS);
      // そのマスに描いた文字（マスの文字は、上に重ねる物より先に描く）
      const chAt = (i) => {
        const x = MINIMAP_PADDING + ((i % MAP_WIDTH) - ox + 0.5) * MINIMAP_CELL_WIDTH,
          y = MINIMAP_PADDING + (Math.floor(i / MAP_WIDTH) - oy + 0.5) * MINIMAP_CELL_HEIGHT;
        return log.find((l) => l.endsWith(`,${x},${y})`) && l.startsWith('fillText('))?.slice(9, 10);
      };
      expect([deadFire, deadBurnt, decoFire, deco, dead].map(chAt)).toEqual(['^', ',', '^', '%', '"']);
    } finally {
      Object.assign(currentLocation, keep.currentLocation);
      Object.assign(blaze, keep.blaze);
      Object.assign(player, keep.player);
    }
  });
});

describe('見えていない所の明るさ', () => {
  it('暗い所の壁も、地の色より2倍以上明るい。窓の外で見えて明るさを覚えていない所も同じ。目印は、床より明るいまま残る', async () => {
    const keep = {
      currentLocation: {
        level: currentLocation.level,
        monsters: currentLocation.monsters,
        explored: currentLocation.explored,
        mem: currentLocation.mem,
        visibleCellStamps: currentLocation.visibleCellStamps,
        fovStamp: currentLocation.fovStamp,
      },
      player: { ...player },
    };
    const fake = fakeCanvas();
    Object.assign(ui, { minimapCanvas: fake.canvas, minimapContext: fake.ctx });
    try {
      const D = gen(await loadEnv(), 1234, PLACES[0]).level;
      // 全部のマスが、見たことはあるが今は見えず、明るさも覚えていない
      Object.assign(currentLocation, {
        level: D,
        monsters: [],
        explored: new Uint8Array(CELL_COUNT).fill(1),
        mem: new Float32Array(CELL_COUNT * 3),
        visibleCellStamps: new Uint32Array(CELL_COUNT),
        fovStamp: 1,
      });
      // 階段が地図の窓に入るように、階段のそばに立つ
      Object.assign(player, { x: ((D.stairs % MAP_WIDTH) + 3) * CELL, z: Math.floor(D.stairs / MAP_WIDTH) * CELL, yaw: 0 });
      MM.drawMap();
      const log = readBars(fake.log, MM.BARS);
      const lin = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4),
        lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b),
        ground = lum([3, 2, 10]);
      /** 文字 ch を描いた時の、地の色との明るさの比の一番小さい値 */
      const ratio = (ch) =>
        Math.min(
          ...log.flatMap((l, k) => {
            const c = l.startsWith(`fillText(${ch},`) && /^fillStyle=rgb\((\d+),(\d+),(\d+)\)/.exec(log[k - 1] ?? '');
            return c ? [(lum(c.slice(1).map(Number)) + 0.05) / (ground + 0.05)] : [];
          }),
        );
      expect(ratio('#')).toBeGreaterThan(2);
      expect(ratio('#')).toBeLessThan(Infinity);
      expect(ratio('>')).toBeGreaterThan(ratio('.'));
      expect(ratio('>')).toBeLessThan(Infinity);
    } finally {
      Object.assign(currentLocation, keep.currentLocation);
      Object.assign(player, keep.player);
    }
  });
});

it('最深部の床を見つけた分だけつなぎ、道が途切れた先や移動した王を先に描かない', async () => {
  const before = { ...currentLocation },
    pos = { ...player };
  const canvas = { minimapCanvas: ui.minimapCanvas, minimapContext: ui.minimapContext };
  try {
    const level = gen(await loadEnv(), 1234, PLACES[0]).level;
    const start = 10 * MAP_WIDTH + 10,
      end = start + 2 + MAP_WIDTH;
    const path = [start, start + 1, start + 2, end];
    const explored = new Uint8Array(CELL_COUNT);
    Object.assign(currentLocation, {
      level,
      monsters: [],
      explored,
      mem: new Float32Array(CELL_COUNT * 3),
      visibleCellStamps: new Uint32Array(CELL_COUNT).fill(1),
      fovStamp: 2,
    });
    Object.assign(player, { x: 21, z: 21, yaw: 0 });
    const draw = () => {
      const fake = fakeCanvas();
      Object.assign(ui, { minimapCanvas: fake.canvas, minimapContext: fake.ctx });
      MM.drawMap();
      return fake.log.join('\n');
    };
    explored[start] = 1;
    const empty = draw();
    level.dais = { path, center: end };
    expect(draw()).toEqual(empty);
    explored[start + 2] = 1;
    expect(knownAisle(level.dais, explored)).toEqual({ arrows: [], crown: -1 });
    explored[start + 1] = 1;
    expect(knownAisle(level.dais, explored)).toEqual({
      arrows: [
        [start, start + 1],
        [start + 1, start + 2],
      ],
      crown: -1,
    });
    expect(draw()).toContain('#ffcb76');
    expect(draw()).not.toContain('#fff1bd');
    explored[end] = 1;
    const found = draw();
    expect(knownAisle(level.dais, explored).crown).toBe(end);
    expect(found).toContain('#fff1bd');
    currentLocation.monsters.push({ key: 'final', cx: 11, cz: 10, x: 23, z: 21, ty: { ch: 'K', col: [1, 0, 0] }, visible: false });
    expect(draw()).toEqual(found);
    currentLocation.monsters[0].x = 21;
    currentLocation.monsters[0].cx = 10;
    expect(draw()).toEqual(found);
  } finally {
    Object.assign(currentLocation, before);
    Object.assign(player, pos);
    Object.assign(ui, canvas);
  }
});
