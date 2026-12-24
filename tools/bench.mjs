#!/usr/bin/env node
// 重い場面の速さを測る道具（pnpm bench）。変える前と後で、同じ場面・同じ手順（テスト用モードの仮想の時計）を比べるための物で、合否は決めない。CI では走らせない。
// この環境は CPU で描く（SwiftShader）ので、本物の端末の1フレームの時間は分からない。端末の GPU によらない物を、分けて出す：
//   JS       ゲームの一歩（描画を除く）にかかった本物の時間（ミリ秒。真ん中の値・遅い5%・一番遅い1つ）
//   呼び出し・頂点（千）・送る量（KB）  1フレームに GPU へ頼む描画の回数・頂点の数・書き換えて送る量
//   描く     この環境で描くのにかかった時間（ミリ秒。塗る手間の目安）
//   node tools/bench.mjs                    全部の場面（組み立ててから。1280x800）
//   node tools/bench.mjs --only final,crowd 場面を選ぶ     --sec 8 測るゲームの秒     --out 名前 記録の名前（tests/out/bench/<名前>.json。既定 now）
//   node tools/bench.mjs --vs 前の名前       前に残した記録と並べて出す                 --prof final その場面の、時間のかかった関数を出す
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, arg, frames, newPage, openTest, withBrowser } from '../tests/lib.mjs';

// 場面：query（URL の指定）と、始める前にページの中で動かす set。測る間は、両手の武器を押して離すのを繰り返しながら、いつも敵（いれば）を向く
const SCENES = {
  stone: { name: '石の迷宮', query: 'seed=202&depth=1' },
  cave: { name: '大洞窟', query: 'seed=202&depth=4' },
  lava: { name: '溶岩の海', query: 'seed=202&depth=10' },
  crowd: { name: '群れ12体と火', query: 'seed=7&depth=3&hands=L:orb,R:rapid', set: 'crowd' },
  dragon: { name: '古竜', query: 'seed=202&branch=lair:2&hands=L:gsword', set: 'lord' },
  naga: { name: 'ナーガの女王', query: 'seed=202&branch=snake:2&hands=L:rapid,R:star', set: 'lord' },
  final: { name: '王の影（六枚羽）', query: 'seed=202&depth=13&hands=L:rapid,R:star', set: 'final' },
  final2: { name: '王の影（七つ首）', query: 'seed=202&depth=13&hands=L:rapid,R:star', set: 'final2' },
};
const only = arg('--only', '').split(',').filter(Boolean),
  sec = Number(arg('--sec', '6')),
  prof = arg('--prof', ''),
  vs = arg('--vs', ''),
  dir = join(OUT, 'bench');
for (const k of [...only, ...(prof ? [prof] : [])])
  if (!SCENES[k]) {
    console.error(`場面は ${Object.keys(SCENES).join('・')}`);
    process.exit(2);
  }
mkdirSync(dir, { recursive: true });

