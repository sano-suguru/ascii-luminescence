import { stationGuards } from './formation.ts';
import { clearTrapRoutes, unsafeFloor } from './routes.ts';
import { lookup, must, nth } from './array.ts';
import { css, cssOf } from './color.ts';
import { MONSTER_TYPES } from './creatures.ts';
import { type Item, type Room, type Spawn } from './generate.ts';
import { type Side, equipWeapon, freeSlotFor, graveRune, isTwo, makeRune, makeStrong, randomRuneType, slotSet, syncHands } from './gear.ts';
import { renderHotbar } from './hotbar.ts';
import { renderInv } from './inventory.ts';
import { say } from './lang.ts';
import { msg } from './log.ts';
import { saveSet } from './save.ts';
import { RUNE_CHARS } from './glyphs.ts';
import { levelSeed } from './levels.ts';
import { statOf } from './monsters.ts';
import { padKey } from './padset.ts';
import { keyedRand, shuffle } from './random.ts';
import { mulberry32 } from './rng.ts';
import {
  CAT_BR,
  CAT_NAME,
  type Gist,
  RUNE_DEF,
  RUNE_TYPES,
  type Rune,
  TIER_COL,
  TRAITS,
  detailLines,
  gistLines,
  gistOf,
  rollTraits,
  runeColor,
  runeName,
  thingLabel,
  traitDescription,
  runeTraits,
  traitName,
  weaponCol,
} from './runes.ts';
import { currentLevel, type Hands, adventure, gear, currentLocation, player, saved, ui } from './state.ts';
import { visW } from './text.ts';
import { byInput } from './touch.ts';
import { lockedOf, weaponPool } from './unlocks.ts';
import {
  CURRENT_LAYOUT,
  FINAL_DEPTH,
  LQ_DEEP,
  LQ_LAVA,
  MAP_HEIGHT,
  MAP_WIDTH,
  CELL_COUNT,
  TILE_FLOOR,
  TILE_WALL,
  blocksWalk,
  cellCenter,
} from './world.ts';

const hands = (): Hands => must(gear.hands, '両手 gear.hands');
/** 体の枠 i のルーン（枠は b0・b1 の2つ。ほかは無い） */
const bodySlot = (B: Hands['B'], i: number): Rune | null | undefined => (i === 0 ? B.b0 : i === 1 ? B.b1 : undefined);

/** 祭壇の選択肢（選ぶと何が起きるか opt と、見せるルーン rune。鍛える選択肢は、武器・特性・上げた後の段も） */
export type AltarOpt = Pick<Item, 'opt' | 'rune' | 'forgeW' | 'forgeK' | 'forgeTo'>;
/** 鍛える候補（武器 w の特性 k を、段 from から to へ） */
export interface ForgeOption {
  w: Rune;
  k: string;
  from: number;
  to: number;
}
/** 祭壇の癒しを受けた後の体力（最大の5割が戻る） */
export const healed = (): number => Math.min(adventure.maxHp, player.hp + adventure.maxHp * 0.5);
const HEAL = (): AltarOpt => ({ opt: 'heal', rune: { uid: -1, type: 'mend' } });

// ---------------------------------------------------------------- 祭壇の中身（近づいた時に決める）
/**
 * 祭壇の組 grp の3つの選択肢を決める（まだ決めていなければ）。ルーンの祭壇は、新しいルーン（空いた枠の種類に寄せる）・
 * まれに武器・体力が最大の85%より少なければ癒し。主の祭壇は強い選択肢（武器・鍛える）と、体力が最大の85%より少なければ癒し。鍛えの祭壇は、持っている武器の鍛え方を3つ。
 * 乱数は、階のシードと祭壇のマスから作る（keyedRand。主の祭壇は別の名前）。見た目の乱数は引かないので、同じ階の同じ祭壇は、手と体力が同じなら、いつ近づいても同じ中身になる。
 * r はテストが渡す（選び方が、見た目の乱数で選んでいた時と同じかを確かめるため）
 */
export function altarFill(grp: string, r?: () => number): void {
  const level = currentLevel(),
    its = level.items.filter((o) => o.grp === grp && o.altar),
    first = its[0];
  if (!first || first.rune) return;
  const rr = r ?? keyedRand(first.lord ? 'lordaltar' : 'altar', levelSeed(), first.altarSeedCell ?? first.i); // 主の祭壇は、取り終えた祭壇と同じマスに置かれうるので、名前を分ける
  const lord = first.lord;
  if (first.forge) {
    const fo = forgeOptions(3, rr);
    its.forEach((it, k) => {
      const f = fo[k];
      Object.assign(it, f ? { opt: 'forge', forgeW: f.w, forgeK: f.k, forgeTo: f.to, rune: { uid: -1, type: 'forgeopt' } } : HEAL());
    });
    return;
  }
  const hs = hands(),
    opts: (AltarOpt | null)[] = [],
    usedT = new Set<string>(),
    usedC = new Set<string>();
  // 新しいルーン（半分は、空いている枠に合う種類から選ぶ。同じ種類は出さず、なるべく違う分類にする）
  const newRune = (): AltarOpt | null => {
    const empty: ('elem' | 'mod' | 'trig' | 'body')[] = [];
    for (const h of ['L', 'R'] as const) {
      const H = hs[h];
      for (let i = 0; i < (H.slotN || 2); i++)
        if (!H.slots[i]) empty.push(nth(['elem', 'mod', 'mod', 'trig'] as const, Math.floor(rr() * 4)));
    }
    for (let i = 0; i < (adventure.runState.bodyOpen || 0); i++) if (!bodySlot(hs.B, i)) empty.push('body');
    for (let tries = 0; tries < 16; tries++) {
      let t: string;
      if (empty.length && rr() < 0.5) {
        const c = nth(empty, Math.floor(rr() * empty.length)),
          a = RUNE_TYPES[c].filter((u) => !lockedOf('rune', u));
        t = must(a[Math.floor(rr() * a.length)], '選べるルーン');
      } else
        t = randomRuneType(rr, lord ? { elem: 0.3, trig: 0.15, mod: 0.35, body: 0.2 } : { elem: 0.4, trig: 0.12, mod: 0.38, body: 0.1 });
      if (usedT.has(t) || (tries < 10 && usedC.has(lookup(RUNE_DEF, t).cat))) continue;
      usedT.add(t);
      usedC.add(lookup(RUNE_DEF, t).cat);
      return { opt: 'rune', rune: lookup(RUNE_DEF, t).cat === 'mod' && rr() < (lord ? 0.5 : 0.05) ? makeStrong(t) : makeRune(t) };
    }
    return null;
  };
  const weapon = (): AltarOpt | null => {
    const pool = weaponPool().filter((t) => !usedT.has(t));
    if (!pool.length) return null;
    const t = nth(pool, Math.floor(rr() * pool.length));
    usedT.add(t);
    return { opt: 'rune', rune: rollTraits(makeRune(t), currentLocation.depth, lord ? 2 : 0) };
  };
  const heal = (): AltarOpt | null => (player.hp < adventure.maxHp * 0.85 ? HEAL() : null);
  const forge = (): AltarOpt | null => {
    const f = forgeOptions(1, rr)[0];
    return f ? { opt: 'forge', forgeW: f.w, forgeK: f.k, forgeTo: f.to, rune: { uid: -1, type: 'forgeopt' } } : null;
  };
  opts.push(lord || rr() < 0.08 ? weapon() || newRune() : newRune());
  opts.push(lord ? forge() || newRune() : newRune());
  opts.push(heal() || newRune());
  for (let k = 0; k < 3; k++) if (!opts[k]) opts[k] = HEAL();
  shuffle(opts, rr);
  its.forEach((it, k) => Object.assign(it, opts[k]));
}

