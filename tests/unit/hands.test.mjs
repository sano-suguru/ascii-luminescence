import { describe, expect, it } from 'vitest';
import { must } from '../../src/lib/array.ts';
import { particles, glyphPositions } from '../../src/lib/particles.ts';
import { withVisualRand } from '../../src/lib/random.ts';
import {
  adventure,
  renderCounts,
  clock,
  fight,
  gear,
  graphics,
  currentLocation,
  player,
  ui,
  weaponKickTime,
  bowReleaseDraw,
  swingStartTime,
  wandPose,
} from '../../src/lib/state.ts';
import { CELL_COUNT, TILE_FLOOR } from '../../src/lib/world.ts';
import { drawViewWeapons } from '../../src/lib/held.ts';
import * as H from '../../src/lib/hands.ts';
import * as W from '../../src/lib/held.ts';
import { castPoint, gauntPoint, wandPoint, xbowPoint } from '../../src/lib/aim.ts';
import * as CF from '../../src/lib/chantfx.ts';
import { castNow } from '../../src/lib/combat.ts';
import { handsCases } from './hands-cases.mjs';

describe('たくさんの場合', () => {
  it('手元の武器の表と描く処理（400の場合）が止まらず、中身を通る', { timeout: 60000 }, async () => {
    const body = await handsCases({ ...H, ...W }, 400);
    // 場合が中身を通っているか：描かずに戻る・描く・性質の火花が出る
    expect(body).toMatch(/ dn=0 pN=0 /);
    expect(body).toMatch(/ dn=[1-9]\d* pN=0 /);
    expect(body).toMatch(/ dn=[1-9]\d* pN=[1-9]/);
  });
});

