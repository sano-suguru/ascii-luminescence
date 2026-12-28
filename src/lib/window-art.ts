import type { Color } from './color.ts';
import { amber, bone, ember, ice, leaf, silk, stone } from './landscape.ts';
interface Facade {
  width: number;
  depth: number;
  rng: () => number;
  mark: (u: number, h: number, d: number, ch: string, c: Color, size: number, glow: number, turn?: number) => void;
  haze: (u: number, h: number, d: number, width: number, height: number, color: Color, light: number) => void;
}
const { sin, cos, PI } = Math;
const blue: Color = [0.32, 0.5, 0.94];
const pale: Color = [0.47, 0.58, 0.9];

export function panorama(f: Facade, region: string) {
  const { width, depth, haze, rng } = f;
  const x = width * (rng() < 0.5 ? 0.36 : 0.62);
  const drowned = region === 'sunken' || region === 'oracle';
  const citadel = region === 'fortress';
  const tomb = region === 'crypt';
  const sunset = citadel || region === 'town' || region === 'bigroom';
  const lamp = sunset ? amber : drowned ? leaf : region === 'lab' ? ice : tomb ? silk : bone;
  const dusk: Color = sunset ? blue : drowned ? [0.08, 0.56, 0.85] : tomb ? [0.26, 0.32, 0.8] : [0.47, 0.32, 0.93];
  // 白い環の裏で霞が重なる。手前の鎖が背景から浮くよう、円の内側に暗部を残す。
  const ruin = region === 'ruins';
  const rows = Math.ceil(width / (depth * 0.56));
  for (let j = 0; j < rows; j++) {
    const u = ((j + 0.5) * width) / rows;
    haze(u, 2.1, depth * 0.5, 12, 13, dusk, ruin ? 0.049 : 0.097);
    haze(u, 0.75, depth * 0.44, 9, 8, ruin ? blue : lamp, ruin ? 0.026 : 0.063);
  }
  haze(x, 3.25, depth * 0.56, 7.6, 12, ruin ? pale : lamp, ruin ? 0.021 : 0.106);
  if (tomb || region === 'lab' || drowned) {
    pinnacles(f, lamp, region, x);
    if (drowned) dial(f, x, ice, region === 'oracle');
    else viaduct(f, tomb ? silk : ice, tomb);
    return;
  }
  if (region === 'maze' || region === 'bigroom') {
    arcades(f, region === 'bigroom');
    viaduct(f, lamp, false);
    return;
  }
  windows(f, lamp, region);
  if (region === 'ruins') dial(f, x, bone, false);
  else spires(f, x, lamp, citadel);
  if (citadel) viaduct(f, lamp, false);
  else bridge(f, lamp);
}

// 石の迷宮から見下ろす、鎖で吊った火床。大広間には奥へ折り返す二列の列柱と扇状の銀管。
function arcades({ width, depth, mark, haze, rng }: Facade, hall: boolean) {
  if (hall) {
    const n = Math.floor(width / 0.98);
    for (let j = -n; j <= n; j++) {
      const u = width / 2 + 0.46 * j,
        d = depth * (0.86 - 0.12 * Math.abs(j / n)),
        peak = 1 - Math.abs(j / n),
        y = 1.56 + peak * 3.72 + 0.44 * cos(PI * j * 0.5);
      for (let h = y; h > -1.24; h -= 0.44) mark(u, h, d, h === y ? 'ᛏ' : j % 3 ? '|' : 'I', j % 3 ? pale : bone, 0.52, 0.58 + 0.42 * peak);
      if (j % 2 === 0) mark(u, y + 0.42, d, 'o', amber, 0.4, 1.46);
    }
    haze(width / 2, 3.6, depth * 0.66, 5.3, 8.8, amber, 0.16);
  }
  const count = Math.max(2, Math.round(width / (hall ? 5.1 : 4.75))),
    stride = width / count;
  for (let j = 0; j < count; j++) {
    const u = (j + 0.5) * stride,
      d = depth * (0.54 + 0.11 * cos(PI * j));
    for (let h = -1; h < 7; h += 0.45) {
      for (const side of [-1, 1]) mark(u + side * 0.32, h, d, 'I', hall ? pale : stone, 0.5, 0.64);
      if (hall) mark(u, h, d - 0.12, '|', stone, 0.46, 0.71);
    }
    for (let a = 0; a <= 16; a++) {
      const phi = (PI * a) / 16;
      mark(u + (stride / 2) * (1 + cos(phi)), 2.64 + 1.55 * sin(phi), d + 0.1, '#', stone, 0.57, 0.65);
    }
    if (hall) continue;
    const c = u + (j ? -0.37 : 0.36) * stride,
      s = depth * (0.45 + 0.18 * rng()),
      bottom = 1.43 + rng() * 0.64;
    for (let h = bottom + 1.2; h < 7; h += 0.33) mark(c, h, s, h < bottom + 1.42 ? 'ᛜ' : 'o', pale, 0.38, 0.83);
    for (const dir of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        mark(c + dir * k * 0.16, bottom + k * 0.072, s, '=', pale, 0.34, 0.98);
        mark(c + dir * (4 - k) * 0.15, bottom + 0.34 + k * 0.21, s, 'o', stone, 0.31, 0.84);
      }
      for (let k = 0; k < 3; k++) mark(c + dir * 0.27, bottom + 0.36 + k * 0.19, s, k ? 'ᚲ' : '*', ember, 0.31, 1.36);
    }
    mark(c, bottom + 0.59, s - 0.22, 'ᛊ', amber, 0.58, 1.92);
    haze(c, bottom + 0.74, s, 2.34, 3.8, ember, 0.29);
  }
}

