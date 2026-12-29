import { shopCords } from './clock-streets.ts';
import { starWell } from './star-well.ts';
import { caveArt } from './cave-art.ts';
import { foundryGates } from './ironworks.ts';
import { archiveShelf, leaves, openBook } from './library.ts';
import { crystalEdges } from './facets.ts';
import { arcadeArt } from './arcade-art.ts';
import { refugeArt } from './refuge-art.ts';
import { courtArt } from './court-art.ts';
import type { LevelExtra } from './state.ts';
import type { Level } from './generate.ts';
import { crucible, stacks, crown } from './sanctums.ts';
import { landmarks, throneCell, type Journey } from './landmarks.ts';
import type { Inscribe } from './architecture.ts';
import type { Shaft } from './shafts.ts';
import { nth } from './array.ts';
import { MAP_WIDTH as W, CELL, EYE, TILE_WALL, TILE_FLOOR, cellCenter } from './world.ts';
import { landscapeFrame, type Frame, ice, bone, violet, stone, amber, leaf } from './landscape.ts';
import { branchRelic } from './procession.ts';
import { relics } from './reliquaries.ts';
import { hall, windBanner, pavilion, astrolabe, forge } from './halls.ts';
import { waterways } from './waterways.ts';
import { chasms } from './bridges.ts';
import { keel, lotus, sundial, anchor, flume, foundryBell } from './horizons.ts';
const { sin, cos, PI } = Math,
  tau = PI * 2;
// 高い部屋を低い廊下から見上げる。廊下を出るまで隠れて、出た時には
// もう頭上を通り過ぎてしまうのを避けるため、見通せる高さまで吊り下ろす。
export function overhead(l: Level, cell: number): number {
  const [x, z] = cellCenter(l.start),
    [tx, tz] = cellCenter(cell);
  const n = Math.ceil(Math.max(Math.abs(tx - x), Math.abs(tz - z)) * 2);
  let height = nth(l.ceil, cell);
  for (let k = 1; k < n; k++) {
    const u = k / n,
      i = Math.floor((x + (tx - x) * u) / CELL) + W * Math.floor((z + (tz - z) * u) / CELL);
    if (l.tile[i] === TILE_WALL) continue;
    height = Math.min(height, EYE + (nth(l.ceil, i) - 0.14 - EYE) / u);
  }
  return height;
}

// 砕けた天球儀。弧を何か所か欠き、断面を残す。前後の輪を傾けて奥からも同じ裂け目が見えるようにする。
function armillary(f: Frame) {
  const { radius, top, variant: k, mark, haze, rng } = f,
    r = Math.min(radius * 0.95, (top - 2.45) * 0.58),
    cy = r + 2.45,
    color = k === 1 ? violet : amber;
  if (r < 0.7) return;
  const gap = 1.1 + k * 1.83;
  for (let j = 0; j < 3; j++) {
    const n = Math.ceil((tau * r) / 0.23);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * tau,
        cut = cos(a - gap);
      if (cut > 0.8 && (cut > 0.9 || rng() < 0.75)) continue;
      if (cos(a - gap + 3.6) > 0.986) continue;
      const scale = j === 0 ? 1 : j === 1 ? 0.925 : 0.74,
        u = r * scale * cos(a),
        y = r * scale * sin(a),
        tooth = i % 6 === 0,
        depth = (k === 2 && j === 2 ? -0.96 : 0.28) * y + u * (k - 1) * 0.16;
      const ch = tooth ? 'ᛜ' : Math.abs(cos(a)) > 0.85 ? 'I' : Math.abs(sin(a)) > 0.86 ? '=' : sin(a) * cos(a) > 0 ? '\\' : '/';
      mark(
        u,
        cy + y,
        depth + (j === 1 ? -0.18 : 0),
        tooth ? ch : j === 1 ? '#' : ch,
        j === 1 ? 0.44 : 0.36,
        j === 1 ? stone : color,
        j === 1 ? 0.39 : tooth ? 2.1 : j === 0 ? 1.16 : 0.72,
      );
      if (j === 1) {
        const back = depth + 0.35;
        mark(u, cy + y, back, i % 4 === 0 ? 'ᛞ' : '#', 0.37, color, 0.55, PI / 2);
        if (i % 2 === 0) mark(u * 0.91, cy + y * 0.91, depth, 'H', 0.44, stone, 0.42);
      }
      if (j === 0 && tooth) {
        for (let h = 0; h < 4; h++) mark(u * (1 - h * 0.065), cy + y * (1 - h * 0.065), depth - 0.24, '+', 0.18, bone, 0.54);
      }
    }
  }
  if (k === 0) {
    // 車輪のように軸から伸びる七本の梁。欠けた側は、根元だけ残る。
    for (let i = 0; i < 7; i++) {
      const a = (i * tau) / 7;
      for (let j = 0; j < 12; j++) {
        const t = 0.21 + (0.53 * j) / 11;
        if (t > 0.35 && cos(a - gap) > 0.77) break;
        mark(r * t * cos(a), cy + r * t * sin(a), 0.28 * r * t * sin(a), '#', 0.34, j % 3 === 0 ? bone : stone, j % 3 === 0 ? 0.71 : 0.44);
      }
    }
  } else if (k === 2) {
    for (let j = 0; j < 96; j++) {
      const a = (j * tau) / 96;
      mark(
        r * 1.1 * cos(a),
        cy + r * 0.23 * sin(a),
        r * sin(a),
        j % 7 === 0 ? 'ᛜ' : '=',
        0.35,
        j % 7 === 0 ? amber : ice,
        0.85,
        PI * 0.5 - a,
      );
    }
  }
  for (let i = -5; i <= 5; i++) {
    const a = gap + i * 0.09,
      ra = r * (1.15 + rng() * 0.19);
    mark(ra * cos(a), cy + ra * sin(a), rng() - 0.5, 'ᚲ', 0.16 + rng() * 0.2, color, 1.4);
  }
  for (let i = 0; i < 15; i++) {
    const y = cy + r * 0.42 - (i / 15) * r * 0.86;
    mark(0, y, -0.3, i === 7 ? 'ᛞ' : i % 2 ? '|' : ':', i === 7 ? 0.68 : 0.18, bone, i === 7 ? 2.2 : 0.8);
  }
  haze(0, cy, 1.3, r * 4.8, r * 4.7, violet, 0.085);
  haze(0, cy * 0.93, 1.2, 2.2, top * 1.4, color, 0.048, -0.55);
}

