// 階のシードと、最深部か、特別な階の場所と、
// 階を移る処理の部品（場所の名前・次の場所へ進む・階を作る・最深部の支度と、最深部を進める updateFinal・王の影を立ち上がらせる spawnFinalBoss・層の名前・部屋の出来事・見えるマス）。
// 状態の入れ物 adv（探索）・here（今いる場所）・player・ui に頼る物。
import { lookup, must, nth } from './array.ts';
import { banner, bannerTop } from './banner.ts';
import { startDawn } from './dawn.ts';
import { MTYPES } from './creatures.ts';
import { makeRune, applyOpen, resetRunes } from './gear.ts';
import { type Level, generateLevel } from './generate.ts';
import { tallAt, initFire } from './ground.ts';
import { makeHistory } from './history.ts';
import { jp, lang, say, sayTitle } from './lang.ts';
import { descentSealed, getLegend, legendAll } from './legend.ts';
import { computeVis } from './light.ts';
import { msg } from './log.ts';
import { mr, mpick, keyedRand, roll } from './random.ts';
import { took } from './took.ts';
import { rollTraits } from './runes.ts';
import {
  adv,
  here,
  placeMem,
  player,
  ui,
  blaze,
  buf,
  edge,
  fight,
  gear,
  gfx,
  hudInfo,
  iceT,
  keys,
  lantern,
  saved,
  stealth,
  vfx,
  clock,
} from './state.ts';
import { renderStatus, renderHelp, showHint } from './status.ts';
import { SPECIALS } from './strata.ts';
import { startTrials, weaponPool } from './unlocks.ts';
import { BRANCHES, CELL, FINAL_DEPTH, MH, MW, NCELL, TF, TP, TW, LQ_DEEP, LQ_LAVA, LQ_WATER, REALMS, NSL, cpos } from './world.ts';
import { LEGEND_ORDER, MACHINE_INFO } from './names.ts';
import {
  awardLore,
  graveCandidates,
  graveFirst,
  graveRows,
  loreRows,
  newRunButton,
  resultPlace,
  saveGrave,
  startNewRun,
  unlockRows,
} from './results.ts';
import { tipFor } from './tips.ts';
import { boxText, wrapPlain } from './text.ts';
import { buildWorld, setFog, updateWater } from './build.ts';
import { hurtPlayer } from './combat.ts';
import { initDust, spawn } from './particles.ts';
import { makeMonster } from './monsters.ts';
import { placeRunesForLevel } from './altars.ts';
import { sDenied, sFall, sHeal, sPortal, sRumble, sStairs } from './audio.ts';
import { stairsGuarded } from './omens.ts';
import { updatePlayer } from './player.ts';
import { css } from './color.ts';
import { G } from './glyphs.ts';
import { standStill } from './acts.ts';
import { MORPH_SEC, transformShadow } from './bodies/auras.ts';
import { shadowKingScale } from './bodies/lastking.ts';
import { dropRun } from './runsave.ts';
import { enterEchoes, leaveEmber, shapeOf } from './echo.ts';
import { weekOf, weekSeed } from './wire.ts';

/** 今の階 */
const level = () => must(here.D, '今の階 here.D');
/** 1階目で、始まりからこの近さ（m）にいる群れは眠っている */
const CALM_START = 24;

/** 今の階のシード（探索のシード・深さ・支道・異界・特別な階から決める。0 にはならない） */
export const levelSeed = (): number =>
  (Math.imul(adv.runSeed, 2654435761) ^
    Math.imul(here.depth, 1013904223) ^
    (here.branch ? Math.imul(here.branch.lvl * 31 + here.branch.key.charCodeAt(0), 0x27d4eb2d) : 0) ^
    (here.realm ? Math.imul(here.realm.key.charCodeAt(0) + 7, 0x165667b1) : 0) ^
    (here.inter ? Math.imul(here.inter.key.charCodeAt(0) + 13, 0x2c1b3c6d) : 0)) >>>
    0 || 1;

/** 今いるのが最深部か（本道の一番深い階。支道・異界・特別な階は違う） */
export const isFinal = (): boolean => here.depth === FINAL_DEPTH && !here.branch && !here.realm && !here.inter;

/**
 * 特別な階 key（town・bigroom・oracle・fortress）がある深さ（大広間と砦は、探索のシードで1つずれる）。ほかの key は undefined。
 * 特別な階は、深さと深さの間に入る一度きりの場所（深さの代わりにはならない）：石の迷宮の後の地下の町、大洞窟の中の大広間、遺跡の前の神託所、溶岩の海の中の砦
 */
export function interAt(key: string): number | undefined {
  const h = Math.imul(adv.runSeed ^ 0x5bd1e995, 2654435761) >>> 0;
  const at: Readonly<Record<string, number>> = { town: 2, bigroom: 3 + (h & 1), oracle: 5, fortress: 9 + ((h >> 2) & 1) };
  return at[key];
}
/** 深さ d の次（下り階段の先）にある特別な階の key。無ければ null */
export function interAfter(d: number): string | null {
  for (const k in SPECIALS) if (interAt(k) === d) return k;
  return null;
}
/** 今いる場所の名前（探索のシードと、本道の深さ・支道・異界・特別な階） */
export const placeKey = (): string =>
  `${adv.runSeed}:` +
  (here.realm
    ? `r:${here.realm.key}:${here.realm.ret}`
    : here.branch
      ? `b:${here.branch.key}:${here.branch.lvl}`
      : here.inter
        ? `i:${here.inter.key}`
        : `m:${here.depth}`);
/** 見えた所の覚え placeMem の鍵：支道は、入る深さで階の作りが変わるので、深さも付ける */
const memKey = (): string => (here.branch ? `${placeKey()}:${here.depth}` : placeKey());
/**
 * 次の場所へ進む（go：'up' は上り階段・'branch' は支道の入口・'realm' は異界の門、ほかは下り階段）。今の階の見えた所を覚えてから、
 * 深さ・支道・異界・特別な階を書き換える。最深部より先や、伝説の物が揃わない最深部へは進めず、advance.bounced を立てる
 */
