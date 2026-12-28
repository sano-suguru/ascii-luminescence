import type { Inscribe } from './architecture.ts';
import { nth } from './array.ts';
import type { Door, Level } from './generate.ts';
import { amber, bone, ice, stone, type Frame } from './landscape.ts';
import { distances, steps, unsafeFloor } from './routes.ts';
import { cellCenter } from './world.ts';

// 一冊ずつ立てた背表紙の上に、部屋からは連続した翼に見える開いた本を渡す。
// 前後から読める頁は頭上に限り、足元と敵の高さには背表紙だけを壁に沿わせる。
export function archiveShelf({ mark }: Frame, index: number, length: number) {
  const end = index === 0 || index === length - 1;
  for (const side of [-1, 1]) {
    for (let row = 0; row < 3; row++) {
      const high = 0.3 + row * 0.87;
      for (let k = -3; k <= 3; k++) {
        const v = k * 0.255,
          heavy = (k + row + index + side + 8) % 3 === 0;
        mark(side * 0.9, high, v, '=', 0.27, stone, 0.81, Math.PI / 2);
        const letter = heavy ? 'H' : (k + row) % 2 ? '/' : 'I';
        mark(side * 0.91, high + 0.26, v, letter, 0.28, heavy ? amber : stone, heavy ? 0.85 : 0.62, Math.PI / 2);
        if (letter !== '/') mark(side * 0.91, high + 0.49, v, heavy ? '+' : '|', 0.25, heavy ? bone : stone, 0.68, Math.PI / 2);
      }
    }
  }
  if (!end && index % 3 !== 0) return;
  for (const sign of end ? (length === 1 ? [-1, 1] : [index === 0 ? -1 : 1]) : [0]) {
    const v = sign * 0.8;
    mark(0, 2.92, v, 'I', 0.46, amber, 1.45);
    for (const side of [-1, 1]) {
      for (let k = 1; k <= 5; k++) {
        const u = k / 5,
          y = 2.87 + 0.32 * Math.sin(u * 2.63);
        mark(side * 0.18 * k, y, v, k === 5 ? '|' : '=', 0.24, bone, 1.02);
        mark(side * 0.18 * k, y - 0.24, v, k === 5 ? '+' : '-', 0.23, amber, 0.83);
      }
      for (let j = 0; j < 10; j++) {
        mark(side * 0.89, 2.61 - j * 0.255, v, j % 3 ? '|' : '=', 0.27, j % 3 ? stone : ice, 0.73);
      }
    }
  }
}

interface Index {
  pages: number[];
  doors: Set<Door>;
  shortcut: Set<number>;
}
const records = new WeakMap<Level, Index>();

// 書庫の近道は直線距離では決められない。出入口の間にある大きな部屋や崩れる床を考慮する。
// 目的地そのものを地図に出さず、その場で見える紙片と陣にだけ手がかりを残す。
export function libraryIndex(l: Level): Index {
  const record = records.get(l);
  if (record) return record;
  const pages: number[] = [],
    doors = new Set<Door>(),
    shortcut = new Set<number>();
  const index = { pages, doors, shortcut };
  records.set(l, index);
  if (!l.stratum.realm || l.stratum.k !== 'maze' || l.stairs < 0) return index;
  const blocked = unsafeFloor(l);
  if (l.upstairs >= 0) blocked.add(l.upstairs);
  if (l.gate) blocked.add(l.gate.cell);
  const away = distances(l, l.stairs, blocked);
  // 迷路の終わりにだけ付箋を残す。開閉や再訪、今の立ち位置では動かない。
  for (let i = l.start; nth(away, i) > 0;) {
    const c = i,
      distance = nth(away, c);
    const step = steps.find((v) => away[c + v] === distance - 1);
    if (step === undefined) break;
    if (distance <= 24) {
      const door = l.doors.find((d) => (d.i === c && d.j === c + step) || (d.j === c && d.i === c + step));
      if (door) doors.add(door);
      if (distance >= 3 && distance % 3 === 0) pages.push(c);
    }
    i += step;
  }
  for (const { a, b } of l.teles) {
    const x = nth(away, a),
      z = nth(away, b);
    if (x < 0 || z < 0 || Math.abs(x - z) < 10) continue;
    shortcut.add(x > z ? a : b);
  }
  return index;
}

export function leaves(l: Level, put: Inscribe): void {
  const { doors, pages, shortcut } = libraryIndex(l);
  // 最後の扉には本を開く。手前からも奥からも読めるよう、両面に同じ留め金を置く。
  for (const d of doors) {
    const { i, j, bx, bz, yaw } = d,
      cs = Math.cos(yaw),
      sn = Math.sin(yaw);
    for (const sign of [-1, 1]) {
      const c = sign > 0 ? i : j,
        top = Math.min(2.91, nth(l.ceil, c) - 0.24);
      if (top < 2.5) continue;
      const glyph = (u: number, y: number, depth: number, ch: string, size: number, ink = bone, power = 0.95) => {
        put(bx + u * cs + sn * depth * sign, y, bz - u * sn + cs * depth * sign, yaw, size, ch, ink, power, c);
      };
      glyph(0, top - 0.24, 0.36, 'I', 0.43, amber, 1.16);
      for (const side of [-1, 1]) {
        for (let k = 1; k <= 4; k++) {
          const u = k / 4,
            y = top - 0.22 + 0.15 * Math.sin(u * 2.6);
          glyph(0.2 * k * side, y, 0.32 + 0.18 * u, k === 4 ? '|' : '=', 0.23);
          glyph(0.2 * k * side, y - 0.2, 0.32 + 0.18 * u, k === 4 ? '+' : '-', 0.24, stone, 0.55);
        }
        for (let k = 0; k < 7; k++) glyph(0.87 * side, top - 0.42 - k * 0.15, 0.37, k % 3 ? '|' : '*', 0.22, k % 3 ? stone : ice, 0.67);
      }
    }
  }
  for (const i of pages) {
    const [x, z] = cellCenter(i),
      a = i * 2.39;
    const cs = Math.cos(a),
      sn = Math.sin(a);
    for (let k = -1; k <= 1; k++) {
      put(
        x + k * 0.16 * cs,
        0.11 + 0.06 * Math.abs(k),
        z - k * 0.16 * sn,
        a,
        0.23,
        k < 0 ? '\\' : k > 0 ? '/' : '=',
        k ? bone : amber,
        0.91,
        i,
      );
    }
  }
  for (const i of shortcut) {
    const [x, z] = cellCenter(i),
      y = Math.min(2.37, nth(l.ceil, i) - 0.38);
    if (y < 2.25) continue;
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2,
        dx = Math.sin(a),
        dz = Math.cos(a);
      // 陣の符号を読む視線よりも上に、扉と同じ色の背と反った頁を置く。
      for (let j = -2; j <= 2; j++) {
        const u = 0.21 * j,
          px = x + dx * 0.58 + dz * u,
          pz = z + dz * 0.58 - dx * u;
        if (!j) put(px, y, pz, a, 0.38, 'I', amber, 1.56, i);
        else {
          put(px, y + (Math.abs(j) === 2 ? 0.17 : 0.1), pz, a, 0.27, Math.abs(j) === 2 ? '|' : '=', bone, 1.32, i);
          put(px, y - 0.14 + Math.abs(u) * 0.27, pz, a, 0.25, '-', amber, 0.92, i);
        }
      }
    }
  }
}
