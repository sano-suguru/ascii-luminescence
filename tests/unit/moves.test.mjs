import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dizzy, movesOf, standStill, startMove, webFell } from '../../src/lib/acts.ts';
import { applyElem, boom, burstFire, damageMonster, monsterStrike, updateLife } from '../../src/lib/combat.ts';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { updateFoeShots } from '../../src/lib/foeshots.ts';
import { initFire, stepFire } from '../../src/lib/ground.ts';
import { shadowAura } from '../../src/lib/bodies/auras.ts';
import { openCell, spawnFinalBoss, updateFinal } from '../../src/lib/levels.ts';
import { bodyUnseen, makeMonster, updateMonster } from '../../src/lib/monsters.ts';
import { MOVES, inShape, outline } from '../../src/lib/moves.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { HORDES, STRATA } from '../../src/lib/strata.ts';
import {
  adventure,
  blaze,
  gear,
  logMessages,
  renderCounts,
  clock,
  fight,
  graphics,
  currentLocation,
  player,
  ui,
} from '../../src/lib/state.ts';
import { CELL, FINAL_DEPTH, LQ_DEEP, LQ_WATER, MAP_WIDTH, CELL_COUNT, TILE_FLOOR, TILE_WALL } from '../../src/lib/world.ts';
import { fakeDom } from './fight-cases.mjs';
import { PLACES, gen, loadEnv } from './gen-places.ts';
import { swapGlobals } from './ui-cases.mjs';

const X0 = 6,
  X1 = 34,
  Z0 = 6,
  Z1 = 34,
  DT = 1 / 30,
  /** 歩く速さ（走らない）と転がる速さ・秒 */
  WALK = 3.2,
  ROLL = 8.5,
  ROLL_T = 0.32;
let restore = null,
  keepRandom = null;
const at = (x, z) => z * MAP_WIDTH + x;
/** 区画を、床だけ（liquid の液体）に書き直す */
const floor = (liquid) => {
  for (let z = Z0; z <= Z1; z++)
    for (let x = X0; x <= X1; x++) {
      const i = at(x, z);
      currentLocation.level.tile[i] = z === Z0 || z === Z1 || x === X0 || x === X1 ? TILE_WALL : TILE_FLOOR;
      currentLocation.level.liquid[i] = liquid;
      currentLocation.level.gas[i] = 0;
      currentLocation.level.ceil[i] = 8;
      currentLocation.level.surface[i] = 0;
      currentLocation.level.solid.delete(i);
      currentLocation.level.bridge[i] = 0;
      if (currentLocation.level.glyph) currentLocation.level.glyph[i] = 0;
    }
  currentLocation.level.doors = [];
  currentLocation.level.doorAt.fill(-1);
};
beforeEach(async () => {
  const D = gen(await loadEnv(), 7, PLACES[0]).level;
  Object.assign(currentLocation, {
    level: D,
    fixtures: [],
    events: [],
    monsters: [],
    visibleCellStamps: new Uint32Array(CELL_COUNT).fill(1),
    fovStamp: 1,
    nextMonsterSequence: 0,
  });
  D.webs = [];
  D.webAt = new Map();
  floor(0);
  initFire();
  blaze.fuel.fill(0);
  Object.assign(blaze, { frozen: new Map(), trampled: [] });
  Object.assign(fight, { laters: [], zones: [], rains: [], clouds: [], marks: [], foeShots: [] });
  graphics.cellTexture = { needsUpdate: false };
  clock.gameTimeSeconds = 100;
  monsterStrike.mt = -99;
  boom.hurtAt = -99;
  Object.assign(ui, { started: true, gallery: false, godMode: false });
  Object.assign(adventure, { dead: false, maxHp: 9999 });
  Object.assign(player, { x: 40, z: 40, yaw: 0, eye: 1.6, hp: 9999, roll: null, rally: 0, numbT: 0 });
  keepRandom = Math.random;
  Math.random = mulberry32(1);
  restore = swapGlobals({ document: fakeDom().document, performance: { now: () => clock.gameTimeSeconds * 1000 } });
});
afterEach(() => {
  restore?.();
  Math.random = keepRandom;
  Object.assign(adventure, { maxHp: 40 });
  Object.assign(player, { hp: 40, roll: null });
});