// ---------------------------------------------------------------- 番人（祭壇と強敵の部屋を守る群れ）
/** この階の湧く所にいる、戦う生き物の種類と数（小さな生き物・おとなしい生き物・主・住みかの決まった生き物・うなぎと、遠くへ漂って行くブロートは数えない） */
export function hostileKeys(): Record<string, number> {
  const n: Record<string, number> = {};
  for (const s of currentLevel().spawns) {
    const ty = MONSTER_TYPES[s.key];
    if (
      !ty ||
      ty.critter ||
      ty.peaceful ||
      ty.boss ||
      s.key === 'lord' ||
      s.key === 'final' ||
      ty.habitat ||
      ty.form === 'eel' ||
      ty.form === 'bloat'
    )
      continue;
    n[s.key] = (n[s.key] || 0) + 1;
  }
  return n;
}
export function nextGroup(): number {
  return currentLevel().spawns.reduce((a, s) => Math.max(a, s.g || 0), 0) + 1;
}
/**
 * マス at の部屋に、番人の群れ（この階で一番多い種類を2から3体）を置く。群れの番号を返す（置けなければ undefined）。
 * 番人は at から2マス以上離れた、乾いた床に置く
 */
export function addGuards(at: number, r: () => number): number | undefined {
  const level = currentLevel(),
    ri = level.roomOf[at] ?? NaN;
  if (ri < 0) return undefined;
  const hk = hostileKeys(),
    kinds = Object.keys(hk);
  if (!kinds.length) return undefined;
  const key = must(kinds.sort((a, b) => (hk[b] ?? 0) - (hk[a] ?? 0))[0], '番人の種類'),
    cells = nth(level.rooms, ri).cells.filter(
      (c) =>
        level.tile[c] === TILE_FLOOR &&
        !level.liquid[c] &&
        !level.solid.has(c) &&
        Math.hypot((c % MAP_WIDTH) - (at % MAP_WIDTH), ((c / MAP_WIDTH) | 0) - ((at / MAP_WIDTH) | 0)) >= 2,
    ),
    g = nextGroup(),
    n = 2 + (r() < 0.5 ? 1 : 0);
  if (cells.length < n) return undefined;
  for (let k = 0; k < n; k++) {
    const c = must(cells.splice(Math.floor(r() * cells.length), 1)[0], '番人のマス');
    level.spawns.push({ key, cx: c % MAP_WIDTH, cz: (c / MAP_WIDTH) | 0, g, lead: k === 0, home: ri });
  }
  return g;
}
/** 番人の群れが、まだ生きているか（生きている間、その祭壇や褒美は暗く、取れない） */
export const guardedNow = (it: { guardG?: number | undefined }): boolean =>
  it.guardG !== undefined && currentLocation.monsters.some((m) => !m.dead && m.g === it.guardG);

// ---------------------------------------------------------------- 祭壇を置く・鍛える
/** 持っている武器の鍛え方を、乱数 r で n 個選ぶ（特性の段を1つ上げる、まだ無い特性を足す） */
export function forgeOptions(n: number, r: () => number): ForgeOption[] {
  const hs = hands(),
    ws = [...new Set([hs.L.atk, hs.R.atk].filter((w): w is Rune => Boolean(w)))],
    cands: ForgeOption[] = [];
  for (const w of ws) {
    const pool = Object.keys(TRAITS[w.type] || {}),
      tr = runeTraits(w);
    for (const t of tr) if (t.lv < 5) cands.push({ w, k: t.k, from: t.lv, to: t.lv + 1 });
    for (const k of pool) if (!tr.some((t) => t.k === k)) cands.push({ w, k, from: 0, to: 1 });
  }
  const out: ForgeOption[] = [];
  while (out.length < n && cands.length) out.push(must(cands.splice(Math.floor(r() * cands.length), 1)[0], '鍛え方'));
  return out;
}
/** マス at に、祭壇の組 grp の3つの選択肢の台を置く（中身は近づいた時に altarFill が決める。extra は主の祭壇などの印） */
export function placeAltar(at: number, grp: string, extra?: Partial<Item>): void {
  for (let k = 0; k < 3; k++)
    currentLevel().items.push(Object.assign({ i: at, kind: 'rune', rune: null, grp, altar: true, slot: k, taken: false }, extra || {}));
}
/** 鍛えの祭壇がある層と、その中の深さの幅・シードから深さを決める時のずらし */
const FORGE_SPAN: Partial<Record<string, readonly [number, number]>> = { cavern: [3, 5], ruins: [6, 8], magma: [9, 11] },
  FORGE_SHIFT: Record<string, number> = { cavern: 0, ruins: 3, magma: 6 };
