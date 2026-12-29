// 画面の外からの攻撃も、音を切ったままで気づけるようにする。
import { drawDuel, lordInView } from './duel.ts';
import { bearing, trades } from './workshops.ts';
import { nextHit, danger } from './tells.ts';
import { textScale } from './textsize.ts';
import { must } from './array.ts';
import { aimOrigin, losClear, viewDir } from './aim.ts';
import { clamp } from './rng.ts';
import { currentLevel, adventure, graphics, currentLocation, player, ui } from './state.ts';
import { isPaused } from './status.ts';
import { CELL, MAP_WIDTH, cellCenter } from './world.ts';

/** 矢印を描くキャンバス（描き手があれば、ある） */
const arrowCanvas = () => must(ui.arrowCanvas, '矢印のキャンバス ui.arrowCanvas');

/** 矢印の行き先：場所・プレイヤーからの距離・先の印の文字と色 */
export interface ArrowTarget {
  x: number;
  z: number;
  d: number;
  ch: string;
  col: number[];
}

/** 矢印を出す行き先の一覧（探索中だけ。階段・支道の階段・門・祭壇・泉・墓・宝物庫・番人のいる褒美） */
export function arrowTargets(): ArrowTarget[] {
  const out: ArrowTarget[] = [];
  if (!currentLocation.level || !ui.started || adventure.dead) return out;
  const pc = ((player.z / CELL) | 0) * MAP_WIDTH + ((player.x / CELL) | 0),
    atHub = currentLevel().hub && currentLevel().roomOf[pc] === must(currentLevel().hub, '分かれ道').ri,
    far = atHub ? 1.5 : 1;
  // standing at the crossroads, presences around are felt from farther off
  const P = (cell: number | null | undefined, ch: string, col: number[], range: number, seenOnly: boolean, vague?: boolean): void => {
    if (cell == null || cell < 0) return;
    if (seenOnly && !currentLocation.explored[cell]) return;
    const [x, z] = cellCenter(cell),
      d = Math.hypot(x - player.x, z - player.z);
    if (range && d > range * far) return;
    // a thing not yet seen is only a presence: a '?' in the colour of its light
    if (vague && !currentLocation.explored[cell]) ch = '?';
    out.push({ x, z, d, ch, col });
  };
  if (!currentLevel().finalVault && currentLevel().stairs >= 0) P(currentLevel().stairs, '>', [1.0, 0.85, 0.45], 0, false);
  if (currentLevel().bstairs) P(must(currentLevel().bstairs, '支道の階段').cell, '>', [0.75, 0.6, 1.0], 0, true);
  if (currentLevel().portal) P(must(currentLevel().portal, '異界の門').cell, '0', [1.0, 0.55, 0.9], 0, true);
  const seenAltar = new Set();
  for (const it of currentLevel().items || []) {
    if (it.taken) continue;
    if (it.altar && !seenAltar.has(it.grp)) {
      seenAltar.add(it.grp);
      if (it.forge) P(it.i, 'T', [0.7, 0.85, 1.0], 20, false);
      else P(it.i, '_', [1.0, 0.8, 0.45], 20, false);
    } else if (it.kind === 'spring') P(it.i, '~', [0.5, 0.88, 1.0], 20, false, true);
    else if (it.kind === 'grave') P(it.i, '+', [0.78, 0.78, 0.9], 20, false, true);
    else if (it.vault) P(currentLevel().gate ? must(currentLevel().gate, '宝物庫の門').cell : it.i, '#', [1.0, 0.82, 0.3], 20, false, true);
    else if (it.elitePrize) P(it.i, '*', [1.0, 0.42, 0.32], 20, false, true);
  }
  const known = adventure.runState.trades;
  if ((known || currentLevel().stratum?.k === 'town') && !currentLevel().finalVault) {
    const target = bearing(
      currentLevel(),
      adventure.runSeed,
      known ?? [],
      adventure.runState.rubbings ?? [],
      currentLocation.explored,
      player.x,
      player.z,
    );
    if (target) {
      const t = trades[target.kind];
      P(target.cell, t.rune, [...t.color], 0, false);
    }
  }
  return out;
}

/** 行き先が見通せる所にあるか（22 より近く、見ている向きから 0.5 ラジアンの内で、間に壁が無い） */
export function inPlainSight(t: ArrowTarget): boolean {
  if (t.d > 22) return false;
  const [ox, oy, oz] = aimOrigin(),
    [vx, vy, vz] = viewDir(),
    dx = t.x - ox,
    dz = t.z - oz,
    dy = 0.9 - oy,
    L = Math.hypot(dx, dy, dz) || 1;
  if ((dx * vx + dy * vy + dz * vz) / L < Math.cos(0.5)) return false;
  return losClear(ox, oy, oz, t.x, 0.9, t.z);
}

