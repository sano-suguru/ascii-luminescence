// 接続の同意前は問い合わせも送らない。返事の有無や届く順番で探索の進行を変えない。
import { say } from './lang.ts';
import { nth } from './array.ts';
import { playerId } from './runsave.ts';
import { TEST, adventure, onlineState } from './state.ts';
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

// 空文字は同一オリジン。API を含まないビルドでは未定義。
declare const __AL_API__: string | undefined;
const apiBaseUrl = (): string | null => (typeof __AL_API__ === 'string' ? __AL_API__ : null);
// ID と未送信の記録を保持できない端末では接続しない。
let storageUnavailable = false;
export const canOnline = (): boolean => apiBaseUrl() !== null && !storageUnavailable;

const REQUEST_TIMEOUT_MS = 8000;
const WORLD_CACHE_MS = 10 * 60000;
const MAX_PENDING_REQUESTS = 12;

let notifyChange = (): void => undefined;
export function initOnline(onChange: () => void): void {
  notifyChange = onChange;
  try {
    const s = localStorage.getItem('al_online');
    onlineState.consent = s === '1' ? true : s === '0' ? false : null;
    localStorage.setItem('al_probe', '1');
    localStorage.removeItem('al_probe');
  } catch {
    storageUnavailable = true;
    onlineState.consent = null;
  }
}
export function setOnline(on: boolean): void {
  onlineState.consent = on;
  onlineState.consecutiveFailures = onlineState.retryAtMs = onlineState.worldLoadedAtMs = 0;
  onlineState.connection = 'idle';
  if (!on) {
    onlineState.world = null;
    writeOutbox([]);
  }
  try {
    localStorage.setItem('al_online', on ? '1' : '0');
  } catch {
    // 保存が使えない時は、その場だけ
  }
  notifyChange();
  // 同じ世界を探索している途中なら、すぐ読む
  if (on && adventure.week !== undefined) void loadWorld(adventure.week);
}

// 拒否された内容は再送しない。一時的な通信障害だけ再試行する。
type RequestResult = { data: unknown } | 'rejected' | 'offline';

async function request(path: string, body?: Record<string, unknown>): Promise<RequestResult> {
  // 接続を切った後でも本人の記録は削除できる。
  const baseUrl = apiBaseUrl();
  if (baseUrl === null || storageUnavailable || (!onlineState.consent && path !== '/forget') || Date.now() < onlineState.retryAtMs)
    return 'offline';
  try {
    const response = await fetch(`${baseUrl}/api/v${API_V}${path}`, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      // 種類を付けない（text/plain）と、別の場所から呼ぶアプリ版でも、下見の問い合わせが要らない
      ...(body ? { method: 'POST', body: JSON.stringify({ ...body, pid: playerId() }) } : {}),
    });
    if (response.status === 429 || response.status >= 500) throw new Error(String(response.status));
    const data: unknown = response.ok ? await response.json() : null;
    onlineState.consecutiveFailures = onlineState.retryAtMs = 0;
    onlineState.connection = 'ok';
    return response.ok ? { data } : 'rejected';
  } catch {
    onlineState.consecutiveFailures++;
    onlineState.retryAtMs = Date.now() + Math.min(600000, 7500 * 2 ** onlineState.consecutiveFailures);
    onlineState.connection = 'down';
    return 'offline';
  }
}

// 公開側のキャッシュに反映されるまで、送った直後の書き置きを優先する。
function mergePendingNotes(world: World): void {
  const previous = onlineState.world?.week === world.week ? onlineState.world.notes : [];
  const pending = previous.filter(
    (note) =>
      note.id < 0 &&
      !world.notes.some(
        (other) => other.mine && other.place === note.place && other.cell === note.cell && other.t === note.t && other.w === note.w,
      ),
  );
  world.notes = [...world.notes.filter((note) => !note.mine || !pending.some((other) => other.place === note.place)), ...pending];
}

