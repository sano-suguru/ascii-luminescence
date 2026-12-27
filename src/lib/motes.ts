import { must, nth } from './array.ts';
import { glyphIndex } from './glyphs.ts';
import { cellLight, ceilAt } from './lightmap.ts';
import { wave } from './math.ts';
import {
  removeParticle,
  particles,
  packPoints,
  pointColors,
  pointGlyphs,
  pointPositions,
  pointSizes,
  respawnDust,
  spawn,
} from './particles.ts';
import { pickVisual, visualRandom } from './random.ts';
import { DUST_COUNT, MAX_GAS_POINTS, PARTICLE_OFFSET } from './shaders.ts';
import { currentLevel, blaze, renderCounts, dust, graphics, currentLocation, player } from './state.ts';
import { CELL, EYE, LQ_DEEP, LQ_WATER, MAP_HEIGHT, MAP_WIDTH } from './world.ts';

/** ガスの粒を置くマスの、プレイヤーのマスからのずれ（まわり 12 マスの四角。近い順で、同じ距離は北の行から） */
const GAS_OFFS: readonly (readonly [number, number])[] = (() => {
  const RR = 12,
    o: [number, number][] = [];
  for (let dz = -RR; dz <= RR; dz++) for (let dx = -RR; dx <= RR; dx++) o.push([dx, dz]);
  return o.sort((a, b) => a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1]));
})();
/**
 * 沼のガスの粒：プレイヤーのまわり 12 マスの、ガスのあるマスに、濃さに合わせて 1 から 3 粒（全部で MAX_GAS_POINTS まで）。使わなかった粒は大きさを 0 にする。置いた粒の数を返す。
 * 近いマスから置くので、濃い沼で MAX_GAS_POINTS に届いた時は、遠いマスの粒が出ない
 */
export function updateGasPoints(t: number): number {
  let gi = 0;
  if (blaze.gasAny) {
    const pcx = Math.floor(player.x / CELL),
      pcz = Math.floor(player.z / CELL),
      g = currentLevel().gas;
    for (const [dx, dz] of GAS_OFFS) {
      if (gi >= MAX_GAS_POINTS) break;
      const cx = pcx + dx,
        cz = pcz + dz;
      if (cx < 0 || cz < 0 || cx >= MAP_WIDTH || cz >= MAP_HEIGHT) continue;
      const i = cz * MAP_WIDTH + cx,
        v = nth(g, i);
      if (v < 0.04) continue;
      const l = cellLight((cx + 0.5) * CELL, (cz + 0.5) * CELL),
        n = v > 0.35 ? 3 : v > 0.15 ? 2 : 1;
      for (let s = 0; s < n && gi < MAX_GAS_POINTS; s++) {
        let h1 = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453;
        h1 -= Math.floor(h1);
        let h2 = Math.sin(i * 39.3468 + s * 11.135) * 24634.6345;
        h2 -= Math.floor(h2);
        const k = Math.min(1, v) * (0.6 + 0.4 * Math.sin(t * 1.3 + h1 * 20)),
          j = DUST_COUNT + gi,
          j3 = j * 3;
        pointPositions[j3] = (cx + ((h1 + t * 0.02 * (1 + s)) % 1)) * CELL;
        pointPositions[j3 + 1] = 0.25 + ((h1 * 3.7 + t * 0.05) % 1) * 1.6;
        pointPositions[j3 + 2] = (cz + ((h2 + t * 0.017 * (1 + s)) % 1)) * CELL;
        pointColors[j3] = (0.05 + l[0] * 0.15) * k;
        pointColors[j3 + 1] = (0.09 + l[1] * 0.15) * k;
        pointColors[j3 + 2] = (0.02 + l[2] * 0.1) * k;
        pointSizes[j] = 0.45 + h2 * 0.35;
        pointGlyphs[j] = glyphIndex(h1 < 0.5 ? '~' : h1 < 0.8 ? '.' : ':');
        gi++;
      }
    }
  }
  for (let k = gi; k < MAX_GAS_POINTS; k++) pointSizes[DUST_COUNT + k] = 0;
  return gi;
}

/** 川のさざ波：プレイヤーから 18 以内の流れる水のマスに、流れの向きへ動く粒を出す（凍った川・溶岩になった川には出さない） */
export function riverFX(dt: number): void {
  if (!currentLocation.riverCells.length) return;
  for (let k = 0; k < 6 && visualRandom() < dt * 14; k++) {
    const i = nth(currentLocation.riverCells, Math.floor(visualRandom() * currentLocation.riverCells.length)),
      x = ((i % MAP_WIDTH) + 0.2 + visualRandom() * 0.6) * CELL,
      z = (((i / MAP_WIDTH) | 0) + 0.2 + visualRandom() * 0.6) * CELL;
    const lq = currentLevel().liquid[i];
    if (Math.hypot(x - player.x, z - player.z) > 18 || (lq !== LQ_WATER && lq !== LQ_DEEP)) continue; // a river frozen or turned to lava has no ripples
    const a = (currentLevel().flow[i] ?? NaN) - 10;
    spawn(
      x,
      0.12,
      z,
      Math.cos(a) * 1.3,
      0.01,
      Math.sin(a) * 1.3,
      2.2 + visualRandom(),
      glyphIndex(pickVisual(['~', '.', '-'])),
      0.13,
      0.25,
      0.55,
      0.75,
      1,
    );
  }
}

