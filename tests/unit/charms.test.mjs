// 護符の、動きが戦いにつながる効き目（src/lib/charms.ts）と、恩恵の選択肢（src/lib/panels.ts の blessUseful）の単体テスト。
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { nth } from '../../src/lib/array.ts';
import { CHARM, chargeRun, charmMult, lampSlow, passAilment, rollBump, wardTake } from '../../src/lib/charms.ts';
import { MTYPES } from '../../src/lib/creatures.ts';
import { applyHit, wallSlam } from '../../src/lib/combat.ts';
import { levelChoices, blessUseful } from '../../src/lib/panels.ts';
import { adv, clock, gear, here, lantern, player } from '../../src/lib/state.ts';

const hands = (...b) => ({
  L: { atk: null, slots: [null, null], slotN: 2 },
  R: { atk: null, slots: [null, null], slotN: 2 },
  B: { b0: b[0] ? { uid: 1, type: b[0] } : null, b1: b[1] ? { uid: 2, type: b[1] } : null },
});
const wear = (...b) => {
  gear.hands = hands(...b);
};
const mob = (o = {}) => ({ key: 'O', ty: MTYPES.O, x: 1.5, y: 0, z: 0, hp: 50, maxHp: 50, noticed: true, form: [], ...o });
const save = {};
beforeEach(() => {
  save.monsters = here.monsters;
  save.run = adv.runState;
  adv.runState = { bodyOpen: 2, taken: {} };
  Object.assign(player, { x: 0, z: 0, hp: 40, roll: null, runT: 0, runHit: 0, runEnd: 0, wardAt: 0 });
  clock.time = 100;
  gear.bag = [];
  here.monsters = [];
});
afterEach(() => {
  here.monsters = save.monsters;
  adv.runState = save.run;
  gear.hands = null;
  gear.bag = [];
});
describe('護符', () => {
  it('着けていなければ、何も変わらない', () => {
    wear();
    const m = mob({ noticed: false });
    here.monsters = [m];
    chargeRun(5, true);
    expect([charmMult(m), lampSlow(m), wardTake(10)]).toEqual([1, 1, 10]);
  });
  it('疾風：走り続けると、次の一振りだけが重くなる', () => {
    wear('swift');
    const m = mob();
    for (let t = 0; t < 1.4; t += 0.1) chargeRun(0.1, true);
    expect(charmMult(m)).toBe(1);
    chargeRun(0.2, true);
    expect(charmMult(m)).toBe(CHARM.swift.mult[1]);
    expect(charmMult(mob())).toBe(CHARM.swift.mult[1]); // 同じ一振りが当たった別の敵
    clock.time += 0.3;
    expect(charmMult(m)).toBe(1);
    // 止まると、勢いは消える
    chargeRun(2, true);
    clock.time += 1;
    chargeRun(0.1, false);
    expect(charmMult(m)).toBe(1);
  });
  it('忍び足：気づいていない敵にだけ重い', () => {
    wear('hush');
    expect(charmMult(mob())).toBe(1);
    expect(charmMult(mob({ noticed: false }))).toBe(CHARM.hush.mult[1]);
  });
  it('灯火：灯りの中の敵だけが鈍る', () => {
    wear('lamp');
    lantern.r = 8.2;
    expect(lampSlow(mob())).toBe(CHARM.lamp.slow[1]);
    expect(lampSlow(mob({ x: 12 }))).toBe(1);
  });
  it('余韻：倒した敵の燃焼と毒が、一番近い敵へ移る', () => {
    wear('linger');
    const a = mob({ st: { burn: 1, poison: 4 } }),
      b = mob({ x: 3 }),
      c = mob({ x: 5 });
    here.monsters = [a, b, c];
    passAilment(a);
    expect([b.st.burn, b.st.poison, c.st]).toEqual([3, 4, undefined]);
  });
  it('守り：輪が戻るまでは一度だけ半分にし、まわりを押し返す', () => {
    wear('ward');
    const m = mob({ ty: MTYPES.k, wind: 0.5 });
    here.monsters = [m];
    expect(wardTake(10)).toBe(5);
    expect([m.kx > 1, m.wind]).toEqual([true, 0]);
    expect(wardTake(10)).toBe(10);
    clock.time += CHARM.ward.back[1] + 0.1;
    expect(wardTake(10)).toBe(5);
  });
  it('身軽：1回の転がりで、同じ敵には1度だけ体当たりする', () => {
    wear('roll');
    const m = mob({ x: 0.8 });
    here.monsters = [m];
    rollBump();
    expect(m.hp).toBe(50);
    player.roll = { t: 0, dx: 1, dz: 0 };
    adv.runStats = { kills: 0 };
    rollBump();
    rollBump();
    expect(m.hp).toBe(50 - CHARM.roll.dmg[1]);
  });
});
describe('恩恵の選択肢', () => {
  it('持っていない性質の恩恵は出ない。持てば出る', () => {
    wear();
    const seen = (n) => {
      const out = new Set();
      let k = 0;
      const r = () => ((k = (k * 1103515245 + 12345) >>> 0), k / 2 ** 32);
      for (let q = 0; q < n; q++) for (const o of levelChoices(r)) if (o.kind === 'bless') out.add(o.k);
      return out;
    };
    const none = seen(200);
    for (const k of ['kindle', 'scorch', 'shatter', 'branch', 'momentum']) expect(none.has(k), k).toBe(false);
    gear.bag = [{ uid: 9, type: 'fire' }];
    expect([blessUseful('kindle'), blessUseful('momentum'), blessUseful('shatter')]).toEqual([true, true, false]);
    gear.bag = [];
    nth(gear.hands.L.slots, 0) ?? (gear.hands.L.slots[0] = { uid: 8, type: 'ice' });
    expect(blessUseful('shatter')).toBe(true);
  });
});
describe('武器の特性', () => {
  const spec = (tr) => ({ atk: 'orb', elem: null, tr, aff: {} });
  const hit = (tr) => {
    const m = mob({ hp: 100, maxHp: 100 });
    here.monsters = [m];
    applyHit(m, 20, spec(tr));
    return 100 - m.hp;
  };
  it('速さ：速いほど、傷も増える', () => {
    wear();
    expect([hit({}), hit({ speed: 1 }), hit({ speed: 5 })]).toEqual([20, 22, 28]);
  });
  it('押し返し：付いていれば、壁に打ちつけた時に傷つけて構えを崩す。付いていなければ何も起きない', () => {
    const m = mob({ hp: 50, wind: 0.4, lastKnock: 1 });
    here.monsters = [m];
    wallSlam(m, 3);
    expect([m.hp, m.wind]).toEqual([50, 0.4]);
    m.lastKnock = 2.1;
    wallSlam(m, 3);
    expect([m.hp, m.wind]).toEqual([44, 0]);
  });
});
