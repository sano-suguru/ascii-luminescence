import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { lights, lanternSites, lanternStory, burning, spendLight, chooseLight, isLanterns, trail } from '../../src/lib/lanterns.ts';
import { distances, unsafeFloor } from '../../src/lib/routes.ts';
import { generate, levelSeed, isFinal } from '../../src/lib/levels.ts';
import { adventure, currentLocation, ui, graphics, player, keys, blaze, fight, stealth } from '../../src/lib/state.ts';
import { placeRunesForLevel } from '../../src/lib/altars.ts';
import { updatePlayer } from '../../src/lib/player.ts';
import { hurtPlayer, updateLife } from '../../src/lib/combat.ts';
import { startRoll } from '../../src/lib/chant.ts';
import { updateFoeShots } from '../../src/lib/foeshots.ts';
import { randAt } from '../../src/lib/random.ts';
import { MAP_WIDTH as W, CELL_COUNT, LQ_WATER, LQ_BOG, LQ_DEEP, SF_ICE, SF_MUD, cellCenter } from '../../src/lib/world.ts';
import { RUN_VER, snapRun, applyRun, isRunSave } from '../../src/lib/runsave.ts';
import { EN } from '../../src/lib/lang/en.ts';
import { fakeCamera, fakeDom, fakeUniforms } from './fight-cases.mjs';
import { PLACES } from './gen-places.ts';

function setup(p = PLACES[0]) {
  const { depth, branch = null, realm = null, inter = null } = p;
  Object.assign(currentLocation, { depth, branch, realm, inter, monsters: [], transition: null });
  const seed = levelSeed();
  const l = generate(seed, depth);
  currentLocation.level = l;
  placeRunesForLevel();
  return { l, seed, region: isFinal() ? 'throne' : (branch?.key ?? realm?.key ?? inter?.key ?? l.stratum.k) };
}

beforeEach(() => {
  vi.stubGlobal('document', fakeDom().document);
  Object.assign(graphics, { uniforms: fakeUniforms(), camera: fakeCamera() });
  Object.assign(adventure, {
    dead: false,
    won: false,
    maxHp: 40,
    runSeed: 202,
    runState: { taken: new Set(), lordsDone: new Set(), startChosen: false, altar1: false },
  });
  Object.assign(ui, { started: true, gallery: null, godMode: false });
  Object.assign(stealth, { sneak: false });
  blaze.fire = new Float32Array(CELL_COUNT);
  blaze.scent = new Float32Array(CELL_COUNT);
  Object.assign(player, {
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    eye: 1.62,
    hp: 40,
    rally: 0,
    roll: null,
    rollCd: 0,
    netT: 0,
    lastCell: -1,
    yaw: 0,
    pitch: 0,
  });
  keys.KeyW = false;
  keys.ShiftLeft = false;
});
afterEach(() => vi.unstubAllGlobals());

it('30地点で安全な床に実物の灯籠があり、既存の品・乱数に影響せず、候補が重ならない', () => {
  const kinds = new Set();
  for (const p of PLACES) {
    const { l, seed, region } = setup(p),
      old = JSON.stringify(l.items),
      at = randAt();
    const lamps = lanternSites(l, region, seed);
    expect(lamps).toEqual(lanternSites(l, region, seed));
    expect(isLanterns(lamps)).toBe(true);
    expect(at).toBe(randAt());
    expect(JSON.stringify(l.items)).toBe(old);
    const blocked = unsafeFloor(l);
    if (l.gate) blocked.add(l.gate.cell);
    const dist = distances(l, l.start, blocked);
    expect(new Set(lamps.stands.map((s) => s.light)).size).toBe(lamps.stands.length);
    expect(EN[lanternStory(region)]).toBeTruthy();
    for (const { i, light } of lamps.stands) {
      kinds.add(light);
      expect(dist[i]).toBeGreaterThanOrEqual(5);
      expect(l.liquid[i] || l.thin[i] || l.bridge[i]).toBeFalsy();
      expect(l.items.some((it) => it.i === i) || l.traps.some((t) => t.i === i) || l.fixCell.has(i) || l.decoCell.has(i)).toBe(false);
      expect(EN[lights[light].hint]).toBeTruthy();
      expect(EN[lights[light].name]).toBeTruthy();
    }
  }
  expect(kinds).toEqual(new Set(Object.keys(lights)));
});

