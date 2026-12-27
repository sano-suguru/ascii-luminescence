// 関数が覚えている状態を次の場面に持ち越さないよう、場面ごとに makeF を呼ぶ。
import { sndInit } from '../../src/lib/audio.ts';
import { addLooks } from '../../src/lib/bodies/build.ts';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { makeRune } from '../../src/lib/gear.ts';
import { makeHistory } from '../../src/lib/history.ts';
import { getLegend } from '../../src/lib/legend.ts';
import { makeMonster } from '../../src/lib/monsters.ts';
import { META_DEF } from '../../src/lib/progress.ts';
import { particles, glyphColors, glyphParams, glyphPositions } from '../../src/lib/particles.ts';
import { setSoundRand } from '../../src/lib/random.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { RUNE_TYPES, TRAITS } from '../../src/lib/runes.ts';
import {
  soundState,
  adventure,
  renderCounts,
  clock,
  fight,
  gear,
  graphics,
  currentLocation,
  hudInfo,
  logMessages,
  player,
  saved,
  ui,
  vfx,
} from '../../src/lib/state.ts';
import { CELL, FINAL_DEPTH, MAP_WIDTH, CELL_COUNT, TILE_FLOOR, cellCenter } from '../../src/lib/world.ts';
import { fakeAudioClass } from './fake-audio.mjs';
import { fakeCamera, fakeTimers, fakeUniforms, fnv, hashArr, text } from './fight-cases.mjs';
import { PLACES, gen, loadEnv } from './gen-places.ts';
import { plain, swapGlobals } from './ui-cases.mjs';
import { VISUAL_KEYS, asPhase, stateFp } from './case-out.mjs';

export const NAMES = [
  'pickupItems',
  'grabItem',
  'vaultSprung',
  'updateRockfall',
  'openSlot',
  'pickLegend',
  'updateRally',
  'updateFinal',
  'spawnFinalBoss',
];
const LEGENDS = ['candle', 'bell', 'mirror'];