// 火花が出る所と、描いた文字の一番近い物との距離（世界の中の長さ。目から 0.5 から 1 ほどの所に描く。文字の間は 0.03 ほど）。
// 武器の種類ごとに、右手・左手（左右を入れ替えた絵）・両手持ち、剣は振っている途中も測る。
// opt.cast：その手（'L'・'R'）で溜めきった姿で描く。opt.kickAgo：右手で、その秒だけ前に放った（放った時の溜まり具合 opt.lift。既定 1。opt.kickL なら、両手持ちの左手で放った）姿で描く。
// opt.beamAgo：手 opt.beamH（既定 'R'）が、その秒だけ前に光線を撃ち始めた（撃ち続けている）姿で描く。
// opt.wandK：描く前の、右手の小杖・籠手の描いた溜まり具合（放たずに溜めが切れて戻る途中。書いた時刻は 0.1 秒前）。opt.at：描いた後、描いた文字の位置の一覧を渡して呼ぶ（そのほかの状態も描いた時のまま）
const sparkGap = (L, R, opt = {}) => {
  const keep = {
    D: currentLocation.level,
    hands: gear.hands,
    castSt: gear.castSt,
    player: { ...player },
    ui: { started: ui.started, gallery: ui.gallery },
    dead: adventure.dead,
    cam: graphics.camera,
    time: clock.gameTimeSeconds,
    kick: { ...weaponKickTime },
    lift: { ...bowReleaseDraw },
    wandK: { L: { ...wandPose.L }, R: { ...wandPose.R } },
    vmSwing: { ...swingStartTime },
    renderCounts: { ...renderCounts },
    beamRun: fight.beamRun,
  };
  try {
    currentLocation.level = { tile: new Uint8Array(CELL_COUNT).fill(TILE_FLOOR), doorAt: new Int16Array(CELL_COUNT).fill(-1), doors: [] };
    Object.assign(player, { x: 50, z: 50, yaw: 0, pitch: 0, eye: 1.6, vx: 0, vz: 0 });
    graphics.camera = { position: { x: 50, y: 1.6, z: 50, set: () => undefined }, rotation: { set: () => undefined }, aspect: 16 / 9 };
    Object.assign(ui, { started: true, gallery: null });
    adventure.dead = false;
    clock.gameTimeSeconds = 10;
    weaponKickTime.L = weaponKickTime.R = -9;
    if (opt.kickAgo !== undefined) {
      weaponKickTime.R = clock.gameTimeSeconds - opt.kickAgo;
      // 両手持ちの武器を左手で撃った時は、castNow が L と R の両方に入れる
      if (opt.kickL) weaponKickTime.L = weaponKickTime.R;
      bowReleaseDraw.R = opt.lift ?? 1;
    }
    wandPose.L = { k: 0, t: -9 };
    wandPose.R = opt.wandK === undefined ? { k: 0, t: -9 } : { k: opt.wandK, t: clock.gameTimeSeconds - 0.1 };
    fight.beamRun =
      opt.beamAgo === undefined
        ? null
        : { h: opt.beamH ?? 'R', at: clock.gameTimeSeconds - opt.beamAgo, t: 1.5 - opt.beamAgo, tick: 0.1, auto: false, dir: null };
    swingStartTime.L = swingStartTime.R = -9;
    if (opt.swingAgo !== undefined) swingStartTime.R = clock.gameTimeSeconds - opt.swingAgo;
    const hand = (w) => ({ atk: w, slots: [null, null], slotN: 2, turn: 0, elem: { uid: 0, type: 'fire' }, trig: null });
    gear.hands = { L: hand(L), R: hand(R), B: { b0: null, b1: null } };
    gear.castSt = opt.cast ? { h: opt.cast, t: 1, need: 1, full: true, hold: 0 } : null;
    renderCounts.dynamicGlyphCount = 0;
    renderCounts.particleCount = 0;
    // 見た目の乱数が 0 なら、火花は必ず出る（手ごとに1つ）
    withVisualRand(
      () => 0,
      () => drawViewWeapons(),
    );
    const glyphs = Array.from({ length: renderCounts.dynamicGlyphCount }, (_, i) => [
      glyphPositions[i * 3],
      glyphPositions[i * 3 + 1],
      glyphPositions[i * 3 + 2],
    ]);
    if (opt.at) opt.at(glyphs);
    return Array.from({ length: renderCounts.particleCount }, (_, k) =>
      Math.min(...glyphs.map((g) => Math.hypot(g[0] - particles.x[k], g[1] - particles.y[k], g[2] - particles.z[k]))),
    );
  } finally {
    Object.assign(currentLocation, { level: keep.D });
    Object.assign(gear, { hands: keep.hands, castSt: keep.castSt });
    for (const k of Object.keys(player)) if (!(k in keep.player)) delete player[k];
    Object.assign(player, keep.player);
    Object.assign(ui, keep.ui);
    adventure.dead = keep.dead;
    graphics.camera = keep.cam;
    clock.gameTimeSeconds = keep.time;
    Object.assign(weaponKickTime, keep.kick);
    Object.assign(bowReleaseDraw, keep.lift);
    Object.assign(wandPose, keep.wandK);
    Object.assign(swingStartTime, keep.vmSwing);
    Object.assign(renderCounts, keep.renderCounts);
    fight.beamRun = keep.beamRun;
  }
};

describe('性質の火花', () => {
  // 近いと言える距離：0.04（直す前は、剣・弓・弩・素手の火花が 0.23 から 0.44 離れていた）。満ち月の長杖は、受けの月の文字から出す
  const near = () => 0.04;
  const PAIRS = Object.keys(H.VM_MODELS).flatMap((w) =>
    H.VM_MODELS[w].two
      ? [[w, w]]
      : [
          [w, 'blade'],
          ['blade', w],
        ],
  );
  it.each(PAIRS)('%s と %s を持つと、どちらの手の火花も武器の先の文字のそばから出る', (l, r) => {
    const L = { uid: 1, type: l },
      R = l === r ? L : { uid: 2, type: r };
    const gaps = sparkGap(L, R);
    expect(gaps.length).toBe(H.VM_MODELS[l].two ? 1 : 2);
    for (const g of gaps) expect(g).toBeLessThan(near(l, r));
  });
  // 振り始めてからの秒：振りかぶり・振り抜き・戻りの途中
  it.each([0.02, 0.1, 0.25])('剣を振っている途中（振り始めて %s 秒）も、火花は刃先から出る', (ago) => {
    for (const w of ['blade', 'dash', 'gsword']) {
      const L = { uid: 1, type: w === 'gsword' ? w : 'orb' },
        R = w === 'gsword' ? L : { uid: 2, type: w };
      for (const g of sparkGap(L, R, { swingAgo: ago })) expect(g).toBeLessThan(0.04);
    }
  });
});

