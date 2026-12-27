// 揺れの値自体を変えるとパッドの振動にも響くため、画面に出す時だけ弱める。
import { nth } from './array.ts';

export const CALM = { shake: [1, 0.4, 0], flash: [1, 0.45, 0.15], names: ['ふつう', '控えめ', 'ごく控えめ'], lv: 0 };
export const shakeK = (): number => nth(CALM.shake, CALM.lv);
export const flashK = (): number => nth(CALM.flash, CALM.lv);

export function stepCalm(dir: number): void {
  CALM.lv = (CALM.lv + dir + CALM.names.length) % CALM.names.length;
  try {
    localStorage.setItem('al_calm', String(CALM.lv));
  } catch {
    // 残せない時（プライベートモードなど）は、残さないだけ
  }
}
export function loadCalm(): void {
  try {
    const s = localStorage.getItem('al_calm');
    if (s !== null && /^\d$/.test(s) && Number(s) < CALM.names.length) CALM.lv = Number(s);
    else if (s === null && matchMedia('(prefers-reduced-motion: reduce)').matches) CALM.lv = 1;
  } catch {
    // 読めない時は、初めのまま
  }
}
