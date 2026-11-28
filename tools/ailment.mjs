#!/usr/bin/env node
// 生き物の状態異常（燃える・毒・凍える・痺れる）の見え方を、性質ごとに時間を追って写し、並べて比べる（テスト版を組み立てて、テスト用モードで）。
// 状態異常の描き方（src/lib/projs.ts の updateStatuses の粒子、src/lib/bodies/draw.ts の体の色と足元の輪）を直す時に使う。
//   pnpm ailment                    既定（シード202の深さ1。トロルに、火・毒・氷・雷の小剣（blade）を当てる）
//   pnpm ailment ゴブリン           生き物を図鑑の名前（表の鍵でもよい）で選ぶ
//   --elems fire,poison             写す性質（fire・poison・ice・thunder）
//   --scene 1:202                   写す階（深さ:シード。URL の指定そのもの seed=202&branch=snake でもよい）
//   --weapon blade                  右手の武器（RUNE_DEF の攻撃の鍵）
//   --at 0,0.5,1,…                  当たってから写す時刻（ゲームの秒）
//   --away                          当てた後、照準を生き物から外して写す（照準の先の生き物は明るく描くので、外した時の見え方も見る）
//   --hud                           画面に重ねた表示も写す（ふだんは隠す）
//   --rev <版>                      前の版（例 origin/main）とも同じ場面で写し、性質ごとに前（上）と今（下）を並べる（同じ所に置くため、src/lib/testapi.ts は今の物を使う）
//   --out <ディレクトリ>            置き場所（既定 tests/out/ailment/）
// 場面は tests/lib.mjs の waterScene（floor：水から離れた床に1体を置いて止める）。プレイヤーは 3.5〜5.5 離れて立つ。
// 写真は <性質>[-old]-<before|tNN.N>.png（画面全体）と、体のまわりを切り抜いて、行を性質、列を時刻にして並べた ailment.png。
// 数は summary.json：写した時刻ごとの、体力と状態異常の残りの秒（st の burn・poison・chill・shock）。
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { withBrowser, newPage, openTest, advance, frames, aimAt, strike, waterScene, arg, OUT, ROOT } from '../tests/lib.mjs';
import { cropRect, writeSheet } from './sheet.mjs';
import { MTYPES } from '../src/lib/creatures.ts';

const W = 960,
  H = 540,
  CLIP = { x: 0, y: 0, width: W, height: H };
const argv = process.argv.slice(2);
const usage = (why) => {
  console.log(
    `${why}\n使い方：pnpm ailment [名前] [--elems fire,poison,ice,thunder] [--scene 1:202] [--weapon blade] [--at 0,1,2] [--away] [--hud] [--rev <版>] [--out <ディレクトリ>]`,
  );
  process.exit(1);
};
const opt = (k) => {
  const v = arg(k, null);
  if (argv.includes(k) && (!v || v.startsWith('--'))) usage(`${k} の後に値を書いてください`);
  return v;
};
const outDir = resolve(opt('--out') ?? join(OUT, 'ailment'));
const scene = opt('--scene') ?? '1:202',
  [depth, seed] = scene.split(':').map(Number);
const query = scene.includes('=') ? scene : `seed=${seed}&depth=${depth}`;
if (!scene.includes('=') && !(depth >= 1 && depth <= 13 && seed >= 0))
  usage('--scene は 深さ:シード（深さは 1 から 13）か、URL の指定（seed=202&branch=snake）');
const ELEMS = ['fire', 'poison', 'ice', 'thunder'];
const elems = (opt('--elems') ?? ELEMS.join(',')).split(',');
if (!elems.every((e) => ELEMS.includes(e))) usage(`--elems は ${ELEMS.join('・')} から`);
// 燃えるのは 3 秒、毒は 5 秒、冷えは 2.5 秒、痺れは 0.4 秒（小剣で1回当てた時）
const atOpt = opt('--at')?.split(',').map(Number);
if (atOpt && !atOpt.every((v, i) => v >= 0 && (i === 0 || v > atOpt[i - 1]))) usage('--at は 0 以上の、増えていく秒の並び');
const AT = atOpt ?? [0, 0.3, 1, 2, 2.8, 4, 5.2];
const weapon = opt('--weapon') ?? 'blade';
const hud = argv.includes('--hud'),
  away = argv.includes('--away');
const rev = opt('--rev');
const VALUED = new Set(['--out', '--scene', '--weapon', '--at', '--rev', '--elems']);
const want = argv.find((a, i) => !a.startsWith('--') && !VALUED.has(argv[i - 1] ?? '')) ?? 'トロル';
const hit = Object.entries(MTYPES).filter(([k, t]) => !t.dummy && (k === want || t.name === want));
if (hit.length !== 1) usage(`表に無い名前：${want}`);
const key = hit[0][0];
mkdirSync(outDir, { recursive: true });
for (const f of readdirSync(outDir)) if (f.endsWith('.png')) rmSync(join(outDir, f));

