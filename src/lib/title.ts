import { nth } from './array.ts';
import { CALM } from './calm.ts';
import { mulberry32 } from './rng.ts';
import { titleCity } from './skyline.ts';

// 迷宮と同じ文字で組んだ表題。掲載順に並べ、WICK の I に火を灯す。
export const LOGO_ART = {
  R: `
########%.
 :@@   %@@
 :@@   #@@
 :@@  .@@%
 :@@@@@#
 :@@ %@@
 :@@  #@@.
.###:  %###
`,
  U: `
####.  .####
 @@%    %@@
 @@%    %@@
 @@%    %@@
 @@%    %@@
 %@@    @@%
  %@@..@@%
   :####:
`,
  N: `
####    .###
 @@@#    @@
 @@%@#   @@
 @@ %@#  @@
 @@  %@# @@
 @@   %@#@@
 @@    %@@@
.###    ###
`,
  E: `
##########
 @@%    %#
 @@%  .  :
 @@@@@#
 @@%  :
 @@%     .
 @@%    %#
##########
`,
  '&': `
  .###.
  %%  %
  :@#%
 .#@%  .##
 @@ :@# %
 %@  .@@
  #### :##
`,
  W: `
####   .   ####
 @@%  .#.  %@@
 %@@  %@%  @@%
 :@@ .@@@. @@:
  @@%@@ @@%@@
  %@@@% %@@@%
  :@@@   @@@:
   ##     ##
`,
  I: `
    .
   /)
  (*)
   |
 .###.
  %@@
  %@@
  %@@
  %@@
  %@@
.#####.
`,
  C: `
  .%######
 .@@%   %#
 %@%     :
 @@#
 @@#
 %@%     .
 .@@%   %#
  :%######
`,
  K: `
####.  .###
 @@%   @@%
 @@% .@@%
 @@@@@#
 @@%#@@.
 @@% %@@.
 @@%  %@@.
####.  %###
`,
};
const letters = Object.values(LOGO_ART).map((art) => art.slice(1, -1).split('\n'));
const height = Math.max(...letters.map((letter) => letter.length));
export const TITLE_LINES = Array.from({ length: height }, (_, y) =>
  letters
    .map((letter) => {
      const width = Math.max(...letter.map((line) => line.length));
      return (letter[y + letter.length - height] ?? '').padEnd(width);
    })
    .join(' '),
);

let animate: ((now: number) => void) | undefined;

/** タイトルが見えている間だけ、ゲームの描画に合わせて呼ぶ。 */
export function stepLogo(now: number): void {
  animate?.(now);
}

/** 太い線だけを組み替える。輪郭の点とろうそくの火はそのまま残す。 */
export function buildLogo(): void {
  const el = document.getElementById('logo');
  if (!el) return;
  const face = document.createElement('pre'),
    track = document.createElement('div'),
    band = document.createElement('div'),
    shine = document.createElement('pre'),
    art = TITLE_LINES.join('\n');
  face.className = 'lg-face';
  shine.className = 'lg-shine';
  track.className = 'lg-track';
  band.className = 'lg-band';
  track.append(band);
  band.append(shine);
  face.textContent = shine.textContent = art;
  el.replaceChildren(face, track);
  el.style.setProperty('--cols', String(nth(TITLE_LINES, 0).length));
  titleCity();

  // 180ms ごとに約2%ずつ、4組で約8%。ゲームの乱数は使わない。
  const rnd = mulberry32(73),
    motion = window.matchMedia('(prefers-reduced-motion: reduce)'),
    cells = Array.from(art.matchAll(/[#@%]/g), (m) => m.index),
    count = Math.round(cells.length * 0.02),
    chars = art.split(''),
    active: { positions: number[]; glow: HTMLElement }[] = [];
  let next = 0;
  animate = (now) => {
    if (now < next) return;
    const stop = motion.matches || CALM.lv === 2;
    next = now + (CALM.lv === 1 ? 360 : 180);
    if (band.hidden !== stop) band.hidden = stop;
    if (stop && !active.length) return;
    if (!stop) {
      // 光る組だけを同じ位置に重ね、記号が戻る前に光を消す。
      const pulse = art.replace(/[^\n]/g, ' ').split(''),
        positions = [],
        glow = document.createElement('pre');
      for (let i = 0; i < count; i++) {
        const pos = nth(cells.splice(Math.floor(rnd() * cells.length), 1), 0);
        positions.push(pos);
        const glyphs = '#@%&8$'.replace(nth(art, pos), '');
        chars[pos] = pulse[pos] = nth(glyphs, Math.floor(rnd() * glyphs.length));
      }
      glow.className = 'lg-pulse';
      glow.textContent = pulse.join('');
      el.append(glow);
      active.push({ positions, glow });
    }
    // 新しい組を選んでから古い組を候補に戻す。同じ場所を続けて光らせない。
    for (const { positions, glow } of active.splice(0, stop ? active.length : Math.max(0, active.length - 4))) {
      glow.remove();
      for (const pos of positions) chars[pos] = nth(art, pos);
      cells.push(...positions);
    }
    face.textContent = shine.textContent = chars.join('');
  };
}
