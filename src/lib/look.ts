import { surfaced } from './aim.ts';
import { mobInView } from './cover.ts';
import { hostile } from './monsters.ts';
import { inFormation } from './cave-forms.ts';
import { lookup, must, nth } from './array.ts';
import { clearLook } from './status.ts';
import { guardedNow } from './altars.ts';
import { emberLine, noteLine } from './echo.ts';
import type { Door, Fixture, Item, Trap } from './generate.ts';
import { tallAt } from './ground.ts';
import { say } from './lang.ts';
import { ceilAt } from './lightmap.ts';
import { trades, type Trade, workshops } from './workshops.ts';
import { lights, type Light } from './lanterns.ts';
import { foretold } from './legend.ts';
import { libraryIndex } from './library.ts';
import { CROSSING_SECONDS } from './circles.ts';
import { DECO_K, DECO_NAMES, FIX_NAMES, TRAP_INFO, lookLine, lookName } from './names.ts';
import { BRANCH_OMEN, REALM_OMEN, SPECIAL_OMEN, STRATUM_OMEN, bypassedStop, omenOf, stairsGuarded } from './omens.ts';
import type { Grave } from './progress.ts';
import { RUNE_DEF, runeColor, thingLabel, runeTraits, traitName } from './runes.ts';
import {
  currentLevel,
  type HereEmber,
  type HereNote,
  type Mob,
  adventure,
  blaze,
  clock,
  graphics,
  currentLocation,
  onlineState,
  player,
  ui,
} from './state.ts';
import {
  BRANCHES,
  CELL,
  LQ_BOG,
  LQ_DEEP,
  LQ_LAVA,
  LQ_WATER,
  MAP_HEIGHT,
  MAP_WIDTH,
  REALMS,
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
  PILLAR_RADIUS,
  pillarHeight,
  TILE_PILLAR,
  TILE_WALL,
  TILE_CRYSTAL,
  VEIN_COL,
  VEIN_NAME,
  cellCenter,
} from './world.ts';

/** 見ている物（k が種類。壁などはマス i、壁は手前のマス prev も） */
type Hit = (
  | { k: 'ph' | 'web' | 'gate' | 'lever' | 'gas' }
  | { k: 'm'; m: Mob }
  | { k: 'f'; f: Fixture }
  | { k: 'd' | 'dg'; d: Door }
  | { k: 'trap'; tr: Trap }
  | { k: 'item'; it: Item }
  | { k: 'flag'; lit: boolean }
  | { k: 'lantern'; light: Light }
  | { k: 'shop'; trade: Trade }
  | { k: 'ember'; e: HereEmber }
  | { k: 'note'; n: HereNote }
  | { k: 'wall'; i: number; prev: number; distance: number }
  | { k: 'xtal' | 'pillar' | 'deco' | 'floor' | 'chasm' | 'ceil'; i: number }
) & { i?: number };
/** まだ何も見ていない（型を Hit | null にするため。球に当てる処理の中で入れ替わる） */
const noHit = (): Hit | null => null;

// 足元を見る時や戦闘の最中は、手前を横切る飾りの長い説明で道や予兆を隠さない。
// 見えていない敵の接近で表示が変わらないよう、目の前の相手だけを調べる。
function keepPathClear(): boolean {
  if (Math.hypot(player.vx, player.vz) > 1.8) return true;
  return currentLocation.monsters.some(
    (m) => m.noticed && !m.sleep && hostile(m) && surfaced(m) && Math.hypot(m.x - player.x, m.z - player.z) < 18 && mobInView(m),
  );
}
const scenery = new Set(['brazier', 'crystal', 'lamp', 'fungus', 'abyss', 'fall', 'spring', 'orb', 'well', 'firefly', 'sun']);

function oracleSeat(i: number | undefined): string | undefined {
  if (currentLocation.inter?.key !== 'oracle' || i === undefined) return;
  const seat = currentLocation.events.find((e) => e.type === 'oracle' && e.cell === i);
  if (seat?.type !== 'oracle') return;
  return lookLine(
    '?',
    [0.78, 0.9, 1],
    say('神託の座'),
    seat.done ? say('伝説の品の行方は年代記に。脇道の入口にはその印が灯る。') : say('水の縁まで近づくと、巻物が伝説の品の行方を告げる。'),
  );
}

function stairDescription(): string | null {
  const stop = bypassedStop();
  if (stop) return say`降りると${stop}を通り過ぎる。立ち寄るなら上り階段へ`;
  const st = omenOf()?.stairs;
  if (!st) return null;
  if (st.kind === 'branch') {
    const hint = lookup(BRANCH_OMEN, st.key).look;
    return st.strong ? say`奥から、主の気配が濃く漂ってくる。${hint}` : hint;
  }
  return st.kind === 'special' ? lookup(SPECIAL_OMEN, st.key).look : lookup(STRATUM_OMEN, st.key).look;
}

// 視界の計算は 0.1 秒おき。攻撃や足音、扉の動きはその間にも起きる。
// 新しい説明は次に視線を確かめてから出す。ここでは見えていた内容を消すだけにする。
export function expireLook(): void {
  const m = ui.aimMon;
  if (m && (!subjectInView(m) || m.hidden)) ui.aimMon = null;
  if (!ui.lookChanged?.()) return;
  if (ui.lookHTML && ui.lookHTML !== ui.lookPend) return; // 同じ欄に転移の進み具合が出ている
  const aimed = ui.aimMon;
  clearLook();
  ui.aimMon = aimed; // まだ正面にいる敵の光は保つ
}

