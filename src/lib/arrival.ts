import { nth } from './array.ts';
import type { Level } from './generate.ts';
import { criticalFloor, steps, distances, unsafeFloor, type WalkingFloor } from './routes.ts';
import { CELL, LQ_BOG, MAP_WIDTH as W, PLAYER_RADIUS, TILE_FLOOR, blocksWalk } from './world.ts';

export const STAIR_RADIUS = 0.95;

interface Entrance extends WalkingFloor {
  start: number;
  upstairs: number;
  startYaw: number;
  gate?: { cell: number } | null;
}

// 抜けの長い斜めの視線でも、角に肩が当たると前進できない。半径に刻みの半分を足して両側を測る。
// 戸は近づけば開く。閉じた格子や立像、深い水、溶岩は入口の正面からなるべく外す。
export function clearAhead(g: WalkingFloor, start: number, yaw: number, limit: number, avoid?: ReadonlySet<number>, gate?: number): number {
  const dx = -Math.sin(yaw) / CELL,
    dz = -Math.cos(yaw) / CELL,
    step = 0.25,
    r = (PLAYER_RADIUS + step / 2) / CELL;
  let prevX = -1,
    prevZ = -1,
    prevRight = -1,
    prevFar = -1;
  for (let t = step; t <= limit; t += step) {
    const x = 0.5 + t * dx,
      z = 0.5 + t * dz,
      left = Math.floor(x - r),
      right = Math.floor(x + r),
      near = Math.floor(z - r),
      far = Math.floor(z + r);
    if (left === prevX && right === prevRight && near === prevZ && far === prevFar) continue;
    prevX = left;
    prevRight = right;
    prevZ = near;
    prevFar = far;
    for (let a = left; a <= right; a++)
      for (let b = near; b <= far; b++) {
        const i = start + a + b * W;
        if (i === gate || g.tile[i] !== TILE_FLOOR || g.solid.has(i) || avoid?.has(i) || (!g.bridge[i] && blocksWalk(nth(g.liquid, i))))
          return t - step;
      }
  }
  return limit;
}

/** 上り階段は背後か真横に置くのを優先する。本道で既に遠くへ歩き出せるなら、戸や通路の向きを保つ。 */
export function entranceBearing(l: Entrance): number {
  const at = l.start,
    up = l.upstairs,
    ux = up < 0 ? 0 : (up % W) - (at % W),
    uz = up < 0 ? 0 : Math.floor(up / W) - Math.floor(at / W);
  let yaw = l.startYaw,
    best = -Infinity;
  // 16方位は元の角度をそのまま使う。sin・cos から atan2 で復元すると、実行環境で末尾が変わる。
  const bearing = (k: number) => ((k > 8 ? k - 16 : k) * Math.PI) / 8;
  for (let k = -1; k < 16; k++) {
    const angle = k === -1 ? l.startYaw : bearing(k),
      side = -ux * Math.sin(angle) - uz * Math.cos(angle);
    if (side > 1e-5) continue;
    const d = clearAhead(l, at, angle, 22, undefined, l.gate?.cell);
    if (up < 0 && k === -1 && d >= 8) return yaw;
    const score = d + 4 * Math.min(d, 7) + (k === -1 ? 2 : k % 4 === 0 ? 0.5 : 0) - (up >= 0 && side > -1e-5 ? 8 : 0);
    if (score > best) {
      yaw = angle;
      best = score;
    }
  }
  // 突き当たりの斜め前に上り階段がある場合、階段の脇を抜ける方向も調べる。
  if (up >= 0 && clearAhead(l, at, yaw, 4, undefined, l.gate?.cell) < 4) {
    const avoid = new Set([up]);
    for (let k = 0; k < 16; k++) {
      const angle = bearing(k);
      const d = clearAhead(l, at, angle, 22, avoid, l.gate?.cell);
      const score = d + 4 * Math.min(d, 7);
      if (score > best) {
        yaw = angle;
        best = score;
      }
    }
  }
  return yaw;
}

/** 一本道の途中に階段を置くと、踏んだ時点で先の床に行けなくなる。分断する時だけ、通路に沿って近くの脇に寄せる。 */
export function sideStair(start: number, at: number, walk: (i: number) => boolean, free: (i: number) => boolean): number {
  const cut = criticalFloor(start, walk);
  if (!cut[at]) return at;
  const q = new Set([at]);
  for (const c of q) {
    if (!cut[c] && free(c)) return c;
    for (const step of steps) if (walk(c + step)) q.add(c + step);
  }
  return at;
}

// 端から始まる狭い部屋で、唯一の通路を上り階段で埋めない。短い通路の先の曲がり角は許す。
export function returnStair(g: WalkingFloor, start: number, candidates: readonly number[]): number | undefined {
  let best = candidates[0],
    far = -1;
  for (const upstairs of candidates) {
    const yaw = entranceBearing({ ...g, start, upstairs, startYaw: 0 });
    const d = clearAhead(g, start, yaw, 6);
    if (d >= 6) return upstairs;
    if (d > far) {
      best = upstairs;
      far = d;
    }
  }
  return best;
}

/** 入口が狭く、上り階段の脇だけを通れる場合、マスの角を階段そのものと数えず、
 * 階段を踏む半径に肩幅を足した余裕を取る。灯籠の抽選に使う地形の向きは変えない。 */
