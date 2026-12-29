import { lookup, nth } from './array.ts';
import { MONSTER_TYPES } from './creatures.ts';
import type { Level, Spawn } from './generate.ts';
import { distances, habitatFloor, steps, unsafeFloor } from './routes.ts';
import type { LevelExtra } from './state.ts';
import { LQ_DEEP, MAP_WIDTH as W, TILE_FLOOR, type Layout } from './world.ts';

const cell = (s: Spawn): number => s.cz * W + s.cx;

/** 祭壇と巡回の群れ、追加の支道をすべて置いてから、順番と数を保ったまま足場を整える。
 * 階段は踏むと移動する。先に階段を使わないと倒せない番人がいてはならない。 */
export function stationGuards(l: Level & LevelExtra, layout: Layout): void {
  const exits = new Set([l.start, l.upstairs, l.stairs, l.bstairs?.cell ?? -1, l.portal?.cell ?? -1]);
  if (layout >= 12 && l.gate) exits.add(l.gate.cell);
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
    (layout < 12 || (!l.glyph[i] && !l.solid.has(i))) &&
    !l.liquid[i] &&
    !l.bridge[i] &&
    !l.fixCell.has(i) &&
    !l.traps.some((t) => t.i === i) &&
    !l.items.some((o) => o.i === i) &&
    !l.teles.some((t) => t.a === i || t.b === i) &&
    safe(i);
  // 祭壇の番人と巡回は、主の場所が決まった後に追加される。
  // 深みの主と重なるウナギやヒカリウオは、同じ深さの水の中で離す。
  const lord = layout >= 5 && l.spawns.find((s) => s.key === 'lord');
  if (lord) {
    const at = cell(lord);
    group.add(at);
    for (const m of l.spawns) {
      if (cell(m) !== at || (m.key !== 'e' && m.key !== 'f')) continue;
      let target = at,
        nearest = Infinity;
      for (let i = 0; i < l.liquid.length; i++) {
        if (
          l.liquid[i] !== LQ_DEEP ||
          l.tile[i] !== TILE_FLOOR ||
          l.solid.has(i) ||
          l.bridge[i] ||
          occupied.has(i) ||
          blocked.has(i) ||
          exits.has(i)
        )
          continue;
        const d = ((i % W) - lord.cx) ** 2 + (Math.floor(i / W) - lord.cz) ** 2;
        if (d < nearest) {
          nearest = d;
          target = i;
        }
      }
      m.cx = target % W;
      m.cz = Math.floor(target / W);
      occupied.add(target);
    }
  }
  for (const m of l.spawns) {
    if (!land(m)) continue;
    const c = cell(m),
      guard = m.g !== undefined && (m.g === l.stairGuard || guarded.has(m.g));
    const ty = MONSTER_TYPES[m.key],
      enemy = !ty?.peaceful && !ty?.critter;
    const close = Math.abs(m.cx - (l.start % W)) + Math.abs(m.cz - Math.floor(l.start / W)) < 4;
    const unsuitable = layout >= 12 && (l.glyph[c] || l.solid.has(c));
    if (!exits.has(c) && !(guard && !safe(c)) && !(enemy && (group.has(c) || unsuitable || (close && !safe(c))))) {
      if (enemy) group.add(c);
      continue;
    }
    // 上り口越し、橋越しなら、まず元の群れと同じ側で近い候補を探す。
    const queue = new Set([c]);
    for (const i of queue) {
      if (free(i) && (!lord || cell(lord) !== c || m.home === undefined || l.roomOf[i] === m.home)) {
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
  if (layout >= 12) {
    // 陸の群れと、沼や深みから動けない相手を先に置く。ウナギは深みだけ、ナーガは岸にも移せる。
    for (const s of l.spawns) if (MONSTER_TYPES[s.key]?.habitat && s.key !== 'N') group.add(cell(s));
    for (const key of ['e', 'N']) {
      const ty = lookup(MONSTER_TYPES, key);
      for (const m of l.spawns) {
        if (m.key !== key) continue;
        const c = cell(m);
        if (group.has(c) || exits.has(c) || l.glyph[c] || l.solid.has(c) || !habitatFloor(l, ty, c)) {
          let nearest = Infinity,
            target = c;
          for (let i = 0; i < l.tile.length; i++) {
            if (
              !habitatFloor(l, ty, i) ||
              occupied.has(i) ||
              blocked.has(i) ||
              exits.has(i) ||
              l.bridge[i] ||
              l.glyph[i] ||
              l.solid.has(i) ||
              l.fixCell.has(i)
            )
              continue;
            const dx = (i % W) - m.cx,
              dz = Math.floor(i / W) - m.cz;
            const d = dx * dx + dz * dz;
            if (d < nearest) {
              nearest = d;
              target = i;
            }
          }
          m.cx = target % W;
          m.cz = Math.floor(target / W);
          occupied.add(target);
        }
        group.add(cell(m));
      }
    }
  }
  if (layout < 5) return;
  // 祭壇ごと崩落や戸を避けて別の部屋へ出た番人は、元の部屋だけ歩けるままだと
  // 足元から動けなくなる。部屋の境に移った時は野営と同じ見張り方をする。
  for (const m of l.spawns) {
    if (m.home === undefined || l.roomOf[cell(m)] === m.home) continue;
    const at = cell(m);
    const room = l.roomOf[at] ?? -1;
    if (
      room >= 0 &&
      steps.some((step) => {
        const i = at + step;
        return l.roomOf[i] === room && l.tile[i] === TILE_FLOOR && !l.liquid[i] && !blocked.has(i) && !l.solid.has(i);
      })
    )
      m.home = room;
    else {
      delete m.home;
      m.camp = at;
    }
  }
}
