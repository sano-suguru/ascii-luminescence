import { amber, bone, dark, ember, ice, leaf, silk, stone, violet, type Frame } from './landscape.ts';

const { sin, cos, PI } = Math;
const tau = PI * 2;

// 夜に開く花。外側の花弁は水平に反り、杯になる内側の間から花糸が垂れる。
export function lotus({ radius, top, mark, haze, rng }: Frame): void {
  const r = Math.min(radius * 0.96, (top - 2.6) * 0.95);
  if (r < 0.7) return;
  const base = Math.min(2.67 + 0.32 * r, top - 1.05 * r);
  for (let n = 0; n < 13; n++) {
    const inner = n >= 7;
    const axis = (tau * (inner ? n - 6.5 : n)) / (inner ? 6 : 7) + 0.27;
    const length = r * (inner ? 0.54 : 1) * (0.86 + rng() * 0.14);
    const height = (inner ? 0.82 : 0.47) * (0.89 + 0.11 * rng());
    const steps = Math.ceil(r * 3.8);
    for (let j = 0; j <= steps; j++) {
      const t = j / steps,
        a = axis + 0.25 * t,
        bow = sin(t * PI);
      const d = length * (inner ? t + 0.19 * sin(t * PI * 1.45) : t);
      const h = base + r * (height * t + (inner ? -0.14 : 0.12) * bow * bow);
      const width = Math.min(d * 0.49, length * 0.28 * bow);
      const side = j === steps || !j ? 0 : 1;
      for (let i = -side; i <= side; i++) {
        const edge = i !== 0;
        const x = cos(a) * d - sin(a) * i * width,
          z = sin(a) * d + cos(a) * i * width;
        const flare = t ** 3;
        mark(
          x,
          h + (edge ? width * 0.26 : 0),
          z,
          j === steps ? '*' : edge ? (j % 3 ? '/' : 'ᛏ') : 'Y',
          edge ? 0.27 : 0.36,
          edge ? (inner ? silk : ice) : violet,
          edge ? 0.47 + 1.12 * flare : 0.42 + flare * 0.85,
          (edge ? i * 0.49 : 0) - a,
        );
        if (edge && j % 2 === 0 && width > 0.35)
          mark(x + 0.5 * sin(a) * i * width, h, z - 0.5 * cos(a) * i * width, ':', 0.27, violet, 0.55, PI / 2 - a);
      }
      if (j % 2 === 0 && j > 1) mark(cos(a) * d, h + 0.06, sin(a) * d, '~', 0.26, inner ? bone : leaf, 0.74, PI / 2 - a);
    }
  }
  for (let k = 0; k < 13; k++) {
    const a = (tau * k) / 13,
      r0 = r * (0.12 + 0.22 * rng()),
      n = Math.floor(((base - 2.38) * (0.38 + rng() * 0.6)) / 0.17);
    for (let j = 0; j <= n; j++) {
      const d = r0 * (1.2 - (j / (n + 1)) * 0.48);
      mark(
        d * cos(a),
        base + 0.34 * Math.sin(PI * (j / (n + 1) + 0.5)) - 0.145 * j,
        d * sin(a),
        j === n ? '*' : ':',
        j === n ? 0.29 : 0.21,
        j === n ? bone : violet,
        j === n ? 1.8 : 0.79,
        a,
      );
    }
  }
  for (let n = 0; n < 3; n++) {
    const len = Math.ceil((top - base) / 0.23);
    for (let j = 2; j < len; j++) {
      const t = j / len,
        a = (n * tau) / 3 + 1.11 * t,
        d = 0.25 * r * t * t;
      mark(d * cos(a), base + t * (top - base), d * sin(a), j % 3 ? 'Y' : 'ᚺ', 0.32, n === 1 ? leaf : stone, 0.46, PI / 2 - a);
    }
  }
  haze(-0.06 * r, base, r * 0.55, r * 2.6, 2.7 * r, violet, 0.1);
  haze(0.18 * r, base, 0, r * 0.87, top * 1.6, ice, 0.079, -1.4);
  haze(0, base - 0.22, -0.09, 2.9, 1.9, bone, 0.076);
}

