import { it, expect } from 'vitest';
import { adventure, currentLocation } from '../../src/lib/state.ts';
import { generate, levelSeed } from '../../src/lib/levels.ts';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { CELL_COUNT, MAP_WIDTH as W, TILE_CHASM, TILE_CRYSTAL, TILE_PILLAR, TILE_FLOOR, LQ_WATER, SF_ICE } from '../../src/lib/world.ts';
import { randAt, seedRand } from '../../src/lib/random.ts';
import { landmarks } from '../../src/lib/landmarks.ts';
import { caveArt, caveColumn } from '../../src/lib/cave-art.ts';
import { formations, footprint, shapeCave } from '../../src/lib/cave-forms.ts';
import { searchJourney } from '../../tools/scene-find.mjs';

function cave(key, lvl, layout = 8) {
  const depth = { lair: 4, nest: 5, snake: 9, ice: 8 }[key];
  adventure.runSeed = 202;
  adventure.runState = { layout, taken: new Set(), lordsDone: new Set() };
  const realm = key === 'ice' ? { key, ret: depth + 1 } : null,
    branch = realm ? null : { key, lvl, len: 2, ret: depth + 1 };
  Object.assign(currentLocation, { depth, branch, realm, inter: null });
  const seed = levelSeed();
  const l = generate(seed, depth);
  currentLocation.level = l;
  placeRunesForLevel();
  return { l, depth, seed, branch };
}

it.each(Object.entries({ lair: 'ribs', nest: 'spindle', snake: 'meander', ice: 'rift' }))(
  '%s の岩場は中央を抜けても外周を回っても向こう側へ行ける',
  (region, kind) => {
    expect(cave(region, 1, 7).l.formation).toBeUndefined();
    const { l, seed, depth, branch } = cave(region, 1);
    const f = l.formation;
    expect(f?.kind).toBe(kind);
    const { along, center } = f;
    const avoid = unsafeFloor(l);
    avoid.add(l.stairs);
    avoid.add(l.upstairs);
    const walk = distances(l, l.start, avoid);
    const posts = [];
    footprint(f, (i, ch) => {
      if (ch === 'I') posts.push(i);
      if (ch === '=') expect([l.bridge[i], l.bridgeDir[i]]).toEqual([1, along === W ? 1 : 0]);
      if (ch === 'x') expect(l.xtalCol.has(i)).toBe(true);
      if (ch === '~') expect(l.liquid[i]).toBe(LQ_WATER);
      if (ch === '.' && kind === 'rift') expect(l.surface[i]).toBe(SF_ICE);
      expect(l.tile[i]).toBe({ I: TILE_PILLAR, x: TILE_CRYSTAL, '-': TILE_CHASM }[ch] ?? TILE_FLOOR);
      if (l.tile[i] === TILE_FLOOR) expect(walk[i]).toBeGreaterThanOrEqual(0);
      avoid.add(i);
    });
    if (kind !== 'rift') {
      expect(posts.length).toBeGreaterThanOrEqual(4);
      expect(caveColumn(f, posts[0]).text.length).toBeGreaterThan(4);
      expect(caveColumn(f, center + W * 5)).toBeUndefined();
    }
    const entrance = center - 3 * along,
      exit = center + 3 * along;
    const open = distances(l, entrance, new Set());
    const out = distances(l, entrance, avoid);
    expect(out[exit]).toBeGreaterThan(open[exit]);
    for (const { cell } of landmarks(l, seed, { runSeed: 202, depth, branch }))
      expect(Math.hypot((cell % W) - (center % W), Math.floor(cell / W) - Math.floor(center / W))).toBeGreaterThanOrEqual(6);
    const [row] = searchJourney(202)(branch ? { branch: region, lvl: 1 } : { realm: 'ice' }, 'formation:' + kind, depth);
    expect([row.hit.cell, row.hit.shape]).toEqual([center, f.shape]);
    if (branch) {
      const next = cave(region, 2).l;
      expect(next.formation.shape).not.toBe(f.shape);
      if (kind === 'spindle') {
        const { along: step, center: middle } = next.formation;
        for (const direction of [-1, 1]) {
          const post = middle + step * direction;
          expect(next.tile[post]).toBe(TILE_PILLAR);
          for (const side of [-1, 1]) expect(next.bridge[post + side * (step === 1 ? W : 1)]).toBe(1);
        }
      }
      const lord = next.spawns.find((s) => s.key === 'lord');
      expect(distances(next, next.start, unsafeFloor(next))[lord.cx + lord.cz * W]).toBeGreaterThan(0);
    }
  },
);

it('すべての形で描画は目の前をふさがず、進行の乱数に触れない', () => {
  seedRand(55);
  const before = randAt();
  for (const kind of Object.keys(formations))
    for (const shape of [0, 1]) {
      const f = { kind, along: 1, shape, center: 12 * W + 12 };
      const art = [];
      caveArt({ mark: (...g) => art.push(g), haze() {}, variant: shape }, f);
      expect(art.length).toBeGreaterThan(100);
      footprint(f, (_, ch, x, z) => {
        if (!'.~='.includes(ch)) return;
        const blocks = art.filter(([u, y, v]) => y >= 0.7 && y <= 2.28 && Math.abs(u - 2 * x) < 0.72 && Math.abs(v - 2 * z) < 0.72);
        expect(blocks).toEqual([]);
      });
      expect(art.every(([x, y, z]) => Number.isFinite(x + y + z) && y > 0 && y < 7)).toBe(true);
    }
  expect(randAt()).toBe(before);
});

it('外周に橋があれば小さな空きに押し込まない', () => {
  const ground = () => new Uint8Array(CELL_COUNT);
  const tile = ground(),
    liquid = ground(),
    bridge = ground(),
    vaultCell = ground();
  for (let y = 8; y <= 14; y++) tile.fill(TILE_FLOOR, y * W + 6, y * W + 13);
  bridge[8 * W + 8] = 1;
  const reserved = new Set();
  expect(shapeCave({ tile, liquid, bridge, vaultCell }, 0, reserved, 'nest', 1, 2, 1)).toBeUndefined();
  expect(reserved.size).toBe(0);
});
