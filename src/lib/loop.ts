import { behindTitle } from './skyline.ts';
import { stepLogo } from './title.ts';
import { stepDawn } from './dawn.ts';
import { drawEnding, drawRise, updateEnding } from './ending.ts';
import { padStep } from './gamepad.ts';
import { must, nth } from './array.ts';
import { drawSwing } from './aim.ts';
import { drawArrows } from './arrows.ts';
import { sndUpdate } from './audio.ts';
import { musicUpdate } from './music.ts';
import { drawMonster } from './bodies/draw.ts';
import { updateAtmosphere, updateSectionAir } from './camera.ts';
import { timeScale, updateCast } from './chant.ts';
import { drawCastFx, updateCross } from './chantfx.ts';
import { updateLife } from './combat.ts';
import { updateDebris } from './debris.ts';
import { drawCharms } from './charms.ts';
import { drawEchoes, updateEchoes } from './echo.ts';
import { updateEvents, updateTraps } from './events.ts';
import { drawDoors, drawFixtures, drawRunesWorld, drawTraps, drawWebs } from './fixtures.ts';
import { drawBoltFx, drawFire, drawFrozen, wakeOf } from './fx.ts';
import { drawGallery, trackSeen, updateGallery } from './gallery.ts';
import { brimRecover, regrow, stepFire, stepGas, updateFrozen } from './ground.ts';
import { updateGuide } from './guide.ts';
import { drawViewWeapons } from './held.ts';
import { drawLegendWorld } from './legend.ts';
import { advance, checkEvents, computeFOV, levelSeed, newLevel, newRun, updateFinal } from './levels.ts';
import { flushRun } from './runsave.ts';
import { updateLights } from './lightmap.ts';
import { updateShades } from './shades.ts';
import { expireLook, look } from './look.ts';
import { renderLog } from './log.ts';
import { drawMap } from './minimap.ts';
import { updateMonster } from './monsters.ts';
import { updateParticles } from './motes.ts';
import { drawOmens } from './omens.ts';
import { updateAltarPanel } from './panels.ts';
import { pickupItems, updateRockfall } from './pickup.ts';
import { updatePlayer } from './player.ts';
import { cloudsMeetFire, monTimeK, updateProjs, updateStatuses } from './projs.ts';
import { drawActs } from './acts.ts';
import { drawFoeShots, updateFoeShots } from './foeshots.ts';
import { holdQuality, QUALITY, type Quality, stepQuality } from './quality.ts';
import { keyedRand, visualRandom, withLookRand, withVisualRand } from './random.ts';
import { cullChunks, flushDyn } from './render.ts';
import { clamp } from './rng.ts';
import {
  adventure,
  renderCounts,
  clock,
  gear,
  graphics,
  currentLocation,
  hudInfo,
  type Mob,
  player,
  skipPhases,
  TEST,
  TEST_STEP_SECONDS,
  testFrames,
  tickNoise,
  ui,
  vfx,
} from './state.ts';
import { clearLook, isPaused, renderStatus, updateSearch, updateStealth } from './status.ts';
import { took } from './took.ts';

// iOS は回転時に同じサイズの resize を続けて送る。描画バッファの再確保を避ける。
export function applySize(why: string): void {
  frame.stillDrawn = false;
  const w = window.innerWidth,
    h = window.innerHeight;
  const sizeKey = w + 'x' + h + '@' + graphics.pixelRatio;
  if (graphics.sizedAs === sizeKey) return;
  graphics.sizedAs = sizeKey;
  const t0 = performance.now();
  must(graphics.renderer, '描画する部品').setPixelRatio(graphics.pixelRatio);
  must(graphics.renderer, '描画する部品').setSize(w, h, false);
  must(graphics.composer, '後処理をつなぐ部品').setPixelRatio(graphics.pixelRatio);
  must(graphics.composer, '後処理をつなぐ部品').setSize(w, h);
  graphics.camera.aspect = w / h;
  graphics.camera.updateProjectionMatrix();
  must(graphics.uniforms, '分け合う値').uScale.value = (h * graphics.pixelRatio) / (2 * Math.tan((graphics.camera.fov * Math.PI) / 360));
  must(must(graphics.finalPass, '後処理').uniforms['uRes']).value.set(w * graphics.pixelRatio, h * graphics.pixelRatio);
  took('applySize', t0, { why, w, h, pr: +graphics.pixelRatio.toFixed(2) });
}

