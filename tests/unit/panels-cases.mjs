// 関数が覚えている状態を次の場面に持ち越さないよう、場面ごとに makeF を呼ぶ。
import { addLooks } from '../../src/lib/bodies/build.ts';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { makeRune } from '../../src/lib/gear.ts';
import { makeHistory } from '../../src/lib/history.ts';
import { makeMonster } from '../../src/lib/monsters.ts';
import { BLESS, META_DEF } from '../../src/lib/progress.ts';
import { setSoundRand } from '../../src/lib/random.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { RUNE_TYPES, TRAITS } from '../../src/lib/runes.ts';
import { TUNE } from '../../src/lib/touchpad.ts';
import {
  soundState,
  adventure,
  blaze,
  clock,
  fight,
  gear,
  graphics,
  currentLocation,
  hudInfo,
  logMessages,
  explorationByPlace,
  player,
  saved,
  ui,
  vfx,
} from '../../src/lib/state.ts';
import { CELL, MAP_WIDTH, CELL_COUNT, TILE_FLOOR, cellCenter } from '../../src/lib/world.ts';
import { fakeCamera, fakeUniforms, fnv, text } from './fight-cases.mjs';
import { PLACES, gen, loadEnv } from './gen-places.ts';
import { plain, swapGlobals } from './ui-cases.mjs';
import { stateFp } from './case-out.mjs';

export const NAMES = [
  'levelChoices',
  'openLevelUp',
  'chooseLevel',
  'updateAltarPanel',
  'closeAltar',
  'chooseAltar',
  'setMenu',
  'menuAct',
  'returnToTitle',
  'updateLife',
];
// ---------------------------------------------------------------- 偽の画面の部品
// innerHTML に書いた文から、ボタン（class と data-*）と、説明の欄（ldet・adet）を読み取り、querySelectorAll で返す。
// listener は覚えておき、fire で偽のイベントを渡す。部品にした事は log に並べる
const BTN = /<button class="([^"]*)"([^>]*)>/g,
  DET = /<span class="(ldet|adet)">/g;
export function panelDom() {
  const log = [],
    els = {};
  const classList = (id) => {
    const set = new Set();
    return {
      set,
      add: (...c) => (c.forEach((x) => set.add(x)), log.push(['add', id, ...c])),
      remove: (...c) => (c.forEach((x) => set.delete(x)), log.push(['remove', id, ...c])),
      toggle: (c, on) => {
        const v = on === undefined ? !set.has(c) : Boolean(on);
        if (v) set.add(c);
        else set.delete(c);
        log.push(['toggle', id, c, v]);
        return v;
      },
      contains: (c) => set.has(c),
    };
  };
  const button = (id, n, cls, attrs) => {
    const dataset = {};
    for (const m of attrs.matchAll(/data-([a-z]+)="([^"]*)"/g)) dataset[m[1]] = m[2];
    const b = {
      tag: 'button',
      name: `${id}#${n}`,
      dataset,
      classList: classList(`${id}#${n}`),
      onclick: null,
      closest: (sel) =>
        sel === 'button' || (sel === 'button[data-k]' && 'k' in dataset) || (sel === 'button[data-lk]' && 'lk' in dataset) ? b : null,
    };
    for (const c of cls.split(' ')) if (c) b.classList.set.add(c);
    return b;
  };
  const el = (id) => {
    let html = '',
      buttons = [],
      dets = [],
      scroll = 0;
    const e = {
      id,
      dataset: {},
      style: {},
      listeners: [],
      classList: classList(id),
      get innerHTML() {
        return html;
      },
      set innerHTML(v) {
        html = String(v);
        log.push(['html', id, fnv(html), html.length]);
        buttons = [...html.matchAll(BTN)].map((m, n) => button(id, n, m[1], m[2]));
        dets = [...html.matchAll(DET)].map((m, n) => {
          let t = '';
          return {
            get innerHTML() {
              return t;
            },
            set innerHTML(v2) {
              t = String(v2);
              log.push(['det', id, m[1], n, fnv(t), t.length]);
            },
          };
        });
      },
      get scrollTop() {
        return scroll;
      },
      set scrollTop(v) {
        scroll = v;
        log.push(['scrollTop', id, v]);
      },
      get offsetWidth() {
        return 0;
      },
      querySelectorAll: (sel) => {
        if (sel === '.ldet' || sel === '.adet') return dets;
        if (sel === 'button.armed') return buttons.filter((b) => b.classList.contains('armed'));
        if (sel === 'button.row') return buttons.filter((b) => b.classList.contains('row'));
        if (sel === 'button') return buttons;
        throw new Error(`偽の画面：${id} の querySelectorAll(${sel}) は無い`);
      },
      querySelector: () => null,
      addEventListener: (t, fn) => (e.listeners.push([t, fn]), log.push(['listen', id, t])),
      requestPointerLock: () => log.push(['requestPointerLock', id]),
      buttons: () => buttons,
    };
    return e;
  };
  return {
    log,
    els,
    reset() {
      log.length = 0;
      for (const k of Object.keys(els)) delete els[k];
    },
    document: {
      getElementById: (id) => (els[id] ??= el(id)),
      body: { classList: classList('body') },
      exitPointerLock: () => log.push(['exitPointerLock']),
      createElement: () => ({ innerHTML: '', childNodes: [] }),
      fonts: { ready: Promise.resolve() },
    },
  };
}
/** 部品 e の、種類 type の listener に、偽のイベント（押された所 target）を渡す */
function fire(page, e, type, target) {
  const ev = {
    target: target ?? { closest: () => null },
    stopPropagation: () => page.log.push(['stop', e.id, type]),
    preventDefault: () => page.log.push(['prevent', e.id, type]),
  };
  for (const [t, fn] of e.listeners) if (t === type) fn(ev);
}