describe('小杖の玉と、玉が飛び出す所', () => {
  // 玉は、描いた小杖の先の玉（溜めきった時は掲げた所、溜めない時は構えの所）から飛ぶ。
  // 撃つ所と、描いた文字の一番近い物（玉の文字）との距離を、右手・左手（左右を入れ替えた絵）で測る
  it.each([
    ['R', null],
    ['R', 'R'],
    ['L', null],
    ['L', 'L'],
  ])('%s 手の樫の小杖（溜めた手 %s）', (h, cast) => {
    const orb = { uid: 1, type: 'orb' },
      blade = { uid: 2, type: 'blade' };
    let gap = Infinity;
    sparkGap(h === 'L' ? orb : blade, h === 'L' ? blade : orb, {
      cast,
      at: (glyphs) => {
        const p = wandPoint(h, 'orb', cast ? 1 : 0);
        gap = Math.min(...glyphs.map((g) => Math.hypot(g[0] - p[0], g[1] - p[1], g[2] - p[2])));
      },
    });
    expect(gap).toBeLessThan(0.005);
  });
  // 放った後、振り下ろして戻る間（溜めて放った・溜めずに撃った）も、玉の点（詠唱の円と、すぐ撃った時の撃つ所）は描いた玉にそろう
  it.each([
    [0, 1],
    [0, 0.15],
    [0.03, 1],
    [0.2, 1],
    [0.2, 0.15],
  ])('放って %s 秒（放った時の溜まり具合 %s）', (ago, lift) => {
    let gap = Infinity;
    sparkGap(
      { uid: 2, type: 'blade' },
      { uid: 1, type: 'orb' },
      {
        kickAgo: ago,
        lift,
        at: (glyphs) => {
          const p = wandPoint('R', 'orb', 0);
          gap = Math.min(...glyphs.map((g) => Math.hypot(g[0] - p[0], g[1] - p[1], g[2] - p[2])));
        },
      },
    );
    expect(gap).toBeLessThan(0.005);
  });
  it('放たずに溜めが切れた時は、掲げた姿から一度に構えへ跳ばず、0.2 秒で戻る', () => {
    // 溜めきって掲げていた所から、溜めが切れて 0.1 秒：描いた溜まり具合は半分ほど
    let k = -1;
    sparkGap({ uid: 2, type: 'blade' }, { uid: 1, type: 'orb' }, { wandK: 1, at: () => (k = wandPose.R.k) });
    expect(k).toBeGreaterThan(0.4);
    expect(k).toBeLessThan(0.6);
    sparkGap({ uid: 2, type: 'blade' }, { uid: 1, type: 'orb' }, { wandK: 0.15, at: () => (k = wandPose.R.k) });
    expect(k).toBe(0);
  });
});

describe('連弩の矢じりと、矢が出る所', () => {
  // 矢は、描いた連弩の台座に乗せた矢じり（溜めきった姿。続けて撃つ間は跳ねる弩の矢じり）から飛ぶ。
  // 撃つ所と、描いた文字の一番近い物（矢じりの文字）との距離を、右手・左手（左右を入れ替えた絵）で、溜めきり・1本目を撃って弦を戻した後で測る
  it.each([
    ['R', null],
    ['R', 0.06],
    ['L', null],
  ])('%s 手の連弩（撃って %s 秒）', (h, ago) => {
    const rapid = { uid: 1, type: 'rapid' },
      blade = { uid: 2, type: 'blade' };
    let gap = Infinity;
    sparkGap(h === 'L' ? rapid : blade, h === 'L' ? blade : rapid, {
      cast: ago === null ? h : undefined,
      kickAgo: ago ?? undefined,
      at: (glyphs) => {
        const p = xbowPoint(h, 'rapid', ago === null ? 1 : 0, 'shot');
        gap = Math.min(...glyphs.map((g) => Math.hypot(g[0] - p[0], g[1] - p[1], g[2] - p[2])));
      },
    });
    expect(gap).toBeLessThan(0.005);
  });
});

