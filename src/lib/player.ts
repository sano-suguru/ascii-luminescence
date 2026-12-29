import { shakeK } from './calm.ts';
import { say } from './lang.ts';
import { steer } from './steer.ts';
import { must } from './array.ts';
import { sFall, sRumble, sSplash, sStep } from './audio.ts';
import { dashCuts } from './combat.ts';
import { burning } from './lanterns.ts';
import { webTouch } from './fixtures.ts';
import { addWake } from './fx.ts';
import { chargeRun, rollBump } from './charms.ts';
import { equippedCharmCount } from './gear.ts';
import { glyphIndex } from './glyphs.ts';
import { brimFlare, crackIce, tallAt, trample } from './ground.ts';
import { msg } from './log.ts';
import { spawn } from './particles.ts';
import { visualRandom } from './random.ts';
import { currentLevel, adventure, blaze, clock, edge, graphics, currentLocation, keys, thumb, player, stealth, ui, vfx } from './state.ts';
import { clearHint, showHint } from './status.ts';
import {
  CELL,
  EYE,
  LQ_BOG,
  LQ_DEEP,
  LQ_LAVA,
  LQ_WATER,
  MAP_HEIGHT,
  MAP_WIDTH,
  PLAYER_RADIUS,
  SF_FOLIAGE,
  SF_FUNGFOR,
  SF_GRASS,
  SF_ICE,
  SF_MUD,
  TILE_CHASM,
  TILE_PILLAR,
  TILE_FLOOR,
  TILE_WALL,
  TILE_CRYSTAL,
  overlapsCell,
} from './world.ts';

const PILLAR_BASE_RADIUS = 0.55;

/** 半径 r の丸が、(x, z) で通れない所に重なるか（壁・裂け目・結晶・溶岩・閉じた鉄格子・柱・置物。重なった物を player.blockType に入れる） */
export function solidAt(x: number, z: number, r: number): boolean {
  const x0 = Math.floor((x - r) / CELL),
    x1 = Math.floor((x + r) / CELL),
    z0 = Math.floor((z - r) / CELL),
    z1 = Math.floor((z + r) / CELL);
  for (let cz = z0; cz <= z1; cz++)
    for (let cx = x0; cx <= x1; cx++) {
      if (cx < 0 || cz < 0 || cx >= MAP_WIDTH || cz >= MAP_HEIGHT) {
        player.blockType = 'wall';
        return true;
      }
      if (currentLevel().gate && must(currentLevel().gate).o < 0.7 && cz * MAP_WIDTH + cx === must(currentLevel().gate).cell) {
        if (overlapsCell(cx, cz, x, z, r)) {
          player.blockType = 'gate';
          return true;
        }
      }
      const tt = currentLevel().tile[cz * MAP_WIDTH + cx];
      const lqc = currentLevel().liquid[cz * MAP_WIDTH + cx];
      if (
        tt === TILE_WALL ||
        (tt === TILE_CHASM && !(currentLevel().pit && must(currentLevel().pit)[cz * MAP_WIDTH + cx])) ||
        tt === TILE_CRYSTAL ||
        lqc === LQ_LAVA
      ) {
        if (overlapsCell(cx, cz, x, z, r)) {
          player.blockType = tt === TILE_CHASM ? 'chasm' : tt === TILE_CRYSTAL ? 'xtal' : lqc === LQ_LAVA ? 'lava' : 'wall';
          return true;
        }
      } else if (tt === TILE_PILLAR) {
        if (Math.hypot(x - (cx + 0.5) * CELL, z - (cz + 0.5) * CELL) < PILLAR_BASE_RADIUS + r) {
          player.blockType = 'wall';
          return true;
        }
      } else {
        const sr = currentLevel().solid.get(cz * MAP_WIDTH + cx);
        if (sr && Math.hypot(x - (cx + 0.5) * CELL, z - (cz + 0.5) * CELL) < sr + r) {
          player.blockType = 'wall';
          return true;
        }
      }
    }
  return false;
}
// 隣のマスに立っていても、体の縁が祭壇などに届く。歩いて進む先と重なるマスを solidAt と同じ範囲で試す。
function slidePastPost(dt: number): boolean {
  const level = currentLevel(),
    x = player.x + player.vx * dt,
    z = player.z + player.vz * dt,
    x0 = Math.max(0, Math.floor((x - PLAYER_RADIUS) / CELL)),
    x1 = Math.min(MAP_WIDTH - 1, Math.floor((x + PLAYER_RADIUS) / CELL)),
    z0 = Math.max(0, Math.floor((z - PLAYER_RADIUS) / CELL)),
    z1 = Math.min(MAP_HEIGHT - 1, Math.floor((z + PLAYER_RADIUS) / CELL));
  for (let cz = z0; cz <= z1; cz++)
    for (let cx = x0; cx <= x1; cx++) {
      const cell = cz * MAP_WIDTH + cx,
        tile = level.tile[cell],
        radius = tile === TILE_PILLAR ? PILLAR_BASE_RADIUS : tile === TILE_FLOOR && level.solid.get(cell);
      if (radius && slideAround(cx, cz, radius, dt)) return true;
    }
  return false;
}
// 軸ごとに止めると斜めに触れた柱や墓石から離れにくい。歩く速度のうち接線方向だけを残す。
function slideAround(cx: number, cz: number, radius: number, dt: number): boolean {
  const { x, z, vx, vz } = player;
  const dx = x - (cx + 0.5) * CELL,
    dz = z - (cz + 0.5) * CELL;
  if (dx * vx + dz * vz >= 0 || Math.hypot(dx + vx * dt, dz + vz * dt) >= radius + PLAYER_RADIUS) return false;

  const cross = dx * vz - dz * vx;
  if (Math.abs(cross) < 1e-8) return false;
  const t = cross / (dx * dx + dz * dz),
    nextX = x - dz * t * dt,
    nextZ = z + dx * t * dt;
  if (solidAt(nextX, nextZ, PLAYER_RADIUS)) return false;
  player.vx = -dz * t;
  player.vz = dx * t;
  player.x = nextX;
  player.z = nextZ;
  return true;
}

