import { isReading, type Reading } from './oracle.ts';
import { nth } from './array.ts';
import { ice, leaf, bone, amber, violet, silk } from './landscape.ts';
import { keyedRand } from './random.ts';
import type { Level } from './generate.ts';
import type { LevelExtra } from './state.ts';
import { VAULTS } from './vaults.ts';
import { branchAtDepth } from './strata.ts';
import { BRANCHES, FINAL_DEPTH, CURRENT_LAYOUT, type Layout } from './world.ts';
import { say } from './lang.ts';
import { landmarks } from './landmarks.ts';
import { beforePorticos, trades, type Trade } from './workshops.ts';
import { distances, steps, unsafeFloor } from './routes.ts';
import { CELL_COUNT, MAP_WIDTH as W, LQ_WATER, SF_BRIM } from './world.ts';

export const lights = {
  way: { rune: '+', name: '道案内の灯', hint: '道しるべや神託の座、階段に導く', color: leaf, shape: 'boat' },
  stone: { rune: 'ᛞ', name: '門番の灯', hint: '最初の6以上のダメージを4減らす', color: bone, shape: 'arch' },
  current: { rune: 'ᛊ', name: '渡し守の灯', hint: '水や泥の中でも足が軽くなる', color: ice, shape: 'boat' },
  mirror: { rune: 'ᛜ', name: '鏡の灯', hint: '敵の飛び道具を一度だけ打ち消す', color: violet, shape: 'ring' },
  ash: { rune: 'ᚲ', name: '火床の灯', hint: '床の火で焼けず、爆発の傷も半分になる', color: amber, shape: 'arch' },
  wind: { rune: 'ᚱ', name: '風読みの灯', hint: '走る速さが2割上がる', color: ice, shape: 'vane' },
  hush: { rune: 'ᚦ', name: '狩人の灯', hint: '忍び足でも歩く速さを保つ', color: leaf, shape: 'vane' },
  thread: { rune: 'ᚺ', name: '糸切りの灯', hint: 'クモの巣や網に足を取られない', color: silk, shape: 'ring' },
  grip: { rune: 'ᛁ', name: '氷渡りの灯', hint: '氷で滑らず、薄氷を踏み抜かない', color: ice, shape: 'arch' },
  rally: { rune: 'ᚾ', name: '弔いの灯', hint: '反撃で取り戻せる体力がゆっくり減る', color: silk, shape: 'boat' },
  step: { rune: 'ᛏ', name: '踊り子の灯', hint: '次に転がれるまでの時間が2割短くなる', color: violet, shape: 'vane' },
} as const;
export type Light = keyof typeof lights;
export type Stand = { i: number; light: Light };
export type WindFlag = { i: number; lit: boolean };
export interface Lanterns {
  flags?: WindFlag[];
  stands: Stand[];
  region: string;
  chosen?: Light;
  guide?: Trade;
  spent: boolean;
  heard?: boolean;
  sign?: number;
  read?: boolean;
  reading?: Reading;
}
const regions: Readonly<Record<string, { story: string; pool: readonly [Light, Light, Light] | readonly [Light] }>> = {
  maze: { story: '石工たちは、迷わぬよう角ごとに火を残した。', pool: ['stone', 'hush', 'wind'] },
  cavern: { story: '天井の星は、舟に揺れる灯の映りだという。', pool: ['current', 'wind', 'step'] },
  ruins: { story: '環が欠けた夜も、暦は一日進んだ。', pool: ['mirror', 'rally', 'step'] },
  magma: { story: '溶岩の向こうから、槌を打ち返す音がした。', pool: ['ash', 'stone', 'wind'] },
  abyss: { story: '最後の橋を架けたのは、向こう岸の人だった。', pool: ['mirror', 'step', 'stone'] },
  crypt: { story: '名を削られた墓にも、一つずつ灯がある。', pool: ['rally', 'hush', 'stone'] },
  lair: { story: '狩人と獣の足跡が、ここから先は重なっている。', pool: ['hush', 'step', 'stone'] },
  sunken: { story: '祈りの鐘は、水の底でも時を告げる。', pool: ['current', 'mirror', 'rally'] },
  nest: { story: '巣の端には、風を集める小さな織機があった。', pool: ['thread', 'hush', 'step'] },
  snake: { story: '鱗の裏に、古い抜け道が彫られている。', pool: ['wind', 'rally', 'hush'] },
  ice: { story: '氷の中の足跡は、こちらへ向かっている。', pool: ['grip', 'mirror', 'step'] },
  lab: { story: '対の文字を結ぶ線が、書きかけの地図に残る。', pool: ['step', 'mirror', 'rally'] },
  volcano: { story: '冷えた灰を払うと、火の鳥の羽が現れた。', pool: ['ash', 'step', 'wind'] },
  town: { story: '水時計が一周するたび、窓に明かりが一つ戻る。', pool: ['way'] },
  bigroom: { story: '旗が鳴るたび、誰もいない席から拍手が湧く。', pool: ['stone', 'step', 'mirror'] },
  oracle: { story: '予言の末尾には、まだ文字が刻まれていない。', pool: ['way'] },
  fortress: { story: '城門の蝶番には、内側から打った楔が残る。', pool: ['mirror', 'stone', 'hush'] },
  throne: { story: '王を待っていた火が、あなたの影を照らした。', pool: ['stone', 'step', 'rally'] },
};
export const lanternStory = (region: string): string => regions[region]?.story ?? '';
const near = (a: number, b: number) => Math.abs((a % W) - (b % W)) + Math.abs(Math.floor(a / W) - Math.floor(b / W));

