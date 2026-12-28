import { nth } from './array.ts';
import { MONSTER_TYPES } from './creatures.ts';
import type { Level, Spawn } from './generate.ts';
import { distances, steps, unsafeFloor } from './routes.ts';
import type { LevelExtra } from './state.ts';
import { MAP_WIDTH as W, TILE_FLOOR } from './world.ts';

const cell = (s: Spawn): number => s.cz * W + s.cx;

/** 祭壇と巡回の群れ、追加の支道をすべて置いてから、順番と数を保ったまま足場を整える。
 * 階段は踏むと移動する。先に階段を使わないと倒せない番人がいてはならない。 */
export function stationGuards(l: Level & LevelExtra): void {
  const exits = new Set([l.start, l.upstairs, l.stairs, l.bstairs?.cell ?? -1, l.portal?.cell ?? -1]);
  const guarded = new Set(l.items.flatMap((it) => (it.guardG === undefined ? [] : [it.guardG])));
  const occupied = new Set(l.spawns.map(cell)),
    group = new Set<number>();
  const blocked = unsafeFloor(l);
  if (l.gate) blocked.add(l.gate.cell);
  for (const c of exits) if (c !== l.start) blocked.add(c);
  let reach: Int16Array | undefined;
  const safe = (c: number): boolean => nth((reach ??= distances(l, l.start, blocked)), c) >= 4;
  // 魚やウナギ、噴火口の住人は陸に上げない。水辺の小動物と群れが重なるだけなら、そのまま。
  const land = (s: Spawn): boolean => {
    const t = MONSTER_TYPES[s.key];
    return !!t && !t.habitat && t.form !== 'eel' && t.critter !== 'fish' && s.key !== 'lord' && s.key !== 'final';
  };
  const free = (i: number): boolean =>
    !occupied.has(i) &&
    !exits.has(i) &&
    !blocked.has(i) &&
    !l.liquid[i] &&
    !l.bridge[i] &&
    !l.fixCell.has(i) &&
    !l.traps.some((t) => t.i === i) &&
    !l.items.some((o) => o.i === i) &&
    !l.teles.some((t) => t.a === i || t.b === i) &&
    safe(i);
  for (const m of l.spawns) {
    if (!land(m)) continue;
    const c = cell(m),
      guard = m.g !== undefined && (m.g === l.stairGuard || guarded.has(m.g));
    const ty = MONSTER_TYPES[m.key],
      enemy = !ty?.peaceful && !ty?.critter;
    const close = Math.abs(m.cx - (l.start % W)) + Math.abs(m.cz - Math.floor(l.start / W)) < 4;
    if (!exits.has(c) && !(guard && !safe(c)) && !(enemy && (group.has(c) || (close && !safe(c))))) {
      if (enemy) group.add(c);
      continue;
    }
    // 上り口越し、橋越しなら、まず元の群れと同じ側で近い候補を探す。
    const queue = new Set([c]);
    for (const i of queue) {
      if (free(i)) {
        m.cx = i % W;
        m.cz = Math.floor(i / W);
        occupied.add(i);
        break;
      }
      for (const step of steps) {
        const j = i + step;
        if (l.tile[j] === TILE_FLOOR) queue.add(j);
      }
    }
    if (enemy) group.add(cell(m));
  }
}