/** 鍛えの祭壇がある深さ（層 k の中で、探索のシードで決める。大洞窟・古代の廃墟・溶岩の海のほかは -1） */
export function forgeDepthOf(k: string): number {
  const h = Math.imul(adventure.runSeed ^ 0x2f6b1c3d, 2654435761) >>> 0,
    span = FORGE_SPAN[k];
  if (!span) return -1;
  return span[0] + ((h >>> lookup(FORGE_SHIFT, k)) % (span[1] - span[0] + 1));
}
/** 宝物庫の物 it のまわり R マスの、乾いた床のマス */
export function vaultArea(it: { i: number }, R: number): number[] {
  const level = currentLevel(),
    out: number[] = [],
    cx = it.i % MAP_WIDTH,
    cz = (it.i / MAP_WIDTH) | 0;
  for (let dz = -R; dz <= R; dz++)
    for (let dx = -R; dx <= R; dx++) {
      if (cx + dx < 0 || cx + dx >= MAP_WIDTH || cz + dz < 0 || cz + dz >= MAP_HEIGHT) continue;
      const c = (cz + dz) * MAP_WIDTH + cx + dx;
      if (level.tile[c] !== TILE_FLOOR || level.liquid[c] || Math.hypot(dx, dz) > R) continue;
      out.push(c);
    }
  return out;
}
/** 祭壇を置く部屋の候補（部屋 ro とその番号 ri と、本道からの外れ det） */
export interface ScoredRoom {
  ri: number;
  ro: { cells: number[] };
  det: number;
}
/**
 * 癒しの泉を置く（25%の階。特別な階と最深部には置かない）。本道から5以上外れた、まだ物の無い部屋を選ぶ（無ければ候補の全部から）。
 * spreadPick があれば、それで選ぶ。泉は、部屋の置ける床（free）の真ん中に置く
 */
export function placeSpring<T extends ScoredRoom>(
  r: () => number,
  free: (c: number) => boolean,
  scored?: T[],
  spreadPick?: (list: T[]) => T | null | undefined,
): void {
  const level = currentLevel();
  if (level.stratum.special || level.finalVault || r() >= 0.25) return;
  const all = scored || [],
    pool = all.filter((o) => o.det >= 5 && !level.items.some((it) => level.roomOf[it.i] === o.ri)),
    base = pool.length ? pool : all,
    pick = spreadPick ? spreadPick(base) : base[Math.floor(r() * Math.max(1, base.length))];
  if (!pick) return;
  const c = pick.ro.cells.filter(free);
  if (!c.length) return;
  level.items.push({ i: nth(c, Math.floor(c.length / 2)), kind: 'spring', taken: false });
}

// ---------------------------------------------------------------- 祭壇の画面の1行
/** 祭壇の選択肢 o の1行（左に種類の名前を12マスの幅で、右に中身。HTML の文字列） */
export function altarLine(o: Item): string {
  const K = (t: string): string => t + ' '.repeat(Math.max(2, 12 - visW(t))); // 種類の名前の列は12マス（一番長い「枠を開ける」は10）
  if (o.opt === 'heal') return say`${K(say('癒し'))}<b style="color:#ff9aa8">+</b> 体力 ${Math.round(player.hp)} → ${Math.round(healed())}`;
  if (o.opt === 'open') return `${K(say('枠を開ける'))}<b style="color:#ffe3a0">{ }</b> ${say(String(o.label))}`;
  if (o.opt === 'forge') {
    const w = must(o.forgeW, '鍛える武器'),
      cur = (runeTraits(w).find((t) => t.k === o.forgeK) || { lv: 0 }).lv;
    return say`${K(say('鍛える'))}<span style="color:#bcdcff">${lookup(RUNE_DEF, w.type).name}</span>の ${traitName(w.type, { k: String(o.forgeK), lv: 0 })}　<span class="lab">${cur ? `Lv${cur} → Lv${String(o.forgeTo)}` : say`を足す（Lv1）`}</span>`;
  }
  const ru = must(o.rune, '祭壇のルーン'),
    d = lookup(RUNE_DEF, ru.type),
    br = CAT_BR[d.cat] || ['', ''],
    kind = d.cat === 'atk' ? say('武器') : d.cat === 'body' ? say('護符') : say('ルーン');
  if (d.cat === 'atk') {
    const tr = runeTraits(ru),
      wc = weaponCol(ru);
    return say`${K(kind)}<span${wc ? ` style="color:${wc}"` : ''}>${d.name}</span>　<span class="lab">${tr.length ? tr.map((t) => `${traitName(ru.type, t)} Lv${t.lv}`).join(say('・')) : say(String(d.desc))}</span>`;
  }
  return say`${K(kind)}${br[0]}<b class="rn" style="color:${cssOf(runeColor(ru))}">${d.ch}</b> <span${ru.strong ? ` style="color:${css(nth(TIER_COL, 3))}"` : ''}>${runeName(ru)}</span>${br[1]}　<span class="lab">${String(CAT_NAME[d.cat])}${ru.strong ? '・強い版' : ''}</span>`;
}

// ---------------------------------------------------------------- 階ごとに、祭壇とルーンを置く
/** 数の配列 a の i 番目（範囲の外は NaN。undefined を数として比べた時と同じ結果になる） */
const numAt = (a: ArrayLike<number>, i: number): number => a[i] ?? NaN;
/** 強敵の部屋に置く種類：この階で戦う生き物のうち、体力が一番多い物（忘れられた獣（X）と竜（D）は除く） */
export function strongestKey(): string | null {
  const kinds = Object.keys(hostileKeys()).filter((k) => {
    const ty = lookup(MONSTER_TYPES, k);
    return !ty.beast && !ty.dragon && k !== 'X' && k !== 'D';
  });
  let best: string | null = null,
    bh = -1;
  for (const k of kinds) {
    const h = nth(statOf({ ty: lookup(MONSTER_TYPES, k), key: k }), 0);
    if (h > bh) {
      bh = h;
      best = k;
    }
  }
  return best;
}
/** 部屋の候補（本道からの外れ det と、本道の真ん中からの離れ mid） */
interface PathRoom extends ScoredRoom {
  ro: Room;
  mid: number;
}
/**
 * 深さ2から下（と支道・異界）の祭壇などを置く。r は階のシードの乱数、free は物を置けるマス。
 * 本道（始まりから階段まで）の真ん中あたりに祭壇、ときどき脇道にもう1つ。十字路・強敵の部屋・泉・墓・鍛えの祭壇・寄り道の泉も置き、
 * 入口の近くの群れを階段のほうへ動かし、ときどき階段の前に群れを待たせる
 */
