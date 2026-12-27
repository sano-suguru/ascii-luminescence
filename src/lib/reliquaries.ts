import { amber, bone, ice, leaf, silk, stone, violet, type Frame } from './landscape.ts';
const { cos, sin, PI } = Math,
  tau = 2 * PI;

// 原寸では棘一本ずつが歯や爪の字。左右の骨の間は横に開いている。
function ribs(f: Frame): void {
  const { mark, haze, radius: r, top, variant: k, rng } = f;
  const n = k === 0 ? 5 : k === 1 ? 7 : 9;
  for (let j = 0; j < n; j++) {
    const b = j / (n - 1),
      z = (b - 0.5) * r * 1.58,
      h = Math.min(top - 0.37, 3.44 + 0.73 * r + 0.44 * cos(b * PI)),
      len = h - 2.48,
      span = r * (0.56 + 0.23 * sin(PI * b));
    for (const side of [-1, 1]) {
      const reach = 0.76 + 0.24 * rng();
      for (let i = 0; i <= 21; i++) {
        const t = (i / 21) * reach,
          a = t * PI * 0.64;
        const x = side * span * sin(a),
          y = h - len * (1 - cos(a)) * 0.68,
          v = z + 0.44 * sin(a);
        const s = 0.48 - 0.21 * t;
        mark(
          x,
          y,
          v,
          i === 21 ? 'V' : t < 0.28 ? '=' : t > 0.6 ? 'I' : side < 0 ? '/' : '\\',
          s,
          bone,
          i % 4 === 0 ? 0.99 : 0.72,
          side * 0.32,
        );
        if (i < 15) mark(x * 0.93, y - 0.18, v, '#', s, stone, 0.53, side * 0.85);
      }
    }
    for (let i = 0; i < 5; i++) mark(0, h - 0.04, z + i * 0.18, 'H', 0.47, bone, 0.84, 1.12);
    if (j % 2 === 0) haze(0, h - 1, z, r * 1.86, h, amber, 0.038);
  }
  haze(0, 1.9, r, 2.7, top * 1.47, amber, 0.082, 0.7);
}

// 禍々しい糸は上から斜めに架かる。燃やして通れる足元のクモの巣は今までと同じ。
function loom(f: Frame): void {
  const { mark, haze, radius, top, variant: k, rng } = f;
  const r = Math.min(radius, (top - 2.5) * 0.82),
    h = top - 0.35;
  if (r < 1.1) return;
  const y0 = h - r * 0.58,
    n = 9 + 2 * k;
  for (let j = 0; j < n; j++) {
    const a = (j * tau) / n,
      b = ((j + 1) * tau) / n;
    for (let step = 0; step <= 19; step++) {
      const t = step / 19;
      mark(r * cos(a) * t, y0 + sin(a) * t * r * 0.54, r * sin(a) * t * 0.69, step % 5 === 0 ? '*' : ':', 0.25, silk, 0.82, -a * 2.3);
    }
    for (let ring = 1; ring < 7; ring++) {
      const len = (r * ring) / 6;
      const steps = 3 + ring;
      for (let i = 0; i < steps; i++) {
        const t = i / steps,
          x = len * (cos(a) * (1 - t) + cos(b) * t),
          z = len * (sin(a) * (1 - t) + sin(b) * t);
        mark(x, y0 + 0.54 * z - 0.17 * sin(PI * t), z * 0.69, i % 2 ? '~' : '.', 0.24, silk, 0.6, -a * 0.54);
      }
    }
    if (j % 3 !== k) continue;
    const u = cos(a) * r * 0.75,
      z = sin(a) * r * 0.54,
      y = y0 + z * 0.78,
      lo = Math.max(2.69, y - 1.8 - rng() * 1.25);
    if (y - lo < 1.2) continue;
    for (let y1 = lo + 1.1; y1 < y; y1 += 0.17) mark(u, y1, z, '|', 0.2, silk, 0.7, -a * 0.5);
    for (let i = 0; i < 42; i++) {
      const t = i / 42,
        b = i * 2.4,
        wr = 0.31 * sin(PI * t);
      mark(u + cos(b) * wr, lo + t * 1.1, z + sin(b) * wr, i % 4 === 0 ? 'x' : '%', 0.24, silk, 0.36 + 0.42 * (1 - t), b);
    }
    haze(u, lo + 0.56, z, 2, 3, leaf, 0.06);
  }
  haze(0, y0, 1, r * 3, r * 3, violet, 0.082);
}

function scales(f: Frame): void {
  const { mark, haze, radius, top, variant: k } = f;
  const h = top - 2.76,
    r = Math.min(radius * 0.88, h);
  if (r < 0.35) return;
  const n = 112 + 34 * k;
  for (let j = 0; j <= n; j++) {
    const t = j / n,
      a = t * tau * (1.6 + 0.42 * k),
      b = a + 0.28;
    const w = r * (0.25 + 0.71 * sin(PI * (0.16 + 0.84 * t))),
      x = cos(a) * w,
      z = sin(a) * w,
      y = 2.86 + t * h;
    const girth = 0.18 + 0.25 * sin(t * PI);
    for (let i = 0; i < 7; i++) {
      const theta = (i * tau) / 7 + 0.17 * (j % 2);
      const thick = cos(theta) * girth;
      mark(
        x + cos(b) * thick,
        y + sin(theta) * girth,
        z + sin(b) * thick,
        i === 2 ? '^' : i % 2 ? 's' : 'v',
        0.27,
        i === 2 ? bone : i < 4 ? leaf : stone,
        i === 2 ? 1.06 : i % 2 ? 0.6 : 0.38,
        a,
      );
    }
  }
  haze(-r * 0.46, h * 0.48 + 2.8, 0, r * 1.24, h * 1.87, leaf, 0.095, 0.25);
  haze(r * 0.53, h * 0.6 + 2.8, 0, r * 1.47, h * 2.4, amber, 0.073, -0.37);
}

