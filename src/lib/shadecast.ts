// 動かない物（壁・柱・像や家具）が灯りをさえぎる計算。灯りから見た向きごとに、壁までの距離と、その手前の備品までの距離と高さを調べておき（castWalls・castProps）、
// 文字のある点まで光が届く割合を、その表から読む（openTo）。文字ごとに線を引かないので、階を組み立てる間に全部の文字を調べられる。
// 階の灯りは buildWorld（組み立ての時に1回）、動く灯りは updateShades（毎フレーム、壁だけ）が使う。
// 見た目だけに使う。遊びの明るさは、マスごとの computeVis のまま。乱数は引かない。状態の入れ物には頼らない。
import { nth } from './array.ts';
import { CELL, MAP_HEIGHT, MAP_WIDTH, TILE_PILLAR, TILE_WALL } from './world.ts';

/** 向きの数（階の灯り） */
export const DIRS = 512;
const TAU = Math.PI * 2;
/** 柱の太さ（半径 m） */
const PILLAR = 0.55;

// 照明ごとに同じ向きへ飛ばすので、向きとマスを一つ越える距離は共有する。
function rays(n: number) {
  return Array.from({ length: n }, (_, k) => {
    const a = ((k + 0.5) / n) * TAU,
      dx = Math.cos(a),
      dz = Math.sin(a);
    return {
      dx,
      dz,
      sx: dx > 0 ? 1 : -1,
      sz: dz > 0 ? 1 : -1,
      gx: CELL / Math.max(Math.abs(dx), 1e-6),
      gz: CELL / Math.max(Math.abs(dz), 1e-6),
    };
  });
}
const fixed = rays(DIRS),
  moving = rays(MAP_WIDTH);

/**
 * 点 (x, z) から、dirs 個の向きそれぞれに、壁か柱に当たるまでの距離（far で頭打ち）を out の o 番目から書く。
 * 向き k は、x を cos、z を sin とした角 (k + 0.5) / dirs 周
 */
export function castWalls(
  x: number,
  z: number,
  far: number,
  tile: ArrayLike<number>,
  dirs: number,
  out: { [i: number]: number },
  o: number,
): void {
  const cx = Math.floor(x / CELL),
    cz = Math.floor(z / CELL),
    lines = dirs === DIRS ? fixed : dirs === MAP_WIDTH ? moving : rays(dirs);
  for (let k = 0; k < dirs; k++) {
    const { dx, dz, sx, sz, gx, gz } = nth(lines, k);
    let ix = cx,
      iz = cz,
      tx = ((dx > 0 ? (cx + 1) * CELL - x : x - cx * CELL) / CELL) * gx,
      tz = ((dz > 0 ? (cz + 1) * CELL - z : z - cz * CELL) / CELL) * gz,
      d = far;
    for (;;) {
      let t: number;
      if (tx < tz) {
        t = tx;
        tx += gx;
        ix += sx;
      } else {
        t = tz;
        tz += gz;
        iz += sz;
      }
      if (t >= far) break;
      const kind = ix < 0 || iz < 0 || ix >= MAP_WIDTH || iz >= MAP_HEIGHT ? TILE_WALL : tile[iz * MAP_WIDTH + ix];
      if (kind === TILE_WALL) {
        d = t;
        break;
      }
      if (kind === TILE_PILLAR) {
        // 柱：マスの真ん中の円
        const px = (ix + 0.5) * CELL - x,
          pz = (iz + 0.5) * CELL - z,
          along = px * dx + pz * dz,
          off = px * dz - pz * dx;
        if (Math.abs(off) < PILLAR) {
          d = Math.min(far, along - Math.sqrt(PILLAR * PILLAR - off * off));
          break;
        }
      }
    }
    out[o + k] = d;
  }
}

/** 備品の高さの目の細かさ（1マスを分ける数） */
const FINE_CELL = 5,
  GW = MAP_WIDTH * FINE_CELL,
  STEP = CELL / FINE_CELL;
