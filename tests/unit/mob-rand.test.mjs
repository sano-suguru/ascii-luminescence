import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { lichAura, dragonAura, krakenAura, transformShadow } from '../../src/lib/bodies/auras.ts';
import { buildForm } from '../../src/lib/bodies/build.ts';
import { drawMonster0 } from '../../src/lib/bodies/draw.ts';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { keyedRand, visualRandom, withMobRand, withVisualRand } from '../../src/lib/random.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { soundState, adventure, renderCounts, currentLocation, player } from '../../src/lib/state.ts';
import { swapGlobals } from './ui-cases.mjs';

const realRandom = Math.random;
afterEach(() => {
  Math.random = realRandom;
});

// 見た目の乱数を、シード seed の並びにして、burn 回進めてから、生き物を作って f で覚える物を取り出す
function look(make, f, { seed, burn, own }) {
  Math.random = mulberry32(seed);
  const m = make();
  if (own) m.rnd = keyedRand('mob test', 7);
  for (let i = 0; i < burn; i++) Math.random();
  renderCounts.dynamicGlyphCount = 0;
  renderCounts.particleCount = 0;
  return JSON.stringify(f(m));
}

// f を呼び、止まったら（今の階が無いので）そこまでにする
const stopsAfter = (f) => {
  try {
    f();
  } catch (e) {
    if (!String(e).includes('今の階')) throw e;
  }
};

const base = (ty) => ({ key: 'x', ty, x: 20, z: 20, y: 0, yaw: 0.5, ph: 1, walk: 0, moving: 0, glow: 1, form: buildForm(ty), dead: false });

const CASES = [
  ['不死の王の剣', () => base({ ...MONSTER_TYPES['D'], form: 'lichking', boss: true, scale: 1 }), (m) => (lichAura(m, 1), m.swords)],
  ['古竜の宝', () => base({ ...MONSTER_TYPES['D'], boss: true, scale: 1 }), (m) => (dragonAura(m, 1), m.hoard)],
  ['深みの主の灯り', () => base({ ...MONSTER_TYPES['K'], boss: true, scale: 1 }), (m) => (krakenAura(m, 1), m.lamps)],
  // 眠った姿は、描く処理の頭で作る。その先（マスの明るさ）は階が要るので、Node では止まる。作った姿だけを見る
  ['眠った竜', () => ({ ...base(MONSTER_TYPES['D']), sleep: true }), (m) => (stopsAfter(() => drawMonster0(m, 1)), m.formSleep)],
];

describe('生き物ごとの見た目の乱数', () => {
  // プレイヤーを生き物のそば（まわりの飾りは、遠いと描かない）に置き、終わったら戻す
  const keep = { x: player.x, z: player.z };
  beforeAll(() => {
    player.x = 21;
    player.z = 20;
  });
  afterAll(() => {
    player.x = keep.x;
    player.z = keep.z;
  });
  it('並びに visualRandom を渡すと、今の並びのまま呼ぶ（visualRandom が自分を呼び続けて止まらない、にならない）', () => {
    Math.random = mulberry32(5);
    const want = mulberry32(5)();
    expect(withVisualRand(visualRandom, () => visualRandom())).toBe(want);
    Math.random = mulberry32(5);
    expect(withMobRand({ rnd: visualRandom }, () => visualRandom())).toBe(want);
  });
  for (const [name, make, f] of CASES) {
    it(String(name) + 'は、見た目の乱数をほかで引いた回数によらない', () => {
      const a = look(make, f, { seed: 1, burn: 0, own: true }),
        b = look(make, f, { seed: 2, burn: 13, own: true });
      expect(a).toBe(b);
      // m.rnd が無ければ（直す前と同じ）、違う物になる
      expect(look(make, f, { seed: 1, burn: 0, own: false })).not.toBe(look(make, f, { seed: 2, burn: 13, own: false }));
    });
  }
  it('王の影の二つ目の姿は、見た目の乱数をほかで引いた回数によらない', () => {
    const keep = {
        hist: adventure.history,
        ctx: soundState.ctx,
        on: soundState.on,
        final2: MONSTER_TYPES['final2'],
        D: currentLocation.level,
      },
      restore = swapGlobals({ document: { getElementById: (id) => (id === 'log' ? { innerHTML: '' } : null) }, setTimeout: () => 0 });
    adventure.history = { rulers: [{ title: '第一の王', name: 'アル' }] };
    Object.assign(soundState, { ctx: null, on: false });
    currentLocation.level = null;
    try {
      const make = () => base({ ...MONSTER_TYPES['D'], ch: '&', look: null, form: 'shadowking', sk: 'final', boss: true, scale: 3 }),
        f = (m) => (transformShadow(m), m.form);
      expect(look(make, f, { seed: 1, burn: 0, own: true })).toBe(look(make, f, { seed: 2, burn: 13, own: true }));
      expect(look(make, f, { seed: 1, burn: 0, own: false })).not.toBe(look(make, f, { seed: 2, burn: 13, own: false }));
    } finally {
      adventure.history = keep.hist;
      Object.assign(soundState, { ctx: keep.ctx, on: keep.on });
      currentLocation.level = keep.D;
      if (keep.final2) MONSTER_TYPES['final2'] = keep.final2;
      else delete MONSTER_TYPES['final2'];
      restore();
    }
  });
});
