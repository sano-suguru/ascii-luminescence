// 並びが不明な機器のボタンを推測しない。Steam Input 経由では標準の並びを利用できる。
import { thankNote } from './echo.ts';
import { dropCast, pressCast, releaseCast, startRoll } from './chant.ts';
import { sndInit } from './audio.ts';
import { canIdentify } from './cover.ts';
import { galleryDrag, galleryHold, galleryReset, galleryZoom } from './gallery.ts';
import { turnBy } from './lookset.ts';
import { backPick, clearPick, movePick, pressPick, quickEquip, screenNow, scrollPick, syncPick } from './padnav.ts';
import { type Trig, padKind, padVal, shapeStick, trigStep } from './padset.ts';
import { clamp } from './rng.ts';
import { soundState, adventure, fight, gear, keys, player, thumb, ui, vfx } from './state.ts';
import { appShell } from './shell.ts';
import { isPaused } from './status.ts';
import { setInput } from './touch.ts';

/** 標準の並びのボタンの番号 */
const B = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  SELECT: 8,
  START: 9,
  L3: 10,
  R3: 11,
  UP: 12,
  DOWN: 13,
  LEFT: 14,
  RIGHT: 15,
};

export interface PadDo {
  pack: () => void;
  menu: () => void;
  build: () => void;
}
let act: PadDo | null = null;

/** 前のフレームのボタン（押した瞬間を見分ける） */
let was: boolean[] = [];
const trig: Record<'L' | 'R', Trig> = { L: { down: false, ref: 0 }, R: { down: false, ref: 0 } };
/** thumb.stick に入れた、左スティックの倒し具合（指のスティックが入れた物と見分ける。遊び方が替わっても、自分の入れた物だけを消す） */
let padStick: [number, number] | null = null;
/** 走っているか（左スティックを押し込むと走り、止まると終わる） */
let run = false;
// 歩いたり見回したりしている間に結果や選択肢が開いたら、倒していた方だけ中央に戻すまで待つ。
let walking = false,
  looking = false;
const PICK_THRESHOLD = 0.55;
/** 十字キーか左スティックを倒し続けている向きと、次に送るまでの秒 */
let hold: { dx: number; dy: number; t: number } | null = null;
/** 右スティックを端まで倒し続けている秒（振り向きを速くする） */
let edgeT = 0;
/** 図鑑を右スティックで回しているか */
let turning = false;
/** 使っているパッドの番号（最後に動かした物） */
let index = -1;

/** パッドを用意する（ページを開いた時に1回） */
export function initGamepad(todo: PadDo): void {
  act = todo;
  window.addEventListener('gamepaddisconnected', (e) => {
    if (e.gamepad.index !== index) return;
    index = -1;
    letGo();
    if (ui.pad) dropCast();
    // 戦いの途中に外れたら（電池切れなど）、止めて待つ
    if (ui.pad && ui.started && !adventure.dead && !isPaused()) act?.menu();
  });
}
/** 押していた物を全部、離したことにする（歩き・走り・引き金） */
function letGo(): void {
  if (padStick && thumb.stick === padStick) thumb.stick = null;
  padStick = null;
  if (run) keys['ShiftLeft'] = false;
  run = false;
  edgeT = 0;
}
/** 標準の並びのパッドのうち、最後に動かした物。今のパッドを動かしている間は替えない（1つの本物を、変換するソフトが2つに見せることがある） */
function currentPad(): Gamepad | null {
  // getGamepads の無い古いブラウザと、許していない iframe の中（例外になる）では、パッドを使わない
  let list: (Gamepad | null)[];
  try {
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- 型には必ずある
    list = navigator.getGamepads?.() ?? [];
  } catch {
    return null;
  }
  const all = list.filter((p): p is Gamepad => !!p && p.connected && p.mapping === 'standard'),
    cur = all.find((p) => p.index === index);
  return cur && active(cur) ? cur : (all.find(active) ?? cur ?? all[0] ?? null);
}
/** 手で動かしているか（置いてあるだけのパッドの、スティックのずれでは動いたことにしない） */
const active = (p: Gamepad): boolean =>
  p.buttons.some((b) => b.value > 0.3 || b.pressed) || p.axes.slice(0, 4).some((v) => Math.abs(v) > 0.5);