// 傾いた子午線と二つに折れた針。横からは上の目盛と下の目盛の離れ方がわかる。
export function sundial({ radius, top, mark, haze, rng }: Frame): void {
  const r = Math.min(radius * 0.94, (top - 2.48) * 0.8);
  if (r < 0.8) return;
  const mid = 2.45 + 0.46 * r;
  for (let k = 0; k < 3; k++) {
    const back = k === 1;
    const n = Math.ceil(r * 23);
    for (let i = 0; i < n; i++) {
      const a = (tau * i) / n + 0.35 * k;
      if (cos(a + 1.6 * k) > (back ? 0.23 : 0.81)) continue;
      const u = cos(a) * r,
        v = sin(a) * r;
      const side = back ? -1 : 1;
      const y = mid + side * (0.23 * u + 0.31 * v) + (k === 2 ? 0.37 : 0);
      const tick = i % 5 === 0;
      mark(
        u,
        y,
        v,
        tick ? 'ᛞ' : k === 2 ? ':' : '=',
        tick ? 0.39 : 0.33,
        back ? ice : amber,
        tick ? 1.32 : k === 2 ? 0.54 : 0.79,
        PI / 2 - a,
      );
      if (!back && k !== 2) {
        mark(u, y - 0.22, v, '#', 0.44, stone, 0.49, PI / 2 - a);
        if (tick) for (let j = 1; j < 5; j++) mark(u, y + 0.18 * j, v, j === 4 ? '*' : '|', 0.19, bone, j === 4 ? 1.16 : 0.62, PI / 2 - a);
      }
    }
  }
  for (let sign of [-1, 1]) {
    for (let j = 0; j < 23; j++) {
      const t = j / 22,
        w = (1 - t) * r * 0.16 + 0.08;
      const x = sign * r * (0.14 + 0.46 * t),
        y = mid + (sign === 1 ? 0.06 + t * 0.71 : -0.08 - 0.33 * t) * r;
      for (let n = -1; n <= 1; n++) {
        const z = sin(3 * t) * 0.15 + n * w;
        mark(
          x + n * w,
          y,
          z,
          n === 0 ? '#' : j % 4 ? '|' : 'ᚲ',
          n === 0 ? 0.51 : 0.31,
          n === 0 ? dark : n === sign ? bone : ice,
          n === 0 ? 0.52 : n === sign ? 1.17 : 0.66,
          n * 0.44,
        );
        if (n !== 0) mark(x - n * w, y, z, 'H', 0.33, stone, 0.68, PI * 0.6);
      }
    }
  }
  for (let k = 0; k < 19; k++) {
    const d = 0.16 + 0.17 * rng(),
      a = k * 2.4;
    mark(d * cos(a), mid + d * sin(a), 0.28 * sin(3 * a), k % 4 === 0 ? '*' : '+', 0.25, bone, k % 3 ? 0.6 : 1.48, a);
  }
  haze(0, mid, 0.29, 2.32, top * 1.7, bone, 0.088, 0.91 * r);
  haze(0, mid, r * 0.84, r * 3.1, r * 2.2, ice, 0.076);
}

// 舟底を打ち上げた天井。横木の間から古い灯火がこぼれる。
export function keel(f: Frame, ahead: number, aperture: number): void {
  const { radius: length, mark, haze } = f;
  // 船底が入口の頭上に消えない高さで船を鎖に吊る。低い部屋では梁に直接つながる。
  const top = Math.min(f.top, Math.max(3.42, Math.min(1.62 + ahead * 0.54, aperture + 0.5))),
    h = Math.min(top - 2.35, 1.65);
  if (top < f.top - 0.28) {
    for (const end of [-1, 1]) {
      const x = length * 0.69 * end;
      for (const side of [-1, 1]) {
        const z = Math.min(1.65, length * 0.41) * side * 0.53;
        links(f, x, top - 0.18, z, x * 0.9, f.top, z * 1.5);
      }
    }
  }
  for (let j = -16; j <= 16; j++) {
    const t = j / 16,
      x = t * length,
      width = Math.min(1.65, length * 0.41) * (1 - t * t);
    const low = top - h * (0.95 - 0.8 * t * t);
    mark(x, low, 0, '#', 0.37, stone, 0.72);
    for (const side of [-1, 1]) {
      const z = side * width;
      mark(x, top - 0.19, z, '=', 0.33, bone, 0.91, side * 0.35 * t);
      if (!(j % 3)) {
        for (let k = 1; k <= 5; k++) {
          const q = k / 5;
          mark(
            x,
            low + (top - low - 0.2) * q * q,
            z * q,
            k === 4 ? 'ᚺ' : 'H',
            0.27,
            k === 4 ? amber : stone,
            k === 4 ? 1.32 : 0.59,
            side * PI * q,
          );
        }
      }
    }
    if (!(j % 6)) {
      mark(x, low - 0.13, 0, '*', 0.26, bone, 1.68);
      if (Math.abs(j) < 7) haze(x, low, 0, 1.75, 2.95, amber, 0.079);
    }
  }
}

