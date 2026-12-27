import { sndInit } from '../../src/lib/audio.ts';
import { addLooks } from '../../src/lib/bodies/build.ts';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { makeHistory } from '../../src/lib/history.ts';
import { particles } from '../../src/lib/particles.ts';
import { setSoundRand } from '../../src/lib/random.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import {
  soundState,
  adventure,
  blaze,
  renderCounts,
  cellData,
  clock,
  graphics,
  currentLocation,
  secondsOnIce,
  logMessages,
  player,
  stealth,
  ui,
  vfx,
} from '../../src/lib/state.ts';
import {
  CELL,
  CARDINAL_DIRECTIONS,
  LQ_BOG,
  LQ_DEEP,
  LQ_LAVA,
  LQ_WATER,
  MAP_WIDTH,
  CELL_COUNT,
  SF_BRIM,
  SF_FOLIAGE,
  SF_FUNGFOR,
  SF_GRASS,
  SF_LUMEN,
  TILE_FLOOR,
  cellCenter,
} from '../../src/lib/world.ts';
import { fakeAudioClass } from './fake-audio.mjs';
import { PLACES, gen, loadEnv } from './gen-places.ts';
import { swapGlobals } from './ui-cases.mjs';
import { VISUAL_KEYS, asPhase } from './case-out.mjs';

export const NAMES = [
  'makeMonster',
  'initMonsterLife',
  'fireAt',
  'fireNear',
  'canStep',
  'chooseNext',
  'critterStep',
  'houndScent',
  'hostile',
  'foe',
  'summon',
  'uploadCells',
  'updateCritter',
  'sShriek',
  'machineWork',
  'splash',
  'crackIce',
  'tallAt',
  'trample',
  'brimFlare',
  'ignite',
  'chillArea',
  'updateFrozen',
];
const LIQUIDS = [0, 0, LQ_WATER, LQ_DEEP, LQ_BOG, LQ_LAVA];
/**
 * 配列の中身の指紋（Float32Array・Uint8Array のバイト列）。NaN は1つの並びにそろえる
 * （NaN のビットの並びは、同じ計算でも、V8 が最適化する前と後で変わりうる。NaN どうしの違いは動きに関係しない）
 */
const hashArr = (a, from = 0, to = a.length) => {
  if (a instanceof Float32Array) a = a.slice(from, Math.max(from, to)).map((x) => (Number.isNaN(x) ? NaN : x));
  else a = a.subarray(from, Math.max(from, to));
  const b = new Uint8Array(a.buffer, a.byteOffset, a.length * a.BYTES_PER_ELEMENT);
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ (b[i] ?? 0), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
};
const fnv = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
};
/** 値を1つの文字列にする（NaN・Infinity・undefined も見分ける。生き物の種類は名前、見た目だけの欄（VISUAL_KEYS）は書かない、群れの頭は並びの番号、配列の型は指紋） */
const text = (v) =>
  JSON.stringify(v, (k, x) =>
    VISUAL_KEYS.has(k)
      ? undefined
      : x === undefined
        ? 'undefined'
        : typeof x === 'number' && !Number.isFinite(x)
          ? String(x)
          : typeof x === 'function'
            ? 'fn'
            : x instanceof Set
              ? { set: [...x] }
              : x instanceof Map
                ? { map: [...x] }
                : ArrayBuffer.isView(x)
                  ? hashArr(x)
                  : k === 'ty' && x && typeof x === 'object'
                    ? (x.name ?? 'ty')
                    : k === 'leader' && x && typeof x === 'object'
                      ? `#${currentLocation.monsters.indexOf(x)}`
                      : x,
  );
/** 写しから元に戻す（写しに無い欄は消す） */
const restore = (obj, copy) => {
  for (const k of Object.keys(obj)) if (!(k in copy)) delete obj[k];
  Object.assign(obj, copy);
};

