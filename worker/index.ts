// オンラインの API（Cloudflare Workers と D1）。道は /api/v1/…。ほかの道は、静的な配信（dist/）が答え、ここには来ない。
// - データベース（DB）が結び付いていない時は、いつも 503 {error:'off'} を返す。ゲームは、つながらない時と同じにふつうに遊べる。
// - 送られた物は信じない。大きさ・形・範囲は src/lib/wire.ts で確かめ、合わない物は捨てる。1人が1つの場所に残せるのは、残り火も書き置きも1つずつ。
// - 遊ぶ人の番号（pid）は、縮めた値（who）だけを書く。番号そのもの・IP・ブラウザの名前は、データベースにもログにも書かない。
//   回数の上限は、IP をこの場のメモリーだけに持って数える（1分で忘れる。動いている場所ごとなので、おおよその上限）。
// - 消すのは、読み書きのついでに少しずつ（sweep）。定期実行は使わない。
import type { D1Database } from '@cloudflare/workers-types';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { routePath } from 'hono/route';
import { API_V, BODY_MAX, PER_PLACE, okPid, readEmber, readMark, readNote, weekOf } from '../src/lib/wire.ts';

interface Env {
  Bindings: { DB?: D1Database };
  Variables: { db: D1Database; who: string; body: Record<string, unknown> };
}

/** 1分に受け付ける回数（IP ごと。同じ回線の何人かが遊んでも足りる数） */
const PER_MINUTE = 60;
const seen = { minute: 0, n: new Map<string, number>() };
/** この IP は、この1分に送りすぎているか */
function tooMany(ip: string): boolean {
  const minute = Math.floor(Date.now() / 60000);
  if (seen.minute !== minute || seen.n.size > 20000) {
    seen.minute = minute;
    seen.n.clear();
  }
  const n = (seen.n.get(ip) ?? 0) + 1;
  seen.n.set(ip, n);
  return n > PER_MINUTE;
}

/** 番号を、元に戻せない値に縮める（同じ番号なら、いつも同じ値） */
async function hide(pid: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`ascii-luminescence:${pid}`));
  return [...new Uint8Array(d).subarray(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 期限の切れた物を少し消す。残すのは今週と先週（週をまたいで遊んでいる人のため）。
 * 受け取った数は、最後に受け取ってから26週。こちらは索引が無く全部の行を読むので、たまにだけ
 */
const sweep = (db: D1Database, now: number) =>
  db.batch([
    db.prepare('DELETE FROM embers WHERE id IN (SELECT id FROM embers WHERE week < ? LIMIT 40)').bind(now - 1),
    db.prepare('DELETE FROM notes WHERE id IN (SELECT id FROM notes WHERE week < ? LIMIT 40)').bind(now - 1),
    db
      .prepare('DELETE FROM marks WHERE (week, kind, id, who) IN (SELECT week, kind, id, who FROM marks WHERE week < ? LIMIT 80)')
      .bind(now - 1),
    ...(Date.now() % 64 ? [] : [db.prepare('DELETE FROM people WHERE week < ?').bind(now - 26)]),
  ]);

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
  if (tooMany(c.req.header('cf-connecting-ip') ?? '')) return no(c, 429, 'slow');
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

/** 世界を読み直す間（ミリ秒）。読む行の数（無料の枠）を、遊ぶ人の数ではなく時間で決まるようにする */
const WORLD_MS = 120000;
type Row = Record<string, unknown> & { who: string };
/** 週ごとの、世界に残っている物（この場のメモリー）。who は、答える時に外す */
const worlds = new Map<number, { at: number; embers: Row[]; notes: Row[] }>();
async function worldOf(db: D1Database, week: number) {
  const have = worlds.get(week);
  if (have && Date.now() - have.at < WORLD_MS) return have;
  const [embers, notes] = await db.batch<Row>([
    db
      .prepare(
        'SELECT id, who, place, h, cell, killer AS "by", gift, lv, avenged, trace IS NOT NULL AS tr FROM embers WHERE week = ? LIMIT 2000',
      )
      .bind(week),
    db.prepare('SELECT id, who, place, h, cell, t, w, thanks FROM notes WHERE week = ? LIMIT 2000').bind(week),
  ]);
  const w = { at: Date.now(), embers: embers?.results ?? [], notes: notes?.results ?? [] };
  for (const k of worlds.keys()) if (k < week - 1) worlds.delete(k);
  worlds.set(week, w);
  return w;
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
    embers: embers.filter((e) => e.who !== who).map(({ who: _, ...e }) => e),
    notes: notes.map(({ who: w, ...n }) => ({ ...n, mine: w === who })),
    ...me,
  });
});

