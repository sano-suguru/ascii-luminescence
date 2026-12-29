import { expect, it } from 'vitest';
import { PLACES, gen, loadEnv } from './gen-places.ts';
import { isLanterns, lanternSites } from '../../src/lib/lanterns.ts';
import { bearing, workshops } from '../../src/lib/workshops.ts';
import { offerGuide, shopTrail, underfoot, shopCalls } from '../../src/lib/street-guide.ts';
import { cellCenter, TILE_FLOOR } from '../../src/lib/world.ts';
import { randAt } from '../../src/lib/random.ts';
import { EN } from '../../src/lib/lang/en.ts';

const place = PLACES.find((p) => p.inter?.key === 'town');

it('町の人が教えた工房まで、近くに別の戸口があっても同じ印で曲がる。別の町の人には次の工房を聞ける', async () => {
  const env = await loadEnv();
  const seen = new Set();
  for (const seed of [6, 202, 117926, 641]) {
    const { level: l } = gen(env, seed, place, seed);
    l.lanterns = lanternSites(l, 'town', seed);
    const list = workshops(l, seed),
      known = [],
      old = randAt();
    let from = l.start;
    while (known.length < list.length) {
      const kind = offerGuide(l, seed, from, known);
      expect(kind).toBeTruthy();
      expect(known).not.toContain(kind);
      expect(EN[shopCalls[kind]]).toBeTruthy();
      seen.add(kind);
      const { cell: target, door } = list.find((x) => x.kind === kind);
      expect(offerGuide(l, seed, from, known)).toBeUndefined();
      const stored = JSON.parse(JSON.stringify(l.lanterns));
      expect(isLanterns(stored)).toBe(true);
      expect(isLanterns({ ...stored, guide: '__proto__' })).toBe(false);
      expect(isLanterns({ ...stored, region: 'maze' })).toBe(false);
      l.lanterns = stored;
      const blocked = new Set([l.upstairs, l.stairs, ...l.traps.map((x) => x.i)]);
      let n = shopTrail(l, seed, from).remaining;
      while (n > 0) {
        const guide = shopTrail(l, seed, from);
        expect(guide.kind).toBe(kind);
        expect(bearing(l, seed, known, [], [], ...cellCenter(from))).toEqual({ kind, cell: door });
        expect(shopTrail(l, seed, from)).toBe(guide);
        expect(guide.remaining).toBe(n);
        expect(guide.path.length).toBe(Math.min(9, n + 1));
        from = guide.path[1];
        expect(from).toBe(underfoot(...cellCenter(from)));
        expect(l.tile[from]).toBe(TILE_FLOOR);
        expect(blocked.has(from) || l.solid.has(from)).toBe(false);
        --n;
      }
      expect(from).toBe(target);
      expect(shopTrail(l, seed, from)).toBeUndefined();
      known.push(kind);
      delete l.lanterns.guide;
    }
    expect(offerGuide(l, seed, l.start, known)).toBeUndefined();
    expect(randAt()).toEqual(old);
  }
  expect(seen.size).toBe(3);
});
it('工房の道がなかった探索の灯をそのまま読み、別の地には印を置かない', () => {
  const lamp = { region: 'town', stands: [{ i: 52, light: 'way' }], spent: false };
  expect(isLanterns(lamp)).toBe(true);
  expect(offerGuide({}, 1, 66)).toBeUndefined();
  expect(offerGuide({ lanterns: lamp, stratum: { k: 'maze' } }, 1, 66)).toBeUndefined();
  expect(shopTrail({ lanterns: lamp }, 1, 66)).toBeUndefined();
});