describe('籠手の水晶と、光線が出る所', () => {
  // 光線は、描いた籠手の手のひらから出る。手のひらは手の裏で文字が無いので、同じ姿で動かした甲の水晶の点が、
  // 描いた水晶の文字にそろうかを、右手・左手（左右を入れ替えた絵）で、構え・溜めきり・撃っている途中で測る。手のひらは、水晶のすぐ裏にある
  const near = (h, opt, k) => {
    let gap = Infinity,
      back = Infinity;
    const g = { uid: 1, type: 'beam' },
      blade = { uid: 2, type: 'blade' };
    sparkGap(h === 'L' ? g : blade, h === 'L' ? blade : g, {
      ...opt,
      beamH: h,
      at: (glyphs) => {
        const p = gauntPoint(h, 'beam', k, 'gem'),
          q = gauntPoint(h, 'beam', k);
        gap = Math.min(...glyphs.map((v) => Math.hypot(v[0] - p[0], v[1] - p[1], v[2] - p[2])));
        back = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      },
    });
    return { gap, back };
  };
  it.each([
    ['R', {}, 0],
    ['R', { cast: 'R' }, 1],
    ['L', {}, 0],
    ['L', { cast: 'L' }, 1],
    ['R', { beamAgo: 0 }, 0],
    ['R', { beamAgo: 0.04 }, 0],
    ['R', { beamAgo: 0.7 }, 0],
    ['L', { beamAgo: 0.3 }, 0],
  ])('%s 手の水晶の籠手（%o）', (h, opt, k) => {
    const { gap, back } = near(h, opt, k);
    expect(gap).toBeLessThan(0.005);
    expect(back).toBeLessThan(0.08);
  });
  it('撃ち終わった時と、放たずに溜めが切れた時は、開いた手から一度に構えへ跳ばず、0.3 秒で戻る', () => {
    let k = -1;
    sparkGap({ uid: 2, type: 'blade' }, { uid: 1, type: 'beam' }, { wandK: 1, at: () => (k = wandPose.R.k) });
    expect(k).toBeGreaterThan(0.55);
    expect(k).toBeLessThan(0.75);
  });
});

describe('線の向きの文字 vmGlyph', () => {
  // 画面での線の向き（度。0 が右、90 が上）の、境（35・80・100・145。/ と \ の文字の傾き 約69°・約111° と、- と | の中点）の前後。
  // 反対の向き（+180）・負の角度も同じ文字
  const CASES = [
    [0, '-'],
    [34, '-'],
    [36, '/'],
    [69, '/'],
    [79, '/'],
    [81, '|'],
    [90, '|'],
    [99, '|'],
    [101, '\\'],
    [111, '\\'],
    [144, '\\'],
    [146, '-'],
    [179.6, '-'],
  ];
  it.each(CASES)('%s 度の線は %s', (deg, g) => {
    for (const a of [deg, deg + 180, deg - 180, deg - 360]) {
      const r = (a * Math.PI) / 180;
      expect(H.vmGlyph(Math.cos(r), Math.sin(r))).toBe(g);
    }
  });
  it('vmGlyphS は、目から見た2点を奥行きで割った画面での傾きで選ぶ（途中で計算した配列の点も受け取る）', () => {
    expect(H.vmGlyphS([0, 0, 1], [1, 1, 1])).toBe('/');
    // 同じ画面の点へ奥へ伸びる線は、奥行きで割ると傾きが無い
    expect(H.vmGlyphS([0.1, 0.2, 0.5], [0.2, 0.4, 1])).toBe('-');
    expect(H.vmGlyphS([0, 0, 1], [0, 1, 2])).toBe('|');
    expect(H.vmGlyphS([0, 0, 1], [-1, 1, 1])).toBe('\\');
  });
});

