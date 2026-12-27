import { aimOrigin } from './aim.ts';
import { guardedNow, takeRune } from './altars.ts';
import { lookup, must, nth } from './array.ts';
import { damageMonster, gainExp, hurtPlayer } from './combat.ts';
import { type Side, equipWeapon, makeRune } from './gear.ts';
import { renderHotbar } from './hotbar.ts';
import { buildIntroPanel } from './intro.ts';
import { getLegend } from './legend.ts';
import { interAt, newLevel, showStratum } from './levels.ts';
import { LEGEND_ORDER } from './names.ts';
import { omenOf, stairsGuarded } from './omens.ts';
import { openSlot } from './pickup.ts';
import { clamp } from './rng.ts';
import { RUNE_DEF, RUNE_TYPES } from './runes.ts';
import { decode, saveMeta } from './save.ts';
import { tryLock } from './screens.ts';
import { currentLevel, adventure, clock, fight, gear, currentLocation, player, saved, TEST, ui } from './state.ts';
import { isPaused, renderStatus } from './status.ts';
import { SPECIALS, STRATA } from './strata.ts';
import { boxText } from './text.ts';
import { loreLeft } from './unlocks.ts';
import { BRANCHES, CELL, cellCenter, FINAL_DEPTH, LQ_DEEP, MAP_HEIGHT, MAP_WIDTH, REALMS, TILE_FLOOR } from './world.ts';

declare global {
  interface Window {
    /** 開発用の命令（initDbg が置く） */
    dbg: unknown;
  }
}
/** 特別な階の表を、無い鍵もある表として読む */
const specials: Readonly<Record<string, (typeof SPECIALS)[keyof typeof SPECIALS] | undefined>> = SPECIALS;

