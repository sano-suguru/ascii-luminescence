// 英数字の実際の高さは指定した px の約 73%。最小サイズは Steam Deck での文字の高さから決める。
import { nth } from './array.ts';
import { clamp } from './rng.ts';
import { ui } from './state.ts';

export const TEXT = { sizes: [1, 1.25, 1.5], names: ['ふつう', '大きい', 'とても大きい'], lv: 0 };

/** 今の倍率。指で遊ぶ時は、端末が文字の大きさを決め、画面も狭いので 1 のまま */
export const textScale = (): number =>
  ui.touch ? 1 : clamp(Math.min(innerWidth / 1280, innerHeight / 800), 1, 3) * nth(TEXT.sizes, TEXT.lv);

/** 倍率を CSS に入れる（画面の大きさ・遊び方・設定が変わった時。パネルを収め直すより先に呼ぶ） */
export function applyText(): void {
  document.documentElement.style.setProperty('--ts', textScale().toFixed(3));
}
export function stepText(dir: number): void {
  TEXT.lv = (TEXT.lv + dir + TEXT.sizes.length) % TEXT.sizes.length;
  try {
    localStorage.setItem('al_text', String(TEXT.lv));
  } catch {
    // 残せない時（プライベートモードなど）は、残さないだけ
  }
  applyText();
}
export function loadText(): void {
  try {
    const n = Number(localStorage.getItem('al_text') ?? 0);
    if (Number.isInteger(n) && n >= 0 && n < TEXT.sizes.length) TEXT.lv = n;
  } catch {
    // 読めない時は、初めのまま
  }
}