// 実際の道の長さを測って脇へ誘う。吹き抜け・天球儀の足元と、別の道に入る所を好む。
export function lanternSites(l: Level & LevelExtra, region: string, seed: number, layout: Layout = CURRENT_LAYOUT): Lanterns | undefined {
  const deck = regions[region];
  if (!deck) return;
  const blocked = region === 'town' ? beforePorticos(l) : unsafeFloor(l);
  if (l.gate) blocked.add(l.gate.cell);
  // 下りを踏むと次の階に移る。景色の奥に灯籠を置くときも、そこへはこの階から歩いて行けるようにする。
  const exits = layout >= 4 ? new Set([l.stairs, l.upstairs, l.bstairs?.cell ?? -1, l.portal?.cell ?? -1]) : undefined;
  const start = distances(l, l.start, blocked, exits),
    end = distances(l, l.stairs, blocked),
    len = start[l.stairs] ?? -1;
  const occupied = new Set([
    l.start,
    l.dais?.center,
    l.stairs,
    l.upstairs,
    l.portal?.cell,
    l.bstairs?.cell,
    l.gate?.lever,
    ...l.items.map((o) => o.i),
    ...(l.steles ?? []).map((s) => s.i),
    ...l.traps.map((t) => t.i),
    ...l.webs.map((w) => w.i),
    ...l.teles.flatMap((t) => [t.a, t.b]),
    ...l.doors.flatMap((d) => [d.i, d.j]),
    ...l.spawns.map((s) => s.cz * W + s.cx),
  ]);
  const points = landmarks(l, seed).map((s) => s.cell);
  const ends = (l.byways ?? []).flatMap((b) => [b.a, b.b]);
  const rnd = keyedRand('lamps', seed);
  const approach = new Set(l.dais?.path);
  const candidates = [];
  let mooring: number | undefined,
    cost = Infinity;
  for (let c = 0; c < CELL_COUNT; c++) {
    const a = nth(start, c),
      b = nth(end, c);
    const water = region === 'sunken' && layout >= 10 && l.liquid[c] === LQ_WATER;
    if (
      a < 5 ||
      (b >= 0 && b < 4) ||
      (l.liquid[c] && !water) ||
      l.bridge[c] ||
      l.thin[c] ||
      l.surface[c] === SF_BRIM ||
      l.vaultCell[c] ||
      occupied.has(c) ||
      l.fixCell.has(c) ||
      l.decoCell.has(c) ||
      blocked.has(c)
    )
      continue;
    let exits = 0;
    for (const s of steps) if (nth(start, c + s) >= 0) exits++;
    if (exits < 2) continue;
    const extra = len > 0 && b >= 0 ? a + b - len : 0;
    // 増水で全ての岸が塞がる時だけ、入口から少し脇に逸れた浅瀬に舟を浮かべる。
    // 陸の灯の抽選には混ぜず、岸が一つでも空くなら、位置も灯の種類も従来通りに保つ。
    if (water) {
      const score = Math.abs(a - 8) + 2 * Math.abs(extra - 4);
      if (b >= 4 && score < cost) {
        mooring = c;
        cost = score;
      }
      continue;
    }
    const d = points.reduce((d, i) => Math.min(d, near(i, c)), 50);
    const feature = Math.max(0, 7 - Math.abs(2 - d)) + (ends.some((i) => near(i, c) <= 2) ? 4 : 0);
    const space = steps.every((s) => !occupied.has(c + s)) ? 3 : 0;
    // 中庭は街路に通り抜けられる広間。最初の灯は目印の下で、足場の端には置かない。
    const room = l.rooms[nth(l.roomOf, c)];
    const court = room?.court ? Math.max(0, 34 - 5 * near(room.cy * W + room.cx, c)) : 0;
    const refuge = l.refuge?.cells.includes(c) ? Math.max(0, 32 - 7 * near(c, l.refuge.center)) : 0;
    const arrival = region === 'town' ? Math.max(0, 14 - Math.abs(a - 12)) : 0;
    // 王に辿り着く前の備え。灯は橋を渡る前か、王座の脇に残す。
    const dais = l.dais ? Math.max(0, approach.has(c) ? 39 - 3 * Math.abs(a - 6) : 0, 20 - 3 * Math.abs(4 - near(c, l.dais.center))) : 0;
    candidates.push({
      i: c,
      inside: !!room?.court || refuge > 0,
      score:
        court +
        dais +
        refuge +
        arrival +
        feature +
        space +
        Math.min(extra, 8) -
        Math.max(0, extra - 16) * 0.48 -
        Math.max(0, a - 45) * 0.15 +
        rnd() * 4,
    });
  }
  const stands: Stand[] = [];
  const [native, left, right] = deck.pool;
  const first = !left || !right || rnd() < 0.7 ? native : rnd() < 0.5 ? left : right;
  const second = first === native ? (rnd() < 0.5 ? left : right) : native;
  // 刻印のある場所まで足を延ばすかどうか選べるように、もう一方は外に残す。
  const hasCourt = candidates.some((c) => c.inside);
  const pair = second && (hasCourt || (candidates.length >= 32 && rnd() < 0.66));
  for (const light of pair ? [first, second] : [first]) {
    if (!light) continue;
    let best;
    for (const c of candidates) {
      if (stands.length && (c.inside || near(nth(stands, 0).i, c.i) < 9)) continue;
      if (!best || (c.inside !== best.inside ? c.inside : c.score > best.score)) best = c;
    }
    if (best) stands.push({ i: best.i, light });
  }
  if (!stands.length && mooring !== undefined) stands.push({ i: mooring, light: 'current' });
  if (!stands.length) return;
  const lamps: Lanterns = { stands, region, spent: false };
  if (region === 'bigroom') {
    const flags = windFlags(l, seed, start, occupied, stands, points);
    if (flags.length) lamps.flags = flags;
  }
  if (region === 'town' || region === 'oracle') {
    const sign = guidepost(l, start, region === 'town');
    if (sign !== undefined) lamps.sign = sign;
  }
  return lamps;
}

