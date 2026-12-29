import type { Inscribe } from './architecture.ts';
import { nth } from './array.ts';
import type { Level } from './generate.ts';
import { bone } from './landscape.ts';
import { distances, steps } from './routes.ts';
import type { LevelExtra } from './state.ts';
import { trades, workshops, type Trade } from './workshops.ts';
import { CELL, MAP_WIDTH as W, cellCenter } from './world.ts';

/** 水時計から各店の表通りまで、住居や出入口を横切らない近道。長さが同じなら曲がらず進む。 */
export function clockStreets(l: Level & LevelExtra, seed: number): { kind: Trade; path: number[] }[] {
  if (l.stratum.k !== 'town') return [];
  const square = nth(l.rooms, 1),
    tower = square.cy * W + square.cx;
  if (!l.liquid[tower]) return [];
  const avoid = new Set([l.stairs, l.upstairs]);
  for (let i = 0; i < l.tile.length; i++) {
    if ((l.vaultCell[i] && l.vaultCell[i] !== l.vaultCell[tower]) || nth(l.ceil, i) < 5) avoid.add(i);
  }
  const dist = distances(l, tower, avoid);
  const roads = [];
  for (const { kind, street } of workshops(l, seed)) {
    if (nth(dist, street) <= 0) continue;
    const path = [street];
    let at = street,
      heading = 0;
    while (at !== tower) {
      const closer = (s: number) => dist[at + s] === nth(dist, at) - 1;
      const dir = closer(heading) ? heading : steps.find(closer);
      if (dir === undefined) break;
      at += dir;
      heading = dir;
      path.push(at);
    }
    if (at === tower) roads.push({ kind, path: path.reverse() });
  }
  return roads;
}

export function shopCords(l: Level & LevelExtra, seed: number, put: Inscribe): void {
  for (const { kind, path } of clockStreets(l, seed)) {
    const { rune, color } = trades[kind];
    // 同じ道で重なった紐は、曲がり角の前後でも同じ順に並べる。
    const lane = kind === 'bridge' ? -1 : kind === 'wick' ? 1 : 0;
    const shift = lane * 0.39;
    let from = 0;
    for (let k = 1; k < path.length; k++) {
      const i = nth(path, k);
      const end = k === path.length - 1;
      if (!end && k - from < 5 && nth(path, k + 1) - i === i - nth(path, k - 1)) continue;
      const [ax, az] = cellCenter(nth(path, from));
      const [bx, bz] = cellCenter(i);
      const count = 7 * (k - from);
      const h = 4.26 + lane * 0.28;
      const start = from === 0 ? 5.32 : h,
        finish = end ? 3.38 : h;
      const along = az === bz ? Math.PI / 2 : 0;
      for (let j = 0; j < count; j++) {
        const t = j / count;
        const x = ax + (bx - ax) * t + shift,
          z = az + (bz - az) * t + shift;
        const y = start + (finish - start) * t - 0.105 * (k - from) * Math.sin(Math.PI * t);
        const ref = Math.floor(x / CELL) + W * Math.floor(z / CELL);
        put(x, y, z, along + 0.7, j % 4 ? 0.205 : 0.25, j % 4 ? '.' : 'o', j % 4 ? color : bone, j % 4 ? 0.84 : 0.95, ref);
      }
      if (!end && k >= 2) {
        const x = bx + shift,
          z = bz + shift;
        // 結び目に店先と同じ印を吊るす。色がなくても、どの店へ向かう紐か読める。
        for (const yaw of [0, Math.PI / 2]) {
          put(x, h, z, yaw, 0.24, '+', bone, 1.16, i);
          put(x, h - 0.34, z, yaw, 0.5, rune, color, 1.44, i);
          put(x, h - 0.7, z, yaw, 0.21, 'v', bone, 1.05, i);
        }
      }
      from = k;
    }
  }
}
