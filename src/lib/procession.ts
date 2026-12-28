import { amber, bone, dark, ice, leaf, silk, stone, violet, type Frame } from './landscape.ts';
const { sin, cos, PI } = Math,
  turn = PI * 2;

// 墓所は頭上の余白が1mに満たない通路もある。葬列の笛と天秤は床を塞がず、梁から下げる。
function pipes({ mark, haze, top, radius, variant }: Frame): void {
  const h = top - 2.48,
    r = Math.min(radius * 0.9, h * 2.15),
    n = Math.min(4 + variant, 2 + Math.floor(r * 1.4));
  for (let j = -n; j <= n; j++) {
    const t = j / n,
      x = r * t,
      z = 0.62 * Math.abs(t),
      drop = h * (0.24 + 0.71 * (1 - Math.abs(t)) ** 1.42),
      step = Math.max(1, Math.ceil(drop / 0.21));
    for (let i = 0; i <= step; i++) {
      const y = top - (i * drop) / step;
      for (const side of [-1, 1])
        mark(
          x + ((side * r) / n) * 0.27,
          y,
          z,
          i === step ? 'U' : i === 1 ? '=' : '|',
          0.206,
          side === 1 ? bone : stone,
          i === step ? 0.86 : 0.52,
        );
      mark(x, y, z + 0.07, i === step ? 'o' : '#', 0.27, dark, 0.54);
    }
    if (!(j % 2)) mark(x, top - drop - 0.09, z, 'ᛁ', 0.27, ice, 1.12);
  }
  for (const side of [-1, 1]) {
    const count = Math.ceil(r / 0.18);
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      mark(side * r * t, top - h * (0.85 - 0.55 * t), -0.24 + t * 0.4, side === 1 ? '/' : '\\', 0.22, bone, 0.65);
    }
    haze(side * r * 0.63, top - h * 0.48, 0.75, 1.5, h * 1.6, ice, 0.08, side * 0.36);
  }
}

function balance({ mark, haze, top, radius }: Frame): void {
  const h = top - 2.44,
    r = Math.min(radius * 0.87, 2.7 * h),
    pivot = top - 0.19 * h;
  for (let j = -20; j <= 20; j++) {
    const t = j / 20;
    mark(t * r * 0.79, pivot + t * h * 0.12, 0, j % 6 ? '=' : '+', 0.22, bone, 1.08);
  }
  for (const side of [-1, 1]) {
    const x = r * 0.76 * side,
      high = pivot + side * h * 0.12,
      low = high - h * 0.52;
    for (let j = 0; j < 3; j++) {
      const a = (turn * j) / 3 + 0.2;
      for (let i = 0; i < 8; i++) {
        const t = i / 8;
        mark(x + cos(a) * r * 0.23 * t, high + (low - high) * t, sin(a) * r * 0.23 * t, 'o', 0.145, stone, 0.76, a);
      }
    }
    for (let j = 0; j < 27; j++) {
      const a = (turn * j) / 27;
      for (let i = 0; i < 3; i++) {
        const t = 1 - i * 0.23;
        mark(
          x + r * 0.23 * cos(a) * t,
          low - i * h * 0.065,
          r * 0.23 * sin(a) * t,
          i ? 'v' : '=',
          0.18,
          i ? stone : bone,
          i ? 0.48 : 1.05,
          a,
        );
      }
    }
    mark(x, low + 0.06, 0, side > 0 ? 'ᛞ' : 'ᛏ', 0.36, side === 1 ? ice : amber, 1.55);
    haze(x, low + 0.12, 0, 1.2, h * 1.25 + 0.4, side === 1 ? ice : amber, 0.094);
  }
  for (let i = 0; i <= 9; i++) mark(0, top - i * h * 0.079, 0, i === 3 ? 'O' : 'I', 0.26, bone, 1);
}

function antlers({ mark, haze, radius: r, top, variant: k }: Frame): void {
  const h = Math.min(top - 2.54, 1.05 * r);
  for (const side of [-1, 1]) {
    for (let j = 0; j < 4 + k; j++) {
      const t = (j + 0.75) / (4 + k),
        fork = j % 2 === 0 ? -1 : 1,
        run = r * (0.3 - 0.18 * t);
      for (let i = 0; i <= 13; i++) {
        const a = i / 13,
          x = side * (r * (0.14 + 0.67 * t) + run * a * (1.4 - 0.65 * a)),
          y = 2.65 + h * (0.072 + 0.42 * t * t + a * (0.4 + 0.24 * t) * (0.72 + fork * 0.14)),
          z = r * (0.32 * t * t + fork * 0.18 * a);
        mark(x, y, z, side === 1 ? '/' : '\\', 0.29 - a * 0.1, bone, 0.88, side * 0.17);
        if (i < 10) mark(x - side * 0.09, y - 0.04, z + 0.09, 'X', 0.3 - a * 0.16, stone, 0.73);
        if (i > 6 && fork > 0)
          mark(x - side * r * 0.17 * (a - 0.45), y - 0.028, z - r * 0.19 * (a - 0.45), 'Y', 0.227, bone, 0.9, -side * 0.44);
      }
    }
    for (let i = 0; i < 36; i++) {
      const t = i / 35;
      for (let j = 0; j < 8; j++) {
        const a = (turn * j) / 8,
          w = r * (0.053 - 0.039 * t);
        mark(
          side * r * (0.14 + 0.67 * t),
          2.65 + h * (0.072 + 0.42 * t * t) + w * cos(a),
          r * 0.32 * t * t + w * sin(a),
          j % 2 ? '%' : 'X',
          0.31 - 0.1 * t,
          j < 2 ? bone : j < 4 ? amber : stone,
          j === 1 ? 0.98 : 0.54,
          a,
        );
      }
    }
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      mark(side * r * 0.17 * t, 2.48 + h * 0.11 * t, -0.11, t < 0.5 ? 'v' : 'H', 0.31, bone, 0.75);
    }
    haze(side * r * 0.49, 2.57 + h * 0.6, r * 0.3, r * 0.9, h * 1.2, amber, 0.107, side * 0.3);
  }
}