// 水辺に下がる光の天蓋。枝の先には薄い葉と垂れる花だけを置き、下は見通せるようにする。
function canopy(f: Frame) {
  const { radius, top, variant: k, mark, haze, rng } = f,
    r = Math.min(radius, (top - 2) * 0.85),
    cy = Math.min(top - 0.7, 3.0 + r * 0.61),
    light = k === 0 ? leaf : k === 1 ? ice : violet;
  if (r < 0.95) return;
  if (k === 1) {
    // 谷に渡した二本の蔓。交点から房が垂れる。
    for (const side of [-1, 1]) {
      for (let i = 0; i <= 72; i++) {
        const t = i / 72,
          a = (t * 2 - 1) * PI,
          u = r * (2 * t - 1),
          y = cy + (top - cy - 0.18) * Math.min(1, (2 * t - 1) ** 4) + side * 0.38 * sin(3 * a),
          v = side * 0.42 * r * cos(a);
        mark(u, y, v, 'Y', 0.38, stone, 0.59);
        mark(u, y + 0.17, v - 0.08, '~', 0.28, light, 0.82, side * 0.5);
        if (i % 6 === 0) {
          const len = Math.floor(((y - 2.5) * (0.33 + 0.59 * rng())) / 0.19);
          for (let j = 0; j < len; j++) {
            const x = u + 0.13 * sin(j * 1.1);
            mark(
              x,
              y - 0.19 * j,
              v,
              j === len - 1 ? '*' : j % 3 === 0 ? 'v' : ':',
              j === len - 1 ? 0.31 : 0.26,
              j === len - 1 ? bone : light,
              j === len - 1 ? 1.68 : 0.67,
              0.24 * side,
            );
          }
        }
      }
      haze(side * 0.38 * r, cy * 0.83, 0.55 * r, 3, top * 1.7, ice, 0.082, 1.6);
    }
    haze(0, cy * 0.64, r * 0.7, r * 3, top, leaf, 0.056);
    return;
  }
  const branches = k === 2 ? 9 : 14;
  for (let j = 0; j < branches; j++) {
    const a = (j / branches) * tau + 0.09 * rng(),
      len = r * (0.68 + 0.32 * rng()),
      x = cos(a) * len,
      z = sin(a) * len,
      h = cy - (0.25 + rng() * 0.23) * r;
    for (let i = 0; i <= 20; i++) {
      const t = i / 20,
        b = a + t * t * 0.33,
        y = cy - (cy - h) * t * t + 0.18 * sin(t * PI * 1.2),
        u = cos(b) * len * t,
        v = sin(b) * len * t;
      mark(u, y, v, i < 4 ? '#' : '~', 0.37, stone, 0.48, -a);
      if (i >= 4)
        for (const sign of [-1, 1]) {
          const w = sign * 0.28 * sin(PI * t);
          mark(u + sin(a) * w, y - 0.12, v - cos(a) * w, i % 4 === 0 ? 'ᛊ' : '/', 0.29, light, 0.24 + t * t * 0.88, a * 2);
        }
    }
    const n = Math.floor((h - 2.46) * 5 * rng());
    for (let i = 0; i <= n; i++) {
      mark(
        cos(a + 0.33) * len + 0.06 * sin(i * 0.65),
        h - i * 0.18,
        sin(a + 0.33) * len,
        i === n ? '*' : i % 3 === 0 ? 'v' : ':',
        i === n ? 0.31 : 0.2,
        i === n ? bone : light,
        i === n ? 2.2 : 0.83,
        i % 2 ? -a : a,
      );
    }
    if (j % 3 === 0) haze(x * 0.77, h - 0.2, z * 0.77, 2.1, 3.8, light, 0.04);
  }
  for (let i = 0; i < 42; i++) {
    const t = i / 42;
    const y = cy + t * (top - cy);
    mark(0.55 * cos(t * 13), y, 0.55 * sin(t * 13), 'Y', 0.33, stone, 0.4, t * 9);
  }
  haze(-r * 0.26, cy * 0.6, 0.65 * r, r * 1.3, top * 1.7, light, 0.088, 1.35);
  haze(r * 0.16, cy * 0.8, 0.68 * r, 0.9, top * 1.65, ice, 0.093, 1.35);
  haze(0, 1.3, r * 0.85, r * 3.8, 7.0, light, 0.042);
}