export function mainPathAltars(r: () => number, free: (c: number) => boolean, tile = currentLevel().tile): void {
  const level = currentLevel();
  if (level.stratum.special || level.finalVault) return;
  const W = MAP_WIDTH,
    N = level.tile.length,
    ok = (i: number): boolean => i >= 0 && i < N && tile[i] === TILE_FLOOR && level.liquid[i] !== LQ_DEEP && level.liquid[i] !== LQ_LAVA;
  const bfs = (s: number | null | undefined): Int32Array => {
    const d = new Int32Array(N).fill(-1);
    if (s == null || s < 0 || !ok(s)) return d;
    const q = [s];
    d[s] = 0;
    for (let h = 0; h < q.length; h++) {
      const c = nth(q, h);
      for (const o of [1, -1, W, -W]) {
        const j = c + o;
        if (ok(j) && numAt(d, j) < 0) {
          d[j] = numAt(d, c) + 1;
          q.push(j);
        }
      }
    }
    return d;
  };
  const dS = bfs(level.start),
    goal = level.stairs >= 0 ? level.stairs : level.bstairs ? level.bstairs.cell : -1,
    dT = bfs(goal),
    L = goal >= 0 && numAt(dS, goal) > 0 ? numAt(dS, goal) : 0;
  const rooms = level.rooms
    .map((ro, ri) => ({ ro, ri }))
    .filter((o) => o.ri > 0 && o.ro.cells.length > 10 && !(o.ro.kindMsg && o.ro.kindMsg.includes('鉄格子の奥')));
  const score = (ro: Room): { det: number; mid: number } => {
    let best = 1e9,
      mid = 1e9;
    for (const c of ro.cells) {
      if (numAt(dS, c) < 0 || numAt(dT, c) < 0) continue;
      const det = numAt(dS, c) + numAt(dT, c) - L;
      if (det < best) {
        best = det;
        mid = Math.abs(numAt(dS, c) - L / 2);
      }
    }
    return { det: best, mid };
  };
  const scored: PathRoom[] = rooms.map((o) => ({ ...o, ...score(o.ro) })).filter((o) => o.det < 1e8);
  let hubDistRef: Float32Array | null = null;
  const pickCell = (ro: Room): number | undefined => {
    const c = ro.cells.filter(free);
    if (!c.length) return undefined;
    if (hubDistRef) {
      const ref = hubDistRef,
        nearC = c.filter((x) => numAt(ref, x) <= 9);
      if (nearC.length) return nearC[Math.floor(nearC.length / 2)];
    }
    return c[Math.floor(c.length / 2)];
  };
  level.dS = dS;
  level.pathL = L;
  // 十字路：本道の真ん中あたりの、一番大きい部屋（ふつうの階と異界。深さ1・特別な階・支道には無い）
  let hub: PathRoom | null = null;
  if (L > 0 && !currentLocation.branch && (currentLocation.depth >= 2 || currentLocation.realm) && !level.stratum.special) {
    for (const o of scored) {
      if (o.det > 4) continue;
      let pos = 0,
        n = 0;
      for (const c of o.ro.cells)
        if (numAt(dS, c) >= 0) {
          pos += numAt(dS, c);
          n++;
        }
      pos = n ? pos / n / L : 0;
      if (pos < 0.25 || pos > 0.75) continue;
      if (!hub || o.ro.cells.length > hub.ro.cells.length) hub = o;
    }
  }
  if (hub) {
    const cx = hub.ro.cells.reduce((a, c) => a + (c % W), 0) / hub.ro.cells.length,
      cz = hub.ro.cells.reduce((a, c) => a + ((c / W) | 0), 0) / hub.ro.cells.length;
    level.hub = { ri: hub.ri, cx, cz };
  }
  let hubDist: Float32Array | null = null;
  if (level.hub) {
    const hd = new Float32Array(N).fill(1e9),
      hc = nth(level.rooms, level.hub.ri).cells,
      q = hc.slice();
    for (const c of hc) hd[c] = 0;
    for (let h = 0; h < q.length; h++) {
      const c = nth(q, h);
      if (numAt(hd, c) >= 10) continue;
      for (const o of [1, -1, W, -W]) {
        const j = c + o;
        if (j < 0 || j >= N || numAt(hd, j) <= numAt(hd, c) + 1) continue;
        hd[j] = numAt(hd, c) + 1;
        q.push(j);
      }
    }
    hubDist = hd;
  }
  hubDistRef = hubDist;
  const nearHub = (o: PathRoom): boolean => {
    if (!level.hub) return true;
    const hd = must(hubDist, '十字路からの歩数');
    for (const c of o.ro.cells) if (numAt(hd, c) <= 10) return true;
    return false;
  };
  const hubAt = level.hub,
    sx = hubAt ? hubAt.cx : level.start % W,
    sz = hubAt ? hubAt.cz : (level.start / W) | 0,
    angOf = (ro: Room): number =>
      Math.atan2(
        ro.cells.reduce((a, c) => a + ((c / W) | 0), 0) / ro.cells.length - sz,
        ro.cells.reduce((a, c) => a + (c % W), 0) / ro.cells.length - sx,
      );
  const placedA: number[] = [];
  if (goal >= 0) placedA.push(Math.atan2(((goal / W) | 0) - sz, (goal % W) - sx));
  const adiff = (a: number, b: number): number => {
    const d = Math.abs(a - b) % (Math.PI * 2);
    return d > Math.PI ? Math.PI * 2 - d : d;
  };
  const spreadPick = (list: PathRoom[]): PathRoom | null | undefined => {
    if (!list.length) return null;
    const fine = list.filter((o) => placedA.every((a) => adiff(angOf(o.ro), a) >= Math.PI / 3));
    if (fine.length) return fine[Math.floor(r() * fine.length)];
    return list
      .slice()
      .sort(
        (p, q) => Math.min(...placedA.map((a) => adiff(angOf(q.ro), a)), 9) - Math.min(...placedA.map((a) => adiff(angOf(p.ro), a)), 9),
      )[0];
  };
  const main =
    L > 0 ? scored.filter((o) => o.det <= Math.max(6, L * 0.15)).sort((a, b) => a.mid - b.mid)[0] : scored[Math.floor(r() * scored.length)];
  let mainAt = main ? pickCell(main.ro) : undefined;
  if (mainAt === undefined && L > 0) {
    let best = -1,
      bs = 1e9;
    for (let c = 0; c < N; c++) {
      if (numAt(dS, c) < 0 || numAt(dT, c) < 0 || !free(c)) continue;
      const det = numAt(dS, c) + numAt(dT, c) - L;
      if (det > 3) continue;
      const sc = Math.abs(numAt(dS, c) - L / 2) + det * 2;
      if (sc < bs && numAt(dS, c) > 4 && numAt(dT, c) > 4) {
        bs = sc;
        best = c;
      }
    }
    if (best >= 0) mainAt = best;
  }
  if (mainAt !== undefined)
    placeAltar(mainAt, 'altar' + levelSeed() + 'm', { guardG: main && r() < 0.6 ? addGuards(mainAt, r) : undefined });

  const sidePool = (o: PathRoom): boolean => o !== main && o !== hub && (level.hub ? nearHub(o) && o.det >= 4 : o.det >= 12);
  const side = r() < 0.2 ? spreadPick(scored.filter((o) => sidePool(o))) : null;
  if (side) placedA.push(angOf(side.ro));
  if (side) {
    const c = pickCell(side.ro);
    if (c !== undefined) placeAltar(c, 'altar' + levelSeed() + 's', { guardG: addGuards(c, r) });
  }
  // 強敵の部屋：本道から外れた部屋に、強い生き物が1体、珍しいルーン（武器）を守っている
  const er = spreadPick(scored.filter((o) => o !== side && o.ro.cells.length > 12 && (level.hub ? sidePool(o) : o.det >= 5 && o !== main))),
    key = strongestKey();
  if (er) placedA.push(angOf(er.ro));
  const roll = r();
  level.eliteWhy = { rooms: scored.length, far: scored.filter((o) => o.det >= 5).length, er: !!er, key, roll: +roll.toFixed(2) };
  if (er && key && roll < 0.35) {
    const cells = er.ro.cells.filter(free);
    if (cells.length > 3) {
      const c = nth(cells, Math.floor(cells.length / 2)),
        g = nextGroup(),
        sc = cells.filter(
          (x) => x !== c && Math.hypot((x % MAP_WIDTH) - (c % MAP_WIDTH), ((x / MAP_WIDTH) | 0) - ((c / MAP_WIDTH) | 0)) >= 1.5,
        )[0];
      if (sc !== undefined) {
        level.spawns.push({ key, cx: sc % MAP_WIDTH, cz: (sc / MAP_WIDTH) | 0, g, lead: true, home: er.ri, elite: true });
        const wp = weaponPool();
        level.items.push({
          i: c,
          kind: 'rune',
          rune: rollTraits(makeRune(nth(wp, Math.floor(r() * wp.length))), currentLocation.depth, 1),
          taken: false,
          elitePrize: true,
          guardG: g,
        });
      }
    }
  }
  placeSpring(r, free, level.hub ? scored.filter((o) => sidePool(o)) : scored, spreadPick);
  const grave = adventure.week === undefined ? saved.progress.grave : null;
  if (
    grave &&
    !currentLocation.branch &&
    !currentLocation.realm &&
    !currentLocation.inter &&
    !ui.gallery &&
    grave.depth === currentLocation.depth &&
    !level.items.some((o) => o.kind === 'grave')
  ) {
    const pool = scored.filter((o) => sidePool(o)),
      ro = (pool[pool.length - 1] || scored[scored.length - 1])?.ro;
    if (ro) {
      const c = ro.cells.filter(free);
      if (c.length)
        level.items.push({ i: nth(c, Math.floor(c.length / 2)), kind: 'grave', g: grave, rune: graveRune(grave.item), taken: false });
    }
  }
  if (
    !currentLocation.branch &&
    !currentLocation.realm &&
    !currentLocation.inter &&
    forgeDepthOf(level.stratum.k) === currentLocation.depth
  ) {
    const ro = level.hub ? nth(level.rooms, level.hub.ri) : (scored.find((o) => o.det >= 3) || scored[0])?.ro;
    if (ro) {
      const c = ro.cells.filter(free);
      if (c.length) placeAltar(nth(c, Math.floor(c.length * 0.3)), 'forge' + levelSeed(), { forge: true });
    }
  }
  // 十字路には選ぶ所が要る：矢印が届く所に、寄り道の場所を少なくとも2つ
  if (level.hub) {
    const hd = must(hubDist, '十字路からの歩数'),
      hubC = level.hub;
    const near = (): number =>
      level.items.filter(
        (it) =>
          !it.taken &&
          (it.kind === 'spring' || it.elitePrize || it.vault || (it.altar && it.slot === 1 && (it.grp ?? '').endsWith('s'))) &&
          numAt(hd, it.i) <= 11,
      ).length;
    const used = new Set(level.items.map((it) => level.roomOf[it.i]));
    let tries = 0;
    const pocket = (): number | undefined => {
      const taken = level.items.map((it) => it.i),
        cs: number[] = [];
      for (let c = 0; c < N; c++) {
        if (!free(c) || !(numAt(hd, c) <= 10) || numAt(dS, c) < 0 || numAt(dT, c) < 0 || numAt(dS, c) + numAt(dT, c) - L < 5) continue;
        if (taken.some((t) => Math.hypot((t % W) - (c % W), ((t / W) | 0) - ((c / W) | 0)) < 6)) continue;
        cs.push(c);
      }
      if (!cs.length) return undefined;
      const ang = (c: number): number => Math.atan2(((c / W) | 0) - hubC.cz, (c % W) - hubC.cx),
        fine = cs.filter((c) => placedA.every((a) => adiff(ang(c), a) >= Math.PI / 3));
      const from = fine.length ? fine : cs,
        pick = nth(from, Math.floor(r() * from.length));
      placedA.push(ang(pick));
      return pick;
    };
    while (near() < 2 && tries++ < 4) {
      const pool = scored.filter((o) => sidePool(o) && !used.has(o.ri) && o.ro.cells.length > 6),
        o = spreadPick(pool);
      let c: number | undefined;
      if (o) {
        used.add(o.ri);
        placedA.push(angOf(o.ro));
        c = pickCell(o.ro);
      } else c = pocket();
      if (c === undefined) continue;
      level.items.push({ i: c, kind: 'spring', taken: false });
    }
    level.hubNear = near();
  }
  // 入口の近くでうろつく群れは、階段のほうへ動かす（住みかと番人は動かさない）
  if (L > 0) {
    const groups = new Map<number, Spawn[]>();
    for (const sp of level.spawns) {
      if (sp.camp || sp.home !== undefined || sp.elite || sp.key === 'lord' || sp.key === 'final' || sp.g == null || sp.g < 0) continue;
      const ty = MONSTER_TYPES[sp.key];
      if (!ty || ty.habitat || ty.critter || ty.peaceful || ty.boss) continue;
      const list = groups.get(sp.g) || [];
      if (!groups.has(sp.g)) groups.set(sp.g, list);
      list.push(sp);
    }
    const late: number[] = [];
    for (let c = 0; c < N; c++) if (numAt(dS, c) > L * 0.7 && numAt(dT, c) > 4 && free(c)) late.push(c);
    for (const list of groups.values()) {
      const first = nth(list, 0),
        c0 = first.cz * W + first.cx;
      if (!(numAt(dS, c0) >= 0 && numAt(dS, c0) < L * 0.3) || r() >= 0.5 || !late.length) continue;
      const nc = nth(late, Math.floor(r() * late.length));
      for (const sp of list) {
        let best = nc;
        for (let k = 0; k < 8; k++) {
          const c = nc + Math.round((r() - 0.5) * 4) + Math.round((r() - 0.5) * 4) * W;
          if (free(c) && numAt(dS, c) >= 0) {
            best = c;
            break;
          }
        }
        sp.cx = best % W;
        sp.cz = (best / W) | 0;
      }
    }
  }
  // ときどき、階段の前の部屋に小さな群れが待つ。倒れるまで、階段は封じられる
  if (
    L > 0 &&
    level.stairs >= 0 &&
    !level.finalVault &&
    !level.stratum.special &&
    (currentLocation.branch
      ? currentLocation.branch.lvl < currentLocation.branch.len
      : currentLocation.depth >= 2 && currentLocation.depth < FINAL_DEPTH) &&
    !currentLocation.realm &&
    r() < 0.3
  ) {
    const hk = hostileKeys(),
      kinds = Object.keys(hk);
    if (kinds.length) {
      const key2 = must(kinds.sort((a, b) => (hk[b] ?? 0) - (hk[a] ?? 0))[0], '群れの種類'),
        g = nextGroup();
      const cells: number[] = [];
      for (let c = 0; c < N; c++) if (numAt(dT, c) >= 2 && numAt(dT, c) <= 5 && free(c)) cells.push(c);
      const n = 2 + (r() < 0.5 ? 1 : 0);
      if (cells.length >= n) {
        for (let k = 0; k < n; k++) {
          const c = must(cells.splice(Math.floor(r() * cells.length), 1)[0], '群れのマス');
          level.spawns.push({ key: key2, cx: c % W, cz: (c / W) | 0, g, lead: k === 0 });
        }
        level.stairGuard = g;
      }
    }
  }
}
// 候補を先に削ると、ほかの祭壇・群れ・セーブ済みの品の番号まで変わる。すべて置いてから重なった組だけを近くの床へ移す。
function moveOffHazards(first: number, free: (i: number) => boolean, tile: Uint8Array): void {
  const level = currentLevel(),
    exits = [level.start, level.stairs, level.upstairs, level.bstairs?.cell ?? -1, level.portal?.cell ?? -1].filter((c) => c >= 0),
    unsafe = unsafeFloor(level);
  for (const i of exits) unsafe.add(i);
  // 王の足元で祭壇が開き、最初の一撃を見失わないようにする。
  if (level.dais) unsafe.add(level.dais.center);
  if ((adventure.runState.layout ?? CURRENT_LAYOUT) >= 5) {
    const lord = level.spawns.find((s) => s.key === 'lord');
    if (lord) unsafe.add(lord.cx + lord.cz * MAP_WIDTH);
  }
  for (const t of level.teles) {
    unsafe.add(t.a);
    unsafe.add(t.b);
  }
  const steps = [-MAP_WIDTH, -1, 1, MAP_WIDTH],
    approaches = new Set(exits.flatMap((i) => steps.map((step) => i + step)));
  const nearest = (from: number): number | undefined => {
    const queue = new Set([from]);
    let fallback: number | undefined;
    for (const c of queue) {
      if (
        !unsafe.has(c) &&
        free(c) &&
        !level.fixCell.has(c) &&
        !level.traps.some((t) => t.i === c) &&
        !level.steles?.some((s) => s.i === c)
      ) {
        if (!approaches.has(c)) return c;
        fallback ??= c;
      }
      // 斜めに並ぶ墓石の間は歩ける。祭壇を置けないマスも、道を探す時は通す。
      for (const step of steps) {
        const j = c + step;
        if (tile[j] === TILE_FLOOR && !blocksWalk(nth(level.liquid, j))) queue.add(j);
      }
    }
    return fallback;
  };
  for (let k = first; k < level.items.length; k++) {
    const from = nth(level.items, k).i;
    if (!unsafe.has(from)) continue;
    const to = nearest(from);
    if (to === undefined) continue;
    for (const item of level.items.slice(k)) {
      if (item.i !== from) continue;
      if (item.altar) item.altarSeedCell = from;
      item.i = to;
    }
  }
}

