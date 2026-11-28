#!/usr/bin/env node
// 迷宮の見た目を確かめるために、見る物（水・溶岩・灯りなど）を、本物の階で、物にふさがれずによく見える角度から写す（テスト版を組み立てて、テスト用モードで）。
// 見た目を直す時に、前の版と同じ場所・同じ角度で並べて比べる。CI には入れない。
//   pnpm scene 水                  見る物を名前で（水・深い水・川・溶岩・沼・氷・茂み・灯り。water・deep・river・lava・bog・ice・tall・light でもよい。, で幾つでも）
//   --scene depth=3,branch=snake:2  写す階（URL の指定。, で区切る。既定は見る物ごとの表 PLACES）
//   --seed 202                     シード（既定 202）
//   --views eye,across,high        見え方（eye：岸から目の高さで見る・across：岸から向こうを水平に近く見渡す・high：岸の上の高い所から見下ろす。tests/lib.mjs の pickView）
//   --max-hidden 0.2 --min-cover 0.02   角度を捨てる目安（隠された割合がこれより大きい・画面に占める割合がこれより小さい。灯りの既定は 0.003）
//   --hud                          画面に重ねた表示も写す（ふだんは隠す）
//   --hands                        手元の武器と詠唱の円も写す（ふだんは止める。__test.skipPhase(['hands','castfx'])）
//   --mobs                         生き物を残す（ふだんは全部消す。生き物も手前の物として数える）
//   --rev <版>                     前の版（git の版。例 origin/main）でも同じ場所・同じ角度で写し、場所ごとに前（上）と今（下）を並べる
//                                  （src/ と組み立てを前の版にした一時的な作業場所で。角度は今の版で選んだ物を使うので、前の版に測る描画が無くてもよい）
//   --out <ディレクトリ>           置き場所（既定 tests/out/scene/）
// しくみ：階ごとに、見る物が一番大きくまとまっている所（__test.find）を選び、見え方ごとに、まわりの岸から角度を試して、
// 測る描画（__test.measure。src/lib/measure.ts）で、隠された割合が目安以下で、画面に占める割合が一番大きい角度を選ぶ。
// 選んだ角度は、新しいページで置き直してから写す（目が慣れるまで 1.5 秒進める）。写した後で、もう一度測って、見えている所の明るさ（写真の画素の平均）を出す。
// 写真は <見る物>/<場所>-<見え方>[-old].png と、並べた <見る物>/sheet.png。数は <見る物>/summary.json（試した角度と捨てたわけも）。
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PNG } from 'pngjs';
import { withBrowser, newPage, openTest, advance, frames, pickView, setView, arg, OUT, ROOT } from '../tests/lib.mjs';
import { writeSheet } from './sheet.mjs';

const W = 960,
  H = 540;
// 見る物：名前と、出やすい階（シード202で、まとまりが大きい所を2つずつ）
const KINDS = {
  water: { name: '水', places: ['depth=3', 'branch=sunken:1'] },
  deep: { name: '深い水', places: ['depth=5', 'branch=snake:2'] },
  river: { name: '川', places: ['depth=3', 'depth=5'] },
  lava: { name: '溶岩', places: ['depth=9', 'realm=volcano&depth=6'] },
  bog: { name: '沼', places: ['depth=8', 'branch=snake:1'] },
  ice: { name: '氷', places: ['realm=ice&depth=4'] },
  tall: { name: '茂み', places: ['depth=4', 'branch=lair:2'] },
  // 灯りは小さいので、画面に占める割合の目安を小さくする
  light: { name: '灯り', places: ['depth=1', 'depth=3'], minCover: 0.003 },
};
const VIEWS = ['eye', 'across', 'high'];
const argv = process.argv.slice(2);
const usage = (why) => {
  console.log(
    `${why}\n使い方：pnpm scene <見る物,…> [--scene depth=3,…] [--seed 202] [--views eye,across,high] [--max-hidden 0.2] [--min-cover 0.02] [--hud] [--hands] [--mobs] [--rev <版>] [--out <ディレクトリ>]\n見る物：${Object.entries(
      KINDS,
    )
      .map(([k, v]) => `${v.name}（${k}）`)
      .join('・')}`,
  );
  process.exit(1);
};
const VALUED = new Set(['--scene', '--seed', '--views', '--max-hidden', '--min-cover', '--rev', '--out']);
const opt = (k) => {
  const v = arg(k, null);
  if (argv.includes(k) && (!v || v.startsWith('--'))) usage(`${k} の後に値を書いてください`);
  return v;
};
const want = argv.find((a, i) => !a.startsWith('--') && !VALUED.has(argv[i - 1] ?? ''));
if (!want) usage('見る物を書いてください');
const kinds = want.split(',').map((w) => {
  const k = Object.keys(KINDS).find((k) => k === w || KINDS[k].name === w);
  if (!k) usage(`知らない見る物：${w}`);
  return k;
});
const seed = Number(opt('--seed') ?? 202);
const sceneOpt = opt('--scene')?.split(',').filter(Boolean);
const views = (opt('--views') ?? VIEWS.join(',')).split(',');
if (!views.every((v) => VIEWS.includes(v))) usage(`--views は ${VIEWS.join('・')} から`);
const maxHidden = Number(opt('--max-hidden') ?? 0.2),
  minCoverOpt = opt('--min-cover'),
  limitsOf = (kind) => ({ maxHidden, minCover: Number(minCoverOpt ?? KINDS[kind].minCover ?? 0.02) });
