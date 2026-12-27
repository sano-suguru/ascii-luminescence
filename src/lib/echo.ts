// 生成の異なる版の記録は壁の中に出るおそれがある。階の形が合う物だけを使う。
// 通信の到着順で階の生成や乱数がずれないよう、床の品物とは別に扱う。
import { must, nth } from './array.ts';
import { sChime, sHeal, sPortal } from './audio.ts';
import { gainExp } from './combat.ts';
import { cssOf } from './color.ts';
import { MONSTER_TYPES } from './creatures.ts';
import { makeRune } from './gear.ts';
import type { Level } from './generate.ts';
import { glyphIndex } from './glyphs.ts';
import { say } from './lang.ts';
import { levelSeed } from './levels.ts';
import { msg } from './log.ts';
import { makeMonster } from './monsters.ts';
import { lookLine } from './names.ts';
import { loadTrace, loadWorld, noteText, sendEmber, sendMark, sendNote } from './online.ts';
import { padKey } from './padset.ts';
import { addDynamicGlyph, spawn } from './particles.ts';
import { expNeed } from './progress.ts';
import { keyedRand, look, visualRandom } from './random.ts';
import { clamp } from './rng.ts';
import { RUNE_DEF } from './runes.ts';
import {
  currentLevel,
  type HereEmber,
  type HereNote,
  type Mob,
  adventure,
  clock,
  gear,
  currentLocation,
  onlineState,
  player,
  ui,
  vfx,
} from './state.ts';
import { renderStatus } from './status.ts';
import { byInput } from './touch.ts';
import { takeRune } from './altars.ts';
import { tracePack, traceReset, traceStep } from './trace.ts';
import { ACT, STEP_SEC, TRACE_SEC, okGift, okKiller } from './wire.ts';
import { CELL, LQ_DEEP, LQ_LAVA, MAP_WIDTH, CELL_COUNT, TILE_FLOOR, cellCenter } from './world.ts';

/** 1つの階に見せる、残り火と書き置きの数 */
const SHOW = 4;
/** 触れる近さと、書き置きを読む近さ（m） */
const TOUCH = 0.8,
  READ = 1.5;

/** 場所の名前（okPlace の形） */
export function placeName(): string {
  const { branch, realm, inter } = currentLocation,
    sub = branch ? branch.key + branch.lvl : realm ? realm.key : inter ? inter.key : '';
  return `d${currentLocation.depth}` + (sub && `.${sub}`);
}
/** 階の形の指紋（床と水のマスを混ぜた 32 ビットの数。階を作った直後に数える） */
export function shapeOf(level: Pick<Level, 'tile' | 'liquid'>): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < CELL_COUNT; i++) h = Math.imul(h ^ (nth(level.tile, i) * 16 + nth(level.liquid, i)), 0x01000193);
  return h >>> 0;
}

