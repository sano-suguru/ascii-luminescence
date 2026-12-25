#!/usr/bin/env node
// PV を撮る（テスト版を組み立てて、テスト用モードで1フレームずつ描いて写し、ffmpeg でつなぐ）。台本は tools/pv/scenes.mjs（決まりは tools/pv/script.mjs の頭）。
//   node tools/pv.mjs                 全部の場面を下書きで撮る（960×540・4フレームに1枚。場面ごとに30秒ほど）
//   node tools/pv.mjs 火 竜            名前で選ぶ
//   --full                            本番（1920×1080・毎フレーム。場面ごとに数分）
//   --jobs 3                          同時に撮る場面の数（既定 3）
//   --lang en                         英語で撮る（字幕とゲームの中の文。既定は ja）
//   --out <ディレクトリ>              置き場所（既定 tests/out/pv/。下書きは draft/、本番は full/、英語はその後ろに -en）
//   --stills                          動画ではなく、ストアの写真と題名の絵の下地を撮る（tools/pv/shots.mjs。各場面の最後の1枚。置き場所は stills/）
//   --join                            撮らずに、前に撮った物をつなぐだけ（つなぎ方や音の大きさを変えた時に）
//   --no-video                        つながない（ffmpeg が無い時も、つながずに写真だけ残す）
// 音：場面ごとの効果音を絵に合わせて取り、別に1本で鳴らした音楽（台本の MUSIC）と混ぜる（tools/pv/sound.mjs）。
// 撮った後に、台本の expect を確かめる（反応が起きたか・的が写っているか・火が燃え広がったか・生き物が逃げたか・手の名前が変わったか）。
// カメラは、決めた位置が岩の中・壁に近い・見る所まで岩を通る時、左右を入れ替える・近づけるを試して置ける所を探す（動かした時は知らせる）。
// 確かめが落ちた・カメラを置けない・ページのエラーがあれば、終わりのコードを 1 にする。写真・場面ごとの記録 summary.json・つないだ pv.mp4 は置き場所に。
// CI には入れない（遅い。ffmpeg も要る）。台本の決まりは単体テスト tests/unit/pv-script.test.mjs が確かめる
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { decode } from '../src/lib/save.ts';
import { withBrowser, newPage, openTest, advance, frames, waterScene, arg, OUT } from '../tests/lib.mjs';
import { installPageLib } from './pv/page.mjs';
import SCENES, { MUSIC } from './pv/scenes.mjs';
import { FPS, afterHit, captionAlpha, checkScenes, ease, hideOf } from './pv/script.mjs';
import { ART, SHOTS } from './pv/shots.mjs';
import { offlineSound, writeSound } from './pv/sound.mjs';

const argv = process.argv.slice(2);
const FULL = argv.includes('--full'),
  STILLS = argv.includes('--stills'),
  VIDEO = !STILLS && !argv.includes('--no-video'),
  JOIN = argv.includes('--join'),
  LANG = arg('--lang', 'ja') === 'en' ? 'en' : 'ja';
const JOBS = Math.max(1, Number(arg('--jobs', 3)) || 3);
const BIG = FULL || STILLS,
  W = BIG ? 1920 : 960,
  H = BIG ? 1080 : 540,
  STRIDE = BIG ? 1 : 4;
const VALUED = new Set(['--jobs', '--out', '--lang']);
const pick = argv.filter((a, i) => !a.startsWith('--') && !VALUED.has(argv[i - 1] ?? ''));
const outDir = join(resolve(arg('--out', join(OUT, 'pv'))), (STILLS ? 'stills' : FULL ? 'full' : 'draft') + (LANG === 'en' ? '-en' : ''));
// 隠す画面の表示（'hud'）。show で見せる物は除く
const HUD = [
  '#status',
  '#help',
  '#mapwrap',
  '#log',
  '#look',
  '#hint',
  '#arrows',
  '#hotbar',
  '#resume',
  '#under',
  '#touchbar',
  '#dbgp',
  '#cross',
  '#stratum',
  '#pack',
];

