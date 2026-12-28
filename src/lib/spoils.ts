import type { Level, Item } from './generate.ts';
import type { Lanterns } from './lanterns.ts';
import type { LevelExtra } from './state.ts';
import { distances, unsafeFloor } from './routes.ts';
import { LQ_BOG, MAP_WIDTH as W } from './world.ts';

/** 主が倒れた場所は、泳がないと届かないことも、報酬を選ぶ前に移動する階段の上のこともある。
 * 床を失う仕掛けが動いたあとでも、入口から階を出ずに拾える場所に分けて置く。 */
export function prizeCell(
  l: Level & LevelExtra,
  at: number,
  { origin = at, keep = false, lanterns = l.lanterns }: { origin?: number; keep?: boolean; lanterns?: Lanterns | undefined } = {},
): number {
  const blocked = unsafeFloor(l);
  for (const i of [l.stairs, l.upstairs, l.portal?.cell, l.bstairs?.cell, l.gate?.cell]) if (i !== undefined && i >= 0) blocked.add(i);
  const path = distances(l, l.start, blocked);
  const avoid = new Set([l.start, ...l.traps.map((t) => t.i), ...l.teles.flatMap((t) => [t.a, t.b])]);
  const used = new Set([
    ...l.items.filter((o) => !o.taken).map((o) => o.i),
    ...(l.steles ?? []).map((s) => s.i),
    ...(lanterns?.stands ?? []).map((s) => s.i),
  ]);
  // 主が水中や階段の上にいたら、まず岸をひとつ選ぶ。直線では近くても
  // 壁を挟んで長い遠回りになる場所へ、報酬の一部だけが落ちるのを防ぐ。
  let shore = origin;
  if ((path[origin] ?? -1) < 0 || blocked.has(origin)) {
    let best = Infinity;
    for (let j = 0; j < path.length; j++) {
      if ((path[j] ?? -1) < 0 || blocked.has(j)) continue;
      const distance = ((j % W) - (origin % W)) ** 2 + (Math.floor(j / W) - Math.floor(origin / W)) ** 2;
      if (distance < best) {
        best = distance;
        shore = j;
      }
    }
  }
  const walk = distances(l, shore, blocked);
  const x = at % W,
    z = Math.floor(at / W);
  let nearest = l.start,
    best = Infinity;
  for (let j = 0; j < path.length; j++) {
    if ((path[j] ?? -1) < 0 || blocked.has(j)) continue;
    const dx = (j % W) - x,
      dz = Math.floor(j / W) - z;
    // 狭い場合はまず置物・浅瀬、次にほかの品の前まで候補に戻す。罠と転移陣は避ける。
    const unsafe = avoid.has(j) || l.thin[j] || l.liquid[j] === LQ_BOG;
    if (keep && j === at && !unsafe && !used.has(j)) return j;
    const cost =
      dx * dx +
      dz * dz +
      Math.max(0, (walk[j] ?? 0) - 2) ** 2 +
      (l.liquid[j] && !l.bridge[j] ? 3 : 0) +
      (l.fixCell.has(j) ? 7 : 0) +
      (used.has(j) ? 10000 : 0) +
      (unsafe ? 20000 : 0);
    if (cost < best) {
      best = cost;
      nearest = j;
      if (!best) break;
    }
  }
  return nearest;
}

/** 読み直した探索と、別の深さから帰った支道の拾い残し。番号・選択肢の組と抽選元を保つ。 */
export function returnPrizes(l: Level & LevelExtra, extras: readonly Item[], now: number, lamps: Lanterns | undefined = l.lanterns): void {
  const locations = new Map<string, number>();
  for (const o of extras) {
    // 枠を拾った後の三択は落とし物ではない。入口で選びかけても、そこで続ける。
    if (o.opt === 'open') {
      l.items.push({ ...o });
      continue;
    }
    const group = o.altar ? o.grp : undefined;
    const i = o.taken ? o.i : ((group ? locations.get(group) : undefined) ?? prizeCell(l, o.i, { keep: true, lanterns: lamps }));
    if (group && !o.taken) locations.set(group, i);
    l.items.push({
      ...o,
      i,
      ...((o.altar || o.kind === 'slot') && i !== o.i ? { altarSeedCell: o.altarSeedCell ?? o.i } : {}),
      ...(o.born === undefined ? {} : { born: now - 10 }),
    });
  }
}
