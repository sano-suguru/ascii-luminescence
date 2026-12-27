import { snapshotRunStats } from './case-out.mjs';
import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { makeHistory } from '../../src/lib/history.ts';
import { makeBeastType } from '../../src/lib/bodies/lords.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { MAX_PARTICLES } from '../../src/lib/shaders.ts';
import { soundState, adventure, renderCounts, clock, currentLocation, logMessages, player, vfx } from '../../src/lib/state.ts';
import { FINAL_DEPTH } from '../../src/lib/world.ts';
import { morphPairs } from '../../src/lib/bodies/lastking.ts';
import { adder } from '../../src/lib/bodies/kit.ts';
import { setSoundRand } from '../../src/lib/random.ts';
import { fakeAudio } from './fake-audio.mjs';
import { plain, sealed, swapGlobals } from './ui-cases.mjs';

const text = (v) =>
  JSON.stringify(v, (_k, x) =>
    x === undefined ? 'undefined' : typeof x === 'number' && !Number.isFinite(x) ? String(x) : x instanceof Set ? { set: [...x] } : x,
  );
const fnv = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
};
/** Math.random と音の乱数（別の並び）をシードの乱数に入れ替えて f を呼ぶ */
function seeded(seed, f) {
  const keep = Math.random,
    keepSound = setSoundRand(mulberry32(seed + 0x5bd1e995));
  Math.random = mulberry32(seed);
  try {
    return f();
  } finally {
    Math.random = keep;
    setSoundRand(keepSound);
  }
}

// 作り直していない主の形（古い形と、見た目の特徴）と、主の見た目
const BOSS_FORMS = ['lichking', 'spiderqueen', 'nagaqueen', 'olddragon', 'shadowking', 'shadowbeast', 'deepkraken'];
const OLD_FORMS = [
  'snake',
  'troll',
  'golem',
  'bog',
  'kraken',
  'dragon',
  'naga',
  'spider',
  'robot',
  'cleaner',
  'repairer',
  'watcher',
  'fish',
  'shroom',
  'crab',
  'humanoid',
  'quad',
  'bat',
  'bloat',
  'orb',
  'wraith',
  'eel',
  'jelly',
  'nope',
];
const EXTRA_LOOKS = ['lichking', 'lich', 'wraith', 'shadowking', 'spiderqueen', 'nagaqueen', 'olddragon'];

/**
 * 形を作る種類の一覧：表 MONSTER_TYPES の全部（見た目を書き足した後）と、その主（boss）、作り直していない主の形と古い形（見た目ありとなし）、
 * 年代記の忘れられた獣（hist 個のシード）と図鑑の見本（samples）、プレイヤーの姿、壁の像（ch と form だけ）、王の影（look が null）
 */
export function formTypes(samples, hist) {
  const out = [];
  for (const [k, ty] of Object.entries(MONSTER_TYPES)) {
    out.push([k, ty]);
    out.push([k + ':boss', { ...ty, boss: true }]);
  }
  const base = MONSTER_TYPES['L'];
  for (const form of [...BOSS_FORMS, ...OLD_FORMS])
    for (const look of [undefined, null, ...EXTRA_LOOKS, 'kobold']) out.push([`${form}/${look}`, { ...base, form, look, boss: true }]);
  for (let s = 1; s <= hist; s++) out.push([`beast${s}`, makeBeastType(makeHistory(s * 7919), s * 104729)]);
  samples.forEach((b, i) => out.push([`sample${i}`, { ch: 'X', form: 'beast', ...b }]));
  out.push(['statue', { ch: '&', form: 'humanoid' }]);
  out.push(['final', { ...base, ch: '&', look: null, form: 'shadowking', sk: 'final', scale: 3, col: [0.62, 0.48, 1.0], boss: true }]);
  out.push(['sw', { ...MONSTER_TYPES['s'], sk: 'sw', name: '蛇顎' }]);
  out.push(['watch', { ...MONSTER_TYPES['s'], name: '蛇顎の見張り' }]);
  return out;
}
/** 形：種類ごとに、見た目の乱数のシードを変えて reps 回作り、点の並びの指紋（1回目だけ。種類ごとに違うかを見るのに使う。点が多く、文字にするのに時間がかかるため）と点の数を1行にする */
export function formCases(F, types, reps) {
  return types
    .map(([name, ty], n) => {
      const got = [];
      for (let r = 0; r < reps; r++) {
        const pts = seeded(n * 1000 + r + 1, () => F.buildForm(ty));
        got.push(`${r ? '-' : fnv(text(pts))}:${pts.length}:${pts.noExtra ? 1 : 0}`);
      }
      return `${name} ${got.join(' ')}`;
    })
    .join('\n');
}