/** wave の位相をこれだけずらすと cos になる */
const QUARTER = Math.PI / 2;
/** 粒子を1歩進めて描く配列に書く（川のさざ波を出し、塵を漂わせ（遠い・天井より上・降る層で床に着いた塵は置き直す）、粒子を動かして寿命の尽きた物を消し、ガスの粒を置く）。最後に、描く数を GPU に渡す */
export function updateParticles(dt: number, t: number): void {
  riverFX(dt);
  const px = player.x,
    pz = player.z;
  const fall = currentLevel().stratum.fall,
    drop = fall ? (fall === 'snow' ? 0.45 : 0.3) * dt : 0,
    drift = 0.13 * dt;
  // 毎フレーム何百回も通るので、中では nth を使わない（範囲は DUST_COUNT と renderCounts.particleCount で決まる）
  for (let i = 0; i < DUST_COUNT; i++) {
    const ph = dust.ph[i] ?? 0;
    let x = (dust.x[i] ?? 0) + wave(t * 0.31 + ph) * drift,
      y = (dust.y[i] ?? 0) + (wave(t * 0.21 + ph * 2) * 0.06 + 0.015) * dt - drop,
      z = (dust.z[i] ?? 0) + wave(t * 0.27 + ph * 1.3 + QUARTER) * drift;
    const dx = x - px,
      dz = z - pz;
    if (fall) x += wave(t * 0.7 + ph) * 0.2 * dt;
    dust.x[i] = x;
    dust.y[i] = y;
    dust.z[i] = z;
    if (dx * dx + dz * dz > 16 * 16 || y > (ceilAt(x, z) ?? NaN) - 0.05 || (fall && y < 0.05)) {
      respawnDust(i, false);
      x = dust.x[i] ?? 0;
      y = dust.y[i] ?? 0;
      z = dust.z[i] ?? 0;
    }
    const l = cellLight(x, z),
      ex = x - px,
      ey = y - EYE,
      ez = z - pz,
      lan = Math.max(0, 1 - Math.sqrt(ex * ex + ey * ey + ez * ez) / 7),
      k = 0.6 + 0.4 * wave(t * (0.7 + (ph % 1) * 1.3) + ph * 9),
      i3 = i * 3;
    pointPositions[i3] = x;
    pointPositions[i3 + 1] = y;
    pointPositions[i3 + 2] = z;
    pointColors[i3] = (0.012 + l[0] * 0.2 + lan * lan * 0.09) * k;
    pointColors[i3 + 1] = (0.01 + l[1] * 0.2 + lan * lan * 0.085) * k;
    pointColors[i3 + 2] = (0.026 + l[2] * 0.2 + lan * lan * 0.13) * k;
    pointSizes[i] = dust.s[i] ?? 0;
    pointGlyphs[i] = dust.g[i] ?? 0;
  }
  const drag = 1 - 0.5 * dt,
    dragY = 1 - 0.15 * dt;
  for (let i = 0; i < renderCounts.particleCount;) {
    const age = (particles.age[i] ?? 0) + dt,
      life = particles.life[i] ?? 0;
    particles.age[i] = age;
    if (age >= life) {
      removeParticle(i);
      continue;
    }
    const ph = particles.ph[i] ?? 0,
      ty = particles.ty[i] ?? 0,
      vx = ((particles.vx[i] ?? 0) + wave(t * 1.7 + ph) * 0.35 * dt) * drag,
      vy = ((particles.vy[i] ?? 0) + (ty === 0 ? 0.2 * dt : 0)) * dragY,
      vz = ((particles.vz[i] ?? 0) + wave(t * 1.3 + ph * 1.3 + QUARTER) * 0.35 * dt) * drag,
      x = (particles.x[i] ?? 0) + vx * dt,
      y = (particles.y[i] ?? 0) + vy * dt,
      z = (particles.z[i] ?? 0) + vz * dt;
    particles.vx[i] = vx;
    particles.vy[i] = vy;
    particles.vz[i] = vz;
    particles.x[i] = x;
    particles.y[i] = y;
    particles.z[i] = z;
    const a = age / life;
    // ふつうの粒は 0.2 秒かけて明るくなる。寿命の短い粒（当たりの火花・水しぶき）は、明るくなる前に消えないよう、寿命の4分の1で。種類 3 は、出た瞬間が一番明るい
    let k = ty === 3 ? (1 - a) * (1 - a) : ty === 4 ? 1 : Math.min(1, age / Math.min(0.2, 0.25 * life)) * (1 - a);
    if (ty === 1) k = k * (0.6 + 0.4 * wave(t * 4 + ph));
    const j = PARTICLE_OFFSET + i,
      j3 = j * 3;
    pointPositions[j3] = x;
    pointPositions[j3 + 1] = y;
    pointPositions[j3 + 2] = z;
    pointColors[j3] = (particles.r[i] ?? 0) * k;
    pointColors[j3 + 1] = (particles.g[i] ?? 0) * (ty === 0 ? Math.pow(k, 1.7) : k);
    pointColors[j3 + 2] = (particles.b[i] ?? 0) * (ty === 0 ? Math.pow(k, 2.4) : k);
    pointSizes[j] = particles.sz[i] ?? 0;
    pointGlyphs[j] = particles.gl[i] ?? 0;
    i++;
  }
  const total = packPoints(updateGasPoints(t), renderCounts.particleCount);
  must(graphics.pointGeometry).setDrawRange(0, total);
  for (const [a, s] of [
    [must(graphics.pointPositionAttribute), 3],
    [must(graphics.pointColorAttribute), 4],
    [must(graphics.pointGlyphAttribute), 1],
  ] as const) {
    a.clearUpdateRanges();
    a.addUpdateRange(0, Math.max(1, total * s)); // 0 を渡すと、配列の全部を送ってしまう
    a.needsUpdate = true;
  }
}
