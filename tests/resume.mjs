#!/usr/bin/env node
// 通常のテストは、次に開くタイトル画面に影響しないように途中保存を切っている。
import { decode } from '../src/lib/save.ts';
import { withBrowser, newPage, openTest, advance } from './lib.mjs';

const errs = [];
const Q0 = 'save=1&seed=202&depth=1',
  Q = 'save=1';
/** ページの保存してある探索（無ければ null） */
const runOf = async (pg) => {
  const v = decode(await pg.evaluate(() => localStorage.getItem('al_run')));
  return v && typeof v === 'object' ? v : null;
};
const click = (pg, id) => pg.evaluate((id) => document.getElementById(id)?.click(), id);
const has = (pg, id) => pg.evaluate((id) => !!document.getElementById(id), id);
const st = (pg) => pg.evaluate(() => __test.state());

await withBrowser(async ({ browser, base }) => {
  const pg = await newPage(browser, errs);
  await openTest(pg, base, Q);
  if (await has(pg, 'cont')) errs.push('1：保存が無いのに、タイトルに［続きから］が出た');
  await openTest(pg, base, Q0);
  await advance(pg, 2);
  const s0 = await st(pg),
    r0 = await runOf(pg);
  if (!s0.started) errs.push('1：迷宮に入らない（テストの前提が崩れた）');
  if (!r0) errs.push('1：迷宮に入っても、保存が書かれない');
  // 傷を受け、初めからいた生き物を1体倒し、入り口から離れる
  const n0 = s0.monsters.length;
  await pg.evaluate(() => {
    dbg.god(false);
    dbg.hurt(7);
    dbg.kill('near');
  });
  await advance(pg, 0.5);
  await pg.evaluate(() => dbg.step(__test.state().pos[0] + 2, __test.state().pos[1]));
  await advance(pg, 0.5);
  const s1 = await st(pg),
    r1 = await runOf(pg);
  if (s1.monsters.length !== n0 - 1) errs.push(`1：生き物を1体倒せていない（${n0} → ${s1.monsters.length}。テストの前提が崩れた）`);
  if (!r1 || Math.abs(r1.hp - s1.hp) > 1e-6) errs.push(`1：傷を受けた後の体力が、保存に書かれない（体力 ${s1.hp}・保存 ${r1?.hp}）`);
  if (!r1 || r1.rs.slain.length !== 1) errs.push(`1：倒した生き物が、保存に書かれない（${JSON.stringify(r1?.rs.slain)}）`);

  // 2. 中断してタイトルへ
  await pg.keyboard.press('Escape');
  await advance(pg, 0.1);
  const label = await pg.evaluate(() => document.querySelector('#menu button[data-k="title"]')?.textContent ?? '');
  if (!label.includes('中断してタイトルへ')) errs.push(`2：メニューに［中断してタイトルへ］が無い（${label}）`);
  await pg.evaluate(() => document.querySelector('#menu button[data-k="title"]')?.click());
  await advance(pg, 0.5);
  const s3 = await st(pg),
    r3 = await runOf(pg);
  if (s3.started) errs.push('2：［中断してタイトルへ］を1回押しても、タイトルへ戻らない');
  if (!r3 || r3.rid !== r1?.rid) errs.push('2：中断したら、保存が消えた');
  if (!(await has(pg, 'cont'))) errs.push('2：中断した後のタイトルに［続きから］が出ない');
  const where = await pg.evaluate(() => document.getElementById('cont')?.nextElementSibling?.textContent ?? '');
  if (!where.includes('深度1')) errs.push(`2：［続きから］の横に、保存した場所が出ない（${where}）`);

  // 読み直して、続きから
  await openTest(pg, base, Q);
  if (!(await has(pg, 'cont'))) errs.push('2：読み直しても、タイトルに［続きから］が出ない');
  await click(pg, 'cont');
  await advance(pg, 2);
  const s2 = await st(pg),
    r2 = await runOf(pg);
  if (!s2.started) errs.push('2：［続きから］で始まらない');
  if (s2.seed !== s1.seed || s2.depth !== s1.depth)
    errs.push(`1：続きの探索が違う（シード ${s1.seed} → ${s2.seed}・深さ ${s1.depth} → ${s2.depth}）`);
  if (Math.abs(s2.hp - s1.hp) > 1e-6) errs.push(`1：続きから遊ぶと、体力が戻った（${s1.hp} → ${s2.hp}）`);
  if (s2.monsters.length !== s1.monsters.length)
    errs.push(`1：倒した生き物が、続きの階にまたいる（生き物 ${s1.monsters.length} → ${s2.monsters.length}）`);
  if (JSON.stringify(s2.pos) !== JSON.stringify(s0.pos))
    errs.push(`1：続きから遊ぶと、階の入り口に戻らない（入り口 ${s0.pos}・続き ${s2.pos}）`);
  if (!r2 || r2.stats.kills !== r1?.stats.kills || r2.rid !== r1?.rid)
    errs.push(
      `1：続きから遊ぶと、倒した数か探索の番号が変わった（${JSON.stringify([r1?.stats.kills, r1?.rid])} → ${JSON.stringify([r2?.stats.kills, r2?.rid])}）`,
    );

  // 3. 保存がある時の［迷宮に入る］（もう一度中断して、タイトルから）
  await pg.keyboard.press('Escape');
  await advance(pg, 0.1);
  await pg.evaluate(() => document.querySelector('#menu button[data-k="title"]')?.click());
  await advance(pg, 0.5);
  await click(pg, 'enter');
  await advance(pg, 0.1);
  const armed = await pg.evaluate(() => document.getElementById('enter')?.textContent ?? '');
  if ((await st(pg)).started) errs.push('3：保存がある時に［迷宮に入る］を1回押しただけで、始まった');
  if (!armed.includes('捨てて')) errs.push(`3：1回押した後に、確かめる言葉が出ない（${armed}）`);
  if (!(await runOf(pg))) errs.push('3：1回押しただけで、保存が消えた');
  await click(pg, 'enter');
  await advance(pg, 1);
  const s4 = await st(pg),
    r4 = await runOf(pg);
  if (!s4.started) errs.push('3：もう一度押しても、始まらない');
  if (!r4 || r4.rid === r2?.rid) errs.push(`3：新しい探索なのに、前の保存が残っている（番号 ${r2?.rid} → ${r4?.rid}）`);

  // 4. 倒れると、保存が消える
  await pg.evaluate(() => {
    dbg.god(false);
    dbg.hurt(999);
  });
  await advance(pg, 0.5);
  if (!(await st(pg)).dead) errs.push('4：倒れない（テストの前提が崩れた）');
  if (await runOf(pg)) errs.push('4：倒れても、保存が消えない');
  await openTest(pg, base, Q);
  if (await has(pg, 'cont')) errs.push('4：倒れた後に読み直すと、［続きから］が出た');
  await pg.close();

  // 5. 遊んでいる間に増えた物（主が落とした祭壇・空の枠・伝説の物、枠を選ぶ祭壇）は、続きから遊んでも残る
  const p5 = await newPage(browser, errs);
  await openTest(p5, base, 'save=1&seed=202&depth=1');
  await advance(p5, 2);
  const fromUrl = Object.values((await runOf(p5))?.rs?.lanterns ?? {}).find((o) => o.region === 'maze');
  // 伝説の物を持つ主の支道を探す（どの支道に伝説の物があるかは、探索のシードで決まる）。倒して、空の枠を拾う
  const br = await p5.evaluate(() => {
    for (const k of ['crypt', 'lair', 'sunken', 'nest', 'snake']) {
      dbg.branch(k, 2);
      if (!dbg.info().lord) continue;
      dbg.kill('lord');
      if (dbg.items().some((o) => o.kind === 'legend')) {
        dbg.give('slot');
        return k;
      }
    }
    return null;
  });
  if (!br) errs.push('5：伝説の物を落とす主が見つからない（テストの前提が崩れた）');
  await advance(p5, 0.5);
  const items0 = await p5.evaluate(() => JSON.stringify(dbg.items()));
  for (const [what, ok] of [
    ['伝説の物', items0.includes('"kind":"legend"')],
    ['空の枠', items0.includes('"kind":"slot"')],
    ['主の祭壇', items0.includes('"lord":true')],
    ['枠を選ぶ祭壇', items0.includes('"opt":"open"')],
  ])
    if (!ok) errs.push(`5：主を倒して枠を拾っても、${what}が出ない（テストの前提が崩れた）`);
  await p5.keyboard.press('Escape');
  await advance(p5, 0.1);
  await p5.evaluate(() => document.querySelector('#menu button[data-k="title"]')?.click());
  await advance(p5, 0.5);
  await openTest(p5, base, Q);
  await click(p5, 'cont');
  await advance(p5, 2);
  const items1 = await p5.evaluate(() => JSON.stringify(dbg.items()));
  if (items1 !== items0) errs.push(`5：続きから遊ぶと、階の物が変わった\n  前：${items0}\n  後：${items1}`);
  if (await p5.evaluate(() => dbg.info().lord)) errs.push('5：倒した主が、続きの階にまたいる');

  // 6. 拾わずに上り階段で戻り、また降りる（枠を選ぶ祭壇は、離れた時に片付く）
  const want6 = JSON.stringify(JSON.parse(items0).filter((o) => o.opt !== 'open'));
  /** 上り階段（up）か下り階段を踏んで、次の階に着くまで進める（着いた場所の名前を返す。階段が無い・着かない時は null） */
  const take = async (pg, up) => {
    // 枠を選ぶ祭壇のそばでは、祭壇の画面が開いてゲームが止まるので、閉じてから
    if (await pg.evaluate(() => !!document.getElementById('altarp')?.classList.contains('open'))) {
      await pg.keyboard.press('Escape');
      await advance(pg, 0.1);
    }
    return pg.evaluate((up) => {
      dbg.god(true);
      const from = __test.state().place,
        p = up ? dbg.info().upPos : dbg.info().stairsPos;
      if (!p) return null;
      // 階段で着いた所では、その階段から一度離れるまで踏んでも進まないので、入り口へ離れてから
      const s0 = dbg.info().startPos;
      if (s0) dbg.step(s0[0], s0[1]);
      __test.advance(0.2);
      // 下り階段の番人がいると封じられて降りられないので、階段のそばの生き物を除く
      if (!up) {
        dbg.to('stairs');
        dbg.clear();
      }
      dbg.step(p[0], p[1]);
      for (let k = 0; k < 40 && __test.state().place === from; k++) __test.advance(0.2);
      __test.advance(2);
      return __test.state().place === from ? null : __test.state().place;
    }, up);
  };
  const at6 = await p5.evaluate(() => __test.state().place);
  /** 開いた枠の数（両手の枠と、体の枠） */
  const opened = async (pg) => {
    const r = await runOf(pg);
    return r ? (r.hands.L.slotN || 2) + (r.hands.R.slotN || 2) + r.rs.bodyOpen : NaN;
  };
  const open0 = await opened(p5);
  if (!(await take(p5, true))) errs.push('6：上り階段で戻れない（テストの前提が崩れた）');
  else if ((await opened(p5)) !== open0 + 1) errs.push(`6：枠を選ぶ祭壇から離れても、枠が1つ開かない（${open0} → ${await opened(p5)}）`);
  if (!(await take(p5, false))) errs.push('6：上り階段で戻った後に、また降りられない（テストの前提が崩れた）');
  else {
    if ((await p5.evaluate(() => __test.state().place)) !== at6)
      errs.push('6：また降りた先が、主を倒した階ではない（テストの前提が崩れた）');
    const items2 = await p5.evaluate(() => JSON.stringify(dbg.items()));
    if (items2 !== want6) errs.push(`6：上り階段で戻ってまた降りると、階の物が変わった\n  前：${want6}\n  後：${items2}`);
  }
  // 上の階で中断して続けてから降りる
  if (!(await take(p5, true))) errs.push('6：もう一度上り階段で戻れない（テストの前提が崩れた）');
  else {
    await p5.keyboard.press('Escape');
    await advance(p5, 0.1);
    await p5.evaluate(() => document.querySelector('#menu button[data-k="title"]')?.click());
    await advance(p5, 0.5);
    await openTest(p5, base, Q);
    await click(p5, 'cont');
    await advance(p5, 2);
    if (!(await take(p5, false))) errs.push('6：続きから遊んだ後に、降りられない（テストの前提が崩れた）');
    else {
      const items3 = await p5.evaluate(() => JSON.stringify(dbg.items()));
      if (items3 !== want6) errs.push(`6：上の階で中断して続けてから降りると、階の物が変わった\n  前：${want6}\n  後：${items3}`);
    }
  }
  await p5.close();

  // 7. 枠を選ぶ祭壇の組を選ばずに、もう1つ空の枠を拾ってから、上り階段で離れる
  const p7 = await newPage(browser, errs);
  await openTest(p7, base, Q0);
  await advance(p7, 2);
  const br7 = await p7.evaluate(() => {
    for (const k of ['crypt', 'lair', 'sunken', 'nest', 'snake']) {
      dbg.branch(k, 2);
      if (dbg.info().lord) return k;
    }
    return null;
  });
  if (!br7) errs.push('7：主のいる支道が見つからない（テストの前提が崩れた）');
  else {
    await advance(p7, 0.5);
    const open7 = await opened(p7);
    const opts7 = await p7.evaluate(() => {
      // 入り口のマスに祭壇を置くと、階段へ向かう途中で祭壇の画面が開き直して止まるので、主のいた所で拾う
      dbg.to('lord');
      dbg.kill('lord');
      __test.advance(0.2);
      const n = () => dbg.items().filter((o) => o.opt === 'open').length;
      dbg.give('slot');
      const a = n();
      dbg.give('slot');
      return [a, n()];
    });
    if (opts7[0] < 2) errs.push(`7：空の枠を拾っても、枠を選ぶ祭壇が出ない（テストの前提が崩れた。選択肢 ${opts7[0]}）`);
    // 1組の選択肢は、右手・左手・身の護符の3つまで
    else if (opts7[1] > 3) errs.push(`7：選ばずにもう1つ空の枠を拾うと、枠を選ぶ祭壇の組が2つ残った（選択肢 ${opts7[0]} → ${opts7[1]}）`);
    if (!(await take(p7, true))) errs.push('7：上り階段で戻れない（テストの前提が崩れた）');
    else if ((await opened(p7)) !== open7 + 2)
      errs.push(`7：空の枠を2つ拾い、どちらも選ばずに離れても、枠が2つ開かない（${open7} → ${await opened(p7)}）`);
  }
  await p7.close();

  // 8. タイトルの裏で先に用意した地形から普通に出発する。灯籠を選び、1回限りの加護を使う。
  const p8 = await newPage(browser, errs, { width: 640, height: 360, locale: 'en-US' });
  await openTest(p8, base, 'save=1&seed=202');
  await click(p8, 'enter');
  await advance(p8, 1);
  const floor = async () => Object.values((await runOf(p8))?.rs?.lanterns ?? {}).find((o) => o.region === 'maze');
  const original = await floor(),
    warden = original?.stands.find((o) => o.light === 'stone');
  if (JSON.stringify(fromUrl?.stands) !== JSON.stringify(original?.stands))
    errs.push('8：同じシードでも階指定と通常開始で灯籠の場所や加護が違う');
  if (!warden || original.stands.length !== 2) errs.push('8：石の迷宮の灯籠が2つない');
  else {
    const touch = async (i) => {
      await p8.evaluate((i) => {
        const c = __test.cell(i);
        dbg.step(c.x, c.z);
      }, i);
      await advance(p8, 0.2);
    };
    await p8.evaluate(() => __test.clearAll());
    await touch(warden.i);
    const chosen = await floor();
    const shown = await p8.evaluate(() => document.getElementById('status').textContent);
    if (chosen.chosen !== 'stone' || chosen.spent || !shown.includes('Warden')) errs.push('8：選んだ灯を保存し、英語で表示できていない');
    const hp = (await st(p8)).hp;
    await p8.evaluate(() => dbg.hurt(8));
    await advance(p8, 0.1);
    if ((await st(p8)).hp !== hp - 4 || !(await floor()).spent) errs.push('8：最初の8の傷が4にならない');
    await p8.keyboard.press('Escape');
    await advance(p8, 0.1);
    await p8.evaluate(() => document.querySelector('#menu button[data-k="title"]').click());
    await openTest(p8, base, Q);
    await click(p8, 'cont');
    await advance(p8, 0.8);
    await p8.evaluate(() => __test.clearAll());
    await touch(original.stands.find((o) => o !== warden).i);
    const after = await floor();
    if (!after?.spent || after.chosen !== 'stone' || JSON.stringify(after.stands) !== JSON.stringify(original.stands))
      errs.push('8：再開後に選んだ灯や場所が変わった');
    await p8.evaluate(() => dbg.hurt(8));
    await advance(p8, 0.1);
    if ((await st(p8)).hp !== hp - 12) errs.push('8：使った加護が復活した');
  }
  await p8.close();
});

if (errs.length) {
  console.error('失敗：\n' + errs.join('\n'));
  process.exit(1);
}
console.log('page errors: none');
console.log('続きから・中断・新しく入る時の確かめ・倒れた時に消す：OK');