// 二本の吹き流しは大広間の対角に。どちらの脇廊からも、柱の間を抜けて一回の回避で届く余白を残す。
function windFlags(
  l: Level,
  seed: number,
  start: Int16Array,
  occupied: Set<number | undefined>,
  stands: readonly Stand[],
  landmarks: number[],
): WindFlag[] {
  const r = nth(l.rooms, 1);
  const rnd = keyedRand('wind flags', seed);
  const direction = rnd() < 0.5 ? 1 : -1;
  const free = (i: number) =>
    nth(start, i) >= 0 &&
    l.roomOf[i] === 1 &&
    !l.liquid[i] &&
    !l.bridge[i] &&
    !l.thin[i] &&
    !l.fixCell.has(i) &&
    !l.decoCell.has(i) &&
    !occupied.has(i);
  const flags: WindFlag[] = [];
  for (const end of [-1, 1]) {
    const x0 = r.cx + end * (0.21 + rnd() * 0.11) * r.w;
    const z0 = r.cy + end * direction * (2 + rnd() * 3);
    let at,
      best = Infinity;
    for (const i of r.cells) {
      const x = i % W,
        z = Math.floor(i / W);
      if ((x - r.cx) * end < 4 || (z - r.cy) * end * direction < 1 || Math.abs(z - r.cy) > 7) continue;
      const score = Math.abs(x - x0) + 1.35 * Math.abs(z - z0);
      if (score >= best || (x - r.x - 5) % 6 === 0 || stands.some((s) => near(s.i, i) < 4) || landmarks.some((c) => near(c, i) < 3))
        continue;
      if (![i - 2, i - 1, i, i + 1, i + 2, i - W, i + W].every(free)) continue;
      best = score;
      at = i;
    }
    if (at === undefined) return [];
    flags.push({ i: at, lit: false });
  }
  return flags;
}

export function ringFlag(lamps: Lanterns, i: number): 0 | 1 | 2 {
  const flags = lamps.flags;
  if (!flags) return 0;
  const flag = flags.find((f) => f.i === i);
  if (!flag || flag.lit) return 0;
  flag.lit = true;
  lamps.read = true;
  return flags.every((f) => f.lit) ? 2 : 1;
}

