import { shopTrail, underfoot } from './street-guide.ts';
import { nth } from './array.ts';
import { flashK } from './calm.ts';
import { trades, workshops } from './workshops.ts';
import { currentLocation, adventure, player } from './state.ts';
import { cellCenter } from './world.ts';
import { addDynamicGlyph } from './particles.ts';
import { G_DISC, glyphIndex } from './glyphs.ts';
import { sstep } from './math.ts';
import { stone, bone, ember } from './landscape.ts';
import type { Color } from './color.ts';

const { sin, cos, PI } = Math;

// 通りに面した看板と、同じ印を据えた小さな仕事台。品を受け取ると印の火が落ちる。
export function drawWorkshops(t: number) {
  const l = currentLocation.level;
  if (!l || l.stratum.k !== 'town') return;
  drawShopTrail(t);
  for (const { kind, door, cell, street } of workshops(l, adventure.runSeed)) {
    const [x, z] = cellCenter(cell),
      [sx, sz] = cellCenter(street);
    const d = Math.hypot(x - player.x, z - player.z);
    if (d > 31) continue;
    const { rune, color } = trades[kind];
    const taken = adventure.runState.trades?.includes(kind);
    const rightX = (sz - z) / 4,
      rightZ = (x - sx) / 4;
    const light = sstep(0, 6, 31 - d) * (taken ? 0.43 : 1);
    const put = (u: number, y: number, v: number, ch: string, size: number, k: number, c: Color = color, shield = false) => {
      const px = x + u * rightX - v * rightZ,
        pz = z + u * rightZ + v * rightX;
      const distance = Math.hypot(player.x - px, player.z - pz);
      const near = sstep(0.5, 2.25, distance);
      if (near < 0.01) return;
      // 真下を歩くときは、視野に占める大きさを抑えて、看板の地を文字と一緒に小さくする。
      const span = shield ? size * Math.min(1, distance / 2.35) : size;
      const a = k * light * (shield ? Math.sqrt(near) : near);
      if (shield) {
        const push = 0.024 / distance;
        addDynamicGlyph(
          px + (px - player.x) * push,
          y + (y - player.eye) * push,
          pz + (pz - player.z) * push,
          G_DISC,
          span * 1.32 * Math.sqrt(near),
          0.012,
          0.009,
          0.025,
          0,
          0,
        );
      }
      addDynamicGlyph(px, y, pz, glyphIndex(ch), span, c[0] * a, c[1] * a, c[2] * a, 0, 0);
    };
    if (
      currentLocation.visibleCellStamps[door] === currentLocation.fovStamp ||
      currentLocation.visibleCellStamps[street] === currentLocation.fovStamp
    ) {
      for (const side of [-1, 1]) {
        for (let j = 0; j < 8; j++) {
          put((0.14 + j * 0.22) * side, 3.28 - 0.069 * j, 3.23, j % 2 ? '#' : '=', 0.28, 0.84);
          put((1.64 - 0.13 * sin(j * 0.43)) * side, 2.68 - 0.29 * j, 3.27, j % 3 ? '|' : 'o', 0.25, j % 3 ? 0.71 : 1.12);
        }
        put(1.62 * side, 0.45, 3.26, 'v', 0.27, 1.65, bone);
      }
      // 看板を通りへ張り出し、横から見ても明るい桁と重ならないようにする。
      for (let j = 0; j < 6; j++) put(0, 3.34, 3.32 + 0.2 * j, j === 5 ? 'o' : '=', 0.21, 0.94, bone);
      put(0, 2.64, 4.32, rune, 0.7, 1.53, color, true);
      for (let j = 0; j < 12; j++) {
        const a = (j * PI) / 6;
        put(0.61 * cos(a), 2.66 + 0.56 * sin(a), 4.32, j % 3 ? '.' : '+', 0.2, j % 3 ? 0.62 : 1.28, bone);
      }
    }
    if (currentLocation.visibleCellStamps[cell] !== currentLocation.fovStamp) continue;
    for (let j = 0; j < 22; j++) {
      const a = (2 * PI * j) / 22;
      put(1.24 * cos(a), 0.12, 0.68 * sin(a), j % 3 ? '=' : '#', 0.29, 0.87, stone);
    }
    if (kind === 'book') {
      // 見開きの版木。中央の綴じ糸から頁が一枚ずつ起き上がる。
      for (const s of [-1, 1]) {
        for (let j = 0; j <= 6; j++)
          for (let k = 0; k <= 4; k++) {
            const u = j * 0.18,
              y = 0.72 + 0.36 * u + 0.032 * sin(2 * t + u * 2);
            put(
              u * s,
              y + 0.082 * (k - 2),
              0.38 - k * 0.19,
              j === 0 || j === 6 ? '|' : k === 0 || k === 4 ? '=' : '-',
              0.19,
              j && j !== 6 ? 0.94 : 1.25,
              k === 0 || k === 4 ? bone : color,
            );
            if (k === 1 || k === 3) put(u * s, y + 0.082 * (k - 2) - 0.15, 0.38 - k * 0.19, '-', 0.15, 0.66);
          }
        for (let j = 1; j < 5; j++) put(s * 0.08, 0.46 + j * 0.17, 0.49, '+', 0.16, 0.78, bone);
        for (let j = 1; j < 7; j++) put(s * j * 0.18, 0.36 + j * 0.056, 0.55, '=', 0.19, 0.89, ember);
      }
      if (!taken) {
        const turn = (0.5 - 0.5 * cos(1.41 * t)) * 2.38 + 0.38;
        for (let j = 2; j <= 6; j++) {
          const x = 0.16 * j * cos(turn);
          for (let k = -2; k <= 2; k++) {
            const y = 0.72 + 0.16 * j * sin(turn) + k * 0.078;
            put(x, y, -k * 0.19, j === 6 ? '|' : Math.abs(k) === 2 ? '=' : '.', 0.165, 1.18, bone);
          }
        }
      }
    } else if (kind === 'bridge') {
      for (const v of [-0.32, 0.32]) {
        for (let i = -7; i <= 7; i++) {
          const u = i / 7;
          put(u * 1.34, 0.63, v, '=', 0.23, 1.02);
          put(u * 1.34, 0.88 + 0.39 * u * u, v, 'o', 0.16, 0.82, bone);
          if (i % 3 === 0) put(u * 1.34, 0.76, v, '|', 0.18, 0.82);
        }
        for (const s of [-1, 1]) for (let i = 1; i < 7; i++) put(1.17 * s, i * 0.23, v, i === 6 ? '*' : 'H', 0.22, i === 6 ? 1.56 : 0.77);
      }
    } else {
      for (let j = 0; j < 6; j++) {
        const a = (PI * j) / 3 + 0.27 * sin(t);
        for (let i = 0; i < 6; i++) {
          const r = i === 0 || i === 5 ? 0.37 : 0.57;
          put(cos(a) * r, 0.34 + i * 0.19, sin(a) * r, i === 0 || i === 5 ? '=' : '|', 0.21, 0.85);
        }
      }
      for (let j = 0; j < 6; j++)
        put(0.11 * sin(t * 2 - j), 0.49 + 0.14 * j, 0.07 * cos(j), j % 2 ? '^' : '*', 0.27, 1.68, j < 3 ? ember : bone);
    }
    if (!taken) put(0, (kind === 'book' ? 2.14 : 1.73) + 0.085 * cos(1.8 * t), 0, rune, 0.5, 1.78);
  }
}