/** 階に入った時（newLevel が、階を作った直後の形の指紋を渡す） */
export function enterEchoes(shape: number): void {
  traceReset();
  onlineState.shape = shape;
  onlineState.foe = null;
  onlineState.vows = [];
  setNear(null);
  onlineState.embers = [];
  onlineState.notes = [];
  if (adventure.week === undefined) return;
  settleEchoes();
  void loadWorld(adventure.week);
}
/** 届いた世界から、今いる場所の物を置く（後から届いた時は、置いてある物をそのままに、足りない物だけを足す） */
export function settleEchoes(): void {
  const level = currentLocation.level;
  if (!level || adventure.week === undefined || onlineState.world?.week !== adventure.week) {
    onlineState.embers = [];
    onlineState.notes = [];
    return;
  }
  const place = placeName(),
    used = new Set<number>([...onlineState.embers, ...onlineState.notes].map((o) => o.cell)),
    [sx, sz] = cellCenter(level.start);
  // 階段・門・落ちている物と祭壇のある所には、重ねない
  for (const o of level.items) used.add(o.i);
  for (const c of [level.stairs, level.bstairs?.cell, level.portal?.cell]) if (c !== undefined) used.add(c);
  // 人が立てる床で、入ってすぐの所（落ちて倒れた人だけは、そこが倒れた所）と、ほかの物のある所を除く
  const free = (o: { place: string; h: number; cell: number; by?: string }): boolean => {
    if (o.place !== place || o.h !== onlineState.shape || used.has(o.cell)) return false;
    const [x, z] = cellCenter(o.cell),
      lq = level.liquid[o.cell];
    if (
      level.tile[o.cell] !== TILE_FLOOR ||
      lq === LQ_DEEP ||
      lq === LQ_LAVA ||
      level.solid.has(o.cell) ||
      (o.by !== '@fall' && Math.hypot(x - sx, z - sz) < CELL * 2.5)
    )
      return false;
    used.add(o.cell);
    return true;
  };
  const at = (cell: number): { x: number; z: number } => {
    const [x, z] = cellCenter(cell);
    return { x, z };
  };
  // 新しい物から
  const late = <T extends { id: number }>(a: readonly T[]): T[] => [...a].sort((p, q) => q.id - p.id);
  for (const e of late(onlineState.world.embers))
    if (onlineState.embers.length < SHOW && !onlineState.embers.some((o) => o.id === e.id) && free(e))
      onlineState.embers.push({ ...e, ...at(e.cell), trace: null, asked: !e.tr, play: 0 });
  for (const n of late(onlineState.world.notes))
    if (onlineState.notes.length < SHOW && !onlineState.notes.some((o) => o.id === n.id) && free(n))
      onlineState.notes.push({ ...n, ...at(n.cell) });
}

const done = (k: string): boolean => !!adventure.echo?.has(k);
const mark = (k: string): void => void (adventure.echo ??= new Set()).add(k);
/** 残り火の主を倒した生き物の種類（生き物でない死因なら undefined） */
const typeOf = (by: string) => (by.startsWith('@') ? undefined : MONSTER_TYPES[by]);
/** 主・王の影・忘れられた獣など、その階に決まった1体だけの物か（写しを出すと、褒美や話の流れが二重になるので、仇として新しくは出さない） */
const lone = (by: string): boolean => {
  const ty = typeOf(by);
  return ['lord', 'X', 'final'].includes(by) || !!(ty && (ty.boss || ty.beast || ty.lord));
};
/** 仇として、残り火のそばに出せる種類（水や溶岩にしかいられない物は、床では動けないので出せない） */
const foeType = (by: string) => {
  const ty = typeOf(by);
  return ty && !lone(by) && !ty.critter && !ty.peaceful && ty.form !== 'eel' && (!ty.habitat || ty.habitat === 'amph') ? ty : null;
};
/** この階に初めからいる、その1体（倒れていれば undefined） */
const loneHere = (by: string): Mob | undefined => (lone(by) ? currentLocation.monsters.find((m) => m.key === by && !m.dead) : undefined);

/** 毎フレーム（探索中）：足どりを覚え、近い残り火の跡を読み、触れた残り火・倒した仇・足元の書き置きを見る */
export function updateEchoes(dt: number): void {
  if (adventure.week === undefined) return;
  if (!ui.started || adventure.dead || currentLocation.transition) {
    setNear(null);
    return;
  }
  traceStep();
  for (const e of onlineState.embers) {
    const d = Math.hypot(e.x - player.x, e.z - player.z);
    if (d < 16 && !e.asked) {
      e.asked = true;
      void loadTrace(e.id).then((t) => (e.trace = t));
    }
    if (d < 11 && e.trace) e.play = (e.play + dt) % (TRACE_SEC + 2);
    if (d < TOUCH && !onlineState.foe && !done('d' + e.id) && !onlineState.vows.some((v) => v.id === e.id)) touch(e);
  }
  if (onlineState.foe?.m.dead) avenged(onlineState.foe.id);
  for (const v of onlineState.vows) if (v.m.dead) avenged(v.id);
  onlineState.vows = onlineState.vows.filter((v) => !v.m.dead);
  // 初めに読めなかった時も、同じ階にいる間に、ときどき読み直す（間をあけるのは loadWorld の側）
  if (onlineState.consent && !onlineState.world && !onlineState.loadingWorld && clock.gameTimeSeconds % 5 < dt)
    void loadWorld(adventure.week);
  setNear(onlineState.notes.find((n) => Math.hypot(n.x - player.x, n.z - player.z) < READ) ?? null);
}
/** 光が散る（見た目だけ） */
const burst = (x: number, z: number, c: readonly [number, number, number], n: number): void =>
  look(() => {
    for (let q = 0; q < n; q++) {
      const a = visualRandom() * 6.28,
        v = 0.4 + visualRandom() * 1.1;
      spawn(
        x,
        0.3 + visualRandom() * 0.5,
        z,
        Math.cos(a) * v,
        0.7 + visualRandom() * 1.2,
        Math.sin(a) * v,
        1.1,
        glyphIndex(q % 3 ? '.' : '*'),
        0.13,
        c[0],
        c[1],
        c[2],
        0,
      );
    }
  });
