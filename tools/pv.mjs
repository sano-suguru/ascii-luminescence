#!/usr/bin/env node
// PV を撮る（テスト版を組み立てて、テスト用モードで1フレームずつ描いて写し、ffmpeg でつなぐ）。台本は tools/pv/scenes.mjs（決まりは tools/pv/script.mjs の頭）。
//   node tools/pv.mjs                 全部の場面を下書きで撮る（960×540・4フレームに1枚。場面ごとに30秒ほど）
//   node tools/pv.mjs 反応 竜          名前で選ぶ
//   --full                            本番（1920×1080・毎フレーム。場面ごとに数分）
//   --jobs 3                          同時に撮る場面の数（既定 3）
//   --out <ディレクトリ>              置き場所（既定 tests/out/pv/。下書きは draft/、本番は full/ の下）
//   --no-video                        つながない（ffmpeg が無い時も、つながずに写真だけ残す）
//   --no-music                        BGM を録らない（無音の音を入れる）
// BGM：台本の MUSIC（tools/pv/scenes.mjs）の場所で、ゲームの音楽を、つないだ動画の長さだけ録り、動画の下に敷く。場面を撮るのと同時に、別のページで録る。
//   テスト用モードの rec=秒 で、音の部品を後から音の波を作る物（OfflineAudioContext）にして、ゲームの時計どおりに予約された音を作る（src/lib/testmode.ts）。
//   効果音は消して音楽だけ。生き物は消す（見つかると戦いの曲が重なるため）。録った音は music.wav。
// 撮った後に、台本の expect を確かめる（反応が起きたか・的が写っているか・火が燃え広がったか・生き物が逃げたか・手の名前が変わったか）。
// カメラは、決めた位置が岩の中・壁に近い・見る所まで岩を通る時、左右を入れ替える・近づけるを試して置ける所を探す（動かした時は知らせる）。
// 確かめが落ちた・カメラを置けない・ページのエラーがあれば、終わりのコードを 1 にする。写真・場面ごとの記録 summary.json・つないだ pv.mp4 は置き場所に。
// CI には入れない（遅い。ffmpeg も要る）。台本の決まりは単体テスト tests/unit/pv-script.test.mjs が確かめる
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { withBrowser, newPage, openTest, advance, frames, waterScene, arg, OUT } from '../tests/lib.mjs';
import { installPageLib } from './pv/page.mjs';
import SCENES, { MUSIC } from './pv/scenes.mjs';
import { FPS, afterHit, captionAlpha, checkMusic, checkScenes, ease, hideOf } from './pv/script.mjs';

const argv = process.argv.slice(2);
const FULL = argv.includes('--full'),
  VIDEO = !argv.includes('--no-video'),
  MUSIC_ON = VIDEO && !argv.includes('--no-music');
const JOBS = Math.max(1, Number(arg('--jobs', 3)) || 3);
const W = FULL ? 1920 : 960,
  H = FULL ? 1080 : 540,
  STRIDE = FULL ? 1 : 4;
const VALUED = new Set(['--jobs', '--out']);
const pick = argv.filter((a, i) => !a.startsWith('--') && !VALUED.has(argv[i - 1] ?? ''));
const outDir = join(resolve(arg('--out', join(OUT, 'pv'))), FULL ? 'full' : 'draft');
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

