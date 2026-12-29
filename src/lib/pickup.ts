import { lookup, must, nth } from './array.ts';
import { guardedNow, placeChosen, takeRune, vaultArea, healed } from './altars.ts';
import { sChime, sChoose, sHeal, sPickup, sRumble } from './audio.ts';
import { workshops, trades } from './workshops.ts';
import { lights, ringFlag, chooseLight, lanternStory, marketSigns } from './lanterns.ts';
import { css } from './color.ts';
import { damageMonster, hurtPlayer } from './combat.ts';
import { MONSTER_TYPES } from './creatures.ts';
import { applyOpen, makeRune, randomRuneType } from './gear.ts';
import { glyphIndex } from './glyphs.ts';
import { renderHotbar } from './hotbar.ts';
import { renderInv } from './inventory.ts';
import { jp, say } from './lang.ts';
import { getLegend } from './legend.ts';
import { levelSeed, settleSlotPick } from './levels.ts';
import { msg } from './log.ts';
import { hostile, makeMonster, walkSteps } from './monsters.ts';
import { tallAt } from './occlusion.ts';
import { LEGEND_KINDS } from './names.ts';
import { addDynamicGlyph, spawn } from './particles.ts';
import { keyedRand, pickVisual, visualRandom } from './random.ts';
import { RUNE_DEF, SLOT_MAX, thingLabel, runeTraits, traitName } from './runes.ts';
import { saveMeta } from './save.ts';
import { currentLevel, adventure, clock, fight, gear, currentLocation, player, saved, ui, vfx } from './state.ts';
import { renderStatus } from './status.ts';
import { LQ_WATER, MAP_WIDTH, TILE_FLOOR, cellCenter } from './world.ts';
import type { Item } from './generate.ts';

// 番人の力はこの階に残る敵に合わせる。水から出られない種類を陸に呼ぶと、動けずに茂みで明滅する。
function guardPosts(it: Item): { key: string; cells: number[] } | undefined {
  const l = currentLevel();
  const occupied = new Set([l.stairs, l.upstairs, l.bstairs?.cell, l.portal?.cell, l.gate?.cell]);
  for (const m of currentLocation.monsters) if (!m.dead) occupied.add(m.cx + m.cz * MAP_WIDTH);
  const pool = currentLocation.monsters.filter(
    (m) => hostile(m) && !m.ty.boss && !m.ty.invisible && m.key !== 'lord' && MONSTER_TYPES[m.key],
  );
  const available = (i: number): boolean => {
    const [x, z] = cellCenter(i);
    return !occupied.has(i) && !tallAt(i) && Math.hypot(x - player.x, z - player.z) > 2;
  };
  const dry = vaultArea(it, 5).filter(available);
  const keys = new Set(pool.sort((a, b) => (b.maxHp ?? 0) - (a.maxHp ?? 0)).map((m) => m.key));
  keys.add('O');
  for (const key of keys) {
    // 宝と壁を隔てた袋小路には置かない。半径5マスに対して回り込みは10歩まで。
    const distance = walkSteps({ ty: lookup(MONSTER_TYPES, key) }, [it.i], 10);
    const cells = dry.filter((i) => nth(distance, i) > 0);
    // 水辺や茸に囲まれた蔵では、8歩までの浅瀬とその岸も探す。
    if (key === 'O' && !cells.length)
      for (const [i, steps] of distance.entries())
        if (steps > 0 && steps <= 8 && (!l.liquid[i] || l.liquid[i] === LQ_WATER) && available(i)) cells.push(i);
    if (cells.length) return { key, cells };
  }
  return;
}

