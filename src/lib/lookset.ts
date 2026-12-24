// 見回し方の設定：マウスの見回す速さと、上下の反転（指とパッドで見回す時も効く）。設定の画面（src/lib/settings.ts）で変え、localStorage に段の番号で残す。
// 指の見回す速さは src/lib/touchpad.ts の LOOK、パッドは src/lib/padset.ts（重みがマウスと違うので、段も別に持つ）。
import { nth } from './array.ts';
import { clamp } from './rng.ts';
import { player } from './state.ts';

/** マウスの見回す速さの段（ふつうを 1 とした倍率）と名前 */
export const MOUSE = { speeds: [0.5, 0.75, 1, 1.4, 2], names: ['とても遅い', '遅い', 'ふつう', '速い', 'とても速い'] };
/** 今の設定（mouse は MOUSE の番号、flip は上下を逆にするか） */
export const LOOKSET = { mouse: 2, flip: false };

const keep = (key: string, v: number): void => {
  try {
    localStorage.setItem(key, String(v));
  } catch {
    // 残せない時（プライベートモードなど）は、残さないだけ
  }
};
/** マウスの見回す速さを dir だけ隣の段にして（端を越えたら反対の端へ）、残す */
export function stepMouse(dir: number): void {
  LOOKSET.mouse = (LOOKSET.mouse + dir + MOUSE.speeds.length) % MOUSE.speeds.length;
  keep('al_mouse', LOOKSET.mouse);
}
/** 上下の反転を切り替えて、残す */
export function toggleFlip(): void {
  LOOKSET.flip = !LOOKSET.flip;
  keep('al_flip', LOOKSET.flip ? 1 : 0);
}
/** 残した設定を読む（ページを開いた時に1回。無い・読めない・表に無い番号なら、初めのまま） */
export function loadLookset(): void {
  try {
    const s = localStorage.getItem('al_mouse');
    if (s !== null && /^\d$/.test(s) && Number(s) < MOUSE.speeds.length) LOOKSET.mouse = Number(s);
    LOOKSET.flip = localStorage.getItem('al_flip') === '1';
  } catch {
    // 読めない時（サンドボックスなど）は、初めのまま
  }
}
/** 目の向きを、横に dx・縦に dy（画面の px。下と右が正）だけ動かす。k は 1px の重み（ラジアン） */
export function turnBy(dx: number, dy: number, k: number): void {
  player.yaw -= dx * k;
  player.pitch = clamp(player.pitch - dy * k * (LOOKSET.flip ? -1 : 1), -1.35, 1.35);
}
/** マウスの 1px の重み（k は、ふつうの段での重み） */
export const mouseK = (k: number): number => k * nth(MOUSE.speeds, LOOKSET.mouse);
