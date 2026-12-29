import { trades, workshops } from './workshops.ts';
import { lights } from './lanterns.ts';
import { lookup, must, nth } from './array.ts';
import { css } from './color.ts';
import { knownAisle, type Dais } from './dais.ts';
import { MINIMAP_CELL_HEIGHT, MINIMAP_CELL_WIDTH, MINIMAP_COLUMNS, MINIMAP_ROWS, MINIMAP_PADDING, tone } from './hud.ts';
import { LANTERN } from './light.ts';
import { cellLight } from './lightmap.ts';
import { TRAP_INFO } from './names.ts';
import { clamp } from './rng.ts';
import { TIER_COL } from './runes.ts';
import { currentLevel, adventure, blaze, currentLocation, lantern, player, ui } from './state.ts';
import {
  CELL,
  LQ_BOG,
  LQ_DEEP,
  LQ_LAVA,
  LQ_WATER,
  MAP_HEIGHT,
  MAP_WIDTH,
  SF_BRIM,
  SF_DEAD,
  SF_FOLIAGE,
  SF_FUNGFOR,
  SF_GRASS,
  SF_HAY,
  SF_ICE,
  SF_LUMEN,
  SF_MUD,
  SF_OBSIDIAN,
  SF_RUBBLE,
  TILE_CHASM,
  TILE_FLOOR,
  TILE_PILLAR,
  TILE_WALL,
  TILE_CRYSTAL,
  VEIN_COL,
} from './world.ts';

/**
 * キャンバスの細かさを、画面に出ている大きさ（#map の CSS の幅。文字の大きさの設定で変わる）と画面の倍率に合わせる（3 倍まで。描き手の座標は、倍率によらずミニマップの大きさのまま）。
 * 大きさを変えると中身が消えるので、止まっている間のために描き直す
 */
export function sizeMap(): void {
  const canvas = must(ui.minimapCanvas, 'ミニマップ #map'),
    context = must(ui.minimapContext, 'ミニマップの描き手');
  const dpr = clamp(
    (canvas.clientWidth / (MINIMAP_COLUMNS * MINIMAP_CELL_WIDTH + MINIMAP_PADDING * 2)) * (window.devicePixelRatio || 1),
    1,
    3,
  );
  canvas.width = Math.round((MINIMAP_COLUMNS * MINIMAP_CELL_WIDTH + MINIMAP_PADDING * 2) * dpr);
  canvas.height = Math.round((MINIMAP_ROWS * MINIMAP_CELL_HEIGHT + MINIMAP_PADDING * 2) * dpr);
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (ui.started && currentLocation.level && ui.uiMode === 0) drawMap();
}

/** 灯りの無い床の明るさ（元の色の何倍か） */
const DIM = 0.4;
/**
 * 見えていないマスの色を、覚えた色の何倍にするか（v は3色の平均）：明るかった所ほど強く抑え、暗かった所は形が読めるだけ残す。
 * 階段・門・泉などの目印（mark）は、離れても探せるように、あまり抑えない
 */
const recall = (v: number, mark: boolean): number => 0.75 / (1 + v * (mark ? 0.4 : 1.3));

/**
 * 四角だけでできた文字の形（文字の真ん中から見た、四角の左・上・幅・高さ。字体 JetBrains Mono の 700・13px を測った値）。
 * 床の文字に多く、マップの大半を占める。文字として書くより何倍も速く、同じ形になる
 */
