// カメラから見通せるマス。壁の向こうの物を描かない・送らないために使う（見た目だけ。遊びの視界は computeFOV）。
// カメラから奥へ1列ずつ、まだ見える傾きの範囲を壁の分だけ狭めながら進み、その範囲に入るマスとその隣を印す。
// 隣まで印すのは、体や備品のはみ出しと、次に数え直すまでにカメラが動く分。
// 天井より低い壁（高い広間に建つ家や宝物庫の壁）は、上から向こうが見えるので、さえぎらない。
import { must } from './array.ts';
import type { Level } from './generate.ts';
import { graphics, currentLocation } from './state.ts';
import { CELL, MAP_HEIGHT, MAP_WIDTH, CELL_COUNT, TILE_WALL, VAULT_WALL_H } from './world.ts';

/** 届く距離（マス。霧でほとんど見えなくなる所より先） */
const REACH = 28;
/** 数え直す、カメラの動いた距離（m）。隣のマスまで印すので、この間は見え始める物も描かれている */
const MOVE = 0.2;
/** 数え直すまでの、呼ばれた回数の上限（床が抜ける・壁が開くなど、動かなくても見える所が変わるため） */
const STALE = 15;

/**
 * 見通せるマス（1 なら見える）と、数え直した回数 n。all は、どこも見える扱い（カメラが岩の中や迷宮の外にある時と、間の壁を切り抜いて描く図鑑）
 */
export const sight = { cells: new Uint8Array(CELL_COUNT), all: true, n: 0 };
// 数えた時の階・カメラの位置・呼ばれた回数
let lvl: Level | null = null,
  atX = NaN,
  atZ = NaN,
  calls = 0,
  wallsOf: Level | null = null;
/** 視線をさえぎる壁のマス（階ごとに1回作る。床が抜けても、壁は変わらない） */
const walls = new Uint8Array(CELL_COUNT);
function makeWalls(level: Level): void {
  const low = (i: number): boolean => (level.ceil[i] ?? 0) > VAULT_WALL_H + 1;
  for (let i = 0; i < CELL_COUNT; i++) {
    const x = i % MAP_WIDTH;
    walls[i] =
      level.tile[i] === TILE_WALL &&
      !(level.vaultCell[i] && (low(i - MAP_WIDTH) || low(i + MAP_WIDTH) || (x > 0 && low(i - 1)) || (x < MAP_WIDTH - 1 && low(i + 1))))
        ? 1
        : 0;
  }
  wallsOf = level;
}
// 見える傾きの範囲（始まりと終わりを交互に）：今の列の分と、次の列の分。壁で細かく分かれても、1列に置ける壁の数より多くはならない
let cur = new Float64Array(MAP_WIDTH * 4),
  next = new Float64Array(MAP_WIDTH * 4);
/** 点 (x, z) から見通せるマスを out に印す。点が壁の中か迷宮の外なら偽（印さない） */
export function castSight(x: number, z: number, wall: Uint8Array, out: Uint8Array): boolean {
  const px = x / CELL,
    pz = z / CELL,
    cx = Math.floor(px),
    cz = Math.floor(pz);
  if (cx < 0 || cz < 0 || cx >= MAP_WIDTH || cz >= MAP_HEIGHT || wall[cz * MAP_WIDTH + cx]) return false;
  out.fill(0);
  // 4つの向き（東西南北へそれぞれ、傾き -1 から 1 まで）。奥へは列 k、横へはマス c（どちらも、向きに合わせて読み替える）
  for (let q = 0; q < 4; q++) {
    const alongX = q < 2,
      dir = q % 2 ? -1 : 1,
      side = alongX ? pz : px,
      sides = alongX ? MAP_HEIGHT : MAP_WIDTH,
      deeps = alongX ? MAP_WIDTH : MAP_HEIGHT,
      deep = alongX ? cx : cz,
      frac = alongX ? px - cx : pz - cz,
      // 目から、今の列の奥の端まで
      edge = dir > 0 ? 1 - frac : frac;
    cur[0] = -1;
    cur[1] = 1;
    let n = 1;
    for (let k = 0; k < REACH && n; k++) {
      const row = deep + dir * k;
      if (row < 0 || row >= deeps) break;
      const d0 = Math.max(1e-6, edge + k - 1),
        d1 = edge + k;
      let m = 0;
      for (let r = 0; r < n; r++) {
        let lo = cur[r * 2] ?? 0;
        const hi = cur[r * 2 + 1] ?? 0,
          c1 = Math.min(sides - 1, Math.floor(side + hi * (hi > 0 ? d1 : d0)));
        for (let c = Math.max(0, Math.floor(side + lo * (lo < 0 ? d1 : d0))); c <= c1; c++) {
          const i = alongX ? c * MAP_WIDTH + row : row * MAP_WIDTH + c;
          if (!wall[i]) {
            // 迷宮の縁の1マスはいつも壁なので、左右の折り返しは気にしなくてよい
            out[i] = out[i - 1] = out[i + 1] = 1;
            out[i - MAP_WIDTH] = out[i - MAP_WIDTH - 1] = out[i - MAP_WIDTH + 1] = 1;
            out[i + MAP_WIDTH] = out[i + MAP_WIDTH - 1] = out[i + MAP_WIDTH + 1] = 1;
            continue;
          }
          // 壁のマスが隠す傾き a から b まで
          const l = c - side,
            a = l > 0 ? l / d1 : l / d0,
            b = l + 1 > 0 ? (l + 1) / d0 : (l + 1) / d1;
          if (a > lo) {
            next[m * 2] = lo;
            next[m * 2 + 1] = Math.min(a, hi);
            m++;
          }
          if (b > lo) lo = b;
          if (lo >= hi) break;
        }
        if (lo < hi) {
          next[m * 2] = lo;
          next[m * 2 + 1] = hi;
          m++;
        }
      }
      [cur, next] = [next, cur];
      n = m;
    }
  }
  return true;
}
/** 今のカメラから見通せるマス sight を、カメラが動いていれば数え直す（描く前に呼ぶ） */
export function updateSight(): void {
  const level = currentLocation.level,
    p = graphics.camera.position;
  if (!level || (graphics.uniforms && must(graphics.uniforms.uCut).value > 0.5)) {
    if (!sight.all) sight.n++;
    sight.all = true;
    lvl = null;
    return;
  }
  if (level === lvl && Math.hypot(p.x - atX, p.z - atZ) < MOVE && ++calls < STALE) return;
  if (level !== wallsOf) makeWalls(level);
  lvl = level;
  atX = p.x;
  atZ = p.z;
  calls = 0;
  sight.all = !castSight(p.x, p.z, walls, sight.cells);
  sight.n++;
}
/** 点 (x, z) のまわり r（m）に、見通せるマスがあるか。数えた後に階が変わったか、カメラが 1 より動いた時は、いつも真（次に描く前に数え直すまで、隠さない） */
export function inSight(x: number, z: number, r = 0): boolean {
  const p = graphics.camera.position;
  if (sight.all || currentLocation.level !== lvl || !(Math.abs(p.x - atX) + Math.abs(p.z - atZ) < 1)) return true;
  const x0 = Math.max(0, Math.floor((x - r) / CELL)),
    x1 = Math.min(MAP_WIDTH - 1, Math.floor((x + r) / CELL)),
    z1 = Math.min(MAP_HEIGHT - 1, Math.floor((z + r) / CELL));
  for (let cz = Math.max(0, Math.floor((z - r) / CELL)); cz <= z1; cz++)
    for (let cx = x0; cx <= x1; cx++) if (sight.cells[cz * MAP_WIDTH + cx]) return true;
  return false;
}