const EMBER_COL = [0.75, 1.5, 2.4] as const;

/** 残り火に触れた：初めてなら少しの経験。倒した物が生き物なら仇が現れ、そうでなければ遺した物を受け取る */
function touch(e: HereEmber): void {
  if (!done('l' + e.id)) {
    mark('l' + e.id);
    sChime(e.x, e.z, 0.4);
    burst(e.x, e.z, EMBER_COL, 22);
    gainExp(Math.max(1, Math.round(expNeed(adventure.progress.n) * 0.08)));
  }
  const real = loneHere(e.by);
  if (real) {
    onlineState.vows.push({ m: real, id: e.id });
    msg(say`<b style="color:${cssOf(real.ty.col)}">${real.ty.ch}</b>仇は、この階の${real.ty.name}。討てば、残り火も報われる。`);
    return;
  }
  // 王の影は、まだ立ち上がっていないだけなので、済ませずに待つ
  if (e.by === 'final') return;
  const ty = foeType(e.by),
    cell = ty ? foeCell(e) : undefined;
  if (!ty || cell === undefined) {
    mark('d' + e.id);
    if (!gift(e)) msg(say('<b style="color:#8fd0ff">*</b>残り火が、手の中でふっと温かくなった。'));
    return;
  }
  const m = makeMonster(
    { key: e.by, cx: cell % MAP_WIDTH, cz: (cell / MAP_WIDTH) | 0, g: -1, lead: true },
    keyedRand('foe', levelSeed(), e.id),
  );
  // 体力の多い物は、影として出す（出会うつもりの無い所で、同じ強さの物とは戦わせない）
  if ((m.maxHp ?? 0) > 60) m.hp = m.maxHp = Math.max(20, Math.round((m.maxHp ?? 60) * 0.3));
  m.sleep = false;
  // 出会った時の一言は出さない（下の「仇が現れた」に代える）
  m.woke = m.noticed = m.seen = true;
  m.aware = 1.25;
  m.alert = 1;
  currentLocation.monsters.push(m);
  onlineState.foe = { m, id: e.id };
  sPortal();
  burst(m.x, m.z, [2.4, 0.7, 0.5], 30);
  vfx.shake = Math.max(vfx.shake, 0.2);
  msg(say`<b style="color:${cssOf(ty.col)}">${ty.ch}</b>残り火の仇、${ty.name}が現れた。`);
}
/** 仇の出る所：残り火から2から4マスの、見通せる床 */
function foeCell(e: HereEmber): number | undefined {
  const level = currentLevel(),
    cx = e.cell % MAP_WIDTH,
    cz = (e.cell / MAP_WIDTH) | 0,
    list: number[] = [];
  const open = (x: number, z: number): boolean =>
    level.tile[z * MAP_WIDTH + x] === TILE_FLOOR && !level.liquid[z * MAP_WIDTH + x] && !level.solid.has(z * MAP_WIDTH + x);
  for (let z = cz - 4; z <= cz + 4; z++)
    for (let x = cx - 4; x <= cx + 4; x++) {
      const r = Math.hypot(x - cx, z - cz);
      if (r < 2 || r > 4.2 || x < 1 || z < 1 || x >= MAP_WIDTH - 1 || !open(x, z)) continue;
      const n = Math.ceil(r * 2);
      let clear = true;
      for (let q = 1; q < n && clear; q++) clear = open(Math.round(cx + ((x - cx) * q) / n), Math.round(cz + ((z - cz) * q) / n));
      if (clear) list.push(z * MAP_WIDTH + x);
    }
  return list.length ? nth(list, Math.floor(keyedRand('foe at', levelSeed(), e.id)() * list.length)) : undefined;
}
/** 遺した物を受け取る（1つの場所で1つだけ。無ければ false） */
function gift(e: HereEmber): boolean {
  const k = 'g' + placeName();
  if (!e.gift || !okGift(e.gift) || done(k)) return false;
  mark(k);
  const ru = makeRune(e.gift);
  msg(say('<b style="color:#8fd0ff">*</b>遺された物を受け取った。'));
  takeRune(ru);
  return true;
}
/** 仇を討った：遺した物か、多めの経験。傷も少し癒える。討たれた人に知らせる */
function avenged(id: number): void {
  if (onlineState.foe?.id === id) onlineState.foe = null;
  mark('d' + id);
  const e = onlineState.embers.find((o) => o.id === id);
  if (!e) return;
  e.avenged++;
  sendMark('avenge', id);
  sHeal(e.x, e.z);
  burst(e.x, e.z, [2.4, 1.9, 0.9], 40);
  msg(say('<b style="color:#ffe3a0">*</b>仇を討った。残り火が、明るく燃え上がった。'));
  player.hp = Math.min(adventure.maxHp, player.hp + adventure.maxHp * 0.15);
  if (!gift(e)) gainExp(Math.max(2, Math.round(expNeed(adventure.progress.n) * 0.2)));
  renderStatus();
}

