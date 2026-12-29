#!/usr/bin/env node
// 自動で遊ぶ役：迷宮に入ってから、倒れるか勝つまで、人ができる操作だけで遊ばせ、周ごとの記録とまとめの表を出す。
// 難しさ・武器の釣り合い・退屈な時間を、変える前と後で同じ条件で比べるための物（CI では走らせない）。
// 人ではないので、出る数字は調整の向きを決める目安。頭（何を見て、どう決めるか）と2つの腕前は tools/play/brain.mjs、目は src/lib/eyes.ts。
//   node tools/play.mjs                              2つの腕前で20周ずつ
//   node tools/play.mjs --runs 40 --seed 1000        シード 1000 から40周ずつ
//   node tools/play.mjs --skill expert --weapon bolt 慣れた人だけ、武器を固定（鍵は src/lib/runes.ts。all なら全部の武器で --runs 周ずつ）
//   node tools/play.mjs --lord all --weapon all --runs 2 --skill expert
//              主との戦いだけを、そこまで進んだ体（下の LORDS のレベルと体力。性質は火と氷）で始める。勝つか倒れるまで。lair・crypt・nest・sunken・snake・final も書ける
//   --lang en  英語で遊ぶ（既定は ja。英語の無い文が出たら、エラーに数える）
//   --backtrack  支道の主を倒した後や異界を抜ける時、来た階段で本道へ引き返し、その先の特別階も訪ねる
//   --fresh   解放前の状態から始める。 --viewport 1280x800 で撮影しない時も画面の寸法を合わせる
//   --resume   同じ組み立て・条件で勝敗まで記録済みの周を再利用（--twice は常に遊び直す）
//   --jobs 4   同時に走らせる数        --max 150   1周の上限（遊ぶ人の時間の分）        --out 名前   記録の置き場 tests/out/play/<名前>.json
//   --trace    1秒ごとの道筋と、一番長く何もなかった区間を残す。--shots 30,60-90:5 で指定した歩だけ描いて撮る
// 慣れた人は全部の解放を済ませた保存、初めての人は保存の無い状態で始める。同じシード・腕前・武器なら、同じ周になる（--twice で確かめる）。
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { playRecord, playVersion } from './play/record.mjs';
import { ROOT, OUT, arg, newPage, openTest, withBrowser } from '../tests/lib.mjs';
import { installBrain } from './play/brain.mjs';
import { installSoundExpiry } from './play/sound-expiry.mjs';
import { installPace, playScreen } from './play/pace.mjs';
import { installTrace, shotFrames } from './play/trace.mjs';

const WEAPONS = ['blade', 'dash', 'bolt', 'orb', 'beam', 'rapid', 'star', 'rain', 'gsword', 'mstaff'];
/** 主との戦いだけを試す時の、始める所と、そこまで進んだ人のおよそのレベルと最大体力（通しの40周の記録から） */
const LORDS = {
  crypt: { q: 'branch=crypt:2', lvl: 4, max: 40 },
  lair: { q: 'branch=lair:2', lvl: 7, max: 44 },
  nest: { q: 'branch=nest:2', lvl: 8, max: 46 },
  sunken: { q: 'branch=sunken:2', lvl: 10, max: 48 },
  snake: { q: 'branch=snake:2', lvl: 11, max: 52 },
  final: { q: 'depth=13&give=legends', lvl: 14, max: 56 },
};
const lordArg = arg('--lord', ''),
  lords = lordArg === 'all' ? Object.keys(LORDS) : lordArg ? lordArg.split(',') : [null];
if (lords.some((l) => l && !LORDS[l])) {
  console.error('--lord は ' + Object.keys(LORDS).join('・') + '・all');
  process.exit(2);
}
const runs = Number(arg('--runs', '20')),
  seed0 = Number(arg('--seed', '1')),
  skillArg = arg('--skill', 'both'),
  weaponArg = arg('--weapon', ''),
  jobs = Number(arg('--jobs', '4')),
  maxMin = Number(arg('--max', '150')),
  name = arg('--out', 'play'),
  locale = arg('--lang', 'ja') === 'en' ? 'en-US' : 'ja-JP',
  backtrack = process.argv.includes('--backtrack'),
  fresh = process.argv.includes('--fresh'),
  twice = process.argv.includes('--twice'),
  resume = process.argv.includes('--resume'),
  shots = shotFrames(arg('--shots', '')),
  trace = process.argv.includes('--trace') || shots.length > 0,
  viewport = playScreen(arg('--viewport', ''), shots.length > 0),
  // 描くだけの段は飛ばして速くする（照準の段 cross は、照準の先を 0.1 秒ごとに探して覚えるので飛ばさない。飛ばしても遊びの中身が変わらない事は、--draw を付けた結果と比べて確かめる）
  draw = process.argv.includes('--draw');