describe('隕鉄の小杖の欠片と、詠唱の円', () => {
  // 詠唱の円は、描いた欠片の真ん中（いつも光る、初めの割れ目の文字）のまわりに出る。構え・溜めきり・放った後で、右手・左手を測る
  it.each([
    ['R', null, undefined],
    ['R', 'R', undefined],
    ['L', 'L', undefined],
    ['R', null, 0.03],
    ['R', null, 0.2],
  ])('%s 手（溜めた手 %s・放って %s 秒）', (h, cast, ago) => {
    const star = { uid: 1, type: 'star' },
      blade = { uid: 2, type: 'blade' };
    let gap = Infinity;
    sparkGap(h === 'L' ? star : blade, h === 'L' ? blade : star, {
      cast,
      kickAgo: ago,
      at: (glyphs) => {
        const p = castPoint(h, cast ? 1 : 0, 'star');
        gap = Math.min(...glyphs.map((g) => Math.hypot(g[0] - p[0], g[1] - p[1], g[2] - p[2])));
      },
    });
    expect(gap).toBeLessThan(0.005);
  });
});

describe('満ち月の長杖の月と、光の月・光の弾が出る所', () => {
  // 光の月（右手）と光の弾（左手）は、描いた受けの月から飛ぶ。長杖は両手持ちで、右手の側に1本だけ描く。
  // 撃つ所と、描いた文字の一番近い物（月の文字）との距離を、構え・溜めきり（右手・左手。左手は少しだけ掲げる）・放った後で測る
  const staff = { uid: 1, type: 'mstaff' };
  it.each([
    ['R', {}, 0],
    ['L', {}, 0],
    ['R', { cast: 'R' }, 1],
    ['L', { cast: 'L' }, 1],
    // 光の弾を放った後（左手で溜めて放った時の掲げた割合は 0.3。月は受けに残る）
    ['L', { kickAgo: 0, lift: 0.3, kickL: true }, 0],
    ['L', { kickAgo: 0.05, lift: 0.3, kickL: true }, 0],
    ['L', { kickAgo: 0.3, lift: 0.3, kickL: true }, 0],
    // 光の月を放った後、戻る間の終わりに、受けにまた細い月が出る
    ['R', { kickAgo: 0.45, lift: 1 }, 0],
  ])('%s 手で撃つ（%o）', (h, opt, k) => {
    let gap = Infinity;
    sparkGap(staff, staff, {
      ...opt,
      at: (glyphs) => {
        const p = wandPoint(h, 'mstaff', k);
        gap = Math.min(...glyphs.map((g) => Math.hypot(g[0] - p[0], g[1] - p[1], g[2] - p[2])));
      },
    });
    expect(gap).toBeLessThan(0.005);
  });
  // 右手で撃った光の月（発動で溜めずに撃った時も）は受けから離れるので、振っている間は受けに月を描かない。左手の光の弾では残る
  it.each([
    [false, 0.15, false],
    [false, 1, false],
    [true, 0.3, true],
  ])('両手の左手で撃った %s・放った時の溜まり具合 %s：月が受けに残る %s', (kickL, lift, kept) => {
    let gap = Infinity;
    sparkGap(staff, staff, {
      kickAgo: 0.03,
      lift,
      kickL,
      at: (glyphs) => {
        const p = wandPoint('R', 'mstaff', 0);
        gap = Math.min(...glyphs.map((g) => Math.hypot(g[0] - p[0], g[1] - p[1], g[2] - p[2])));
      },
    });
    expect(gap < 0.005).toBe(kept);
  });
  // 詠唱の円（castPoint）は、両手の長杖では右手の側に描いた溜まり具合を読む（前に左手で持っていた小杖の溜まり具合が残っていても読まない）
  it('左手で溜め始めた時の詠唱の円は、描いた月の所', () => {
    const keep = { L: { ...wandPose.L }, R: { ...wandPose.R } };
    try {
      wandPose.L = { k: 1, t: clock.gameTimeSeconds };
      wandPose.R = { k: 0, t: clock.gameTimeSeconds };
      const a = castPoint('L', 0, 'mstaff'),
        b = wandPoint('L', 'mstaff', 0);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(1e-9);
      // 右手で溜めた後に戻る途中（描いた溜まり具合 0.15）なら、左手の円もその姿の月の所
      wandPose.R = { k: 0.15, t: clock.gameTimeSeconds };
      const c = castPoint('L', 0, 'mstaff'),
        d = wandPoint('R', 'mstaff', 0.15);
      expect(Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2])).toBeLessThan(1e-9);
    } finally {
      Object.assign(wandPose, keep);
    }
  });
  // 溜めきった姿で描いた月の文字と、放った時に飛び出す光の月・光の弾の初めの所が、同じ所か
  it.each(['R', 'L'])('%s 手で溜めきって放つ', (h) => {
    const keep = {
      projs: fight.projs.slice(),
      laters: fight.laters.slice(),
      mons: currentLocation.monsters,
      kick: { ...weaponKickTime },
      lift: { ...bowReleaseDraw },
      wandK: { L: { ...wandPose.L }, R: { ...wandPose.R } },
    };
    try {
      let moon = null;
      sparkGap(staff, staff, {
        cast: h,
        at: (glyphs) => {
          // 撃つ向きを決めるのに、照準の先（天井と生き物）を見る
          currentLocation.level.ceil = new Float32Array(CELL_COUNT).fill(9);
          currentLocation.monsters = [];
          gear.castSt = null;
          fight.projs.length = 0;
          withVisualRand(
            () => 0,
            () => castNow(h, { chanted: true, hold: 0 }),
          );
          const b = fight.projs[0];
          moon = Math.min(...glyphs.map((g) => Math.hypot(g[0] - b.x, g[1] - b.y, g[2] - b.z)));
          expect(bowReleaseDraw[h]).toBe(h === 'L' ? 0.3 : 1);
          expect(!!b.moon).toBe(h === 'R');
        },
      });
      expect(moon).toBeLessThan(0.005);
    } finally {
      currentLocation.monsters = keep.mons;
      fight.projs.length = 0;
      fight.projs.push(...keep.projs);
      fight.laters.length = 0;
      fight.laters.push(...keep.laters);
      Object.assign(weaponKickTime, keep.kick);
      Object.assign(bowReleaseDraw, keep.lift);
      Object.assign(wandPose, keep.wandK);
    }
  });
});