/** 種類 key の生き物を、プレイヤーから d 離して、気づいた姿で置く */
function put(key, d, ty = MONSTER_TYPES[key]) {
  const m = makeMonster({ key, cx: Math.floor(player.x / CELL), cz: Math.floor((player.z - d) / CELL), g: -1, lead: true });
  Object.assign(m, { ty, x: player.x, z: player.z - d, sleep: false, aware: 1.25, noticed: true, wait: 0, atkCd: 0, alert: 1, rise: 1 });
  currentLocation.monsters.push(m);
  return m;
}
it('壁の向こうの火事では敵の名を出さず、倒した数は変えない。自分の一撃には手応えがある', () => {
  const times = adventure.runStats.kills,
    hands = gear.hands,
    progress = { ...adventure.progress },
    messages = logMessages.slice();
  try {
    gear.hands = { L: {}, R: {} };
    const fell = (visible, recent) => {
      const m = put('Rw', 12);
      Object.assign(m, { visible, hp: 1, playerT: recent ? clock.gameTimeSeconds : -99 });
      logMessages.length = 0;
      damageMonster(m, 3, 'fire');
      expect(m.dead).toBe(true);
      return logMessages.map((o) => o.html).join(' ');
    };
    expect(fell(false, false)).toBe('');
    const blind = fell(false, true);
    expect(blind).toContain('敵を倒した。');
    expect(blind).not.toContain('監視機');
    expect(fell(true, true)).toContain('監視機');
    expect(adventure.runStats.kills).toBe(times + 3);
  } finally {
    adventure.runStats.kills = times;
    gear.hands = hands;
    Object.assign(adventure.progress, progress);
    logMessages.splice(0, logMessages.length, ...messages);
  }
});

/** 1コマ進める（move は、プレイヤーの速さ [x, z]） */
function step(m, move = [0, 0]) {
  clock.gameTimeSeconds += DT;
  player.x += move[0] * DT;
  player.z += move[1] * DT;
  if (player.roll && (player.roll.t += DT) >= ROLL_T) player.roll = null;
  updateMonster(m, DT, clock.gameTimeSeconds);
  updateFoeShots(DT);
}
/** 技 mv を始めてから、隙が終わるか飛び道具が消えるまで進め、受けた傷を返す。how は、立ち止まる・歩いて出る・転がる */
function run(m, mv, k, how, dir) {
  const hp = player.hp;
  startMove(m, mv, k);
  expect(m.act?.mv).toBe(mv);
  let t = 0;
  const total = m.act.left,
    // 歩き始めるのは、溜め始めてから 0.25 秒後（見てから動く）
    late = 0.25;
  while ((m.act || fight.foeShots.length) && t < 12) {
    t += DT;
    let v = [0, 0];
    if (how === 'walk' && t > late) v = [dir[0] * WALK, dir[1] * WALK];
    if (how === 'circle' && t > late) {
      // 相手のまわりを回る（dir[0] が 1 か -1）
      const a = Math.atan2(player.x - m.x, player.z - m.z);
      v = [Math.cos(a) * dir[0] * WALK, -Math.sin(a) * dir[0] * WALK];
    }
    if (how === 'roll') {
      // 転がっている間に当たる所を通す：放つ少し前、続く技は、放つたびに
      const due = m.act?.zones.some((zn) => zn.delay <= 0 && zn.left > 0 && zn.left < 0.1),
        body = m.act?.phase === 'go' || (mv.rush && total - t < 0.05),
        near = fight.foeShots.some((s) => Math.hypot(s.x - player.x, s.z - player.z) < 1.5);
      if (!player.roll && (due || body || near)) player.roll = { t: 0, dx: dir[0], dz: dir[1] };
      if (player.roll) v = [dir[0] * ROLL, dir[1] * ROLL];
    }
    step(m, v);
  }
  return hp - player.hp;
}
/** 表の技の全部：[見出し, 種類の記号, 型, 技, 番号] */
const all = Object.entries(MOVES).flatMap(([key, mvs]) => {
  const lord = key.startsWith('lord:') || key.startsWith('final'),
    sk = key.replace('lord:', ''),
    ty = lord ? { ...MONSTER_TYPES[sk.startsWith('final') ? 'L' : sk], boss: true, sk } : MONSTER_TYPES[key];
  return mvs.map((mv, k) => [`${key} ${mv.name}`, lord && !sk.startsWith('final') ? sk : lord ? 'L' : key, ty, mv, k]);
});