/** makeF：場合ごとに呼ぶ、関数をまとめた物を返す関数（async でもよい）。seeds：場合の数。page：panelDom() の偽の画面。calls：入れ替えた重い処理の記録 */
export async function panelCases(makeF, seeds, page, mocked) {
  const env = await loadEnv(),
    out = [];
  const keepLook = TUNE.look;
  const keep = {
    currentLocation: { ...currentLocation },
    adventure: { ...adventure },
    player: { ...player },
    ui: { ...ui },
    vfx: { ...vfx },
    fight: { ...fight },
    soundState: { ...soundState },
    gear: { ...gear },
    graphics: { ...graphics },
    saved: { ...saved },
    hudInfo: { ...hudInfo },
    fire: blaze.fire,
    time: clock.gameTimeSeconds,
    lord: MONSTER_TYPES['lord'],
    X: MONSTER_TYPES['X'],
    random: Math.random,
    sound: setSoundRand(Math.random),
    msgs: [...logMessages],
    place: new Map(explorationByPlace),
  };
  const LOOK_FIELDS = ['look', 'form', 'trail', 'col', 'lcol'],
    keptTypes = Object.entries(MONSTER_TYPES).map(([k, t]) => [k, LOOK_FIELDS.map((f) => [f, Object.getOwnPropertyDescriptor(t, f)])]);
  addLooks();
  let nowMs = 0,
    msgN = 0;
  const errs = [];
  // 偽の setTimeout：待たせた物を、時計（nowMs）が待つ時刻を過ぎた時に、時刻の順に流す（メニューの確かめ待ちが4秒で戻るのを確かめるため）
  const timers = (() => {
    let id = 0;
    const q = new Map(),
      st = { n: 0, threw: 0 };
    return {
      st,
      setTimeout: (fn, ms) => (q.set(++id, { fn, at: nowMs + (ms || 0), id }), st.n++, id),
      clearTimeout: (i) => q.delete(i),
      flush() {
        for (let k = 0; k < 200; k++) {
          const due = [...q.values()].filter((e) => e.at <= nowMs).sort((a, b) => a.at - b.at || a.id - b.id)[0];
          if (!due) return;
          q.delete(due.id);
          try {
            due.fn();
          } catch {
            st.threw++;
          }
        }
      },
      clear: () => q.clear(),
    };
  })();
  logMessages.push = (...a) => (msgN++, Array.prototype.push.apply(logMessages, a));
  const stored = [];
  const restoreGlobals = swapGlobals({
    document: page.document,
    window: {},
    localStorage: { setItem: (k, v) => stored.push(['store', k, plain(v)]), getItem: () => null },
    performance: { now: () => nowMs },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  });
  const keepErr = console.error;
  console.error = (e) => errs.push(String(e && e.message));
  try {
    for (let s = 1; s <= seeds; s++) {
      const r = mulberry32(s * 48271 + 77),
        pick = (a) => a[Math.floor(r() * a.length)],
        chance = (p) => r() < p;
      let mrN = 0;
      const mrSrc = mulberry32(s * 7919 + 13);
      Math.random = () => (mrN++, mrSrc());
      setSoundRand(mulberry32(s * 104729 + 3));
      page.reset();
      timers.clear();
      logMessages.length = 0;
      errs.length = 0;
      stored.length = 0;
      mocked.length = 0;
      nowMs = 5000 + Math.floor(r() * 5000);
      Object.assign(soundState, { ctx: null, master: null, on: true, volumeLevel: Math.floor(r() * 3) });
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
      const D = res.level;
      currentLocation.level = D;
      currentLocation.fixtures = D.fixtures;
      blaze.fire = new Float32Array(CELL_COUNT);
      adventure.history = makeHistory(adventure.runSeed);
      adventure.historySeed = adventure.runSeed;
      saved.legend = null;
      saved.progress = { ...META_DEF, grave: null, unl: [] };
      saved.unlockAll = chance(0.5);
      saved.knownReactions = new Set();
      adventure.dead = false;
      adventure.won = false;
      adventure.maxHp = 30 + Math.floor(r() * 20);
      const bless = {};
      for (const k of Object.keys(BLESS)) if (chance(0.15)) bless[k] = 1;
      adventure.progress = { n: 2 + Math.floor(r() * 5), exp: 0, pending: 0, bless, strata: new Set(), firstDone: chance(0.5) };
      adventure.hpShown = -1;
      adventure.runStats = { kills: 0, startedAtSeconds: 0, maxDepth: currentLocation.depth, initialReactionCount: 0, beastsNew: 0 };
      adventure.runState = {
        startChosen: false,
        altar1: false,
        taken: new Set(),
        lordsDone: new Set(),
        bodyOpen: Math.floor(r() * 3),
        slotPend: null,
      };
      // ui は、場合ごとに丸ごと初めの値に戻してから、場合の値を入れる（関数が使う欄を、場合の間で持ち越さないため）
      for (const f of Object.keys(ui)) if (!(f in keep.ui)) delete ui[f];
      Object.assign(ui, keep.ui);
      Object.assign(ui, {
        started: true,
        gallery: null,
        godMode: false,
        touch: false,
        tapArm: '',
        uiMode: 0,
        perfOn: false,
        invOpen: false,
        menuOpen: false,
        dbgOpen: false,
        altarOpen: false,
        lvlOpen: false,
        altarNear: null,
        locked: chance(0.6),
        plFailed: chance(0.2),
        escKey: false,
        lockedOnce: true,
        lockTries: 0,
        unlockedAt: 0,
        helpOn: false,
        helpT: 0,
        chronOn: false,
        titleArm: 0,
        newRunArm: 0,
        noticeMsgT: {},
      });
      Object.assign(currentLocation, { finalEncounter: null, transition: null, arrive: null, lockCell: -1, nextMonsterSequence: 0 });
      clock.gameTimeSeconds = 20 + r() * 100;
      Object.assign(vfx, { shake: 0, flash: 0, hurtFlash: 0.8, hpFlash: 0, zapFlash: null });
      fight.rallyMotes = [];
      fight.beamSegs = [1];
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
        hp: adventure.maxHp - 5,
        rally: 0,
        lastHurt: -99,
        fall: false,
      });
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
      gear.castSt = chance(0.3) ? { h: 'L', t: 0 } : null;
      gear.swapSt = null;
      // 生き物：プレイヤーのまわりに少し（番人と、火の中の物も）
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
        if (!chance(0.12)) continue;
        const i = nearFloor(8);
        currentLocation.monsters.push(makeMonster({ key, cx: i % MAP_WIDTH, cz: (i / MAP_WIDTH) | 0, g: -1 }));
      }
      for (const m of currentLocation.monsters) m.hp = m.maxHp = 5 + Math.floor(r() * 30);

      const calls = [];
      const state = () =>
        text({
          ui: {
            started: ui.started,
            gallery: ui.gallery,
            lvlOpen: ui.lvlOpen,
            altarOpen: ui.altarOpen,
            altarNear: ui.altarNear,
            menuOpen: ui.menuOpen,
            invOpen: ui.invOpen,
            tapArm: ui.tapArm,
            titleArm: ui.titleArm,
            newRunArm: ui.newRunArm,
            helpOn: ui.helpOn,
            helpT: ui.helpT,
            chronOn: ui.chronOn,
            uiMode: ui.uiMode,
            perfOn: ui.perfOn,
            lockTries: ui.lockTries,
          },
          lvl: adventure.progress,
          max: adventure.maxHp,
          dead: adventure.dead,
          won: adventure.won,
          runSeed: adventure.runSeed,
          place: [
            currentLocation.depth,
            currentLocation.branch,
            currentLocation.realm,
            currentLocation.inter,
            currentLocation.arrive,
            currentLocation.transition,
            explorationByPlace.size,
          ],
          player: [player.hp, player.swing, player.fireT, player.fall, player.rally],
          vfx: [vfx.hurtFlash, vfx.zapFlash],
          castSt: gear.castSt,
          swapSt: gear.swapSt,
          beam: fight.beamSegs,
          hands: gear.hands,
          bag: gear.bag,
          snd: soundState.volumeLevel,
          items: D.items.filter((o) => o.altar || o.grp).map((o) => [o.grp, o.slot, o.taken, o.opt, o.rune && o.rune.type]),
          mons: currentLocation.monsters.map((m) => [m.key, m.hp, m.dead]),
          dom: fnv(JSON.stringify(page.log)),
          mocked,
          stored,
          errs,
        });
      const call = (name, ...args) => {
        const m0 = mrN,
          g0 = msgN,
          t0 = timers.st.n,
          l0 = page.log.length;
        let ret, threw;
        try {
          ret = F[name](...args);
        } catch (e) {
          threw = String(e && e.message).slice(0, 80);
        }
        calls.push({
          name,
          ret: name === 'levelChoices' ? text(ret) : text(ret === undefined ? null : typeof ret === 'boolean' ? ret : 'obj'),
          threw,
          mr: mrN - m0,
          msg: msgN - g0,
          timers: timers.st.n - t0,
          dom: page.log.slice(l0),
          state: stateFp(state(), fnv),
          msgs: logMessages.map((m) => m.html).join('|'),
        });
        return ret;
      };
      // 画面の部品の listener に渡す（どの関数から呼ばれたかの印を付ける）
      const ev = (id, type, target) => {
        const l0 = page.log.length,
          g0 = msgN;
        let threw;
        try {
          fire(page, page.els[id] ?? page.document.getElementById(id), type, target);
        } catch (e) {
          threw = String(e && e.message).slice(0, 80);
        }
        calls.push({ name: `ev:${id}:${type}`, threw, msg: msgN - g0, dom: page.log.slice(l0), state: stateFp(state(), fnv) });
      };
      const click = (b) => {
        const l0 = page.log.length;
        let threw;
        try {
          b.onclick();
        } catch (e) {
          threw = String(e && e.message).slice(0, 80);
        }
        calls.push({ name: `onclick:${b.name}`, threw, dom: page.log.slice(l0), state: stateFp(state(), fnv) });
      };
      const btns = (id) => (page.els[id] ? page.els[id].buttons() : []);
      const tick = (ms) => {
        nowMs += ms;
        clock.gameTimeSeconds += ms / 1000;
        timers.flush();
      };
      const add = (o) => (D.items.push({ taken: false, ...o }), D.items[D.items.length - 1]);
      const rune = () => makeRune(pick([...RUNE_TYPES.elem, ...RUNE_TYPES.mod, ...RUNE_TYPES.trig, ...RUNE_TYPES.body, ...atk]));

      // ---- 場面：レベルアップの選択肢（乱数を渡す・渡さない）
      call('levelChoices');
      call('levelChoices', mulberry32(s));
      // ---- 場面：レベルアップの画面（マウス・指。pending は 1〜3）
      for (const touch of [false, true]) {
        ui.touch = touch;
        adventure.progress.pending = 1 + Math.floor(r() * 3);
        adventure.progress.n += adventure.progress.pending;
        call('updateAltarPanel');
        call('openLevelUp'); // 開いている時は何もしない
        for (let k = 0; k < 8 && ui.lvlOpen; k++) {
          const bs = btns('altarp').filter((b) => 'lk' in b.dataset);
          const b = pick(bs.concat([null]));
          if (chance(0.5)) ev('altarp', 'mouseover', b ?? undefined);
          if (!b) continue;
          if (chance(0.3)) ev('altarp', 'click', b); // 開いてすぐ（400ms の内）
          tick(450);
          ev('altarp', 'click', b);
          if (touch && chance(0.7)) ev('altarp', 'click', b);
        }
        // まだ開いていれば、直に選ぶ（無い番号も）
        for (let k = 0; k < 4 && ui.lvlOpen; k++) call('chooseLevel', k === 0 ? 7 : Math.floor(r() * 3));
        tick(100);
      }
      ui.touch = false;
      // 丈夫の恩恵（最大体力が増える）は、直に選ぶ
      adventure.progress.pending = 1;
      adventure.progress.bless.tough = chance(0.5) ? 1 : 0;
      call('updateAltarPanel');
      if (ui.lvlOpen) {
        call('chooseLevel', 0);
        while (ui.lvlOpen) call('chooseLevel', 0);
      }
      // ---- 場面：祭壇（ルーン・主・鍛え・空の枠、番人のいる物）
      const kindsA = [
        {},
        { lord: true },
        { forge: true, opt: 'forge' },
        { opt: 'open', target: 'body', label: '身の護符の枠' },
        { opt: 'heal' },
        { guardG: 55 },
      ];
      for (const extra of kindsA) {
        const i = nearFloor(10),
          grp = 'pg' + D.items.length;
        const list = [0, 1, 2].map((k) => {
          const o = { i, kind: 'rune', altar: true, slot: k, grp, rune: rune(), ...extra };
          if (extra.forge)
            Object.assign(o, {
              forgeW: gear.hands.L.atk,
              forgeK: Object.keys(TRAITS[gear.hands.L.atk.type] || { x: 1 })[k % 2] ?? 'x',
              forgeTo: 1 + k,
            });
          if (k === 2 && chance(0.3)) o.taken = true;
          return add(o);
        });
        if (extra.guardG) {
          const m = currentLocation.monsters[0];
          if (m) m.g = chance(0.5) ? 55 : -1;
        }
        const [ax, az] = cellCenter(i);
        // 遠い・近い・祭壇の上
        for (const d of [3, 1.55, 1.45, 1.2, 0.2]) {
          player.x = ax + d;
          player.z = az;
          call('updateAltarPanel');
        }
        ui.touch = chance(0.4);
        if (ui.altarOpen) {
          // マウスを乗せる・押す・やめる・右クリック
          const bs = btns('altarp');
          for (let k = 0; k < 3; k++) ev('altarp', 'mouseover', pick(bs.concat([null])) ?? undefined);
          const how = Math.floor(r() * 5);
          if (how === 0)
            ev(
              'altarp',
              'click',
              bs.find((b) => b.dataset.cancel),
            );
          else if (how === 1) ev('altarp', 'contextmenu');
          else if (how === 2) call('closeAltar', chance(0.5));
          else {
            const b = pick(bs.filter((x) => 'k' in x.dataset));
            if (b) {
              ev('altarp', 'click', b);
              if (ui.touch) ev('altarp', 'click', chance(0.8) ? b : pick(bs));
              if (ui.altarOpen) ev('altarp', 'click', b);
            }
          }
          // 閉じた後：同じ所ではまた開かないか・止まっている間・離れて戻る
          call('updateAltarPanel');
          ui.menuOpen = true;
          call('updateAltarPanel');
          ui.menuOpen = false;
          call('updateAltarPanel');
          player.x = ax + 4;
          call('updateAltarPanel');
          player.x = ax + 0.2;
          call('updateAltarPanel');
          if (ui.altarOpen && chance(0.5)) {
            // 中身が無くなったら閉じる
            for (const o of list) o.taken = true;
            call('updateAltarPanel');
          }
          if (ui.altarOpen) call('chooseAltar', Math.floor(r() * 4));
          if (ui.altarOpen) call('closeAltar', true);
        }
        call('chooseAltar', 1);
        player.x = ax + 6;
        call('updateAltarPanel');
        ui.touch = false;
      }
      // 開いている祭壇が、階が無くなる・死ぬと閉じる
      {
        const i = nearFloor(4),
          grp = 'pz' + D.items.length;
        for (let k = 0; k < 3; k++) add({ i, kind: 'rune', altar: true, slot: k, grp, rune: rune() });
        [player.x, player.z] = cellCenter(i);
        call('updateAltarPanel');
        if (chance(0.5)) adventure.dead = true;
        else ui.started = false;
        call('updateAltarPanel');
        adventure.dead = false;
        ui.started = true;
        call('chooseAltar', 0); // 近くの祭壇が無い
      }
      // ---- 場面：命の一歩（火の中のプレイヤーと生き物、体力の表示）
      player.x = px;
      player.z = pz;
      for (let k = 0; k < 4; k++) {
        const pc = Math.floor(player.z / CELL) * MAP_WIDTH + Math.floor(player.x / CELL);
        blaze.fire[pc] = chance(0.6) ? 0.5 : 0;
        for (const m of currentLocation.monsters) if (chance(0.5)) blaze.fire[m.cz * MAP_WIDTH + m.cx] = 0.5;
        player.hp -= r() * 3;
        call('updateLife', 0.3);
      }
      adventure.dead = true;
      call('updateLife', 0.3);
      adventure.dead = false;
      // ---- 場面：メニュー（マウスと指、全部の項目。確かめ待ちは4秒で戻る）
      const ITEMS = ['resume', 'pack', 'help', 'chron', 'book', 'set', 'new', 'title', 'back'];
      for (const touch of [false, true, false]) {
        ui.touch = touch;
        call('setMenu', true);
        for (let k = 0; k < 14; k++) {
          if (!ui.menuOpen) call('setMenu', true);
          const by = chance(0.5);
          if (by) {
            const bs = btns('menu');
            const b = pick(bs);
            if (b) click(b);
          } else call('menuAct', pick(ITEMS));
          if (chance(0.4)) tick(pick([1000, 3000, 4000, 4060, 4100]));
        }
        call('setMenu', false);
        tick(4000);
        tick(100);
      }
      // 図鑑から・探索からタイトルに戻る
      ui.gallery = chance(0.5) ? { mode: 'beast', idx: 0 } : null;
      ui.started = true;
      call('setMenu', true);
      call('menuAct', 'title');
      call('menuAct', 'title');
      ui.started = true;
      ui.invOpen = chance(0.5);
      ui.locked = chance(0.5);
      call('returnToTitle');
      tick(5000);

      out.push({ seed: s, place: place.key ?? `${place.depth}`, calls, timers: timers.st.threw });
    }
  } finally {
    console.error = keepErr;
    TUNE.look = keepLook;
    restoreGlobals();
    delete logMessages.push;
    Math.random = keep.random;
    setSoundRand(keep.sound);
    const boxes = { currentLocation, adventure, player, ui, vfx, fight, soundState, gear, graphics, saved, hudInfo };
    for (const [k, obj] of Object.entries(boxes)) {
      for (const f of Object.keys(obj)) if (!(f in keep[k])) delete obj[f];
      Object.assign(obj, keep[k]);
    }
    blaze.fire = keep.fire;
    clock.gameTimeSeconds = keep.time;
    for (const k of ['lord', 'X']) {
      if (keep[k]) MONSTER_TYPES[k] = keep[k];
      else delete MONSTER_TYPES[k];
    }
    explorationByPlace.clear();
    for (const [k, v] of keep.place) explorationByPlace.set(k, v);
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

export const panelText = (all) =>
  all.map((c) => JSON.stringify({ seed: c.seed, place: c.place, calls: c.calls, timers: c.timers })).join('\n');