/** 足元の書き置きを変え、指の［助かった］を出し入れする */
function setNear(n: HereNote | null): void {
  onlineState.nearbyNote = n;
  const b = document.getElementById('thankB'),
    hide = !n || n.mine || done('t' + n.id);
  if (b && b.hidden !== hide) b.hidden = hide;
}
/** 足元の書き置きに「助かった」を付ける（自分の物と、もう付けた物には付かない） */
export function thankNote(): void {
  const n = onlineState.nearbyNote;
  if (!n || n.mine || done('t' + n.id) || adventure.dead) return;
  mark('t' + n.id);
  n.thanks++;
  sendMark('thank', n.id);
  sChime(n.x, n.z, 0.35);
  burst(n.x, n.z, [2.2, 1.7, 0.8], 14);
  setNear(n);
  // 見た時の説明を、すぐ書き直す
  ui.lookHTML = '';
}
/** 見た時の説明：残り火 */
export function emberLine(e: HereEmber): string {
  const ty = typeOf(e.by),
    how = { '@fire': say('炎'), '@blast': say('爆発'), '@fall': say('落下'), '@rock': say('落石') }[e.by],
    who = ty
      ? say`Lv${e.lv} の誰かが、${ty.name}に倒された`
      : e.by === 'final'
        ? say`Lv${e.lv} の誰かが、王の影に倒された`
        : how
          ? say`Lv${e.lv} の誰かが、${how}で命を落とした`
          : say`Lv${e.lv} の誰かが、ここで命を落とした`,
    now = done('d' + e.id)
      ? say('静かに燃えている')
      : onlineState.foe?.id === e.id || onlineState.vows.some((v) => v.id === e.id)
        ? say('仇はまだ立っている')
        : lone(e.by) && (e.by === 'final' || loneHere(e.by))
          ? say('触れると、仇討ちを誓う')
          : foeType(e.by)
            ? say('触れると、仇が現れる')
            : say('触れると、温もりが残る');
  return lookLine('*', [0.55, 0.82, 1], say('残り火'), `${who}　${now}${e.avenged ? say`　討たれた仇 ${e.avenged}` : ''}`);
}
/** 見た時の説明：書き置き */
export function noteLine(n: HereNote): string {
  const own = n.mine
    ? say('自分の書き置き')
    : done('t' + n.id)
      ? say('「助かった」を付けた')
      : byInput(say('[F] 助かった'), say('［助かった］'), say`[${padKey('X')}] 助かった`);
  return lookLine('=', [1, 0.85, 0.55], noteText(n.t, n.w), `${n.thanks ? say`助かった人 ${n.thanks}` + '　' : ''}${own}`);
}