/**
 * 今の階に、ルーンと祭壇を置く（階に入るたびに、階のシードで決める）。深さ1は、始まりのそばの3つの台（まだ選んでいなければ）と
 * 最初の祭壇（まだ取っていなければ）。深さ2から下は mainPathAltars。宝物庫の褒美に起きることを決め、階段と門のそばに石碑を置く。
 * 前に取った物（探索の記録 taken）は、取ったままにする
 */
export function placeRunesForLevel(): void {
  const level = currentLevel(),
    first = level.items.length,
    seed = levelSeed(),
    r = mulberry32(seed ^ 0x5eed1);
  // 書庫の近道は後から発見する道。祭壇の番号や番人の位置は、元の道の長さで決める。
  const archive = level.byways?.find((p) => p.kind === 'archive');
  const tile = archive ? level.tile.slice() : level.tile;
  if (archive) for (const i of archive.cells) tile[i] = TILE_WALL;
  const free = (c: number): boolean =>
    c >= 0 &&
    c < CELL_COUNT &&
    tile[c] === TILE_FLOOR &&
    !level.liquid[c] &&
    !level.solid.has(c) &&
    c !== level.stairs &&
    c !== level.upstairs &&
    !level.items.some((it) => it.i === c);
  const rs = adventure.runState;
  if (currentLocation.depth === 1 && !currentLocation.branch && !currentLocation.realm && !rs.startChosen) {
    const s = level.start,
      cand: [number, number][] = [];
    for (let dz = -3; dz <= 3; dz++)
      for (let dx = -3; dx <= 3; dx++) {
        const d = Math.hypot(dx, dz);
        if (d < 1.8 || d > 3.2) continue;
        const c = s + dx + dz * MAP_WIDTH;
        if (free(c)) cand.push([Math.atan2(dz, dx), c]);
      }
    cand.sort((a, b) => a[0] - b[0]);
    const els = shuffle(RUNE_TYPES.elem.slice(), r).slice(0, 3);
    if (cand.length >= 3) {
      const step = cand.length / 3;
      for (let k = 0; k < 3; k++)
        level.items.push({
          i: nth(cand, Math.floor(k * step + step / 2))[1],
          kind: 'rune',
          rune: makeRune(nth(els, k)),
          grp: 'start',
          pedestal: true,
          taken: false,
        });
    }
  }
  if (currentLocation.depth === 1 && !currentLocation.branch && !currentLocation.realm && !rs.altar1) {
    const rooms = level.rooms.filter((ro, ri) => ri > 0 && !ro.cave && ro.cells.length > 12),
      ro = rooms.length ? nth(rooms, Math.floor(r() * rooms.length)) : null;
    const c = ro ? ro.cells.filter(free) : [];
    if (c.length) {
      const a = nth(c, Math.floor(c.length / 2));
      const opts = [...shuffle(RUNE_TYPES.elem.slice(), r).slice(0, 2), nth(RUNE_TYPES.trig, Math.floor(r() * 2))];
      opts.forEach((t, k) => {
        r(); // ルーンごとに乱数を1回引く（使わないが、引く数を変えると同じシードで違う迷宮になる）
        level.items.push({ i: a, kind: 'rune', rune: makeRune(t), grp: 'altar1', altar: true, slot: k, taken: false });
      });
    }
  } else if (currentLocation.depth > 1 || currentLocation.branch || currentLocation.realm) mainPathAltars(r, free, tile);
  for (const it of level.items) if (it.vault && !it.ev) it.ev = r() < 0.5 ? 'guard' : 'collapse';
  // 階段と門のそばの石碑：そこでは、その場でルーンを付け替えられる
  level.steles = [];
  for (const c0 of [level.stairs, level.upstairs, level.bstairs?.cell, level.portal?.cell]) {
    if (c0 === undefined || c0 === null || c0 < 0) continue;
    const nb = [1, -1, MAP_WIDTH, -MAP_WIDTH, MAP_WIDTH + 1, MAP_WIDTH - 1, -MAP_WIDTH + 1, -MAP_WIDTH - 1]
      .map((o) => c0 + o)
      .find((i) => i !== level.dais?.center && free(i));
    if (nb !== undefined) level.steles.push({ i: nb, g: nth(RUNE_CHARS, Math.floor(r() * RUNE_CHARS.length)) });
  }
  moveOffHazards(first, free, tile);
  const layout = rs.layout ?? CURRENT_LAYOUT;
  if (layout >= 4 && !ui.gallery) stationGuards(archive ? { ...level, tile } : level, layout);
  if (layout >= 14 && !ui.gallery) clearTrapRoutes(level);
  level.items.forEach((it, k) => {
    if (rs.taken.has(seed + ':' + k + ':' + it.kind)) it.taken = true;
  });
}
/** 石碑か祭壇のそば（2.6より近い）か、試しの間の中か（そこでは、詠唱なしでルーンを付け替えられる） */
export const nearStele = (): boolean => {
  const level = currentLevel(),
    near = (i: number): boolean => {
      const [x, z] = cellCenter(i);
      return Math.hypot(x - player.x, z - player.z) < 2.6;
    };
  return (
    (ui.gallery && ui.gallery.mode === 'range') ||
    (level.steles || []).some((s) => near(s.i)) ||
    level.items.some((o) => o.altar && o.slot === 1 && near(o.i))
  );
};