// ページの中：本物の時計を取っておき、描画の呼び出しを数える（ゲームより先に動く）
const hook = () => {
  const real = performance.now.bind(performance);
  window.__now = real;
  const n = (window.__gl = { calls: 0, verts: 0, bytes: 0 });
  const P = WebGL2RenderingContext.prototype,
    wrap = (name, f) => {
      const o = P[name];
      P[name] = function (...a) {
        f(a);
        return o.apply(this, a);
      };
    };
  const draw = (v) => {
    n.calls++;
    n.verts += v;
  };
  wrap('drawElements', (a) => draw(a[1]));
  wrap('drawArrays', (a) => draw(a[2]));
  wrap('drawElementsInstanced', (a) => draw(a[1] * a[4]));
  wrap('drawArraysInstanced', (a) => draw(a[2] * a[3]));
  wrap('bufferSubData', (a) => (n.bytes += a[4] ? a[4] * a[2].BYTES_PER_ELEMENT : (a[2]?.byteLength ?? 0)));
  wrap('bufferData', (a) => (n.bytes += a[1]?.byteLength ?? 0));
  wrap('texSubImage2D', (a) => (n.bytes += a.at(-1)?.byteLength ?? 0));
};
// ページの中：場面を用意する
const setUp = (kind) => {
  const mob = (k) => __test.state().monsters.find((m) => m[0] === k),
    { w, h } = __test.size();
  const stand = (key) => {
    const L = mob(key);
    if (!L) return `${key} がいない`;
    for (let j = 0; j < 96; j++) {
      const D = [9, 8, 10, 7, 12, 6][Math.floor(j / 16)],
        k = j % 16;
      const a = (k / 16) * Math.PI * 2,
        x = L[1] + Math.sin(a) * D,
        z = L[2] + Math.cos(a) * D,
        ci = Math.floor(z / 2) * w + Math.floor(x / 2);
      if (!__test.cell(ci)?.floor) continue;
      dbg.step(x, z);
      __test.fov();
      if (__test.cell(Math.floor(L[2] / 2) * w + Math.floor(L[1] / 2)).seen) return null;
    }
    return '見通せる床が無い';
  };
  if (kind === 'lord') return stand('lord');
  if (kind === 'final' || kind === 'final2') {
    dbg.give('legends');
    __test.advance(4);
    const why = stand('final');
    if (why || kind === 'final') return why;
    for (let q = 0; q < 60 && __test.monsterView('final')?.form !== 'shadowbeast'; q++) {
      dbg.hit(25);
      __test.advance(0.1);
    }
    __test.advance(4);
    return __test.monsterView('final')?.form === 'shadowbeast' ? null : '二つ目の姿にならない';
  }
  if (kind === 'crowd') {
    __test.clearAll();
    // 見通せる床のうち、近い所から1マスおきに12体
    const [px, pz] = __test.state().pos,
      cells = [];
    __test.fov();
    for (let i = 0; i < w * h; i++) {
      const c = __test.cell(i);
      if (c.floor && c.seen && !c.water && (i % w) % 2 === 0) cells.push({ i, d: Math.hypot(c.x - px, c.z - pz) });
    }
    const near = cells.filter((c) => c.d > 3).sort((a, b) => a.d - b.d);
    if (near.length < 12) return `置ける床が ${near.length} しか無い`;
    near.slice(0, 12).forEach((c, k) => __test.summon(['K', 'o', 'T', 's'][k % 4], c.i));
    return null;
  }
  return null;
};
// ページの中：1歩ずつ進めて測る。0.4 秒ごとに両手を押して離し、一番近い敵を向く
const run = ([sec, step]) => {
  const ms = [],
    at = [],
    n = Math.round(sec / step);
  for (let i = 0; i < n; i++) {
    if (i % 24 === 0) {
      __test.press('L');
      __test.press('R');
    }
    if (i % 24 === 18) {
      __test.release('L');
      __test.release('R');
    }
    const s = __test.state(),
      m = s.monsters.map((m) => ({ m, d: Math.hypot(m[1] - s.pos[0], m[2] - s.pos[1]) })).sort((a, b) => a.d - b.d)[0];
    if (m && m.d < 25) dbg.look(m.m[1], 1.4, m.m[2]);
    const t = window.__now();
    __test.advance(step);
    at.push(t);
    ms.push(window.__now() - t);
  }
  return { ms, at };
};
const pct = (a, p) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0;
const rows = {},
  errs = [];