export function advance(go?: string): void {
  if (here.D && here.explored) placeMem.set(memKey(), { explored: here.explored.slice(), mem: here.mem.slice() });
  stashExtra();
  here.arrive = null;
  if (go === 'up') {
    if (here.inter) {
      here.inter = null;
      here.arrive = 'stairs';
      return;
    }
    if (here.realm) {
      here.depth = here.realm.ret - 1;
      here.realm = null;
      here.arrive = 'portal';
      return;
    }
    if (here.branch) {
      if (here.branch.lvl > 1) {
        here.branch.lvl--;
        here.arrive = 'stairs';
        return;
      }
      here.depth = here.branch.ret - 1;
      here.branch = null;
      here.arrive = 'bstairs';
      return;
    }
    return;
  }
  if (go === 'branch' && level().bstairs) {
    const B = lookup(BRANCHES, must(level().bstairs).key);
    here.branch = { key: B.key, lvl: 1, len: B.len, ret: here.depth + 1 };
    return;
  }
  if (go === 'realm' && level().portal) {
    here.realm = { key: must(level().portal).key, ret: here.depth + 1 };
    return;
  }
  if (here.inter) {
    here.depth = here.inter.after + 1;
    here.inter = null;
    return;
  }
  // a realm entered just above the bottom: without all three legendary things its way out leads back to the portal, as the stairs stay sealed
  if (here.realm && here.realm.ret >= FINAL_DEPTH && !legendAll()) {
    here.depth = here.realm.ret - 1;
    here.realm = null;
    here.arrive = 'portal';
    advance.bounced = true;
    return;
  }
  if (here.realm) {
    here.depth = Math.min(FINAL_DEPTH, here.realm.ret);
    here.realm = null;
    return;
  }
  if (here.branch) {
    if (here.branch.lvl < here.branch.len) {
      here.branch.lvl++;
      return;
    }
    // 最深部の手前から入った支道は、伝説の物がまだ足りなければ、入った所へ戻る（下りは封じられたまま）
    if (here.branch.ret >= FINAL_DEPTH && !legendAll()) {
      here.depth = here.branch.ret - 1;
      here.branch = null;
      here.arrive = 'bstairs';
      return;
    }
    here.depth = here.branch.ret;
    here.branch = null;
    return;
  }
  if (here.depth >= FINAL_DEPTH || (here.depth === FINAL_DEPTH - 1 && !legendAll())) {
    advance.bounced = true;
    return;
  }
  {
    const ik = interAfter(here.depth);
    if (ik) {
      here.inter = { key: ik, after: here.depth };
      return;
    }
  }
  here.depth++;
}
// 型だけの declare namespace で、関数の欄の型を付ける（組み立てで消える）
export declare namespace advance {
  /** 進めずに押し戻されたか（読んだ側が戻す） */
  let bounced: boolean | undefined;
}
/** 今の場所の階を作る（年代記が無ければ作り、その階の主と忘れられた獣を生き物の表に足す） */
export function generate(seed: number, depth: number): Level {
  if (adv.HIST_SEED !== adv.runSeed) {
    adv.HIST = makeHistory(adv.runSeed);
    adv.HIST_SEED = adv.runSeed;
  }
  const r = generateLevel(
    seed,
    depth,
    {
      runSeed: adv.runSeed,
      branch: here.branch,
      realm: here.realm,
      inter: here.inter,
      showroom: here.showroomGen,
      hist: must(adv.HIST),
      trials: adv.runTrials,
      weapons: weaponPool(),
    },
    { MTYPES, makeRune, rollTraits },
  );
  if (r.lordType) MTYPES['lord'] = r.lordType;
  if (r.beastType) MTYPES['X'] = r.beastType;
  return r.level;
}
/**
 * 最深部の手前で、伝説の物が足りずに下りが封じられている時、取り残した支道への口を階段のそばに開く（本道は下り一方なので、これが無いと行き止まりになる）。
 * 支道を1つ済ませて戻ると、次に足りない支道の口になる。生成の乱数は引かない
 */
export function openLostBranch(): void {
  const D = level(),
    L = getLegend();
  if (!L || !descentSealed() || here.inter || D.bstairs) return;
  const key = LEGEND_ORDER.filter((k) => !L.have.has(k)).map((k) => lookup(L.items, k).branch)[0];
  if (!key) return;
  // 階段から歩いて近い順に調べる（柱や置物のマスも通れるとみなす：斜めに並んだ間を、人はすり抜けられる）。
  // 口は踏むと下りてしまうので、通り道をふさがないように、まわりの4マスも空いている所だけにする
  const floor = (i: number): boolean => D.tile[i] === TF,
    walk = (i: number): boolean => floor(i) && !D.solid.has(i),
    dirs = [1, -1, MW, -MW],
    seen = new Set([D.stairs]),
    line = [D.stairs];
  let c = -1;
  for (const i of line) {
    const far = Math.hypot((i % MW) - (D.stairs % MW), ((i / MW) | 0) - ((D.stairs / MW) | 0)) >= 2.5;
    if (far && walk(i) && !D.liquid[i] && !D.fixCell.has(i) && dirs.every((o) => walk(i + o)) && !D.items.some((o) => o.i === i)) {
      c = i;
      break;
    }
    for (const o of dirs) {
      const j = i + o;
      if (seen.has(j) || !floor(j)) continue;
      seen.add(j);
      line.push(j);
    }
  }
  if (c < 0) return;
  const col = lookup(BRANCHES, key).col,
    [x, z] = cpos(c);
  // 灯りは、階段の灯りの隣に足す（数がいっぱいなら、最後の灯りと入れ替えずに、階段の灯りを使う）
  let li = D.fixtures.find((f) => f.type === 'stairs')?.li ?? 0;
  if (D.lights.length < NSL) {
    const L2 = { x, y: 1.7, z, col, int: 1.8, rad: 8.5, type: 'bstairs', ph: 0, f: 1 };
    D.lights.push({ ...L2, vis: computeVis(L2, D.tile) });
    li = D.lights.length - 1;
  }
  D.fixtures.push({ type: 'bstairs', x, z, col, li, acc: 0, ph: 0 });
  D.fixCell.set(c, { ch: '>', col });
  D.bstairs = { cell: c, key };
}
/**
 * 最深部の支度：天井の一番高い、まわりが開けた床（王の影が立つ所 c0）を探し、小さな生き物のほかを消して、最深部の状態を作る
 */