function links({ mark }: Frame, x: number, y: number, z: number, tx: number, ty: number, tz: number) {
  const n = Math.max(1, Math.ceil(Math.hypot(tx - x, ty - y, tz - z) / 0.4));
  for (let j = 0; j < n; j++) {
    const t = j / n,
      u = x + (tx - x) * t,
      v = z + (tz - z) * t,
      h = y + (ty - y) * t;
    const s = j % 2 ? 1 : -1;
    mark(u, h, v, 'O', 0.49, stone, 0.69, s * 0.49);
    mark(u, h, v, 'O', 0.49, stone, 0.5, s * 0.49 + PI / 2);
    mark(u + 0.12 * s, h - 0.16, v, '=', 0.21, amber, 0.85);
  }
}

// 高炉の下に残る錨。先端に近い枝ほど空が広く空く。
export function anchor(f: Frame) {
  const { radius, top, mark, haze } = f,
    r = Math.min(radius * 0.86, (top - 2.4) * 0.66);
  if (r < 0.66) return;
  const y = 2.64;
  for (let sign of [-1, 1]) {
    const w = r * sign;
    links(f, w * 0.12, y + 1.2 * r, 0, w * 0.68, top, sign * 0.43 * r);
    const n = Math.ceil(7 * r);
    for (let i = 0; i <= n; i++) {
      const a = (PI * 0.5 * i) / n,
        x = w * sin(a),
        h = y + 0.79 * r * (1 - cos(a));
      for (let k = 0; k < 3; k++) {
        const u = x * (1 - k * 0.07),
          b = h + k * 0.18;
        mark(u, b, 0.16 * k, i % 4 || k ? '#' : 'ᛜ', 0.47, k === 0 ? ember : stone, k === 0 ? 1.46 : 0.62, sign * 0.17);
        mark(
          0.21 * sign,
          y + (1.26 * r * i) / n,
          0.15 * k,
          k === 0 ? 'I' : 'H',
          0.38,
          k === 0 ? amber : dark,
          k === 0 ? 0.93 : 0.88,
          0.52 * k,
        );
      }
      if (i > n * 0.7) {
        const t = (i / n - 0.7) / 0.3;
        mark(x * (1 - t * 0.25), y + r * (0.61 + t * 0.31), 0, '#', 0.53, amber, 0.87);
      }
    }
    for (let k = 0; k < 16; k++) mark((w * k) / 30, y + 1.02 * r, 0, k % 5 ? '=' : 'ᚱ', 0.34, k % 5 ? stone : bone, k % 5 ? 0.8 : 1.4);
  }
  haze(0, y + r * 0.22, 0.63, r * 3.8, r * 2, ember, 0.14);
  haze(0, y + 0.19, 0, 2.2, top * 1.44, amber, 0.051);
}

