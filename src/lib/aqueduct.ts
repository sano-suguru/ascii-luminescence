import type { Inscribe } from './architecture.ts';
import { nth } from './array.ts';
import { amber, bone, ice, stone } from './landscape.ts';
import { CELL, MAP_WIDTH as W } from './world.ts';

interface Roof {
  x: number;
  z: number;
  height: number;
}
interface Span {
  a: Roof;
  b: Roof;
  length: number;
}

// 水時計の周りは開ける。柱は必ず屋根の上に立て、路地ごとに違う高さの窓が重なるようにする。
export function aqueducts(roofs: Roof[], x: number, z: number): Span[] {
  const links: Span[] = [];
  for (const [i, a] of roofs.entries()) {
    for (let j = i + 1; j < roofs.length; j++) {
      const b = nth(roofs, j),
        dx = b.x - a.x,
        dz = b.z - a.z,
        length = Math.hypot(dx, dz);
      if (length < 14 || length > 40 || Math.min(Math.abs(dx), Math.abs(dz)) > 5) continue;
      const gap = (px: number, pz: number) => {
        const u = Math.min(1, Math.max(0, ((px - a.x) * dx + (pz - a.z) * dz) / (length * length)));
        return Math.hypot(px - a.x - u * dx, pz - a.z - u * dz);
      };
      if (gap(x, z) < 9 || roofs.some((r) => r !== a && r !== b && gap(r.x, r.z) < 10)) continue;
      links.push({ a, b, length });
    }
  }
  // 大通りに門がかかる組を優先し、両端の屋根から選ぶ。
  const score = ({ a, b, length }: Span) => {
    const overRoad = (a.z - z) * (b.z - z) < 0;
    const side = Math.abs((a.x + b.x) / 2 - x);
    return (overRoad ? -100 - side : 0) - length * 0.4 - Math.abs(a.height - b.height);
  };
  links.sort((s, t) => score(s) - score(t));
  const result: Span[] = [],
    used = new Set<Roof>();
  for (const link of links) {
    if (used.has(link.a) || used.has(link.b)) continue;
    used.add(link.a);
    used.add(link.b);
    result.push(link);
    if (result.length === 3) break;
  }
  return result;
}

export function drawAqueduct({ a, b, length }: Span, put: Inscribe): void {
  const x = (a.x + b.x) / 2,
    z = (a.z + b.z) / 2,
    dx = (b.x - a.x) / length,
    dz = (b.z - a.z) / length;
  const yaw = Math.atan2(-dz, dx),
    r = length / 2 - 2.4,
    top = Math.max(7.28, a.height + 0.45, b.height + 0.45);
  const mark = (u: number, y: number, v: number, ch: string, size: number, c: typeof stone, light: number, angle = 0) => {
    const wx = x + u * dx - v * dz,
      wz = z + u * dz + v * dx;
    put(wx, y, wz, yaw + angle, size, ch, c, light, Math.floor(wx / CELL) + W * Math.floor(wz / CELL));
  };
  const count = Math.ceil(r / 0.32);
  for (let i = -count; i <= count; i++) {
    const t = i / count,
      u = t * r,
      arch = top - 3.5 + 2.65 * Math.sqrt(1 - t * t);
    mark(u, arch, 0, i % 4 ? '=' : '+', 0.54, i % 4 ? bone : ice, i % 4 ? 1.1 : 1.63);
    mark(u, top, 0, i % 3 ? '#' : 'I', 0.46, stone, 1.08);
    // 水路の底。真下を通る時も、飾り紐の奥に奥行きが見える。
    if (i % 3 === 0) {
      for (const v of [-0.25, 0.25]) mark(u, arch + 0.08, v, '=', 0.43, stone, 1.32, Math.PI / 2);
      mark(u, top, 0.1, '#', 0.48, stone, 0.89, Math.PI / 2);
    }
    mark(u, top + 0.32, 0, i % 5 ? '~' : 'o', 0.39, ice, i % 5 ? 1.04 : 1.7);
    if (i % 4 === 0) {
      for (let y = arch + 0.42; y < top - 0.21; y += 0.36) mark(u, y, 0, 'I', 0.38, stone, 0.74);
    }
    if (Math.abs(i) % 6 === 3 && Math.abs(t) < 0.94) {
      for (const k of [-1, 1]) mark(u + k * 0.15, top - 0.41, 0, k === 1 ? ']' : '[', 0.32, amber, 1.67);
      mark(u, top - 0.52, 0, '.', 0.33, bone, 1.45);
    }
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 7; j++) {
      const t = (j + 0.5) / 7;
      mark(side * t * 0.74, top - 1.18 - t * 0.71, 0, side === 1 ? '\\' : '/', 0.21, ice, 1.24);
      mark(side * (1 - t) * 0.74, top - 1.89 - t * 0.71, 0, side === 1 ? '/' : '\\', 0.21, ice, 1.24);
    }
    mark(0, top - 1.86, side * 0.22, 'o', 0.48, ice, 1.7, Math.PI / 2);
  }
  mark(0, top - 1.87, 0, 'ᛜ', 0.92, ice, 2.05);
  mark(0, top - 2.73, 0, '*', 0.38, bone, 1.48);
  for (const s of [-1, 1]) {
    const start = Math.max(4.05, (s === 1 ? b : a).height - 0.9);
    for (const j of [-1, 1]) {
      for (let h = start; h < top + 1; h += 0.33) {
        mark(s * r + j * 0.46, h, 0, 'I', 0.44, stone, 1.05);
        mark(s * r, h, j * 0.46, 'I', 0.44, stone, 1.05, Math.PI * 0.5);
      }
      for (let h = start + 0.15; h < top - 0.15; h += 1.36) {
        mark(s * r + j * 0.16, h, 0, j === 1 ? ']' : '[', 0.32, amber, 1.54);
        mark(s * r + j * 0.16, h + 0.32, 0, j === 1 ? ']' : '[', 0.32, amber, 1.54);
        mark(s * r, h, j * 0.16, j === 1 ? ']' : '[', 0.32, amber, 1.5, Math.PI * 0.5);
      }
      for (let k = 0; k < 4; k++) {
        const q = (1 - k / 4) * 0.83;
        mark(s * r + j * q, top + 0.84 + k * 0.24, 0, j === 1 ? '\\' : '/', 0.36, bone, 0.87);
        mark(s * r, top + 0.84 + k * 0.24, j * q, j === 1 ? '\\' : '/', 0.36, bone, 0.87, Math.PI * 0.5);
      }
    }
    mark(s * r, top + 1.81, 0, '*', 0.33, bone, 1.62);
  }
}
