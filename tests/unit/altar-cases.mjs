// 生成器の変更と祭壇の変更を切り分けるため、ここでは小さな階を手で作る。
import { UNLOCKS } from '../../src/lib/progress.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { RUNE_TYPES, TRAITS } from '../../src/lib/runes.ts';
import { adventure, gear, currentLocation, player, saved } from '../../src/lib/state.ts';
import { LQ_WATER, MAP_HEIGHT, MAP_WIDTH, CELL_COUNT, TILE_FLOOR, TILE_WALL } from '../../src/lib/world.ts';

const HOSTILE = ['r', 'k', 'j', 'e', 'm', 'g', 'c', 'v'];

/** 小さな階：壁の中に四角い部屋を12個（0番は始まりの部屋）。床の一部は水、一部は固い物。湧く所は、部屋の中に群れで */
function makeLevel(r) {
  const tile = new Uint8Array(CELL_COUNT).fill(TILE_WALL),
    liquid = new Uint8Array(CELL_COUNT),
    roomOf = new Int16Array(CELL_COUNT).fill(-1),
    solid = new Map(),
    rooms = [],
    spawns = [];
  for (let k = 0; k < 12; k++) {
    const w = 3 + Math.floor(r() * 8),
      h = 3 + Math.floor(r() * 8),
      x0 = 1 + Math.floor(r() * (MAP_WIDTH - w - 2)),
      z0 = 1 + Math.floor(r() * (MAP_HEIGHT - h - 2)),
      cells = [];
    for (let z = z0; z < z0 + h; z++)
      for (let x = x0; x < x0 + w; x++) {
        const i = z * MAP_WIDTH + x;
        if (roomOf[i] >= 0) continue;
        tile[i] = TILE_FLOOR;
        roomOf[i] = k;
        cells.push(i);
        if (r() < 0.08) liquid[i] = LQ_WATER;
        else if (r() < 0.04) solid.set(i, 0.5);
      }
    rooms.push({ cells, cave: r() < 0.5 });
    const g = k + 1;
    for (let n = 0, m = Math.floor(r() * 4); n < m && cells.length; n++) {
      const c = cells[Math.floor(r() * cells.length)];
      spawns.push({ key: HOSTILE[Math.floor(r() * HOSTILE.length)], cx: c % MAP_WIDTH, cz: (c / MAP_WIDTH) | 0, g, lead: n === 0 });
    }
  }
  if (r() < 0.3) spawns.push({ key: 'lord', cx: 5, cz: 5, g: 99 });
  return { tile, liquid, roomOf, solid, rooms, spawns, items: [], stratum: { special: r() < 0.1 }, finalVault: r() < 0.1 };
}
const rune = (r, type, uid) => {
  const ru = { uid, type };
  if (RUNE_TYPES.atk.includes(type) && r() < 0.6)
    ru.traits = Object.keys(TRAITS[type] || {})
      .filter(() => r() < 0.4)
      .map((k) => ({ k, lv: 1 + Math.floor(r() * 5) }));
  if (r() < 0.2) ru.strong = true;
  return ru;
};
const pickT = (r, c) => RUNE_TYPES[c][Math.floor(r() * RUNE_TYPES[c].length)];
const show = (v) =>
  JSON.stringify(v, (k, x) =>
    x === undefined ? 'undefined' : typeof x === 'number' && !Number.isFinite(x) ? String(x) : x instanceof Map ? [...x] : x,
  );