function dbgEnter(): void {
  const keepB = currentLocation.branch,
    keepR = currentLocation.realm,
    keepI = currentLocation.inter,
    keepD = currentLocation.depth;
  if (!ui.started) {
    ui.startDepth = keepD;
    // 保存してある探索があっても、確かめずに新しく入る（もう一度押して確かめる待ちを、済んだ事にする）
    ui.restartConfirmUntilMs = performance.now() + 4000;
    must(document.getElementById('enter'), '［迷宮に入る］').click();
  }
  currentLocation.branch = keepB;
  currentLocation.realm = keepR;
  currentLocation.inter = keepI;
  currentLocation.depth = keepD;
  newLevel();
  if (currentLocation.level) showStratum(currentLocation.level.stratum);
}
function dbgNear(cell: number | null | undefined): boolean {
  if (cell == null || cell < 0) return false;
  let best = -1,
    bd = 1e9;
  const cx = cell % MAP_WIDTH,
    cz = (cell / MAP_WIDTH) | 0;
  for (let dz = -3; dz <= 3; dz++)
    for (let dx = -3; dx <= 3; dx++) {
      if (cx + dx < 0 || cx + dx >= MAP_WIDTH || cz + dz < 0 || cz + dz >= MAP_HEIGHT) continue;
      const i = (cz + dz) * MAP_WIDTH + cx + dx;
      if (i === cell || currentLevel().tile[i] !== TILE_FLOOR || currentLevel().liquid[i] === LQ_DEEP) continue;
      const d = Math.abs(Math.hypot(dx, dz) - 2);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
  if (best < 0) return false;
  const [tx, tz] = cellCenter(cell),
    [x, z] = cellCenter(best);
  player.x = x;
  player.z = z;
  player.yaw = Math.atan2(-(tx - x), -(tz - z));
  player.pitch = -0.25;
  return true;
}
/** 開発用の命令（F2 の画面と window.dbg が使う） */
export const dbg = {
  help(): string {
    return (
      'dbg.info() / go(深度) / branch(key,階) / realm(key) / to("stairs"|"branch"|"portal"|"lord"|"altar"|"vault") / god(on) / heal() / reveal() / give("slot"|"body"|"runes"|"legends") / kill("lord"|"near") / open() / step(x,z) / look(x,y,z) / items() / clear() / saves()   支道: ' +
      Object.keys(BRANCHES).join(',') +
      '   異界: ' +
      Object.keys(REALMS).join(',')
    );
  },
  info() {
    const o = currentLocation.level ? omenOf() : null;
    return {
      seed: adventure.runSeed,
      depth: currentLocation.depth,
      inter: currentLocation.inter ? currentLocation.inter.key : null,
      branch: currentLocation.branch ? { ...currentLocation.branch } : null,
      realm: currentLocation.realm ? { ...currentLocation.realm } : null,
      stratum: currentLocation.level && currentLocation.level.stratum ? currentLocation.level.stratum.name : '',
      hp: Math.round(player.hp),
      god: ui.godMode,
      // oxlint-disable-next-line typescript/consistent-type-assertions -- 支道の階段の時だけ strong がある（無ければ undefined のまま）
      next: o && o.stairs ? o.stairs.kind + ':' + o.stairs.key + ((o.stairs as { strong?: boolean }).strong ? ' (strong)' : '') : null,
      branchDoor: o && o.branch ? o.branch.key : null,
      portal: o && o.portal ? o.portal.key : null,
      lord: currentLocation.monsters.some((m) => m.key === 'lord' && !m.dead),
      monsters: currentLocation.monsters.filter((m) => !m.dead).length,
      bodyOpen: adventure.runState.bodyOpen || 0,
      altars: new Set((currentLevel().items || []).filter((o) => o.altar && !o.taken).map((o) => o.grp)).size,
      springs: (currentLevel().items || []).filter((o) => o.kind === 'spring' && !o.taken).length,
      startPos: currentLocation.level ? cellCenter(currentLocation.level.start).map((v) => +v.toFixed(1)) : null,
      hub:
        currentLocation.level && currentLocation.level.hub
          ? [+(currentLocation.level.hub.cx * CELL + 1).toFixed(1), +(currentLocation.level.hub.cz * CELL + 1).toFixed(1)]
          : null,
      hubNear: currentLocation.level ? currentLocation.level.hubNear : null,
      stairGuard: currentLocation.level && currentLocation.level.stairGuard !== undefined ? stairsGuarded() : null,
      stairsPos:
        currentLocation.level && currentLocation.level.stairs >= 0
          ? cellCenter(currentLocation.level.stairs).map((v) => +v.toFixed(1))
          : null,
      upPos:
        currentLocation.level && currentLocation.level.upstairs >= 0
          ? cellCenter(currentLocation.level.upstairs).map((v) => +v.toFixed(1))
          : null,
      guarded: new Set(
        (currentLevel().items || []).filter((o) => o.altar && !o.taken && o.guardG !== undefined && guardedNow(o)).map((o) => o.grp),
      ).size,
      elite: currentLocation.monsters.some((m) => m.elite && !m.dead),
      elitePrize: (currentLevel().items || []).some((o) => o.elitePrize && !o.taken),
      eliteWhy: currentLevel().eliteWhy || null,
      looseRunes: (currentLevel().items || []).filter((o) => o.kind === 'rune' && !o.altar && !o.vault && !o.pedestal && !o.taken).length,
      vault: (() => {
        const v = (currentLevel().items || []).find((o) => o.vault);
        return v ? { ev: v.ev, taken: v.taken, gateOpen: !!(currentLevel().gate && must(currentLevel().gate, '鉄格子 gate').open) } : null;
      })(),
    };
  },
  go(d: number) {
    currentLocation.branch = null;
    currentLocation.realm = null;
    currentLocation.inter = null;
    currentLocation.depth = clamp(d | 0, 1, FINAL_DEPTH);
    dbgEnter();
    return dbg.info();
  },
  branch(key: string, lvl?: number, fromDepth?: number) {
    const B = BRANCHES[key];
    if (!B) return 'no such branch: ' + Object.keys(BRANCHES).join(',');
    currentLocation.realm = null;
    currentLocation.inter = null;
    const at = fromDepth && Number.isInteger(fromDepth) && fromDepth > 0 && fromDepth < FINAL_DEPTH ? fromDepth : nth(B.at, 0);
    currentLocation.branch = { key, lvl: clamp(lvl || 1, 1, B.len), len: B.len, ret: at + 1 };
    currentLocation.depth = at;
    dbgEnter();
    return dbg.info();
  },
  inter(key: string) {
    if (!specials[key]) return 'no such place: ' + Object.keys(SPECIALS).join(',');
    const at = must(interAt(key), '特別な階の場所');
    currentLocation.branch = null;
    currentLocation.realm = null;
    currentLocation.depth = at;
    currentLocation.inter = { key, after: at };
    dbgEnter();
    return dbg.info();
  },
  realm(key: string) {
    if (!REALMS[key]) return 'no such realm: ' + Object.keys(REALMS).join(',');
    currentLocation.branch = null;
    currentLocation.inter = null;
    currentLocation.realm = { key, ret: currentLocation.depth + 1 };
    dbgEnter();
    return dbg.info();
  },
  to(what: string | null) {
    if (!currentLocation.level) return false;
    const cell =
      what === 'forge'
        ? ((currentLocation.level.items || []).find((o) => o.forge && !o.taken) || { i: -1 }).i
        : what === 'hub'
          ? currentLocation.level.hub
            ? Math.round(currentLocation.level.hub.cz) * MAP_WIDTH + Math.round(currentLocation.level.hub.cx)
            : -1
          : what === 'spring'
            ? ((currentLocation.level.items || []).find((o) => o.kind === 'spring' && !o.taken) || { i: -1 }).i
            : what === 'altar'
              ? ((currentLocation.level.items || []).find((o) => o.altar && !o.taken) || { i: -1 }).i
              : what === 'elite'
                ? ((currentLocation.level.items || []).find((o) => o.elitePrize && !o.taken) || { i: -1 }).i
                : what === 'vault'
                  ? currentLocation.level.gate
                    ? currentLocation.level.gate.cell
                    : -1
                  : what === 'stairs'
                    ? currentLocation.level.stairs
                    : what === 'branch'
                      ? currentLocation.level.bstairs && currentLocation.level.bstairs.cell
                      : what === 'portal'
                        ? currentLocation.level.portal && currentLocation.level.portal.cell
                        : what === 'lord'
                          ? (() => {
                              const m = currentLocation.monsters.find((m) => (m.key === 'lord' || m.key === 'final') && !m.dead);
                              return m ? m.cz * MAP_WIDTH + m.cx : -1;
                            })()
                          : -1;
    return dbgNear(cell);
  },
  god(on?: boolean) {
    ui.godMode = on === undefined ? !ui.godMode : !!on;
    return ui.godMode;
  },
  heal() {
    player.hp = adventure.maxHp;
    return player.hp;
  },
  reveal() {
    currentLocation.explored.fill(1);
    return true;
  },
  give(what: string) {
    if (what === 'slot') openSlot(((player.z / CELL) | 0) * MAP_WIDTH + ((player.x / CELL) | 0));
    else if (what === 'body') {
      for (const t of RUNE_TYPES.body) takeRune(makeRune(t));
    } else if (what === 'runes') {
      for (const t of Object.keys(RUNE_DEF))
        if (
          lookup(RUNE_DEF, t).cat !== 'sub' &&
          lookup(RUNE_DEF, t).cat !== 'open' &&
          (lookup(RUNE_DEF, t).cat !== 'mod' || RUNE_TYPES.mod.includes(t))
        )
          takeRune(makeRune(t));
    } else if (what === 'legends') {
      const L = getLegend();
      if (L) {
        for (const k of LEGEND_ORDER) L.have.add(k);
        renderStatus();
      }
    } else return 'give: slot / body / runes / legends';
    renderHotbar();
    return true;
  },
  kill(what?: string) {
    if (what === 'guards') {
      const gs = new Set(
        (currentLevel().items || [])
          .filter(
            (o) => !o.taken && o.guardG !== undefined && Math.hypot(cellCenter(o.i)[0] - player.x, cellCenter(o.i)[1] - player.z) < 18,
          )
          .map((o) => o.guardG),
      );
      let n = 0;
      for (const m of currentLocation.monsters)
        if (!m.dead && gs.has(m.g)) {
          damageMonster(m, 99999, 'debug');
          n++;
        }
      return n;
    }
    const m =
      what === 'lord'
        ? currentLocation.monsters.find((m) => (m.key === 'lord' || m.key === 'final') && !m.dead)
        : currentLocation.monsters
            .filter((m) => !m.dead)
            .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))[0];
    if (!m) return false;
    damageMonster(m, 99999, 'debug');
    return true;
  },
  open() {
    if (!currentLocation.level || !currentLocation.level.gate) return false;
    currentLocation.level.gate.open = true;
    return true;
  },
  step(x: number, z: number) {
    player.x = x;
    player.z = z;
    return [x, z];
  },
  lore(n?: number) {
    saved.progress.lore = (saved.progress.lore || 0) + (n || 50);
    saveMeta();
    return loreLeft();
  },
  exp(n?: number) {
    gainExp(n || 20);
    return { lvl: adventure.progress.n, exp: adventure.progress.exp, pending: adventure.progress.pending };
  },
  hurt(n?: number, from?: { x: number; z: number }) {
    const g = ui.godMode;
    ui.godMode = false;
    hurtPlayer(n || 5, 'debug', from);
    ui.godMode = g;
    return { hp: +player.hp.toFixed(1), rally: +(player.rally || 0).toFixed(1) };
  },
  hit(n?: number) {
    const m = currentLocation.monsters
      .filter((m) => !m.dead && !m.ty.critter && !m.ty.peaceful)
      .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))[0];
    if (!m) return false;
    m.playerT = clock.gameTimeSeconds;
    damageMonster(m, n || 4, 'magic');
    return { target: m.ty.name, dead: m.dead };
  },
  hp() {
    return { hp: +player.hp.toFixed(1), rally: +(player.rally || 0).toFixed(1), motes: fight.rallyMotes.length };
  },
  look(x: number, y: number, z: number) {
    const [ox, oy, oz] = aimOrigin();
    player.yaw = Math.atan2(-(x - ox), -(z - oz));
    player.pitch = Math.atan2(y - oy, Math.hypot(x - ox, z - oz));
    return [player.yaw, player.pitch];
  },
  items() {
    return (currentLevel().items || [])
      .filter((o) => !o.taken)
      .map((o) => ({
        kind: o.kind,
        opt: o.opt || null,
        altar: !!o.altar,
        vault: !!o.vault,
        lord: !!o.lord,
        type: o.rune ? o.rune.type : null,
        pos: cellCenter(o.i).map((v) => +v.toFixed(2)),
        slot: o.slot,
      }));
  },
  /** 保存してある記録を、化かす前の値に戻して見る（名前 → 値。化かしていない設定は、そのままの文字） */
  saves(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k === null || !k.startsWith('al_')) continue;
        const v = localStorage.getItem(k);
        out[k] = decode(v) ?? v;
      }
    } catch {
      // 保存が使えない時は、空のまま
    }
    return out;
  },
  clear() {
    const n0 = currentLocation.monsters.length;
    currentLocation.monsters = currentLocation.monsters.filter(
      (m) => m.ty.boss || m.key === 'lord' || m.key === 'final' || m.ty.critter || Math.hypot(m.x - player.x, m.z - player.z) > 25,
    );
    return n0 - currentLocation.monsters.length;
  },
};
/** window.dbg に置く（開発用モードがオフの時は、命令を動かさずにわけの文を返す） */
export function initDbg(): void {
  window.dbg = new Proxy(dbg, {
    get(o, k) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- 命令の名前で引く（無い名前なら undefined のまま返す）
      const v = (o as Record<string | symbol, unknown>)[k];
      if (typeof v !== 'function') return v;
      return (...a: unknown[]) =>
        saved.unlockAll ? v(...a) : '開発用モードがオフです（URL に ?dev=1 を付けるか、タイトルの［開発用モード］でオンにしてください）';
    },
  });
}
// the F2 screen
export function setDbg(on: boolean): void {
  if (on === ui.dbgOpen) return;
  if (on && (!saved.unlockAll || !ui.started || adventure.dead)) return;
  ui.dbgOpen = on;
  document.body.classList.toggle('paused', isPaused());
  const el = document.getElementById('dbgp');
  if (!el) return;
  el.classList.toggle('show', on);
  if (on) {
    renderDbg();
    if (document.pointerLockElement) document.exitPointerLock();
  } else tryLock();
}
function renderDbg(): void {
  const el = document.getElementById('dbgp');
  if (!el) return;
  const f = (t: string) => `<span class="f">${t}</span>`,
    I = dbg.info(),
    B = (c: string, t: string | number) => `<button class="row" data-c="${c}">[${t}]</button>`;
  const where = I.realm
    ? `異界：${lookup(REALMS, I.realm.key).name}`
    : I.branch
      ? `支道：${lookup(BRANCHES, I.branch.key).name} ${I.branch.lvl}/${I.branch.len}階`
      : `深度 ${I.depth}`;
  const nx = I.next
    ? (() => {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- next は info が作る「種類:鍵」の形
        const [k, v] = I.next.split(':') as [string, string];
        const key = v.replace(' (strong)', '');
        return k === 'stratum'
          ? // oxlint-disable-next-line typescript/consistent-type-assertions -- 無い層なら名前も無い
            ((STRATA.find((s) => s.k === key) || {}) as { name?: string }).name
          : k === 'special'
            ? lookup(SPECIALS, key).name
            : lookup(BRANCHES, key).name + (v.includes('strong') ? '（主の階へ）' : '');
      })()
    : '変わらない';
  const rows = [
    f('+-- デバッグ ---'),
    `${f('|')} 今　${where}　${I.stratum}　シード ${I.seed}　体力 ${I.hp}/${adventure.maxHp}`,
    `${f('|')} 先　下り階段の先：${nx}　支道の入口：${I.branchDoor ? lookup(BRANCHES, I.branchDoor).name : 'なし'}　門：${I.portal ? lookup(REALMS, I.portal).name : 'なし'}`,
    `${f('|')} 　　祭壇：${I.altars}　宝物庫：${I.vault ? (I.vault.ev === 'guard' ? '番人' : '崩落') + (I.vault.taken ? '（取った）' : '') : 'なし'}`,
    f('|'),
    `${f('|')} 深度　` + Array.from({ length: FINAL_DEPTH }, (_, i) => B('go:' + (i + 1), i + 1)).join(''),
    ...Object.keys(BRANCHES).map(
      (k) =>
        `${f('|')} 支道　${lookup(BRANCHES, k).name}　` +
        Array.from({ length: lookup(BRANCHES, k).len }, (_, i) => B(`br:${k}:${i + 1}`, i + 1 + '階')).join(''),
    ),
    `${f('|')} 異界　` +
      Object.keys(REALMS)
        .map((k) => B('re:' + k, lookup(REALMS, k).name))
        .join(' '),
    f('|'),
    `${f('|')} 跳ぶ　${B('to:stairs', '下り階段')} ${B('to:branch', '支道の入口')} ${B('to:portal', '異界の門')} ${B('to:lord', '主')} ${B('to:altar', '祭壇')} ${B('to:vault', '宝物庫')}`,
    `${f('|')} 体　　${B('god', '無敵：' + (ui.godMode ? 'オン' : 'オフ'))} ${B('heal', '全快')}　　見る　${B('reveal', '地図を明かす')}`,
    `${f('|')} 得る　${B('give:slot', '空の枠')} ${B('give:body', '補助のルーン全種')} ${B('give:runes', 'すべてのルーン')} ${B('give:legends', '伝説の三つ')}`,
    `${f('|')} 敵　　${B('clear', '周りの敵を消す')} ${B('kill:lord', '主を倒す')}　　仕掛け　${B('open', '鉄格子を開ける')}`,
    f('|'),
    `${f('|')} <span class="lab">F2 か Esc で閉じる。同じことは、コンソールの dbg.help() からもできる</span>`,
    f('+---'),
  ];
  el.innerHTML = boxText(rows);
  for (const b of el.querySelectorAll<HTMLElement>('button[data-c]'))
    b.onclick = () => {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- ボタンの data-c は、上で「命令:引数:引数」の形で書いた（無い所は undefined のまま）
      const [c, a, b2] = must(b.dataset['c'], 'ボタンの命令').split(':') as [string, string, string];
      if (c === 'go') dbg.go(+a);
      else if (c === 'br') dbg.branch(a, +b2);
      else if (c === 're') dbg.realm(a);
      else if (c === 'to') dbg.to(a);
      else if (c === 'god') dbg.god();
      else if (c === 'heal') dbg.heal();
      else if (c === 'reveal') dbg.reveal();
      else if (c === 'give') dbg.give(a);
      else if (c === 'clear') dbg.clear();
      else if (c === 'kill') dbg.kill(a);
      else if (c === 'open') dbg.open();
      if (['go', 'br', 're', 'to'].includes(c)) setDbg(false);
      else renderDbg();
    };
}
// Artifact はリンクのクエリを渡さないため、プレビューの開始条件をビルド時に埋め込む。
declare const __AL_PRESET__: string | undefined;
/** 手に持つ物と袋に入れる物（URL の指定 hands・bag を読み解いた物）と、読めなかった指定のわけ */
export interface Loadout {
  hands: [Side, string | null][];
  bag: string[];
  errs: string[];
}
/**
 * URL の指定 hands（'L:dash,R:orb'。両手持ちと、手を書かない物は 'gsword'・'blade' のように右手。'L:-' は素手）と
 * bag（'blade,rapid,fire'。RUNE_DEF の鍵）を読み解く。表に無い鍵・武器でない物を手に、などは errs に入れて、その指定だけ飛ばす
 */