/** 画面の外（左右でも上下でも）にいて、こちらへの攻撃を溜めている敵：向いている方から見た向き th（右が正、真後ろは半回転）と、次の一撃までの秒 left */
export function threats(): { th: number; left: number }[] {
  const out: { th: number; left: number }[] = [],
    { position: eye, fov, aspect } = graphics.camera,
    tanV = Math.tan((fov * Math.PI) / 360) * 0.92,
    tanH = tanV * aspect,
    cp = Math.cos(player.pitch),
    sp = Math.sin(player.pitch);
  for (const m of currentLocation.monsters) {
    const left = nextHit(m),
      dx = m.x - player.x,
      dz = m.z - player.z;
    if (m.drawHide || m.dead || m.hidden || m.down !== undefined || !m.visible || !(left > 0) || Math.hypot(dx, dz) > 12) continue;
    const right = dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw),
      ahead = -dx * Math.sin(player.yaw) - dz * Math.cos(player.yaw);
    // 体の真ん中か、頭の上の印が写っていれば、画面の中
    const seen = [0.55, 1.15].some((k) => {
      const up = (m.y ?? 0) + m.ty.scale * k - eye.y,
        z = ahead * cp + up * sp;
      return z > 0 && Math.abs(right) < z * tanH && Math.abs(up * cp - ahead * sp) < z * tanV;
    });
    if (!seen) out.push({ th: Math.atan2(right, ahead), left });
  }
  return out;
}
/** 画面の外の敵の合図を描く：照準を囲む横長の輪の、敵のいる側（真後ろは下）に ! を置く。放つ時が近いほど、濃く大きく */
function drawThreats(c: CanvasRenderingContext2D, W: number, H: number, ts: { th: number; left: number }[]): void {
  const rx = Math.min(H * 0.42, W * 0.4); // 縦長の窓でも、横の印が外に出ない
  c.save();
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const t of ts) {
    const near = clamp(1 - t.left / 1.2, 0, 1),
      size = H * (0.05 + 0.03 * near) * textScale();
    // 両脇の小さい印は、輪に沿って並べて、向きの広がりを見せる
    for (const [da, ch, k] of [
      [-0.2, '-', 0.7],
      [0, '!', 1],
      [0.2, '-', 0.7],
    ] as const) {
      const a = t.th + da;
      c.setTransform(1, 0, 0, 1, W / 2 + Math.sin(a) * rx, H / 2 - Math.cos(a) * H * 0.27);
      if (ch === '-') c.rotate(Math.atan2(Math.sin(a) * H * 0.27, Math.cos(a) * rx));
      c.font = `bold ${size * k}px "M PLUS 1 Code","BIZ UDGothic",monospace`;
      c.lineWidth = Math.max(2, size * 0.2);
      c.strokeStyle = 'rgba(4,3,10,0.85)';
      c.strokeText(ch, 0, 0);
      c.shadowColor = 'rgba(255,90,60,0.9)';
      c.shadowBlur = size * 0.5;
      c.fillStyle = `rgba(255,${Math.round(150 - 60 * near)},${Math.round(110 - 50 * near)},${(0.6 + 0.4 * near).toFixed(2)})`;
      c.fillText(ch, 0, 0);
      c.shadowBlur = 0;
    }
  }
  c.restore();
}

// 画面の大きさ（CSS の画素）と、それを読んだ時の描く画面の大きさ graphics.sizedAs。
// 毎フレーム読むと、そのたびにブラウザが画面の並べ方を計算し直すので、大きさが変わった時（applySize の後）だけ読む
let cssW = 0,
  cssH = 0,
  readAs = '';
/** 方向の矢印を描く（毎フレーム。前のフレームに描いた物は消してから。止まっている間・図鑑・死んだ後は描かない） */
export function drawArrows(): void {
  if (!ui.arrowCtx) return;
  if (!cssW || readAs !== graphics.sizedAs) {
    cssW = arrowCanvas().clientWidth;
    cssH = arrowCanvas().clientHeight;
    readAs = graphics.sizedAs;
  }
  const W = Math.round(cssW * devicePixelRatio),
    H = Math.round(cssH * devicePixelRatio),
    c = ui.arrowCtx;
  if (arrowCanvas().width !== W || arrowCanvas().height !== H) {
    arrowCanvas().width = W;
    arrowCanvas().height = H;
  }
  const wasDrawn = ui.arrowsDrawn;
  if (wasDrawn) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, W, H);
    ui.arrowsDrawn = false;
  }
  paintArrows(c, W, H);
  // 空になったフレームの合成が遅れても、直前の階の方位が王の技名に重ならないようにする。
  // 表示を戻す時に寸法を測り直さずに済むよう、レイアウトには残す。
  if (wasDrawn !== ui.arrowsDrawn) arrowCanvas().style.visibility = ui.arrowsDrawn ? '' : 'hidden';
}