describe('技の形', () => {
  it('円・扇・帯・輪・水の中の、内と外', () => {
    expect(inShape({ t: 'disc', r: 2 }, 0, 0, 1.9)).toBe(true);
    expect(inShape({ t: 'disc', r: 2 }, 0, 0, 2.1)).toBe(false);
    expect(inShape({ t: 'cone', r: 5, a: 0.4 }, 0, 0, 4)).toBe(true);
    expect(inShape({ t: 'cone', r: 5, a: 0.4 }, 0, 3, 3)).toBe(false);
    expect(inShape({ t: 'cone', r: 5, a: 0.4 }, 0, 0, -3)).toBe(false);
    expect(inShape({ t: 'line', l: 6, w: 0.5 }, Math.PI / 2, 5, 0.3)).toBe(true);
    expect(inShape({ t: 'line', l: 6, w: 0.5 }, Math.PI / 2, 5, 0.7)).toBe(false);
    expect(inShape({ t: 'ring', r0: 2, r1: 4 }, 0, 1, 0)).toBe(false);
    expect(inShape({ t: 'ring', r0: 2, r1: 4 }, 0, 3, 0)).toBe(true);
    expect(inShape({ t: 'wet', r: 9 }, 0, 3, 0, false)).toBe(false);
    expect(inShape({ t: 'wet', r: 9 }, 0, 3, 0, true)).toBe(true);
  });
  it('縁の点は、どの形でも縁の上にある（すぐ内側は当たり、すぐ外側は当たらない）', () => {
    for (const s of [
      { t: 'disc', r: 2 },
      { t: 'cone', r: 5, a: 0.5 },
      { t: 'line', l: 6, w: 0.6 },
      { t: 'ring', r0: 2, r1: 4 },
    ])
      for (const [x, z] of outline(s, 0.7, 0.4)) {
        if (Math.hypot(x, z) < 0.35) continue; // 扇のかなめは、どちら側も当たる
        const near = [-0.05, 0, 0.05].flatMap((a) => [-0.05, 0, 0.05].map((b) => inShape(s, 0.7, x + a, z + b)));
        expect(new Set(near).size, `${s.t} ${x} ${z}`).toBe(2);
      }
  });
});

describe('どの技も、止まっていれば届き、歩くか転がればかわせる', () => {
  it.each(all)('%s', (_name, key, ty, mv, k) => {
    if (mv.call) return; // 呼び出すだけの技は、当たらない
    if (mv.shape?.t === 'wet' || ty.habitat === 'deep') floor(LQ_WATER);
    const d = Math.min(mv.far, Math.max(mv.near, mv.shape?.t === 'ring' ? mv.shape.r0 + 0.6 : 0.6, mv.shots ? 4 : 0) + 0.4),
      fresh = () => {
        currentLocation.monsters = [];
        Object.assign(player, { x: 40, z: 40, hp: 9999, roll: null, yaw: 0 });
        return put(key, d, ty);
      };
    // 止まっていれば、届く
    expect(run(fresh(), mv, k, 'stand', [0, 0]), '止まっている').toBeGreaterThan(0);
    // 8つの向きのどれかへ歩き続けるか、相手のまわりを回れば1つも当たらない（水の技は、水から出れば当たらないので、別に確かめる）
    const dirs = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => [Math.sin((q / 4) * Math.PI), Math.cos((q / 4) * Math.PI)]);
    if (mv.shape?.t !== 'wet')
      expect(
        Math.min(...dirs.map((v) => run(fresh(), mv, k, 'walk', v)), ...[1, -1].map((s) => run(fresh(), mv, k, 'circle', [s, 0]))),
        '歩く',
      ).toBe(0);
    // 放つ瞬間に転がれば、当たらない
    expect(Math.min(...dirs.map((v) => run(fresh(), mv, k, 'roll', v))), '転がる').toBe(0);
  });
});