function cresset(f: Frame) {
  const { radius, top, variant, mark, haze } = f;
  const r = Math.min(radius, (top - 2.25) * 1.65);
  if (variant === 2) {
    for (let j = -2; j <= 2; j++) {
      const u = r * j * 0.46;
      const y = 2.42 + 0.09 * Math.abs(j);
      for (let z = 0; z < 4; z++) {
        const a = (z * PI) / 2;
        for (let i = 0; i < 4; i++) {
          mark(
            u + 0.16 * cos(a),
            y + i * 0.16,
            0.16 * sin(a),
            i === 0 || i === 3 ? '=' : '|',
            0.2,
            i === 0 || i === 3 ? stone : amber,
            i === 0 || i === 3 ? 0.87 : 1.06,
            a,
          );
        }
      }
      mark(u, y + 0.21, 0, '*', 0.34, bone, 1.27);
      for (let h = y + 0.64; h < top; h += 0.2) mark(u, h, 0, ':', 0.23, stone, 0.92);
      if (j % 2 === 0) haze(u, y + 0.22, 0, 1.84, 2.4, amber, 0.086);
    }
    return;
  }
  const k = variant === 0 ? 6 : 4;
  const y0 = 2.58 + (top - 3.2) * 0.36;
  for (let i = 0; i < k; i++) {
    const a = (i * tau) / k + 0.3,
      x = r * cos(a),
      v = r * sin(a);
    for (let j = 0; j <= 10; j++) {
      const t = j / 10;
      mark(x * t, y0 + (top - y0) * (1 - t) * 0.99, v * t, j % 3 === 0 ? 'o' : ':', 0.22, stone, 0.4, a);
      mark(
        x * (1 - t) + r * cos(a + tau / k) * t,
        y0 - 0.12 * sin(t * PI),
        v * (1 - t) + r * sin(a + tau / k) * t,
        j % 2 ? '=' : '+',
        0.21,
        bone,
        0.65,
        -a,
      );
    }
    for (let j = 0; j < 3; j++) mark(x, y0 + 0.12 + j * 0.14, v, j === 2 ? '^' : 'I', 0.23, j === 2 ? amber : bone, j === 2 ? 2 : 0.54, -a);
  }
  haze(0, y0, 0, r * 3.5, r * 2, amber, 0.05);
}

