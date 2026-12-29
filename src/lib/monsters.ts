import { offerGuide, shopCalls, underfoot } from './street-guide.ts';
import { lookup, must, nth } from './array.ts';
import { banner, bannerTop } from './banner.ts';
import { actStep } from './acts.ts';
import { hittable, losClear, surfaced } from './aim.ts';
import { sHowl, sBubble, sChime, sRumble, sSplash } from './audio.ts';
import { buildForm } from './bodies/build.ts';
import { css } from './color.ts';
import { shotPillar } from './occlusion.ts';
import { canIdentify } from './cover.ts';
import { LORD_HP, type MonsterType, MSTAT, MONSTER_TYPES } from './creatures.ts';
import type { Spawn } from './generate.ts';
import { say, sayTitle } from './lang.ts';
import { levelSeed } from './levels.ts';
import { msg } from './log.ts';
import { monsterName } from './names.ts';
import { keyedRand, look, visualRandom, pickVisual, soundRandom, withVisualRand } from './random.ts';
import { currentLevel, type Mob, adventure, blaze, clock, currentLocation, player, stealth, ui, vfx } from './state.ts';
import { EEL_LEAP, eelAbove, eelLift } from './moves.ts';
import { habitatFloor } from './routes.ts';
import { trialOn } from './unlocks.ts';
import { CELL, CARDINAL_DIRECTIONS, MAP_WIDTH, CELL_COUNT, SF_LUMEN, TILE_FLOOR, cellCenter, SF_BRIM, TILE_WALL } from './world.ts';
import { glyphIndex } from './glyphs.ts';
import { brimFlare, ignite, splash, tallAt, trample, updateCritter } from './ground.ts';
import { ceilAt } from './lightmap.ts';
import { clamp } from './rng.ts';
import { beastAwake, flyOpen, onNoticed } from './status.ts';
import { lerpAngle } from './math.ts';
import { RISE_T, monsterStrike } from './combat.ts';
import { reassemble, release } from './debris.ts';
import { shooterStep } from './foeshots.ts';
import { spawn } from './particles.ts';

/** 加護 k の今の段（取っていなければ 0） */
export const blessingLevel = (k: string): number => adventure.progress.bless[k] || 0;

/**
 * 生き物 m の強さ [体力, 最小のダメージ, 最大のダメージ, 攻撃の間の秒]。種類 key（主は元にした種類 sk）で表を引く（無ければ並の強さ）。
 * 試練「猛り」（fury）では、体力とダメージが 1.3 倍
 */
export const statOf = (m: { ty: MonsterType; key: string }): readonly number[] => {
  const st = MSTAT[m.ty.sk || m.key] || ([12, 2, 5, 1.2] as const);
  return trialOn('fury') ? [st[0] * 1.3, st[1] * 1.3, st[2] * 1.3, st[3]] : st;
};

// 個体ごとに乱数列を分け、他の敵の演出で初期状態や初めて描く姿が変わるのを防ぐ。
export function makeMonster(s: Spawn, rnd?: () => number): Mob {
  const seq = rnd ? -1 : currentLocation.nextMonsterSequence++;
  const r = rnd ?? keyedRand('mob', levelSeed(), seq);
  return withVisualRand(r, () => newMonster(s, r, seq));
}

/** 生き物を作る中身（makeMonster が、見た目の乱数を rnd にして呼ぶ。ゴーレムは部屋の中に見回りの道を作る。強い個体は体力が 2.5 倍、剣を操る者は剣を3本持つ） */
function newMonster(s: Spawn, rnd: () => number, seq: number): Mob {
  const ty = lookup(MONSTER_TYPES, s.key);
  if (ty && ty.golem && !s.route && currentLocation.level && currentLocation.level.roomOf) {
    const r =
      (currentLocation.level.roomOf[s.cz * MAP_WIDTH + s.cx] ?? NaN) >= 0
        ? nth(currentLocation.level.rooms, must(currentLocation.level.roomOf[s.cz * MAP_WIDTH + s.cx], '部屋の番号'))
        : null;
    if (r && r.cells.length > 12) {
      const pts = [];
      for (let k = 0; k < 4; k++) {
        const c = nth(r.cells, Math.floor(visualRandom() * r.cells.length));
        if (currentLocation.level.tile[c] === TILE_FLOOR && !currentLocation.level.liquid[c] && !currentLocation.level.solid.has(c))
          pts.push(c);
      }
      s.route = pts;
    }
  }
  const m: Mob = {
    home: s.home,
    route: s.route,
    ri: 0,
    camp: s.camp,
    ty,
    key: s.key,
    x: (s.cx + 0.5) * CELL,
    z: (s.cz + 0.5) * CELL,
    cx: s.cx,
    cz: s.cz,
    tx: s.cx,
    tz: s.cz,
    dir: [0, 0],
    yaw: visualRandom() * 6.28,
    dirYaw: visualRandom() * 6.28,
    wait: visualRandom() * 2,
    alert: 0,
    seen: false,
    visible: false,
    walk: visualRandom() * 10,
    moving: 0,
    ph: visualRandom() * 100,
    form: [],
    acc: 0,
    glow: 1,
    y: 0,
    g: s.g,
    isLead: s.lead,
    leader: null,
    dead: false,
    aware: 0,
    noticed: false,
    sleep: false,
    mark: 0,
    surf: 0,
    surfT: 2 + visualRandom() * 6,
    vx: 0,
    vz: 0,
    vy: 0,
    fy: 1.8,
    flitT: 0,
    rnd,
    seq,
  };
  if (ty.form === 'eel') m.y = -0.6;
  if (ty.critter === 'mimic') {
    m.hidden = true;
  }
  if (ty.critter === 'shrieker') m.anchor = s.cz * MAP_WIDTH + s.cx;
  initMonsterLife(m);
  // 形は、遊びに効く初めの値（待つ秒・水面に出る間・攻撃の間など）を全部引いた後に作る。形を作り直して引く回数が変わっても、遊びがずれないように
  m.form = buildForm(ty);
  if (s.elite) {
    m.maxHp = Math.round((m.maxHp ?? NaN) * 2.5);
    m.hp = m.maxHp;
    m.elite = true;
  }
  if (ty.conj) {
    m.blades = [0, 1, 2].map((k) => ({ a: k * 2.094, x: m.x, y: 1.5, z: m.z }));
    m.bladeMsg = false;
  }
  return m;
}

