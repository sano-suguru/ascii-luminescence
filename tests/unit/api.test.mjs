// オンラインの API（worker/index.ts）と、送る物・届く物の確かめ（src/lib/wire.ts）。データベースは tests/d1.mjs（Node の SQLite）。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../../worker/index.ts';
import { interAt } from '../../src/lib/levels.ts';
import { adv } from '../../src/lib/state.ts';
import { SPECIALS, branchAtDepth } from '../../src/lib/strata.ts';
import { BRANCHES, FINAL_DEPTH, REALMS } from '../../src/lib/world.ts';
import {
  ACT,
  BODY_MAX,
  PER_PLACE,
  PLACES,
  okPlace,
  readEmber,
  readTrace,
  readWorld,
  weekEnd,
  weekOf,
  weekSeed,
} from '../../src/lib/wire.ts';
import { fakeD1 } from '../d1.mjs';

const NOW = Date.UTC(2027, 0, 6, 12),
  W = weekOf(NOW),
  pid = (n) => `player-number-${String(n).padStart(8, '0')}`;
// サーバーが世界を覚えている間（5分）を、テストをまたいで残さないように、テストごとに1時間進める
let db,
  errs,
  later,
  start = NOW;
beforeEach(() => {
  start += 36e5;
  vi.useFakeTimers({ now: start, toFake: ['Date'] });
  db = fakeD1();
  later = [];
  errs = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  await Promise.all(later);
  vi.useRealTimers();
  errs.mockRestore();
});
const ctx = { waitUntil: (p) => later.push(p), passThroughOnException() {} };
let ip = 0;
const call = async (path, body, { env = { DB: db }, from = `10.0.0.${ip++}`, raw } = {}) => {
  const r = await app.request(
    `/api/v1${path}`,
    body === undefined && raw === undefined
      ? { headers: { 'cf-connecting-ip': from } }
      : { method: 'POST', body: raw ?? JSON.stringify(body), headers: { 'cf-connecting-ip': from } },
    env,
    ctx,
  );
  return { status: r.status, head: r.headers, body: await r.json() };
};
const ember = (o = {}) => ({ pid: pid(1), week: W, place: 'd3', h: 123, cell: 400, by: 'K', gift: 'fire', lv: 4, trace: null, ...o }),
  note = (o = {}) => ({ pid: pid(1), week: W, place: 'd3', h: 123, cell: 400, t: 1, w: 2, ...o }),
  // サーバーは世界を5分覚えるので、読む前に時計を進める
  world = async (n, week = W) => {
    vi.setSystemTime(Date.now() + 301000);
    return (await call('/world', { pid: pid(n), week })).body;
  };

describe('週', () => {
  it('月曜 0 時（世界の時刻）に変わり、終わりの時刻は次の週の始まり', () => {
    const mon = Date.UTC(2027, 0, 4);
    expect(new Date(mon).getUTCDay()).toBe(1);
    expect(weekOf(mon) - weekOf(mon - 1)).toBe(1);
    expect(weekEnd(W)).toBe(mon + 7 * 864e5);
  });
  it('シードは週ごとに違い、シードの欄に書ける大きさ', () => {
    const s = Array.from({ length: 520 }, (_, i) => weekSeed(W + i));
    expect(new Set(s).size).toBe(520);
    expect(s.every((x) => Number.isInteger(x) && x >= 0 && x < 1e9)).toBe(true);
    // 途中で変えると、同じ週の人どうしで迷宮が違ってしまう
    expect(weekSeed(2975)).toMatchInlineSnapshot(`644572448`);
  });
});

