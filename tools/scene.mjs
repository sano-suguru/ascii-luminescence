#!/usr/bin/env node
// 迷宮の見た目を確かめるために、見る物（水・溶岩・灯りなど）を、本物の階で、物にふさがれずによく見える角度から写す（テスト版を組み立てて、テスト用モードで）。
// 見た目を直す時に、前の版と同じ場所・同じ角度で並べて比べる。CI には入れない。
//   pnpm scene 水                  見る物を名前で（水・深い水・川・溶岩・沼・氷・茂み・灯り。water・deep・river・lava・bog・ice・tall・light でもよい。, で幾つでも）
//   pnpm scene entry --scene all   全ての場所の入口を、通常の視点・手元・表示・敵のまま写す（無敵にしない）
//   pnpm scene entry --scene depth=3,inter=town --walk 1 --low   1秒前進して写す。--low は画素の比0.75・にじみなし
//   pnpm scene entry --scene depth=1 --seed 202 --site lamp --steps W:18,W:18,Right:30,R:24,-:6
//   --site landmark:2              その階の2番目の見せ場の手前。court・refuge・lamp・path・circle・gallery・shop・flag・crater・formation も可（既定1番目）。--at 35,41,35,1,37 は足元と見る点を直接指定
//   --steps W:18,Right:30,-:6      2秒後の写真に続き、1/30秒単位で前進・右旋回・休止。区間ごとに1枚、同じボタンは押したまま
//   --site foe:2 --warm 0.1 --equip blade,orb:fire    2体目の敵を見て0.1秒後から。左に刃、右に火の玉
//   --scene depth=3,branch=snake:2  写す階（URL の指定。, で区切る。既定は見る物ごとの表 PLACES）
//   pnpm scene find --scene depth=3 --site refuge:grove --seed 6 --span 20  6から25までを生成し、該当する寄り道の撮影コマンドを出す
//   --from-depth 7   支道・異界の入り口がある深さ。指定しないと entry は従来の比較用の深さ、find の支道はその探索で開く階
//   --seed 202                     シード（既定 202）
//   --views eye,across,high        見え方（eye：岸から目の高さで見る・across：岸から向こうを水平に近く見渡す・high：岸の上の高い所から見下ろす。tests/lib.mjs の pickView）
//   --max-hidden 0.2 --min-cover 0.02   角度を捨てる目安（隠された割合がこれより大きい・画面に占める割合がこれより小さい。灯りの既定は 0.003）
//   --hud                          画面に重ねた表示も写す（ふだんは隠す）
//   --hands                        手元の武器と詠唱の円も写す（ふだんは止める。__test.skipPhase(['hands','castfx'])）
//   --mobs                         生き物を残す（ふだんは全部消す。生き物も手前の物として数える）
//   --rev <版>                     前の版（git の版。例 origin/main）でも同じ場所・同じ角度で写し、場所ごとに前（上）と今（下）を並べる
//                                  （src/ と組み立てを前の版にした一時的な作業場所で。角度は今の版で選んだ物を使うので、前の版に測る描画が無くてもよい）
//   --resume                       entry の同じ操作を再検証し、撮影済みの PNG を使う
//   --out <ディレクトリ>           置き場所（既定 tests/out/scene/）
// しくみ：階ごとに、見る物が一番大きくまとまっている所（__test.find）を選び、見え方ごとに、まわりの岸から角度を試して、
// 測る描画（__test.measure）で、隠された割合が目安以下で、画面に占める割合が一番大きい角度を選ぶ。
// 選んだ角度は、新しいページで置き直してから写す（目が慣れるまで 1.5 秒進める）。写した後で、もう一度測って、見えている所の明るさ（写真の画素の平均）を出す。
// 写真は <見る物>/<場所>-<見え方>[-old].png と、並べた <見る物>/sheet.png。数は <見る物>/summary.json（試した角度と捨てたわけも）。
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PNG } from 'pngjs';
import { withBrowser, newPage, openTest, advance, frames, measureView, pickView, setView, arg, OUT, ROOT } from '../tests/lib.mjs';
import { testPlaces } from '../src/lib/test-places.ts';
import { FINAL_DEPTH } from '../src/lib/world.ts';
import { approach, poseOf, siteOf, stepsOf, walkFrame } from './scene-path.mjs';
import { replayPage } from './scene-replay.mjs';
import { testVersion } from './play/record.mjs';
import { photoRecord } from './scene-record.mjs';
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
    `${why}\n使い方：pnpm scene find --scene depth=3 --site refuge:grove [--seed 6] [--span 20]\n        pnpm scene entry [--scene all | depth=3,branch=crypt:1,realm=ice,inter=town] [--seed 202] [--from-depth 深さ] [--walk 秒] [--at x,z,x,y,z | --site lamp] [--warm 秒] [--equip blade,bolt] [--steps W:30,R:18,-:6] [--every 歩数] [--resume] [--low] [--rev <版>] [--out <ディレクトリ>]\n        pnpm scene <見る物,…> [--scene depth=3,…] [--seed 202] [--views eye,across,high] [--max-hidden 0.2] [--min-cover 0.02] [--hud] [--hands] [--mobs] [--rev <版>] [--out <ディレクトリ>]\n見る物：${Object.entries(
      KINDS,
    )
      .map(([k, v]) => `${v.name}（${k}）`)
      .join('・')}`,
  );
  process.exit(1);
};
const VALUED = new Set([
  '--scene',
  '--span',
  '--from-depth',
  '--seed',
  '--views',
  '--max-hidden',
  '--min-cover',
  '--rev',
  '--out',
  '--walk',
  '--at',
  '--steps',
  '--every',
  '--site',
  '--warm',
  '--equip',
]);
const opt = (k) => {
  const v = arg(k, null);
  if (argv.includes(k) && (!v || v.startsWith('--'))) usage(`${k} の後に値を書いてください`);
  return v;
};
const want = argv.find((a, i) => !a.startsWith('--') && !VALUED.has(argv[i - 1] ?? ''));
if (!want) usage('見る物を書いてください');
const entry = want === 'entry' || want === '入口';
const resume = argv.includes('--resume');
if (resume && !entry) usage('--resume は entry のみ');
const find = want === 'find';
const fromDepth = argv.includes('--from-depth') ? Number(opt('--from-depth')) : undefined;
if (fromDepth !== undefined && (!Number.isInteger(fromDepth) || fromDepth < 1 || fromDepth >= FINAL_DEPTH || (!entry && !find)))
  usage('--from-depth は支道・異界に入る深さ');