/** 生き物の体力（主は LORD_HP の値。無ければ元の 1.5 倍）と、近接の攻撃の間・溜めを初めの値にする */
export function initMonsterLife(m: Mob): void {
  const st = statOf(m);
  m.maxHp = m.ty.boss ? (m.key === 'lord' && LORD_HP[m.ty.sk ?? '']) || Math.round(nth(st, 0) * 1.5) : nth(st, 0);
  m.hp = m.maxHp;
  m.atkCd = 0.5 + visualRandom();
  m.wind = 0;
}
/** マス i が燃えているか */
export const fireAt = (i: number): boolean => i >= 0 && i < CELL_COUNT && (blaze.fire[i] ?? NaN) > 0.1;
/** マス cx・cz から r マス以内（上下左右・斜めの遠い方で数える）で、一番近い燃えているマス（無ければ -1） */
export function fireNear(cx: number, cz: number, r: number): number {
  let best = -1,
    bd = 1e9;
  for (const i of blaze.burning) {
    if ((blaze.fire[i] ?? NaN) <= 0.1) continue;
    const dx = (i % MAP_WIDTH) - cx,
      dz = ((i / MAP_WIDTH) | 0) - cz,
      d = Math.max(Math.abs(dx), Math.abs(dz));
    if (d <= r && d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}
/** canStep が読む生き物の欄（墓の霊を立たせる所を探す時は、種類の form だけを持つ仮の物を渡す） */
export type Stepper = { ty: Pick<MonsterType, 'habitat' | 'critter' | 'aquatic' | 'form'>; home?: number | undefined };
/**
 * 生き物 m がマス i に歩いて行けるか。火（溶岩に住む物は平気）・守りの印（小さな生き物は平気）・閉じた鉄格子・自分の部屋の外には行かない。
 * 住む所ごと：沼の物は沼だけ、深みの物は深い水だけ、両生の物は溶岩と沼のほか、溶岩の物は水のほか、水の物は水だけ、うなぎは深い水だけ、ほかは歩ける床だけ
 */
export const canStep = (m: Stepper, i: number): boolean =>
  (m.ty.habitat === 'lava' || !fireAt(i)) &&
  !(currentLevel().glyph && currentLevel().glyph[i] && !m.ty.critter) &&
  !(currentLevel().gate && must(currentLevel().gate, '鉄格子 gate').o < 0.7 && i === must(currentLevel().gate, '鉄格子 gate').cell) &&
  (m.home === undefined || currentLevel().roomOf[i] === m.home) &&
  habitatFloor(currentLevel(), m.ty, i);
/**
 * 生き物 m が、マス starts のどれかから上下左右に（canStep のマスを）歩いて、各マスへ何歩で行けるか（行けないマスと limit 歩より先は -1）。
 * 始めのマスは 0 歩（歩けるかは見ない）。掃除機と修復機が、行ける仕事を選び、仕事の所への道を選ぶのに使う
 */
export function walkSteps(m: Stepper, starts: readonly number[], limit: number): Int16Array {
  return stepMap(m, starts, limit);
}

function passable(m: Stepper, j: number, fly: boolean): boolean {
  return fly ? flyOpen(...cellCenter(j)) : canStep(m, j);
}

/** 戻り道だけ調べる時は、現在地に届いた所で終える。飛ぶ物だけは水や裂け目の上も通れる。 */
function stepMap(m: Stepper, starts: readonly number[], limit: number, until = -1, fly = false): Int16Array {
  const d = new Int16Array(CELL_COUNT).fill(-1),
    q: number[] = [];
  for (const s of starts)
    if (s >= 0 && s < CELL_COUNT && d[s] === -1) {
      d[s] = 0;
      q.push(s);
    }
  for (let h = 0; h < q.length; h++) {
    const c = nth(q, h),
      dc = d[c] ?? 0;
    if (c === until) break;
    if (dc >= limit) continue;
    const cx = c % MAP_WIDTH;
    for (const [dx, dz] of CARDINAL_DIRECTIONS) {
      if (cx + dx < 0 || cx + dx >= MAP_WIDTH) continue; // 行の端で回り込まない
      const j = c + dz * MAP_WIDTH + dx;
      if (j < 0 || j >= CELL_COUNT || d[j] !== -1) continue;
      if (!passable(m, j, fly)) continue;
      d[j] = dc + 1;
      q.push(j);
    }
  }
  return d;
}
/** 掃除機と修復機が、仕事を選ぶ・仕事の所へ歩く時に数える歩数の上限（掃除機は20、修復機は40） */
export const jobReach = (m: Stepper): number => (m.ty.critter === 'engineer' ? 40 : 20);
/** 掃除機と修復機が仕事をする所のマス（掃除機は仕事のマス、修復機は扉の両側のマス） */
export const jobCells = (m: Stepper, job: number): number[] => {
  if (m.ty.critter !== 'engineer') return [job];
  const d = nth(currentLevel().doors, job);
  return [d.i, d.j];
};
/** 火や閉じた格子を回り込み、歩数が減る方向へ進む。最短が複数あれば候補の順。 */
function nearer(m: Mob, opts: Mob['dir'][], steps: Int16Array): boolean {
  let shortest = CELL_COUNT;
  for (const d of opts) {
    const distance = nth(steps, (m.cz + d[1]) * MAP_WIDTH + m.cx + d[0]);
    if (distance < 0 || distance >= shortest) continue;
    shortest = distance;
    m.dir = d;
    m.tx = m.cx + d[0];
    m.tz = m.cz + d[1];
  }
  return shortest < CELL_COUNT;
}

// 封を解くために必ず倒す群れ。見失ったら、壁や閉じた鉄格子を回り込んで
// 階段の前の部屋に戻る。その中なら普段どおり歩く。相手の所在は参照しない。
function backToSeal(m: Mob): Mob['dir'] | undefined {
  if (m.noticed || m.g === undefined || m.g !== currentLevel().stairGuard) return;
  const end = currentLevel().stairs;
  if (end < 0) return;
  const here = m.cz * MAP_WIDTH + m.cx;
  // 持ち場にいる間はほとんどの場合、縦横を一度ずつ進むだけで着く。
  // 実際に通れるのを確かめた時だけ、全体の歩数表を作らずに済ませる。
  const dx = (end % MAP_WIDTH) - m.cx,
    dz = Math.floor(end / MAP_WIDTH) - m.cz,
    fly = !!m.ty.flier;
  const length = Math.abs(dx) + Math.abs(dz);
  if (length <= 4) {
    const clear = (first: number, n: number, second: number) => {
      let i = here;
      for (let k = 1; k < length; k++) {
        i += k <= n ? first : second;
        if (!passable(m, i, fly)) return false;
      }
      return true;
    };
    const ax = Math.sign(dx),
      az = Math.sign(dz) * MAP_WIDTH;
    if (clear(ax, Math.abs(dx), az) || (dx && dz && clear(az, Math.abs(dz), ax))) return;
  }
  const steps = stepMap(m, [end], CELL_COUNT, here, fly),
    d = nth(steps, here);
  if (d <= 4) return;
  return CARDINAL_DIRECTIONS.find(([dx, dz]) => m.cx + dx >= 0 && m.cx + dx < MAP_WIDTH && steps[here + dx + dz * MAP_WIDTH] === d - 1);
}

// 初めは主の間で待つ。静かな間が長い時は、入口へ向かう道の半ばと降り口の手前を交互に見回る。
// どちらの道も持ち場からの歩数で決める。見えていないプレイヤーの居場所や足跡は使わない。
function watchHall(m: Mob, camp: number, opts: Mob['dir'][]): boolean {
  const now = clock.gameTimeSeconds;
  const watch = (m.watch ??= { leave: now + 130, out: true, gate: false });
  if (now < watch.leave) return false;
  const l = currentLevel();
  const target = watch.out ? (watch.gate ? l.stairs : l.start) : camp;
  const steps = walkSteps(m, [target], CELL_COUNT);
  const left = nth(steps, m.cz * MAP_WIDTH + m.cx);
  const stop = !watch.out ? 1 : watch.gate ? 2 : Math.max(6, Math.ceil(nth(steps, camp) / 2));
  if (left > stop && nearer(m, opts, steps)) return true;
  if (watch.out) {
    watch.out = false;
    m.wait = 3;
    return true;
  }
  watch.gate = !watch.gate;
  watch.out = true;
  watch.leave = now + 22;
  return false;
}

/**
 * 生き物 m が次のマスに着いた時、次に向かうマスを選ぶ（ときどき立ち止まる）。近くに火があれば逃げる。
 * 向かう所は、気づいた敵ならプレイヤー、呼ばれた所、見回りの道、野営の火、猟犬なら匂い（光の猟犬は灯り）、群れの頭の順。無ければ、なるべくまっすぐ歩き回る
 */
export function chooseNext(m: Mob): void {
  if (m.ty.form !== 'eel' && !m.leader && m.ty.form !== 'bloat' && visualRandom() < 0.1) m.wait = 1 + visualRandom() * 3;
  const opts = [];
  for (const d of CARDINAL_DIRECTIONS) {
    const i = (m.cz + d[1]) * MAP_WIDTH + m.cx + d[0];
    if (canStep(m, i)) opts.push(d);
  }
  if (!opts.length) return;
  const fn = fireNear(m.cx, m.cz, 2);
  if (fn >= 0) {
    let best = nth(opts, 0),
      bd = -1;
    for (const d of opts) {
      const dd = Math.hypot(m.cx + d[0] - (fn % MAP_WIDTH), m.cz + d[1] - ((fn / MAP_WIDTH) | 0)) + visualRandom() * 0.3;
      if (dd > bd) {
        bd = dd;
        best = d;
      }
    }
    m.dir = best;
    m.tx = m.cx + best[0];
    m.tz = m.cz + best[1];
    m.flee = 1.6;
    if (canIdentify(m) && clock.gameTimeSeconds - ui.fleeMsgT > 6) {
      ui.fleeMsgT = clock.gameTimeSeconds;
      msg(say`<b style="color:${css(m.ty.col)}">${m.ty.ch}</b>${monsterName(m)}が炎から逃げ出した。`);
    }
    return;
  }
  let goal = null;
  if (m.noticed && hostile(m) && !((m.flee ?? NaN) > 0)) goal = [player.x, player.z];
  if (!goal && m.goal && clock.gameTimeSeconds < (m.goalT ?? NaN)) goal = m.goal;
  const back = !goal && backToSeal(m);
  if (back) {
    m.dir = back;
    m.tx = m.cx + back[0];
    m.tz = m.cz + back[1];
    return;
  }
  if (!goal && m.route && m.route.length && !m.noticed) {
    const rc = m.route[m.ri % m.route.length];
    if (rc === m.cz * MAP_WIDTH + m.cx) m.ri++;
    goal = cellCenter(nth(m.route, m.ri % m.route.length));
  }
  if (!goal && (m.camp ?? NaN) >= 0 && m.camp !== undefined && !m.noticed) {
    if (m.key === 'lord' && watchHall(m, m.camp, opts)) return;
    const [cx2, cz2] = cellCenter(m.camp);
    if (Math.hypot(cx2 - m.x, cz2 - m.z) > 3.2) goal = [cx2, cz2];
    else if (visualRandom() < 0.85) {
      m.wait = 2 + visualRandom() * 4;
      return;
    }
  }
  if (!goal && m.ty.hound && m.isLead && !m.noticed) {
    if (m.ty.hound === 'light' && !stealth.sneak && Math.hypot(player.x - m.x, player.z - m.z) < 22) goal = [player.x, player.z];
    else {
      const sd = houndScent(m);
      if (sd) {
        m.dir = sd;
        m.tx = m.cx + sd[0];
        m.tz = m.cz + sd[1];
        if (!m.tracked) {
          m.tracked = true;
          if (clock.gameTimeSeconds - (houndScent.msgT || -99) > 20) {
            houndScent.msgT = clock.gameTimeSeconds;
            if (canIdentify(m)) {
              msg(say`<b style="color:${css(m.ty.col)}">Z</b>どこかで${monsterName(m)}の群れが、あなたの匂いを嗅ぎつけた。`);
              sHowl(m.x, m.z);
            } else {
              msg(say('どこかで遠吠えがした。匂いをたどられている。'));
              sHowl(player.x, player.z);
            }
          }
        }
        return;
      }
    }
  }
  if (!goal && m.leader && !m.leader.dead) {
    const L = m.leader;
    if (Math.hypot(L.x - m.x, L.z - m.z) > 3.2) goal = [L.x, L.z];
    else if (visualRandom() < 0.5) {
      m.wait = 0.3 + visualRandom() * 0.8;
      return;
    }
  }
  if (m.ty.form === 'bloat' && m.noticed) goal = [player.x, player.z];
  // 撃つ生き物は間を保つ：近すぎると離れ、撃てる距離で見通せれば、その場で止まる
  if (m.ty.shooter && m.noticed && hostile(m)) {
    const dx = m.x - player.x,
      dz = m.z - player.z,
      d = Math.hypot(dx, dz) || 1;
    if (d < KEEP_NEAR) goal = [m.x + (dx / d) * 4, m.z + (dz / d) * 4];
    else if (d < KEEP_FAR && losClear(m.x, 1.4, m.z, player.x, 1.2, player.z)) {
      m.wait = 0.4 + visualRandom() * 0.4;
      return;
    }
  }
  // 追跡が切れた王は、プレイヤーの居場所を知らない。石柱を回り込み、三つの光の所に戻る。
  const throne = currentLocation.finalEncounter;
  if (!goal && !m.noticed && throne?.boss === m) {
    const { c0 } = throne;
    if (Math.abs(m.cx - (c0 % MAP_WIDTH)) + Math.abs(m.cz - Math.floor(c0 / MAP_WIDTH)) <= 1) {
      m.wait = 0.5;
      return;
    }
    if (nearer(m, opts, walkSteps(m, [c0], CELL_COUNT))) return;
  }
  if (goal) {
    let best = nth(opts, 0),
      bd = 1e9;
    for (const d of opts) {
      const x = (m.cx + d[0] + 0.5) * CELL,
        z = (m.cz + d[1] + 0.5) * CELL,
        dd = Math.hypot(x - nth(goal, 0), z - nth(goal, 1)) + visualRandom() * 0.6;
      if (dd < bd) {
        bd = dd;
        best = d;
      }
    }
    m.dir = best;
    m.tx = m.cx + best[0];
    m.tz = m.cz + best[1];
    return;
  }
  const fwd = opts.find((o) => o[0] === m.dir[0] && o[1] === m.dir[1]);
  const nrev = opts.filter((o) => !(o[0] === -m.dir[0] && o[1] === -m.dir[1]));
  const ch = fwd && visualRandom() < 0.6 ? fwd : nrev.length ? nth(nrev, Math.floor(visualRandom() * nrev.length)) : nth(opts, 0);
  m.dir = ch;
  m.tx = m.cx + ch[0];
  m.tz = m.cz + ch[1];
}
/** 撃つ生き物が保つ間（これより近いと離れ、これより近く見通せれば止まる） */
const KEEP_NEAR = 5,
  KEEP_FAR = 10;
/**
 * 掃除機・修復機 m が仕事の所へ向かう、歩数が一番少ない隣の向き（opts から選ぶ。歩数が同じなら opts の順）。仕事が無ければ null。
 * 仕事がもう済んでいるか（ほかの物が先に片付けた）、仕事の所へもう行けなければ（火が回った・鉄格子が閉じた・吹き飛ばされたなど）、
 * 仕事を手放し（仕事をした秒も 0 に戻す）、null（次に探す時に選び直す）
 */
function jobStep(m: Mob, opts: readonly (readonly [number, number])[]): readonly [number, number] | null {
  if ((m.ty.critter !== 'cleaner' && m.ty.critter !== 'engineer') || m.job === undefined || m.job < 0) return null;
  const drop = (): null => {
    m.job = -1;
    m.work = 0;
    return null;
  };
  // ほかの物が先に片付けた・作り直した仕事は、着く前に手放す
  if (m.ty.critter === 'engineer' ? !nth(currentLevel().doors, m.job).gone : !blaze.burnt[m.job]) return drop();
  const steps = walkSteps(
    m,
    jobCells(m, m.job).filter((i) => canStep(m, i)),
    jobReach(m),
  );
  let best = null,
    bd = 1e9;
  for (const d of opts) {
    const s = steps[(m.cz + d[1]) * MAP_WIDTH + m.cx + d[0]] ?? -1;
    if (s >= 0 && s < bd) {
      bd = s;
      best = d;
    }
  }
  return best ?? drop();
}
/** 叫ぶ生き物が、生まれたマスから離れてよいマスの数（上下左右・斜めの遠い方で数える。眠る群れのそばの見張りから、遠くへ行かないように） */
export const SHRIEK_LEASH = 3;
/**
 * 小さな生き物 m が次のマスに着いた時、次に向かうマスを選ぶ。逃げる時はプレイヤーから遠く、掃除機・修復機は仕事の所へ道なりに、草を食べる物は光る苔へ、ほかはなるべくまっすぐ。
 * 叫ぶ物は、生まれたマスから SHRIEK_LEASH マスの中だけを歩く（外にいる時は、生まれたマスから遠ざからない向きへ）
 */
export function critterStep(m: Mob, away: boolean): void {
  const all = [];
  for (const d of CARDINAL_DIRECTIONS) {
    const i = (m.cz + d[1]) * MAP_WIDTH + m.cx + d[0];
    if (canStep(m, i)) all.push(d);
  }
  const a = m.anchor,
    off = (x: number, z: number): number =>
      a === undefined ? 0 : Math.max(Math.abs(x - (a % MAP_WIDTH)), Math.abs(z - ((a / MAP_WIDTH) | 0))),
    here0 = off(m.cx, m.cz),
    leashed = all.filter((d) => off(m.cx + d[0], m.cz + d[1]) <= Math.max(SHRIEK_LEASH, here0)),
    opts = leashed.length ? leashed : all;
  if (!opts.length) return;
  let ch = null;
  if (away) {
    let bd = -1;
    for (const d of opts) {
      const dd = Math.hypot((m.cx + d[0] + 0.5) * CELL - player.x, (m.cz + d[1] + 0.5) * CELL - player.z) + visualRandom() * 0.4;
      if (dd > bd) {
        bd = dd;
        ch = d;
      }
    }
  } else ch = jobStep(m, opts);
  if (!ch) {
    if (m.ty.critter === 'grazer') {
      const moss = opts.filter((d) => currentLevel().surface[(m.cz + d[1]) * MAP_WIDTH + m.cx + d[0]] === SF_LUMEN);
      ch =
        moss.length && visualRandom() < 0.8
          ? nth(moss, Math.floor(visualRandom() * moss.length))
          : nth(opts, Math.floor(visualRandom() * opts.length));
    } else {
      const fwd = opts.find((o) => o[0] === m.dir[0] && o[1] === m.dir[1]);
      const nrev = opts.filter((o) => !(o[0] === -m.dir[0] && o[1] === -m.dir[1]));
      ch = fwd && visualRandom() < 0.6 ? fwd : nrev.length ? nth(nrev, Math.floor(visualRandom() * nrev.length)) : nth(opts, 0);
    }
  }
  m.dir = must(ch, '向き ch');
  m.tx = m.cx + must(ch, '向き ch')[0];
  m.tz = m.cz + must(ch, '向き ch')[1];
}
/** 猟犬 m が追う向き：歩いて行ける隣のマスのうち、一番新しい匂い（40秒より古い物は追わない）。無ければ null。水は匂いを消す */
export function houndScent(m: Mob): readonly [number, number] | null {
  let best = null,
    bs = clock.gameTimeSeconds - 40;
  for (const d of CARDINAL_DIRECTIONS) {
    const i = (m.cz + d[1]) * MAP_WIDTH + m.cx + d[0];
    if (!canStep(m, i)) continue;
    if ((blaze.scent[i] ?? NaN) > 0 && (blaze.scent[i] ?? NaN) > bs) {
      bs = must(blaze.scent[i], '匂い');
      best = d;
    }
  } // 0 is a cell with no scent (in the first 40 s, bs is below 0)
  return best;
}
/**
 * 猟犬が匂いを嗅ぎつけた伝言を最後に出したゲームの時刻（関数の欄。20秒あける。chooseNext が読み書きする）。
 * 型だけの declare namespace で欄の型を付ける（組み立てで消える）
 */
export declare namespace houndScent {
  let msgT: number | undefined;
}
/** 生き物 m が敵か（小さな生き物・おとなしい物・監視の機械・膨れた物・死んだ物は敵ではない） */
export const hostile = (m: Mob): boolean => !m.ty.critter && !m.ty.peaceful && !m.ty.watcher && m.ty.form !== 'bloat' && !m.dead;
/** 生き物 m を攻撃の的にしてよいか（敵と、監視の機械・膨れた物・茸・正体を現した幻影） */
export const foe = (m: Mob): boolean =>
  hittable(m) && (hostile(m) || m.ty.watcher || m.ty.form === 'bloat' || m.ty.form === 'shroom' || (m.ty.critter === 'mimic' && !m.hidden));
/** 攻撃の的のうち、骨の山（骸骨兵が崩れている間）を除く。姿を確認して自動で狙う時は aimable を使う。骨の山も直撃と範囲の攻撃では打てる */
export const seekable = (m: Mob): boolean => foe(m) && m.down === undefined;
/** 種類 key の生き物を、マス cell に呼び出す（警戒していて、見た物として。階の生き物に足して返す） */
export function summon(key: string, cell: number): Mob {
  const m = makeMonster({ key, cx: cell % MAP_WIDTH, cz: (cell / MAP_WIDTH) | 0, g: -1, lead: true });
  m.alert = 1;
  m.seen = true;
  currentLocation.monsters.push(m);
  return m;
}
/**
 * 視界の中にいても、体が描かれない生き物か（プレイヤーまでの距離 dp）：見えない種類（襲う時と傷を受けた時は、姿が現れる。m.showT まで）・水に潜ったうなぎ（ひれも水の中）・
 * 深い水の中でまだ頭を出していない物（深みの主は頭だけはいつも見える）、
 * 沼に沈んだ生き物（浮かび上がって 0.25 を越えるまで）・3 より遠い茂みの中の生き物。updateMonster の m.visible と、
 * 目の慣れが、近くの生き物を明るさに数えるかに使う
 */
export const bodyUnseen = (m: Mob, dp: number): boolean =>
  (!!m.ty.invisible && !(clock.gameTimeSeconds < (m.showT ?? 0))) ||
  !surfaced(m) ||
  (m.ty.form === 'eel' && !eelAbove(m.surf)) ||
  (m.ty.habitat === 'bog' && !((m.rise || 0) > 0.25)) ||
  (tallAt(m.cz * MAP_WIDTH + m.cx) && dp > 3);
/**
 * 姿が変わる（人狼が、体力が半分を切って狼の姿に）：種類を変わる先の種類にし、体を作り直す（体力はそのまま）。その場で少し止まって吠え、
 * まわりの敵を起こす。体を作り直す乱数は、この生き物の鍵の乱数（keyedRand('shift'…)）なので、ほかの見た目の乱数はずれない
 */
export function shapeShift(m: Mob): void {
  const key = must(m.ty.shift, '変わる先 shift'),
    ty = lookup(MONSTER_TYPES, key),
    was = monsterName(m);
  m.key = key;
  m.ty = ty;
  m.form = withVisualRand(keyedRand('shift', levelSeed(), m.seq), () => buildForm(ty));
  m.wind = 0;
  m.wait = 0.8;
  m.atkCd = Math.max(m.atkCd ?? 0, 0.8);
  look(() => {
    for (let q = 0; q < 18; q++) {
      const a = visualRandom() * 6.28;
      spawn(
        m.x,
        m.y + 0.9,
        m.z,
        Math.cos(a) * 1.6,
        0.5 + visualRandom() * 1.2,
        Math.sin(a) * 1.6,
        0.6,
        glyphIndex(pickVisual(['"', ',', "'"])),
        0.12,
        ty.col[0],
        ty.col[1],
        ty.col[2],
        0,
      );
    }
  });
  vfx.shake = Math.max(vfx.shake, 0.22);
  if (canIdentify(m)) {
    sHowl(m.x, m.z);
    msg(say`<b style="color:${css(ty.col)}">${ty.ch}</b>${was}が天を仰いで吠え、狼の姿に変わった！`);
  } else {
    sHowl(player.x, player.z);
    msg(say('どこかで獣が吠えた。'));
  }
  // 吠え声で、まわりの敵が起きて気づく
  for (const o of currentLocation.monsters)
    if (o !== m && hostile(o) && Math.hypot(o.x - m.x, o.z - m.z) < 16) {
      o.sleep = false;
      o.aware = 1.25;
      if (!o.noticed) onNoticed(o);
    }
}
/** 骨の山（骸骨兵が崩れている間）：体は描かず、動かず、攻撃しない。時間が来たら組み上がり始め、組み上がったら体力の半分で立ち上がる */
function downStep(m: Mob, dt: number, inView: boolean): void {
  const left = must(m.down, '骨の山 m.down');
  m.visible = false;
  m.moving = 0;
  m.down = left - dt;
  if (left > RISE_T && m.down <= RISE_T && m.pile) reassemble(m.pile, RISE_T);
  if (m.down > 0) return;
  m.down = undefined;
  if (m.pile) release(m.pile);
  m.pile = null;
  m.risen = true;
  m.hp = Math.ceil((m.maxHp ?? NaN) / 2);
  m.wait = 0.4;
  m.atkCd = Math.max(m.atkCd ?? 0, 0.8);
  if (inView) {
    msg(say`<b style="color:${css(m.ty.col)}">${m.ty.ch}</b>骨が組み上がり、${monsterName(m)}が立ち上がった！`);
    sChime(m.x, m.z, 0.3);
  }
}
/**
 * 生き物の動き（毎フレーム）：沼と深みの物が姿を現す、見えるか、茂みと硫黄、小さな生き物、ノームの昔話、
 * 気づき（明るい所ほど遠くから）と眠りから覚める、飛ぶ物・待つ物・歩く物の動き、向きと歩き、うなぎ、膨れた物が弾ける、剣を操る者の剣、
 * 初めて見た時の伝言、近接の攻撃、重い足音、溶岩と火の猟犬の火、氷の猟犬、忘れられた獣、光の尾
 */
export function updateMonster(m: Mob, dt: number, t: number): void {
  const ty = m.ty,
    dxp = player.x - m.x,
    dzp = player.z - m.z,
    dp = Math.hypot(dxp, dzp);
  const cell = m.cz * MAP_WIDTH + m.cx;
  // 柱の脇からマスの端だけが見えても、その陰の相手の名前や予兆はまだ出さない。
  const inView =
    currentLocation.visibleCellStamps[cell] === currentLocation.fovStamp &&
    dp < 28 &&
    !shotPillar(player.x, player.eye, player.z, m.x, (m.y ?? 0) + (ty.flier ? 0 : 0.6 * ty.scale), m.z);
  if (m.down !== undefined) {
    downStep(m, dt, inView);
    return;
  }
  if (ty.habitat === 'bog' || ty.habitat === 'deep') {
    const tgt = dp < (ty.habitat === 'bog' ? 4 : 9) || m.noticed ? 1 : 0;
    m.rise = (m.rise || 0) + (tgt - (m.rise || 0)) * Math.min(1, dt * (tgt ? 1.4 : 0.5));
    if (ty.habitat === 'bog') {
      m.y = -0.9 + 0.9 * m.rise;
      look(() => {
        if (visualRandom() < dt * 3 && dp < 24)
          spawn(
            m.x + (visualRandom() - 0.5) * 1.2,
            0.06,
            m.z + (visualRandom() - 0.5) * 1.2,
            0,
            0.25,
            0,
            0.9,
            glyphIndex('o'),
            0.14,
            0.35,
            0.42,
            0.15,
            1,
          );
      });
      if (m.rise > 0.3 && !m.riseMsg && inView) {
        m.riseMsg = true;
        msg(say`<b style="color:${css(ty.col)}">B</b>沼が盛り上がり、${monsterName(m)}が姿を現した！`);
        sBubble(m.x, m.z, 0.5, false);
      }
    } else {
      m.y = -0.7;
      if (m.rise > 0.3 && !m.riseMsg && inView) {
        m.riseMsg = true;
        msg(say`<b style="color:${css(ty.col)}">K</b>水面が割れ、${monsterName(m)}の触手が立ち上がった！`);
        sSplash(0.5);
        vfx.shake = Math.max(vfx.shake, 0.2);
      }
    }
  }
  m.visible = inView && !bodyUnseen(m, dp);
  if (tallAt(cell) && !ty.flier && m.moving > 0.5 && visualRandom() < dt * 0.5) trample(cell);
  if (currentLevel().surface[cell] === SF_BRIM && !ty.flier && m.moving > 0.5) brimFlare(cell, false);
  if (ty.critter) {
    if (dp > 30 && !ty.critter.startsWith('clean') && ty.critter !== 'engineer') {
      m.visible = false;
      return;
    }
    updateCritter(m, dt, t, dp);
    return;
  }
  // perception (after Brogue's stealth): the brighter the spot you stand in, the farther away you can be noticed
  if (ty.peaceful) {
    m.aware = 0;
    m.noticed = false;
    m.sleep = false;
    if (dp < 2.4 && clock.gameTimeSeconds - (m.talkT || -99) > 14) {
      m.talkT = clock.gameTimeSeconds;
      const ru = nth(must(adventure.history).rulers, Math.floor(visualRandom() * must(adventure.history).rulers.length));
      const L = [
        say`昔々、この上には${must(adventure.history).civ.name}の都があったんだとさ。`,
        say`${ru.title}${ru.name}の巨像を見たかい？ 眼だけは、まだ光ってるんだ。`,
        say('溶岩の海の先には、何もない闇があるって話だ。'),
        say('灯りを絞って歩けば、獣にも見つからないよ。'),
        say('神殿の巻物は、近づくと勝手にしゃべるんだ。'),
        say`${must(adventure.history).beast}の話を聞くと、子どもたちは眠れなくなる。`,
        say('壁の彫刻を読んでごらん。この世界の昔話が刻んであるよ。'),
      ];
      // 昔話の抽選は従来どおり。姿の見えない相手や、壁を隔てた隣人は道を教えない。
      const tale = nth(L, Math.floor(visualRandom() * L.length));
      if (canIdentify(m) && losClear(player.x, player.eye, player.z, m.x, 0.7, m.z)) {
        const shop =
          ui.started && !currentLocation.transition
            ? offerGuide(currentLevel(), adventure.runSeed, underfoot(player.x, player.z), adventure.runState.trades)
            : undefined;
        msg(
          say`<b style="color:${css(ty.col)}">G</b><span style="color:${css(ty.col)}">ノーム</span>「${shop ? say(shopCalls[shop]) : tale}」`,
        );
      }
    }
  } else if (ty.form !== 'eel' || eelAbove(m.surf)) {
    const sr = ui.started ? stealth.range * (m.sleep ? 0.5 : 1) : 0;
    if (inView && dp < sr) {
      const rate = (1 - dp / sr) * 2.2 + 0.35;
      m.aware = Math.min(1.25, m.aware + dt * rate * (m.sleep ? 0.35 : 1));
    } else m.aware = Math.max(0, m.aware - dt * (m.noticed ? 0.12 : 0.2));
  }
  if (m.sleep && m.aware > 0.35) {
    m.sleep = false;
    m.wait = 0.6;
  }
  if (!m.noticed && m.aware >= 1) onNoticed(m);
  if (m.noticed && m.aware < 0.55) m.noticed = false;
  m.alert += ((m.noticed ? 1 : m.aware > 0.35 ? 0.35 : 0) - m.alert) * Math.min(1, dt * 3);
  let moving = 0;
  if (m.sleep) {
    moving = 0;
  } else if (m.hold) {
    moving = m.hold.walk ? 1 : 0;
  } else if (m.act) {
    moving = m.act.phase === 'go' ? 1 : 0; // 技の間は歩かない（飛びかかり・突進は actStep が動かす）
  } else if (ty.flier) {
    // erratic flight: picks a new heading every fraction of a second; circles the player once it notices them
    m.flitT -= dt;
    if (m.flitT <= 0) {
      m.flitT = 0.25 + visualRandom() * 0.5;
      const a = visualRandom() * 6.28;
      const back = backToSeal(m),
        tx = back ? (m.cx + back[0] + 0.5) * CELL : m.noticed ? player.x + Math.cos(a) * 2.5 : m.x + Math.cos(a) * 3,
        tz = back ? (m.cz + back[1] + 0.5) * CELL : m.noticed ? player.z + Math.sin(a) * 2.5 : m.z + Math.sin(a) * 3;
      const dx = tx - m.x,
        dz = tz - m.z,
        d = Math.hypot(dx, dz) || 1,
        sp = ty.speed * (0.6 + visualRandom() * 0.6);
      m.vx = (dx / d) * sp;
      m.vz = (dz / d) * sp;
      m.vy = (visualRandom() - 0.5) * 1.6;
    }
    {
      const fn = fireNear(m.cx, m.cz, 1);
      if (fn >= 0) {
        const ax = m.x - ((fn % MAP_WIDTH) + 0.5) * CELL,
          az = m.z - (((fn / MAP_WIDTH) | 0) + 0.5) * CELL,
          al = Math.hypot(ax, az) || 1;
        m.vx = (ax / al) * ty.speed;
        m.vz = (az / al) * ty.speed;
      }
    }
    const nx = m.x + m.vx * dt,
      nz = m.z + m.vz * dt;
    if (flyOpen(nx, m.z)) m.x = nx;
    else m.vx *= -1;
    if (flyOpen(m.x, nz)) m.z = nz;
    else m.vz *= -1;
    m.fy = clamp(m.fy + m.vy * dt, 1.0, Math.max(1.2, Math.min(3.0, (ceilAt(m.x, m.z) ?? NaN) - 0.4)));
    m.y = m.fy;
    m.cx = Math.floor(m.x / CELL);
    m.cz = Math.floor(m.z / CELL);
    moving = 1;
    m.dirYaw = Math.atan2(m.vx, m.vz);
  } else if (m.wait > 0) {
    m.wait -= dt;
    if (fireNear(m.cx, m.cz, 2) >= 0) m.wait = 0;
  } else {
    const tx = (m.tx + 0.5) * CELL,
      tz = (m.tz + 0.5) * CELL,
      ddx = tx - m.x,
      ddz = tz - m.z,
      d = Math.hypot(ddx, ddz);
    if (d < 0.04) {
      m.x = tx;
      m.z = tz;
      m.cx = m.tx;
      m.cz = m.tz;
      chooseNext(m);
    } else {
      if ((m.flee ?? NaN) > 0) m.flee = (m.flee ?? NaN) - dt;
      const calm =
        ty.form === 'bloat' || ty.form === 'eel' || (m.flee ?? NaN) > 0
          ? (m.flee ?? NaN) > 0
            ? 1.6
            : 1
          : m.noticed && hostile(m)
            ? 1.15
            : 1 - 0.88 * m.alert;
      const catchUp = m.leader && Math.hypot(m.leader.x - m.x, m.leader.z - m.z) > 4 ? 1.35 : 1;
      const sp = ty.speed * calm * catchUp * dt,
        st = Math.min(sp, d);
      m.x += (ddx / d) * st;
      m.z += (ddz / d) * st;
      moving = calm;
      m.dirYaw = Math.atan2(ddx, ddz);
      m.cx = Math.floor(m.x / CELL);
      m.cz = Math.floor(m.z / CELL);
    }
  }
  m.moving += (moving - m.moving) * Math.min(1, dt * 5);
  m.yaw = lerpAngle(
    m.yaw,
    m.hold && m.hold.yaw !== undefined
      ? m.hold.yaw
      : m.act
        ? m.act.yaw
        : (m.alert > 0.3 || (ty.peaceful && dp < 4)) && !ty.flier && ty.form !== 'eel'
          ? Math.atan2(dxp, dzp)
          : m.dirYaw,
    1 - Math.exp(-dt * (ty.flier ? 8 : ty.guard ? 1.2 : 3)),
  );
  m.walk += dt * m.moving * ty.speed * 5.5;
  m.glow = 1 + m.alert * 0.7;
  if (!ty.flier && ty.form !== 'eel')
    m.y = ty.fl ? ty.fl + Math.sin(t * 1.3 + m.ph) * 0.12 : ty.hop ? Math.abs(Math.sin(m.walk * 0.7)) * 0.45 * m.moving : 0;
  const c = ty.col;
  // eels: lurk below the surface, leaving only ripples, and now and then arc out of the water
  if (ty.form === 'eel') {
    m.surfT -= dt;
    if (m.surf <= 0 && m.surfT <= 0 && dp < 20) {
      m.surf = 0.001;
      m.surfT = 6 + visualRandom() * 8;
      splash(m.x, m.z, c);
    }
    if (m.surf > 0) {
      m.surf += dt / EEL_LEAP;
      if (m.surf >= 1) {
        m.surf = 0;
        splash(m.x, m.z, c);
      }
    }
    // 照準と弾が狙う高さは y + 0.6。頭の中心（水面下 0.54）から、浮いた分だけ上げる。
    m.y = -0.6 + Math.max(0, eelLift(m.surf) - 0.54);
    m.visible = inView && !bodyUnseen(m, dp);
    m.acc += dt * (m.surf > 0 ? 0 : 3.5);
    while (m.acc >= 1) {
      m.acc--;
      if (dp > 22) continue;
      for (let q = 0; q < 6; q++) {
        const a = (q / 6) * Math.PI * 2;
        spawn(
          m.x + Math.cos(a) * 0.2,
          0.08,
          m.z + Math.sin(a) * 0.2,
          Math.cos(a) * 0.3,
          0.01,
          Math.sin(a) * 0.3,
          1.1,
          glyphIndex('~'),
          0.14,
          0.12,
          0.3,
          0.45,
          1,
        );
      }
    }
  }
  if (ty.form === 'bloat' && ((dp < 1.4 && !m.sleep) || fireNear(m.cx, m.cz, 1) >= 0)) {
    const seen = canIdentify(m);
    m.dead = true;
    for (const d of [[0, 0], ...CARDINAL_DIRECTIONS, [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const i = (m.cz + nth(d, 1)) * MAP_WIDTH + m.cx + nth(d, 0);
      if (i >= 0 && i < CELL_COUNT && currentLevel().tile[i] !== TILE_WALL)
        currentLevel().gas[i] = Math.min(1, nth(currentLevel().gas, i) + 0.95);
    }
    blaze.gasAny = true;
    look(() => {
      for (let q = 0; q < 26; q++) {
        const a = visualRandom() * 6.28,
          e2 = (visualRandom() - 0.3) * 1.2;
        spawn(
          m.x,
          m.y,
          m.z,
          Math.cos(a) * 1.6,
          e2,
          Math.sin(a) * 1.6,
          1 + visualRandom(),
          glyphIndex(pickVisual(['o', '.', '*', '~'])),
          0.16,
          c[0] * 1.6,
          c[1] * 1.6,
          c[2] * 1.6,
          1,
        );
      }
    });
    if (seen) {
      sBubble(m.x, m.z, 0.5, true);
      sSplash(0.2);
      msg(say`<b style="color:${css(c)}">b</b>${monsterName(m)}が弾け、腐食性のガスが広がった。`);
    } else if (dp < 4) {
      sSplash(0.2);
      msg(say('近くで腐食性のガスが広がった！'));
    }
    return;
  }
  if (ty.conj) {
    const hunt = m.noticed && dp < 10;
    if (hunt && !m.bladeMsg) {
      m.bladeMsg = true;
      msg(
        canIdentify(m)
          ? say`<b style="color:${css(c)}">g</b>${monsterName(m)}の霊剣が、あなたの周りを旋回し始めた。`
          : say('霊剣があなたの周りを旋回し始めた。'),
      );
    }
    for (const b of must(m.blades)) {
      b.a += dt * (hunt ? 2.6 : 1.6);
      const ccx = hunt ? player.x : m.x,
        ccz = hunt ? player.z : m.z,
        r = hunt ? 1.7 : 0.9;
      const tx = ccx + Math.cos(b.a) * r,
        tz = ccz + Math.sin(b.a) * r,
        tyy = (hunt ? 1.35 : 1.55) + Math.sin(b.a * 2) * 0.2,
        k = Math.min(1, dt * (hunt ? 3 : 5));
      b.x += (tx - b.x) * k;
      b.y += (tyy - b.y) * k;
      b.z += (tz - b.z) * k;
      look(() => {
        if (visualRandom() < dt * 10 && dp < 24)
          spawn(b.x, b.y, b.z, 0, 0, 0, 0.5, glyphIndex(pickVisual(['.', "'"])), 0.1, 0.8, 1.2, 1.5, 1);
      });
    }
  }
  if (!m.seen) {
    if (canIdentify(m) && dp < 22 && ty.boss) {
      m.seen = true;
      msg(say`<b style="color:${css(c)}">${ty.ch}</b>${monsterName(m)}がいる。この地の主だ。`);
      if (m.key === 'lord') banner(bannerTop(say('この地の主')), sayTitle(ty.name));
      sRumble(0.25, 1.6);
    } else if (ty.beast && m.woke && canIdentify(m) && dp < 16) {
      beastAwake(m, false);
    } else if (canIdentify(m) && dp < 16 && ty.beast) {
      m.seen = true;
      msg(say`<b style="color:${css(c)}">X</b>${monsterName(m)}が、洞窟の奥で眠っている。`);
    } else if (canIdentify(m) && dp < 13) {
      m.seen = true;
      msg(
        say`<b style="color:${css(c)}">${ty.ch}</b>${monsterName(m)}が${m.sleep ? '眠っている。忍び寄って深い一撃を入れるか、そっと通り抜けるか' : ty.verb}。`,
      );
    } else if (ty.invisible && inView && dp < 7) {
      m.seen = true;
      msg(say`<b style="color:${css(c)}">?</b>何かが、すぐ近くで空気を揺らしている……。`);
    }
  }
  if (!m.hold && !actStep(m, dt, dp)) (ty.shooter ? shooterStep : monsterStrike)(m, dt, dp);
  if ((m.hitT ?? NaN) > 0) m.hitT = (m.hitT ?? NaN) - dt;
  if (ty.heavy && !m.sleep && m.moving > 0.4 && dp < 16) {
    m.stepT = (m.stepT || 0) + dt * m.moving * ty.speed * 1.6;
    if (m.stepT > 1) {
      m.stepT = 0;
      vfx.shake = Math.max(vfx.shake, 0.12 * (1 - dp / 16));
      sRumble(0.12 * (1 - dp / 16), 0.4);
    }
  }
  if (ty.habitat === 'lava' && m.moving > 0.5) {
    const ci = m.cz * MAP_WIDTH + m.cx;
    if (!currentLevel().liquid[ci] && (blaze.fuel[ci] ?? NaN) > 0 && (blaze.fire[ci] ?? NaN) <= 0 && visualRandom() < dt * 0.8)
      ignite(ci, 0.5, false);
  }
  if (ty.hound && m.moving > 0.5) {
    const ci = m.cz * MAP_WIDTH + m.cx;
    if (ty.hound === 'fire' && (blaze.fuel[ci] ?? NaN) > 0 && (blaze.fire[ci] ?? NaN) <= 0 && visualRandom() < dt * 0.4)
      ignite(ci, 0.4, false);
    if (ty.hound === 'ice' && (blaze.fire[ci] ?? NaN) > 0) blaze.fire[ci] = 0;
  }
  if (ty.beast && !m.sleep) {
    if (must(ty.spec).fire) {
      const ci = m.cz * MAP_WIDTH + m.cx;
      if ((blaze.fuel[ci] ?? NaN) > 0 && (blaze.fire[ci] ?? NaN) <= 0) ignite(ci, 0.5, false);
    }
    if (must(ty.spec).sing && dp < 22 && soundRandom() < dt * 0.5 && canIdentify(m)) sChime(m.x, m.z, 0.35);
  }
  if (dp < 30 && ty.trail) {
    m.acc += dt * ty.trail * (m.sleep ? 0.25 : 1);
    look(() => {
      while (m.acc >= 1) {
        m.acc--;
        const y =
          m.y +
          (ty.form === 'orb' || ty.form === 'bat' || ty.form === 'bloat'
            ? 0
            : ty.form === 'wraith'
              ? 0.4 + visualRandom() * 1.2
              : 0.3 + visualRandom() * 1.2 * ty.scale);
        spawn(
          m.x + (visualRandom() - 0.5) * 0.4,
          y,
          m.z + (visualRandom() - 0.5) * 0.4,
          (visualRandom() - 0.5) * 0.15,
          ty.form === 'wraith' ? -0.08 : 0.12 + visualRandom() * 0.15,
          (visualRandom() - 0.5) * 0.15,
          1.5 + visualRandom() * 2,
          glyphIndex(pickVisual(['.', "'", '*', '`', ty.ch])),
          0.08 + visualRandom() * 0.06,
          c[0] * 1.3,
          c[1] * 1.3,
          c[2] * 1.3,
          1,
        );
      }
    });
  }
}