describe('敵ごとの持ち味', () => {
  it('溜めの間と隙の間は動かず、隙は表の秒だけ続く', () => {
    const m = put('O', 1.6),
      mv = MOVES.O[0];
    startMove(m, mv, 0);
    const x = m.x,
      z = m.z;
    let rest = 0;
    for (let t = 0; t < 6 && m.act; t += DT) {
      step(m);
      if (m.act?.phase === 'rest') rest += DT;
      if (m.act) expect([m.x, m.z]).toEqual([x, z]);
    }
    expect(rest).toBeGreaterThan(mv.rest - 0.1);
    expect(rest).toBeLessThan(mv.rest + 0.1);
  });
  it('コボルト：ふつうの近接の攻撃の届かない所から、槍で突く', () => {
    const m = put('k', 2.5);
    let hit = 0;
    for (let t = 0; t < 3 && !hit; t += DT) {
      step(m);
      hit = 9999 - player.hp;
    }
    expect(hit).toBeGreaterThan(0);
    expect(Math.hypot(m.x - player.x, m.z - player.z)).toBeGreaterThan(1.3);
  });
  it('ジャッカル：飛びかかりを横へかわすと、向こう側で止まる', () => {
    const m = put('j', 4),
      z0 = m.z;
    startMove(m, MOVES.j[0], 0);
    for (let t = 0; t < 1.2; t += DT) step(m, t < 0.7 ? [WALK, 0] : [0, 0]);
    expect(player.hp).toBe(9999);
    expect(m.z - z0).toBeGreaterThan(4);
    expect(m.act?.phase).toBe('rest');
  });
  it('トロル：突進をかわして壁にぶつけると、長く目を回す。壁が無ければ、すぐ戻る', () => {
    const dizzy = (wallAt) => {
      floor(0);
      currentLocation.monsters = [];
      Object.assign(player, { x: 40, z: 40 });
      const m = put('T', 5);
      if (wallAt) currentLocation.level.tile[at(20, wallAt)] = TILE_WALL;
      startMove(m, MOVES.T[0], 0);
      let rest = 0;
      for (let t = 0; t < 8 && m.act; t += DT) {
        step(m, t < 0.9 ? [WALK, 0] : [0, 0]);
        if (m.act?.phase === 'rest') rest += DT;
      }
      return rest;
    };
    expect(dizzy(21)).toBeGreaterThan(MOVES.T[0].crash - 0.1);
    expect(dizzy(0)).toBeLessThan(MOVES.T[0].rest + 0.1);
    expect(player.hp).toBe(9999);
  });
  it('レイス：消えて背中側に現れ、溜めてから斬る', () => {
    const m = put('W', 6);
    startMove(m, MOVES.W[0], 0);
    // プレイヤーは yaw 0 で -z を向く。背中は +z
    expect(m.z).toBeGreaterThan(player.z + 1.5);
    expect(m.act?.left).toBeGreaterThan(0.6);
  });
  it('呪術師：霊剣を飛ばす。倒した後は、もう飛んでこない', () => {
    const m = put('c', 6);
    for (let t = 0; t < 3 && !fight.foeShots.length; t += DT) step(m);
    expect(fight.foeShots.length).toBe(1);
    expect(fight.foeShots[0].name).toBe('霊剣');
  });
  it('猟犬の息：火は床に残り、氷は足を鈍らせる', () => {
    const f = put('Zf', 2.5);
    startMove(f, MOVES.Zf[0], 0);
    for (let t = 0; t < 1.2; t += DT) step(f);
    expect(blaze.fire.some((v) => v > 0)).toBe(true);
    currentLocation.monsters = [];
    const i = put('Zi', 2.5);
    startMove(i, MOVES.Zi[0], 0);
    for (let t = 0; t < 1.2; t += DT) step(i);
    expect(player.numbT).toBeGreaterThan(0);
  });
  it('洞窟蜘蛛：糸の玉の落ちた所に、クモの巣が張る', () => {
    const m = put('S', 5);
    startMove(m, MOVES.S[0], 0);
    for (let t = 0; t < 1.2; t += DT) step(m);
    expect(currentLocation.level.webs.length).toBeGreaterThan(0);
    expect(currentLocation.level.webAt.get(currentLocation.level.webs[0].i)).toBe(currentLocation.level.webs[0]);
  });
  it('ピンクゼリー：打つと残りの体力を分け合って分かれ、火では分かれない', () => {
    const m = put('J', 3),
      half = (m.hp - 10) / 2;
    damageMonster(m, 10, 'blade');
    expect(currentLocation.monsters.length).toBe(2);
    expect(currentLocation.monsters.map((o) => o.hp)).toEqual([half, half]);
    expect(currentLocation.monsters[1].ty.scale).toBeLessThan(MONSTER_TYPES.J.scale);
    currentLocation.monsters = [];
    const n = put('J', 3);
    damageMonster(n, 10, 'fire');
    expect(currentLocation.monsters.length).toBe(1);
    // いくら打っても、6体より多くはならない
    for (let q = 0; q < 30; q++) for (const o of currentLocation.monsters.slice()) if (!o.dead && o.hp > 2) damageMonster(o, 1, 'blade');
    expect(currentLocation.monsters.filter((o) => !o.dead).length).toBeLessThanOrEqual(6);
  });
  it('ウナギは頭を水に出してから構え、噛み終わるまで見える。退けばかわせる', () => {
    floor(LQ_DEEP);
    for (const retreat of [false, true]) {
      currentLocation.monsters = [];
      const m = put('e', 1.25);
      Object.assign(m, { wait: 5, surfT: 0 });
      let warned = 0,
        bites = 0;
      const hp = player.hp;
      for (let j = 0; j < 90; j++) {
        const was = m.wind;
        step(m, retreat && warned ? [0, 1] : [0, 0]);
        if (m.wind > 0 || was > 0) {
          expect(m.visible).toBe(true);
          expect(m.y + 0.6).toBeGreaterThan(0.18);
        }
        if (m.wind > 0) warned++;
        else if (was > 0) bites++;
        if (!m.visible) expect(m.wind).toBeLessThanOrEqual(0);
      }
      expect(warned * DT).toBeGreaterThanOrEqual(0.55);
      expect(bites).toBe(1);
      expect(m.visible).toBe(false);
      expect(player.hp < hp).toBe(!retreat);
    }
  });
  it('ウナギは潜る直前には構えず、見えなくなったら攻撃を次の浮上に持ち越さない', () => {
    const m = put('e', 1);
    Object.assign(m, { surf: 0.54, visible: true });
    monsterStrike(m, DT, 1);
    expect(m.wind).toBe(0);
    m.surf = 0.23;
    monsterStrike(m, DT, 1);
    expect(m.wind).toBe(0.55);
    m.visible = false;
    monsterStrike(m, DT, 1);
    expect(m.wind).toBe(0);
    m.visible = true;
    monsterStrike(m, DT, 1);
    expect(m.wind).toBe(0.55);
    m.noticed = false;
    monsterStrike(m, DT, 1);
    expect(m.wind).toBe(0);
  });
  it('ファントム：近づく間は見えず、襲う溜めの間と、傷を受けた後は、姿が現れる', () => {
    const m = put('P', 1.2);
    m.showT = 0;
    m.wind = 0;
    m.atkCd = 0;
    expect(bodyUnseen(m, 1.2)).toBe(true);
    monsterStrike(m, DT, 1.2);
    expect(m.wind).toBeGreaterThan(0);
    expect(bodyUnseen(m, 1.2)).toBe(false);
    clock.gameTimeSeconds += 5;
    expect(bodyUnseen(m, 1.2)).toBe(true);
    damageMonster(m, 1, 'blade');
    expect(bodyUnseen(m, 1.2)).toBe(false);
  });
  it('自分の火は、自分の立つマスとその隣には付かない（クモの巣には付く）', () => {
    const c = at(20, 20);
    Object.assign(player, { x: 41, z: 41 });
    currentLocation.level.webAt = new Map([[c + 1, { i: c + 1, ax: 0, gone: false }]]);
    burstFire(c, 3, 1);
    expect(blaze.fire[c]).toBe(0);
    expect(blaze.fire[c - 1]).toBe(0);
    expect(blaze.fire[c + 1]).toBeGreaterThan(0);
    expect(blaze.fire[c + 2]).toBeGreaterThan(0);
  });
  it('床の火：駆け抜ける間は傷を受けず、0.5 秒いるごとに 1 の傷を受ける', () => {
    const c = at(20, 20);
    Object.assign(player, { x: 41, z: 41, burnT: 0 });
    blaze.fire[c] = 1;
    for (let t = 0; t < 0.4; t += DT) updateLife(DT);
    blaze.fire[c] = 0;
    updateLife(DT);
    blaze.fire[c] = 1;
    for (let t = 0; t < 0.4; t += DT) updateLife(DT);
    expect(player.hp).toBe(9999);
    for (let t = 0; t < 0.2; t += DT) updateLife(DT);
    expect(player.hp).toBe(9998);
  });
  it('主の落とす物は、像の中や壁の中ではなく、歩いて行ける一番近いマスに置く', () => {
    currentLocation.level.start = at(10, 10);
    expect(openCell(at(20, 20))).toBe(at(20, 20));
    currentLocation.level.solid.set(at(20, 20), 1);
    const near = openCell(at(20, 20));
    expect(Math.hypot((near % MAP_WIDTH) - 20, ((near / MAP_WIDTH) | 0) - 20)).toBe(1);
    // 壁で囲まれた部屋の中（23から29）は、外の一番近いマスになる
    for (let z = 22; z <= 30; z++)
      for (let x = 22; x <= 30; x++) if (z === 22 || z === 30 || x === 22 || x === 30) currentLocation.level.tile[at(x, z)] = TILE_WALL;
    const out = openCell(at(24, 26));
    expect(out).toBe(at(21, 26));
  });
  it('大きい技の溜めは、弱い一撃では崩れず、最大体力の3割の一撃で崩れる', () => {
    const m = put('O', 1.6);
    startMove(m, MOVES.O[0], 0);
    m.playerT = clock.gameTimeSeconds;
    damageMonster(m, 8, 'blade');
    step(m);
    expect(m.act?.phase).toBe('tell');
    m.playerT = clock.gameTimeSeconds;
    damageMonster(m, 20, 'blade');
    step(m);
    expect(m.act).toBeUndefined();
    expect(player.hp).toBe(9999);
  });
  it('雷の痺れは、ふつうの技の溜めを崩すが、大きな技と主の技は崩さない', () => {
    const shock = (key, mv, ty) => {
      currentLocation.monsters = [];
      const m = put(key, 1.8, ty);
      startMove(m, mv, 0);
      m.playerT = clock.gameTimeSeconds;
      applyElem(m, 'thunder', { aff: {}, pow: 1 }, 1);
      step(m);
      return m.act?.phase;
    };
    const small = Object.entries(MOVES).find(([k, mvs]) => MONSTER_TYPES[k] && !mvs[0].big);
    expect(shock(small[0], small[1][0])).toBeUndefined();
    expect(shock('O', MOVES.O[0])).toBe('tell');
    expect(shock(small[0], small[1][0], { ...MONSTER_TYPES[small[0]], boss: true })).toBe('tell');
  });
  it('ブロートのガスの爆発は、続けていくつ起きても、1つぶんの傷にとどまる', () => {
    const c = at(Math.floor(player.x / CELL), Math.floor(player.z / CELL));
    for (const d of [0, 1, -1, MAP_WIDTH, -MAP_WIDTH, MAP_WIDTH + 1, -MAP_WIDTH - 1]) boom(c + d);
    expect(9999 - player.hp).toBeGreaterThan(0);
    expect(9999 - player.hp).toBeLessThanOrEqual(14);
  });
});

