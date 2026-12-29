import { expect, it } from 'vitest';
import { computeVis } from '../../src/lib/light.ts';
import { CELL, MAP_WIDTH as W, MAP_HEIGHT as H, CELL_COUNT, TILE_WALL, TILE_PILLAR, TILE_FLOOR } from '../../src/lib/world.ts';

// 比較用。マスの絶対位置で灯りから順に0.3刻み以下で進み、通過した場所を一つずつ調べる。
function visibleCells({ x, z, rad }, tile) {
  const seen = [];
  for (let i = 0; i < tile.length; i++) {
    const dx = ((i % W) + 0.5) * CELL - x,
      dz = (Math.floor(i / W) + 0.5) * CELL - z;
    const d = Math.hypot(dx, dz);
    if (d > rad + CELL) continue;
    let hit = false;
    const n = Math.ceil(d / 0.3);
    for (let s = 1; s < n; s++) {
      const sx = x + dx * (s / n),
        sz = z + dz * (s / n),
        a = Math.floor(sx / CELL),
        b = Math.floor(sz / CELL);
      const j = a + b * W;
      if (i === j) break;
      if (tile[j] === TILE_WALL || (tile[j] === TILE_PILLAR && Math.hypot(sx - (a + 0.5) * CELL, sz - (b + 0.5) * CELL) < 0.5)) {
        hit = true;
        break;
      }
    }
    if (!hit) seen.push(i);
  }
  return seen;
}

it('中心からの灯り、柱をかすめる線、端の壁灯と広い灯りも、見えるマスと伝える順序を保つ', () => {
  const tile = new Uint8Array(CELL_COUNT).fill(TILE_FLOOR);
  for (const [a, b] of [
    [0, 0],
    [W - 1, H - 1],
    [8, H - 7],
    [17, 16],
    [33, 26],
    [62, 3],
  ]) {
    const x = (a + 0.5) * CELL,
      z = (b + 0.5) * CELL;
    for (const kind of [TILE_PILLAR, TILE_WALL, TILE_FLOOR]) {
      tile.fill(TILE_FLOOR);
      for (let i = 0; i < tile.length; i++) if ((i * 13 + a * 11) % 19 <= 2) tile[i] = kind;
      for (const light of [
        { x, z, rad: 16 },
        { x, z, rad: 6.5 },
        { x: x - 0.89, z, rad: 8.5 },
        { x, z, rad: 25 },
      ]) {
        const seen = [];
        const map = computeVis(light, tile, (i) => seen.push(i));
        const expected = visibleCells(light, tile);
        expect(seen).toEqual(expected);
        const exact = new Uint8Array(CELL_COUNT);
        for (const i of expected) exact[i] = 1;
        expect(map).toEqual(exact);
      }
    }
  }
});
