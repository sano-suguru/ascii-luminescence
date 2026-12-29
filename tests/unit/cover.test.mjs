import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { chainLightning, conductWater, landElem, nearestFoe, onKilledBy, zapLine } from '../../src/lib/combat.ts';
import { updateProjs, updateRains, updateStatuses } from '../../src/lib/projs.ts';
import { makeRune } from '../../src/lib/gear.ts';
import { keyedPhase } from '../../src/lib/loop.ts';
import { visualRandom, withVisualRand } from '../../src/lib/random.ts';
import { adventure, currentLocation, fight, gear, graphics, player, renderCounts, ui, vfx } from '../../src/lib/state.ts';
import { CELL_COUNT, TILE_FLOOR, LQ_WATER } from '../../src/lib/world.ts';
import { fakeCamera, fakeDom, fakeUniforms } from './fight-cases.mjs';

const target = (z, extra = {}) => ({ x: 34, y: 0, z, ty: { scale: 1 }, visible: true, ...extra });
beforeEach(() => {
  vi.stubGlobal('document', fakeDom().document);
  Object.assign(graphics, { uniforms: fakeUniforms(), camera: fakeCamera() });
  Object.assign(adventure, { dead: false, won: false, runSeed: 202, runState: { taken: new Set(), lordsDone: new Set() } });
  Object.assign(currentLocation, {
    monsters: [],
    level: {
      liquid: new Uint8Array(CELL_COUNT),
      tile: new Uint8Array(CELL_COUNT).fill(TILE_FLOOR),
      ceil: new Float32Array(CELL_COUNT).fill(8),
      doorAt: new Int16Array(CELL_COUNT).fill(-1),
      solid: new Map(),
    },
  });
  Object.assign(ui, { started: true, gallery: null, godMode: false });
  Object.assign(player, { x: 31, z: 27, eye: 1.62, yaw: -Math.PI / 2, pitch: 0, hp: 40 });
  Object.assign(graphics.camera.position, { x: 31, y: 1.62, z: 27 });
  const hand = (type) => ({ atk: makeRune(type), slots: [], turn: 0, slotN: 0, elem: null, trig: null });
  gear.hands = { L: hand('blade'), R: hand('bolt') };
  gear.hands.R.trig = makeRune('kill');
  Object.assign(fight, { projs: [], beamSegs: [], rains: [], marks: [], trigCd: { L: 0, R: 0 } });
});
afterEach(() => vi.unstubAllGlobals());

function bolt() {
  return {
    kind: 'bolt',
    x: 31,
    y: 1.2,
    z: 27,
    vx: 10,
    vy: 0,
    vz: 0,
    homing: 45,
    t: 0,
    hit: new Set(),
    sp: { atk: 'bolt', aff: {}, tr: {} },
  };
}
it.each([
  ['茂みの向こう', { visible: false }],
  ['巻物に化けている敵', { hidden: true }],
  ['骨の山', { down: 1 }],
  ['水に潜った敵', { ty: { habitat: 'deep', scale: 1 }, rise: 0.1 }],
])('連鎖・追う雨・誘導弾・敵を倒した時の術が%sの位置を教えない', (_, state) => {
  const m = target(28, state);
  currentLocation.monsters = [m];
  const rain = { x: 31, z: 27, tick: 1, follow: 1, left: 1 };
  fight.rains = [rain];
  const p = bolt();
  fight.projs = [p];
  updateProjs(0.03);
  updateRains(0.03);
  onKilledBy(target(27, { dead: true }));
  expect([p.vz, rain.x, rain.z, fight.trigCd.R]).toEqual([0, 31, 27, 0]);
  expect(nearestFoe(31, 27, 4, new Set(), 1.2)).toBeNull();
});

it('隠れた相手の方が近くても姿が見える相手へ向かう。姿が消えた後は追わない', () => {
  const seen = target(25),
    hidden = target(28, { visible: false });
  currentLocation.monsters = [hidden, seen];
  const rain = { x: 31, z: 27, tick: 1, follow: 1, left: 1 };
  fight.rains = [rain];
  const p = bolt();
  fight.projs = [p];
  updateProjs(0.03);
  updateRains(0.03);
  expect(p.vz).toBeLessThan(0);
  expect(rain.z).toBeLessThan(27);
  expect(nearestFoe(31, 27, 4, new Set(), 1.2)).toBe(seen);
  expect(nearestFoe(31, 27, 4, new Set([seen]), 1.2)).toBeNull();
  const then = [p.vz, rain.x, rain.z];
  seen.visible = false;
  updateProjs(0.03);
  updateRains(0.03);
  expect([p.vz, rain.x, rain.z]).toEqual(then);
  seen.visible = true;
  onKilledBy(target(27, { dead: true }));
  expect(fight.trigCd.R).toBeGreaterThan(0);
  expect(fight.projs.at(-1).vz).toBeLessThan(0);
});

it('発動と着弾の間に身を隠すと稲妻がそこで途切れ、その先の標的にも飛ばない', () => {
  const start = target(26),
    middle = target(29, { hp: 10, noticed: true }),
    last = target(32, { hp: 10, noticed: true });
  currentLocation.monsters = [start, middle, last];
  fight.boltFx = [];
  fight.zapQueue = [];
  chainLightning(start, 2, 1, 1);
  expect(fight.zapQueue).toHaveLength(2);
  middle.visible = false;
  fight.zapQueue[0].fn();
  middle.visible = true;
  fight.zapQueue[1].fn();
  expect([middle.hp, last.hp, fight.boltFx.length]).toEqual([10, 10, 0]);
});