// 墓所の壁のくぼみに眠る棺。壁のない側や扉には置かない。
function alcoves(l: Level, put: Inscribe) {
  for (let i = 0; i < l.tile.length; i++) {
    if (l.tile[i] !== TILE_FLOOR || nth(l.roomOf, i) < 0 || l.solid.has(i)) continue;
    for (const d of [-W, W, 1, -1]) {
      const cross = Math.abs(d) === W ? 1 : W;
      if (l.tile[i + d] !== TILE_WALL || l.tile[i + d + cross] !== TILE_WALL || l.tile[i + d - cross] !== TILE_WALL) continue;
      if ((cross === 1 ? i % W : Math.floor(i / W)) % 3 !== 0) continue;
      const [x, z] = cellCenter(i),
        yaw = d === -W ? 0 : d === W ? PI : d === -1 ? PI / 2 : -PI / 2;
      const draw = (u: number, y: number, ch: string, power: number, deep = 0.76) => {
        put(x + cos(yaw) * u - sin(yaw) * deep, y, z - sin(yaw) * u - cos(yaw) * deep, yaw, 0.25, ch, y > 2.45 ? ice : bone, power, i);
      };
      for (const side of [-1, 1]) {
        for (let j = 0; j < 10; j++) {
          draw(side * 0.81, 0.17 + j * 0.21, j % 4 === 0 ? 'H' : '|', 0.6);
          draw(side * (0.27 + 0.14 * sin((j / 11) * PI)), 0.28 + j * 0.19, j === 9 ? 'o' : 'I', 0.43);
        }
        for (let j = 0; j < 8; j++) {
          const t = j / 8;
          draw(side * 0.81 * (1 - t * t), 2.23 + 0.8 * t, side === 1 ? '\\' : '/', 0.74);
        }
        for (let j = 0; j < 3; j++) draw(side * (0.14 + j * 0.19), 0.16, '=', 0.58);
      }
      draw(0, 1.69, 'ᛞ', 1.1, 0.7);
      draw(0, 2.76, '*', 1.48);
    }
  }
}

// 同じ道の両側に同じ組み目を彫る。横から見た岸、渡って振り向いた岸のどちらにも残す。
function jambs(l: Level, seed: number, put: Inscribe, shafts: Shaft[]): void {
  for (const [n, { a, b, cells, kind }] of (l.byways ?? []).entries()) {
    if (kind === 'archive') {
      const yaw = b - a > W ? PI : -PI / 2;
      for (const [i, cell] of cells.entries())
        archiveShelf(landscapeFrame(l, { cell, span: 2, height: 4.2, yaw, variant: n }, seed, put, shafts), i, cells.length);
      continue;
    }
    const vault = kind === 'arcade' || kind === 'tunnel';
    const tint = kind === 'basalt' ? ice : kind === 'ford' ? leaf : kind === 'chain' ? bone : kind === 'arcade' ? violet : amber;
    const crest = n === 0 ? 'ᛞ' : 'ᚺ';
    // 溶岩の照り返しで黒曜石の端が消える。両岸から同じ間隔で読める低い縁石を置く。
    if (kind === 'basalt') {
      const yaw = b - a > W ? PI : -PI / 2;
      for (const cell of cells) {
        const { mark } = landscapeFrame(l, { cell, span: 2, height: 1, yaw, variant: n }, seed, put, shafts);
        for (const side of [-1, 1]) {
          for (let j = -2; j <= 2; j++) {
            const x = 0.88 * side;
            mark(x, 0.12, j * 0.4, '#', 0.34, stone, 0.86, PI / 2);
            mark(x, 0.21, j * 0.4, j === 0 ? 'ᛜ' : '=', j === 0 ? 0.34 : 0.24, ice, j === 0 ? 1.8 : 1.14);
          }
        }
      }
    }
    for (const end of [0, 1]) {
      const cell = nth(cells, end === 0 ? 0 : cells.length - 1);
      const yaw = (b - a > W ? PI : -PI / 2) + end * PI;
      const top = Math.min(kind === 'arcade' ? 4.1 : 3.06, nth(l.ceil, cell) - 0.22);
      const { mark, haze } = landscapeFrame(l, { cell, span: 2, height: top, yaw, variant: n }, seed, put, shafts);
      for (const side of [-1, 1]) {
        if (vault) {
          for (let j = 0; j < 12; j++) {
            const y = (top * (j + 0.5)) / 12;
            mark(0.87 * side, y, -0.86, j % 4 === 0 ? '=' : 'I', 0.35, j % 4 === 0 ? tint : stone, j % 4 === 0 ? 1.3 : 0.9);
          }
          for (let j = 1; j < 5; j++) {
            const t = j / 5;
            mark(0.91 * t * side, top - 0.5 * t * t, -0.87, kind === 'arcade' ? '#' : '=', 0.29, bone, 0.84);
          }
        } else {
          for (let j = 0; j < 5; j++)
            mark(
              0.86 * side,
              j * 0.18 + 0.19,
              -0.67,
              j === 4 ? crest : 'I',
              j === 4 ? 0.35 : 0.26,
              j === 4 ? tint : stone,
              j === 4 ? 1.65 : 0.8,
            );
        }
      }
      if (vault) {
        mark(0, top - 0.17, -0.9, crest, 0.52, tint, 2.15);
        haze(0, top - 0.18, -1.17, 3.6, 3, tint, 0.112);
      }
    }
  }
}