export function setupFinal(): void {
  // the bottom: the place with the highest vault on this level, with open floor around it, so the shadow can stand under the vault
  let c0 = level().stairs,
    bc = level().ceil[c0] || 0;
  const open = (i: number): boolean => i >= 0 && i < NCELL && level().tile[i] === TF && !level().liquid[i] && !level().solid.has(i);
  for (const rad of [3, 2, 1]) {
    for (let i = 0; i < NCELL; i++) {
      if (!open(i) || nth(level().ceil, i) <= bc) continue;
      const x = i % MW,
        z = (i / MW) | 0;
      let ok = x > rad && z > rad && x < MW - rad - 1 && z < MH - rad - 1;
      for (let dz = -rad; dz <= rad && ok; dz++)
        for (let dx = -rad; dx <= rad; dx++)
          if (!open(i + dz * MW + dx)) {
            ok = false;
            break;
          }
      if (ok) {
        bc = nth(level().ceil, i);
        c0 = i;
      }
    }
    if (bc >= 10) break;
  }
  here.monsters = here.monsters.filter((m) => m.ty.critter);
  here.finalSt = { c0, boss: null, bossT: -1, summonT: 12, said: false };
}
/** 伝説の物が3つそろってから王の影が立ち上がるまでの秒と、そのうち、三つの光が手を離れてからの秒（src/lib/ending.ts の drawRise が描く） */
export const RISE_WAIT = 6.4,
  LIGHTS_GO = 3.8;
/**
 * 最深部を dt 秒進める：着いた時の一言、伝説の物が3つそろっていれば、三つの光が立つ所へ飛んでいき、王の影が立ち上がる。影は体力が半分を切ると二つ目の姿になり、
 * 生きている間は、亡霊が4体より少なければ、14秒ごとに2体呼び出す
 */
export function updateFinal(dt: number): void {
  if (!here.finalSt || !isFinal() || adv.dead) return;
  if (!here.finalSt.said && ui.started) {
    here.finalSt.said = true;
    setTimeout(
      () => msg(say('<b style="color:#bfe4ff">.</b>底に着いた。光の届かない、静かな闇だ。手の中で、三つの光が震えている。')),
      1600,
    );
  }
  // with the three legendary things in hand, the shadow rises a little after you arrive
  if (!here.finalSt.boss && here.finalSt.bossT < 0 && legendAll()) here.finalSt.bossT = RISE_WAIT;
  if (here.finalSt.bossT > 0) {
    const was = here.finalSt.bossT;
    here.finalSt.bossT -= dt;
    if (was > LIGHTS_GO && here.finalSt.bossT <= LIGHTS_GO) {
      sHeal(player.x, player.z);
      msg(say('<b style="color:#ffd98a">*</b>三つの光が手を離れ、闇の奥へ飛んでいった。'));
    }
    if (here.finalSt.bossT <= 0) spawnFinalBoss();
  }
  const b = here.finalSt.boss;
  if (b && !b.dead && !b.phase2 && (b.hp ?? NaN) < (b.maxHp ?? NaN) * 0.5) {
    transformShadow(b);
    standStill(b, MORPH_SEC);
  }
  if (b && (b.invulnT ?? NaN) > 0) b.invulnT = (b.invulnT ?? NaN) - dt;
  if (b && !b.dead) {
    here.finalSt.summonT -= dt;
    if (here.finalSt.summonT <= 0) {
      here.finalSt.summonT = 14;
      const n = here.monsters.filter((m) => !m.dead && m.key === 'W').length;
      if (n < 4) {
        for (let k = 0; k < 2; k++) {
          const a = mr() * 6.28,
            cx = Math.floor((b.x + Math.cos(a) * 2.5) / CELL),
            cz = Math.floor((b.z + Math.sin(a) * 2.5) / CELL),
            c = cz * MW + cx;
          if (level().tile[c] !== TF) continue;
          const s = makeMonster({ key: 'W', cx, cz, g: -1, lead: true });
          s.sleep = false;
          s.aware = 1.25;
          s.noticed = true;
          here.monsters.push(s);
          for (let q = 0; q < 16; q++) {
            const an = mr() * 6.28;
            spawn(s.x, 0.6, s.z, Math.cos(an), 0.4 + mr(), Math.sin(an), 0.8, G('.'), 0.14, 0.6, 0.4, 1.2, 0);
          }
        }
        msg(say`<b style="color:#a98cff">W</b>影が身をよじり、闇の中から亡霊を呼び出した。`);
      }
    }
  }
}
/** 王の影を立ち上がらせる（最後の王の名前の影。背の高さは、立つ所の天井に合わせる） */
export function spawnFinalBoss(): void {
  const R = must(adv.HIST).rulers,
    last = nth(R, R.length - 1),
    cx = must(here.finalSt).c0 % MW,
    cz = (must(here.finalSt).c0 / MW) | 0;
  const ceilH = level().ceil[must(here.finalSt).c0] || 6;
  MTYPES['final'] = {
    ...lookup(MTYPES, 'L'),
    ch: '&',
    look: null,
    form: 'shadowking',
    sk: 'final',
    name: jp`${last.name}王の影`,
    scale: shadowKingScale(ceilH),
    col: [0.62, 0.48, 1.0],
    boss: true,
    lich: false,
    solid: true,
    light: 6,
    verb: '六枚の羽を広げ、長い剣を手に、底の闇から浮かび上がった',
  };
  const b = makeMonster({ key: 'final', cx, cz, g: -1, lead: true });
  b.sleep = false;
  b.aware = 1.25;
  b.noticed = true;
  here.monsters.push(b);
  must(here.finalSt).boss = b;
  sRumble(0.9, 3);
  vfx.shake = Math.max(vfx.shake, 0.6);
  vfx.flash = Math.max(vfx.flash, 0.3);
  for (let q = 0; q < 90; q++) {
    const a = mr() * 6.28,
      e = mr();
    spawn(
      b.x + Math.cos(a) * e * 2,
      0.2,
      b.z + Math.sin(a) * e * 2,
      Math.cos(a) * 0.6,
      1 + mr() * 3,
      Math.sin(a) * 0.6,
      1.6 + mr(),
      G(mpick(['%', '#', '.', '&'])),
      0.24,
      0.5,
      0.35,
      0.9,
      0,
    );
  }
  msg(say`<b style="color:#a98cff">&amp;</b>三つの光に照らされて、底の闇がひとところに集まっていく……`);
  setTimeout(() => {
    msg(say`<b style="color:#a98cff">&amp;</b><b style="color:#c9b8ff">${last.title}${last.name}の影</b>が立ち上がった。`);
    banner(bannerTop(say('闇の底')), say`${last.title}${last.name}の影`);
  }, 1400);
}
/** 新しい層に入ると体が強くなる（本道の4つの層で一度ずつ。最大体力 +4） */
export function strataGrowth(): void {
  if (!here.D || here.branch || here.realm || here.inter || !ui.started || ui.gallery) return;
  const k = here.D.stratum && here.D.stratum.k;
  if (!['cavern', 'ruins', 'magma', 'abyss'].includes(k) || adv.lvl.strata.has(k)) return;
  adv.lvl.strata.add(k);
  adv.PLAYER_MAX += 4;
  player.hp = Math.min(adv.PLAYER_MAX, player.hp + 4);
  renderStatus();
  setTimeout(() => {
    sHeal(player.x, player.z);
    msg(say('<b style="color:#ffd9a0">+</b>新しい層の空気が、体を強くした。最大体力 +4。'));
  }, 2200);
}
/**
 * 今の階で、遊んでいる間に増えた物（階を作った時の数 here.itemsN より後ろ）を、場所ごとに覚える（階を離れる時。advance）。
 * まだ取っていない物があれば、取った物も、並びの番号を変えないために入れる。枠を選ぶ祭壇の組は、離れた後に settleSlotPick が片付けるので、取ったことにして入れる
 */