export function frame(nowMs: number): void {
  requestAnimationFrame(frame);
  if (TEST) return drawRequestedFrame();
  if (!ui.started && ui.introMode === 'main' && !document.hidden) stepLogo(nowMs);
  const nowSeconds = nowMs / 1000;
  const elapsedSeconds = clock.lastFrameSeconds ? nowSeconds - clock.lastFrameSeconds : 0.016;
  clock.lastFrameSeconds = nowSeconds;
  stepTick(elapsedSeconds, true);
}

function drawRequestedFrame(): void {
  if (!testFrames.remaining) return;
  testFrames.remaining--;
  try {
    testTick(true);
  } finally {
    if (!testFrames.remaining && testFrames.resolve) {
      const resolve = testFrames.resolve;
      testFrames.resolve = null;
      resolve();
    }
  }
}

// oxlint-disable-next-line typescript/no-namespace -- 関数に覚えさせる欄の型（組み立てで消える）
export declare namespace frame {
  let stillDrawn: boolean;
}
export function testTick(draw: boolean): void {
  must(clock.testClock, 'テスト用モードの時計').advance(TEST_STEP_SECONDS * 1000);
  stepTick(TEST_STEP_SECONDS, draw);
  // 実時間のタイマーと撮影のずれを防ぐ。
  if (draw) renderLog();
}
// 図鑑の姿は探索中の乱数消費に依存させない。
export function stepTick(realDeltaSeconds: number, draw: boolean): void {
  const g = ui.gallery,
    r = g && g.mode === 'beast' && g.m ? g.rnd : null;
  padStep(realDeltaSeconds);
  if (r) withVisualRand(r, () => tick(realDeltaSeconds, draw));
  else tick(realDeltaSeconds, draw);
  flushRun();
}
// 演出の乱数消費が別の段や個体に波及しないようにする。同じ段の中では look で演出を分ける。
export const keyedPhase = <T>(r: () => number, look: () => () => number, fn: () => T): T =>
  withVisualRand(r, () =>
    withLookRand(look, () => {
      const v = fn();
      for (let i = 0; i < tickNoise.extraDraws; i++) visualRandom();
      return v;
    }),
  );
export const tickRandOn = (): boolean => {
  const g = ui.gallery;
  return !(g && g.mode === 'beast' && g.m);
};
export const inPhase = <T>(name: string, fn: () => T): T | undefined =>
  skipPhases.has(name)
    ? undefined
    : tickRandOn()
      ? keyedPhase(
          keyedRand('tick ' + name, adventure.runSeed, clock.tickCount),
          () => keyedRand('look ' + name, adventure.runSeed, clock.tickCount),
          fn,
        )
      : fn();
export const inMobPhase = <T>(name: string, m: Mob, fn: () => T): T | undefined =>
  skipPhases.has(name)
    ? undefined
    : tickRandOn()
      ? keyedPhase(
          keyedRand('tick ' + name, levelSeed(), m.seq, clock.tickCount),
          () => keyedRand('look ' + name, levelSeed(), m.seq, clock.tickCount),
          fn,
        )
      : fn();