const SKIP = 'traps|swing|hands|omens|gallery|frozen|castfx|mob draw|debris|foeshots draw|particles|map|sound|seen|arrows|shades'.split(
  '|',
);
if (!shots.length) SKIP.push('fixture art', 'static art');
const skills = skillArg === 'both' ? ['expert', 'novice'] : [skillArg],
  weapons = weaponArg === 'all' ? WEAPONS : [weaponArg || null];
if (skills.some((s) => !['expert', 'novice'].includes(s)) || weapons.some((w) => w && !WEAPONS.includes(w))) {
  console.error('--skill は expert・novice・both、--weapon は ' + WEAPONS.join('・') + '・all');
  process.exit(2);
}
if (backtrack && lordArg) {
  console.error('--backtrack は通しプレイ用。--lord の試合とは分けて使う。');
  process.exit(2);
}
const SKILL_NAME = { expert: '慣れた人', novice: '初めての人' };

const runDir = (opt, repeat = false) =>
  join(
    OUT,
    'play',
    name,
    [opt.skill, opt.seed, opt.lord, opt.weapon, opt.backtrack ? 'backtrack' : null, repeat ? 'again' : null]
      .filter((v) => v != null)
      .join('-'),
  );

/** 1周 */
async function play(browser, base, opt, repeat = false) {
  const dir = runDir(opt, repeat);
  const errs = [],
    ctx = await browser.newContext({ locale, viewport }),
    pg = await newPage({ newPage: () => ctx.newPage() }, errs, { still: shots.length > 0 });
  // 速く測る周では音も省く。--draw の時だけ音を作り、仮想時計で鳴り終えた音を片付ける。
  if (!draw)
    await ctx.addInitScript(() => {
      window.AudioContext = undefined;
      window.webkitAudioContext = undefined;
    });
  try {
    const L = opt.lord ? LORDS[opt.lord] : null;
    await openTest(pg, base, `seed=${opt.seed}${L ? `&${L.q}&to=lord` : ''}`);
    if (draw) await pg.evaluate(installSoundExpiry);
    await pg.evaluate(
      ({ opt, skip, L }) => {
        window.__test.unlockAll(!opt.fresh && opt.skill === 'expert');
        if (!L) {
          document.querySelector('#seedIn').value = String(opt.seed);
          document.querySelector('#enter').click();
        }
        if (opt.weapon) for (const h of ['L', 'R']) window.__test.equip(h, opt.weapon);
        if (L) {
          window.__test.elem('L', 'fire');
          window.__test.elem('R', 'ice');
          window.__test.grow(L.lvl, L.max);
        }
        const stopped = window.__test.skipPhase(skip);
        const missing = skip.filter((s) => !stopped.includes(s));
        if (missing.length) throw new Error('省けなかった描画の段：' + missing.join('・'));
      },
      { opt, skip: draw ? [] : SKIP, L },
    );
    await pg.evaluate(installBrain, opt);
    await pg.evaluate(installPace);
    if (trace) {
      mkdirSync(dir, { recursive: true });
      await pg.evaluate(installTrace, { shots, skip: draw ? [] : SKIP });
    }
    for (;;) {
      const { result: r, frame } = await pg.evaluate(
        (record) => (record ? window.__play.record(1500) : { result: window.__play.run(1500) }),
        trace,
      );
      if (frame) await pg.screenshot({ path: join(dir, String(frame).padStart(7, '0') + '.png'), timeout: 120000 });
      if (trace && (r || errs.length)) {
        const data = await pg.evaluate(() => window.__play.trace);
        writeFileSync(join(dir, 'trace.json'), JSON.stringify({ opt, locale, viewport, ...data }));
        if (data.longest) console.log(dir, '最長の静けさ', data.longest.first + '〜' + data.longest.last + '歩');
        if (data.photos.length !== shots.length) console.warn(dir, '終わった後の歩は撮れません', shots.slice(data.photos.length));
      }
      if (r) errs.push(...(await pg.evaluate(() => window.__test.missing())).map((t) => '英語が無い文：' + t));
      if (errs.length)
        return { ...(r ?? (await pg.evaluate(() => window.__play.rec))), result: 'エラー', cause: errs[0], errors: errs.length };
      if (r) return { ...r, errors: 0 };
    }
  } catch (e) {
    return {
      ...opt,
      result: 'エラー',
      cause: String(e).slice(0, 400),
      errors: errs.length + 1,
      places: [],
      lords: [],
      stuck: [],
      casts: {},
      hurt: {},
      picks: [],
      quiet: { sec: 0 },
    };
  } finally {
    await ctx.close();
  }
}

