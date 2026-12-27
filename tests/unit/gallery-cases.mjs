import { sndInit } from '../../src/lib/audio.ts';
import { addLooks } from '../../src/lib/bodies/build.ts';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { addDummyKinds } from '../../src/lib/gallery.ts';
import { particles, glyphColors, glyphParams, glyphPositions } from '../../src/lib/particles.ts';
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
  logMessages,
  player,
  saved,
  ui,
  vfx,
} from '../../src/lib/state.ts';
import { THREE } from '../../src/lib/three.ts';
import { MAP_HEIGHT, MAP_WIDTH, CELL_COUNT } from '../../src/lib/world.ts';
import { fakeAudioClass } from './fake-audio.mjs';
import { fakeCamera, fakeTimers, fakeUniforms, hashArr } from './fight-cases.mjs';
import { plain, sealed, swapGlobals } from './ui-cases.mjs';
import { snapshotRunStats, VISUAL_KEYS, asPhase } from './case-out.mjs';

export const NAMES = [
  'seenKey',
  'trackSeen',
  'galleryList',
  'galleryRoom',
  'showroom',
  'openBestiary',
  'showBeast',
  'galleryView',
  'galleryWheel',
  'galleryDrag',
  'galleryZoom',
  'galleryHold',
  'galleryReset',
  'updateGallery',
  'galleryDesc',
  'galleryLine',
  'renderGallery',
  'spawnDummy',
  'openRange',
  'drawGallery',
];

/** 値を1つの文字列にする（生き物は並びの番号、種類は名前、見た目だけの欄（VISUAL_KEYS）は書かない、配列の型は指紋、関数は fn） */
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
                : k === 'ty' && x && typeof x === 'object'
                  ? (x.name ?? 'ty')
                  : (k === 'm' || k === 'leader') && x && typeof x === 'object' && 'ty' in x
                    ? `#${currentLocation.monsters.indexOf(x)}`
                    : x,
  );
const restore = (obj, copy) => {
  for (const k of Object.keys(obj)) if (!(k in copy)) delete obj[k];
  Object.assign(obj, copy);
};
/** 忘れられた獣の記録（図鑑に並ぶ） */
const BEASTS = [
  {
    seed: 11,
    name: '六本脚の獣',
    col: [0.8, 0.5, 0.3],
    spec: { plan: 'quad', legs: 6 },
    lore: '岩を砕いて進む',
    scale: 1.2,
    fl: 0,
    flier: false,
  },
  {
    seed: 12,
    name: '歌う蛾',
    col: [0.6, 0.7, 1.0],
    spec: { plan: 'moth' },
    lore: '羽の音が歌に聞こえる',
    scale: 0.9,
    fl: 1.2,
    flier: true,
  },
];

