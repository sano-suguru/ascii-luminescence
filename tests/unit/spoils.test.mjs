import { expect, it } from 'vitest';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { generate, levelSeed, openCell } from '../../src/lib/levels.ts';
import { lanternSites } from '../../src/lib/lanterns.ts';
import { randAt } from '../../src/lib/random.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { returnPrizes } from '../../src/lib/spoils.ts';
import { adventure, currentLocation, saved } from '../../src/lib/state.ts';
import { MAP_WIDTH as W, LQ_DEEP } from '../../src/lib/world.ts';

function floor(seed, depth, key) {
  saved.legend = null;
  adventure.runSeed = seed;
  adventure.runState = { taken: new Set(), lordsDone: new Set(), layout: 4, startChosen: true, altar1: true };
  Object.assign(currentLocation, { depth, realm: null, inter: null, branch: { key, lvl: 2, len: 2, ret: depth + 1 } });
  const l = (currentLocation.level = generate(levelSeed(), depth));
  placeRunesForLevel();
  l.lanterns = lanternSites(l, key, levelSeed(), 4);
  return l;
}
const treasure = (i) => [
  { kind: 'slot', i, taken: false },
  { kind: 'legend', legend: 'bell', i, taken: false },
  ...[0, 1, 2].map((slot) => ({ i, slot, kind: 'rune', altar: true, lord: true, grp: 'lordaltar5', taken: false, born: 100 })),
];

it('深みの主の足元に一緒に残った品を、泳がずに拾える所へ分けて戻す。祭壇の組・番号と抽選元を保つ', () => {
  const l = floor(202, 7, 'sunken');
  const lord = l.spawns.find((m) => m.key === 'lord'),
    i = lord.cz * W + lord.cx;
  expect(i).toBe(1290);
  expect(l.liquid[i]).toBe(LQ_DEEP);
  const items = treasure(i),
    start = randAt(),
    n = l.items.length;
  returnPrizes(l, items, 35);
  const out = l.items.slice(n);
  expect(out.map((o) => o.i)).toEqual([1291, 1360, 1361, 1361, 1361]);
  const d = distances(l, l.start, new Set([l.stairs, l.upstairs, ...unsafeFloor(l)]));
  for (const o of out) expect(d[o.i]).toBeGreaterThan(0);
  for (let k = 0; k < 3; k++) expect(out[2 + k]).toEqual({ ...items[k + 2], i: 1361, altarSeedCell: i, born: 25 });
  expect(items).toEqual(treasure(1290));
  expect(out[0].altarSeedCell).toBe(1290);
  l.items.length = n;
  returnPrizes(l, out, 35);
  expect(l.items.slice(n)).toEqual(out);
  expect(randAt()).toBe(start);
});
it.each([
  [650, 5, 'nest'],
  [669, 6, 'sunken'],
  [642, 8, 'snake'],
  [54220, 5, 'lair'],
  [54293, 3, 'crypt'],
])('主を階段へ誘って倒しても、選ぶ前に移動しない（%i）', (seed, depth, key) => {
  const l = floor(seed, depth, key);
  const blocked = new Set([l.stairs, l.upstairs, ...unsafeFloor(l)]);
  if (l.gate) blocked.add(l.gate.cell);
  const d = distances(l, l.start, blocked);
  const deny = new Set([
    l.start,
    ...l.traps.map((t) => t.i),
    ...l.teles.flatMap((t) => [t.a, t.b]),
    ...l.lanterns.stands.map((s) => s.i),
    ...l.items.map((o) => o.i),
  ]);
  for (const item of treasure(l.stairs).slice(0, 3)) {
    const i = openCell(l.stairs);
    expect(d[i]).toBeGreaterThan(0);
    expect(deny.has(i)).toBe(false);
    deny.add(i);
    l.items.push({ ...item, i });
  }
});
it('像越しに見えるだけの隣より、歩いて行ける同じ通路の床に並べる', () => {
  const l = floor(54332, 2, 'crypt');
  const m = l.spawns.find((m) => m.key === 'lord'),
    i = m.cz * W + m.cx;
  expect(l.solid.has(i + 1)).toBe(true);
  const paths = distances(l, i, new Set([l.stairs, l.upstairs, ...unsafeFloor(l)]));
  // 像の横の床は、周囲の部屋を一周しないと戻れない。
  expect(paths[i - W + 1]).toBeGreaterThan(60);
  const drop = (offset, kind) => {
    const j = openCell(i + offset, i);
    l.items.push({ kind, i: j, taken: false });
    return j;
  };
  expect([drop(1, 'slot'), drop(0, 'legend'), drop(-1, 'rune')]).toEqual([i, i - 1, i - 2]);
});
it('枠を手にして入口で三択を中断しても、続きから同じ場所で選べる', () => {
  const l = floor(202, 7, 'sunken');
  const items = [0, 1, 2].map((slot) => ({ i: l.start, kind: 'rune', altar: true, grp: 'slotpick1', opt: 'open', slot, taken: false }));
  const n = l.items.length;
  returnPrizes(l, items, 0);
  expect(l.items.slice(n)).toEqual(items);
});

it('取り終わった品も元の並びで残す。前に移した祭壇の抽選元を上書きしない', () => {
  const l = floor(6, 8, 'sunken');
  const items = treasure(l.upstairs);
  items[0].taken = true;
  items[2].altarSeedCell = 1497;
  const first = l.items.length;
  returnPrizes(l, items, 48);
  const out = l.items.slice(first);
  expect(out).toHaveLength(5);
  expect(out[0]).toEqual(items[0]);
  expect(out[2].i).not.toBe(l.upstairs);
  expect(out[2].altarSeedCell).toBe(1497);
});
