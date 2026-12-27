import { MONSTER_TYPES } from '../../src/lib/creatures.ts';
import { TRAP_INFO } from '../../src/lib/names.ts';
import { MINIMAP_CELL_HEIGHT, MINIMAP_CELL_WIDTH, MINIMAP_COLUMNS, MINIMAP_ROWS, MINIMAP_PADDING } from '../../src/lib/hud.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { blaze, currentLocation, lantern, player } from '../../src/lib/state.ts';
import {
  CELL,
  LQ_BOG,
  LQ_DEEP,
  LQ_LAVA,
  LQ_WATER,
  MAP_HEIGHT,
  MAP_WIDTH,
  CELL_COUNT,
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
} from '../../src/lib/world.ts';
import { PLACES, gen, loadEnv } from './gen-places.ts';
import { swapGlobals } from './ui-cases.mjs';

const PROPS = ['fillStyle', 'shadowColor', 'shadowBlur', 'font', 'textAlign', 'textBaseline'],
  METHODS = ['clearRect', 'fillRect', 'fillText', 'beginPath', 'moveTo', 'lineTo', 'arc', 'closePath', 'fill', 'setTransform'];
/** 偽のキャンバスと描き手。描き手にしたことを log に1行ずつ書く（数は String のまま。丸めない） */
export function fakeCanvas() {
  const log = [],
    ctx = {},
    vals = {};
  let grads = 0;
  for (const p of PROPS)
    Object.defineProperty(ctx, p, {
      get: () => vals[p],
      set: (v) => {
        vals[p] = v;
        log.push(`${p}=${typeof v === 'string' || typeof v === 'number' ? String(v) : v.id}`);
      },
    });
  for (const m of METHODS) ctx[m] = (...a) => void log.push(`${m}(${a.map(String).join(',')})`);
  ctx.createRadialGradient = (...a) => {
    const id = `grad${++grads}`;
    log.push(`${id}=createRadialGradient(${a.map(String).join(',')})`);
    return { id, addColorStop: (o, c) => void log.push(`${id}.addColorStop(${o},${c})`) };
  };
  const canvas = { width: 300, height: 150, clientWidth: 382, getContext: (k) => (k === '2d' ? ctx : null) };
  return { canvas, ctx, log };
}

/** 四角で書いた文字の記録を、その文字を書いた記録 fillText(文字,x,y) に読み戻す（どのマスの、どの文字の四角にも合わない四角は、そのまま残す） */
export function readBars(log, bars) {
  const at = new Map();
  for (const [ch, rects] of Object.entries(bars))
    for (let r = 0; r < MINIMAP_ROWS; r++)
      for (let c = 0; c < MINIMAP_COLUMNS; c++) {
        const x = MINIMAP_PADDING + (c + 0.5) * MINIMAP_CELL_WIDTH,
          y = MINIMAP_PADDING + (r + 0.5) * MINIMAP_CELL_HEIGHT,
          lines = rects.map(([bx, by, w, h]) => `fillRect(${x + bx},${y + by},${w},${h})`);
        at.set(lines[0], [...(at.get(lines[0]) ?? []), { lines, text: `fillText(${ch},${x},${y})` }]);
      }
  const out = [];
  for (let k = 0; k < log.length; k++) {
    const hit = at.get(log[k])?.find(({ lines }) => lines.every((l, j) => log[k + j] === l));
    out.push(hit ? hit.text : log[k]);
    if (hit) k += hit.lines.length - 1;
  }
  return out;
}