// 撮影用のカメラは描画時だけ使う。照準や発射位置はプレイヤーの視点で計算する。
export const placeTestCam = (): void => {
  const [x, y, z] = must(graphics.testCamera, '置いたカメラ').pos,
    [ax, ay, az] = must(graphics.testCamera, '置いたカメラ').at;
  graphics.camera.position.set(x, y, z);
  graphics.camera.rotation.set(Math.atan2(ay - y, Math.hypot(ax - x, az - z)), Math.atan2(-(ax - x), -(az - z)), 0);
};
// 障害物との重なりを確認した階でのみ有効。
export const withTestCam = <T>(fn: () => T): T => {
  if (graphics.testCamera && graphics.testCamera.level !== currentLocation.level) graphics.testCamera = null;
  if (!graphics.testCamera) return fn();
  const c = graphics.camera,
    p = c.position.clone(),
    r = c.rotation.clone();
  placeTestCam();
  c.updateMatrixWorld();
  try {
    return fn();
  } finally {
    c.position.copy(p);
    c.rotation.copy(r);
    c.updateMatrixWorld();
  }
};
// テストで省ける段は、実際の呼び出しから拾う。組み立て後は inPhase$1 などになる場合がある。
export function tickPhases(): ReadonlySet<string> {
  const src = [tick, updateMonsters, updateVisibilityAndMap].map((f) => f.toString()).join('\n');
  const matches = src.matchAll(/in(?:Mob)?Phase[$\w]*\(\s*["'`]([^"'`]+)["'`]/g);
  return new Set([...Array.from(matches, (m) => nth(m, 1)), 'fixture art', 'static art']);
}

export function tick(realDeltaSeconds: number, draw: boolean): void {
  if (isPaused() && ui.started) {
    // 停止中も次の小節を予約しないと持続音だけが残る。
    musicUpdate();
    if (frame.stillDrawn) return;
    frame.stillDrawn = true;
  } else frame.stillDrawn = false;
  clock.tickCount++;
  const dt = isPaused() ? 0 : clamp(realDeltaSeconds, 0, 0.05) * timeScale();
  clock.gameTimeSeconds += dt;
  const t = clock.gameTimeSeconds;
  must(graphics.uniforms, '分け合う値').uTime.value = t;
  inPhase('trans', () => updateTransition(dt));
  inPhase('player', () => {
    updatePlayer(dt);
    updateStealth(dt);
    updateStatuses(dt);
  });
  updateMonsters(dt, t);
  updateFrameRate(realDeltaSeconds);
  inPhase('world', () => {
    regrow();
    brimRecover(dt);
    if (!adventure.dead) {
      updateTraps(dt);
      updateSearch(dt);
    }
    updateLife(dt);
  });
  inPhase('lights', () => {
    updateLights(t);
    // 進行に使う明るさは常に更新し、撮影しない自動プレイでは影の描画用の配列だけ省く。
    inPhase('shades', updateShades);
    updateAtmosphere(dt);
    updateSectionAir(dt);
  });
  renderCounts.dynamicGlyphCount = 0;
  inPhase('fixtures', () => drawFixtures(t, dt, skipPhases.has('fixture art')));
  inPhase('doors', () => drawDoors(t, dt));
  inPhase('fire', () => drawFire(t, dt));
  inPhase('webs', () => drawWebs(t, skipPhases.has('fixture art')));
  inPhase('traps', () => drawTraps(t));
  inPhase('swing', () => drawSwing());
  inPhase('hands', () => drawViewWeapons());
  inPhase('omens', () => drawOmens(t, dt));
  inPhase('runes', () => {
    drawRunesWorld(t);
    updateAltarPanel();
    drawLegendWorld(t);
  });
  inPhase('arrows', () => drawArrows());
  inPhase('rockfall', () => {
    if (!currentLocation.transition) updateRockfall(dt);
  }); // 階を移り始めたら、石は落ちず、当たらない（新しい階で newLevel が消す）
  inPhase('bolt', () => drawBoltFx(t, dt));
  inPhase('gallery', () => drawGallery(t));
  inPhase('frozen', () => drawFrozen(t));
  inPhase('castfx', () => drawCastFx(t));
  for (const m of currentLocation.monsters) inMobPhase('mob draw', m, () => drawMonster(m, t));
  inPhase('debris', () => updateDebris(dt));
  inPhase('foeshots draw', () => drawFoeShots());
  inPhase('acts draw', () => drawActs(t));
  inPhase('charms draw', () => drawCharms(t));
  inPhase('echo draw', () => drawEchoes(t));
  inPhase('ending draw', () => {
    drawRise(t);
    drawEnding(t);
  });
  inPhase('particles', () => updateParticles(dt, t));
  updateVisibilityAndMap(dt);
  updateGuide(dt);
  stepDawn(dt);
  updatePostEffects(t);
  inPhase('pickup', () => {
    if (ui.started && !currentLocation.transition && !adventure.dead && !isPaused()) pickupItems();
  });
  inPhase('echo', () => updateEchoes(dt));
  inPhase('cast', () => {
    if (gear.hands) updateCast(dt);
  });
  inPhase('final', () => updateFinal(dt));
  inPhase('ending', () => updateEnding(dt));
  inPhase('galstep', () => updateGallery(dt));
  inPhase('seen', () => trackSeen(dt));
  inPhase('thaw', () => {
    updateFrozen(dt);
    cloudsMeetFire();
  });
  inPhase('cross', () => updateCross(realDeltaSeconds));
  inPhase('projs', () => updateProjs(dt));
  inPhase('foeshots', () => updateFoeShots(dt));
  inPhase('sound', () => {
    sndUpdate(dt);
    musicUpdate();
  });
  inPhase('events', () => updateEvents(dt, t));
  expireLook();
  withTestCam(() => {
    cullChunks();
    if (draw && (ui.started || ui.gallery || ui.introMode !== 'main' || !behindTitle())) {
      flushDyn();
      must(graphics.composer, '後処理をつなぐ部品').render(dt);
    }
  });
  if (!TEST) updateAdaptiveQuality(realDeltaSeconds);
}

const FADE_IN_SECONDS = 1.3;
const FADE_OUT_SECONDS = 0.8;

function updateTransition(dt: number): void {
  const transition = currentLocation.transition;
  if (!transition) {
    currentLocation.fade = Math.min(1, currentLocation.fade + dt * 0.8);
    return;
  }

  if (transition.t === 0) clearLook();
  transition.t += dt;
  if (transition.phase === 'in') {
    currentLocation.fade = transition.t / FADE_IN_SECONDS;
    if (transition.t >= FADE_IN_SECONDS) {
      currentLocation.transition = null;
      currentLocation.fade = 1;
    }
    return;
  }

  currentLocation.fade = 1 - transition.t / FADE_OUT_SECONDS;
  if (transition.t < FADE_OUT_SECONDS) return;
  if (transition.run) newRun();
  else {
    if (transition.regen) {
      adventure.runSeed = (Math.random() * 1e9) >>> 0;
      adventure.shotSequence = 0;
    } else advance(transition.go);
    newLevel();
  }
  currentLocation.transition = { phase: 'in', t: 0 };
  currentLocation.fade = 0;
}

function updateMonsters(dt: number, t: number): void {
  for (const m of currentLocation.monsters)
    if (!m.galShow && !m.ty.dummy)
      inMobPhase('mob', m, () => {
        const previousWalk = m.walk;
        updateMonster(m, dt * monTimeK(m), t);
        wakeOf(m, previousWalk);
      });
  if (currentLocation.monsters.some((m) => m.dead)) {
    // 再訪時に復活させないのは初期配置の敵だけ。
    for (const m of currentLocation.monsters)
      if (m.dead && m.seq >= 0 && m.seq < currentLocation.initialMonsterCount)
        (adventure.runState.slain ??= new Set()).add(levelSeed() + ':' + m.seq);
    currentLocation.monsters = currentLocation.monsters.filter((m) => !m.dead);
  }
}

function updateFrameRate(elapsedSeconds: number): void {
  hudInfo.framesInSample++;
  hudInfo.fpsElapsedSeconds += elapsedSeconds;
  if (hudInfo.fpsElapsedSeconds >= 0.5) {
    hudInfo.fps = Math.round(hudInfo.framesInSample / hudInfo.fpsElapsedSeconds);
    hudInfo.framesInSample = 0;
    hudInfo.fpsElapsedSeconds = 0;
    if (ui.perfOn) renderStatus();
  }
}

function updateVisibilityAndMap(dt: number): void {
  clock.visibilityElapsedSeconds += dt;
  if (clock.visibilityElapsedSeconds > 0.1) {
    clock.visibilityElapsedSeconds = 0;
    inPhase('fov', () => {
      computeFOV();
      checkEvents(false);
      look();
    });
    inPhase('gas', () => stepGas());
    inPhase('spread', () => stepFire());
  }
  clock.minimapElapsedSeconds += dt;
  // 視界の計算と地図の描画が同じフレームに集中しないようにする。
  if (clock.minimapElapsedSeconds > 0.11 && clock.visibilityElapsedSeconds > 0) {
    clock.minimapElapsedSeconds = 0;
    if (ui.uiMode === 0) inPhase('map', () => drawMap());
  }
}

function updatePostEffects(t: number): void {
  const { uniforms } = must(graphics.finalPass, '後処理');
  must(uniforms['uTime']).value = t;
  must(uniforms['uGlow']).value = must(graphics.bloom, '光のにじみ').enabled ? 1 : 0;
  must(uniforms['uFade']).value = clamp(currentLocation.fade, 0, 1);
  must(uniforms['uHurtDir']).value = { x: vfx.hurtX, y: vfx.hurtY };
  must(uniforms['uHurt']).value =
    vfx.hurtFlash + (player.hp < adventure.maxHp * 0.25 && !adventure.dead ? 0.18 + 0.08 * Math.sin(t * 4) : 0);
}

function resetQualitySampling(): void {
  clock.warmupSeconds = 0;
  clock.sampleSeconds = 0;
  clock.sampledFrameCount = 0;
}

// 階の生成や描画バッファの再確保による一時的な遅れで画質を落とさない。
function updateAdaptiveQuality(frameSeconds: number): void {
  if (!ui.started || currentLocation.transition || isPaused() || document.hidden) {
    resetQualitySampling();
    if (graphics.qualityRun.prev) {
      graphics.qualityRun = holdQuality(graphics.qualityRun);
      setQuality(graphics.qualityRun.q, 'hold');
    }
    return;
  }
  clock.warmupSeconds += frameSeconds;
  if (clock.warmupSeconds <= QUALITY.warmupSeconds) return;
  clock.sampleSeconds += frameSeconds;
  clock.sampledFrameCount++;
  if (clock.sampleSeconds <= QUALITY.sampleWindowSeconds) return;

  const averageSeconds = clock.sampleSeconds / clock.sampledFrameCount;
  graphics.qualityRun = stepQuality(averageSeconds, {
    ...graphics.qualityRun,
    q: { pr: graphics.pixelRatio, bloom: must(graphics.bloom, '光のにじみ').enabled },
  });
  clock.sampleSeconds = clock.sampledFrameCount = 0;
  setQuality(graphics.qualityRun.q, graphics.qualityRun.done ? 'back' : 'auto');
}

export function setQuality(q: Quality, why: string): void {
  if (q.pr === graphics.pixelRatio && q.bloom === must(graphics.bloom, '光のにじみ').enabled) return;
  const pr0 = graphics.pixelRatio;
  graphics.pixelRatio = q.pr;
  must(graphics.bloom, '光のにじみ').enabled = q.bloom;
  resetQualitySampling();
  if (q.pr !== pr0) applySize(why);
  else took('quality', performance.now(), { bloom: q.bloom, why });
}