function stashExtra(): void {
  if (!here.D) return;
  const ex = here.D.items.slice(here.itemsN);
  // 全部取った後なら覚えない（取った印 runState.taken が当たるのは階を作った時の物だけなので、後で増えた物の番号がずれても構わない）
  if (ex.every((o) => o.taken)) return;
  // 写しにする（元の物は取っていないままにして、この後の settleSlotPick が見つけて枠を開ける）
  (adv.runState.left ??= {})[placeKey()] = ex.map((o) => (o.grp?.startsWith('slotpick') && !o.taken ? { ...o, taken: true } : o));
}
/**
 * マス i に一番近い、始まりから歩いて行けるマス（i がそうなら i）。壁・裂け目・溶岩と、置物や柱のあるマスは除く。
 * 主が大きな像の中で倒れた時や、作りの変わった階へ物を戻す時に、取れない所へ置かないため
 */
export function openCell(i: number): number {
  const D = level(),
    ok = (j: number): boolean => D.tile[j] === TF && !D.solid.has(j) && (D.liquid[j] !== LQ_LAVA || !!D.bridge[j]),
    far = (j: number): number => Math.hypot((j % MW) - (i % MW), ((j / MW) | 0) - ((i / MW) | 0)),
    seen = new Set([D.start]);
  let best = D.start;
  for (const c of seen) {
    if (c === i) return i;
    if (far(c) < far(best)) best = c;
    for (const j of [c - 1, c + 1, c - MW, c + MW]) if (j >= 0 && j < NCELL && ok(j)) seen.add(j);
  }
  return best;
}
/**
 * 今の場所で覚えた物があれば、階の物の後ろへ戻し、覚えからは消す（here.itemsN を決めた後に呼ぶ。続きから遊ぶ時の extra と重ならないように、今いる階の分は覚えに残さない）。
 * 落ちた時刻 born は、すぐ拾えるように今より前にする（続きから遊んだ後なら、前のページの時計の時刻なので）
 */
function unstashExtra(): void {
  const left = adv.runState.left,
    k = placeKey(),
    ex = left?.[k];
  if (!left || !ex) return;
  delete left[k];
  // 支道は、最深部の手前から入り直すと、深さが違うので階の作りも変わる。取れない所になる物は、近くへずらす
  for (const o of ex) level().items.push({ ...o, i: openCell(o.i), ...(o.born === undefined ? {} : { born: clock.time - 10 }) });
}
/**
 * 選ばれなかった空の枠の祭壇があれば、最初の選択肢の枠を開け、組の物を取ったことにする（枠を選ぶ祭壇から離れた時と、選ばずに次の空の枠を拾った時。
 * 組は1つしか残らないので、選択肢は置いた時のまま開けられる）。配列から消さないのは、並びの番号を変えないため
 */