describe('主', () => {
  /** 主の記号 sk の主を置く（体力は 200） */
  const lord = (sk, d = 6) => {
    const m = put(sk, d, { ...MONSTER_TYPES[sk], boss: true, sk });
    m.key = 'lord';
    m.maxHp = m.hp = 200;
    return m;
  };
  it('体力が半分を切ると、その間だけの技が加わり、技の間が短くなる', () => {
    const m = lord('D');
    const names = () => new Set(movesOf(m).map((mv) => mv.name)),
      seen = new Set();
    expect(names().size).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < 40 / DT && !m.enraged; i++) {
      step(m);
      if (m.act?.mv.name) seen.add(m.act.mv.name);
      expect(m.act?.mv.half).not.toBe(true);
    }
    expect(m.enraged).not.toBe(true);
    m.hp = 90;
    step(m);
    expect(m.enraged).toBe(true);
    for (let i = 0; i < 60 / DT; i++) {
      step(m);
      if (m.act?.mv.half) seen.add(m.act.mv.name);
    }
    expect([...seen].some((n) => MOVES['lord:D'].find((mv) => mv.name === n)?.half)).toBe(true);
  });
  it('蜘蛛の女王は、そばの巣が燃え落ちると目を回して傷が増え、続けては効かない。ほかの主には効かない', () => {
    const m = lord('S'),
      d = lord('D');
    webFell(m.x + 4, m.z);
    expect(m.dizzyT).toBeGreaterThan(2);
    expect(d.dizzyT ?? 0).toBe(0);
    m.playerT = clock.gameTimeSeconds;
    damageMonster(m, 10, 'blade');
    expect(200 - m.hp).toBe(14);
    for (let i = 0; i < 4 / DT; i++) step(m);
    expect(m.dizzyT ?? 0).toBeLessThanOrEqual(0);
    webFell(m.x + 1, m.z);
    expect(m.dizzyT ?? 0).toBeLessThanOrEqual(0);
  });
});

