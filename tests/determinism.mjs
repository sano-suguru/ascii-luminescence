#!/usr/bin/env node
// 何も動いていないのに「一致」するのを防ぐため、別のシードでも試す。
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { withBrowser, newPage, openTest, advance, frames, nearAltar } from './lib.mjs';

const steps = async (pg) => {
  await advance(pg, 3);
  await pg.evaluate(() => {
    dbg.to('hub');
  });
  await advance(pg, 4);
  await pg.evaluate(() => {
    dbg.hit(8);
    dbg.hit(8);
  }); // 近くの敵を叩いて、戦いを起こす
  await advance(pg, 5);
  return pg.evaluate(() => __test.state());
};
// 見た目の乱数を n 回進める
const burn = (pg, n) =>
  pg.evaluate((n) => {
    for (let i = 0; i < n; i++) Math.random();
  }, n);
// 遊びの中身を集める。各手順の前に、見た目の乱数を extra 回ずつ余分に進める
const contents = async (pg, extra) => {
  await advance(pg, 2);
  await burn(pg, extra);
  await pg.evaluate(() => dbg.go(3)); // 階に入る（眠っている生き物を決める。シード 202 の深さ3は、眠っている生き物がいて、祭壇に番人がいない）
  const sleep = await pg.evaluate(() =>
    __test
      .state()
      .monsters.map((m) => m[0] + m[4])
      .join(' '),
  );
  const mobs = await pg.evaluate(() => __test.mobLooks().join(' ')); // 階の生き物の形と初めの値
  await burn(pg, extra);
  await nearAltar(pg); // 祭壇に近づく（中身を決める）
  await advance(pg, 0.5);
  const altar = await pg.evaluate(() =>
    dbg
      .items()
      .filter((o) => o.altar)
      .map((o) => `${o.slot}:${o.opt}:${o.type}`)
      .join(' '),
  );
  await burn(pg, extra);
  await pg.keyboard.press('Escape'); // 祭壇の画面を閉じる（開いている間は、レベルアップの画面が出ない）
  await advance(pg, 0.3);
  await pg.evaluate(() => dbg.exp(60)); // レベルを上げる（選択肢を決める）
  await advance(pg, 0.3);
  // 選択肢のボタンの文字だけ（説明の欄は比べない：この小さな画面では1つ目の選択肢が左上のマウスの位置にかぶり、
  // Chromium が実時間の間合いで mouseover を出すので、説明が出ているかどうかが揺れる）
  const levelup = await pg.evaluate(() =>
    [...document.querySelectorAll('#altarp button[data-lk]')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()).join(' / '),
  );
  await burn(pg, extra);
  // 枠を全部開けてから空の枠を拾う（代わりのルーンになる）。伝言の、姿を変えた後の文を見る
  const slot = await pg.evaluate(() => {
    for (let k = 0; k < 2; k++) for (const t of ['slotL', 'slotR', 'body']) __test.open(t);
    dbg.give('slot');
    const log = document.getElementById('log').textContent;
    return log.includes('姿を変えた。') ? log.slice(log.lastIndexOf('姿を変えた。')) : '';
  });
  await burn(pg, extra);
  // 途中で呼び出した生き物（竜とゴブリン）の形と初めの値。呼び出すのはプレイヤーのいるマス
  const summoned = await pg.evaluate(() => {
    const st = __test.state(),
      i = Math.floor(st.pos[1] / 2) * __test.size().w + Math.floor(st.pos[0] / 2),
      n0 = st.monsters.length;
    __test.summon('D', i);
    __test.summon('g', i);
    return __test.mobLooks(n0).join(' ');
  });
  await burn(pg, extra);
  // 世界を組み立てる間に、見た目の乱数 を引く回数（0回のはず。シード 202 の深さ7は、像が5か所ある）。組み立て直すので、このページの最後に
  const world = await pg.evaluate(() => {
    dbg.go(7);
    return __test.worldDraws();
  });
  return { sleep, mobs, summoned, altar, levelup, slot, world: `${world.draws}回 像${world.statues}` };
};
// 宝物庫の褒美を取って、目を覚ました番人のマスを集める（シード 202 の深さ3の宝物庫は、番人が目を覚ます）。番人は生き物の一覧の後ろに足される
const vaultGuards = async (pg, extra) => {
  // 宝のすぐ外に番人の立つ床がある。鉄格子を開け、歩いて通れる高さまで上げてから取る。
  if (!(await pg.evaluate(() => dbg.open()))) throw Error('宝物庫の鉄格子を開けられない');
  await advance(pg, 2);
  await burn(pg, extra);
  const n0 = await pg.evaluate(() => {
    const v = dbg.items().find((o) => o.vault);
    if (!v) return -1;
    dbg.step(v.pos[0], v.pos[1]);
    return __test.state().monsters.length;
  });
  await advance(pg, 1 / 30); // 1フレームだけ（番人がマスの真ん中から動き出す前）
  return pg.evaluate((n0) => {
    const ms = __test.state().monsters;
    return n0 < 0 || ms.length !== n0 + 2
      ? ''
      : ms
          .slice(n0)
          .map((m) => `${m[0]}@${Math.floor(m[1] / 2)},${Math.floor(m[2] / 2)}`)
          .join(' ') +
          ' / ' +
          __test.mobLooks(n0).join(' '); // 番人の形と初めの値も
  }, n0);
};
// 段の終わりごとに見た目の乱数を noise 回、tick の外で extra 回余分に引いて、杖を溜めて撃ち、近くの敵と戦う。状態・伝言・画面写真を返す
// skip：止める段の名前（__test.skipPhase）
const SKIP = ['hands', 'swing', 'mob draw', 'shades'];
const noisy = async (browser, base, noise, extra, skip = []) => {
  const pg = await newPage(browser, errs, { width: 640, height: 360, still: true });
  await openTest(pg, base, 'seed=202&depth=4&god=1');
  await pg.evaluate((n) => __test.tickNoise(n), noise);
  const skipped = await pg.evaluate((s) => __test.skipPhase(s), skip);
  if (skipped.join() !== skip.join()) errs.push(`止めた段が違う：${skipped.join('・')}（止めたかった段：${skip.join('・')}）`);
  await burn(pg, extra);
  await advance(pg, 2);
  await pg.evaluate(() => __test.press('R'));
  await advance(pg, 1.8);
  await pg.evaluate(() => __test.release('R'));
  await burn(pg, extra);
  const state = await steps(pg);
  await frames(pg, 1);
  const shot = PNG.sync.read(await pg.screenshot({ timeout: 90000 }));
  const log = await pg.evaluate(() => document.getElementById('log').innerText);
  // 入力直前の見た目の乱数を両極端に振る。剣が当たって、傷の量も同じか。
  const strike = await pg.evaluate(
    (bias) => {
      dbg.go(2);
      dbg.god(false);
      __test.advance(1.5);
      __test.clearAll();
      __test.equip('L', 'blade');
      const [x, z] = __test.state().pos,
        { w } = __test.size(),
        i = Math.floor(z / 2) * w + Math.floor(x / 2);
      const near = [1, -1, w, -w].map((d) => i + d).find((c) => __test.cell(c).floor);
      if (near === undefined) return 0;
      const p = __test.cell(near);
      __test.summon('O', near);
      dbg.look(p.x, 1, p.z);
      const hp = __test.state().monsters[0][3];
      const old = Math.random;
      try {
        Math.random = () => bias;
        __test.press('L');
      } finally {
        Math.random = old;
      }
      return hp - __test.state().monsters[0][3];
    },
    extra ? 0.99 : 0.01,
  );
  await pg.close();
  return { state, log, shot, strike };
};
const errs = [];
const [runs, looks, noise] = await withBrowser(async ({ browser, base }) => {
  const out = [],
    looks = [];
  for (const seed of [202, 202, 203]) {
    const pg = await newPage(browser, errs, { width: 320, height: 180 });
    await openTest(pg, base, `seed=${seed}&depth=4&god=1`);
    const phases = await pg.evaluate(() => {
      const stopped = __test.skipPhase(['map', 'mob', 'fov', 'hands', 'typo']);
      return [stopped, __test.skipPhase([])];
    });
    if (phases[0].join() !== 'map,mob,fov,hands' || phases[1].length)
      errs.push('別の関数にある段も指定・解除できること：' + JSON.stringify(phases));
    out.push(await steps(pg));
    await pg.close();
  }
  for (const extra of [0, 37]) {
    const pg = await newPage(browser, errs, { width: 320, height: 180 });
    await openTest(pg, base, 'seed=202&depth=4&god=1');
    const got = await contents(pg, extra);
    await pg.close();
    const pv = await newPage(browser, errs, { width: 320, height: 180 });
    await openTest(pv, base, 'seed=202&depth=3&god=1');
    got.vault = await vaultGuards(pv, extra);
    await pv.close();
    looks.push(got);
  }
  // シードだけの指定（seed=）でも、タイトルの裏の階が、そのシードの階になる（迷宮に入ると、depth=1 を付けた時と同じ階から始まる）
  const starts = [];
  for (const q of ['seed=202&depth=1', 'seed=202', 'seed=203']) {
    const pg = await newPage(browser, errs, { width: 320, height: 180 });
    await openTest(pg, base, q);
    const title = await pg.evaluate(() => __test.mobLooks().join(' '));
    if (!q.includes('depth')) await pg.evaluate(() => document.getElementById('enter').click());
    starts.push({ title, pos: await pg.evaluate(() => JSON.stringify([__test.state().pos, __test.mobLooks()])) });
    await pg.close();
  }
  if (starts[0].pos !== starts[1].pos) errs.push('seed= だけで開いて迷宮に入ると、depth=1 を付けた時と違う階になる');
  if (starts[1].title !== starts[0].title) errs.push('seed= だけで開くと、タイトルの裏の階が、そのシードの階でない');
  if (starts[1].title === starts[2].title) errs.push('seed= を変えても、タイトルの裏の階が同じ');
  // 3つは別のページで、互いに頼らないので、同時に走らせる
  const noise = await Promise.all([noisy(browser, base, 0, 0), noisy(browser, base, 3, 37), noisy(browser, base, 0, 0, SKIP)]);
  const hits = noise.map((n) => n.strike);
  if (!(hits[0] > 0) || new Set(hits).size !== 1) errs.push('手で振った剣の傷が違うか、当たっていない：' + hits);
  else console.log('✓ 剣の傷は同じ：' + hits);
  // 地下の町へ落ちる。画面が切り替わってから着地までの間だけ乱数を変える。
  const falls = [];
  for (const bias of [0.01, 0.99]) {
    const pg = await newPage(browser, errs, { width: 320, height: 180 });
    await openTest(pg, base, 'seed=641&depth=4&god=1');
    falls.push(
      await pg.evaluate((bias) => {
        dbg.go(2);
        dbg.god(false);
        __test.advance(1.5);
        dbg.step(61, 9);
        for (let n = 0; n < 180; n++) {
          __test.advance(__test.step);
          const before = __test.state();
          if (before.place !== '地下の町') continue;
          const old = Math.random;
          try {
            Math.random = () => bias;
            __test.advance(0.45);
          } finally {
            Math.random = old;
          }
          return before.hp - __test.state().hp;
        }
        return null;
      }, bias),
    );
    await pg.close();
  }
  if (![2, 3, 4].includes(falls[0]) || falls[0] !== falls[1]) errs.push('着地の傷が違うか、落ちていない：' + falls);
  else console.log('✓ 着地の傷は同じ：' + falls);
  return [out, looks, noise];
});
const [a, b, c] = runs.map((s) => JSON.stringify(s));
let fail = false;
if (a !== b) {
  fail = true;
  const A = runs[0],
    B = runs[1];
  for (const k in A)
    if (JSON.stringify(A[k]) !== JSON.stringify(B[k]))
      console.log(`✗ 同じシードで違う：${k}\n  1回目 ${JSON.stringify(A[k]).slice(0, 300)}\n  2回目 ${JSON.stringify(B[k]).slice(0, 300)}`);
} else console.log(`✓ 同じシードで一致（ゲームの ${runs[0].time} 秒、敵 ${runs[0].monsters.length} 体）`);
if (a === c) {
  fail = true;
  console.log('✗ 違うシードなのに同じ結果（何も動いていない恐れ）');
} else console.log('✓ 違うシードでは違う結果');
if (!runs[0].monsters.length) {
  fail = true;
  console.log('✗ 敵がいない');
}
{
  const [A, B] = looks,
    empty = Object.keys(A).filter(
      (k) =>
        !A[k] ||
        (k === 'sleep' && !A[k].split(' ').some((m) => m.endsWith('1'))) || // 眠っている生き物が1体もいなければ、比べても確かめにならない
        (k === 'altar' && !A[k].includes(':rune:')) ||
        (k === 'levelup' && A[k].split(' / ').length !== 3) ||
        (k === 'summoned' && A[k].split(' ').length !== 2) ||
        (k === 'vault' && !A[k].includes(' / ')) ||
        (k === 'world' && A[k].endsWith(' 像0')),
    );
  if (empty.length) {
    fail = true;
    console.log(`✗ 遊びの中身が集まっていない：${empty.join('・')}`, A);
  }
  // 世界を組み立てる間は、見た目の乱数 を引かない（像の形は、像ごとの並びで作る）
  if (looks.some((L) => !L.world.startsWith('0回'))) {
    fail = true;
    console.log(`✗ 世界を組み立てる間に、見た目の乱数 を引いた：${looks.map((L) => L.world).join(' / ')}`);
  } else console.log(`✓ 世界を組み立てる間に、見た目の乱数 を引かない（${A.world.split(' ')[1]}）`);
  const diff = Object.keys(A).filter((k) => A[k] !== B[k]);
  if (diff.length) {
    fail = true;
    for (const k of diff) {
      // 長い物（生き物の一覧）は、初めに違う所から見せる
      const a = A[k].split(' '),
        b = B[k].split(' '),
        at = a.findIndex((x, i) => x !== b[i]),
        from = Math.max(0, at);
      console.log(
        `✗ 見た目の乱数を進めたら変わった：${k}（${from + 1} 番目の語から）\n  そのまま ${a.slice(from).join(' ').slice(0, 300)}\n  進めた後 ${b.slice(from).join(' ').slice(0, 300)}`,
      );
    }
  } else if (!empty.length)
    console.log(
      `✓ 見た目の乱数を進めても、眠っている生き物（${A.sleep.split(' ').filter((m) => m.endsWith('1')).length} 体）・祭壇の中身・レベルアップの選択肢・代わりのルーン・宝物庫の番人の場所と、生き物の形と初めの値（階の ${A.mobs.split(' ').length} 体・呼び出した2体・番人）は同じ`,
    );
}
{
  const [A, B] = noise,
    { width: W, height: H } = A.shot,
    px = pixelmatch(A.shot.data, B.shot.data, null, W, H, { threshold: 0 }),
    sa = JSON.stringify(A.state),
    sb = JSON.stringify(B.state);
  if (sa !== sb || A.log !== B.log || px) {
    fail = true;
    console.log('✗ tick の段の終わりごとに見た目の乱数を余分に引いたら変わった：');
    for (const k in A.state)
      if (JSON.stringify(A.state[k]) !== JSON.stringify(B.state[k]))
        console.log(
          `  ${k}\n    そのまま ${JSON.stringify(A.state[k]).slice(0, 300)}\n    引いた後 ${JSON.stringify(B.state[k]).slice(0, 300)}`,
        );
    if (A.log !== B.log) console.log(`  伝言\n    そのまま ${A.log.slice(-300)}\n    引いた後 ${B.log.slice(-300)}`);
    if (px) console.log(`  画面写真：${px} 画素が違う`);
  } else if (!A.state.monsters.length) {
    fail = true;
    console.log('✗ tick の段の確かめに、敵がいない');
  } else
    console.log(
      `✓ tick の段の終わりごとに見た目の乱数を余分に引いても、戦いと生き物の動き（${A.state.monsters.length} 体）・伝言・画面写真は同じ`,
    );
}
{
  const [A, , C] = noise,
    sa = JSON.stringify(A.state),
    sc = JSON.stringify(C.state);
  if (sa !== sc || A.log !== C.log) {
    fail = true;
    console.log(`✗ 段（${SKIP.join('・')}）を止めたら、ほかの段の結果が変わった：`);
    for (const k in A.state)
      if (JSON.stringify(A.state[k]) !== JSON.stringify(C.state[k]))
        console.log(
          `  ${k}\n    そのまま ${JSON.stringify(A.state[k]).slice(0, 300)}\n    止めた後 ${JSON.stringify(C.state[k]).slice(0, 300)}`,
        );
    if (A.log !== C.log) console.log(`  伝言\n    そのまま ${A.log.slice(-300)}\n    止めた後 ${C.log.slice(-300)}`);
  } else if (!pixelmatch(A.shot.data, C.shot.data, null, A.shot.width, A.shot.height, { threshold: 0 })) {
    fail = true;
    console.log(`✗ 段（${SKIP.join('・')}）を止めても、画面写真が同じ（止まっていない恐れ）`);
  } else
    console.log(
      `✓ 段（${SKIP.join('・')}）を止めても、戦いと生き物の動き（${A.state.monsters.length} 体）・伝言は同じ（画面写真は止めた分だけ違う）`,
    );
}
if (errs.length) console.log('page errors:', errs);
process.exit(fail || errs.length ? 1 : 0);
