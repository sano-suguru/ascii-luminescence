// 揺れと光の強さの設定：画面の揺れ・頭の傾き・画面全体が白く光る強さを、まとめて弱める（酔いやすい人・強い光が苦手な人のため）。
// 弱めるのは画面への出し方だけ。揺れの値（vfx.shake）そのものは変えないので、遊びの中身・パッドの振動・乱数の並びは同じ。
// 使うのは src/lib/camera.ts（光）・src/lib/player.ts（揺れと傾き）・src/lib/dawn.ts（灯る波）。
import { nth } from './array.ts';

/** 段：揺れと光の倍率と、名前 */
export const CALM = { shake: [1, 0.4, 0], flash: [1, 0.45, 0.15], names: ['ふつう', '控えめ', 'ごく控えめ'], lv: 0 };
export const shakeK = (): number => nth(CALM.shake, CALM.lv);
export const flashK = (): number => nth(CALM.flash, CALM.lv);

/** 段を dir だけ動かして（端を越えたら反対の端へ）、残す */
export function stepCalm(dir: number): void {
  CALM.lv = (CALM.lv + dir + CALM.names.length) % CALM.names.length;
  try {
    localStorage.setItem('al_calm', String(CALM.lv));
  } catch {
    // 残せない時（プライベートモードなど）は、残さないだけ
  }
}
/** 残した設定を読む（ページを開いた時に1回）。まだ選んでいなければ、端末の「動きを減らす」の設定に合わせる */
export function loadCalm(): void {
  try {
    const s = localStorage.getItem('al_calm');
    if (s !== null && /^\d$/.test(s) && Number(s) < CALM.names.length) CALM.lv = Number(s);
    else if (s === null && matchMedia('(prefers-reduced-motion: reduce)').matches) CALM.lv = 1;
  } catch {
    // 読めない時は、初めのまま
  }
}
