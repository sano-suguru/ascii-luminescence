// オンラインの API（Cloudflare Workers と D1）。道は /api/v1/…。ほかの道は、静的な配信（dist/）が答える（ファイルの無い道だけは、ここに来て 404 になる）。
// - データベース（DB）が結び付いていない時は、いつも 503 {error:'off'} を返す。ゲームは、つながらない時と同じにふつうに遊べる。
// - 送られた物は信じない。大きさ・形・範囲は src/lib/wire.ts で確かめ、合わない物は捨てる。1人が1つの場所に残せるのは、残り火も書き置きも1つずつ。
// - 遊ぶ人の番号（pid）は、縮めた値（who）だけを書く。番号そのもの・IP・ブラウザの名前は、データベースにもログにも書かない。
//   回数の上限は、IP をこの場のメモリーだけに持って数える（1時間で忘れる。動いている場所ごとなので、おおよその上限）。
// - 消すのは、読み書きのついでに少しずつ（sweep）。定期実行は使わない。
import type { D1Database } from '@cloudflare/workers-types';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { routePath } from 'hono/route';
import { API_V, BODY_MAX, PER_PLACE, PLACES, okPid, readEmber, readMark, readNote, weekOf } from '../src/lib/wire.ts';

interface Env {
  Bindings: { DB?: D1Database };
  Variables: { db: D1Database; who: string; body: Record<string, unknown> };
}

/** 受け付ける回数（同じ回線の何人かが遊んでも足りる数）：全部の問い合わせは1分に、書く物は1時間に */
const limits = {
  all: { max: 60, ms: 60000, at: 0, n: new Map<string, number>() },
  write: { max: 120, ms: 36e5, at: 0, n: new Map<string, number>() },
};
/** 数える相手。IPv6 は、1つの回線が持つ幅（初めの4組）でまとめる */
function netOf(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [head = '', tail] = ip.split('::'),
    a = head ? head.split(':') : [],
    b = tail ? tail.split(':') : [];
  return (tail === undefined ? a : [...a, ...Array.from({ length: Math.max(0, 8 - a.length - b.length) }, () => '0'), ...b])
    .slice(0, 4)
    .map((x) => x.replace(/^0+(?=.)/, ''))
    .join(':');
}
/** この相手は、送りすぎているか。相手が多すぎる時は、新しい相手をひとまとめに数える（数を消すと、上限をすり抜けられるため） */
function tooMany(kind: keyof typeof limits, ip: string): boolean {
  const l = limits[kind],
    at = Math.floor(Date.now() / l.ms);
  if (l.at !== at) {
    l.at = at;
    l.n.clear();
  }
  const net = netOf(ip),
    k = l.n.has(net) || l.n.size < 20000 ? net : 'rest',
    n = (l.n.get(k) ?? 0) + 1;
  l.n.set(k, n);
  return n > l.max;
}