export const BARS: Readonly<Record<string, readonly (readonly [number, number, number, number])[]>> = {
  '.': [[-1.05, 1.7, 2.1, 2.3]],
  ':': [
    [-1.05, -2.7, 2.1, 2.3],
    [-1.05, 1.7, 2.1, 2.3],
  ],
  '"': [
    [-2.45, -5.45, 1.65, 3.5],
    [0.8, -5.45, 1.65, 3.5],
  ],
  三: [
    [-3.35, -3.7, 6.7, 1.5],
    [-3.35, -0.8, 6.7, 1.5],
    [-3.35, 2.1, 6.7, 1.5],
  ],
  '=': [
    [-3.35, -2.25, 6.7, 1.5],
    [-3.35, 0.65, 6.7, 1.5],
  ],
};
// 光の跡はマスの境で進行方向を示す。炎や足場の字を塗りつぶさず、敵などは後から重ねる。
function markAisle(context: CanvasRenderingContext2D, dais: Dais, ox: number, oy: number) {
  const { arrows, crown } = knownAisle(dais, currentLocation.explored);
  if (!arrows.length && crown < 0) return;
  const onMap = (i: number) =>
    i >= 0 &&
    i % MAP_WIDTH >= ox &&
    i % MAP_WIDTH < ox + MINIMAP_COLUMNS &&
    Math.floor(i / MAP_WIDTH) >= oy &&
    Math.floor(i / MAP_WIDTH) < oy + MINIMAP_ROWS;
  const x = (i: number) => MINIMAP_PADDING + ((i % MAP_WIDTH) - ox + 0.5) * MINIMAP_CELL_WIDTH,
    y = (i: number) => MINIMAP_PADDING + (Math.floor(i / MAP_WIDTH) - oy + 0.5) * MINIMAP_CELL_HEIGHT;
  context.fillStyle = '#ffcb76';
  for (const [a, b] of arrows) {
    if (!onMap(a) || !onMap(b)) continue;
    const dx = Math.sign(x(b) - x(a)),
      dy = Math.sign(y(b) - y(a));
    const u = Math.floor((x(a) + x(b)) / 2) - 1,
      v = Math.floor((y(a) + y(b)) / 2) - 1;
    context.fillRect(u + dx, v + dy, 2, 2);
    for (const side of [-1, 1]) context.fillRect(u - dx + dy * 2 * side, v - dy + dx * 2 * side, 2, 2);
  }
  if (!onMap(crown)) return;
  const cx = x(crown),
    cy = y(crown);
  context.fillStyle = '#fff1bd';
  context.fillRect(cx - 4, cy + 2, 8, 2);
  context.fillRect(cx - 1, cy - 4, 2, 6);
  for (const u of [-4, 2]) context.fillRect(cx + u, cy - 2, 2, 4);
}