export function settleSlotPick(): void {
  if (!adv.runState || !adv.runState.slotPend || !here.D) return;
  const grp = adv.runState.slotPend,
    left = (here.D.items || []).filter((x) => x.grp === grp && !x.taken),
    o = left[0];
  for (const x of left) x.taken = true;
  if (o) {
    applyOpen(must(o.target));
    msg(say`<span class="lab">選ばれなかった空の枠は、${o.label}を開けた。</span>`);
  }
  adv.runState.slotPend = null;
}
/** 層の名前を、画面の真ん中に少しの間出す */
export function showStratum(st: { name: string; special?: boolean; branch?: boolean; realm?: boolean; n?: number }): void {
  // oxlint-disable-next-line typescript/no-misused-spread -- 層の名前は絵文字の無い日本語（1文字ずつ空ける）
  const name = lang.table ? sayTitle(st.name) : [...st.name].join(' ');
  banner(bannerTop(st.special ? say('特 別 な 階') : st.branch ? say('支 道') : st.realm ? say('異 界') : say`第 ${st.n} 層`), name);
}
/** 部屋の出来事を作る（神託・転移・噴き出し・目覚める像・崩れる床・水攻めと溶岩・霊） */
export function initEvents(): void {
  here.events = [];
  level().collapsed = false;
  level().pit = new Uint8Array(NCELL);
  level().rooms.forEach((r, ri) => {
    if (r.vault && r.vault.k === 'oracle' && r.valtar && r.valtar.length)
      here.events.push({ type: 'oracle', cell: nth(r.valtar, 0), done: false });
    if (ri === 0) {
      for (const tp of level().teles || []) here.events.push({ type: 'tele', a: tp.a, b: tp.b, lock: -1 });
      for (const e of level().erupts || [])
        here.events.push({ type: 'erupt', src: e.src, order: e.order.slice(), state: 0, t: 8 + mr() * 14, k: 0 });
    }
    const md = r.mdata;
    if (!md) return;
    if (md.type === 'statues')
      for (const c of md.awaken || []) here.events.push({ type: 'statue', cell: c, done: false, active: false, t: 0 });
    if (md.type === 'collapse') here.events.push({ type: 'collapse', cells: md.pit, ri, state: 0, t: 0 });
    if ((md.type === 'flood' || md.type === 'lavaflow') && md.order)
      here.events.push({ type: md.type, ri, order: md.order.slice(), src: md.src, state: 0, t: 0, k: 0 });
    if (md.type === 'crypt' && must(md.tombs).length)
      here.events.push({ type: 'haunt', ri, tombs: must(md.tombs).map((tb) => tb.i), done: false, t: -1 });
  });
}
/** 見えるマスを数え直す（300 の向きに 18 マスまで。壁・背の高い茂み・柱・閉じた扉で止まる。見えたマスは覚える） */
export function computeFOV(): void {
  here.fovStamp++;
  const ox = player.x / CELL,
    oz = player.z / CELL,
    pcF = Math.floor(oz) * MW + Math.floor(ox);
  for (let k = 0; k < 300; k++) {
    const a = (k / 300) * Math.PI * 2,
      dx = Math.cos(a),
      dz = Math.sin(a);
    for (let s = 0; s < 18; s += 0.25) {
      const x = ox + dx * s,
        z = oz + dz * s,
        cx = Math.floor(x),
        cz = Math.floor(z);
      if (cx < 0 || cz < 0 || cx >= MW || cz >= MH) break;
      const i = cz * MW + cx;
      here.fovVis[i] = here.fovStamp;
      here.explored[i] = 1;
      const tt = level().tile[i];
      if (tt === TW) break;
      if (s > 0.9 && i !== pcF && tallAt(i)) break;
      if (tt === TP && Math.hypot(x - cx - 0.5, z - cz - 0.5) < 0.28) break;
      const di = nth(level().doorAt, i);
      if (di >= 0 && i !== pcF && !nth(level().doors, di).gone && nth(level().doors, di).o < 0.35 && s > 0.3) break; // a door in the cell you stand in does not hide what is around you
    }
  }
}
/**
 * 階の中の出来事を調べる（first なら着いた時の伝言）：初めて入った部屋・壁の彫刻・下り階段を見つけた・上り階段と支道と異界の門と崩れた穴と下り階段を
 * 踏んだ（封じられた階段は伝言だけ）・見た所の割合
 */
