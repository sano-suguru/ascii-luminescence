import type { Room } from './generate.ts';
import { keyedRand } from './random.ts';
import { LQ_LAVA, LQ_WATER, MAP_WIDTH as W, SF_OBSIDIAN, SF_LUMEN, TILE_PILLAR, TILE_CHASM } from './world.ts';

const courts = {
  bell: { kind: 'bell', height: 12, story: '鐘の下で四本の橋が出会う。縁を回れば、狭い橋を渡らずに済む。' },
  loom: { kind: 'loom', height: 10.4, story: '水路の上に星を織る機がある。浅瀬を駆け抜けるか、飛び石を伝うか。' },
  watch: { kind: 'watch', height: 8.4, story: '誰もいない見張り台。柱の間を縫えば、向こうからは狙いにくい。' },
  kiln: { kind: 'kiln', height: 7.2, story: '鋳物場の鎖はまだ熱い。溶岩を挟めば、追っ手の足が止まる。' },
} as const;
export type Court = (typeof courts)[keyof typeof courts];

export function courtPlan(seed: number, fort: boolean): Court {
  const first = keyedRand('court', seed)() < 0.5;
  return fort ? (first ? courts.watch : courts.kiln) : first ? courts.bell : courts.loom;
}

interface Ground {
  tile: Uint8Array;
  bridge: Uint8Array;
  bridgeDir: Uint8Array;
  liquid: Uint8Array;
  surface: Uint8Array;
  flow: Float32Array;
}
// 街路に出るどの門からも四隅へ歩ける外周と、最短の十字を残す。
// 奥の壁際からも橋・柱越しに中央の灯りを見通せるよう、障害物を左右に振り分ける。
export function carveCourt(g: Ground, r: Room) {
  const k = r.court?.kind;
  if (!k) return;
  const w = Math.floor((r.w - 1) / 2),
    h = Math.floor((r.h - 1) / 2);
  for (let y = r.y + 1; y < r.y + r.h - 1; y++)
    for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
      const i = y * W + x,
        u = x - r.cx,
        v = y - r.cy,
        a = Math.abs(u),
        b = Math.abs(v);
      if (k === 'bell') {
        if (a <= 1 && b <= 1) continue;
        if (!u || !v) {
          g.bridge[i] = 1;
          g.bridgeDir[i] = u ? 0 : 1;
        } else g.tile[i] = TILE_CHASM;
      } else if (k === 'watch') {
        // 見張り台の間を横に抜ける割れ目。列の端には半歩の曲がり角ができる。
        const tower = a === Math.max(2, Math.floor(w * 0.6)) && b === Math.max(1, Math.floor(h * 0.65));
        if (tower || (w > 5 && a === w - 1 && v === (u > 0 ? 1 : -1))) g.tile[i] = TILE_PILLAR;
        else if (b === 1 || a === 1) g.surface[i] = SF_OBSIDIAN;
      } else if (k === 'loom') {
        // 両岸の糸巻きの陰と、水を横切る短い二本の踏み石。入口正面は開けておく。
        const spool = a === Math.min(4, w - 1) && b === Math.min(2, h - 1);
        if (spool) g.tile[i] = TILE_PILLAR;
        else if ((a === 0 && b <= 1) || (a === 3 && b === 1)) g.surface[i] = SF_LUMEN;
        else if (v === (u === 0 ? 0 : Math.sign(u) * (a % 3 === 0 ? 0 : 1)) || u === (v === 0 ? 0 : Math.sign(v) * (b % 3 === 0 ? 0 : 1)))
          g.surface[i] = SF_OBSIDIAN;
        else {
          g.liquid[i] = LQ_WATER;
          g.flow[i] = v >= 0 ? 10 : 10 + Math.PI;
        }
      } else {
        if (a > 0 && b > 0 && (a < w - 1 || b === 1)) g.liquid[i] = LQ_LAVA;
        else g.surface[i] = SF_OBSIDIAN;
      }
    }
}
