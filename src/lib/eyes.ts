// 自動で遊ぶ役の判断に渡すのは、画面と音で人にも分かる情報だけ。集計用の rec を判断に使わない。
import { zoneNear } from './acts.ts';
import { must, nth } from './array.ts';
import { altarOpts, guardedNow } from './altars.ts';
import { arrowTargets } from './arrows.ts';
import { workshops } from './workshops.ts';
import { shopTrail, underfoot } from './street-guide.ts';
import { knownAisle } from './dais.ts';
import { canIdentify } from './cover.ts';
import { hurtPlayer } from './combat.ts';
import { atkType, isTwo } from './gear.ts';
import { descentSealed, legendAll } from './legend.ts';
import { isFinal, placeKey } from './levels.ts';
import { fireAt, hostile, seekable } from './monsters.ts';
import { stairsGuarded } from './omens.ts';
import { clamp } from './rng.ts';
import { RUNE_DEF, type Rune, runeTraits } from './runes.ts';
import {
  elapsedRunSeconds,
  currentLevel,
  type Mob,
  adventure,
  blaze,
  clock,
  fight,
  gear,
  graphics,
  currentLocation,
  player,
  saved,
  ui,
} from './state.ts';
import { CELL, LQ_BOG, LQ_DEEP, LQ_LAVA, MAP_WIDTH, CELL_COUNT, TILE_CHASM, TILE_FLOOR, cellCenter } from './world.ts';

/** 遊ぶ役が見る、持っている物 */
const thing = (r: Rune | null | undefined) =>
  r
    ? {
        uid: r.uid,
        type: r.type,
        cat: RUNE_DEF[r.type]?.cat ?? '',
        two: !!RUNE_DEF[r.type]?.two,
        strong: !!r.strong,
        lv: runeTraits(r).reduce((s, t) => s + t.lv, 0),
      }
    : null;
