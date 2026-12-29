// 階はシードから作り直せるが、後から増えた物は再現できない。拾わなかった報酬は離れた階の分も残す。
// RUN_VER を変えると以前の途中保存から再開できなくなる。
import { returnPrizes } from './spoils.ts';
import { isLanterns, type Lanterns } from './lanterns.ts';
import { isTrades, type Trade } from './workshops.ts';
import { isRubbings, type Rubbing } from './rubbings.ts';
import { okPid } from './wire.ts';
import { lookup } from './array.ts';
import { makeHistory } from './history.ts';
import { say } from './lang.ts';
import { getLegend } from './legend.ts';
import type { Rune } from './runes.ts';
import { dropRec, keepRubbings, readRec, writeRec } from './save.ts';
import { elapsedRunSeconds, type Build, type Hands, TEST, adventure, clock, gear, currentLocation, player, saved, ui } from './state.ts';
import type { BranchPlace, InterPlace, Item, RealmPlace } from './generate.ts';
import { SPECIALS } from './strata.ts';
import { BRANCHES, CURRENT_LAYOUT, type Layout, REALMS } from './world.ts';

export const RUN_VER = 2;
const AUTOSAVE_INTERVAL_SECONDS = 15;

export interface RunSave {
  v: number;
  /** 途中保存にはマップ自体が無い。省略されている古い探索は、以前と同じ通路・敵・品の順で組み立てる。 */
  layout?: Exclude<Layout, 0>;
  /** 遊ぶ人の番号・探索の番号 */
  pid: string;
  rid: string;
  seed: number;
  place: { depth: number; branch: BranchPlace | null; realm: RealmPlace | null; inter: InterPlace | null };
  hp: number;
  max: number;
  lvl: { n: number; exp: number; pending: number; bless: Record<string, number>; strata: string[]; firstDone: boolean };
  /** 倒した数・探索の初めからの秒・届いた一番深い深さ・始めに魔導書に記してあった数・新しく記した忘れられた獣の数 */
  stats: { kills: number; secs: number; maxDepth: number; book0: number; beastsNew: number };
  rs: {
    startChosen: boolean;
    altar1: boolean;
    lanterns?: Record<string, Lanterns>;
    rubbings?: Rubbing[];
    trades?: Trade[];
    taken: string[];
    lordsDone: string[];
    slain: string[];
    bodyOpen: number;
    slotPend: string | null;
    /** 離れた階で、遊んでいる間に増えた物（場所の名前 → 物。今いる階の分は extra） */
    left: Record<string, Item[]>;
  };
  trials: string[];
  /** 「同じ世界」の週と、済ませた事（ふだんの探索には無い） */
  week?: number;
  echo?: string[];
  slotPickN: number;
  shotN: number;
  hands: Hands;
  bag: Rune[];
  builds: (Build | null)[];
  buildIdx: number;
  runeUid: number;
  /** 手にした伝説の物（伝説の物をまだ作っていなければ空） */
  legend: string[];
  /** 今いる階で、遊んでいる間に増えた物（主が落とした祭壇・空の枠・伝説の物、枠を選ぶ祭壇など。取った物も、並びの番号を変えないために入れる） */
  extra: Item[];
}

