import { keyedRand } from './random.ts';
import { nth } from './array.ts';
import { CELL_COUNT, MAP_WIDTH } from './world.ts';
export const firstEruption = (seed: number, vent: number): number => 8 + keyedRand('first eruption', seed, vent)() * 14;
const offsets = [1, -1, MAP_WIDTH, -MAP_WIDTH];

/** 既に選んだ火口を含めて通路を調べ、通れる時だけ候補を確定して次の噴火に備える。 */
export function reserveCrater(from: number, exit: number, open: (i: number) => boolean): (cells: readonly number[]) => boolean {
  const costs = new Int16Array(CELL_COUNT);
  const queue = new Int16Array(CELL_COUNT);
  const blocked = new Uint8Array(CELL_COUNT);
  const reachable = (): number => {
    costs.fill(-1);
    queue[0] = from;
    costs[from] = 0;
    let n = 1;
    for (let h = 0; h < n; h++) {
      const i = nth(queue, h);

      for (const delta of offsets) {
        const c = i + delta;
        if (costs[c] !== -1 || blocked[c] || !open(c)) continue;
        costs[c] = nth(costs, i) + 1;
        queue[n++] = c;
      }
    }
    return n;
  };
  // 入口から下りまで、噴火前の道に加えて最大18マス（36ワールド単位）まで。
  let openCount = reachable();
  const limit = nth(costs, exit) + 18;
  return (cells) => {
    if (!cells.length) return false;
    const extra = cells.filter((i) => !blocked[i]);
    const src = nth(cells, 0);
    if (blocked[src] || !open(src)) return false;
    blocked[src] = 1;
    if (reachable() < openCount - 1) {
      blocked[src] = 0;
      return false;
    }
    for (const i of extra) blocked[i] = 1;
    const count = reachable(),
      d = nth(costs, exit);
    if (count >= openCount - extra.length && d >= 0 && d <= limit) {
      openCount = count;
      return true;
    }
    for (const i of extra) blocked[i] = 0;
    return false;
  };
}