/**
 * 見た目の特徴を直接足す：古い人型（見た目なし）の形に lookHumanoid と shapeHumanoid を、見た目ごとに呼ぶ
 * （人型の7つの見た目は、buildForm からは gnomeForm・koboldForm・goblinForm・ogreForm・conjurerForm・snapjawForm へ行くので、ここで直接確かめる）
 */
export function lookCases(F) {
  const LOOKS = ['kobold', 'goblin', 'snapjaw', 'monkey', 'conjurer', 'ogre', 'gnome', 'nope', undefined, null];
  return LOOKS.map((look, n) => {
    const hum = seeded(n + 1, () => F.buildForm0({ ch: 'k', form: 'humanoid' }));
    seeded(n + 201, () => {
      F.lookHumanoid(look, hum, adder(hum), 'k');
      F.shapeHumanoid(hum, look);
    });
    return `${look} ${fnv(text(hum))}:${hum.length}`;
  }).join('\n');
}

/** 偽の画面（伝言の欄）と、待たせた物を覚える setTimeout */
function fakeWorld() {
  const log = { innerHTML: '' },
    timers = [];
  return {
    log,
    timers,
    globals: {
      document: { getElementById: (id) => (id === 'log' ? log : null) },
      setTimeout: (f, ms) => (timers.push([f, ms]), timers.length),
    },
  };
}

/**
 * まわりの飾り・王の影の変身・姿を変える途中：場合ごとに、種類と生き物（位置・向き・歩き・体力・覚えた物の有無）・プレイヤーとの距離・時刻・
 * 最深部の状態・鳴らせる偽の Web Audio をシードの乱数で作り、関数を1つ選んで、何フレームか続けて呼ぶ（変身は1回）。置いた文字と出した粒子の配列・音の記録・生き物と状態の変わり方を記録する
 */