/** 生き物 m が画面の中にいるか（目の向きから、画面の横の広さの半分の内） */
const inFront = (m: Mob): boolean => {
  const half = Math.atan(Math.tan((graphics.camera.fov * Math.PI) / 360) * graphics.camera.aspect),
    a = Math.atan2(-(m.x - player.x), -(m.z - player.z)) - player.yaw;
  return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < half;
};
// 地図に出た店で、仕事台のある床まで見た物だけ。道案内は足元の灯のうち、現在見える次の一字だけ。
export function townSigns() {
  const l = currentLevel(),
    seen = currentLocation.explored,
    known = adventure.runState.trades ?? [];
  const shops = workshops(l, adventure.runSeed)
    .filter((s) => seen[s.door] && seen[s.cell] && !known.includes(s.kind))
    .map((s) => s.cell);
  const step = shopTrail(l, adventure.runSeed, underfoot(player.x, player.z))?.path[1];
  return {
    shops,
    step: step !== undefined && seen[step] && currentLocation.visibleCellStamps[step] === currentLocation.fovStamp ? step : -1,
    guide: l.lanterns?.guide,
    gifts: known.length,
    read: !!l.lanterns?.read,
  };
}
/** 今、画面と音から分かる事（毎フレーム、遊ぶ役が読む） */
export function eyesNow() {
  const level = currentLevel(),
    know = (i: number): boolean => !!currentLocation.explored[i],
    hs = gear.hands,
    items = level.items
      .map((o, n) => ({ o, n }))
      .filter(({ o }) => !o.taken && know(o.i) && (!o.altar || o.slot === 1))
      .map(({ o, n }) => ({
        n,
        i: o.i,
        kind: o.kind,
        altar: !!o.altar,
        forge: !!o.forge,
        lord: !!o.lord,
        vault: !!o.vault,
        locked: guardedNow(o),
        grp: o.grp ?? '',
        type: o.rune?.type ?? '',
      }));
  if (level.lanterns && !level.lanterns.chosen)
    for (const { i, light } of level.lanterns.stands)
      if (know(i))
        items.push({
          n: -1,
          i,
          kind: 'lantern',
          altar: false,
          forge: false,
          lord: false,
          vault: false,
          locked: false,
          grp: 'lantern',
          type: light,
        });
  return {
    t: clock.gameTimeSeconds,
    place: placeKey(),
    depth: currentLocation.depth,
    branch: currentLocation.branch ? { ...currentLocation.branch } : null,
    realm: currentLocation.realm?.key ?? null,
    inter: currentLocation.inter?.key ?? null,
    final: isFinal(),
    stratum: level.stratum.name,
    moving: !!currentLocation.transition,
    dead: adventure.dead,
    won: !!adventure.won,
    x: player.x,
    z: player.z,
    eye: player.eye,
    yaw: player.yaw,
    pitch: player.pitch,
    hp: player.hp,
    max: adventure.maxHp,
    lvl: adventure.progress.n,
    roll: !!player.roll,
    rollCd: player.rollCd || 0,
    recover: player.recover || 0,
    net: (player.netT ?? 0) > 0,
    swap: !!gear.swapSt,
    beam: !!fight.beamRun && !fight.beamRun.auto,
    cast: gear.castSt ? { h: gear.castSt.h, full: gear.castSt.full, hold: gear.castSt.hold } : null,
    two: isTwo(),
    hands: hs
      ? {
          L: { use: atkType('L'), atk: thing(hs.L.atk), slots: hs.L.slots.slice(0, hs.L.slotN || 2).map(thing) },
          R: { use: atkType('R'), atk: thing(hs.R.atk), slots: hs.R.slots.slice(0, hs.R.slotN || 2).map(thing) },
          B: [hs.B.b0, hs.B.b1].slice(0, adventure.runState.bodyOpen || 0).map(thing),
        }
      : null,
    bag: gear.bag.map(thing),
    levelUp: ui.lvlOpen
      ? ui.lvlOpts.map((o) =>
          o.kind === 'bless' ? { kind: 'bless', k: o.k } : { kind: 'rune', k: o.ru.type, cat: RUNE_DEF[o.ru.type]?.cat },
        )
      : null,
    altar: ui.altarOpen
      ? altarOpts().map((o) => ({
          slot: o.slot ?? 0,
          opt: o.opt ?? 'rune',
          k:
            o.opt === 'forge'
              ? `${String(o.forgeW?.type)}:${String(o.forgeK)}`
              : o.opt === 'open'
                ? String(o.target)
                : (o.rune?.type ?? ''),
          cat: RUNE_DEF[o.rune?.type ?? '']?.cat ?? '',
          two: !!RUNE_DEF[o.rune?.type ?? '']?.two,
          lv: runeTraits(o.rune).reduce((s, t) => s + t.lv, 0),
        }))
      : null,
    mobs: currentLocation.monsters
      .filter((m) => canIdentify(m) && (seekable(m) || hostile(m)))
      .map((m) => ({
        id: m.seq,
        key: m.key,
        name: m.ty.name,
        x: m.x,
        y: m.y + (m.ty.flier ? 0 : 0.6 * m.ty.scale),
        z: m.z,
        s: m.ty.scale,
        vx: m.vlx || 0,
        vz: m.vlz || 0,
        foe: seekable(m),
        hostile: hostile(m),
        sleep: m.sleep,
        noticed: m.noticed,
        wind: Math.max(0, m.wind ?? 0),
        charge: Math.max(0, m.charge ?? 0),
        // 床に出ている、技の当たる所（溜めの残りの秒と、その点が中か。体の幅の分だけ広く見る）
        zones: (m.act?.zones ?? [])
          .filter((zn) => zn.delay <= 0 && zn.left > 0)
          .map((zn) => ({ left: zn.left, hit: (x: number, z: number): boolean => zoneNear(must(m.act).mv, zn, x, z) })),
        // 技の後の隙（動けない残りの秒）
        open: m.act?.phase === 'rest' ? m.act.left : 0,
        hit: (m.hitT ?? 0) > 0,
        boss: !!m.ty.boss,
        beast: !!m.ty.beast,
        elite: !!m.elite,
        shooter: !!m.ty.shooter,
        guard: !!m.ty.guard,
        pop: m.ty.form === 'bloat', // 近づくと破れて、ガスを吐く膨れた体
        deep: m.ty.habitat === 'deep' || m.ty.habitat === 'bog',
        yaw: m.yaw,
        front: inFront(m),
      })),
    shots: fight.foeShots.filter((s) => !s.back).map((s) => ({ x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz })),
    items,
    arrows: arrowTargets().map((a) => ({ x: a.x, z: a.z, ch: a.ch })),
    // 下り階段の向きは矢印でいつも分かる。ほかの出入口は、見てから
    // 目にした道と固定の王座だけ。敵が動いても追わない。
    ...(level.stratum.k === 'town' ? { market: townSigns() } : {}),
    ...(level.dais ? { aisle: knownAisle(level.dais, currentLocation.explored) } : {}),
    stairs: level.finalVault ? -1 : level.stairs,
    stairsSeen: level.stairs >= 0 && know(level.stairs),
    up: level.upstairs >= 0 && know(level.upstairs) ? level.upstairs : -1,
    branchDoor: level.bstairs && know(level.bstairs.cell) ? { i: level.bstairs.cell, key: level.bstairs.key } : null,
    portal: level.portal && know(level.portal.cell) ? { i: level.portal.cell, key: level.portal.key } : null,
    sealed: descentSealed() || !!stairsGuarded(),
    legends: saved.legend ? saved.legend.have.size : 0,
    legendAll: legendAll(),
    lever:
      level.gate && !level.gate.open && know(level.gate.lever)
        ? {
            i: level.gate.lever,
            x: cellCenter(level.gate.lever)[0] + level.gate.ld[0] * 0.6,
            z: cellCenter(level.gate.lever)[1] + level.gate.ld[1] * 0.6,
          }
        : null,
    // 新しい部屋に入った数と、部屋の出来事の進み（何も起きない時間を測る）
    rooms: currentLocation.visitedRooms.size,
    happen: currentLocation.events.reduce((n, e) => n + ('state' in e ? Number(e.state) : 0) + ('done' in e && e.done ? 1 : 0), 0),
    rec: {
      kills: adventure.runStats.kills,
      secs: elapsedRunSeconds(),
      cause: adventure.dead ? (adventure.runStats.cause ?? '') : '',
      hurtBy: hurtPlayer.mc ?? '',
      lordGone: !currentLocation.monsters.some((m) => m.ty.boss && !m.dead),
    },
  };
}
/**
 * 見た所のある地図（マスごと）：0 見ていない・1 歩ける・2 通れない・3 遅い（深い水・沼・クモの巣）・4 火で危ない・5 見つけた罠・6 階を移る所・7 燃えるガスが漂う・8 置物（そのマスは通れないが、角のすき間は通れる）
 */