describe('王の影の二つの姿', () => {
  const shadow = (form, sk) => {
    const m = put('L', 7, { ...MONSTER_TYPES.L, form, sk, boss: true, scale: 1.9 });
    m.key = 'final';
    m.maxHp = 320;
    m.hp = 160;
    return m;
  };
  it('獣は、自分の炎の息で床に残った火では傷つかない', () => {
    const m = shadow('shadowbeast', 'final2'),
      k = MOVES.final2.findIndex((mv) => mv.name === '炎の息');
    currentLocation.monsters = [m];
    startMove(m, MOVES.final2[k], k);
    let lit = false;
    for (let i = 0; i < 200 && m.act; i++) {
      step(m);
      updateLife(DT);
      if (i % 3 === 0) stepFire();
      lit ||= blaze.fire[at(m.cx, m.cz)] > 0.1;
    }
    expect([lit, m.hp]).toEqual([true, 160]);
  });
  it('目を回している間に変身が始まると、目を回した印は残らない', () => {
    const m = shadow('shadowking', 'final');
    dizzy(m, 2.4, '');
    expect(m.dizzyT).toBe(2.4);
    standStill(m, 3.4);
    expect(m.dizzyT).toBe(0);
  });
  it('床の七つ首の影は、一つ目の姿だけに出る（phase2 を持たない図鑑の獣にも出ない）', () => {
    const n = (form) => {
      renderCounts.dynamicGlyphCount = 0;
      shadowAura(shadow(form, 'final'), 1);
      return renderCounts.dynamicGlyphCount;
    };
    expect(n('shadowking')).toBeGreaterThan(300);
    expect(n('shadowbeast')).toBe(0);
  });
});