export function parseLoadout(hands: string, bag: string): Loadout {
  const out: Loadout = { hands: [], bag: [], errs: [] },
    list = (v: string): string[] =>
      v
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
  for (const item of list(hands)) {
    const m = /^(?:([LR]):)?(.+)$/.exec(item),
      side: Side = m?.[1] === 'L' ? 'L' : 'R',
      type = m?.[2] ?? '';
    if (type === '-') out.hands.push([side, null]);
    else if (RUNE_DEF[type]?.cat === 'atk') out.hands.push([side, type]);
    else out.errs.push(`hands: ${item}（武器の鍵ではない）`);
  }
  for (const type of list(bag)) {
    if (RUNE_DEF[type]) out.bag.push(type);
    else out.errs.push(`bag: ${type}（ルーンの鍵ではない）`);
  }
  return out;
}
// URL options: ?dev=1&seed=123&depth=8 | branch=crypt:2 | realm=ice &to=stairs &god=1 &reveal=1 &give=slot,body &hands=L:dash,R:orb &bag=blade,fire
// ページの URL に dev も test も無く、組み立てで埋め込んだ指定（__AL_PRESET__）があれば、代わりにそれを読む
export function dbgUrl(): void {
  let q: URLSearchParams;
  try {
    q = new URLSearchParams(location.search);
    const preset = typeof __AL_PRESET__ === 'string' ? __AL_PRESET__ : '';
    if (preset && !q.has('dev') && !q.has('test')) q = new URLSearchParams(preset);
  } catch (e) {
    return;
  }
  if (q.get('dev') === '1' || TEST) {
    saved.unlockAll = true;
    try {
      localStorage.setItem('al_dev', '1');
    } catch (e) {}
    buildIntroPanel();
  }
  if (!saved.unlockAll) return;
  const sv = q.get('seed'),
    sd = sv && /^[0-9]{1,10}$/.test(sv) ? sv : null;
  if (sd) {
    adventure.runSeed = Number(sd) >>> 0;
    // oxlint-disable-next-line typescript/consistent-type-assertions -- シードの欄は buildIntroPanel が <input> で作る
    const si = document.getElementById('seedIn') as HTMLInputElement | null;
    if (si) si.value = sd;
  }
  const dp = q.get('depth'),
    br = q.get('branch'),
    re = q.get('realm');
  // 手と袋の指定（hands・bag）だけでも、深さ1から始める（探索を始めないと、持たせる手が無い）
  if (!dp && !br && !re && !q.get('to') && !q.get('hands') && !q.get('bag')) {
    // シードだけなら迷宮には入らず、タイトルの裏の階を、そのシードで作り直す
    if (sd) newLevel();
    return;
  }
  if (br) {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- 「支道:階」の形（階が無ければ undefined のまま）
    const [k, l] = br.split(':') as [string, string];
    dbg.branch(k, +l || 1, dp ? +dp : undefined);
  } else if (re) {
    if (dp) currentLocation.depth = +dp;
    dbg.realm(re);
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- 深さが無ければ null のまま（+null は 0 で、1 になる）
  else dbg.go(+(dp as string) || 1);
  if (q.get('god') === '1') dbg.god(true);
  if (q.get('reveal') === '1') dbg.reveal();
  for (const g of (q.get('give') || '').split(',').filter(Boolean)) dbg.give(g);
  const lo = parseLoadout(q.get('hands') || '', q.get('bag') || '');
  // 外れた武器は袋に入れる（比べたい時に、元の武器も手元に残す）
  for (const [h, t] of lo.hands) gear.bag.push(...equipWeapon(h, t ? makeRune(t) : null));
  for (const t of lo.bag) gear.bag.push(makeRune(t));
  if (lo.errs.length) console.warn('URL の指定を飛ばした：' + lo.errs.join(' / '));
  if (lo.hands.length || lo.bag.length) renderHotbar();
  if (q.get('to')) dbg.to(q.get('to'));
}
