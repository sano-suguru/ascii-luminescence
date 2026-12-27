import { sndInit } from '../../src/lib/audio.ts';
import { addLooks } from '../../src/lib/bodies/build.ts';
import { resetGlyphWork } from '../../src/lib/build.ts';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { getLegend } from '../../src/lib/legend.ts';
import { setSoundRand } from '../../src/lib/random.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { DUST_COUNT } from '../../src/lib/shaders.ts';
import {
  soundState,
  adventure,
  blaze,
  renderCounts,
  clock,
  dust,
  edge,
  fight,
  gear,
  graphics,
  currentLocation,
  hudInfo,
  keys,
  lantern,
  logMessages,
  explorationByPlace,
  player,
  saved,
  stealth,
  ui,
  vfx,
} from '../../src/lib/state.ts';
import { THREE, fogCol } from '../../src/lib/three.ts';
import {
  BRANCHES,
  CELL,
  FINAL_DEPTH,
  MAP_HEIGHT,
  MAP_WIDTH,
  CELL_COUNT,
  REALMS,
  SF_HAY,
  TILE_FLOOR,
  TILE_PILLAR,
} from '../../src/lib/world.ts';
import { fakeAudioClass } from './fake-audio.mjs';
import { fakeCamera, fakeTimers, fakeUniforms, hashArr } from './fight-cases.mjs';
import { plain, swapGlobals } from './ui-cases.mjs';
import { snapshotRunStats, VISUAL_KEYS, asPhase, stateFp } from './case-out.mjs';

export const NAMES = [
  'placeKey',
  'advance',
  'generate',
  'setupFinal',
  'strataGrowth',
  'settleSlotPick',
  'showStratum',
  'initEvents',
  'computeFOV',
  'checkEvents',
  'newLevel',
  'die',
  'newRun',
  'initFire',
  'initDust',
  'respawnDust',
  'setFog',
  'updateWater',
  'buildWorld',
];
const FN_FIELDS = [
  ['advance', 'bounced'],
  ['updatePlayer', 'sealT'],
  ['hurtPlayer', 'mt'],
  ['hurtPlayer', 'mc'],
];