/** seeds：場合の数。page：fakeDom() の偽の画面 */
export async function galleryCases(F, seeds, page) {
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
    time: clock.gameTimeSeconds,
    random: Math.random,
    sound: setSoundRand(Math.random),
    msgs: [...logMessages],
    types: Object.keys(MONSTER_TYPES),
    res: Object.keys(ELEMENT_MULTIPLIERS),
  };
  const LOOK_FIELDS = ['look', 'form', 'trail', 'col', 'lcol'],
    keptTypes = Object.entries(MONSTER_TYPES).map(([k, t]) => [k, LOOK_FIELDS.map((f) => [f, Object.getOwnPropertyDescriptor(t, f)])]);
  addLooks();
  // 試しの間の的の種類（ゲームでは boot が足す）
  addDummyKinds();
  const alog = [],
    stored = [],
    timers = fakeTimers(),
    focus = [];
  let beasts = '[]',
    msgN = 0;
  logMessages.push = (...a) => (msgN++, Array.prototype.push.apply(logMessages, a));
  // 画面の部品には style も持たせる（マウスを捕まえられない時に、updateResume が書く）
  const doc = {
    ...page.document,
    getElementById: (id) => {
      const e = page.document.getElementById(id);
      if (e && !e.style) e.style = {};
      return e;
    },
  };
  const restoreGlobals = swapGlobals({
    document: doc,
    window: { AudioContext: fakeAudioClass(alog, 'running') },
    localStorage: { setItem: (k, v) => stored.push([k, plain(v)]), getItem: (k) => (k === 'al_beasts' ? sealed(beasts) : null) },
    performance: { now: () => clock.gameTimeSeconds * 1000 },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  });
  try {
    Math.random = mulberry32(3);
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
    graphics.renderer = { setClearColor: () => undefined };
    graphics.canvas = { focus: () => focus.push('focus') };
    for (let s = 1; s <= seeds; s++) {
      const r = mulberry32(s * 16807 + 7),
        pick = (a) => a[Math.floor(r() * a.length)],
        chance = (p) => r() < p;
      let mrN = 0;
      const mrSrc = mulberry32(s * 7919 + 61);
      Math.random = () => (mrN++, mrSrc());
      const sndSrc = mulberry32(s * 104729 + 67);
      setSoundRand(sndSrc);
      page.reset();
      timers.clear();
      stored.length = 0;
      alog.length = 0;
      focus.length = 0;
      logMessages.length = 0;
      graphics.camera = fakeCamera();
      graphics.uniforms = { ...fakeUniforms(), uFogDen: { value: 0.05 } };
      graphics.cellTexture = { needsUpdate: false };
      graphics.chunks = [];
      graphics.occlusionMesh = null;
      renderCounts.dynamicGlyphCount = 0;
      renderCounts.particleCount = 0;
      ui.introEl = doc.getElementById('intro');
      Object.assign(ui, {
        started: false,
        gallery: null,
        godMode: false,
        locked: false,
        invOpen: false,
        secondsUntilSeenCheck: chance(0.5) ? 0 : 0.3,
        touch: chance(0.3),
      });
      currentLocation.lastStratum = null;
      currentLocation.showroomGen = false;
      saved.progress = { lore: 0, spent: 0, unl: [], grave: null, trials: [] };
      saved.unlockAll = chance(0.4);
      saved.seenCreatures = new Set(Object.keys(MONSTER_TYPES).filter(() => chance(0.4)));
      if (chance(0.5)) saved.seenCreatures.add('lord:lair');
      if (chance(0.5)) saved.seenCreatures.add('final');
      if (chance(0.3)) saved.seenCreatures.add('');
      saved.seenRunes = new Set(chance(0.5) ? ['blade', 'bolt', 'orb', 'fire'] : []);
      saved.knownReactions = new Set();
      saved.legend = null;
      beasts = pick(['[]', JSON.stringify(BEASTS), JSON.stringify(BEASTS.slice(1)), '{']);
      for (const b of BEASTS) if (chance(0.5)) saved.seenCreatures.add('beast:' + b.seed + ':' + b.name);
      adventure.historySeed = -1;
      adventure.runSeed = 1234 + s;
      adventure.runState = { startChosen: false, altar1: false, taken: new Set(), lordsDone: new Set() };
      adventure.runStats = { kills: 0, startedAtSeconds: 0 };
      gear.runeUid = 1;
      player.hp = 20;
      adventure.won = false;
      adventure.dead = false;
      clock.gameTimeSeconds = 10 + r() * 50;
      const calls = [];
      const state = () =>
        text({
          gallery: ui.gallery,
          player: { ...player },
          cam: [graphics.camera.position, graphics.camera.rotation],
          U: [graphics.uniforms.uCut.value, graphics.uniforms.uCamP.value, graphics.uniforms.uCutP.value],
          zap: vfx.zapFlash,
          mons: currentLocation.monsters.map((m) => [
            m.key,
            m.x,
            m.y,
            m.z,
            m.yaw,
            m.sleep,
            m.moving,
            m.walk,
            m.dead,
            m.dsum,
            m.dT,
            m.blades,
          ]),
          gal: MONSTER_TYPES['__gal'] && MONSTER_TYPES['__gal'].name,
          seen: saved.seenCreatures,
          seenT: ui.secondsUntilSeenCheck,
          place: [currentLocation.depth, currentLocation.inter, adventure.runSeed, adventure.runState],
          fix: currentLocation.fixtures.length,
          lights: currentLocation.level && currentLocation.level.lights.map((L) => L.int),
          bag: gear.bag.map((ru) => [ru.type, ru.traits, ru.strong]),
          hands: gear.hands,
          dn: renderCounts.dynamicGlyphCount,
          dyn: [
            hashArr(glyphPositions, 0, renderCounts.dynamicGlyphCount * 3),
            hashArr(glyphColors, 0, renderCounts.dynamicGlyphCount * 3),
            hashArr(glyphParams, 0, renderCounts.dynamicGlyphCount * 4),
          ],
          pN: renderCounts.particleCount,
          P: particles.length,
          started: [ui.started, adventure.dead, player.hp, snapshotRunStats(adventure.runStats)],
          focus,
        });
      const call = (name, ...args) => {
        const m0 = mrN,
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
          args: text(args),
          ret: text(ret),
          threw,
          mr: mrN - m0,
          msgs: msgN - g0,
          timers: timers.st.n - t0,
          dom: text(page.log.splice(0)),
          stored: text(stored.splice(0)),
          // 文字を描いたか（描いた数 dn は見た目だけの欄なので state に書かない。場合が中身を通っているかを数えるため）
          drew: renderCounts.dynamicGlyphCount > 0,
          state: state(),
        });
        return ret;
      };
      // 図鑑
      call('galleryList');
      call('openBestiary');
      const g = ui.gallery;
      for (let k = 0; k < 40 && g; k++) {
        const what = r();
        if (what < 0.08) call('showBeast', Math.floor(r() * 80) - 10);
        else if (what < 0.13) call('galleryWheel', pick([0, 100, -100, 300, -40, 7]));
        else if (what < 0.18) call('galleryDrag', r() * 60 - 30, pick([0, 0, r() * 40 - 20]));
        else if (what < 0.21) call('galleryZoom', pick([0, -1, 0.8, 1.25, 3, NaN]));
        else if (what < 0.24) call('galleryHold', chance(0.5));
        else if (what < 0.26) call('galleryReset');
        else if (what < 0.28) call('galleryView');
        else if (what < 0.32) {
          // __test.galleryShow のように向きと姿を止める（止めをやめる時も）
          g.fix = chance(0.25)
            ? null
            : {
                yaw: r() * 6 - 3,
                pose: pick(['stand', 'walk', 'sleep']),
                zoom: pick([0.5, 1, 1.6, 3]),
                pitch: pick([null, 0, 0.5, 1.3, -0.3]),
                center: chance(0.5),
              };
        } else if (what < 0.36) call('drawGallery', clock.gameTimeSeconds);
        else if (what < 0.38) call('galleryLine');
        else if (what < 0.4) call('renderGallery');
        else if (what < 0.41) call('galleryDesc', g);
        else if (what < 0.43 && g.m) g.m.sleep = !g.m.sleep;
        else {
          clock.gameTimeSeconds += 1 / 30;
          call('updateGallery', pick([1 / 30, 1 / 30, 0.2, 2, 0]));
        }
      }
      call('drawGallery', clock.gameTimeSeconds);
      // 探索の中で見た物を記録する（図鑑を閉じて、生き物を近く・遠くに置く）
      ui.gallery = null;
      ui.started = chance(0.85);
      for (const m of currentLocation.monsters) {
        m.visible = chance(0.8);
        m.hidden = chance(0.1);
        m.x = player.x + (r() - 0.5) * 60;
        m.z = player.z + (r() - 0.5) * 60;
      }
      for (const m of currentLocation.monsters) call('seenKey', m);
      for (let k = 0; k < 4; k++) call('trackSeen', pick([0.1, 0.3, 0.6]));
      // 試しの間
      gear.hands = null;
      gear.bag = [];
      call('openRange');
      asPhase(calls.length, () => timers.flush());
      for (let k = 0; k < 30 && ui.gallery; k++) {
        const ds = ui.gallery.dummies,
          d = pick(ds),
          what = r();
        if (what < 0.15 && d.m) {
          d.m.dead = true;
        } else if (what < 0.3 && d.m) {
          d.m.dsum = (d.m.dsum || 0) + Math.floor(r() * 40);
          d.m.dT = pick([0, 0.5, 2]);
        } else if (what < 0.35) call('spawnDummy', d);
        else if (what < 0.4) call('drawGallery', clock.gameTimeSeconds);
        else {
          clock.gameTimeSeconds += 1 / 30;
          call('updateGallery', pick([1 / 30, 0.5, 1.6]));
        }
      }
      call('drawGallery', clock.gameTimeSeconds);
      call('galleryRoom', 1000 + s);
      call('showroom');
      out.push(JSON.stringify({ s, calls }));
    }
  } finally {
    restoreGlobals();
    Math.random = keep.random;
    setSoundRand(keep.sound);
    delete logMessages.push;
    logMessages.length = 0;
    logMessages.push(...keep.msgs);
    clock.gameTimeSeconds = keep.time;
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
  }
  return out.join('\n');
}
