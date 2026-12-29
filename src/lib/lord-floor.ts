import type { Level } from './generate.ts';
import { distances, unsafeFloor } from './routes.ts';
import { MAP_WIDTH as W, TILE_WALL, TILE_PILLAR, SF_FOLIAGE, SF_FUNGFOR, SF_GRASS, SF_DEAD, type Layout } from './world.ts';

const range2 = (a: number, b: number) => ((a % W) - (b % W)) ** 2 + (Math.floor(a / W) - Math.floor(b / W)) ** 2;

/** 一列の通路では霊の弾や尾を横へかわせない。元の部屋の近くで、
 * 回り込めて、曲がり角や柱を盾にできる床を選ぶ。深みの主は専用の池に残す。 */
export function seatLord(l: Level, region: string, layout: Layout): void {
  const lord = l.spawns.find((m) => m.key === 'lord');
  if (!lord || region === 'sunken') return;
  const home = lord.cx + W * lord.cz;
  const forbidden = unsafeFloor(l);
  const exits = [l.stairs, l.upstairs, l.gate?.cell, l.portal?.cell, l.bstairs?.cell].filter((i): i is number => i !== undefined && i >= 0);
  for (const i of exits) forbidden.add(i);
  const reach = distances(l, l.start, forbidden);
  const fromHome = distances(l, home, forbidden);
  const bad = new Set([...l.traps.map((t) => t.i), ...l.teles.flatMap((t) => [t.a, t.b])]);
  const held = new Set([...l.spawns.filter((m) => m !== lord).map((m) => m.cx + W * m.cz), ...l.items.map((o) => o.i)]);
  const floor = (i: number) =>
    (layout < 13 || !l.glyph[i]) && (reach[i] ?? -1) >= 0 && !bad.has(i) && !l.thin[i] && (l.doorAt[i] ?? -1) < 0;
  let best = -Infinity,
    chosen = home;
  for (let i = 0; i < l.tile.length; i++) {
    if (!floor(i) || l.liquid[i] || l.bridge[i] || held.has(i) || l.fixCell.has(i) || l.vaultCell[i] || i === l.refuge?.center) continue;
    if (range2(i, l.start) < 36 || range2(i, l.stairs) < 16 || range2(i, l.stairs) > 256 || exits.some((g) => range2(i, g) < 9)) continue;
    let edge = 0,
      near = 0,
      room = 0,
      cover = 0,
      crowd = 0;
    for (let dz = -3; dz <= 3; dz++)
      for (let dx = -3; dx <= 3; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dz));
        if (!d) continue;
        const c = i + dz * W + dx;
        if (d >= 2 && (l.solid.has(c) || l.tile[c] === TILE_WALL || l.tile[c] === TILE_PILLAR)) cover++;
        if (d > 2) continue;
        if (held.has(c)) crowd++;
        if (!floor(c)) continue;
        room++;
        if (d === 1) {
          near++;
          if (!dx || !dz) edge++;
        }
      }
    // 竜の息と蛇の女王の射撃には、数歩で隠れられる遮蔽が特に効く。
    const shelter = region === 'lair' || region === 'snake' ? Math.min(cover, 5) * 4 : Math.min(cover, 4);
    const steps = fromHome[i] ?? -1;
    const move = i === home ? 0 : 12 + 2 * (steps < 0 ? 25 : Math.min(25, steps));
    const score = near * 7 + edge * 12 + 3 * Math.min(room, 16) + shelter - Math.min(5, crowd) * 4 - move - (edge < 3 ? 50 : 0);
    if (score > best) {
      best = score;
      chosen = i;
    }
  }
  // 番人と同じように、戦いが始まるまでこの近くを見張る。
  // 遠くへ歩き去ると、主を探して空の部屋を何度も通ることになる。
  lord.camp = chosen;
  lord.cx = chosen % W;
  lord.cz = Math.floor(chosen / W);
  if (layout < 13) return;
  // 主が何度も通った足元だけ、背の高い茂みを低い草や枯れ草に。外周の草に隠れることはできる。
  for (let z = -2; z <= 2; z++) {
    for (let x = -2; x <= 2; x++) {
      const i = chosen + z * W + x;
      if (x * x + z * z > 5 || !floor(i) || l.liquid[i]) continue;
      if (l.surface[i] === SF_FOLIAGE) l.surface[i] = SF_GRASS;
      else if (l.surface[i] === SF_FUNGFOR) l.surface[i] = SF_DEAD;
    }
  }
}