it('姿が見え続けていれば稲妻が順に伝わる', () => {
  const start = target(26),
    middle = target(29, { hp: 10, noticed: true }),
    last = target(32, { hp: 10, noticed: true });
  currentLocation.monsters = [start, middle, last];
  fight.boltFx = [];
  fight.zapQueue = [];
  chainLightning(start, 2, 1, 1);
  expect(fight.zapQueue).toHaveLength(2);
  fight.zapQueue[0].fn();
  expect([middle.hp, last.hp]).toEqual([9, 10]);
  fight.zapQueue[1].fn();
  expect([middle.hp, last.hp, fight.boltFx.length]).toEqual([9, 9, 2]);
});

// 直に当てた攻撃や水を伝う傷は、草や暗がりを盾にしても通る。
// 一撃で水に2度伝わらず、波紋を出すかどうかで次に引く乱数も変わらない。
function pool(m, ...others) {
  currentLocation.level.liquid.fill(LQ_WATER);
  currentLocation.monsters = [m, ...others];
  fight.boltFx = [];
  fight.zapQueue = [];
  vfx.zapFlash = null;
}
const swimmer = (z, extra = {}) =>
  target(z, { cx: 17, cz: Math.floor(z / 2), hp: 20, wind: 1, noticed: true, key: 'test', seq: z, ...extra });
const spell = { elem: 'thunder', aff: {} };
const lines = () => fight.boltFx.filter((f) => f.amp > 0).map((f) => f.style);
it.each([{ visible: false }, { hidden: true }, { drawHide: true }, { ty: { scale: 1, habitat: 'deep' }, rise: 0 }])(
  '水の中で見えない相手にも一度だけ傷と痺れを与え、位置を示さない %o',
  (flags) => {
    const victim = swimmer(28, flags);
    pool(victim);
    for (let n = 0; n < 2; n++) landElem(spell, 34, 0, 26, 927);
    expect(fight.zapQueue).toHaveLength(1);
    fight.zapQueue[0].fn();
    expect([victim.hp, victim.wind, victim.st.shock]).toEqual([18, 0, 0.3]);
    expect(lines()).toEqual([]);
    expect(vfx.zapFlash).toBeNull();
  },
);
it('目に見えない時は、雷が届いた瞬間もその後の痺れでも火花を残さない。傷と次の乱数は同じ', () => {
  const strike = (flags) => {
    const m = swimmer(27),
      o = swimmer(30, flags);
    pool(m, o);
    renderCounts.particleCount = 0;
    let n = 0;
    // 直接呼んだ時も、粒の揺れを含めて同じ順番で引く。
    return withVisualRand(
      () => ++n * 0.001,
      () => {
        conductWater(m, 4);
        fight.zapQueue[0].fn();
        const impact = renderCounts.particleCount;
        updateStatuses(1 / 6);
        return { impact, after: renderCounts.particleCount, hp: o.hp, next: visualRandom() };
      },
    );
  };
  const known = strike({});
  expect(known.impact).toBeGreaterThan(0);
  expect(known.after).toBeGreaterThan(known.impact);
  expect(known.hp).toBe(17);
  for (const flags of [{ visible: false }, { hidden: true }, { drawHide: true }, { ty: { scale: 1, habitat: 'deep' }, rise: 0 }])
    expect(strike(flags)).toEqual({ impact: 0, after: 0, hp: known.hp, next: known.next });
});
it('雷が届く前に潜る相手、姿を現す相手。水面の線は到着時に決める', () => {
  const duck = swimmer(28),
    rise = swimmer(30, { visible: false });
  pool(duck, rise);
  landElem(spell, 34, 0, 26, 927);
  expect(lines()).toEqual(['ripple']);
  duck.visible = false;
  rise.visible = true;
  for (const z of fight.zapQueue) z.fn();
  expect(lines()).toEqual(['ripple', 'water']);
  expect(fight.boltFx.at(-1).b[2]).toBe(30);
  expect([duck.hp, rise.hp]).toEqual([18, 18]);
});
it('出発点の敵が隠れている時も相手に伝わるが、逆向きに線を引かない', () => {
  const m = swimmer(27, { visible: false }),
    o = swimmer(30);
  pool(m, o);
  conductWater(m, 4);
  landElem(spell, m.x, 0, m.z, 927);
  expect(fight.zapQueue).toHaveLength(1);
  fight.zapQueue[0].fn();
  expect(o.hp).toBe(17);
  expect(lines()).toEqual([]);
});
it('伝染や火の連鎖の線は、両方の姿が見えた時だけ', () => {
  const m = swimmer(27),
    o = swimmer(30, { visible: false });
  pool(m, o);
  const link = () => zapLine(m, o, [1, 1, 1], 'poison');
  link();
  m.hidden = true;
  o.visible = true;
  link();
  m.hidden = false;
  link();
  expect(lines()).toEqual(['poison']);
});
it('火花や稲妻を隠しても、距離ごとに次の攻撃の乱数が従来の並びと一致する', () => {
  const first = (visible, d) => {
    const m = swimmer(27),
      o = swimmer(27 + d, { visible });
    pool(m, o);
    let n = 0;
    return keyedPhase(
      () => ++n * 0.001,
      () => () => 0.5,
      () => {
        conductWater(m, 4);
        fight.zapQueue[0].fn();
        zapLine(m, o, [1, 1, 1], 'fire');
        return visualRandom();
      },
    );
  };
  // 表示を隠す前の版で、水の雷と火の連鎖を同じ順で呼んだ時の次の1個。
  for (const visible of [true, false])
    expect([1, 2, 3, 4, 5].map((d) => Math.round(1000 * first(visible, d)))).toEqual([98, 104, 122, 134, 146]);
});
