// 文字の大きさ：画面の広さに合わせた倍率（広い画面ほど大きく。1280×800 とそれより小さい画面では 1）に、設定の段を掛けた物を、CSS の --ts に入れる。
// 探索中の表示は、src/index.html が文字の大きさを calc(…px*var(--ts)) で決める。パネルとタイトルは、枠がずれないように src/lib/layout.ts が丸ごと拡げる（画面に入るまで）。
// 一番小さい文字は 13px（英数字の高さが 13×0.73 で 9.5px。1280×800 の Steam Deck で 9px を下回らない）。これより小さい文字を足さない（tests/text.mjs が確かめる）。
import { nth } from './array.ts';
import { clamp } from './rng.ts';
import { ui } from './state.ts';

/** 文字の大きさの段（倍率）と名前 */
export const TEXT = { sizes: [1, 1.25, 1.5], names: ['ふつう', '大きい', 'とても大きい'], lv: 0 };

/** 今の倍率。指で遊ぶ時は、端末が文字の大きさを決め、画面も狭いので 1 のまま */
export const textScale = (): number =>
  ui.touch ? 1 : clamp(Math.min(innerWidth / 1280, innerHeight / 800), 1, 3) * nth(TEXT.sizes, TEXT.lv);

/** 倍率を CSS に入れる（画面の大きさ・遊び方・設定が変わった時。パネルを収め直すより先に呼ぶ） */
export function applyText(): void {
  document.documentElement.style.setProperty('--ts', textScale().toFixed(3));
}
/** 段を dir だけ動かして（端を越えたら反対の端へ）、残す */
export function stepText(dir: number): void {
  TEXT.lv = (TEXT.lv + dir + TEXT.sizes.length) % TEXT.sizes.length;
  try {
    localStorage.setItem('al_text', String(TEXT.lv));
  } catch {
    // 残せない時（プライベートモードなど）は、残さないだけ
  }
  applyText();
}
/** 残した設定を読む（ページを開いた時に1回） */
export function loadText(): void {
  try {
    const n = Number(localStorage.getItem('al_text') ?? 0);
    if (Number.isInteger(n) && n >= 0 && n < TEXT.sizes.length) TEXT.lv = n;
  } catch {
    // 読めない時は、初めのまま
  }
}
