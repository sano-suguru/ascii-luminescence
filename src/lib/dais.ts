import { nth } from './array.ts';
import { clearAhead } from './arrival.ts';
import { keyedRand } from './random.ts';
import { distances, type WalkingFloor } from './routes.ts';
import { MAP_WIDTH as W, TILE_FLOOR, TILE_CHASM, SF_OBSIDIAN } from './world.ts';

interface Floor extends WalkingFloor {
  bridgeDir: Uint8Array;
  surface: Uint8Array;
  roomOf: Int16Array;
  dfield: Int16Array;
  ceil: Float32Array;
  vaultCell: Uint8Array;
  width: number;
  height: number;
}

export interface Dais {
  center: number;
  yaw: number;
  form: 'star' | 'wheel' | 'cross';
  /** 出発点から冠へ。追いかけて来た王の居場所は示さない。 */
  path: number[];
  built: number[];
}

/** 探索済みの床同士だけを、橋に沿ってつなぐ。冠は王座の場所を示す。戦う相手の座標は使わない。 */
export function knownAisle(dais: Dais, explored: Uint8Array) {
  const arrows: [number, number][] = [];
  for (let k = 1; k < dais.path.length; k++) {
    const prev = nth(dais.path, k - 1),
      next = nth(dais.path, k);
    if (explored[prev] && explored[next]) arrows.push([prev, next]);
  }
  return { arrows, crown: explored[dais.center] ? dais.center : -1 };
}

// 王冠が目に入る向きから探す。視線だけが通って足元のない斜めの角は、体の幅で落とす。
function approachYaw(g: Floor, path: number[], avoid: ReadonlySet<number>) {
  const start = nth(path, 0);
  // ブラウザと Node の atan2 の丸め差を、方向を比べる前に取り除く。
  const toward = (i: number) => Math.round(Math.atan2((start % W) - (i % W), Math.floor(start / W) - Math.floor(i / W)) * 1e10) / 1e10;
  const target = toward(nth(path, path.length - 1)),
    first = toward(nth(path, Math.min(path.length - 1, 6)));
  let best = Infinity,
    yaw = target;
  for (let a = -180; a < 180; a += 3) {
    const y = target + (a * Math.PI) / 180,
      length = clearAhead(g, start, y, 10, avoid),
      delta = Math.abs(((((y - first) * 180) / Math.PI + 540) % 360) - 180);
    const cost = Math.abs(a) + 0.28 * delta + 4 * (10 - length) + 25 * Math.max(0, 6 - length) + 40 * Math.max(0, 4 - length);
    if (cost < best) {
      best = cost;
      yaw = y;
    }
  }
  return yaw;
}