describe('送られた物の確かめ', () => {
  it('場所の名前', () => {
    for (const p of ['d1', 'd13', 'd2.town', 'd4.ice', 'd2.crypt1', 'd3.crypt2']) expect(okPlace(p), p).toBe(true);
    for (const p of [
      'd0',
      'd14',
      'd01',
      'd5.',
      'd2.crypt',
      'd2.crypt3',
      'd4.crypt1',
      'd5.town',
      'd13.ice',
      'd2.volcano',
      'd2.town1',
      'd5.toString',
      'd5.constructor',
      ' d5',
      'd5\n',
      5,
      null,
    ])
      expect(okPlace(p), String(p)).toBe(false);
  });
  it('場所の名前は、ゲームで行ける所と同じ（特別な階と支道の深さは、探索のシードで変わる）', () => {
    const go = new Set();
    for (let s = 0; s < 400; s++) {
      adv.runSeed = weekSeed(W + s);
      for (const k in SPECIALS) go.add(`d${interAt(k)}.${k}`);
      for (let d = 1; d <= FINAL_DEPTH; d++) {
        const b = branchAtDepth(d, adv.runSeed);
        if (b) for (let l = 1; l <= BRANCHES[b].len; l++) go.add(`d${d}.${b}${l}`);
      }
      // 伝説の物を取り残した支道は、最深部の手前に、口がもう一度開く
      for (const b in BRANCHES) for (let l = 1; l <= BRANCHES[b].len; l++) go.add(`d${FINAL_DEPTH - 1}.${b}${l}`);
    }
    const realm = (p) => Object.hasOwn(REALMS, p.split('.')[1] ?? '');
    expect(go).toEqual(new Set(PLACES.filter((p) => p.includes('.') && !realm(p))));
    expect(new Set(PLACES).size).toBe(PLACES.length);
  });
  it.each([
    ['週が文字', { week: '1' }],
    ['マスが外', { cell: 1e6 }],
    ['マスが半端', { cell: 1.5 }],
    ['指紋が負', { h: -1 }],
    ['知らない敵', { by: '<b>' }],
    ['表の持ち物の名前', { by: 'toString' }],
    ['武器は遺せない', { gift: 'bolt' }],
    ['レベル 0', { lv: 0 }],
    ['レベルが数でない', { lv: NaN }],
    ['跡が壊れている', { trace: { p: [1], a: [] } }],
  ])('残り火：%s は捨てる', (_n, o) => {
    expect(readEmber(ember())).not.toBeNull();
    expect(readEmber(ember(o))).toBeNull();
  });
  it('跡：数と範囲', () => {
    const act = [100, ACT.blast, 10, 20, 30, 40, 0xf80];
    expect(readTrace({ p: [1, 2, 3, 4], a: act })).toEqual({ p: [1, 2, 3, 4], a: act });
    for (const t of [
      { p: Array(200).fill(1), a: [] },
      { p: [], a: Array(7 * 40).fill(1) },
      { p: [], a: [100, 9, 1, 1, 1, 1, 1] },
      { p: [], a: act.slice(1) },
      { p: [2001, 0], a: [] },
      { p: ['1', 2], a: [] },
      [],
      'x',
    ])
      expect(readTrace(t), JSON.stringify(t).slice(0, 60)).toBeNull();
  });
  it('一番大きい残り火も、送れる大きさに収まる', () => {
    const big = ember({ trace: { p: Array(84).fill(2000), a: Array(36).fill([1050, 3, 2000, 2000, 2000, 2000, 4095]).flat() } });
    expect(readEmber(big)).not.toBeNull();
    expect(JSON.stringify(big).length).toBeLessThan(BODY_MAX);
  });
  it('届いた世界：読めない物だけを捨てる。違う週と、形の違う物は使わない', () => {
    const e = { id: 1, place: 'd3', h: 1, cell: 4, by: 'K', gift: '', lv: 2, avenged: 0, tr: 1 };
    const r = readWorld({ week: W, embers: [e, { ...e, by: '??' }, null, { ...e, id: 'x' }], notes: 'no', thanks: -1 }, W);
    expect(r).toEqual({ week: W, embers: [{ ...e, tr: true }], notes: [], thanks: 0, avenged: 0 });
    expect(readWorld({ week: W - 1, embers: [], notes: [] }, W)).toBeNull();
    expect(readWorld([], W)).toBeNull();
  });
});

