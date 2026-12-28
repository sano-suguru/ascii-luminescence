import { arcadeBays, type Arcade } from './arcades.ts';
import type { Inscribe } from './architecture.ts';
import { nth } from './array.ts';
import type { Color } from './color.ts';
import type { Level } from './generate.ts';
import { amber, bone, ice, silk, stone, violet } from './landscape.ts';
import { CELL, MAP_WIDTH as W, TILE_PILLAR, TILE_WALL, cellCenter } from './world.ts';

// 視線が通る高さは空ける。柱頭の先だけが明るく、下から見ても梁と柱の境が分かる。
const spring = 3.28;
function capital(i: number, plan: Arcade, put: Inscribe) {
  const [x, z] = cellCenter(i);
  const rays = plan === 'rays',
    ring = plan === 'ring';
  const count = rays ? 8 : 12;
  for (let k = 0; k < count; k++) {
    const yaw = (k * 2 * Math.PI) / count,
      nx = Math.sin(yaw),
      nz = Math.cos(yaw);
    const detail = (y: number, r: number, g: string, c: Color, e: number) => put(x + nx * r, y, z + nz * r, yaw, 0.36, g, c, e, i);
    detail(spring - 0.28, 0.55, ring ? '=' : '+', stone, 0.16);
    detail(spring, 0.67, ring ? 'O' : rays ? 'V' : '[', ring ? bone : rays ? amber : violet, k % 2 ? 0.19 : 0.36);
    if (rays || k % 3 === 0) detail(spring + 0.32, 0.73, rays ? '/' : 'I', rays ? bone : ice, 0.32);
  }
}

// 初めの広間の奥は梁が落ちて天窓になっている。大きな環が柱頭をまたいでも途切れない。
// 探索中のカメラではなく、部屋を作った時の正面に合わせる。
function openSky(l: Level, a: number, b: number): boolean {
  const [sx, sz] = cellCenter(l.start),
    [ax, az] = cellCenter(a),
    [bx, bz] = cellCenter(b);
  const cos = Math.cos(l.startYaw),
    sin = Math.sin(l.startYaw);
  const across = (x: number, z: number) => (x - sx) * cos - (z - sz) * sin;
  const ahead = (x: number, z: number) => -(x - sx) * sin - (z - sz) * cos;
  return ahead(ax, az) > 0 && ahead(bx, bz) > 0 && across(ax, az) * across(bx, bz) < 0;
}

function arch(l: Level, plan: Arcade, a: number, b: number, put: Inscribe) {
  const [ax, az] = cellCenter(a),
    [bx, bz] = cellCenter(b);
  const dx = bx - ax,
    dz = bz - az,
    yaw = Math.atan2(-dz, dx);
  const span = Math.hypot(dx, dz),
    head = Math.min(nth(l.ceil, a), nth(l.ceil, b)) - 0.55;
  const rise = Math.min(head - spring, span * 0.46, 3.25);
  if (rise < 0.75) return;
  const mark = (t: number, y: number, g: string, size: number, c: Color, e: number) => {
    const x = ax + t * dx,
      z = az + t * dz,
      i = Math.floor(x / CELL) + Math.floor(z / CELL) * W;
    if (l.tile[i] !== TILE_WALL && y + size * 0.5 < nth(l.ceil, i)) put(x, y, z, yaw, size, g, c, e, i);
  };
  if (plan === 'rays') {
    // 日時計の四つの鎖。重りは一本ずつ垂らし、斜めに歩くと次の鎖が見えてくる。
    const steps = Math.ceil(span / 0.31),
      outer = dx === 0 || dz === 0;
    for (let k = 1; k < steps; k++) {
      const t = k / steps,
        u = 2 * t - 1,
        y = spring + rise * (0.29 + 0.66 * u * u);
      mark(t, y, k % 2 ? 'o' : '-', 0.37, k % 2 ? bone : amber, outer ? 0.51 : 0.38);
      if (outer) mark(t, y + 0.23 + 0.83 * (1 - u * u), k % 6 ? ':' : '*', 0.38, k % 6 ? amber : bone, k % 6 ? 0.32 : 0.67);
    }
    for (const t of outer ? [0.09, 0.16, 0.24, 0.34, 0.5, 0.66, 0.76, 0.84, 0.91] : [0.19, 0.5, 0.81]) {
      const u = 2 * t - 1,
        y = spring + rise * (0.29 + 0.66 * u * u);
      for (let h = 0.28; h < y - spring - 0.15; h += 0.27) mark(t, y - h, ':', 0.31, bone, 0.22);
      mark(t, spring, t === 0.5 ? 'ᛞ' : 'V', outer ? 0.55 : 0.41, amber, outer ? 0.81 : 0.63);
    }
    return;
  }
  const ring = plan === 'ring',
    edge = ring ? bone : violet;
  const steps = Math.ceil((span + 2 * rise) / 0.38);
  for (let k = 1; k < steps; k++) {
    const p = k / steps,
      t = ring ? (1 - Math.cos(p * Math.PI)) * 0.5 : p;
    const u = Math.abs(2 * t - 1),
      y = spring + rise * (ring ? Math.sin(p * Math.PI) : 1 - 0.64 * u - 0.36 * u * u);
    const g = ring && u < 0.36 ? '=' : t < 0.5 ? '/' : '\\';
    mark(t, y, g, 0.46, edge, 0.3);
    mark(t, y + 0.31, k % 3 === 0 ? 'H' : '+', 0.39, stone, 0.17);
  }
  mark(0.5, spring + rise - 0.26, ring ? 'O' : '*', 0.54, ring ? amber : silk, 0.52);
  if (!ring) {
    // 尖塔の星と振り子。
    for (let n = 0; n < 5; n++) mark(0.5, spring + rise - 0.62 - n * 0.29, n === 4 ? 'v' : ':', 0.32, ice, n === 4 ? 0.5 : 0.22);
  }
}

export function arcadeArt(l: Level, put: Inscribe): void {
  for (const room of l.rooms) {
    if (!room.arcade) continue;
    const used = new Set<number>(),
      start = !room.fort && l.rooms[nth(l.roomOf, l.start)] === room;
    for (const [a, b] of arcadeBays(room, room.arcade)) {
      if (l.tile[a] !== TILE_PILLAR || l.tile[b] !== TILE_PILLAR) continue;
      for (const i of [a, b])
        if (!used.has(i)) {
          capital(i, room.arcade, put);
          used.add(i);
        }
      if (!start || !openSky(l, a, b)) arch(l, room.arcade, a, b, put);
    }
  }
}
