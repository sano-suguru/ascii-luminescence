// オンラインのやりとり（世界を読む・最期の跡を読む・残り火と書き置きと印を送る・自分の記録を消す）。相手は worker/、形は src/lib/wire.ts。
// 決まり：
// - 遊びを待たせない：どの関数もすぐ返り、答えは届いた時に net に入れて、聞いている所（initOnline の changed）に知らせる。失敗は、遊ぶ人の邪魔をしない。
// - 遊ぶ人がつなぐと決めるまで（net.on が true になるまで）、何も送らず、問い合わせもしない。
// - つながらない時は、15 秒から始めて最大 10 分まで、間を倍にしながらあける。送れなかった残り火と印は、端末に残しておき（al_out）、次につながった時に送る。
// - 届いた物は wire.ts で確かめる。迷宮の生成と乱数には使わない（置くのは src/lib/echo.ts）。
import { say } from './lang.ts';
import { nth } from './array.ts';
import { playerId } from './runsave.ts';
import { TEST, adv, net } from './state.ts';
import {
  API_V,
  type EmberIn,
  type Mark,
  NOTE_T,
  NOTE_W,
  type NoteIn,
  type Trace,
  type World,
  readEmber,
  readMark,
  readNote,
  readTrace,
  readWorld,
  weekEnd,
  weekOf,
} from './wire.ts';

// API のある所（vite.config.mjs の define）。'' は、このページと同じ所。Artifact 版と単体テストには無い
declare const __AL_API__: string | undefined;
const base = (): string | null => (typeof __AL_API__ === 'string' ? __AL_API__ : null);
/** この版に、つなぐ先があるか（無ければ、設定にも出さない） */
export const canOnline = (): boolean => base() !== null && !noStore;
/** 保存の使えない所か（番号も、送る物も覚えられないので、つながない） */
let noStore = false;

/** 答えを待つ長さ（ミリ秒） */
const WAIT_MS = 8000;
/** 世界を読み直すまでの長さ（ミリ秒） */
const FRESH_MS = 10 * 60000;
/** 送れずに残しておく数 */
const OUT_MAX = 12;

let changed = (): void => undefined;
/** 用意：前に選んだ「つなぐ」を読む。on は、届いた物が変わった時に呼ぶ */
export function initOnline(on: () => void): void {
  changed = on;
  try {
    const s = localStorage.getItem('al_online');
    net.on = s === '1' ? true : s === '0' ? false : null;
    localStorage.setItem('al_probe', '1');
    localStorage.removeItem('al_probe');
  } catch {
    noStore = true;
    net.on = null;
  }
}
/** つなぐか切るかを決めて、覚える。切ったら、届いていた物と、まだ送っていない物も消す */
export function setOnline(on: boolean): void {
  net.on = on;
  net.fails = net.retryAt = net.worldAt = 0;
  net.link = 'idle';
  if (!on) {
    net.world = null;
    writeOut([]);
  }
  try {
    localStorage.setItem('al_online', on ? '1' : '0');
  } catch {
    // 保存が使えない時は、その場だけ
  }
  changed();
  // 同じ世界を探索している途中なら、すぐ読む
  if (on && adv.week !== undefined) void loadWorld(adv.week);
}

/** 問い合わせの終わり方：届いた答え・断られた（送り直しても同じ）・つながらない（後で送り直せる） */
type Said = { v: unknown } | 'no' | 'down';
/** 問い合わせる。消す時（/forget）だけは、切っていても送る */
async function ask(path: string, body?: Record<string, unknown>): Promise<Said> {
  const at = base();
  if (at === null || noStore || (!net.on && path !== '/forget') || Date.now() < net.retryAt) return 'down';
  try {
    const r = await fetch(`${at}/api/v${API_V}${path}`, {
      signal: AbortSignal.timeout(WAIT_MS),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      // 種類を付けない（text/plain）と、別の場所から呼ぶアプリ版でも、下見の問い合わせが要らない
      ...(body ? { method: 'POST', body: JSON.stringify({ ...body, pid: playerId() }) } : {}),
    });
    if (r.status === 429 || r.status >= 500) throw new Error(String(r.status));
    const v: unknown = r.ok ? await r.json() : null;
    net.fails = net.retryAt = 0;
    net.link = 'ok';
    return r.ok ? { v } : 'no';
  } catch {
    net.fails++;
    net.retryAt = Date.now() + Math.min(600000, 7500 * 2 ** net.fails);
    net.link = 'down';
    return 'down';
  }
}

