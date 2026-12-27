import { expect, it } from 'vitest';
import { adventure, currentLocation } from '../../src/lib/state.ts';
import { generate, levelSeed, interAt } from '../../src/lib/levels.ts';
import { lanternSites } from '../../src/lib/lanterns.ts';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { EN } from '../../src/lib/lang/en.ts';
import { MAP_WIDTH as W, TILE_CHASM, TILE_PILLAR, LQ_WATER, LQ_LAVA } from '../../src/lib/world.ts';

function floor(runSeed, place, layout = 2, branchDepth = 6) {
  adventure.runSeed = runSeed;
  adventure.runState = { taken: new Set(), lordsDone: new Set(), layout };
  const branch = place === 'sunken' ? { key: place, lvl: 2, len: 2, ret: branchDepth + 1 } : null;
  const depth = branch ? branchDepth : place === 'fortress' ? interAt(place) : place;
  Object.assign(currentLocation, { depth, inter: place === 'fortress' ? { key: place, after: depth } : null, branch, realm: null });
  const seed = levelSeed(),
    l = generate(seed, depth);
  currentLocation.level = l;
  placeRunesForLevel();
  return l;
}

it.each([
  [8001, 8, 'bell'],
  [8003, 7, 'loom'],
  [8001, 'fortress', 'watch'],
  [8008, 'fortress', 'kiln'],
  [8032, 'sunken', 'loom'],
  [8034, 'sunken', 'bell'],
])('種%i・%sの中庭 %s は輪郭も足場も異なる', (s, p, kind) => {
  const l = floor(s, p),
    courts = l.rooms.filter((r) => r.court);
  expect(courts).toHaveLength(1);
  const r = courts[0],
    mid = r.cy * W + r.cx,
    d = distances(l, l.start, unsafeFloor(l));
  expect(r.court.kind).toBe(kind);
  expect(r.kindMsg).toBe(r.court.story);
  expect(EN[r.kindMsg]).toBeTruthy();
  expect(d[mid]).toBeGreaterThan(0);
  expect(l.liquid[mid]).toBe(0);
  if (p === 'sunken') expect(r.cells.filter((i) => l.bridge[i] && l.liquid[i])).toEqual([]);
  const sites = lanternSites(l, currentLocation.branch?.key ?? l.stratum.k, levelSeed());
  expect(sites.stands).toHaveLength(2);
  expect(sites.stands.filter(({ i }) => r.cells.includes(i))).toHaveLength(1);
  for (const { i } of sites.stands) {
    expect(d[i]).toBeGreaterThan(0);
    expect(l.items.some((o) => o.i === i)).toBe(false);
  }
  const cells = Array.from({ length: r.w * r.h }, (_, i) => (r.y + Math.floor(i / r.w)) * W + r.x + (i % r.w));
  const edge = cells.filter(
    (i) => i % W === r.x || i % W === r.x + r.w - 1 || Math.floor(i / W) === r.y || Math.floor(i / W) === r.y + r.h - 1,
  );
  expect(edge.filter((i) => d[i] < 0)).toEqual([]);
  if (kind === 'bell') {
    expect(cells.some((i) => l.tile[i] === TILE_CHASM)).toBe(true);
    for (const delta of [1, -1, W, -W]) expect(l.bridge[mid + delta * 2]).toBe(1);
  } else if (kind === 'loom') {
    expect(cells.filter((i) => l.liquid[i] === LQ_WATER).length).toBeGreaterThan(8);
    expect(cells.filter((i) => l.tile[i] === TILE_PILLAR)).toHaveLength(4);
  } else if (kind === 'watch') {
    expect(cells.filter((i) => l.tile[i] === TILE_PILLAR).length).toBeGreaterThanOrEqual(4);
  } else {
    expect(cells.filter((i) => l.liquid[i] === LQ_LAVA).length).toBeGreaterThan(6);
    expect(cells.filter((i) => (i % W === r.cx || Math.floor(i / W) === r.cy) && l.liquid[i])).toEqual([]);
  }
  for (const old of [0, 1]) expect(floor(s, p, old).rooms.some((r) => r.court)).toBe(false);
});

it('深度7から水没神殿へ入るとき、主のために掘る淵が星織りの機を沈めない', () => {
  const l = floor(8633, 'sunken', 2, 7),
    r = l.rooms.find((r) => r.court),
    mid = r.cy * W + r.cx,
    lord = l.spawns.find((m) => m.key === 'lord');
  expect(r.court.kind).toBe('loom');
  expect(r.cells).not.toContain(lord.cz * W + lord.cx);
  expect(distances(l, l.start, unsafeFloor(l))[mid]).toBeGreaterThan(0);
  expect(l.liquid[mid]).toBe(0);
  expect(lanternSites(l, 'sunken', levelSeed()).stands.some(({ i }) => r.cells.includes(i))).toBe(true);
});

it('流れや崩落が完了しても格子を開ける前にレバーへ行けて、開けた後に遺品も取れる', () => {
  const l = floor(8050, 7),
    block = unsafeFloor(l);
  expect(l.gate.lever).toBe(825);
  expect(distances(l, l.start, new Set([...block, l.gate.cell]))[l.gate.lever]).toBeGreaterThan(0);
  const d = distances(l, l.start, block);
  expect(d[l.stairs]).toBeGreaterThan(0);
  expect(d[l.items.find((o) => o.vault).i]).toBeGreaterThan(0);
});

it('両岸を塞ぐほど群れが集中した織機に、立ち回る余地を残す', () => {
  const l = floor(8062, 6),
    r = l.rooms.find((r) => r.court);
  expect(r.court.kind).toBe('loom');
  const living = l.spawns.filter((m) => r.cells.includes(m.cz * W + m.cx));
  expect(living.length).toBeLessThanOrEqual(12);
  expect(living.length).toBeGreaterThan(0);
});