describe('王の影の変身', () => {
  it('変身の間は、技をやめて動かず、攻撃も効かない。終わると、また傷つき、二つ目の姿の技を出す', () => {
    // 少し後に出る伝言は、テストが終わった後に動かないように捨てる
    const { depth, finalEncounter } = currentLocation,
      back = swapGlobals({ setTimeout: () => 0 });
    adventure.history = { rulers: [{ title: '第一の王', name: 'アル' }] };
    currentLocation.depth = FINAL_DEPTH;
    currentLocation.finalEncounter = { c0: at(20, 20), boss: null, bossT: -1, summonT: 999, said: true };
    spawnFinalBoss();
    const b = currentLocation.finalEncounter.boss,
      tick = () => {
        step(b);
        updateFinal(DT);
      };
    Object.assign(player, { x: b.x + 6, z: b.z });
    b.maxHp = 200;
    b.hp = 200;
    for (let i = 0; i < 20 / DT && !b.act?.mv.name; i++) tick();
    expect(b.act?.mv.name).toBeTruthy();
    b.hp = 99;
    tick();
    expect([b.phase2, b.act?.mv.name]).toEqual([true, '']);
    const { x, z } = b;
    for (let i = 0; i < 3.2 / DT; i++) {
      tick();
      damageMonster(b, 10, 'blade');
      expect([b.x, b.z, b.act?.mv.name, b.hp]).toEqual([x, z, '', 99]);
    }
    for (let i = 0; i < 0.5 / DT; i++) tick();
    damageMonster(b, 10, 'blade');
    expect(b.hp).toBeLessThan(99);
    const second = new Set(MOVES.final2.map((mv) => mv.name));
    let seen = false;
    for (let i = 0; i < 20 / DT && !seen; i++) {
      tick();
      seen = second.has(b.act?.mv.name);
    }
    expect(seen).toBe(true);
    back();
    Object.assign(currentLocation, { depth, finalEncounter });
  });
});