it('陸が埋まる水没神殿では、降り口を通らず行き来できる浅瀬に渡し守の舟が出る', () => {
  adventure.runSeed = 90433;
  adventure.runState.layout = 10;
  const { l, seed, region } = setup({ depth: 8, branch: { key: 'sunken', lvl: 2, len: 2, ret: 9 } });
  const at = randAt();
  expect(lanternSites(l, region, seed, 9)).toBeUndefined();
  const lamps = lanternSites(l, region, seed, 10);
  expect(lamps).toEqual(lanternSites(l, region, seed, 10));
  expect(randAt()).toBe(at);
  expect(lamps.stands).toHaveLength(1);
  const i = lamps.stands[0].i;
  expect(l.liquid[i]).toBe(LQ_WATER);
  const start = distances(l, l.start, unsafeFloor(l), new Set([l.stairs, l.upstairs]));
  expect(start[i]).toBe(8);
  expect(start[i] + distances(l, l.stairs, unsafeFloor(l))[i] - start[l.stairs]).toBe(4);
  expect(l.thin[i] || l.bridge[i] || l.fixCell.has(i) || l.decoCell.has(i) || l.vaultCell[i]).toBeFalsy();
  expect(l.spawns.some((s) => s.cx + s.cz * W === i) || l.traps.some((t) => t.i === i) || l.items.some((o) => o.i === i)).toBe(false);
  expect(chooseLight(lamps, i)).toBe('current');
  expect(burning(lamps)).toBe('current');
  expect(isLanterns(JSON.parse(JSON.stringify(lamps)))).toBe(true);
});

it('灯を選ぶと対の火は消え、復帰後も同じ位置と使った印を保つ。余分な座標や存在しない種類を受け入れない', () => {
  const { l, seed, region } = setup(PLACES[5]);
  const lamps = lanternSites(l, region, seed);
  expect(lamps.stands).toHaveLength(2);
  const [a, b] = lamps.stands;
  expect(chooseLight(lamps, -1)).toBeUndefined();
  expect(chooseLight(lamps, a.i)).toBe(a.light);
  expect(chooseLight(lamps, b.i)).toBeUndefined();
  expect(spendLight(lamps, b.light)).toBe(false);
  expect(burning(lamps)).toBe(a.light);
  expect(spendLight(lamps, a.light)).toBe(true);
  expect(spendLight(lamps, a.light)).toBe(false);
  adventure.runState.lanterns = { m: lamps };
  const s = JSON.parse(JSON.stringify(snapRun()));
  expect(s.v).toBe(RUN_VER);
  expect(isRunSave(s)).toBe(true);
  applyRun(s);
  const written = adventure.runState.lanterns.m;
  expect(written).toEqual(lamps);
  expect(burning(written)).toBeUndefined();
  expect(chooseLight(written, b.i)).toBeUndefined();
  for (const bad of [{ i: -1 }, { i: CELL_COUNT }, { light: 'other' }, { light: '__proto__' }]) {
    s.rs.lanterns.m.stands[0] = { ...a, ...bad };
    expect(isRunSave(s)).toBe(false);
  }
});

it('神託所で最後の通路が落ちない。崩落後にも水に入らず立てる所で声が届く', () => {
  adventure.runSeed = 3361;
  const { l, seed } = setup(PLACES.find((p) => p.inter?.key === 'oracle'));
  const m = l.rooms.find((r) => r.mdata?.type === 'collapse').mdata;
  expect(m.pit.length).toBeGreaterThan(0);
  expect(m.pit.length).toBeLessThan(m.cracks.length);
  const sign = lanternSites(l, 'oracle', seed).sign;
  const dist = distances(l, l.start, unsafeFloor(l));
  expect(dist[sign]).toBeGreaterThan(0);
  expect(dist[l.stairs]).toBeGreaterThan(0);
  expect(l.liquid[sign]).toBe(0);
  const seat = l.rooms.find((r) => r.vault?.k === 'oracle').valtar[0];
  const [x, z] = cellCenter(sign),
    [sx, sz] = cellCenter(seat);
  expect(Math.hypot(x - sx, z - sz)).toBeLessThan(3.4);
});

it('道案内の灯は壁越しの直線でなく、町の道を曲がって目的地から階段までたどれる', () => {
  const { l, seed } = setup(PLACES.find((p) => p.inter?.key === 'town'));
  const goal = lanternSites(l, 'town', seed)?.sign;
  expect(goal).toBeGreaterThan(0);
  let from = l.start;
  for (const target of [goal, l.stairs]) {
    const blocked = unsafeFloor(l),
      steps = distances(l, from, blocked)[target];
    expect(steps).toBeGreaterThan(0);
    for (let k = 0; k < steps; k++) {
      const path = trail(l, from, target === l.stairs ? [] : [target]);
      expect(path[0]).toBe(from);
      expect([1, W]).toContain(Math.abs(path[1] - from));
      expect(l.solid.has(path[1])).toBe(false);
      from = path[1];
    }
    expect(from).toBe(target);
  }
});