/** 番号を、元に戻せない値に縮める（同じ番号なら、いつも同じ値） */
async function hide(pid: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`ascii-luminescence:${pid}`));
  return [...new Uint8Array(d).subarray(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 期限の切れた物を少し消す。残すのは今週と先週（週をまたいで遊んでいる人のため）。
 * 受け取った数は、最後に受け取ってから26週。こちらは週の索引が無いので、たまに、番号の頭の2文字が同じ分（256分の1）だけを読む
 */
const sweep = (db: D1Database, now: number) => {
  const part = Math.floor(Math.random() * 256)
    .toString(16)
    .padStart(2, '0');
  return db.batch([
    db.prepare('DELETE FROM embers WHERE id IN (SELECT id FROM embers WHERE week < ? LIMIT 40)').bind(now - 1),
    db.prepare('DELETE FROM notes WHERE id IN (SELECT id FROM notes WHERE week < ? LIMIT 40)').bind(now - 1),
    db
      .prepare('DELETE FROM marks WHERE (week, who, kind, id) IN (SELECT week, who, kind, id FROM marks WHERE week < ? LIMIT 80)')
      .bind(now - 1),
    ...(Math.random() < 1 / 16
      ? [db.prepare('DELETE FROM people WHERE who BETWEEN ? AND ? AND week < ?').bind(part, `${part}g`, now - 26)]
      : []),
  ]);
};

/** 今週か先週の記録か（それより前と、先の週は受け付けない） */
const fresh = (week: number): boolean => {
  const now = weekOf(Date.now());
  return week === now || week === now - 1;
};
const no = (c: Context<Env>, status: 400 | 404 | 413 | 429 | 503, error: string) => c.json({ error }, status);

const api = new Hono<Env>().basePath(`/api/v${API_V}`);
// アプリ版（Electron）は別の場所から呼ぶ。クッキーは使わないので、どこからでも呼べてよい
api.use(cors({ origin: '*', allowMethods: ['GET', 'POST'], maxAge: 86400 }));
api.use(async (c, next) => {
  if (!c.env.DB) return no(c, 503, 'off');
  const ip = c.req.header('cf-connecting-ip') ?? '';
  if (tooMany('all', ip) || (/\/(ember|note|mark|forget)$/.test(c.req.path) && tooMany('write', ip))) return no(c, 429, 'slow');
  c.set('db', c.env.DB);
  return next();
});
// 送る物は、どれも JSON と、遊ぶ人の番号 pid（下見の問い合わせを増やさないように、種類は text/plain で送られてくる）
api.on('POST', '/*', bodyLimit({ maxSize: BODY_MAX, onError: (c) => c.json({ error: 'big' }, 413) }), async (c, next) => {
  let body: unknown;
  try {
    body = JSON.parse(await c.req.text());
  } catch {
    return no(c, 400, 'bad');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return no(c, 400, 'bad');
  const o = Object.fromEntries(Object.entries(body)),
    pid = o['pid'];
  if (!okPid(pid)) return no(c, 400, 'bad');
  c.set('body', o);
  c.set('who', await hide(pid));
  return next();
});

/** 動いていて、表もできているか（用意の終わりに、持ち主がブラウザで開いて確かめる） */
api.get('/health', async (c) => {
  await c.get('db').batch(['embers', 'notes', 'marks', 'people'].map((t) => c.get('db').prepare(`SELECT 1 FROM ${t} LIMIT 1`)));
  return c.json({ ok: true });
});

/** 世界を読み直す間（ミリ秒）。読む行の数（無料の枠）を、遊ぶ人の数ではなく時間で決まるようにする */
const WORLD_MS = 300000;
type Row = Record<string, unknown> & { who: string };
/** 週ごとの、世界に残っている物（この場のメモリー）。who は、答える時に外す */
const worlds = new Map<number, { at: number; rows: Promise<{ embers: Row[]; notes: Row[] }> }>();
/** 自分の記録を消した人（番号を縮めた物）と、その時刻。消す前に始まった読み出しの答えにも、出さないため */
const gone = new Map<string, number>();
/** その週の世界。同じ時に何人が聞いても、読むのは1回だけ */
function worldOf(db: D1Database, week: number) {
  const now = Date.now(),
    have = worlds.get(week);
  if (have && now - have.at < WORLD_MS) return have.rows;
  for (const k of worlds.keys()) if (k < week - 1) worlds.delete(k);
  for (const [who, at] of gone) if (now - at > WORLD_MS) gone.delete(who);
  const rows = readRows(db, week);
  worlds.set(week, { at: now, rows });
  // 失敗は覚えない（次に聞かれた時に、読み直す）
  rows.catch(() => worlds.get(week)?.rows === rows && worlds.delete(week));
  return rows;
}
async function readRows(db: D1Database, week: number) {
  const [embers, notes] = await db.batch<Row>([
    db
      .prepare(
        'SELECT id, who, place, h, cell, killer AS "by", gift, lv, avenged, trace IS NOT NULL AS tr FROM embers WHERE week = ? LIMIT 2000',
      )
      .bind(week),
    db.prepare('SELECT id, who, place, h, cell, t, w, thanks FROM notes WHERE week = ? LIMIT 2000').bind(week),
  ]);
  return { embers: embers?.results ?? [], notes: notes?.results ?? [] };
}
/** 今週（か先週）の世界に残っている物の全部（自分の残り火は除く）と、自分が受け取った数。場所ごとの数に上限があるので、大きさも決まる */
api.post('/world', async (c) => {
  const db = c.get('db'),
    who = c.get('who'),
    week = c.get('body')['week'];
  if (typeof week !== 'number' || !fresh(week)) return no(c, 400, 'week');
  const { embers, notes } = await worldOf(db, week),
    me = await db.prepare('SELECT thanks, avenged FROM people WHERE who = ?').bind(who).first<{ thanks: number; avenged: number }>();
  c.executionCtx.waitUntil(sweep(db, weekOf(Date.now())).catch((e: unknown) => trouble('sweep', e)));
  return c.json({
    week,
    embers: embers.filter((e) => e.who !== who && !gone.has(e.who)).map(({ who: _, ...e }) => e),
    notes: notes.filter((n) => !gone.has(n.who)).map(({ who: w, ...n }) => ({ ...n, mine: w === who })),
    ...me,
  });
});

/** 残り火の、最期の跡（途中の写しは残させない。自分の記録を消した後に、出てこないように） */
api.get('/trace/:id{[1-9][0-9]{0,14}}', async (c) => {
  const row = await c
    .get('db')
    .prepare('SELECT trace FROM embers WHERE id = ? AND week >= ?')
    .bind(Number(c.req.param('id')), weekOf(Date.now()) - 1)
    .first<{ trace: string | null }>();
  if (!row?.trace) return no(c, 404, 'none');
  return c.body(row.trace, 200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
});

/**
 * 場所ごとの上限を超えた分を消す文。keep は、残す順（SQL）と数（new は、これから入る分）。
 * 階の形 h の同じ物どうしで PER_PLACE まで（形の違う版の人の物を、押し出さない）、場所の全部では PER_PLACE の ALL_H 倍まで（でたらめな h で増やせないように）
 */
const ALL_H = 3;
const trim = (db: D1Database, table: 'embers' | 'notes', order: string, o: { week: number; place: string; h: number }, room: number) => [
  db
    .prepare(
      `DELETE FROM ${table} WHERE id IN (SELECT id FROM ${table} WHERE week = ? AND place = ? AND h = ? ORDER BY ${order} LIMIT -1 OFFSET ?)`,
    )
    .bind(o.week, o.place, o.h, PER_PLACE - room),
  db
    .prepare(`DELETE FROM ${table} WHERE id IN (SELECT id FROM ${table} WHERE week = ? AND place = ? ORDER BY ${order} LIMIT -1 OFFSET ?)`)
    .bind(o.week, o.place, PER_PLACE * ALL_H - room),
];

/** 残り火を残す（同じ場所に前の物があれば、置きかえる）。場所ごとの上限を超えた分は、古い物から消す */
api.post('/ember', async (c) => {
  const e = readEmber(c.get('body')),
    db = c.get('db');
  if (!e) return no(c, 400, 'bad');
  if (!fresh(e.week)) return no(c, 400, 'week');
  await db.batch([
    db.prepare('DELETE FROM embers WHERE week = ? AND place = ? AND who = ?').bind(e.week, e.place, c.get('who')),
    db
      .prepare('INSERT INTO embers (week, place, who, h, cell, killer, gift, lv, trace) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(e.week, e.place, c.get('who'), e.h, e.cell, e.by, e.gift, e.lv, e.trace && JSON.stringify(e.trace)),
    ...trim(db, 'embers', 'id DESC', e, 0),
  ]);
  return c.json({ ok: true });
});

/** 書き置きを残す（同じ場所に前の物があれば、置きかえる）。上限を超えた分は、「助かった」の少ない物、古い物の順に消す */
api.post('/note', async (c) => {
  const n = readNote(c.get('body')),
    db = c.get('db');
  if (!n) return no(c, 400, 'bad');
  if (!fresh(n.week)) return no(c, 400, 'week');
  await db.batch([
    db.prepare('DELETE FROM notes WHERE week = ? AND place = ? AND who = ?').bind(n.week, n.place, c.get('who')),
    // 新しい物の場所を先に空ける（後で消すと、「助かった」の無い新しい物が、いつも消えるため）
    ...trim(db, 'notes', 'thanks DESC, id DESC', n, 1),
    db
      .prepare('INSERT INTO notes (week, place, who, h, cell, t, w) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(n.week, n.place, c.get('who'), n.h, n.cell, n.t, n.w),
  ]);
  return c.json({ ok: true });
});

/** 書き置きに「助かった」を付ける・残り火の敵を討ったと知らせる。自分の物には付けられず、同じ物には1回だけ */
api.post('/mark', async (c) => {
  const m = readMark(c.get('body')),
    db = c.get('db'),
    who = c.get('who');
  if (!m) return no(c, 400, 'bad');
  // 表と欄の名前は、この2つの組のどちらか（送られた文字は、文に入れない）
  const [table, col] = m.kind === 'thank' ? ['notes', 'thanks'] : ['embers', 'avenged'];
  const now = weekOf(Date.now()),
    // まだ印が無く、自分の物でなく、期限の内の物だけ（?1 物の番号・?2 自分・?3 印の種類・?4 今週）
    open = `id = ?1 AND who <> ?2 AND week >= ?4 - 1 AND NOT EXISTS (SELECT 1 FROM marks AS k WHERE k.week = ${table}.week AND k.who = ?2 AND k.kind = ?3 AND k.id = ?1)`;
  // 数を足すのと印を書くのは、全部できるか、全部やめるか（途中で失敗しても、送り直せば直る）
  await db.batch(
    [
      `INSERT INTO people (who, ${col}, week) SELECT who, 1, ?4 FROM ${table} WHERE ${open} ON CONFLICT (who) DO UPDATE SET ${col} = ${col} + 1, week = excluded.week`,
      `UPDATE ${table} SET ${col} = ${col} + 1 WHERE ${open}`,
      `INSERT INTO marks (week, who, kind, id) SELECT week, ?2, ?3, id FROM ${table} WHERE ${open}`,
    ].map((sql) => db.prepare(sql).bind(m.id, who, m.kind, now)),
  );
  return c.json({ ok: true });
});

/** 場所の名前の並び（SQL）。PLACES は決まった文字だけ */
const IN_PLACES = `place IN (${PLACES.map((p) => `'${p}'`).join(', ')})`;
/**
 * 自分の記録を全部消す。索引は週・場所・人の順なので、場所を全部挙げて、自分の行だけを引く（表の全部を読むと、何度も呼ばれた時に無料の枠が尽きる）。
 * 期限の切れた分は、どの道からも読めず、片付け（sweep）で消える
 */
api.post('/forget', async (c) => {
  const db = c.get('db'),
    who = c.get('who'),
    now = weekOf(Date.now());
  await db.batch([
    ...['embers', 'notes'].map((t) =>
      db.prepare(`DELETE FROM ${t} WHERE week IN (?, ?) AND ${IN_PLACES} AND who = ?`).bind(now - 1, now, who),
    ),
    db.prepare('DELETE FROM marks WHERE week IN (?, ?) AND who = ?').bind(now - 1, now, who),
    db.prepare('DELETE FROM people WHERE who = ?').bind(who),
  ]);
  gone.set(who, Date.now());
  return c.json({ ok: true });
});

/** 失敗をログに書く（どの処理で、どんな種類の失敗かだけ。送られた物や番号は書かない） */
const trouble = (where: string, e: unknown): void =>
  console.error(JSON.stringify({ where, error: e instanceof Error ? e.message.slice(0, 200) : 'unknown' }));

const app = new Hono<Env>();
app.route('/', api);
app.notFound((c) => (c.req.path.startsWith('/api/') ? c.json({ error: 'none' }, 404) : c.text('404 Not Found', 404)));
// データベースの失敗（無料の枠を使い切った時も）。ゲームは、つながらない時と同じに扱う
app.onError((e, c) => {
  trouble(routePath(c, -1), e);
  return c.json({ error: 'busy' }, 503);
});
export default app;
