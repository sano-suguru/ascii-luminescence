import { nth } from './array.ts';
import { flashK } from './calm.ts';
import { glyphIndex } from './glyphs.ts';
import { sstep } from './math.ts';
import { addDynamicGlyph } from './particles.ts';
import { currentLocation, player, type RoomEvent } from './state.ts';
import { LQ_LAVA, cellCenter } from './world.ts';

type Eruption = Extract<RoomEvent, { type: 'erupt' }>;
export const VENT_WARNING = 2.6;

export function ventHeat(e: Eruption): number {
  if (e.state === 0) return 1 - sstep(0, VENT_WARNING, e.t);
  if (e.state === 1) return 1;
  return e.state === 2 ? sstep(0, 2.8, e.t) : 0;
}

// 足の下に次の流れが来る前に、割れ目が走る。ふさがって後回しになった床にも、冷めるまで印を残す。
export function hotFloor(e: Eruption, mark: (i: number, k: number) => void): void {
  if (e.state === 3 || (e.state === 0 && e.t >= VENT_WARNING)) return;
  if (e.state === 0 || e.state === 1) {
    const first = e.state === 0 ? 0 : e.k;
    for (let i = first; i < e.order.length; i++) {
      const left = (e.state === 0 ? e.t : -e.t) + (i - first + 1) * 0.3;
      const glow = 0.44 * (e.state === 0 ? sstep(0, 0.6, VENT_WARNING - e.t) : 1) + 0.56 * (1 - sstep(0.3, 2.2, left));
      mark(nth(e.order, i), glow);
    }
  }
  if (e.state === 1 && e.retry) for (const i of e.retry) mark(i, 0.84);
  if (e.state > 0 && e.wait) for (const i of e.wait) mark(i, 0.68);
}

// 熱柱は細い灰の筋が先に立ち、噴火とともに火の粉が弧を描く。足元と頭上の間は空けておく。
function fountain(i: number, t: number, height: number, heat: number): void {
  const [x, z] = cellCenter(i);
  const d = Math.hypot(x - player.x, z - player.z);
  const top = Math.min(height - 0.48, 9.6);
  if (d >= 40 || top < 3.3) return;
  const strength = (1 - sstep(31, 40, d)) * sstep(0.7, 3.8, d);
  if (!strength) return;
  const scale = flashK();
  const u = t * (0.45 + scale * 0.55) + i;
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3 + i;
    const radius = (0.78 + 0.24 * Math.sin(a * 5)) * (0.25 + 0.75 * heat);
    const h = (top - 2.42) * (0.55 + 0.45 * heat) * (0.82 + 0.18 * Math.cos(k * 2));
    const life = 1.5 + 0.32 * Math.cos(a * 6 + k);
    for (let j = 0; j < 12; j++) {
      const f = (j / 12 + u / life + k * 0.267) % 1;
      const y = 2.42 + h * 4 * f * (1 - f);
      const r = 0.095 + f * radius;
      const glow = strength * (0.45 + heat * 1.25) * sstep(0.01, 0.14, f) * (1 - sstep(0.77, 1, f));
      if (glow < 0.06) continue;
      const g = f < 0.43 ? "'" : f < 0.62 ? '*' : '.';
      addDynamicGlyph(
        x + Math.cos(a) * r,
        y,
        z + Math.sin(a) * r,
        glyphIndex(g),
        0.17 + 0.13 * heat,
        glow,
        glow * (0.25 + f * 0.32),
        glow * 0.14,
      );
    }
  }
}

export function drawEruptions(t: number): void {
  const l = currentLocation.level;
  if (!l?.erupts?.length) return;
  const seen = (i: number) => currentLocation.visibleCellStamps[i] === currentLocation.fovStamp;
  for (const ev of currentLocation.events)
    if (ev.type === 'erupt') {
      if (seen(ev.src)) fountain(ev.src, t, nth(l.ceil, ev.src), ventHeat(ev));
      hotFloor(ev, (i, glow) => {
        if (!seen(i) || l.liquid[i] === LQ_LAVA) return;
        const [x, z] = cellCenter(i);
        const d = Math.hypot(player.x - x, player.z - z);
        if (d >= 26) return;
        const gain = glow * (1 - sstep(19, 26, d)) * (1 + flashK() * 0.12 * Math.sin(t * 3 + i));
        const a = i * 2.41;
        for (let j = -1; j <= 1; j++) {
          const v = gain * (j ? 1.8 : 2.8);
          addDynamicGlyph(
            x + j * 0.61 * Math.cos(a),
            j ? 0.113 : 0.224,
            z + j * 0.61 * Math.sin(a),
            glyphIndex(j ? '~' : '^'),
            j ? 0.38 : 0.46,
            v,
            v * (j ? 0.29 : 0.51),
            v * 0.075,
          );
        }
      });
    }
}