function subjectInView(m: Mob): boolean {
  return !!m.visible && !m.dead && !m.drawHide && m.down === undefined;
}

function shownHP(m: Mob): number | null {
  if (m.hidden || m.ty.critter || !((m.hp ?? NaN) < (m.maxHp ?? NaN))) return null;
  return Math.max(0, Math.ceil(m.hp ?? 0));
}

function mood(m: Mob, hp: number | null) {
  if (m.hidden) return 'scroll';
  if (m.ty.critter) return (m.flee ?? 0) > 0 ? 'flee' : 'quiet';
  if (hp === null && m.ty.beast) return m.sleep ? 'sleep' : 'watch';
  if (hp === null && m.ty.peaceful) return 'peaceful';
  if (m.sleep) return 'sleep';
  if (m.noticed) return 'alert';
  return hp === null && (m.aware ?? 0) > 0.35 ? 'wary' : 'quiet';
}

function watchMonster(m: Mob) {
  const { ty, maxHp } = m,
    hp = shownHP(m),
    state = mood(m, hp);
  return () => !subjectInView(m) || m.ty !== ty || hp !== shownHP(m) || (hp !== null && m.maxHp !== maxHp) || state !== mood(m, hp);
}
const shut = (d: Door) => !d.gone && d.o < 0.05;

