import { mulberry32 } from './rng.ts';
import { nth } from './array.ts';

const tau = 2 * Math.PI;
const { sin, cos, floor, abs, round } = Math;

/** 地下の城門を両岸から見る扉絵。輪郭の切れ目と窓を文字で組み、最後に川面へ映す。 */
export function paintCity(canvas: HTMLCanvasElement, w: number, h: number, dawn = false): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const width = (canvas.width = w),
    height = (canvas.height = h);
  const rand = mulberry32(8649);
  const scale = height / 900,
    W = width / scale;
  g.scale(scale, scale);
  const sky = g.createLinearGradient(0, 0, 0, 900);
  for (const [d, c] of [
    [0, dawn ? '#101329' : '#070611'],
    [0.22, dawn ? '#384875' : '#100d25'],
    [0.51, dawn ? '#d58a87' : '#2d2150'],
    [0.72, dawn ? '#ffce8b' : '#594975'],
    [0.85, dawn ? '#795267' : '#11213c'],
    [1, '#030411'],
  ] as const)
    sky.addColorStop(d, c);
  g.fillStyle = sky;
  g.fillRect(0, 0, W, 900);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const white = '#fff5c7',
    torch = '#ffb563',
    peach = '#ff8266',
    bone = '#b9a6ec',
    dim = '#66599a',
    slate = '#211d3e',
    dark = '#0d0d21',
    ink = '#060612',
    skyBlue = dawn ? '#ffda85' : '#79e2fa';
  const haze = (x: number, y: number, r: number, c: string, a: number) => {
    const v = g.createRadialGradient(x, y, 0, x, y, r);
    v.addColorStop(0, c);
    v.addColorStop(0.24, c + '83');
    v.addColorStop(0.55, c + '29');
    v.addColorStop(1, c + '00');
    g.globalAlpha = a;
    g.fillStyle = v;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const rect = (x: number, y: number, w: number, h: number, c: string, a = 1) => {
    g.globalAlpha = a;
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  let size = 0;
  const pen = (x: number, y: number, glyph: string, s: number, c: string, a = 1) => {
    if (s !== size) {
      g.font = '700 ' + s + 'px "JetBrains Mono",monospace';
      size = s;
    }
    g.fillStyle = c;
    g.globalAlpha = a;
    g.fillText(glyph, x, y);
  };
  const sea = 717;
  const left = W * 0.144,
    right = W * 0.807;
  haze(left + 48, 520, 446, '#fd845a', 1);
  haze(right, 575, 450, dawn ? '#ffbc6d' : '#4385d8', 0.96);
  haze(right, 550, 280, dawn ? '#ffeab0' : '#72ddff', 0.82);
  for (let i = 0; i < 650; i++) {
    const x = rand() * W,
      y = 122 + rand() * 446;
    pen(x, y, i % 23 ? '.' : '+', i % 23 ? 10 : 14, i % 5 ? bone : white, rand() * 0.69 + 0.12);
  }
  if (dawn) {
    // 低い日の出。遠い屋根の隙間に明るい縦の道を残す。
    const cx = W * 0.5;
    haze(cx, 450, Math.min(W * 0.48, 535), '#ffb462', 0.86);
    haze(cx, 417, 191, '#ffebc2', 1);
    for (let y = -6; y <= 6; y++)
      for (let x = -10; x <= 10; x++) {
        const r = Math.hypot(x * 7, y * 11);
        if (r > 68) continue;
        pen(cx + x * 7, 416 + y * 11, r > 60 ? '*' : (x + 2 * y) % 3 ? '#' : '+', 13, white, 0.93);
      }
    for (let n = 0; n < 11; n++) {
      const x = cx + (n - 5) * Math.min(W * 0.023, 48);
      const y = 261 + sin(n * 1.83) * 31 + Math.abs(n - 6) * 9;
      pen(x, y, n % 2 ? 'v' : '~', 14 + cos(n * 1.6) * 3, slate, 0.88);
    }
  }
  // ふたつ欠けた環。残った歯から星が落ちる。
  const radius = Math.min(W * 0.097, 158);
  for (let i = 0; i < 148; i++) {
    const t = (i * tau) / 148;
    const x = right + radius * cos(t),
      y = 443 + radius * sin(t);
    if (!dawn && ((i > 81 && i < 95) || (i > 135 && i < 144))) continue;
    if (i % 3 === 0) haze(x, y, 48, dawn ? '#fff3c6' : '#a7e5ff', 0.3);
    pen(x, y, i % 4 ? 'o' : '*', i % 4 ? 14 : 20, i % 4 ? skyBlue : white, 0.93);
    pen(x - 16 * cos(t), y - 16 * sin(t), i % 6 ? '.' : '+', 13, '#d1efff', 0.91);
    if (i % 6 === 0) pen(x + 14 * cos(t), y + 14 * sin(t), '.', 12, bone);
    if (i === 81 || i === 95 || i === 135 || i === 144) {
      haze(x, y, 26, white, 0.85);
      for (let j = 0; j < 11; j++) pen(x + sin(j) * 3, y + 10 + j * 9, j === 10 ? '*' : '|', 10, skyBlue, 1 - j / 14);
    }
  }
  // 行きに欠けていた環。帰りには三つの火を囲む。
  if (dawn) {
    haze(right, 443, radius * 1.8, '#ffe49b', 0.84);
    for (let k = 0; k < 3; k++) {
      const a = (tau * k) / 3 - Math.PI / 2,
        x = right + cos(a) * radius * 0.37,
        y = 443 + sin(a) * radius * 0.37;
      haze(x, y, radius * 0.6, '#ffe0a4', 0.85);
      pen(x, y, ['+', '*', '@'][k] ?? '*', 32, white);
    }
    for (let k = 0; k < 56; k++) {
      const a = (tau * k) / 56,
        x = right + radius * 1.18 * cos(a),
        y = 443 + radius * 1.18 * sin(a);
      pen(x, y, k % 7 ? '.' : '*', k % 7 ? 12 : 19, white, 0.91);
    }
  }
  const lamp = (x: number, y: number, s: number, c: string) => {
    haze(x, y, s * 2.2, c, 0.53);
    pen(x, y, s > 10 ? 'I' : '|', s, c, 0.99);
    pen(x, y, '.', s, white, 0.91);
  };
  // 遠街の尖塔から順に。建物の稜線は光源を向く側だけを残す。
  const spire = (x: number, y: number, r: number, base: number, deep: number, windows: boolean) => {
    const coat = nth(['#483863', '#332550', slate, dark, ink], deep);
    const side = x < W / 2 ? 1 : -1;
    const hue = side > 0 ? torch : skyBlue;
    const step = deep < 2 ? 6 : deep === 2 ? 8 : 12;
    const eave = y + r * 1.67;
    rect(x - r, eave, r * 2, base - eave, coat);
    for (let j = 0; j <= r; j += 2) {
      const half = (j / r) ** 1.55 * r;
      rect(x - half, y + j * 1.67, 2 * half, 3.9, coat);
      if (j % 6 === 0) pen(x + half * side, y + j * 1.67, side > 0 ? '\\' : '/', 11, hue, 0.49);
    }
    for (let i = 0; i <= 3; i++) pen(x, y - i * 6, i === 3 ? '+' : '|', 10, i === 3 ? white : bone, 0.8);
    if (r > 26) haze(x, y - 18, 22, hue, 0.6);
    for (let k = 0; k < 3; k++) rect(x - r - 3 + k, eave + k * 3, 2 * r + 6 - 2 * k, 2, k === 0 ? dim : coat);
    for (let h = eave + 8; h < base; h += step * 1.56) {
      if (windows)
        for (let dx = -r + step * 0.6; dx < r; dx += step) {
          const p = rand(),
            a = rand();
          if (p < 0.32) lamp(x + dx, h, step * (0.7 + a * 0.4), p < 0.05 ? white : rand() < 0.36 ? peach : hue);
          else if (p < 0.64) pen(x + dx, h, p < 0.5 ? ':' : '=', step, dim, 0.2 + 0.4 * a);
        }
      pen(x + r * side, h, '|', step * 1.2, hue, 0.2 + rand() * 0.37);
    }
  };
  for (let i = 0; i < 62; i++) {
    const x = rand() * W;
    spire(x, 411 + rand() * 182, 9 + rand() * 16, sea, i % 2, true);
  }
  for (let i = 0; i < 16; i++) spire((W * (i + 0.38 * rand())) / 15, 470 + rand() * 92, 24 + rand() * 19, sea, 2, true);
  if (dawn) haze(W / 2, 503, 234, '#ffdc9e', 0.88);
  haze(left + 69, 464, 297, '#ffbc71', 0.97);
  haze(right - 42, 520, 277, dawn ? '#ffc483' : '#5cb7eb', 0.75);
  // 主塔と両脇の小塔。明かりをたどると、上にある屋根が隔たって見える。
  for (const s of [-1, 1]) spire(left + s * 53, 344 + (s > 0 ? 36 : -22), 24, sea, 3, true);
  spire(left, 298, 47, sea, 3, true);
  for (const dx of [-1, 0, 1]) {
    const x = left + dx * 23;
    for (let j = 0; j < 6; j++) lamp(x, 392 + j * 13 + abs(dx) * 8, 14, torch);
    pen(x, 379 + abs(dx) * 8, '^', 17, white);
    for (let j = 0; j < 7; j++) pen(x, 479 + j * 8, j % 4 ? '|' : '=', 12, bone, 0.58);
  }
  spire(right + 84, 379, 48, sea, 3, true);
  spire(right + 12, 502, 32, sea, 3, true);
  spire(right + 143, 313, 31, sea, 3, true);
  // 弧をいくつも連ねた石橋と、その手前を渡る細い綱。
  const viaduct = (x: number, y: number, r: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const mid = x + (i * 2 + 1) * r;
      for (let j = -r; j < r; j += 4) {
        const arc = y + r * (1 - Math.sqrt(Math.max(0, 1 - (j / r) ** 2)));
        rect(mid + j, y - 26, 4.2, arc - y + 27, dark);
        if (abs(j) >= r - 11) rect(mid + j, arc, 4.3, sea - arc, dark);
        pen(mid + j, arc, '.', 14, bone, 0.81);
      }
      rect(mid + r - 6, y - 26, 15, sea - y + 26, dark);
      for (let k = 0; k < 9; k++) {
        pen(mid + r + 5, y + k * 19, '#', 14, dim, 0.62);
        pen(mid + r - 6, y + k * 19, '|', 14, bone, 0.36);
      }
      for (let k = -r; k <= r; k += 9) pen(mid + k, y - 23, '=', 12, dim, 0.96);
      lamp(mid + r, y - 34, 12, torch);
    }
  };
  viaduct(0, 591, 56, Math.ceil(W / 112));
  // 風の中の渡り手。
  const bridge = (a: number, b: number, y: number, lift: number) => {
    const n = Math.max(1, Math.ceil((b - a) / 8));
    for (const end of [a, b]) {
      const z = end === a ? y : y - lift;
      rect(end - 12, z, 24, sea - z, dark);
      for (let k = -1; k <= 1; k += 2) {
        rect(end + k * 8 - 2, z - 82, 5, 84, ink);
        for (let j = 0; j < 18; j++) pen(end + k * 9, z - 74 + j * 13, j % 2 ? ':' : '|', 14, bone, 0.85);
      }
      for (let j = -1; j <= 1; j++) pen(end + j * 8, z - 82, '=', 15, bone);
      lamp(end, z - 98, 17, torch);
    }
    for (let k = 0; k < n; k++) {
      const t = k / n,
        drop = 4 * t * (1 - t),
        x = a + t * (b - a),
        h = y + drop * 56 - lift * t;
      rect(x - 5, h - 5, 10, 12, ink);
      pen(x, h, '=', 14, dim);
      pen(x, h - 5, '-', 15, bone);
      const top = h - 29 - 47 * (1 - drop);
      pen(x, top, '~', 16, ink);
      pen(x, top - 3, '-', 12, bone);
      if (k % 3 === 0) for (let v = top + 5; v < h; v += 10) pen(x, v, '|', 11, dark);
      if (k === floor(n * (dawn ? 0.86 : 0.4))) {
        haze(x, h - 18, 42, '#ffad42', 0.91);
        pen(x, h - 21, '@', 21, white);
        pen(x, h - 11, '/', 14, torch);
        pen(x + 9, h - 15, '*', 16, white);
      }
    }
  };
  if (W > 870) bridge(right - 131, W - 66, 442, -101);
  // 水底へいくほど、橋脚と同じ文字の像をゆるく崩していく。
  for (let j = 0; j < 900 - sea; j += 4) {
    g.globalAlpha = 0.47 * (1 - j / (900 - sea));
    const d = sin(j * 0.17) * (1 + 0.073 * j) + cos(j * 2.5) * 4;
    g.drawImage(canvas, 0, (sea - j - 5) * scale, w, 5 * scale, d, sea + j, W, 4);
  }
  for (let i = 0; i < 420; i++) {
    const x = rand() * W,
      y = sea + 2 + rand() * (900 - sea),
      t = (y - sea) / (900 - sea);
    const d = Math.min(abs(x - left), abs(x - right));
    if (d > 90 * (1 + t) && rand() < 0.8) continue;
    pen(x, y, i % 2 ? '~' : '-', 8 + round(t * 8), x < W / 2 ? torch : skyBlue, rand() * 0.6 * (1 - 0.65 * t));
  }
  // 前の岩棚を欠き、暗い裾から小さな灯を立ち上げる。
  for (const sign of [-1, 1]) {
    const bank = sign > 0 ? 0 : W;
    for (let i = 0; i < 43; i++) {
      const x = bank + sign * W * i * 0.0088;
      const y = 495 + 430 * (i / 42) ** 0.72 + rand() * 21 + 24 * sin(i * 0.39);
      rect(x - (sign < 0 ? W * 0.01 : 0), y, W * 0.01, 916 - y, ink);
      for (let j = 0; j < 5; j++)
        pen(x, y + 20 * j, j === 0 ? '#' : j % 2 ? '%' : '=', 15, sign > 0 ? dim : '#277792', rand() * 0.61 + 0.14);
      if (i % 3 !== 0 && i < 38) {
        const l = rand() * 44;
        for (let j = 0; j < l; j += 9) pen(x + 1.6 * sin(j * 0.1), y - j, '|', 13, dim, 0.72);
        const c = sign > 0 ? torch : skyBlue;
        haze(x, y - l, 30, c, 0.68);
        pen(x, y - l, i % 2 ? '*' : '+', 16, c, 0.97);
      }
    }
  }
  g.globalAlpha = 1;
  if (!dawn) {
    const shade = g.createRadialGradient(W / 2, 530, 12, W / 2, 530, Math.min(372, W * 0.36));
    shade.addColorStop(0, '#050411');
    shade.addColorStop(0.6, '#060413e8');
    shade.addColorStop(1, '#06041300');
    g.globalAlpha = 1;
    g.fillStyle = shade;
    g.fillRect(0, 0, W, 900);
  }
  const dusk = g.createLinearGradient(0, 0, 0, 900);
  dusk.addColorStop(0, '#050410bd');
  dusk.addColorStop(0.27, dawn ? '#0504101a' : '#05041055');
  dusk.addColorStop(0.73, '#05041000');
  dusk.addColorStop(1, '#040412ef');
  g.fillStyle = dusk;
  g.fillRect(0, 0, W, 900);
}