function bells(f: Frame): void {
  const { mark, haze, top, radius: r, variant: k } = f;
  for (let j = -1; j <= 1; j++) {
    const mid = j === 0,
      x = r * 0.56 * j,
      z = mid ? 1 : 0,
      w = Math.min(r * 0.22, mid ? 1.46 : 0.88);
    const h = mid ? 2.68 : 3.44 + 0.51 * (k + j),
      height = Math.min(top - h, mid ? 3.65 : 2.68);
    if (height < 1) continue;
    for (let i = 0; i <= 15; i++) {
      const t = i / 15,
        rad = w * (0.64 + 0.36 * Math.exp(-t * 10)) * (1 - 0.48 * t * t * t);
      const edge = i === 1 || i === 4 || i === 13;
      const counts = edge ? 42 : 16;
      for (let li = 0; li < counts; li++) {
        const a = (tau * li) / counts;
        mark(
          x + rad * cos(a),
          h + t * height,
          z + rad * sin(a),
          edge ? '=' : i === 6 ? 'ᛊ' : 'I',
          0.27,
          edge ? bone : i === 6 ? ice : stone,
          edge ? 0.96 : i === 6 ? 1.48 : 0.53,
          -a + PI / 2,
        );
      }
    }
    for (let y = h + height; y < top; y += 0.26) mark(x, y, z, 'o', 0.31, stone, 0.61);
    for (let i = 0; i < 5; i++) mark(x, h - 0.26 + i * 0.17, z, i === 0 ? 'ᛜ' : '|', i === 0 ? 0.46 : 0.24, bone, 0.95);
    haze(x, h * 0.54, z, mid ? 3 : 1.4, h * 1.64, ice, 0.09, 0.15);
    haze(x, 0.5, z, 3 * w + 2, 2.4, ice, 0.068);
  }
}

function glacier(f: Frame): void {
  const { mark, haze, top, radius: r, variant: k, rng } = f;
  for (let j = 0; j < 12; j++) {
    const a = (j * tau) / 12,
      reach = r * (0.28 + 0.56 * rng()),
      x = cos(a) * reach,
      z = sin(a) * reach,
      len = (top - 2.8) * (0.24 + 0.72 * rng()),
      w = 0.35 + rng() * 0.46,
      tilt = 0.38 + 0.33 * rng();
    const steps = Math.max(5, Math.floor(len * 4.4));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        rad = w * Math.min(1, (1 - t) * 2.3);
      for (let j = 0; j < 5; j++) {
        const q = (tau * j) / 5;
        mark(
          x + rad * cos(q) - cos(a) * tilt * t,
          top - 0.2 - len * t,
          z + rad * sin(q),
          i % 6 === 0 ? '*' : t < 0.63 ? 'I' : j % 2 ? '/' : '\\',
          0.29,
          j === k ? ice : j === 3 ? violet : silk,
          j === k ? 1.31 : j === 0 ? 0.35 : 0.67,
          q + 0.21,
        );
      }
    }
    if (j % 3 === 0) haze(x, top - len * 0.7, z, 1.84, len * 2.5, ice, 0.098, 0.64);
  }
  haze(0, 1.4, r * 0.8, r * 3.6, 7, ice, 0.058);
}

function study(f: Frame): void {
  const { mark, haze, top, radius, variant: k } = f;
  const r = Math.min(radius, 3.8);
  for (let j = 0; j < 3; j++) {
    const a = (j * PI) / 3 + k * 0.28;
    const n = 72 + 12 * j;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * tau;
      const x = r * cos(t),
        z = r * 0.38 * sin(t);
      const y = top - 0.21 - Math.min(2.25, top - 2.63) * (0.48 + 0.43 * sin(t + (j * PI) / 3));
      mark(
        x * cos(a) + z * sin(a),
        y,
        z * cos(a) - x * sin(a),
        i % 7 === 0 ? 'ᚱ' : i % 2 ? '.' : '-',
        0.25,
        j === 0 ? ice : violet,
        i % 7 === 0 ? 1.6 : 0.8,
        a * 1.43,
      );
    }
    const x = r * cos(a),
      z = -r * sin(a);
    mark(x, top - 0.63, z, k === j ? 'ᚺ' : 'ᚾ', 0.47, bone, 1.26, -a);
    haze(x, top - 1, z, 3, 4, violet, 0.093);
  }
  haze(0, top / 2, 0, 1.67, top * 1.5, ice, 0.078, -0.12);
}

export function relics(region: string, f: Frame): void {
  if (region === 'lair') ribs(f);
  if (region === 'nest') loom(f);
  if (region === 'snake') scales(f);
  if (region === 'sunken') bells(f);
  if (region === 'ice') glacier(f);
  if (region === 'lab') study(f);
}