// ---------------------------------------------------------------- 拾ったルーンを手か袋に入れる・祭壇の画面の説明
/** 体の枠を開いた数のうち、空いている一番前の枠の番号（無ければ undefined） */
const freeBody = (): number | undefined => [0, 1].slice(0, adventure.runState.bodyOpen || 0).find((i) => !bodySlot(hands().B, i));
/** 種類 t のルーンを、見たルーンの記録に足す（はじめての時だけ保存する） */
function seeRune(t: string): void {
  if (!saved.seenRunes.has(t)) {
    saved.seenRunes.add(t);
    saveSet('al_runes', saved.seenRunes);
  }
}
/** 祭壇の選択肢 o の、名前と効き目 */
function altarGist(o: Item): Gist {
  if (o.opt === 'heal') return { name: say('癒し'), col: '#ff9aa8', desc: say('温かな光が、傷を大きく塞ぐ') };
  if (o.opt === 'forge') {
    const w = must(o.forgeW, '鍛える武器'),
      t = { k: String(o.forgeK), lv: o.forgeTo ?? 1 };
    return { name: `${lookup(RUNE_DEF, w.type).name} ${traitName(w.type, t)}`, col: '#bcdcff', desc: traitDescription(w.type, t) };
  }
  return gistOf(must(o.rune, '祭壇のルーン'));
}
/** 祭壇の選択肢 o の説明の行（祭壇の画面の下に出す。HTML の文字列。o が無ければ、全部の選択肢の効き目） */
export function altarDetail(o: Item | null | undefined): string[] {
  if (!o) {
    const opts = altarOpts();
    // 枠を開ける選択肢は、名前だけで分かる
    return opts[0]?.opt === 'open'
      ? [say('    <span class="lab">選ぶと、その枠が開く。ほかの選択肢は消える</span>')]
      : gistLines(opts.map(altarGist));
  }
  if (o.opt === 'heal')
    return [
      say('<b style="color:#ff9aa8">+</b> 癒し'),
      say`    <span class="lab">体力 ${Math.round(player.hp)} → ${Math.round(healed())}</span>`,
      say('    <span class="lab">温かな光が、傷を大きく塞ぐ</span>'),
      '',
      '',
    ];
  if (o.opt === 'open')
    return [
      `<b style="color:#ffe3a0">{ }</b> ${say(String(o.label))}`,
      say('    <span class="lab">選ぶと、その枠が開く。ほかの選択肢は消える</span>'),
      '',
      '',
      '',
    ];
  if (o.opt === 'forge') {
    const w = must(o.forgeW, '鍛える武器');
    return [
      say`<b style="color:#bcdcff">T</b> ${lookup(RUNE_DEF, w.type).name}を鍛える`,
      say`    <span class="lab">${traitName(w.type, { k: String(o.forgeK), lv: 0 })} Lv${String(o.forgeTo)}：${traitDescription(w.type, { k: o.forgeK, lv: o.forgeTo })}</span>`,
      say('    <span class="dim">今持っている武器が、その場で鍛えられる</span>'),
      '',
      '',
    ];
  }
  return detailLines(must(o.rune, '祭壇のルーン'));
}
/** 近くの祭壇（ui.altarNear）の、まだ取っていない選択肢（台の順） */
export const altarOpts = (): Item[] =>
  [0, 1, 2]
    .map((k) => currentLevel().items.find((o) => o.grp === ui.altarNear && o.slot === k && !o.taken))
    .filter((o): o is Item => Boolean(o));
