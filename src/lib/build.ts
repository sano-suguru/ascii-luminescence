import { lookup, must, nth } from './array.ts';
import { buildScenery } from './scenery.ts';
import { setShafts } from './shafts.ts';
import { backWall, carving, panelAt, striae } from './relief.ts';
import { dressStone, frameDoors, type Inscribe } from './architecture.ts';
import { type FormType, buildForm } from './bodies/build.ts';
import type { Color } from './color.ts';
import type { Engraving, Theme } from './generate.ts';
import { glyphIndex, RUNESET, WALL_GLYPHS } from './glyphs.ts';
import { litAt, topLights } from './light.ts';
import { levelSeed } from './levels.ts';
import { Props, castMap, openTo } from './shadecast.ts';
import { flowW, sstep } from './math.ts';
import { setNoiseSeed, vnoise } from './noise.ts';
import { randomRange, randomInt, keyedRand, pick, rand, randAt, withRandAt, withVisualRand } from './random.ts';
import { GLYPHS_PER_SECTION, noBounds } from './render.ts';
import { clamp } from './rng.ts';
import { FINE_SIZE, PACK } from './shaders.ts';
import { currentLevel, graphics, currentLocation, hudInfo, staticLightPositions } from './state.ts';
import { THREE, fogCol } from './three.ts';
import { ARTS, VAULTS } from './vaults.ts';
import {
  CEILING_HEIGHT,
  CELL,
  CHUNK,
  CHASM_DEPTH,
  CHUNK_COLUMNS,
  CHUNK_ROWS,
  CARDINAL_DIRECTIONS,
  FOGS,
  LQ_BOG,
  LQ_DEEP,
  LQ_LAVA,
  LQ_WATER,
  MAP_HEIGHT,
  MAP_WIDTH,
  CELL_COUNT,
  SF_BRIM,
  SF_DEAD,
  SF_FOLIAGE,
  SF_FUNGFOR,
  SF_GRASS,
  SF_HAY,
  SF_ICE,
  SF_LUMEN,
  SF_MUD,
  SF_OBSIDIAN,
  SF_RUBBLE,
  TILE_CHASM,
  TILE_FLOOR,
  TILE_PILLAR,
  TILE_WALL,
  TILE_CRYSTAL,
  VAULT_WALL_H,
  VEIN_COL,
} from './world.ts';

/** 階の霧の色と濃さ（層の霧の色、無ければ溶岩の海・深淵の色か、深さごとの色。階の暗さを掛ける） */
export function setFog(): void {
  const k = currentLevel().prof.fogDark,
    f = (
      currentLevel().stratum.fog
        ? must(currentLevel().stratum.fog)
        : currentLevel().stratum.k === 'magma'
          ? [0.016, 0.004, 0.003]
          : currentLevel().stratum.k === 'abyss'
            ? [0.007, 0.003, 0.014]
            : nth(FOGS, (currentLocation.depth - 1) % FOGS.length)
    ).map((v) => v * k);
  fogCol.set(nth(f, 0), nth(f, 1), nth(f, 2));
  must(graphics.renderer).setClearColor(new THREE.Color(nth(f, 0), nth(f, 1), nth(f, 2)), 1);
  graphics.fogBase = 0.05 + Math.min(currentLocation.depth - 1, 6) * 0.002;
  must(graphics.uniforms).uFogDen.value = graphics.fogBase;
}
/** 水面の絵を書き直す（水のマスごとに、深さ・流れ・湖か・藻と、上から届く2つの灯りの番号と重み） */
export function updateWater(): void {
  const W2 = must(must(graphics.waterTexture).image.data),
    L2 = must(must(graphics.waterLightTexture).image.data);
  for (let i = 0; i < CELL_COUNT; i++) writeWater(i, W2, L2);
  // 階の灯りの位置（水面に映る灯りの筋）。灯りの番号は、水面の絵のマスごとの近い灯りの番号と同じ
  staticLightPositions.fill(0);
  currentLevel().lights.forEach((L, i) => {
    if (i * 4 + 3 >= staticLightPositions.length) return;
    staticLightPositions[i * 4] = L.x;
    staticLightPositions[i * 4 + 1] = L.y;
    staticLightPositions[i * 4 + 2] = L.z;
    staticLightPositions[i * 4 + 3] = L.rad;
  });
  must(graphics.waterTexture).needsUpdate = true;
  must(graphics.waterLightTexture).needsUpdate = true;
}
/** 水面の絵のマス i だけを書き直す（水が凍った・解けた・薄い氷が割れた時。水面の絵がまだ無い時（単体テスト）は何もしない） */
export function updateWaterCell(i: number): void {
  if (!graphics.waterTexture || !graphics.waterLightTexture) return;
  writeWater(i, must(graphics.waterTexture.image.data), must(graphics.waterLightTexture.image.data));
  graphics.waterTexture.needsUpdate = true;
  graphics.waterLightTexture.needsUpdate = true;
}
const oI = new Float32Array(3),
  oW = new Float32Array(3);
/** 水面の絵の欄に、マス i を書く（水でなければ 0） */
function writeWater(i: number, W2: { [n: number]: number }, L2: { [n: number]: number }): void {
  const lq = currentLevel().liquid[i],
    o = i * 4;
  W2[o] = W2[o + 1] = W2[o + 2] = W2[o + 3] = 0;
  L2[o] = L2[o + 1] = L2[o + 2] = L2[o + 3] = 0;
  if (lq !== LQ_WATER && lq !== LQ_DEEP) return;
  const r = nth(currentLevel().roomOf, i) >= 0 ? nth(currentLevel().rooms, nth(currentLevel().roomOf, i)) : null,
    lake = (r && r.theme && r.theme.k === 'lake') || currentLevel().stratum.k === 'cavern';
  W2[o] = lq === LQ_DEEP ? 1 : 0.5;
  W2[o + 1] = currentLevel().flow[i] ? flowW(nth(currentLevel().flow, i)) : 0;
  W2[o + 2] = lake ? 1 : 0;
  W2[o + 3] = currentLevel().algae && currentLevel().algae[i] ? 1 : 0;
  topLights(currentLevel().lights, ((i % MAP_WIDTH) + 0.5) * CELL, 0.1, (((i / MAP_WIDTH) | 0) + 0.5) * CELL, 0, 1, 0, i, oI, oW, 0);
  L2[o] = nth(oI, 0) >= 0 ? nth(oI, 0) + 1 : 0;
  L2[o + 1] = nth(oW, 0);
  L2[o + 2] = nth(oI, 1) >= 0 ? nth(oI, 1) + 1 : 0;
  L2[o + 3] = nth(oW, 1);
}
// 像の数や造形で後の粒子が変わらないよう、buildForm が消費する乱数を像ごとに分ける。
const statueForm = (kind: string, cell: number) =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- 石像の形を選ぶだけの種類（大きさと色の欄は、人型の形を作る時に読まない。元の渡し方のまま）
  withVisualRand(keyedRand('statue ' + kind, levelSeed(), cell), () => buildForm({ ch: '&', form: 'humanoid' } as FormType));

// 区切りの文字は、文字1つを四角1枚（頂点4つ。角の位置はシェーダーが頂点の番号から決める）にして、文字ごとの値を4つの頂点に写す。
// インスタンス（文字1つを1つのインスタンスにする描き方）にはしない。頂点が4つしかないインスタンスを何万も描くと、
// CPU で描く SwiftShader（テストと CI）では文字1つごとに決まった手間がかかり、6倍ほど遅いため
/** 文字ごとの値の型：位置は小数、ほかは小さな整数に縮める（頂点1つが 48 バイト。値の幅は PACK） */
type Packed = Float32Array | Int16Array | Uint16Array | Uint8Array;
/** dst の a 番目の文字の、1つ目の頂点に書いた size 個の値を、残りの3つの頂点にも写す */
function toQuad(dst: Uint32Array | Uint16Array, a: number, size: number): void {
  const o = a * 4 * size;
  for (let i = 0; i < size; i++) {
    const v = dst[o + i] ?? 0;
    dst[o + size + i] = v;
    dst[o + 2 * size + i] = v;
    dst[o + 3 * size + i] = v;
  }
}
/** 0 から max の値 v を、16ビットの整数に縮める（シェーダーの側で max を掛けて戻す） */
const u16 = (v: number, max: number): number => Math.max(0, Math.min(65535, Math.round((v / max) * 65535)));
/**
 * cnt 個の文字の四角を三角形にする、頂点の番号。16ビットの 65535 は、WebGL2 では線を切る印として読まれ、頂点の番号にならないので、
 * 一番大きい番号（頂点の数 - 1）が 65535 以上なら32ビットにする
 */
export function quadIndex(cnt: number): Uint16Array | Uint32Array {
  const idx = cnt * 4 > 65535 ? new Uint32Array(cnt * 6) : new Uint16Array(cnt * 6);
  for (let a = 0, i = 0, b = 0; a < cnt; a++, b += 4) {
    idx[i++] = b;
    idx[i++] = b + 2;
    idx[i++] = b + 1;
    idx[i++] = b + 2;
    idx[i++] = b + 3;
    idx[i++] = b + 1;
  }
  return idx;
}
/** 1つの階に置ける文字の数の上限 */
const GLYPH_CAP = 360000;
/** 遠くで省く文字の段：いつも描く・奥の層（壁の奥に重ねた文字）・細かい文字（床に足した文字）。この順に並べ、遠い区切りでは後ろを描かない */
const KEEP = 0,
  BACK = 1,
  FINE = 2,
  RANKS = 3,
  /** KEEP と同じ段で、細かい文字に囲まれている文字（近くでは縮み、細かい文字が消える所から先では元の大きさに戻る） */
  SWELL = 3;
/** 床の3×3文字の上下左右だけを補う。斜めに余白を開け、敵の足もとや進路の縁が途切れないようにする。 */
const FINER = Array.from({ length: 36 }, (_, k) => [k % 6, Math.floor(k / 6)] as const)
  .filter(([a, b]) => !(a % 2 && b % 2))
  .map(([a, b]) => ({ u: Math.max(0.02, a / 6), v: Math.max(0.02, b / 6), diagonal: a % 2 === b % 2 }));
/** 文字を置く間の、文字ごとの値（位置・向きの cos と sin・大きさ・文字・色・光り・灯り・面の向き（無ければ NaN）・区切り・照らすマス・遠くで省く段）。cap は入る文字の数 */
interface GlyphWork {
  cap: number;
  PO: Float32Array;
  RO: Float32Array;
  SZ: Float32Array;
  GL: Float32Array;
  CO: Float32Array;
  EM: Float32Array;
  LI: Float32Array;
  LW: Float32Array;
  NN: Float32Array;
  CK: Int16Array;
  RF: Int16Array;
  RK: Uint8Array;
}
const makeWork = (cap: number): GlyphWork => ({
  cap,
  PO: new Float32Array(cap * 3),
  RO: new Float32Array(cap * 4),
  SZ: new Float32Array(cap),
  GL: new Float32Array(cap),
  CO: new Float32Array(cap * 3),
  EM: new Float32Array(cap * 4),
  LI: new Float32Array(cap * 3),
  LW: new Float32Array(cap * 3),
  NN: new Float32Array(cap * 3),
  CK: new Int16Array(cap),
  RF: new Int16Array(cap),
  RK: new Uint8Array(cap),
});
/** 入りきらなくなった時に、倍の大きさ（上限 GLYPH_CAP）にして、書いた n 個を写す */
function growWork(w: GlyphWork, n: number): GlyphWork {
  const g = makeWork(Math.min(GLYPH_CAP, w.cap * 2));
  g.PO.set(w.PO.subarray(0, n * 3));
  g.RO.set(w.RO.subarray(0, n * 4));
  g.SZ.set(w.SZ.subarray(0, n));
  g.GL.set(w.GL.subarray(0, n));
  g.CO.set(w.CO.subarray(0, n * 3));
  g.EM.set(w.EM.subarray(0, n * 4));
  g.LI.set(w.LI.subarray(0, n * 3));
  g.LW.set(w.LW.subarray(0, n * 3));
  g.NN.set(w.NN.subarray(0, n * 3));
  g.CK.set(w.CK.subarray(0, n));
  g.RF.set(w.RF.subarray(0, n));
  g.RK.set(w.RK.subarray(0, n));
  return g;
}
/**
 * 文字を置く間の作業用の配列。階を組み立てるたびには作らず、使い回す（上限の大きさで毎回作ると約37MB になり、0 で埋める時間とごみ集めで、
 * 階を移る時に止まる時間が長くなるため）。持ち続けるのは 13万字分（約13MB）の baseWork だけ。それより文字の多い階では、組み立ての間だけ
 * 倍の大きさに伸ばし（growWork）、組み立てが終わったら手放す（スマホのメモリを、大きい階の分まで持ち続けないため）。
 * 文字ごとの値は push が全部書き、読むのは書いた n 個だけなので、前の階の値が残っていても使わない
 */
const baseWork = makeWork(1 << 17);
let glyphWork = baseWork;
/** 配列の拡張を少ない文字数で試せるようにする。次の組み立てだけ有効。 */
export function resetGlyphWork(cap: number): void {
  glyphWork = makeWork(cap);
}
/** GPU に送った後の、区切りの頂点の値の代わり（中身の無い配列） */
const SENT = new Float32Array(0);
/**
 * 区切りの頂点の値。GPU に送った後は、JS の側の配列を捨てる（頂点4つ分の値は大きいので、JS と GPU の両方に持つとメモリが倍になる。
 * three.js は、送った後は配列を読まない（型と数は送る前に覚える）。描く画面が落ちて戻った時は、送り直す元が無いので、rebuildWorld で組み立て直す）
 */
function sentAttr(a: Packed | Uint32Array, size: number, normalized = false) {
  const b = new THREE.BufferAttribute(a, size, normalized);
  b.onUpload(() => {
    b.array = SENT;
  });
  return b;
}
/** 点 (x, z) のあるマス（迷宮の外なら -1） */
const cellOf = (x: number, z: number): number => {
  const cx = Math.floor(x / CELL),
    cz = Math.floor(z / CELL);
  return cx < 0 || cz < 0 || cx >= MAP_WIDTH || cz >= MAP_HEIGHT ? -1 : cz * MAP_WIDTH + cx;
};
/** 備品の文字の種類（像・家具・柱）。灯りをさえぎる */
const isProp = (kind: number): boolean => kind === 6 || kind === 8;
/** 他の灯りに影が埋もれないよう、遮られていない光も少し抑える。 */
const DEEPEN = 0.5;
/**
 * 置いた文字を照らす灯りを、文字ごとに3つまで選ぶ。壁の角・柱・備品にさえぎられた灯りは、その分だけ弱くする。
 * 候補は、文字のマスと、その隣の床のマスから見える灯り（マスの真ん中から見えない灯りも、端には届くため）
 */