export function checkEvents(first?: boolean): void {
  const pc = Math.floor(player.z / CELL) * MW + Math.floor(player.x / CELL);
  const ri = nth(level().roomOf, pc);
  if (first)
    msg(
      here.depth === 1
        ? say('<b style="color:#c9b8ff">@</b>石の迷宮に降り立った。闇の奥で、何かが息づいている。')
        : say`<b style="color:#ffcf7a">&gt;</b>深度 ${here.depth}。光はより鮮やかに、闇はより深くなった。`,
    );
  if (ri >= 0 && !here.visitedRooms.has(ri)) {
    here.visitedRooms.add(ri);
    const th = must(nth(level().rooms, ri).theme);
    msg(`<b style="color:${css(th.col)}">${nth(level().rooms, ri).cave ? '~' : '*'}</b>${th.msg}`);
    const km = nth(level().rooms, ri).kindMsg;
    if (km) msg(`<b style="color:${css(th.col)}">=</b>${km}`);
    const mc = nth(level().rooms, ri).machine;
    if (mc) {
      const mi = lookup(MACHINE_INFO, mc);
      msg(`<b style="color:${css(mi.col)}">${mi.ch}</b>${mi.msg}`);
    }
  }
  if (!level().engrSeen && level().engr.size) {
    for (const k of level().engr.keys()) {
      const i = k >> 2;
      if (
        here.fovVis[i] === here.fovStamp &&
        Math.hypot(((i % MW) + 0.5) * CELL - player.x, (((i / MW) | 0) + 0.5) * CELL - player.z) < 7
      ) {
        level().engrSeen = true;
        msg(say('<b style="color:#ffdca0">#</b>壁に彫刻が刻まれている。見つめれば、そこに描かれた出来事が読み取れる。'));
        break;
      }
    }
  }
  if (!here.stairsSeen && here.fovVis[level().stairs] === here.fovStamp) {
    here.stairsSeen = true;
    msg(say('<b style="color:#ffcf7a">&gt;</b>金色に輝く下り階段を見つけた。踏み込めば、さらに深い階層へ。'));
  }
  if (here.lockCell >= 0) {
    const lx = ((here.lockCell % MW) + 0.5) * CELL,
      lz = (((here.lockCell / MW) | 0) + 0.5) * CELL;
    if (Math.hypot(player.x - lx, player.z - lz) > 1.6) here.lockCell = -1;
  }
  if (ui.started && !here.trans && level().upstairs >= 0 && here.lockCell !== level().upstairs) {
    const ux = ((level().upstairs % MW) + 0.5) * CELL,
      uz = (((level().upstairs / MW) | 0) + 0.5) * CELL;
    if (Math.hypot(player.x - ux, player.z - uz) < 0.95) {
      here.trans = { phase: 'out', t: 0, regen: false, go: 'up' };
      sStairs(true);
      msg(say('<b style="color:#c9b8ff">&lt;</b>上り階段を上り、来た道を引き返す……'));
    }
  }
  if (ui.started && !here.trans && level().bstairs && here.lockCell !== must(level().bstairs).cell) {
    const bx = ((must(level().bstairs).cell % MW) + 0.5) * CELL,
      bz = (((must(level().bstairs).cell / MW) | 0) + 0.5) * CELL;
    if (Math.hypot(player.x - bx, player.z - bz) < 0.95) {
      here.trans = { phase: 'out', t: 0, regen: false, go: 'branch' };
      sStairs(false);
      msg(
        say`<b style="color:${css(lookup(BRANCHES, must(level().bstairs).key).col)}">&gt;</b>本道を外れ、${lookup(BRANCHES, must(level().bstairs).key).name}へ続く脇道を下りていく……`,
      );
    }
  }
  if (ui.started && !here.trans && level().portal && here.lockCell !== must(level().portal).cell) {
    const px2 = ((must(level().portal).cell % MW) + 0.5) * CELL,
      pz2 = (((must(level().portal).cell / MW) | 0) + 0.5) * CELL;
    if (Math.hypot(player.x - px2, player.z - pz2) < 1.0) {
      here.trans = { phase: 'out', t: 0, regen: false, go: 'realm' };
      sPortal();
      msg(say`<b style="color:${css(lookup(REALMS, must(level().portal).key).col)}">0</b>揺らめく門をくぐった……`);
    }
  }
  const sx = ((level().stairs % MW) + 0.5) * CELL,
    sz = (((level().stairs / MW) | 0) + 0.5) * CELL;
  if (ui.started && !here.trans && level().pit && must(level().pit)[pc]) {
    here.trans = { phase: 'out', t: 0, regen: false };
    player.fall = true;
    sFall();
    msg(say('<b style="color:#ffa060">:</b>崩れた穴へ身を投じ、下の階層へと落ちていく……'));
  }
  if (ui.started && !here.trans && here.lockCell !== level().stairs && Math.hypot(player.x - sx, player.z - sz) < 0.95 && !isFinal()) {
    if (stairsGuarded()) {
      if (clock.time - (updatePlayer.sealT || -99) > 6) {
        updatePlayer.sealT = clock.time;
        sDenied();
        msg(say('<b style="color:#ff8a8a">=</b>階段は、見えない封に閉ざされている。控えの間に潜むものを退ければ、解けるだろう。'));
      }
    } else if (descentSealed()) {
      if (clock.time - (updatePlayer.sealT || -99) > 9) {
        updatePlayer.sealT = clock.time;
        sDenied();
        msg(say('<b style="color:#a98cff">.</b>階段の先は、底の見えない闇に塞がれている。三つの窪みが、何かを待つように淡く光っている。'));
        if (level().bstairs) msg(say('<b style="color:#c9b8ff">&gt;</b>そばの床に、取り残した光のほうへ下る脇道が口を開けている。'));
      }
    } else {
      here.trans = { phase: 'out', t: 0, regen: false };
      sStairs(false);
      msg(
        legendAll() && here.depth === FINAL_DEPTH - 1
          ? say('<b style="color:#ffe9b0">*</b>三つの光が闇を押し分けた。最後の階段を、底へと降りていく……')
          : say('<b style="color:#ffcf7a">&gt;</b>光の螺旋に身を委ね、さらに深くへ降りていく。'),
      );
    }
  }
  let ex = 0;
  for (let i = 0; i < NCELL; i++) {
    const tt = level().tile[i];
    if (here.explored[i] && (tt === TF || tt === TP)) ex++;
  }
  const exP = Math.min(100, Math.round((ex / level().floorCount) * 100));
  if (exP !== hudInfo.explored) {
    hudInfo.explored = exP;
    if (ui.helpOn) renderHelp();
  }
}
/** マス at から見て、来た階段 up を背にし、床が一番遠くまで続く向き（支道と異界に着いた時、光る上り階段でなく、行く先を見せる） */
function openYaw(at: number, up: number): number {
  const ux = (up % MW) - (at % MW),
    uz = ((up / MW) | 0) - ((at / MW) | 0);
  let best = Math.atan2(ux, uz),
    far = 0;
  for (const [dx, dz] of [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ] as const) {
    // 階段のある側（真横まで）は選ばない
    if (dx * ux + dz * uz >= 0) continue;
    let n = 0;
    while (n < 14 && level().tile[at + (n + 1) * (dz * MW + dx)] === TF) n++;
    const d = n * Math.hypot(dx, dz);
    if (d > far) {
      far = d;
      best = Math.atan2(-dx, -dz);
    }
  }
  return best;
}
/**
 * 新しい階に入る（seedOverride があればそのシードで作る）：階を作り、祭壇とルーンを置き、世界を組み立て、生き物を作り（眠る物は階のシードから）、
 * 見えた所の覚えを戻し、体を少し休め、着いた所（階段・門）のそばに立ち、火と出来事と霧と塵を用意して、見えるマスと出来事を調べる。
 * 層が変わったら層の名前を出す
 */