/** 効き方のルーン ru を、袋の同じ種類（強い版でない物）と1つの強い版にまとめる。まとめたら true */
export function mergeMod(ru: Rune): boolean {
  const d = lookup(RUNE_DEF, ru.type);
  if (d.cat !== 'mod' || ru.strong) return false;
  const tw = gear.bag.find((b) => b.type === ru.type && !b.strong);
  if (!tw) return false;
  tw.strong = true;
  msg(
    say`<b class="rn" style="color:${cssOf(TIER_COL[3])}">${String(d.ch)}</b>2つの「${String(d.nm)}」のルーンが、ひとつの強い版にまとまった（${runeName(tw)}）。`,
  );
  renderHotbar();
  if (ui.invOpen) renderInv();
  return true;
}
/** 祭壇で選んだルーン ru を袋に入れる（効き方のルーンは、袋の同じ種類とまとめる） */
export function placeChosen(ru: Rune): void {
  seeRune(ru.type);
  if (mergeMod(ru)) return;
  const def = lookup(RUNE_DEF, ru.type),
    col = runeColor(ru);
  gear.bag.push(ru);
  msg(
    say`<b class="rn" style="color:${cssOf(col)}">${String(def.ch)}</b>${thingLabel(ru)}を手にした。袋に収めた。${byInput('Tab', say('[装備]'), padKey('Y'))} で付け替えられる（祭壇のそばなら詠唱はいらない）。`,
  );
  renderHotbar();
  if (ui.invOpen) renderInv();
}
/**
 * 拾ったルーン ru を、空いた所に入れる（護符は体の枠、武器は空いた手、ほかは手のルーンの枠。prefer の手を先に）。どこも空いていなければ袋。
 * 効き方のルーンは、袋の同じ種類とまとめる
 */
