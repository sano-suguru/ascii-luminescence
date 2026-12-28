// 次の場所は説明文に頼らず、入口のそばの気配で予感できるようにする。
import { lookup, must } from './array.ts';
import { sBubble, sChime, sDrip, sHiss, sRumble, sndReady } from './audio.ts';
import { glyphIndex } from './glyphs.ts';
import { say } from './lang.ts';
import { interAfter } from './levels.ts';
import { msg } from './log.ts';
import { addDynamicGlyph, spawn } from './particles.ts';
import { mulberry32 } from './rng.ts';
import { pickVisual, visualRandom, soundRandom } from './random.ts';
import { currentLevel, type Omen, adventure, clock, currentLocation, player, ui } from './state.ts';
import { SPECIALS, stratumAtDepth } from './strata.ts';
import { CELL, FINAL_DEPTH, MAP_WIDTH, TILE_FLOOR, cellCenter } from './world.ts';

/** 漏れてくる物（色・立ちのぼる粒子の文字 gl と上がる速さ vy（負なら上から降る）・見た時の説明 look・音 snd・床の輝き glow・床の霜 frost） */
export interface OmenDef {
  col: readonly number[];
  gl?: readonly string[];
  vy?: number;
  look: string;
  snd: string;
  glow?: readonly number[];
  frost?: boolean;
}
/** 立ちのぼる粒子（rise）の決まり */
type Rise = { col: readonly number[]; gl: readonly string[]; vy: number };

/** 下り階段の先が別の層の時：その層から漏れてくる物 */
export const STRATUM_OMEN: Readonly<Record<string, OmenDef>> = {
  cavern: {
    col: [0.55, 0.85, 0.5],
    gl: [',', '.', "'"],
    vy: 0.5,
    look: '下から、湿った土と苔の匂いが上がってくる。遠くで、水の滴る音がする',
    snd: 'drip',
  },
  ruins: {
    col: [0.78, 0.64, 1.0],
    gl: ['.', 'ᛁ', 'ᚱ', 'ᛊ', ':'],
    vy: 0.35,
    look: '下から、古い石の冷たい空気が流れてくる。遠くで、鐘のような響きがする',
    snd: 'chime',
  },
  magma: {
    col: [1.0, 0.42, 0.12],
    gl: ['*', "'", '.'],
    vy: 0.9,
    look: '下から、熱い風が吹き上がってくる。床が赤く照らされている',
    snd: 'rumble',
    glow: [1.0, 0.35, 0.1],
  },
  abyss: {
    col: [0.55, 0.42, 0.95],
    gl: ['.', ':', '`'],
    vy: 0.25,
    look: '下から、冷たい闇が這い上がってくる。かすかな囁きが聞こえる',
    snd: 'whisper',
    glow: [0.35, 0.2, 0.7],
  },
};
/** 下り階段の先が特別な階の時 */
export const SPECIAL_OMEN: Readonly<Record<string, OmenDef>> = {
  town: { col: [1.0, 0.78, 0.45], gl: ['.', '*'], vy: 0.4, look: '下から、焚き火の匂いと、かすかな人の声がする', snd: 'drip' },
  bigroom: { col: [0.82, 0.84, 0.95], gl: ['.'], vy: 0.6, look: '下から、広い空間を渡る風の音がする', snd: 'wind' },
  oracle: { col: [1.0, 0.9, 0.55], gl: ['*', '.'], vy: 0.3, look: '下から、澄んだ鈴の音と、静かな水音が聞こえる', snd: 'chime' },
  fortress: {
    col: [1.0, 0.58, 0.25],
    gl: ['*', '.', "'"],
    vy: 0.7,
    look: '下から、熱気と、鉄を打つような響きが上がってくる',
    snd: 'rumble',
  },
};
/** 支道の入口と、支道の奥へ下りる階段のまわり */
export const BRANCH_OMEN: Readonly<Record<string, OmenDef>> = {
  crypt: { col: [0.62, 0.82, 1.0], look: '周りに骨が散らばり、冷たい霧が這い出している', snd: 'chant' },
  lair: { col: [1.0, 0.62, 0.32], look: '床に深い爪痕が刻まれている。奥から、温かい獣の息が漂ってくる', snd: 'growl' },
  sunken: { col: [0.45, 0.8, 0.98], look: '床が濡れて光っている。奥から、水の音と泡の弾ける音がする', snd: 'bubble' },
  nest: { col: [0.88, 0.88, 0.95], look: '蜘蛛の糸が絡みついている。奥で、何かがかさかさと動く', snd: 'scuttle' },
  snake: { col: [0.62, 0.86, 0.45], look: '脱ぎ捨てられた蛇の皮が落ちている。奥から、低いシューという音がする', snd: 'hiss' },
};
/** 異界の門 */
export const REALM_OMEN: Readonly<Record<string, OmenDef>> = {
  ice: {
    col: [0.75, 0.92, 1.0],
    gl: ['*', '.'],
    vy: -0.25,
    look: '門の周りの床に霜が降り、凍てついた冷気が流れ出している',
    frost: true,
    snd: 'wind',
  },
  lab: {
    col: [1.0, 0.45, 0.88],
    gl: ['ᛁ', 'ᚱ', 'ᛊ', '*'],
    vy: 0.2,
    look: '門の周りに、宙に浮かぶ文字の欠片と、魔法陣の光が漂っている',
    snd: 'chime',
  },
  volcano: { col: [1.0, 0.5, 0.15], gl: ["'", '.', '*'], vy: 0.6, look: '門の向こうから、灰と熱気が吹きつけてくる', snd: 'rumble' },
};
/** 特別な階の表を、無い key も読める形で（無ければ undefined） */
const specials: Readonly<Record<string, { k: string }>> = SPECIALS;