export function newLevel(seedOverride?: number): void {
  const t0 = performance.now();
  settleSlotPick();
  if (advance.bounced) {
    advance.bounced = false;
    setTimeout(() => {
      sDenied();
      msg(say('<b style="color:#a98cff">.</b>闇の底に触れた途端、何かに押し返された。まだ、降りることは許されていない。'));
    }, 1200);
  }
  here.D = generate(seedOverride !== undefined ? seedOverride : levelSeed(), here.depth);
  const tGen = performance.now(),
    shape = adv.week === undefined ? 0 : shapeOf(here.D);
  if (here.depth === FINAL_DEPTH && !here.branch && !here.realm) here.D.finalVault = true;
  openLostBranch();
  blaze.frozen = new Map();
  placeRunesForLevel();
  here.itemsN = level().items.length;
  unstashExtra();
  fight.projs = [];
  fight.beamSegs = [];
  fight.clouds = [];
  fight.zones = [];
  fight.laters = [];
  fight.rains = [];
  fight.marks = [];
  fight.debris = [];
  fight.foeShots = [];
  fight.beamRun = null;
  fight.boltFx = [];
  fight.zapQueue = [];
  vfx.zapFlash = null;
  gear.castSt = null;
  // 階の場所ごとの空気は、前の階の物を持ち越さずに 1 から始める（src/lib/camera.ts の updateSectionAir）
  vfx.ambK = 1;
  must(gfx.U).uAmb.value = level().prof.ambient;
  hudInfo.explored = 0;
  const tBuild = performance.now();
  buildWorld();
  const tBuilt = performance.now();
  updateWater();
  here.fixtures = level().fixtures;
  // 生き物ごとの見た目の乱数は、階のシードとその階で何体目か（here.mobSeq）から作る。map(makeMonster) にしない（番号を並びとして渡してしまう）
  here.mobSeq = 0;
  here.monsters = level().spawns.map((s) => makeMonster(s));
  here.spawnN = here.monsters.length;
  if (here.branch && adv.runState.lordsDone && adv.runState.lordsDone.has(here.branch.key))
    here.monsters = here.monsters.filter((m) => m.key !== 'lord');
  here.finalSt = null;
  if (isFinal()) setupFinal();
  for (const m of here.monsters) if (!m.isLead) m.leader = here.monsters.find((o) => o.g === m.g && o.isLead) || null;
  // who sleeps: its own random from the level's seed (keyedRand), not the look random (mr)
  {
    const sr = keyedRand('sleep', levelSeed());
    for (const m of here.monsters) if (m.ty.beast || (m.ty.dragon && sr() < 0.9)) m.sleep = true;
    const asleep = new Set();
    for (const m of here.monsters) if (m.isLead && (m.g ?? NaN) >= 0 && m.ty.form !== 'eel' && sr() < 0.1) asleep.add(m.g);
    for (const m of here.monsters) if (asleep.has(m.g)) m.sleep = true;
    // 1階目の始まりに近い群れは眠らせる。入ってすぐ、周りを見る前に囲まれないように。初めての一撃（眠っている物には3倍）の見せ場にもなる
    if (here.depth === 1 && !here.branch && !here.realm && !here.inter) {
      const s0 = level().start,
        near = new Set(
          here.monsters.filter((m) => m.isLead && Math.hypot(m.cx - (s0 % MW), m.cz - ((s0 / MW) | 0)) * CELL < CALM_START).map((m) => m.g),
        );
      for (const m of here.monsters) if (near.has(m.g) && !m.ty.critter && !m.ty.peaceful && m.ty.form !== 'eel') m.sleep = true;
    }
  }
  // 前に倒した物は除く（眠りを決めた後で除く。先に除くと、眠りを決める乱数を引く数が変わり、残った物の眠りが変わる）
  {
    const sl = adv.runState.slain,
      ls = levelSeed();
    if (sl && sl.size) here.monsters = here.monsters.filter((m) => !sl.has(ls + ':' + m.seq));
  }
  ui.noticeMsgT = {};
  stealth.hudKey = '';
  here.explored = new Uint8Array(NCELL);
  here.mem = new Float32Array(NCELL * 3);
  here.fovVis = new Uint32Array(NCELL);
  here.fovStamp = 1;
  {
    const pm = placeMem.get(memKey());
    if (pm) {
      here.explored.set(pm.explored);
      here.mem.set(pm.mem);
    }
  }
  here.visitedRooms = new Set();
  here.stairsSeen = false;
  player.rally = 0;
  fight.rallyMotes = [];
  fight.rockfall = null;
  if (adv.runStats && !ui.gallery) adv.runStats.maxDepth = Math.max(adv.runStats.maxDepth || 0, here.depth);
  setTimeout(strataGrowth, 50);
  if (ui.started && !ui.gallery && !adv.dead && !here.arrive) {
    const sp = here.inter ? lookup(SPECIALS, here.inter.key) : null;
    if (sp && (sp.k === 'town' || sp.k === 'oracle')) {
      player.hp = adv.PLAYER_MAX;
      setTimeout(() => msg(say('<b style="color:#ffd9a0">+</b>静かな場所だ。張りつめていた体が、すっかりほどけた。')), 1600);
    } else if (player.hp < adv.PLAYER_MAX) {
      player.hp = Math.min(adv.PLAYER_MAX, player.hp + adv.PLAYER_MAX * 0.05);
      setTimeout(() => msg(say('<span class="lab">階段を降りると、少し息が整った。</span>')), 1600);
    }
  }
  player.x = ((level().start % MW) + 0.5) * CELL;
  player.z = (((level().start / MW) | 0) + 0.5) * CELL;
  player.vx = player.vz = 0;
  player.yaw = level().startYaw;
  player.pitch = -0.04;
  here.lockCell = -1;
  {
    const tc =
      here.arrive === 'portal' && level().portal
        ? must(level().portal).cell
        : here.arrive === 'bstairs' && level().bstairs
          ? must(level().bstairs).cell
          : here.arrive === 'stairs'
            ? level().stairs
            : -1;
    if (tc >= 0) {
      const nb =
        [1, -1, MW, -MW, MW + 1, MW - 1, -MW + 1, -MW - 1]
          .map((o) => tc + o)
          .find((j) => j >= 0 && j < NCELL && level().tile[j] === TF && !level().liquid[j] && !level().solid.has(j)) ?? tc;
      player.x = ((nb % MW) + 0.5) * CELL;
      player.z = (((nb / MW) | 0) + 0.5) * CELL;
      player.yaw = Math.atan2(-((tc % MW) - (nb % MW)), -(((tc / MW) | 0) - ((nb / MW) | 0))) + Math.PI;
      here.lockCell = tc;
    } else if (level().upstairs >= 0) player.yaw = openYaw(level().start, level().upstairs);
    here.arrive = null;
  }
  stealth.sneak = false;
  lantern.r = 8.2;
  lantern.k = 1;
  here.riverCells = [];
  for (let i = 0; i < NCELL; i++)
    if (level().flow[i] && (level().liquid[i] === LQ_WATER || level().liquid[i] === LQ_DEEP)) here.riverCells.push(i);
  blaze.trampled = [];
  iceT.clear();
  ui.tallMsg = false;
  here.brimMsg = false;
  player.lastCell = -1;
  player.netT = 0;
  player.numbT = 0;
  blaze.scent = new Float32Array(NCELL);
  here.webMsg = false;
  here.webBurnMsg = false;
  here.repairMsg = false;
  buf.pN = 0;
  blaze.gasAny = false;
  initFire();
  initEvents();
  fight.projs = [];
  showHint('');
  edge.t = 0;
  setFog();
  initDust();
  renderStatus();
  if (ui.helpOn) renderHelp();
  computeFOV();
  checkEvents(true);
  if (player.fall) {
    player.fall = false;
    setTimeout(() => {
      hurtPlayer(roll(2, 4), '落下の衝撃');
    }, 300);
  }
  if (level().stratum !== here.lastStratum) {
    if (here.lastStratum !== null) {
      showStratum(level().stratum);
      startDawn();
      if (level().stratum.msg) msg(`<b style="color:#c9b8ff">=</b>${level().stratum.msg}`);
    }
    here.lastStratum = level().stratum;
  }
  enterEchoes(shape);
  took('newLevel', t0, { gen: Math.round(tGen - t0), build: Math.round(tBuilt - tBuild) });
}
/**
 * 死んだ時（勝った後は何もしない）：動きを止め、伝承を受け取り、墓に遺せる物を選ぶ結果の画面を出す（選び直すと描き直す。［新しい探索へ］で次の探索）
 */