const errs = [];
/** 作業場所 root で組み立てたゲームで、性質ごとに写す（suffix は写真の名前の後ろ。前の版は '-old'） */
async function shootAll(root, suffix) {
  const got = {};
  await withBrowser(
    async ({ browser, base }) => {
      for (const elem of elems) {
        const name = elem,
          fail = (why) => errs.push(`${name}${suffix}：${why}`);
        const pageErrs = [];
        const pg = await newPage(browser, pageErrs, { width: W, height: H, still: true });
        await openTest(pg, base, `${query}&god=1`);
        if (!hud) await pg.addStyleTag({ content: 'body > :not(#gl) { visibility: hidden !important; }' });
        await advance(pg, 2);
        const s = await waterScene(pg, { key, count: 1, dry: false, weapon, elem, floor: true });
        if (s.err) {
          fail(s.err);
          await pg.close();
          continue;
        }
        await advance(pg, 0.5);
        const rows = [];
        const snap = async (tag) => {
          const file = join(outDir, `${name}${suffix}-${tag}.png`);
          await pg.screenshot({ path: file, timeout: 90000 });
          const st = await pg.evaluate(() => {
            const s = __test.state(),
              m = __test.mob(0),
              v = (k) => +(m?.st?.[k] ?? 0).toFixed(2);
            return {
              time: +s.time.toFixed(3),
              hp: s.monsters[0]?.[3] ?? null,
              burn: v('burn'),
              poison: v('poison'),
              chill: v('chill'),
              shock: v('shock'),
            };
          });
          rows.push({ tag, file, ...st });
        };
        let t0, box;
        try {
          await aimAt(pg, key);
          await frames(pg, 1);
          box = await pg.evaluate((k) => __test.monsterView(k)?.screen ?? null, key);
          await snap('before');
          await strike(pg, 'R', key);
          if (away) await pg.evaluate(([x, z]) => dbg.look(x + 1.6, 1, z), s.target);
          t0 = await pg.evaluate(() => __test.state().time);
        } catch (e) {
          fail(e.message);
          await pg.close();
          continue;
        }
        for (const at of AT) {
          // 写す時刻の1フレーム前まで描かずに進め、1フレーム描いて写す
          const now = await pg.evaluate(() => __test.state().time);
          const wait = t0 + at - now - 1 / 30;
          if (wait > 0.001) await advance(pg, wait);
          await frames(pg, 1);
          await snap(`t${at.toFixed(1).padStart(4, '0')}`);
        }
        if (pageErrs.length) fail(pageErrs.join(' / '));
        await pg.close();
        got[name] = { setup: s, rows, box };
      }
    },
    { root },
  );
  return got;
}

const now = await shootAll(ROOT, '');
let old = null;
if (rev) {
  const tmp = mkdtempSync(join(tmpdir(), 'al-ailment-'));
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
  try {
    git('worktree', 'add', '--detach', tmp, 'HEAD');
    rmSync(join(tmp, 'src'), { recursive: true, force: true });
    // 前の版の src/ と組み立て。場面を作る道具（tests/lib.mjs と src/lib/testapi.ts）は今の物を使う
    execFileSync('git', ['checkout', rev, '--', 'src', 'vite.config.mjs', 'tools'], { cwd: tmp, stdio: 'ignore' });
    copyFileSync(join(ROOT, 'src/lib/testapi.ts'), join(tmp, 'src/lib/testapi.ts'));
    symlinkSync(join(ROOT, 'node_modules'), join(tmp, 'node_modules'));
    old = await shootAll(tmp, '-old');
  } finally {
    rmSync(join(tmp, 'node_modules'), { force: true });
    try {
      git('worktree', 'remove', '--force', tmp);
    } catch {
      rmSync(tmp, { recursive: true, force: true });
      git('worktree', 'prune');
    }
  }
}
// 1枚に並べる：行は性質（--rev なら前・今の2行ずつ）、列は当てる前と時刻。切り抜く範囲は、どの性質も当てる前の体の範囲を合わせた物（同じ枠で比べる）
const rect = cropRect(
  Object.values(now).map((g) => g.box),
  CLIP,
);
// 体だけでなく、上に昇る火の粉と足元に落ちる粒も入るよう、上下に広げる
const pad = Math.round(rect.side * 0.25),
  wide = { x: Math.max(0, rect.x - pad), y: Math.max(0, rect.y - pad), side: Math.min(H, rect.side + 2 * pad) };
const sheet = [];
const result = { query, key, weapon, away, rev, shots: {} };
for (const [name, g] of Object.entries(now)) {
  const o = old?.[name];
  if (o) sheet.push(o.rows.map((r) => ({ file: r.file, rect: wide })));
  sheet.push(g.rows.map((r) => ({ file: r.file, rect: wide })));
  result.shots[name] = {
    setup: g.setup,
    rows: g.rows.map(({ file, ...r }) => r),
    ...(o ? { old: o.rows.map(({ file, ...r }) => r) } : {}),
  };
  console.log(`${name}${o ? '（上が前の版・下が今）' : ''}`);
  for (const r of g.rows)
    console.log(`  ${r.tag.padEnd(7)} 体力 ${r.hp}  燃える ${r.burn}  毒 ${r.poison}  冷え ${r.chill}  痺れ ${r.shock}`);
}
writeSheet(sheet, join(outDir, 'ailment.png'), 240);
console.log(`並べた1枚：${join(outDir, 'ailment.png')}（行：${Object.keys(now).join('・')}、列：当てる前・${AT.join('・')} 秒）`);
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(result, null, 2) + '\n');
if (errs.length) {
  console.log('うまくいかなかった物：', errs);
  process.exitCode = 1;
}
