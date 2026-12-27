// 指・パッド・マウスでは移動量の単位が違う。感度は別々に、上下反転は共通で扱う。
import { nth } from './array.ts';
import { clamp } from './rng.ts';
import { player } from './state.ts';

export const MOUSE = { speeds: [0.5, 0.75, 1, 1.4, 2], names: ['とても遅い', '遅い', 'ふつう', '速い', 'とても速い'] };
export const LOOKSET = { mouse: 2, flip: false };

const keep = (key: string, v: number): void => {
  try {
    localStorage.setItem(key, String(v));
  } catch {
    // 残せない時（プライベートモードなど）は、残さないだけ
  }
};
export function stepMouse(dir: number): void {
  LOOKSET.mouse = (LOOKSET.mouse + dir + MOUSE.speeds.length) % MOUSE.speeds.length;
  keep('al_mouse', LOOKSET.mouse);
}
export function toggleFlip(): void {
  LOOKSET.flip = !LOOKSET.flip;
  keep('al_flip', LOOKSET.flip ? 1 : 0);
}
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