export function auraCases(F, seeds) {
  const keep = {
    renderCounts: { ...renderCounts },
    time: clock.gameTimeSeconds,
    px: player.x,
    pz: player.z,
    snd: { ctx: soundState.ctx, on: soundState.on, input: soundState.input },
    currentLocation: {
      depth: currentLocation.depth,
      branch: currentLocation.branch,
      realm: currentLocation.realm,
      inter: currentLocation.inter,
      finalEncounter: currentLocation.finalEncounter,
    },
    hist: adventure.history,
    vfx: { ...vfx },
    final2: MONSTER_TYPES['final2'],
    msgs: logMessages.slice(),
  };
  const W = fakeWorld(),
    restoreGlobals = swapGlobals(W.globals),
    out = [];
  const NAMES = [
    'lichAura',
    'spiderAura',
    'nagaAura',
    'dragonAura',
    'shadowAura',
    'krakenAura',
    'houndAura',
    'salamanderAura',
    'bogAura',
    'drawMorph',
    'transformShadow',
  ];
  try {
    for (let s = 1; s <= seeds; s++) {
      const r = mulberry32(s * 2654435761 + 31),
        pick = (a) => a[Math.floor(r() * a.length)];
      seeded(s, () => {
        const name = NAMES[(s - 1) % NAMES.length],
          // 王の影の飾り・変身と、姿を変える途中は、ほとんど王の影で
          shadow = ['shadowAura', 'transformShadow', 'drawMorph'].includes(name) && r() < 0.8,
          kind = name === 'houndAura' ? pick(['Zf', 'Zi', 'Zl']) : pick(['L', 'D', 'S', 'N', 'K', 'B', 'l']),
          base = shadow ? { ...MONSTER_TYPES['L'], ch: '&', look: null, form: 'shadowking', sk: 'final', boss: true } : MONSTER_TYPES[kind],
          ty = { ...base, scale: pick([1, 2.4, 3.6, 0]) };
        if (name === 'houndAura' && r() < 0.15) ty.hound = 'nope';
        const form = seeded(s + 7, () => F.buildForm({ ...base }));
        const m = {
          key: kind,
          ty,
          x: 10 + r() * 20,
          z: 10 + r() * 20,
          y: r() < 0.5 ? 0 : r() * 2,
          yaw: r() * 6.28,
          moving: pick([0, 0.2, 0.25, 0.35, 0.5, 1, undefined]),
          form,
        };
        if (r() < 0.7) {
          m.maxHp = 200;
          m.hp = pick([200, 190, 100, 10, 0]);
        }
        if (r() < 0.2) m.phase2 = true;
        if (r() < 0.3) m.droneT = r() * 10;
        if (r() < 0.3) m.hissT = r() * 10;
        if (r() < 0.3) m.ghosts = [{ x: m.x, y: 0, z: m.z, yaw: 1, t: r() * 10 }];
        if (r() < 0.3) m.ghostT = r() * 10;
        if (name === 'drawMorph') m.morph = { from: form.slice(0, Math.max(1, Math.floor(r() * form.length))), t0: r() * 10, dur: 2.5 };
        // 王の影の変身：羽と首の組を持つ（2回に1回は、組の無いふつうの変わり方のまま）
        if (name === 'drawMorph' && shadow && r() < 0.5) {
          m.form = seeded(s + 7, () => F.buildForm({ ...base, form: 'shadowbeast' }));
          m.morph = { ...m.morph, from: form, pairs: morphPairs(form, m.form) };
        }
        clock.gameTimeSeconds = r() * 12;
        const dist = pick([0, 5, 11, 12.5, 13.5, 14.5, 20, 23.5, 24.5, 25.5, 26.5, 29.5, 30.5, 35.5, 36.5, 39.5, 40.5, 45]);
        player.x = m.x + dist;
        player.z = m.z;
        const audio = [];
        if (r() < 0.5) {
          const ctx = fakeAudio(audio, 'running');
          Object.assign(soundState, { ctx, on: true, input: ctx.createGain() });
        } else Object.assign(soundState, { ctx: null, on: false, input: null });
        currentLocation.depth = r() < 0.5 ? FINAL_DEPTH : 5;
        Object.assign(currentLocation, { branch: null, realm: null, inter: r() < 0.1 ? { key: 'town' } : null });
        currentLocation.finalEncounter =
          r() < 0.6
            ? {
                c0: 0,
                ...[0, 1, 2].reduce((o) => (r(), o), {}), // 乱数を引く数を前と同じに保つ
                boss: null,
                bossT: -1,
                summonT: 12,
                said: false,
              }
            : r() < 0.5
              ? { c0: 0 }
              : null;
        adventure.history = {
          rulers: [
            { title: '第一の王', name: 'アル' },
            { title: '第二の王', name: 'ベル' },
          ],
        };
        Object.assign(vfx, { shake: r() * 0.5, flash: r() * 0.5 });
        delete MONSTER_TYPES['final2'];
        logMessages.length = 0;
        W.timers.length = 0;
        renderCounts.dynamicGlyphCount = 0;
        renderCounts.particleCount = r() < 0.1 ? MAX_PARTICLES - 3 : Math.floor(r() * 10);
        const pN0 = renderCounts.particleCount,
          frames = name === 'transformShadow' ? 1 : 1 + Math.floor(r() * (name === 'houndAura' ? 24 : 6));
        let t = r() * 20,
          ret;
        // 続けて何フレームか呼ぶ（覚えた物を使い回す所と、確率で出る粒子を通す）
        for (let k = 0; k < frames; k++) {
          // 描画は、姿を変える途中の時だけ drawMorph を呼ぶ
          if (name === 'drawMorph' && !m.morph) break;
          ret = F[name](m, t);
          t += 1 / 30;
          clock.gameTimeSeconds += 1 / 30;
        }
        const waited = W.timers.map(([f, ms]) => (f(), ms));
        const { form: f2, ty: ty2, morph, ...rest } = m;
        out.push(
          text({
            s,
            name,
            kind,
            frames,
            ret,
            dn: renderCounts.dynamicGlyphCount,
            pN: [pN0, renderCounts.particleCount],
            audio: fnv(text(audio)) + ':' + audio.length,
            m: rest,
            // 点の並びは比べないので、指紋にしない（形は点が多く、文字にするだけでこのテストの時間の半分を越える）
            form: f2 === form ? 'same' : f2.length,
            ty: ty2 === ty ? 'same' : text(ty2),
            morph: morph && { from: morph.from.length, t0: morph.t0, dur: morph.dur, paired: !!morph.pairs },
            final2: MONSTER_TYPES['final2'] ? text(MONSTER_TYPES['final2']) : null,
            msgs: logMessages.map((x) => x.html ?? x),
            waited,
            vfx: [vfx.shake, vfx.flash],
          }),
        );
      });
    }
  } finally {
    Object.assign(renderCounts, keep.renderCounts);
    clock.gameTimeSeconds = keep.time;
    player.x = keep.px;
    player.z = keep.pz;
    Object.assign(soundState, keep.snd);
    Object.assign(currentLocation, keep.currentLocation);
    adventure.history = keep.hist;
    Object.assign(vfx, keep.vfx);
    if (keep.final2) MONSTER_TYPES['final2'] = keep.final2;
    else delete MONSTER_TYPES['final2'];
    logMessages.splice(0, logMessages.length, ...keep.msgs);
    restoreGlobals();
  }
  return out.join('\n');
}