const errs = [...checkScenes(SCENES), ...checkMusic(MUSIC)];
if (errs.length) {
  console.log(`台本の誤り：\n  ${errs.join('\n  ')}`);
  process.exit(1);
}
const scenes = SCENES.filter((s) => !pick.length || pick.includes(s.name));
const unknown = pick.filter((p) => !SCENES.some((s) => s.name === p));
if (unknown.length) {
  console.log(`台本に無い場面：${unknown.join('・')}（ある場面：${SCENES.map((s) => s.name).join('・')}）`);
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

/** 1つの場面を撮る。{name, frames, fails（確かめが落ちた・撮れなかった）, info（知らせ）, sec} を返す */
async function shoot(browser, base, S) {
  const dir = join(outDir, S.name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const pageErrs = [],
    fails = [],
    info = [],
    t0 = Date.now();
  const pg = await newPage(browser, pageErrs, { width: W, height: H, still: true });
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
    events = (S.events ?? []).map(([at, op, a]) => ({ at, op, a, done: false })),
    pending = new Map(); // 手 → {phase: 'charge'（溜めている）か 'hit'（当たるのを待つ）, name: 押した時の的の名前, hp0: その体力}
  let lastHit = null,
    camBad = 0,
    hand0 = null,
    mid = null;
  let frozenMax = 0;
  const away = {},
    held = new Set(),
    book0 = await pg.evaluate(() => localStorage.getItem('al_book'));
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
        const ok = await pg.evaluate((a) => {
          const b = a.bag
            ? [...document.querySelectorAll('#pack [data-b]')].find((x) => x.textContent.includes(a.bag))
            : document.querySelector(`#pack [data-h="${a.slot[0]}"][data-s="${a.slot[1]}"]`);
          if (b) b.click();
          return !!b;
        }, e.a);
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
    if (S.caption) await pg.evaluate(([txt, a]) => __pv.caption(txt, a), [S.caption, captionAlpha(f, n)]);
    if (f % STRIDE === STRIDE - 1 || f === n - 1) {
      await frames(pg, 1);
      await pg.screenshot({ path: join(dir, `${String(f).padStart(4, '0')}.jpg`), type: 'jpeg', quality: FULL ? 93 : 85, timeout: 90000 });
      if (!mid && f >= n / 2 && S.target) mid = await pg.evaluate(() => __pv.targetView());
      // 火から逃げるのは 1.6 秒ほどで、その後はまたプレイヤーへ向かうので、場面の間で一番離れた距離を覚える
      if (S.expect?.frozen) frozenMax = Math.max(frozenMax, await pg.evaluate(() => __pv.frozen()));
      if (S.expect?.away)
        for (const [k, v] of Object.entries(await pg.evaluate(() => __pv.away()))) away[k] = Math.max(away[k] ?? -Infinity, v);
    } else await advance(pg, 1 / FPS);
  }
  for (const k of held) await pg.keyboard.up(k);
  for (const [h] of pending) fails.push(`手 ${h} の一撃が、場面の終わりまでに当たらない`);
  const X = S.expect ?? {};
  if (X.book) {
    const b = await pg.evaluate(() => localStorage.getItem('al_book'));
    if (!(b ?? '').includes(`"${X.book}"`)) fails.push(`反応 ${X.book} が起きていない（魔導書の記録 ${book0} → ${b}）`);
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

/** 場面の切り替えで重ねる秒（つなぐ所と、BGM の長さの見積もりで使う） */
const FADE = 0.4;
const wavPath = join(outDir, 'music.wav');
let musicFail = null;

/** BGM を sec 秒録り、music.wav に書く。うまくいかなければ、わけの文を返す */
async function recordMusic(browser, base, sec) {
  const pageErrs = [],
    t0 = Date.now(),
    pg = await newPage(browser, pageErrs, { width: 480, height: 270, still: true });
  try {
    // 録る長さは、ゲームの時計の 0 秒から。楽器を作り終わるまで待つ分を足しておく
    await openTest(pg, base, `${MUSIC.place}&rec=${Math.ceil(sec + 30)}`);
    await pg.evaluate(() => __test.clearAll());
    // 楽器の音は本物の時間で作るので、少しずつ進めながら、鳴り始めるのを待つ（描かずに進める）
    let m = null;
    for (let k = 0; k < 100 && !(m && m.nextBar !== null); k++) {
      await advance(pg, 0.1);
      await pg.waitForTimeout(50);
      m = await pg.evaluate(() => __test.music());
    }
    if (!m || m.nextBar === null) return `曲が鳴り始めない（${JSON.stringify(m)}）`;
    const from = m.nextBar;
    for (let left = sec + 1; left > 0; left -= 1) await advance(pg, Math.min(1, left));
    const b64 = await pg.evaluate(([a, b]) => __test.recording(a, b, true), [from, from + sec]);
    if (b64.length < 1000) return `音を作れない：${b64}`;
    const pcm = Buffer.from(b64, 'base64'),
      h = Buffer.alloc(44);
    h.write('RIFF', 0);
    h.writeUInt32LE(36 + pcm.length, 4);
    h.write('WAVEfmt ', 8);
    h.writeUInt32LE(16, 16);
    h.writeUInt16LE(1, 20);
    h.writeUInt16LE(2, 22);
    h.writeUInt32LE(44100, 24);
    h.writeUInt32LE(44100 * 4, 28);
    h.writeUInt16LE(4, 32);
    h.writeUInt16LE(16, 34);
    h.write('data', 36);
    h.writeUInt32LE(pcm.length, 40);
    writeFileSync(wavPath, Buffer.concat([h, pcm]));
    // 無音でないか（16bit の一番大きな値）
    let peak = 0;
    for (let i = 0; i < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)));
    if (peak < 300) return `録った音がほとんど無音（一番大きな値 ${peak}）`;
    console.log(`✓ BGM（場面 ${m.scene}・${sec.toFixed(1)} 秒・${Math.round((Date.now() - t0) / 1000)}秒）`);
    return pageErrs.length ? `ページのエラー：${pageErrs.join(' / ')}` : null;
  } finally {
    await pg.close();
  }
}

const results = [];
await withBrowser(async ({ browser, base }) => {
  const queue = [...scenes],
    // つないだ動画の長さの見積もり（場面の長さの合計から、切り替えで重ねる分を引く）
    total = scenes.reduce((a, S) => a + S.sec, 0) - FADE * (scenes.length - 1);
  if (MUSIC_ON) rmSync(wavPath, { force: true });
  await Promise.all([
    ...(MUSIC_ON
      ? [
          recordMusic(browser, base, total + 1).then((e) => {
            musicFail = e;
            if (e) console.log(`✗ BGM\n    落ちた：${e}`);
          }),
        ]
      : []),
    ...Array.from({ length: Math.min(JOBS, queue.length) }, async () => {
      for (let S = queue.shift(); S; S = queue.shift()) {
        const r = await shoot(browser, base, S);
        results.push(r);
        console.log(`${r.fails.length ? '✗' : '✓'} ${r.name}（${r.frames} フレーム・${r.sec}秒）`);
        for (const m of r.fails) console.log(`    落ちた：${m}`);
        for (const m of r.info) console.log(`    ${m}`);
      }
    }),
  ]);
});
results.sort((a, b) => scenes.findIndex((s) => s.name === a.name) - scenes.findIndex((s) => s.name === b.name));
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(results, null, 1));