/** 今の階の手がかりを作る（支道の跡の位置は、マスと探索のシードで決める） */
export function computeOmen(): Omen {
  const level = currentLevel();
  const o: Omen = { stairs: null, branch: null, portal: null, traces: [], sndT: {} };
  if (currentLocation.branch) {
    if (currentLocation.branch.lvl < currentLocation.branch.len)
      o.stairs = { kind: 'branch', key: currentLocation.branch.key, strong: currentLocation.branch.lvl + 1 === currentLocation.branch.len };
  } else if (!currentLocation.realm && level.stairs >= 0 && !level.finalVault && currentLocation.depth < FINAL_DEPTH) {
    const ik = !currentLocation.inter ? interAfter(currentLocation.depth) : null;
    if (ik) o.stairs = { kind: 'special', key: ik };
    else {
      const nd = currentLocation.depth + 1,
        a = currentLocation.inter ? specials[currentLocation.inter.key] : stratumAtDepth(currentLocation.depth),
        b = stratumAtDepth(nd);
      if (a && b && a.k !== b.k) o.stairs = { kind: 'stratum', key: b.k };
    }
  }
  if (level.bstairs) o.branch = { key: level.bstairs.key, cell: level.bstairs.cell };
  if (level.portal) o.portal = { key: level.portal.key, cell: level.portal.cell };
  const lay = (cell: number, key: string, strong: boolean): void => {
    const [cx, cz] = cellCenter(cell),
      n = strong ? 44 : 24,
      R = strong ? 6 : 4.2,
      rr = mulberry32((cell * 7919 + adventure.runSeed) >>> 0);
    for (let k = 0; k < n; k++) {
      const a = rr() * 6.28,
        d = 0.9 + rr() * (R - 0.9),
        x = cx + Math.cos(a) * d,
        z = cz + Math.sin(a) * d,
        ci = ((z / CELL) | 0) * MAP_WIDTH + ((x / CELL) | 0);
      if (ci < 0 || ci >= level.tile.length || level.tile[ci] !== TILE_FLOOR) continue;
      o.traces.push({ x, z, key, r: rr(), a: rr() * 6.28 });
    }
  };
  if (o.branch) lay(o.branch.cell, o.branch.key, false);
  if (o.stairs && o.stairs.kind === 'branch') lay(level.stairs, o.stairs.key, o.stairs.strong);
  return o;
}
/** 今の階の手がかり（はじめて読んだ時に作って、階に覚える）。階がまだ無ければ null */
export const omenOf = (): Omen | null =>
  currentLocation.level ? currentLocation.level.omen || (currentLocation.level.omen = computeOmen()) : null;

