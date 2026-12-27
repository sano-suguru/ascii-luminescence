// Node ではテスト用の URL を使わないので、画質を自動で落とす処理にも入る。
import { sndInit } from '../../src/lib/audio.ts';
import { addLooks } from '../../src/lib/bodies/build.ts';
import { resetRunes } from '../../src/lib/gear.ts';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { glyphColors, glyphParams, glyphPositions, particles } from '../../src/lib/particles.ts';
import { setSoundRand } from '../../src/lib/random.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { ELEMENT_MULTIPLIERS } from '../../src/lib/runes.ts';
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
  lantern,
  logMessages,
  explorationByPlace,
  player,
  saved,
  skipPhases,
  stealth,
  tickNoise,
  ui,
  vfx,
} from '../../src/lib/state.ts';
import { THREE } from '../../src/lib/three.ts';
import { MAP_HEIGHT, MAP_WIDTH, CELL_COUNT } from '../../src/lib/world.ts';
import { fakeAudioClass } from './fake-audio.mjs';
import { fakeTimers, fakeUniforms, fnv, hashArr } from './fight-cases.mjs';
import { swapGlobals } from './ui-cases.mjs';
import { advance, newLevel } from '../../src/lib/levels.ts';
import { boom, hurtPlayer, monsterStrike } from '../../src/lib/combat.ts';
import { houndScent } from '../../src/lib/monsters.ts';
import { updatePlayer } from '../../src/lib/player.ts';
import { VISUAL_KEYS } from './case-out.mjs';

export const NAMES = [
  'applySize',
  'frame',
  'stepTick',
  'tick',
  'setQuality',
  'withTestCam',
  'buildAtlas',
  'flushDyn',
  'makeWater',
  'cullChunks',
];

/** 関数に覚えさせた欄（前の場合や、前に走らせた物の値を残さないように、場合ごとに消す） */
const FN_FIELDS = [
  [boom, 'last'],
  [hurtPlayer, 'mt'],
  [hurtPlayer, 'mc'],
  [monsterStrike, 'mt'],
  [updatePlayer, 'sealT'],
  [houndScent, 'msgT'],
  [advance, 'bounced'],
];
/** 値を1つの文字列にする（生き物は種類と位置、配列の型は指紋、関数は fn。見た目だけの欄（VISUAL_KEYS）は書かない） */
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
              : ArrayBuffer.isView(x)
                ? hashArr(x)
                : x,
  );
const restore = (obj, copy) => {
  for (const k of Object.keys(obj)) if (!(k in copy)) delete obj[k];
  Object.assign(obj, copy);
};
/** 偽の 2D の描き手（文字の絵の表を作る buildAtlas が描く。したことを log に書く） */
const fakeCanvas = (log) => {
  const ctx = new Proxy(
    {},
    {
      get: (o, k) => (k in o ? o[k] : (...a) => void log.push(['ctx', String(k), ...a.map(String)])),
      set: (o, k, v) => (log.push(['ctx=', String(k), String(v)]), (o[k] = v), true),
    },
  );
  return { width: 0, height: 0, getContext: () => ctx };
};