// 低い建物は奥へ寄せ、尖塔の足元と窓の列をずらす。
function windows({ width, depth, rng, mark }: Facade, lamp: Color, region: string) {
  const ruin = region === 'ruins';
  const spacing = region === 'town' ? 1.43 : 1.92;
  for (let u = 0.6; u < width; u += spacing) {
    const d = depth * (0.82 + 0.13 * rng()),
      roof = 0.92 + (ruin ? 2.27 : 3.21) * rng();
    for (let i = 0; i < 7; i++) {
      const h = roof - i * 0.64;
      for (let k = -1; k <= 1; k++) {
        if (rng() < (ruin ? 0.27 : 0.08)) continue;
        const lit = rng() < (i > 2 ? 0.77 : 0.49);
        mark(
          u + k * 0.39,
          h,
          d,
          lit ? (i % 2 ? 'H' : 'I') : ':',
          lit ? lamp : pale,
          0.31 + rng() * 0.066,
          lit ? (ruin ? 0.92 : i > 1 ? 1.47 : 1.07) : 0.48,
        );
      }
      if (i === 3 || i === 6) mark(u, h - 0.26, d, '=', pale, 0.77, 0.72);
    }
    if (!ruin && rng() < 0.47) mark(u, roof + 0.42, d, '+', bone, 0.33, 1.53);
  }
}

function spires({ width, depth, mark, haze }: Facade, span: number, lamp: Color, fort: boolean) {
  const count = width > 15 ? 3 : 2;
  for (let k = 0; k < count; k++) {
    const u = k === 0 ? span : width * (k === 1 ? (span < width / 2 ? 0.82 : 0.16) : span < width / 2 ? 0.11 : 0.91);
    const d = depth * (k === 0 ? 0.59 : 0.42);
    const top = k === 0 ? 4.42 : k === 1 ? 2.9 : 2.4;
    for (let i = 0; i < 11; i++) {
      const y = top - 0.49 * i;
      for (const dir of [-1, 1]) {
        mark(u + dir * 0.66, y, d, 'I', stone, 0.54, 0.63);
        if (!fort || i % 3) mark(u + dir * 0.21, y, d - 0.18, i % 4 ? '|' : 'H', i % 4 ? lamp : stone, 0.5, i % 4 ? 1.16 : 0.49);
      }
      if (i % 4 === 0) for (let j = -2; j <= 2; j++) mark(u + j * 0.42, y + 0.22, d - 0.28, '=', pale, 0.49, 0.71);
    }
    if (fort) {
      for (let n = -2; n <= 2; n++) mark(u + 0.49 * n, top + 0.6, d, n % 2 ? '=' : '#', pale, 0.6, 0.72);
      for (let n = 0; n < 4; n++) mark(u, top + 0.82 + n * 0.44, d, '|', ember, 0.56, 1.24);
      for (let j = 1; j <= 4; j++) for (let k = 0; k < 4 - j; k++) mark(u + 0.34 * j, top + 2.29 - 0.36 * k, d, '#', ember, 0.47, 1.27);
    } else {
      for (let j = 0; j <= 5; j++) {
        const r = 0.97 * (1 - j / 5),
          y = top + 0.45 + j * 0.29;
        for (const dir of [-1, 1]) mark(u + r * dir, y, d, dir < 0 ? '/' : '\\', pale, 0.49, 0.84);
      }
      mark(u, top + 2.18, d, 'ᛜ', bone, 0.52, 1.64);
    }
    haze(u, top - 0.66, d, 2.94, 6.45, fort ? ember : lamp, 0.117);
  }
}

