import { nth } from './array.ts';
import type { Level } from './generate.ts';
import type { LevelExtra } from './state.ts';
import { workshops, type Trade } from './workshops.ts';
import { distances, steps, unsafeFloor } from './routes.ts';
import { CELL, MAP_WIDTH } from './world.ts';

export const shopCalls = {
  book: '製本屋が昔の地図を綴じてるよ。足元の & をたどってごらん。',
  bridge: '橋大工の所へ行くかい？　足元の = をたどっておいで。',
  wick: '灯籠屋に今夜の火が届いたよ。足元の * をたどってごらん。',
};

// 仕事台からの歩数は、同じ町で道を外れたり、角を曲がったりしても使い回せる。
type Street = { kind: Trade; distance: Int16Array; last?: { kind: Trade; path: readonly number[]; remaining: number } };
const streets = new WeakMap<Level, { seed: number; list: Street[] }>();
function streetsToShops(l: Level & LevelExtra, seed: number): Street[] {
  if (l.stratum.k !== 'town') return [];
  const prev = streets.get(l);
  if (prev?.seed === seed) return prev.list;
  const shops = workshops(l, seed);
  if (!shops.length) return [];
  const avoid = unsafeFloor(l);
  avoid.add(l.stairs);
  avoid.add(l.upstairs);
  if (l.gate) avoid.add(l.gate.cell);
  for (const t of l.traps) avoid.add(t.i);
  for (let i = 0; i < l.liquid.length; i++) if (l.liquid[i] && !l.bridge[i]) avoid.add(i);
  const list = shops.map(({ kind, cell }) => ({ kind, distance: distances(l, cell, avoid) }));
  streets.set(l, { seed, list });
  return list;
}

export const underfoot = (x: number, z: number) => Math.floor(z / CELL) * MAP_WIDTH + Math.floor(x / CELL);

/** 行き先は会話した時に一度だけ決める。別の工房の前を通っても替えない。 */
export function offerGuide(l: Level & LevelExtra, seed: number, from: number, known: readonly Trade[] = []): Trade | undefined {
  const lamps = l.lanterns;
  if (lamps?.region !== 'town' || lamps.guide || known.length === 3) return;
  let best = Infinity,
    offered: Trade | undefined;
  for (const { kind, distance } of streetsToShops(l, seed)) {
    const n = nth(distance, from);
    if (n < 2 || n >= best || known.includes(kind)) continue;
    best = n;
    offered = kind;
  }
  if (offered) lamps.guide = offered;
  return offered;
}

export function shopTrail(l: Level & LevelExtra, seed: number, from: number) {
  const kind = l.lanterns?.guide;
  if (!kind) return;
  const street = streetsToShops(l, seed).find((s) => s.kind === kind);
  if (!street) return;
  if (street.last?.path[0] === from) return street.last;
  const d = street.distance;
  if (nth(d, from) <= 0) return;
  const path = [from];
  let at = from;
  // 分岐では常に同じ順で選び、曲がった時に道が左右に入れ替わらないようにする。
  while (path.length < 9 && d[at]) {
    const turn = steps.find((step) => d[at + step] === nth(d, at) - 1);
    if (turn === undefined) return;
    at += turn;
    path.push(at);
  }
  street.last = { kind, path, remaining: nth(d, from) };
  return street.last;
}
