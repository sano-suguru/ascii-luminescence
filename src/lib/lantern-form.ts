import { drawWorkshops } from './workshop-art.ts';
import { flashK } from './calm.ts';
import { bone, ice, amber } from './landscape.ts';
import { burning, lights, trail, type WindFlag } from './lanterns.ts';
import { glyphIndex } from './glyphs.ts';
import { addDynamicGlyph } from './particles.ts';
import { currentLocation, graphics, player, ui } from './state.ts';
import { CELL, MAP_WIDTH, LQ_WATER, cellCenter } from './world.ts';
import { nth } from './array.ts';
import { clamp } from './rng.ts';
import { sstep } from './math.ts';

const { cos, sin, PI } = Math;

// 最初の数歩だけを、実際の床の上に描く。壁の向こうには描かない。
const paths = new WeakMap<object, { from: number; to: number; path: number[] }>();
function drawTrail(t: number): void {
  const l = currentLocation.level,
    lamps = l?.lanterns;
  if (!l || !lamps) return;
  const from = Math.floor(player.z / CELL) * MAP_WIDTH + Math.floor(player.x / CELL);
  const stop = lamps.sign;
  const unread = lamps.region === 'town' ? !lamps.read : currentLocation.events.some((ev) => ev.type === 'oracle' && !ev.done);
  if (stop !== undefined && lamps.region === 'town' && unread && currentLocation.visibleCellStamps[stop] === currentLocation.fovStamp) {
    const [x, z] = cellCenter(stop);
    const glow = Math.min(1, Math.max(0, (28 - Math.hypot(x - player.x, z - player.z)) / 6));
    for (let i = 0; i < 5; i++) addDynamicGlyph(x, 0.13 + i * 0.17, z, glyphIndex('|'), 0.21, 0.4 * glow, 1.2 * glow, glow, 0, 0);
    for (let i = 0; i < 2; i++) addDynamicGlyph(x, 1.12 + i * 0.32, z, glyphIndex(i ? '>' : '<'), 0.39, glow, 2.3 * glow, 2 * glow, 0, 0);
  }
  if (burning(lamps) !== 'way') return;
  const to = unread && stop !== undefined ? stop : l.stairs;
  let previous = paths.get(l);
  if (!previous || previous.from !== from || previous.to !== to) {
    previous = { from, to, path: trail(l, from, [to]) };
    paths.set(l, previous);
  }
  // 小さい描画面では、点が1画素を下回ると「+」同士のつながりが消えてしまう。
  const path = previous.path,
    small = clamp((430 - (graphics.uniforms?.uScale.value ?? 600)) / 230, 0, 1),
    pulse = 0.52 * flashK();
  for (let k = 1; k < path.length; k++) {
    const i = nth(path, k);
    if (currentLocation.visibleCellStamps[i] !== currentLocation.fovStamp) break;
    const [x, z] = cellCenter(i),
      [ox, oz] = cellCenter(nth(path, k - 1));
    for (let j = 0; j < 4; j++) {
      const f = 1 - j / 4;
      const n = k - 1 + f,
        m = (1 - 0.055 * n) * (1.1 + pulse * cos(3 * t - n * 1.6));
      addDynamicGlyph(
        ox + (x - ox) * f,
        0.16,
        oz + (z - oz) * f,
        glyphIndex(j === 0 ? '+' : '.'),
        j === 0 ? 0.32 + 0.08 * small : 0.23 + 0.13 * small,
        0.37 * m,
        1.38 * m,
        1.18 * m,
        0,
        0,
      );
    }
  }
}

// 使った旗には閉じた輪、まだ鳴らせる旗には風が走る二つの弧。
function drawRing(flag: WindFlag, index: number, t: number): void {
  const { i, lit } = flag;
  if (currentLocation.visibleCellStamps[i] !== currentLocation.fovStamp) return;
  const [x, z] = cellCenter(i);
  const d = Math.hypot(player.x - x, player.z - z);
  if (d >= 32) return;
  const intensity = (1 - sstep(23, 32, d)) * (lit ? 0.48 : 1);
  const [r, g, b] = lit ? bone : index ? ice : amber;
  const n = lit ? 18 : 30;
  for (let k = 0; k < n; k++) {
    const a = (k * 2 * PI) / n;
    const edge = k % 15;
    if (!lit && edge >= 13) continue;
    const h = lit ? 0.09 : 0.12 + flashK() * 0.06 * sin(2 * a - t * 2.5);
    const glow = intensity * (lit ? 1 : 1.85 + flashK() * 0.6 * cos(a * 2 - t * 2.5));
    addDynamicGlyph(
      x + cos(a) * 1.36,
      h,
      z + sin(a) * 1.36,
      glyphIndex(lit ? 'o' : edge === 0 ? '*' : '~'),
      lit ? 0.17 : 0.26,
      glow * r,
      glow * g,
      glow * b,
      0,
      0,
    );
  }
  if (!lit)
    for (const s of [-1, 1]) {
      for (let j = 0; j < 4; j++) {
        const a = t * 1.3 + j * 1.35;
        const glow = (1 - j * 0.19) * intensity * 1.86;
        addDynamicGlyph(x + s * 0.41, 0.19 + j * 0.22, z + sin(a) * 0.08, glyphIndex('^'), 0.23, glow * r, glow * g, glow * b, 0, 0);
      }
    }
}

