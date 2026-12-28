import { nth } from './array.ts';
import type { Inscribe } from './architecture.ts';
import type { Level } from './generate.ts';
import { amber, bone, stone } from './landscape.ts';
import { firstScene, type Journey } from './landmarks.ts';
import { MAP_WIDTH as W, CELL_COUNT, TILE_FLOOR, TILE_WALL, cellCenter } from './world.ts';

// 通路は五字で一つの石。目地を一段ずつずらし、角を回っても同じ高さで縁が続く。
const joint = ['+===+', '##]..', '..[##', '##]..', '..[##', '##]..', '..[##', '+===+'];
const edge = ['=###=', '[===]', '.|:|.', '.|.|.', '.|.|.', '.|:|.', '[===]', '=###='];
const slit = ['=###=', ' /+\\ ', 'I   I', '|   |', '| . |', '| . |', 'I===I', '==+=='];
export function passageStone(cell: number) {
  const slab = ((cell % W) + Math.floor(cell / W)) % 6;
  if (slab === 0) return edge;
  if (slab === 3) return slit;
  return joint;
}

interface Rib {
  cell: number;
  along: number;
  high: number;
}

// 一列の石廊だけに横断アーチを架ける。扉や窓、彫り物、近道の縁取りはそれぞれの形を残す。
export function passageRibs(l: Level, windows: ReadonlyMap<number, unknown>): Rib[] {
  const bars: Rib[] = [];
  const used = new Set([l.start, l.stairs, ...l.doors.flatMap((d) => [d.i, d.j]), ...(l.byways ?? []).flatMap((p) => p.cells)]);
  const { tile, roomOf, ceil } = l;
  for (let cell = W + 1; cell < CELL_COUNT - W - 1; cell++) {
    if (
      tile[cell] !== TILE_FLOOR ||
      nth(roomOf, cell) >= 0 ||
      used.has(cell) ||
      l.vaultCell[cell] ||
      l.liquid[cell] ||
      l.bridge[cell] ||
      l.solid.has(cell)
    )
      continue;
    const high = Math.min(3.12, nth(ceil, cell) - 0.16);
    if (high < 2.86) continue;
    const side = tile[cell - 1] === TILE_WALL && tile[cell + 1] === TILE_WALL ? 1 : W;
    const along = side === 1 ? W : 1;
    if (tile[cell - along] !== TILE_FLOOR || tile[cell + along] !== TILE_FLOOR) continue;
    const f = 4 * cell + (side === 1 ? 0 : 2);
    if (windows.has(f) || windows.has(f + 1) || l.engr.has(f) || l.engr.has(f + 1)) continue;
    if ([cell - side, cell + side].some((i) => tile[i] !== TILE_WALL || l.vaultCell[i] || l.vein[i])) continue;
    bars.push({ cell, along, high });
    used.add(cell + along);
    used.add(cell + along * 2);
  }
  return bars;
}

export function vaultPassages(l: Level, journey: Journey, windows: ReadonlyMap<number, unknown>, put: Inscribe): void {
  cornices(l, windows, put);
  const style = firstScene('maze', journey.runSeed, journey.depth)?.kind;
  for (const { cell, along, high } of passageRibs(l, windows)) {
    const [x, z] = cellCenter(cell);
    // 方角を変えても灯のある柱は同じ側。戻る時には左右が入れ替わる。
    const yaw = along === 1 ? -Math.PI / 2 : Math.PI,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    const mark = (u: number, y: number, p: number, glyph: string, size: number, light: number, angle = 0) => {
      put(
        x + u * c - p * s,
        y,
        z - u * s - p * c,
        yaw + angle,
        size,
        glyph,
        light > 0.95 ? bone : light > 0.77 ? amber : stone,
        light,
        cell,
      );
    };
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 11; i++) {
        const cap = i < 2 || i >= 9;
        const y = 0.14 + i * 0.201;
        mark(sign * (cap ? 0.85 : 0.9), y, 0, cap ? '=' : i === 5 ? '#' : 'I', cap ? 0.27 : 0.23, cap ? 0.84 : 0.72);
        mark(sign * 0.86, y, 0, cap ? '+' : '|', 0.25, cap ? 0.66 : 0.48, Math.PI / 2);
      }
      for (let j = 1; j <= 7; j++) {
        const t = j / 8;
        const slope = style === 'lamps' ? Math.sqrt(1 - (1 - t) ** 2) : style === 'keel' ? 1 - (1 - t) ** 0.73 : Math.min(1, 1.6 * t);
        const height = 2.19 + (high - 2.19) * slope;
        mark(sign * 0.89 * (1 - t), height, 0, t > 0.7 && style !== 'keel' ? '=' : sign < 0 ? '/' : '\\', 0.27, j % 3 === 1 ? 0.88 : 0.71);
        if (height + 0.21 <= high) mark(sign * 0.89 * (1 - t), height + 0.22, 0, '#', 0.23, 0.51);
      }
    }
    mark(0, high, 0, style === 'lamps' ? 'o' : style === 'keel' ? '^' : 'H', 0.31, 1.06);
    for (const p of [-0.11, 0.11]) {
      mark(0.83, 1.89, p, '*', 0.22, 1.04);
      mark(0.83, 1.72, p, 'V', 0.23, 0.87);
    }
  }
}

// 曲がり角の外側の二面で同じ飾り帯をつなぐ。進める側に向かって上がり、奥の敵や品の有無によらない。
export function cornices(l: Level, windows: ReadonlyMap<number, unknown>, put: Inscribe) {
  const floor = (c: number) => l.tile[c] === TILE_FLOOR && !l.liquid[c] && !l.bridge[c] && !l.solid.has(c);
  const wall = (i: number, f: number, j: number) =>
    l.tile[j] === TILE_WALL && !l.vaultCell[j] && !windows.has(4 * i + f) && !l.engr.has(4 * i + f);
  for (let i = W + 1; i < CELL_COUNT - W - 1; i++) {
    if (!floor(i) || nth(l.roomOf, i) >= 0 || l.vaultCell[i] || nth(l.ceil, i) < 2.86) continue;
    const dx = l.tile[i + 1] === TILE_WALL ? 1 : -1;
    const dz = l.tile[i + W] === TILE_WALL ? 1 : -1;
    if (!floor(i - dx) || !floor(i - dz * W) || !wall(i, dx === 1 ? 0 : 1, i + dx) || !wall(i, dz === 1 ? 2 : 3, i + dz * W)) continue;
    const [x, z] = cellCenter(i);
    for (const side of [0, 1]) {
      const yaw = side ? -Math.PI * 0.5 * dx : dz === 1 ? Math.PI : 0;
      for (let k = 0; k <= 12; k++) {
        const t = k / 12,
          u = 0.9 - 1.8 * t;
        const a = x + dx * (side ? 0.9 : u),
          b = z + dz * (side ? u : 0.9);
        const y = 0.66 + 0.69 * t * t;
        put(a, y, b, yaw, 0.235, k === 12 ? 'ᛜ' : k % 3 ? '=' : '#', k === 12 ? bone : amber, 0.61 + 0.45 * t, i);
        put(a, 2.57 - 0.48 * t * t, b, yaw, 0.23, k === 12 ? '+' : '-', k === 12 ? amber : stone, k === 12 ? 0.98 : 0.71, i);
        if (k % 3 === 0 && k !== 12) put(a, y - 0.16, b, yaw, 0.2, 'I', stone, 0.54, i);
      }
    }
  }
}