function bufferSize(): readonly [number, number] {
  const pr = Math.min(2, devicePixelRatio, 1920 / innerWidth, 1200 / innerHeight);
  return [Math.max(1, round(innerWidth * pr)), Math.max(1, round(innerHeight * pr))];
}

// 表示中の広さだけ確保して、一つの旅が終わったら解放する。
export let showReturn: (a: number) => void = () => {};
function prepareReturn(): void {
  const sheet = document.getElementById('returnCity');
  if (!(sheet instanceof HTMLCanvasElement)) return;
  let prev = 0;
  const paint = () => {
    const [w, h] = bufferSize();
    if (sheet.width !== w || sheet.height !== h) paintCity(sheet, w, h, true);
  };
  showReturn = (a) => {
    if (a === prev) return;
    if (prev === 0) paint();
    prev = a;
    sheet.style.opacity = String(a);
    if (a === 0) sheet.width = sheet.height = 1;
  };
  window.addEventListener('resize', () => {
    if (prev > 0) paint();
  });
}

let covered = false;
let warmed = false;

// 隠れる最初の1枚だけは描き、最初の移動でシェーダーの用意を待たせない。
export function behindTitle(): boolean {
  if (!covered) return false;
  if (warmed) return true;
  warmed = true;
  return false;
}