// 炉の間の高い樋。途中で断ち切られて流れの止まった断面だけが熱い。
export function flume(f: Frame) {
  const { radius: r, top, mark, haze } = f,
    base = Math.min(2.7 + 0.58 * r, top - 1.35);
  for (let sign of [-1, 1]) {
    const lip = sign < 0 ? 0.22 : 0.42;
    const inner = lip * r,
      outer = 0.93 * r;
    const len = outer - inner;
    for (let i = 0; i <= 24; i++) {
      const t = i / 24,
        x = sign * (inner + t * len),
        y = base + (t - 0.5) * 0.22 * sign,
        z = sign * 0.33;
      for (const edge of [-1, 1]) {
        const v = z + edge * 0.52;
        mark(x, y + 0.19, v, '=', 0.44, amber, 1.31);
        mark(x, y + 0.45, v, '~', 0.46, ember, 0.81);
        mark(x, y - 0.12, v, '#', 0.51, stone, 0.59);
        const h = 2.62 + (base - 2.62) * Math.sqrt(Math.min(1, 1.38 - t * t * 1.38)) * 0.87;
        if (i > 10) mark(x, h, v, i % 3 ? 'H' : 'ᚲ', 0.46, i % 3 ? stone : ember, i % 3 ? 0.67 : 1.35);
        if ((i === 4 || i === 20) && edge === (i === 4 ? sign : -sign)) links(f, x, y + 0.54, v, x + 0.42 * sign, top, v * 1.4);
      }
      const n = 18 - i;
      if (n > 0) {
        mark(
          sign * (inner + 0.36 * sin(i * 2.2)),
          y - i * 0.068,
          z + cos(i * 3.1) * 0.32,
          i % 4 ? ':' : '*',
          0.18,
          amber,
          1.11,
          sign * 0.29,
        );
      }
    }
    haze(sign * inner, base, 0.22, 2.56, 5.8, ember, 0.109);
  }
  haze(0, base, 1.12, r * 3.4, top, amber, 0.074);
}

export function foundryBell(f: Frame) {
  const { radius, top, mark, haze } = f;
  const r = Math.min(radius * 0.73, (top - 2.64) * 0.56);
  if (r < 0.78) {
    // 低い天井には、音の違う小さな鐘を梁に沿って三つ掛ける。
    for (let j = -1; j <= 1; j++) {
      const x = j * Math.min(radius * 0.66, 1.48);
      const bottom = 2.37 + Math.abs(j) * 0.17;
      const lip = 0.42 - 0.08 * Math.abs(j);
      for (let k = 0; k < 16; k++) {
        const a = (tau * k) / 16;
        for (let i = 0; i <= 3; i++) {
          const d = lip * (1 - Math.sqrt(i / 3) * 0.61);
          mark(
            x + d * cos(a),
            bottom + (i * (top - bottom)) / 3,
            d * sin(a),
            i ? 'I' : '=',
            0.24,
            i ? ember : amber,
            i ? 0.69 : 1.23,
            PI / 2 - a,
          );
        }
      }
      mark(x, bottom - 0.07, 0, 'ᛜ', 0.28, bone, 1.44);
      haze(x, bottom, 0, 1.9, 2.5, ember, 0.074);
    }
    return;
  }
  const y = 2.46 + 0.28 * r,
    h = r * 1.1;
  for (let j = 0; j < 15; j++) {
    const a = (tau * j) / 15,
      dx = cos(a),
      dz = sin(a);
    if (j % 3 === 0) links(f, r * dx * 0.42, y + h, r * dz * 0.42, r * dx * 0.92, top, r * dz * 0.92);
    for (let i = 0; i < 14; i++) {
      const t = i / 13,
        d = r * (1 - 0.25 * t - 0.32 * Math.sqrt(t));
      mark(d * dx, y + t * h, d * dz, i % 4 ? '|' : 'ᛏ', 0.36, j % 2 ? stone : ember, j % 2 ? 0.56 : 0.93, PI / 2 - a);
      if (i % 6 === 0) {
        for (let k = 0; k < 4; k++) {
          const b = a + (tau * k) / 60;
          mark(d * cos(b), y + h * t, d * sin(b), i ? '=' : 'H', 0.39, i ? stone : amber, i ? 0.53 : 1.26, PI / 2 - b);
        }
      }
    }
  }
  for (let j = 0; j <= 12; j++) mark(0, y + (h * j) / 12, 0, 'I', 0.43, stone, 0.68);
  for (let j = 0; j < 48; j++) {
    const a = (tau * j) / 48;
    mark(0.26 * r * cos(a), y - 0.14 * r, 0.26 * r * sin(a), j % 4 ? '*' : 'ᛜ', 0.29, ember, 1.15, PI / 2 - a);
  }
  haze(0, y, r * 0.28, r * 3.35, r * 2.85, ember, 0.127);
  haze(0, y, -0.17 * r, r * 0.95, top * 1.45, amber, 0.084);
}