// 墓所は整列した墓碑と十字架。水辺は扇状の晶洞、研究所は刻みの入った避雷針。
function pinnacles({ width, depth, rng, mark, haze }: Facade, lamp: Color, region: string, x: number) {
  const tomb = region === 'crypt',
    lab = region === 'lab';
  const step = tomb ? 1.86 : 1.41;
  for (let u = 0.72; u < width; u += step) {
    const d = depth * (0.66 + 0.22 * rng());
    const y0 = 0.23 + (tomb ? 2.9 : 4.37) * rng();
    const pivot = tomb || lab ? 0 : Math.sign(u - x) * (0.11 + rng() * 0.2);
    for (let j = 0; j < 10; j++) {
      const h = y0 - j * 0.47,
        side = u - pivot * j * 0.47;
      if (!tomb && !lab && Math.abs(side - x) < 2.9 && h > 0.63) continue;
      mark(side, h, d, lab ? (j % 3 ? '|' : '=') : j === 0 ? 'ᛏ' : 'I', j % 3 ? lamp : pale, 0.52, j % 3 ? 0.96 : 0.57);
      for (const dir of [-1, 1]) {
        if (!tomb && j === 0) continue;
        mark(side + dir * (tomb ? 0.46 : 0.26), h, d + 0.18, j === 1 && tomb ? '+' : lab ? ':' : dir < 0 ? '[' : ']', stone, 0.51, 0.61);
      }
    }
    if (tomb) {
      for (let j = -2; j <= 2; j++) mark(u + 0.31 * j, y0 + 0.22, d, '=', pale, 0.4, 0.6);
      for (let j = 0; j < 3; j++) mark(u, y0 + 0.6 + j * 0.4, d, '|', silk, 0.51, 0.92);
      mark(u - 0.36, y0 + 1.02, d, '=', silk, 0.49, 0.85);
      mark(u + 0.36, y0 + 1.02, d, '=', silk, 0.49, 0.85);
    }
    if (lab) {
      const n = 14;
      for (let k = 0; k < n; k++) mark(u + 0.74 * cos((2 * k * PI) / n), y0 + 0.48, d + 0.63 * sin((2 * k * PI) / n), 'o', ice, 0.23, 1.18);
      mark(u, y0 + 0.81, d, 'ᛊ', silk, 0.46, 1.71);
    }
    haze(u, y0 - 1.16, d, 2.65, 5, lamp, 0.2);
  }
}

function dial({ width, depth, mark, haze }: Facade, x: number, lamp: Color, star: boolean) {
  const r = Math.min(3.22, width * 0.29),
    h = 2.4;
  for (let j = 0; j < 72; j++) {
    const a = (PI * j) / 36;
    if (!star && cos(a - 0.75) > 0.94) continue;
    const u = x + r * cos(a),
      d = depth * 0.55 + r * 0.17 * sin(a),
      y = h + r * sin(a);
    mark(u, y, d, j % 5 ? 'o' : 'ᛜ', j % 5 ? pale : lamp, 0.41, j % 5 ? 0.8 : 1.41);
    if (j % 2 === 0) mark(x + r * 0.85 * cos(a), h + r * 0.85 * sin(a), d + 0.12, '#', stone, 0.42, 0.49);
    if (star && j % 9 === 0)
      for (let n = 1; n < 8; n++) mark(x + r * 0.092 * n * cos(a), h + r * 0.092 * n * sin(a), d - 0.4, '+', lamp, 0.32, 0.92);
  }
  mark(x, h, depth * 0.49, 'ᚾ', lamp, 0.73, 1.95);
  haze(x, h, depth * 0.46, r * 1.22, 6.2, lamp, star ? 0.105 : 0.039);
}

// 一番手前は石橋のアーチか、両端から下がる鎖の橋。
function viaduct({ width, depth, mark }: Facade, lamp: Color, tomb: boolean) {
  const n = Math.round(width / (tomb ? 3.6 : 5)),
    s = width / n,
    d = depth * 0.33;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < 18; i++) {
      const u = (j + (i + 0.5) / 18) * s,
        a = ((i + 0.5) * PI) / 18;
      mark(u, 1.86, d, '=', stone, 0.5, 0.64);
      if (i % 4 === 0) mark(u, 2.16, d, i === 0 ? '*' : '|', i === 0 ? lamp : pale, 0.37, i === 0 ? 1.56 : 0.68);
      mark((j + 0.5 + 0.5 * cos(a)) * s, -0.33 + 1.92 * sin(a), d + 0.15, 'H', pale, 0.48, 0.7);
    }
  }
}

function bridge({ width, depth, mark, rng }: Facade, lamp: Color) {
  const n = Math.ceil(width / 0.34),
    dir = rng() < 0.5 ? -1 : 1;
  for (let j = 0; j < n; j++) {
    const f = (j + 0.5) / n,
      u = width * f;
    const y = 1.49 + 1.37 * dir * (f - 0.5) + 0.51 * cos(2 * PI * f),
      d = depth * (0.42 - 0.19 * f);
    const cord = y + 0.39 + 1.56 * (1 - sin(f * PI));
    mark(u, y, d, '=', pale, 0.48, 0.85);
    mark(u, y - 0.21, d + 0.25, 'H', stone, 0.5, 0.52);
    mark(u, cord, d - 0.3, j % 5 ? 'o' : '*', j % 5 ? stone : lamp, 0.34, j % 5 ? 0.74 : 1.49);
    if (j % 5 === 0) for (let h = y + 0.26; h < cord - 0.06; h += 0.32) mark(u, h, d - 0.3, '|', stone, 0.35, 0.74);
  }
}
