import { lookup, must, nth } from './array.ts';
import { firstEruption } from './craters.ts';
import { banner, bannerTop } from './banner.ts';
import { lanternSites, type Lanterns } from './lanterns.ts';
import { firstBearing, previousBearing, returnPoint, STAIR_RADIUS } from './arrival.ts';
import { lostEntrance } from './routes.ts';
import { startDawn } from './dawn.ts';
import { MONSTER_TYPES } from './creatures.ts';
import { makeRune, applyOpen, resetRunes } from './gear.ts';
import { prizeCell, returnPrizes } from './spoils.ts';
import { type Level, generateLevel } from './generate.ts';
import { tallAt, initFire } from './ground.ts';
import { makeHistory } from './history.ts';
import { jp, lang, say, sayTitle } from './lang.ts';
import { descentSealed, getLegend, legendAll } from './legend.ts';
import { computeVis } from './light.ts';
import { msg } from './log.ts';
import { visualRandom, pickVisual, keyedRand } from './random.ts';
import { took } from './took.ts';
import { rollTraits } from './runes.ts';
import {
  elapsedRunSeconds,
  currentLevel,
  adventure,
  currentLocation,
  explorationByPlace,
  player,
  ui,
  blaze,
  renderCounts,
  edge,
  fight,
  gear,
  graphics,
  hudInfo,
  secondsOnIce,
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
import {
  BRANCHES,
  CURRENT_LAYOUT,
  CELL,
  FINAL_DEPTH,
  MAP_HEIGHT,
  MAP_WIDTH,
  CELL_COUNT,
  TILE_FLOOR,
  TILE_PILLAR,
  TILE_WALL,
  LQ_DEEP,
  LQ_WATER,
  REALMS,
  MAX_STATIC_LIGHTS,
  cellCenter,
} from './world.ts';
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
import { throneCell } from './landmarks.ts';
import { buildWorld, setFog, updateWater } from './build.ts';
import { hurtPlayer } from './combat.ts';
import { initDust, spawn } from './particles.ts';
import { makeMonster } from './monsters.ts';
import { placeRunesForLevel } from './altars.ts';
import { rubbingAt, carvings, reveal, sigil, lastMark } from './rubbings.ts';
import { sCourt, sRubbing, sDenied, sFall, sHeal, sPortal, sRumble, sStairs } from './audio.ts';
import { stairsGuarded } from './omens.ts';
import { updatePlayer } from './player.ts';
import { css } from './color.ts';
import { glyphIndex } from './glyphs.ts';
import { standStill } from './acts.ts';
import { MORPH_SEC, transformShadow } from './bodies/auras.ts';
import { shadowKingScale } from './bodies/lastking.ts';
import { starBearing } from './star-well.ts';
import { reflection, lightReflection } from './reflection.ts';
import { keepRubbings } from './save.ts';
import { dropRun } from './runsave.ts';
import { enterEchoes, leaveEmber, shapeOf } from './echo.ts';
import { weekOf, weekSeed } from './wire.ts';

/** 1階目で、始まりからこの近さ（m）にいる群れは眠っている */
const CALM_START = 24;

/** 今の階のシード（探索のシード・深さ・支道・異界・特別な階から決める。0 にはならない） */
export const levelSeed = (): number =>
  (Math.imul(adventure.runSeed, 2654435761) ^
    Math.imul(currentLocation.depth, 1013904223) ^
    (currentLocation.branch ? Math.imul(currentLocation.branch.lvl * 31 + currentLocation.branch.key.charCodeAt(0), 0x27d4eb2d) : 0) ^
    (currentLocation.realm ? Math.imul(currentLocation.realm.key.charCodeAt(0) + 7, 0x165667b1) : 0) ^
    (currentLocation.inter ? Math.imul(currentLocation.inter.key.charCodeAt(0) + 13, 0x2c1b3c6d) : 0)) >>>
    0 || 1;

/** 今いるのが最深部か（本道の一番深い階。支道・異界・特別な階は違う） */
export const isFinal = (): boolean =>
  currentLocation.depth === FINAL_DEPTH && !currentLocation.branch && !currentLocation.realm && !currentLocation.inter;

/**
 * 特別な階 key（town・bigroom・oracle・fortress）がある深さ（大広間と砦は、探索のシードで1つずれる）。ほかの key は undefined。
 * 特別な階は、深さと深さの間に入る一度きりの場所（深さの代わりにはならない）：石の迷宮の後の地下の町、大洞窟の中の大広間、遺跡の前の神託所、溶岩の海の中の砦
 */
export function interAt(key: string): number | undefined {
  const h = Math.imul(adventure.runSeed ^ 0x5bd1e995, 2654435761) >>> 0;
  const at: Readonly<Record<string, number>> = { town: 2, bigroom: 3 + (h & 1), oracle: 5, fortress: 9 + ((h >> 2) & 1) };
  return at[key];
}
/** 深さ d の次（下り階段の先）にある特別な階の key。無ければ null */
export function interAfter(d: number): string | null {
  for (const k in SPECIALS) if (interAt(k) === d) return k;
  return null;
}
export const placeKey = (): string =>
  `${adventure.runSeed}:` +
  (currentLocation.realm
    ? `r:${currentLocation.realm.key}:${currentLocation.realm.ret}`
    : currentLocation.branch
      ? `b:${currentLocation.branch.key}:${currentLocation.branch.lvl}`
      : currentLocation.inter
        ? `i:${currentLocation.inter.key}`
        : `m:${currentLocation.depth}`);
/** 見えた所の覚え explorationByPlace の鍵：支道は、入る深さで階の作りが変わるので、深さも付ける */
const memKey = (): string => (currentLocation.branch ? `${placeKey()}:${currentLocation.depth}` : placeKey());
/**
 * 次の場所へ進む（go：'up' は上り階段・'branch' は支道の入口・'realm' は異界の門、ほかは下り階段）。今の階の見えた所を覚えてから、
 * 深さ・支道・異界・特別な階を書き換える。最深部より先や、伝説の物が揃わない最深部へは進めず、advance.bounced を立てる
 */
export function advance(go?: string): void {
  if (currentLocation.level && currentLocation.explored)
    explorationByPlace.set(memKey(), {
      explored: currentLocation.explored.slice(),
      mem: currentLocation.mem.slice(),
      bridgeSteps: new Map(currentLocation.bridgeSteps),
    });
  stashExtra();
  currentLocation.arrive = null;
  if (go === 'up') {
    if (currentLocation.inter) {
      currentLocation.inter = null;
      currentLocation.arrive = 'stairs';
      return;
    }
    if (currentLocation.realm) {
      currentLocation.depth = currentLocation.realm.ret - 1;
      currentLocation.realm = null;
      currentLocation.arrive = 'portal';
      return;
    }
    if (currentLocation.branch) {
      if (currentLocation.branch.lvl > 1) {
        currentLocation.branch.lvl--;
        currentLocation.arrive = 'stairs';
        return;
      }
      currentLocation.depth = currentLocation.branch.ret - 1;
      currentLocation.branch = null;
      currentLocation.arrive = 'bstairs';
      return;
    }
    return;
  }
  if (go === 'branch' && currentLevel().bstairs) {
    const B = lookup(BRANCHES, must(currentLevel().bstairs).key);
    currentLocation.branch = { key: B.key, lvl: 1, len: B.len, ret: currentLocation.depth + 1 };
    return;
  }
  if (go === 'realm' && currentLevel().portal) {
    currentLocation.realm = { key: must(currentLevel().portal).key, ret: currentLocation.depth + 1 };
    return;
  }
  if (currentLocation.inter) {
    currentLocation.depth = currentLocation.inter.after + 1;
    currentLocation.inter = null;
    return;
  }
  // a realm entered just above the bottom: without all three legendary things its way out leads back to the portal, as the stairs stay sealed
  if (currentLocation.realm && currentLocation.realm.ret >= FINAL_DEPTH && !legendAll()) {
    currentLocation.depth = currentLocation.realm.ret - 1;
    currentLocation.realm = null;
    currentLocation.arrive = 'portal';
    advance.bounced = true;
    return;
  }
  if (currentLocation.realm) {
    currentLocation.depth = Math.min(FINAL_DEPTH, currentLocation.realm.ret);
    currentLocation.realm = null;
    return;
  }
  if (currentLocation.branch) {
    if (currentLocation.branch.lvl < currentLocation.branch.len) {
      currentLocation.branch.lvl++;
      return;
    }
    // 最深部の手前から入った支道は、伝説の物がまだ足りなければ、入った所へ戻る（下りは封じられたまま）
    if (currentLocation.branch.ret >= FINAL_DEPTH && !legendAll()) {
      currentLocation.depth = currentLocation.branch.ret - 1;
      currentLocation.branch = null;
      currentLocation.arrive = 'bstairs';
      return;
    }
    currentLocation.depth = currentLocation.branch.ret;
    currentLocation.branch = null;
    return;
  }
  if (currentLocation.depth >= FINAL_DEPTH || (currentLocation.depth === FINAL_DEPTH - 1 && !legendAll())) {
    advance.bounced = true;
    return;
  }
  {
    const ik = interAfter(currentLocation.depth);
    if (ik) {
      currentLocation.inter = { key: ik, after: currentLocation.depth };
      return;
    }
  }
  currentLocation.depth++;
}
// 型だけの declare namespace で、関数の欄の型を付ける（組み立てで消える）
export declare namespace advance {
  /** 進めずに押し戻されたか（読んだ側が戻す） */
  let bounced: boolean | undefined;
}
/** 今の場所の階を作る（年代記が無ければ作り、その階の主と忘れられた獣を生き物の表に足す） */
export function generate(seed: number, depth: number): Level {
  if (adventure.historySeed !== adventure.runSeed) {
    adventure.history = makeHistory(adventure.runSeed);
    adventure.historySeed = adventure.runSeed;
  }
  const layout = adventure.runState.layout ?? CURRENT_LAYOUT;
  const r = generateLevel(
    seed,
    depth,
    {
      runSeed: adventure.runSeed,
      branch: currentLocation.branch,
      realm: currentLocation.realm,
      inter: currentLocation.inter,
      showroom: currentLocation.showroomGen,
      layout,
      hist: must(adventure.history),
      trials: adventure.runTrials,
      weapons: weaponPool(),
    },
    { monsterTypes: MONSTER_TYPES, makeRune, rollTraits },
  );
  // 古い探索の生成結果は変えず、以前と同じく生成後に上り階段を背にする。
  const l: Level = r.level;
  if (layout < 4 || currentLocation.showroomGen) l.startYaw = previousBearing(l);
  else if ((layout >= 5 && l.upstairs >= 0) || (layout >= 13 && l.stratum.k === 'oracle')) {
    const view = l.stratum.k === 'oracle' ? starBearing(l) : firstBearing(l);
    if (view !== l.startYaw) l.entryYaw = view;
  }
  if (r.lordType) MONSTER_TYPES['lord'] = r.lordType;
  if (r.beastType) MONSTER_TYPES['X'] = r.beastType;
  return l;
}
function oldLostEntrance(level: Level): number {
  // 階段から歩いて近い順に調べる（柱や置物のマスも通れるとみなす：斜めに並んだ間を、人はすり抜けられる）。
  // 口は踏むと下りてしまうので、通り道をふさがないように、まわりの4マスも空いている所だけにする
  const floor = (i: number): boolean => level.tile[i] === TILE_FLOOR,
    walk = (i: number): boolean => floor(i) && !level.solid.has(i),
    dirs = [1, -1, MAP_WIDTH, -MAP_WIDTH],
    seen = new Set([level.stairs]),
    line = [level.stairs];
  let c = -1;
  for (const i of line) {
    const far = Math.hypot((i % MAP_WIDTH) - (level.stairs % MAP_WIDTH), ((i / MAP_WIDTH) | 0) - ((level.stairs / MAP_WIDTH) | 0)) >= 2.5;
    if (
      far &&
      walk(i) &&
      !level.liquid[i] &&
      !level.fixCell.has(i) &&
      dirs.every((o) => walk(i + o)) &&
      !level.items.some((o) => o.i === i)
    ) {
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
  return c;
}
const placeOfLostBranch = (level: Level) =>
  (adventure.runState.layout ?? CURRENT_LAYOUT) >= 4 ? lostEntrance(level) : oldLostEntrance(level);

/** 3つそろえて上りから帰ると、それ以上取りに行く支道はない。
 * 口を消しても帰る場所は変えない。祭壇やルーンを置く前の、開く時と同じ地形から求める。 */
export function returnDoor(): number {
  const l = currentLevel();
  switch (currentLocation.arrive) {
    case 'portal':
      return l.portal?.cell ?? -1;
    case 'stairs':
      return l.stairs;
    case 'bstairs':
      if (l.bstairs) return l.bstairs.cell;
      if (currentLocation.depth === FINAL_DEPTH - 1 && !currentLocation.inter && !currentLocation.branch && !currentLocation.realm)
        return placeOfLostBranch(l);
      return -1;
    default:
      return -1;
  }
}

/**
 * 最深部の手前で、伝説の物が足りずに下りが封じられている時、取り残した支道への口を階段のそばに開く（本道は下り一方なので、これが無いと行き止まりになる）。
 * 支道を1つ済ませて戻ると、次に足りない支道の口になる。生成の乱数は引かない
 */
export function openLostBranch(): void {
  const level = currentLevel(),
    L = getLegend();
  if (!L || !descentSealed() || currentLocation.inter || level.bstairs) return;
  const key = LEGEND_ORDER.filter((k) => !L.have.has(k)).map((k) => lookup(L.items, k).branch)[0];
  if (!key) return;
  const c = placeOfLostBranch(level);
  if (c < 0) return;
  const col = lookup(BRANCHES, key).col,
    [x, z] = cellCenter(c);
  // 灯りは、階段の灯りの隣に足す（数がいっぱいなら、最後の灯りと入れ替えずに、階段の灯りを使う）
  let li = level.fixtures.find((f) => f.type === 'stairs')?.li ?? 0;
  if (level.lights.length < MAX_STATIC_LIGHTS) {
    const L2 = { x, y: 1.7, z, col, int: 1.8, rad: 8.5, type: 'bstairs', ph: 0, f: 1 };
    level.lights.push({ ...L2, vis: computeVis(L2, level.tile) });
    li = level.lights.length - 1;
  }
  level.fixtures.push({ type: 'bstairs', x, z, col, li, acc: 0, ph: 0 });
  level.fixCell.set(c, { ch: '>', col });
  level.bstairs = { cell: c, key };
}
/**
 * 最深部の支度。王座の位置を覚え、小さな生き物だけを残す。昔の旅では最も天井の高い床を探す。
 */
export function setupFinal(): void {
  const c0 = throneCell(currentLevel());
  currentLocation.monsters = currentLocation.monsters.filter((m) => m.ty.critter);
  currentLocation.finalEncounter = { c0, boss: null, bossT: -1, summonT: 12, said: false };
}
/** 伝説の物が3つそろってから王の影が立ち上がるまでの秒と、そのうち、三つの光が手を離れてからの秒（drawRise が描く） */
export const RISE_WAIT = 6.4,
  LIGHTS_GO = 3.8;
/**
 * 最深部を dt 秒進める：着いた時の一言、伝説の物が3つそろっていれば、三つの光が立つ所へ飛んでいき、王の影が立ち上がる。影は体力が半分を切ると二つ目の姿になり、
 * 生きている間は、亡霊が4体より少なければ、14秒ごとに2体呼び出す
 */
export function updateFinal(dt: number): void {
  if (!currentLocation.finalEncounter || !isFinal() || adventure.dead) return;
  if (!currentLocation.finalEncounter.said && ui.started) {
    currentLocation.finalEncounter.said = true;
    setTimeout(
      () => msg(say('<b style="color:#bfe4ff">.</b>底に着いた。光の届かない、静かな闇だ。手の中で、三つの光が震えている。')),
      1600,
    );
  }
  // with the three legendary things in hand, the shadow rises a little after you arrive
  if (!currentLocation.finalEncounter.boss && currentLocation.finalEncounter.bossT < 0 && legendAll())
    currentLocation.finalEncounter.bossT = RISE_WAIT;
  if (currentLocation.finalEncounter.bossT > 0) {
    const was = currentLocation.finalEncounter.bossT;
    currentLocation.finalEncounter.bossT -= dt;
    if (was > LIGHTS_GO && currentLocation.finalEncounter.bossT <= LIGHTS_GO) {
      sHeal(player.x, player.z);
      msg(
        currentLevel().dais
          ? say('<b style="color:#ffd98a">*</b>三つの光が手を離れた。足元の光の跡をたどり、王座へ。')
          : say('<b style="color:#ffd98a">*</b>三つの光が手を離れ、闇の奥へ飛んでいった。'),
      );
    }
    if (currentLocation.finalEncounter.bossT <= 0) spawnFinalBoss();
  }
  const b = currentLocation.finalEncounter.boss;
  if (b && !b.dead && !b.phase2 && (b.hp ?? NaN) < (b.maxHp ?? NaN) * 0.5) {
    transformShadow(b);
    standStill(b, MORPH_SEC);
  }
  if (b && (b.invulnT ?? NaN) > 0) b.invulnT = (b.invulnT ?? NaN) - dt;
  if (b && !b.dead) {
    currentLocation.finalEncounter.summonT -= dt;
    if (currentLocation.finalEncounter.summonT <= 0) {
      currentLocation.finalEncounter.summonT = 14;
      const n = currentLocation.monsters.filter((m) => !m.dead && m.key === 'W').length;
      if (n < 4) {
        for (let k = 0; k < 2; k++) {
          const a = visualRandom() * 6.28,
            cx = Math.floor((b.x + Math.cos(a) * 2.5) / CELL),
            cz = Math.floor((b.z + Math.sin(a) * 2.5) / CELL),
            c = cz * MAP_WIDTH + cx;
          if (currentLevel().tile[c] !== TILE_FLOOR) continue;
          const s = makeMonster({ key: 'W', cx, cz, g: -1, lead: true });
          s.sleep = false;
          s.aware = 1.25;
          s.noticed = true;
          currentLocation.monsters.push(s);
          for (let q = 0; q < 16; q++) {
            const an = visualRandom() * 6.28;
            spawn(s.x, 0.6, s.z, Math.cos(an), 0.4 + visualRandom(), Math.sin(an), 0.8, glyphIndex('.'), 0.14, 0.6, 0.4, 1.2, 0);
          }
        }
        msg(say`<b style="color:#a98cff">W</b>影が身をよじり、闇の中から亡霊を呼び出した。`);
      }
    }
  }
}
export function spawnFinalBoss(): void {
  const R = must(adventure.history).rulers,
    last = nth(R, R.length - 1),
    cx = must(currentLocation.finalEncounter).c0 % MAP_WIDTH,
    cz = (must(currentLocation.finalEncounter).c0 / MAP_WIDTH) | 0;
  const ceilH = currentLevel().ceil[must(currentLocation.finalEncounter).c0] || 6;
  MONSTER_TYPES['final'] = {
    ...lookup(MONSTER_TYPES, 'L'),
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
  // 六枚の羽が立ち上がった時と同じ向きで姿を現す。最初の一瞬だけ横を向かない。
  b.yaw = b.dirYaw = Math.atan2(player.x - b.x, player.z - b.z);
  currentLocation.monsters.push(b);
  must(currentLocation.finalEncounter).boss = b;
  sRumble(0.9, 3);
  vfx.shake = Math.max(vfx.shake, 0.34);
  vfx.flash = Math.max(vfx.flash, 0.12);
  for (let q = 0; q < 90; q++) {
    const a = visualRandom() * 6.28,
      e = visualRandom();
    spawn(
      b.x + Math.cos(a) * e * 2,
      0.2,
      b.z + Math.sin(a) * e * 2,
      Math.cos(a) * 0.6,
      1 + visualRandom() * 3,
      Math.sin(a) * 0.6,
      1.6 + visualRandom(),
      glyphIndex(pickVisual(['%', '#', '.', '&'])),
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
  if (!currentLocation.level || currentLocation.branch || currentLocation.realm || currentLocation.inter || !ui.started || ui.gallery)
    return;
  const k = currentLocation.level.stratum && currentLocation.level.stratum.k;
  if (!['cavern', 'ruins', 'magma', 'abyss'].includes(k) || adventure.progress.strata.has(k)) return;
  adventure.progress.strata.add(k);
  adventure.maxHp += 4;
  player.hp = Math.min(adventure.maxHp, player.hp + 4);
  renderStatus();
  setTimeout(() => {
    sHeal(player.x, player.z);
    msg(say('<b style="color:#ffd9a0">+</b>新しい層の空気が、体を強くした。最大体力 +4。'));
  }, 2200);
}
// 番号がずれないよう、未取得品が残る間は取得済みの物も保管する。枠選択の祭壇は離れると確定するので取得済みとする。
function stashExtra(): void {
  if (!currentLocation.level) return;
  const ex = currentLocation.level.items.slice(currentLocation.initialItemCount);
  // 全部取った後なら覚えない（取った印 runState.taken が当たるのは階を作った時の物だけなので、後で増えた物の番号がずれても構わない）
  if (ex.every((o) => o.taken)) return;
  // 写しにする（元の物は取っていないままにして、この後の settleSlotPick が見つけて枠を開ける）
  (adventure.runState.left ??= {})[placeKey()] = ex.map((o) => (o.grp?.startsWith('slotpick') && !o.taken ? { ...o, taken: true } : o));
}
export function openCell(i: number, origin = i): number {
  return prizeCell(currentLevel(), i, { origin });
}
// 途中保存の extra と重複しないよう、戻した物は保管先から取り除く。前の時計で記録した時刻は、すぐ拾える値に直す。
function unstashExtra(): void {
  const left = adventure.runState.left,
    k = placeKey(),
    ex = left?.[k];
  if (!left || !ex) return;
  delete left[k];
  // 支道は、最深部の手前から入り直すと、深さが違うので階の作りも変わる。取れない所になる物は、近くへずらす
  returnPrizes(currentLevel(), ex, clock.gameTimeSeconds, adventure.runState.lanterns?.[memKey()]);
}
/**
 * 選ばれなかった空の枠の祭壇があれば、最初の選択肢の枠を開け、組の物を取ったことにする（枠を選ぶ祭壇から離れた時と、選ばずに次の空の枠を拾った時。
 * 組は1つしか残らないので、選択肢は置いた時のまま開けられる）。配列から消さないのは、並びの番号を変えないため
 */
export function settleSlotPick(): void {
  if (!adventure.runState || !adventure.runState.slotPend || !currentLocation.level) return;
  const grp = adventure.runState.slotPend,
    left = (currentLocation.level.items || []).filter((x) => x.grp === grp && !x.taken),
    o = left[0];
  for (const x of left) x.taken = true;
  if (o) {
    applyOpen(must(o.target));
    msg(say`<span class="lab">選ばれなかった空の枠は、${o.label}を開けた。</span>`);
  }
  adventure.runState.slotPend = null;
}
export function showStratum(st: { name: string; special?: boolean; branch?: boolean; realm?: boolean; n?: number }): void {
  // oxlint-disable-next-line typescript/no-misused-spread -- 層の名前は絵文字の無い日本語（1文字ずつ空ける）
  const name = lang.table ? sayTitle(st.name) : [...st.name].join(' ');
  banner(bannerTop(st.special ? say('特 別 な 階') : st.branch ? say('支 道') : st.realm ? say('異 界') : say`第 ${st.n} 層`), name);
}
export function initEvents(): void {
  currentLocation.events = [];
  currentLevel().collapsed = false;
  currentLevel().pit = new Uint8Array(CELL_COUNT);
  currentLevel().rooms.forEach((r, ri) => {
    if (r.vault && r.vault.k === 'oracle' && r.valtar && r.valtar.length)
      currentLocation.events.push({ type: 'oracle', cell: nth(r.valtar, 0), done: adventure.runState.lanterns?.[memKey()]?.read ?? false });
    if (ri === 0) {
      for (const tp of currentLevel().teles || []) currentLocation.events.push({ type: 'tele', a: tp.a, b: tp.b, lock: -1 });
      // 初回は毎フレームの乱数の外で決める。描画用の識別子の数や、ほかの火口の有無で時刻をずらさない。
      for (const e of currentLevel().erupts || []) {
        visualRandom(); // 以前と同じく1回進め、直後の灰の初期化や、次の探索の乱数をずらさない。
        const t = firstEruption(levelSeed(), e.src);
        currentLocation.events.push({ type: 'erupt', src: e.src, order: e.order.slice(), state: 0, t, k: 0 });
      }
    }
    const md = r.mdata;
    if (!md) return;
    if (md.type === 'statues')
      for (const c of md.awaken || []) currentLocation.events.push({ type: 'statue', cell: c, done: false, active: false, t: 0 });
    if (md.type === 'collapse' && md.pit?.length) currentLocation.events.push({ type: 'collapse', cells: md.pit, ri, state: 0, t: 0 });
    if ((md.type === 'flood' || md.type === 'lavaflow') && md.order)
      currentLocation.events.push({ type: md.type, ri, order: md.order.slice(), src: md.src, state: 0, t: 0, k: 0 });
    if (md.type === 'crypt' && must(md.tombs).length)
      currentLocation.events.push({ type: 'haunt', ri, tombs: must(md.tombs).map((tb) => tb.i), done: false, t: -1 });
  });
}
const sightLines = Array.from({ length: 300 }, (_, k) => {
  const a = (k / 300) * Math.PI * 2;
  return { dx: Math.cos(a), dz: Math.sin(a) };
});
const openSight = new Uint8Array(CELL_COUNT);
/** 見えるマスを数え直す（300 の向きに 18 マスまで。壁・背の高い茂み・柱・閉じた扉で止まる。見えたマスは覚える） */
export function computeFOV(): void {
  const stamp = ++currentLocation.fovStamp,
    { tile, doors, doorAt } = currentLevel(),
    { visibleCellStamps, explored } = currentLocation,
    ox = player.x / CELL,
    oz = player.z / CELL,
    pcF = Math.floor(oz) * MAP_WIDTH + Math.floor(ox);
  openSight.fill(0);
  for (const { dx, dz } of sightLines) {
    for (let s = 0; s < 18; s += 0.25) {
      const x = ox + dx * s,
        z = oz + dz * s,
        cx = Math.floor(x),
        cz = Math.floor(z);
      if (cx < 0 || cz < 0 || cx >= MAP_WIDTH || cz >= MAP_HEIGHT) break;
      const i = cz * MAP_WIDTH + cx;
      if (openSight[i]) continue;
      visibleCellStamps[i] = stamp;
      explored[i] = 1;
      const tt = tile[i];
      if (tt === TILE_WALL) break;
      if (s > 0.9 && i !== pcF && tallAt(i)) break;
      if (tt === TILE_PILLAR && Math.hypot(x - cx - 0.5, z - cz - 0.5) < 0.28) break;
      const di = nth(doorAt, i);
      if (di >= 0 && i !== pcF && !nth(doors, di).gone && nth(doors, di).o < 0.35 && s > 0.3) break;
      // 同じマスを多くの線が通る。柱は通る位置、足元の茂みや扉は距離によって判定が違うので覚えない。
      if (tt !== TILE_PILLAR && (s > 0.9 || i === pcF)) openSight[i] = 1;
    }
  }
}
/**
 * 階の中の出来事を調べる（first なら着いた時の伝言）：初めて入った部屋・壁の彫刻・下り階段を見つけた・上り階段と支道と異界の門と崩れた穴と下り階段を
 * 踏んだ（封じられた階段は伝言だけ）・見た所の割合
 */
export function checkEvents(first?: boolean): void {
  const pc = Math.floor(player.z / CELL) * MAP_WIDTH + Math.floor(player.x / CELL);
  const ri = nth(currentLevel().roomOf, pc);
  if (first)
    msg(
      currentLocation.depth === 1
        ? say('<b style="color:#c9b8ff">@</b>石の迷宮に降り立った。闇の奥で、何かが息づいている。')
        : say`<b style="color:#ffcf7a">&gt;</b>深度 ${currentLocation.depth}。光はより鮮やかに、闇はより深くなった。`,
    );
  if (ri >= 0 && !currentLocation.visitedRooms.has(ri)) {
    currentLocation.visitedRooms.add(ri);
    const room = nth(currentLevel().rooms, ri),
      th = must(room.theme);
    if (room.court) sCourt(room.court.kind, ...cellCenter(room.cy * MAP_WIDTH + room.cx));
    msg(`<b style="color:${css(th.col)}">${room.cave ? '~' : '*'}</b>${th.msg}`);
    const km = room.kindMsg;
    if (km) msg(`<b style="color:${css(th.col)}">=</b>${km}`);
    const mc = room.machine;
    if (mc) {
      const mi = lookup(MACHINE_INFO, mc);
      msg(`<b style="color:${css(mi.col)}">${mi.ch}</b>${mi.msg}`);
    }
  }
  if (!currentLevel().engrSeen && currentLevel().engr.size) {
    for (const k of currentLevel().engr.keys()) {
      const i = k >> 2;
      if (
        currentLocation.visibleCellStamps[i] === currentLocation.fovStamp &&
        Math.hypot(((i % MAP_WIDTH) + 0.5) * CELL - player.x, (((i / MAP_WIDTH) | 0) + 0.5) * CELL - player.z) < 7
      ) {
        currentLevel().engrSeen = true;
        msg(say('<b style="color:#ffdca0">#</b>壁に彫刻が刻まれている。見つめれば、そこに描かれた出来事が読み取れる。'));
        break;
      }
    }
  }
  if (!isFinal() && !currentLocation.stairsSeen && currentLocation.visibleCellStamps[currentLevel().stairs] === currentLocation.fovStamp) {
    currentLocation.stairsSeen = true;
    msg(say('<b style="color:#ffcf7a">&gt;</b>金色に輝く下り階段を見つけた。踏み込めば、さらに深い階層へ。'));
  }
  if (ui.started && !adventure.dead && !ui.gallery && !player.fall && !currentLocation.transition) {
    const level = currentLevel(),
      k = rubbingAt(level, pc);
    if (k && !adventure.runState.rubbings?.includes(k)) {
      const seen = (adventure.runState.rubbings ??= []);
      seen.push(k);
      keepRubbings([k]);
      const whole = reveal(k, seen);
      // 戦闘の伝言に流されても、地名の隣で読み取れるようにする。
      level.rubbing = { key: k, paired: !!whole, until: clock.gameTimeSeconds + 5 };
      renderStatus();
      sRubbing(player.x, player.z, !!whole);
      const stamp = '<b style="color:#ffcf7a">[' + sigil(k) + ']</b> ';
      msg(stamp + say`${say(carvings[k].name)}の拓本を年代記に挟んだ。`);
      msg(whole ? stamp + say('印がつながった。伝承 +1') + ' ' + whole : stamp + say(carvings[k].note));
    } else if (level.rubbing && level.rubbing.until <= clock.gameTimeSeconds) {
      delete level.rubbing;
      renderStatus();
    }
  }
  if (currentLocation.lockCell >= 0) {
    const lx = ((currentLocation.lockCell % MAP_WIDTH) + 0.5) * CELL,
      lz = (((currentLocation.lockCell / MAP_WIDTH) | 0) + 0.5) * CELL;
    if (Math.hypot(player.x - lx, player.z - lz) > 1.6) currentLocation.lockCell = -1;
  }
  // 細剣で斬り抜ける間は階段と門を通り過ぎられる。着地してその場にいるなら、いつもどおり移る。
  // 崩れた穴は避けられない。
  const canLeave = ui.started && !player.lunge;
  if (canLeave && !currentLocation.transition && currentLevel().upstairs >= 0 && currentLocation.lockCell !== currentLevel().upstairs) {
    const ux = ((currentLevel().upstairs % MAP_WIDTH) + 0.5) * CELL,
      uz = (((currentLevel().upstairs / MAP_WIDTH) | 0) + 0.5) * CELL;
    if (Math.hypot(player.x - ux, player.z - uz) < STAIR_RADIUS) {
      currentLocation.transition = { phase: 'out', t: 0, regen: false, go: 'up' };
      sStairs(true);
      msg(say('<b style="color:#c9b8ff">&lt;</b>上り階段を上り、来た道を引き返す……'));
    }
  }
  if (canLeave && !currentLocation.transition && currentLevel().bstairs && currentLocation.lockCell !== must(currentLevel().bstairs).cell) {
    const bx = ((must(currentLevel().bstairs).cell % MAP_WIDTH) + 0.5) * CELL,
      bz = (((must(currentLevel().bstairs).cell / MAP_WIDTH) | 0) + 0.5) * CELL;
    if (Math.hypot(player.x - bx, player.z - bz) < STAIR_RADIUS) {
      currentLocation.transition = { phase: 'out', t: 0, regen: false, go: 'branch' };
      sStairs(false);
      msg(
        say`<b style="color:${css(lookup(BRANCHES, must(currentLevel().bstairs).key).col)}">&gt;</b>本道を外れ、${lookup(BRANCHES, must(currentLevel().bstairs).key).name}へ続く脇道を下りていく……`,
      );
    }
  }
  if (canLeave && !currentLocation.transition && currentLevel().portal && currentLocation.lockCell !== must(currentLevel().portal).cell) {
    const px2 = ((must(currentLevel().portal).cell % MAP_WIDTH) + 0.5) * CELL,
      pz2 = (((must(currentLevel().portal).cell / MAP_WIDTH) | 0) + 0.5) * CELL;
    if (Math.hypot(player.x - px2, player.z - pz2) < 1.0) {
      currentLocation.transition = { phase: 'out', t: 0, regen: false, go: 'realm' };
      sPortal();
      msg(say`<b style="color:${css(lookup(REALMS, must(currentLevel().portal).key).col)}">0</b>揺らめく門をくぐった……`);
    }
  }
  const sx = ((currentLevel().stairs % MAP_WIDTH) + 0.5) * CELL,
    sz = (((currentLevel().stairs / MAP_WIDTH) | 0) + 0.5) * CELL;
  if (ui.started && !currentLocation.transition && currentLevel().pit && must(currentLevel().pit)[pc]) {
    currentLocation.transition = { phase: 'out', t: 0, regen: false };
    player.fall = true;
    sFall();
    msg(say('<b style="color:#ffa060">:</b>崩れた穴へ身を投じ、下の階層へと落ちていく……'));
  }
  if (
    canLeave &&
    !currentLocation.transition &&
    currentLocation.lockCell !== currentLevel().stairs &&
    Math.hypot(player.x - sx, player.z - sz) < STAIR_RADIUS &&
    !isFinal()
  ) {
    if (stairsGuarded()) {
      if (clock.gameTimeSeconds - (updatePlayer.sealT || -99) > 6) {
        updatePlayer.sealT = clock.gameTimeSeconds;
        sDenied();
        msg(say('<b style="color:#ff8a8a">=</b>階段は、見えない封に閉ざされている。控えの間に潜むものを退ければ、解けるだろう。'));
      }
    } else if (descentSealed()) {
      if (clock.gameTimeSeconds - (updatePlayer.sealT || -99) > 9) {
        updatePlayer.sealT = clock.gameTimeSeconds;
        sDenied();
        msg(say('<b style="color:#a98cff">.</b>階段の先は、底の見えない闇に塞がれている。三つの窪みが、何かを待つように淡く光っている。'));
        if (currentLevel().bstairs) msg(say('<b style="color:#c9b8ff">&gt;</b>そばの床に、取り残した光のほうへ下る脇道が口を開けている。'));
      }
    } else {
      currentLocation.transition = { phase: 'out', t: 0, regen: false };
      sStairs(false);
      msg(
        legendAll() && currentLocation.depth === FINAL_DEPTH - 1
          ? say('<b style="color:#ffe9b0">*</b>三つの光が闇を押し分けた。最後の階段を、底へと降りていく……')
          : say('<b style="color:#ffcf7a">&gt;</b>光の螺旋に身を委ね、さらに深くへ降りていく。'),
      );
    }
  }
  let ex = 0;
  for (let i = 0; i < CELL_COUNT; i++) {
    const tt = currentLevel().tile[i];
    if (currentLocation.explored[i] && (tt === TILE_FLOOR || tt === TILE_PILLAR)) ex++;
  }
  const exP = Math.min(100, Math.round((ex / currentLevel().floorCount) * 100));
  if (exP !== hudInfo.explored) {
    hudInfo.explored = exP;
    if (ui.helpOn) renderHelp();
  }
}
// タイトル裏の階も、同じ時点（文字の組み立てやイベントの初期化より前）で候補を決める。
// 開発用の階指定では背景の差し替えより早くシードと深さが変わるため、書き込むときに鍵を照合する。
const plans = new WeakMap<Level, { key: string; lamps: Lanterns }>();
function planLanterns(): void {
  if (adventure.runState.layout === 0 || ui.gallery) return;
  const region = isFinal()
    ? 'throne'
    : (currentLocation.branch?.key ?? currentLocation.realm?.key ?? currentLocation.inter?.key ?? currentLevel().stratum.k);
  const key = memKey(),
    lamps = adventure.runState.lanterns?.[key] ?? lanternSites(currentLevel(), region, levelSeed(), adventure.runState.layout);
  if (!lamps) return;
  if (region === 'oracle') {
    const level = currentLevel();
    const pair = reflection(level, lamps);
    if (pair) level.reflection = pair;
    if (lamps.read) lightReflection(level);
  }
  plans.set(currentLevel(), { key, lamps });
  if (ui.started) placeLanterns();
}

export function placeLanterns(): void {
  const l = currentLocation.level;
  if (!l || l.lanterns || adventure.runState.layout === 0 || ui.gallery) return;
  const plan = plans.get(l);
  if (!plan || plan.key !== memKey()) return;
  // 再訪では周囲の祭壇や落とし物が変わっても、最初に見た位置と選択肢を保つ。
  const memory = (adventure.runState.lanterns ??= {});
  l.lanterns = memory[plan.key] ??= plan.lamps;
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
  currentLocation.level = generate(seedOverride !== undefined ? seedOverride : levelSeed(), currentLocation.depth);
  const tGen = performance.now(),
    shape = adventure.week === undefined ? 0 : shapeOf(currentLocation.level);
  if (isFinal()) {
    const l = currentLocation.level;
    l.finalVault = true;
    // この先には降りられない。組み立てと保存に使う座標と灯りは残し、出口を示す物だけ外す。
    l.fixtures = l.fixtures.filter((f) => f.type !== 'stairs');
    if (l.fixCell.get(l.stairs)?.ch === '>') l.fixCell.delete(l.stairs);
  }
  openLostBranch();
  const door = returnDoor();
  blaze.frozen = new Map();
  placeRunesForLevel();
  currentLocation.initialItemCount = currentLevel().items.length;
  unstashExtra();
  planLanterns();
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
  // 階の場所ごとの空気は、前の階の物を持ち越さずに 1 から始める
  vfx.ambK = 1;
  must(graphics.uniforms).uAmb.value = currentLevel().prof.ambient;
  hudInfo.explored = 0;
  const tBuild = performance.now();
  buildWorld();
  const tBuilt = performance.now();
  updateWater();
  currentLocation.fixtures = currentLevel().fixtures;
  // map に直接渡すと、配列の添字が makeMonster の乱数引数に入る。
  currentLocation.nextMonsterSequence = 0;
  currentLocation.monsters = currentLevel().spawns.map((s) => makeMonster(s));
  currentLocation.initialMonsterCount = currentLocation.monsters.length;
  if (currentLocation.branch && adventure.runState.lordsDone && adventure.runState.lordsDone.has(currentLocation.branch.key))
    currentLocation.monsters = currentLocation.monsters.filter((m) => m.key !== 'lord');
  currentLocation.finalEncounter = null;
  if (isFinal()) setupFinal();
  for (const m of currentLocation.monsters) if (!m.isLead) m.leader = currentLocation.monsters.find((o) => o.g === m.g && o.isLead) || null;
  // 演出で乱数を消費しても眠っている敵が変わらないようにする。
  {
    const sr = keyedRand('sleep', levelSeed());
    for (const m of currentLocation.monsters) if (m.ty.beast || (m.ty.dragon && sr() < 0.9)) m.sleep = true;
    const asleep = new Set();
    for (const m of currentLocation.monsters) if (m.isLead && (m.g ?? NaN) >= 0 && m.ty.form !== 'eel' && sr() < 0.1) asleep.add(m.g);
    for (const m of currentLocation.monsters) if (asleep.has(m.g)) m.sleep = true;
    // 1階目の始まりに近い群れは眠らせる。入ってすぐ、周りを見る前に囲まれないように。初めての一撃（眠っている物には3倍）の見せ場にもなる
    if (currentLocation.depth === 1 && !currentLocation.branch && !currentLocation.realm && !currentLocation.inter) {
      const s0 = currentLevel().start,
        near = new Set(
          currentLocation.monsters
            .filter((m) => m.isLead && Math.hypot(m.cx - (s0 % MAP_WIDTH), m.cz - ((s0 / MAP_WIDTH) | 0)) * CELL < CALM_START)
            .map((m) => m.g),
        );
      for (const m of currentLocation.monsters) if (near.has(m.g) && !m.ty.critter && !m.ty.peaceful && m.ty.form !== 'eel') m.sleep = true;
    }
  }
  // 前に倒した物は除く（眠りを決めた後で除く。先に除くと、眠りを決める乱数を引く数が変わり、残った物の眠りが変わる）
  {
    const sl = adventure.runState.slain,
      ls = levelSeed();
    if (sl && sl.size) currentLocation.monsters = currentLocation.monsters.filter((m) => !sl.has(ls + ':' + m.seq));
  }
  ui.noticeMsgT = {};
  stealth.hudKey = '';
  currentLocation.explored = new Uint8Array(CELL_COUNT);
  currentLocation.mem = new Float32Array(CELL_COUNT * 3);
  currentLocation.visibleCellStamps = new Uint32Array(CELL_COUNT);
  currentLocation.fovStamp = 1;
  {
    const pm = explorationByPlace.get(memKey());
    currentLocation.bridgeSteps = new Map(pm?.bridgeSteps);
    if (pm) {
      currentLocation.explored.set(pm.explored);
      currentLocation.mem.set(pm.mem);
    }
  }
  currentLocation.visitedRooms = new Set();
  currentLocation.stairsSeen = false;
  player.rally = 0;
  fight.rallyMotes = [];
  fight.rockfall = null;
  if (adventure.runStats && !ui.gallery) adventure.runStats.maxDepth = Math.max(adventure.runStats.maxDepth || 0, currentLocation.depth);
  setTimeout(strataGrowth, 50);
  if (ui.started && !ui.gallery && !adventure.dead && !currentLocation.arrive) {
    const sp = currentLocation.inter ? lookup(SPECIALS, currentLocation.inter.key) : null;
    if (sp && (sp.k === 'town' || sp.k === 'oracle')) {
      player.hp = adventure.maxHp;
      setTimeout(() => msg(say('<b style="color:#ffd9a0">+</b>静かな場所だ。張りつめていた体が、すっかりほどけた。')), 1600);
    } else if (player.hp < adventure.maxHp) {
      player.hp = Math.min(adventure.maxHp, player.hp + adventure.maxHp * 0.05);
      setTimeout(() => msg(say('<span class="lab">階段を降りると、少し息が整った。</span>')), 1600);
    }
  }
  player.x = ((currentLevel().start % MAP_WIDTH) + 0.5) * CELL;
  player.z = (((currentLevel().start / MAP_WIDTH) | 0) + 0.5) * CELL;
  player.vx = player.vz = 0;
  player.yaw = currentLevel().entryYaw ?? currentLevel().startYaw;
  player.pitch = -0.04;
  currentLocation.lockCell = -1;
  if (door >= 0) {
    const { cell, yaw } = returnPoint(currentLevel(), door, currentLocation.monsters);
    player.x = ((cell % MAP_WIDTH) + 0.5) * CELL;
    player.z = (Math.floor(cell / MAP_WIDTH) + 0.5) * CELL;
    player.yaw = yaw;
    currentLocation.lockCell = door;
  }
  currentLocation.arrive = null;
  stealth.sneak = false;
  lantern.r = 8.2;
  lantern.k = 1;
  currentLocation.riverCells = [];
  for (let i = 0; i < CELL_COUNT; i++)
    if (currentLevel().flow[i] && (currentLevel().liquid[i] === LQ_WATER || currentLevel().liquid[i] === LQ_DEEP))
      currentLocation.riverCells.push(i);
  blaze.trampled = [];
  secondsOnIce.clear();
  ui.tallMsg = false;
  currentLocation.brimMsg = false;
  player.lastCell = -1;
  player.netT = 0;
  player.numbT = 0;
  blaze.scent = new Float32Array(CELL_COUNT);
  currentLocation.webMsg = false;
  currentLocation.webBurnMsg = false;
  currentLocation.repairMsg = false;
  renderCounts.particleCount = 0;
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
    // 着地音までの描画で傷が変わらないよう、ここで決める。再開や転移で離れた階の傷も持ち越さない。
    const landing = currentLevel(),
      damage = 2 + Math.floor(keyedRand('fall', levelSeed())() * 3);
    setTimeout(() => {
      if (currentLocation.level === landing) hurtPlayer(damage, '落下の衝撃');
    }, 300);
  }
  if (currentLevel().stratum !== currentLocation.lastStratum) {
    if (currentLocation.lastStratum !== null) {
      showStratum(currentLevel().stratum);
      startDawn();
      if (currentLevel().stratum.msg) msg(`<b style="color:#c9b8ff">=</b>${currentLevel().stratum.msg}`);
    }
    currentLocation.lastStratum = currentLevel().stratum;
  }
  enterEchoes(shape);
  took('newLevel', t0, { gen: Math.round(tGen - t0), build: Math.round(tBuilt - tBuild) });
}
/**
 * 死んだ時（勝った後は何もしない）：動きを止め、伝承を受け取り、墓に遺せる物を選ぶ結果の画面を出す（選び直すと描き直す。［新しい探索へ］で次の探索）
 */
export function die(cause: string): void {
  if (adventure.won) return;
  const t0 = performance.now();
  adventure.dead = true;
  dropRun();
  keys.KeyW = keys.KeyA = keys.KeyS = keys.KeyD = false;
  const el = document.getElementById('death');
  if (!el) return;
  const secs = Math.floor(elapsedRunSeconds()),
    mm = Math.floor(secs / 60),
    ss = String(secs % 60).padStart(2, '0');
  const f = (t: string) => `<span class="f">${t}</span>`;
  adventure.runStats.cause = cause;
  leaveEmber(cause);
  const R = awardLore(false);
  ui.graveCands = ui.gallery || adventure.week !== undefined ? [] : graveCandidates();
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
        say`${f('|')}    <span class="lab">${resultPlace()}　Lv${adventure.progress.n}　倒した敵 ${adventure.runStats.kills}　時間 ${mm}:${ss}</span>`,
        f('|'),
        ...loreRows(R, f),
        ...lastMark(adventure.runState.rubbings, f('|')),
        f('|'),
        say`${f('|')}  <b>次の探索へ</b>`,
        ...unlockRows(f),
        ...(ui.graveCands.length ? graveRows(f) : []),
        f('|'),
        `${f('|')}  ${adventure.history ? say`${adventure.history.civ.name}の地に、またひとつ灯りが消えた。` : ''}`,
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
export function resetRunProgress(): void {
  adventure.maxHp = 40;
  adventure.progress = { n: 1, exp: 0, pending: 0, bless: {}, strata: new Set() };
  adventure.runTrials = startTrials();
  player.hp = adventure.maxHp;
  adventure.runStats = {
    kills: 0,
    startedAtSeconds: clock.gameTimeSeconds,
    maxDepth: currentLocation.depth,
    initialReactionCount: saved.knownReactions.size,
    beastsNew: 0,
  };
  resetRunes();
}

export function newRun(): void {
  const t0 = performance.now();
  saveGrave();
  document.body.classList.remove('over');
  const el = document.getElementById('death');
  if (el) el.classList.remove('show', 'won');
  ui.endDraw = null;
  dropRun();
  adventure.dead = false;
  // 「同じ世界」の探索の後は、今週の同じ世界にもう一度
  if (adventure.week !== undefined) adventure.week = weekOf(Date.now());
  adventure.echo = undefined;
  adventure.runSeed = adventure.week === undefined ? (Math.random() * 1e9) >>> 0 : weekSeed(adventure.week);
  adventure.shotSequence = 0;
  currentLocation.depth = 1;
  currentLocation.branch = null;
  currentLocation.realm = null;
  currentLocation.inter = null;
  explorationByPlace.clear();
  currentLocation.arrive = null;
  currentLocation.transition = null;
  player.fall = false;
  ui.gallery = null;
  {
    const gp = document.getElementById('gal');
    if (gp) gp.classList.remove('show');
  }
  resetRunProgress();
  newLevel();
  startDawn();
  took('newRun', t0);
}
