// window.alApp は Electron の preload.cjs が用意する。Web 版でも同じゲームを読み込むため、存在を前提にしない。
import { say } from './lang.ts';
import { msg } from './log.ts';
import { ui } from './state.ts';

/** アプリの側が用意する物（app/preload.cjs の exposeInMainWorld と同じ形） */
interface AppShell {
  /** Steam Deck か（いつも全画面で、ボタンの呼び名も Deck の物にする） */
  deck: boolean;
  full: () => boolean;
  setFull: (on: boolean) => void;
  quit: () => void;
  onAway: (fn: () => void) => void;
  onFull: (fn: () => void) => void;
  onSaveError: (fn: () => void) => void;
}
declare global {
  interface Window {
    alApp?: AppShell;
  }
}
/** アプリの窓口（Web 版と単体テストでは null） */
export const appShell = (): AppShell | null => (typeof window === 'undefined' ? null : (window.alApp ?? null));

/** アプリの時だけ：前面から外れた時に away、全画面が変わった時に redraw を呼ぶ */
export function initShell(away: () => void, redraw: () => void): void {
  const app = appShell();
  if (!app) return;
  app.onAway(away);
  app.onFull(redraw);
  // 書けない間は、書こうとするたびに呼ばれる。伝言が見えるのは遊んでいる間だけなので、その間に、時々出す
  let next = 0;
  app.onSaveError(() => {
    if (!ui.started || performance.now() < next) return;
    next = performance.now() + 30000;
    msg(say('<b style="color:#ff8f7a">!</b>保存を書けない。ディスクの空きを確かめてください。'));
  });
}