/** seeds：場合の数。page：fakeDom() の偽の画面 */
export async function loopCases(F, seeds, page) {
  const out = [];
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
    clock: { ...clock },
    hud: { ...hudInfo },
    stealth: { ...stealth },
    lantern: { ...lantern },
    random: Math.random,
    sound: setSoundRand(Math.random),
    msgs: [...logMessages],
    types: Object.keys(MONSTER_TYPES),
    res: Object.keys(ELEMENT_MULTIPLIERS),
  };
  const LOOK_FIELDS = ['look', 'form', 'trail', 'col', 'lcol'],
    keptTypes = Object.entries(MONSTER_TYPES).map(([k, t]) => [k, LOOK_FIELDS.map((f) => [f, Object.getOwnPropertyDescriptor(t, f)])]);
  addLooks();
  const alog = [],
    log = [],
    timers = fakeTimers(),
    raf = [],
    win = { AudioContext: fakeAudioClass(alog, 'running'), innerWidth: 960, innerHeight: 540, devicePixelRatio: 1 };
  let msgN = 0;
  logMessages.push = (...a) => (msgN++, Array.prototype.push.apply(logMessages, a));
  const doc = {
    ...page.document,
    hidden: false,
    getElementById: (id) => {
      const e = page.document.getElementById(id);
      if (e && !e.style) e.style = {};
      return e;
    },
    createElement: (k) => (k === 'canvas' ? fakeCanvas(log) : page.document.createElement(k)),
  };
  const restoreGlobals = swapGlobals({
    document: doc,
    window: win,
    localStorage: { setItem: () => undefined, getItem: () => null },
    performance: { now: () => clock.gameTimeSeconds * 1000 },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    requestAnimationFrame: (fn) => (raf.push(fn.name), raf.length),
  });
  try {
    Math.random = mulberry32(5);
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
    const cam = new THREE.PerspectiveCamera(74, 16 / 9, 0.05, 110);
    cam.rotation.order = 'YXZ';
    graphics.dynamicGlyphGeometry = new THREE.InstancedBufferGeometry();
    graphics.glyphPositionAttribute = new THREE.InstancedBufferAttribute(glyphPositions, 3);
    graphics.glyphColorAttribute = new THREE.InstancedBufferAttribute(glyphColors, 3);
    graphics.glyphParamsAttribute = new THREE.InstancedBufferAttribute(glyphParams, 4);
    const v2 = () => {
      const o = { x: 0, y: 0, set: (x, y) => Object.assign(o, { x, y }) };
      return o;
    };
    for (let s = 1; s <= seeds; s++) {
      const r = mulberry32(s * 16807 + 11),
        pick = (a) => a[Math.floor(r() * a.length)],
        chance = (p) => r() < p;
      let mrN = 0;
      const mrSrc = mulberry32(s * 7919 + 71);
      Math.random = () => (mrN++, mrSrc());
      setSoundRand(mulberry32(s * 104729 + 73));
      for (const [f, k] of FN_FIELDS) delete f[k];
      renderCounts.dynamicGlyphCount = 0;
      renderCounts.particleCount = 0;
      delete F.frame.stillDrawn;
      page.reset();
      timers.clear();
      alog.length = 0;
      log.length = 0;
      raf.length = 0;
      logMessages.length = 0;
      cam.position.set(0, 0, 0);
      cam.rotation.set(0, 0, 0);
      graphics.camera = cam;
      graphics.uniforms = {
        ...fakeUniforms(),
        uFogDen: { value: 0.05 },
        uDawn: { value: { x: -1, y: 1 } },
        uDay: { value: { x: 0, y: 0, z: 0, w: 0 } },
        uAtlas: { value: null },
        uSL: { value: null },
        uDLP: { value: null },
        uDLC: { value: null },
      };
      graphics.cellTexture = { needsUpdate: false };
      graphics.chunks = [];
      graphics.occlusionMesh = null;
      graphics.renderer = {
        setClearColor: () => undefined,
        setPixelRatio: (p) => log.push(['renderer.pr', p]),
        setSize: (w, h) => log.push(['renderer.size', w, h]),
        capabilities: { getMaxAnisotropy: () => 16 },
      };
      graphics.composer = {
        setPixelRatio: (p) => log.push(['composer.pr', p]),
        setSize: (w, h) => log.push(['composer.size', w, h]),
        render: (dt) => log.push(['render', dt]),
      };
      graphics.bloom = { enabled: true };
      // 粒子を描く形と属性（updateParticles が数を書く）
      graphics.pointGeometry = { setDrawRange: (a, b) => log.push(['ptRange', a, b]) };
      for (const k of ['pointPositionAttribute', 'pointColorAttribute', 'pointGlyphAttribute'])
        graphics[k] = new THREE.BufferAttribute(new Float32Array(3), 3);
      graphics.finalPass = {
        uniforms: Object.fromEntries(
          ['uTime', 'uFade', 'uHurt', 'uHurtDir', 'uExposure', 'uHeat', 'uSwim', 'uSlow', 'uGlow']
            .map((k) => [k, { value: 0 }])
            .concat([
              ['uRes', { value: v2() }],
              ['uTint', { value: { set: () => undefined } }],
            ]),
        ),
      };
      graphics.pixelRatio = pick([1, 1.5]);
      graphics.sizedAs = '';
      graphics.qualityRun = { q: { pr: 1, bloom: true }, prev: null, done: false };
      graphics.testCamera = null;
      win.innerWidth = 960;
      win.innerHeight = 540;
      doc.hidden = false;
      skipPhases.clear();
      tickNoise.n = 0;
      Object.assign(clock, {
        gameTimeSeconds: 5 + r() * 20,
        tickCount: 0,
        lastFrameSeconds: 0,
        visibilityElapsedSeconds: 0,
        minimapElapsedSeconds: 0,
        sampleSeconds: 0,
        sampledFrameCount: 0,
        warmupSeconds: 0,
      });
      Object.assign(hudInfo, { framesInSample: 0, fpsElapsedSeconds: 0, fps: 0 });
      Object.assign(ui, {
        started: true,
        gallery: null,
        godMode: false,
        locked: false,
        invOpen: false,
        menuOpen: false,
        altarOpen: false,
        lvlOpen: false,
        dbgOpen: false,
        helpOn: chance(0.5),
        uiMode: 1,
        perfOn: chance(0.5),
      });
      ui.lookEl = doc.getElementById('look');
      currentLocation.lastStratum = null;
      currentLocation.showroomGen = false;
      currentLocation.transition = null;
      currentLocation.fade = pick([1, 1, 0.3]);
      saved.progress = { lore: 0, spent: 0, unl: [], grave: null, trials: [] };
      saved.unlockAll = true;
      saved.seenCreatures = new Set();
      saved.seenRunes = new Set();
      saved.knownReactions = new Set();
      saved.legend = null;
      adventure.historySeed = -1;
      adventure.runSeed = 4321 + s;
      adventure.dead = false;
      adventure.won = false;
      gear.runeUid = 1;
      resetRunes();
      adventure.runStats = { kills: 0, startedAtSeconds: 0 };
      // 忍び足・手元の灯り・揺れと光りは、ページを開いた時の値から（前の場合の物を残さない）
      restore(stealth, keep.stealth);
      restore(lantern, keep.lantern);
      restore(vfx, keep.vfx);
      // 新しい探索と同じ初めの値（newRun。前の場合の物を残さない）
      adventure.maxHp = 40;
      adventure.progress = { n: 1, exp: 0, pending: 0, bless: {}, strata: new Set() };
      adventure.runTrials = [];
      explorationByPlace.clear();
      currentLocation.arrive = null;
      player.fall = false;
      currentLocation.depth = 1 + Math.floor(r() * 8);
      currentLocation.branch = null;
      currentLocation.realm = null;
      currentLocation.inter = null;
      newLevel();
      player.hp = chance(0.3) ? 5 : adventure.maxHp;
      const calls = [];
      const state = () =>
        text({
          // 指紋は従来の項目名と順序を維持する。計測時間とフレーム時間の合計は同じ値。
          clock: {
            time: clock.gameTimeSeconds,
            frame: clock.tickCount,
            last: clock.lastFrameSeconds,
            fovT: clock.visibilityElapsedSeconds,
            mapT: clock.minimapElapsedSeconds,
            perfT: clock.sampleSeconds,
            perfAcc: clock.sampleSeconds,
            perfN: clock.sampledFrameCount,
            warm: clock.warmupSeconds,
            TESTCLK: null,
            testBoot: clock.testBootStatus,
          },
          gfx: [
            graphics.pixelRatio,
            graphics.sizedAs,
            graphics.qualityRun,
            graphics.bloom.enabled,
            graphics.testCamera && graphics.testCamera.pos,
          ],
          cam: [cam.position.toArray(), cam.rotation.toArray(), cam.aspect, cam.projectionMatrix.elements],
          U: [graphics.uniforms.uTime.value, graphics.uniforms.uScale.value, graphics.uniforms.uAtlas.value && 'atlas'],
          fp: Object.entries(graphics.finalPass.uniforms).map(([k, u]) => [
            k,
            k === 'uRes' ? [u.value.x, u.value.y] : k === 'uTint' ? 0 : u.value,
          ]),
          here: [
            currentLocation.fade,
            currentLocation.transition,
            currentLocation.depth,
            currentLocation.level && currentLocation.level.stratum,
          ],
          mons: currentLocation.monsters.map((m) => [m.key, m.x, m.z, m.hp, m.sleep, m.yaw]),
          player: { ...player },
          P: particles.length,
          hud: {
            explored: hudInfo.explored,
            glyphCount: hudInfo.glyphCount,
            chunksDrawn: hudInfo.chunksDrawn,
            pfFrames: hudInfo.framesInSample,
            pfT: hudInfo.fpsElapsedSeconds,
            pfFps: hudInfo.fps,
            rallyShown: hudInfo.rallyShown,
          },
          vis: graphics.chunks.map((c) => (c.mesh.visible ? 1 : 0)).join(''),
          water: graphics.waterMesh ? graphics.waterMesh.position.toArray() : null,
          ui: [ui.helpOn],
          raf: raf.slice(),
          vfx: { ...vfx },
        });
      const call = (name, ...args) => {
        const m0 = mrN,
          g0 = msgN,
          t0 = timers.st.n;
        let ret, threw;
        try {
          ret = F[name](...args);
        } catch (e) {
          threw = String(e && e.message).slice(0, 40);
        }
        calls.push({
          name,
          args: text(args.map((a) => (typeof a === 'function' ? 'fn' : a))),
          ret: typeof ret === 'object' && ret ? (ret.isTexture ? 'texture' : text(ret)) : text(ret),
          threw,
          mr: mrN - m0,
          msgs: msgN - g0,
          timers: timers.st.n - t0,
          // 粒子を描く数（ptRange）は見た目なので、指紋に入れない
          log: text(log.splice(0).filter((e) => e[0] !== 'ptRange')),
          dom: fnv(text(page.log.splice(0))),
          state: state(),
        });
        return ret;
      };
      // 用意（newLevel など）の間に書いた物は数えない
      page.log.length = 0;
      log.length = 0;
      if (s === 1) call('buildAtlas');
      call('makeWater');
      call('applySize', 'init');
      call('applySize', 'init');
      for (let k = 0; k < 60; k++) {
        const what = r();
        if (what < 0.05) ui.menuOpen = !ui.menuOpen;
        else if (what < 0.08 && !currentLocation.transition)
          currentLocation.transition = pick([
            { phase: 'out', t: 0, go: 'down' },
            { phase: 'out', t: 0.7, regen: true },
            { phase: 'in', t: 1.2 },
          ]);
        else if (what < 0.11)
          graphics.testCamera = chance(0.3)
            ? null
            : { pos: [player.x + 1, 1.4, player.z + 1], at: [player.x, 1, player.z], level: chance(0.85) ? currentLocation.level : null };
        else if (what < 0.13) {
          skipPhases.clear();
          if (chance(0.7)) for (const n of ['hands', 'mob draw', 'fov', 'particles', 'trans']) if (chance(0.3)) skipPhases.add(n);
        } else if (what < 0.15) tickNoise.n = pick([0, 0, 2]);
        else if (what < 0.18) {
          win.innerWidth = pick([960, 750, 1280]);
          win.innerHeight = pick([540, 312, 720]);
          call('applySize', 'resize');
        } else if (what < 0.21)
          call(
            'setQuality',
            pick([
              { pr: 1, bloom: true },
              { pr: 0.8, bloom: false },
              { pr: graphics.pixelRatio, bloom: false },
            ]),
            pick(['auto', 'back']),
          );
        else if (what < 0.23) doc.hidden = !doc.hidden;
        else if (what < 0.25) player.hp = pick([3, adventure.maxHp]);
        else if (what < 0.28) call('frame', clock.lastFrameSeconds * 1000 + pick([16, 33, 70]));
        else if (what < 0.3) call('stepTick', 1 / 30, chance(0.5));
        else if (what < 0.32) call('withTestCam', () => [graphics.camera.position.x, graphics.camera.position.z]);
        else if (what < 0.34) call('cullChunks');
        else if (what < 0.36) call('flushDyn');
        else call('tick', pick([1 / 60, 1 / 30, 1 / 30, 0.08, 0.3, 0]), chance(0.7));
      }
      // 画質を下げる所まで：探索中に遅いフレームを続ける（ページを出し、止めをやめ、階を移る途中もやめる）
      ui.menuOpen = false;
      doc.hidden = false;
      currentLocation.transition = null;
      for (let k = 0; k < 420; k++) call('tick', pick([0.03, 0.03, 0.05]), false);
      // 数えるのが途切れた時（下げた1段を戻す）
      currentLocation.transition = { phase: 'in', t: 1.25 };
      call('tick', 0.03, false);
      out.push(JSON.stringify({ s, calls }));
    }
  } finally {
    restoreGlobals();
    Math.random = keep.random;
    setSoundRand(keep.sound);
    delete logMessages.push;
    logMessages.length = 0;
    logMessages.push(...keep.msgs);
    skipPhases.clear();
    tickNoise.n = 0;
    for (const k of Object.keys(MONSTER_TYPES)) if (!keep.types.includes(k)) delete MONSTER_TYPES[k];
    for (const k of Object.keys(ELEMENT_MULTIPLIERS)) if (!keep.res.includes(k)) delete ELEMENT_MULTIPLIERS[k];
    for (const [k, fs] of keptTypes)
      for (const [f, d] of fs) {
        const t = MONSTER_TYPES[k];
        if (!t) continue;
        if (d) Object.defineProperty(t, f, d);
        else delete t[f];
      }
    restore(currentLocation, keep.currentLocation);
    restore(adventure, keep.adventure);
    restore(player, keep.player);
    restore(ui, keep.ui);
    restore(vfx, keep.vfx);
    restore(fight, keep.fight);
    restore(soundState, keep.soundState);
    restore(renderCounts, keep.renderCounts);
    restore(gear, keep.gear);
    restore(graphics, keep.graphics);
    restore(saved, keep.saved);
    restore(clock, keep.clock);
    restore(hudInfo, keep.hud);
    restore(stealth, keep.stealth);
    restore(lantern, keep.lantern);
  }
  return out.join('\n');
}