export async function loadWorld(week: number, force = false): Promise<void> {
  if (!onlineState.consent || onlineState.loadingWorld) return;
  if (!force && onlineState.world?.week === week && Date.now() - onlineState.worldLoadedAtMs < WORLD_CACHE_MS) return;
  onlineState.loadingWorld = true;
  const result = await request('/world', { week });
  onlineState.loadingWorld = false;
  const world: World | null = typeof result === 'object' ? readWorld(result.data, week) : null;
  // 応答待ちの間に同意が変わることがある。
  if (world && hasConsent()) {
    mergePendingNotes(world);
    onlineState.world = world;
    onlineState.worldLoadedAtMs = Date.now();
    onlineState.thanks = world.thanks;
    onlineState.avenged = world.avenged;
  }
  notifyChange();
  if (world) void flushOut();
}
const hasConsent = (): boolean => onlineState.consent === true;

export async function loadTrace(id: number): Promise<Trace | null> {
  const result = await request(`/trace/${id}`);
  return typeof result === 'object' ? readTrace(result.data) : null;
}

interface PendingRequest {
  path: '/ember' | '/note' | '/mark';
  body: Record<string, unknown>;
  week: number;
}
const readers = { '/ember': readEmber, '/note': readNote, '/mark': readMark };
function readOutbox(): PendingRequest[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem('al_out') ?? '[]');
    if (!Array.isArray(v)) return [];
    return v.flatMap((o: unknown): PendingRequest[] => {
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
function writeOutbox(list: PendingRequest[]): void {
  try {
    if (list.length) localStorage.setItem('al_out', JSON.stringify(list.slice(-MAX_PENDING_REQUESTS)));
    else localStorage.removeItem('al_out');
  } catch {
    // 保存が使えない時は、送れなかった分は消える
  }
}
let flushing: Promise<void> | null = null;
// 同時に呼ばれても同じ送信処理を待つ。
export function flushOut(): Promise<void> {
  flushing ??= drainOutbox().finally(() => {
    flushing = null;
  });
  return flushing;
}
async function drainOutbox(): Promise<void> {
  for (let n = 0; n < MAX_PENDING_REQUESTS && onlineState.consent; n++) {
    const now = weekOf(Date.now()),
      list = readOutbox().filter((o) => o.week >= now - 1),
      first = list[0];
    writeOutbox(list);
    if (!first || (await request(first.path, first.body)) === 'offline') return;
    // 送っている間に増えた物を消さないように、読み直してから、送った物だけを外す
    const sent = JSON.stringify(first);
    writeOutbox(readOutbox().filter((o) => JSON.stringify(o) !== sent));
  }
}
function enqueue(path: PendingRequest['path'], body: Record<string, unknown>, week: number): void {
  if (!onlineState.consent || !canOnline()) return;
  writeOutbox([...readOutbox(), { path, body, week }]);
  void flushOut();
}
export const sendEmber = (e: EmberIn): void => enqueue('/ember', { ...e }, e.week);
export const sendNote = (n: NoteIn): void => enqueue('/note', { ...n }, n.week);
export const sendMark = (kind: Mark, id: number): void => enqueue('/mark', { kind, id }, weekOf(Date.now()));

export async function forgetMe(): Promise<boolean> {
  // 送っている途中の物が、消した後に届かないように、残りを捨てて、終わるのを待つ
  writeOutbox([]);
  await flushing;
  onlineState.retryAtMs = 0;
  if (typeof (await request('/forget', {})) !== 'object') return false;
  onlineState.world = null;
  onlineState.thanks = onlineState.avenged = onlineState.worldLoadedAtMs = 0;
  try {
    localStorage.removeItem('al_pid');
    localStorage.removeItem('al_out');
  } catch {
    // 読めない時は、消す物も無い
  }
  notifyChange();
  return true;
}

/** 書き置きの文。言葉は、文の中では小文字にする（英語の表は、ほかの所のために大文字で始まる物があるため） */
export function noteText(t: number, w: number): string {
  const text = say(nth(NOTE_T, t)).replace('{0}', say(nth(NOTE_W, w)).toLowerCase());
  return text.charAt(0).toUpperCase() + text.slice(1);
}
// 撮影日で基準画像が変わらないようにする。
export function weekLeft(now = TEST ? weekEnd(0) - 3 * 864e5 : Date.now()): string {
  const h = Math.max(1, Math.ceil((weekEnd(weekOf(now)) - now) / 36e5));
  return h >= 48 ? say`あと ${Math.floor(h / 24)}日` : say`あと ${h}時間`;
}
