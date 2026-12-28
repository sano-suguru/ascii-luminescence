#!/usr/bin/env node
// 実際の保存処理を通したまま応答の遅れや故障を再現するため、ページとローカルの API の間で通信を切り替える。
import { startApi } from '../tools/api.mjs';
import { MAP_WIDTH, CELL, cellCenter } from '../src/lib/world.ts';
import { decode } from '../src/lib/save.ts';
import { weekOf, weekSeed } from '../src/lib/wire.ts';
import { advance, newPage, openTest, withBrowser } from './lib.mjs';

const errs = [],
  week = weekOf(Date.now()),
  pid = (n) => `online-test-player-${n}`,
  api = await startApi({ page: false }),
  post = async (path, body) => {
    const r = await fetch(`${api.url}/api/v1${path}`, { method: 'POST', body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
const must = (ok, text) => ok || errs.push(text);
/** 本物の時間で、fn が真になるまで待つ（通信は本物の時計で進む） */
const until = async (what, fn, ms = 15000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await fn()) return true;
  errs.push(`${what}：待っても、そうならない`);
  return false;
};
const click = (pg, sel) => pg.evaluate((s) => document.querySelector(s)?.click(), sel),
  st = (pg) => pg.evaluate(() => __test.state()),
  echoes = (pg) => pg.evaluate(() => __test.echoes()),
  textOf = (pg, sel) => pg.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel);

try {
  await withBrowser(async ({ browser, base }) => {
    /** 遊ぶ人 n のページ。way は、API の呼び出しの扱い（ok・slow（net.release() を呼ぶまで届かない）・cut・silent か、答える文字） */
    const player = async (n, { way = 'ok', on = null, locale = 'ja-JP' } = {}) => {
      const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, locale });
      const pg = await newPage({ newPage: () => ctx.newPage() }, errs);
      const net = { way, calls: [] };
      const released = new Promise((r) => (net.release = r));
      await pg.route('**/api/v1/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        net.calls.push(path);
        if (net.way === 'slow') await released;
        if (net.way === 'ok' || net.way === 'slow') await route.continue({ url: api.url + path });
        else if (net.way === 'cut') await route.abort();
        else if (net.way !== 'silent') await route.fulfill({ status: 200, contentType: 'text/html', body: net.way });
      });
      await pg.addInitScript(
        ([id, on]) => {
          if (localStorage.getItem('al_pid')) return;
          localStorage.setItem('al_pid', id);
          if (on !== null) localStorage.setItem('al_online', on);
        },
        [pid(n), on],
      );
      await openTest(pg, base, 'save=1&dev=1');
      return { pg, net };
    };
    /** タイトルから、同じ世界に入る */
    const enter = async (pg, id = 'worldGo') => {
      await click(pg, '#worldB');
      await click(pg, `#${id}`);
      await advance(pg, 0.5);
      must((await st(pg)).started, `［同じ世界］の #${id} で始まらない`);
    };
    const shape = async (pg) => {
      const s = await st(pg),
        e = await echoes(pg);
      return {
        s,
        e,
        world: JSON.stringify([e.shape, s.seed, s.monsters.map((m) => m[0]), await pg.evaluate(() => dbg.items())]),
      };
    };

    // 1. つながらない所から始める
    const a = await player(1, { way: 'cut' });
    await advance(a.pg, 0.2);
    await click(a.pg, '#worldB');
    const intro = await textOf(a.pg, '#intropanel');
    for (const w of ['送る物', '名無しの番号', 'つないで入る', 'つながずに入る']) must(intro.includes(w), `1：説明に「${w}」が無い`);
    must(a.net.calls.length === 0, `1：つなぐと決める前に、問い合わせた（${a.net.calls.join(' ')}）`);
    await click(a.pg, '#worldBack');
    await enter(a.pg, 'worldOn');
    const wa = await shape(a.pg);
    must(wa.s.seed === weekSeed(week), `1：週のシードで始まらない（${wa.s.seed}）`);
    await until('1：つながらないと分かる', async () => (await echoes(a.pg)).link === 'down');
    await advance(a.pg, 3);
    await a.pg.evaluate(() => {
      dbg.god(false);
      dbg.hurt(999);
    });
    await advance(a.pg, 4);
    must((await st(a.pg)).dead, '1：倒れない（テストの前提が崩れた）');
    must((await echoes(a.pg)).out === 1, '1：つながらない時に倒れた記録が、端末に残らない');
    must((await textOf(a.pg, '#newRunB')).includes('同じ世界'), '1：結果に［もう一度、同じ世界へ］が出ない');

    // 2. 解放の具合が違う人
    const p = await player(2, { way: 'cut', on: '1' });
    await p.pg.evaluate(() => __test.unlockAll(true));
    await enter(p.pg);
    const wp = await shape(p.pg);
    must(wp.world === wa.world, `2：解放の具合が違うと、迷宮が違う\n  ${wa.world.slice(0, 400)}\n  ${wp.world.slice(0, 400)}`);
    // 残り火の無い時の、生き物の動き（3 で、残り火のある時と比べる。入る前の手順も同じにする）
    await advance(p.pg, 3);
    const quiet = await st(p.pg);
    /** 今の階の、ほかの人の物を置ける床 */
    const freeCells = (pg) =>
      pg.evaluate(
        ({ width, cellSize }) => {
          const s = __test.state().pos,
            [sx, sz] = dbg.info().stairsPos ?? [0, 0],
            out = [];
          for (const r of __test.rooms())
            for (let dz = -3; dz <= 3; dz++)
              for (let dx = -3; dx <= 3; dx++) {
                const i = (Math.floor(r.z / cellSize) + dz) * width + Math.floor(r.x / cellSize) + dx,
                  c = __test.cell(i);
                if (!c.floor || c.water || c.lava || c.bog || Math.hypot(c.x - s[0], c.z - s[1]) < 12) continue;
                if (Math.hypot(c.x - sx, c.z - sz) > 5) out.push(i);
              }
          return out;
        },
        { width: MAP_WIDTH, cellSize: CELL },
      );
    const free = await freeCells(p.pg);
    must(free.length > 20, `3：物を置ける床が足りない（${free.length}。テストの前提が崩れた）`);
    // 主のいる支道（主に倒された残り火を置く）
    const lordAt = await p.pg.evaluate(() => {
      dbg.god(true);
      for (const k of ['crypt', 'lair', 'sunken', 'nest', 'snake']) {
        dbg.branch(k, 2);
        if (dbg.info().lord) return k;
      }
      return null;
    });
    must(lordAt, '4：主のいる支道が見つからない（テストの前提が崩れた）');
    const lair = await echoes(p.pg),
      lairCell = (await freeCells(p.pg))[0];
    await p.pg.close();
    const spot = free[0],
      far =
        free.find((i) => Math.hypot((i % MAP_WIDTH) - (spot % MAP_WIDTH), Math.floor(i / MAP_WIDTH) - Math.floor(spot / MAP_WIDTH)) > 4) ??
        free.at(-1),
      h = wa.e.shape,
      trace = { p: Array.from({ length: 40 }, (_, k) => [cellCenter(spot)[0] * 10 - 40 + k, cellCenter(spot)[1] * 10]).flat(), a: [] };
    const ember = { week, place: 'd1', h, cell: spot, by: 'k', gift: 'fire', lv: 3, trace },
      note = { week, place: 'd1', h, cell: far, t: 0, w: 0 };
    const put = async (path, b) => {
      const r = await post(path, b);
      must(r.status === 200, `3：${path} を送れない（${JSON.stringify(r)}。テストの前提が崩れた）`);
    };
    await put('/ember', { ...ember, pid: pid(11) });
    await put('/ember', { ...ember, pid: pid(12), h: (h ^ 1) >>> 0 });
    await put('/ember', { ...ember, pid: pid(13), cell: 0 });
    await put('/note', { ...note, pid: pid(11) });
    await put('/ember', { ...ember, pid: pid(14), place: lair.place, h: lair.shape, cell: lairCell, by: 'lord' });

    // 3. つながる。残してあった記録が届く（API は世界を5分覚えるので、ここで初めて読む）
    a.net.way = 'ok';
    a.net.calls.length = 0;
    await openTest(a.pg, base, 'save=1&dev=1');
    await until('3：残してあった記録を送る', async () => (await echoes(a.pg)).out === 0 && a.net.calls.includes('/api/v1/ember'));
    await a.pg.close();
    const b = await player(3, { on: '1' });
    await enter(b.pg);
    await until('3：残り火と書き置きが届く', async () => (await echoes(b.pg)).embers.length > 0);
    await advance(b.pg, 3);
    const eb = await echoes(b.pg),
      busy = await st(b.pg);
    must(eb.embers.length === 1, `3：違う形の階の物か、壁の中の物が出た（${JSON.stringify(eb.embers)}）`);
    must(eb.notes.length === 1, `3：書き置きが出ない（${JSON.stringify(eb.notes)}）`);
    const moves = (s) => JSON.stringify(s.monsters);
    must(moves(busy) === moves(quiet), `3：残り火と書き置きがあると、生き物の動きが変わった\n  ${moves(quiet)}\n  ${moves(busy)}`);

    // 4. 触れて、討つ
    const [ex, ez] = cellCenter(spot),
      [nx, nz] = cellCenter(far);
    await b.pg.evaluate(
      ([x, z]) => {
        dbg.god(true);
        dbg.clear();
        dbg.step(x + 1.6, z);
      },
      [ex, ez],
    );
    await advance(b.pg, 0.2);
    await until('4：最期の跡が届く', async () => (await echoes(b.pg)).embers.some((e) => e.by === 'k' && e.trace));
    await b.pg.evaluate(([x, z]) => dbg.step(x, z), [ex, ez]);
    await advance(b.pg, 0.1);
    const e4 = await echoes(b.pg);
    must(e4.foe?.key === 'k', `4：触れても、仇が現れない（${JSON.stringify(e4.foe)}）`);
    if (e4.foe) {
      await b.pg.evaluate((i) => __test.hurt(i, 999), e4.foe.i);
      await advance(b.pg, 0.3);
      const log = await textOf(b.pg, '#log');
      must(log.includes('仇を討った'), `4：討っても、知らせが出ない（${log}）`);
      must(log.includes('遺された物'), `4：討っても、遺された物を受け取らない（${log}）`);
      must((await echoes(b.pg)).foe === null, '4：討った後も、仇が残っている');
    }
    await b.pg.evaluate(([x, z]) => dbg.step(x, z), [ex + 1.6, ez]);
    await advance(b.pg, 0.2);
    await b.pg.evaluate(([x, z]) => dbg.step(x, z), [ex, ez]);
    await advance(b.pg, 0.2);
    must((await echoes(b.pg)).foe === null, '4：討った残り火から、また仇が出た');
    await b.pg.evaluate(([x, z]) => dbg.step(x, z), [nx + 0.8, nz]);
    await advance(b.pg, 1);
    const look = await textOf(b.pg, '#look');
    must(look.includes('罠に気をつけろ') && look.includes('助かった'), `4：足元の書き置きの文が出ない（${look}）`);
    await b.pg.keyboard.press('KeyF');
    await b.pg.keyboard.press('KeyF');
    await advance(b.pg, 0.8);
    must((await echoes(b.pg)).notes[0]?.thanks === 1, '4：「助かった」が1回だけ付かない');
    await until('4：印を送る', async () => (await echoes(b.pg)).out === 0);
    const got = await post('/world', { pid: pid(11), week });
    must(got.body.thanks === 1 && got.body.avenged === 1, `4：書いた人に届かない（${JSON.stringify(got.body).slice(0, 200)}）`);
    const w11 = await player(11, { on: '1' });
    await until('4：書いた人のタイトルに出る', async () => {
      await advance(w11.pg, 0.1);
      return /もらった「助かった」 1.*仇 1/.test(await textOf(w11.pg, '#intropanel'));
    });
    await w11.pg.close();

    // 4. 主に倒された人の仇は、写しを出さず、その階の本物の主を討つ（褒美も一度だけ）
    await b.pg.evaluate((k) => dbg.branch(k, 2), lordAt);
    await advance(b.pg, 0.2);
    const lord0 = (await st(b.pg)).monsters.length,
      [lx, lz] = cellCenter(lairCell);
    await b.pg.evaluate(([x, z]) => dbg.step(x, z), [lx, lz]);
    await advance(b.pg, 0.1);
    const e5 = await echoes(b.pg);
    must(e5.vows.length === 1 && e5.foe === null, `4：主の残り火に触れても、本物の主に誓わない（${JSON.stringify(e5)}）`);
    must((await st(b.pg)).monsters.length === lord0, '4：主の写しが出た');
    await b.pg.evaluate(() => dbg.kill('lord'));
    await advance(b.pg, 0.3);
    const e6 = await echoes(b.pg);
    must(e6.vows.length === 0 && e6.embers[0]?.avenged === 1, `4：本物の主を討っても、報われない（${JSON.stringify(e6)}）`);
    // 書き置きの上で別の階へ移っても、指の［助かった］は残らない
    await b.pg.evaluate(() => dbg.go(1));
    await advance(b.pg, 0.2);
    await b.pg.evaluate(([x, z]) => dbg.step(x, z), [ex, ez]);

    // 5. 書き置きを残す
    await b.pg.evaluate(([x, z]) => dbg.step(x, z), [ex + 1.6, ez]);
    await advance(b.pg, 0.1);
    await b.pg.keyboard.press('Escape');
    await click(b.pg, '#menu button[data-k="note"]');
    await click(b.pg, '#menu button[data-set="note-t"]');
    await click(b.pg, '#menu button[data-k="leave"]');
    await advance(b.pg, 0.3);
    must((await textOf(b.pg, '#log')).includes('書き置きを残した：この先、罠'), `5：書き置きを残せない（${await textOf(b.pg, '#log')}）`);
    await until('5：書き置きを送る', async () => (await echoes(b.pg)).out === 0);
    await b.pg.evaluate(() => dbg.go(2));
    await b.pg.evaluate(() => dbg.go(1));
    await advance(b.pg, 0.2);
    must((await echoes(b.pg)).notes.filter((n) => n.mine).length === 1, '5：階を出て戻ると、残した書き置きが消えた');

    // 6. 中断して、続きから
    await b.pg.keyboard.press('Escape');
    await click(b.pg, '#menu button[data-k="title"]');
    await advance(b.pg, 0.5);
    const kept = decode(await b.pg.evaluate(() => localStorage.getItem('al_run')));
    must(
      kept?.week === week && kept.echo.some((k) => k.startsWith('d')),
      `6：保存に、週と済ませた事が入らない（${JSON.stringify([kept?.week, kept?.echo])}）`,
    );
    await openTest(b.pg, base, 'save=1&dev=1');
    await click(b.pg, '#cont');
    await advance(b.pg, 0.5);
    must((await echoes(b.pg)).week === week, '6：続きから遊ぶと、同じ世界でなくなった');
    await until('6：続けた後も、残り火が届く', async () => (await echoes(b.pg)).embers.some((e) => e.by === 'k'));
    await b.pg.evaluate(([x, z]) => dbg.step(x, z), [ex, ez]);
    await advance(b.pg, 0.2);
    must((await echoes(b.pg)).foe === null, '6：討った残り火から、続けた後にまた仇が出た');

    // 8. 自分の記録を消す（書き置きだけでなく、受け取った数も）
    await b.pg.keyboard.press('Escape');
    await click(b.pg, '#menu button[data-k="title"]');
    await advance(b.pg, 0.5);
    await click(b.pg, '#worldB');
    // 切った後でも、消せる
    await click(b.pg, '#netB');
    must((await echoes(b.pg)).on === false, '8：切れない');
    await click(b.pg, '#forgetB');
    await until('8：自分の記録を消す', async () => {
      await advance(b.pg, 0.1);
      return (await textOf(b.pg, '#forgetB')).includes('消した');
    });
    must((await b.pg.evaluate(() => localStorage.getItem('al_pid'))) !== pid(3), '8：番号が変わらない');
    await b.pg.close();

    // 5. 英語で読む
    const en = await player(4, { on: '1', locale: 'en-US' });
    await enter(en.pg);
    await until('5：英語の人にも届く', async () => (await echoes(en.pg)).notes.length > 0);
    await en.pg.evaluate(
      ([x, z]) => {
        dbg.god(true);
        dbg.clear();
        dbg.step(x + 0.8, z);
      },
      [nx, nz],
    );
    await advance(en.pg, 1);
    must((await textOf(en.pg, '#look')).includes('Beware of traps'), `5：英語で出ない（${await textOf(en.pg, '#look')}）`);
    await en.pg.close();

    // 7. 壊れた答え・答えない・切る
    const huge = JSON.stringify({
      week,
      embers: Array(9000).fill({ id: 1, place: 'd1', h, cell: spot, by: '<img>', gift: '', lv: 1 }),
      notes: {},
    });
    let interrupted;
    for (const [what, way, on] of [
      ['ページの文が返る', '<!doctype html><title>x</title>', '1'],
      ['形の違う答え', '{"week":"x","embers":5}', '1'],
      ['大きすぎる答え', huge, '1'],
      ['答えない', 'silent', '1'],
      ['切る', 'ok', '0'],
    ]) {
      const c = await player(5, { way, on });
      const t0 = Date.now();
      await enter(c.pg);
      await advance(c.pg, 1);
      must(Date.now() - t0 < 8000, `7：${what}：入るのを待たせた（${Date.now() - t0}ミリ秒）`);
      await new Promise((r) => setTimeout(r, 300));
      await advance(c.pg, 0.2);
      const e = await echoes(c.pg);
      must(e.embers.length === 0 && e.notes.length === 0, `7：${what}：物が出た（${JSON.stringify(e).slice(0, 200)}）`);
      if (on === '0') must(c.net.calls.length === 0, `7：切ったのに、問い合わせた（${c.net.calls.join(' ')}）`);
      else must(c.net.calls.length > 0, `7：${what}：問い合わせていない（テストの前提が崩れた）`);
      if (way === 'silent') interrupted = c;
      else await c.pg.close();
    }
    const requests = (net) => net.calls.filter((s) => s.endsWith('/world')).length;
    const walkWhileWaiting = async ({ pg, net }, which, expected) => {
      const empty = async () => {
        const e = await echoes(pg);
        return e.embers.length === 0 && e.notes.length === 0;
      };
      must(await empty(), `7：${which}：もう届いている`);
      // 入口の方角は週ごとに変わる。東西を向く週には z が変わらない。
      const [x0, z0] = (await st(pg)).pos;
      await pg.keyboard.down('KeyS');
      await advance(pg, 0.5);
      await pg.keyboard.up('KeyS');
      const [x1, z1] = (await st(pg)).pos;
      must(Math.hypot(x1 - x0, z1 - z0) > 0.5, `7：${which}：待っている間、歩けない（${x0},${z0} → ${x1},${z1}）`);
      must(await empty(), `7：${which}：待っている間に出た`);
      must(requests(net) === expected, `7：${which}：保留中の問い合わせがない（${net.calls.join(' ')}）`);
      net.release();
      await until(`7：${which}：遅れて届いた残り火と書き置きが出る`, async () => {
        await advance(pg, 0.1);
        const e = await echoes(pg);
        return e.embers.length > 0 && e.notes.length > 0;
      });
      must(requests(net) === expected, `7：${which}：別の問い合わせに入れ替わった（${net.calls.join(' ')}）`);
      await pg.close();
    };

    // この人は入場時に同意する。タイトル表示にかかった実時間を初回の保留に数えない。
    const late = await player(5, { way: 'slow' });
    must(late.net.calls.length === 0, '7：初回：同意する前に問い合わせた');
    await enter(late.pg, 'worldOn');
    await walkWhileWaiting(late, '初回', 1);

    // タイトルから応答のなかった人はそのまま同じ階を歩ける。通信の再試行は実時間、探索は仮想時計で進む。
    await until('7：応答がなく通信が切れる', async () => (await echoes(interrupted.pg)).link === 'down');
    interrupted.net.way = 'slow';
    await until(
      '7：再び問い合わせる',
      async () => {
        await advance(interrupted.pg, 0.2);
        return requests(interrupted.net) >= 2;
      },
      25000,
    );
    await walkWhileWaiting(interrupted, '再試行', 2);
  });
} finally {
  await api.close();
}

if (errs.length) {
  console.error('失敗：\n' + errs.join('\n'));
  process.exit(1);
}
console.log('page errors: none');
console.log('同じ世界・残り火・書き置き・敵討ち・最期の跡・つながらない時・遅れて届く時・記録を消す：OK');