/**
 * 忘れられた獣の記録：保存の中身（無い・空・同じ獣がいる・違う獣・配列でない・壊れた JSON・null が混じる・61より多い）と、
 * 今の探索の記録（beastsNew の有無）と、保存が使えるかを変えて、recordBeast と loadBeasts を呼ぶ
 */
export function beastRecordCases(F) {
  const keep = { seed: adventure.runSeed, stats: adventure.runStats },
    out = [];
  const beast = {
    name: '千の眼を持つ大蛇',
    col: [0.5, 0.6, 0.7],
    spec: { plan: 'serpent', kind: '大蛇' },
    lore: '言い伝え',
    scale: 3.6,
    fl: 0,
    flier: false,
    extra: 1,
  };
  const many = JSON.stringify(Array.from({ length: 65 }, (_, i) => ({ seed: i, name: `獣${i}` })));
  const STORE = [
    null,
    '[]',
    JSON.stringify([{ seed: 77, name: beast.name }]),
    JSON.stringify([{ seed: 76, name: beast.name }, 'x', 3]),
    '{"seed":77}',
    '"text"',
    '{broken',
    JSON.stringify([null]),
    JSON.stringify([{ seed: 1, name: 'a' }, null]),
    many,
  ];
  try {
    for (const stored of STORE)
      for (const stats of [null, { kills: 0, startedAtSeconds: 0 }, { kills: 0, startedAtSeconds: 0, beastsNew: 2 }])
        for (const ok of [true, false]) {
          const box = new Map(stored === null ? [] : [['al_beasts', sealed(stored)]]),
            writes = [];
          const restore = swapGlobals({
            localStorage: {
              getItem: (k) => {
                if (!ok) throw new Error('保存が使えない');
                return box.has(k) ? box.get(k) : null;
              },
              setItem: (k, v) => {
                if (!ok) throw new Error('保存が使えない');
                writes.push([k, plain(v)]);
                box.set(k, v);
              },
            },
          });
          try {
            adventure.runSeed = 77;
            adventure.runStats = stats && { ...stats };
            const before = F.loadBeasts();
            const ret = F.recordBeast(beast);
            out.push(
              text({
                stored,
                stats: snapshotRunStats(stats),
                ok,
                before,
                ret,
                writes,
                after: F.loadBeasts(),
                runStats: snapshotRunStats(adventure.runStats),
              }),
            );
          } finally {
            restore();
          }
        }
  } finally {
    adventure.runSeed = keep.seed;
    adventure.runStats = keep.stats;
  }
  return out.join('\n');
}