export function firstBearing(l: Level): number {
  const { start, upstairs, startYaw } = l;
  if (upstairs < 0) return startYaw;
  let best = clearAhead(l, start, startYaw, 4, undefined, l.gate?.cell);
  if (best >= 4) return startYaw;
  const avoid = unsafeFloor(l);
  avoid.add(l.stairs);
  for (const trap of l.traps) avoid.add(trap.i);
  const ux = ((upstairs % W) - (start % W)) * CELL,
    uz = (Math.floor(upstairs / W) - Math.floor(start / W)) * CELL;
  let yaw = startYaw;
  for (let k = -31; k <= 32; k++) {
    const a = (k * Math.PI) / 32,
      dx = -Math.sin(a),
      dz = -Math.cos(a);
    if (ux * dx + uz * dz > 0 && Math.abs(ux * dz - uz * dx) < STAIR_RADIUS + PLAYER_RADIUS) continue;
    const d = clearAhead(l, start, a, 12, avoid, l.gate?.cell);
    if (d > best || (d === best && Math.cos(a - startYaw) > Math.cos(yaw - startYaw))) {
      best = d;
      yaw = a;
    }
  }
  return yaw;
}

// 旧版の探索を再開したときはもとの側を向き、欄干や建物の向きも保つ。
export function previousBearing(l: Entrance): number {
  if (l.upstairs < 0) return l.startYaw;
  const at = l.start,
    up = l.upstairs;
  const ux = (up % W) - (at % W),
    uz = ((up / W) | 0) - ((at / W) | 0);
  let best = Math.atan2(ux, uz),
    far = 0;
  for (const [dx, dz] of [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ] as const) {
    // 階段のある側（真横まで）は選ばない
    if (dx * ux + dz * uz >= 0) continue;
    let n = 0;
    while (n < 14 && l.tile[at + (n + 1) * (dz * W + dx)] === TILE_FLOOR) n++;
    const d = n * Math.hypot(dx, dz);
    if (d > far) {
      far = d;
      best = Math.atan2(-dx, -dz);
    }
  }
  return best;
}

/** 帰路の足場。まず門に隣接するマスと、その隣を調べる。周りを塞がれている時だけもう1歩先を調べる。
 * 最初の配置は同じでも、その探索で倒した敵の位置はもう空いている。 */
export function returnPoint(l: Level, at: number, creatures: readonly { cx: number; cz: number }[]): { cell: number; yaw: number } {
  const blocked = unsafeFloor(l);
  for (const c of [l.stairs, l.bstairs?.cell, l.portal?.cell, l.upstairs, l.gate?.cell]) if (c !== undefined && c >= 0) blocked.add(c);
  const reachable = distances(l, l.start, blocked);
  const tele = new Set(l.teles.flatMap((t) => [t.a, t.b]));
  const avoid = new Set([...blocked, ...l.traps.map((t) => t.i), ...tele]);
  const occupied = new Set(creatures.map((m) => m.cx + m.cz * W));
  const used = new Set(l.items.map((it) => it.i));
  let best = -Infinity,
    room = 0,
    cell = at,
    yaw = l.startYaw;
  const visited = new Set([at]);
  let front = [at];
  // 門から歩いて行ける側にだけ出る。塞がった斜めの角や、格子を越えない。
  for (let distance = 1; distance <= 3; distance++) {
    const next: number[] = [];
    for (const i of front)
      for (const offset of steps) {
        const j = i + offset;
        if (visited.has(j) || nth(reachable, j) < 0 || tele.has(j)) continue;
        visited.add(j);
        next.push(j);
        // 罠や沼しか隣にない時には、その一歩先の足場も候補にする。
        if (occupied.has(j) || l.thin[j] || avoid.has(j) || used.has(j) || l.liquid[j] === LQ_BOG) continue;
        const dx = (j % W) - (at % W),
          dz = Math.floor(j / W) - Math.floor(at / W);
        const cost =
          (distance - 1) * 12 + (l.liquid[j] ? 50 : 0) + (l.fixCell.has(j) ? 6 : 0) + (steps.some((o) => occupied.has(j + o)) ? 18 : 0);
        for (let k = 0; k < 16; k++) {
          const angle = ((k > 8 ? k - 16 : k) * Math.PI) / 8;
          const side = -dx * Math.sin(angle) - dz * Math.cos(angle);
          // 折れ曲がった行き止まりでは、元の階段を踏まずに脇を通れる方向も調べる。
          const turn = side < -1e-6;
          const d = clearAhead(l, j, angle, 12, avoid);
          if (turn && d < 4) continue;
          const score = Math.round(
            (3 * Math.min(d, 6) + d + (2 * side) / Math.hypot(dx, dz) + (k % 4 === 0 ? 1 : 0) - (turn ? 11 : 0) - cost) * 1e5,
          );
          if (score > best) {
            cell = j;
            room = d;
            yaw = angle;
            best = score;
          }
        }
      }
    if (distance === 2 && cell !== at) break;
    front = next;
  }
  if (cell === at || (room < 2 && !occupied.has(at))) {
    // 逃げ場がない時は門の上で向きだけを決める。いったん離れるまで同じ門には入れない。
    avoid.delete(at);
    for (let k = 0; k < 16; k++) {
      const angle = (k * Math.PI) / 8;
      const d = clearAhead(l, at, angle, 12, avoid);
      if (d > room) {
        cell = at;
        yaw = angle;
        room = d;
      }
    }
  }
  return { cell, yaw };
}