/** 残り火・書き置き・幻を描く（26 m より遠い物は描かない） */
export function drawEchoes(t: number): void {
  if (adventure.week === undefined) return;
  for (const n of onlineState.notes) {
    const d = Math.hypot(n.x - player.x, n.z - player.z);
    if (d > 26) continue;
    // 床に光る3行の文字。「助かった」が多いほど明るい
    const b = (d < READ ? 1.5 : 0.8) * (0.85 + 0.15 * Math.sin(t * 1.6 + n.id)) * Math.min(1.6, 1 + n.thanks * 0.06);
    for (let r = 0; r < 3; r++)
      for (let k = 0; k < 4 - (r % 2); k++)
        addDynamicGlyph(
          n.x + (k - 1.5 + (r % 2) * 0.5) * 0.17,
          0.04,
          n.z + (r - 1) * 0.2,
          glyphIndex('=-~'[(k + r + n.id) % 3] ?? '='),
          0.17,
          b,
          0.8 * b,
          0.42 * b,
          1,
          0,
        );
  }
  for (const e of onlineState.embers) {
    const d = Math.hypot(e.x - player.x, e.z - player.z);
    if (d > 26) continue;
    const calm = done('d' + e.id),
      k = calm ? 0.45 : 1,
      f = 0.85 + 0.15 * Math.sin(t * 7 + e.id) * Math.sin(t * 3.1);
    // 遠くからでも気づけるように、火の粉が1つ、ゆっくり昇る
    const up = (t * 0.35 + e.id * 0.37) % 1;
    if (!calm)
      addDynamicGlyph(
        e.x + Math.sin(up * 9 + e.id) * 0.12,
        0.7 + up * 1.7,
        e.z + Math.cos(up * 7) * 0.12,
        glyphIndex('*'),
        0.2,
        1.0 * (1 - up),
        1.9 * (1 - up),
        3.0 * (1 - up),
        0,
        0,
      );
    // 小さな青い火：下ほど広く明るい
    for (let q = 0; q < 9; q++) {
      const y = q / 9,
        a = q * 2.4 + t * 1.3,
        rr = 0.24 * (1 - y) * f;
      addDynamicGlyph(
        e.x + Math.cos(a) * rr,
        0.12 + y * 0.82 * f,
        e.z + Math.sin(a) * rr,
        glyphIndex(q < 4 ? '*' : q < 7 ? "'" : '.'),
        0.29 - y * 0.12,
        (0.7 + 0.6 * (1 - y)) * k,
        (1.3 + 0.6 * (1 - y)) * k,
        2.9 * k,
        0,
        0,
      );
    }
    addDynamicGlyph(e.x, 0.05, e.z, glyphIndex('o'), 0.46, 0.25 * k, 0.5 * k, 0.9 * k, 1, 0);
    if (e.trace && d < 13) drawGhost(e, t);
  }
}
/** 幻の灯りが、倒れた所で床へ落ちて残り火になるまでの秒 */
const FALL_SEC = 0.9;
/**
 * 最期の幻：手元の灯りが足跡の上を進み、放った攻撃の筋・爆発の輪・受けた一撃を順に出し、終わりに床へ落ちて残り火に重なる。
 * 人の形は出さない（灯りと足跡だけ）
 */