// 祭壇の中心は固体。立てる側を選ぶ。神殿のない町なら店、次いで泉の広場へ。
function guidepost(l: Level, start: Int16Array, town: boolean): number | undefined {
  const around = town ? steps : [...steps, -W - 1, -W + 1, W - 1, W + 1];
  const nearDais = l.rooms.flatMap((r) => (r.valtar ?? []).flatMap((i) => around.map((s) => s + i))).filter((c) => nth(start, c) > 0);
  const free = (c: number) => !l.liquid[c] && !l.fixCell.has(c) && !l.decoCell.has(c) && !l.items.some((o) => o.i === c);
  const foot = nearDais.find(free) ?? nearDais.find((c) => !l.liquid[c]) ?? nearDais[0];
  if (foot !== undefined || !town) return foot;
  for (const k of ['shop', 'townFountain']) {
    const n = VAULTS.findIndex((v) => v.k === k) + 1;
    for (let c = 0; c < CELL_COUNT; c++) if (l.vaultCell[c] === n && nth(start, c) > 0 && free(c)) return c;
  }
  return;
}

export function marketSigns(runSeed: number, layout?: Layout): string[] {
  const names: string[] = [];
  for (let d = 3; d < FINAL_DEPTH && names.length < 2; d++) {
    const k = branchAtDepth(d, runSeed, layout);
    if (k && BRANCHES[k]) names.push(say`深度${d}の支道　${BRANCHES[k].name}`);
  }
  return names;
}

export function chooseLight(lamps: Lanterns, at: number): Light | undefined {
  const stand = lamps.stands.find((s) => s.i === at);
  if (lamps.chosen || !stand) return;
  lamps.chosen = stand.light;
  return stand.light;
}

export const burning = (lamps: Lanterns | undefined): Light | undefined => (lamps?.spent ? undefined : lamps?.chosen);

/** 町と神託所の灯。未訪の目的地が尽きたら階段へ導く。 */
export function trail(l: Level, from: number, targets: readonly number[]): number[] {
  const blocked = unsafeFloor(l);
  if (l.gate) blocked.add(l.gate.cell);
  // 階段脇から見て最短でも、踏み越えた時点でこの階を出てしまう。
  if (targets.length && !targets.includes(l.stairs)) blocked.add(l.stairs);
  const dist = distances(l, from, blocked);
  let goal = targets.length ? -1 : l.stairs,
    best = Infinity;
  for (const c of targets)
    if (nth(dist, c) >= 0 && nth(dist, c) < best) {
      best = nth(dist, c);
      goal = c;
    }
  const path = [goal];
  if (goal < 0 || nth(dist, goal) < 0) return [];
  while (goal !== from) {
    const offset = steps.find((s) => dist[goal + s] === nth(dist, goal) - 1);
    if (!offset) return [];
    goal += offset;
    path.push(goal);
  }
  return path.reverse().slice(0, 9);
}
export function spendLight(lamps: Lanterns | undefined, type: Light): boolean {
  if (!lamps || burning(lamps) !== type) return false;
  lamps.spent = true;
  return true;
}

export function isLanterns(x: unknown): x is Lanterns {
  if (!x || typeof x !== 'object' || !('region' in x) || !('stands' in x) || !('spent' in x)) return false;
  const { region, stands, spent } = x,
    chosen = 'chosen' in x ? x.chosen : undefined,
    sign = 'sign' in x ? x.sign : undefined,
    flags = 'flags' in x ? x.flags : undefined,
    heard = 'heard' in x ? x.heard : undefined;
  return (
    typeof region === 'string' &&
    Object.hasOwn(regions, region) &&
    Array.isArray(stands) &&
    stands.length > 0 &&
    stands.length <= 2 &&
    stands.every(
      (s) => s && Number.isInteger(s.i) && s.i >= 0 && s.i < CELL_COUNT && typeof s.light === 'string' && Object.hasOwn(lights, s.light),
    ) &&
    (flags === undefined ||
      (region === 'bigroom' &&
        Array.isArray(flags) &&
        flags.length === 2 &&
        flags.every(
          (f) =>
            f && Number.isInteger(f.i) && f.i >= 0 && f.i < CELL_COUNT && typeof f.lit === 'boolean' && !stands.some((s) => s.i === f.i),
        ) &&
        flags[0].i !== flags[1].i)) &&
    (!('guide' in x) || (region === 'town' && typeof x.guide === 'string' && Object.hasOwn(trades, x.guide))) &&
    (chosen === undefined || stands.some((s) => s.light === chosen)) &&
    (!('read' in x) || typeof x.read === 'boolean') &&
    (!('reading' in x) || (region === 'oracle' && 'read' in x && x.read === true && isReading(x.reading))) &&
    (sign === undefined || (typeof sign === 'number' && Number.isInteger(sign) && sign >= 0 && sign < CELL_COUNT)) &&
    (heard === undefined || typeof heard === 'boolean') &&
    typeof spent === 'boolean'
  );
}