/** その週の世界を読む（まだ新しければ、読まない）。force なら、必ず読む */
export async function loadWorld(week: number, force = false): Promise<void> {
  if (!net.on || net.loading) return;
  if (!force && net.world?.week === week && Date.now() - net.worldAt < FRESH_MS) return;
  net.loading = true;
  const said = await ask('/world', { week });
  net.loading = false;
  const w: World | null = typeof said === 'object' ? readWorld(said.v, week) : null;
  // 切った後に届いた答えは捨てる（待っている間に切れるため、読み直して見る）
  if (w && isOn()) {
    // 今残したばかりの自分の書き置きは、サーバーの覚えている世界（最大5分前）には、まだ無い
    const mine = (net.world?.week === week ? net.world.notes : []).filter(
      (n) => n.id < 0 && !w.notes.some((o) => o.mine && o.place === n.place && o.cell === n.cell && o.t === n.t && o.w === n.w),
    );
    w.notes = [...w.notes.filter((o) => !o.mine || !mine.some((n) => n.place === o.place)), ...mine];
    net.world = w;
    net.worldAt = Date.now();
    net.thanks = w.thanks;
    net.avenged = w.avenged;
  }
  changed();
  if (w) void flushOut();
}
const isOn = (): boolean => net.on === true;

/** 残り火 id の、最期の跡を読む（無い・読めない・つながらない時は null） */
export async function loadTrace(id: number): Promise<Trace | null> {
  const said = await ask(`/trace/${id}`);
  return typeof said === 'object' ? readTrace(said.v) : null;
}

// ---- 送る物。端末に書いてから送り、送れたら消す
interface Out {
  path: '/ember' | '/note' | '/mark';
  body: Record<string, unknown>;
  /** 送ろうとした週（古くなったら捨てる） */
  week: number;
}
const readers = { '/ember': readEmber, '/note': readNote, '/mark': readMark };
function readOut(): Out[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem('al_out') ?? '[]');
    if (!Array.isArray(v)) return [];
    return v.flatMap((o: unknown): Out[] => {
      if (typeof o !== 'object' || o === null || !('path' in o) || !('body' in o) || !('week' in o)) return [];
      const { path, body, week } = o;
      if ((path !== '/ember' && path !== '/note' && path !== '/mark') || typeof week !== 'number') return [];
      const b = readers[path](body);
      return b ? [{ path, body: { ...b }, week }] : [];
    });
  } catch {
    return [];
  }
}
function writeOut(list: Out[]): void {
  try {
    if (list.length) localStorage.setItem('al_out', JSON.stringify(list.slice(-OUT_MAX)));
    else localStorage.removeItem('al_out');
  } catch {
    // 保存が使えない時は、送れなかった分は消える
  }
}
let flushing: Promise<void> | null = null;
/** 残してある物を、古い順に送る。つながらなければ、残して終わる */
export function flushOut(): Promise<void> {
  flushing ??= flushAll().finally(() => {
    flushing = null;
  });
  return flushing;
}
async function flushAll(): Promise<void> {
  for (let n = 0; n < OUT_MAX && net.on; n++) {
    const now = weekOf(Date.now()),
      list = readOut().filter((o) => o.week >= now - 1),
      first = list[0];
    writeOut(list);
    if (!first || (await ask(first.path, first.body)) === 'down') return;
    // 送っている間に増えた物を消さないように、読み直してから、送った物だけを外す
    const sent = JSON.stringify(first);
    writeOut(readOut().filter((o) => JSON.stringify(o) !== sent));
  }
}
function send(path: Out['path'], body: Record<string, unknown>, week: number): void {
  if (!net.on || !canOnline()) return;
  writeOut([...readOut(), { path, body, week }]);
  void flushOut();
}
export const sendEmber = (e: EmberIn): void => send('/ember', { ...e }, e.week);
export const sendNote = (n: NoteIn): void => send('/note', { ...n }, n.week);
export const sendMark = (kind: Mark, id: number): void => send('/mark', { kind, id }, weekOf(Date.now()));

/** 自分の記録を、サーバーと端末から消し、番号を作り直す。消せたかを返す（つながらなければ false で、消えるのは、まだ送っていない物だけ） */
export async function forgetMe(): Promise<boolean> {
  // 送っている途中の物が、消した後に届かないように、残りを捨てて、終わるのを待つ
  writeOut([]);
  await flushing;
  net.retryAt = 0;
  if (typeof (await ask('/forget', {})) !== 'object') return false;
  net.world = null;
  net.thanks = net.avenged = net.worldAt = 0;
  try {
    localStorage.removeItem('al_pid');
    localStorage.removeItem('al_out');
  } catch {
    // 読めない時は、消す物も無い
  }
  changed();
  return true;
}

/** 書き置きの文。言葉は、文の中では小文字にする（英語の表は、ほかの所のために大文字で始まる物があるため） */
export function noteText(t: number, w: number): string {
  const text = say(nth(NOTE_T, t)).replace('{0}', say(nth(NOTE_W, w)).toLowerCase());
  return text.charAt(0).toUpperCase() + text.slice(1);
}
/** 週が変わるまでの残り（「あと 3日」「あと 5時間」。テスト用モードでは、画面写真が日で変わらないように、いつも3日） */
export function weekLeft(now = TEST ? weekEnd(0) - 3 * 864e5 : Date.now()): string {
  const h = Math.max(1, Math.ceil((weekEnd(weekOf(now)) - now) / 36e5));
  return h >= 48 ? say`あと ${Math.floor(h / 24)}日` : say`あと ${h}時間`;
}
