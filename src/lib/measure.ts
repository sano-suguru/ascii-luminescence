// 測る描画：見たい物が、画面にどれだけ写り、手前の物にどれだけ隠されているかを、ゲームの描画そのもので数える（テスト用モードの __test.measure と、見る物を探す findPatches）。
// 同じカメラで、小さな絵に2回描く。A：全部を描き、見たい物だけ白・ほかは黒。B：見たい物だけを白で描く（ほかの物も、壁の向こうを隠す板も描かない）。
// 奥行きの比べはふだんの描画と同じなので、何が手前にあっても隠した物として数える。隠す物の一覧は持たない。
// 見たい物は、描く部品（迷宮の動かない文字・水面・置いた文字）とマスで決める。粒子（塵・火の粉）は透けた小さな光なので、どちらの絵にも描かない。
// 新しい描く部品を場面に足した時は、そのシェーダーも uPick に応える（GLSL_COMMON の pickOf を使う）ようにする。応えない部品は測る時に描かず、結果の unknown に名前が出る
import { must } from './array.ts';
import { cullChunks, flushDyn } from './render.ts';
import { withTestCam } from './loop.ts';
import { PICK_DYN, PICK_STATIC, PICK_WATER } from './shaders.ts';
import { currentLevel, graphics } from './state.ts';
import { THREE } from './three.ts';
import { blocksWalk, CELL, LQ_BOG, LQ_DEEP, LQ_LAVA, LQ_WATER, MAP_HEIGHT, MAP_WIDTH, CELL_COUNT, SF_ICE, TILE_FLOOR } from './world.ts';
import { tallAt } from './ground.ts';
import type { Camera, DataTexture, Object3D, WebGLRenderTarget } from 'three';

/** 描く部品の名前と、マスの印の絵に入れる印 */
export const PICK_PARTS = { static: PICK_STATIC, water: PICK_WATER, dyn: PICK_DYN } as const;
export type PickPart = keyof typeof PICK_PARTS;

/** 測った結果。cover・hidden は 0 から 1（見たい物が、隠す物が無くても1画素も写らない時（カメラの向きに無い）は、hidden は null）。mask は A の白（見えている所）を上の行から '0'・'1' で並べた物 */
export interface Measured {
  w: number;
  h: number;
  /** 画面に占める割合（A の白の画素 ÷ 全部の画素） */
  cover: number;
  /** 隠された割合（1 − A の白 ÷ B の白） */
  hidden: number | null;
  /** A の白・B の白の画素の数 */
  seen: number;
  alone: number;
  mask: string;
  /** uPick に応えないので描かなかった部品の名前（ふだんは空） */
  unknown: string[];
}

let rt: WebGLRenderTarget | null = null,
  maskTex: DataTexture | null = null;
const maskData = new Uint8Array(CELL_COUNT * 4);

/** 見たい物（マス cells の上の、部品 parts）を、今のカメラ（__test.cam で置いていれば、そのカメラ）で測る。横 w 画素の小さな絵に描く。置いた文字は、最後に描いたフレームの物 */
export function measure(cells: number[], parts: PickPart[], w = 192): Measured {
  const renderer = must(graphics.renderer, '描画する部品'),
    scene = must(graphics.scene, '場面'),
    U = must(graphics.uniforms, '分け合う値');
  const h = Math.max(1, Math.round(w / graphics.camera.aspect));
  if (!rt || rt.width !== w || rt.height !== h) {
    rt?.dispose();
    rt = new THREE.WebGLRenderTarget(w, h);
  }
  if (!maskTex) {
    maskTex = new THREE.DataTexture(maskData, MAP_WIDTH, MAP_HEIGHT, THREE.RGBAFormat, THREE.UnsignedByteType);
    maskTex.magFilter = maskTex.minFilter = THREE.NearestFilter;
  }
  const bits = parts.reduce((a, p) => a | PICK_PARTS[p], 0);
  maskData.fill(0);
  for (const c of cells) if (c >= 0 && c < CELL_COUNT) maskData[c * 4] = bits;
  maskTex.needsUpdate = true;
  U.uPickMask.value = maskTex;

  // 部品ごとに、A と B で描くか
  const unknown: string[] = [],
    saved: [Object3D, boolean][] = [];
  const show = (o: Object3D, on: boolean) => {
    saved.push([o, o.visible]);
    o.visible = on;
  };
  const answers = (o: Object3D) => {
    const m: unknown = 'material' in o ? o.material : null;
    return m instanceof THREE.ShaderMaterial && m.uniforms['uPick'] === U.uPick;
  };
  const objs: Object3D[] = [];
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Line || o instanceof THREE.Sprite) objs.push(o);
  });
  const px = new Uint8Array(w * h * 4),
    count = (mode: 1 | 2): Uint8Array => {
      for (const o of objs) {
        if (o === graphics.occlusionMesh) show(o, mode === 1 && o.visible);
        else if (o instanceof THREE.Points) show(o, false);
        else if (!answers(o)) {
          if (mode === 1 && o.visible) unknown.push(o.name || o.type);
          show(o, false);
        }
      }
      U.uPick.value = mode;
      renderer.setRenderTarget(rt);
      renderer.clear();
      // oxlint-disable-next-line typescript/consistent-type-assertions -- graphics.camera の TS の側の型は、TS が使う欄だけ（本物は three.js のカメラ）
      renderer.render(scene, graphics.camera as unknown as Camera);
      renderer.readRenderTargetPixels(must(rt), 0, 0, w, h, px);
      const on = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) on[(h - 1 - y) * w + x] = (px[(y * w + x) * 4] ?? 0) > 127 ? 1 : 0;
      return on;
    };
  const bg = scene.background,
    cc = new THREE.Color(),
    ca = renderer.getClearAlpha();
  renderer.getClearColor(cc);
  let a: Uint8Array, b: Uint8Array;
  try {
    scene.background = null;
    renderer.setClearColor(0x000000, 1);
    [a, b] = withTestCam(() => {
      cullChunks();
      flushDyn();
      const a = count(1);
      for (const [o, v] of saved.reverse()) o.visible = v;
      saved.length = 0;
      return [a, count(2)];
    });
  } finally {
    for (const [o, v] of saved.reverse()) o.visible = v;
    U.uPick.value = 0;
    renderer.setRenderTarget(null);
    renderer.setClearColor(cc, ca);
    scene.background = bg;
  }
  let seen = 0,
    alone = 0;
  for (let i = 0; i < w * h; i++) {
    seen += a[i] ?? 0;
    alone += b[i] ?? 0;
  }
  return {
    w,
    h,
    cover: +(seen / (w * h)).toFixed(4),
    hidden: alone ? +Math.max(0, 1 - seen / alone).toFixed(4) : null,
    seen,
    alone,
    mask: a.join(''),
    unknown: [...new Set(unknown)],
  };
}

