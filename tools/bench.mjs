#!/usr/bin/env node
// 重い場面の速さを測る道具（pnpm bench）。変える前と後で、同じ場面・同じ手順（テスト用モードの仮想の時計）を比べるための物で、合否は決めない。CI では走らせない。
// この環境は CPU で描く（SwiftShader）ので、本物の端末の1フレームの時間は分からない。端末の GPU によらない物を、分けて出す：
//   JS       ゲームの一歩（描画を除く）にかかった本物の時間（ミリ秒。真ん中の値・遅い5%・一番遅い1つ）
//   呼び出し・頂点（千）・送る量（KB）  1フレームに GPU へ頼む描画の回数・頂点の数・書き換えて送る量
//   描く     この環境で描くのにかかった時間（ミリ秒。塗る手間の目安）
//   node tools/bench.mjs                    全部の場面（組み立ててから。1280x800）
//   node tools/bench.mjs --only final,crowd 場面を選ぶ     --sec 8 測るゲームの秒     --out 名前 記録の名前（tests/out/bench/<名前>.json。既定 now）
//   node tools/bench.mjs --vs 前の名前       前に残した記録と並べて出す                 --prof final その場面の、時間のかかった関数を出す
//   --root ../別の作業場所              そちらのゲームを、こちらと同じ測り方で比べる
//   pnpm bench --detail --frames 24 --only cave,final2   1枚ごとの描画・回収後のメモリ・生成の時間も測る。--low は低画質
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { benchCrowd, bossInView, sameScene } from './bench-scene.mjs';
import { sampleTime, interval } from './bench-time.mjs';
import { resolve, join } from 'node:path';
import { OUT, ROOT, arg, frames, newPage, openTest, withBrowser } from '../tests/lib.mjs';

// 場面：query（URL の指定）と、始める前にページの中で動かす set。測る間は、両手の武器を押して離すのを繰り返しながら、主の場面では見えている主を、ほかは近い敵を向く
const SCENES = {
  stone: { name: '石の迷宮', query: 'seed=202&depth=1' },
  cave: { name: '大洞窟', query: 'seed=202&depth=4' },
  lava: { name: '溶岩の海', query: 'seed=202&depth=10' },
  crowd: { name: '群れ（開始時12体）と炎', query: 'seed=7&depth=3&hands=L:orb,R:rapid', set: 'crowd' },
  dragon: { form: 'olddragon', name: '古竜', query: 'seed=7&branch=lair:2&hands=L:gsword', set: 'lord' },
  naga: { form: 'nagaqueen', name: 'ナーガの女王', query: 'seed=641&branch=snake:2&hands=L:rapid,R:star', set: 'lord' },
  final: { form: 'shadowking', name: '王の影（六枚羽）', query: 'seed=202&depth=13&hands=L:rapid,R:star', set: 'final' },
  final2: { form: 'shadowbeast', name: '王の影（七つ首）', query: 'seed=202&depth=13&hands=L:rapid,R:star', set: 'final2' },
};
const only = arg('--only', '').split(',').filter(Boolean),
  sec = Number(arg('--sec', '6')),
  prof = arg('--prof', ''),
  vs = arg('--vs', ''),
  name = arg('--out', 'now'),
  detail = process.argv.includes('--detail'),
  low = process.argv.includes('--low'),
  root = resolve(arg('--root', ROOT)),
  frameCount = Number(arg('--frames', detail ? '24' : '4')),
  dir = join(OUT, 'bench');
if (!Number.isSafeInteger(frameCount) || frameCount < 1 || !Number.isFinite(sec) || sec < 1 / 30) {
  console.error('--frames は1以上の整数、--sec は1歩（1/30秒）以上');
  process.exit(2);
}
for (const k of [...only, ...(prof ? [prof] : [])])
  if (!Object.hasOwn(SCENES, k)) {
    console.error(`場面は ${Object.keys(SCENES).join('・')}`);
    process.exit(2);
  }
