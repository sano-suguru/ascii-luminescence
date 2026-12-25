// 入力：マウスを捕まえた・捕まえられなかった時の受け取りと指で遊ぶ時の土台を用意する initPointer、
// マウスとキーの処理を用意する initInput（診断の記録もここで始める）、キーの処理 onKeyDown、次のビルドに持ち替える nextBuild（ホイールと、指の操作の [持ち替え]）、
// 装備の画面とメニューを開け閉めする togglePack・toggleMenu（Tab・Esc とタッチのボタン）。
import { thankNote } from './echo.ts';
import { must, nth } from './array.ts';
import { pressCast, releaseCast, startRoll } from './chant.ts';
import { setDbg } from './debug.ts';
import { initDiag } from './diag.ts';
import { galleryDrag, galleryHold, galleryReset, galleryView, galleryWheel, galleryZoom, renderGallery, showBeast } from './gallery.ts';
import { initGamepad } from './gamepad.ts';
import { snapHands } from './gear.ts';
import { buildsHave, renderHotbar } from './hotbar.ts';
import { redrawIntroLater } from './intro.ts';
import { applyBuild, renderInv, setInv, startSwap } from './inventory.ts';
import { say } from './lang.ts';
import { mouseK, turnBy } from './lookset.ts';
import { renderMenu, returnToTitle, setMenu } from './menu.ts';
import { closeAltar, renderAltar, renderLevelUp } from './panels.ts';
import { saveGrave, startNewRun } from './results.ts';
import { lockFailed, menuOnHide, menuOnUnlock, relockClick, stepSnd, tryLock, updateResume } from './screens.ts';
import { adv, clock, gear, gfx, guide, here, keys, saved, ui } from './state.ts';
import { clearHint, cycleUi, flashHint, isPaused, renderChron, renderHelp, renderStatus, setHelp } from './status.ts';
import { initShell } from './shell.ts';
import { initTouch } from './touch.ts';
import { initTouchpad, releaseTouch } from './touchpad.ts';

declare global {
  interface HTMLCanvasElement {
    /** 最後にビルドを持ち替えた時刻（nextBuild。続けて回した時に間をあける） */
    wheelT?: number;
  }
}
/** 描く画面（無ければ止まる） */
const canvas = () => must(gfx.canvas, '描く画面 gfx.canvas');