/** 手がかりの小さな音（kind ごとの音。遠いほど小さい） */
export function omenSound(kind: string, x: number, z: number): void {
  if (!sndReady()) return;
  const d = Math.hypot(x - player.x, z - player.z),
    v = Math.max(0.05, 1 - d / 10);
  if (kind === 'drip') sDrip(x, z, 0.4 * v);
  else if (kind === 'chime' || kind === 'chant') sChime(x, z, 0.22 * v);
  else if (kind === 'rumble' || kind === 'growl') sRumble(0.18 * v, kind === 'growl' ? 0.9 : 1.6);
  else if (kind === 'whisper' || kind === 'wind' || kind === 'hiss') sHiss(x, z, kind === 'hiss' ? 0.7 : 1.4);
  else if (kind === 'bubble') sBubble(x, z, 0.3 * v);
  else if (kind === 'scuttle') sHiss(x, z, 0.18);
}

/** 手がかりを描く（図鑑を見ている間は描かない）：階段から立ちのぼる物と床の輝き、門のまわりの光と霜、支道の跡、それぞれの音（場所ごとに 6 から 11 秒あける） */
export function drawOmens(t: number, dt: number): void {
  if (!currentLocation.level || ui.gallery) return;
  const o = omenOf();
  if (!o) return;
  const level = currentLocation.level;
  const near = (x: number, z: number, r: number): boolean => Math.hypot(x - player.x, z - player.z) < r,
    rate = (n: number): boolean => visualRandom() < n * (dt || 0.016);
  // 立ちのぼる粒子を、1秒に n 個ほど出す（決まりに gl・vy が無ければ、ここで止まるか NaN になる）
  const rise = (x: number, z: number, def: OmenDef | Rise, n: number, spread?: number): void => {
    if (!rate(n)) return;
    const vy = def.vy ?? NaN,
      a = visualRandom() * 6.28,
      rr = visualRandom() * (spread || 0.7),
      down = vy < 0;
    spawn(
      x + Math.cos(a) * rr,
      down ? 2.2 + visualRandom() * 0.6 : 0.15,
      z + Math.sin(a) * rr,
      (visualRandom() - 0.5) * 0.15,
      vy * (0.7 + visualRandom() * 0.6),
      (visualRandom() - 0.5) * 0.15,
      2.4 + visualRandom(),
      glyphIndex(pickVisual(must(def.gl, '立ちのぼる粒子の文字'))),
      0.12,
      (def.col[0] ?? NaN) * 1.3,
      (def.col[1] ?? NaN) * 1.3,
      (def.col[2] ?? NaN) * 1.3,
      0,
    );
  };
  const sound = (key: string, kind: string, x: number, z: number): void => {
    if (!kind || !near(x, z, 10)) return;
    if (clock.gameTimeSeconds < (o.sndT[key] || 0)) return;
    o.sndT[key] = clock.gameTimeSeconds + 6 + soundRandom() * 5;
    omenSound(kind, x, z);
  };
  // 階段：下にある物が漏れてくる
  if (o.stairs && o.stairs.kind !== 'branch') {
    const def = o.stairs.kind === 'special' ? SPECIAL_OMEN[o.stairs.key] : STRATUM_OMEN[o.stairs.key];
    const [x, z] = cellCenter(level.stairs);
    if (def && near(x, z, 20)) {
      rise(x, z, def, 3.2);
      if (def.glow)
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2 + t * 0.1,
            b = 0.5 + 0.25 * Math.sin(t * 1.7 + k);
          addDynamicGlyph(
            x + Math.cos(a) * 1.3,
            0.04,
            z + Math.sin(a) * 1.3,
            glyphIndex('.'),
            0.15,
            (def.glow[0] ?? NaN) * b,
            (def.glow[1] ?? NaN) * b,
            (def.glow[2] ?? NaN) * b,
            0,
            0,
          );
        }
      sound('st', def.snd, x, z);
    }
  }
  // 異界の門：その異界の光
  if (o.portal) {
    const def = REALM_OMEN[o.portal.key],
      [x, z] = cellCenter(o.portal.cell);
    if (def && near(x, z, 20)) {
      rise(x, z, def, 3, 1.0);
      if (def.frost)
        for (let k = 0; k < 20; k++) {
          const a = k * 2.399,
            r = 0.8 + (k % 5) * 0.3;
          addDynamicGlyph(x + Math.cos(a) * r, 0.03, z + Math.sin(a) * r, glyphIndex(k % 3 ? '.' : '*'), 0.13, 0.55, 0.7, 0.85, 0, 0);
        }
      sound('po', def.snd, x, z);
    }
  }
  // 支道の入口と、支道の奥へ下りる階段のまわりの跡
  for (const tr of o.traces) {
    if (!near(tr.x, tr.z, 18)) continue;
    const k = tr.key,
      r = tr.r;
    if (k === 'crypt') {
      addDynamicGlyph(
        tr.x,
        0.03,
        tr.z,
        glyphIndex(r < 0.15 ? 'O' : r < 0.5 ? pickVisual(['(', ')']) : r < 0.8 ? '=' : 'o'),
        0.15,
        0.62,
        0.6,
        0.55,
        0,
        0,
      );
    } else if (k === 'lair') {
      if (r < 0.45) {
        for (let q = 0; q < 3; q++)
          addDynamicGlyph(
            tr.x + Math.cos(tr.a) * q * 0.1,
            0.03,
            tr.z + Math.sin(tr.a) * q * 0.1,
            glyphIndex('/'),
            0.15,
            0.55,
            0.4,
            0.3,
            0,
            0,
          );
      } else if (r < 0.8) addDynamicGlyph(tr.x, 0.04, tr.z, glyphIndex('"'), 0.14, 0.5, 0.36, 0.22, 0, 0);
      else addDynamicGlyph(tr.x, 0.03, tr.z, glyphIndex('%'), 0.16, 0.18, 0.12, 0.09, 0, 0);
    } else if (k === 'sunken') {
      const b = 0.45 + 0.15 * Math.sin(t * 1.5 + tr.a);
      addDynamicGlyph(tr.x, 0.03, tr.z, glyphIndex('~'), 0.16, 0.25 * b * 2, 0.5 * b * 2, 0.7 * b * 2, 0, 0);
      if (rate(0.25)) spawn(tr.x, 0.05, tr.z, 0, 0.35, 0, 1.0, glyphIndex('o'), 0.08, 0.5, 0.8, 1.0, 0);
    } else if (k === 'nest') {
      if (r < 0.55) addDynamicGlyph(tr.x, 0.03, tr.z, glyphIndex(pickVisual(['-', '/', '\\'])), 0.15, 0.5, 0.5, 0.55, 0, 0);
      else if (r < 0.85) {
        for (let q = 0; q < 3; q++) addDynamicGlyph(tr.x, 1.4 + q * 0.35, tr.z, glyphIndex('|'), 0.13, 0.45, 0.45, 0.5, 0, 0);
      } else {
        const a = t * 1.5 + tr.a;
        addDynamicGlyph(tr.x + Math.cos(a) * 0.3, 0.05, tr.z + Math.sin(a) * 0.3, glyphIndex('x'), 0.11, 0.5, 0.45, 0.4, 0, 0);
      }
    } else if (k === 'snake') {
      if (r < 0.6) {
        for (let q = 0; q < 4; q++)
          addDynamicGlyph(
            tr.x + Math.cos(tr.a) * q * 0.13,
            0.03,
            tr.z + Math.sin(tr.a) * q * 0.13 + Math.sin(q * 1.6) * 0.05,
            glyphIndex(q % 2 ? 's' : '~'),
            0.14,
            0.62,
            0.6,
            0.42,
            0,
            0,
          );
      } else addDynamicGlyph(tr.x, 0.03, tr.z, glyphIndex(','), 0.14, 0.3, 0.5, 0.24, 0, 0);
    }
  }
  if (o.branch) {
    const [x, z] = cellCenter(o.branch.cell),
      k = o.branch.key;
    if (near(x, z, 18)) {
      if (k === 'crypt') rise(x, z, { col: [0.45, 0.6, 0.8], gl: ['~', '.'], vy: 0.08 }, 1.5, 1.2);
      if (k === 'lair') rise(x, z, { col: [0.6, 0.45, 0.32], gl: ['~'], vy: 0.15 }, 0.8, 0.6);
      sound('br', lookup(BRANCH_OMEN, k).snd, x, z);
    }
  }
  if (o.stairs && o.stairs.kind === 'branch') {
    const [x, z] = cellCenter(level.stairs),
      k = o.stairs.key;
    if (near(x, z, 18)) {
      if (k === 'crypt') rise(x, z, { col: [0.45, 0.6, 0.8], gl: ['~', '.'], vy: 0.08 }, o.stairs.strong ? 3 : 1.5, 1.4);
      sound('st', lookup(BRANCH_OMEN, k).snd, x, z);
    }
  }
}