/** 宝物庫の褒美を取った時：番人が目を覚ます（ev が 'guard'）か、天井が崩れ始める（落石。それ以外） */
export function vaultSprung(it: Item): void {
  const ri = nth(currentLevel().roomOf, it.i),
    room =
      ri >= 0 && currentLevel().rooms[ri] && nth(currentLevel().rooms, ri).cells.length > 6
        ? nth(currentLevel().rooms, ri)
        : { cells: vaultArea(it, 4) };
  if (it.ev === 'guard') {
    const posts = guardPosts(it);
    if (!posts) {
      msg(say('石像の目から光が消えた。'));
      return;
    }
    const { key, cells } = posts;
    const single = cells.length === 1;
    const r = keyedRand('vault', levelSeed(), it.i); // where the guardians stand: its own random, not the look random (visualRandom)
    for (let k = 0; k < 2 && cells.length; k++) {
      const c = nth(cells.splice(Math.floor(r() * cells.length), 1), 0);
      const m = makeMonster({ key, cx: c % MAP_WIDTH, cz: (c / MAP_WIDTH) | 0, g: -1, lead: true });
      m.sleep = false;
      m.aware = 1;
      m.noticed = true;
      m.alert = 1;
      currentLocation.monsters.push(m);
      for (let q = 0; q < 24; q++) {
        const a = visualRandom() * 6.28;
        spawn(
          m.x,
          0.2 + visualRandom() * 1.6,
          m.z,
          Math.cos(a) * 0.8,
          visualRandom() * 0.8,
          Math.sin(a) * 0.8,
          0.9,
          glyphIndex(pickVisual(['#', '%', '.'])),
          0.14,
          0.8,
          0.78,
          0.85,
          0,
        );
      }
    }
    sRumble(0.4, 1.2);
    msg(
      single
        ? say('<b style="color:#ffb0a0">!</b>石像の目に光が灯った。宝の番人が目を覚ます。')
        : say('<b style="color:#ffb0a0">!</b>石像の目に光が灯った。宝の番人たちが、目を覚ます。'),
    );
  } else if (room.cells.length) {
    fight.rockfall = { t: 0, dur: 9, cells: room.cells.filter((c) => currentLevel().tile[c] === TILE_FLOOR), rocks: [], next: 0.2 };
    sRumble(0.5, 2.0);
    msg(say('<b style="color:#ffd0a0">!</b>天井が軋み、崩れ始めた。早く外へ。'));
  }
}

/** 落石を dt 秒進める：崩れる間は、プレイヤーの近くを多めに、石を落とす。石は落ちる影と一緒に描き、落ちきった所のプレイヤーと生き物に当たる */
export function updateRockfall(dt: number): void {
  if (!fight.rockfall) return;
  const R = fight.rockfall;
  R.t += dt;
  R.next -= dt;
  if (R.t < R.dur && R.next <= 0) {
    R.next = 0.28 + visualRandom() * 0.2;
    const near = R.cells.filter((c) => {
      const [x, z] = cellCenter(c);
      return Math.hypot(x - player.x, z - player.z) < 4.5;
    });
    const c = (near.length && visualRandom() < 0.7 ? near : R.cells)[
      Math.floor(visualRandom() * (near.length && visualRandom() < 0.7 ? near.length : R.cells.length))
    ];
    if (c !== undefined) {
      const [x, z] = cellCenter(c);
      R.rocks.push({ x: x + (visualRandom() - 0.5) * 1.2, z: z + (visualRandom() - 0.5) * 1.2, t: 0 });
    }
  }
  for (const k of R.rocks) {
    k.t += dt;
    if (k.t < 0.9) {
      const f = k.t / 0.9;
      for (let q = 0; q < 10; q++) {
        const a = (q / 10) * Math.PI * 2;
        addDynamicGlyph(
          k.x + Math.cos(a) * 0.55,
          0.04,
          k.z + Math.sin(a) * 0.55,
          glyphIndex('.'),
          0.13,
          0.9 + 0.8 * f,
          0.45 + 0.3 * f,
          0.2,
          0,
          0,
        );
      }
      addDynamicGlyph(k.x, 3.2 - 2.6 * f * f, k.z, glyphIndex('#'), 0.3, 0.7, 0.66, 0.6, 0, 0);
    } else if (!k.hit) {
      k.hit = true;
      for (let q = 0; q < 14; q++) {
        const a = visualRandom() * 6.28;
        spawn(
          k.x,
          0.2,
          k.z,
          Math.cos(a) * 1.4,
          0.6 + visualRandom() * 1.2,
          Math.sin(a) * 1.4,
          0.7,
          glyphIndex(pickVisual(['#', '%', '.', ','])),
          0.14,
          0.75,
          0.7,
          0.62,
          1,
        );
      }
      if (Math.hypot(k.x - player.x, k.z - player.z) < 0.65) hurtPlayer(6, '落石');
      for (const m of currentLocation.monsters) if (!m.dead && Math.hypot(k.x - m.x, k.z - m.z) < 0.65) damageMonster(m, 6, '落石');
    }
  }
  R.rocks = R.rocks.filter((k) => k.t < 1.2);
  if (R.t >= R.dur && !R.rocks.length) fight.rockfall = null;
}