/** 残り火の、最期の跡 */
api.get('/trace/:id{[1-9][0-9]{0,14}}', async (c) => {
  const row = await c
    .get('db')
    .prepare('SELECT trace FROM embers WHERE id = ?')
    .bind(Number(c.req.param('id')))
    .first<{ trace: string | null }>();
  if (!row?.trace) return no(c, 404, 'none');
  return c.body(row.trace, 200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=86400' });
});

/** 残り火を残す（同じ場所に前の物があれば、置きかえる）。場所ごとの上限を超えた分は、古い物から消す */
api.post('/ember', async (c) => {
  const e = readEmber(c.get('body')),
    db = c.get('db');
  if (!e) return no(c, 400, 'bad');
  if (!fresh(e.week)) return no(c, 400, 'week');
  await db.batch([
    db.prepare('DELETE FROM embers WHERE week = ? AND place = ? AND who = ?').bind(e.week, e.place, c.get('who')),
    db
      .prepare('INSERT INTO embers (week, place, who, h, cell, killer, gift, lv, made, trace) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(
        e.week,
        e.place,
        c.get('who'),
        e.h,
        e.cell,
        e.by,
        e.gift,
        e.lv,
        Math.floor(Date.now() / 1000),
        e.trace && JSON.stringify(e.trace),
      ),
    db
      .prepare('DELETE FROM embers WHERE id IN (SELECT id FROM embers WHERE week = ? AND place = ? ORDER BY id DESC LIMIT -1 OFFSET ?)')
      .bind(e.week, e.place, PER_PLACE),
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
    db
      .prepare(
        'DELETE FROM notes WHERE id IN (SELECT id FROM notes WHERE week = ? AND place = ? ORDER BY thanks DESC, id DESC LIMIT -1 OFFSET ?)',
      )
      .bind(n.week, n.place, PER_PLACE - 1),
    db
      .prepare('INSERT INTO notes (week, place, who, h, cell, t, w, made) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(n.week, n.place, c.get('who'), n.h, n.cell, n.t, n.w, Math.floor(Date.now() / 1000)),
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
  const r = await db
    .prepare(`INSERT OR IGNORE INTO marks (week, kind, id, who) SELECT week, ?, id, ? FROM ${table} WHERE id = ? AND who <> ?`)
    .bind(m.kind, who, m.id, who)
    .run();
  if (r.meta.changes)
    await db.batch([
      db.prepare(`UPDATE ${table} SET ${col} = ${col} + 1 WHERE id = ?`).bind(m.id),
      db
        .prepare(
          `INSERT INTO people (who, ${col}, week) SELECT who, 1, ? FROM ${table} WHERE id = ? ON CONFLICT (who) DO UPDATE SET ${col} = ${col} + 1, week = excluded.week`,
        )
        .bind(weekOf(Date.now()), m.id),
    ]);
  return c.json({ ok: true });
});

/** 自分の記録を全部消す */
api.post('/forget', async (c) => {
  const db = c.get('db');
  await db.batch(['embers', 'notes', 'marks', 'people'].map((t) => db.prepare(`DELETE FROM ${t} WHERE who = ?`).bind(c.get('who'))));
  worlds.clear();
  return c.json({ ok: true });
});

/** 失敗をログに書く（どの処理で、どんな種類の失敗かだけ。送られた物や番号は書かない） */
const trouble = (where: string, e: unknown): void =>
  console.error(JSON.stringify({ where, error: e instanceof Error ? e.message.slice(0, 200) : 'unknown' }));

const app = new Hono<Env>();
app.route('/', api);
app.notFound((c) => c.json({ error: 'none' }, 404));
// データベースの失敗（無料の枠を使い切った時も）。ゲームは、つながらない時と同じに扱う
app.onError((e, c) => {
  trouble(routePath(c, -1), e);
  return c.json({ error: 'busy' }, 503);
});
export default app;
