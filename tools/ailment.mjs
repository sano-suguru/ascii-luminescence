#!/usr/bin/env node
// 生き物の状態異常（燃える・毒・凍える・痺れる）の見え方を、性質ごとに時間を追って写し、並べて比べる（テスト版を組み立てて、テスト用モードで）。
// 状態異常の描き方（src/lib/projs.ts の updateStatuses の粒子、src/lib/bodies/draw.ts の体の色と頭の上の印 drawAilMarks）を直す時に使う。
//   pnpm ailment                    既定（シード202の深さ1。トロルに、火・毒・氷・雷の小剣（blade）を当てる）
//   pnpm ailment ゴブリン           生き物を図鑑の名前（表の鍵でもよい）で選ぶ
//   --elems fire,poison             写す性質（fire・poison・ice・thunder）
//   --scene 1:202                   写す階（深さ:シード。URL の指定そのもの seed=202&branch=snake でもよい）
//   --weapon blade                  右手の武器（RUNE_DEF の攻撃の鍵）
//   --at 0,0.5,1,…                  当たってから写す時刻（ゲームの秒）
//   --dist 4,9                      写す時にプレイヤーが立つ、生き物からの距離（その距離に近くて生き物が見える床。当てるのは waterScene が選んだ 3.5〜5.5 の所から）
//   燃えや毒で倒れたら、そこで写すのをやめる。
//   --away                          照準を生き物から外して写す（照準の先の生き物は明るく描くので、外した時の見え方も見る）
//   --hud                           画面に重ねた表示も写す（ふだんは隠す）
//   --rev <版>                      前の版（例 origin/main）とも同じ場面で写し、性質ごとに前（上）と今（下）を並べる（同じ所に置くため、src/lib/testapi.ts は今の物を使う）
//   --out <ディレクトリ>            置き場所（既定 tests/out/ailment/）
// 場面は tests/lib.mjs の waterScene（floor：水から離れた床に1体を置いて止める）。そこからプレイヤーを --dist の距離へ移す。
// 写真は <性質>-<距離>[-old]-<before|tNN.N>.png（画面全体）と、体のまわりを切り抜いて、行を性質と距離、列を時刻にして並べた ailment.png。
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
    `${why}\n使い方：pnpm ailment [名前] [--elems fire,poison,ice,thunder] [--dist 4,9] [--scene 1:202] [--weapon blade] [--at 0,1,2] [--away] [--hud] [--rev <版>] [--out <ディレクトリ>]`,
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
const AT = atOpt ?? [0.2, 1, 2, 2.8, 4, 5.2];
const dists = (opt('--dist') ?? '4,9').split(',').map(Number);
if (!dists.every((d) => d >= 2 && d <= 20)) usage('--dist は 2 から 20 の距離の並び');
const weapon = opt('--weapon') ?? 'blade';
const hud = argv.includes('--hud'),
  away = argv.includes('--away');