/** seeds：場合の数。返り値は、場合ごとの記録（呼んだ関数ごとの記録 calls と、歩みごとの状態 steps） */
export async function monsterCases(F, seeds) {
  const env = await loadEnv(),
    out = [];
  const keep = {
    currentLocation: { ...currentLocation },
    adventure: { runSeed: adventure.runSeed, history: adventure.history },
    player: { ...player },
    ui: { ...ui },
    vfx: { ...vfx },
    blaze: { ...blaze },
    stealth: { ...stealth },
    soundState: { ...soundState },
    renderCounts: { ...renderCounts },
    cellTexture: graphics.cellTexture,
    time: clock.gameTimeSeconds,
    lord: MONSTER_TYPES['lord'],
    X: MONSTER_TYPES['X'],
    random: Math.random,
    sound: setSoundRand(Math.random),
    msgs: [...logMessages],
    ice: [...secondsOnIce],
  };
  // ゲームと同じく、形を作る前に表へ見た目を書き足す。書き足す欄は、終わったら元に戻す（addLooks は2回呼ぶと灯りの色が変わる）
  const LOOK_FIELDS = ['look', 'form', 'trail', 'col', 'lcol'],
    keptTypes = Object.entries(MONSTER_TYPES).map(([k, t]) => [k, LOOK_FIELDS.map((f) => [f, Object.getOwnPropertyDescriptor(t, f)])]);
  addLooks();
  const els = { log: { innerHTML: '' } },
    alog = [];
  // 伝言を出した数（伝言の一覧は新しい3つまでなので、長さでは数えられない）
  let msgN = 0;
  logMessages.push = (...a) => (msgN++, Array.prototype.push.apply(logMessages, a));
  const restoreGlobals = swapGlobals({
    document: { getElementById: (id) => els[id] ?? null },
    window: { AudioContext: fakeAudioClass(alog, 'running') },
  });
  try {
    Math.random = mulberry32(1);
    Object.assign(soundState, { ctx: null, master: null, input: null, wet: null, noise: null, on: true });
    sndInit();
    graphics.cellTexture = { needsUpdate: false };
    for (let s = 1; s <= seeds; s++) {
      const r = mulberry32(s * 69069 + 23),
        pick = (a) => a[Math.floor(r() * a.length)],
        chance = (p) => r() < p;
      let mrN = 0;
      const mrSrc = mulberry32(s * 7919 + 29);
      Math.random = () => (mrN++, mrSrc());
      let sndN = 0;
      const sndSrc = mulberry32(s * 104729 + 31);
      setSoundRand(() => (sndN++, sndSrc()));
      const place = pick(PLACES);
      adventure.runSeed = (r() * 4294967296) >>> 0;
      Object.assign(currentLocation, {
        depth: place.depth,
        branch: place.branch ?? null,
        realm: place.realm ?? null,
        inter: place.inter ?? null,
      });
      const res = gen(env, (r() * 4294967296) >>> 0, place, adventure.runSeed);
      if (res.lordType) MONSTER_TYPES['lord'] = res.lordType;
      if (res.beastType) MONSTER_TYPES['X'] = res.beastType;
      const D = res.level;
      currentLocation.level = D;
      currentLocation.fixtures = D.fixtures;
      adventure.history = makeHistory(adventure.runSeed);
      // 一度だけの伝言の旗と時刻（場合ごとに、初めの値か、もう出した物に）
      Object.assign(ui, {
        fleeMsgT: chance(0.7) ? -10 : 0,
        shriekMsgT: chance(0.7) ? -99 : 0,
        grazeMsg: chance(0.2),
        started: true,
      });
      Object.assign(currentLocation, { brimMsg: chance(0.2), repairMsg: chance(0.2) });
      D.crackMsg = chance(0.2);
      if (chance(0.7)) delete F.houndScent.msgT;
      else F.houndScent.msgT = 0;
      secondsOnIce.clear();
      logMessages.length = 0;
      alog.length = 0;
      vfx.shake = 0;
      renderCounts.particleCount = 0;
      stealth.sneak = chance(0.3);
      soundState.on = true;
      soundState.lastHitSeconds = soundState.lastUiTickSeconds = -1;
      clock.gameTimeSeconds = chance(0.3) ? r() * 30 : 40 + r() * 200;
      // 火と地面のマス
      Object.assign(blaze, {
        fire: new Float32Array(CELL_COUNT),
        fuel: new Float32Array(CELL_COUNT),
        burnt: new Uint8Array(CELL_COUNT),
        cellFlag: new Uint8Array(CELL_COUNT),
        fireLight: new Float32Array(CELL_COUNT),
        scent: new Float32Array(CELL_COUNT),
        burning: [],
        frozen: new Map(),
        trampled: [],
        gasAny: false,
      });
      const floors = [];
      for (let i = 0; i < CELL_COUNT; i++) if (D.tile[i] === TILE_FLOOR) floors.push(i);
      const c0 = pick(floors),
        [px, pz] = cellCenter(c0);
      Object.assign(player, { x: px + (r() - 0.5) * CELL, z: pz + (r() - 0.5) * CELL });
      const near = (rr) => {
        const cx = Math.floor((player.x + (r() - 0.5) * rr) / CELL),
          cz = Math.floor((player.z + (r() - 0.5) * rr) / CELL);
        return Math.max(0, Math.min(CELL_COUNT - 1, cz * MAP_WIDTH + cx));
      };
      const nearFloor = (rr) => {
        for (let k = 0; k < 20; k++) {
          const i = near(rr);
          if (D.tile[i] === TILE_FLOOR) return i;
        }
        return c0;
      };
      for (let i = 0; i < CELL_COUNT; i++) {
        const sf = D.surface[i];
        blaze.fuel[i] = sf === SF_GRASS ? 0.7 : sf === SF_LUMEN ? 0.6 : sf === SF_FOLIAGE ? 1.0 : sf === SF_BRIM ? 0.8 : 0;
      }
      for (const d of D.doors) blaze.fuel[d.i] = Math.max(blaze.fuel[d.i], 1.4);
      // 近くの床：火・灰・匂い・光る苔・茂み・硫黄・薄い氷・液体
      for (let k = 0; k < 40; k++) {
        const i = nearFloor(chance(0.5) ? 10 : 30),
          w = Math.floor(r() * 12);
        if (w === 0) {
          blaze.fire[i] = r();
          blaze.burning.push(i);
          if (chance(0.3)) blaze.burning.push(i);
        }
        if (w === 1) blaze.burnt[i] = 1;
        if (w === 2) D.surface[i] = SF_LUMEN;
        if (w === 3) D.surface[i] = pick([SF_FOLIAGE, SF_FUNGFOR]);
        if (w === 4) {
          D.surface[i] = SF_BRIM;
          blaze.fuel[i] = chance(0.8) ? 0.8 : 0;
        }
        if (w === 5) D.liquid[i] = pick(LIQUIDS);
        if (w === 6) D.thin[i] = 1;
        if (w === 7) blaze.cellFlag[i] = pick([0, 20, 30]);
        if (w === 8) blaze.fireLight[i] = r() * 3;
        if (w === 9) D.glyph[i] = 1;
        blaze.scent[i] = chance(0.4) ? clock.gameTimeSeconds - r() * 60 : 0;
      }
      // 焼け落ちた扉（修復機の仕事）と鉄格子
      for (const d of D.doors) if (chance(0.3)) d.gone = true;
      if (D.gate && chance(0.5)) D.gate.o = r();
      // 生き物：階に湧く物の一部と、表の全部の種類（いろいろな湧き方で）
      currentLocation.monsters = [];
      const keys = Object.keys(MONSTER_TYPES).filter((k) => MONSTER_TYPES[k].col && !MONSTER_TYPES[k].dummy);
      const calls = [],
        steps = [];
      const call = (name, ...args) => {
        const m0 = mrN,
          s0 = sndN,
          g0 = msgN;
        let ret, threw;
        try {
          ret = asPhase(calls.length, () => F[name](...args));
        } catch {
          threw = true;
        }
        calls.push({
          name,
          ret: ret && typeof ret === 'object' && 'ty' in ret ? `mon:${currentLocation.monsters.indexOf(ret)}` : ret,
          threw,
          mr: mrN - m0,
          snd: sndN - s0,
          msg: msgN - g0,
        });
        return ret;
      };
      for (const sp of D.spawns.slice(0, 12)) if (MONSTER_TYPES[sp.key]) currentLocation.monsters.push(call('makeMonster', { ...sp }));
      const nKinds = 10 + Math.floor(r() * 20);
      for (let k = 0; k < nKinds; k++) {
        const key = pick(keys),
          ty = MONSTER_TYPES[key],
          i = nearFloor(chance(0.6) ? 8 : 24);
        const sp = { key, cx: i % MAP_WIDTH, cz: (i / MAP_WIDTH) | 0, g: chance(0.5) ? Math.floor(r() * 3) : -1, lead: chance(0.6) };
        if (chance(0.25) && D.roomOf[i] >= 0) sp.home = D.roomOf[i];
        if (chance(0.15)) sp.camp = nearFloor(10);
        if (chance(0.15) || (ty.golem && chance(0.3))) sp.route = [nearFloor(12), nearFloor(12), nearFloor(12)];
        if (chance(0.1)) sp.elite = true;
        currentLocation.monsters.push(call('makeMonster', sp));
      }
      // 状態をいろいろに：気づいた・眠った・逃げている・呼ばれた所・群れの頭・匂いを追った・仕事・跳ねている・正体を現す
      const mons = currentLocation.monsters.filter(Boolean);
      for (const m of mons) {
        if (chance(0.3)) m.noticed = true;
        if (chance(0.2)) m.sleep = true;
        if (chance(0.2)) m.flee = r() * 2;
        if (chance(0.15)) {
          m.goal = [player.x + (r() - 0.5) * 10, player.z + (r() - 0.5) * 10];
          m.goalT = clock.gameTimeSeconds + (r() - 0.3) * 10;
        }
        if (chance(0.3)) m.leader = pick(mons);
        if (chance(0.1) && m.leader) m.leader.dead = true;
        if (chance(0.2)) m.tracked = true;
        if (chance(0.3)) m.dir = pick(CARDINAL_DIRECTIONS);
        if (chance(0.5)) m.wait = chance(0.5) ? 0 : r();
        if (chance(0.15)) m.visible = true;
        else m.visible = chance(0.5);
        if (m.ty.critter === 'cleaner' || m.ty.critter === 'engineer') {
          if (chance(0.4)) m.job = m.ty.critter === 'engineer' ? (D.doors.length ? Math.floor(r() * D.doors.length) : -1) : nearFloor(6);
          // 修復機の仕事の扉は、たいてい焼け落ちている
          if (m.ty.critter === 'engineer' && m.job >= 0 && chance(0.7)) D.doors[m.job].gone = true;
          if (chance(0.3)) m.scanT = clock.gameTimeSeconds - r() * 3;
          if (chance(0.3) && m.job >= 0) {
            const [jx, jz] = m.ty.critter === 'engineer' ? [D.doors[m.job].bx, D.doors[m.job].bz] : cellCenter(m.job);
            Object.assign(m, { x: jx + (r() - 0.5) * 0.5, z: jz + (r() - 0.5) * 0.5, work: chance(0.5) ? r() * 4 : undefined });
          }
        }
        if (m.ty.critter === 'fish' && chance(0.4)) Object.assign(m, { jumpT: r() * 2 - 0.5, jump: chance(0.4) ? r() : 0 });
        if (m.ty.critter === 'mimic' && chance(0.3)) m.revealNow = true;
        if (m.ty.critter === 'shrieker' && chance(0.3)) m.shriekT = clock.gameTimeSeconds - r() * 20;
        // プレイヤーのそば（驚く・叫ぶ・正体を現す距離）
        if (chance(0.3)) Object.assign(m, { x: player.x + (r() - 0.5) * 6, z: player.z + (r() - 0.5) * 6 });
        if (chance(0.5)) Object.assign(m, { tx: m.cx, tz: m.cz });
        // 見回りの道の、次に向かうマスにいる
        if (m.route && m.route.length && chance(0.4)) {
          const rc = m.route[m.ri % m.route.length];
          Object.assign(m, {
            cx: rc % MAP_WIDTH,
            cz: (rc / MAP_WIDTH) | 0,
            tx: rc % MAP_WIDTH,
            tz: (rc / MAP_WIDTH) | 0,
            x: cellCenter(rc)[0],
            z: cellCenter(rc)[1],
          });
        }
        if (chance(0.1)) m.st = { chill: r() };
      }
      // 場面：叫ぶ物がプレイヤーのすぐそばにいる（まわりの獣がみな起きて気づいていれば、目を覚ます獣はいない）、
      // 修復機が焼け落ちた扉を作り直し終えるところ、掃除機が灰を消し終えるところ
      const crit = (c) => keys.find((k) => MONSTER_TYPES[k].critter === c);
      if (crit('shrieker') && chance(0.5)) {
        const m = call('summon', crit('shrieker'), c0);
        Object.assign(m, { visible: true, shriekT: undefined });
        if (chance(0.5)) for (const o of currentLocation.monsters) Object.assign(o, { sleep: false, noticed: true });
      }
      const gone = D.doors.findIndex((d) => d.gone);
      if (crit('engineer') && gone >= 0 && chance(0.6)) {
        const d = D.doors[gone],
          m = call('summon', crit('engineer'), d.i);
        Object.assign(m, { job: gone, work: 2.9 + r() * 0.2, x: d.bx, z: d.bz, visible: chance(0.7) });
        // 着く前に、ほかの物が直した
        if (chance(0.3)) d.gone = false;
      }
      if (crit('cleaner') && chance(0.5)) {
        const i = nearFloor(6),
          m = call('summon', crit('cleaner'), i);
        blaze.burnt[i] = 1;
        Object.assign(m, { job: i, work: 1.7 + r() * 0.2 });
      }
      // 場面：猟犬の群れの頭が、隣のマスの匂いを嗅ぎつける
      const hound = keys.find((k) => MONSTER_TYPES[k].hound && MONSTER_TYPES[k].hound !== 'light');
      if (hound && chance(0.6)) {
        const i = nearFloor(10),
          m = call('summon', hound, i);
        Object.assign(m, { noticed: false, isLead: true, tracked: chance(0.3) });
        for (const [dx, dz] of CARDINAL_DIRECTIONS)
          if (chance(0.7)) blaze.scent[i + dx + dz * MAP_WIDTH] = clock.gameTimeSeconds - r() * 30;
      }
      // 場面：行き止まりのマスで、来た向きにしか戻れない
      const dead = floors.filter(
        (i) => CARDINAL_DIRECTIONS.filter(([dx, dz]) => D.tile[i + dx + dz * MAP_WIDTH] === TILE_FLOOR).length === 1,
      );
      if (dead.length && chance(0.6)) {
        const i = pick(dead),
          back = CARDINAL_DIRECTIONS.find(([dx, dz]) => D.tile[i + dx + dz * MAP_WIDTH] === TILE_FLOOR),
          m = call(
            'summon',
            pick(
              keys.filter(
                (k) =>
                  !MONSTER_TYPES[k].critter && !MONSTER_TYPES[k].habitat && !MONSTER_TYPES[k].aquatic && MONSTER_TYPES[k].form !== 'eel',
              ),
            ),
            i,
          );
        Object.assign(m, { dir: [-back[0], -back[1]], noticed: false, leader: null, route: undefined, camp: undefined, goal: undefined });
      }
      // 場面：つながった硫黄の床が、まとめて燃え上がる
      if (chance(0.5)) {
        const i = nearFloor(8);
        for (const j of [i, i + 1, i + MAP_WIDTH]) {
          D.surface[j] = SF_BRIM;
          blaze.fuel[j] = chance(0.8) ? 0.8 : 0;
        }
        call('brimFlare', i);
      }
      // 歩みを続ける
      const nSteps = 12 + Math.floor(r() * 12);
      for (let st = 0; st < nSteps; st++) {
        const dt = pick([1 / 30, 0.1, 0.25, 0.5]);
        clock.gameTimeSeconds += dt;
        graphics.cellTexture.needsUpdate = false;
        for (const m of currentLocation.monsters) {
          if (!m || chance(0.3)) continue;
          const dp = Math.hypot(player.x - m.x, player.z - m.z);
          if (m.ty.critter && chance(0.8)) call('updateCritter', m, dt, clock.gameTimeSeconds, chance(0.2) ? r() * 5 : dp);
          else if (chance(0.5)) call('chooseNext', m);
          else call('critterStep', m, chance(0.5));
          if (chance(0.15)) call('canStep', m, near(8));
          if (chance(0.1)) call('houndScent', m);
          if (chance(0.08)) call('hostile', m);
          if (chance(0.08)) call('foe', m);
          if (chance(0.05)) call('machineWork', m, dt);
          if (chance(0.03)) call('initMonsterLife', m);
        }
        const nAct = 3 + Math.floor(r() * 6);
        for (let k = 0; k < nAct; k++) {
          const w = Math.floor(r() * 16),
            i = chance(0.1) ? pick([-1, CELL_COUNT, 0, CELL_COUNT - 1]) : near(chance(0.5) ? 6 : 20);
          if (w === 0) call('ignite', i, r(), chance(0.3));
          else if (w === 1) call('fireNear', Math.floor(player.x / CELL), Math.floor(player.z / CELL), pick([1, 2, 5]));
          else if (w === 2) call('fireAt', i);
          else if (w === 3) call('tallAt', i);
          else if (w === 4) call('trample', i);
          else if (w === 5) call('brimFlare', i);
          else if (w === 6) {
            // 同じマスに何度か乗ると割れる
            const ci = chance(0.6) ? c0 : i;
            for (let q = 0; q < 1 + Math.floor(r() * 4); q++) call('crackIce', ci, pick([1 / 30, 0.2, 0.5]));
          } else if (w === 7) call('chillArea', player.x + (r() - 0.5) * 12, player.z + (r() - 0.5) * 12, r() * 3);
          else if (w === 8) call('updateFrozen', pick([0.5, 5, 30]));
          else if (w === 9) call('splash', player.x + (r() - 0.5) * 60, player.z + (r() - 0.5) * 60, [r(), r(), r()]);
          else if (w === 10) call('uploadCells');
          else if (w === 11) call('sShriek', player.x, player.z);
          else if (w === 12 && chance(0.3)) call('summon', pick(keys), nearFloor(10));
          else if (w === 13) {
            // 冷気で凍らせた所へ火（溶ける）
            for (const [j] of blaze.frozen) if (chance(0.3)) blaze.fire[j] = 0.5;
          } else if (w === 14) {
            stealth.sneak = !stealth.sneak;
            // 音を切る・入れる（音が鳴らない時）
            if (chance(0.3)) soundState.on = !soundState.on;
            // 獣がみな起きて気づいている（叫んでも、目を覚ます獣がいない）
            if (chance(0.3)) for (const m of currentLocation.monsters) if (m) Object.assign(m, { sleep: false, noticed: true });
          } else Object.assign(player, { x: player.x + (r() - 0.5) * 4, z: player.z + (r() - 0.5) * 4 });
        }
        steps.push({
          mons: currentLocation.monsters.map((m) => text(m)).join('\n'),
          fire: hashArr(blaze.fire),
          fuel: hashArr(blaze.fuel),
          burnt: hashArr(blaze.burnt),
          cellFlag: hashArr(blaze.cellFlag),
          liquid: hashArr(D.liquid),
          surface: hashArr(D.surface),
          thin: hashArr(D.thin),
          gas: hashArr(D.gas),
          cellData: hashArr(cellData.subarray(0, CELL_COUNT * 4)), // マスの分だけ（その下の行は、動く灯りの影）
          upload: graphics.cellTexture.needsUpdate,
          burning: blaze.burning.join(','),
          frozen: text([...blaze.frozen]),
          trampled: text(blaze.trampled),
          ice: text([...secondsOnIce]),
          doors: D.doors.map((d) => `${d.gone ? 1 : 0}${d.o}`).join(''),
          flags: text([
            ui.fleeMsgT,
            ui.shriekMsgT,
            ui.grazeMsg,
            currentLocation.brimMsg,
            currentLocation.repairMsg,
            D.crackMsg,
            F.houndScent.msgT,
            vfx.shake,
          ]),
          pN: renderCounts.particleCount,
          p: Object.values(particles)
            .map((a) => hashArr(a, 0, renderCounts.particleCount))
            .join(''),
          msgs: logMessages.map((m) => m.html).join('|'),
          audio: fnv(text(alog)),
          mr: mrN,
          snd: sndN,
        });
      }
      out.push({ s, place: `${place.depth}${place.branch ?? ''}${place.realm ?? ''}${place.inter ?? ''}`, calls, steps });
    }
  } finally {
    restoreGlobals();
    delete logMessages.push;
    for (const [k, fields] of keptTypes)
      for (const [f, d] of fields) {
        if (d) Object.defineProperty(MONSTER_TYPES[k], f, d);
        else delete MONSTER_TYPES[k][f];
      }
    restore(currentLocation, keep.currentLocation);
    Object.assign(adventure, keep.adventure);
    restore(player, keep.player);
    restore(ui, keep.ui);
    restore(vfx, keep.vfx);
    restore(blaze, keep.blaze);
    restore(stealth, keep.stealth);
    restore(soundState, keep.soundState);
    restore(renderCounts, keep.renderCounts);
    graphics.cellTexture = keep.cellTexture;
    clock.gameTimeSeconds = keep.time;
    if (keep.lord) MONSTER_TYPES['lord'] = keep.lord;
    else delete MONSTER_TYPES['lord'];
    if (keep.X) MONSTER_TYPES['X'] = keep.X;
    else delete MONSTER_TYPES['X'];
    Math.random = keep.random;
    setSoundRand(keep.sound);
    logMessages.length = 0;
    logMessages.push(...keep.msgs);
    secondsOnIce.clear();
    for (const [k, v] of keep.ice) secondsOnIce.set(k, v);
    delete F.houndScent.msgT;
  }
  return out;
}
/** 場合の記録を1つの文字列にする */
export const monsterText = (all) =>
  all.map((c) => `${c.s} ${c.place}\n${text(c.calls)}\n${c.steps.map((s) => text(s)).join('\n')}`).join('\n');