/** seeds：drawMap の場合の数。canvas：fakeCanvas() の結果 */
export async function minimapCases(F, fake, seeds) {
  const env = await loadEnv(),
    out = [];
  const keep = {
    currentLocation: {
      level: currentLocation.level,
      monsters: currentLocation.monsters,
      explored: currentLocation.explored,
      mem: currentLocation.mem,
      visibleCellStamps: currentLocation.visibleCellStamps,
      fovStamp: currentLocation.fovStamp,
    },
    blaze: { fire: blaze.fire, burnt: blaze.burnt, cellFlag: blaze.cellFlag, fireLight: blaze.fireLight },
    player: { ...player },
    lantern: { ...lantern },
    lord: MONSTER_TYPES['lord'],
    X: MONSTER_TYPES['X'],
  };
  const win = { devicePixelRatio: 1 },
    restoreGlobals = swapGlobals({ window: win });
  try {
    // 画面の倍率（無い・小さい・3 を越える物も）
    for (const dpr of [undefined, 0, 0.5, 1, 1.25, 1.5, 2, 3, 4]) {
      fake.log.length = 0;
      win.devicePixelRatio = dpr;
      F.sizeMap();
      out.push(`sizeMap ${dpr} ${fake.canvas.width}x${fake.canvas.height} ${fake.log.join(' ')}`);
    }
    const trapKinds = Object.keys(TRAP_INFO);
    for (let s = 1; s <= seeds; s++) {
      const r = mulberry32(s * 69069 + 7),
        pick = (a) => a[Math.floor(r() * a.length)];
      const place = PLACES[(s * 5) % PLACES.length];
      const res = gen(env, (r() * 4294967296) >>> 0, place, 42 + s);
      if (res.lordType) MONSTER_TYPES['lord'] = res.lordType;
      if (res.beastType) MONSTER_TYPES['X'] = res.beastType;
      const D = res.level;
      currentLocation.level = D;
      // マスの中身を散らす（どの分かれ道も通るように）
      blaze.fire = new Float32Array(CELL_COUNT);
      blaze.burnt = new Uint8Array(CELL_COUNT);
      blaze.cellFlag = new Uint8Array(CELL_COUNT);
      blaze.fireLight = new Float32Array(CELL_COUNT);
      const floors = [],
        walls = [];
      for (let i = 0; i < CELL_COUNT; i++) (D.tile[i] === TILE_FLOOR ? floors : D.tile[i] === TILE_WALL ? walls : []).push(i);
      const surfs = [SF_ICE, SF_RUBBLE, SF_DEAD, SF_OBSIDIAN, SF_FOLIAGE, SF_FUNGFOR, SF_BRIM, SF_MUD, SF_HAY, SF_GRASS, SF_LUMEN, 0];
      const liqs = [LQ_DEEP, LQ_BOG, LQ_LAVA, LQ_WATER, 0];
      for (let k = 0; k < 400; k++) {
        const i = pick(floors),
          q = r();
        if (q < 0.3) D.surface[i] = pick(surfs);
        else if (q < 0.45) D.liquid[i] = pick(liqs);
        else if (q < 0.5) D.bridge[i] = 1;
        else if (q < 0.6) blaze.fire[i] = r() < 0.2 ? 0.04 : r() * 1.5;
        else if (q < 0.7) blaze.burnt[i] = 1;
        else if (q < 0.75) blaze.cellFlag[i] = r() < 0.7 ? 20 : 3;
        else if (q < 0.82) D.gas[i] = r() < 0.2 ? 0.07 : r() * 1.2;
        else if (q < 0.86) D.fixCell.set(i, { ch: pick(['&', '#', '!']), col: [r(), r(), r()] });
        else if (q < 0.9) D.decoCell.set(i, { ch: pick(['%', '=', '[']), col: [r(), r(), r()] });
        else if (q < 0.93) D.tile[i] = pick([TILE_PILLAR, TILE_CHASM, TILE_CRYSTAL]);
        else if (q < 0.96) {
          D.tile[i] = TILE_CRYSTAL;
          if (r() < 0.5) D.xtalCol.set(i, [r(), r(), r()]);
        } else blaze.fireLight[i] = r() * 2;
      }
      for (let k = 0; k < 40; k++) D.vein[pick(walls)] = r() < 0.5 ? 1 : 2;
      // 灰は、床でないマス（階段など）にも置く（灰の印は床のマスにだけ描く）
      for (let k = 0; k < 60; k++) blaze.burnt[Math.floor(r() * CELL_COUNT)] = 1;
      // 崩れた穴（newLevel がマスの数の配列を作る。無い階も通す）
      if (r() < 0.7) {
        D.pit = new Uint8Array(CELL_COUNT);
        for (let k = 0; k < 30; k++) D.pit[pick(floors)] = 1;
      } else delete D.pit;
      for (const d of D.doors) {
        d.o = r();
        if (r() < 0.3) d.gone = true;
      }
      // 床の物・罠・鉄格子・クモの巣
      for (let k = 0; k < 10; k++)
        D.items.push({ i: pick(floors), kind: 'rune', taken: r() < 0.2, rune: r() < 0.7 ? { uid: k, type: 'bolt' } : null });
      for (const t of D.traps) t.hidden = r() < 0.4;
      for (const type of trapKinds) if (r() < 0.6) D.traps.push({ i: pick(floors), type, hidden: r() < 0.3, used: false });
      if (r() < 0.6) D.gate = { cell: pick(floors), lever: pick(floors), ld: 0, open: r() < 0.5, o: 0, axis: 0 };
      else if (r() < 0.5) D.gate = null;
      for (let k = 0; k < 6; k++) D.webs.push({ i: pick(floors), ax: 0, gone: r() < 0.3 });
      // プレイヤー（マップの端も）
      const c = r() < 0.2 ? pick([0, MAP_WIDTH - 1, (MAP_HEIGHT - 1) * MAP_WIDTH, CELL_COUNT - 1, MAP_WIDTH * 3 + 2]) : pick(floors);
      Object.assign(player, {
        x: ((c % MAP_WIDTH) + r()) * CELL,
        z: (Math.floor(c / MAP_WIDTH) + r()) * CELL,
        yaw: (r() - 0.5) * 14,
      });
      Object.assign(lantern, { r: 1 + r() * 10, k: r() * 1.5 });
      // 見たマス・今見えているマス・覚えた色
      currentLocation.explored = new Uint8Array(CELL_COUNT);
      currentLocation.mem = new Float32Array(CELL_COUNT * 3);
      currentLocation.visibleCellStamps = new Uint32Array(CELL_COUNT);
      currentLocation.fovStamp = 1 + Math.floor(r() * 50);
      const mode = s % 3,
        pcx = player.x / CELL,
        pcz = player.z / CELL;
      for (let i = 0; i < CELL_COUNT; i++) {
        const near = Math.hypot((i % MAP_WIDTH) - pcx, Math.floor(i / MAP_WIDTH) - pcz) < 12;
        if (mode === 0 || (mode === 1 && r() < 0.6) || (mode === 2 && near)) currentLocation.explored[i] = 1;
        if (near && r() < 0.8) currentLocation.visibleCellStamps[i] = currentLocation.fovStamp;
        else if (r() < 0.1) currentLocation.visibleCellStamps[i] = currentLocation.fovStamp - 1;
        if (r() < 0.7) for (let k = 0; k < 3; k++) currentLocation.mem[i * 3 + k] = r() * 2;
      }
      // 生き物
      const kinds = Object.keys(MONSTER_TYPES).filter((k) => MONSTER_TYPES[k] && !MONSTER_TYPES[k].dummy),
        ghosts = kinds.filter((k) => MONSTER_TYPES[k].invisible);
      currentLocation.monsters = Array.from({ length: Math.floor(r() * 16) }, () => {
        const key = r() < 0.2 && ghosts.length ? pick(ghosts) : pick(kinds),
          far = r() < 0.3;
        const x = far ? r() * MAP_WIDTH * CELL : player.x + (r() - 0.5) * 14,
          z = far ? r() * MAP_HEIGHT * CELL : player.z + (r() - 0.5) * 14;
        return {
          key,
          ty: MONSTER_TYPES[key],
          x,
          z,
          cx: Math.floor(x / CELL),
          cz: Math.floor(z / CELL),
          visible: r() < 0.6,
          hidden: r() < 0.15,
        };
      });
      fake.log.length = 0;
      F.drawMap();
      out.push(`drawMap ${s}\n${readBars(fake.log, F.BARS).join('\n')}\nmem ${Array.from(currentLocation.mem).join(',')}`);
    }
  } finally {
    restoreGlobals();
    Object.assign(currentLocation, keep.currentLocation);
    Object.assign(blaze, keep.blaze);
    Object.assign(player, keep.player);
    Object.assign(lantern, keep.lantern);
    for (const k of ['lord', 'X'])
      if (keep[k]) MONSTER_TYPES[k] = keep[k];
      else delete MONSTER_TYPES[k];
  }
  return out.join('\n');
}