const hud = argv.includes('--hud'),
  hands = argv.includes('--hands'),
  mobs = argv.includes('--mobs'),
  rev = opt('--rev');
const outRoot = resolve(opt('--out') ?? join(OUT, 'scene'));
const errs = [];

/** 階を開いて、写す支度をする（生き物を消す・手元を止める・表示を隠す） */
async function openPlace(browser, base, place, hideHud) {
  const pageErrs = [];
  const pg = await newPage(browser, pageErrs, { width: W, height: H, still: true });
  await openTest(pg, base, `seed=${seed}&${place}&god=1`);
  if (hideHud) await pg.addStyleTag({ content: 'body > :not(#gl) { visibility: hidden !important; }' });
  if (!hands) await pg.evaluate(() => __test.skipPhase(['hands', 'castfx']));
  await advance(pg, 2);
  if (!mobs) await pg.evaluate(() => __test.clearAll());
  return { pg, pageErrs };
}

/** 今の版で、階ごとに、見る物のまとまりと、見え方ごとの角度を選ぶ */
async function choose(kind) {
  const got = [];
  await withBrowser(async ({ browser, base }) => {
    for (const place of sceneOpt ?? KINDS[kind].places) {
      const { pg, pageErrs } = await openPlace(browser, base, place, true);
      const f = await pg.evaluate((k) => __test.find(k, 1), kind);
      if (typeof f === 'string') throw new Error(f);
      const patch = f.patches[0];
      const row = { place, parts: f.parts, patch: patch ? { size: patch.size, center: patch.center } : null, views: {} };
      if (patch)
        for (const view of views) {
          const r = await pickView(pg, patch, f.parts, view, { ...limitsOf(kind), lookY: f.lookY });
          row.views[view] = { ...r, cells: undefined };
          if (r.ok) row.views[view].cells = patch.cells;
        }
      else errs.push(`${place}：${KINDS[kind].name}が無い`);
      for (const e of pageErrs) errs.push(`${place}：${e}`);
      got.push(row);
      await pg.close();
    }
  });
  return got;
}

/** 写真の、測る描画で見えていた所（mask）の明るさの平均（0〜1） */
function brightness(file, m) {
  const img = PNG.sync.read(readFileSync(file));
  let sum = 0,
    n = 0;
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      const mx = Math.min(m.w - 1, Math.floor((x / img.width) * m.w)),
        my = Math.min(m.h - 1, Math.floor((y / img.height) * m.h));
      if (m.mask[my * m.w + mx] !== '1') continue;
      const i = (y * img.width + x) * 4;
      sum += (0.3 * img.data[i] + 0.59 * img.data[i + 1] + 0.11 * img.data[i + 2]) / 255;
      n++;
    }
  return n ? +(sum / n).toFixed(3) : null;
}

