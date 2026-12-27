// WebGL が落ちた時（webglcontextlost。スマホで別のアプリから戻った時・描画の部品が入れ替わった時など）の立て直し。
// 部品の作り直しは three.js がする（落ちた事件を止めて戻るのを待ち、戻ったら、文字の絵・動く物の形・シェーダーを次に描く時に送り直す）。
// ここは、落ちている間に敵が動かないように止め、画面に一言出し、戻らなければ読み直しの案内を出す。
import { must } from './array.ts';
import { say } from './lang.ts';
import { setMenu } from './menu.ts';
import { rebuildWorld } from './build.ts';
import { menuOnHide } from './screens.ts';
import { adventure, graphics, currentLocation, saved, ui } from './state.ts';
import { frame } from './loop.ts';

/** 落ちてから、この秒だけ待っても戻らなければ、読み直しの案内を出す */
export const LOST_WAIT = 4;

/** 一言を出す（reload なら [読み直す] も）。空なら消す */
function notice(text: string, reload = false): void {
  const el = must(document.getElementById('lost'), '#lost');
  el.textContent = text;
  el.classList.toggle('show', text !== '');
  if (!reload) return;
  const b = document.createElement('button');
  b.textContent = say('[読み直す]');
  b.onclick = () => location.reload();
  el.append(b);
}
/** 描く画面が落ちた・戻った事件を受ける（ページの用意の時に1回） */
export function initLost(): void {
  const gl = must(graphics.canvas, '描く画面 #gl');
  let n = 0,
    lost = false;
  gl.addEventListener('webglcontextlost', () => {
    const k = ++n;
    lost = true;
    if (menuOnHide()) setMenu(true);
    // 読み直しのボタンを押せるように、マウスを放す
    if (document.pointerLockElement) document.exitPointerLock();
    notice(say('画面が途切れました。作り直しています…'));
    setTimeout(() => {
      if (!lost || k !== n) return;
      const run = saved.runSavingEnabled && ui.started && !adventure.dead && !adventure.won;
      notice(
        say('画面を作り直せませんでした。ページを読み直してください。') + (run ? say('探索は、この階の入り口から続けられます。') : ''),
        true,
      );
    }, LOST_WAIT * 1000);
  });
  gl.addEventListener('webglcontextrestored', () => {
    lost = false;
    // 階の文字の形は、送った後に捨てているので、組み立て直す
    if (currentLocation.level) rebuildWorld();
    // 止まっている間は描き直さないので、もう一度描かせる
    frame.stillDrawn = false;
    notice('');
  });
}