/** ここを降りると立ち寄れなくなる場所。支道の途中の下りでは、まだ引き返せる。 */
export function bypassedStop(): string | null {
  const { branch, realm } = currentLocation;
  const place = branch ?? realm;
  if (!place || (branch && branch.lvl < branch.len) || currentLevel().upstairs < 0) return null;
  const key = interAfter(place.ret - 1);
  return key ? lookup<{ name: string }>(SPECIALS, key).name : null;
}

/** 階段が封じられているか（階段の前の部屋の群れが、まだ生きている）。階が無ければ null */
export const stairsGuarded = (): boolean | null =>
  currentLocation.level &&
  currentLocation.level.stairGuard !== undefined &&
  currentLocation.monsters.some((m) => !m.dead && m.g === currentLevel().stairGuard);

/** 封じられた階段の封を描く（26 より遠ければ描かない。12 より近いと、ときどきうなり声）。封が解けたら、一度だけ伝言と音 */
export function drawStairSeal(t: number): void {
  if (!currentLocation.level || currentLocation.level.stairGuard === undefined) return;
  const level = currentLocation.level;
  const [x, z] = cellCenter(level.stairs);
  const d = Math.hypot(x - player.x, z - player.z);
  if (d > 26) return;
  const on = stairsGuarded();
  if (on) {
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2 + t * 0.4,
        b = 0.7 + 0.3 * Math.sin(t * 2 + k);
      addDynamicGlyph(
        x + Math.cos(a) * 0.9,
        0.3 + 0.12 * Math.sin(t * 1.5 + k),
        z + Math.sin(a) * 0.9,
        glyphIndex(k % 3 ? '=' : '#'),
        0.18,
        1.4 * b,
        0.4 * b,
        0.55 * b,
        0,
        0,
      );
    }
    if (d < 12 && clock.gameTimeSeconds > (level.sealSnd || 0)) {
      level.sealSnd = clock.gameTimeSeconds + 7 + soundRandom() * 4;
      omenSound('growl', x, z);
    }
  } else if (!level.sealOpenMsg) {
    level.sealOpenMsg = true;
    msg(say('<b style="color:#ffd27a">=</b>階段を閉ざしていた封が、静かに解けた。'));
    sChime(x, z, 0.4);
  }
}