/** 毎フレーム1回、パッドを読んで動かす（raw は前からの実時間の秒。ゲームの時間の速さは掛けない：溜めている間も、見回す速さは同じ） */
export function padStep(raw: number): void {
  const p = currentPad();
  ui.padOn = !!p;
  if (!p || p.index !== index) {
    index = p?.index ?? -1;
    was = [];
    walking = looking = false;
    trig.L.down = trig.R.down = false;
  }
  if (!p) return;
  const dt = Math.min(raw, 0.05),
    val = (i: number): number => {
      const b = p.buttons[i];
      return b ? Math.max(b.value, b.pressed && b.value === 0 ? 1 : 0) : 0;
    },
    now = p.buttons.map((_, i) => val(i) > 0.5),
    hit = (i: number): boolean => now[i] === true && was[i] !== true;
  if (active(p) && document.hasFocus()) setInput('pad', appShell()?.deck ? 'deck' : padKind(p.id));
  // 引き金は、遊び方が替わった瞬間に離しても、離したことが伝わるように、いつも読む
  const pulls = { L: trigStep(trig.L, val(B.LT)), R: trigStep(trig.R, val(B.RT)) };
  if (ui.pad && document.hasFocus()) {
    // 音は、ボタンを押すまで鳴らせないブラウザがある（鳴らせるようになるまで、押すたびに頼む）
    if (soundState.ctx?.state === 'suspended' && now.some((_, i) => hit(i))) sndInit();
    const s = screenNow();
    if (s) {
      letGo();
      letCast(pulls);
      inScreen(p, dt, s, hit, val);
    } else {
      clearPick();
      hold = null;
      if (ui.started && !adventure.dead && !isPaused()) inPlay(p, dt, hit, pulls);
      else letGo();
    }
  } else {
    letGo();
    letCast(pulls);
    walking = looking = false;
    clearPick();
  }
  was = now;
  rumbleStep(p);
}

/** 離した引き金の手を放つ */
function letCast(pulls: Record<'L' | 'R', number>): void {
  for (const h of ['L', 'R'] as const) if (pulls[h] < 0 && gear.hands) releaseCast(h);
}
const axis = (p: Gamepad, i: number): number => p.axes[i] ?? 0;

/** 探索中の1フレーム */
function inPlay(p: Gamepad, dt: number, hit: (i: number) => boolean, pulls: Record<'L' | 'R', number>): void {
  const dead = padVal('dead'),
    [x, y] = shapeStick(axis(p, 0), axis(p, 1), dead, 1),
    far = Math.hypot(x, y);
  walking = Math.max(Math.abs(axis(p, 0)), Math.abs(axis(p, 1))) > PICK_THRESHOLD;
  looking = Math.hypot(axis(p, 2), axis(p, 3)) > Math.max(0.15, dead);
  thumb.stick = padStick = [x, y];
  if (hit(B.L3)) run = !run;
  if (far < 0.35) run = false;
  if (run || keys['ShiftLeft']) keys['ShiftLeft'] = run;
  lookStep(p, dt, dead);
  // 押した・離したは、同じフレームで両方あっても、離した方を先に（右を放った直後に、左を溜め始められるように）
  letCast(pulls);
  for (const h of ['L', 'R'] as const) if (pulls[h] > 0 && gear.hands) pressCast(h);
  if (hit(B.LB) || hit(B.A)) startRoll();
  if (hit(B.RB)) act?.build();
  if (hit(B.X)) thankNote();
  if (hit(B.Y) || hit(B.SELECT)) act?.pack();
  else if (hit(B.START)) act?.menu();
}
/** 縦に見回す速さ（横の何倍か。上下は狭い範囲を狙うので、横より遅い） */
const PITCH = 0.62;
/**
 * 右スティックで見回す：倒し具合で速さが変わり、端まで倒し続けると、横だけ 0.15 秒の後から 0.3 秒かけて 1.6 倍になる（振り向くため）。
 * 狙いの手助けがあれば、照準の先に敵がいる間は遅くなる（通り過ぎにくい。引き寄せはしない）
 */
function lookStep(p: Gamepad, dt: number, dead: number): void {
  const [x, y] = shapeStick(axis(p, 2), axis(p, 3), dead, padVal('curve'));
  if (!x && !y) {
    edgeT = 0;
    return;
  }
  edgeT = Math.hypot(x, y) > 0.97 ? edgeT + dt : 0;
  const onFoe = padVal('assist') > 0 && ui.crossMon && canIdentify(ui.crossMon),
    rate = padVal('look') * (onFoe ? 0.5 : 1),
    far = 1 + 0.6 * clamp((edgeT - 0.15) / 0.3, 0, 1);
  turnBy(x * far, y * PITCH, rate * dt);
}

