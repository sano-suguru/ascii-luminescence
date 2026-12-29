import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { generate, levelSeed } from '../../src/lib/levels.ts';
import { randAt, seedRand } from '../../src/lib/random.ts';
import { clearTrapRoutes, distances, unsafeFloor } from '../../src/lib/routes.ts';
import { adventure, currentLocation, gear, ui } from '../../src/lib/state.ts';
import { CELL_COUNT, CURRENT_LAYOUT, MAP_WIDTH as W, TILE_FLOOR, TILE_WALL } from '../../src/lib/world.ts';
import { fakeDom } from './fight-cases.mjs';

beforeEach(() => {
  vi.stubGlobal('document', fakeDom().document);
  ui.gallery = null;
});
afterEach(() => vi.unstubAllGlobals());

function visit(seed, depth, layout, branch = null) {
  gear.runeUid = 1;
  seedRand(seed);
  adventure.runSeed = seed;
  adventure.runState = { taken: new Set(), lordsDone: new Set(), startChosen: true, altar1: true, layout };
  Object.assign(currentLocation, { depth, branch, realm: null, inter: null, monsters: [] });
  const level = generate(levelSeed(), depth);
  currentLocation.level = level;
  placeRunesForLevel();
  return { level, at: randAt() };
}

it('蜘蛛の巣でレバーを引く時に落ちない。以前の保存は当時の罠も含めて再現する', () => {
  const nest = { key: 'nest', lvl: 1, len: 2, ret: 8 };
  const old = visit(643, 7, 13, nest),
    current = visit(643, 7, CURRENT_LAYOUT, nest);
  const i = current.level.gate.lever;
  expect(old.level.gate.lever).toBe(i);
  expect(old.level.traps).toContainEqual(expect.objectContaining({ i, type: 'trapdoor' }));
  expect(current.level.traps).toEqual(old.level.traps.filter((t) => t.i !== i));
  expect(current.level.items).toEqual(old.level.items);
  expect(current.level.spawns).toEqual(old.level.spawns);
  expect(current.at).toBe(old.at);
  expect(visit(643, 7, 13, nest).level.traps).toEqual(old.level.traps);
  expect(visit(643, 7, CURRENT_LAYOUT, nest).level.traps).toEqual(current.level.traps);
});

it('祭壇の選択肢を替えず、足元の落とし戸だけを外す', () => {
  const { level: old } = visit(202, 11, 13);
  const { level } = visit(202, 11, CURRENT_LAYOUT);
  const i = old.traps.find((t) => t.type === 'trapdoor').i;
  expect(level.items.filter((it) => it.i === i && it.altar)).toHaveLength(3);
  expect(level.items).toEqual(old.items);
  expect(level.traps).toEqual(old.traps.filter((t) => t.i !== i));
});

it('入口から支道や泉を目指す一本道の落とし戸は網にする。ほかの落とし戸は残す', () => {
  for (const [seed, depth, net, target] of [
    [117902, 2, 2105, 1477],
    [642, 9, 368, 507],
  ]) {
    const { level: old } = visit(seed, depth, 13);
    const { level } = visit(seed, depth, CURRENT_LAYOUT);
    expect(old.traps.find((t) => t.i === net).type).toBe('trapdoor');
    expect(level.traps).toEqual(old.traps.map((t) => (t.i === net ? { ...t, type: 'net' } : t)));
    const reach = (l) => {
      const blocked = unsafeFloor(l);
      if (l.gate) blocked.add(l.gate.cell);
      for (const t of l.traps) if (t.type === 'trapdoor') blocked.add(t.i);
      return distances(l, l.start, blocked)[target];
    };
    expect(reach(old)).toBe(-1);
    expect(reach(level)).toBeGreaterThan(0);
  }
});

it('二つの落とし戸が別々の迂回路を塞ぐ時も、階段を越えずに目的地に行ける', () => {
  const center = 4 * W + 5;
  const l = {
    tile: new Uint8Array(CELL_COUNT).fill(TILE_WALL),
    liquid: new Uint8Array(CELL_COUNT),
    bridge: new Uint8Array(CELL_COUNT),
    solid: new Map(),
    rooms: [],
    erupts: [],
    upstairs: -1,
    stairs: center,
    start: center - 1,
    items: [{ i: center + 1 }],
    traps: [center - W, center + W].map((i) => ({ i, type: 'trapdoor' })),
  };
  for (const dz of [-W, 0, W]) for (const dx of [-1, 0, 1]) l.tile[center + dz + dx] = TILE_FLOOR;
  clearTrapRoutes(l);
  expect(l.traps.map((t) => t.type)).toEqual(['trapdoor', 'net']);
});