function visitWorkshop(): void {
  const l = currentLocation.level;
  if (l?.stratum?.k !== 'town' || !ui.started || adventure.dead || currentLocation.transition) return;
  const state = adventure.runState;
  for (const { kind, cell } of workshops(l, adventure.runSeed)) {
    if (state.trades?.includes(kind) || currentLocation.visibleCellStamps[cell] !== currentLocation.fovStamp) continue;
    const [x, z] = cellCenter(cell);
    if (Math.hypot(player.x - x, player.z - z) > 1.45) continue;
    (state.trades ??= []).push(kind);
    if (l.lanterns?.guide === kind) delete l.lanterns.guide;
    const gift = trades[kind];
    sChime(x, z, 0.58);
    msg('<b style="color:' + css(gift.color) + '">' + gift.rune + ' ' + say(gift.name) + '</b>　' + say(gift.hint));
    renderStatus();
  }
}
function takeLight(): void {
  const lamps = currentLocation.level?.lanterns;
  if (!lamps || !ui.started || adventure.dead || currentLocation.transition) return;
  if (lamps.region === 'town' && !lamps.read && lamps.sign !== undefined) {
    const [x, z] = cellCenter(lamps.sign);
    if (Math.hypot(player.x - x, player.z - z) < 1.72 && currentLocation.visibleCellStamps[lamps.sign] === currentLocation.fovStamp) {
      lamps.read = true;
      sChime(x, z, 0.6);
      msg(say('石に二本の道が刻まれている。年代記に書き写した。'));
      for (const s of marketSigns(adventure.runSeed, adventure.runState.layout)) msg(s);
    }
  }
  if (lamps.flags)
    for (const flag of lamps.flags) {
      if (flag.lit) continue;
      const [x, z] = cellCenter(flag.i);
      const d = Math.hypot(player.x - x, player.z - z);
      if (d < 1.43 && player.roll) {
        const count = ringFlag(lamps, flag.i);
        if (!count) continue;
        player.rollCd = 0;
        sChime(x, z, count === 2 ? 0.92 : 0.62);
        msg(
          count === 2
            ? say('二本の旗が鳴り、空の客席から拍手が湧いた。伝承 +1')
            : say('風の旗が鳴った。すぐにもう一度転がれる。あと一本。'),
        );
      } else if (!lamps.read && d < 13 && currentLocation.visibleCellStamps[flag.i] === currentLocation.fovStamp) {
        lamps.read = true;
        msg(say('旗の輪へ転がり込むと、すぐまた転がれる。二本で伝承 +1'));
      }
    }
  if (lamps.chosen) return;
  for (const { i } of lamps.stands) {
    const [x, z] = cellCenter(i),
      d = Math.hypot(x - player.x, z - player.z);
    if (d < 8 && !lamps.heard && currentLocation.visibleCellStamps[i] === currentLocation.fovStamp) {
      lamps.heard = true;
      sChime(x, z, 0.28);
      if (!Object.values(adventure.runState.lanterns ?? {}).some((s) => s.chosen)) {
        msg(
          lamps.stands.length > 1
            ? say('二つの灯籠が共鳴している。触れて借りられるのは、この階で一つだけ。')
            : say('灯籠が鳴っている。触れると、この階で力を借りられる。'),
        );
      }
    }
    if (d >= 0.86) continue;
    const power = chooseLight(lamps, i);
    if (!power) continue;
    const { rune, color, name, hint } = lights[power];
    if (power === 'thread') player.netT = 0;
    sChime(x, z, 0.53);
    msg(say(lanternStory(lamps.region)));
    msg('<b style="color:' + css(color) + '">' + rune + ' ' + say(name) + '</b>　' + say(hint));
    renderStatus();
    for (let j = 0; j < 14; j++) {
      const a = (j * 2 * Math.PI) / 14;
      spawn(
        x,
        0.5,
        z,
        Math.cos(a) * 1.7,
        0.6 + Math.sin(a * 2) * 0.35,
        Math.sin(a) * 1.7,
        0.95,
        glyphIndex(j % 2 ? '*' : rune),
        0.13,
        color[0] * 1.25,
        color[1] * 1.25,
        color[2] * 1.25,
        0,
      );
    }
    break;
  }
}

