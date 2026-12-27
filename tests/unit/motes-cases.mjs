// 配列が同じでも乱数の消費が違えば後でずれるため、処理の後の乱数も比較する。
import * as THREE from 'three';
import { particles, initDust, spawn } from '../../src/lib/particles.ts';
import { visualRandom, withVisualRand } from '../../src/lib/random.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { DUST_COUNT, PARTICLE_OFFSET, MAX_PARTICLES } from '../../src/lib/shaders.ts';
import { blaze, renderCounts, dust, graphics, currentLocation, player } from '../../src/lib/state.ts';
import { CELL, LQ_DEEP, LQ_LAVA, LQ_WATER, MAP_HEIGHT, MAP_WIDTH, CELL_COUNT, TILE_CHASM, TILE_FLOOR } from '../../src/lib/world.ts';
import { PLACES, gen, loadEnv } from './gen-places.ts';

const fnv = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
};
/** 配列の a から b 未満（step 個ずつ）の指紋 */
const part = (arr, a, b) => fnv(Array.prototype.join.call(arr.subarray(a, b), ','));

/** seeds：場合の数 */
export async function motesCases(F, A, seeds) {
  const env = await loadEnv(),
    out = [];
  const keep = {
    currentLocation: { level: currentLocation.level, riverCells: currentLocation.riverCells },
    blaze: { gasAny: blaze.gasAny, fireLight: blaze.fireLight },
    player: { ...player },
    renderCounts: { ...renderCounts },
    graphics: {
      pointGeometry: graphics.pointGeometry,
      pointPositionAttribute: graphics.pointPositionAttribute,
      pointColorAttribute: graphics.pointColorAttribute,
      pointGlyphAttribute: graphics.pointGlyphAttribute,
    },
    // 中身を書き換える配列（粒子・塵・描く粒子）は写しを取って、終わったら書き戻す
    arrays: [...Object.values(particles), ...Object.values(dust), A.pointPositions, A.pointColors, A.pointSizes, A.pointGlyphs].map((a) => [
      a,
      a.slice(),
    ]),
  };
  // GPU に渡す形と属性（initRenderer と同じ作り方。three.js は作る時に Math.random を引くので、場合の前に作る）
  const geo = new THREE.BufferGeometry(),
    at = [
      new THREE.BufferAttribute(A.pointPositions, 3).setUsage(THREE.DynamicDrawUsage),
      new THREE.BufferAttribute(A.pointColors, 3).setUsage(THREE.DynamicDrawUsage),
      new THREE.BufferAttribute(A.pointSizes, 1).setUsage(THREE.DynamicDrawUsage),
      new THREE.BufferAttribute(A.pointGlyphs, 1).setUsage(THREE.DynamicDrawUsage),
    ];
  Object.assign(graphics, {
    pointGeometry: geo,
    pointPositionAttribute: at[0],
    pointColorAttribute: at[1],
    pointGlyphAttribute: at[3],
  });
  const record = (label) => {
    const n = renderCounts.particleCount,
      gasOn = Array.from(A.pointSizes.subarray(DUST_COUNT, PARTICLE_OFFSET)).filter((v) => v > 0).length;
    // 指紋のラベルを保ち、配列は直接参照する。
    const ranges = (values, stride) => {
      const dustEnd = DUST_COUNT * stride;
      const gasEnd = PARTICLE_OFFSET * stride;
      return [part(values, 0, dustEnd), part(values, dustEnd, gasEnd), part(values, gasEnd, gasEnd + n * stride)].join('/');
    };
    const arrs = [`ptPos:${ranges(A.pointPositions, 3)}`, `ptCol:${ranges(A.pointColors, 3)}`];
    const ones = [`ptSize:${ranges(A.pointSizes, 1)}`, `ptGly:${ranges(A.pointGlyphs, 1)}`];
    const pf = Object.entries(particles)
      .map(([k, a]) => `${k}${part(a, 0, n)}`)
      .join(' ');
    const df = Object.entries(dust)
      .map(([k, a]) => `${k}${part(a, 0, DUST_COUNT)}`)
      .join(' ');
    const gpu =
      `range=${geo.drawRange.start},${geo.drawRange.count} ` +
      at
        .map(
          (a) => `${a.updateRanges[0]?.start ?? 0},${a.updateRanges[0]?.count ?? -1}${a.updateRanges.length > 1 ? '+' : ''},v${a.version}`,
        )
        .join(' ');
    out.push(`${label} pN=${n} gas=${gasOn} ${arrs.join(' ')} ${ones.join(' ')} | P ${pf} | dust ${df} | ${gpu} | next=${visualRandom()}`);
  };
  try {
    for (let s = 0; s < seeds; s++) {
      const place = PLACES[s % PLACES.length],
        R = mulberry32(9100 + s * 31);
      const D = gen(env, 4000 + s * 13, place).level;
      withVisualRand(mulberry32(777 + s), () => {
        // 降る物：雪・灰・無し（層の表を書き換えないよう、写してから変える）
        D.stratum = { ...D.stratum, fall: [undefined, 'snow', 'ash'][s % 3] };
        currentLocation.level = D;
        // プレイヤー：床か裂け目のマス（場合によってマップの左上か右下の端の近く）
        const floors = [];
        for (let i = 0; i < CELL_COUNT; i++) if (D.tile[i] === TILE_FLOOR || D.tile[i] === TILE_CHASM) floors.push(i);
        const pc = s % 7 === 3 ? MAP_WIDTH + 1 : s % 7 === 6 ? CELL_COUNT - MAP_WIDTH - 2 : floors[Math.floor(R() * floors.length)];
        player.x = ((pc % MAP_WIDTH) + R()) * CELL;
        player.z = (Math.floor(pc / MAP_WIDTH) + R()) * CELL;
        const pcx = Math.floor(player.x / CELL),
          pcz = Math.floor(player.z / CELL);
        // 川のマス：まわりと遠くのマスに、水・深い水・溶岩・凍った水（液体なし）を混ぜ、流れの向きを決める（流れが無いマスも）
        currentLocation.riverCells = [];
        if (s % 5 !== 4)
          for (let k = 0; k < 40; k++) {
            const far = k % 6 === 5,
              cx = Math.max(0, Math.min(MAP_WIDTH - 1, pcx + Math.round((R() - 0.5) * (far ? 60 : 14)))),
              cz = Math.max(0, Math.min(MAP_HEIGHT - 1, pcz + Math.round((R() - 0.5) * (far ? 60 : 14)))),
              i = cz * MAP_WIDTH + cx;
            D.liquid[i] = [LQ_WATER, LQ_DEEP, LQ_WATER, LQ_LAVA, 0][k % 5];
            D.flow[i] = k % 9 === 8 ? 0 : 10 + R() * 6.3;
            currentLocation.riverCells.push(i);
          }
        // 火の明かり（塵とガスの色に入る）
        blaze.fireLight = new Float32Array(CELL_COUNT);
        for (let k = 0; k < 30; k++)
          blaze.fireLight[(pcz + Math.round((R() - 0.5) * 16)) * MAP_WIDTH + pcx + Math.round((R() - 0.5) * 16)] = R();
        // ガス：場合ごとに、無し・まばら・境の値・上限に届く濃い沼
        D.gas.fill(0);
        const gk = s % 4;
        blaze.gasAny = gk !== 0 || s % 8 === 0;
        const EDGES = [0.0399, 0.04, 0.0401, 0.15, 0.1501, 0.35, 0.3501, 1, 1.4];
        for (let cz = pcz - 14; cz <= pcz + 14; cz++)
          for (let cx = pcx - 14; cx <= pcx + 14; cx++) {
            if (cx < 0 || cz < 0 || cx >= MAP_WIDTH || cz >= MAP_HEIGHT) continue;
            const i = cz * MAP_WIDTH + cx;
            D.gas[i] =
              gk === 1 ? (R() < 0.2 ? R() * 0.6 : 0) : gk === 2 ? EDGES[(cx + cz * 3) % EDGES.length] : gk === 3 ? 0.4 + R() * 0.6 : 0;
          }
        // 塵：置き直して、一部を遠く（16 の境の前後も）・天井より上（0.05 の境の前後も）・床の下へ
        initDust();
        for (let i = 0; i < DUST_COUNT; i += 7) {
          const w = (i / 7) % 8;
          if (w === 0) dust.x[i] = player.x + 17;
          else if (w === 1) dust.y[i] = 40;
          else if (w === 2) dust.y[i] = 0.02;
          else if (w === 3) dust.y[i] = -3;
          else if (w === 4 || w === 5) {
            dust.x[i] = player.x + (w === 4 ? 16.03 : 15.97);
            dust.z[i] = player.z;
          } else {
            const ci = Math.floor(dust.z[i] / CELL) * MAP_WIDTH + Math.floor(dust.x[i] / CELL);
            dust.y[i] = (D.ceil[ci] ?? 5) - (w === 6 ? 0.06 : 0.04);
          }
        }
        // 粒子：動き方 0・1・2、寿命の尽きかけの物も。場合によって数の上限の近く
        renderCounts.particleCount = s % 6 === 5 ? MAX_PARTICLES - 3 : 0;
        const np = 20 + Math.floor(R() * 120);
        for (let k = 0; k < np; k++) {
          spawn(
            player.x + (R() - 0.5) * 8,
            R() * 3,
            player.z + (R() - 0.5) * 8,
            R() - 0.5,
            R() - 0.5,
            R() - 0.5,
            0.05 + R() * 3,
            33 + (k % 50),
            0.2 + R(),
            R(),
            R(),
            R(),
            k % 3,
          );
          if (k % 4 === 0 && renderCounts.particleCount > 0)
            particles.age[renderCounts.particleCount - 1] = particles.life[renderCounts.particleCount - 1] - R() * 0.06;
        }
        out.push(
          `== case ${s} place=${JSON.stringify(place)} fall=${D.stratum.fall} gas=${gk}/${blaze.gasAny} river=${currentLocation.riverCells.length} pN0=${renderCounts.particleCount}`,
        );
        let t = s % 2 ? 1234.567 : 3.25;
        const DTS = [1 / 30, 0, 0.05, 1 / 30, 0.017, 1 / 30];
        for (let f = 0; f < DTS.length; f++) {
          t += DTS[f];
          F.updateParticles(DTS[f], t);
          record(`f${f} dt=${DTS[f]} t=${t}`);
        }
        // 川のさざ波だけ（たくさん出す）と、ガスを止めた後の粒
        for (let k = 0; k < 4; k++) F.riverFX(0.05);
        record('river');
        blaze.gasAny = false;
        F.updateGasPoints(t + 1);
        record('gasoff');
      });
    }
  } finally {
    Object.assign(currentLocation, keep.currentLocation);
    Object.assign(blaze, keep.blaze);
    Object.assign(player, keep.player);
    Object.assign(renderCounts, keep.renderCounts);
    Object.assign(graphics, keep.graphics);
    for (const [a, copy] of keep.arrays) a.set(copy);
  }
  return out.join('\n');
}
