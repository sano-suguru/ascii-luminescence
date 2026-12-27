import { expect, it } from 'vitest';
import { computeVis, litAt, topLights } from '../../src/lib/light.ts';
import { cellCenter, MAP_HEIGHT, MAP_WIDTH, TILE_FLOOR, TILE_PILLAR, TILE_WALL } from '../../src/lib/world.ts';
import { gen, loadEnv } from './gen-places.ts';

it('地形を焼く時の候補と、後から加えた灯りの順序が全マスの元の結果と一致する', () => {
  const tile = new Uint8Array(MAP_WIDTH * MAP_HEIGHT).fill(TILE_FLOOR);
  for (let z = 0; z < 12; z++) tile[z * MAP_WIDTH + 3] = z % 3 === 0 ? TILE_PILLAR : TILE_WALL;
  const lights = [];
  const visible = [];
  for (const [x, z, rad] of [
    [3, 5, 15],
    [9, 7, 13],
    [3, 5, 15],
    [9, 1, 7],
    [1, 1, 6],
  ]) {
    const li = lights.length;
    const vis = computeVis({ x, z, rad }, tile, (c) => (visible[c] ??= []).push(li));
    lights.push({ vis });
    expect(tile.findIndex((_, i) => litAt(lights, i).join() !== (visible[i] ?? []).join())).toBe(-1);
  }
});

it('実際の階の足元の明るさは、発見判定に使う三つの灯りと強さが総当たりと等しい', async () => {
  const env = await loadEnv();
  for (const [depth, seed] of [
    [1, 7],
    [3, 202],
    [6, 646],
    [10, 8],
    [13, 1],
  ]) {
    const l = gen(env, seed, { depth }).level;
    const ids = new Float32Array(3),
      weights = new Float32Array(3);
    let lit = 0;
    const differences = [];
    for (const [i, tile] of l.tile.entries()) {
      if (tile !== TILE_FLOOR) continue;
      const [x, z] = cellCenter(i);
      topLights(l.lights, x, 1.3, z, null, 0, 0, i, ids, weights, 0);
      if (ids[0] >= 0) lit++;
      for (let k = 0; k < 3; k++) {
        const at = i * 3 + k;
        if (l.cellLI[at] !== ids[k] || l.cellLW[at] !== Math.fround(weights[k] * l.darkMul[i])) differences.push([i, k]);
      }
    }
    expect(lit).toBeGreaterThan(0);
    expect(differences, '深さ' + depth).toEqual([]);
  }
});
