import { footprint, inFormation, type CaveFormation } from './cave-forms.ts';
import { type Frame, bone, stone, ice, leaf, silk, amber, violet } from './landscape.ts';

const { sin, cos, PI } = Math;

// 骨を立てた柱に付けた節と、柱から反対側へ伸びる肋骨。中央には背骨の影を通す。
function skeleton({ mark, haze }: Frame, f: CaveFormation): void {
  footprint(f, (_, ch, x, z) => {
    if (ch !== 'I') return;
    for (let j = 0; j < 24; j++) {
      const a = (j * PI) / 6;
      const r = 0.54 + 0.063 * cos(j * 1.27);
      mark(x * 2 + cos(a) * r, 1.16 + (j < 12 ? 0 : 1.3), z * 2 + sin(a) * r, j % 3 ? '=' : '#', 0.39, bone, 0.64, -a + PI / 2);
    }
    for (let k = 0; k < 20; k++) {
      const t = k / 20,
        a = (t * PI) / 2;
      const u = x * 2 * cos(a),
        v = z * 2 - 0.46 * sin(t * PI),
        y = 2.95 + (2.64 - 0.16 * Math.abs(z)) * sin(a);
      mark(u, y, v, k < 5 ? 'I' : k < 12 ? (x > 0 ? '\\' : '/') : '=', 0.48, bone, 0.84);
      mark(u, y - 0.25, v + 0.13, '#', 0.34, stone, 0.78, PI / 2);
      if (k % 3 === 0) mark(u, y - 0.43, v, 'v', 0.36, amber, 1.32);
    }
  });
  for (let k = -13; k <= 13; k++) {
    const z = k * 0.37;
    const y = 5.62 - 0.022 * z * z;
    mark(0, y, z, k % 3 ? 'O' : '#', 0.54, bone, 1.08, PI / 2);
    for (const side of [-1, 1]) mark(side * 0.44, y + 0.23, z, side < 0 ? '/' : '\\', 0.48, bone, 0.66);
  }
  haze(0, 4.8, 0, 6, 3, amber, 0.076);
}

// 糸の束は頭上を横切り、橋の両脇の縦糸で足場が終わる所を示す。
function silkCanopy({ mark, haze }: Frame, f: CaveFormation): void {
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      for (let k = 0; k < 24; k++) {
        const t = k / 24;
        mark(side * 4 * t, 3.6 + 2.7 * t * t, end * 4 * t, k % 4 === 0 ? '*' : '.', 0.33, silk, 1.24, (end * side * PI) / 4);
        mark(side * 4, 3.06 + 1.62 * t * t, end * 4 * t, k % 2 ? '.' : '-', 0.37, violet, 1.1, PI / 2);
        mark(end * 4 * t, 3.38 + 1.73 * t * t, side * 4, k % 5 ? '~' : '*', 0.34, silk, 0.89);
      }
    }
  }
  for (let ring = 1; ring <= 3; ring++) {
    const n = ring * 30;
    for (let k = 0; k < n; k++) {
      const a = (k * PI * 2) / n,
        r = ring * (1 + 0.12 * cos(4 * a + PI));
      mark(cos(a) * r, 3.65 + r * r * 0.09 + 0.14 * cos(a * 8), sin(a) * r, k % 3 ? '.' : '*', 0.29, silk, 0.98, -a);
    }
  }
  footprint(f, (_, ch, x, z) => {
    if (ch === 'I' && x === 0) {
      // 正面を歩き続けても裂け目に落ちないよう、真ん中の芯から二本の橋へ糸を振り分ける。
      for (let j = 0; j < 45; j++) {
        const a = j * 0.53;
        mark(0.56 * cos(a), 0.42 + 0.066 * j, z * 2 + 0.56 * sin(a), j % 6 ? '~' : '*', 0.31, silk, 0.92, PI / 2 - a);
      }
      for (const s of [-1, 1])
        for (let j = 0; j < 12; j++) {
          const t = j / 12;
          mark(s * (0.42 + t * 2.28), 3.95 - 0.86 * t * (2 - t), z * (2.44 + 1.25 * t), j % 3 ? '.' : '*', 0.26, silk, 1.12);
        }
    }
    if (ch !== '=') return;
    for (const s of [-1, 1])
      for (let k = 0; k < 4; k++) {
        const u = x * 2 + s * 0.94;
        mark(u, 0.19, z * 2 + k * 0.49 - 0.73, k % 2 ? '~' : '=', 0.36, silk, 0.96, PI / 2);
        if (!k && (z === -1 || z === 1))
          for (let j = 1; j <= 15; j++) mark(u, j * 0.21, z * 2.73, j % 4 ? ':' : '*', 0.21, silk, 0.79, PI / 2);
      }
  });
  haze(0, 3.57, 0, 5, 3.4, violet, 0.092);
}