/**
 * 足元の物を拾う（毎フレーム）。番人が倒れた祭壇に光を灯し、伝説の物・墓・泉・枠は近づくと拾い、ルーンは祭壇の物のほかを拾う
 * （祭壇の物は祭壇の画面で選ぶ）
 */
export function pickupItems(): void {
  visitWorkshop();
  takeLight();
  for (let k = 0; k < (currentLevel().items || []).length; k++) {
    const it = nth(currentLevel().items, k);
    if (it.taken) continue;
    if (it.kind === 'rune' && it.guardG !== undefined) {
      const gd = guardedNow(it);
      if (it.wasGuarded && !gd && !(currentLevel().lit || (currentLevel().lit = new Set())).has(it.grp || it.i)) {
        must(currentLevel().lit).add(it.grp || it.i);
        const [lx, lz] = cellCenter(it.i);
        sChime(lx, lz, 0.5);
        msg(
          it.elitePrize
            ? say('<b style="color:#ffd27a">*</b>番人が倒れた。守られていたルーンが、手の届く光になった。')
            : say('<b style="color:#ffd27a">_</b>祭壇に光が灯った。'),
        );
      }
      it.wasGuarded = gd;
      if (gd) continue;
    }
    if (it.kind === 'legend') {
      if (it.born && clock.gameTimeSeconds - it.born < 1) continue;
      const [lx, lz] = cellCenter(it.i);
      if (Math.hypot(lx - player.x, lz - player.z) < 0.9) {
        it.taken = true;
        pickLegend(it);
      }
      continue;
    }
    if (it.kind === 'grave') {
      const [gx, gz] = cellCenter(it.i);
      if (Math.hypot(gx - player.x, gz - player.z) < 0.9) {
        it.taken = true;
        takeRune(must(it.rune));
        msg(say`<b style="color:#c8c8d8">+</b>先人の形見を、墓から拾った：${thingLabel(must(it.rune))}`);
        saved.progress.grave = null;
        saveMeta();
        sPickup(gx, gz);
      }
      continue;
    }
    if (it.kind === 'spring') {
      const [sx, sz] = cellCenter(it.i);
      if (player.hp < adventure.maxHp - 0.5 && Math.hypot(sx - player.x, sz - player.z) < 0.9) {
        it.taken = true;
        adventure.runState.taken.add(levelSeed() + ':' + k + ':spring');
        player.hp = adventure.maxHp;
        player.rally = 0;
        vfx.hpFlash = 0.6;
        renderStatus();
        sHeal(sx, sz);
        msg(say('<b style="color:#8fe0ff">~</b>泉の光が体を満たし、傷がすっかり癒えた。泉は静かに光を失った。'));
        for (let q = 0; q < 30; q++) {
          const a = visualRandom() * 6.28;
          spawn(
            player.x + Math.cos(a) * 0.5,
            0.2 + visualRandom(),
            player.z + Math.sin(a) * 0.5,
            Math.cos(a) * 0.4,
            0.8 + visualRandom(),
            Math.sin(a) * 0.4,
            1.0,
            glyphIndex(pickVisual(['*', '.', '~'])),
            0.12,
            0.8,
            1.8,
            2.2,
            0,
          );
        }
      }
      continue;
    }
    if (it.kind === 'slot') {
      if (it.born && clock.gameTimeSeconds - it.born < 1) continue;
      const [sx, sz] = cellCenter(it.i);
      if (Math.hypot(sx - player.x, sz - player.z) < 0.9) {
        it.taken = true;
        openSlot(it.i, it.altarSeedCell);
      }
      continue;
    }
    if (it.kind !== 'rune' || !it.rune) continue;
    if (it.born && clock.gameTimeSeconds - it.born < 0.6) continue;
    const [x, z] = cellCenter(it.i);
    if (it.altar) continue;
    if (Math.hypot(x - player.x, z - player.z) > 0.75) continue;
    grabItem(it, k, x, z);
  }
}