function paintArrows(c: CanvasRenderingContext2D, W: number, H: number): void {
  if (!ui.started || adventure.dead || isPaused() || ui.gallery) return drawDuel();
  const foes = threats();
  if (foes.length) {
    ui.arrowsDrawn = true;
    drawThreats(c, W, H, foes);
  }
  const due = danger();
  if (due < Infinity) {
    // 中央の十字は空けておく。二つの山形は、足元が安全になれば消える。
    ui.arrowsDrawn = true;
    const k = clamp(H * 0.041, devicePixelRatio * 14, devicePixelRatio * 32),
      close = clamp(1 - due / 0.9, 0, 1),
      gap = k * (2.42 - close * 1.23);
    c.save();
    c.setTransform(1, 0, 0, 1, W / 2, H / 2);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `bold ${k}px "M PLUS 1 Code",monospace`;
    c.lineWidth = 0.21 * k;
    c.strokeStyle = 'rgba(8,4,10,0.92)';
    c.fillStyle = `rgb(255,${Math.round(193 - close * 103)},86)`;
    for (const s of [-1, 1]) {
      const glyph = s < 0 ? '>' : '<';
      c.strokeText(glyph, gap * s, 0);
      c.fillText(glyph, gap * s, 0);
    }
    c.restore();
  }
  const ts = arrowTargets().filter((t) => !inPlainSight(t));
  const lord = lordInView();
  if (!lord) drawDuel();
  if (!ts.length && !lord) return;
  // 上が正面、下が背後。照準から手元までを空け、足元の罠も予兆も横切らない。
  const k = devicePixelRatio * clamp(Math.min(cssH / 475, cssW / 740) * textScale(), 0.76, 1.55),
    cx = W / 2,
    cy = (ui.touch ? 46 * devicePixelRatio : 0) + 39 * k,
    rx = Math.min(W * 0.118, 78 * k),
    ry = 19 * k,
    fx = -Math.sin(player.yaw),
    fz = -Math.cos(player.yaw);
  if (lord) {
    const top = currentLocation.finalEncounter && !ts.length ? (ui.touch ? 48 : 12) : (cy + ry + 13 * k) / devicePixelRatio;
    drawDuel(lord, top);
  }
  if (!ts.length) return;
  ui.arrowsDrawn = true;
  c.save();
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  const label = (ch: string, x: number, y: number, size: number, color: string) => {
    c.font = `bold ${size * k}px "M PLUS 1 Code","BIZ UDGothic",monospace`;
    c.lineWidth = 3.5 * k;
    c.strokeStyle = 'rgba(4,3,10,.85)';
    c.strokeText(ch, x, y);
    c.fillStyle = color;
    c.fillText(ch, x, y);
  };
  c.save();
  c.translate(cx, cy);
  c.scale(rx + 21 * k, ry + 18 * k);
  const ground = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  ground.addColorStop(0, 'rgba(4,3,15,.45)');
  ground.addColorStop(0.72, 'rgba(4,3,15,.68)');
  ground.addColorStop(1, 'rgba(4,3,15,0)');
  c.fillStyle = ground;
  c.beginPath();
  c.arc(0, 0, 1, 0, 2 * Math.PI);
  c.fill();
  c.restore();
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12;
    c.beginPath();
    c.arc(cx + rx * Math.sin(a), cy - ry * Math.cos(a), (i % 6 === 0 ? 2.3 : 1.16) * k, 0, Math.PI * 2);
    c.strokeStyle = 'rgba(8,6,17,.65)';
    c.lineWidth = 2 * k;
    c.stroke();
    c.fillStyle = 'rgba(208,202,255,.82)';
    c.fill();
  }
  label('^', cx, cy + 4 * k, 21, '#f3edff');
  const placed: { x: number; y: number }[] = [];
  for (const t of ts) {
    const dx = t.x - player.x,
      dz = t.z - player.z,
      angle = Math.atan2(dz * fx - dx * fz, dx * fx + dz * fz),
      near = clamp(1 - (t.d - 3) / 37, 0, 1),
      rgb = t.col.map((v) => Math.round(v * 255)).join(','),
      radius = (10 + 2 * near) * k;
    // 同じ方角の印を左右へ交互に送る。階段を優先して正しい向きに残す。
    for (let n = 0; n < 24; n++) {
      const a = angle + (n % 2 === 0 ? 1 : -1) * Math.ceil(n / 2) * 0.12,
        x = cx + rx * Math.sin(a),
        y = cy - ry * Math.cos(a);
      if (placed.some((p) => Math.hypot(p.x - x, p.y - y) < radius * 1.85)) continue;
      placed.push({ x, y });
      // 印がずれても、針の先は実際にある方角を指す。
      const sx = Math.sin(angle),
        sy = -Math.cos(angle);
      const tilt = Math.atan2(sy * ry, sx * rx);
      const ca = Math.cos(tilt),
        sa = Math.sin(tilt);
      c.save();
      c.setTransform(ca, sa, -sa, ca, cx + (rx + 14 * k) * sx, cy + (ry + 11 * k) * sy);
      label('>', 0, 0, 13, `rgb(${rgb})`);
      c.restore();
      c.beginPath();
      c.arc(x, y, radius, 0, Math.PI * 2);
      c.fillStyle = 'rgba(6,4,14,.86)';
      c.fill();
      c.lineWidth = 1.1 * k;
      c.strokeStyle = `rgba(${rgb},${0.46 + 0.45 * near})`;
      c.stroke();
      label(t.ch, x, y, 18 + near * 3, `rgb(${rgb})`);
      break;
    }
  }
  c.restore();
}