// 道案内の灯（緑の + ）と重なっても区別できるように、印の列は道の脇。粒の流れは工房までの歩数でつなぐ。
function drawShopTrail(t: number) {
  const l = currentLocation.level;
  if (!l?.lanterns?.guide) return;
  const road = shopTrail(l, adventure.runSeed, underfoot(player.x, player.z));
  if (!road) return;
  const { rune, color } = trades[road.kind];
  const amount = flashK();
  for (let k = 1; k < road.path.length; k++) {
    const cell = nth(road.path, k);
    if (currentLocation.visibleCellStamps[cell] !== currentLocation.fovStamp) break;
    const [x, z] = cellCenter(cell),
      [ax, az] = cellCenter(nth(road.path, k - 1));
    const dx = x - ax,
      dz = z - az;
    // 角の手前で曲がる方へ印を持ち上げる。真下に入る前に減光する。
    const next = road.path[k + 1];
    if (next !== undefined && next - cell !== cell - nth(road.path, k - 1)) {
      const [bx, bz] = cellCenter(next);
      const d = Math.hypot(x - player.x, z - player.z);
      const rise = sstep(1.15, 2.9, d) * sstep(0, 4, 13 - d);
      for (let j = 1; j <= 4; j++) {
        const a = j / 4,
          gain = rise * (j === 4 ? 1.52 : 1);
        if (gain < 0.01) continue;
        addDynamicGlyph(
          x + 0.45 * a * (bx - x),
          0.26 + 0.61 * a,
          z + 0.45 * a * (bz - z),
          glyphIndex(j === 4 ? rune : '.'),
          j === 4 ? 0.38 : 0.21,
          color[0] * gain,
          color[1] * gain,
          color[2] * gain,
          0,
          0,
        );
      }
    }
    for (let j = 0; j < 4; j++) {
      const f = 1 - j / 4;
      const px = ax + f * dx - 0.16 * dz,
        pz = az + f * dz + 0.16 * dx;
      const d = Math.hypot(px - player.x, pz - player.z);
      const glow = sstep(0.8, 2.4, d) * sstep(0, 4, 15 - d);
      if (glow < 0.01) continue;
      const phase = 2.4 * t + 1.65 * (road.remaining - k + 1 - f);
      const gain = glow * (1.48 + 0.46 * amount * cos(phase));
      addDynamicGlyph(
        px,
        0.29 + 0.075 * amount * sin(phase),
        pz,
        glyphIndex(j === 0 ? rune : '.'),
        j === 0 ? 0.42 : 0.2,
        color[0] * gain,
        color[1] * gain,
        color[2] * gain,
        0,
        0,
      );
    }
  }
}