// 文字は柱と屋根を一周させ、背を向けて渡った後でも同じ姿に見せる。
export function drawLanterns(t: number): void {
  if (!ui.started) return;
  if (currentLocation.level?.stratum?.k === 'town') drawWorkshops(t);
  const lamps = currentLocation.level?.lanterns;
  if (!lamps) return;
  lamps.flags?.forEach((flag, index) => drawRing(flag, index, t));
  if (lamps.region === 'town' || lamps.region === 'oracle') drawTrail(t);
  for (const { i, light } of lamps.stands) {
    const [x, z] = cellCenter(i),
      d = Math.hypot(x - player.x, z - player.z);
    if (d > 28 || currentLocation.visibleCellStamps[i] !== currentLocation.fovStamp) continue;
    const data = lights[light],
      [r, g, b] = data.color;
    const chosen = lamps.chosen === light,
      alive = !lamps.chosen || (chosen && !lamps.spent);
    // 床を通り抜けるとき、目の前の一字で画面を覆わない。火を足元に収める。
    const rise = sstep(0.64, 1.95, d);
    const afloat = light === 'current' && currentLocation.level?.liquid[i] === LQ_WATER;
    const swell = afloat ? 0.11 + 0.046 * sin(1.7 * t + i) : 0;
    const glow = clamp(d / 3.5, 0.26, 1) * Math.min(1, (28 - d) * 0.28) * (alive ? 1 : 0.3);
    const add = (dx: number, y: number, dz: number, ch: string, size: number, lum: number) => {
      const v = glow * lum * (0.65 + 0.35 * rise);
      addDynamicGlyph(
        x + dx,
        0.11 + (y - 0.11) * (0.14 + 0.86 * rise) + swell,
        z + dz,
        glyphIndex(ch),
        size * (0.56 + 0.44 * rise),
        v * r,
        v * g,
        v * b,
        0,
        0,
      );
    };
    for (let k = 0; k < 12; k++) {
      const a = (k * PI) / 6;
      if (afloat) {
        add(0.76 * cos(a), 0.11 + 0.18 * cos(a) ** 2, 0.36 * sin(a), k % 3 ? '=' : '+', 0.29, 1.25);
        add(0.9 * cos(a), 0.09 - swell, 0.57 * sin(a), '~', 0.25, 0.82);
      } else add(0.5 * cos(a), 0.11, 0.5 * sin(a), k % 3 ? '=' : '+', 0.26, 1.15);
      if (data.shape === 'ring' || data.shape === 'vane') {
        const v = data.shape === 'ring' ? a : a + t * 0.6,
          rad = data.shape === 'ring' ? 0.53 : 0.35 + 0.14 * sin(2 * a + t);
        add(cos(v) * rad, 0.95 + sin(a) * 0.53, sin(v) * rad, k % 3 ? '.' : 'o', 0.2, 1.4);
        if (data.shape === 'ring') add(sin(v) * rad, 0.95 + cos(a) * 0.53, cos(v) * rad, '+', 0.13, 1.1);
      } else {
        const bowl = data.shape === 'boat';
        add(0.38 * cos(a), bowl ? 0.48 + 0.16 * cos(2 * a) : 1.46, 0.38 * sin(a), bowl ? '~' : '=', 0.23, 1.42);
        if (!bowl && k % 3 === 0) for (let j = 1; j < 5; j++) add(0.32 * cos(a), 0.13 + 0.27 * j, 0.32 * sin(a), 'I', 0.28, 0.85);
      }
    }
    if (!alive) continue;
    const y = 0.98 + sin(2 * t + i) * 0.06;
    add(0, y, 0, data.rune, 0.6, 2.7);
    for (let k = 0; k < 5; k++) {
      const f = (k * 0.2 + t * 0.37) % 1,
        a = i + k * 1.25 + f * 3;
      add(0.25 * cos(a), y + f * 0.97, 0.25 * sin(a), k % 2 ? '.' : '*', 0.14, (1 - f) * 2.1);
    }
  }
}