function lightGlyphs(w: GlyphWork, n: number): void {
  const { PO, EM, LI, LW, NN, RF } = w,
    { lights, tile, darkMul } = currentLevel(),
    props = new Props();
  for (let k = 0; k < n; k++) if (isProp(nth(EM, k * 4 + 2))) props.add(nth(PO, k * 3), nth(PO, k * 3 + 1), nth(PO, k * 3 + 2));
  const maps = lights.map((L) => castMap(L, tile, props));
  // マスごとの、照らすかもしれない灯りの一覧（同じマスの文字は、面ごとに分かれて何度も出てくる）
  const direct: number[][] = [];
  const visibleAt = (i: number): number[] => (direct[i] ??= litAt(lights, i));
  const lits = new Map<number, readonly number[]>();
  const litOf = (ref: number): readonly number[] => {
    let lit = lits.get(ref);
    if (!lit) {
      const near = [ref, ref - 1, ref + 1, ref - MAP_WIDTH, ref + MAP_WIDTH].filter(
        (i, j) => !j || (i >= 0 && i < CELL_COUNT && tile[i] !== TILE_WALL),
      );
      lit = near.length > 1 ? [...new Set(near.flatMap(visibleAt))].sort((a, b) => a - b) : visibleAt(ref);
      lits.set(ref, lit);
    }
    return lit;
  };
  let litRef = NaN,
    lit: readonly number[] = [],
    hid = 0,
    x = 0,
    y = 0,
    z = 0,
    own = 0;
  const open = (li: number, wt: number): number => {
    const o = openTo(nth(maps, li), nth(lights, li), x, y, z, own);
    hid += wt * (1 - o);
    return o;
  };
  // 何十万回も回すので、配列は nth を通さずに読む（nth は、いろいろな型の配列に使われていて遅い）
  for (let k = 0; k < n; k++) {
    const k3 = k * 3,
      ref = RF[k] ?? 0,
      nx = NN[k3] ?? 0,
      ny = NN[k3 + 1] ?? 0,
      nz = NN[k3 + 2] ?? 0,
      flat = Number.isNaN(nx);
    if (ref !== litRef) {
      litRef = ref;
      lit = litOf(ref);
    }
    const px = PO[k3] ?? 0,
      py = PO[k3 + 1] ?? 0,
      pz = PO[k3 + 2] ?? 0;
    // 光が届くかは、面から少し離れた所で調べる（自分の壁や柱に隠されたとみなさないように）
    x = flat ? px : px + nx * 0.45;
    y = py;
    z = flat ? pz : pz + nz * 0.45;
    own = isProp(EM[k * 4 + 2] ?? 0) ? 1.1 : 0.25;
    hid = 0;
    topLights(lights, px, py, pz, flat ? null : nx, ny, nz, ref, LI, LW, k3, lit, open);
    const ci = cellOf(px, pz),
      sum = (LW[k3] ?? 0) + (LW[k3 + 1] ?? 0) + (LW[k3 + 2] ?? 0),
      dim = (ci >= 0 ? Math.min(1, darkMul[ci] ?? 0) : 1) * (1 - (DEEPEN * hid) / (hid + sum + 1e-6));
    for (let i = 0; i < 3; i++) LW[k3 + i] = (LW[k3 + i] ?? 0) * dim;
  }
}
/** 文字を空間と段で分ける。区切りの中では、遠い時に先に隠す段を末尾に置く。 */
function buildChunks(w: GlyphWork, n: number): void {
  const { PO, RO, SZ, GL, CO, EM, LI, LW, CK, RF, RK } = w;
  const NK = CHUNK_COLUMNS * CHUNK_ROWS * RANKS,
    keyOf = (k: number): number => nth(CK, k) * RANKS + (nth(RK, k) % RANKS),
    start = new Int32Array(NK + 1);
  // oxlint-disable-next-line typescript/consistent-type-assertions -- 区切りの番号と段から作る番号は 0 から NK-1 なので、要素はいつもある
  for (let k = 0; k < n; k++) (start[keyOf(k) + 1] as number)++;
  // oxlint-disable-next-line typescript/consistent-type-assertions -- 上と同じ
  for (let c = 0; c < NK; c++) (start[c + 1] as number) += nth(start, c);
  const order = new Int32Array(n),
    fill = start.slice(0, NK);
  // oxlint-disable-next-line typescript/consistent-type-assertions -- 上と同じ
  for (let k = 0; k < n; k++) order[(fill[keyOf(k)] as number)++] = k;
  // 全区切りで四角を同じ順に描く。最大の区切り用の頂点番号を階に一つだけ持ち、範囲だけ変える。
  let largest = 0;
  for (let i = 0; i < NK; i += RANKS) largest = Math.max(largest, nth(start, i + RANKS) - nth(start, i));
  const indices = sentAttr(quadIndex(largest), 1);
  const inRefs = new Int16Array(CELL_COUNT).fill(-1);
  const part = new THREE.Box3(),
    center = new THREE.Vector3();
  for (let c = 0; c < CHUNK_COLUMNS * CHUNK_ROWS; c++) {
    const from = nth(start, c * RANKS),
      cnt = nth(start, (c + 1) * RANKS) - from;
    if (!cnt) continue;
    // 文字1つは四角1枚（頂点4つ）。文字ごとの値は、4つの頂点に同じ値を写す
    const nv = cnt * 4,
      pos = new Float32Array(nv * 3),
      rot = new Int16Array(nv * 4),
      lw = new Uint16Array(nv * 4),
      co = new Uint16Array(nv * 4),
      em = new Uint16Array(nv * 2),
      id = new Uint8Array(nv * 4),
      kd = new Uint8Array(nv * 2),
      // 1頂点分をまとめて写す。整数に詰めた値も浮動小数もビット列のまま。同じバッファで追加の配列領域は使わない。
      positions = new Uint32Array(pos.buffer),
      rotations = new Uint32Array(rot.buffer),
      lights = new Uint32Array(lw.buffer),
      colors = new Uint32Array(co.buffer),
      emission = new Uint32Array(em.buffer),
      ids = new Uint32Array(id.buffer),
      kinds = new Uint16Array(kd.buffer),
      bounds = new Float32Array(Math.ceil(cnt / GLYPHS_PER_SECTION) * 6),
      refs: number[] = [],
      box = new THREE.Box3();
    let big = 0,
      margin = 0;
    for (let a = 0; a < cnt; a++) {
      const k = nth(order, from + a),
        k3 = k * 3,
        k4 = k * 4,
        o2 = a * 8,
        o3 = a * 12,
        o4 = a * 16;
      const x = nth(PO, k3),
        y = nth(PO, k3 + 1),
        z = nth(PO, k3 + 2),
        size = nth(SZ, k),
        ref = nth(RF, k);
      pos[o3] = x;
      pos[o3 + 1] = y;
      pos[o3 + 2] = z;
      for (let i = 0; i < 4; i++) rot[o4 + i] = Math.round((RO[k4 + i] ?? 0) * 32767);
      for (let i = 0; i < 3; i++) {
        lw[o4 + i] = u16(LW[k3 + i] ?? 0, PACK.weight);
        co[o4 + i] = u16(CO[k3 + i] ?? 0, PACK.color);
        id[o4 + 1 + i] = (LI[k3 + i] ?? -1) + 1;
      }
      lw[o4 + 3] = u16(size, PACK.size);
      co[o4 + 3] = u16(EM[k4 + 1] ?? 0, 1);
      id[o4] = GL[k] ?? 0;
      em[o2] = u16(EM[k4] ?? 0, PACK.emis);
      em[o2 + 1] = u16(EM[k4 + 3] ?? 0, 1);
      const kind = EM[k4 + 2] ?? 0;
      kd[o2] = kind;
      kd[o2 + 1] = RK[k] ?? 0;
      toQuad(positions, a, 3);
      toQuad(rotations, a, 2);
      toQuad(lights, a, 2);
      toQuad(colors, a, 2);
      toQuad(emission, a, 1);
      toQuad(ids, a, 1);
      toQuad(kinds, a, 1);
      part.expandByPoint(center.set(x, y, z));
      // STATIC_VS で揺れる草、倒れる木、浮き沈みする水面も収める。
      if (kind === 13) part.expandByPoint(center.set(x, y * 0.16, z));
      margin = Math.max(margin, size * 0.84 + 0.07 + (kind === 13 ? 0.035 * Math.abs(y) : 0));
      if ((a + 1) % GLYPHS_PER_SECTION === 0 || a === cnt - 1) {
        const at = Math.floor(a / GLYPHS_PER_SECTION) * 6;
        part.expandByScalar(margin);
        part.min.toArray(bounds, at);
        part.max.toArray(bounds, at + 3);
        part.makeEmpty();
        margin = 0;
      }
      if (x < box.min.x) box.min.x = x;
      if (y < box.min.y) box.min.y = y;
      if (z < box.min.z) box.min.z = z;
      if (x > box.max.x) box.max.x = x;
      if (y > box.max.y) box.max.y = y;
      if (z > box.max.z) box.max.z = z;
      if (size > big) big = size;
      if (ref >= 0 && inRefs[ref] !== c) {
        inRefs[ref] = c;
        refs.push(ref);
      }
    }
    // 文字の大きさの分と、揺れる・浮き沈みする分
    box.expandByScalar(big * 0.75 + 0.15);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', sentAttr(pos, 3));
    geo.setAttribute('iRot', sentAttr(rot, 4, true));
    geo.setAttribute('iLight', sentAttr(lw, 4, true));
    geo.setAttribute('iCol', sentAttr(co, 4, true));
    geo.setAttribute('iEmit', sentAttr(em, 2, true));
    geo.setAttribute('iId', sentAttr(id, 4));
    geo.setAttribute('iKind', sentAttr(kd, 2));
    geo.setIndex(indices);
    geo.setDrawRange(0, cnt * 6);
    const mesh = new THREE.Mesh(geo, graphics.staticMaterial);
    mesh.frustumCulled = false;
    must(graphics.scene).add(mesh);
    geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); // three.js は、これで近い区切りから描く
    const upTo = (r: number): number => nth(start, c * RANKS + r + 1) - from;
    graphics.chunks.push({ mesh, box, bounds, ends: [upTo(KEEP), upTo(BACK), upTo(FINE)], refs: Int16Array.from(refs), seen: true });
  }
}

/** 最後の buildWorld を始めた時の、迷宮の乱数の所 */
let builtFrom: number | null = null;
/** 今の階を、組み立てた時と同じ乱数で、もう一度組み立てる（迷宮の乱数は進めない。描く画面が落ちて戻った時に使う） */
export function rebuildWorld(): void {
  if (builtFrom === null) buildWorld();
  else withRandAt(builtFrom, buildWorld);
}
/**
 * 階の文字を組み立てる（壁の面・洞窟の岩肌と天井・床と液体・橋・茂み・結晶・大きな茸・部屋の仕掛け・宝物庫・柱）。文字は区切りごとに1つの
 * three.js の Mesh にまとめて場面に入れ（graphics.chunks）、壁の向こうを隠す板も作る（graphics.occlusionMesh）。前の階の物は捨てる
 */