/** makeF：場合ごとに呼ぶ、関数をまとめた物を返す関数（async でもよい）。seeds：場合の数。page：fakeDom() の偽の画面 */
export async function pickupCases(makeF, seeds, page) {
  const env = await loadEnv(),
    out = [];
  const keep = {
    currentLocation: { ...currentLocation },
    adventure: { ...adventure },
    player: { ...player },
    ui: { ...ui },
    vfx: { ...vfx },
    fight: { ...fight },
    soundState: { ...soundState },
    renderCounts: { ...renderCounts },
    gear: { ...gear },
    graphics: { ...graphics },
    saved: { ...saved },
    hudInfo: { ...hudInfo },
    time: clock.gameTimeSeconds,
    lord: MONSTER_TYPES['lord'],
    X: MONSTER_TYPES['X'],
    final: MONSTER_TYPES['final'],
    final2: MONSTER_TYPES['final2'],
    random: Math.random,
    sound: setSoundRand(Math.random),
    msgs: [...logMessages],
  };
  const LOOK_FIELDS = ['look', 'form', 'trail', 'col', 'lcol'],
    keptTypes = Object.entries(MONSTER_TYPES).map(([k, t]) => [k, LOOK_FIELDS.map((f) => [f, Object.getOwnPropertyDescriptor(t, f)])]);
  addLooks();
  const alog = [],
    timers = fakeTimers(),
    errs = [];
  let msgN = 0;
  logMessages.push = (...a) => (msgN++, Array.prototype.push.apply(logMessages, a));
  const restoreGlobals = swapGlobals({
    document: page.document,
    window: { AudioContext: fakeAudioClass(alog, 'running') },
    localStorage: { setItem: (k, v) => alog.push(['store', k, plain(v)]), getItem: () => null },
    performance: { now: () => clock.gameTimeSeconds * 1000 },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  });
  const keepErr = console.error;
  console.error = (e) => errs.push(String(e && e.message));
  try {
    Math.random = mulberry32(1);
    Object.assign(soundState, { ctx: null, master: null, input: null, wet: null, noise: null, on: true });
    sndInit();
    const actx = soundState.ctx;
    for (let s = 1; s <= seeds; s++) {
      const r = mulberry32(s * 48271 + 31),
        pick = (a) => a[Math.floor(r() * a.length)],
        chance = (p) => r() < p;
      let mrN = 0;
      const mrSrc = mulberry32(s * 7919 + 47);
      Math.random = () => (mrN++, mrSrc());
      let sndN = 0;
      const sndSrc = mulberry32(s * 104729 + 53);
      setSoundRand(() => (sndN++, sndSrc()));
      page.reset();
      timers.clear();
      alog.length = 0;
      logMessages.length = 0;
      errs.length = 0;
      soundState.ctx = actx;
      soundState.on = true;
      soundState.lastHitSeconds = soundState.lastUiTickSeconds = -1;
      const place = pick(PLACES);
      adventure.runSeed = (r() * 4294967296) >>> 0;
      Object.assign(currentLocation, {
        depth: place.depth,
        branch: place.branch ? { ...place.branch } : null,
        realm: place.realm ? { ...place.realm } : null,
        inter: place.inter ? { ...place.inter } : null,
      });
      const res = gen(env, (r() * 4294967296) >>> 0, place, adventure.runSeed);
      if (res.lordType) MONSTER_TYPES['lord'] = res.lordType;
      if (res.beastType) MONSTER_TYPES['X'] = res.beastType;
      delete MONSTER_TYPES['final'];
      delete MONSTER_TYPES['final2'];
      const D = res.level;
      currentLocation.level = D;
      currentLocation.fixtures = D.fixtures;
      adventure.history = makeHistory(adventure.runSeed);
      adventure.historySeed = adventure.runSeed;
      saved.legend = null;
      saved.progress = { ...META_DEF, grave: null };
      adventure.dead = false;
      adventure.won = false;
      adventure.maxHp = 40;
      adventure.progress = { n: 3, exp: 0, pending: 0, bless: {}, strata: new Set() };
      adventure.runStats = { kills: 0, startedAtSeconds: 0, maxDepth: currentLocation.depth, initialReactionCount: 0, beastsNew: 0 };
      adventure.runState = {
        startChosen: false,
        altar1: false,
        taken: new Set(),
        lordsDone: new Set(),
        bodyOpen: Math.floor(r() * 3),
        slotPend: null,
      };
      Object.assign(ui, {
        started: true,
        gallery: null,
        godMode: false,
        invOpen: chance(0.3),
        menuOpen: false,
        altarOpen: false,
        lvlOpen: false,
        locked: true,
        noticeMsgT: {},
      });
      Object.assign(currentLocation, { finalEncounter: null, transition: null, lockCell: -1, nextMonsterSequence: 0 });
      clock.gameTimeSeconds = 20 + r() * 100;
      Object.assign(vfx, { shake: 0, flash: 0, hurtFlash: 0, hpFlash: 0, zapFlash: null });
      renderCounts.particleCount = 0;
      renderCounts.dynamicGlyphCount = 0;
      fight.rallyMotes = [];
      graphics.camera = fakeCamera();
      graphics.uniforms = fakeUniforms();
      const F = await makeF();
      const floors = [];
      for (let i = 0; i < CELL_COUNT; i++) if (D.tile[i] === TILE_FLOOR) floors.push(i);
      const c0 = pick(floors),
        [px, pz] = cellCenter(c0);
      Object.assign(player, {
        x: px,
        z: pz,
        vx: 0,
        vz: 0,
        yaw: r() * 6.28,
        eye: 1.62,
        hp: adventure.maxHp,
        rally: 0,
        lastHurt: -99,
        rallyRate: chance(0.5) ? 3 : undefined,
      });
      // 両手：片手の武器を2つ（特性も）。枠の数は 2〜4（4 なら開ける枠が無い）
      const atk = RUNE_TYPES.atk.filter((t) => !['bolt', 'rain', 'gsword', 'mstaff'].includes(t)),
        weapon = () => {
          const w = makeRune(pick(atk)),
            ks = Object.keys(TRAITS[w.type] || {});
          w.traits = ks.filter(() => chance(0.4)).map((k) => ({ k, lv: 1 + Math.floor(r() * 4) }));
          return w;
        },
        hand = () => ({ atk: weapon(), slots: [null, null, null, null], slotN: 2 + Math.floor(r() * 3), turn: 0, elem: null, trig: null });
      gear.hands = { L: hand(), R: hand(), B: { b0: null, b1: null } };
      gear.bag = [];
      gear.castSt = null;
      gear.swapSt = null;
      // 生き物：表の種類の一部（プレイヤーのまわりに）
      currentLocation.monsters = [];
      const nearFloor = (rr) => {
        for (let k = 0; k < 30; k++) {
          const cx = Math.floor((player.x + (r() - 0.5) * rr) / CELL),
            cz = Math.floor((player.z + (r() - 0.5) * rr) / CELL),
            i = Math.max(0, Math.min(CELL_COUNT - 1, cz * MAP_WIDTH + cx));
          if (D.tile[i] === TILE_FLOOR) return i;
        }
        return c0;
      };
      const kinds = Object.keys(MONSTER_TYPES).filter(
        (k) => MONSTER_TYPES[k].col && !MONSTER_TYPES[k].dummy && k !== 'final' && k !== 'final2',
      );
      for (const key of kinds) {
        if (!chance(0.25)) continue;
        const i = nearFloor(chance(0.6) ? 5 : 12);
        currentLocation.monsters.push(makeMonster({ key, cx: i % MAP_WIDTH, cz: (i / MAP_WIDTH) | 0, g: -1 }));
      }
      for (const m of currentLocation.monsters) m.hp = m.maxHp = 5 + Math.floor(r() * 30);

      const calls = [];
      let rockHit = [false, false];
      const state = () =>
        text({
          player: { x: player.x, z: player.z, hp: player.hp, rally: player.rally },
          mons: currentLocation.monsters.map((m) => [
            m.key,
            m.x,
            m.z,
            m.hp,
            m.maxHp,
            m.dead,
            m.sleep,
            m.aware,
            m.noticed,
            m.alert,
            m.phase2,
            m.invulnT,
            m.ty.name,
          ]),
          items: D.items,
          lit: D.lit,
          runState: adventure.runState,
          hands: gear.hands,
          bag: gear.bag,
          grave: saved.progress.grave,
          legend: saved.legend && { have: saved.legend.have },
          finalSt: currentLocation.finalEncounter && {
            ...currentLocation.finalEncounter,
            boss: currentLocation.finalEncounter.boss ? currentLocation.monsters.indexOf(currentLocation.finalEncounter.boss) : null,
          },
          final: MONSTER_TYPES['final'] ? [MONSTER_TYPES['final'].name, MONSTER_TYPES['final'].scale, MONSTER_TYPES['final'].form] : null,
          final2: MONSTER_TYPES['final2'] ? [MONSTER_TYPES['final2'].scale, MONSTER_TYPES['final2'].form] : null,
          rallyMotes: fight.rallyMotes,
          vfx: [vfx.hpFlash, vfx.shake, vfx.flash, vfx.hurtFlash],
          pN: renderCounts.particleCount,
          p: Object.values(particles)
            .map((a) => hashArr(a, 0, renderCounts.particleCount))
            .join(''),
          dn: renderCounts.dynamicGlyphCount,
          dyn: [
            hashArr(glyphPositions, 0, renderCounts.dynamicGlyphCount * 3),
            hashArr(glyphColors, 0, renderCounts.dynamicGlyphCount * 3),
            hashArr(glyphParams, 0, renderCounts.dynamicGlyphCount * 4),
          ].join(''),
          dom: fnv(JSON.stringify(page.log)),
          errs,
        });
      const call = (name, ...args) => {
        const m0 = mrN,
          s0 = sndN,
          g0 = msgN,
          t0 = timers.st.n,
          a0 = alog.length;
        let ret, threw;
        try {
          ret = asPhase(calls.length, () => F[name](...args));
        } catch (e) {
          threw = String(e && e.message).slice(0, 60);
        }
        calls.push({
          name,
          ret: text(ret),
          threw,
          mr: mrN - m0,
          snd: sndN - s0,
          msg: msgN - g0,
          timers: timers.st.n - t0,
          audio: fnv(JSON.stringify(alog.slice(a0))),
          state: stateFp(state(), fnv),
          msgs: logMessages.map((m) => m.html).join('|'),
        });
        return ret;
      };
      // ゲームの時計を進め、setTimeout を流す。置いた文字は、ゲームと同じくフレームごとに数え直す
      const tick = (dt) => {
        clock.gameTimeSeconds += dt;
        actx.currentTime += dt;
        asPhase(calls.length, () => timers.flush());
        renderCounts.dynamicGlyphCount = 0;
      };
      const at = (i) => {
        [player.x, player.z] = cellCenter(i);
      };
      const away = () => {
        player.x = px + 40;
        player.z = pz + 40;
      };
      const add = (o) => (D.items.push({ taken: false, ...o }), D.items[D.items.length - 1]);
      const rune = () => makeRune(pick([...RUNE_TYPES.elem, ...RUNE_TYPES.mod, ...atk]));

      // ---- 場面：階に元からある物を、1つずつ踏む（祭壇の物は拾わない）
      for (const it of D.items.slice(0, 10)) {
        at(it.i);
        call('pickupItems');
        tick(0.1);
      }
      // ---- 場面：番人のいる祭壇。遠くで一度見て（番人がいる）、番人が倒れたら光が灯る（組と、組の無い強敵の褒美）
      const gi = nearFloor(4),
        gx = gi % MAP_WIDTH,
        gz = (gi / MAP_WIDTH) | 0;
      const guards = [0, 1].map(() => makeMonster({ key: pick(['O', 'k', 'g'].filter((k) => MONSTER_TYPES[k])), cx: gx, cz: gz, g: 77 }));
      currentLocation.monsters.push(...guards);
      add({ i: gi, kind: 'rune', rune: rune(), guardG: 77, altar: true, grp: 'g77', slot: 0 });
      add({ i: gi + 1, kind: 'rune', rune: rune(), guardG: 77, elitePrize: true });
      away();
      call('pickupItems');
      for (const m of guards) m.dead = true;
      call('pickupItems');
      at(gi + 1);
      call('pickupItems');
      call('pickupItems');
      tick(0.1);
      // ---- 場面：ルーン（出てすぐは拾わない・遠いと拾わない・始めの台の組）
      for (const born of [clock.gameTimeSeconds, clock.gameTimeSeconds - 0.3, clock.gameTimeSeconds - 2, undefined]) {
        const i = nearFloor(6);
        add({ i, kind: 'rune', rune: rune(), born });
        at(i);
        if (chance(0.3)) player.x += 0.8;
        call('pickupItems');
        tick(0.2);
      }
      {
        const i = nearFloor(6);
        for (let k = 0; k < 3; k++) add({ i, kind: 'rune', rune: rune(), grp: 'start', pedestal: true, slot: k });
        at(i);
        call('pickupItems');
        tick(0.1);
      }
      // ---- 場面：墓・泉（傷が無いと使わない）・枠（出てすぐは拾わない）・伝説の物
      {
        const i = nearFloor(6);
        saved.progress.grave = { rune: rune(), depth: 3 };
        add({ i, kind: 'grave', rune: rune() });
        at(i);
        call('pickupItems');
        tick(0.1);
      }
      for (const hp of [adventure.maxHp, adventure.maxHp - 0.3, 10]) {
        const i = nearFloor(6);
        player.hp = hp;
        player.rally = 3;
        add({ i, kind: 'spring' });
        at(i);
        call('pickupItems');
        tick(0.3);
      }
      for (const born of [clock.gameTimeSeconds - 0.5, clock.gameTimeSeconds - 3]) {
        const i = nearFloor(6);
        add({ i, kind: 'slot', born });
        at(i);
        call('pickupItems');
        tick(0.3);
      }
      getLegend();
      for (const k of LEGENDS) {
        const i = nearFloor(6);
        add({ i, kind: 'legend', legend: k, born: chance(0.3) ? clock.gameTimeSeconds : clock.gameTimeSeconds - 5 });
        at(i);
        call('pickupItems');
        tick(2);
      }
      call('pickLegend', { i: c0, kind: 'legend', legend: pick(LEGENDS), taken: true });
      tick(2);
      // ---- 場面：開ける枠の数ごと（0・1・2つ以上）。選ぶ祭壇が立てば、その1つを取る
      for (const [nL, nR, body] of [
        [4, 4, 2],
        [4, 3, 2],
        [2, 3, 0],
        [3, 2, 1],
      ]) {
        gear.hands.L.slotN = nL;
        gear.hands.R.slotN = nR;
        adventure.runState.bodyOpen = body;
        const i = nearFloor(6);
        const n0 = D.items.length;
        call('openSlot', i);
        tick(0.3);
        const opt = D.items.slice(n0).find((o) => o.opt === 'open');
        if (opt) call('grabItem', opt, D.items.indexOf(opt), ...cellCenter(i));
        tick(0.1);
      }
      // ---- 場面：祭壇の選択肢（鍛える：ある特性・無い特性、枠を開ける、癒す、置き場所を選ぶ、ルーン）
      {
        const w = gear.hands.L.atk,
          ks = Object.keys(TRAITS[w.type] || {}),
          have = (w.traits || []).map((t) => t.k),
          fresh = ks.find((k) => !have.includes(k));
        const opts = [
          ...(have.length ? [{ opt: 'forge', forgeW: w, forgeK: have[0], forgeTo: 5 }] : []),
          ...(fresh ? [{ opt: 'forge', forgeW: w, forgeK: fresh, forgeTo: 1 }] : []),
          { opt: 'open', target: 'body', label: '身の護符の枠', grp: 'slotpick9' },
          { opt: 'heal' },
          { opt: 'rune', rune: rune(), dest: 'bag' },
          { opt: 'rune', rune: rune(), grp: 'altar1' },
        ];
        player.hp = 12;
        adventure.runState.slotPend = 'slotpick9';
        for (const o of opts) {
          const i = nearFloor(6),
            { dest, ...rest } = o;
          const grp = rest.grp ?? 'alt' + D.items.length;
          const list = [0, 1, 2].map((k) => add({ i, kind: 'rune', altar: true, slot: k, rune: rest.rune ?? rune(), ...rest, grp }));
          const it = list[0];
          call('grabItem', it, D.items.indexOf(it), ...cellCenter(i), dest);
          tick(0.1);
        }
      }
      // ---- 場面：宝物庫の褒美（番人が起きる・天井が崩れる。部屋の中と、部屋の外の宝物庫のまわり）
      const room = D.rooms.find((rm) => rm.cells.length > 6);
      for (const [ev, inRoom] of [
        ['guard', true],
        ['guard', false],
        ['collapse', true],
        ['collapse', false],
      ]) {
        const i = inRoom && room ? (pick(room.cells.filter((c) => D.tile[c] === TILE_FLOOR)) ?? c0) : nearFloor(8);
        add({ i, kind: 'rune', rune: rune(), vault: true, ev });
        at(i);
        call('pickupItems');
        // 落石：崩れる間、プレイヤーのまわりに石が落ち、当たる（生き物も置く）
        if (ev === 'collapse') {
          for (let k = 0; k < 3; k++) {
            const m = makeMonster({ key: pick(kinds), cx: Math.floor(player.x / CELL), cz: Math.floor(player.z / CELL), g: -1 });
            m.hp = m.maxHp = 50;
            currentLocation.monsters.push(m);
          }
          const hp0 = player.hp,
            mon0 = currentLocation.monsters.reduce((a, m) => a + m.hp, 0);
          for (let k = 0; k < 120; k++) {
            call('updateRockfall', 0.1);
            tick(0.1);
          }
          rockHit = [rockHit[0] || player.hp < hp0, rockHit[1] || currentLocation.monsters.reduce((a, m) => a + m.hp, 0) < mon0];
          call('updateRockfall', 0.1);
        }
        tick(0.1);
      }
      call('vaultSprung', add({ i: nearFloor(6), kind: 'rune', rune: rune(), vault: true, ev: 'guard', taken: true }));
      call('updateRockfall', 0.1);
      // ---- 場面：立ち直り（光の粒が手元へ飛んで着く・取り戻せる分が減る・死んでいる間は何もしない）
      for (let round = 0; round < 2; round++) {
        player.hp = 15;
        player.rally = 4 + r() * 6;
        player.lastHurt = clock.gameTimeSeconds - (chance(0.5) ? 0.2 : 2);
        for (let k = 0; k < 6; k++)
          fight.rallyMotes.push({
            x0: player.x + r(),
            y0: 1,
            z0: player.z + r(),
            t: -r() * 0.3,
            dur: 0.3 + r() * 0.5,
            amt: 1 + r() * 3,
            c: [r(), r(), r()],
            wob: r() * 6,
          });
        for (let k = 0; k < 14; k++) {
          call('updateRally', 0.07);
          tick(0.07);
        }
      }
      adventure.dead = true;
      call('updateRally', 0.1);
      adventure.dead = false;
      // ---- 場面：最深部（最深部でない・伝説の物が揃っていない・揃って王の影が立つ・半分を切ると二つ目の姿・亡霊を呼ぶ・死んでいる）
      currentLocation.finalEncounter = { c0, boss: null, bossT: -1, summonT: r() * 3, said: false };
      call('updateFinal', 0.1);
      Object.assign(currentLocation, { depth: FINAL_DEPTH, branch: null, realm: null, inter: null });
      ui.started = chance(0.7);
      saved.legend.have = new Set(LEGENDS.slice(0, 2));
      call('updateFinal', 0.1);
      tick(2);
      saved.legend.have = new Set(LEGENDS);
      for (let k = 0; k < 140; k++) {
        const b = currentLocation.finalEncounter.boss;
        if (b && k === 60) {
          b.hp = b.maxHp * 0.4;
          b.invulnT = 0.5;
        }
        if (k === 100) currentLocation.monsters = currentLocation.monsters.filter((m) => m.key !== 'W' || chance(0.5));
        if (k === 130 && b) b.dead = true;
        call('updateFinal', 0.25);
        tick(0.25);
      }
      adventure.dead = true;
      call('updateFinal', 0.1);
      adventure.dead = false;
      call('spawnFinalBoss');
      tick(2);

      out.push({ seed: s, place: place.key ?? `${place.depth}`, calls, timers: timers.st.threw, rockHit });
    }
  } finally {
    console.error = keepErr;
    restoreGlobals();
    delete logMessages.push;
    Math.random = keep.random;
    setSoundRand(keep.sound);
    const boxes = { currentLocation, adventure, player, ui, vfx, fight, soundState, renderCounts, gear, graphics, saved, hudInfo };
    for (const [k, obj] of Object.entries(boxes)) {
      for (const f of Object.keys(obj)) if (!(f in keep[k])) delete obj[f];
      Object.assign(obj, keep[k]);
    }
    clock.gameTimeSeconds = keep.time;
    for (const k of ['lord', 'X', 'final', 'final2']) {
      if (keep[k]) MONSTER_TYPES[k] = keep[k];
      else delete MONSTER_TYPES[k];
    }
    logMessages.length = 0;
    logMessages.push(...keep.msgs);
    for (const [k, fs] of keptTypes)
      for (const [f, d] of fs) {
        if (d) Object.defineProperty(MONSTER_TYPES[k], f, d);
        else delete MONSTER_TYPES[k][f];
      }
  }
  return out;
}

export const pickupText = (all) =>
  all
    .map((c) =>
      JSON.stringify({ seed: c.seed, place: c.place, calls: c.calls, timers: c.timers }, (k, x) => (VISUAL_KEYS.has(k) ? undefined : x)),
    )
    .join('\n');