/**
 * 足音：地面（水の中でない所）を歩いた道のり moved を貯め、歩幅を越えるたびに、足元に合った足音を左右交互に鳴らす。
 * 歩こうとしていない時（walking が偽：氷で滑っているだけ・水の中）と、転がる・突進の間は鳴らさない。忍び足は小さく、走ると大きく歩幅も広い
 */
function footsteps(pci: number, walking: boolean, moved: number, run: boolean): void {
  if (!walking || player.roll || player.lunge) {
    player.step = 0;
    return;
  }
  const stride = stealth.sneak ? 0.9 : run ? 1.5 : 1.15;
  player.step = (player.step || 0) + moved;
  if (player.step < stride) return;
  player.step -= stride;
  player.stepR = !player.stepR;
  const sf = currentLevel().surface[pci],
    kind =
      currentLevel().bridge[pci] === 1
        ? 'plank'
        : sf === SF_ICE
          ? 'ice'
          : sf === SF_MUD
            ? 'mud'
            : sf === SF_GRASS || sf === SF_FOLIAGE || sf === SF_FUNGFOR
              ? 'grass'
              : 'stone';
  sStep(kind, player.stepR, stealth.sneak ? 0.06 : run ? 0.16 : 0.12);
}
/**
 * プレイヤーの動き（毎フレーム）：歩く・泳ぐ（深い水・沼・浅い水・泥で遅く、網で止まる）・氷で滑る・突進・転がる、通れない所の一言と裂け目の縁、
 * 生き物に押される、目の高さ（深い水では低く）とカメラ
 */