export function die(cause: string): void {
  if (adv.won) return;
  const t0 = performance.now();
  adv.dead = true;
  dropRun();
  keys.KeyW = keys.KeyA = keys.KeyS = keys.KeyD = false;
  const el = document.getElementById('death');
  if (!el) return;
  const secs = Math.floor(clock.time - adv.runStats.t0),
    mm = Math.floor(secs / 60),
    ss = String(secs % 60).padStart(2, '0');
  const f = (t: string) => `<span class="f">${t}</span>`;
  adv.runStats.cause = cause;
  leaveEmber(cause);
  const R = awardLore(false);
  ui.graveCands = ui.gallery || adv.week !== undefined ? [] : graveCandidates();
  ui.graveSel = graveFirst(ui.graveCands);
  const tip = wrapPlain(tipFor(cause), 56);
  if (ui.locked && document.exitPointerLock) document.exitPointerLock();
  const draw = () => {
    el.innerHTML = boxText(
      [
        f(say('+-- あ な た は 死 ん だ ---')),
        f('|'),
        say`${f('|')}  <b class="by">${cause}に倒された</b>`,
        ...tip.map((t) => `${f('|')}    <span class="tip">${t}</span>`),
        f('|'),
        say`${f('|')}    <span class="lab">${resultPlace()}　Lv${adv.lvl.n}　倒した敵 ${adv.runStats.kills}　時間 ${mm}:${ss}</span>`,
        f('|'),
        ...loreRows(R, f),
        f('|'),
        say`${f('|')}  <b>次の探索へ</b>`,
        ...unlockRows(f),
        ...(ui.graveCands.length ? graveRows(f) : []),
        f('|'),
        `${f('|')}  ${adv.HIST ? say`${adv.HIST.civ.name}の地に、またひとつ灯りが消えた。` : ''}`,
        f('|'),
        `${f('|')}  ${newRunButton()}`,
        f('+---'),
      ],
      64,
    );
  };
  document.body.classList.add('over');
  ui.endDraw = draw;
  draw();
  el.onclick = (e) => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- 押された所は画面の部品
    const b = (e.target as Element).closest && (e.target as Element).closest('button');
    if (!b) return;
    if (b.dataset['gv'] !== undefined) {
      ui.graveSel = +b.dataset['gv'];
      draw();
    } else if (b.id === 'newRunB') startNewRun();
  };
  el.classList.add('show');
  sRumble(0.6, 2.5);
  took('die', t0);
}
/** 新しい探索を始める（墓を記録し、結果の画面を閉じ、探索のシード・深さ・体力・レベル・記録・手と持ち物を戻して、1つ目の階に入る） */
export function newRun(): void {
  const t0 = performance.now();
  saveGrave();
  document.body.classList.remove('over');
  const el = document.getElementById('death');
  if (el) el.classList.remove('show', 'won');
  ui.endDraw = null;
  dropRun();
  adv.dead = false;
  // 「同じ世界」の探索の後は、今週の同じ世界にもう一度
  if (adv.week !== undefined) adv.week = weekOf(Date.now());
  adv.echo = undefined;
  adv.runSeed = adv.week === undefined ? (Math.random() * 1e9) >>> 0 : weekSeed(adv.week);
  adv.shotN = 0;
  here.depth = 1;
  here.branch = null;
  here.realm = null;
  here.inter = null;
  placeMem.clear();
  here.arrive = null;
  here.trans = null;
  player.fall = false;
  ui.gallery = null;
  {
    const gp = document.getElementById('gal');
    if (gp) gp.classList.remove('show');
  }
  adv.PLAYER_MAX = 40;
  adv.lvl = { n: 1, exp: 0, pending: 0, bless: {}, strata: new Set() };
  adv.runTrials = startTrials();
  player.hp = adv.PLAYER_MAX;
  adv.runStats = { kills: 0, t0: clock.time, maxDepth: here.depth, book0: saved.BOOK.size, beastsNew: 0 };
  resetRunes();
  newLevel();
  startDawn();
  took('newRun', t0);
}