if (!find && argv.includes('--span')) usage('--span は find のみ');
const kinds =
  entry || find
    ? []
    : want.split(',').map((w) => {
        const k = Object.keys(KINDS).find((k) => k === w || KINDS[k].name === w);
        if (!k) usage(`知らない見る物：${w}`);
        return k;
      });
const seed = Number(opt('--seed') ?? 202);
const sceneOpt = opt('--scene')?.split(',').filter(Boolean);
const walk = Number(opt('--walk') ?? 0),
  low = argv.includes('--low');
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) usage('シードは0〜4294967295の整数');
if (!Number.isFinite(walk) || walk < 0 || walk > 60) usage('--walk は0〜60秒');
if (!entry && (argv.includes('--walk') || low || (!find && sceneOpt?.includes('all')))) usage('--walk・--low・--scene all は入口の撮影用');
const site = opt('--site'),
  at = poseOf(opt('--at')),
  warm = Number(opt('--warm') ?? 2),
  equip = opt('--equip'),
  steps = stepsOf(opt('--steps'), opt('--every'));
if (!Number.isFinite(warm) || warm < 0 || warm > 60) usage('--warm は0〜60秒');
if (equip && !/^[a-z]+(:[a-z]+)?,[a-z]+(:[a-z]+)?$/.test(equip)) usage('--equip は左手,右手 の形。例 blade,orb:fire');
if (
  site &&
  !/^(landmark|gallery|shop|flag|crater|formation|court|refuge|lamp|path|circle|foe)(:[1-9]\d*|:[a-zA-Z][a-zA-Z0-9]*)?$/.test(site)
)
  usage(
    '--site は landmark・gallery・shop・flag・crater・formation・court・refuge・lamp・path・circle・foe のいずれか（例 lamp:2・refuge:grove・foe:lord）',
  );
if (site && at) usage('--site と --at の両方は指定できません');
if (((site && !find) || at || steps.length || equip || argv.includes('--warm')) && (!entry || argv.includes('--walk')))
  usage('--site・--at・--steps・--equip・--warm は entry のみ。--walk の代わりに --steps W:30 の形で指定してください');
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
async function openPlace(browser, base, place, showHud) {
  const pageErrs = [];
  const pg = await newPage(browser, pageErrs, { width: W, height: H, still: true, hud: showHud });
  await openTest(pg, base, `seed=${seed}&${place}&god=1`);
  if (!hands) await pg.evaluate(() => __test.skipPhase(['hands', 'castfx']));
  await advance(pg, 2);
  if (!mobs) await pg.evaluate(() => __test.clearAll());
  return { pg, pageErrs };
}