describe('隕鉄の小杖の道の見え方と、柱が降る所', () => {
  // 溜めている間の輪の真ん中の印（drawCastFx が最後に置く x）が、放った時に柱が降る所（castNow が castStar に渡す所）と同じか。
  // 上を向いた時（照準の線は遠くの床に着く）と、下を向いた時
  it.each([0.25, -0.2, -0.6])('見下ろす角 %s', (pitch) => {
    const keep = {
      D: currentLocation.level,
      hands: gear.hands,
      castSt: gear.castSt,
      player: { ...player },
      cam: graphics.camera,
      marks: fight.marks.slice(),
      mons: currentLocation.monsters,
      laters: fight.laters.slice(),
      kick: { ...weaponKickTime },
      lift: { ...bowReleaseDraw },
      wandK: { L: { ...wandPose.L }, R: { ...wandPose.R } },
    };
    try {
      currentLocation.level = {
        tile: new Uint8Array(CELL_COUNT).fill(TILE_FLOOR),
        ceil: new Float32Array(CELL_COUNT).fill(9),
        doorAt: new Int16Array(CELL_COUNT).fill(-1),
        doors: [],
      };
      currentLocation.monsters = [];
      Object.assign(player, { x: 50, z: 50, yaw: 0.4, pitch, eye: 1.6, vx: 0, vz: 0, recover: 0 });
      graphics.camera = { position: { x: 50, y: 1.6, z: 50, set: () => undefined }, rotation: { set: () => undefined }, aspect: 16 / 9 };
      const hand = (w) => ({ atk: w, slots: [null, null], slotN: 2, turn: 0, elem: null, trig: null });
      gear.hands = { L: hand({ uid: 2, type: 'blade' }), R: hand({ uid: 1, type: 'star' }), B: { b0: null, b1: null } };
      gear.castSt = { h: 'R', t: 1, need: 1, full: true, hold: 0 };
      renderCounts.dynamicGlyphCount = 0;
      renderCounts.particleCount = 0;
      withVisualRand(
        () => 0,
        () => CF.drawCastFx(clock.gameTimeSeconds),
      );
      const i = renderCounts.dynamicGlyphCount - 1,
        ring = [glyphPositions[i * 3], glyphPositions[i * 3 + 2]];
      fight.marks.length = 0;
      gear.castSt = null;
      withVisualRand(
        () => 0,
        () => castNow('R', { chanted: true }),
      );
      const m = fight.marks[0];
      expect(Math.hypot(m.x - ring[0], m.z - ring[1])).toBeLessThan(1e-3);
    } finally {
      Object.assign(currentLocation, { level: keep.D, monsters: keep.mons });
      Object.assign(gear, { hands: keep.hands, castSt: keep.castSt });
      Object.assign(player, keep.player);
      graphics.camera = keep.cam;
      fight.marks.length = 0;
      fight.marks.push(...keep.marks);
      fight.laters.length = 0;
      fight.laters.push(...keep.laters);
      Object.assign(weaponKickTime, keep.kick);
      Object.assign(bowReleaseDraw, keep.lift);
      Object.assign(wandPose, keep.wandK);
    }
  });
});