// つなぐ：場面の順に、0.4 秒ずつ重ねて切り替え、頭は黒から、終わりは黒へ。音は BGM（録れなかった・--no-music なら無音）。BGM も頭と終わりで出し入れし、大きさをそろえる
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
      fade = FADE,
      input = [],
      parts = [];
    let off = 0,
      prev = '';
    scenes.forEach((S, i) => {
      const files = readdirSync(join(outDir, S.name)).filter((f) => f.endsWith('.jpg'));
      input.push('-framerate', String(rate), '-pattern_type', 'glob', '-i', join(outDir, S.name, '*.jpg'));
      parts.push(`[${i}:v]settb=AVTB,fps=${FPS},format=yuv420p[v${i}]`);
      const d = files.length / rate;
      if (i === 0) [prev, off] = ['v0', d];
      else {
        const o = off - fade;
        parts.push(`[${prev}][v${i}]xfade=transition=fade:duration=${fade}:offset=${o.toFixed(3)}[x${i}]`);
        [prev, off] = [`x${i}`, o + d];
      }
    });
    parts.push(`[${prev}]fade=t=in:st=0:d=0.6,fade=t=out:st=${(off - 0.9).toFixed(3)}:d=0.9[out]`);
    const bgm = MUSIC_ON && !musicFail;
    parts.push(
      bgm
        ? `[${scenes.length}:a]atrim=0:${off.toFixed(3)},afade=t=in:st=0:d=${MUSIC.fadeIn ?? 1},afade=t=out:st=${(off - (MUSIC.fadeOut ?? 2)).toFixed(3)}:d=${MUSIC.fadeOut ?? 2},loudnorm=I=-16:TP=-1.5,aresample=48000[aout]`
        : `[${scenes.length}:a]anull[aout]`,
    );
    const mp4 = join(outDir, 'pv.mp4');
    execFileSync(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        ...input,
        ...(bgm ? ['-i', wavPath] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']),
        '-filter_complex',
        parts.join(';'),
        '-map',
        '[out]',
        '-map',
        '[aout]',
        '-shortest',
        '-c:v',
        'libx264',
        '-preset',
        FULL ? 'slow' : 'veryfast',
        '-crf',
        FULL ? '16' : '23',
        '-pix_fmt',
        'yuv420p',
        '-r',
        String(FPS),
        '-movflags',
        '+faststart',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        mp4,
      ],
      { stdio: 'inherit' },
    );
    console.log(`つないだ：${mp4}（${off.toFixed(1)} 秒${bgm ? '・BGM あり' : '・音なし'}）`);
  }
}
const bad = results.filter((r) => r.fails.length);
console.log(bad.length ? `落ちた場面：${bad.map((r) => r.name).join('・')}` : `全部の場面を撮れた（${results.length}）`);
if (musicFail) console.log(`BGM を録れなかった：${String(musicFail)}`);
console.log(`写真と summary.json：${outDir}`);
process.exit(bad.length || musicFail ? 1 : 0);