it.each(['town', 'oracle'])('階段の反対側に出ても、道案内の灯は降りずに道しるべへ回る（%s）', (kind) => {
  adventure.runSeed = 6;
  const { l, seed } = setup(PLACES.find((p) => p.inter?.key === kind));
  const sign = lanternSites(l, kind, seed).sign;
  const from = l.stairs + (kind === 'town' ? 1 : W);
  const avoid = unsafeFloor(l);
  avoid.add(l.stairs);
  const length = distances(l, from, avoid)[sign];
  expect(length).toBeGreaterThan(1);
  let at = from;
  for (let k = 0; k < length; k++) {
    const route = trail(l, at, [sign]);
    expect(route).not.toContain(l.stairs);
    expect(route[0]).toBe(at);
    at = route[1];
  }
  expect(at).toBe(sign);
  expect(trail(l, from, [])).toEqual([from, l.stairs]);
  expect(trail(l, from, [l.stairs])).toEqual([from, l.stairs]);
  // 以前のセーブなどで対象が塞がれていても、勝手に次の階へ誘わない。
  l.solid.set(sign, 1);
  expect(trail(l, from, [sign])).toEqual([]);
});

function equip(light) {
  const { l } = setup();
  const [x, z] = cellCenter(l.start);
  Object.assign(player, { x, z, vx: 0, vz: 0, lastCell: l.start });
  const lamps = (l.lanterns = { region: 'maze', stands: [{ i: l.start, light }], spent: false });
  chooseLight(lamps, l.start);
  return l;
}
it('門番は大きい傷だけを一度減らし、弔いの灯では反撃できる時間が延びる', () => {
  const l = equip('stone');
  hurtPlayer(3, '炎');
  expect(player.hp).toBe(37);
  hurtPlayer(7, '炎');
  expect(player.hp).toBe(34);
  expect(l.lanterns.spent).toBe(true);
  hurtPlayer(7, '炎');
  expect(player.hp).toBe(27);
  const keep = player.rally / player.rallyRate;
  player.rally = 0;
  equip('rally');
  hurtPlayer(7, '炎');
  expect(player.rally / player.rallyRate).toBeCloseTo(keep + 1.6);
});

it('鏡は自分に当たった最初の一発を消す。転がって避ける間は使わない', () => {
  const l = equip('mirror');
  const shot = {
    x: player.x,
    y: player.eye - 0.45,
    z: player.z,
    vx: 0,
    vy: 0,
    vz: 0,
    t: 0,
    src: { ty: { name: 'ゴブリン', ch: 'g', col: [1, 0.2, 0.8] } },
    name: '光の矢',
    dmg: 5,
  };
  startRoll();
  fight.foeShots = [{ ...shot }];
  updateFoeShots(0.01);
  expect(l.lanterns.spent).toBe(false);
  expect(fight.foeShots[0].dodged).toBe(true);
  player.roll = null;
  fight.foeShots = [{ ...shot }, { ...shot }];
  updateFoeShots(0.01);
  expect(l.lanterns.spent).toBe(true);
  expect(fight.foeShots).toHaveLength(0);
  expect(player.hp).toBe(35);
});

it('火床でのみ炎の床を歩ける。踊り子は回避の間隔を縮める', () => {
  const l = equip('ash');
  blaze.fire[l.start] = 1;
  updateLife(0.51);
  expect(player.hp).toBe(40);
  equip('step');
  updateLife(0.51);
  expect(player.hp).toBe(39);
  startRoll();
  expect(player.rollCd).toBe(0.8);
});

it('走る・忍び足・浅瀬・泥・網・氷の上の足取りがそれぞれ変わる', () => {
  const speed = (kind, liquid = 0, surface = 0, web = false) => {
    const l = equip(kind);
    l.liquid[l.start] = liquid;
    l.surface[l.start] = surface;
    if (web) l.webAt = new Map([[l.start, { gone: false }]]);
    updatePlayer(0.04);
    return -player.vz;
  };
  keys.KeyW = keys.ShiftLeft = true;
  expect(speed('wind')).toBeCloseTo(speed('step') * 1.2);
  keys.ShiftLeft = false;
  const normal = speed('step');
  stealth.sneak = true;
  expect(speed('step')).toBeLessThan(normal);
  expect(speed('hush')).toBeCloseTo(normal);
  stealth.sneak = false;
  for (const kind of [LQ_WATER, LQ_BOG, LQ_DEEP]) {
    expect(speed('current', kind)).toBeGreaterThan(speed('step', kind));
  }
  expect(speed('current', 0, SF_MUD)).toBeCloseTo(normal);
  expect(speed('thread', 0, 0, true)).toBeCloseTo(normal);
  expect(speed('step', 0, 0, true)).toBeLessThan(normal);
  expect(speed('grip', 0, SF_ICE)).toBeCloseTo(normal);
  expect(speed('step', 0, SF_ICE)).toBeLessThan(normal);
});