describe('素手の拳と、衝撃波の向き', () => {
  // 素手は照準の方の近くを打つので、突いた拳の先から飛ぶ衝撃波の輪は、照準へ向かって消える。
  // 拳は少し前へ出るだけ（腕が伸びて見えないように）。当たりは押した時に出るので、伸びきるのは押してから3フレーム（0.1 秒）以内。
  // 左手は左右を入れ替えた絵なので、右手だけ測る
  const M = H.VM_MODELS.bare,
    w = M.swing,
    TV = Math.tan((37 * Math.PI) / 180),
    // 画面の位置（横・縦とも、画面の端が 1。照準は 0, 0）
    scr = (p) => [p[0] / (p[2] * TV * (16 / 9)), p[1] / (p[2] * TV)],
    fist = M.pts.filter((p) => p[4] === 'hand' || p[4] === 'knuckle');
  it('構えの拳は画面の右下（下35%）にあり、突いても少し前へ出るだけ', () => {
    const rest = fist.map((p) => scr(p)),
      end = must(H.vmSwingPose(w, w.tUp + w.tHit));
    expect(Math.max(...rest.map((p) => p[1]))).toBeLessThan(-0.3);
    expect(Math.min(...rest.map((p) => p[0]))).toBeGreaterThan(0.3);
    expect(end.d[2]).toBeGreaterThan(0.05);
    expect(Math.hypot(...end.d)).toBeLessThan(0.2);
  });
  it('衝撃波の輪は、照準へ向かい、手の届く所で消える', () => {
    const [x, y] = scr(M.shock.to);
    expect(Math.hypot(x, y)).toBeLessThan(0.02);
    expect(M.shock.to[2]).toBeLessThanOrEqual(2.2);
    expect(M.shock.to[2]).toBeGreaterThan(M.tip[2] + w.he[2]);
  });
  it('伸びきるのは押してから 0.1 秒以内で、構えへ戻る', () => {
    expect(w.tUp + w.tHit).toBeLessThanOrEqual(0.1);
    expect(H.vmSwingPose(w, w.tUp + w.tHit + w.tBack)).toBeNull();
  });
});