for (const label of [name, ...(vs ? [vs] : [])]) {
  if (!label || label === '.' || label === '..' || /[\\/]/.test(label)) {
    console.error('--out と --vs にはファイル名を指定する');
    process.exit(2);
  }
}
mkdirSync(join(dir, name), { recursive: true });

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
  if (kind?.portrait) {
    const why = stand(kind.portrait);
    if (why) return why;
    // step は足元だけ移す。新しい目の位置から向くためにカメラを一度追いつかせる。
    __test.advance(__test.step);
    const L = mob(kind.portrait);
    if (!L) return '移動後に主がいない';
    dbg.look(L[1], 1.4, L[2]);
    return null;
  }
  if (kind === 'lord') return stand('lord');
  if (kind === 'final' || kind === 'final2') {
    dbg.give('legends');
    __test.advance(7);
    const why = stand('final');
    if (why || kind === 'final') return why;
    for (let q = 0; q < 60 && __test.monsterView('final')?.form !== 'shadowbeast'; q++) {
      dbg.hit(25);
      __test.advance(0.1);
    }
    __test.advance(4);
    return __test.monsterView('final')?.form === 'shadowbeast' ? null : '二つ目の姿にならない';
  }
  return null;
};
// ページの中：1歩ずつ進めて測る。24歩ごとに両手を押して18歩で離し、一番近い敵を向く
const run = ([sec, step, target]) => {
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
    if (target) {
      const boss = __test.eyes().mobs.find((m) => m.key === target);
      if (boss) dbg.look(boss.x, 1.4, boss.z);
    } else {
      const s = __test.state(),
        m = s.monsters.map((m) => ({ m, d: Math.hypot(m[1] - s.pos[0], m[2] - s.pos[1]) })).sort((a, b) => a.d - b.d)[0];
      if (m && m.d < 25) dbg.look(m.m[1], 1.4, m.m[2]);
    }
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
await withBrowser(
  async ({ browser, base }) => {
    for (const [key, S] of Object.entries(SCENES)) {
      if ((only.length && !only.includes(key)) || (prof && prof !== key)) continue;
      const pg = await newPage(browser, errs, { width: 1280, height: 800 });
      await pg.addInitScript(hook);
      await openTest(pg, base, `${S.query}&god=1`);
      if (low) await pg.evaluate(() => __test.quality({ pr: 0.75, bloom: false }));
      await pg.evaluate(() => __test.advance(2));
      const crowd = S.set === 'crowd' ? await pg.evaluate(benchCrowd) : null;
      const why = crowd ? crowd.error : await pg.evaluate(setUp, S.set ?? '');
      if (why) {
        errs.push(`${S.name}：${why}`);
        await pg.close();
        continue;
      }
      // 温める（関数が機械語になるまで）
      const target = S.form ? (S.set === 'lord' ? 'lord' : 'final') : null;
      await pg.evaluate(run, [2, 1 / 30, target]);
      const cdp = prof || detail ? await pg.context().newCDPSession(pg) : null;
      if (detail) await cdp.send('Performance.enable');
      if (prof) {
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.start');
      }
      const stepStart = detail ? await sampleTime(cdp) : null;
      const { ms, at } = await pg.evaluate(run, [sec, 1 / 30, target]);
      const stepCost = detail ? interval(stepStart, await sampleTime(cdp)) : null;
      if (prof) {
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
      // 闘い終えた時の密着や背後への移動で、文字がほぼ全部画面外になるのを防ぐ。
      if (target) {
        const why = await pg.evaluate(setUp, { portrait: target });
        if (why) {
          errs.push(S.name + 'の描画位置・' + why);
          await pg.close();
          continue;
        }
      }
      const boss = () => pg.evaluate(bossInView, { target, form: S.form });
      await frames(pg, 1);
      const first = target ? await boss() : null;
      if (first?.error) {
        errs.push(S.name + 'の描画前・' + first.error);
        await pg.close();
        continue;
      }
      // 初めて使うシェーダーと直前の1枚が描き終わってから、連続したフレームだけを測る。
      await pg.evaluate(() => {
        const gl = document.getElementById('gl').getContext('webgl2');
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      });
      const frameStart = detail ? await sampleTime(cdp) : null;
      const g = await pg.evaluate(async (count) => {
        const px = new Uint8Array(4),
          gl = document.getElementById('gl').getContext('webgl2');
        Object.assign(window.__gl, { calls: 0, verts: 0, bytes: 0 });
        const times = [],
          t = window.__now();
        for (let i = 0; i < count; i++) {
          const begin = window.__now();
          await __test.frames(1);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          times.push(window.__now() - begin);
        }
        if (gl.isContextLost()) throw Error('計測中に WebGL のコンテキストが失われた');
        return { ...window.__gl, t: window.__now() - t, times };
      }, frameCount);
      const frameCost = detail ? interval(frameStart, await sampleTime(cdp)) : null;
      await pg.screenshot({ path: join(dir, `${key}.png`), timeout: 90000 });
      copyFileSync(join(dir, `${key}.png`), join(dir, name, `${key}.png`));
      const last = target ? await boss() : null;
      if (last?.error) {
        errs.push(S.name + 'の描画後・' + last.error);
        await pg.close();
        continue;
      }
      rows[key] = {
        name: S.name,
        query: S.query,
        ...(target ? { form: S.form, portrait: true, first, last } : {}),
        ...(crowd ? { lineup: crowd.lineup, remaining: await pg.evaluate(() => __test.state().monsters.length) } : {}),
        mid: pct(ms, 0.5),
        p95: pct(ms, 0.95),
        max: Math.max(...ms),
        calls: g.calls / frameCount,
        kverts: g.verts / (1000 * frameCount),
        kb: g.bytes / (1024 * frameCount),
        draw: g.t / frameCount,
        frameCount,
        low,
        sec,
      };
      if (detail) {
        const trace = cdp;
        await trace.send('Performance.disable');
        await trace.send('HeapProfiler.collectGarbage');
        const heap = await trace.send('Runtime.getHeapUsage');
        // gen は進行用の乱数を使う。同じ場所の連続シードは、測定も画面記録も済ませてから生成する。
        const samples = await pg.evaluate(() => {
          const { seed, depth, branch, realm, inter } = dbg.info();
          const place = { depth, branch: branch?.key, lvl: branch?.lvl, realm: realm?.key, inter };
          const result = [];
          for (let n = 0; n < 32; n++) {
            const start = window.__now();
            const floor = __test.gen(seed + n, place);
            result.push({ seed: seed + n, ms: window.__now() - start, start: floor.start, stairs: floor.stairs });
          }
          return result;
        });
        const generation = samples.map((s) => s.ms);
        Object.assign(rows[key], {
          stepCost,
          frameCost,
          ...(frameCost ? { cpuFrame: frameCost.cpu / frameCount, otherFrame: frameCost.other / frameCount } : {}),
          heapMiB: heap.usedSize / 1048576,
          buffersMiB: heap.backingStorageSize / 1048576,
          frameMid: pct(g.times, 0.5),
          frameP95: pct(g.times, 0.95),
          frameMax: Math.max(...g.times),
          genMid: pct(generation, 0.5),
          genP95: pct(generation, 0.95),
          generation: samples,
          frames: g.times,
          steps: ms,
        });
      }
      if (target) console.log(S.name + ' 済み（主を確認、距離 ' + first.distance + ' → ' + last.distance + '）');
      else console.log(S.name + ' 済み' + (crowd ? '（最初の12体を照合、撮影時の生き物 ' + rows[key].remaining + ' 体）' : ''));
      await pg.close();
    }
  },
  { root },
);
const old = vs && existsSync(join(dir, `${vs}.json`)) ? JSON.parse(readFileSync(join(dir, `${vs}.json`), 'utf8')) : {};
const COLS = [
  ['mid', 'JS 真ん中', 2],
  ['p95', 'JS 遅い5%', 2],
  ['max', 'JS 最大', 1],
  ['calls', '呼び出し', 0],
  ['kverts', '頂点（千）', 0],
  ['kb', '送る量KB', 0],
  ['draw', '描く', 0],
  ...(detail
    ? [
        ['frameMid', '描画 p50', 1],
        ['frameP95', '描画 p95', 1],
        ['frameMax', '描画 最大', 1],
        ['cpuFrame', '描画 主CPU/枚', 1],
        ['otherFrame', '描画 主CPU外/枚', 1],
        ['genMid', '生成 p50', 2],
        ['genP95', '生成 p95', 2],
        ['heapMiB', 'JS MiB', 1],
        ['buffersMiB', '外部 MiB', 1],
      ]
    : []),
];
console.log(`\n| 場面 | ${COLS.map((c) => c[1]).join(' | ')} |\n|---|${COLS.map(() => '---|').join('')}`);
for (const [k, r] of Object.entries(rows)) {
  const before = old[k];
  const same = sameScene(before, r);
  if (before && !same) console.warn(`${r.name}：開始条件・主の姿・時間・描画枚数・画質・群れの配置のいずれかが異なるため単独で表示`);
  console.log(
    `| ${r.name} | ${COLS.map(([c, , d]) => `${same && Number.isFinite(before[c]) ? `${before[c].toFixed(d)} → ` : ''}${Number.isFinite(r[c]) ? r[c].toFixed(d) : '—'}`).join(' | ')} |`,
  );
}
writeFileSync(join(dir, `${name}.json`), JSON.stringify(rows, null, 1));
console.log('page errors:', errs.length ? errs : 'none');
process.exit(errs.length ? 1 : 0);