/** 見る物の種類ごとの、マスの選び方と、測る部品と、見る点の高さ（灯りは置いた文字で描くので、置いた文字だけ。灯りのマスの動かない文字は壁のことがある） */
const KINDS: Record<string, { parts: PickPart[]; is: (i: number) => boolean; lookY?: number }> = {
  water: { parts: ['water'], is: (i) => liquid(i) === LQ_WATER || liquid(i) === LQ_DEEP },
  deep: { parts: ['water'], is: (i) => liquid(i) === LQ_DEEP },
  river: { parts: ['water'], is: (i) => (liquid(i) === LQ_WATER || liquid(i) === LQ_DEEP) && (currentLevel().flow[i] ?? 0) > 0 },
  lava: { parts: ['static'], is: (i) => liquid(i) === LQ_LAVA },
  bog: { parts: ['static'], is: (i) => liquid(i) === LQ_BOG },
  ice: { parts: ['static'], is: (i) => currentLevel().surface[i] === SF_ICE },
  tall: { parts: ['static'], is: (i) => tallAt(i) },
  light: { parts: ['dyn'], is: (i) => lightCells().has(i), lookY: 1 },
};
export const PATCH_KINDS = Object.keys(KINDS);
const liquid = (i: number) => currentLevel().liquid[i] ?? 0;
/** 灯りのある備品のマスと、そのまわりの8マス（壁の灯りは、壁の前の床のマスに描くことがある） */
const lightCells = () => {
  const out = new Set<number>();
  for (const f of currentLevel().fixtures)
    if (f.li >= 0)
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = Math.floor(f.x / CELL) + dx,
            z = Math.floor(f.z / CELL) + dz;
          if (x >= 0 && z >= 0 && x < MAP_WIDTH && z < MAP_HEIGHT) out.add(z * MAP_WIDTH + x);
        }
  return out;
};

/** まとまり：マスの一覧と、真ん中（世界の x・z）と、まわりの歩ける床のマス（立つ所の候補） */
export interface Patch {
  size: number;
  center: [number, number];
  cells: number[];
  shore: number[];
}
/** 見る物の種類 kind のマスが、隣り合ってまとまっている所を、大きい順に max 個と、測る部品と、見る点の高さ（種類が無ければ null） */
export function findPatches(kind: string, max = 8): { parts: PickPart[]; lookY: number; patches: Patch[] } | null {
  const k = Object.hasOwn(KINDS, kind) ? KINDS[kind] : undefined;
  if (!k) return null;
  const want = new Uint8Array(CELL_COUNT);
  for (let i = 0; i < CELL_COUNT; i++) if (k.is(i)) want[i] = 1;
  const seen = new Uint8Array(CELL_COUNT),
    patches: Patch[] = [];
  const walkable = (i: number) => currentLevel().tile[i] === TILE_FLOOR && !currentLevel().solid.has(i) && !blocksWalk(liquid(i));
  for (let s = 0; s < CELL_COUNT; s++) {
    if (!want[s] || seen[s]) continue;
    const cells: number[] = [],
      q = [s],
      shore = new Set<number>();
    seen[s] = 1;
    while (q.length) {
      const i = must(q.pop());
      cells.push(i);
      const x = i % MAP_WIDTH,
        z = (i / MAP_WIDTH) | 0;
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx,
            nz = z + dz,
            j = nz * MAP_WIDTH + nx;
          if ((!dx && !dz) || nx < 0 || nz < 0 || nx >= MAP_WIDTH || nz >= MAP_HEIGHT) continue;
          if (want[j]) {
            if (!seen[j]) {
              seen[j] = 1;
              q.push(j);
            }
          } else if (walkable(j)) shore.add(j);
        }
    }
    const cx = cells.reduce((a, i) => a + (i % MAP_WIDTH), 0) / cells.length,
      cz = cells.reduce((a, i) => a + ((i / MAP_WIDTH) | 0), 0) / cells.length;
    patches.push({
      size: cells.length,
      center: [+((cx + 0.5) * CELL).toFixed(2), +((cz + 0.5) * CELL).toFixed(2)],
      cells,
      shore: [...shore],
    });
  }
  patches.sort((a, b) => b.size - a.size);
  return { parts: k.parts, lookY: k.lookY ?? 0, patches: patches.slice(0, max) };
}