/** seeds：場合の数 */
export function altarCases(F, seeds) {
  const out = [],
    saved0 = {
      random: Math.random,
      currentLocation: { level: currentLocation.level, depth: currentLocation.depth, monsters: currentLocation.monsters },
      gear: { hands: gear.hands, runeUid: gear.runeUid },
      adventure: { runSeed: adventure.runSeed, maxHp: adventure.maxHp, runState: adventure.runState },
      hp: player.hp,
      saved: { unlockAll: saved.unlockAll, progress: saved.progress },
    };
  try {
    for (let s = 1; s <= seeds; s++) {
      const r = mulberry32(s);
      const D = makeLevel(r);
      currentLocation.level = D;
      currentLocation.depth = 1 + Math.floor(r() * 13);
      adventure.runSeed = Math.floor(r() * 2 ** 31);
      adventure.maxHp = 40 + Math.floor(r() * 40);
      adventure.runState = { ...saved0.adventure.runState, bodyOpen: Math.floor(r() * 4) };
      player.hp = r() * adventure.maxHp;
      saved.unlockAll = r() < 0.3;
      saved.progress = { ...saved0.saved.progress, unl: UNLOCKS.filter(() => r() < 0.5).map((u) => u.id) };
      let uid = 100;
      const hand = (atk) => ({
        atk,
        slots: Array.from({ length: 4 }, () => (r() < 0.4 ? rune(r, pickT(r, ['elem', 'trig', 'mod'][Math.floor(r() * 3)]), uid++) : null)),
        slotN: 2 + Math.floor(r() * 3),
        turn: 0,
        elem: null,
        trig: null,
      });
      const w1 = r() < 0.9 ? rune(r, pickT(r, 'atk'), uid++) : null,
        w2 = r() < 0.3 ? w1 : r() < 0.9 ? rune(r, pickT(r, 'atk'), uid++) : null;
      gear.hands = {
        L: hand(w1),
        R: hand(w2),
        B: { b0: r() < 0.5 ? rune(r, pickT(r, 'body'), uid++) : null, b1: r() < 0.5 ? rune(r, pickT(r, 'body'), uid++) : null },
      };
      gear.runeUid = 500;
      currentLocation.monsters = Array.from({ length: Math.floor(r() * 5) }, () => ({
        x: 0,
        z: 0,
        ty: {},
        dead: r() < 0.3,
        g: Math.floor(r() * 6),
      }));
      const res = [];
      Math.random = mulberry32(s * 13 + 5);
      const rr = mulberry32(s * 17 + 3);
      const floors = [];
      for (let i = 0; i < CELL_COUNT; i++) if (D.tile[i] === TILE_FLOOR && !D.liquid[i]) floors.push(i);
      const cell = () => floors[Math.floor(r() * floors.length)];
      try {
        res.push(
          F.unlocked(UNLOCKS[Math.floor(r() * UNLOCKS.length)].id),
          F.lockedOf('weapon', pickT(r, 'atk')),
          F.lockedOf('rune', 'poison'),
          F.weaponPool(),
        );
        for (let k = 0; k < 4; k++)
          res.push(
            F.randomRuneType(
              rr,
              r() < 0.5 ? undefined : { atk: r() * 0.3, elem: r() * 0.4, trig: r() * 0.2, mod: r() * 0.4, body: r() * 0.2 },
            ),
          );
        res.push(F.hostileKeys(), F.nextGroup());
        for (let k = 0; k < 3; k++) res.push(F.addGuards(cell(), rr));
        res.push(F.forgeOptions(Math.floor(r() * 4), () => Math.random()).map((f) => [f.w.uid, f.k, f.from, f.to]));
        for (const k of ['cavern', 'ruins', 'magma', 'deep']) res.push(F.forgeDepthOf(k));
        res.push(F.vaultArea({ i: cell() }, 1 + Math.floor(r() * 4)));
        // 祭壇：ルーンの祭壇・主の祭壇（番人つき）・鍛えの祭壇。2回目の altarFill は何もしない
        F.placeAltar(cell(), 'a0');
        F.placeAltar(cell(), 'a1', { lord: true, guardG: Math.floor(r() * 6) });
        F.placeAltar(cell(), 'a2', { forge: true });
        for (const g of ['a0', 'a1', 'a2', 'nope', 'a0']) F.altarFill(g, () => Math.random());
        for (const it of D.items) if (it.altar && it.opt) res.push(F.altarLine(it), F.guardedNow(it));
        res.push(F.altarLine({ opt: 'open', label: r() < 0.8 ? '左手の枠' : undefined }));
        res.push(F.guardedNow({ guardG: Math.floor(r() * 6) }), F.guardedNow({}));
        // 泉（候補の部屋の外れ det はでたらめ。選ぶ関数がある時と無い時）
        const scored = D.rooms.map((ro, ri) => ({ ri, ro, det: Math.floor(r() * 10) })).filter(() => r() < 0.7);
        const free = (c) => D.tile[c] === TILE_FLOOR && !D.liquid[c];
        for (let k = 0; k < 4; k++)
          F.placeSpring(
            rr,
            free,
            r() < 0.15 ? undefined : scored,
            r() < 0.3 ? (list) => list[Math.floor(r() * (list.length + 1))] ?? null : undefined,
          );
      } catch (e) {
        res.push('ERR ' + String(e.message).slice(0, 60));
      }
      out.push(show({ res, items: D.items, spawns: D.spawns, uid: gear.runeUid }));
    }
  } finally {
    Math.random = saved0.random;
    Object.assign(currentLocation, saved0.currentLocation);
    Object.assign(gear, saved0.gear);
    Object.assign(adventure, saved0.adventure);
    player.hp = saved0.hp;
    Object.assign(saved, saved0.saved);
  }
  return out.join('\n');
}