/** 倒し続けた時に、次の物へ送るまでの秒（初めと、その後） */
const REPEAT = { first: 0.36, next: 0.11 };
/** 画面が出ている間の1フレーム */
function inScreen(
  p: Gamepad,
  dt: number,
  s: NonNullable<ReturnType<typeof screenNow>>,
  hit: (i: number) => boolean,
  val: (i: number) => number,
): void {
  syncPick(s);
  // 選ぶ向き：十字キーか左スティック（斜めは、大きく倒した方だけ）
  const lx = axis(p, 0),
    ly = axis(p, 1);
  if (!s.wait || Math.max(Math.abs(lx), Math.abs(ly)) <= PICK_THRESHOLD) walking = false;
  const side = Math.abs(lx) > Math.abs(ly),
    dx = val(B.RIGHT) - val(B.LEFT) || (!walking && side && Math.abs(lx) > PICK_THRESHOLD ? Math.sign(lx) : 0),
    dy = dx ? 0 : val(B.DOWN) - val(B.UP) || (!walking && !side && Math.abs(ly) > PICK_THRESHOLD ? Math.sign(ly) : 0);
  if (!dx && !dy) hold = null;
  else if (!hold || hold.dx !== dx || hold.dy !== dy) {
    hold = { dx, dy, t: REPEAT.first };
    movePick(s, dx, dy);
  } else if ((hold.t -= dt) <= 0) {
    hold.t = REPEAT.next;
    movePick(s, dx, dy);
  }
  const dead = Math.max(0.15, padVal('dead')),
    [rx, ry] = shapeStick(axis(p, 2), axis(p, 3), dead, 1.5);
  if (!s.wait || (!rx && !ry)) looking = false;
  if (s.id === 'gal') {
    // 図鑑：右スティックで回す・見下ろす、引き金で寄る・引く、R3 で戻す
    const on = !!(rx || ry);
    if (on !== turning) galleryHold((turning = on));
    if (on) galleryDrag(rx * 420 * dt, ry * 300 * dt);
    const z = val(B.RT) - val(B.LT);
    if (Math.abs(z) > 0.1) galleryZoom(Math.exp(z * dt * 1.6));
    if (hit(B.R3) || hit(B.X)) galleryReset();
  } else if (ry && !looking) scrollPick(s, ry * 900 * dt);
  if (hit(B.A)) pressPick(s);
  else if (hit(B.B)) backPick(s);
  else if (hit(B.X)) quickEquip(s);
  else if (ui.started && !adventure.dead && !ui.lvlOpen && !ui.gallery?.m) {
    if (hit(B.Y) || hit(B.SELECT)) act?.pack();
    else if (hit(B.START)) act?.menu();
  }
}

// ---------------------------------------------------------------- 振動
// ゲームの側に「震わせて」と頼む所を散らさず、前のフレームとの違い（溜めきった・放った・当てた・受けた・揺れた）を見て決める。
/** 前のフレームの、溜めきっていたか・体力・画面の揺れ・当たりの間の終わり */
const seen = { full: false, hp: 0, shake: 0, stop: 0 };
/** 今鳴っている振動の、終わる時刻と強さ（弱い物で、強い物を消さない） */
let ring = { until: 0, k: 0 };
/** 振動を鳴らす。big は大きなモーター（低くて重い）、small は小さなモーター（高くて細かい）、どちらも 0 から 1 */
function buzz(p: Gamepad, ms: number, big: number, small: number): void {
  const g = padVal('rumble'),
    k = Math.max(big, small),
    now = performance.now();
  if (!g || (now < ring.until && k < ring.k)) return;
  // 振動の無いパッドと、まだ持たないブラウザがある（型には必ずある）
  // oxlint-disable-next-line typescript/no-unnecessary-condition
  if (!p.vibrationActuator?.playEffect) return;
  ring = { until: now + ms, k };
  p.vibrationActuator
    .playEffect('dual-rumble', { duration: ms, strongMagnitude: clamp(big * g, 0, 1), weakMagnitude: clamp(small * g, 0, 1) })
    .catch(() => undefined);
}
/** 前のフレームからの違いを見て、震わせる */
function rumbleStep(p: Gamepad): void {
  const c = gear.castSt,
    full = !!c?.full,
    hp = player.hp,
    stop = fight.hitStopUntil,
    live = ui.pad && ui.started && !isPaused();
  if (live) {
    const lost = seen.hp - hp,
      kick = vfx.shake - seen.shake;
    if (lost >= 1) buzz(p, 200, clamp(0.45 + lost / 14, 0, 1), 0.7);
    else if (kick > 0.05) buzz(p, 120 + 160 * vfx.shake, clamp(vfx.shake * 1.3, 0, 1), vfx.shake * 0.6);
    // 当たりの間（ヒットストップ）が長いほど、重い一撃
    if (stop > seen.stop && stop > performance.now()) buzz(p, 70, clamp((stop - performance.now()) / 120, 0.25, 0.9), 0.5);
    // 満ちた瞬間は、短くはっきり。放った瞬間は、重く。溜めている間は、かすかに
    if (full && !seen.full) buzz(p, 45, 0.1, 0.85);
    else if (seen.full && !c) buzz(p, 90, 0.6, 0.35);
    else if (c && !full && performance.now() >= ring.until) buzz(p, 90, 0, 0.05 + 0.14 * Math.min(1, c.t / Math.max(0.01, c.need)));
  }
  seen.full = full;
  seen.hp = hp;
  seen.shake = vfx.shake;
  seen.stop = stop;
}