function drawGhost(e: HereEmber, t: number): void {
  const T = must(e.trace, '最期の跡'),
    now = e.play,
    steps = T.p.length / 2,
    // 足どりの最後が、倒れた時（TRACE_SEC の所）になるように並べる
    t0 = TRACE_SEC - steps * STEP_SEC;
  for (let i = 0; i < steps; i++) {
    const age = now - (t0 + i * STEP_SEC);
    if (age < 0 || age > 4) continue;
    const x = nth(T.p, i * 2) / 10,
      z = nth(T.p, i * 2 + 1) / 10,
      b = (age < 0.3 ? 1.8 : 1.1) * (1 - age / 4),
      px = i ? nth(T.p, i * 2 - 2) / 10 : x,
      pz = i ? nth(T.p, i * 2 - 1) / 10 : z,
      yaw = Math.atan2(x - px, z - pz),
      s = i % 2 ? 0.12 : -0.12;
    addDynamicGlyph(
      x + Math.cos(yaw) * s,
      0.04,
      z - Math.sin(yaw) * s,
      glyphIndex(age < 0.3 ? 'o' : '0'),
      0.3,
      0.5 * b,
      1.0 * b,
      1.9 * b,
      1,
      yaw,
    );
  }
  ghostLamp(T.p, steps, now - t0, e);
  for (let i = 0; i < T.a.length; i += 7) {
    const age = now - (TRACE_SEC - nth(T.a, i) / 100);
    if (age < 0 || age > 0.7) continue;
    const kind = nth(T.a, i + 1),
      [x, z, x2, z2] = [2, 3, 4, 5].map((q) => nth(T.a, i + q) / 10),
      c = nth(T.a, i + 6),
      f = 1 - age / 0.7,
      // 元の色に、青白さを混ぜる
      col = [(c >> 8) & 15, (c >> 4) & 15, c & 15].map((v, q) => ((v / 15) * 0.7 + nth([0.15, 0.25, 0.4], q)) * 1.5 * f);
    ghostAct(kind, [x ?? 0, z ?? 0, x2 ?? 0, z2 ?? 0], age / 0.7, col, t);
  }
}
/** 幻の灯り：足どり p の、始まりから now 秒の所。後ろに短い尾を引く。足どりが終わると、残り火 e へ落ちる */
function ghostLamp(p: readonly number[], steps: number, now: number, e: HereEmber): void {
  const end = (steps - 1) * STEP_SEC;
  if (now < 0 || now > end + FALL_SEC || steps < 2) return;
  for (let q = 0; q < 7; q++) {
    const at = Math.max(0, now - q * 0.09),
      i = Math.min(steps - 1, at / STEP_SEC),
      i0 = Math.min(steps - 2, Math.floor(i)),
      k = i - i0,
      drop = clamp((at - end) / FALL_SEC, 0, 1),
      x = ((nth(p, i0 * 2) * (1 - k) + nth(p, i0 * 2 + 2) * k) / 10) * (1 - drop) + e.x * drop,
      z = ((nth(p, i0 * 2 + 1) * (1 - k) + nth(p, i0 * 2 + 3) * k) / 10) * (1 - drop) + e.z * drop,
      y = 1.05 + 0.05 * Math.sin(at * 12) - 0.75 * drop * drop,
      b = (1 - q / 7) ** 2 * Math.min(1, now * 3);
    addDynamicGlyph(x, y, z, glyphIndex(q ? (q < 4 ? '*' : '.') : 'o'), q ? 0.22 - q * 0.015 : 0.3, 0.9 * b, 1.7 * b, 2.8 * b);
  }
}
function ghostAct(kind: number, [x, z, x2, z2]: [number, number, number, number], k: number, col: number[], t: number): void {
  const [r, g, b] = [col[0] ?? 0, col[1] ?? 0, col[2] ?? 0];
  if (kind === ACT.blast) {
    const R = 0.4 + 1.8 * k;
    for (let q = 0; q < 14; q++) {
      const a = (q / 14) * 6.283 + t * 0.4;
      addDynamicGlyph(x + Math.cos(a) * R, 0.35, z + Math.sin(a) * R, glyphIndex(q % 2 ? '*' : '+'), 0.22, r, g, b, 0, 0);
    }
    return;
  }
  if (kind === ACT.kill) {
    for (let q = 0; q < 6; q++)
      addDynamicGlyph(x, 0.3 + q * 0.28 + k * 0.5, z, glyphIndex('|'), 0.22, 1.2 * (1 - k), 1.3 * (1 - k), 1.6 * (1 - k), 0, 0);
    return;
  }
  // 攻撃の筋：放った物は先へ走り、敵の攻撃は赤く、受けた所へ走る
  const foe = kind === ACT.foe,
    n = 16;
  for (let q = 0; q < n; q++) {
    const u = q / (n - 1),
      lit = Math.max(0, 1 - Math.abs(u - k * 1.4) * 2.2);
    if (lit <= 0) continue;
    addDynamicGlyph(
      x + (x2 - x) * u,
      1.0,
      z + (z2 - z) * u,
      glyphIndex(foe ? '/' : '-'),
      0.3,
      (foe ? 1.9 : r) * lit,
      (foe ? 0.45 : g) * lit,
      (foe ? 0.4 : b) * lit,
      0,
      0,
    );
  }
}