/**
 * 物 it（今の階の k 番目。位置 x・z）を取る。同じ組の物は消え、祭壇の選択肢なら、特性を鍛える・枠を開ける・傷を癒す。ルーンは手か袋に入れる
 * （dest があれば、置き場所を選ぶ）。宝物庫の褒美なら、番人が起きるか天井が崩れる
 */
export function grabItem(it: Item, k: number, x: number, z: number, dest?: unknown): void {
  it.taken = true;
  adventure.runState.taken.add(levelSeed() + ':' + k + ':rune');
  if (it.grp) {
    currentLevel().items.forEach((o, j) => {
      if (o !== it && o.grp === it.grp && !o.taken) {
        o.taken = true;
        adventure.runState.taken.add(levelSeed() + ':' + j + ':rune');
        const [ox, oz] = cellCenter(o.i);
        for (let q = 0; q < 12; q++) {
          const a = visualRandom() * 6.28;
          spawn(
            ox + (o.altar ? ((o.slot ?? NaN) - 1) * 0.55 : 0),
            0.95,
            oz,
            Math.cos(a) * 0.8,
            0.3 + visualRandom() * 0.6,
            Math.sin(a) * 0.8,
            0.9,
            glyphIndex('.'),
            0.1,
            0.8,
            0.75,
            1.0,
            0,
          );
        }
      }
    });
  }
  if (it.grp === 'start') adventure.runState.startChosen = true;
  if (it.grp === 'altar1') adventure.runState.altar1 = true;
  if (it.opt === 'forge') {
    const w = must(it.forgeW),
      t = runeTraits(w).find((t) => t.k === it.forgeK);
    if (t) t.lv = must(it.forgeTo);
    else {
      w.traits = w.traits || [];
      w.traits.push({ k: must(it.forgeK), lv: must(it.forgeTo) });
    }
    msg(
      say`<b style="color:#bcdcff">T</b>${lookup(RUNE_DEF, w.type).name}の「${traitName(w.type, { k: must(it.forgeK) })}」が Lv${it.forgeTo} になった。`,
    );
    sPickup(x, z);
    renderHotbar();
    if (ui.invOpen) renderInv();
    return;
  }
  if (it.opt === 'open') {
    applyOpen(must(it.target));
    if (adventure.runState.slotPend === it.grp) adventure.runState.slotPend = null;
    msg(say`<b style="color:#ffe3a0">{ }</b>${it.label}が開いた。`);
    sChoose();
    return;
  }
  if (it.opt === 'heal') {
    player.hp = healed();
    renderStatus();
    msg(say('<b style="color:#ff9aa8">+</b>温かな光が、傷を塞いでいく。'));
    sHeal(x, z);
    return;
  }
  if (dest) {
    placeChosen(must(it.rune));
    sPickup(x, z);
    return;
  }
  takeRune(must(it.rune), it.grp === 'start' ? 'R' : null);
  sPickup(x, z);
  if (it.vault) vaultSprung(it);
}