export function buildScenery(l: Level & LevelExtra, region: string, seed: number, put: Inscribe, journey?: Journey): Shaft[] {
  const shafts: Shaft[] = [];
  jambs(l, seed, put, shafts);
  if (region === 'magma' && journey) foundryGates(l, seed, put, journey);
  arcadeArt(l, put);
  crystalEdges(l, put);
  if (l.formation) {
    const { center, along, shape } = l.formation;
    const yaw = along === W ? PI : -PI / 2;
    caveArt(landscapeFrame(l, { cell: center, span: 5, height: nth(l.ceil, center), yaw, variant: shape }, seed, put, shafts), l.formation);
  }
  courtArt(l, seed, put, shafts);
  refugeArt(l, seed, put, shafts);
  for (const [index, site] of landmarks(l, seed, journey).entries()) {
    const f = landscapeFrame(l, site, seed, put, shafts);
    // 下端が目より約1m上にある。正面の背の高い輪や錨、鐘は、上端が仰角32度に収まる大きさを目安にする。
    // 入った後は歩いても振り向いても、同じ場所に同じ大きさで残る。
    let ahead = 0;
    if (site.kind) {
      const [x, z] = cellCenter(site.cell),
        [sx, sz] = cellCenter(l.start);
      const view = l.entryYaw ?? l.startYaw;
      ahead = -(x - sx) * sin(view) - (z - sz) * cos(view);
      if (l.stratum.branch) {
        if (site.yaw === view) {
          const range = Math.hypot(x - sx, z - sz);
          f.radius = Math.min(f.radius, Math.max(1.9, range * 0.56));
          f.top = Math.min(f.top, Math.max(3.12, overhead(l, site.cell)), EYE + range * 0.61);
        }
      } else if (ahead > 0) {
        const tall =
          site.kind === 'orbit' || site.kind === 'wheel'
            ? 1.94
            : site.kind === 'lotus'
              ? 1.5
              : site.kind === 'bell' || site.kind === 'anchor' || site.kind === 'sundial'
                ? 1.17
                : 0.93;
        f.radius = Math.min(f.radius, Math.max(1.7, (ahead * 0.625 - 1.02) / tall));
      }
    }
    if (site.kind === 'sundial') sundial(f);
    else if (region === 'ruins') armillary(f);
    if (region === 'lab' && index === 0) {
      const [x, z] = cellCenter(site.cell),
        [sx, sz] = cellCenter(l.start);
      openBook(f, Math.hypot(x - sx, z - sz));
    } else if (!site.kind || !branchRelic(f, site.kind)) relics(region, f);
    if (site.kind === 'lotus') lotus(f);
    else if (region === 'cavern') canopy(f);
    if (site.kind === 'keel') keel(f, ahead, overhead(l, site.cell));
    else if (region === 'maze') cresset(f);
    if (site.kind === 'anchor') anchor(f);
    if (site.kind === 'flume') flume(f);
    if (site.kind === 'bell') foundryBell(f);
    if (region === 'volcano') crucible(f);
    if (region === 'bigroom') pavilion(f);
    if (region === 'oracle') {
      // 星の門の真上には、もう一つの星座を重ねない。
      const room = nth(l.roomOf, site.cell);
      if (
        !l.rooms[room]?.flatCeiling &&
        (room !== nth(l.roomOf, l.start) || !l.rooms.some((r) => r.flatCeiling && r.vault?.k === 'oracle'))
      )
        astrolabe(f);
    }
    if (region === 'fortress') forge(f);
  }
  if (region === 'oracle') starWell(l, seed, put, shafts);
  if (region === 'lab') {
    stacks(l, seed, put, shafts);
    leaves(l, put);
  }
  if (region === 'crypt') alcoves(l, put);
  const seat = l.finalVault ? throneCell(l) : null;
  if (seat !== null) crown(l, seat, seed, put, shafts);
  for (const [variant, { i: cell }] of l.lanterns?.flags?.entries() ?? []) {
    windBanner(landscapeFrame(l, { cell, variant, yaw: -Math.PI / 2, span: 3, height: nth(l.ceil, cell) }, seed, put, shafts));
  }
  if (region === 'town' || region === 'bigroom') hall(l, region === 'town', seed, put, shafts);
  if (region === 'town' && journey) shopCords(l, journey.runSeed, put);
  chasms(l, seed, put, shafts, seat);
  waterways(l, region, seed, put, shafts);
  return shafts;
}
