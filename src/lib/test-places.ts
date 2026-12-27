import { SPECIALS } from './strata.ts';
import { BRANCHES, FINAL_DEPTH, REALMS } from './world.ts';

/** scene で入口を選ぶときも、実際にテストで生成するときと同じ場所と深さを使う。 */
export function testPlaces() {
  return [
    ...Array.from({ length: FINAL_DEPTH }, (_, i) => ({ depth: i + 1 })),
    ...Object.keys(SPECIALS).map((k) => ({ inter: k })),
    ...Object.values(BRANCHES).flatMap((B) => Array.from({ length: B.len }, (_, i) => ({ branch: B.key, lvl: i + 1 }))),
    ...Object.values(REALMS).map((R) => ({ realm: R.key, depth: R.minD + 2 })),
  ];
}