/** ミニマップを描く（プレイヤーを真ん中に、マップの端では寄せる） */
export function drawMap(): void {
  const context = must(ui.minimapContext, 'ミニマップの描き手'),
    level = currentLevel();
  const Wd = MINIMAP_COLUMNS * MINIMAP_CELL_WIDTH + MINIMAP_PADDING * 2,
    Hd = MINIMAP_ROWS * MINIMAP_CELL_HEIGHT + MINIMAP_PADDING * 2;
  context.clearRect(0, 0, Wd, Hd);
  context.fillStyle = 'rgba(3,2,10,0.62)';
  context.fillRect(0, 0, Wd, Hd);
  const pcx = player.x / CELL,
    pcz = player.z / CELL;
  const ox = clamp(Math.floor(pcx) - (MINIMAP_COLUMNS >> 1), 0, MAP_WIDTH - MINIMAP_COLUMNS),
    oy = clamp(Math.floor(pcz) - (MINIMAP_ROWS >> 1), 0, MAP_HEIGHT - MINIMAP_ROWS);
  const px = MINIMAP_PADDING + (pcx - ox) * MINIMAP_CELL_WIDTH,
    py = MINIMAP_PADDING + (pcz - oy) * MINIMAP_CELL_HEIGHT;
  const fx = -Math.sin(player.yaw),
    fz = -Math.cos(player.yaw),
    ang = Math.atan2(fz * MINIMAP_CELL_HEIGHT, fx * MINIMAP_CELL_WIDTH);
  const grad = context.createRadialGradient(px, py, 3, px, py, 120);
  grad.addColorStop(0, 'rgba(150,205,255,0.22)');
  grad.addColorStop(1, 'rgba(150,205,255,0)');
  context.fillStyle = grad;
  context.beginPath();
  context.moveTo(px, py);
  context.arc(px, py, 120, ang - 0.62, ang + 0.62);
  context.closePath();
  context.fill();
  context.font = '700 13px "JetBrains Mono",Menlo,Consolas,monospace';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  for (let r = 0; r < MINIMAP_ROWS; r++)
    for (let c = 0; c < MINIMAP_COLUMNS; c++) {
      const x = ox + c,
        y = oy + r,
        i = y * MAP_WIDTH + x;
      if (!currentLocation.explored[i]) continue;
      const tt = level.tile[i];
      let ch: string, b0: number, b1: number, b2: number;
      // 燃えているマスは、飾り（血・骨・絨毯など）より火を描く。備品の文字は残す
      const burning = (blaze.fire[i] ?? NaN) > 0.05,
        fxc = level.fixCell.get(i),
        dc = fxc || burning ? null : level.decoCell.get(i);
      if (fxc) {
        ch = fxc.ch;
        b0 = (fxc.col[0] ?? NaN) * 1.4 + 0.3;
        b1 = (fxc.col[1] ?? NaN) * 1.4 + 0.3;
        b2 = (fxc.col[2] ?? NaN) * 1.4 + 0.3;
      } else if (dc) {
        ch = dc.ch;
        b0 = nth(dc.col, 0);
        b1 = nth(dc.col, 1);
        b2 = nth(dc.col, 2);
      } else if (tt === TILE_WALL && level.vein[i]) {
        ch = level.vein[i] === 1 ? '$' : '*';
        const vc = lookup(VEIN_COL, nth(level.vein, i));
        b0 = vc[0];
        b1 = vc[1];
        b2 = vc[2];
      } else if (tt === TILE_WALL) {
        ch = '#';
        b0 = 0.72;
        b1 = 0.7;
        b2 = 1.0;
      } else if (tt === TILE_PILLAR) {
        ch = '0';
        b0 = 0.8;
        b1 = 0.78;
        b2 = 1.0;
      } else if (tt === TILE_CHASM) {
        ch = ':';
        b0 = 0.42;
        b1 = 0.26;
        b2 = 0.7;
      } else if (tt === TILE_CRYSTAL) {
        ch = '#';
        const xc = level.xtalCol.get(i) || [0.6, 0.85, 1.0];
        b0 = (xc[0] ?? NaN) * 1.2;
        b1 = (xc[1] ?? NaN) * 1.2;
        b2 = (xc[2] ?? NaN) * 1.2;
      } else if (level.bridge[i] === 1 && currentLocation.bridgeSteps.has(i)) {
        ch = '三';
        b0 = 0.68;
        b1 = 1.68;
        b2 = 1.94;
      } else if (level.bridge[i]) {
        ch = '=';
        b0 = 0.85;
        b1 = 0.62;
        b2 = 0.4;
      } else if (level.liquid[i] === LQ_DEEP) {
        ch = '~';
        b0 = 0.2;
        b1 = 0.34;
        b2 = 0.85;
      } else if (level.liquid[i] === LQ_BOG) {
        ch = '~';
        b0 = 0.55;
        b1 = 0.6;
        b2 = 0.28;
      } else if (burning) {
        // 火は、地面（氷・瓦礫・枯れ草）より先に描く
        ch = '^';
        b0 = 2.2;
        b1 = 1.0;
        b2 = 0.3;
      } else if (level.surface[i] === SF_ICE) {
        ch = '=';
        b0 = 0.7;
        b1 = 0.9;
        b2 = 1.1;
      } else if (level.surface[i] === SF_RUBBLE && !level.liquid[i]) {
        ch = ',';
        b0 = 0.7;
        b1 = 0.58;
        b2 = 0.48;
      } else if (level.surface[i] === SF_DEAD && !blaze.burnt[i]) {
        // 燃え尽きた枯れ草は、下の灰の印で描く
        ch = '"';
        b0 = 0.65;
        b1 = 0.52;
        b2 = 0.32;
      } else if (level.pit && level.pit[i]) {
        ch = ':';
        b0 = 1.0;
        b1 = 0.5;
        b2 = 0.25;
      } else if ((level.doorAt[i] ?? NaN) >= 0 && nth(level.doors, nth(level.doorAt, i)).gone) {
        ch = ',';
        b0 = 0.35;
        b1 = 0.32;
        b2 = 0.32;
      } else if (blaze.burnt[i] && tt === TILE_FLOOR && !level.liquid[i]) {
        ch = ',';
        b0 = 0.38;
        b1 = 0.35;
        b2 = 0.36;
      } else if ((level.doorAt[i] ?? NaN) >= 0) {
        ch = nth(level.doors, nth(level.doorAt, i)).o > 0.5 ? "'" : '+';
        b0 = 0.95;
        b1 = 0.66;
        b2 = 0.38;
      } else if (level.liquid[i] === LQ_LAVA) {
        ch = '~';
        b0 = 1.3;
        b1 = 0.45;
        b2 = 0.12;
      } else if (level.liquid[i] === LQ_WATER) {
        ch = '~';
        b0 = 0.35;
        b1 = 0.68;
        b2 = 1.0;
      } else if (level.surface[i] === SF_OBSIDIAN) {
        ch = ',';
        b0 = 0.6;
        b1 = 0.35;
        b2 = 0.35;
      } else if (level.surface[i] === SF_FOLIAGE || level.surface[i] === SF_FUNGFOR) {
        const t2 = blaze.cellFlag[i] === 20;
        ch = t2 ? ',' : '"';
        if (level.surface[i] === SF_FUNGFOR) {
          b0 = 0.5;
          b1 = 0.9;
          b2 = 1.0;
        } else {
          b0 = 0.3;
          b1 = t2 ? 0.6 : 0.85;
          b2 = 0.3;
        }
      } else if (level.surface[i] === SF_BRIM) {
        ch = '*';
        b0 = 1.0;
        b1 = 0.82;
        b2 = 0.3;
      } else if (level.surface[i] === SF_MUD) {
        ch = '~';
        b0 = 0.55;
        b1 = 0.4;
        b2 = 0.25;
      } else if (level.surface[i] === SF_HAY) {
        ch = '"';
        b0 = 0.95;
        b1 = 0.8;
        b2 = 0.4;
      } else if (level.surface[i] === SF_GRASS || level.surface[i] === SF_LUMEN) {
        ch = '"';
        b0 = 0.35;
        b1 = 0.95;
        b2 = level.surface[i] === SF_LUMEN ? 0.85 : 0.55;
      } else {
        ch = '.';
        b0 = 0.68;
        b1 = 0.68;
        b2 = 0.9;
      }
      let r0: number, g0: number, bl: number;
      if (currentLocation.visibleCellStamps[i] === currentLocation.fovStamp) {
        const l = cellLight((x + 0.5) * CELL, (y + 0.5) * CELL);
        const d = Math.hypot(x + 0.5 - pcx, y + 0.5 - pcz) * CELL,
          lan = Math.max(0, 1 - d / lantern.r);
        const lw = lan * lan * 0.75 * lantern.k;
        const e = fxc || level.liquid[i] === LQ_LAVA ? 1.0 : tt === TILE_CRYSTAL ? 0.7 : tt === TILE_WALL ? 0.55 : DIM;
        r0 = b0 * (e + l[0] * 0.85 + lw * (LANTERN[0] ?? NaN));
        g0 = b1 * (e + l[1] * 0.85 + lw * (LANTERN[1] ?? NaN));
        bl = b2 * (e + l[2] * 0.85 + lw * (LANTERN[2] ?? NaN));
        currentLocation.mem[i * 3] = r0;
        currentLocation.mem[i * 3 + 1] = g0;
        currentLocation.mem[i * 3 + 2] = bl;
      } else {
        // 地図の外（縦9マスより先）で見えた所は、まだ明るさを覚えていない。灯りの無い所として描く
        const known = nth(currentLocation.mem, i * 3) + nth(currentLocation.mem, i * 3 + 1) + nth(currentLocation.mem, i * 3 + 2) > 0,
          m0 = known ? nth(currentLocation.mem, i * 3) : b0 * DIM,
          m1 = known ? nth(currentLocation.mem, i * 3 + 1) : b1 * DIM,
          m2 = known ? nth(currentLocation.mem, i * 3 + 2) : b2 * DIM,
          avg = (m0 + m1 + m2) / 3,
          k = recall(avg, !!fxc);
        r0 = (m0 * 0.5 + avg * 0.5) * k + 0.05;
        g0 = (m1 * 0.5 + avg * 0.5) * k + 0.05;
        bl = (m2 * 0.5 + avg * 0.5) * k * 1.1 + 0.1;
      }
      const gv = nth(level.gas, i);
      if (gv > 0.08 && currentLocation.visibleCellStamps[i] === currentLocation.fovStamp) {
        context.fillStyle = `rgba(120,190,60,${Math.min(0.4, gv * 0.45).toFixed(2)})`;
        context.fillRect(
          MINIMAP_PADDING + c * MINIMAP_CELL_WIDTH,
          MINIMAP_PADDING + r * MINIMAP_CELL_HEIGHT,
          MINIMAP_CELL_WIDTH,
          MINIMAP_CELL_HEIGHT,
        );
      }
      context.fillStyle = `rgb(${tone(r0)},${tone(g0)},${tone(bl)})`;
      const mx = MINIMAP_PADDING + (c + 0.5) * MINIMAP_CELL_WIDTH,
        my = MINIMAP_PADDING + (r + 0.5) * MINIMAP_CELL_HEIGHT,
        bars = BARS[ch];
      if (bars) for (const [bx, by, bw, bh] of bars) context.fillRect(mx + bx, my + by, bw, bh);
      else context.fillText(ch, mx, my);
    }
  if (level.dais) markAisle(context, level.dais, ox, oy);
  context.shadowBlur = 8;
  if (level.lanterns)
    for (const { i, light } of level.lanterns.stands) {
      if (!currentLocation.explored[i] || (level.lanterns.chosen && level.lanterns.chosen !== light)) continue;
      const c = (i % MAP_WIDTH) - ox,
        r = Math.floor(i / MAP_WIDTH) - oy;
      if (c < 0 || r < 0 || c >= MINIMAP_COLUMNS || r >= MINIMAP_ROWS) continue;
      context.fillStyle = context.shadowColor = css(lights[light].color);
      context.fillText(
        level.lanterns.chosen ? 'o' : lights[light].rune,
        MINIMAP_PADDING + (c + 0.5) * MINIMAP_CELL_WIDTH,
        MINIMAP_PADDING + (r + 0.5) * MINIMAP_CELL_HEIGHT,
      );
    }
  if (level.stratum.k === 'town') {
    for (const { kind, door } of workshops(level, adventure.runSeed)) {
      if (!currentLocation.explored[door] || adventure.runState.trades?.includes(kind)) continue;
      const c = (door % MAP_WIDTH) - ox,
        r = Math.floor(door / MAP_WIDTH) - oy;
      if (c < 0 || r < 0 || c >= MINIMAP_COLUMNS || r >= MINIMAP_ROWS) continue;
      const { rune, color } = trades[kind];
      context.fillStyle = context.shadowColor = css(color);
      context.fillText(rune, MINIMAP_PADDING + (c + 0.5) * MINIMAP_CELL_WIDTH, MINIMAP_PADDING + (r + 0.5) * MINIMAP_CELL_HEIGHT);
    }
  }
  for (const it of level.items || []) {
    if (it.taken || !currentLocation.explored[it.i]) continue;
    if (!it.rune) continue;
    const tc = nth(TIER_COL, 0),
      c = (it.i % MAP_WIDTH) - ox,
      r = ((it.i / MAP_WIDTH) | 0) - oy;
    if (c < 0 || r < 0 || c >= MINIMAP_COLUMNS || r >= MINIMAP_ROWS) continue;
    context.shadowColor = css(tc);
    context.fillStyle = css(tc);
    context.fillText('*', MINIMAP_PADDING + (c + 0.5) * MINIMAP_CELL_WIDTH, MINIMAP_PADDING + (r + 0.5) * MINIMAP_CELL_HEIGHT);
  }
  for (const tr of level.traps || []) {
    if (tr.hidden || !currentLocation.explored[tr.i]) continue;
    const c = (tr.i % MAP_WIDTH) - ox,
      r = ((tr.i / MAP_WIDTH) | 0) - oy;
    if (c < 0 || r < 0 || c >= MINIMAP_COLUMNS || r >= MINIMAP_ROWS) continue;
    context.shadowColor = lookup(TRAP_INFO, tr.type)[1];
    context.fillStyle = lookup(TRAP_INFO, tr.type)[1];
    context.fillText('^', MINIMAP_PADDING + (c + 0.5) * MINIMAP_CELL_WIDTH, MINIMAP_PADDING + (r + 0.5) * MINIMAP_CELL_HEIGHT);
  }
  if (level.gate) {
    for (const [ci, chr] of [
      [level.gate.cell, level.gate.open ? '.' : '#'],
      [level.gate.lever, '/'],
    ] as const) {
      if (!currentLocation.explored[ci]) continue;
      const c = (ci % MAP_WIDTH) - ox,
        r = ((ci / MAP_WIDTH) | 0) - oy;
      if (c < 0 || r < 0 || c >= MINIMAP_COLUMNS || r >= MINIMAP_ROWS) continue;
      context.shadowColor = '#ffd48a';
      context.fillStyle = '#ffd48a';
      context.fillText(chr, MINIMAP_PADDING + (c + 0.5) * MINIMAP_CELL_WIDTH, MINIMAP_PADDING + (r + 0.5) * MINIMAP_CELL_HEIGHT);
    }
  }
  for (const w of level.webs || []) {
    if (w.gone || !currentLocation.explored[w.i]) continue;
    const c = (w.i % MAP_WIDTH) - ox,
      r = ((w.i / MAP_WIDTH) | 0) - oy;
    if (c < 0 || r < 0 || c >= MINIMAP_COLUMNS || r >= MINIMAP_ROWS) continue;
    context.shadowColor = '#d8c8ff';
    context.fillStyle = 'rgba(216,200,255,0.8)';
    context.fillText('%', MINIMAP_PADDING + (c + 0.5) * MINIMAP_CELL_WIDTH, MINIMAP_PADDING + (r + 0.5) * MINIMAP_CELL_HEIGHT);
  }
  for (const m of currentLocation.monsters) {
    if (m.dead || m.drawHide || m.down !== undefined || !m.visible) continue;
    const c = m.cx - ox,
      r = m.cz - oy;
    if (c < 0 || r < 0 || c >= MINIMAP_COLUMNS || r >= MINIMAP_ROWS) continue;
    const col: readonly [number, number, number] = m.hidden ? [1.0, 0.82, 0.42] : m.ty.col;
    context.shadowColor = css(col);
    context.fillStyle = css(col);
    context.fillText(
      m.hidden ? '?' : m.ty.ch,
      MINIMAP_PADDING + (m.x / CELL - ox) * MINIMAP_CELL_WIDTH,
      MINIMAP_PADDING + (m.z / CELL - oy) * MINIMAP_CELL_HEIGHT,
    );
  }
  context.shadowColor = 'rgba(255,255,255,0.9)';
  context.fillStyle = '#ffffff';
  context.shadowBlur = 10;
  context.font = '800 14px "JetBrains Mono",Menlo,Consolas,monospace';
  context.fillText('@', px, py);
  context.shadowBlur = 0;
  context.fillStyle = 'rgba(170,220,255,0.95)';
  const tx = px + Math.cos(ang) * 11,
    ty = py + Math.sin(ang) * 11;
  context.beginPath();
  context.moveTo(tx + Math.cos(ang) * 4, ty + Math.sin(ang) * 4);
  context.lineTo(tx + Math.cos(ang + 2.4) * 3.5, ty + Math.sin(ang + 2.4) * 3.5);
  context.lineTo(tx + Math.cos(ang - 2.4) * 3.5, ty + Math.sin(ang - 2.4) * 3.5);
  context.closePath();
  context.fill();
}