export function takeRune(ru: Rune, prefer?: Side | null): void {
  seeRune(ru.type);
  if (mergeMod(ru)) return;
  const def = lookup(RUNE_DEF, ru.type),
    col = runeColor(ru),
    order: Side[] = prefer ? [prefer, prefer === 'R' ? 'L' : 'R'] : ['R', 'L'],
    hs = hands();
  let where = '';
  if (def.cat === 'body') {
    const i = freeBody();
    if (i !== undefined) {
      slotSet('B', 'b' + i, ru);
      where = say('身に着けた');
    } else {
      gear.bag.push(ru);
      where = say('袋に収めた');
    }
  } else if (def.cat === 'atk') {
    const two = def.two,
      h = two ? (!hs.L.atk && !hs.R.atk ? 'R' : null) : isTwo() ? null : order.find((x) => !hs[x].atk);
    if (h) {
      equipWeapon(h, ru);
      where = two ? say('両手で持った') : say`${h === 'L' ? '左' : '右'}手に持った`;
    } else {
      gear.bag.push(ru);
      where = say('袋に収めた');
    }
  } else {
    const p = freeSlotFor(ru, order);
    if (p) {
      slotSet(p[0], p[1], ru);
      where = say`${p[0] === 'L' ? '左' : '右'}手に宿った`;
    } else {
      gear.bag.push(ru);
      where = say('袋に収めた');
    }
  }
  syncHands();
  msg(say`<b class="rn" style="color:${cssOf(col)}">${String(def.ch)}</b>${thingLabel(ru)}を手にした。${where}。`);
  renderHotbar();
  if (ui.invOpen) renderInv();
}
