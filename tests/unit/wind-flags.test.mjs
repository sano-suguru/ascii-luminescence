import { expect, it } from 'vitest';
import { searchJourney } from '../../tools/scene-find.mjs';
import { approach } from '../../tools/scene-path.mjs';
import { adventure, currentLocation } from '../../src/lib/state.ts';
import { lanternSites, isLanterns, ringFlag } from '../../src/lib/lanterns.ts';
import { windBanner } from '../../src/lib/halls.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { CELL_COUNT, MAP_WIDTH as W, TILE_FLOOR } from '../../src/lib/world.ts';
import { runLore } from '../../src/lib/results.ts';
import { randAt, seedRand } from '../../src/lib/random.ts';

function find(seed = 672, n = 1) {
  const [{ hit, floorSeed }] = searchJourney(seed)({ inter: 'bigroom' }, 'flag:' + n);
  const l = currentLocation.level;
  return { hit, l, lamps: l.lanterns, floorSeed };
}
it('どちらの旗にも、先へ進む階段を踏まずに転がり込める', () => {
  const sides = new Set();
  for (const seed of [6, 202, 641, 647, 649, 653, 655, 661, 672, 675, 87201, 87822]) {
    const { hit, lamps, l, floorSeed } = find(seed, 2);
    expect(lamps.flags).toHaveLength(2);
    expect(hit.cell).toBe(lamps.flags[1].i);
    expect(isLanterns(lamps)).toBe(true);
    const a = lamps.flags[0].i,
      b = lamps.flags[1].i;
    const mid = l.rooms[1].cy;
    sides.add(Math.floor(a / W) < mid);
    expect((Math.floor(a / W) - mid) * (Math.floor(b / W) - mid)).toBeLessThan(0);
    const path = distances(l, l.start, new Set([...unsafeFloor(l), l.stairs, l.upstairs]));
    for (const i of [a, b]) {
      for (const c of [i - 2, i - 1, i, i + 1, i + 2, i - W, i + W]) {
        expect(path[c]).toBeGreaterThan(0);
        expect(l.tile[c]).toBe(TILE_FLOOR);
        expect(l.fixCell.has(c) || l.items.some((o) => o.i === c) || l.traps.some((t) => t.i === c)).toBe(false);
      }
    }
    seedRand(81);
    const at = randAt();
    expect(lanternSites(l, 'bigroom', floorSeed)).toEqual(lamps);
    expect(randAt()).toBe(at);
  }
  expect(sides.size).toBe(2);
});
it('転がる順は自由。片方を鳴らして中断しても一回ずつで、伝承は二本合わせて1だけ', () => {
  const { lamps } = find();
  const [a, b] = lamps.flags;
  const prior = adventure.runState;
  try {
    adventure.runState = { ...prior, lanterns: { hall: lamps } };
    const before = runLore(false).base;
    expect(ringFlag(lamps, b.i)).toBe(1);
    expect(runLore(false).base).toBe(before);
    const resume = JSON.parse(JSON.stringify(lamps));
    adventure.runState.lanterns.hall = resume;
    expect(isLanterns(resume)).toBe(true);
    expect(ringFlag(resume, b.i)).toBe(0);
    expect(ringFlag(resume, 0)).toBe(0);
    expect(ringFlag(resume, a.i)).toBe(2);
    expect(ringFlag(resume, a.i)).toBe(0);
    expect(runLore(false).base).toBe(before + 1);
  } finally {
    adventure.runState = prior;
  }
});
it('以前の灯籠はそのまま読める。別の階・壊れた旗・重なった旗を除く', () => {
  const { lamps } = find();
  const [a, b] = lamps.flags;
  const old = structuredClone(lamps);
  delete old.flags;
  expect(isLanterns(old)).toBe(true);
  expect(ringFlag(old, b.i)).toBe(0);
  expect(isLanterns({ ...lamps, region: 'town' })).toBe(false);
  for (const flags of [
    null,
    [],
    [a],
    [a, b, b],
    [a, a],
    [a, null],
    [a, { i: b.i, lit: 0 }],
    [a, { i: CELL_COUNT, lit: true }],
    [a, { ...b, i: lamps.stands[0].i }],
  ])
    expect(isLanterns({ ...lamps, flags })).toBe(false);
});
it('風を受ける布は視線と退路を塞がず、正面と裏側で同じ印になる', () => {
  for (const variant of [0, 1]) {
    let count = 0;
    windBanner({
      variant,
      haze() {},
      mark: (u, y, v, ch, s) => {
        if (y - s / 2 < 2.52 || Math.abs(u) > 2.9 || Math.abs(v) > 1.9 || y + s / 2 > 10.4) throw Error('旗が通路に重なった');
        if (ch === 'ᛊ') count++;
      },
    });
    expect(count).toBe(variant + 1);
  }
});
it('旗の左右から、空いている側を選んで再生できる', () => {
  const cell = (i) => ({ x: (i % 5) * 2 + 1, z: Math.floor(i / 5) * 2 + 1, floor: true });
  expect(approach('flag', { cell: 12 }, 5, 5, cell)).toEqual([1, 5, 5, 1.72, 5]);
  expect(approach('flag', { cell: 12 }, 5, 5, cell, new Set([10]))).toEqual([9, 5, 5, 1.72, 5]);
  expect(approach('flag', { cell: 11 }, 5, 5, cell, new Set([13]))).toBeUndefined();
});
