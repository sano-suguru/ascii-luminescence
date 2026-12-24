// 王の影の二つの姿の構え（src/lib/bodies/lastking.ts の lastPose・poseAt）の単体テスト：どの技も、溜めの間に体がはっきり動くか、技ごとに違う構えか、
// 終わると元に戻るか。見た目の良し悪しは、画面写真で見る。
import { describe, expect, it } from 'vitest';
import { type Pose, type Posed, lastPose, poseAt, shadowBeastForm, shadowKingForm } from '../../src/lib/bodies/lastking.ts';
import type { Body } from '../../src/lib/bodies/kit.ts';
import { MTYPES } from '../../src/lib/creatures.ts';
import { lookup, nth } from '../../src/lib/array.ts';
import { MOVES, type Move } from '../../src/lib/moves.ts';

type Act = NonNullable<Posed['act']>;

const FORMS = { final: { form: 'shadowking', make: shadowKingForm }, final2: { form: 'shadowbeast', make: shadowBeastForm } } as const;
const mob = (form: string, act?: Act): Posed => ({
  ty: { ...lookup(MTYPES, 'L'), form, boss: true },
  ph: 1,
  walk: 0,
  moving: 0,
  ...(act ? { act } : {}),
});
/** 技 mv を、溜めの残り left の所で構えている act（当たる所は、最後の1つがこれから当たる） */
const act = (mv: Move, phase: Act['phase'], left: number): Act => ({
  mv,
  phase,
  left,
  yaw: 0,
  zones: mv.shape ? Array.from({ length: mv.n ?? 1 }, () => ({ x: 0, z: 0, yaw: 0, left, delay: 0, fade: 0.22 })) : [],
});
const must = (p: Pose | null): Pose => {
  if (!p) throw new Error('構えが無い');
  return p;
};
/** 二つの構えの間で、点が動く長さの平均（体の一部だけが動く技もあるので、一番動いた2割で数える） */
const shift = (body: Body, a: Pose, b: Pose): number => {
  const p: [number, number, number] = [0, 0, 0],
    q: [number, number, number] = [0, 0, 0],
    d = body
      .map((g) => {
        poseAt(g, a, p);
        poseAt(g, b, q);
        return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      })
      .sort((x, y) => y - x),
    n = Math.ceil(d.length / 10);
  return d.slice(0, n).reduce((s, v) => s + v, 0) / n;
};

describe('王の影の構え', () => {
  it('ほかの生き物には、構えは無い', () => expect(lastPose(mob('humanoid'), 1)).toBeNull());
  for (const key of ['final', 'final2'] as const) {
    const { form, make } = FORMS[key],
      body = make(),
      moves = nth([lookup(MOVES, key)], 0),
      rest = must(lastPose(mob(form), 5)),
      wound = moves.map((mv) => must(lastPose(mob(form, act(mv, 'tell', 0.01)), 5)));
    it(`${key}：どの技も、溜め終わりには体の一部が大きく動いていて、技ごとに違う構え`, () => {
      moves.forEach((mv, i) => {
        expect(shift(body, rest, nth(wound, i)), mv.name).toBeGreaterThan(0.12);
        moves.forEach((o, j) => i < j && expect(shift(body, nth(wound, i), nth(wound, j)), `${mv.name}と${o.name}`).toBeGreaterThan(0.12));
      });
    });
    it(`${key}：溜め始めと、隙の終わりには、ふだんの構えとほぼ同じ`, () => {
      for (const mv of moves) {
        const tell = mv.tell + ((mv.n ?? 1) - 1) * (mv.gap ?? 0),
          start = { ...act(mv, 'tell', tell), zones: [] },
          end = { ...act(mv, 'rest', 0.05), zones: [] };
        for (const a of [start, end]) {
          const p = must(lastPose(mob(form, a), 5));
          // 尾の一払いは、ちょうど一回りして終わる
          expect(Math.abs(Math.sin(p.spin)), mv.name).toBeLessThan(0.01);
          expect(shift(body, rest, p), mv.name).toBeLessThan(0.02);
        }
      }
    });
  }
});
