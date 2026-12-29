import { describe, expect, it } from 'vitest';
import {
  type Pose,
  type Posed,
  beastShade,
  gapeAt,
  lightWings,
  UNFURL,
  lastPose,
  morphEase,
  morphPairs,
  poseAt,
  shadowBeastForm,
  shadowKingForm,
  stained,
  taintOf,
} from '../../src/lib/bodies/lastking.ts';
import { withVisualRand } from '../../src/lib/random.ts';
import type { Body } from '../../src/lib/bodies/kit.ts';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { lookup, nth } from '../../src/lib/array.ts';
import { MOVES, type Move } from '../../src/lib/moves.ts';

type Act = NonNullable<Posed['act']>;

const FORMS = { final: { form: 'shadowking', make: shadowKingForm }, final2: { form: 'shadowbeast', make: shadowBeastForm } } as const;
const mob = (form: string, act?: Act): Posed => ({
  ty: { ...lookup(MONSTER_TYPES, 'L'), form, boss: true },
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
  it('どの点も、同じ欄を同じ順で持つ（そろわないと、点を描く処理が2倍ほど遅くなる）', () => {
    const kinds = new Set([...shadowKingForm(), ...shadowBeastForm()].map((p) => Object.keys(p).join()));
    expect(kinds.size).toBe(1);
  });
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

describe('王の影の二つの姿のつながり', () => {
  const king = shadowKingForm(),
    beast = shadowBeastForm(),
    pairs = morphPairs(king, beast);
  it('付け根から同じ距離なら元の順を保ち、同じ羽の点から増えた文字だけを遅らせる', () => {
    const wing = { ...nth(king, 0), part: 'feather', sd: -1, ti: 0, y: 0, cx: 0, cy: 0 },
      neck = { ...nth(beast, 0), part: 'hydra', ti: 0 };
    const from = [
      { ...wing, x: 2 },
      { ...wing, x: 1 },
      { ...wing, x: -1 },
    ];
    const to = [0.75, 0.25, 0.5, 0.25, 0.75, 0.5].map((fh) => ({ ...neck, fh }));
    to.push({ ...neck, fh: 0, ti: 1 }, { ...neck, fh: 0, ti: 6 });
    expect([...morphPairs(from, to)]).toEqual([0, 1, 2, -3, -2, -4, -1, -1]);
  });
  it('六本の首は、どれも別の1枚の羽から、左の首は左の羽、右の首は右の羽から伸びる。胸の剣は、王の剣から来る', () => {
    const from = new Map<number, Set<string>>();
    beast.forEach((p, i) => {
      const j = nth(pairs, i),
        q = j === -1 ? null : nth(king, j < 0 ? -2 - j : j);
      if (p.part === 'blade') expect(q?.part).toBe('sword');
      else if (p.part === 'hydra' && p.ti !== 6) {
        if (!q) throw new Error('組が無い');
        expect(q.part).toBe('feather');
        const k = p.ti ?? -1;
        from.set(k, (from.get(k) ?? new Set()).add(`${q.sd},${q.ti}`));
        if (p.fh === 1) expect(Math.sign(q.sd ?? 0)).toBe(k % 2 ? 1 : -1);
      } else expect(q).toBeNull();
    });
    expect([...from.values()].map((s) => s.size)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(new Set([...from.values()].flatMap((s) => [...s])).size).toBe(6);
  });
  it('変身の始めは何も動かず、終わりには全部の点が獣の所にある。首は番号の順に、一番大きな首は最後に伸びる', () => {
    for (const p of beast) expect([morphEase(p, 0), morphEase(p, 1)]).toEqual([0, 1]);
    const head = (k: number): number => {
      const p = beast.find((q) => q.part === 'hydra' && q.ti === k && q.fh === 1);
      if (!p) throw new Error('頭が無い');
      let f = 0;
      while (morphEase(p, f) < 0.5) f += 0.01;
      return f;
    };
    const at = [0, 1, 2, 3, 4, 5, 6].map(head);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(new Set(at).size).toBe(7);
  });
  it('羽は、体力が満ちていれば染まらず口も開かない。半分に近づくと、付け根から先まで染まり、口が開いたり閉じたりする', () => {
    expect([taintOf({ hp: 200, maxHp: 200 }), taintOf({ hp: 150, maxHp: 200 }), taintOf({ hp: 100, maxHp: 200 }), taintOf({})]).toEqual([
      0, 0.5, 1, 0,
    ]);
    const f = king.filter((p) => p.part === 'feather'),
      col = [0, 0, 1] as const,
      dyed = (taint: number): number => f.filter((p) => stained(p, [...col], taint)[2] < 0.9).length / f.length;
    expect(dyed(0)).toBe(0);
    expect(dyed(0.5)).toBeGreaterThan(0.1);
    expect(dyed(0.5)).toBeLessThan(dyed(1));
    const jaw = king.find((p) => p.part === 'maw');
    if (!jaw) throw new Error('羽の先の口が無い');
    const gapes = (hp: number): number[] =>
      Array.from({ length: 80 }, (_, i) => gapeAt(jaw, must(lastPose({ ...mob('shadowking'), hp, maxHp: 200 }, i * 0.1))));
    expect(Math.max(...gapes(200))).toBe(0);
    expect(Math.max(...gapes(105))).toBeGreaterThan(0.9);
    expect(Math.min(...gapes(105))).toBe(0);
  });
  it('床の影は、頭が7つ（目が14）で、体の正面の側へ伸びる。文字は 1000 より少ない', () => {
    const pts: { z: number; eye: boolean }[] = [];
    beastShade(3, 0.5, (_x, z, _yaw, _b, eye) => pts.push({ z, eye }));
    expect(pts.filter((p) => p.eye).length).toBe(14);
    expect(pts.length).toBeLessThan(1000);
    expect(pts.reduce((s, p) => s + p.z, 0) / pts.length).toBeGreaterThan(0.6);
  });
});

it('三つの光が下から一対ずつ開き、王の姿を作る前に乱数を引かない', () => {
  const spread = (t: number) => {
    const arms = new Set<number>();
    let n = 0,
      top = 0;
    withVisualRand(
      () => {
        throw new Error('乱数');
      },
      () =>
        lightWings(UNFURL - t, (x, y, z, ch, j, b, size) => {
          if (!Number.isFinite(x + y + z + b + size) || b < 0 || size <= 0 || ch.length !== 1) throw new Error('輪郭');
          if (x !== 0) arms.add(Math.sign(x) * (j + 1));
          n++;
          top = Math.max(top, y);
        }),
    );
    return { arms: [...arms].sort((a, b) => a - b), n, top };
  };
  expect(spread(0).n).toBe(0);
  expect(spread(0.2).arms).toEqual([-1, 1]);
  expect(spread(0.44).arms).toEqual([-2, -1, 1, 2]);
  expect(spread(0.57).arms).toEqual([-3, -2, -1, 1, 2, 3]);
  let n = 0;
  for (let i = 1; i <= 48; i++) {
    const pose = spread(i / 30);
    expect(pose.n).toBeGreaterThanOrEqual(n);
    n = pose.n;
  }
  const end = spread(UNFURL);
  expect(end.n).toBeLessThan(1000);
  expect(end.top).toBeGreaterThan(4);
  expect(end.top).toBeLessThan(4.4);
});
