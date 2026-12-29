import { nth } from './array.ts';
import type { Level } from './generate.ts';
import type { LevelExtra } from './state.ts';
import type { Lanterns } from './lanterns.ts';
import { steps, distances, unsafeFloor } from './routes.ts';
import { starPath } from './star-well.ts';
import { cellCenter, MAP_WIDTH as W } from './world.ts';
import { bone, ice } from './landscape.ts';

type Pair = { a: number; b: number };
const near = (a: number, b: number) => Math.hypot((a % W) - (b % W), Math.floor(a / W) - Math.floor(b / W));

// 星の道を戻る時間が長い時だけ、聞き手をもとの分かれ道へ返す。階段の先へ送らない。
export function reflection(l: Level & LevelExtra, lamps: Lanterns): Pair | undefined {
  const hall = l.rooms.find((r) => r.flatCeiling && r.vault?.k === 'oracle');
  const seat = hall?.valtar?.[0];
  if (seat === undefined) return;
  const path = starPath(l, seat);
  const shore = path.at(-1);
  if (shore === undefined) return;
  const end = distances(l, l.stairs, unsafeFloor(l));
  const distance = nth(end, shore);
  if (distance < 0 || nth(end, l.start) < 0 || path.length - 1 + distance - nth(end, l.start) < 20) return;
  const occupied = new Set([
    l.start,
    l.upstairs,
    l.stairs,
    lamps.sign,
    ...lamps.stands.map((s) => s.i),
    ...l.doors.flatMap((d) => [d.i, d.j]),
    ...l.spawns.map((s) => s.cx + s.cz * W),
    ...l.items.map((o) => o.i),
    ...l.traps.map((t) => t.i),
    ...l.webs.map((w) => w.i),
    ...(l.steles ?? []).map((s) => s.i),
  ]);
  const open = (i: number) =>
    !occupied.has(i) &&
    !l.thin[i] &&
    !l.bridge[i] &&
    !l.liquid[i] &&
    !l.fixCell.has(i) &&
    !l.decoCell.has(i) &&
    steps.filter((s) => nth(end, i + s) >= 0).length >= 2;
  // 泉のそば。聞いた瞬間に足元に現れたり、巻物の向こうに隠れたりしない位置を選ぶ。
  // 正面には火鉢か光球、対角には石柱が立つ。向かってきた側の、火と柱の間に残る八面を調べる。
  const from = distances(l, shore, unsafeFloor(l));
  let a: number | undefined,
    least = Infinity;
  for (const sx of [-1, 1])
    for (const sz of [-W, W]) {
      for (const i of [seat + 2 * sx + sz, seat + sx + 2 * sz]) {
        const walk = nth(from, i);
        if (walk < 0 || walk > 4 || !open(i)) continue;
        const score = walk * 2 + near(i, nth(path, path.length - 3));
        if (score < least) {
          least = score;
          a = i;
        }
      }
    }
  if (a === undefined) return;
  // 来た道の上、本道と星の道が分かれた所。寄り道で未踏の区間を丸ごと飛ばさない。
  let b: number | undefined,
    best = distance - nth(from, a) - 4;
  for (let j = 1; j < path.length - 6; j++) {
    const i = nth(path, j);
    const remaining = nth(end, i);
    if (remaining < 4 || remaining >= best || !open(i)) continue;
    best = remaining;
    b = i;
  }
  return b === undefined ? undefined : { a, b };
}

// 伝承を聞くまでは両端とも存在しない。保存済みの神託からも同じ二つの陣を戻す。
export function lightReflection(l: Level & LevelExtra): Pair | undefined {
  const pair = l.reflection;
  if (!pair || l.teles.length) return;
  l.teles.push(pair);
  for (const i of [pair.a, pair.b]) {
    const [x, z] = cellCenter(i);
    l.fixtures.push({ type: 'tele', x, z, li: -1, acc: 0, ph: 0, col: i === pair.a ? bone : ice });
  }
  return pair;
}
