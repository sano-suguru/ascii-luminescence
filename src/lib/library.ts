import type { Inscribe } from './architecture.ts';
import { nth } from './array.ts';
import type { Door, Level } from './generate.ts';
import { amber, bone, ice, stone, silk, violet, type Frame } from './landscape.ts';
import { distances, steps, unsafeFloor } from './routes.ts';
import { cellCenter, CELL } from './world.ts';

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
  pages: { cell: number; toward: number; turn: boolean }[];
  doors: Set<Door>;
  shortcut: Set<number>;
}
const records = new WeakMap<Level, Index>();

// 書庫の近道は直線距離では決められない。出入口の間にある大きな部屋や崩れる床を考慮する。
// 目的地そのものを地図に出さず、その場で見える紙片と陣にだけ手がかりを残す。
export function libraryIndex(l: Level): Index {
  const record = records.get(l);
  if (record) return record;
  const pages: Index['pages'] = [],
    doors = new Set<Door>(),
    shortcut = new Set<number>();
  const index = { pages, doors, shortcut };
  // 罠や陣を欠く旧データでは、安全な向きを選べない。通常の扉として扱う。
  if (!l.traps || !l.teles) return index;
  records.set(l, index);
  if (!l.stratum.realm || l.stratum.k !== 'maze' || l.stairs < 0) return index;
  const blocked = unsafeFloor(l);
  if (l.upstairs >= 0) blocked.add(l.upstairs);
  if (l.gate) blocked.add(l.gate.cell);
  const away = distances(l, l.stairs, blocked);
  // 陣と罠の文字を覆わず、罠の真上へ印を向けない。発見や使用の前後で変化しない。
  const traps = new Set(l.traps.map((t) => t.i));
  const circles = new Set(l.teles.flatMap(({ a, b }) => [a, b]));
  // 迷路の終わりにだけ付箋を残す。開閉や再訪、今の立ち位置では動かない。
  for (let i = l.start, previous = 0; nth(away, i) > 0;) {
    const c = i,
      distance = nth(away, c);
    const step = steps.find((v) => away[c + v] === distance - 1);
    if (step === undefined) break;
    if (distance <= 24) {
      const door = l.doors.find((d) => (d.i === c && d.j === c + step) || (d.j === c && d.i === c + step));
      if (door) doors.add(door);
      const turn = previous !== 0 && previous !== step;
      if (distance >= 2 && (distance % 3 === 0 || turn) && !traps.has(c) && !traps.has(c + step) && !circles.has(c))
        pages.push({ cell: c, toward: c + step, turn });
    }
    previous = step;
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
  // 紙片の金の綴じ目が階段側を向く。角では三つの字が少し浮いて、どちらに折れるかを先に見せる。
  for (const { cell: i, toward, turn } of pages) {
    const [x, z] = cellCenter(i),
      [tx, tz] = cellCenter(toward);
    const dx = (tx - x) / CELL,
      dz = (tz - z) / CELL,
      a = Math.atan2(-dx, -dz);
    for (const side of [-1, 1]) {
      for (let j = 0; j < 3; j++) {
        const d = 0.29 - 0.158 * j,
          u = side * (0.067 + 0.132 * j);
        put(
          x + dx * d - dz * u,
          0.112 + 0.062 * j,
          z + dz * d + dx * u,
          a,
          0.237,
          j === 0 ? '=' : side < 0 ? '\\' : '/',
          j === 0 ? amber : silk,
          1.26,
          i,
        );
      }
    }
    for (let k = 1; k <= 3; k++) {
      const v = 0.31 + 0.19 * k;
      put(
        x + dx * v,
        0.126 + (turn ? 0.143 : 0.034) * k,
        z + dz * v,
        a,
        turn && k === 3 ? 0.288 : 0.178,
        turn && k === 3 ? 'ᛜ' : '.',
        bone,
        k === 3 ? 1.72 : 1.17,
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

// 表紙・小口・開いた頁をずらして重ねる。見上げると綴じ目から飛び出す字が読める。
// 天井の低い書庫でも下端を目より上に保ち、端から回ればそのまま裏側へ抜けられる。
export function openBook({ mark, haze, radius, top, variant }: Frame, distance: number) {
  const width = Math.min(radius, 4.55, Math.max(1.92, distance * 0.48));
  const deep = Math.min(1.56, width * 0.34);
  const base = 2.38;
  const height = Math.max(0.42, Math.min(top - base - 0.1, 2.5));
  const n = Math.ceil(width / 0.19);
  const w = width / n;
  const clasp = variant === 0 ? 'ᚱ' : variant === 1 ? 'ᚺ' : 'ᛜ';
  for (const side of [-1, 1]) {
    // 小口の二本の明るい曲線を暗い背表紙から離して、本の厚みを出す。
    const leafY = (u: number) => base + height * (0.373 * u + 0.239 * Math.sin(Math.PI * u));
    for (let k = 1; k <= n; k++) {
      const u = k / n,
        x = side * k * w;
      const y = leafY(u);
      const corner = k === n;
      mark(x, base + height * 0.365 * u, -deep, corner ? '+' : k % 6 === 0 ? 'ᛁ' : '=', 0.31, corner ? amber : bone, corner ? 1.56 : 0.97);
      mark(x, y + height * 0.145, -deep + 0.13, corner ? '|' : '-', 0.22, violet, 0.95);
      mark(x * 0.99, y + height * 0.246, -deep + 0.21, corner ? '*' : '-', 0.286, bone, 1.73);
      mark(x * 0.95, y + height * 0.472, deep, '-', 0.274, ice, 1.29);
      if (k >= 2 && k < n - 1) {
        for (let j = 0; j < 4; j++) {
          if ((k + j * 7 + variant) % 6 === 0) continue;
          const a = (j + 1) / 5;
          const bright = (k + j * 9 + variant) % 13 === 2;
          mark(
            x * 0.93,
            y + height * (0.26 + a * 0.21),
            deep * (2 * a - 1),
            bright ? clasp : k % 4 === 0 ? 'ᛁ' : '.',
            bright ? 0.24 : 0.18,
            bright ? ice : violet,
            bright ? 1.52 : 0.85,
          );
        }
      }
    }
    for (let k = 0; k <= 12; k++) {
      const u = k / 12,
        x = side * width * (1 - 0.05 * u);
      const y = leafY(1) + height * (0.246 + 0.226 * u);
      mark(x, y, deep * (2 * u - 1), k % 4 === 0 ? '*' : '.', 0.24, silk, 1.4, side * 0.76);
    }
    // 端の一葉を扇のように起こし、開いた本の輪郭を遠くからでも残す。
    for (let k = 1; k <= n; k++) {
      const u = k / n;
      mark(
        side * width * u * 0.65,
        base + height * (0.18 + 0.8 * Math.sin(u * 1.54)),
        -0.34 * deep,
        k === n ? clasp : k % 2 === 0 ? '-' : '.',
        k === n ? 0.37 : 0.233,
        k === n ? bone : ice,
        k === n ? 1.84 : 1.42,
      );
    }
    haze(side * width * 0.54, base + height * 0.5, 0, width * 1.47, height * 1.64, violet, 0.12, side * 0.19);
  }
  for (let k = 0; k <= 13; k++) {
    const u = k / 13;
    mark(0, base + height * (0.105 + 0.356 * u), deep * (2 * u - 1), 'I', 0.24, amber, 0.99);
  }
  mark(0, base + 0.06, -deep - 0.09, clasp, 0.525, amber, 1.82);
  haze(0, base + height * 0.36, -deep * 0.94, 1.3, 1.7, amber, 0.127);
}