const fnv = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
};
/** 値を1つの文字列にする（three.js の物は、配列の指紋と数だけ。生き物は並びの番号。見た目だけの欄（VISUAL_KEYS）は書かない） */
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
const restore = (obj, copy) => {
  for (const k of Object.keys(obj)) if (!(k in copy)) delete obj[k];
  Object.assign(obj, copy);
};
/** seeds：場合の数。page：fakeDom() の偽の画面 */
export async function levelCases(F, seeds, page) {
  const out = [];
  const keep = {
    currentLocation: { ...currentLocation },
    adventure: { ...adventure },
    player: { ...player },
    ui: { ...ui },
    vfx: { ...vfx },
    blaze: { ...blaze },
    fight: { ...fight },
    stealth: { ...stealth },
    soundState: { ...soundState },
    renderCounts: { ...renderCounts },
    gear: { ...gear },
    graphics: { ...graphics },
    edge: { ...edge },
    lantern: { ...lantern },
    hudInfo: { ...hudInfo },
    keys: { ...keys },
    saved: { ...saved },
    time: clock.gameTimeSeconds,
    lord: MONSTER_TYPES['lord'],
    X: MONSTER_TYPES['X'],
    random: Math.random,
    sound: setSoundRand(Math.random),
    msgs: [...logMessages],
    mem: [...explorationByPlace],
    fog: fogCol.clone(),
  };
  const LOOK_FIELDS = ['look', 'form', 'trail', 'col', 'lcol'],
    keptTypes = Object.entries(MONSTER_TYPES).map(([k, t]) => [k, LOOK_FIELDS.map((f) => [f, Object.getOwnPropertyDescriptor(t, f)])]);
  addLooks();
  const alog = [],
    stored = [],
    rlog = [],
    timers = fakeTimers();
  let msgN = 0;
  logMessages.push = (...a) => (msgN++, Array.prototype.push.apply(logMessages, a));
  const restoreGlobals = swapGlobals({
    document: page.document,
    window: { AudioContext: fakeAudioClass(alog, 'running') },
    localStorage: { setItem: (k, v) => stored.push([k, plain(v)]), getItem: () => null },
    performance: { now: () => clock.gameTimeSeconds * 1000 },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  });
  try {
    Math.random = mulberry32(2);
    Object.assign(soundState, { ctx: null, master: null, input: null, wet: null, noise: null, on: true });
    sndInit();
    // three.js の物は、乱数を数える前に作る（作る時に Math.random を引く）
    graphics.scene = new THREE.Scene();
    graphics.staticMaterial = new THREE.ShaderMaterial();
    graphics.occlusionMaterial = new THREE.ShaderMaterial();
    graphics.waterTexture = new THREE.DataTexture(
      new Float32Array(CELL_COUNT * 4),
      MAP_WIDTH,
      MAP_HEIGHT,
      THREE.RGBAFormat,
      THREE.FloatType,
    );
    graphics.waterLightTexture = new THREE.DataTexture(
      new Float32Array(CELL_COUNT * 4),
      MAP_WIDTH,
      MAP_HEIGHT,
      THREE.RGBAFormat,
      THREE.FloatType,
    );
    graphics.renderer = { setClearColor: (c, a) => rlog.push([c.r, c.g, c.b, a]) };
    graphics.chunks = [];
    graphics.occlusionMesh = null;
    for (let s = 1; s <= seeds; s++) {
      const r = mulberry32(s * 16807 + 5),
        pick = (a) => a[Math.floor(r() * a.length)],
        chance = (p) => r() < p;
      let mrN = 0;
      const mrSrc = mulberry32(s * 7919 + 53);
      Math.random = () => (mrN++, mrSrc());
      let sndN = 0;
      const sndSrc = mulberry32(s * 104729 + 59);
      setSoundRand(() => (sndN++, sndSrc()));
      for (const [f, k] of FN_FIELDS) delete F[f][k];
      page.reset();
      timers.clear();
      stored.length = 0;
      alog.length = 0;
      rlog.length = 0;
      logMessages.length = 0;
      explorationByPlace.clear();
      graphics.camera = fakeCamera();
      graphics.uniforms = { ...fakeUniforms(), uFogDen: { value: 0.05 } };
      graphics.cellTexture = { needsUpdate: false };
      // 前の階の場所ごとの空気（分かれ道の明るさ・階段へ向かう道の暗さ）が残っている時も（新しい階は 1 から始める。場合の乱数を引かないように、場合の番号で選ぶ）
      vfx.ambK = [1, 1.25, 0.85][s % 3];
      Object.assign(ui, {
        started: chance(0.9),
        gallery: null,
        godMode: false,
        helpOn: chance(0.3),
        locked: chance(0.5),
        invOpen: false,
        hintSeq: 0,
      });
      edge.hint = 0;
      currentLocation.lastStratum = null;
      currentLocation.showroomGen = false;
      saved.progress = {
        lore: chance(0.5) ? 0 : Math.floor(r() * 100),
        spent: 0,
        unl: [],
        grave: null,
        trials: chance(0.3) ? ['dusk'] : [],
      };
      saved.unlockAll = chance(0.5);
      saved.knownReactions = new Set();
      saved.seenRunes = new Set(chance(0.5) ? ['blade', 'bolt'] : []);
      saved.legend = null;
      adventure.historySeed = -1;
      adventure.won = false;
      adventure.dead = chance(0.1);
      clock.gameTimeSeconds = 10 + r() * 50;
      player.fall = false;
      const calls = [];
      const state = () =>
        text({
          place: [
            currentLocation.depth,
            currentLocation.branch,
            currentLocation.realm,
            currentLocation.inter,
            currentLocation.arrive,
            currentLocation.transition,
            currentLocation.lockCell,
          ],
          player: { ...player },
          mons: currentLocation.monsters,
          adv: {
            seed: adventure.runSeed,
            lvl: adventure.progress,
            runStats: snapshotRunStats(adventure.runStats),
            runState: adventure.runState,
            dead: adventure.dead,
            max: adventure.maxHp,
            trials: adventure.runTrials,
          },
          here: {
            explored: hashArr(currentLocation.explored),
            mem: hashArr(currentLocation.mem),
            fovVis: hashArr(currentLocation.visibleCellStamps),
            fovStamp: currentLocation.fovStamp,
            events: currentLocation.events,
            river: currentLocation.riverCells.length,
            finalSt: currentLocation.finalEncounter,
            visited: currentLocation.visitedRooms,
            stairsSeen: currentLocation.stairsSeen,
            flags: [currentLocation.webMsg, currentLocation.brimMsg, currentLocation.repairMsg, currentLocation.webBurnMsg],
          },
          D: currentLocation.level && {
            items: currentLocation.level.items,
            finalVault: currentLocation.level.finalVault,
            pit: currentLocation.level.pit,
            collapsed: currentLocation.level.collapsed,
            engrSeen: currentLocation.level.engrSeen,
            web: currentLocation.level.webAt && currentLocation.level.webAt.size,
          },
          blaze: {
            fire: hashArr(blaze.fire),
            fuel: hashArr(blaze.fuel),
            burnt: hashArr(blaze.burnt),
            scent: hashArr(blaze.scent),
            src: blaze.fireSrc,
            frozen: blaze.frozen.size,
          },
          dust: Object.values(dust).map((a) => hashArr(a)),
          water: [hashArr(graphics.waterTexture.image.data), hashArr(graphics.waterLightTexture.image.data)],
          fog: [fogCol.x, fogCol.y, fogCol.z, graphics.fogBase, graphics.uniforms.uFogDen.value, graphics.uniforms.uAmb.value, vfx.ambK],
          rlog,
          explored: hudInfo.explored,
          ui: [ui.graveCands.map((x) => x.uid), ui.graveSel, ui.tallMsg, ui.gallery],
          hands: gear.hands,
          lantern,
          edge,
          stealth: [stealth.sneak, stealth.hudKey],
          pN: renderCounts.particleCount,
          meta: saved.progress,
          mem: [...explorationByPlace.keys()],
          fn: FN_FIELDS.map(([f, k]) => F[f][k]),
          lord: MONSTER_TYPES['lord'] && MONSTER_TYPES['lord'].name,
          X: MONSTER_TYPES['X'] && MONSTER_TYPES['X'].name,
        });
      const call = (name, ...args) => {
        const m0 = mrN,
          s0 = sndN,
          g0 = msgN,
          t0 = timers.st.n;
        let ret, threw;
        try {
          ret = asPhase(calls.length, () => F[name](...args));
        } catch (e) {
          threw = String(e && e.message).slice(0, 40);
        }
        calls.push({
          name,
          ret: name === 'generate' ? fnv(text(ret)) : text(ret),
          threw,
          mr: mrN - m0,
          snd: sndN - s0,
          msg: msgN - g0,
          timers: timers.st.n - t0,
          state: stateFp(state(), fnv),
          msgs: logMessages.map((m) => m.html).join('|'),
        });
        return ret;
      };
      const flush = () => {
        clock.gameTimeSeconds += 3;
        asPhase(calls.length, () => timers.flush());
      };
      // 探索を始める（墓の記録を持つ・持たない）
      ui.graveCands = chance(0.5) ? [] : [{ uid: 9, type: 'fire' }];
      ui.graveSel = ui.graveCands.length && chance(0.5) ? 1 : 0;
      call('newRun');
      flush();
      // 場面：次の場所へ進む向きと、今いる場所の組み合わせごと（階は作らず、advance だけ）
      {
        const B = pick(Object.values(BRANCHES)),
          R = pick(Object.values(REALMS)),
          L = getLegend(),
          set = (o) => Object.assign(currentLocation, { inter: null, realm: null, branch: null, depth: 3 }, o);
        const cases = [
          [{ inter: { key: 'town', after: 2 } }, 'up'],
          [{ realm: { key: R.key, ret: 5 } }, 'up'],
          [{ branch: { key: B.key, lvl: 2, len: 3, ret: 4 } }, 'up'],
          [{ branch: { key: B.key, lvl: 1, len: 3, ret: 4 } }, 'up'],
          [{}, 'up'],
          [{}, 'branch'],
          [{}, 'realm'],
          [{ realm: { key: R.key, ret: FINAL_DEPTH } }, undefined, false],
          [{ realm: { key: R.key, ret: FINAL_DEPTH } }, undefined, true],
          [{ realm: { key: R.key, ret: 6 } }, undefined],
          [{ branch: { key: B.key, lvl: 1, len: 3, ret: 4 } }, undefined],
          [{ branch: { key: B.key, lvl: 3, len: 3, ret: 4 } }, undefined],
          [{ inter: { key: 'oracle', after: 5 } }, undefined],
          [{ depth: FINAL_DEPTH }, undefined],
          [{ depth: FINAL_DEPTH - 1 }, undefined, false],
          [{ depth: FINAL_DEPTH - 1 }, undefined, true],
          [{ depth: 1 }, undefined],
        ];
        for (const [o, go, legends] of cases) {
          set(o);
          if (L && legends !== undefined) L.have = new Set(legends ? Object.keys(L.items) : []);
          if (currentLocation.level) {
            currentLocation.level.bstairs =
              go === 'branch' ? { key: B.key, cell: currentLocation.level.stairs } : currentLocation.level.bstairs;
            currentLocation.level.portal =
              go === 'realm' ? { key: R.key, cell: currentLocation.level.stairs } : currentLocation.level.portal;
          }
          call('placeKey');
          call('advance', go);
        }
        if (L) L.have = new Set();
      }
      // 場面：階を作る（最深部・支道の奥の主の階・溶岩の海・倒した主の支道・着く所ごと）
      {
        const L = getLegend(),
          B = pick(Object.values(BRANCHES));
        const cases = [
          () => Object.assign(currentLocation, { inter: null, realm: null, branch: null, depth: FINAL_DEPTH }),
          () =>
            Object.assign(currentLocation, {
              inter: null,
              realm: null,
              depth: B.at[0],
              branch: { key: B.key, lvl: B.len, len: B.len, ret: B.at[0] + 1 },
            }),
          () => {
            Object.assign(currentLocation, {
              inter: null,
              realm: null,
              depth: B.at[0],
              branch: { key: B.key, lvl: B.len, len: B.len, ret: B.at[0] + 1 },
            });
            adventure.runState.lordsDone.add(B.key);
          },
          () => Object.assign(currentLocation, { inter: null, realm: null, branch: null, depth: pick([9, 10, 11]) }),
          () => Object.assign(currentLocation, { arrive: 'portal' }),
          () => Object.assign(currentLocation, { arrive: 'bstairs' }),
          () => Object.assign(currentLocation, { arrive: 'stairs' }),
        ];
        for (const c of cases) {
          if (!chance(0.5)) continue;
          if (L) L.have = new Set(Object.keys(L.items));
          c();
          call('newLevel');
          flush();
          const D = currentLocation.level;
          // 最深部の一つ手前の階段（封じられている・開いている）と、上り階段
          if (D && currentLocation.depth === FINAL_DEPTH - 1) {
            currentLocation.transition = null;
            player.x = ((D.stairs % MAP_WIDTH) + 0.5) * CELL;
            player.z = (((D.stairs / MAP_WIDTH) | 0) + 0.5) * CELL;
            currentLocation.lockCell = -1;
            call('checkEvents');
          }
          if (D && D.upstairs >= 0) {
            currentLocation.transition = null;
            currentLocation.lockCell = -1;
            player.x = ((D.upstairs % MAP_WIDTH) + 0.5) * CELL;
            player.z = (((D.upstairs / MAP_WIDTH) | 0) + 0.5) * CELL;
            call('checkEvents');
          }
        }
        if (L) L.have = new Set();
        Object.assign(currentLocation, { inter: null, realm: null, branch: null, depth: FINAL_DEPTH - 1, transition: null });
        if (L && s % 2 === 0) L.have = new Set(Object.keys(L.items));
        call('newLevel');
        flush();
        if (currentLocation.level) {
          // 階段の前の群れは倒れている（封じられた階段の伝言を通すため）
          for (const m of currentLocation.monsters) if (m.g === currentLocation.level.stairGuard) m.dead = true;
          currentLocation.lockCell = -1;
          currentLocation.transition = null;
          player.x = ((currentLocation.level.stairs % MAP_WIDTH) + 0.5) * CELL;
          player.z = (((currentLocation.level.stairs / MAP_WIDTH) | 0) + 0.5) * CELL;
          call('checkEvents');
          clock.gameTimeSeconds += 20;
          currentLocation.transition = null;
          call('checkEvents');
        }
        if (L) L.have = new Set();
        call('showStratum', { name: '支道', branch: true });
        call('showStratum', { name: '異界', realm: true });
        call('showStratum', { name: '町', special: true });
      }
      // 場面：層ごとの階（石の迷宮・大洞窟・遺跡・溶岩の海・深淵）と地下の町（体が休まる）。支道の入口と、選ばれなかった枠
      {
        const TOUR = [
          { depth: 2 },
          { depth: 4 },
          { depth: 7 },
          { depth: 10 },
          { depth: 11 },
          { depth: 2, inter: { key: 'town', after: 2 } },
          ...Object.values(REALMS).map((R) => ({ depth: R.minD + 2, realm: { key: R.key, ret: R.minD + 3 } })),
        ];
        for (const pl of [TOUR[((s - 1) * 2) % TOUR.length], TOUR[((s - 1) * 2 + 1) % TOUR.length]]) {
          Object.assign(currentLocation, {
            depth: pl.depth,
            inter: pl.inter ? { ...pl.inter } : null,
            realm: pl.realm ? { ...pl.realm } : null,
            branch: null,
            arrive: null,
            transition: null,
          });
          ui.started = true;
          adventure.dead = false;
          player.hp = 5;
          call('newLevel');
          flush();
          const D = currentLocation.level;
          if (D && D.bstairs) {
            currentLocation.lockCell = -1;
            currentLocation.transition = null;
            player.x = ((D.bstairs.cell % MAP_WIDTH) + 0.5) * CELL;
            player.z = (((D.bstairs.cell / MAP_WIDTH) | 0) + 0.5) * CELL;
            call('checkEvents');
          }
          if (D) {
            adventure.runState.slotPend = 'g2';
            D.items.push({ i: 0, kind: 'open', grp: 'g2', taken: false, target: pick(['slotL', 'slotR', 'body']), label: '右手の枠' });
            call('settleSlotPick');
          }
        }
      }
      // 次の場所へ進む向きを変えながら、何階か移る
      const nMoves = 4 + Math.floor(r() * 3);
      for (let k = 0; k < nMoves; k++) {
        const w = Math.floor(r() * 9);
        let go;
        if (w === 0 && currentLocation.level && currentLocation.level.bstairs) go = 'branch';
        else if (w === 1 && currentLocation.level && currentLocation.level.portal) go = 'realm';
        else if (w === 2) go = 'up';
        else if (w === 3) {
          // 支道・異界・特別な階・最深部のそばへ飛ぶ（dbg と同じく、場所を直に書き換える）
          const v = Math.floor(r() * 5);
          currentLocation.inter = currentLocation.realm = currentLocation.branch = null;
          if (v === 0) {
            const B = pick(Object.values(BRANCHES));
            currentLocation.depth = B.at[0];
            currentLocation.branch = { key: B.key, lvl: 1 + Math.floor(r() * B.len), len: B.len, ret: B.at[0] + 1 };
          } else if (v === 1) {
            const R = pick(Object.values(REALMS));
            currentLocation.depth = chance(0.5) ? R.minD + 2 : FINAL_DEPTH - 1;
            currentLocation.realm = { key: R.key, ret: currentLocation.depth + 1 };
          } else if (v === 2) currentLocation.inter = { key: pick(['town', 'oracle', 'bigroom', 'fortress']), after: 3 };
          else currentLocation.depth = chance(0.5) ? pick([FINAL_DEPTH - 1, FINAL_DEPTH]) : 1 + Math.floor(r() * FINAL_DEPTH);
          // 伝説の物を揃える・揃えない
          const L = getLegend();
          if (L) L.have = new Set(chance(0.5) ? Object.keys(L.items) : []);
        }
        if (w !== 3 || chance(0.6)) {
          call('placeKey');
          call('advance', w === 3 ? pick([undefined, 'up']) : go);
        }
        currentLocation.arrive = chance(0.3) ? null : chance(0.3) ? pick(['portal', 'bstairs', 'stairs']) : currentLocation.arrive;
        if (currentLocation.branch && chance(0.3)) adventure.runState.lordsDone.add(currentLocation.branch.key);
        if (chance(0.15)) player.fall = true;
        if (chance(0.2)) adventure.runState.slotPend = 'slotgrp';
        if (chance(0.15)) ui.gallery = { mode: 'range' };
        if (k === nMoves - 1 && chance(0.5)) call('newLevel', 424242);
        else call('newLevel');
        ui.gallery = null;
        flush();
        // 階の中：踏む場面
        const D = currentLocation.level;
        if (!D) continue;
        const atCell = (c) => {
          player.x = ((c % MAP_WIDTH) + 0.5) * CELL;
          player.z = (((c / MAP_WIDTH) | 0) + 0.5) * CELL;
        };
        for (let q = 0; q < 6; q++) {
          currentLocation.transition = null;
          ui.started = chance(0.9);
          const v = Math.floor(r() * 8);
          if (v === 0 && D.upstairs >= 0) atCell(D.upstairs);
          else if (v === 1 && D.bstairs) atCell(D.bstairs.cell);
          else if (v === 2 && D.portal) atCell(D.portal.cell);
          else if (v === 3) {
            const c = pick(D.rooms.flatMap((rm) => rm.cells.slice(0, 3)));
            if (c !== undefined) {
              D.pit = D.pit || new Uint8Array(CELL_COUNT);
              D.pit[c] = 1;
              atCell(c);
            }
          } else if (v === 4) {
            atCell(D.stairs);
            if (chance(0.5)) currentLocation.lockCell = D.stairs;
            if (chance(0.3)) currentLocation.lockCell = pick([D.stairs + 3, D.stairs + MAP_WIDTH * 2]);
          } else if (v === 5) {
            // 部屋の中（初めて入った部屋の伝言・彫刻・見つけた階段）
            const rm = pick(D.rooms.filter((x) => x.cells.length));
            if (rm) atCell(pick(rm.cells));
            for (let i = 0; i < CELL_COUNT; i++) if (chance(0.5)) currentLocation.visibleCellStamps[i] = currentLocation.fovStamp;
          } else if (v === 6) {
            atCell(D.stairs);
            currentLocation.lockCell = -1;
          } else {
            const fl = [];
            for (let i = 0; i < CELL_COUNT; i++) if (D.tile[i] === TILE_FLOOR) fl.push(i);
            atCell(pick(fl));
          }
          call('checkEvents', chance(0.2));
          if (chance(0.3)) {
            // 柱のマスが見える所にある
            const pc = Math.floor(player.z / CELL) * MAP_WIDTH + Math.floor(player.x / CELL);
            if (chance(0.5) && D.tile[pc + 1] === TILE_FLOOR) D.tile[pc + 1] = TILE_PILLAR;
            call('computeFOV');
          }
          if (q === 0) {
            const pc = Math.floor(player.z / CELL) * MAP_WIDTH + Math.floor(player.x / CELL);
            D.tile[pc + 1] = TILE_PILLAR;
            call('computeFOV');
          }
        }
        if (chance(0.4)) {
          if (chance(0.3)) page.hide.add('stratum');
          call('showStratum', D.stratum);
          page.hide.delete('stratum');
        }
        if (chance(0.3)) {
          adventure.runState.slotPend = chance(0.5) ? 'g' : null;
          if (chance(0.5))
            D.items.push({ i: 0, kind: 'open', grp: 'g', taken: false, target: pick(['slotL', 'slotR', 'body']), label: '左手の枠' });
          call('settleSlotPick');
        }
        if (chance(0.3)) call('strataGrowth');
        if (chance(0.2)) call('setFog');
        if (chance(0.2)) call('updateWater');
        if (chance(0.2)) call('initFire');
        if (chance(0.2)) call('initEvents');
        if (chance(0.2)) call('initDust');
        if (k === 0) {
          call('respawnDust', Math.floor(r() * DUST_COUNT), true);
          call('respawnDust', Math.floor(r() * DUST_COUNT), false);
          // 干し草の床も燃える
          for (let q = 0; q < 3; q++) D.surface[Math.floor(r() * CELL_COUNT)] = SF_HAY;
          call('initFire');
        }
        if (chance(0.15) || k === 1) call('setupFinal');
        if (k === 0 && s % 2 === 0) call('generate', (r() * 1e9) >>> 0, currentLocation.depth);
        // 作業用の配列が小さい時に、伸ばしながら組み立てても、同じ世界になる（使い回した時と、指紋が同じ）
        if (k === 2 && s === 1) resetGlyphWork(1000);
        if (chance(0.1) || k === 2) call('buildWorld');
        flush();
      }
      // 死んで、結果の画面のボタンを押す（墓を選ぶ・新しい探索へ）
      {
        adventure.won = s % 7 === 3;
        ui.gallery = s % 5 === 2 ? { mode: 'beast' } : null;
        ui.locked = s % 2 === 1;
        if (s % 6 === 4) page.hide.add('death');
        call('die', pick(['炎', 'ネズミ', '落下の衝撃']));
        page.hide.delete('death');
        ui.gallery = null;
        const el = page.els['death'];
        if (el && el.onclick) {
          const btn = (ds, id) => ({ target: { closest: () => ({ dataset: ds, id }) } });
          el.onclick({ target: { closest: () => null } });
          if (ui.graveCands.length) el.onclick(btn({ gv: '1' }, ''));
          el.onclick(btn({}, 'other'));
          if (chance(0.7)) {
            // ［新しい探索へ］は暗くし始めるだけ（startNewRun）。真っ暗になった時に tick が呼ぶ newRun を、ここで呼ぶ
            el.onclick(btn({}, 'newRunB'));
            calls.push({ name: 'newRunB', state: stateFp(state(), fnv) });
            if (currentLocation.transition && currentLocation.transition.run) call('newRun');
          }
        }
        flush();
      }
      out.push({ s, calls, dom: fnv(text(page.log)), audio: fnv(text(alog)), stored: fnv(text(stored)), timers: { ...timers.st } });
    }
  } finally {
    // 終わった階の部品を持ち続けない
    restoreGlobals();
    delete logMessages.push;
    for (const [k, fields] of keptTypes)
      for (const [f, d] of fields) {
        if (d) Object.defineProperty(MONSTER_TYPES[k], f, d);
        else delete MONSTER_TYPES[k][f];
      }
    for (const c of graphics.chunks) c.mesh.geometry.dispose();
    restore(currentLocation, keep.currentLocation);
    restore(adventure, keep.adventure);
    restore(player, keep.player);
    restore(ui, keep.ui);
    restore(vfx, keep.vfx);
    restore(blaze, keep.blaze);
    restore(fight, keep.fight);
    restore(stealth, keep.stealth);
    restore(soundState, keep.soundState);
    restore(renderCounts, keep.renderCounts);
    restore(gear, keep.gear);
    restore(graphics, keep.graphics);
    restore(edge, keep.edge);
    restore(lantern, keep.lantern);
    restore(hudInfo, keep.hudInfo);
    restore(keys, keep.keys);
    restore(saved, keep.saved);
    clock.gameTimeSeconds = keep.time;
    if (keep.lord) MONSTER_TYPES['lord'] = keep.lord;
    else delete MONSTER_TYPES['lord'];
    if (keep.X) MONSTER_TYPES['X'] = keep.X;
    else delete MONSTER_TYPES['X'];
    Math.random = keep.random;
    setSoundRand(keep.sound);
    logMessages.length = 0;
    logMessages.push(...keep.msgs);
    explorationByPlace.clear();
    for (const [k, v] of keep.mem) explorationByPlace.set(k, v);
    fogCol.copy(keep.fog);
    for (const [f, k] of FN_FIELDS) delete F[f][k];
  }
  return out;
}
/** 場合の記録を1つの文字列にする */
export const levelText = (all) => all.map((c) => `${c.s} ${c.dom} ${c.audio} ${c.stored} ${text(c.timers)}\n${text(c.calls)}`).join('\n');