/** 番号を作る（テスト用モードでは、決まった文字） */
function newId(tag: string): string {
  if (TEST) return `test-${tag}-${String(clock.tickCount).padStart(12, '0')}`;
  try {
    return crypto.randomUUID();
  } catch {
    // https でない所では randomUUID が無い
    return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
}
/** 遊ぶ人の番号（無いか、送れない形なら作って保存する。保存が使えない時は、その場だけの番号） */
export function playerId(): string {
  try {
    const v = localStorage.getItem('al_pid');
    if (okPid(v)) return v;
    const id = newId('pid');
    localStorage.setItem('al_pid', id);
    return id;
  } catch {
    return newId('pid');
  }
}

/** 今の状態から、保存の形を作る（時間 secs も入れる。遊ぶ人の番号 pid は、書く時に入れる） */
export function snapRun(pid = ''): RunSave {
  const rs = adventure.runState,
    st = adventure.runStats,
    L = saved.legend;
  if (!saved.runId) saved.runId = newId(String(adventure.runSeed));
  return {
    v: RUN_VER,
    ...(rs.layout === 0 ? {} : { layout: rs.layout ?? CURRENT_LAYOUT }),
    pid,
    rid: saved.runId,
    seed: adventure.runSeed,
    place: { depth: currentLocation.depth, branch: currentLocation.branch, realm: currentLocation.realm, inter: currentLocation.inter },
    hp: player.hp,
    max: adventure.maxHp,
    lvl: {
      n: adventure.progress.n,
      exp: adventure.progress.exp,
      pending: adventure.progress.pending,
      bless: adventure.progress.bless,
      strata: [...adventure.progress.strata],
      // 初めてのレベルアップを選び終えたか（選ぶ画面を開いた時に firstDone が立つので、開いたまま閉じた時に、続きで選択肢が変わらないよう、選んだ数から決める）
      firstDone: adventure.progress.n - adventure.progress.pending >= 2,
    },
    stats: {
      kills: st.kills,
      secs: elapsedRunSeconds(),
      maxDepth: st.maxDepth ?? currentLocation.depth,
      book0: st.initialReactionCount ?? 0,
      beastsNew: st.beastsNew ?? 0,
    },
    rs: {
      startChosen: rs.startChosen,
      altar1: rs.altar1,
      ...(rs.lanterns ? { lanterns: rs.lanterns } : {}),
      ...(rs.trades?.length ? { trades: rs.trades.slice() } : {}),
      ...(rs.rubbings?.length ? { rubbings: rs.rubbings.slice() } : {}),
      taken: [...rs.taken],
      lordsDone: [...rs.lordsDone],
      slain: [...(rs.slain ?? [])],
      bodyOpen: rs.bodyOpen ?? 0,
      slotPend: rs.slotPend ?? null,
      left: rs.left ?? {},
    },
    trials: adventure.runTrials,
    ...(adventure.week === undefined ? {} : { week: adventure.week, echo: [...(adventure.echo ?? [])] }),
    slotPickN: adventure.slotPairSequence,
    shotN: adventure.shotSequence,
    hands: gear.hands ?? { L: emptyHand(), R: emptyHand(), B: { b0: null, b1: null } },
    bag: gear.bag,
    builds: gear.builds,
    buildIdx: gear.buildIdx,
    runeUid: gear.runeUid,
    legend: L && L.seed === adventure.runSeed ? [...L.have] : [],
    extra: currentLocation.level ? currentLocation.level.items.slice(currentLocation.initialItemCount) : [],
  };
}
const emptyHand = (): Hands['L'] => ({ atk: null, slots: [], slotN: 0, turn: 0, elem: null, trig: null });

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const isStrs = (x: unknown): boolean => Array.isArray(x) && x.every((v) => typeof v === 'string');
/**
 * 読んだ値 x が、今の版の保存の形か（版と、主な欄の型を見る。中のルーンの形までは見ない：自分で書いた物を、版で見分けて読むため）
 */
export function isRunSave(x: unknown): x is RunSave {
  if (!isObj(x) || x['v'] !== RUN_VER || typeof x['seed'] !== 'number' || typeof x['hp'] !== 'number') return false;
  const p = x['place'],
    l = x['lvl'],
    s = x['stats'],
    rs = x['rs'],
    h = x['hands'];
  return (
    (x['layout'] === undefined ||
      x['layout'] === 1 ||
      x['layout'] === 2 ||
      x['layout'] === 3 ||
      x['layout'] === 4 ||
      x['layout'] === 5 ||
      x['layout'] === 6 ||
      x['layout'] === 7 ||
      x['layout'] === 8 ||
      x['layout'] === 9 ||
      x['layout'] === 10 ||
      x['layout'] === 11 ||
      x['layout'] === 12 ||
      x['layout'] === 13 ||
      x['layout'] === 14) &&
    isObj(p) &&
    typeof p['depth'] === 'number' &&
    isObj(l) &&
    typeof l['n'] === 'number' &&
    isStrs(l['strata']) &&
    isObj(s) &&
    typeof s['secs'] === 'number' &&
    isObj(rs) &&
    (rs['lanterns'] === undefined ||
      (isObj(rs['lanterns']) && !Array.isArray(rs['lanterns']) && Object.values(rs['lanterns']).every(isLanterns))) &&
    (rs['trades'] === undefined || isTrades(rs['trades'])) &&
    (rs['rubbings'] === undefined || isRubbings(rs['rubbings'])) &&
    isStrs(rs['taken']) &&
    isStrs(rs['lordsDone']) &&
    isStrs(rs['slain']) &&
    isObj(rs['left']) &&
    Object.values(rs['left']).every((v) => Array.isArray(v)) &&
    isObj(h) &&
    isObj(h['L']) &&
    isObj(h['R']) &&
    Array.isArray(x['bag']) &&
    Array.isArray(x['builds']) &&
    isStrs(x['legend']) &&
    Array.isArray(x['extra']) &&
    isStrs(x['trials']) &&
    (x['week'] === undefined || (typeof x['week'] === 'number' && isStrs(x['echo'])))
  );
}

/**
 * 読み直したルーンを、番号 uid ごとに1つの物にそろえる（JSON にすると、手の枠・次に放つ性質・袋で同じルーンを指していた所が、別々の写しになるため）
 */
function relink(hands: Hands, bag: Rune[]): void {
  const one = new Map<number, Rune>();
  const fix = <T extends Rune | null | undefined>(r: T): T | Rune => {
    if (!r) return r;
    const o = one.get(r.uid);
    if (o) return o;
    one.set(r.uid, r);
    return r;
  };
  for (const s of ['L', 'R'] as const) {
    const H = hands[s];
    H.atk = fix(H.atk);
    H.slots = H.slots.map((r) => fix(r));
  }
  hands.B.b0 = fix(hands.B.b0);
  hands.B.b1 = fix(hands.B.b1);
  for (let i = 0; i < bag.length; i++) {
    const r = bag[i];
    if (r) bag[i] = fix(r);
  }
  for (const s of ['L', 'R'] as const) {
    const H = hands[s];
    H.elem = fix(H.elem);
    H.trig = fix(H.trig);
  }
}

/**
 * 保存 s を、今の状態に入れる（階は作らない。呼ぶ側が、この後に階を作り、体力を s.hp に戻す）。
 * 伝説の物は、階を作る前に年代記から作って、手にした物を入れておく（階を作る時に、手にした物を床に置かないため）
 */
export function applyRun(s: RunSave): void {
  adventure.week = s.week;
  adventure.echo = s.echo && new Set(s.echo);
  adventure.runSeed = s.seed;
  adventure.dead = false;
  adventure.won = false;
  currentLocation.depth = s.place.depth;
  currentLocation.branch = s.place.branch;
  currentLocation.realm = s.place.realm;
  currentLocation.inter = s.place.inter;
  adventure.maxHp = s.max;
  player.hp = s.hp;
  adventure.progress = {
    n: s.lvl.n,
    exp: s.lvl.exp,
    pending: s.lvl.pending,
    bless: s.lvl.bless,
    strata: new Set(s.lvl.strata),
    firstDone: s.lvl.firstDone,
  };
  adventure.runStats = {
    kills: s.stats.kills,
    startedAtSeconds: clock.gameTimeSeconds - s.stats.secs,
    maxDepth: s.stats.maxDepth,
    initialReactionCount: s.stats.book0,
    beastsNew: s.stats.beastsNew,
  };
  adventure.runState = {
    layout: s.layout ?? 0,
    startChosen: s.rs.startChosen,
    altar1: s.rs.altar1,
    ...(s.rs.lanterns ? { lanterns: s.rs.lanterns } : {}),
    ...(s.rs.trades?.length ? { trades: s.rs.trades.slice() } : {}),
    ...(s.rs.rubbings?.length ? { rubbings: s.rs.rubbings.slice() } : {}),
    taken: new Set(s.rs.taken),
    lordsDone: new Set(s.rs.lordsDone),
    slain: new Set(s.rs.slain),
    bodyOpen: s.rs.bodyOpen,
    slotPend: s.rs.slotPend,
    left: s.rs.left,
  };
  if (s.rs.rubbings) keepRubbings(s.rs.rubbings);
  adventure.runTrials = s.trials;
  adventure.slotPairSequence = s.slotPickN;
  adventure.shotSequence = s.shotN;
  relink(s.hands, s.bag);
  gear.hands = s.hands;
  gear.bag = s.bag;
  gear.builds = s.builds;
  gear.buildIdx = s.buildIdx;
  gear.runeUid = s.runeUid;
  adventure.history = makeHistory(adventure.runSeed);
  adventure.historySeed = adventure.runSeed;
  saved.legend = null;
  const L = getLegend();
  if (L) for (const k of s.legend) L.have.add(k);
  saved.runId = s.rid;
  saved.lastRunSnapshot = '';
}

/**
 * 階を作り直した後に、保存 s の、遊んでいる間に増えた物を、階の物の後ろに戻す（並びの番号は保存した時と同じになる）。
 * 落ちた時刻 born は、すぐ拾えるように今より前にする（前のページの時計の時刻なので、そのままだと、しばらく拾えない）
 */
export function restoreExtra(s: RunSave): void {
  const level = currentLocation.level;
  if (!level) return;
  returnPrizes(level, s.extra, clock.gameTimeSeconds);
}
/** 保存してある探索を読む（無い・版が違う・読めない時は null） */
export function loadRun(): RunSave | null {
  const v = readRec('al_run');
  return isRunSave(v) ? v : null;
}
/** 保存してある探索を消す（倒れた・勝った・新しい探索を始めた時）。次の探索の番号も作り直す */
export function dropRun(): void {
  saved.runId = '';
  saved.lastRunSnapshot = '';
  if (saved.runSavingEnabled) dropRec('al_run');
}
export function flushRun(): void {
  if (
    !saved.runSavingEnabled ||
    !ui.started ||
    ui.gallery ||
    adventure.dead ||
    adventure.won ||
    currentLocation.transition ||
    !currentLocation.level
  )
    return;
  // 経過時間だけの変化で毎フレーム保存しない。
  const snapshot = snapRun();
  const key = JSON.stringify({ ...snapshot, stats: { ...snapshot.stats, secs: 0 } });
  if (key === saved.lastRunSnapshot && clock.gameTimeSeconds - saved.lastSaveSeconds < AUTOSAVE_INTERVAL_SECONDS) return;
  saved.lastRunSnapshot = key;
  saved.lastSaveSeconds = clock.gameTimeSeconds;
  writeRec('al_run', { ...snapshot, pid: playerId() });
}

/** 保存した探索の、タイトルに出す一言（場所とレベル。場所の名前が表に無ければ、深さ） */
export function runLabel(s: RunSave): string {
  const p = s.place;
  let where = say`深度${p.depth}`;
  try {
    if (p.inter) where = lookup(SPECIALS, p.inter.key).name;
    else if (p.realm) where = lookup(REALMS, p.realm.key).name;
    else if (p.branch) where = `${say(lookup(BRANCHES, p.branch.key).name)} ${p.branch.lvl}/${p.branch.len}`;
  } catch {
    // 表に無い名前（形の古い保存）は、深さのまま
  }
  return say`${where}・Lv${s.lvl.n}`;
}