await withBrowser(async ({ browser, base }) => {
  for (const [key, S] of Object.entries(SCENES)) {
    if ((only.length && !only.includes(key)) || (prof && prof !== key)) continue;
    const pg = await newPage(browser, errs, { width: 1280, height: 800 });
    await pg.addInitScript(hook);
    await openTest(pg, base, `${S.query}&god=1`);
    await pg.evaluate(() => __test.advance(2));
    const why = await pg.evaluate(setUp, S.set ?? '');
    if (why) {
      errs.push(`${S.name}：${why}`);
      await pg.close();
      continue;
    }
    // 温める（関数が機械語になるまで）
    await pg.evaluate(run, [2, 1 / 30]);
    const cdp = prof ? await pg.context().newCDPSession(pg) : null;
    if (cdp) {
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.start');
    }
    const { ms, at } = await pg.evaluate(run, [sec, 1 / 30]);
    if (cdp) {
      const { profile } = await cdp.send('Profiler.stop'),
        slow = pct(ms, 0.95),
        node = new Map(profile.nodes.map((n) => [n.id, n])),
        all = {},
        spike = {};
      // 測る輪（run）の中の最初の見本を、最初の一歩の時刻に合わせる
      const up = new Map(profile.nodes.flatMap((n) => (n.children ?? []).map((c) => [c, n.id])));
      const inRun = (id) => {
        for (let k = id; k !== undefined; k = up.get(k)) if (node.get(k).callFrame.functionName === 'advance') return true;
        return false;
      };
      let us = 0,
        t0 = null;
      profile.samples.forEach((id, i) => {
        us += profile.timeDeltas[i];
        if (!inRun(id)) return;
        t0 ??= us;
        const c = node.get(id).callFrame,
          k = `${c.functionName || '(名前なし)'} ${c.url.split('/').pop()}:${c.lineNumber + 1}:${c.columnNumber + 1}`,
          now = at[0] + (us - t0) / 1000;
        let n = at.findIndex((t) => t > now);
        n = n < 0 ? at.length - 1 : Math.max(0, n - 1);
        all[k] = (all[k] ?? 0) + profile.timeDeltas[i] / 1000;
        if (ms[n] >= slow) spike[k] = (spike[k] ?? 0) + profile.timeDeltas[i] / 1000;
      });
      const top = (o, n) =>
        Object.entries(o)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 18)
          .map(([k, v]) => `  ${(v / n).toFixed(3)} ${k}`)
          .join('\n');
      // 行ごと（組み立てた JS の行）
      const line = {};
      for (const n of profile.nodes) if (inRun(n.id)) for (const l of n.positionTicks ?? []) line[l.line] = (line[l.line] ?? 0) + l.ticks;
      const src = await (await fetch(new URL(profile.nodes.find((n) => n.callFrame.functionName === 'advance').callFrame.url))).text(),
        js = src.split('\n'),
        sum = Object.values(line).reduce((a, b) => a + b, 0);
      console.log(
        `時間のかかった行（割合）\n${Object.entries(line)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 24)
          .map(([l, v]) => `  ${((v / sum) * 100).toFixed(1)}% ${l} ${js[l - 1].trim().slice(0, 110)}`)
          .join('\n')}`,
      );
      console.log(
        `1歩あたりのミリ秒（関数の中だけの時間）\n${top(all, ms.length)}\n遅い5%の歩だけ\n${top(spike, ms.filter((v) => v >= slow).length)}`,
      );
    }
    await frames(pg, 1);
    const g = await pg.evaluate(async () => {
      Object.assign(window.__gl, { calls: 0, verts: 0, bytes: 0 });
      const t = window.__now(),
        px = new Uint8Array(4),
        gl = document.getElementById('gl').getContext('webgl2');
      for (let i = 0; i < 4; i++) {
        await __test.frames(1);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      }
      return { ...window.__gl, t: window.__now() - t };
    });
    await pg.screenshot({ path: join(dir, `${key}.png`), timeout: 90000 });
    rows[key] = {
      name: S.name,
      mid: pct(ms, 0.5),
      p95: pct(ms, 0.95),
      max: Math.max(...ms),
      calls: g.calls / 4,
      kverts: g.verts / 4000,
      kb: g.bytes / 4096,
      draw: g.t / 4,
    };
    console.log(`${S.name} 済み`);
    await pg.close();
  }
});
const old = vs && existsSync(join(dir, `${vs}.json`)) ? JSON.parse(readFileSync(join(dir, `${vs}.json`), 'utf8')) : {};
const COLS = [
  ['mid', 'JS 真ん中', 2],
  ['p95', 'JS 遅い5%', 2],
  ['max', 'JS 最大', 1],
  ['calls', '呼び出し', 0],
  ['kverts', '頂点（千）', 0],
  ['kb', '送る量KB', 0],
  ['draw', '描く', 0],
];
console.log(`\n| 場面 | ${COLS.map((c) => c[1]).join(' | ')} |\n|---|${COLS.map(() => '---|').join('')}`);
for (const [k, r] of Object.entries(rows))
  console.log(`| ${r.name} | ${COLS.map(([c, , d]) => `${old[k] ? `${old[k][c].toFixed(d)} → ` : ''}${r[c].toFixed(d)}`).join(' | ')} |`);
writeFileSync(join(dir, `${arg('--out', 'now')}.json`), JSON.stringify(rows, null, 1));
console.log('page errors:', errs.length ? errs : 'none');
process.exit(errs.length ? 1 : 0);