/** 作業場所 root で組み立てたゲームで、選んだ角度ごとに写す（suffix は写真の名前の後ろ。前の版は '-old'。測る描画が無い前の版では withMeasure を false に） */
async function shoot(root, kind, rows, suffix, withMeasure) {
  const dir = join(outRoot, kind);
  await withBrowser(
    async ({ browser, base }) => {
      for (const row of rows) {
        const ok = views.filter((v) => row.views[v]?.ok);
        if (!ok.length) continue;
        const { pg, pageErrs } = await openPlace(browser, base, row.place, !hud);
        const tag = row.place.replace(/[^\w:=-]+/g, '_').replace(/[:=]/g, '');
        // 先に全部写してから測る（測る描画は three.js の部品を作り、その時に乱数を引くので、前の版と同じ順番で写すため）
        for (const v of ok) {
          const why = await setView(pg, row.views[v].setup);
          if (why) throw new Error(`${row.place} ${v}：${why}`);
          await advance(pg, 1.5);
          await frames(pg, 1);
          const file = join(dir, `${tag}-${v}${suffix}.png`);
          await pg.screenshot({ path: file, timeout: 90000 });
          row.views[v][`file${suffix}`] = file;
        }
        if (withMeasure)
          for (const v of ok) {
            await setView(pg, row.views[v].setup);
            await frames(pg, 1);
            const m = await pg.evaluate(([cells, parts]) => __test.measure({ cells, parts }), [row.views[v].cells, row.parts]);
            if (typeof m === 'string') throw new Error(`${row.place} ${v}：__test.measure：${m}`);
            Object.assign(row.views[v], {
              final: { cover: m.cover, hidden: m.hidden, bright: brightness(row.views[v][`file${suffix}`], m), unknown: m.unknown },
            });
          }
        for (const e of pageErrs) errs.push(`${row.place}${suffix}：${e}`);
        await pg.close();
      }
    },
    { root },
  );
}

/** 前の版（--rev）の作業場所を作って fn を呼び、片付ける（tools/zap.mjs と同じ） */
async function withOld(fn) {
  const tmp = mkdtempSync(join(tmpdir(), 'al-scene-'));
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
  try {
    git('worktree', 'add', '--detach', tmp, 'HEAD');
    rmSync(join(tmp, 'src'), { recursive: true, force: true });
    execFileSync('git', ['checkout', rev, '--', 'src', 'vite.config.mjs', 'tools'], { cwd: tmp, stdio: 'ignore' });
    symlinkSync(join(ROOT, 'node_modules'), join(tmp, 'node_modules'));
    await fn(tmp);
  } finally {
    // 消す前にリンクを外す（リンクを残したまま worktree remove --force で消すと、リンクの先の node_modules まで消えることがある）
    rmSync(join(tmp, 'node_modules'), { force: true });
    try {
      git('worktree', 'remove', '--force', tmp);
    } catch {
      rmSync(tmp, { recursive: true, force: true });
      git('worktree', 'prune');
    }
  }
}

const pct = (v) => (v === null || v === undefined ? '  ―' : `${Math.round(v * 100)}%`.padStart(4));
const all = {};
for (const kind of kinds) {
  const dir = join(outRoot, kind);
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (f.endsWith('.png') || f.endsWith('.json')) rmSync(join(dir, f));
  all[kind] = await choose(kind);
}
for (const kind of kinds) await shoot(ROOT, kind, all[kind], '', true);
if (rev)
  await withOld(async (tmp) => {
    for (const kind of kinds) await shoot(tmp, kind, all[kind], '-old', false);
  });

for (const kind of kinds) {
  const dir = join(outRoot, kind),
    rows = all[kind],
    full = { x: 0, y: 0, w: W, h: H },
    sheet = [];
  console.log(`\n■ ${KINDS[kind].name}（${dir}）`);
  console.log('  場所                   見え方   占める 隠された 明るさ  結果');
  for (const row of rows) {
    if (rev) sheet.push(views.map((v) => ({ file: row.views[v]?.['file-old'] ?? null, rect: full })));
    sheet.push(views.map((v) => ({ file: row.views[v]?.file ?? null, rect: full })));
    for (const v of views) {
      const r = row.views[v];
      if (!r) continue;
      const fin = r.final,
        thrown = r.tried.filter((t) => t.why);
      const note = r.ok
        ? `写した（試した ${r.tried.length}・捨てた ${thrown.length}）`
        : `写せない（${[...new Set(thrown.map((t) => t.why))].join('・') || '立つ所が無い'}）`;
      console.log(
        `  ${row.place.padEnd(22)} ${v.padEnd(7)} ${pct(fin?.cover)}   ${pct(fin?.hidden)}   ${fin?.bright?.toFixed(2) ?? '  ―'}   ${note}`,
      );
      if (fin?.unknown?.length) errs.push(`${row.place} ${v}：測る描画に応えない部品 ${fin.unknown.join('・')}`);
    }
  }
  if (sheet.some((r) => r.some((c) => c.file))) {
    writeSheet(sheet, join(dir, 'sheet.png'), W / 2, H / 2);
    console.log(`  並べた1枚：${join(dir, 'sheet.png')}（列は ${views.join('・')}${rev ? '。場所ごとに、上が前の版・下が今' : ''}）`);
  }
  writeFileSync(join(dir, 'summary.json'), JSON.stringify({ kind, seed, rev, limits: limitsOf(kind), rows }, null, 1));
}
if (errs.length) {
  console.log('\n気になること：');
  for (const e of errs) console.log('  ' + e);
}