export function eyesMap(): Uint8Array {
  const level = currentLevel(),
    out = new Uint8Array(CELL_COUNT),
    traps = new Set([
      ...level.traps.filter((t) => !t.hidden && !t.used).map((t) => t.i),
      ...currentLocation.events.flatMap((ev) => (ev.type === 'tele' ? [ev.a, ev.b] : [])), // 転移の陣も、踏むと飛ばされるので、人は罠と同じくよける
    ]),
    webs = new Set(level.webs.filter((w) => !w.gone).map((w) => w.i)),
    exits = new Set([level.stairs, level.upstairs, level.bstairs?.cell ?? -1, level.portal?.cell ?? -1]);
  for (let i = 0; i < CELL_COUNT; i++) {
    if (!currentLocation.explored[i]) continue;
    const l = nth(level.liquid, i),
      pit = !!level.pit?.[i];
    if ((level.tile[i] !== TILE_FLOOR && !(level.tile[i] === TILE_CHASM && pit)) || (l === LQ_LAVA && !level.bridge[i])) out[i] = 2;
    else if (level.solid.has(i)) out[i] = 8;
    else if (level.gate && level.gate.o < 0.7 && level.gate.cell === i) out[i] = 2;
    else if (exits.has(i) || pit) out[i] = 6;
    else if (traps.has(i)) out[i] = 5;
    else if (fireAt(i)) out[i] = 4;
    else if (nth(level.gas, i) > 0.1) out[i] = 7;
    else if (!level.bridge[i] && (l === LQ_DEEP || l === LQ_BOG)) out[i] = 3;
    else if (webs.has(i)) out[i] = 3;
    else out[i] = 1;
    // となりが燃えているマスも、危ないとみなす
    if ((out[i] === 1 || out[i] === 7) && blaze.burning.length && [1, -1, MAP_WIDTH, -MAP_WIDTH].some((o) => fireAt(i + o))) out[i] = 4;
  }
  return out;
}
/** 見回す（マウスを動かした時と同じ。上下の限りも同じ） */
export function eyesTurn(dyaw: number, dpitch: number): void {
  player.yaw += dyaw;
  player.pitch = clamp(player.pitch + dpitch, -1.35, 1.35);
}
/** 迷宮の横のマスの数と、1マスの大きさ */
export const EYES_GRID = { w: MAP_WIDTH, cell: CELL };