const rev = opt('--rev');
const VALUED = new Set(['--out', '--scene', '--weapon', '--at', '--rev', '--elems', '--dist']);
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
      for (const elem of elems)
        for (const dist of dists) {
          const name = `${elem}-${dist}`,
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
          // 生き物から dist に近い床で、生き物までの間（と、生き物のまわり 1 の幅）が全部床の所へ移る（柱や壁の角に隠れないように）
          const moved = await pg.evaluate(
            ([tx, tz, dist]) => {
              const { w, h } = __test.size(),
                at = (x, z) => __test.cell(Math.floor(z / 2) * w + Math.floor(x / 2)),
                cs = [];
              for (let i = 0; i < w * h; i++) {
                const c = __test.cell(i);
                if (c.floor && !c.water && !c.lava) cs.push({ ...c, d: Math.abs(Math.hypot(c.x - tx, c.z - tz) - dist) });
              }
              const clear = (c) => {
                const L = Math.hypot(tx - c.x, tz - c.z),
                  nx = (tz - c.z) / L,
                  nz = -(tx - c.x) / L;
                for (let q = 0; q <= L; q += 0.25)
                  for (const o of [-1, 0, 1]) {
                    const x = c.x + ((tx - c.x) * q) / L + nx * o,
                      z = c.z + ((tz - c.z) * q) / L + nz * o;
                    if (!at(x, z)?.floor) return false;
                  }
                return true;
              };
              const c = cs.filter((c) => c.d < 0.8 && clear(c)).sort((a, b) => a.d - b.d)[0];
              return c ? { x: c.x, z: c.z, d: +Math.hypot(c.x - tx, c.z - tz).toFixed(2) } : null;
            },
            [...s.target, dist],
          );
          if (moved === null) {
            fail(`生き物から ${dist} の所に、生き物までの間が全部床の所が無い`);
            await pg.close();
            continue;
          }
          s.dist = moved.d;
          await advance(pg, 0.5);
          const rows = [];
          const snap = async (tag) => {
            const file = join(outDir, `${name}${suffix}-${tag}.png`);
            await pg.screenshot({ path: file, timeout: 90000 });
            const st = await pg.evaluate((key) => {
              const s = __test.state(),
                n = s.monsters.findIndex((q) => q[0] === key),
                m = n >= 0 ? __test.mob(n) : null,
                v = (k) => +(m?.st?.[k] ?? 0).toFixed(2);
              return {
                time: +s.time.toFixed(3),
                hp: s.monsters[n]?.[3] ?? null,
                burn: v('burn'),
                poison: v('poison'),
                chill: v('chill'),
                shock: v('shock'),
                player: s.pos,
                mob: [+(m?.x ?? 0).toFixed(2), +(m?.z ?? 0).toFixed(2)],
                yaw: +s.yaw.toFixed(2),
              };
            }, key);
            rows.push({ tag, file, ...st });
          };
          // 離れた所から生き物（当たって押し返された後の今の位置の、高さ 1 の所）を見る。--away なら少し横を見る。生き物が倒れていれば false
          const lookFar = () =>
            pg.evaluate(
              ([p, away, key]) => {
                // 置いた生き物を種類で探す（番号で探すと、後から湧いた小さな生き物を見ることがある）
                const n = __test.state().monsters.findIndex((q) => q[0] === key);
                if (n < 0) return false;
                const m = __test.mob(n);
                // 向きは目の位置から決まり、目は次の1歩で移った所に着くので、移ったら1歩進めてから向く
                if (Math.hypot(__test.state().pos[0] - p.x, __test.state().pos[1] - p.z) > 0.01) {
                  dbg.step(p.x, p.z);
                  __test.advance(1 / 30);
                }
                dbg.look(m.x + (away ? 1.6 : 0), 1, m.z);
                return true;
              },
              [moved, away, key],
            );
          let t0, box;
          try {
            await lookFar();
            await frames(pg, 1);
            box = await pg.evaluate((k) => __test.monsterView(k)?.screen ?? null, key);
            await snap('before');
            // 当てるのは、waterScene が選んだ近い所から（遠いと武器が届かない）。当てたらすぐ離れた所へ戻る
            await pg.evaluate(([x, z]) => dbg.step(x, z), s.stand);
            await aimAt(pg, key);
            await strike(pg, 'R', key);
            await lookFar();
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
            // 振った後しばらくは、向きが当てた時の向きに戻されるので、写すたびに向き直す
            if (!(await lookFar())) {
              // 燃えや毒で倒れた：そこで写すのをやめる（並べた1枚では、その後の枡は黒のまま）
              s.fell = at;
              break;
            }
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
// 1枚に並べる：行は性質と距離（--rev なら前・今の2行ずつ）、列は当てる前と時刻。切り抜く範囲は、行ごとに当てる前の体の範囲を、
// 上に昇る火の粉と頭の上の印、足元に落ちる粒も入るよう、上下に広げた物（前と今は同じ枠）
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wideOf = (box) => {
  const r = cropRect([box], CLIP),
    pad = Math.round(r.side * 0.3);
  const side = Math.min(H, W, r.side + 2 * pad);
  return { x: clamp(r.x - pad, 0, W - side), y: clamp(r.y - pad, 0, H - side), side };
};
const sheet = [];
const result = { query, key, weapon, away, rev, shots: {} };
for (const [name, g] of Object.entries(now)) {
  const o = old?.[name],
    wide = wideOf(g.box);
  if (o) sheet.push(o.rows.map((r) => ({ file: r.file, rect: wide })));
  sheet.push(g.rows.map((r) => ({ file: r.file, rect: wide })));
  result.shots[name] = {
    setup: g.setup,
    rows: g.rows.map(({ file, ...r }) => r),
    ...(o ? { old: o.rows.map(({ file, ...r }) => r) } : {}),
  };
  // 当てた性質の状態に一度もならなかったか（効き目が弱い生き物など。当てた後に1枚も写せずに倒れた時は、分からないので言わない）
  const never =
    g.rows.length > 1 && !g.rows.some((r) => r[{ fire: 'burn', poison: 'poison', ice: 'chill', thunder: 'shock' }[name.split('-')[0]]] > 0);
  console.log(
    `${name}（離れた距離 ${g.setup.dist}${g.setup.fell !== undefined ? `。${g.setup.fell} 秒までに倒れた` : ''}${never ? '。この状態にならなかった' : ''}）${o ? '（上が前の版・下が今）' : ''}`,
  );
  for (const r of g.rows)
    console.log(`  ${r.tag.padEnd(7)} 体力 ${r.hp}  燃える ${r.burn}  毒 ${r.poison}  冷え ${r.chill}  痺れ ${r.shock}`);
}
writeSheet(sheet, join(outDir, 'ailment.png'), 240);
console.log(
  `並べた1枚：${join(outDir, 'ailment.png')}（行：${Object.keys(now).join('・')}（性質-距離）、列：当てる前・${AT.join('・')} 秒）`,
);
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(result, null, 2) + '\n');
if (errs.length) {
  console.log('うまくいかなかった物：', errs);
  process.exitCode = 1;
}
