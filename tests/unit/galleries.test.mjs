import { expect, it } from 'vitest';
import { WALL_FACES, aperture, buildGallery, galleries } from '../../src/lib/galleries.ts';
import { randAt } from '../../src/lib/random.ts';
import { CELL, MAP_WIDTH as W, MAP_HEIGHT as H, TILE_FLOOR, TILE_WALL } from '../../src/lib/world.ts';
import { gen, loadEnv } from './gen-places.ts';

it('手すりは元の床から動かさず、窓を置くのは岩盤の裏や横に別の部屋や通路がない面だけ', async () => {
  const env = await loadEnv();
  const faces = new Set();
  for (const [seed, depth] of [
    [6, 6],
    [202, 6],
    [641, 6],
    [646, 6],
    [1337, 6],
    [3, 1],
    [5, 1],
    [1, 1],
    [14, 8],
    [14, 6],
  ]) {
    const l = gen(env, seed, { depth }).level;
    const start = randAt();
    const windows = galleries(l, seed, l.stratum.k);
    expect(windows).toEqual(galleries(l, seed, l.stratum.k));
    expect(randAt()).toBe(start);
    const taken = new Set();
    let count = 0;
    for (const [k, v] of windows) {
      const [dx, dz] = WALL_FACES[v.face];
      const index = (k - v.face) / 4;
      expect(index).toBe(v.first + v.index * (dx * W - dz));
      expect(l.tile[index]).toBe(TILE_FLOOR);
      expect(l.engr.has(k)).toBe(false);
      expect(l.vaultCell[index]).toBeFalsy();
      expect(aperture(v, 0, 0.95, l.ceil[index])).toBe(false);
      expect(aperture(v, 0, l.ceil[index], l.ceil[index])).toBe(false);
      expect(aperture(v, 0, 1.65, l.ceil[index])).toBe(true);
      faces.add(v.face);
      if (v.index === 0) count++;
      for (let j = 1; j <= v.depth / CELL + 1; j++)
        for (let wing = -1; wing <= 1; wing++) {
          const x = (index % W) + dx * j - dz * wing,
            z = Math.floor(index / W) + dz * j + dx * wing;
          if (x < 0 || z < 0 || x >= W || z >= H) continue;
          const p = x + z * W;
          expect(l.tile[p]).toBe(TILE_WALL);
          expect(l.vaultCell[p]).toBeFalsy();
          if (wing === 0 && j <= v.depth / CELL) {
            expect(taken.has(p)).toBe(false);
            taken.add(p);
          }
        }
    }
    expect(count).toBeLessThanOrEqual(2);
  }
  expect(faces.size).toBe(4);
});

it('岩盤の奥と両端・上下・手すりは視線を遮る。回っても霞が区画の外へ出ない', () => {
  const regions = ['maze', 'ruins', 'town', 'bigroom', 'oracle', 'fortress', 'crypt', 'lab', 'sunken'];
  for (const [face, [dx, dz]] of WALL_FACES.entries()) {
    const depth = face % 2 ? 4 : 12,
      count = 4 + face * 2,
      width = CELL * count,
      first = 10 + W * 10;
    const site = { face, depth, count, first, index: 0 };
    const x = (10.5 + dx / 2 + dz / 2) * CELL,
      z = (10.5 + dz / 2 - dx / 2) * CELL;
    const uv = (px, pz) => [(pz - z) * dx - (px - x) * dz, (px - x) * dx + (pz - z) * dz];
    const l = { ceil: new Float32Array(W * H).fill(4) };
    for (const region of regions) {
      const occ = [],
        shafts = [],
        marks = [];
      const start = randAt();
      buildGallery(occ, l, site, region, 42, (...args) => marks.push(args), shafts);
      expect(randAt()).toBe(start);
      expect(marks.length).toBeGreaterThan(70);
      expect(
        marks.every(([px, y, pz]) => {
          const [u, v] = uv(px, pz);
          return u >= 0 && u <= width && v >= -0.05 && v <= depth && y >= -4 && y <= 8;
        }),
      ).toBe(true);
      expect(shafts.length).toBeGreaterThan(0);
      for (const s of shafts) {
        const [u, v] = uv(s.x, s.z);
        expect(Math.min(u, width - u, v, depth - v)).toBeGreaterThanOrEqual(s.width / 2);
        expect(Math.min(s.y + 4, 8 - s.y)).toBeGreaterThanOrEqual(s.height / 2);
      }
      const facets = [];
      for (let i = 0; i < occ.length; i += 18)
        facets.push(
          Array.from({ length: 6 }, (_, j) => {
            const [px, y, pz] = occ.slice(i + j * 3, i + j * 3 + 3);
            return [...uv(px, pz), y];
          }),
        );
      for (const [axis, value] of [
        [0, 0],
        [0, width],
        [1, depth],
        [2, -4],
        [2, 8],
      ])
        expect(facets.some((q) => q.every((v) => v[axis] === value))).toBe(true);
      expect(facets.some((q) => q.every(([, v, y]) => v > 0 && v < 0.25 && y <= 1.1) && Math.min(...q.map((p) => p[2])) === -4)).toBe(true);
    }
  }
});