// ---- 残す
/** 死因の文から、倒した物（生き物の種類の記号か、@ で始まる死因）を決める */
export function killerOf(cause: string): string {
  const fixed: Record<string, string> = { 炎: '@fire', 爆炎: '@fire', 爆発: '@blast', 落下の衝撃: '@fall', 落石: '@rock' };
  if (Object.hasOwn(fixed, cause)) return must(fixed[cause], '死因');
  // 「名前」か「名前の技」で始まる。名前が、ほかの名前の頭と同じ事があるので、長い名前から比べる
  const hit = Object.entries(MONSTER_TYPES)
    .filter(([k, ty]) => okKiller(k) && !k.startsWith('__') && cause.startsWith(ty.name))
    .sort((a, b) => b[1].name.length - a[1].name.length)[0];
  return hit ? hit[0] : '@?';
}
/** 遺す物：手の枠・体の枠・袋の順に、初めの、武器でないルーンの種類 */
function giftType(): string {
  const H = gear.hands;
  if (!H) return '';
  const all = [...H.R.slots, ...H.L.slots, H.B.b0, H.B.b1, ...gear.bag];
  return all.find((r) => r && okGift(r.type) && Object.hasOwn(RUNE_DEF, r.type))?.type ?? '';
}
const spot = (): { week: number; place: string; h: number; cell: number } => ({
  week: must(adventure.week, '同じ世界の週'),
  place: placeName(),
  h: onlineState.shape,
  cell: Math.floor(player.z / CELL) * MAP_WIDTH + Math.floor(player.x / CELL),
});
/** 倒れた時：残り火を残す（つながっていなければ、次につながった時に送る） */
export function leaveEmber(cause: string): void {
  if (adventure.week === undefined || ui.gallery) return;
  sendEmber({ ...spot(), by: killerOf(cause), gift: giftType(), lv: Math.min(99, adventure.progress.n), trace: tracePack() });
}
/** 書き置きを残せるか（同じ世界で、つないでいる時） */
export const canNote = (): boolean => adventure.week !== undefined && onlineState.consent === true && !adventure.dead && !ui.gallery;
/** 足元に書き置きを残す（同じ場所の、前の自分の物は置きかわる） */
export function leaveNote(): void {
  if (!canNote()) return;
  const s = spot(),
    { t, w } = onlineState.noteDraft;
  sendNote({ ...s, t, w });
  const n = { id: -Math.max(1, Math.round(clock.gameTimeSeconds * 1000)), ...s, t, w, thanks: 0, mine: true };
  onlineState.notes = onlineState.notes.filter((o) => !o.mine);
  onlineState.notes.push({ ...n, x: player.x, z: player.z });
  // 階を出て戻っても残るように、読んである世界にも入れる
  if (onlineState.world) onlineState.world.notes = [...onlineState.world.notes.filter((o) => !o.mine || o.place !== s.place), n];
  sChime(player.x, player.z, 0.3);
  burst(player.x, player.z, [2.2, 1.7, 0.8], 12);
  msg(say`<b style="color:#ffd98c">=</b>書き置きを残した：${noteText(t, w)}`);
}