export function titleCity(): void {
  const canvas = document.getElementById('titleCity');
  const intro = document.getElementById('intro');
  if (!(canvas instanceof HTMLCanvasElement) || !intro) return;
  prepareReturn();
  let loaded = false;
  const gone = () => intro.classList.contains('gone');
  const release = () => {
    if (gone()) canvas.width = canvas.height = 1;
  };
  const paint = () => {
    covered = false;
    if (!loaded) return;
    if (gone()) {
      // 薄く消えてから描画面を返す。動きを抑えた時など、切り替えの無い場合もある。
      if (!intro.getAnimations().length) release();
      return;
    }
    const [w, h] = bufferSize();
    if (canvas.width !== w || canvas.height !== h) paintCity(canvas, w, h);
    covered = canvas.width > 1;
  };
  // Canvas は代替フォントで先に描くと、書体の到着後もそのまま残る。
  const start = () => {
    loaded = true;
    paint();
  };
  void document.fonts.load('700 14px "JetBrains Mono"', '#').then(start, start);
  intro.addEventListener('transitionend', (e) => {
    if (e.target === intro && e.propertyName === 'opacity') release();
  });
  new MutationObserver(paint).observe(intro, { attributeFilter: ['class'] });
  let pending = false;
  window.addEventListener('resize', () => {
    if (pending || gone()) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      paint();
    });
  });
}