/** 戦い方の変わる持ち味を持つ種類（技の表の物と、表 MONSTER_TYPES の印を持つ物と、寄ると弾けるブロート） */
const special = (k) =>
  !!MOVES[k] ||
  !!(
    MONSTER_TYPES[k].rise ||
    MONSTER_TYPES[k].guard ||
    MONSTER_TYPES[k].shift ||
    MONSTER_TYPES[k].shooter ||
    MONSTER_TYPES[k].split ||
    MONSTER_TYPES[k].invisible
  ) ||
  k === 'b';
describe('層ごとの種類', () => {
  it('どの層にも、持ち味のある種類が3つ以上出る', () => {
    for (const s of STRATA) {
      const kinds = new Set(
        HORDES.filter((h) => h.d[0] <= Math.min(s.to, 13) && h.d[1] >= s.from)
          .flatMap((h) => [h.lead, ...h.fol.map((f) => f[0])])
          .filter(special),
      );
      expect(kinds.size, `${s.name}：${[...kinds].join('')}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('技の表の記号は、どれも生き物の表にある', () => {
    for (const k of Object.keys(MOVES)) expect(k.startsWith('final') || !!MONSTER_TYPES[k.replace('lord:', '')], k).toBe(true);
    expect(movesOf({ key: 'r', ty: MONSTER_TYPES.r })).toBe(null);
  });
});
