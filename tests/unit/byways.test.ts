import { it, expect } from 'vitest';
import { nth } from '../../src/lib/array.ts';
import { cutByways } from '../../src/lib/byways.ts';
import { randAt, seedRand } from '../../src/lib/random.ts';
import { CELL_COUNT, MAP_WIDTH as W, TILE_FLOOR, TILE_CHASM, TILE_PILLAR, LQ_DEEP, LQ_LAVA, blocksWalk } from '../../src/lib/world.ts';
import { PLACES, gen, loadEnv } from './gen-places.ts';

function bend(floor: number, water: number) {
  const grid = {
    tile: new Uint8Array(CELL_COUNT),
    liquid: new Uint8Array(CELL_COUNT),
    surface: new Uint8Array(CELL_COUNT),
    vaultCell: new Uint8Array(CELL_COUNT),
    bridge: new Uint8Array(CELL_COUNT),
    bridgeDir: new Uint8Array(CELL_COUNT),
    roomOf: new Int16Array(CELL_COUNT),
    ceil: new Float32Array(CELL_COUNT).fill(7),
    dfield: new Int16Array(CELL_COUNT),
  };
  const start = 4 * W + 20;
  for (let i = 0; i < 5; i++) grid.tile[start + i] = TILE_FLOOR;
  for (let z = 1; z <= 12; z++) {
    const c = start + z * W;
    grid.tile[c] = grid.tile[c + 4] = TILE_FLOOR;
    for (let j = 1; j <= 3; j++) {
      grid.tile[c + j] = floor;
      grid.liquid[c + j] = water;
    }
  }
  return { grid, start };
}

it('遠回りの内側だけに別の道を架ける。谷・深い水・溶岩・岩を区別し、遺構の中は掘らない', () => {
  seedRand(13);
  const at = randAt();
  for (const [tile, liquid, kind, bridge] of [
    [TILE_CHASM, 0, 'chain', 1],
    [TILE_FLOOR, LQ_DEEP, 'ford', 2],
    [TILE_FLOOR, LQ_LAVA, 'basalt', 0],
    [0, 0, 'tunnel', 0],
  ] as const) {
    const { grid, start } = bend(tile, liquid);
    const before = grid.tile.slice();
    const [path] = cutByways(grid, start, 'maze', 913, 1);
    if (!path) throw new Error('抜け道が見つからない');
    expect(path.kind).toBe(kind);
    expect(path.cells).toEqual([path.a + 1, path.a + 2, path.a + 3]);
    expect(path.b).toBe(path.a + 4);
    for (const c of path.cells) {
      expect(grid.tile[c]).toBe(TILE_FLOOR);
      expect(grid.liquid[c]).toBe(0);
      expect(grid.bridge[c]).toBe(bridge);
      expect(grid.bridgeDir[c]).toBe(0);
    }
    for (const [i, t] of before.entries()) if (t === TILE_FLOOR && grid.tile[i] !== t) throw new Error('もとの道を塞いだ');
    const old = bend(tile, liquid);
    old.grid.vaultCell.fill(1);
    expect(cutByways(old.grid, start, 'ruins', 913, 1)).toEqual([]);
  }
  expect(randAt()).toBe(at);
});

it('橋の真ん中は、後から配置する柱や噴火でふさがれない。町の前室は大通りに面し、大広間には列柱がある', async () => {
  const env = await loadEnv(),
    kinds = new Set<string>();
  for (const p of PLACES)
    for (const seed of [69, 644, 3907]) {
      const { level: l } = gen(env, seed, p);
      if (p.inter?.key === 'town') {
        const hall = nth(l.rooms, 1);
        for (let x = l.start % W; x < hall.x + hall.w; x++) expect(l.tile[l.start - (l.start % W) + x], String(seed)).toBe(TILE_FLOOR);
      }
      if (p.inter?.key === 'bigroom') expect(nth(l.rooms, 1).w > 0 && l.tile.filter((t) => t === TILE_PILLAR).length >= 8).toBe(true);
      const flow = new Set([
        ...l.erupts.flatMap((e) => e.order),
        ...l.rooms.flatMap((r) => (r.mdata?.type === 'lavaflow' ? (r.mdata.order ?? []) : [])),
      ]);
      for (const path of l.byways ?? []) {
        kinds.add(path.kind);
        for (const i of [path.a, ...path.cells, path.b]) {
          expect(l.tile[i]).toBe(TILE_FLOOR);
          expect(i).not.toBe(l.stairs);
          expect(blocksWalk(nth(l.liquid, i)) || l.solid.has(i) || flow.has(i)).toBe(false);
        }
      }
    }
  expect(kinds).toEqual(new Set(['chain', 'ford', 'arcade', 'tunnel', 'basalt', 'archive']));
}, 30000);
