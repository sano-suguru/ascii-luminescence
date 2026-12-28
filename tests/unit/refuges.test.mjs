import { expect, it } from 'vitest';
import { carveRefuge, plans, refugeKind } from '../../src/lib/refuges.ts';
import { adventure, currentLocation, graphics } from '../../src/lib/state.ts';
import { generate, levelSeed } from '../../src/lib/levels.ts';
import { branchAtDepth } from '../../src/lib/strata.ts';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { lanternSites } from '../../src/lib/lanterns.ts';
import { buildWorld } from '../../src/lib/build.ts';
import { withRandAt } from '../../src/lib/random.ts';
import { THREE } from '../../src/lib/three.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { MAP_WIDTH as W, CELL_COUNT as N, TILE_FLOOR, TILE_WALL } from '../../src/lib/world.ts';

it('対岸の道を残し、どちらから入っても足場だけを伝って灯に届く。橋は東西南北に対応する', () => {
  const blank = () => new Uint8Array(N);
  for (const kind of Object.keys(plans))
    for (const small of [true, false])
      for (const inward of [W, -W, 1, -1]) {
        const ground = {
          tile: blank().fill(TILE_WALL),
          liquid: blank(),
          bridge: blank(),
          bridgeDir: blank(),
          surface: blank(),
          vaultCell: blank(),
          ceil: new Float32Array(N),
          roomOf: new Int16Array(N),
          flow: new Float32Array(N),
          dfield: new Int16Array(N),
          solid: new Map(),
        };
        const a = 10 * W + 10,
          across = Math.abs(inward) === W ? 1 : W,
          b = a + (small ? 4 : 6) * across;
        const from = new Int32Array(N).fill(-1);
        for (const i of [a, b]) {
          ground.tile[i] = TILE_FLOOR;
          from[i] = 10;
          ground.vaultCell[i - inward] = 1;
        }
        const r = carveRefuge(ground, 24, 24, 312, kind, from, from, 20);
        expect([r.a, r.b, r.small, r.inward]).toEqual([a, b, small, inward]);
        const steps = distances(ground, r.center, new Set());
        expect([a, b, ...r.cells].filter((i) => steps[i] < 0)).toEqual([]);
        expect(ground.liquid[r.center]).toBe(0);
        if (kind === 'shuttle' && !small) expect(ground.bridgeDir[a + inward]).toBe(across === 1 ? 1 : 0);
      }
});

it('同じ旅で二つの岸を別の階に配り、支道は上下どちらかだけにする', () => {
  for (let seed = 1; seed <= 50; seed++) {
    for (const [k, floors] of [
      ['maze', [1, 2]],
      ['cavern', [3, 4, 5]],
      ['magma', [9, 10, 11]],
    ]) {
      const kinds = floors.map((d) => refugeKind(k, seed, d)).filter(Boolean);
      expect(kinds).toHaveLength(2);
      expect(kinds[0]).not.toBe(kinds[1]);
    }
    for (const k of ['crypt', 'lair', 'nest', 'sunken', 'snake']) expect([1, 2].filter((d) => refugeKind(k, seed, 6, d))).toHaveLength(1);
  }
});

function floor(runSeed, layout = 3, place = 'nest') {
  adventure.runSeed = runSeed;
  adventure.runState = { taken: new Set(), lordsDone: new Set(), layout };
  const depth =
    place === 'lab'
      ? 4
      : place === 'volcano'
        ? 6
        : place === 'maze'
          ? 2
          : Array.from({ length: 12 }, (_, i) => i + 1).find((d) => branchAtDepth(d, runSeed, layout) === 'nest');
  const branch = place === 'nest' ? { key: 'nest', lvl: 2, len: 2, ret: depth + 1 } : null;
  const realm = place === 'lab' || place === 'volcano' ? { key: place, ret: depth + 1 } : null;
  Object.assign(currentLocation, { depth, branch, inter: null, realm });
  const l = generate(levelSeed(), depth);
  currentLocation.level = l;
  placeRunesForLevel();
  return l;
}

it('巣の回廊の外でも糸の橋を架けられ、開門前に両側の灯へ行ける', () => {
  expect(floor(9406, 2).refuge).toBeUndefined();
  const l = floor(9406);
  expect(l.refuge.kind).toBe('web');
  const blocked = unsafeFloor(l);
  if (l.gate) blocked.add(l.gate.cell);
  const d = distances(l, l.start, blocked);
  const { stands } = lanternSites(l, 'nest', levelSeed());
  expect(stands).toHaveLength(2);
  expect(stands.filter((t) => l.refuge.cells.includes(t.i))).toHaveLength(1);
  for (const { i } of stands) expect(d[i]).toBeGreaterThan(0);
  graphics.scene = new THREE.Scene();
  graphics.staticMaterial = new THREE.ShaderMaterial();
  graphics.occlusionMaterial = new THREE.ShaderMaterial();
  graphics.chunks = [];
  withRandAt(12350, buildWorld);
  expect(graphics.chunks.length).toBeGreaterThan(0);
});

it('入り口とレバーが重ならず、以前の探索では配置が変わらない', () => {
  const old = floor(9500, 2),
    l = floor(9500);
  expect(old.gate.lever).toBe(old.start);
  expect([l.start, l.stairs]).not.toContain(l.gate.lever);
  expect(distances(l, l.start, new Set([l.gate.cell, ...unsafeFloor(l)]))[l.gate.lever]).toBeGreaterThan(0);
});

it('研究所で石像に遮られて灯まで階を一周させない', () => {
  const l = floor(9418, 3, 'lab');
  const a = distances(l, l.start, unsafeFloor(l)),
    b = distances(l, l.stairs, unsafeFloor(l)),
    i = l.refuge.center;
  expect(l.refuge.kind).toBe('prism');
  expect(Math.min(a[i], b[i])).toBeGreaterThan(0);
  expect(a[i] + b[i] - a[l.stairs]).toBeLessThanOrEqual(20);
});

it.each([9572, 9602])('種%iで、格子が閉じていても異界へ行けて、開ければ本当に遺品を取れる', (s) => {
  const l = floor(s, 3, 'maze');
  const after = unsafeFloor(l);
  const closed = distances(l, l.start, new Set([...after, l.gate.cell])),
    open = distances(l, l.start, after);
  const prize = l.items.find((o) => o.vault);
  expect(open[prize.i]).toBeGreaterThan(0);
  expect(closed[prize.i]).toBe(-1);
  expect(closed[l.gate.lever]).toBeGreaterThan(0);
  if (s === 9572) expect(closed[l.portal.cell]).toBeGreaterThan(0);
});

it('噴火で退路が百歩先まで延びない。流れ自体は残す', () => {
  const l = floor(9622, 3, 'volcano'),
    blocked = unsafeFloor(l);
  const a = distances(l, l.start, blocked),
    b = distances(l, l.stairs, blocked),
    i = l.refuge.center;
  expect(l.refuge.kind).toBe('plume');
  expect(blocked.size).toBeGreaterThanOrEqual(20);
  expect(Math.min(a[i], b[i])).toBeGreaterThan(0);
  expect(a[i] + b[i] - a[l.stairs]).toBeLessThanOrEqual(32);
});