export function updatePlayer(dt: number): void {
  if (adventure.dead) return;
  if (!ui.started) {
    player.yaw += dt * 0.07;
  } else {
    const k = keys,
      sk = thumb.stick;
    // スティック（thumb.stick。指のアナログとパッド）の時は、倒し具合を下の速さにも掛ける
    const [st, fw] = steer();
    if (k['ArrowLeft']) player.yaw += dt * 2.0;
    if (k['ArrowRight']) player.yaw -= dt * 2.0;
    const sy = Math.sin(player.yaw),
      cy = Math.cos(player.yaw);
    const pci = Math.floor(player.z / CELL) * MAP_WIDTH + Math.floor(player.x / CELL),
      power = burning(currentLevel().lanterns),
      lq = currentLevel().liquid[pci],
      wade =
        (currentLevel().bridge[pci]
          ? 1
          : power === 'current' && lq
            ? 0.92
            : lq === LQ_DEEP
              ? 0.45
              : lq === LQ_BOG
                ? 0.55
                : lq === LQ_WATER
                  ? 0.8
                  : 1) *
        (webTouch(pci) && power !== 'thread' ? 0.35 : 1) *
        (currentLevel().surface[pci] === SF_MUD && !lq && power !== 'current' ? 0.72 : 1) *
        ((player.numbT ?? 0) > 0 ? 0.6 : 1) *
        ((player.netT ?? NaN) > 0 ? 0 : 1);
    if ((player.numbT ?? 0) > 0) player.numbT = (player.numbT ?? 0) - dt;
    if (pci !== player.lastCell) {
      player.lastCell = pci;
      if (currentLevel().bridge[pci] === 1 && !currentLocation.bridgeSteps.has(pci))
        currentLocation.bridgeSteps.set(pci, clock.gameTimeSeconds);
      brimFlare(pci);
      if (tallAt(pci)) {
        if (!ui.tallMsg) {
          ui.tallMsg = true;
          msg(
            say(
              '<b style="color:#7ad86a">"</b>背の高い茂みを踏み分けた。茂みは視線を遮る。獣との間に挟めば、身を隠す壁になる。踏み分けた跡は、しばらくすると元に戻る。',
            ),
          );
        }
        trample(pci);
      }
    }
    if (!lq) blaze.scent[pci] = clock.gameTimeSeconds;
    if (lq === LQ_DEEP && !currentLevel().swimMsg && power !== 'current') {
      currentLevel().swimMsg = true;
      msg(say('<b style="color:#5aa0ff">~</b>深い水に入った。足が届かない。ゆっくりと泳いで進む。'));
    }
    const ix = -sy * fw + cy * st,
      iz = -cy * fw - sy * st,
      len = Math.hypot(ix, iz),
      sp =
        ((k['ShiftLeft'] || k['ShiftRight']) && !stealth.sneak
          ? power === 'wind'
            ? 6.72
            : 5.6
          : stealth.sneak && power !== 'hush'
            ? 2.3
            : 3.2) *
        wade *
        (sk ? Math.min(1, len) : 1);
    if (wade < 1 && len) {
      player.splash = (player.splash || 0) + dt * Math.hypot(player.vx, player.vz) * 1.4;
      while (player.splash > 1) {
        player.splash--;
        const a0 = visualRandom() * 6.28;
        // 水の無い所（泥・クモの巣）は、足音（sStep）が鳴るので、水しぶきの音は鳴らさない
        if (lq) sSplash(lq === LQ_DEEP ? 0.22 : 0.12);
        if (lq === LQ_WATER || lq === LQ_DEEP) addWake(player.x, player.z, 0.5);
        for (let q = 0; q < 5; q++) {
          const a = a0 + (q / 5) * Math.PI * 2;
          spawn(
            player.x + Math.cos(a) * 0.15,
            0.07,
            player.z + Math.sin(a) * 0.15,
            Math.cos(a) * 0.5,
            0.02,
            Math.sin(a) * 0.5,
            0.8,
            glyphIndex(lq === LQ_BOG ? 'o' : '~'),
            0.12,
            lq === LQ_BOG ? 0.3 : 0.15,
            lq === LQ_BOG ? 0.34 : 0.3,
            lq === LQ_BOG ? 0.12 : 0.55,
            1,
          );
        }
      }
    }
    const onIce = power !== 'grip' && currentLevel().surface[pci] === SF_ICE && !currentLevel().liquid[pci] && !currentLevel().bridge[pci];
    if (onIce && !currentLevel().iceMsg) {
      currentLevel().iceMsg = true;
      msg(say('<b style="color:#b8e4ff">=</b>氷の上だ。足が滑る。止まるにも、曲がるにも時間がかかる。'));
    }
    if (power !== 'grip' && currentLevel().thin[pci] && !currentLevel().liquid[pci]) crackIce(pci, dt);
    const BSP = 1 + 0.15 * equippedCharmCount('swift'),
      tx = len ? (ix / len) * sp * BSP : 0,
      tz = len ? (iz / len) * sp * BSP : 0,
      a = 1 - Math.exp(-dt * (onIce ? 1.3 : 9));
    player.vx += (tx - player.vx) * a;
    player.vz += (tz - player.vz) * a;
    const walking = len > 0 && !player.roll && !player.lunge;
    if (player.lunge) {
      player.lunge.t += dt;
      player.vx = player.lunge.dx * player.lunge.sp;
      player.vz = player.lunge.dz * player.lunge.sp;
      dashCuts();
      if (player.lunge.t >= player.lunge.dur) player.lunge = null;
    }
    if (player.roll) {
      player.roll.t += dt;
      const rs = 8.5 * Math.min(1, wade + 0.25);
      player.vx = player.roll.dx * rs;
      player.vz = player.roll.dz * rs;
      rollBump();
      if (player.roll && player.roll.t >= 0.32 * (1 + 0.35 * equippedCharmCount('roll'))) player.roll = null;
    }
    chargeRun(dt, len > 0 && !!(k['ShiftLeft'] || k['ShiftRight']) && !stealth.sneak && Math.hypot(player.vx, player.vz) > 3.5);
    player.rollCd = Math.max(0, (player.rollCd || 0) - dt);
    const ox = player.x,
      oz = player.z;
    let blocked = '';
    if (!walking || !slidePastPost(dt)) {
      const nx = player.x + player.vx * dt;
      if (!solidAt(nx, player.z, PLAYER_RADIUS)) player.x = nx;
      else {
        player.vx = 0;
        blocked = player.blockType;
      }
      const nz = player.z + player.vz * dt;
      if (!solidAt(player.x, nz, PLAYER_RADIUS)) player.z = nz;
      else {
        player.vz = 0;
        blocked = blocked || player.blockType;
      }
    }
    footsteps(
      pci,
      len > 0 && (!lq || !!currentLevel().bridge[pci]),
      Math.hypot(player.x - ox, player.z - oz),
      !!(k['ShiftLeft'] || k['ShiftRight']) && !stealth.sneak,
    );
    // make impassable terrain legible: say what is in the way; at a chasm's edge, keep pushing to jump (as in Brogue).
    if (len && blocked && blocked !== 'wall' && !adventure.won) {
      // 鉄格子や溶岩を押していた時間を、隣の裂け目の踏み切りに足さない。
      if (edge.k !== blocked) edge.t = 0;
      edge.t += dt;
      edge.k = blocked;
      edge.idle = 0;
      if (blocked === 'chasm' && currentLocation.finalEncounter) {
        // 最深部で下へ進むと同じ階が作り直され、戦っていた王が無傷で再び現れてしまう。
        edge.t = 0;
        edge.hint = showHint(say('ここが闇の底だ。裂け目の下に足場はない'));
      } else if (blocked === 'chasm') {
        edge.hint = showHint(
          say`裂け目の縁だ。このまま進み続けると飛び降りる <b>[${'#'.repeat(Math.min(5, Math.floor(edge.t / 0.24)))}${'-'.repeat(5 - Math.min(5, Math.floor(edge.t / 0.24)))}]</b>`,
        );
        if (edge.t > 1.2 && !currentLocation.transition) {
          currentLocation.transition = { phase: 'out', t: 0, regen: false };
          player.fall = true;
          sRumble(0.5, 1.4);
          sFall();
          msg(say('<b style="color:#9a7cff">:</b>裂け目へ身を投じ、闇の中を下の階層へと落ちていく……'));
        }
      } else if (blocked === 'lava') {
        edge.hint = showHint(say('溶岩の熱が行く手を阻んでいる。これ以上は近づけない'));
        must(must(graphics.finalPass).uniforms['uHeat']).value = Math.min(
          1.4,
          must(must(graphics.finalPass).uniforms['uHeat']).value + dt * 2,
        );
      } else if (blocked === 'gate') edge.hint = showHint(say('鉄格子が行く手を塞いでいる。どこかに開ける仕掛けがあるはずだ'));
      else if (blocked === 'xtal') edge.hint = showHint(say('結晶に行く手を塞がれている。光は通るが、体は通れない'));
    } else {
      edge.idle += dt;
      if (edge.idle > 0.15) edge.t = 0;
      // 塞がれた時の一言は、塞がれなくなって0.9秒たったら消す（その後にほかの所が出した一言は消さない）
      if (edge.idle > 0.9) clearHint(edge.hint);
    }
    for (const m of currentLocation.monsters) {
      // 骨の山（骸骨兵が崩れている間）は体が無いので、押されない
      if (m.ty.flier || m.ty.form === 'eel' || m.down !== undefined) continue;
      const dx = player.x - m.x,
        dz = player.z - m.z,
        d = Math.hypot(dx, dz),
        rr = 0.7 * m.ty.scale;
      if (d < rr && d > 1e-4) {
        const qx = m.x + (dx / d) * rr,
          qz = m.z + (dz / d) * rr;
        if (!solidAt(qx, player.z, PLAYER_RADIUS)) player.x = qx;
        if (!solidAt(player.x, qz, PLAYER_RADIUS)) player.z = qz;
      }
    }
    player.bob += dt * Math.hypot(player.vx, player.vz) * 2.1;
  }
  const spd = Math.min(1, Math.hypot(player.vx, player.vz) / 3.2);
  const sk = vfx.shake * 0.08 * shakeK();
  vfx.shake = Math.max(0, vfx.shake - dt * 1.2);
  {
    const pci = Math.floor(player.z / CELL) * MAP_WIDTH + Math.floor(player.x / CELL),
      deep = currentLevel().liquid[pci] === LQ_DEEP && !currentLevel().bridge[pci];
    player.eye += ((deep ? 0.62 : EYE) - player.eye) * Math.min(1, dt * 3);
  }
  must(graphics.uniforms).uCut.value = 0;
  graphics.camera.position.set(
    player.x + (visualRandom() - 0.5) * sk,
    (visualRandom() - 0.5) * sk +
      player.eye -
      (player.roll ? Math.sin((Math.PI * player.roll.t) / 0.32) * 0.55 : 0) +
      Math.sin(player.bob * 2) * 0.035 * spd * (player.eye < 1 ? 0.3 : 1) +
      (player.eye < 1 ? Math.sin(clock.gameTimeSeconds * 1.8) * 0.04 : 0),
    player.z,
  );
  graphics.camera.rotation.set(
    player.pitch,
    player.yaw,
    Math.sin(player.bob) * 0.004 * spd - vfx.hurtX * 0.05 * shakeK() * Math.min(1, vfx.hurtFlash),
  );
}
// 型だけの declare namespace で、関数の欄の型を付ける（組み立てで消える）
export declare namespace updatePlayer {
  /** 階段の封の伝言を最後に出したゲームの時刻（checkEvents が読み書きする） */
  let sealT: number | undefined;
}