/** 今の版で、階ごとに、見る物のまとまりと、見え方ごとの角度を選ぶ */
async function choose({ browser, base }, kind) {
  const got = [];
  for (const place of sceneOpt ?? KINDS[kind].places) {
    const { pg, pageErrs } = await openPlace(browser, base, place, false);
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

/** 選んだ角度ごとに写す。前の版（-old）には測る描画が無いことがある。 */
async function shoot({ browser, base }, kind, rows, suffix) {
  const dir = join(outRoot, kind);
  for (const row of rows) {
    const ok = views.filter((v) => row.views[v]?.ok);
    if (!ok.length) continue;
    const { pg, pageErrs } = await openPlace(browser, base, row.place, hud);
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
    if (!suffix)
      for (const v of ok) {
        await setView(pg, row.views[v].setup);
        const m = await measureView(pg, row.views[v].cells, row.parts);
        if (typeof m === 'string') throw new Error(`${row.place} ${v}：__test.measure：${m}`);
        Object.assign(row.views[v], {
          final: { cover: m.cover, hidden: m.hidden, bright: brightness(row.views[v][`file${suffix}`], m), unknown: m.unknown },
        });
      }
    for (const e of pageErrs) errs.push(`${row.place}${suffix}：${e}`);
    await pg.close();
  }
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

/** 入口は「よく見える角度」を探さない。対象の階に入ってから同じ秒数・入力で、見えない例もそのまま残す。 */
function placeName({ depth, branch, lvl, realm, inter }) {
  if (inter) return 'inter=' + inter;
  if (branch) return 'branch=' + branch + ':' + lvl;
  if (realm) return 'realm=' + realm;
  return 'depth=' + depth;
}
function selectedPlaces() {
  const places = testPlaces();
  const lookup = new Map(places.map((p) => [placeName(p), p]));
  const selection = sceneOpt ?? ['depth=1', 'depth=3', 'depth=6', 'depth=9', 'depth=12'];
  const names = selection.length === 1 && selection[0] === 'all' ? [...lookup.keys()] : selection;
  if (!names.length) usage('調べる場所を指定してください');
  return names.map((place) => {
    const p = lookup.get(place);
    if (!p) throw new Error('知らない場所：' + place + '（' + [...lookup.keys()].join(',') + '）');
    if (fromDepth !== undefined && !p.branch && !p.realm) throw Error('--from-depth は支道か異界を指定してください');
    return { place, p };
  });
}

async function search() {
  if (!site || !/^(court|refuge|path|circle|landmark|gallery|shop|flag|crater|formation)(:|$)/.test(site))
    usage('find --site は court・refuge・path・circle・landmark・gallery・shop・flag・crater・formation のいずれか');
  if (rev) usage('--rev は撮影のときに指定してください');
  const span = Number(opt('--span') ?? 10);
  if (!Number.isInteger(span) || span < 1 || span > 1000 || seed + span - 1 > 0xffffffff)
    usage('--span は1〜1000、最後のシードは4294967295まで');
  const { searchJourney } = await import('./scene-find.mjs');
  const targets = selectedPlaces();
  const results = [];
  let checked = 0;
  for (let n = seed; n < seed + span; n++) {
    const search = searchJourney(n);
    for (const { place, p } of targets)
      for (const row of search(p, site, fromDepth)) {
        checked++;
        if (!row.hit) continue;
        const depth = p.branch || p.realm ? ' --from-depth ' + row.depth : '';
        const time = site.split(':')[0] === 'crater' ? ` --warm ${(row.hit.at - 3).toFixed(2)} --steps -:30,-:48,-:27,-:60` : '';
        const command = `pnpm scene entry --scene ${place}${depth} --seed ${n} --site ${site}${time}`;
        console.log(command, ' #', row.hit.kind ?? site, '@', row.hit.cell);
        results.push({ ...row, place, command });
      }
  }
  console.log(`${checked}階を検査、${results.length}階に候補。視線と足場は entry で確認してください。`);
  mkdirSync(outRoot, { recursive: true });
  writeFileSync(join(outRoot, 'find.json'), JSON.stringify({ seed, span, site, checked, results }, null, 2));
}

const entryRows = [],
  entryDir = join(outRoot, 'entry');
async function entries({ browser, base }, suffix, buildRoot) {
  mkdirSync(entryDir, { recursive: true });
  const version = resume
    ? testVersion(
        ROOT,
        browser.version(),
        ['tools/scene.mjs', 'tools/scene-path.mjs', 'tools/scene-record.mjs', 'tools/play/record.mjs'],
        buildRoot,
      )
    : null;
  if (!suffix) {
    for (const { place, p } of selectedPlaces()) {
      const depth = fromDepth ?? (p.realm ? p.depth : undefined);
      entryRows.push({ place, ...(at ? { at } : {}), query: p.inter ? '' : depth ? place + '&depth=' + depth : place });
    }
    if (!entryRows.length) throw new Error('写す場所を指定してください');
  }
  for (const row of entryRows) {
    const { place, query } = row,
      pg = await newPage(browser, errs, { width: W, height: H, still: true });
    const start = performance.now();
    await openTest(pg, base, `seed=${seed}&${query}`);
    if (!query) await pg.evaluate((key) => dbg.inter(key), place.slice(6));
    if (low) await pg.evaluate(() => __test.quality({ pr: 0.75, bloom: false }));
    const ready = performance.now();
    if (equip) {
      await pg.evaluate((equipment) => {
        for (const [i, spec] of equipment.split(',').entries()) {
          const hand = i === 0 ? 'L' : 'R',
            [weapon, elem] = spec.split(':'),
            result = __test.equip(hand, weapon);
          if (weapon !== result) throw Error(result);
          if (elem) {
            const got = __test.elem(hand, elem);
            if (got !== elem) throw Error(got);
          }
        }
      }, equip);
    }
    if (!suffix && site) {
      const sites = await pg.evaluate(() => __test.sites());
      const [what] = site.split(':');
      const chosen = siteOf(sites, site);
      if (!chosen) throw Error(`${place} に ${site} がありません。${JSON.stringify(sites)}`);
      const { w, h, cells } = await pg.evaluate(() => {
        const { w, h } = __test.size(),
          doors = new Set(
            __test
              .doors()
              .filter((d) => !d.gone && d.o < 0.5)
              .map((d) => d.i),
          );
        return {
          w,
          h,
          cells: Array.from({ length: w * h }, (_, i) => {
            const { x, z, floor, chasm, lava, water, thin, tall, fire } = __test.cell(i);
            return { x, z, floor, chasm, lava, water, thin, tall, fire, door: doors.has(i) };
          }),
        };
      });
      row.site = chosen;
      row.at = approach(what, chosen, w, h, (i) => cells[i], new Set(sites.avoid));
      if (!row.at) throw Error(`${place} の ${site} を見渡せる足場がありません`);
    }
    if (row.at) {
      const ok = await pg.evaluate(([x, z]) => {
        const { w, h } = __test.size(),
          side = 2 * __test.cell(0).x,
          a = Math.floor(x / side),
          b = Math.floor(z / side);
        return a >= 0 && a < w && b >= 0 && b < h && __test.cell(b * w + a).floor;
      }, row.at);
      if (!ok) throw Error(`${place}${suffix} の ${row.at.slice(0, 2)} は立てる床ではありません。ほかの地点で比較してください`);
      await pg.evaluate(([x, z]) => dbg.step(x, z), row.at);
      await advance(pg, 1 / 30);
      await pg.evaluate(([, , x, y, z]) => dbg.look(x, y, z), row.at);
    }
    await advance(pg, warm);
    if (walk) {
      await pg.keyboard.down('KeyW');
      await advance(pg, walk);
      await pg.keyboard.up('KeyW');
    }
    const photo = (index) => {
      const tag = index ? '-' + String(index).padStart(3, '0') : '';
      const file = join(entryDir, place.replace(/[:=]/g, '-') + tag + suffix + '.png');
      const record = resume
        ? photoRecord(file, { version, place, query, seed, warm, low, walk, equip, at: row.at, site, steps: steps.slice(0, index) })
        : null;
      return { tag, file, record };
    };
    const snap = async ({ tag, file, record }, from) => {
      const { location, ...state } = await pg.evaluate(() => {
        const { pos, yaw, time, hp, started, cast, projs, paused, dead } = __test.state();
        const { depth, branch, realm, inter, god, seed } = dbg.info();
        const { pitch, placed, pos: eye, yaw: heading } = __test.cam();
        if (placed) throw new Error('入口をプレイヤーの目で見ていません');
        return {
          pos,
          yaw,
          pitch,
          eye,
          heading,
          cast,
          projs,
          paused,
          dead,
          time,
          hp,
          started,
          god,
          seed,
          quality: __test.quality(),
          location: { depth, branch: branch?.key, lvl: branch?.lvl, realm: realm?.key, inter },
        };
      });
      state.place = placeName(location);
      state.depth = location.depth;
      if (!tag && fromDepth !== undefined && location.depth !== fromDepth)
        throw Error(`${place}${suffix} は深さ${location.depth}。この版は指定の深さ${fromDepth}で比較できません`);
      if (!state.started || state.god || state.seed !== seed || (!tag && state.place !== place))
        throw new Error(`${place} に入れません（${JSON.stringify(state)}）`);
      const witness = record && { state, monsters: await pg.evaluate(() => __test.state().monsters) };
      if (record?.reuse) record.verify(witness);
      else {
        const png = await pg.screenshot({ path: file, timeout: 90000 });
        if (record && !errs.length) record.save(witness, png);
      }
      console.log(place + tag + suffix, state.pos, file, record?.reuse ? '再利用' : '');
      return {
        ...state,
        file,
        ...(record?.reuse && { reused: true }),
        ...(tag ? {} : { bootMs: Math.round(ready - start) }),
        shotMs: Math.round(performance.now() - from),
      };
    };
    const first = photo(0);
    if (first.record?.reuse) await pg.evaluate(() => __test.advance(__test.step));
    else await frames(pg, 1);
    await pg.evaluate('document.fonts.ready');
    row['shot' + suffix] = await snap(first, ready);
    if (steps.length) {
      const path = (row['path' + suffix] = []);
      let held = [];
      for (const [i, step] of steps.entries()) {
        const from = performance.now(),
          next = photo(i + 1);
        await walkFrame(pg, held, step, !next.record?.reuse);
        held = step.input;
        path.push(await snap(next, from));
      }
    }
    await pg.close();
  }
}

const pct = (v) => (v === null || v === undefined ? '  ―' : `${Math.round(v * 100)}%`.padStart(4));
const all = {};
for (const kind of kinds) {
  const dir = join(outRoot, kind);
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (f.endsWith('.png') || f.endsWith('.json')) rmSync(join(dir, f));
}
// 組み立てとブラウザの起動は版ごとに1回。ページとその中の乱数・時計は引き続き撮影ごとに分ける。
async function run(ctx, suffix, root = ROOT) {
  if (entry) return entries(ctx, suffix, root);
  for (const kind of kinds) {
    if (!suffix) all[kind] = await choose(ctx, kind);
    await shoot(ctx, kind, all[kind], suffix);
  }
}
if (find) await search();
else await withBrowser((ctx) => run(ctx, ''));
if (rev) await withOld((root) => withBrowser((ctx) => run(ctx, '-old', root), { root }));

if (entry) {
  const rect = { x: 0, y: 0, w: W, h: H };
  const rows = entryRows.flatMap((row) => {
    const old = [row['shot-old'], ...(row['path-old'] ?? [])];
    return [row.shot, ...(row.path ?? [])].map((s, i) => {
      const before = old[i];
      if (before) {
        const same =
          before.place === s.place &&
          before.depth === s.depth &&
          before.heading === s.heading &&
          before.pitch === s.pitch &&
          before.eye.every((x, j) => x === s.eye[j]);
        if (!same) console.log('視点の違いあり：', s.file);
        s.sameView = same;
      }
      return (before ? [before, s] : [s]).map((item) => ({ file: item.file, rect }));
    });
  });
  // 全階を連写しても、巨大な1枚をメモリに展開しない。
  for (let i = 0; i < rows.length; i += 32) {
    const name = i ? 'sheet-' + (i / 32 + 1) + '.png' : 'sheet.png';
    writeSheet(rows.slice(i, i + 32), join(entryDir, name), W / 2, H / 2);
  }
  if (steps.length) {
    const replay = join(entryDir, 'replay.html');
    writeFileSync(replay, replayPage(entryRows, steps, seed));
    console.log('連写を開く', replay);
  }
  writeFileSync(
    join(entryDir, 'summary.json'),
    JSON.stringify(
      { seed, walk, low, rev, warm, equip, ...(site ? { site } : {}), ...(steps.length ? { steps } : {}), rows: entryRows },
      null,
      1,
    ),
  );
}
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
  if (entry) process.exitCode = 1;
  console.log('\n気になること：');
  for (const e of errs) console.log('  ' + e);
}