/** 備品の高さの表：床から立つ備品の文字のある所の、一番高い所（m。無ければ 0） */
export class Props {
  readonly top = new Float32Array(GW * MAP_HEIGHT * FINE_CELL);
  private readonly low = new Float32Array(GW * MAP_HEIGHT * FINE_CELL).fill(99);
  private static at(x: number, z: number): number {
    const i = Math.floor(x / STEP),
      j = Math.floor(z / STEP);
    return i < 0 || j < 0 || i >= GW || j >= MAP_HEIGHT * FINE_CELL ? -1 : j * GW + i;
  }
  /** 備品の文字を1つ足す */
  add(x: number, y: number, z: number): void {
    const g = Props.at(x, z);
    if (g < 0) return;
    this.top[g] = Math.max(nth(this.top, g), y);
    this.low[g] = Math.min(nth(this.low, g), y);
  }
  /** その点の備品の高さ（低い物・天井から下がる物は 0） */
  height(x: number, z: number): number {
    const g = Props.at(x, z);
    return g < 0 || nth(this.low, g) > 0.9 || nth(this.top, g) < 0.4 ? 0 : nth(this.top, g) + 0.1;
  }
}

/** 灯り1つの表：向きごとの、壁までの距離・一番手前の備品までの距離・その高さ。clear は、前後 AROUND 個の向きのどれも素通しの距離、dark は、どれも壁の向こうになる距離 */
export interface CastMap {
  wall: Float32Array;
  prop: Float32Array;
  top: Float32Array;
  clear: Float32Array;
  dark: Float32Array;
}
/** clear と dark がまとめて見る向きの数（片側）と、それで足りる、灯りからの距離（openTo がずらす幅は、灯りに近いほど広い） */
const AROUND = 15,
  AROUND_FROM = 2;
/** 灯りのすぐそばの備品（灯りの台など）は、さえぎる物に数えない距離 */
const HOLDER = 0.9;
export function castMap(L: { x: number; z: number; rad: number }, tile: ArrayLike<number>, props: Props): CastMap {
  const m = {
    wall: new Float32Array(DIRS),
    prop: new Float32Array(DIRS).fill(1e9),
    top: new Float32Array(DIRS),
    clear: new Float32Array(DIRS),
    dark: new Float32Array(DIRS),
  };
  castWalls(L.x, L.z, L.rad + 1, tile, DIRS, m.wall, 0);
  for (let k = 0; k < DIRS; k++) {
    const { dx, dz } = nth(fixed, k),
      end = nth(m.wall, k);
    for (let d = HOLDER; d < end; d += STEP * 0.6) {
      const h = props.height(L.x + dx * d, L.z + dz * d);
      if (h > 0) {
        m.prop[k] = d;
        m.top[k] = h;
        break;
      }
    }
  }
  for (let k = 0; k < DIRS; k++) {
    let near = 1e9,
      far = 0;
    for (let q = k + DIRS - AROUND; q <= k + DIRS + AROUND; q++) {
      const i = q % DIRS,
        wall = m.wall[i] ?? 0;
      near = Math.min(near, wall, m.prop[i] ?? 0);
      far = Math.max(far, wall);
    }
    m.clear[k] = near;
    m.dark[k] = far + 0.13;
  }
  return m;
}

/**
 * 灯り L から点 (x, y, z) まで、光が届く割合（0 から 1。影の縁は、灯りの大きさの分だけぼける）。
 * own は、点が備品の文字の時に、自分の備品に隠されたとみなさないための余裕（m）
 */
export function openTo(m: CastMap, L: { x: number; y: number; z: number }, x: number, y: number, z: number, own: number): number {
  const dx = x - L.x,
    dz = z - L.z,
    d = Math.hypot(dx, dz);
  if (d < 0.3) return 1;
  const at = ((Math.atan2(dz, dx) / TAU + 1) % 1) * DIRS;
  // ほとんどの文字は、まわりの向きが全部素通しか、全部壁の向こうなので、表を1回読めば決まる
  if (d > AROUND_FROM) {
    const k = Math.floor(at) % DIRS;
    if (d <= (m.clear[k] ?? 0)) return 1;
    if (d > (m.dark[k] ?? 0)) return 0;
  }
  // 隣の向きへずらす幅：灯りの大きさ（半径 0.25m ほど）を、点から見た時の広がり
  const w = Math.max(1, ((0.13 / d + 0.012) * DIRS) / TAU);
  let open = 0;
  for (let q = -2; q <= 2; q++) {
    const k = (Math.floor(at + q * w) + DIRS) % DIRS;
    if (d > (m.wall[k] ?? 0) + 0.12) continue;
    const p = m.prop[k] ?? 0;
    if (p < d - own && L.y + ((y - L.y) * p) / d < (m.top[k] ?? 0)) continue;
    open++;
  }
  return open / 5;
}