describe('API', () => {
  it('データベースが無ければ、いつも off', async () => {
    for (const env of [{}, { DB: undefined }]) {
      expect(await call('/world', { pid: pid(1), week: W }, { env })).toMatchObject({ status: 503, body: { error: 'off' } });
      expect(await call('/trace/1', undefined, { env })).toMatchObject({ status: 503, body: { error: 'off' } });
    }
  });
  it('残り火は、ほかの人にだけ届く。番号は、どこにも書かれず、届かない', async () => {
    const trace = { p: [1, 2], a: [] };
    expect((await call('/ember', ember({ trace }))).status).toBe(200);
    expect((await world(1)).embers).toEqual([]);
    const w = await world(2);
    expect(w.embers).toEqual([{ id: 1, place: 'd3', h: 123, cell: 400, by: 'K', gift: 'fire', lv: 4, avenged: 0, tr: 1 }]);
    expect(readWorld(w, W).embers).toHaveLength(1);
    const t = await call('/trace/1');
    expect(t.body).toEqual(trace);
    expect(t.head.get('cache-control')).toBe('no-store');
    expect(JSON.stringify([w, db.rows('SELECT * FROM embers')])).not.toContain(pid(1));
    expect(await call('/trace/2')).toMatchObject({ status: 404 });
    expect(await call('/trace/1%20OR%201')).toMatchObject({ status: 404 });
  });
  it('同じ人は1つの場所に1つだけ。場所ごとの数は上限までで、古い物から消える', async () => {
    for (let k = 0; k < 3; k++) await call('/ember', ember({ lv: k + 1 }));
    expect((await world(99)).embers.map((e) => e.lv)).toEqual([3]);
    for (let k = 2; k < 2 + PER_PLACE; k++) await call('/ember', ember({ pid: pid(k), lv: 10 + k }));
    expect((await world(99)).embers.map((e) => e.lv).sort((a, b) => a - b)).toEqual(Array.from({ length: PER_PLACE }, (_, i) => 12 + i));
  });
  it('書き置き：「助かった」は1人1回、自分には付けられない。書いた人に数が届く。上限を超えると、少ない物から消える', async () => {
    await call('/note', note());
    const id = (await world(2)).notes[0].id;
    for (const n of [1, 2, 2, 3]) await call('/mark', { pid: pid(n), kind: 'thank', id });
    expect((await world(2)).notes).toEqual([{ id, place: 'd3', h: 123, cell: 400, t: 1, w: 2, thanks: 2, mine: false }]);
    expect(await world(1)).toMatchObject({ thanks: 2, notes: [{ mine: true }] });
    for (let k = 10; k < 10 + PER_PLACE + 3; k++) await call('/note', note({ pid: pid(k), w: k }));
    const left = (await world(2)).notes;
    expect(left).toHaveLength(PER_PLACE);
    expect(left.some((n) => n.id === id)).toBe(true);
    expect(left.some((n) => n.w === 10 + PER_PLACE + 2)).toBe(true);
  });
  it('敵討ち：倒された人に数が届き、残り火が消えた後も残る', async () => {
    await call('/ember', ember());
    await call('/mark', { pid: pid(2), kind: 'avenge', id: 1 });
    await call('/mark', { pid: pid(2), kind: 'avenge', id: 77 });
    await call('/ember', ember({ lv: 9 }));
    expect(await world(1)).toMatchObject({ avenged: 1 });
    expect((await world(2)).embers).toMatchObject([{ lv: 9, avenged: 0 }]);
  });
  it('自分の記録を消すと、どの表にも残らない。ほかの人の物は残る', async () => {
    await call('/ember', ember());
    await call('/note', note());
    await call('/ember', ember({ pid: pid(2) }));
    await call('/note', note({ pid: pid(2) }));
    await call('/mark', { pid: pid(1), kind: 'avenge', id: 2 });
    await call('/mark', { pid: pid(2), kind: 'avenge', id: 1 });
    expect((await call('/forget', { pid: pid(1) })).body).toEqual({ ok: true });
    expect((await world(3)).embers).toMatchObject([{ id: 2 }]);
    expect((await world(3)).notes).toHaveLength(1);
    const all = ['embers', 'notes', 'marks', 'people'].map((t) => db.rows(`SELECT count(DISTINCT who) AS n FROM ${t}`)[0].n);
    expect(all).toEqual([1, 1, 1, 1]);
  });
  it('期限：先週までは受け付けて見せる。2週前は消える。先の週は受け付けない', async () => {
    await call('/ember', ember({ week: W - 1 }));
    expect((await world(2, W - 1)).embers).toHaveLength(1);
    expect((await world(2)).embers).toHaveLength(0);
    for (const week of [W + 1, W - 2]) {
      expect(await call('/ember', ember({ week }))).toMatchObject({ status: 400, body: { error: 'week' } });
      expect(await call('/world', { pid: pid(1), week })).toMatchObject({ status: 400 });
    }
    vi.setSystemTime(start + 7 * 864e5);
    await world(2, W + 1);
    await Promise.all(later);
    expect(db.rows('SELECT * FROM embers')).toHaveLength(0);
  });
  it('世界は5分だけ覚える（読む行を増やさない）。自分の記録を消した人の物は、覚えている分からもすぐ消える', async () => {
    await call('/ember', ember());
    expect((await world(2)).embers).toHaveLength(1);
    await call('/ember', ember({ pid: pid(3) }));
    const again = async () => (await call('/world', { pid: pid(2), week: W })).body.embers;
    expect(await again()).toHaveLength(1);
    // 消しても、ほかの人のための読み直しは起きない（わざと繰り返すと、無料の枠が尽きるため）
    await call('/forget', { pid: pid(1) });
    expect(await again()).toEqual([]);
    expect((await world(2)).embers).toMatchObject([{ id: 2 }]);
  });
  it('同じ時に何人が聞いても、世界を読むのは1回。読んでいる間に消した人の物は、答えに出ない', async () => {
    await call('/ember', ember());
    let open,
      reads = 0;
    const gate = new Promise((r) => (open = r)),
      slow = {
        ...db,
        batch: async (list) => {
          if (!list[0].sql.startsWith('SELECT id, who')) return db.batch(list);
          reads++;
          const rows = await db.batch(list);
          await gate;
          return rows;
        },
      };
    vi.setSystemTime(Date.now() + 301000);
    const all = Array.from({ length: 8 }, (_, k) => call('/world', { pid: pid(20 + k), week: W }, { env: { DB: slow } }));
    await new Promise((r) => setTimeout(r, 20));
    await call('/forget', { pid: pid(1) });
    open();
    expect((await Promise.all(all)).map((r) => r.body.embers)).toEqual(Array(8).fill([]));
    expect(reads).toBe(1);
  });
  it('世界の読み出しの失敗は覚えず、次に読み直す', async () => {
    vi.setSystemTime(Date.now() + 301000);
    const bad = { ...db, batch: () => Promise.reject(new Error('x')) };
    expect((await call('/world', { pid: pid(1), week: W }, { env: { DB: bad } })).status).toBe(503);
    expect((await call('/world', { pid: pid(1), week: W })).status).toBe(200);
  });
  it('印：途中で失敗したら何も残らず、送り直せば付く', async () => {
    await call('/note', note());
    const half = { ...db, batch: (list) => db.batch([...list, { run: () => Promise.reject(new Error('x')) }]) },
      thank = { pid: pid(2), kind: 'thank', id: 1 };
    expect((await call('/mark', thank, { env: { DB: half } })).status).toBe(503);
    expect(db.rows('SELECT * FROM people')).toEqual([]);
    expect((await call('/mark', thank)).status).toBe(200);
    await call('/mark', thank);
    expect(await world(1)).toMatchObject({ thanks: 1, notes: [{ thanks: 1 }] });
  });
  it('階の形の違う版の人の物は、押し出さない。でたらめな形で増やしても、場所ごとの上限がある', async () => {
    await call('/ember', ember({ pid: pid(1), h: 111 }));
    for (let k = 2; k < 14; k++) await call('/ember', ember({ pid: pid(k), h: 222 }));
    const hs = (await world(99)).embers.map((e) => e.h);
    expect(hs.filter((h) => h === 111)).toHaveLength(1);
    expect(hs.filter((h) => h === 222)).toHaveLength(PER_PLACE);
    for (let k = 20; k < 60; k++) {
      await call('/ember', ember({ pid: pid(k), h: k }));
      await call('/note', note({ pid: pid(k), h: k }));
    }
    const w = await world(99);
    expect([w.embers.length, w.notes.length]).toEqual([PER_PLACE * 3, PER_PLACE * 3]);
  });
  it('期限の切れた跡は、片付けの前でも読めず、印も付かない', async () => {
    await call('/ember', ember({ trace: { p: [1, 2], a: [] } }));
    vi.setSystemTime(start + 14 * 864e5);
    expect((await call('/trace/1')).status).toBe(404);
    await call('/mark', { pid: pid(2), kind: 'avenge', id: 1 });
    expect(db.rows('SELECT * FROM marks')).toEqual([]);
  });
  it('用意の確かめ：表があれば ok、無ければ失敗', async () => {
    expect((await call('/health')).body).toEqual({ ok: true });
    const empty = { ...db, batch: () => Promise.reject(new Error('no such table: embers')) };
    expect((await call('/health', undefined, { env: { DB: empty } })).status).toBe(503);
  });
  it('壊れた物・大きすぎる物・番号の無い物は捨て、何も書かない', async () => {
    for (const raw of [
      '',
      '{',
      '[]',
      'null',
      '"x"',
      JSON.stringify(ember({ pid: undefined })),
      JSON.stringify(ember({ pid: "' OR 1=1 --" })),
    ])
      expect((await call('/ember', undefined, { raw })).status, raw.slice(0, 20)).toBe(400);
    expect((await call('/ember', undefined, { raw: JSON.stringify({ ...ember(), junk: 'x'.repeat(BODY_MAX) }) })).status).toBe(413);
    expect((await call('/note', note({ t: 999 }))).status).toBe(400);
    expect((await call('/mark', { pid: pid(1), kind: 'embers', id: 1 })).status).toBe(400);
    expect((await call('/nothing', { pid: pid(1) })).status).toBe(404);
    expect(db.rows('SELECT * FROM embers')).toHaveLength(0);
  });
  it('送りすぎは止め、1分たてば、また受け付ける', async () => {
    const st = [];
    for (let k = 0; k < 70; k++) st.push((await call('/trace/9', undefined, { from: '192.0.2.1' })).status);
    expect(st.filter((s) => s === 429)).toHaveLength(10);
    expect((await call('/trace/9', undefined, { from: '192.0.2.2' })).status).toBe(404);
    vi.setSystemTime(start + 60000);
    expect((await call('/trace/9', undefined, { from: '192.0.2.1' })).status).toBe(404);
    // IPv6 は、同じ回線の中で番号を変えても、同じ相手として数える
    const six = [];
    for (let k = 0; k < 70; k++)
      six.push((await call('/trace/9', undefined, { from: k % 2 ? `2001:db8::${k}` : `2001:0db8:0:0:${k}::1` })).status);
    expect(six.filter((s) => s === 429)).toHaveLength(10);
    expect((await call('/trace/9', undefined, { from: '2001:db8:0:1::1' })).status).toBe(404);
  });
  it('書く物は、1時間の数も止める', async () => {
    const st = [];
    for (let k = 0; k < 130; k++) {
      if (k % 50 === 0) vi.setSystemTime(Date.now() + 60000);
      st.push((await call('/note', note({ t: 1 }), { from: '192.0.2.9' })).status);
    }
    expect(st.filter((s) => s === 429)).toHaveLength(10);
  });
  it('データベースの失敗は 503 にし、ログには、送られた物も番号も書かない', async () => {
    const bad = {
      prepare: () => {
        throw new Error('D1_ERROR: daily limit');
      },
    };
    expect(await call('/ember', ember(), { env: { DB: bad } })).toMatchObject({ status: 503, body: { error: 'busy' } });
    expect(errs).toHaveBeenCalledTimes(1);
    expect(errs.mock.calls[0][0]).toBe('{"where":"/api/v1/ember","error":"D1_ERROR: daily limit"}');
  });
  it('どこからでも呼べる（アプリ版）', async () => {
    const r = await call('/world', { pid: pid(1), week: W });
    expect(r.head.get('access-control-allow-origin')).toBe('*');
  });
});
