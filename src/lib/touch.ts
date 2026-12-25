// 今の遊び方（指 ui.touch・パッド ui.pad・どちらでもなければマウスとキーボード。最後に使った物。body.touch・body.pad）を決める setInput と、指で遊ぶ時の土台。
// 指の遊び方では、マウスを捕まえない（src/lib/screens.ts の tryLock）。
// ブラウザが指の後に出すマウスの事件（mousedown・mouseup・mousemove。描く画面では左手の詠唱を始め、装備の画面やメニューの外を押したら閉じる処理も動く）は止める。
// Chromium は指の pointerdown の preventDefault で止まるが、iPhone（WebKit）は止まらないので、指の事件から COMPAT_MS 以内のマウスの事件も、
// ゲームの処理に届く前（window の捕まえる段。ゲームのマウスの処理より先に登録する）で、伝わりを止める。click と mouseover は止めない（ボタンと説明が効くように）
// 指で遊ぶ時は、パネルを画面に収める（src/lib/layout.ts の fitPanels）。
// 指で遊んでいて画面が縦向きの間は、探索を止めて、横にする案内（#turn）を出す（縦では画面が狭すぎて、指のボタンが表示に重なる。
// 止めないと、持ち直している間に生き物に襲われる）。図鑑も、枠が画面に入らないので案内を出す（止める物が無いので、CSS だけ）。タイトル・パネルは、縦でもそのまま。
// タッチのボタン（#touchbar）：[全画面]（タイトルで、全画面にできて、まだ全画面でない時だけ）・[装備]・[メニュー]（探索中だけ。CSS が出し分ける）
import { must } from './array.ts';
import { fitPanels, initFitPanels } from './layout.ts';
import { appShell } from './shell.ts';
import { applyText } from './textsize.ts';
import { ui } from './state.ts';

/** 指の事件の後、これだけの間（ミリ秒）に来たマウスの事件は、ブラウザが指の後に出した物とみなして止める */
export const COMPAT_MS = 1000;

/**
 * パネル（祭壇・レベルアップ）の選択肢を押した時、今決めるか。マウスなら、いつも今決める。
 * 指なら、1回目は選ぶだけ（呼ぶ側が説明を出す）で、同じ選択肢（key）の2回目で決める。
 * key には、パネルを開いた時刻など、開くたびに変わる物を入れる（前に開いた時の1回目が残っていても、決まらないように）
 */
export function confirmTap(key: string): boolean {
  if (!ui.touch) return true;
  if (ui.tapArm === key) {
    ui.tapArm = '';
    return true;
  }
  ui.tapArm = key;
  return false;
}

/**
 * タイトルに、ホーム画面に置く案内を出すか。iPhone・iPad の Safari で、ホーム画面から開いていない時だけ
 * （navigator.standalone はその Safari にだけあり、ホーム画面から開くと true。Mac の Safari にもあるかもしれないので、指で触れる端末だけにする）。iframe の中（claude.ai の Artifact など）では出さない（置けないため）
 */
export const homeHint = (): boolean =>
  Reflect.get(navigator, 'standalone') === false && navigator.maxTouchPoints > 0 && window.top === window;

/** パッドで遊んでいる時は pad を、指の時は finger を、マウスとキーボードの時は mouse を返す（操作の説明を、遊び方で書き分ける） */
export const byInput = (mouse: string, finger: string, pad: string): string => (ui.pad ? pad : ui.touch ? finger : mouse);

/** 指で遊んでいて縦向きかを、画面の大きさから決め直す（止めるのは探索中だけ。src/lib/status.ts の isPaused） */
export function updatePortrait(): void {
  ui.portrait = ui.touch && innerHeight > innerWidth;
  document.body.classList.toggle('portrait', ui.portrait);
}

/** 遊び方が変わった時に、文言を書き直す処理（initTouch が入れる） */
let inputChanged: () => void = () => undefined;

/** 今の遊び方を、指 'touch'・パッド 'pad'・マウスとキーボード 'mouse' にする（最後に使った物。kind はパッドの種類） */
export function setInput(by: 'touch' | 'pad' | 'mouse', kind: typeof ui.padKind = ui.padKind): void {
  const touch = by === 'touch',
    pad = by === 'pad';
  if (pad) mouseGo = 0;
  if (ui.touch === touch && ui.pad === pad && ui.padKind === kind) return;
  ui.touch = touch;
  ui.pad = pad;
  ui.padKind = kind;
  document.body.classList.toggle('touch', touch);
  document.body.classList.toggle('pad', pad);
  updatePortrait();
  applyText();
  fitPanels();
  if (pressing) redrawDue = true;
  else inputChanged();
}
/**
 * 指かマウスのボタンを押している間は、文言の書き直しを待たせる（redrawDue）。押した瞬間に描き直すと、押したボタンが別の物に入れ替わり、離した時の click が消えるため。
 * 書き直すのは click の処理が済んだ後。click にならなかった時（なぞった・外で離した）は、離して CLICK_MS 後
 */
