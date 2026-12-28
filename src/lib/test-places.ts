import { firstEruption } from './craters.ts';
import { workshops } from './workshops.ts';
import { nth } from './array.ts';
import { galleries, WALL_FACES } from './galleries.ts';
import type { LevelExtra } from './state.ts';
import type { Level } from './generate.ts';
import { landmarks, type Journey } from './landmarks.ts';
import { SPECIALS } from './strata.ts';
import { BRANCHES, FINAL_DEPTH, MAP_WIDTH, REALMS } from './world.ts';

/** Node で探した場所を、同じ番号・向き・高さでブラウザから見られるようにする。 */
export function sceneSites(l: Level & LevelExtra, seed: number, journey: Journey, region?: string) {
  return {
    landmark: landmarks(l, seed, journey),
    shop: workshops(l, journey.runSeed),
    formation: l.formation
      ? [
          {
            cell: l.formation.center,
            yaw: l.formation.along === MAP_WIDTH ? 0 : Math.PI / 2,
            height: 6.6,
            kind: l.formation.kind,
            shape: l.formation.shape,
          },
        ]
      : [],
    crater: (l.erupts ?? []).map(({ src }) => ({ cell: src, at: firstEruption(seed, src), flood: l.erupts.flatMap((e) => e.order) })),
    flag: (l.lanterns?.flags ?? []).map((f) => ({ cell: f.i })),
    gallery: [...galleries(l, seed, region ?? l.stratum.k).values()].flatMap((bay) => {
      if (bay.index !== Math.floor(bay.count / 2)) return [];
      const [nx, nz] = nth(WALL_FACES, bay.face);
      return [{ cell: bay.first + (nx * MAP_WIDTH - nz) * bay.index, nx, nz, count: bay.count }];
    }),
    refuge: l.refuge
      ? [
          {
            cell: l.refuge.center,
            kind: l.refuge.kind,
            height: nth(l.ceil, l.refuge.center),
            yaw: Math.abs(l.refuge.inward) === 1 ? Math.PI / 2 : 0,
          },
        ]
      : [],
    court: l.rooms.flatMap((r) =>
      r.court ? [{ cell: r.cy * MAP_WIDTH + r.cx, kind: r.court.kind, height: r.court.height, yaw: r.w >= r.h ? Math.PI / 2 : 0 }] : [],
    ),
    path: (l.byways ?? []).map((p) => ({ cell: p.a, end: p.b, kind: p.kind })),
    circle: l.teles.map((t) => ({ cell: t.a, end: t.b })),
  };
}

/** scene で入口を選ぶときも、実際にテストで生成するときと同じ場所と深さを使う。 */
export function testPlaces() {
  return [
    ...Array.from({ length: FINAL_DEPTH }, (_, i) => ({ depth: i + 1 })),
    ...Object.keys(SPECIALS).map((k) => ({ inter: k })),
    ...Object.values(BRANCHES).flatMap((B) => Array.from({ length: B.len }, (_, i) => ({ branch: B.key, lvl: i + 1 }))),
    ...Object.values(REALMS).map((R) => ({ realm: R.key, depth: R.minD + 2 })),
  ];
}