/** マウスを捕まえた・捕まえられなかった時の受け取りと、指で遊ぶ時の土台を用意する */
export function initPointer(): void {
  // マウスを捕まえる tryLock・失敗した時 lockFailed・外れた時にメニューを開くか menuOnUnlock・「クリックで視点操作に戻る」の一言 updateResume は src/lib/screens.ts
  document.addEventListener('pointerlockchange', () => {
    const was = ui.locked;
    ui.locked = document.pointerLockElement === gfx.canvas;
    if (ui.locked) {
      ui.lockedOnce = true;
      ui.lockTries = 0;
    } else if (was) ui.unlockedAt = performance.now();
    if (ui.locked && ui.menuOpen) setMenu(false);
    if (menuOnUnlock(was)) setMenu(true);
    updateResume();
  });
  document.addEventListener('pointerlockerror', lockFailed);
  // 指で遊ぶ時の土台（src/lib/touch.ts）。指の後に出るマウスの事件を止めるので、ゲームのマウスの処理（initInput）より先に用意する
  initTouch({
    pack: togglePack,
    menu: toggleMenu,
    changed: redrawKeys,
  });
  initGamepad({ pack: togglePack, menu: toggleMenu, build: nextBuild });
  initTouchpad({
    build: nextBuild,
    gallery: { on: () => !!(ui.gallery && ui.gallery.mode === 'beast'), drag: galleryDrag, zoom: galleryZoom, hold: galleryHold },
  });
}
/** 遊び方（マウス・指・パッド）が変わった時に、出ている物の操作の書き方を書き直す */
function redrawKeys(): void {
  updateResume();
  if (ui.gallery && ui.gallery.mode === 'beast') renderGallery();
  if (!ui.started) redrawIntroLater();
  if (ui.menuOpen) renderMenu();
  if (ui.invOpen) renderInv();
  if (ui.lvlOpen) renderLevelUp();
  else if (ui.altarOpen) renderAltar();
  if (ui.helpOn) renderHelp();
  if (adv.dead) ui.endDraw?.();
  // 始めの案内は、消すと、次の一歩で今の書き方で出し直す（src/lib/guide.ts）
  if (guide.id) clearHint(guide.n);
}
// 次のビルドに持ち替える（ホイール・パッドの RB・指の操作の [持ち替え]。続けて回した時は 0.35 秒あける）。buildsHave は src/lib/hotbar.ts
export function nextBuild(): void {
  if (!ui.started || isPaused() || !gear.hands) return;
  const have = buildsHave();
  if (!have.length || clock.time - (canvas().wheelT || -9) < 0.35) return;
  canvas().wheelT = clock.time;
  const pos = Math.max(0, have.indexOf(gear.buildIdx)),
    next = nth(have, (pos + 1) % have.length);
  const prev = snapHands();
  if (applyBuild(next)) {
    startSwap(prev);
    flashHint(say`ビルド${next + 1}`, 900);
  }
  renderHotbar();
}
// Esc：捕まえていない時は、メニューを開け閉めする。Esc で閉じた時は捕まえない（下の ui.escKey）。捕まえる遊び方なら、その後は
// 「クリックで視点操作に戻る」が出て、次のクリックで捕まえる（relockClick）。レベルアップの画面では何もしない
function onKeyDown(e: KeyboardEvent): void {
  if (ui.gallery && ui.gallery.mode === 'beast') {
    if (e.code === 'ArrowLeft') showBeast((ui.gallery.idx ?? NaN) - 1);
    else if (e.code === 'ArrowRight') showBeast((ui.gallery.idx ?? NaN) + 1);
    else if (e.code === 'Escape') returnToTitle();
    else if (e.code === 'KeyR') galleryReset();
    e.preventDefault();
    return;
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- キーを受けた所は画面の部品
  if (e.target && (e.target as HTMLElement).tagName === 'INPUT') {
    if (e.code === 'Enter') {
      e.preventDefault();
      must(document.getElementById('enter'), '［迷宮に入る］').click();
    }
    return;
  }
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (!ui.started && (e.code === 'Enter' || e.code === 'Space')) {
    // 解放と設定の画面には、［迷宮に入る］が無い
    document.getElementById('enter')?.click();
    return;
  }
  if (e.code === 'F2') {
    e.preventDefault();
    if (ui.started && !adv.dead && saved.DEVALL) {
      if (ui.menuOpen) setMenu(false);
      if (ui.invOpen) setInv(false);
      setDbg(!ui.dbgOpen);
    }
    return;
  }
  if (e.code === 'Escape' && ui.dbgOpen) {
    setDbg(false);
    return;
  }
  if (ui.altarOpen && e.code === 'Escape') {
    e.preventDefault();
    closeAltar(true);
    return;
  }
  if (e.code === 'Tab') {
    e.preventDefault();
    togglePack();
    return;
  }
  if (e.code === 'Escape') {
    if (ui.invOpen) {
      setInv(false);
      return;
    }
    if (ui.lvlOpen) return;
    if (ui.started && !adv.dead && !ui.locked) {
      setMenu(!ui.menuOpen);
      return;
    }
  }
  if (isPaused()) return;
  if (ui.started && e.code === 'KeyM') {
    stepSnd();
  }
  if (ui.started && e.code === 'KeyH') {
    cycleUi();
  }
  if (adv.dead && (e.code === 'Enter' || e.code === 'KeyR')) {
    startNewRun();
    return;
  }
  if (ui.started && e.code === 'Space') {
    startRoll();
  }
  if (ui.started && e.code === 'KeyF') thankNote();
  if (ui.started && e.code === 'KeyP') {
    ui.perfOn = !ui.perfOn;
    renderStatus();
  }
  if (ui.started && e.code === 'KeyJ') {
    ui.chronOn = !ui.chronOn;
    ui.helpOn = false;
    const el = document.getElementById('help');
    if (el) {
      if (ui.chronOn) renderChron();
      el.classList.toggle('off', !ui.chronOn);
    }
  }
  if (ui.started && (e.key === '?' || e.code === 'Slash')) {
    setHelp(!ui.helpOn);
  }
}
// 装備の画面を開け閉めする（Tab とタッチの [装備]）。祭壇の画面が開いていれば、閉じて装備の画面を開く
export function togglePack(): void {
  if (ui.altarOpen) {
    closeAltar(true);
    if (ui.started && !adv.dead) setInv(true);
    return;
  }
  if (ui.started && !adv.dead) {
    if (ui.menuOpen) setMenu(false);
    setInv(!ui.invOpen);
  }
}
// タッチの [メニュー]：Esc と同じく、祭壇・装備の画面が開いていれば閉じ、そうでなければメニューを開け閉めする（レベルアップの画面では何もしない）
export function toggleMenu(): void {
  if (ui.altarOpen) {
    closeAltar(true);
    return;
  }
  if (ui.invOpen) {
    setInv(false);
    return;
  }
  if (ui.lvlOpen || !ui.started || adv.dead) return;
  setMenu(!ui.menuOpen);
}
/** マウスとキーの処理を用意する（診断の記録もここで始める） */
export function initInput(): void {
  // 結果の画面の［タイトルに戻る］（［新しい探索へ］は、結果の画面を出す所が受け取る）。新しい探索へ暗くなり始めた後は、受け取らない
  document.getElementById('death')?.addEventListener('click', (e) => {
    if (!(e.target instanceof Element) || !e.target.closest('#toTitleB') || here.trans?.run) return;
    saveGrave();
    document.body.classList.remove('over');
    returnToTitle();
  });
  canvas().addEventListener('contextmenu', (e) => e.preventDefault());
  // the bestiary: the wheel moves in and out, a drag with the left button turns the creature and moves the camera up and down (galleryWheel, galleryDrag)
  canvas().addEventListener(
    'wheel',
    (e) => {
      if (!(ui.gallery && ui.gallery.mode === 'beast')) return;
      e.preventDefault();
      galleryWheel(e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1));
    },
    { passive: false },
  );
  canvas().addEventListener('mousedown', (e) => {
    if (!(ui.gallery && ui.gallery.mode === 'beast') || e.button !== 0) return;
    ui.gallery.drag = { x: e.clientX, y: e.clientY };
    galleryView();
  });
  // the left button let go where no mouseup reaches (another window took the focus): the drag ends
  window.addEventListener('mousemove', (e) => {
    const g = ui.gallery;
    if (!g || !g.drag) return;
    if (!(e.buttons & 1)) {
      g.drag = null;
      galleryView();
      return;
    }
    galleryDrag(e.clientX - g.drag.x, e.clientY - g.drag.y);
    g.drag.x = e.clientX;
    g.drag.y = e.clientY;
  });
  window.addEventListener('mouseup', (e) => {
    const g = ui.gallery;
    if (!g || !g.drag || e.button !== 0) return;
    g.drag = null;
    galleryView();
  });
  window.addEventListener('blur', () => {
    const g = ui.gallery;
    if (!g || !g.drag) return;
    g.drag = null;
    galleryView();
  });
  window.addEventListener(
    'mousedown',
    (e) => {
      if (!ui.menuOpen && !ui.invOpen) return;
      if (ui.dbgOpen) {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- 押された所は画面の部品
        if (!(e.target && (e.target as Element).closest && (e.target as Element).closest('#dbgp'))) {
          e.preventDefault();
          e.stopPropagation();
          setDbg(false);
        }
        return;
      }
      // oxlint-disable-next-line typescript/consistent-type-assertions -- 押された所は画面の部品
      const inside = e.target && (e.target as Element).closest && (e.target as Element).closest('#menu,#pack');
      if (inside) return;
      e.preventDefault();
      e.stopPropagation();
      if (ui.menuOpen) {
        setMenu(false);
        if (!ui.plFailed) tryLock();
      }
      if (ui.invOpen) setInv(false);
    },
    true,
  );
  canvas().addEventListener(
    'wheel',
    (e) => {
      if (!ui.started || isPaused() || !gear.hands) return;
      e.preventDefault();
      nextBuild();
    },
    { passive: false },
  );
  canvas().addEventListener('mousedown', (e) => {
    if (!ui.started || isPaused()) return;
    if (relockClick()) {
      canvas().focus();
      return;
    }
    if (e.button === 2) {
      pressCast('R');
      return;
    }
    if (ui.locked && e.button === 0) {
      pressCast('L');
      return;
    }
    if (e.button === 0) pressCast('L');
    ui.dragging = true;
    ui.lmx = e.clientX;
    ui.lmy = e.clientY;
    if (!ui.locked) tryLock();
    canvas().focus();
    updateResume();
  });
  window.addEventListener('mouseup', (e) => {
    if (gear.hands) {
      if (e.button === 0) releaseCast('L');
      if (e.button === 2) releaseCast('R');
    }
    ui.dragging = false;
    updateResume();
  });
  window.addEventListener('mousemove', (e) => {
    if (!ui.started) return;
    if (ui.locked) {
      turnBy(e.movementX, e.movementY, mouseK(0.0022));
    } else if (ui.dragging) {
      turnBy(e.clientX - ui.lmx, e.clientY - ui.lmy, mouseK(0.0045));
      ui.lmx = e.clientX;
      ui.lmy = e.clientY;
    }
  });
  // 診断の記録（claude.ai の Artifact の中で、持ち主が開いた時だけ。src/lib/diag.ts）
  // 持ち主と分かったら、タイトルを描き直す（［開発用モード］と［自動で試す］を出す）
  void initDiag(() => redrawIntroLater());
  // Esc のキーを処理している間は、マウスを捕まえにいかない（ui.escKey。Esc のキーで掛けたロックは、ブラウザがすぐ外し、外れた事件でメニューが開いてしまうため）
  window.addEventListener('keydown', (e) => {
    ui.escKey = e.code === 'Escape';
    try {
      onKeyDown(e);
    } finally {
      ui.escKey = false;
    }
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });
  window.addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
    ui.dragging = false;
    // 窓の外で離したボタンは伝わらないので、待っている手を忘れる（戻った時に、勝手に溜め始めないように）
    gear.want = [];
  });
  // ページが隠れたら（アプリの切り替えなど）、押しているキーと指を離したことにし、溜めている詠唱を散らし、探索中ならメニューを開いて止める（src/lib/screens.ts の menuOnHide）。
  // アプリ版は、隠れなくても、前面から外れただけで止める（別の画面で作業している間に、倒されないように）
  const away = (): void => {
    for (const k in keys) keys[k] = false;
    ui.dragging = false;
    releaseTouch();
    if (menuOnHide()) setMenu(true);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) away();
  });
  initShell(away, () => {
    if (ui.menuOpen) renderMenu();
    if (!ui.started) redrawIntroLater();
  });
}