/**
 * 空の枠（マス cell）を拾った時：開けられる枠が無ければルーンに変わり、1つなら開け、2つ以上なら、その場に選ぶ祭壇を立てる
 * （選ばなかった枠は、離れた時に settleSlotPick が開ける。前の祭壇の組を選ばずにいれば、選択肢を数える前に片付ける）
 */
export function openSlot(cell: number, seedCell = cell): void {
  settleSlotPick();
  const opts: { target: string; label: string }[] = [];
  for (const h of ['R', 'L'] as const)
    if ((must(gear.hands)[h].slotN || 2) < SLOT_MAX)
      opts.push({ target: 'slot' + h, label: jp`${h === 'L' ? '左' : '右'}手に、ルーンの枠をもう1つ` });
  if ((adventure.runState.bodyOpen || 0) < 2) opts.push({ target: 'body', label: '身の護符の枠' });
  sChime(player.x, player.z, 0.5);
  setTimeout(() => sChime(player.x, player.z, 0.4), 220);
  for (let q = 0; q < 30; q++) {
    const a = visualRandom() * 6.28;
    spawn(
      player.x,
      0.6 + visualRandom(),
      player.z,
      Math.cos(a) * 1.2,
      0.4 + visualRandom() * 1.4,
      Math.sin(a) * 1.2,
      0.9,
      glyphIndex(pickVisual(['{', '}', '*', '.'])),
      0.16,
      2.4,
      2.1,
      1.4,
      0,
    );
  }
  if (!opts.length) {
    const ru = makeRune(randomRuneType(keyedRand('slot', levelSeed(), seedCell)));
    msg(say('<b style="color:#ffe3a0">{ }</b>空の枠を手にした。開ける枠はもうない。枠は、ひとつのルーンに姿を変えた。'));
    takeRune(ru);
    return;
  }
  if (opts.length === 1) {
    applyOpen(nth(opts, 0).target);
    msg(say`<b style="color:#ffe3a0">{ }</b>空の枠を手にした。${nth(opts, 0).label}が開いた。`);
    return;
  }
  const grp = 'slotpick' + ++adventure.slotPairSequence;
  opts.forEach((o, k) =>
    currentLevel().items.push({
      i: cell,
      kind: 'rune',
      altar: true,
      grp,
      slot: k,
      opt: 'open',
      target: o.target,
      label: o.label,
      rune: { uid: -1, type: 'slotopt' },
      taken: false,
    }),
  );
  adventure.runState.slotPend = grp;
  msg(say('<b style="color:#ffe3a0">{ }</b>空の枠を手にした。どの枠を開けるか、選ぶ。'));
}

/** 伝説の物 it を手にした時（音と伝言。3つそろったら、底へ向かう一言） */
export function pickLegend(it: Item): void {
  const L = must(getLegend()),
    k = must(it.legend),
    kd = lookup(LEGEND_KINDS, k),
    c = kd.col;
  L.have.add(k);
  renderStatus();
  sChime(player.x, player.z, 0.6);
  setTimeout(() => sChime(player.x, player.z, 0.5), 250);
  setTimeout(() => sChime(player.x, player.z, 0.4), 500);
  msg(say`<b style="color:${css(c)}">${kd.ch}</b><b style="color:${css(c)}">${lookup(L.items, k).name}</b>を手にした。`);
  msg(`<span class="lab">${say(lookup(L.items, k).lore)}</span>`);
  if (L.have.size === 3)
    setTimeout(() => msg(say`<b style="color:#ffe9b0">*</b>三つの光が、手の中で同じ方へ震えている。ずっと下の、闇の底へ。`), 1800);
}