function serpentScales({ mark }: Frame, f: CaveFormation): void {
  footprint(f, (_, ch, x, z) => {
    if (ch !== 'I') return;
    const sign = x < 0 ? -1 : 1;
    for (let k = 0; k < 56; k++) {
      const a = sign * k * 0.29;
      const r = 0.67 + 0.09 * cos(k * 0.39);
      mark(
        x * 2 + cos(a) * r,
        0.32 + k * 0.098,
        z * 2 + sin(a) * r,
        k % 6 ? 's' : 'S',
        0.34,
        k % 6 ? leaf : bone,
        k % 6 ? 0.79 : 1.33,
        -a + PI / 2,
      );
    }
    for (let k = 0; k < 16; k++) {
      const t = k / 15;
      const u = x * 2 * (1 - t);
      const y = 3.44 + 1.1 * t + 0.77 * sin(PI * t);
      mark(u, y, z * 2 + 0.3 * sin(PI * t), k % 4 ? '~' : 'o', 0.39, leaf, 0.95);
    }
  });
  for (let j = -19; j <= 19; j++) {
    const v = j * 0.25;
    const u = 0.48 * sin(0.9 * v);
    mark(u, 4.57 + 0.37 * sin(1.6 * v), v, j % 3 ? 's' : 'S', 0.42, bone, 0.88, PI / 2);
  }
}

function crevasse({ mark, haze, variant }: Frame): void {
  for (let j = -9; j <= 9; j++) {
    const x = j * 0.49;
    for (const side of [-1, 1]) {
      const d = 0.58 + 0.74 * (0.5 + 0.5 * cos(j * 1.78 + side * 0.7));
      const end = variant ? side * (2.69 - 0.48 * Math.abs(x)) : side * 0.84;
      for (let k = 0; k < 8; k++) {
        const t = k / 8;
        mark(
          x - 0.42 * t,
          6.65 - (1.91 + 1.21 * d) * t,
          end + side * 0.2 * t,
          k === 7 ? 'v' : (j + k) % 4 ? '|' : 'I',
          0.42 - 0.14 * t,
          k === 7 ? bone : ice,
          k === 7 ? 1.37 : 0.72,
        );
      }
    }
  }
  haze(0, 5, 0, 9, 3, ice, 0.084);
}

// 柱の当たりと視線を遮る幅は保ち、近寄ると読める断面を描き分ける。
export function caveColumn(f: CaveFormation | undefined, i: number) {
  if (!inFormation(f, i)) return;
  if (f.kind === 'ribs') return { ink: bone, text: '|I)(|I!|', ring: 'o', base: 'Y' };
  if (f.kind === 'spindle') return { ink: silk, text: '/:|\\.x/|', ring: '*', base: 'X' };
  if (f.kind === 'meander') return { ink: leaf, text: 'sS%%><s~', ring: 'ᛊ', base: '~' };
  return;
}

export function caveArt(frame: Frame, f: CaveFormation): void {
  switch (f.kind) {
    case 'ribs':
      return skeleton(frame, f);
    case 'spindle':
      return silkCanopy(frame, f);
    case 'meander':
      return serpentScales(frame, f);
    case 'rift':
      return crevasse(frame);
  }
}