function cocoons({ mark, haze, radius: r, top, variant: k }: Frame): void {
  const h = Math.min(6, top - 2.53),
    n = 2 + k;
  for (let j = -n; j <= n; j++) {
    const t = j / n,
      x = t * r * 0.84,
      z = r * 0.23 * cos(j * 2.4),
      drop = h * (j === 0 ? 0.99 : 0.73 + 0.21 * sin(j * 2.05)),
      len = drop * (0.47 + 0.19 * cos(j)),
      w = Math.min((r * 0.33) / n, len * 0.33);
    for (let y = top - drop + len; y < top; y += 0.175) mark(x, y, z, '|', 0.25, silk, 0.79);
    for (let i = 0; i <= 20; i++) {
      const d = i / 20,
        girth = w * sin(PI * d) ** 0.7 * (1.21 - d * 0.58);
      for (let q = 0; q < 9; q++) {
        const a = (q * turn) / 9 + d * turn;
        mark(
          x + girth * cos(a),
          top - drop + len * d,
          z + girth * sin(a),
          i % 4 ? 'x' : '=',
          Math.min(0.28, 0.12 + w * 0.31),
          i % 4 ? stone : silk,
          i % 4 ? 0.69 : 1.03,
          a,
        );
      }
    }
    mark(x, top - drop - 0.06, z, '*', 0.26, violet, 1.42);
    if (!(j % 2)) haze(x, top - drop + len * 0.33, z, w * 3 + 0.37, len * 1.6 + 0.52, violet, 0.109);
  }
}

function venom({ mark, haze, radius, top }: Frame): void {
  const h = Math.min(top - 2.58, radius * 1.26),
    r = Math.min(radius * 0.89, h * 1.32);
  for (const side of [-1, 1]) {
    for (let j = 0; j <= 34; j++) {
      const t = j / 34,
        width = (0.009 + 0.16 * (1 - t)) * r,
        x = side * r * (0.57 + 0.2 * sin(PI * t) - 0.31 * t * t);
      for (let i = 0; i < 14; i++) {
        const a = (turn * i) / 14;
        mark(
          x + cos(a) * width,
          top - 0.08 - t * h,
          r * 0.18 * (1 - t) + sin(a) * width,
          j % 4 ? 's' : 'V',
          0.21 + 0.08 * (1 - t),
          i < 4 ? bone : i < 8 ? leaf : stone,
          j % 4 ? 0.61 : 1.02,
          a,
        );
      }
      const arch = r * 0.75 * (1 - t);
      mark(side * arch, top - h * (0.27 - 0.2 * t), r * 0.2, t > 0.9 ? 'ᛊ' : '=', 0.36, leaf, 0.86);
    }
    haze(side * r * 0.57, top - h * 0.67, r * 0.33, r * 0.9, h * 1.22, leaf, 0.087, -side * 0.22);
  }
}

function manta({ mark, haze, radius: r, top, variant }: Frame): void {
  const h = Math.min(top - 2.58, r * 0.91);
  for (const side of [-1, 1]) {
    for (let j = 0; j <= 42; j++) {
      const t = j / 42,
        chord = 0.04 + 0.54 * (1 - t) ** 1.4,
        y = 2.65 + h * (0.43 - 0.27 * sin(PI * t) + 0.41 * t ** 3);
      for (let i = 0; i < 13; i++) {
        const v = i / 12;
        mark(
          side * t * r,
          y + h * (0.11 * sin(v * PI) + 0.16 * v * t),
          r * (0.3 * t + chord * (2 * v - 1)),
          i === 0 ? '~' : (j + variant) % 7 ? '=' : '+',
          0.25,
          i === 0 ? ice : i === 12 ? bone : j % 7 ? stone : violet,
          i === 0 ? 1.14 : i % 3 ? 0.48 : 0.73,
          side * 0.25,
        );
      }
    }
    for (let i = 0; i < 28; i++) {
      const t = i / 27;
      mark(side * r * (0.135 + 0.042 * sin(t * PI)), 2.62 + h * (0.42 - 0.31 * sin(t * PI)), r * (0.11 - t * 0.94), 'o', 0.18, bone, 0.85);
    }
    haze(side * r * 0.53, 2.66 + h * 0.42, 0.23 * r, r * 0.97, h * 1.3, ice, 0.089, side * 0.36);
  }
  for (let j = 0; j < 32; j++) {
    const t = j / 31;
    mark(sin(t * PI) * r * 0.15, 2.66 + h * (0.44 + 0.47 * t), r * (0.46 + t), '~', 0.27, bone, 0.92, 1.47);
  }
}

export function branchRelic(f: Frame, kind: string): boolean {
  switch (kind) {
    case 'pipes':
      pipes(f);
      break;
    case 'scales-of-ash':
      balance(f);
      break;
    case 'antlers':
      antlers(f);
      break;
    case 'cocoons':
      cocoons(f);
      break;
    case 'fangs':
      venom(f);
      break;
    case 'manta':
      manta(f);
      break;
    default:
      return false;
  }
  return true;
}