const LIST = STILLS ? [...SHOTS, ...ART].map((s) => ({ ...s, skip: s.sec - 1 / FPS })) : SCENES;
const errs = checkScenes(LIST);
if (errs.length) {
  console.log(`台本の誤り：\n  ${errs.join('\n  ')}`);
  process.exit(1);
}
const scenes = LIST.filter((s) => !pick.length || pick.includes(s.name));
const unknown = pick.filter((p) => !LIST.some((s) => s.name === p));
if (unknown.length) {
  console.log(`台本に無い場面：${unknown.join('・')}（ある場面：${LIST.map((s) => s.name).join('・')}）`);
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

/** 1つの場面を撮る。{name, frames, fails（確かめが落ちた・撮れなかった）, info（知らせ）, sec} を返す */
async function shoot(browser, base, S) {
  const dir = join(outDir, S.name);
  if (!STILLS) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
  }
  const pageErrs = [],
    fails = [],
    info = [],
    t0 = Date.now();
  const pg = await newPage(browser, pageErrs, {
    width: S.size?.[0] ?? W,
    height: S.size?.[1] ?? H,
    still: true,
    locale: LANG === 'en' ? 'en-US' : 'ja-JP',
  });
  if (!STILLS) await offlineSound(pg, S.sec + 12, false);
  await openTest(pg, base, S.title ? '' : S.place);
  const hide = hideOf(S),
    show = new Set(S.show ?? []);
  const css = S.title
    ? '#intropanel{display:none!important}'
    : hide.has('hud')
      ? `${HUD.filter((id) => !show.has(id.slice(1))).join(',')}{visibility:hidden!important}`
      : '';
  if (css) await pg.addStyleTag({ content: css });
  await pg.evaluate(() => document.fonts.ready);
  await pg.evaluate(installPageLib);
  // 写真には、初めての人への案内を写さない
  if (STILLS) await pg.addStyleTag({ content: '#hint{visibility:hidden!important}' });
  for (let i = 0; S.level && i < 200; i++) {
    const left = await pg.evaluate((lv) => {
      // ルーンを選ぶと空いた枠に入り、台本で付ける性質の枠が無くなるので、ルーンでない物を先に選ぶ
      const bs = [...document.querySelectorAll('#altarp.open button.ao')],
        b = bs.find((x) => !/[{(<]/.test(x.textContent)) ?? bs[0];
      if (b) b.click();
      else if (dbg.exp(1).lvl < lv) dbg.exp(40);
      else return false;
      return true;
    }, S.level);
    if (!left) break;
    await advance(pg, 0.7);
  }
  if (S.go) fails.push(...(await pg.evaluate((g) => __pv.move(g), S.go)));
  if (!S.title) {
    await advance(pg, 2.5); // 階に入ると、約1.25秒かけて明るくなる
    if (S.water) {
      const w = S.water,
        r = await waterScene(pg, { key: w.key, count: w.count, dry: false, weapon: w.weapon ?? 'bolt', elem: w.elem ?? 'thunder' });
      if (r.err) fails.push(`water：${r.err}`);
      else await pg.evaluate(([k, cells, as]) => __pv.adopt(k, cells, as), [w.key, r.cells, w.as]);
    }
    fails.push(...(await pg.evaluate(([steps, target, h]) => __pv.setup(steps, target, h), [S.setup ?? [], S.target ?? null, [...hide]])));
    if (S.cam) {
      const c = await pg.evaluate((C) => __pv.findCam(C), S.cam);
      if (!c) fails.push('カメラを置ける所が無い（左右を入れ替えても近づけても、岩の中か、見る所まで岩を通る）');
      else {
        if (!c.room) info.push(`カメラのそばに壁がある（横に ${S.cam.clear ?? 1.2} まで空いた所が無い）`);
        if (c.sign !== 1 || c.s !== 1) info.push(`カメラを動かした（${c.sign < 0 ? '左右を入れ替え・' : ''}距離 ${c.s} 倍）`);
      }
    }
  }
  const n = Math.round(S.sec * FPS),
    skip = Math.round((S.skip ?? 0) * FPS),
    events = (S.events ?? []).map(([at, op, a]) => ({ at, op, a, done: false })),
    pending = new Map(); // 手 → {phase: 'charge'（溜めている）か 'hit'（当たるのを待つ）, name: 押した時の的の名前, hp0: その体力}
  let lastHit = null,
    camBad = 0,
    hand0 = null,
    mid = null;
  let frozenMax = 0;
  const away = {},
    held = new Set(),
    book0 = JSON.stringify(decode(await pg.evaluate(() => localStorage.getItem('al_book'))) ?? null);
  const from = await pg.evaluate(() => performance.now() / 1000);
  for (let f = 0; f < n; f++) {
    const t = f / FPS;
    // 上から順に。前の物が起きるまで、後の物は待つ
    for (const e of events) {
      if (e.done) continue;
      const wait = afterHit(e.at),
        when = wait === null ? Math.round(e.at * FPS) : lastHit === null ? Infinity : lastHit + Math.round(wait * FPS);
      if (f < when) break;
      e.done = true;
      if (e.op === 'strike') {
        const [name, hp0] = await pg.evaluate(() => [__pv.target(), __pv.targetHp()]);
        lastHit = null;
        if (hp0 === null) fails.push(`${t.toFixed(1)}秒：手 ${e.a} で撃つ的 ${name} がいない（倒れた後なら、先に aim で的を替える）`);
        else if (pending.has(e.a)) fails.push(`${t.toFixed(1)}秒：手 ${e.a} の前の一撃が、まだ当たっていない`);
        else {
          await pg.evaluate(() => __pv.aimTarget());
          if (!(await pg.evaluate((h) => __test.press(h), e.a))) fails.push(`${t.toFixed(1)}秒：手 ${e.a} を押しても詠唱が始まらない`);
          else pending.set(e.a, { phase: (await pg.evaluate(() => !!__test.state().cast)) ? 'charge' : 'hit', name, hp0 });
        }
      } else if (e.op === 'key') await pg.keyboard.press(e.a);
      else if (e.op === 'click') {
        if (e.a.slot) hand0 = await pg.evaluate(() => document.getElementById('hotbar').textContent);
        const ok = await pg.evaluate(
          ([a, lang]) => {
            const b = a.bag
              ? [...document.querySelectorAll('#pack [data-b]')].find((x) => x.textContent.includes(a.bag[lang]))
              : document.querySelector(`#pack [data-h="${a.slot[0]}"][data-s="${a.slot[1]}"]`);
            if (b) b.click();
            return !!b;
          },
          [e.a, LANG],
        );
        if (!ok) fails.push(`${t.toFixed(1)}秒：押すボタンが無い ${JSON.stringify(e.a)}`);
      } else if (e.op === 'kill') await pg.evaluate(() => dbg.kill('near'));
      else if (e.op === 'aim') await pg.evaluate((nm) => __pv.setTarget(nm), e.a);
      else if (e.op === 'ignite') {
        const k = await pg.evaluate((r) => __pv.ignite(r), e.a);
        if (!k) fails.push(`${t.toFixed(1)}秒：的の足もとに燃える物のあるマスが無い`);
      }
    }
    // 溜めきったら、押した時の的へ向き直して離す。離した後（溜めない武器は押した後）は、的の体力が減るのを待つ
    for (const [h, p] of pending) {
      if (p.phase === 'charge' && (await pg.evaluate((hh) => __test.state().cast?.h === hh && !!__test.state().cast.full, h))) {
        await pg.evaluate((nm) => __pv.aimTarget(nm), p.name);
        await pg.evaluate((hh) => __test.release(hh), h);
        p.phase = 'hit';
      } else if (p.phase === 'hit') {
        // 押した時の的で見る（その後に aim で的を替えても）。倒れた的は、生き物の一覧から消える（体力が null になる）ので、それも当たったと数える
        const hp = await pg.evaluate((nm) => __pv.targetHp(nm), p.name);
        if (hp === null || hp < p.hp0) {
          lastHit = f;
          pending.delete(h);
          info.push(`${t.toFixed(1)}秒：手 ${h} の一撃が当たった`);
          // 撃って火をつけた時は、当たった所を火の起きた所にする
          if (S.expect?.away) await pg.evaluate(() => __pv.markFire());
        }
      }
    }
    if (S.eye) {
      const want = new Set(S.eye.walk && t >= S.eye.walk[0] && t < S.eye.walk[1] ? ['KeyW'] : []);
      for (const k of want)
        if (!held.has(k)) {
          await pg.keyboard.down(k);
          held.add(k);
        }
      // Set を回しながら、今の物を消してよい（JS の決まり）
      for (const k of held)
        if (!want.has(k)) {
          await pg.keyboard.up(k);
          held.delete(k);
        }
      if (S.eye.track) await pg.evaluate((r) => __pv.track(r), S.eye.track);
      else await pg.evaluate(([tt, k, eye]) => __pv.eyeLook(tt, k, eye), [t, f / n, S.eye]);
    }
    if (S.cam) {
      const r = await pg.evaluate(([C, k]) => __pv.placeCam(C, k), [S.cam, ease(f / n)]);
      if (r !== 'ok' && camBad++ === 0) info.push(`${t.toFixed(1)}秒：カメラを動かせない（${r}。前の所のまま）`);
    }
    if (f < skip) {
      // 写真では、選ぶ画面の裏に絵が残るように、ときどき描く（画面を開いている間は、絵を描き直さない）
      if (STILLS && f % 6 === 0) await frames(pg, 1);
      else await advance(pg, 1 / FPS);
      continue;
    }
    if (S.caption) await pg.evaluate(([txt, a]) => __pv.caption(txt, a), [S.caption[LANG], captionAlpha(f - skip, n - skip)]);
    if (f % STRIDE === STRIDE - 1 || f === n - 1) {
      await frames(pg, 1);
      await pg.screenshot({
        path: STILLS ? join(outDir, `${S.name}.png`) : join(dir, `${String(f).padStart(4, '0')}.jpg`),
        ...(STILLS ? {} : { type: 'jpeg', quality: FULL ? 93 : 85 }),
        timeout: 90000,
      });
      if (!mid && f >= n / 2 && S.target) mid = await pg.evaluate(() => __pv.targetView());
      // 火から逃げるのは 1.6 秒ほどで、その後はまたプレイヤーへ向かうので、場面の間で一番離れた距離を覚える
      if (S.expect?.frozen) frozenMax = Math.max(frozenMax, await pg.evaluate(() => __pv.frozen()));
      if (S.expect?.away)
        for (const [k, v] of Object.entries(await pg.evaluate(() => __pv.away()))) away[k] = Math.max(away[k] ?? -Infinity, v);
    } else await advance(pg, 1 / FPS);
  }
  for (const k of held) await pg.keyboard.up(k);
  if (!STILLS) await writeSound(pg, join(dir, 'sound.wav'), from + (S.skip ?? 0), from + S.sec);
  for (const [h] of pending) fails.push(`手 ${h} の一撃が、場面の終わりまでに当たらない`);
  const X = S.expect ?? {};
  if (X.book) {
    const b = JSON.stringify(decode(await pg.evaluate(() => localStorage.getItem('al_book'))) ?? null);
    if (!b.includes(`"${X.book}"`)) fails.push(`反応 ${X.book} が起きていない（魔導書の記録 ${book0} → ${b}）`);
  }
  if (X.visible && !(mid && mid.glyphs > 0 && mid.cut < 0.5))
    fails.push(`半ばで的が写っていない（${JSON.stringify(mid && { glyphs: mid.glyphs, cut: mid.cut })}）`);
  if (X.burning) {
    const k = await pg.evaluate(() => __pv.burning());
    if (k < X.burning) fails.push(`燃えているマスが ${k}（${X.burning} 以上のはず）`);
    else info.push(`燃えているマス ${k}`);
  }
  if (X.away) {
    const d = Object.fromEntries(Object.entries(away).map(([k, v]) => [k, +v.toFixed(2)]));
    if (!Object.values(d).some((v) => v >= X.away))
      fails.push(`火から ${X.away} 以上離れた生き物がいない（一番離れた時 ${JSON.stringify(d)}）`);
    else info.push(`火から一番離れた距離 ${JSON.stringify(d)}`);
  }
  if (X.hurt) {
    const k = await pg.evaluate(() => __pv.hurt());
    if (k < X.hurt) fails.push(`体力が減った生き物が ${k}（${X.hurt} 以上のはず）`);
    else info.push(`体力が減った生き物 ${k}`);
  }
  if (X.frozen) {
    if (frozenMax < X.frozen) fails.push(`凍らせた水のマスが一番多い時で ${frozenMax}（${X.frozen} 以上のはず）`);
    else info.push(`凍らせた水のマス（一番多い時） ${frozenMax}`);
  }
  if (X.hand) {
    const h1 = await pg.evaluate(() => document.getElementById('hotbar').textContent);
    if (hand0 === null || h1 === hand0) fails.push(`手の名前が変わらない（${h1.trim()}）`);
    else info.push(`手の名前 ${hand0.trim().replace(/\s+/g, ' ')} → ${h1.trim().replace(/\s+/g, ' ')}`);
  }
  fails.push(...pageErrs.map((e) => `ページのエラー：${e}`));
  await pg.close();
  return { name: S.name, frames: n, fails, info, sec: Math.round((Date.now() - t0) / 1000) };
}

/** 音楽を1本撮る（sec 秒）。場所の曲を始めから鳴らし、台本の combat の間は、気づいた敵を置いて戦いの音を重ねる */
async function shootMusic(browser, base, sec) {
  const errsM = [],
    pg = await newPage(browser, errsM, { width: 320, height: 180 });
  await offlineSound(pg, sec + 10, true);
  await openTest(pg, base, MUSIC.place);
  await advance(pg, 0.2);
  await pg.evaluate(() => __test.clearAll());
  // 楽器の音はブラウザが裏で作る（ゲームの時計とは別）。作り終わるまで、時計を止めて待つ
  let ready = -1;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const k = await pg.evaluate(() => __test.music().ready.length);
    if (k > 0 && k === ready) break;
    ready = k;
  }
  const from = await pg.evaluate(() => performance.now() / 1000);
  for (let t = 0; t < sec; t += 0.5) {
    const want = MUSIC.combat.some(([a, b]) => t >= a && t < b);
    // 戦いの音は、気づいた敵がそばにいる間だけ重なる（src/lib/music.ts の combatLevel）。動かず鳴かない物を1体、離して置く
    await pg.evaluate((on) => {
      const has = __test.state().monsters.length > 0;
      if (on && !has) {
        const { w, h } = __test.size(),
          p = __test.state().pos;
        for (let i = 0; i < w * h; i++) {
          const c = __test.cell(i),
            d = c.floor ? Math.hypot(c.x - p[0], c.z - p[1]) : 0;
          if (d > 14 && d < 22 && !c.lava) {
            __test.summon('D', i);
            __test.act(0, 0);
            __test.hold(0, {});
            break;
          }
        }
      } else if (!on && has) __test.clearAll();
    }, want);
    await advance(pg, 0.5);
  }
  await writeSound(pg, join(outDir, 'music.wav'), from, from + sec);
  await pg.close();
  if (errsM.length) throw new Error(`音楽を撮る間に、ページのエラー：${errsM.join('、')}`);
}

const results = [];
if (!JOIN)
  await withBrowser(async ({ browser, base }) => {
    // 名前で選んだ時は、前に撮った音楽があれば使う
    if (VIDEO && !(pick.length && existsSync(join(outDir, 'music.wav'))))
      await shootMusic(
        browser,
        base,
        scenes.reduce((n, S) => n + S.sec, 0),
      );
    const queue = [...scenes];
    await Promise.all(
      Array.from({ length: Math.min(JOBS, queue.length) }, async () => {
        for (let S = queue.shift(); S; S = queue.shift()) {
          const r = await shoot(browser, base, S);
          results.push(r);
          console.log(`${r.fails.length ? '✗' : '✓'} ${r.name}（${r.frames} フレーム・${r.sec}秒）`);
          for (const m of r.fails) console.log(`    落ちた：${m}`);
          for (const m of r.info) console.log(`    ${m}`);
        }
      }),
    );
  });
if (!JOIN) results.sort((a, b) => scenes.findIndex((s) => s.name === a.name) - scenes.findIndex((s) => s.name === b.name));
if (!JOIN) writeFileSync(join(outDir, 'summary.json'), JSON.stringify(results, null, 1));

// つなぐ：場面の順に重ねて切り替え、頭は黒から、終わりは黒へ。音は、場面ごとの効果音を絵と同じ重ね方で置き、通しの音楽と混ぜる
// （音の強弱を残すため、大きさは決まった倍率で上げ、割れる所だけを抑える）
if (VIDEO) {
  let ffmpeg = true;
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  } catch {
    ffmpeg = false;
    console.log('ffmpeg が無いので、つながない（写真は残した）');
  }
  if (ffmpeg) {
    const rate = FPS / STRIDE,
      input = [],
      parts = [],
      n = scenes.length;
    let off = 0,
      prev = '';
    scenes.forEach((S, i) => {
      const files = readdirSync(join(outDir, S.name)).filter((f) => f.endsWith('.jpg'));
      input.push('-framerate', String(rate), '-pattern_type', 'glob', '-i', join(outDir, S.name, '*.jpg'));
      parts.push(`[${i}:v]settb=AVTB,fps=${FPS},format=yuv420p[v${i}]`);
      const d = files.length / rate,
        fade = i ? Math.max(1 / FPS, S.fade ?? 0.4) : 0;
      if (i === 0) [prev, off] = ['v0', d];
      else {
        const o = off - fade;
        parts.push(`[${prev}][v${i}]xfade=transition=fade:duration=${fade.toFixed(3)}:offset=${o.toFixed(3)}[x${i}]`);
        [prev, off] = [`x${i}`, o + d];
      }
      const at = Math.round((off - d) * 1000);
      parts.push(
        `[${n + i}:a]afade=t=in:d=${Math.max(0.05, fade).toFixed(2)},afade=t=out:st=${(d - 0.3).toFixed(2)}:d=0.3,adelay=${at}|${at}[s${i}]`,
      );
    });
    scenes.forEach((S) => input.push('-i', join(outDir, S.name, 'sound.wav')));
    input.push('-i', join(outDir, 'music.wav'));
    parts.push(`[${prev}]fade=t=in:st=0:d=0.3,fade=t=out:st=${(off - 0.9).toFixed(3)}:d=0.9[out]`);
    parts.push(
      `[${2 * n}:a]atrim=0:${off.toFixed(3)},volume=0.8[m]`,
      `${scenes.map((_, i) => `[s${i}]`).join('')}[m]amix=inputs=${n + 1}:normalize=0:duration=longest,` +
        `volume=1.9,alimiter=limit=0.7:attack=2:release=120:level=false,afade=t=in:d=0.2,afade=t=out:st=${(off - 1.6).toFixed(3)}:d=1.6,atrim=0:${off.toFixed(3)}[aud]`,
    );
    const mp4 = join(outDir, 'pv.mp4');
    execFileSync(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        ...input,
        '-filter_complex',
        parts.join(';'),
        '-map',
        '[out]',
        '-map',
        '[aud]',
        '-c:v',
        'libx264',
        '-preset',
        FULL ? 'slow' : 'veryfast',
        '-crf',
        FULL ? '17' : '23',
        // Steam の目安（1秒に 20 Mbps）に収める
        '-maxrate',
        '20M',
        '-bufsize',
        '40M',
        '-pix_fmt',
        'yuv420p',
        '-r',
        String(FPS),
        '-movflags',
        '+faststart',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ar',
        '48000',
        mp4,
      ],
      { stdio: 'inherit' },
    );
    console.log(`つないだ：${mp4}（${off.toFixed(1)} 秒）`);
  }
}
const bad = results.filter((r) => r.fails.length);
console.log(bad.length ? `落ちた場面：${bad.map((r) => r.name).join('・')}` : `全部の場面を撮れた（${results.length}）`);
console.log(`写真と summary.json：${outDir}`);
process.exit(bad.length ? 1 : 0);