let pressing = false,
  redrawDue = false;
const CLICK_MS = 300;
function redrawNow(): void {
  pressing = false;
  if (!redrawDue) return;
  redrawDue = false;
  inputChanged();
}
/** パッドの遊び方にしてから、マウスが動いた px（MOUSE_BACK を越えたらマウスの遊び方に戻す。机に触れた揺れや、画面が変わった時にブラウザが出す動きの無い事件では戻さない） */
let mouseGo = 0;
const MOUSE_BACK = 12;

/** 全画面のボタンを、全画面にできて、まだ全画面でない時だけ出す */
export function updateFullscreenButton(): void {
  must(document.getElementById('fsB'), '#fsB').hidden = !!appShell() || !document.fullscreenEnabled || !!document.fullscreenElement;
}

/** ボタンを押した時にすること（装備の画面とメニューの開け閉めは、キーの Tab・Esc と同じ処理を渡す） */
export interface TouchActions {
  pack: () => void;
  menu: () => void;
  /** 遊び方が変わった時（指とマウスの書き分けを書き直す） */
  changed: () => void;
}

/**
 * 指の遊び方の事件と、タッチのボタンを用意する（ページを開いた時に1回）。
 * ゲームのマウスの処理（src/lib/input.ts の initInput）より先に呼ぶこと（後から出るマウスの事件を、それより先に止めるため。src/lib/input.ts の initPointer が呼ぶ）
 */
export function initTouch(act: TouchActions): void {
  // 最後の指の事件の時刻（事件の timeStamp。テスト用モードで止まる performance.now ではなく、事件と同じ時計で比べる）
  inputChanged = act.changed;
  let lastTouch = -Infinity;
  for (const t of ['pointerdown', 'pointerup', 'pointermove', 'pointercancel'] as const)
    window.addEventListener(
      t,
      (e) => {
        if (e.pointerType === 'touch') lastTouch = e.timeStamp;
      },
      true,
    );
  for (const t of ['mousedown', 'mouseup', 'mousemove'] as const)
    window.addEventListener(
      t,
      (e) => {
        if (e.timeStamp - lastTouch > COMPAT_MS) return;
        // 伝わりだけを止める（preventDefault はしない。mousedown を取り消すと、タイトルのシードの入力欄に入れなくなるおそれがある）
        e.stopImmediatePropagation();
      },
      true,
    );
  // 捕まえる段（capture）で見るので、ボタンの click より先に指の遊び方になる（タイトルの「迷宮に入る」の tryLock が捕まえにいかない）
  window.addEventListener(
    'pointerdown',
    (e) => {
      pressing = true;
      if (e.pointerType === 'touch') setInput('touch');
      else if (ui.pad) setInput('mouse');
    },
    true,
  );
  window.addEventListener('click', redrawNow);
  for (const t of ['pointerup', 'pointercancel'] as const)
    window.addEventListener(t, () => {
      if (redrawDue) setTimeout(redrawNow, CLICK_MS);
      else pressing = false;
    });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || (!ui.touch && !ui.pad)) return;
    mouseGo += Math.abs(e.movementX) + Math.abs(e.movementY);
    if (ui.touch || mouseGo > MOUSE_BACK) setInput('mouse');
  });
  window.addEventListener(
    'keydown',
    () => {
      if (ui.pad) setInput('mouse');
    },
    true,
  );
  const stopCompat = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') e.preventDefault();
  };
  must(document.getElementById('gl'), '#gl').addEventListener('pointerdown', stopCompat);
  const bar = must(document.getElementById('touchbar'), '#touchbar');
  bar.addEventListener('pointerdown', stopCompat);
  must(document.getElementById('tctl'), '#tctl').addEventListener('pointerdown', stopCompat);
  must(document.getElementById('packB'), '#packB').addEventListener('click', act.pack);
  must(document.getElementById('menuB'), '#menuB').addEventListener('click', act.menu);
  must(document.getElementById('fsB'), '#fsB').addEventListener('click', () => {
    // 断られても（iPhone の Safari など）何もしない
    document.documentElement.requestFullscreen().catch(() => undefined);
  });
  window.addEventListener('resize', updatePortrait);
  document.addEventListener('fullscreenchange', updateFullscreenButton);
  updateFullscreenButton();
  initFitPanels();
}