/** 見た時の説明：見ている物を調べ、0.5秒見続けたら説明を出す（探索が始まる前と、階を移る途中は消す） */
export function look(): void {
  if (!ui.started || currentLocation.transition) return clearLook();
  ui.aimMon = null;
  ui.lookChanged = null;
  const cp = Math.cos(player.pitch),
    dx = -Math.sin(player.yaw) * cp,
    dy = Math.sin(player.pitch),
    dz = -Math.cos(player.yaw) * cp;
  const ox = graphics.camera.position.x,
    oy = graphics.camera.position.y,
    oz = graphics.camera.position.z;
  let best = noHit(),
    bt = 18;
  const sph = (cx: number, cy: number, cz: number, r: number, res: Hit) => {
    const lx = cx - ox,
      ly = cy - oy,
      lz = cz - oz,
      tc = lx * dx + ly * dy + lz * dz;
    if (tc < 0) return;
    const d2 = lx * lx + ly * ly + lz * lz - tc * tc;
    if (d2 > r * r) return;
    const tt = tc - Math.sqrt(r * r - d2);
    if (tt < bt) {
      bt = tt;
      best = res;
    }
  };
  for (const m of currentLocation.monsters) {
    if (m.dead || m.drawHide || m.down !== undefined) continue;
    const s = m.ty.scale;
    if (m.ty.invisible && !m.visible) {
      const i = m.cz * MAP_WIDTH + m.cx,
        d = Math.hypot(m.x - ox, m.z - oz);
      if (d < 6 && currentLocation.visibleCellStamps[i] === currentLocation.fovStamp && (d <= 3 || !tallAt(i)))
        sph(m.x, (m.y ?? NaN) + 1.1, m.z, 0.6, { k: 'ph' });
      continue;
    }
    if (!m.visible) continue;
    // 水際だけでなく、水面から高く出ている額に合わせた時にも同じ主を読む。
    if (m.ty.form === 'deepkraken') sph(m.x, m.y + 1.52 * s, m.z, 0.55 * s, { k: 'm', m });
    // 飛ぶ物（吸血コウモリ）は、体の真ん中（m.y）を中心に、攻撃が当たる球と同じ大きさにする（広げた翼の先まで、当たる所なら説明も出る）
    if (m.ty.flier) sph(m.x, must(m.y, '足もとの高さ y'), m.z, 0.42 + 0.35 * s, { k: 'm', m });
    else sph(m.x, must(m.y, '足もとの高さ y') + (m.ty.form === 'eel' ? 0.6 : m.ty.fl ? 0.3 : 0.9 * s), m.z, 0.6 * s, { k: 'm', m });
  }
  for (const f of currentLocation.fixtures) {
    if (!FIX_NAMES[f.type] && f.type !== 'bstairs' && f.type !== 'portal') continue;
    const L = currentLevel().lights[f.li];
    if (f.type === 'torch') {
      sph((f.wx ?? NaN) + (f.nx ?? NaN) * 0.15, 2.0, (f.wz ?? NaN) + (f.nz ?? NaN) * 0.15, 0.35, { k: 'f', f });
      continue;
    }
    const fy =
      f.type === 'fall'
        ? (ceilAt(f.x, f.z) ?? NaN) * 0.5
        : f.type === 'crater'
          ? 0.2
          : f.type === 'spring'
            ? 1.3
            : f.type === 'orb'
              ? 1.4
              : f.type === 'well'
                ? 1.6
                : f.type === 'firefly'
                  ? 1.5
                  : f.type === 'sun'
                    ? 1.6
                    : f.type === 'bloodwort'
                      ? 0.9
                      : f.type === 'vent'
                        ? 0.2
                        : f.type === 'brazier'
                          ? 0.9
                          : f.type === 'stairs'
                            ? 1.3
                            : f.type === 'rune'
                              ? 0.3
                              : f.type === 'fungus'
                                ? 0.3
                                : L
                                  ? L.y
                                  : 1.2;
    sph(f.x, fy, f.z, f.type === 'stairs' ? 0.9 : f.type === 'rune' ? 1.2 : f.type === 'abyss' ? 1.0 : 0.5, { k: 'f', f });
  }
  for (const d of currentLevel().doors) {
    if (d.gone) sph(d.bx, 0.4, d.bz, 0.8, { k: 'dg', d });
    else if (d.o < 0.5) sph(d.bx, 1.4, d.bz, 1.0, { k: 'd', d });
  }
  for (const w of currentLevel().webs || []) {
    if (w.gone) continue;
    const [wx, wz] = cellCenter(w.i);
    sph(wx, 1.3, wz, 0.75, { k: 'web' });
  }
  for (const tr of currentLevel().traps || []) {
    if (tr.hidden) continue;
    const [tx3, tz3] = cellCenter(tr.i);
    sph(tx3, 0.15, tz3, 0.5, { k: 'trap', tr });
  }
  for (const it of currentLevel().items || []) {
    if (it.taken) continue;
    const [ix3, iz3] = cellCenter(it.i);
    sph(ix3, 0.55, iz3, 0.4, { k: 'item', it });
  }
  if (currentLevel().stratum?.k === 'town')
    for (const { kind, cell } of workshops(currentLevel(), adventure.runSeed)) {
      if (adventure.runState.trades?.includes(kind) || currentLocation.visibleCellStamps[cell] !== currentLocation.fovStamp) continue;
      const [x, z] = cellCenter(cell);
      sph(x, 1.18, z, 0.82, { k: 'shop', trade: kind });
    }
  const lamps = currentLevel().lanterns;
  if (lamps)
    for (const { i, light } of lamps.stands) {
      const [x, z] = cellCenter(i);
      if (currentLocation.visibleCellStamps[i] === currentLocation.fovStamp) sph(x, 1, z, 0.64, { k: 'lantern', light });
    }
  if (lamps?.flags && best?.k !== 'm')
    for (const { i, lit } of lamps.flags) {
      if (currentLocation.visibleCellStamps[i] !== currentLocation.fovStamp) continue;
      const [x, z] = cellCenter(i);
      const hit = { k: 'flag' as const, lit };
      sph(x, 3.18, z, 0.91, hit);
      sph(x, 0.32, z, 1.1, hit);
    }
  for (const e of onlineState.embers) sph(e.x, 0.45, e.z, 0.45, { k: 'ember', e });
  if (currentLevel().gate) {
    const [gx, gz] = cellCenter(must(currentLevel().gate, '鉄格子 gate').cell);
    if (must(currentLevel().gate, '鉄格子 gate').o < 0.7) sph(gx, 1.4, gz, 0.95, { k: 'gate' });
    // レバーは、台座から右へ柄が伸び、先の玉が上（引いた後は下）にある。台座と玉の真ん中に球を置き、両方を覆う
    const G2 = must(currentLevel().gate, '鉄格子 gate'),
      [lx, lz] = cellCenter(G2.lever),
      [rx, rz] = [-G2.ld[1], G2.ld[0]];
    sph(lx + G2.ld[0] * 0.9 + rx * 0.18, 1.3 + (G2.open ? -0.24 : 0.24), lz + G2.ld[1] * 0.9 + rz * 0.18, 0.5, { k: 'lever' });
  }
  let gasSeen = false;
  let prevI = -1;
  for (let t = 0.1; t < bt; t += 0.08) {
    const x = ox + dx * t,
      y = oy + dy * t,
      z = oz + dz * t,
      cx = Math.floor(x / CELL),
      cz = Math.floor(z / CELL);
    if (cx < 0 || cz < 0 || cx >= MAP_WIDTH || cz >= MAP_HEIGHT) break;
    const i = cz * MAP_WIDTH + cx,
      tt = currentLevel().tile[i],
      ccx = (cx + 0.5) * CELL,
      ccz = (cz + 0.5) * CELL,
      pv = prevI;
    if (tt !== TILE_WALL) prevI = i;
    if (t < 8 && y < 2 && (currentLevel().gas[i] ?? NaN) > 0.25) gasSeen = true;
    if (tt === TILE_WALL) {
      best = { k: 'wall', i, prev: pv, distance: t };
      break;
    }
    if (tt === TILE_CRYSTAL && y < 3.6) {
      best = { k: 'xtal', i };
      break;
    }
    if (
      tt === TILE_PILLAR &&
      Math.hypot(x - ccx, z - ccz) < PILLAR_RADIUS &&
      y <= pillarHeight(currentLevel().ceil[i] ?? 0, !!currentLevel().vaultCell[i])
    ) {
      best = { k: 'pillar', i };
      break;
    }
    const sr = currentLevel().solid.get(i);
    if (sr && y < 2.3 && Math.hypot(x - ccx, z - ccz) < sr) {
      best = { k: 'deco', i };
      break;
    }
    if (tt === TILE_CHASM) {
      if (currentLevel().pit && must(currentLevel().pit, '崩れた穴 pit')[i]) {
        if (y < 0.06) {
          best = { k: 'floor', i };
          break;
        }
      } else if (y < -1) {
        best = { k: 'chasm', i };
        break;
      }
    } else if (y < 0.06) {
      best = { k: 'floor', i };
      break;
    }
    if (y > (currentLevel().ceil[i] ?? NaN)) {
      best = { k: 'ceil', i };
      break;
    }
  }
  if (gasSeen && (!best || best.k === 'floor' || best.k === 'wall' || best.k === 'ceil')) best = { k: 'gas' };
  // 足元の書き置きは、床を見ていなくても出す（敵・物・残り火・罠を見ている時は、そちら）
  if (onlineState.nearbyNote && !(best && ['m', 'item', 'lantern', 'flag', 'shop', 'ember', 'trap'].includes(best.k)))
    best = { k: 'note', n: onlineState.nearbyNote };
  let h = '',
    lightName = '';
  if (best) {
    const i = best.i;
    if (best.k === 'm') {
      if (!best.m.hidden) ui.aimMon = best.m;
      ui.lookChanged = watchMonster(best.m);
    }
    if (best.k === 'd') {
      const door = best.d;
      ui.lookChanged = () => !shut(door);
    }
    switch (best.k) {
      case 'shop': {
        const t = trades[best.trade];
        h = lookLine(t.rune, t.color, say(t.name), say(t.hint));
        break;
      }
      case 'flag':
        h = lookLine(
          'ᛊ',
          [1, 0.79, 0.4],
          say('風の旗'),
          best.lit ? say('旗はもう鳴りやんだ') : say('輪に転がり込むと、すぐまた転がれる。二本で伝承 +1'),
        );
        break;
      case 'lantern': {
        const d = lights[best.light];
        if (!lamps?.chosen) lightName = lookName(d.rune, d.color, d.name);
        if (keepPathClear()) {
          h = lightName;
          break;
        }
        const hint = lamps?.chosen
          ? lamps.chosen !== best.light
            ? say('この階では、もう灯を選んだ')
            : lamps.spent
              ? say('灯が消えている')
              : say(d.hint)
          : say(d.hint);
        h = lookLine(d.rune, d.color, d.name, hint);
        if (!lamps?.chosen)
          h +=
            '<br><small>' +
            (lamps?.stands.length === 2 ? say('触れて選ぶ　この階で一つだけ') : say('触れると、この階で力を借りる')) +
            '</small>';
        break;
      }
      case 'item': {
        if (best.it.forge) {
          h = lookLine('T', [0.7, 0.85, 1.0], say('鍛えの祭壇'), say('今持っている武器を、ひとつ鍛えられる（特性を上げる、または足す）'));
          break;
        }
        if (best.it.kind === 'grave') {
          const g: Partial<Grave> = best.it.g || {};
          h = lookLine(
            '+',
            [0.78, 0.78, 0.9],
            say('先人の墓'),
            say`深度${g.depth}で、${g.cause || '何か'}に倒れた。${thingLabel(must(best.it.rune, '墓のルーン'))}が眠っている`,
          );
          break;
        }
        if (best.it.kind === 'spring') {
          h = lookLine(
            '~',
            [0.5, 0.9, 1],
            say('癒しの泉'),
            best.it.taken ? say('もう光は残っていない') : say('触れると、傷がすっかり癒える。一度だけ'),
          );
          break;
        }
        if (best.it.guardG !== undefined && guardedNow(best.it)) {
          h = best.it.elitePrize
            ? lookLine('*', [1, 0.5, 0.35], say('守られた宝'), say('強いものが守っている。番人を倒せば、手に取れる'))
            : lookLine(
                '_',
                [0.6, 0.55, 0.65],
                say('眠っている祭壇'),
                say('光はまだ眠っている。この部屋に巣くうものを退ければ、灯るだろう'),
              );
          break;
        }
        const ru = best.it.rune;
        if (!ru) break;
        if (best.it.opt === 'open') {
          h = lookLine('{', [1, 0.9, 0.6], best.it.label, say('空の枠が開けられる所。祭壇と同じく、選んで決める'));
          break;
        }
        if (best.it.opt === 'heal') {
          h = lookLine('+', [1, 0.55, 0.6], say('癒しの光'), say('傷が大きく癒える。祭壇の前で、数字キーで選ぶ'));
          break;
        }
        if (best.it.vault) {
          const d = lookup(RUNE_DEF, ru.type),
            trs = runeTraits(ru);
          h = lookLine(
            d.ch,
            runeColor(ru),
            thingLabel(ru) + say('（宝物庫の宝）'),
            say(String(d.desc)) +
              (trs.length ? say('。特性：') + trs.map((t) => `${traitName(ru.type, t)} Lv${t.lv}`).join(say('・')) : '') +
              say('。') +
              (best.it.ev === 'guard' ? say('周りの石像が、こちらを見ている気がする') : say('頭上の天井に、深いひびが走っている')),
          );
          break;
        }
        const d = lookup(RUNE_DEF, ru.type),
          trs = runeTraits(ru);
        h = lookLine(
          d.ch,
          runeColor(ru),
          thingLabel(ru),
          say(String(d.desc)) +
            (trs.length ? say('。特性：') + trs.map((t) => `${traitName(ru.type, t)} Lv${t.lv}`).join(say('・')) : '') +
            (best.it.grp ? say('。ひとつ手に取ると、残りは消える') : ''),
        );
        break;
      }
      case 'ember':
        h = emberLine(best.e);
        break;
      case 'note':
        h = noteLine(best.n);
        break;
      case 'trap': {
        const inf = lookup(TRAP_INFO, best.tr.type),
          c = inf[1];
        h = lookLine(
          '^',
          [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255],
          say`${inf[0]}罠${best.tr.used ? '（作動済み）' : ''}`,
          inf[2],
        );
        break;
      }
      case 'gate': {
        const pr = (currentLevel().items || []).find((o) => o.vault && !o.taken);
        h = lookLine(
          '#',
          [0.75, 0.72, 0.8],
          say('鉄格子'),
          say('固く閉ざされている。どこかに開ける仕掛けがあるはずだ') +
            (pr ? (pr.ev === 'guard' ? say('。奥で、石像の目がかすかに光っている') : say('。奥の天井に、大きなひびが走っている')) : ''),
        );
        break;
      }
      case 'lever':
        h = lookLine(
          '/',
          [1.0, 0.85, 0.5],
          say('壁のレバー'),
          must(currentLevel().gate, '鉄格子 gate').open ? say('もう引かれている') : say('古いレバー。触れれば、引けそうだ'),
        );
        break;
      case 'web':
        h = lookLine('%', [0.85, 0.8, 1.0], say('クモの巣'), say('光る糸が張りめぐらされている。触れると、巣の主に伝わる'));
        break;
      case 'ph':
        h = lookLine('?', [0.7, 0.8, 1.0], say('空気の揺らぎ'), say('人の形をした何かが、見えないままそこにいる'));
        break;
      case 'm': {
        const m = best.m,
          hp = shownHP(m),
          state = mood(m, hp);
        if (state === 'scroll') {
          h = lookLine('?', [1.0, 0.82, 0.42], say('浮遊する巻物'), say('ゆっくりと宙に浮かんでいる……よく見ると、わずかに震えている'));
          break;
        }
        if (m.ty.critter) {
          h = lookLine(m.ty.ch, m.ty.col, say`${m.ty.name}（${m.ty.ch}）`, state === 'flee' ? say('驚いて逃げている') : m.ty.verb);
          break;
        }
        if (hp !== null) {
          const st2 =
            state === 'sleep' ? say('眠っている') : state === 'alert' ? say('こちらに気づいている') : say('こちらに気づいていない');
          h = lookLine(m.ty.ch, m.ty.col, say`${m.ty.name}（${m.ty.ch}）`, say`${st2}　体力 ${hp}/${m.maxHp}`);
          break;
        }
        if (m.ty.beast) {
          h = lookLine('X', m.ty.col, m.ty.name, state === 'sleep' ? say`眠っている。${m.ty.lore}` : say`こちらを見ている。${m.ty.lore}`);
          break;
        }
        const st =
          state === 'peaceful'
            ? say('穏やかにこちらを見ている')
            : state === 'sleep'
              ? say('眠っている')
              : state === 'alert'
                ? say('こちらに気づいている')
                : state === 'wary'
                  ? say('辺りを警戒している')
                  : say('こちらに気づいていない');
        h = lookLine(m.ty.ch, m.ty.col, say`${m.ty.name}（${m.ty.ch}）`, `${st}`);
        break;
      }
      case 'f': {
        if (best.f.type === 'relic') {
          const seat = oracleSeat(Math.floor(best.f.x / CELL) + Math.floor(best.f.z / CELL) * MAP_WIDTH);
          if (seat) {
            h = seat;
            break;
          }
        }
        if (
          best.f.type === 'relic' &&
          currentLevel().gate &&
          must(currentLevel().gate, '鉄格子 gate').heir &&
          Math.hypot(best.f.x - player.x, best.f.z - player.z) < 30
        ) {
          const rr = nth(currentLevel().roomOf, Math.floor(best.f.z / CELL) * MAP_WIDTH + Math.floor(best.f.x / CELL));
          if (
            rr >= 0 &&
            nth(currentLevel().rooms, rr).kindMsg &&
            must(nth(currentLevel().rooms, rr).kindMsg, '部屋の伝言 kindMsg').includes('鉄格子の奥')
          ) {
            h = lookLine(
              '_',
              best.f.col,
              must(currentLevel().gate, '鉄格子 gate').heir,
              say('台座の上で、静かに光っている。年代記に記された王のものだ'),
            );
            break;
          }
        }
        if (best.f.type === 'bstairs') {
          const { key } = must(currentLevel().bstairs, '支道の階段 bstairs');
          const relic = foretold(key);
          h = lookLine(
            '>',
            best.f.col,
            say`${lookup(BRANCHES, key).name}への階段`,
            relic
              ? relic.ch + ' ' + say`神託の示した${relic.name}が、この道の先にある。`
              : say`本道を外れて、脇道へと続く下り階段。${lookup(BRANCH_OMEN, key).look}`,
          );
          break;
        }
        if (best.f.type === 'portal') {
          h = lookLine(
            '0',
            best.f.col,
            say('揺らめく門'),
            say`門の向こうに、${lookup(REALMS, must(currentLevel().portal, '異界の門 portal').key).name}が揺らいで見える。${lookup(REALM_OMEN, must(currentLevel().portal, '異界の門 portal').key).look}`,
          );
          break;
        }
        if (best.f.type === 'stairs' && stairsGuarded()) {
          h = lookLine(
            '>',
            [1, 0.55, 0.6],
            say('封じられた下り階段'),
            say('見えない封が下りを阻んでいる。控えの間に潜むものを退ければ、解けるだろう'),
          );
          break;
        }
        if (best.f.type === 'stairs') {
          const look = stairDescription();
          if (look) {
            h = lookLine('>', best.f.col, say('下り階段'), look);
            break;
          }
        }
        if (best.f.type === 'tele' && currentLevel().reflection) {
          const i = Math.floor(best.f.z / CELL) * MAP_WIDTH + Math.floor(best.f.x / CELL);
          h = lookLine(
            'ᛞ',
            best.f.col,
            '星渡りの陣',
            i === currentLevel().reflection?.a ? '立ち止まると、星の道の分かれ目へ戻る' : '立ち止まると、神託の泉へ渡る',
          );
          break;
        }
        if (best.f.type === 'tele' && currentLocation.realm?.key === 'lab') {
          const i = Math.floor(best.f.z / CELL) * MAP_WIDTH + Math.floor(best.f.x / CELL);
          if (libraryIndex(currentLevel()).shortcut.has(i)) {
            h = lookLine('*', best.f.col, '転移の魔法陣', '中で立ち止まると、階段に近い方の陣へ飛ぶ');
            break;
          }
        }
        if (scenery.has(best.f.type) && keepPathClear()) break;
        const n = lookup(FIX_NAMES, best.f.type);
        h = lookLine(n[0], best.f.col, n[1], n[2]);
        break;
      }
      case 'd':
        if (!shut(best.d)) break;
        h =
          currentLocation.realm?.key === 'lab' && libraryIndex(currentLevel()).doors.has(best.d)
            ? lookLine('+', [1, 0.77, 0.38], '本の印の扉', '近づけば開く。紙片から浮かぶ字は階段の方へ流れる')
            : lookLine('+', [0.95, 0.66, 0.38], say('木の扉'), say('閉ざされている。近づけば開く'));
        break;
      case 'dg':
        h = lookLine(':', [0.45, 0.38, 0.34], say('焼け落ちた扉の跡'), say('黒く焦げた枠だけが残っている'));
        break;
      case 'wall': {
        if (best.prev >= 0) {
          const ddx = ((i ?? NaN) % MAP_WIDTH) - (best.prev % MAP_WIDTH),
            ddz = (((i ?? NaN) / MAP_WIDTH) | 0) - ((best.prev / MAP_WIDTH) | 0),
            fi = [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ].findIndex((d) => d[0] === ddx && d[1] === ddz),
            eg = fi >= 0 && currentLevel().engr.get(best.prev * 4 + fi);
          const eg2 = eg && eg.skip ? currentLevel().engr.get(eg.mi * 4 + fi) : eg;
          if (eg2) {
            h = lookLine('#', [1.0, 0.86, 0.6], say('壁の彫刻'), eg2.text);
            break;
          }
        }
        // 正面の遠い松明や鉱脈は道しるべ。近づいた時にだけ説明を読み、彫刻は遠くからでも読めるようにする。
        if (best.distance > CELL * 3) break;
        const fx = currentLevel().fixCell.get(must(i, 'マス i'));
        if (fx) {
          h = lookLine('#', [1.0, 0.72, 0.32], say('壁掛け松明'), say('壁に据えられた松明が、琥珀色の光を投げかけている'));
          break;
        }
        const ve = currentLevel().vein[must(i, 'マス i')];
        if (ve) {
          h = lookLine(
            ve === 1 ? '$' : '*',
            VEIN_COL[ve],
            say`${VEIN_NAME[ve]}の鉱脈`,
            say`${must(currentLevel().rock, '岩 rock').name}の中を${VEIN_NAME[ve]}の鉱脈が走り、光を受けてきらめいている`,
          );
          break;
        }
        // ただの壁・床・天井は、何も出さない（いつも真ん中に出ていると、敵や物の説明が目に入らなくなる）
        break;
      }
      case 'gas':
        h = lookLine('~', [0.6, 0.9, 0.3], say('沼のガス'), say('鼻をつく臭気が低く漂っている。火気は禁物だ'));
        break;
      case 'xtal': {
        const xc = currentLevel().xtalCol.get(must(i, 'マス i')) || [0.6, 0.85, 1.0];
        const f = currentLevel().formation;
        h =
          inFormation(f, must(i, 'マス i')) && f.kind === 'rift'
            ? lookLine('#', xc, say('氷河の門'), say('氷の上では急に止まれない。橋の手前で速度を落とそう'))
            : lookLine('#', xc, say('結晶'), say('透き通った結晶が、内側から淡い光を放っている'));
        break;
      }
      case 'pillar': {
        if (keepPathClear()) break;
        const f = currentLevel().formation;
        const kind = inFormation(f, must(i, 'マス i')) ? f.kind : undefined;
        if (kind === 'ribs') h = lookLine('Y', [1, 0.81, 0.56], say('巨獣の肋骨'), say('頭上に連なる肋骨。くぐって進むか、外側を回れる'));
        else if (kind === 'spindle')
          h = lookLine(
            'X',
            [0.88, 0.75, 1],
            say('糸巻き柱'),
            f?.shape === 1 ? say('糸は二手に分かれ、左右の橋を支えている') : say('糸をたどると、裂け目の真ん中に一本の橋がある'),
          );
        else if (kind === 'meander')
          h = lookLine('ᛊ', [0.32, 1, 0.69], say('蛇の鱗柱'), say('浅瀬は蛇の通り道だ。柱の間に乾いた足場がある'));
        else h = lookLine('0', [0.8, 0.78, 1.0], say('石柱'), say('縦に連なる石が天井を支えている'));
        break;
      }
      case 'deco': {
        const seat = oracleSeat(i);
        if (seat) {
          h = seat;
          break;
        }
        const dc = currentLevel().decoCell.get(must(i, 'マス i'));
        if (dc && dc.ch === '+') {
          if (must(i, 'マス i') % 3 === 0) {
            const ru = nth(
              must(adventure.history, '年代記 HIST').rulers,
              must(i, 'マス i') % must(adventure.history, '年代記 HIST').rulers.length,
            );
            h = lookLine('+', dc.col, say`${ru.title}${ru.name}の墓`, say('R.I.P. の下に、王の名が刻まれている'));
          } else
            h = lookLine('+', dc.col, say`${must(adventure.history, '年代記 HIST').civ.name}の民の墓`, say('名前は風化して、もう読めない'));
          break;
        }
        if (dc && dc.k === 'colossus') {
          const ru = nth(
            must(adventure.history, '年代記 HIST').rulers,
            must(i, 'マス i') % must(adventure.history, '年代記 HIST').rulers.length,
          );
          h = lookLine('&', dc.col, say`${ru.title}${ru.name}の巨像`, say('その眼だけが、まだ光を宿している'));
          break;
        }
        const n = dc && ((dc.k && DECO_K[dc.k]) || DECO_NAMES[dc.ch]);
        if (n) h = lookLine(n[0], must(dc, '飾り dc').col, n[1], n[2]);
        else h = lookLine('_', [1.0, 0.82, 0.42], say('祭壇'), say('石を積み上げた祭壇'));
        break;
      }
      case 'chasm':
        h = lookLine(':', [0.6, 0.4, 1.0], say('裂け目'), say('底知れぬ闇。遥か下で燃える火が見える'));
        break;
      case 'floor': {
        const lq = currentLevel().liquid[must(i, 'マス i')],
          sf = currentLevel().surface[must(i, 'マス i')],
          dc = currentLevel().decoCell.get(must(i, 'マス i'));
        if ((blaze.fire[must(i, 'マス i')] ?? NaN) > 0.05)
          h = lookLine('^', [1.0, 0.55, 0.2], say('炎'), say('燃え移った炎が、隣の草へと広がっていく'));
        else if (currentLevel().pit && must(currentLevel().pit, '崩れた穴 pit')[must(i, 'マス i')])
          h = lookLine(':', [1.0, 0.55, 0.3], say('崩落した穴'), say('遥か下に、次の階層の光が見える。飛び込めば落ちていける'));
        else if (blaze.burnt[must(i, 'マス i')] && !currentLevel().liquid[must(i, 'マス i')])
          h = lookLine(',', [0.6, 0.55, 0.55], say('灰'), say('燃え尽きた草の名残'));
        else if (currentLevel().bridge[must(i, 'マス i')] === 1)
          h = currentLocation.bridgeSteps.has(must(i, 'マス i'))
            ? lookLine('=', [0.4, 0.93, 1.0], say('吊り橋'), say('踏んだ板に文字の灯が残る。地図の三本線が来た道だ'))
            : lookLine('=', [0.75, 0.55, 0.35], say('吊り橋'), say('板の隙間から、足元の深淵が覗いている'));
        else if (currentLevel().bridge[must(i, 'マス i')] === 2)
          h = lookLine('=', [0.7, 0.7, 0.85], say('石橋'), say('深い水の上に架けられた、古い石の道'));
        else if (lq === LQ_DEEP)
          h =
            currentLevel().algae && currentLevel().algae[must(i, 'マス i')]
              ? lookLine('~', [0.3, 1.0, 0.65], say('光る藻'), say('深い水の中で、藻がゆっくりと明滅している'))
              : lookLine('~', [0.2, 0.35, 0.9], say('深い水'), say('暗い水底は見通せない。何かが潜んでいるかもしれない'));
        else if (lq === LQ_BOG) h = lookLine('~', [0.55, 0.6, 0.25], say('沼'), say('泥の泡がはじけ、ガスが立ち昇っている'));
        else if (lq === LQ_LAVA) h = lookLine('~', [1.0, 0.45, 0.12], say('溶岩'), say('灼熱の岩がゆっくりと流れ、空気が揺らいでいる'));
        else if (lq === LQ_WATER) h = lookLine('~', [0.35, 0.68, 1.0], say('浅い水'), say('水に足を取られて歩みが鈍る'));
        else if (
          (sf === SF_OBSIDIAN || sf === SF_LUMEN || sf === SF_GRASS) &&
          !dc &&
          (currentLevel().darkMul[must(i, 'マス i')] ?? 1) >= 0.4 &&
          !currentLevel().glyph?.[must(i, 'マス i')] &&
          keepPathClear()
        )
          break;
        else if (dc && dc.k && DECO_K[dc.k])
          h = lookLine(lookup(DECO_K, dc.k)[0], dc.col, lookup(DECO_K, dc.k)[1], lookup(DECO_K, dc.k)[2]);
        else if ((currentLevel().darkMul[must(i, 'マス i')] ?? NaN) < 0.4)
          h = lookLine('.', [0.4, 0.4, 0.55], say('暗がり'), say('光を呑み込むような、不自然な闇'));
        else if (dc && DECO_NAMES[dc.ch])
          h = lookLine(lookup(DECO_NAMES, dc.ch)[0], dc.col, lookup(DECO_NAMES, dc.ch)[1], lookup(DECO_NAMES, dc.ch)[2]);
        else if (sf === SF_OBSIDIAN)
          h = lookLine(',', [0.9, 0.4, 0.3], say('黒曜石'), say('冷え固まった溶岩。ひび割れから赤い光が漏れている'));
        else if (sf === SF_LUMEN) h = lookLine('"', [0.4, 0.95, 0.85], say('発光する苔'), say('淡い燐光を放っている'));
        else if (sf === SF_ICE)
          h = currentLevel().thin[must(i, 'マス i')]
            ? lookLine('/', [0.6, 0.8, 1.0], say('薄い氷'), say('ひびが走っている。下には深い水が眠っている'))
            : lookLine('=', [0.7, 0.9, 1.0], say('氷'), say('凍りついた水面。よく滑る'));
        else if (sf === SF_RUBBLE) h = lookLine(',', [0.75, 0.62, 0.5], say('瓦礫'), say('崩れ落ちた壁と天井の欠片'));
        else if (sf === SF_DEAD) h = lookLine('"', [0.6, 0.5, 0.3], say('枯れ草'), say('湿った沼の縁で朽ちかけている'));
        else if (currentLevel().glyph && currentLevel().glyph[must(i, 'マス i')])
          h = lookLine('*', [1.0, 0.9, 0.6], say('聖なる紋様'), say('獣たちは、この紋様を越えようとしない'));
        else if (sf === SF_FOLIAGE)
          h =
            blaze.cellFlag[must(i, 'マス i')] === 20
              ? lookLine(',', [0.3, 0.6, 0.3], say('踏み分けられた茂み'), say('しばらくすると、また伸びてくる'))
              : lookLine('"', [0.4, 0.9, 0.4], say('背の高い茂み'), say('視線を遮る。踏み込むと倒れて、しばらくすると元に戻る'));
        else if (sf === SF_FUNGFOR)
          h =
            blaze.cellFlag[must(i, 'マス i')] === 20
              ? lookLine(',', [0.4, 0.6, 0.7], say('踏み分けられた茸の森'), say('倒れた茸が、まだ淡く光っている'))
              : lookLine('"', [0.5, 0.9, 1.0], say('茸の森'), say('背の高い光る茸が林立し、視線を遮っている'));
        else if (sf === SF_BRIM)
          h = lookLine('*', [1.0, 0.82, 0.3], say('硫黄'), say('踏むと燃え上がる。燃えた後は、しばらくすると元に戻る'));
        else if (sf === SF_MUD) h = lookLine('~', [0.6, 0.42, 0.25], say('泥'), say('足を取られて、歩みが遅くなる'));
        else if (sf === SF_HAY) h = lookLine('"', [0.95, 0.8, 0.4], say('干し草'), say('乾いていて、よく燃える'));
        else if (sf === SF_GRASS) h = lookLine('"', [0.35, 0.85, 0.5], say('苔草'), say('湿った床にまばらに生えている'));
        break;
      }
    }
  }
  // only describe what the player keeps looking at
  if (h !== ui.lookPend) {
    ui.lookPend = h;
    ui.lookPendT = clock.gameTimeSeconds;
  }
  let show = clock.gameTimeSeconds - ui.lookPendT > 0.5 ? h : '';
  // 同じ灯の前で立ち止まる・歩き出すたびに、名前まで一瞬消えないようにする。
  if (!show && lightName && (ui.lookHTML === lightName || ui.lookHTML.startsWith(lightName + '<span>'))) show = lightName;
  if (currentLevel().teles?.length) {
    for (const ev of currentLocation.events)
      if (ev.type === 'tele' && ev.wait) {
        const n = Math.min(8, Math.ceil((8 * ev.wait.t) / CROSSING_SECONDS));
        show = '<span style="color:#c9b5ff">' + '='.repeat(n) + '.'.repeat(8 - n) + '　' + say('転移中　動くと中断') + '</span>';
        break;
      }
  }
  if (show !== ui.lookHTML) {
    ui.lookHTML = show;
    must(ui.lookEl, '見た時の説明を出す所 lookEl').innerHTML = show;
  }
}