export function buildWorld(): void {
  builtFrom = randAt();
  for (const c of graphics.chunks) {
    must(graphics.scene).remove(c.mesh);
    c.mesh.geometry.dispose();
  }
  graphics.chunks = [];
  if (graphics.occlusionMesh) {
    must(graphics.scene).remove(graphics.occlusionMesh);
    graphics.occlusionMesh.geometry.dispose();
  }
  const { tile, liquid, surface, roomOf, rooms, ceil } = currentLevel();
  const region = currentLocation.branch?.key ?? currentLocation.realm?.key ?? currentLocation.inter?.key ?? currentLevel().stratum.k;
  setNoiseSeed(currentLevel().noiseSeed);
  let { cap, PO, RO, SZ, GL, CO, EM, LI, LW, NN, CK, RF, RK } = glyphWork;
  let n = 0;
  const occ: number[] = [];
  // 今置いている文字の、遠くで省く段
  let rank = KEEP;
  const push = (
    x: number,
    y: number,
    z: number,
    ex: number,
    ey: number,
    size: number,
    g: number,
    r: number,
    gg: number,
    b: number,
    emis: number,
    kind: number,
    ref: number,
    nx: number | null,
    ny: number,
    nz: number,
  ) => {
    if (n >= cap) {
      if (cap >= GLYPH_CAP) return;
      glyphWork = growWork(glyphWork, n);
      ({ cap, PO, RO, SZ, GL, CO, EM, LI, LW, NN, CK, RF, RK } = glyphWork);
    }
    PO[n * 3] = x;
    PO[n * 3 + 1] = y;
    PO[n * 3 + 2] = z;
    RO[n * 4] = Math.cos(ey);
    RO[n * 4 + 1] = Math.sin(ey);
    RO[n * 4 + 2] = Math.cos(ex);
    RO[n * 4 + 3] = Math.sin(ex);
    SZ[n] = size;
    GL[n] = g;
    CO[n * 3] = r;
    CO[n * 3 + 1] = gg;
    CO[n * 3 + 2] = b;
    EM[n * 4] = emis;
    EM[n * 4 + 1] = rand();
    EM[n * 4 + 2] = kind;
    EM[n * 4 + 3] = 0;
    NN[n * 3] = nx ?? NaN;
    NN[n * 3 + 1] = ny;
    NN[n * 3 + 2] = nz;
    {
      const ci = cellOf(x, z),
        dm = ci >= 0 ? nth(currentLevel().darkMul, ci) : 1;
      // oxlint-disable-next-line typescript/consistent-type-assertions -- この要素はすぐ上で書いたので、いつもある
      if (dm < 1) (EM[n * 4] as number) *= 0.3 + 0.7 * dm;
    }
    CK[n] =
      clamp(Math.floor(x / (CELL * CHUNK)), 0, CHUNK_COLUMNS - 1) +
      clamp(Math.floor(z / (CELL * CHUNK)), 0, CHUNK_ROWS - 1) * CHUNK_COLUMNS;
    RF[n] = ref >= 0 ? ref : cellOf(x, z);
    RK[n] = rank;
    n++;
  };
  const pushX = (
    x: number,
    y: number,
    z: number,
    size: number,
    g: number,
    c: readonly number[],
    emis: number,
    kind: number,
    ref: number,
  ) => {
    const yaw = rand() * Math.PI;
    push(x, y, z, 0, yaw, size, g, nth(c, 0), nth(c, 1), nth(c, 2), emis, kind, ref, null, 0, 0);
    push(x, y, z, 0, yaw + Math.PI / 2, size, g, nth(c, 0), nth(c, 1), nth(c, 2), emis, kind, ref, null, 0, 0);
  };

  /**
   * マス i の床の文字を細かくする：from 番目から置いた 3x3 の床の文字の、間を埋める文字を足す（近くだけ。遠くでは縮んで消え、代わりに初めの文字が元の大きさに戻る）。
   * 足す文字は、初めの文字の種類・色・光りから選ぶ。迷宮の乱数は、マスごとの別の並びから引く（後に続く物の並びをずらさない）
   */
  const fineFloor = (i: number, from: number): void => {
    const base: number[] = [];
    for (let k = from; k < n && base.length < 9; k++) {
      const kd = nth(EM, k * 4 + 2);
      if (nth(RO, k * 4 + 3) < -0.9 && (kd === 1 || kd === 7 || kd === 9 || kd === 11)) base.push(k);
    }
    if (base.length < 9) return;
    for (const k of base) RK[k] = SWELL;
    const cx = i % MAP_WIDTH,
      cz = (i / MAP_WIDTH) | 0;
    rank = FINE;
    withRandAt(Math.imul(i + 1, 0x9e3779b1) ^ levelSeed(), () => {
      for (const { u, v, diagonal } of FINER) {
        const k = nth(base, Math.floor(rand() * 9)),
          s = 0.8 + rand() * 0.35,
          x = (cx + u) * CELL + randomRange(-0.07, 0.07),
          z = (cz + v) * CELL + randomRange(-0.07, 0.07),
          yaw = randomRange(0, 6.28);
        // 境をまたぐ文字は以前の座標のまま残す。区切りが丸ごと無くなると three.js の識別子の数が変わる。
        if (diagonal && !currentLocation.showroomGen && x >= cx * CELL && z >= cz * CELL) {
          rand(); // push で引く明滅の位相
          continue;
        }
        push(
          x,
          nth(PO, k * 3 + 1),
          z,
          -Math.PI / 2,
          yaw,
          nth(SZ, k) * FINE_SIZE,
          nth(GL, k),
          nth(CO, k * 3) * s,
          nth(CO, k * 3 + 1) * s,
          nth(CO, k * 3 + 2) * s,
          nth(EM, k * 4),
          nth(EM, k * 4 + 2),
          i,
          0,
          1,
          0,
        );
      }
    });
    rank = KEEP;
  };

  // masonry wall face for ordinary rooms and corridors (layered glyphs receding into the stone)
  const RG = '##==||[]HH#:=#|][',
    FGL = '##H=+#|#=#';
  let faceStyle: { wall: string; wcol: readonly number[] } | null = null,
    faceSkip: ((u: number, yc: number) => boolean) | null = null,
    faceVein = 0,
    faceWindow = false; // 町の家の外の壁：真ん中に、灯った窓を付ける（乱数は引かない）
  const face = (
    pcx: number,
    pcz: number,
    yaw: number,
    nX: number,
    nZ: number,
    y0: number,
    y1: number,
    ref: number,
    tint: readonly number[],
    layers: number,
    occl: boolean,
    th: Theme | null,
  ) => {
    const panel =
      currentLocation.showroomGen || faceSkip || faceWindow || (faceStyle && region !== 'lab' && region !== 'crypt')
        ? undefined
        : panelAt(region, ref);
    const ruinW = currentLevel().stratum.k === 'ruins',
      fortW = currentLevel().stratum.k === 'fortress',
      rmF = nth(roomOf, ref) >= 0 ? nth(rooms, nth(roomOf, ref)) : null;
    const tX = Math.cos(yaw),
      tZ = -Math.sin(yaw);
    const segs: [number, number, number, number, number][] = [];
    if (y0 < 0) segs.push([y0, Math.min(y1, 0), 0.62, 3, 0.66]);
    if (y1 > 0 && y0 < CEILING_HEIGHT) segs.push([Math.max(y0, 0), Math.min(y1, CEILING_HEIGHT), 0.4, 5, 0.44]);
    if (y1 > CEILING_HEIGHT) segs.push([Math.max(y0, CEILING_HEIGHT), y1, 0.66, 3, 0.7]);
    for (const [a, b, target, cols, size] of segs) {
      const len = b - a;
      if (len < 0.1) continue;
      const rows = Math.max(1, Math.round(len / target)),
        sp = len / rows;
      for (let row = 0; row < rows; row++) {
        const yc = a + (row + 0.5) * sp;
        const lyr = (ruinW || fortW) && (a >= CEILING_HEIGHT - 0.01 || !rmF) ? 1 : layers;
        for (let L = 0; L < lyr; L++) {
          rank = L ? BACK : KEEP;
          const off = L % 2 ? (CELL / cols) * 0.5 : 0,
            sz = size * (1 - 0.15 * L),
            dim = 1 - 0.36 * L;
          for (let col = 0; col < cols; col++) {
            let u = (col + 0.5) * (CELL / cols) - CELL / 2 + off;
            if (u > CELL / 2) u -= CELL;
            if (faceSkip && faceSkip(u, yc)) continue;
            let dp = L === 0 ? rand() * 0.035 : -(L * 0.24 + rand() * 0.04);
            const v = (0.75 + rand() * 0.45) * dim;
            let r = nth(tint, 0) * v,
              g = nth(tint, 1) * v,
              bb = nth(tint, 2) * v,
              emis = (0.03 + rand() * 0.035) * dim,
              kind = 0,
              ch = faceStyle
                ? nth(faceStyle.wall, Math.floor(rand() * faceStyle.wall.length))
                : ruinW
                  ? nth(RG, Math.floor(rand() * RG.length))
                  : fortW
                    ? nth(FGL, Math.floor(rand() * FGL.length))
                    : nth(WALL_GLYPHS, Math.floor(rand() * WALL_GLYPHS.length));
            if (yc < 0) {
              const kd = clamp(1 + yc / CHASM_DEPTH, 0.15, 1);
              r *= kd;
              g *= kd;
              bb *= kd;
            }
            if (L === 0 && rand() < (faceStyle ? 0.05 : ruinW ? 0.035 : 0.012)) {
              kind = 4;
              const c: Color = th ? th.col : [0.6, 0.45, 1.0];
              r = c[0];
              g = c[1];
              bb = c[2];
              emis = 0.5 + rand() * 0.6;
              ch = pick(RUNESET);
            }
            if (L === 0 && faceVein && kind !== 4 && rand() < 0.24) {
              const vc = lookup(VEIN_COL, faceVein);
              ch = faceVein === 1 ? '$' : '*';
              r = vc[0];
              g = vc[1];
              bb = vc[2];
              emis = 0.35 + rand() * 0.25;
              kind = 7;
            }
            if (kind === 0 && panel && !L && a === 0 && rows === 8) {
              const relief = carving(panel, row, col);
              ch = relief.ch;
              r *= relief.shade;
              g *= relief.shade;
              bb *= relief.shade;
              dp += relief.relief;
              if (relief.light) {
                r = 1;
                g = 0.77;
                bb = 0.4;
                emis = 0.55;
              }
            } else if (kind === 0 && faceStyle && yc > 0 && !faceWindow && !currentLocation.showroomGen) {
              const mul = L ? 0.23 : row % 4 === 0 ? 0.71 : 0.42;
              r *= mul;
              g *= mul;
              bb *= mul;
              if (!L && (row % 4 === 0 || col === 0)) ch = row % 4 === 0 ? '=' : '|';
            } else if (kind === 0 && (!faceStyle || currentLevel().stratum.k === 'town') && yc > 0 && !currentLocation.showroomGen) {
              const course = dressStone(ruinW, fortW, ref, row, col, L, a > 0, ch);
              ch = course.ch;
              r *= course.shade;
              g *= course.shade;
              bb *= course.shade;
            }
            if (faceWindow && L === 0 && Math.abs(u) < 0.58 && yc > 1.35 && yc < 2.2) {
              r = 1;
              g = 0.72;
              bb = 0.34;
              emis = 0.8;
              kind = 0;
              ch = Math.abs(u) < 0.2 ? '|' : u < 0 ? '[' : ']';
            }
            push(pcx + tX * u + nX * dp, yc, pcz + tZ * u + nZ * dp, 0, yaw, sz, glyphIndex(ch), r, g, bb, emis, kind, ref, nX, 0, nZ);
          }
        }
        rank = KEEP;
      }
    }
    if (ruinW && y1 > 2 && rand() < (rmF && rmF.rkind === 'garden' ? 0.55 : 0.16)) {
      const tX = Math.cos(yaw),
        tZ = -Math.sin(yaw),
        u = randomRange(-0.8, 0.8),
        len = randomRange(1.2, Math.min(4.2, y1 - 0.6)),
        glow = rmF && rmF.rkind === 'garden' && rand() < 0.5;
      for (let y = y1 - 0.2; y > y1 - len; y -= 0.3)
        push(
          pcx + tX * (u + Math.sin(y * 2) * 0.08) + nX * 0.07,
          y,
          pcz + tZ * (u + Math.sin(y * 2) * 0.08) + nZ * 0.07,
          0,
          yaw,
          0.34,
          glyphIndex(pick([';', '{', '}', '(', ')', '~'])),
          glow ? 0.35 : 0.3,
          glow ? 1.0 : 0.8,
          glow ? 0.85 : 0.4,
          glow ? 0.28 : 0.05,
          5,
          ref,
          nX,
          0,
          nZ,
        );
    }
    if (occl) backWall(occ, tile, ref % MAP_WIDTH, Math.floor(ref / MAP_WIDTH), -nX, -nZ, y0, y1);
  };

  // ---- organic cavern surfaces: a smoothed distance field + 3D noise, sliced into contour lines
  const FR = 0.5,
    Y0 = 2.2;
  const rockN = (x: number, y: number, z: number): number => {
    const nn = 0.65 * vnoise(x * 0.5, y * 0.5, z * 0.5) + 0.35 * vnoise(x * 1.25 + 31.7, y * 1.25, z * 1.25);
    const t = sstep(1.4, 3.0, y);
    return (1 - t) * nn * 0.6 + t * (nn - 0.42) * 1.7;
  };
  rooms.forEach((r, ri) => {
    if (!r.cave) return;
    const tintOf = (t2: Theme): Color =>
      t2.k === 'magma' || t2.k === 'basalt' || t2.k === 'ashfield'
        ? [0.46, 0.3, 0.32]
        : [0.5 + t2.col[0] * 0.22, 0.47 + t2.col[1] * 0.22, 0.66 + t2.col[2] * 0.22];
    const th = must(r.theme),
      tint = tintOf(th),
      thR = th,
      tintR = tint;
    const gx0 = r.x - 2,
      gz0 = r.y - 2,
      ox = gx0 * CELL,
      oz = gz0 * CELL,
      fw = (r.w + 4) * 4,
      fh = (r.h + 4) * 4,
      NF = fw * fh;
    const sdf = (pred: (c: number) => boolean): { sd: Float32Array; mx: number } => {
      const open = new Uint8Array(NF),
        dO = new Float32Array(NF),
        dC = new Float32Array(NF);
      for (let j = 0; j < fh; j++)
        for (let i = 0; i < fw; i++) {
          const c = cellOf(ox + (i + 0.5) * FR, oz + (j + 0.5) * FR);
          const o = c >= 0 && pred(c) ? 1 : 0;
          const k = j * fw + i;
          open[k] = o;
          dO[k] = o ? 1e9 : 0;
          dC[k] = o ? 0 : 1e9;
        }
      // 端の外は読まないように分けてあるので、中では nth を使わない（細かい目ごとに何度も読むので、nth だと時間がかかる）
      const a = FR,
        b = FR * 1.4142;
      for (const arr of [dO, dC]) {
        for (let j = 0; j < fh; j++)
          for (let i = 0; i < fw; i++) {
            const k = j * fw + i;
            let v = arr[k] ?? 0;
            if (i > 0) v = Math.min(v, (arr[k - 1] ?? 0) + a);
            if (j > 0) {
              v = Math.min(v, (arr[k - fw] ?? 0) + a);
              if (i > 0) v = Math.min(v, (arr[k - fw - 1] ?? 0) + b);
              if (i < fw - 1) v = Math.min(v, (arr[k - fw + 1] ?? 0) + b);
            }
            arr[k] = v;
          }
        for (let j = fh - 1; j >= 0; j--)
          for (let i = fw - 1; i >= 0; i--) {
            const k = j * fw + i;
            let v = arr[k] ?? 0;
            if (i < fw - 1) v = Math.min(v, (arr[k + 1] ?? 0) + a);
            if (j < fh - 1) {
              v = Math.min(v, (arr[k + fw] ?? 0) + a);
              if (i < fw - 1) v = Math.min(v, (arr[k + fw + 1] ?? 0) + b);
              if (i > 0) v = Math.min(v, (arr[k + fw - 1] ?? 0) + b);
            }
            arr[k] = v;
          }
      }
      const sd0 = new Float32Array(NF);
      for (let k = 0; k < NF; k++) sd0[k] = open[k] ? (dO[k] ?? 0) - FR * 0.5 : -((dC[k] ?? 0) - FR * 0.5);
      const sd = new Float32Array(NF);
      let mx = 0;
      for (let j = 0; j < fh; j++)
        for (let i = 0; i < fw; i++) {
          let acc = 0,
            c = 0;
          for (let dj = -1; dj <= 1; dj++)
            for (let di = -1; di <= 1; di++) {
              const ii = i + di,
                jj = j + dj;
              if (ii < 0 || jj < 0 || ii >= fw || jj >= fh) continue;
              acc += sd0[jj * fw + ii] ?? 0;
              c++;
            }
          const v = acc / c;
          sd[j * fw + i] = v;
          if (v > mx) mx = v;
        }
      return { sd, mx };
    };
    const samp = (sd: Float32Array, x: number, z: number): number => {
      let fx = clamp((x - ox) / FR - 0.5, 0, fw - 1.001),
        fz = clamp((z - oz) / FR - 0.5, 0, fh - 1.001);
      const i = Math.floor(fx),
        j = Math.floor(fz),
        u = fx - i,
        v = fz - j,
        k = j * fw + i;
      // k は、上の clamp で、右と下の隣もある所に収まる
      const s00 = sd[k] ?? 0,
        s10 = sd[k + 1] ?? 0,
        s01 = sd[k + fw] ?? 0,
        s11 = sd[k + fw + 1] ?? 0;
      return (s00 * (1 - u) + s10 * u) * (1 - v) + (s01 * (1 - u) + s11 * u) * v;
    };
    // contour slicing: emits glyphs along the iso-line of vf at each height
    const slice = (
      sd: Float32Array,
      vf: (sv: number, x: number, y: number, z: number) => number,
      ys: [number, number, number, number][],
      accept: (c: number) => unknown,
      style: (px: number, y: number, pz: number, nx: number, ny: number, nz: number, ref: number, size: number, layers: number) => void,
      qb?: (y: number) => number,
    ) => {
      const vals = new Float32Array(NF),
        h = 0.12;
      const V = (x: number, y: number, z: number): number => vf(samp(sd, x, z), x, y, z);
      // 等高線がマスの辺を横切る点（x, z の並び。マスごとに使い回す）
      const pts: number[] = [];
      const ed = (v1: number, v2: number, x1: number, z1: number, x2: number, z2: number) => {
        if (v1 > 0 !== v2 > 0) {
          const t = v1 / (v1 - v2);
          pts.push(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t);
        }
      };
      for (const [y, sp, size, layers] of ys) {
        const gq = qb ? qb(y) : 0;
        for (let j = 0; j < fh; j++)
          for (let i = 0; i < fw; i++) {
            const k = j * fw + i,
              sk = sd[k] ?? 0;
            if (qb) {
              const b0 = sk - gq;
              if (b0 > 1.4 || b0 < -1.4) {
                vals[k] = b0;
                continue;
              }
            }
            const x = ox + (i + 0.5) * FR,
              z = oz + (j + 0.5) * FR;
            vals[k] = vf(sk, x, y, z);
          }
        let acc = rand() * sp;
        for (let j = 0; j < fh - 1; j++)
          for (let i = 0; i < fw - 1; i++) {
            const k = j * fw + i,
              va = vals[k] ?? 0,
              vb = vals[k + 1] ?? 0,
              vc = vals[k + fw + 1] ?? 0,
              vd = vals[k + fw] ?? 0,
              inA = va > 0;
            // 4つの角が同じ側なら、等高線は通らない（ほとんどのマスがここで終わる）
            if (vb > 0 === inA && vc > 0 === inA && vd > 0 === inA) continue;
            const x0 = ox + (i + 0.5) * FR,
              z0 = oz + (j + 0.5) * FR;
            pts.length = 0;
            ed(va, vb, x0, z0, x0 + FR, z0);
            ed(vb, vc, x0 + FR, z0, x0 + FR, z0 + FR);
            ed(vd, vc, x0, z0 + FR, x0 + FR, z0 + FR);
            ed(va, vd, x0, z0, x0, z0 + FR);
            for (let s2 = 0; s2 + 3 < pts.length; s2 += 4) {
              const ax = nth(pts, s2),
                az = nth(pts, s2 + 1),
                bx = nth(pts, s2 + 2),
                bz = nth(pts, s2 + 3),
                len = Math.hypot(bx - ax, bz - az);
              acc += len;
              while (acc >= sp) {
                acc -= sp;
                const t = rand(),
                  px = ax + (bx - ax) * t,
                  pz = az + (bz - az) * t;
                let gx = V(px + h, y, pz) - V(px - h, y, pz),
                  gy = V(px, y + h, pz) - V(px, y - h, pz),
                  gz = V(px, y, pz + h) - V(px, y, pz - h);
                const gl = Math.hypot(gx, gy, gz);
                if (gl < 1e-5) continue;
                gx /= gl;
                gy /= gl;
                gz /= gl;
                const hl = Math.hypot(gx, gz) || 1;
                let ref = -1;
                for (const k2 of [0.6, 1.2, 2.0, 3.0]) {
                  const c = cellOf(px + (gx / hl) * k2, pz + (gz / hl) * k2);
                  if (c < 0) break;
                  if (accept(c)) {
                    ref = c;
                    break;
                  }
                  if (tile[c] !== TILE_WALL) break;
                }
                if (ref < 0) continue;
                style(px, y, pz, gx, gy, gz, ref, size, layers);
              }
            }
          }
      }
    };
    const rockGlyph = (
      px: number,
      y: number,
      pz: number,
      nx: number,
      ny: number,
      nz: number,
      ref: number,
      size: number,
      layers: number,
      deep: boolean,
    ) => {
      const th = r.shell ? must(nth(rooms, nth(roomOf, ref)).theme) : thR,
        tint = r.shell ? tintOf(th) : tintR;
      const yaw = Math.atan2(nx, nz),
        pitch = -Math.asin(clamp(ny, -1, 1));
      for (let L = 0; L < layers; L++) {
        rank = L ? BACK : KEEP;
        const d = L * 0.27,
          sz = size * (1 - 0.14 * L),
          dim = 1 - 0.33 * L;
        let v = (0.8 + rand() * 0.4) * dim;
        const rk = must(currentLevel().rock),
          bnd = 0.5 + 0.5 * Math.sin(y * 1.35 + vnoise(px * 0.15, y * 0.3, pz * 0.15) * 5);
        let c: readonly number[] = [
            (rk.a[0] * (1 - bnd) + rk.b[0] * bnd) * 0.55 + tint[0] * 0.45,
            (rk.a[1] * (1 - bnd) + rk.b[1] * bnd) * 0.55 + tint[1] * 0.45,
            (rk.a[2] * (1 - bnd) + rk.b[2] * bnd) * 0.55 + tint[2] * 0.45,
          ],
          emis = (0.025 + rand() * 0.03) * dim,
          kind = 8,
          g = glyphIndex('#');
        const wcI = cellOf(px - nx * 0.6, pz - nz * 0.6),
          ve = wcI >= 0 ? nth(currentLevel().vein, wcI) : 0;
        if (L === 0) {
          const rr = rand();
          if (ve && rr < 0.32 && ny > -0.4) {
            kind = 7;
            c = lookup(VEIN_COL, ve);
            emis = randomRange(0.35, 0.6);
            g = glyphIndex(ve === 1 ? '$' : '*');
          } else if (ny < -0.5 && rr < (r.shell ? 0.17 : 0.07)) {
            kind = 2;
            c = r.shell
              ? pick([
                  [0.6, 0.55, 1.0],
                  [0.5, 0.9, 1.0],
                  [1.0, 0.82, 0.6],
                  [0.7, 1.0, 0.8],
                ])
              : [0.6, 0.55, 1.0];
            emis = randomRange(0.4, 0.8);
            g = glyphIndex(pick(['*', '+', '*']));
          } else if (th.k === 'fungal' && y < 1.6 && rr < 0.09) {
            kind = 7;
            c = th.col;
            emis = randomRange(0.3, 0.6);
            g = glyphIndex(pick(['"', ',', 'v']));
          } else if ((th.k === 'magma' || th.k === 'basalt' || th.k === 'ashfield') && y < 2.8 && rr < 0.09) {
            kind = 7;
            c = [1.0, 0.38, 0.08];
            emis = randomRange(0.5, 1.1);
            g = glyphIndex(pick(['~', '=', '-']));
          } else if (th.k === 'chasm' && deep && y < -2.5 && rr < 0.07) {
            kind = 7;
            c = [1.0, 0.42, 0.12];
            emis = randomRange(0.5, 1.0);
            g = glyphIndex(pick(['~', '=', '-']));
          } else if (rr < 0.012) {
            kind = 4;
            c = th.col;
            emis = randomRange(0.4, 0.9);
            g = glyphIndex(pick(RUNESET));
          }
        }
        const carved = kind === 8 && !currentLocation.showroomGen;
        if (carved) {
          const stripe = striae(region, px, y, pz, bnd, L);
          v *= stripe.shade;
          g = glyphIndex(stripe.ch);
        }
        if (deep) {
          const k = clamp(1 + y / CHASM_DEPTH, 0.15, 1);
          v *= k;
        }
        const before = n;
        push(
          px - nx * d,
          y - ny * d,
          pz - nz * d,
          pitch,
          yaw,
          sz,
          g,
          nth(c, 0) * v,
          nth(c, 1) * v,
          nth(c, 2) * v,
          emis,
          kind,
          ref,
          nx,
          ny,
          nz,
        );
        // 岩肌の濃淡が文字に彫られている時、シェーダーでは字を替えず光だけを動かす。
        if (carved && before < n) EM[before * 4 + 3] = 1;
      }
      rank = KEEP;
    };
    // cavern walls and vault
    if (!r.noShell) {
      const C = sdf((c) => tile[c] !== TILE_WALL),
        top =
          currentLevel().finalVault &&
          (currentLevel().rooms[nth(currentLevel().roomOf, currentLevel().stairs)] === r ||
            r.cells.includes(currentLevel().stairs) ||
            (r.cells0 && r.cells0.includes(currentLevel().stairs)))
            ? Math.max(th.base ?? NaN, 13)
            : th.base,
        dmx = Math.max(1.5, C.mx);
      const gD = (y: number): number => (y < Y0 ? 0 : dmx * Math.pow((y - Y0) / ((top ?? NaN) - Y0), 1.6));
      for (const i of r.shell ? must(r.cells0).filter((i) => tile[i] !== TILE_WALL) : r.cells.concat(r.chasm)) {
        const sdc = samp(C.sd, ((i % MAP_WIDTH) + 0.5) * CELL, (((i / MAP_WIDTH) | 0) + 0.5) * CELL);
        ceil[i] = Y0 + ((top ?? NaN) - Y0) * Math.pow(clamp(sdc / dmx, 0, 1), 1 / 1.6);
      }
      const ys: [number, number, number, number][] = [];
      if (r.shell) {
        for (let y = 0.25; y < CEILING_HEIGHT; y += 0.5) ys.push([y, 0.5, 0.52, 2]);
        for (let y = 3.7; y < (top ?? NaN) + 0.4; y += 0.8) ys.push([y, 0.8, 0.82, 2]);
      } else {
        for (let y = 0.21; y < CEILING_HEIGHT; y += 0.42) ys.push([y, 0.42, 0.47, 3]);
        for (let y = 3.6; y < (top ?? NaN) + 0.4; y += 0.62) ys.push([y, 0.62, 0.68, 2]);
      }
      const acc = r.shell
        ? (c: number) => nth(roomOf, c) >= 0 && nth(rooms, nth(roomOf, c)).cave && tile[c] !== TILE_WALL
        : (c: number) => roomOf[c] === ri && tile[c] !== TILE_WALL;
      slice(
        C.sd,
        (sv, x, y, z) => sv + rockN(x, y, z) - gD(y),
        ys,
        acc,
        (px, y, pz, nx, ny, nz, ref, size, layers) => rockGlyph(px, y, pz, nx, ny, nz, ref, size, layers, false),
        gD,
      );
    }
    // chasm throat narrowing into the dark
    if (r.chasm.length && currentLevel().stratum.k !== 'abyss') {
      const Cc = sdf((c) => tile[c] === TILE_CHASM || currentLevel().bridge[c] === 1),
        dmc = Math.max(1, Cc.mx);
      const ysc: [number, number, number, number][] = [];
      for (let y = -0.3; y > -CHASM_DEPTH + 0.3; y -= 0.55) ysc.push([y, 0.52, 0.58, 2]);
      slice(
        Cc.sd,
        (sv, x, y, z) => {
          const nn = 0.65 * vnoise(x * 0.5, y * 0.5, z * 0.5) + 0.35 * vnoise(x * 1.25, y * 1.25 + 11, z * 1.25);
          const t = clamp(-y / 2, 0, 1);
          return sv - ((1 - t) * nn * 0.4 + t * (nn - 0.5) * 1.3) - dmc * 0.55 * Math.pow(-y / CHASM_DEPTH, 1.3);
        },
        ysc,
        (c) => (tile[c] === TILE_CHASM || currentLevel().bridge[c] === 1) && roomOf[c] === ri,
        (px, y, pz, nx, ny, nz, ref, size, layers) => rockGlyph(px, y, pz, nx, ny, nz, ref, size, layers, true),
      );
    }
  });

  // ---- per-cell content
  const FACES: [number, number, number][] = [
    [1, 0, -Math.PI / 2],
    [-1, 0, Math.PI / 2],
    [0, 1, Math.PI],
    [0, -1, 0],
  ];
  for (let cz = 0; cz < MAP_HEIGHT; cz++)
    for (let cx = 0; cx < MAP_WIDTH; cx++) {
      const i = cz * MAP_WIDTH + cx,
        ti = tile[i];
      if (ti !== TILE_FLOOR && ti !== TILE_CHASM) continue;
      const ri = nth(roomOf, i),
        room = ri >= 0 ? nth(rooms, ri) : null,
        th = room
          ? room.theme
          : ti === TILE_CHASM
            ? // oxlint-disable-next-line typescript/consistent-type-assertions -- 部屋が見つからない時の空の物（欄を読むための型だけ）
              (rooms.find((r) => r.theme) || ({} as { theme?: Theme | null })).theme || null
            : null,
        cave = !!(room && room.cave);
      const tint: Color =
        cave && (must(th).k === 'magma' || must(th).k === 'basalt' || must(th).k === 'ashfield')
          ? [0.46, 0.3, 0.32]
          : cave
            ? [0.5 + must(th).col[0] * 0.2, 0.48 + must(th).col[1] * 0.2, 0.66 + must(th).col[2] * 0.2]
            : th
              ? [0.6 + th.col[0] * 0.14, 0.6 + th.col[1] * 0.14, 0.78 + th.col[2] * 0.14]
              : [0.5, 0.53, 0.8];
      const c0 = nth(ceil, i);
      if (cave) {
        for (const [dx, dz] of FACES)
          backWall(occ, tile, cx, cz, dx, dz, ti === TILE_CHASM ? -CHASM_DEPTH : -0.4, Math.max(CEILING_HEIGHT, c0 + 1.25));
      } else {
        for (let fi = 0; fi < 4; fi++) {
          const f = nth(FACES, fi);
          const ax = cx + f[0],
            az = cz + f[1],
            j = az * MAP_WIDTH + ax;
          const nt = ax < 0 || az < 0 || ax >= MAP_WIDTH || az >= MAP_HEIGHT ? TILE_WALL : tile[j];
          const yaw = f[2],
            nX = -f[0],
            nZ = -f[1],
            pcx = (cx + 0.5 + f[0] * 0.5) * CELL,
            pcz = (cz + 0.5 + f[1] * 0.5) * CELL;
          if (nt === TILE_WALL) {
            const vj = ax < 0 || az < 0 || ax >= MAP_WIDTH || az >= MAP_HEIGHT ? 0 : nth(currentLevel().vaultCell, j);
            faceStyle = vj ? nth(VAULTS, vj - 1) : null;
            const top = vj && c0 >= 5 ? VAULT_WALL_H : c0,
              vt: readonly number[] = vj
                ? [nth(must(faceStyle).wcol, 0) * 0.85, nth(must(faceStyle).wcol, 1) * 0.85, nth(must(faceStyle).wcol, 2) * 0.85]
                : tint;
            let eg: Engraving | null | undefined = currentLevel().engr.get(i * 4 + fi);
            faceVein = currentLevel().vein[j] || 0;
            faceWindow = Boolean(vj && nth(VAULTS, vj - 1).roof && !currentLevel().vaultCell[i] && j % 3);
            const tX = Math.cos(yaw),
              tZ = -Math.sin(yaw);
            if (eg && eg.skip) {
              const sa = lookup(ARTS, eg.art),
                sh = sa.length * 0.42,
                pOff = ((-(((eg.mi % MAP_WIDTH) - cx) * tX + (((eg.mi / MAP_WIDTH) | 0) - cz) * tZ) * CELL) / 2) * -1;
              faceSkip = (u, yc) => Math.abs(u - pOff) < 2.0 && yc > 1.95 - sh / 2 - 0.35 && yc < 1.95 + sh / 2 + 0.35;
              eg = null;
            }
            const art = eg && lookup(ARTS, eg.art),
              wide = !!(eg && eg.wide),
              sx = wide ? 0.5 : 0.27,
              sy = wide ? 0.42 : 0.3,
              gs = wide ? 0.48 : 0.33;
            const aH = art ? art.length * sy : 0,
              aY = wide ? 1.95 : 1.7,
              y0 = aY + aH / 2,
              cOff = wide
                ? (((((must(eg).pi ?? NaN) % MAP_WIDTH) - cx) * tX + ((((must(eg).pi ?? NaN) / MAP_WIDTH) | 0) - cz) * tZ) * CELL) / 2
                : 0;
            if (art) faceSkip = (u, yc) => Math.abs(u - cOff) < (wide ? 2.0 : 1.1) && yc > aY - aH / 2 - 0.35 && yc < aY + aH / 2 + 0.35;
            face(pcx, pcz, yaw, nX, nZ, ti === TILE_CHASM ? -CHASM_DEPTH : 0, top, i, vt, 2, true, th);
            faceStyle = null;
            faceSkip = null;
            faceVein = 0;
            if (art) {
              for (let r2 = 0; r2 < art.length; r2++)
                for (let c2 = 0; c2 < 7; c2++) {
                  const ch = nth(nth(art, r2), c2);
                  if (ch === ' ') continue;
                  const u = cOff + (c2 - 3) * sx,
                    y = y0 - (r2 + 0.5) * sy;
                  push(
                    pcx + tX * u + nX * 0.05,
                    y,
                    pcz + tZ * u + nZ * 0.05,
                    0,
                    yaw,
                    gs,
                    glyphIndex(ch),
                    1.0,
                    0.86,
                    0.6,
                    0.3,
                    7,
                    i,
                    nX,
                    0,
                    nZ,
                  );
                }
              const fz = gs * 0.85;
              for (let c2 = -1; c2 <= 7; c2++)
                for (const y of [y0 + sy * 0.5, y0 - aH - sy * 0.5]) {
                  const u = cOff + (c2 - 3) * sx;
                  push(
                    pcx + tX * u + nX * 0.04,
                    y,
                    pcz + tZ * u + nZ * 0.04,
                    0,
                    yaw,
                    fz,
                    glyphIndex(c2 === -1 || c2 === 7 ? '+' : '-'),
                    0.66,
                    0.55,
                    0.44,
                    0.06,
                    1,
                    i,
                    nX,
                    0,
                    nZ,
                  );
                }
              for (let r2 = 0; r2 < art.length; r2++)
                for (const c2 of [-1, 7]) {
                  const u = cOff + (c2 - 3) * sx;
                  push(
                    pcx + tX * u + nX * 0.04,
                    y0 - (r2 + 0.5) * sy,
                    pcz + tZ * u + nZ * 0.04,
                    0,
                    yaw,
                    fz,
                    glyphIndex('|'),
                    0.66,
                    0.55,
                    0.44,
                    0.06,
                    1,
                    i,
                    nX,
                    0,
                    nZ,
                  );
                }
            }
            continue;
          }
          if (ti === TILE_CHASM && nt !== TILE_CHASM) {
            face(pcx, pcz, yaw, nX, nZ, -CHASM_DEPTH, 0, i, tint, 1, false, th);
            continue;
          }
          const nr = nth(roomOf, j);
          if (nr >= 0 && nth(rooms, nr).cave) continue;
          const c1 = nth(ceil, j);
          if (c1 < c0 - 0.01) face(pcx, pcz, yaw, nX, nZ, c1, c0, i, tint, 1, false, th);
        }
        const per = 2;
        for (let a = 0; a < per; a++)
          for (let bb = 0; bb < per; bb++) {
            if (rand() > 0.55) continue;
            const star = rand() < 0.08;
            push(
              (cx + (a + 0.5) / per) * CELL + randomRange(-0.25, 0.25),
              c0 - 0.03,
              (cz + (bb + 0.5) / per) * CELL + randomRange(-0.25, 0.25),
              Math.PI / 2,
              randomRange(0, 6.28),
              star ? 0.42 : 0.5,
              glyphIndex(star ? pick(['*', '+', '*', 'x']) : pick(['.', '.', '`', "'", '-', ':'])),
              0.55,
              0.5,
              0.95,
              star ? randomRange(0.45, 0.85) : randomRange(0.02, 0.07),
              2,
              i,
              0,
              -1,
              0,
            );
          }
      }
      const deepWater = () => {
        for (let a = 0; a < 2; a++)
          for (let bb = 0; bb < 2; bb++)
            push(
              (cx + (a + 0.5) / 2) * CELL + randomRange(-0.3, 0.3),
              -0.7,
              (cz + (bb + 0.5) / 2) * CELL + randomRange(-0.3, 0.3),
              -Math.PI / 2,
              randomRange(0, 6.28),
              0.5,
              glyphIndex(pick(['.', ':', '~'])),
              0.08,
              0.18,
              0.45,
              0.07,
              2,
              i,
              0,
              1,
              0,
            );
      };
      if (currentLevel().stratum.k === 'abyss' && ti === TILE_FLOOR && !currentLevel().bridge[i]) {
        for (const f of FACES) {
          const ax = cx + f[0],
            az = cz + f[1];
          if (
            ax < 0 ||
            az < 0 ||
            ax >= MAP_WIDTH ||
            az >= MAP_HEIGHT ||
            tile[az * MAP_WIDTH + ax] !== TILE_CHASM ||
            currentLevel().bridge[az * MAP_WIDTH + ax]
          )
            continue;
          const dep = 1.6 + vnoise(ax * 0.7, 5.5, az * 0.7) * 4.2,
            pcx = (cx + 0.5 + f[0] * 0.5) * CELL,
            pcz = (cz + 0.5 + f[1] * 0.5) * CELL;
          faceStyle = { wall: '%&8#:o', wcol: tint };
          face(pcx, pcz, Math.atan2(f[0], f[1]), f[0], f[1], -dep, 0, i, tint, 1, false, th);
          faceStyle = null;
        }
      }
      if (ti === TILE_CHASM || currentLevel().bridge[i] === 1) {
        for (let a = 0; a < 2; a++)
          for (let bb = 0; bb < 2; bb++) {
            if (rand() < 0.35) continue;
            // 岸をまたぐ橋は部屋の外にも架かる。そこでは通路と同じ色を使う。
            const c = th?.col ?? tint;
            push(
              (cx + (a + 0.5) / 2) * CELL + randomRange(-0.3, 0.3),
              -CHASM_DEPTH + 0.05,
              (cz + (bb + 0.5) / 2) * CELL + randomRange(-0.3, 0.3),
              -Math.PI / 2,
              randomRange(0, 6.28),
              0.7,
              glyphIndex(pick(['.', '*', ':', '~', "'"])),
              c[0],
              c[1] * 0.7,
              c[2] * 0.7,
              randomRange(0.12, 0.3),
              2,
              i,
              0,
              1,
              0,
            );
          }
      }
      const floorFrom = n;
      if (ti === TILE_CHASM) {
        // 裂け目のマスには、床の物を置かない
      } else if (currentLevel().bridge[i]) {
        const dir = currentLevel().bridgeDir[i],
          ax: [number, number] = dir === 0 ? [1, 0] : [0, 1],
          pr: [number, number] = dir === 0 ? [0, 1] : [1, 0],
          x0 = (cx + 0.5) * CELL,
          z0 = (cz + 0.5) * CELL,
          rope = currentLevel().bridge[i] === 1;
        const deckY = rope ? 0.02 : 0.22,
          wood: Color = [0.62, 0.42, 0.25],
          stoneC: Color = [0.6, 0.6, 0.76],
          dc2 = rope ? wood : stoneC;
        const nbW = (dx: number, dz: number): boolean => {
          const x = cx + dx,
            z = cz + dz;
          if (x < 0 || z < 0 || x >= MAP_WIDTH || z >= MAP_HEIGHT) return false;
          const j = z * MAP_WIDTH + x;
          return tile[j] === TILE_FLOOR && (nth(currentLevel().bridge, j) > 0 || (liquid[j] !== LQ_DEEP && liquid[j] !== LQ_LAVA));
        };
        const sideOpen = (sd: number) => nbW(pr[0] * sd, pr[1] * sd),
          endOpen = (e: number) => nbW(ax[0] * e, ax[1] * e),
          junction = sideOpen(-1) || sideOpen(1);
        for (let k = 0; k < 6; k++)
          for (let w = -1; w <= 1; w++) {
            const u = ((k + 0.5) / 6) * CELL - CELL / 2,
              px = x0 + ax[0] * u + pr[0] * w * 0.42,
              pz = z0 + ax[1] * u + pr[1] * w * 0.42;
            push(
              px,
              deckY,
              pz,
              -Math.PI / 2,
              dir === 0 ? Math.PI / 2 : 0,
              0.46,
              glyphIndex(rope ? '=' : pick(['#', '=', '#'])),
              dc2[0],
              dc2[1],
              dc2[2],
              0.04,
              rope ? 1 : 8,
              i,
              0,
              1,
              0,
            );
          }
        if (junction)
          for (let k = 0; k < 6; k++)
            for (const w of [-1, 1]) {
              if (!sideOpen(w)) continue;
              const u = ((k + 0.5) / 6) * CELL - CELL / 2;
              for (const q of [0.62, 0.9]) {
                const px = x0 + pr[0] * w * q + ax[0] * u * 0.5,
                  pz = z0 + pr[1] * w * q + ax[1] * u * 0.5;
                push(
                  px,
                  deckY,
                  pz,
                  -Math.PI / 2,
                  dir === 0 ? 0 : Math.PI / 2,
                  0.46,
                  glyphIndex(rope ? '=' : '#'),
                  dc2[0],
                  dc2[1],
                  dc2[2],
                  0.04,
                  rope ? 1 : 8,
                  i,
                  0,
                  1,
                  0,
                );
              }
            }
        if (junction && rope)
          for (const e of [-1, 1]) {
            if (endOpen(e)) continue;
            const yawE = Math.atan2(ax[0] * e, ax[1] * e);
            for (let k = 0; k < 8; k++) {
              const f = (k + 0.5) / 8,
                v = f * CELL - CELL / 2,
                px = x0 + ax[0] * e * 0.8 + pr[0] * v,
                pz = z0 + ax[1] * e * 0.8 + pr[1] * v;
              push(
                px,
                0.95 - 0.12 * Math.sin(Math.PI * f),
                pz,
                0,
                yawE,
                0.24,
                glyphIndex('~'),
                0.7,
                0.55,
                0.35,
                0.05,
                1,
                i,
                ax[0] * e,
                0,
                ax[1] * e,
              );
            }
          }
        for (const sd of [-1, 1]) {
          if (sideOpen(sd)) continue;
          const yawP = Math.atan2(pr[0] * sd, pr[1] * sd);
          if (rope) {
            for (let k = 0; k <= 2; k++) {
              const u = (k / 2) * CELL - CELL / 2,
                px = x0 + ax[0] * u + pr[0] * sd * 0.8,
                pz = z0 + ax[1] * u + pr[1] * sd * 0.8;
              for (let y = 0.15; y < 0.95; y += 0.25) pushX(px, y, pz, 0.24, glyphIndex('|'), wood, 0.04, 1, i);
            }
            for (let k = 0; k < 8; k++) {
              const f = (k + 0.5) / 8,
                u = f * CELL - CELL / 2,
                px = x0 + ax[0] * u + pr[0] * sd * 0.8,
                pz = z0 + ax[1] * u + pr[1] * sd * 0.8;
              push(
                px,
                0.95 - 0.12 * Math.sin(Math.PI * f),
                pz,
                0,
                yawP,
                0.24,
                glyphIndex('~'),
                0.7,
                0.55,
                0.35,
                0.05,
                1,
                i,
                pr[0] * sd,
                0,
                pr[1] * sd,
              );
            }
          } else {
            for (let k = 0; k < 5; k++) {
              const u = ((k + 0.5) / 5) * CELL - CELL / 2,
                px = x0 + ax[0] * u + pr[0] * sd * 0.85,
                pz = z0 + ax[1] * u + pr[1] * sd * 0.85;
              push(px, 0.12, pz, 0, yawP, 0.3, glyphIndex('='), stoneC[0], stoneC[1], stoneC[2], 0.04, 8, i, pr[0] * sd, 0, pr[1] * sd);
            }
          }
        }
        if (!rope) deepWater();
      } else if (liquid[i] === LQ_DEEP) {
        deepWater();
      } else if (liquid[i] === LQ_BOG) {
        for (let a = 0; a < 3; a++)
          for (let bb = 0; bb < 3; bb++) {
            const v = 0.7 + rand() * 0.6;
            push(
              (cx + (a + 0.5) / 3) * CELL + randomRange(-0.12, 0.12),
              0.04,
              (cz + (bb + 0.5) / 3) * CELL + randomRange(-0.12, 0.12),
              -Math.PI / 2,
              randomRange(0, 6.28),
              0.52,
              glyphIndex(pick(['~', '~', ',', '.', '"'])),
              0.32 * v,
              0.36 * v,
              0.14 * v,
              0.035,
              3,
              i,
              0,
              1,
              0,
            );
          }
        if (rand() < 0.3)
          for (let k = 0; k < randomInt(2, 3); k++) {
            const sz = randomRange(0.4, 0.65);
            push(
              (cx + randomRange(0.1, 0.9)) * CELL,
              sz * 0.5,
              (cz + randomRange(0.1, 0.9)) * CELL,
              0,
              randomRange(0, 6.28),
              sz,
              glyphIndex(pick(['|', '/', '\\', 'Y'])),
              0.45,
              0.38,
              0.22,
              0.03,
              5,
              i,
              null,
              0,
              0,
            );
          }
      } else if (liquid[i] === LQ_LAVA) {
        for (let a = 0; a < 5; a++)
          for (let bb = 0; bb < 5; bb++) {
            const crust = rand() < 0.1;
            push(
              (cx + (a + 0.5) / 5) * CELL + randomRange(-0.06, 0.06),
              0.1,
              (cz + (bb + 0.5) / 5) * CELL + randomRange(-0.06, 0.06),
              -Math.PI / 2,
              randomRange(0, 6.28),
              crust ? 0.44 : 0.56,
              glyphIndex(crust ? pick(['#', '%', 'o']) : '~'),
              1.0,
              0.32,
              0.06,
              1.0,
              10,
              i,
              0,
              1,
              0,
            );
            if (crust) EM[(n - 1) * 4 + 3] = 1;
          }
      } else if (surface[i] === SF_OBSIDIAN) {
        for (let a = 0; a < 3; a++)
          for (let bb = 0; bb < 3; bb++) {
            const crack = rand() < 0.28;
            push(
              (cx + (a + 0.5) / 3) * CELL + randomRange(-0.15, 0.15),
              0.03,
              (cz + (bb + 0.5) / 3) * CELL + randomRange(-0.15, 0.15),
              -Math.PI / 2,
              randomRange(0, 6.28),
              0.5,
              glyphIndex(crack ? pick(['~', '-', '=']) : pick(['#', '%', '=', ':'])),
              crack ? 1.0 : 0.3,
              crack ? 0.34 : 0.22,
              crack ? 0.08 : 0.26,
              crack ? randomRange(0.35, 0.8) : 0.03,
              crack ? 7 : 9,
              i,
              0,
              1,
              0,
            );
          }
      } else if (liquid[i] === LQ_WATER) {
        // the surface itself is drawn by the water plane
      } else if (surface[i] === SF_ICE) {
        const tn = currentLevel().thin[i];
        for (let a = 0; a < 3; a++)
          for (let bb = 0; bb < 3; bb++) {
            const v = (tn ? 0.6 : 0.8) + rand() * 0.4;
            push(
              (cx + (a + 0.5) / 3) * CELL + randomRange(-0.08, 0.08),
              0.04,
              (cz + (bb + 0.5) / 3) * CELL + randomRange(-0.08, 0.08),
              -Math.PI / 2,
              (Math.floor(rand() * 2) * Math.PI) / 2,
              0.56,
              glyphIndex(tn ? pick(['/', '\\', '-', '=']) : pick(['=', '#', '-', '='])),
              0.62 * v,
              0.85 * v,
              1.0 * v,
              (tn ? 0.08 : 0.12) + rand() * 0.08,
              tn ? 1 : 11,
              i,
              0,
              1,
              0,
            );
          }
      } else if (cave) {
        // uneven rubble floor, shaded by the same density ramp
        for (let a = 0; a < 3; a++)
          for (let bb = 0; bb < 3; bb++) {
            const v = 0.7 + rand() * 0.5;
            push(
              (cx + (a + 0.5) / 3) * CELL + randomRange(-0.18, 0.18),
              0.02 + rand() * 0.05,
              (cz + (bb + 0.5) / 3) * CELL + randomRange(-0.18, 0.18),
              -Math.PI / 2 + randomRange(-0.25, 0.25),
              randomRange(0, 6.28),
              0.52,
              glyphIndex('.'),
              tint[0] * 0.6 * v,
              tint[1] * 0.6 * v,
              tint[2] * 0.6 * v,
              0.03,
              9,
              i,
              0,
              1,
              0,
            );
          }
        if (currentLevel().dfield[i] === 1 && rand() < 0.35) {
          const x0 = (cx + randomRange(0.2, 0.8)) * CELL,
            z0 = (cz + randomRange(0.2, 0.8)) * CELL;
          for (let k = 0; k < randomInt(3, 6); k++)
            pushX(
              x0 + randomRange(-0.3, 0.3),
              0.12 + k * 0.12,
              z0 + randomRange(-0.3, 0.3),
              0.34 - k * 0.03,
              glyphIndex(pick(['o', '0', 'O', '.'])),
              [tint[0] * 0.7, tint[1] * 0.7, tint[2] * 0.7],
              0.03,
              8,
              i,
            );
        }
      } else if (surface[i] === SF_RUBBLE && !liquid[i]) {
        for (let a = 0; a < 3; a++)
          for (let bb = 0; bb < 3; bb++) {
            const v = 0.7 + rand() * 0.5;
            push(
              (cx + (a + 0.5) / 3) * CELL + randomRange(-0.15, 0.15),
              0.03,
              (cz + (bb + 0.5) / 3) * CELL + randomRange(-0.15, 0.15),
              -Math.PI / 2,
              randomRange(0, 6.28),
              0.5,
              glyphIndex(pick([':', '.', ',', '%'])),
              tint[0] * 0.55 * v,
              tint[1] * 0.5 * v,
              tint[2] * 0.5 * v,
              0.03,
              9,
              i,
              0,
              1,
              0,
            );
          }
        for (let k = 0; k < randomInt(2, 4); k++) {
          const x0 = (cx + randomRange(0.2, 0.8)) * CELL,
            z0 = (cz + randomRange(0.2, 0.8)) * CELL;
          for (let h2 = 0; h2 < randomInt(1, 3); h2++)
            pushX(
              x0 + randomRange(-0.15, 0.15),
              0.14 + h2 * 0.2,
              z0 + randomRange(-0.15, 0.15),
              0.36 - h2 * 0.06,
              glyphIndex(pick(['#', '%', 'o', '='])),
              [tint[0] * 0.75, tint[1] * 0.7, tint[2] * 0.72],
              0.03,
              8,
              i,
            );
        }
      } else if (currentLevel().decoCell.get(i) && must(currentLevel().decoCell.get(i)).k === 'carpet') {
        // 敷物のマスには、床の物を置かない
      } else if (currentLevel().vaultCell[i] && !cave) {
        // mosaic floor: a fixed pattern marks vault ground as built, not natural
        const vs = nth(VAULTS, nth(currentLevel().vaultCell, i) - 1);
        for (let a = 0; a < 3; a++)
          for (let bb = 0; bb < 3; bb++) {
            const gx = cx * 3 + a,
              gz = cz * 3 + bb,
              ch = (gx + gz) % 2 ? '.' : gx % 3 === 1 && gz % 3 === 1 ? '*' : '+';
            push(
              (cx + (a + 0.5) / 3) * CELL,
              0.02,
              (cz + (bb + 0.5) / 3) * CELL,
              -Math.PI / 2,
              0,
              0.5,
              glyphIndex(ch),
              nth(vs.wcol, 0) * 0.5,
              nth(vs.wcol, 1) * 0.5,
              nth(vs.wcol, 2) * 0.5,
              ch === '*' ? 0.14 : 0.05,
              1,
              i,
              0,
              1,
              0,
            );
          }
      } else {
        for (let a = 0; a < 3; a++)
          for (let bb = 0; bb < 3; bb++) {
            rand(); // 前はここで文字を選んでいた（文字は、受けた光の強さでシェーダーが選ぶ）。後に続く物の並びをずらさないように、引くだけ引く
            const v = 0.7 + rand() * 0.5;
            push(
              (cx + (a + 0.5) / 3) * CELL + randomRange(-0.12, 0.12),
              0.02,
              (cz + (bb + 0.5) / 3) * CELL + randomRange(-0.12, 0.12),
              -Math.PI / 2,
              (Math.floor(rand() * 4) * Math.PI) / 2,
              0.5,
              glyphIndex('.'),
              0.44 * v,
              0.44 * v,
              0.66 * v,
              0.02 + rand() * 0.025,
              9,
              i,
              0,
              1,
              0,
            );
          }
      }
      if (ti !== TILE_CHASM && !currentLevel().bridge[i] && (!liquid[i] || surface[i] === SF_ICE || surface[i] === SF_OBSIDIAN))
        fineFloor(i, floorFrom);
      if (surface[i] === SF_DEAD) {
        for (let j = 0; j < randomInt(3, 5); j++) {
          const sz = randomRange(0.3, 0.6);
          push(
            (cx + randomRange(0.1, 0.9)) * CELL,
            sz * 0.5,
            (cz + randomRange(0.1, 0.9)) * CELL,
            0,
            randomRange(0, Math.PI * 2),
            sz,
            glyphIndex(pick(['|', '/', '\\', ',', '"', 'Y'])),
            0.55,
            0.44,
            0.26,
            0.03,
            5,
            i,
            null,
            0,
            0,
          );
        }
      }
      if (surface[i] === SF_FOLIAGE || surface[i] === SF_FUNGFOR) {
        const fung = surface[i] === SF_FUNGFOR,
          gc: readonly number[] | null = fung
            ? pick([
                [0.45, 0.95, 1.0],
                [0.7, 0.55, 1.0],
                [0.5, 1.0, 0.7],
              ])
            : null;
        for (let k = 0; k < 4; k++) {
          const x0 = (cx + 0.15 + rand() * 0.7) * CELL,
            z0 = (cz + 0.15 + rand() * 0.7) * CELL,
            hgt = fung ? randomRange(1.5, 2.4) : randomRange(1.3, 2.0);
          for (let y = 0.2; y < hgt; y += 0.42) {
            const top = y + 0.42 >= hgt;
            const ch = fung ? (top ? pick(['^', 'n', '*']) : '|') : top ? pick(['"', 'Y', '*']) : pick(['|', '(', ')', '/', '\\']);
            const c = fung ? (top ? must(gc) : [0.55, 0.6, 0.62]) : top ? [0.55, 0.95, 0.45] : [0.35, 0.7, 0.3];
            pushX(x0, y, z0, top ? 0.32 : 0.28, glyphIndex(ch), c, fung ? (top ? 0.45 : 0.05) : 0.03, 13, i);
          }
        }
      }
      if (currentLevel().glyph[i]) {
        for (let a = 0; a < 3; a++)
          for (let bb = 0; bb < 3; bb++) {
            const ch = (a + bb) % 2 ? 'o' : a === 1 && bb === 1 ? '*' : '+';
            push(
              (cx + (a + 0.5) / 3) * CELL,
              0.05,
              (cz + (bb + 0.5) / 3) * CELL,
              -Math.PI / 2,
              0,
              0.5,
              glyphIndex(ch),
              1.0,
              0.9,
              0.6,
              0.32,
              7,
              i,
              0,
              1,
              0,
            );
          }
      }
      if (surface[i] === SF_BRIM) {
        for (let a = 0; a < 3; a++)
          for (let bb = 0; bb < 3; bb++) {
            const v = 0.8 + rand() * 0.4;
            push(
              (cx + (a + 0.5) / 3) * CELL + randomRange(-0.1, 0.1),
              0.04,
              (cz + (bb + 0.5) / 3) * CELL + randomRange(-0.1, 0.1),
              -Math.PI / 2,
              randomRange(0, 6.28),
              0.5,
              glyphIndex(pick(['*', '%', ':', '*'])),
              1.0 * v,
              0.82 * v,
              0.3 * v,
              0.1,
              1,
              i,
              0,
              1,
              0,
            );
          }
      }
      if (surface[i] === SF_MUD) {
        for (let a = 0; a < 3; a++)
          for (let bb = 0; bb < 3; bb++) {
            const v = 0.7 + rand() * 0.4;
            push(
              (cx + (a + 0.5) / 3) * CELL + randomRange(-0.1, 0.1),
              0.03,
              (cz + (bb + 0.5) / 3) * CELL + randomRange(-0.1, 0.1),
              -Math.PI / 2,
              0,
              0.55,
              glyphIndex(pick(['~', '=', '.', '~'])),
              0.5 * v,
              0.36 * v,
              0.2 * v,
              0.02,
              1,
              i,
              0,
              1,
              0,
            );
          }
      }
      if (surface[i] === SF_HAY) {
        for (let k = 0; k < 7; k++) {
          const x0 = (cx + 0.1 + rand() * 0.8) * CELL,
            z0 = (cz + 0.1 + rand() * 0.8) * CELL;
          pushX(x0, 0.18, z0, 0.3, glyphIndex(pick(['"', '/', '\\', ','])), [0.95, 0.8, 0.4], 0.04, 5, i);
        }
      }
      if (surface[i] === SF_GRASS || surface[i] === SF_LUMEN) {
        const glow = surface[i] === SF_LUMEN,
          c: Color = glow
            ? th && (th.k === 'emerald' || th.k === 'fungal' || th.k === 'lake')
              ? th.col
              : [0.4, 0.95, 0.85]
            : [0.35, 0.85, 0.5],
          k = randomInt(3, 6);
        for (let j = 0; j < k; j++) {
          const sz = randomRange(0.28, 0.55);
          push(
            (cx + randomRange(0.1, 0.9)) * CELL,
            sz * 0.5,
            (cz + randomRange(0.1, 0.9)) * CELL,
            0,
            randomRange(0, Math.PI * 2),
            sz,
            glyphIndex(pick(['"', '"', ',', "'", ';', 'v', 'Y'])),
            c[0],
            c[1],
            c[2],
            glow ? randomRange(0.2, 0.5) : randomRange(0.03, 0.08),
            5,
            i,
            null,
            0,
            0,
          );
        }
      }
      if (cave && must(th).k !== 'cathedral' && c0 > 4.5 && rand() < 0.08) {
        const x0 = (cx + randomRange(0.25, 0.75)) * CELL,
          z0 = (cz + randomRange(0.25, 0.75)) * CELL,
          len = randomRange(1.0, Math.min(4.2, c0 - 2.4)),
          rock: Color = [tint[0] * 0.9, tint[1] * 0.9, tint[2] * 0.9];
        for (let y = c0 + 0.2; y > c0 - len; y -= 0.3) {
          const f = (c0 - y) / len;
          pushX(x0, y, z0, 0.44 * (1 - f * 0.5), glyphIndex('|'), rock, 0.03, 8, i);
        }
        pushX(x0, c0 - len - 0.1, z0, 0.24, glyphIndex("'"), must(th).col, 0.7, 7, i);
      }
      if (cave && ti === TILE_FLOOR && !liquid[i] && rand() < 0.03) {
        const x0 = (cx + randomRange(0.25, 0.75)) * CELL,
          z0 = (cz + randomRange(0.25, 0.75)) * CELL,
          len = randomRange(0.6, 2.2),
          rock: Color = [tint[0] * 0.85, tint[1] * 0.85, tint[2] * 0.85];
        for (let y = 0.15; y < len; y += 0.28) {
          const f = y / len;
          pushX(x0, y, z0, 0.44 * (1 - f * 0.55), glyphIndex('^'), rock, 0.03, 8, i);
        }
      }
    }
  // crystal formations: leaning prisms of glyphs that glow and refract
  for (let i = 0; i < CELL_COUNT; i++) {
    if (tile[i] !== TILE_CRYSTAL) continue;
    const cx = i % MAP_WIDTH,
      cz = (i / MAP_WIDTH) | 0,
      ri = nth(roomOf, i),
      th = ri >= 0 ? nth(rooms, ri).theme : null;
    const col = currentLevel().xtalCol.get(i) || [0.6, 0.85, 1.0],
      top = Math.max(1.3, Math.min(nth(ceil, i) - 0.8, th && th.k === 'crystal' ? 6 : 3.2));
    for (let a = 0; a < 2; a++)
      for (let bb = 0; bb < 2; bb++)
        push(
          (cx + (a + 0.5) / 2) * CELL,
          0.03,
          (cz + (bb + 0.5) / 2) * CELL,
          -Math.PI / 2,
          randomRange(0, 6.28),
          0.5,
          glyphIndex(pick(['.', ':', '*'])),
          nth(col, 0) * 0.5,
          nth(col, 1) * 0.5,
          nth(col, 2) * 0.5,
          0.15,
          11,
          i,
          0,
          1,
          0,
        );
    for (let sN = randomInt(3, 5), sh = 0; sh < sN; sh++) {
      const bx = (cx + randomRange(0.15, 0.85)) * CELL,
        bz = (cz + randomRange(0.15, 0.85)) * CELL,
        H = randomRange(1.0, top),
        lx = randomRange(-0.4, 0.4),
        lz = randomRange(-0.4, 0.4);
      for (let y = 0.12; y < H; y += 0.26) {
        const f = y / H,
          tip = y + 0.26 >= H;
        pushX(
          bx + lx * f,
          y,
          bz + lz * f,
          tip ? 0.3 : 0.38 * (1 - f * 0.4),
          glyphIndex(tip ? '^' : pick(['|', '|', '!', ':', 'I'])),
          col,
          tip ? randomRange(0.9, 1.4) : randomRange(0.25, 0.55),
          11,
          i,
        );
      }
      pushX(bx - 0.14, 0.15, bz, 0.3, glyphIndex('/'), col, 0.3, 11, i);
      pushX(bx + 0.14, 0.15, bz, 0.3, glyphIndex('\\'), col, 0.3, 11, i);
    }
  }
  // giant mushrooms in the fungal forest
  rooms.forEach((r) => {
    for (const i of r.mush || []) {
      const gi = !!r.giant,
        S = gi ? randomRange(1.8, 2.6) : 1;
      const x0 = ((i % MAP_WIDTH) + 0.5) * CELL,
        z0 = (((i / MAP_WIDTH) | 0) + 0.5) * CELL,
        H = gi
          ? randomRange(4.5, Math.max(5, Math.min(11, nth(ceil, i) - 1.5)))
          : randomRange(2.2, Math.max(2.4, Math.min(5, nth(ceil, i) - 1.2))),
        c = gi
          ? pick<readonly number[]>([must(r.theme).col, [0.45, 0.8, 1.0], [0.9, 0.6, 1.0]])
          : pick<readonly number[]>([must(r.theme).col, [0.3, 0.9, 1.0], [0.7, 1.0, 0.35]]);
      const stems: [number, number][] = gi
        ? [
            [0, 0],
            [0.22, 0],
            [-0.11, 0.19],
            [-0.11, -0.19],
          ]
        : [[0, 0]];
      for (const [sx, sz] of stems)
        for (let y = 0.2; y < H; y += 0.3)
          pushX(x0 + sx, y, z0 + sz, gi ? 0.42 : 0.36, glyphIndex(pick(['|', 'I', '|', '!'])), [0.62, 0.78, 0.72], 0.05, 0, i);
      const ring = (rad: number, y: number, n: number, set: string[], em: [number, number]) => {
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + y,
            nx = Math.cos(a),
            nz = Math.sin(a);
          push(
            x0 + nx * rad,
            y,
            z0 + nz * rad,
            0,
            Math.atan2(nx, nz),
            0.42 * (gi ? 1.3 : 1),
            glyphIndex(pick(set)),
            nth(c, 0),
            nth(c, 1),
            nth(c, 2),
            randomRange(em[0], em[1]),
            7,
            i,
            nx,
            0,
            nz,
          );
        }
      };
      ring(0.95 * S, H - 0.05, Math.round(14 * S), ['^', 'n', '~', '*', 'n'], [0.45, 0.8]);
      ring(0.6 * S, H + 0.25 * S, Math.round(9 * S), ['^', 'n', '*'], [0.5, 0.9]);
      if (gi) ring(0.3 * S, H + 0.45 * S, 7, ['^', '*'], [0.6, 1.0]);
      for (let k = 0; k < Math.round(10 * S * S); k++) {
        const a = k * 2.399,
          rr = Math.sqrt((k + 0.5) / (10 * S * S)) * 0.9 * S;
        push(
          x0 + Math.cos(a) * rr,
          H - 0.12,
          z0 + Math.sin(a) * rr,
          Math.PI / 2,
          randomRange(0, 6.28),
          0.32 * (gi ? 1.2 : 1),
          glyphIndex(pick(['.', "'", '|', ':'])),
          nth(c, 0),
          nth(c, 1),
          nth(c, 2),
          randomRange(0.3, 0.6),
          7,
          i,
          0,
          -1,
          0,
        );
      }
    }
  });
  // ---- Brogue-style "machines": small set pieces that tell a story
  rooms.forEach((r) => {
    const md = r.mdata;
    if (!md) return;
    const cxy = (i: number): [number, number] => [((i % MAP_WIDTH) + 0.5) * CELL, (((i / MAP_WIDTH) | 0) + 0.5) * CELL];
    const stone: Color = [0.62, 0.6, 0.78];
    if (md.type === 'camp') {
      const [fx, fz] = cxy(must(md.fire));
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        pushX(
          fx + Math.cos(a) * 0.45,
          0.12,
          fz + Math.sin(a) * 0.45,
          0.26,
          glyphIndex(pick(['o', '0', 'o'])),
          stone,
          0.03,
          8,
          must(md.fire),
        );
      }
      for (let k = 0; k < 6; k++)
        push(
          fx + randomRange(-0.3, 0.3),
          0.03,
          fz + randomRange(-0.3, 0.3),
          -Math.PI / 2,
          randomRange(0, 6.28),
          0.3,
          glyphIndex(pick(['.', ',', '`'])),
          0.5,
          0.32,
          0.2,
          0.15,
          7,
          must(md.fire),
          0,
          1,
          0,
        );
      for (const b of must(md.beds)) {
        const [bx, bz] = cxy(b),
          yaw = rand() < 0.5 ? 0 : Math.PI / 2,
          ca = Math.cos(yaw),
          sa = Math.sin(yaw);
        for (let u = 0; u < 4; u++)
          for (let v = 0; v < 2; v++) {
            const lx = (u - 1.5) * 0.32,
              lz = (v - 0.5) * 0.32;
            push(
              bx + lx * ca + lz * sa,
              0.05,
              bz - lx * sa + lz * ca,
              -Math.PI / 2,
              yaw,
              0.36,
              glyphIndex(u === 0 ? '0' : pick(['=', '~', '='])),
              0.55,
              0.28,
              0.24,
              0.03,
              1,
              b,
              0,
              1,
              0,
            );
          }
      }
      for (const b of must(md.bones)) {
        const [bx, bz] = cxy(b);
        for (let k = 0; k < 5; k++)
          push(
            bx + randomRange(-0.6, 0.6),
            0.04,
            bz + randomRange(-0.6, 0.6),
            -Math.PI / 2,
            randomRange(0, 6.28),
            0.34,
            glyphIndex(pick(['%', ',', "'", '%', '-'])),
            0.85,
            0.82,
            0.7,
            0.05,
            1,
            b,
            0,
            1,
            0,
          );
        pushX(bx + randomRange(-0.3, 0.3), 0.16, bz + randomRange(-0.3, 0.3), 0.3, glyphIndex('0'), [0.85, 0.82, 0.7], 0.06, 1, b);
      }
    } else if (md.type === 'altar') {
      const [ax, az] = cxy(must(md.altar));
      for (let k = 0; k < 20; k++) {
        const a = (k / 20) * Math.PI * 2;
        push(
          ax + Math.cos(a) * 1.5,
          0.03,
          az + Math.sin(a) * 1.5,
          -Math.PI / 2,
          -a,
          0.36,
          glyphIndex(pick(RUNESET)),
          1.0,
          0.8,
          0.4,
          0.6,
          4,
          must(md.altar),
          0,
          1,
          0,
        );
      }
      const W2 = 0.6,
        D2 = 0.38,
        H2 = 0.9;
      for (const [nx, nz, hw] of [
        [0, 1, W2],
        [0, -1, W2],
        [1, 0, D2],
        [-1, 0, D2],
      ] as const) {
        const yaw = Math.atan2(nx, nz),
          tX = Math.cos(yaw),
          tZ = -Math.sin(yaw),
          px = ax + nx * (nz ? D2 : W2),
          pz = az + nz * (nz ? D2 : W2);
        const cols = Math.max(2, Math.round((hw * 2) / 0.3));
        for (let row = 0; row < 3; row++)
          for (let col = 0; col < cols; col++) {
            const u = (col + 0.5) * ((hw * 2) / cols) - hw;
            push(
              px + tX * u,
              0.15 + row * 0.3,
              pz + tZ * u,
              0,
              yaw,
              0.32,
              glyphIndex(row === 2 ? '=' : '#'),
              stone[0],
              stone[1],
              stone[2],
              0.04,
              8,
              must(md.altar),
              nx,
              0,
              nz,
            );
          }
      }
      for (let u = 0; u < 4; u++)
        for (let v = 0; v < 3; v++)
          push(
            ax + (u - 1.5) * 0.3,
            H2,
            az + (v - 1) * 0.24,
            -Math.PI / 2,
            0,
            0.3,
            glyphIndex('='),
            stone[0],
            stone[1],
            stone[2],
            0.05,
            8,
            must(md.altar),
            0,
            1,
            0,
          );
    } else if (md.type === 'library') {
      for (const sh of must(md.shelves)) {
        const [sx, sz] = cxy(sh.i),
          nx = -sh.dx,
          nz = -sh.dz,
          yaw = Math.atan2(nx, nz),
          tX = Math.cos(yaw),
          tZ = -Math.sin(yaw);
        const bx = sx + sh.dx * 0.62,
          bz = sz + sh.dz * 0.62;
        for (let row = 0; row < 8; row++)
          for (let col = 0; col < 6; col++) {
            const u = (col + 0.5) * (1.9 / 6) - 0.95,
              y = 0.18 + row * 0.34,
              shelf = row % 3 === 0;
            let ch = shelf ? '=' : pick(['[', ']', '|', 'I', '!', '[', ']']),
              c: readonly number[] = shelf
                ? [0.55, 0.38, 0.25]
                : pick([
                    [0.75, 0.3, 0.25],
                    [0.3, 0.45, 0.8],
                    [0.35, 0.65, 0.4],
                    [0.7, 0.55, 0.3],
                    [0.55, 0.35, 0.65],
                  ]),
              em = 0.035,
              kind = 1;
            if (!shelf && rand() < 0.05) {
              ch = '?';
              c = [0.75, 0.6, 1.0];
              em = 0.7;
              kind = 7;
            }
            push(bx + tX * u, y, bz + tZ * u, 0, yaw, 0.34, glyphIndex(ch), nth(c, 0), nth(c, 1), nth(c, 2), em, kind, sh.i, nx, 0, nz);
          }
      }
      for (const i of must(md.pages)) {
        const [px, pz] = cxy(i);
        push(
          px + randomRange(-0.7, 0.7),
          0.03,
          pz + randomRange(-0.7, 0.7),
          -Math.PI / 2,
          randomRange(0, 6.28),
          0.3,
          glyphIndex(pick(['?', '=', '~'])),
          0.8,
          0.75,
          0.95,
          0.12,
          1,
          i,
          0,
          1,
          0,
        );
      }
    } else if (md.type === 'crypt') {
      for (const tb of must(md.tombs)) {
        const [tx, tz] = cxy(tb.i),
          yaw = tb.yaw,
          tX = Math.cos(yaw),
          tZ = -Math.sin(yaw),
          nx = Math.sin(yaw),
          nz = Math.cos(yaw);
        const rows = [
          ['.', '-', '.'],
          ['|', 'R', '|'],
          ['|', 'I', '|'],
          ['|', 'P', '|'],
        ];
        rows.forEach((rw, ri2) =>
          rw.forEach((ch, ci) => {
            const u = (ci - 1) * 0.28,
              y = 1.25 - ri2 * 0.3;
            push(
              tx + tX * u,
              y,
              tz + tZ * u,
              0,
              yaw,
              0.34,
              glyphIndex(ch),
              0.7,
              0.74,
              0.95,
              ci === 1 && ri2 > 0 ? 0.32 : 0.09,
              ci === 1 && ri2 > 0 ? 7 : 1,
              tb.i,
              nx,
              0,
              nz,
            );
          }),
        );
        for (let k = 0; k < 6; k++)
          push(
            tx + nx * randomRange(0.3, 0.8) + tX * randomRange(-0.3, 0.3),
            0.04,
            tz + nz * randomRange(0.3, 0.8) + tZ * randomRange(-0.3, 0.3),
            -Math.PI / 2,
            randomRange(0, 6.28),
            0.3,
            glyphIndex(pick(['~', '.', ',', 'o'])),
            0.45,
            0.48,
            0.62,
            0.04,
            1,
            tb.i,
            0,
            1,
            0,
          );
      }
    } else if (md.type === 'statues') {
      const form = statueForm('room', r.cells[0] ?? 0);
      for (const si of must(md.statues)) {
        const [sx, sz] = cxy(si),
          sc = 1.35;
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2,
            nx = Math.cos(a),
            nz = Math.sin(a);
          push(
            sx + nx * 0.5,
            0.12,
            sz + nz * 0.5,
            0,
            Math.atan2(nx, nz),
            0.3,
            glyphIndex('='),
            stone[0],
            stone[1],
            stone[2],
            0.04,
            8,
            si,
            nx,
            0,
            nz,
          );
          push(
            sx + nx * 0.45,
            0.36,
            sz + nz * 0.45,
            0,
            Math.atan2(nx, nz),
            0.3,
            glyphIndex('#'),
            stone[0],
            stone[1],
            stone[2],
            0.04,
            8,
            si,
            nx,
            0,
            nz,
          );
        }
        for (const pnt of form) {
          if (pnt.part === 'core') continue;
          pushX(
            sx + pnt.x * sc,
            0.45 + pnt.y * sc,
            sz + pnt.z * sc,
            pnt.s * sc * 1.25,
            glyphIndex(pick(['&', '#', '%', '&'])),
            stone,
            0.07,
            8,
            si,
          );
        }
        pushX(sx, 0.45 + 1.52 * sc, sz, 0.5, glyphIndex('&'), [0.7, 0.68, 0.9], 0.05, 8, si);
      }
    }
  });
  // roofs over houses in tall halls (the town): a ceiling inside, a roof outside
  for (let i = 0; i < CELL_COUNT; i++) {
    if (!currentLevel().vaultCell[i] || tile[i] === TILE_WALL || (ceil[i] ?? NaN) < 5) continue;
    const vs = nth(VAULTS, nth(currentLevel().vaultCell, i) - 1);
    if (!vs.roof) continue;
    const cx = i % MAP_WIDTH,
      cz = (i / MAP_WIDTH) | 0;
    for (let a = 0; a < 2; a++)
      for (let bb = 0; bb < 2; bb++) {
        const x = (cx + (a + 0.5) / 2) * CELL,
          z = (cz + (bb + 0.5) / 2) * CELL;
        push(x, VAULT_WALL_H - 0.02, z, Math.PI / 2, 0, 0.6, glyphIndex(pick(['.', ':', '='])), 0.5, 0.45, 0.42, 0.03, 8, i, 0, -1, 0);
        push(
          x,
          VAULT_WALL_H + 0.04,
          z,
          -Math.PI / 2,
          (a + bb) % 2 ? 0 : Math.PI / 2,
          0.62,
          glyphIndex(pick(['=', '#', '='])),
          nth(vs.wcol, 0) * 0.6,
          nth(vs.wcol, 1) * 0.55,
          nth(vs.wcol, 2) * 0.5,
          0.04,
          8,
          i,
          0,
          1,
          0,
        );
      }
  }
  // 大広間の天井に、同じ間を空けて並ぶ灯（光るだけで、まわりは照らさない。乱数は引かない）
  if (currentLevel().stratum.k === 'bigroom')
    for (let i = 0; i < CELL_COUNT; i++) {
      const cx = i % MAP_WIDTH,
        cz = (i / MAP_WIDTH) | 0,
        h = ceil[i] ?? 0;
      if (tile[i] === TILE_WALL || h < 9 || cx % 3 || cz % 3) continue;
      const x = (cx + 0.5) * CELL,
        z = (cz + 0.5) * CELL,
        y = h - 2.2,
        c: Color = (cx + cz) % 2 ? [1.0, 0.74, 0.4] : [0.72, 0.7, 1.0];
      for (let k = 0; k < 4; k++) pushX(x, y + 0.5 + k * 0.45, z, 0.22, glyphIndex('|'), [0.5, 0.45, 0.42], 0.06, 8, i);
      pushX(x, y, z, 0.7, glyphIndex('*'), c, 3.2, 0, i);
    }
  // fortress furniture: stone tables and anvils
  rooms.forEach((r) => {
    for (const i of r.tables || []) {
      const x0 = ((i % MAP_WIDTH) + 0.5) * CELL,
        z0 = (((i / MAP_WIDTH) | 0) + 0.5) * CELL,
        st: Color = [0.72, 0.6, 0.48];
      for (const [lx, lz] of [
        [-0.6, -0.6],
        [0.6, -0.6],
        [-0.6, 0.6],
        [0.6, 0.6],
      ] as const)
        for (let y = 0.15; y < 0.8; y += 0.25) pushX(x0 + lx, y, z0 + lz, 0.24, glyphIndex('|'), st, 0.03, 8, i);
      for (let a = 0; a < 3; a++)
        for (let bb = 0; bb < 3; bb++)
          push(
            x0 + (a - 1) * 0.5,
            0.86,
            z0 + (bb - 1) * 0.5,
            -Math.PI / 2,
            0,
            0.52,
            glyphIndex(a === 1 && bb === 1 ? 'o' : '='),
            st[0],
            st[1],
            st[2],
            0.04,
            8,
            i,
            0,
            1,
            0,
          );
    }
    for (const i of r.anvils || []) {
      const x0 = ((i % MAP_WIDTH) + 0.5) * CELL,
        z0 = (((i / MAP_WIDTH) | 0) + 0.5) * CELL,
        ir: Color = [0.55, 0.55, 0.62];
      pushX(x0, 0.2, z0, 0.4, glyphIndex('#'), ir, 0.03, 8, i);
      pushX(x0, 0.48, z0, 0.34, glyphIndex('I'), ir, 0.03, 8, i);
      pushX(x0, 0.74, z0, 0.5, glyphIndex('T'), ir, 0.05, 8, i);
    }
  });
  // caps on low vault walls standing in tall halls, and vault carpets
  for (let i = 0; i < CELL_COUNT; i++) {
    if (tile[i] !== TILE_WALL || !currentLevel().vaultCell[i]) continue;
    let ref = -1,
      hi = 0;
    for (const d of CARDINAL_DIRECTIONS) {
      const j = i + nth(d, 0) + nth(d, 1) * MAP_WIDTH;
      if (j >= 0 && j < CELL_COUNT && tile[j] !== TILE_WALL) {
        if (nth(ceil, j) > hi) {
          hi = nth(ceil, j);
          ref = j;
        }
      }
    }
    if (ref < 0 || hi < 5) continue;
    const vs = nth(VAULTS, nth(currentLevel().vaultCell, i) - 1),
      cx = i % MAP_WIDTH,
      cz = (i / MAP_WIDTH) | 0;
    for (let a = 0; a < 3; a++)
      for (let bb = 0; bb < 3; bb++)
        push(
          (cx + (a + 0.5) / 3) * CELL,
          VAULT_WALL_H + 0.02,
          (cz + (bb + 0.5) / 3) * CELL,
          -Math.PI / 2,
          0,
          0.6,
          glyphIndex(nth(vs.wall, (a + bb) % vs.wall.length)),
          nth(vs.wcol, 0) * 0.7,
          nth(vs.wcol, 1) * 0.7,
          nth(vs.wcol, 2) * 0.7,
          0.06,
          8,
          ref,
          0,
          1,
          0,
        );
  }
  rooms.forEach((r) => {
    const set = new Set(r.vcarpet || []);
    for (const i of r.vcarpet || []) {
      const x0 = ((i % MAP_WIDTH) + 0.5) * CELL,
        z0 = (((i / MAP_WIDTH) | 0) + 0.5) * CELL;
      for (let a = 0; a < 4; a++)
        for (let bb = 0; bb < 4; bb++) {
          const lx = ((a + 0.5) / 4) * CELL - CELL / 2,
            lz = ((bb + 0.5) / 4) * CELL - CELL / 2;
          const ex = (a === 0 && !set.has(i - 1)) || (a === 3 && !set.has(i + 1)),
            ez = (bb === 0 && !set.has(i - MAP_WIDTH)) || (bb === 3 && !set.has(i + MAP_WIDTH)),
            border = ex || ez;
          const ch = border ? '=' : (a + bb) % 2 ? '+' : '*',
            c: Color = border ? [1.0, 0.78, 0.35] : (a + bb) % 2 ? [0.85, 0.22, 0.3] : [0.55, 0.3, 0.85];
          push(
            x0 + lx,
            0.03,
            z0 + lz,
            -Math.PI / 2,
            border && ez ? 0 : Math.PI / 2,
            0.48,
            glyphIndex(ch),
            c[0],
            c[1],
            c[2],
            0.06,
            1,
            i,
            0,
            1,
            0,
          );
        }
    }
  });
  // statues and altars drawn into vaults
  rooms.forEach((r) => {
    const stone: Color = [0.62, 0.6, 0.78];
    for (const si of r.vstat || []) {
      const sx = ((si % MAP_WIDTH) + 0.5) * CELL,
        sz = (((si / MAP_WIDTH) | 0) + 0.5) * CELL,
        sc = 1.35;
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2,
          nx = Math.cos(a),
          nz = Math.sin(a);
        push(
          sx + nx * 0.5,
          0.12,
          sz + nz * 0.5,
          0,
          Math.atan2(nx, nz),
          0.3,
          glyphIndex('='),
          stone[0],
          stone[1],
          stone[2],
          0.04,
          8,
          si,
          nx,
          0,
          nz,
        );
        push(
          sx + nx * 0.45,
          0.36,
          sz + nz * 0.45,
          0,
          Math.atan2(nx, nz),
          0.3,
          glyphIndex('#'),
          stone[0],
          stone[1],
          stone[2],
          0.04,
          8,
          si,
          nx,
          0,
          nz,
        );
      }
      for (const pnt of statueForm('vault', si)) {
        if (pnt.part === 'core') continue;
        pushX(
          sx + pnt.x * sc,
          0.45 + pnt.y * sc,
          sz + pnt.z * sc,
          pnt.s * sc * 1.25,
          glyphIndex(pick(['&', '#', '%', '&'])),
          stone,
          0.07,
          8,
          si,
        );
      }
      pushX(sx, 0.45 + 1.52 * sc, sz, 0.5, glyphIndex('&'), [0.7, 0.68, 0.9], 0.06, 8, si);
    }
    for (const ai of r.valtar || []) {
      const ax = ((ai % MAP_WIDTH) + 0.5) * CELL,
        az = (((ai / MAP_WIDTH) | 0) + 0.5) * CELL;
      for (let y = 0.15; y < 0.95; y += 0.28)
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2,
            nx = Math.cos(a),
            nz = Math.sin(a);
          push(
            ax + nx * 0.5,
            y,
            az + nz * 0.5,
            0,
            Math.atan2(nx, nz),
            0.32,
            glyphIndex(y > 0.7 ? '=' : '#'),
            stone[0],
            stone[1],
            stone[2],
            0.05,
            8,
            ai,
            nx,
            0,
            nz,
          );
        }
      for (let u = 0; u < 3; u++)
        for (let w = 0; w < 3; w++)
          push(
            ax + (u - 1) * 0.3,
            0.95,
            az + (w - 1) * 0.3,
            -Math.PI / 2,
            0,
            0.3,
            glyphIndex('='),
            stone[0],
            stone[1],
            stone[2],
            0.05,
            8,
            ai,
            0,
            1,
            0,
          );
    }
  });
  // the beast's lair: bones and old remains scattered around
  rooms.forEach((r) => {
    if (!r.lair) return;
    for (const i of r.cells.filter(() => rand() < 0.12)) {
      if (liquid[i]) continue;
      const x0 = ((i % MAP_WIDTH) + 0.5) * CELL,
        z0 = (((i / MAP_WIDTH) | 0) + 0.5) * CELL;
      for (let k = 0; k < 4; k++)
        push(
          x0 + randomRange(-0.7, 0.7),
          0.04,
          z0 + randomRange(-0.7, 0.7),
          -Math.PI / 2,
          randomRange(0, 6.28),
          0.36,
          glyphIndex(pick(['%', ',', "'", '-', '%'])),
          0.85,
          0.8,
          0.68,
          0.05,
          1,
          i,
          0,
          1,
          0,
        );
      if (rand() < 0.4)
        pushX(x0 + randomRange(-0.4, 0.4), 0.18, z0 + randomRange(-0.4, 0.4), 0.34, glyphIndex('0'), [0.85, 0.8, 0.68], 0.05, 1, i);
    }
  });
  // colossi in ruined plazas
  rooms.forEach((r) => {
    if (r.colossus === undefined) return;
    const c = r.colossus,
      sx = ((c % MAP_WIDTH) + 0.5) * CELL,
      sz = (((c / MAP_WIDTH) | 0) + 0.5) * CELL,
      sc = Math.min(3.4, (nth(ceil, c) - 1.4) / 2.1),
      stone: Color = [0.66, 0.64, 0.8],
      col = must(r.theme).col;
    for (const [rad, y, ch] of [
      [1.5, 0.15, '#'],
      [1.35, 0.45, '='],
      [1.2, 0.75, '#'],
    ] as const)
      for (let k = 0; k < 22; k++) {
        const a = (k / 22) * Math.PI * 2,
          nx = Math.cos(a),
          nz = Math.sin(a);
        push(
          sx + nx * rad,
          y,
          sz + nz * rad,
          0,
          Math.atan2(nx, nz),
          0.36,
          glyphIndex(ch),
          stone[0],
          stone[1],
          stone[2],
          0.05,
          8,
          c,
          nx,
          0,
          nz,
        );
      }
    for (const pnt of statueForm('colossus', c)) {
      if (pnt.part === 'core') continue;
      pushX(
        sx + pnt.x * sc,
        0.9 + pnt.y * sc,
        sz + pnt.z * sc,
        pnt.s * sc * 1.25,
        glyphIndex(pick(['&', '#', '%', '&', '='])),
        stone,
        0.05,
        8,
        c,
      );
    }
    for (const ex of [-0.07, 0.07])
      push(sx + ex * sc, 0.9 + 1.56 * sc, sz + 0.17 * sc, 0, 0, 0.22 * sc, glyphIndex('*'), col[0], col[1], col[2], 1.1, 7, c, 0, 0, 1);
  });
  // remnant carpets, dismal rooms, idyll ferns, bloodwort stalks, steam vents
  rooms.forEach((r) => {
    const md = r.mdata;
    if (!md) return;
    const cxy = (i: number): [number, number] => [((i % MAP_WIDTH) + 0.5) * CELL, (((i / MAP_WIDTH) | 0) + 0.5) * CELL];
    if (md.type === 'remnant') {
      const set = new Set(md.carpet);
      for (const i of must(md.carpet)) {
        const [x0, z0] = cxy(i);
        for (let a = 0; a < 4; a++)
          for (let bb = 0; bb < 4; bb++) {
            const lx = ((a + 0.5) / 4) * CELL - CELL / 2,
              lz = ((bb + 0.5) / 4) * CELL - CELL / 2;
            const edgeX = (a === 0 && !set.has(i - 1)) || (a === 3 && !set.has(i + 1)),
              edgeZ = (bb === 0 && !set.has(i - MAP_WIDTH)) || (bb === 3 && !set.has(i + MAP_WIDTH));
            const border = edgeX || edgeZ,
              ch = border ? '=' : (a + bb) % 2 ? '+' : '*',
              c: Color = border ? [1.0, 0.78, 0.35] : (a + bb) % 2 ? [0.85, 0.22, 0.3] : [0.55, 0.3, 0.85];
            push(
              x0 + lx,
              0.03,
              z0 + lz,
              -Math.PI / 2,
              border && edgeZ ? 0 : Math.PI / 2,
              0.48,
              glyphIndex(ch),
              c[0],
              c[1],
              c[2],
              0.06,
              1,
              i,
              0,
              1,
              0,
            );
          }
      }
      const form = statueForm('room', r.cells[0] ?? 0),
        stone: Color = [0.62, 0.6, 0.78];
      for (const si of must(md.inert)) {
        const [sx, sz] = cxy(si);
        for (const pnt of form) {
          if (pnt.part === 'core') continue;
          pushX(sx + pnt.x * 1.3, 0.3 + pnt.y * 1.3, sz + pnt.z * 1.3, pnt.s * 1.6, glyphIndex(pick(['&', '#', '%'])), stone, 0.06, 8, si);
        }
      }
    } else if (md.type === 'dismal') {
      for (const i of must(md.blood)) {
        const [x0, z0] = cxy(i);
        for (let k = 0; k < 7; k++)
          push(
            x0 + randomRange(-0.6, 0.6),
            0.035,
            z0 + randomRange(-0.6, 0.6),
            -Math.PI / 2,
            randomRange(0, 6.28),
            randomRange(0.35, 0.6),
            glyphIndex(pick(['~', ',', '.', '~'])),
            0.55,
            0.05,
            0.07,
            0.04,
            1,
            i,
            0,
            1,
            0,
          );
      }
      for (const i of must(md.bones2)) {
        const [x0, z0] = cxy(i);
        for (let k = 0; k < 5; k++)
          push(
            x0 + randomRange(-0.6, 0.6),
            0.04,
            z0 + randomRange(-0.6, 0.6),
            -Math.PI / 2,
            randomRange(0, 6.28),
            0.34,
            glyphIndex(pick(['%', ',', "'", '-'])),
            0.85,
            0.82,
            0.7,
            0.05,
            1,
            i,
            0,
            1,
            0,
          );
        pushX(x0 + randomRange(-0.3, 0.3), 0.16, z0 + randomRange(-0.3, 0.3), 0.3, glyphIndex('0'), [0.85, 0.82, 0.7], 0.06, 1, i);
      }
      for (const i of must(md.char)) {
        const [x0, z0] = cxy(i);
        for (let k = 0; k < 3; k++)
          pushX(
            x0 + randomRange(-0.5, 0.5),
            0.14 + k * 0.1,
            z0 + randomRange(-0.5, 0.5),
            0.3,
            glyphIndex(pick(['o', '0', '.'])),
            [0.3, 0.28, 0.3],
            0.02,
            8,
            i,
          );
      }
    } else if (md.type === 'bloodwort') {
      const [x0, z0] = cxy(must(md.plant));
      for (let y = 0.15; y < 1.4; y += 0.25)
        pushX(x0 + Math.sin(y * 3) * 0.06, y, z0, 0.3, glyphIndex('|'), [0.35, 0.6, 0.3], 0.05, 1, must(md.plant));
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2,
          h = 0.4 + k * 0.14;
        pushX(
          x0 + Math.cos(a) * 0.25,
          h,
          z0 + Math.sin(a) * 0.25,
          0.28,
          glyphIndex(pick(['"', 'v', '~'])),
          [0.3, 0.65, 0.3],
          0.06,
          5,
          must(md.plant),
        );
      }
    }
  });
  // collapsing floors: cracks now, a hidden shaft (kind 12) revealed when the floor gives way
  rooms.forEach((r) => {
    const md = r.mdata;
    if (!md || md.type !== 'collapse') return;
    // 支えた床もひびの入り方と、組み立てが使う乱数を保つ。落ちたマスだけ壁が見える。
    const cracks = must(md.cracks ?? md.pit);
    const pit = new Set(cracks);
    for (const i of cracks) {
      const cx = i % MAP_WIDTH,
        cz = (i / MAP_WIDTH) | 0;
      for (let k = 0; k < 4; k++)
        push(
          (cx + randomRange(0.15, 0.85)) * CELL,
          0.03,
          (cz + randomRange(0.15, 0.85)) * CELL,
          -Math.PI / 2,
          randomRange(0, 6.28),
          0.42,
          glyphIndex(pick(['/', '\\', 'x', '-'])),
          1.0,
          0.55,
          0.25,
          randomRange(0.12, 0.3),
          1,
          i,
          0,
          1,
          0,
        );
      for (const f of [
        [1, 0, -Math.PI / 2],
        [-1, 0, Math.PI / 2],
        [0, 1, Math.PI],
        [0, -1, 0],
      ] as const) {
        const j = (cz + f[1]) * MAP_WIDTH + cx + f[0];
        if (pit.has(j)) continue;
        const yaw = f[2],
          nX = -f[0],
          nZ = -f[1],
          tX = Math.cos(yaw),
          tZ = -Math.sin(yaw),
          pcx = (cx + 0.5 + f[0] * 0.5) * CELL,
          pcz = (cz + 0.5 + f[1] * 0.5) * CELL;
        for (let y = -0.2; y > -6.2; y -= 0.42)
          for (let col = 0; col < 5; col++) {
            const u = (col + 0.5) * 0.4 - CELL / 2,
              k2 = clamp(1 + y / 7, 0.2, 1);
            push(
              pcx + tX * u,
              y,
              pcz + tZ * u,
              0,
              yaw,
              0.44,
              glyphIndex(pick(['#', '%', '&', '8', ':'])),
              0.55 * k2,
              0.5 * k2,
              0.62 * k2,
              0.03,
              12,
              i,
              nX,
              0,
              nZ,
            );
          }
      }
      for (let a = 0; a < 2; a++)
        for (let bb = 0; bb < 2; bb++)
          push(
            (cx + (a + 0.5) / 2) * CELL,
            -6.2,
            (cz + (bb + 0.5) / 2) * CELL,
            -Math.PI / 2,
            randomRange(0, 6.28),
            0.7,
            glyphIndex(pick(['*', '.', '~'])),
            1.0,
            0.55,
            0.25,
            0.9,
            12,
            i,
            0,
            1,
            0,
          );
    }
  });
  // pillars (ordinary rooms)
  for (let i = 0; i < CELL_COUNT; i++) {
    if (tile[i] !== TILE_PILLAR) continue;
    const x0 = ((i % MAP_WIDTH) + 0.5) * CELL,
      z0 = (((i / MAP_WIDTH) | 0) + 0.5) * CELL,
      SEG = 12,
      rr = 0.38,
      ph = currentLevel().vaultCell[i] && nth(ceil, i) >= 5 ? 4.4 : nth(ceil, i);
    for (let k = 0; k < SEG; k++) {
      const a0 = (k / SEG) * Math.PI * 2,
        a1 = ((k + 1) / SEG) * Math.PI * 2;
      const ax = x0 + Math.cos(a0) * rr,
        az = z0 + Math.sin(a0) * rr,
        bx = x0 + Math.cos(a1) * rr,
        bz = z0 + Math.sin(a1) * rr;
      occ.push(ax, 0, az, bx, 0, bz, bx, ph, bz, ax, 0, az, bx, ph, bz, ax, ph, az);
    }
    const ys2: [number, number][] = [];
    for (let y = 0.22; y < Math.min(ph, CEILING_HEIGHT); y += 0.31) ys2.push([y, 11]);
    for (let y = CEILING_HEIGHT + 0.1; y < ph - 0.2; y += 0.5) ys2.push([y, 8]);
    for (let row = 0; row < ys2.length; row++) {
      const [y, nk] = nth(ys2, row);
      for (let k = 0; k < nk; k++) {
        const a = (k / nk) * Math.PI * 2 + row * 0.29,
          nx = Math.cos(a),
          nz = Math.sin(a),
          v = 0.75 + rand() * 0.4;
        push(
          x0 + nx * 0.48,
          y,
          z0 + nz * 0.48,
          0,
          Math.atan2(nx, nz),
          0.36,
          glyphIndex(pick(['|', '|', 'I', '!', 'l', '1', ':', '|'])),
          0.66 * v,
          0.64 * v,
          0.92 * v,
          0.035 + rand() * 0.03,
          6,
          i,
          nx,
          0,
          nz,
        );
      }
    }
    for (const yy of [0.1, ph - 0.12])
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2,
          nx = Math.cos(a),
          nz = Math.sin(a);
        push(x0 + nx * 0.62, yy, z0 + nz * 0.62, 0, Math.atan2(nx, nz), 0.34, glyphIndex('='), 0.7, 0.66, 0.95, 0.06, 6, i, nx, 0, nz);
      }
  }
  lightGlyphs(glyphWork, n);
  const fixedCount = n;
  const put: Inscribe = (x, y, z, yaw, size, ch, c, emis, ref) => {
    push(x, y, z, 0, yaw, size, glyphIndex(ch), c[0], c[1], c[2], emis, 14, ref, null, 0, 0);
  };
  // 図鑑は生き物を回して見るので、背景の旗やアーチを重ねない。
  if (currentLocation.showroomGen) setShafts([]);
  else
    withRandAt(levelSeed(), () => {
      frameDoors(currentLevel(), put);
      setShafts(buildScenery(currentLevel(), region, levelSeed(), put));
    });
  // 輪郭を作る自発光の文字には、ほかの灯りを重ねない。前の階の値を残さない。
  LI.fill(-1, fixedCount * 3, n * 3);
  LW.fill(0, fixedCount * 3, n * 3);
  buildChunks(glyphWork, n);
  const og = new THREE.BufferGeometry();
  og.setAttribute('position', new THREE.Float32BufferAttribute(occ, 3));
  noBounds(og);
  graphics.occlusionMesh = new THREE.Mesh(og, graphics.occlusionMaterial);
  graphics.occlusionMesh.renderOrder = -10;
  graphics.occlusionMesh.frustumCulled = false;
  must(graphics.scene).add(graphics.occlusionMesh);
  hudInfo.glyphCount = n;
  glyphWork = baseWork;
}