const offsets = [1, W, -1, -W];
// 足元と退路を先に決め、最後に天井を上げる。高い天井だけで選ぶと、出発点や一本橋で王が目を覚ます。
export function raiseDais(g: Floor, start: number, seed: number, avoid: ReadonlySet<number>, decor: ReadonlySet<number>): Dais | undefined {
  const { tile, bridge, liquid, vaultCell, surface } = g;
  const dist = distances(g, start, avoid);
  const dry = (i: number) => tile[i] === TILE_FLOOR && !liquid[i] && !avoid.has(i) && !vaultCell[i];
  const can = (i: number) => dry(i) || (tile[i] === TILE_CHASM && !avoid.has(i) && !vaultCell[i]);
  const rng = keyedRand('dais', seed);
  const form = nth(['wheel', 'cross', 'star'] as const, Math.floor(rng() * 3));
  let center = -1,
    best = -Infinity;
  for (let z = 5; z < g.height - 5; z++)
    seat: for (let x = 5; x < g.width - 5; x++) {
      const c = z * W + x,
        d = nth(dist, c);
      if (d < 9 || !dry(c) || decor.has(c)) continue;
      const dx = x - (start % W),
        dz = z - Math.floor(start / W),
        span = Math.hypot(dx, dz);
      if (span < 7) continue;
      let score = -Math.abs(d - 16) * 1.32 - (d - span) * 0.51 - (bridge[c] ? 9 : 0);
      // 5×5 に足場を張れない候補は、その場で次へ。採点の順番と乱数の消費は保つ。
      for (let a = -3; a <= 3; a++)
        for (let b = -3; b <= 3; b++) {
          const i = c + a + b * W;
          if (!can(i)) {
            if (Math.abs(a) <= 2 && Math.abs(b) <= 2) continue seat;
          } else if (dry(i) && !bridge[i]) score += 0.63;
          if (decor.has(i)) score -= 0.46;
        }
      for (let k = 1; k < span; k++) {
        const i = start + Math.round((dx * k) / span) + Math.round((dz * k) / span) * W;
        if (tile[i] !== TILE_FLOOR && tile[i] !== TILE_CHASM) {
          score -= 12;
          break;
        }
      }
      score += rng() * 3;
      if (score > best) {
        center = c;
        best = score;
      }
    }
  if (center < 0) return;
  const built: number[] = [],
    area = new Set([center]);
  // 縁から外へ伸ばす。柱と穴の向こうに一枚だけ足場を残さない。
  for (const c of area)
    for (const step of offsets) {
      const i = c + step,
        u = Math.abs((i % W) - (center % W)),
        v = Math.abs(Math.floor(i / W) - Math.floor(center / W));
      if (Math.max(u, v) > 4 || area.has(i) || !can(i)) continue;
      const tip =
        form === 'wheel' ? u * u + v * v <= 12 : form === 'cross' ? Math.min(u, v) <= 1 : Math.max(u, v) === 3 && Math.min(u, v) >= 2;
      if (Math.max(u, v) <= 2 || tip) area.add(i);
    }
  const pave = (i: number, min: number) => {
    if (tile[i] === TILE_CHASM) {
      tile[i] = TILE_FLOOR;
      g.roomOf[i] = -1;
      g.dfield[i] = 1;
      built.push(i);
    }
    bridge[i] = 0;
    g.bridgeDir[i] = 0;
    surface[i] = SF_OBSIDIAN;
    g.ceil[i] = Math.max(min, nth(g.ceil, i));
  };
  for (const i of area) pave(i, 12);
  const after = distances(g, start, avoid);
  const path = [center];
  for (let c = center; c !== start;) {
    const step = offsets.find((v) => after[c + v] === nth(after, c) - 1);
    if (step === undefined) break;
    c += step;
    path.push(c);
  }
  path.reverse();
  // 長い一本橋と直角の曲がり角に、横に転がれる踊り場を置く。
  const landing = (i: number) => {
    pave(i, 9);
    for (const step of offsets) {
      const c = i + step;
      if (can(c) && (tile[c] === TILE_CHASM || bridge[c])) pave(c, 9);
    }
  };
  let run = 0;
  for (let j = 1; j < path.length - 1; j++) {
    const i = nth(path, j);
    const straight = i - nth(path, j - 1) === nth(path, j + 1) - i;
    // 最初の角は、階を下りた直後に冠の方を向いたまま踏み出せる幅にする。
    if (j <= 3 && !straight) {
      landing(i);
      run = 0;
      continue;
    }
    if (!bridge[i]) {
      run = 0;
      continue;
    }
    if (++run < 5 && straight) continue;
    run = 0;
    landing(i);
  }
  // 同じ距離の裏道も、七歩以上細い時だけ広げる。王座から一層ずつ逆に辿る。
  const across = distances(g, start, avoid);
  let front = new Map([[center, 0]]);
  for (let d = nth(across, center); d > 1; d--) {
    const next = new Map<number, number>();
    for (const [i, n] of front) {
      for (const step of offsets) {
        const c = i + step;
        if (across[c] !== d - 1) continue;
        if (bridge[c] && n === 6) landing(c);
        next.set(c, bridge[c] ? Math.max(n + 1, next.get(c) ?? 0) : 0);
      }
    }
    front = next;
  }
  return { center, form, path, built, yaw: approachYaw(g, path, avoid) };
}

// 印の通りに進んだ足元や、王の近くで回避する場所が突然網や水に覆われないようにする。
// 罠の抽選は通常の手順を保ち、ほかの品や光源を置き終えてから除く。
export function clearDais(dais: Dais, traps: { i: number; order?: number[] }[]): void {
  const floor = new Set(dais.path);
  for (let x = -2; x <= 2; x++) {
    for (let z = -2; z <= 2; z++) floor.add(dais.center + x + W * z);
  }
  for (let j = traps.length - 1; j >= 0; j--) {
    const t = nth(traps, j);
    if (floor.has(t.i) || t.order?.some((c) => floor.has(c))) traps.splice(j, 1);
  }
}
