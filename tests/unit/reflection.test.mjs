import { it, expect } from 'vitest';
import { gen, loadEnv, PLACES } from './gen-places.ts';
import { lanternSites } from '../../src/lib/lanterns.ts';
import { randAt } from '../../src/lib/random.ts';
import { starPath } from '../../src/lib/star-well.ts';
import { reflection, lightReflection } from '../../src/lib/reflection.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { cellCenter } from '../../src/lib/world.ts';
import { stepCircle } from '../../src/lib/circles.ts';

it('星渡りは神託に立ち寄って来た道を戻る時だけ。分かれ道より先には飛ばさない', async () => {
  const env = await loadEnv();
  const oracle = PLACES.find((p) => p.inter?.key === 'oracle');
  for (const [runSeed, seed, needed] of [
    [3361, 1162815686, true],
    [100714, 3755120733, true],
    [101073, 4287580054, true],
    [660, 2485008451, false],
    [101195, 2149533132, false],
  ]) {
    const old = gen(env, seed, oracle, runSeed, 9).level;
    expect(reflection(old, lanternSites(old, 'oracle', seed, 9))).toBeUndefined();
    const l = gen(env, seed, oracle, runSeed, 10).level;
    const lamps = lanternSites(l, 'oracle', seed, 10);
    const cursor = randAt();
    const pair = reflection(l, lamps);
    expect(l.teles).toHaveLength(0);
    expect(l.fixtures.some((f) => f.type === 'tele')).toBe(false);
    expect(!!pair).toBe(needed);
    expect(pair).toEqual(reflection(l, lamps));
    expect(randAt()).toBe(cursor);
    if (!pair) continue;
    const { a, b } = pair;
    const seat = l.rooms.find((r) => r.vault?.k === 'oracle').valtar[0];
    const path = starPath(l, seat);
    const shore = path.at(-1);
    const end = distances(l, l.stairs, unsafeFloor(l));
    const from = distances(l, shore, unsafeFloor(l));
    const [x, z] = cellCenter(a),
      [sx, sz] = cellCenter(seat);
    expect(Math.hypot(x - sx, z - sz)).toBeCloseTo(Math.sqrt(20));
    expect(path).toContain(b);
    expect(end[b]).toBeGreaterThanOrEqual(4);
    expect(from[a]).toBeGreaterThan(0);
    expect(from[a] + end[b]).toBeLessThan(end[shore]);
    for (const c of [a, b]) {
      expect(l.liquid[c] || l.fixCell.has(c) || l.decoCell.has(c) || unsafeFloor(l).has(c)).toBeFalsy();
      expect(l.doors.some((d) => d.i === c || d.j === c) || l.items.some((o) => o.i === c) || lamps.stands.some((s) => s.i === c)).toBe(
        false,
      );
    }
    lamps.read = true;
    l.reflection = pair;
    expect(lightReflection(l)).toBe(pair);
    expect(lightReflection(l)).toBeUndefined();
    expect(l.teles).toHaveLength(1);
    expect(l.fixtures.filter((f) => f.type === 'tele')).toHaveLength(2);
    expect(randAt()).toBe(cursor);
    const ev = { ...pair, lock: -1, type: 'tele' };
    expect(stepCircle(ev, 0.3, 6, false, 1)).toBe(-1);
    expect(stepCircle(ev, 0.3, 6, true, 0.6)).toBe(a);
    expect(stepCircle(ev, 6, 0.2, true, 1)).toBe(-1);
    expect(stepCircle(ev, 6, 2, false, 0.5)).toBe(-1);
    expect(stepCircle(ev, 6, 0.2, true, 0.6)).toBe(b);
  }
});