// ---- まとめ
const median = (a) => {
  const s = a.toSorted((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};
const pct = (n, d) => (d ? Math.round((n / d) * 100) + '%' : '-');
const count = (a) => {
  const m = {};
  for (const x of a) m[x] = (m[x] ?? 0) + 1;
  return Object.entries(m).sort((x, y) => y[1] - x[1]);
};
/** 王と王の影の名は周ごとに変わるので、名前を除く（そのまま数えると、同じ死因が名前の数だけに分かれて、少なく見える） */
const kind = (s) =>
  String(s)
    .replace(/^\S+王の影/, '王の影')
    .replace(/^不死の王 (?:(?!の).)+/, '不死の王');
/** 着いた一番深い所 */
const deepest = (r) => Math.max(1, ...r.places.map((p) => p.depth));
function summary(list) {
  const ends = list.filter((r) => r.result === '勝ち' || r.result === '倒れた'),
    win = list.filter((r) => r.result === '勝ち'),
    dead = list.filter((r) => r.result === '倒れた');
  const hurt = {};
  for (const r of list) for (const [k, v] of Object.entries(r.hurt)) hurt[kind(k)] = (hurt[kind(k)] ?? 0) + v;
  const total = Object.values(hurt).reduce((a, b) => a + b, 0),
    lords = {};
  for (const r of list)
    for (const l of r.lords) {
      const o = (lords[kind(l.name)] ??= { n: 0, win: 0, sec: [] });
      o.n++;
      if (l.win) {
        o.win++;
        o.sec.push(l.sec);
      }
    }
  return [
    `周 ${list.length}｜最後まで進んだ ${ends.length}｜途中で止まった ${list.length - ends.length}｜エラー ${list.reduce((n, r) => n + r.errors, 0)}`,
    `勝ち ${win.length}（${pct(win.length, list.length)}）｜勝った周の時間の真ん中 ${win.length ? (median(win.map((r) => r.realSec)) / 60).toFixed(1) + '分' : '-'}｜全部の周の時間の真ん中 ${(median(list.map((r) => r.realSec)) / 60).toFixed(1)}分`,
    `着いた深さの真ん中 ${median(list.map(deepest))}｜倒れた深さ ${count(dead.map((r) => r.depth))
      .sort((a, b) => a[0] - b[0])
      .map(([k, v]) => `${k}:${v}`)
      .join(' ')}｜深度3〜8で倒れた ${pct(dead.filter((r) => r.depth >= 3 && r.depth <= 8).length, list.length)}`,
    `死因 ${count(dead.map((r) => kind(r.cause)))
      .map(([k, v]) => `${k} ${v}（${pct(v, dead.length)}）`)
      .join('、')}`,
    `受けた傷 ${Object.entries(hurt)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([k, v]) => `${k} ${pct(v, total)}`)
      .join('、')}`,
    `何も起きない時間が最長でも90秒の周 ${pct(list.filter((r) => r.quiet.sec <= 90).length, list.length)}｜最長の真ん中 ${median(list.map((r) => r.quiet.sec))}秒｜長かった所 ${count(
      list.filter((r) => r.quiet.sec > 90).map((r) => r.quiet.place),
    )
      .slice(0, 5)
      .map(([k, v]) => `${k}×${v}`)
      .join('、')}`,
    `何も起きずに歩いた最長時間（中央値）${median(list.map((r) => Math.max(0, ...r.places.map((p) => p.pace?.quietWalk ?? 0)))).toFixed(1)}秒｜装備を選んだ時間（中央値）${median(list.map((r) => r.places.reduce((n, p) => n + (p.pace?.pack ?? 0), 0))).toFixed(1)}秒`,
    `動けなくなった所 ${list.reduce((n, r) => n + r.stuck.length, 0)}｜主 ${
      Object.entries(lords)
        .map(([k, o]) => `${k} ${o.win}/${o.n}${o.sec.length ? `（${median(o.sec)}秒）` : ''}`)
        .join('、') || '-'
    }`,
  ]
    .map((s) => '  ' + s)
    .join('\n');
}

const todo = [];
for (const skill of skills)
  for (const lord of lords)
    for (const weapon of weapons)
      for (let k = 0; k < runs; k++)
        todo.push({ seed: seed0 + k, skill, weapon, maxMin, fresh, ...(backtrack ? { backtrack } : {}), ...(lord ? { lord } : {}) });
const all = await withBrowser(async ({ browser, base }) => {
  const out = [],
    version = playVersion(ROOT, browser.version());
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(jobs, todo.length) }, async () => {
      while (next < todo.length) {
        const n = next++,
          opt = todo[n],
          t0 = Date.now(),
          record = playRecord(runDir(opt), { version, opt, draw, trace, shots, locale, viewport }),
          saved = resume && !twice ? record.load() : null;
        if (!saved) record.start();
        const r = saved ?? (await play(browser, base, opt));
        if (twice) {
          const b = await play(browser, base, opt, true);
          const same = JSON.stringify(r) === JSON.stringify(b);
          console.log(same ? '  2回とも同じ' : '  ※ 2回の結果が違う');
          if (same) record.save(r);
          else process.exitCode = 1;
        } else if (!saved) record.save(r);
        out[n] = opt.lord ? { ...r, lord: opt.lord } : r;
        console.log(
          `${saved ? '記録から ' : ''}${SKILL_NAME[opt.skill]} ${opt.seed}${opt.lord ? ' ' + opt.lord : ''}${opt.weapon ? ' ' + opt.weapon : ''}：${r.result} ${r.place ?? ''} ${r.cause ?? ''}｜Lv${r.lvl} ${Math.round((r.realSec ?? 0) / 60)}分 倒した${r.kills} 秘宝${r.legends ?? 0} 静か${r.quiet.sec}秒(${r.quiet.place ?? ''}) 動けない${r.stuck.length}｜${Math.round((Date.now() - t0) / 1000)}秒`,
        );
      }
    }),
  );
  return out;
});
mkdirSync(join(OUT, 'play'), { recursive: true });
writeFileSync(join(OUT, 'play', `${name}.json`), JSON.stringify(all, null, 1));
for (const skill of skills) {
  const mine = all.filter((r) => r.skill === skill);
  console.log(`\n■ ${SKILL_NAME[skill]}\n${summary(mine)}`);
  if (lords[0]) {
    console.log('  主と武器ごとの、勝った数／試した数（勝った時の秒数と受けた傷の真ん中）');
    for (const lord of lords)
      for (const w of weapons) {
        const l = mine.filter((r) => r.lord === lord && r.weapon === w),
          win = l.filter((r) => r.result === '勝ち'),
          left = l.filter((r) => r.result === '離脱').length,
          f = win.flatMap((r) => r.lords.filter((o) => o.win));
        console.log(
          `    ${lord} ${w ?? 'おまかせ'}：${win.length}/${l.length}（離脱 ${left}・${f.length ? median(f.map((o) => o.sec)) + '秒・傷 ' + Math.round(median(f.map((o) => o.hurt))) : '勝ちなし'}）`,
        );
      }
  } else if (weapons.length > 1) {
    const mid = median(mine.map(deepest));
    console.log(`  武器ごとの、着いた深さの真ん中（全体 ${mid}）`);
    for (const w of weapons) {
      const l = mine.filter((r) => r.weapon === w);
      console.log(`    ${w}：${median(l.map(deepest))}（勝ち ${l.filter((r) => r.result === '勝ち').length}/${l.length}）`);
    }
  }
}
if (all.some((r) => r.errors || (r.result !== '勝ち' && r.result !== '倒れた'))) process.exitCode = 1;
