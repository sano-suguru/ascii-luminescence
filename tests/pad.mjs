#!/usr/bin/env node
// 本物のパッドの手触りと振動は、ここでは分からない（頼んだ振動の強さと長さだけを見る）。
import { PAD, padInit } from '../tools/pad.mjs';
import { withBrowser, newPage, openTest, advance, frames, nearAltar } from './lib.mjs';

const errs = [];
await withBrowser(async ({ browser, base }) => {
  const pg = await newPage(browser, errs, { still: true, hud: true });
  await pg.addInitScript(padInit);
  await openTest(pg, base, 'save=1');
  const E = (f, a) => pg.evaluate(f, a),
    is = (ok, what) => {
      if (!ok) errs.push(what);
    },
    set = (k, v) => E(([i, v]) => window.__pad.set(i, v), [PAD[k], v]),
    press = async (...ks) => {
      for (const k of ks) {
        await set(k, 1);
        await advance(pg, 0.06);
        await set(k, 0);
        await advance(pg, 0.06);
      }
    },
    stick = (side, x, y) => E(([at, x, y]) => window.__pad.axes(at, x, y), [side === 'R' ? 2 : 0, x, y]),
    picked = () => E(() => document.querySelector('.padsel')?.textContent.trim() ?? ''),
    text = (sel) => E((s) => document.querySelector(s)?.textContent ?? '', sel),
    open = (id, cls = 'show') => E(([id, c]) => document.getElementById(id).classList.contains(c), [id, cls]),
    /** 文字に what を含む物が選ばれるまで、目で見て寄っていくように、行を合わせてから横に動かす（多くても n 回） */
    find = async (what, n = 40) => {
      for (let i = 0; i < n; i++) {
        const dir = await E((w) => {
          const cur = document.querySelector('.padsel'),
            to = [...document.querySelectorAll('button,a,input')].find((b) => b.offsetParent && b.textContent.includes(w));
          if (!cur || !to) return cur ? '物が無い' : '印が無い';
          if (cur === to) return '';
          const p = cur.getBoundingClientRect(),
            q = to.getBoundingClientRect(),
            dy = q.top + q.height / 2 - p.top - p.height / 2;
          if (Math.abs(dy) > 7) return dy > 0 ? 'DOWN' : 'UP';
          return q.left > p.left ? 'RIGHT' : 'LEFT';
        }, what);
        if (!dir) return true;
        if (!(dir in PAD)) {
          errs.push(`${what} を選べない（${dir}）`);
          return false;
        }
        await press(dir);
      }
      errs.push(`${what} まで、十字キーだけで行けない（今は「${await picked()}」）`);
      return false;
    };

  // ---- タイトル
  console.log('■ タイトル');
  is((await text('#intropanel')).includes('[WASD]'), 'タイトル：パッドに触る前の操作の一覧が、キーボードでない');
  await press('UP');
  is((await text('#intropanel')).includes('[左スティック]'), 'タイトル：パッドを押しても、操作の一覧がパッドにならない');
  is(await E(() => getComputedStyle(document.body).cursor === 'none'), 'タイトル：パッドで遊んでいるのに、マウスの矢印が消えない');
  // シードを、パッドだけで打つ（上で数を変え、右で桁を足す）
  for (let i = 0; i < 20 && !(await E(() => document.querySelector('.padsel')?.id === 'seedIn')); i++) await press('UP');
  await press('A', 'UP', 'UP', 'RIGHT', 'UP', 'RIGHT', 'DOWN', 'A');
  is(
    (await E(() => document.getElementById('seedIn').value)) === '219',
    `タイトル：シードを打てない（${await E(() => document.getElementById('seedIn').value)}）`,
  );
  // 設定：左右で段が変わり、開き直しても残る
  await find('[ 設定 ]');
  await press('A');
  is((await text('#intropanel')).includes('振動'), 'タイトル：設定に、パッドの設定が出ない');
  await find('振動');
  const was = await picked();
  await press('LEFT');
  is(was !== (await picked()) && (await picked()).includes('弱い'), `設定：左で振動の段が下がらない（${was} → ${await picked()}）`);
  is((await E(() => localStorage.getItem('al_padrumble'))) === '1', '設定：振動の段が残らない');
  await press('RIGHT', 'B');
  is((await picked()) === '[ 設定 ]', `設定：戻った時に、設定が選ばれていない（${await picked()}）`);
  // 解放へ行って戻る
  await find('[ 解放 ]');
  await press('A');
  is((await text('#intropanel')).includes('伝承を使って'), 'タイトル：解放の画面が開かない');
  await press('B');
  is((await picked()) === '[ 解放 ]', '解放：B で戻らない');
  // ライセンス：一覧から本文へ、めくって、B で一覧、もう一度 B でタイトル
  await find('[ ライセンス ]');
  await press('A');
  for (let i = 0; i < 50 && !(await text('#intropanel')).includes('three.js'); i++) await new Promise((r) => setTimeout(r, 100));
  // 一覧は読み終わった時に描き直される。印は次のコマで付け直されるので、1コマ進めてから探す
  await frames(pg, 2);
  await find('Noto Sans Runic');
  await press('A', 'A');
  is(
    (await text('#intropanel')).includes('2 / ') && (await picked()).includes('次へ'),
    `ライセンス：本文を開いて、めくれない（${await picked()}）`,
  );
  await press('B');
  is((await picked()).includes('Noto Sans Runic'), `ライセンス：B で一覧に戻らない（${await picked()}）`);
  await press('B');
  is((await picked()) === '[ ライセンス ]', `ライセンス：B でタイトルに戻らない（${await picked()}）`);
  // パッドの後、画面を指で押した最初の1回も効く（押した瞬間に文言を描き直すと、押したボタンが入れ替わって click が消える）
  await E(() => {
    const b = document.getElementById('unlockB'),
      o = { pointerId: 9, pointerType: 'touch', isPrimary: true, bubbles: true };
    b.dispatchEvent(new PointerEvent('pointerdown', o));
    b.dispatchEvent(new PointerEvent('pointerup', o));
    if (b.isConnected) b.click();
  });
  is((await text('#intropanel')).includes('伝承を使って'), 'タイトル：パッドの後、指の最初の1回が効かない');
  is(await E(() => document.body.classList.contains('touch')), 'タイトル：指で押しても、指の遊び方にならない');
  await press('B', 'B');
  // 図鑑
  await find('[ 図鑑 ]');
  await press('A');
  await advance(pg, 0.3);
  is(await open('gal'), '図鑑が開かない');
  is((await text('#gal')).includes('右スティックで回す'), '図鑑：操作の書き方が、パッドでない');
  await press('RIGHT');
  await stick('R', 1, 0);
  await advance(pg, 0.3);
  await stick('R', 0, 0);
  await press('B');
  await advance(pg, 0.3);
  is(!(await open('gal')), '図鑑：B で戻らない');

  // ---- 試しの間：武器とルーンを付け替える
  console.log('■ 試しの間と装備の画面');
  await find('試しの間');
  await press('A');
  await advance(pg, 1);
  await press('Y');
  is(await open('pack'), '装備の画面が、Y で開かない');
  const bag = () => E(() => document.querySelectorAll('#pack [data-b]').length);
  is((await bag()) > 0, '装備の画面：袋に何も無い（テストの前提が崩れた）');
  // 袋の火のルーンを選ぶと、選ぶ所がはめられる枠へ移り、決定ではまる
  const fire = await E(() => [...document.querySelectorAll('#pack [data-b]')].findIndex((b) => b.textContent.includes('ᚲ 火')));
  is(fire >= 0, '装備の画面：袋に火のルーンが無い（テストの前提が崩れた）');
  await find('ᚲ 火');
  is((await text('#pack')).includes('火'), '装備の画面：選んだルーンの説明が出ない');
  await press('A');
  is(await E(() => document.querySelector('.padsel')?.dataset.s !== undefined), '装備の画面：ルーンを選んでも、はめられる枠へ移らない');
  const slot = await E(() => ({ ...document.querySelector('.padsel').dataset }));
  await press('A');
  is(
    await E((d) => document.querySelector(`#pack [data-h="${d.h}"][data-s="${d.s}"]`).textContent.includes('ᚲ 火'), slot),
    '装備の画面：決定しても、枠にはまらない',
  );
  is((await picked()).includes('ᛁ 氷'), `装備の画面：はめた後、袋の続きに戻らない（${await picked()}）`);
  // X で自動ではめる・B で取り消してから閉じる
  await find('ᛁ 氷');
  await press('X');
  await press('A');
  is(await E(() => !!document.querySelector('#pack .sel')), '装備の画面：A で選べない');
  await press('B');
  is((await open('pack')) && !(await E(() => document.querySelector('#pack .sel'))), '装備の画面：1回目の B で、選んだ物を取り消さない');
  await press('B');
  is(!(await open('pack')), '装備の画面：2回目の B で閉じない');

  // ---- メニューからタイトルへ
  await press('START');
  is((await open('menu')) && (await picked()) === '探索を続ける', `メニューが START で開かない（選んでいるのは「${await picked()}」）`);
  await find('操作の案内');
  await press('A');
  is((await text('#menu')).includes('左手と右手') && !(await text('#menu')).includes('WASD'), 'メニュー：操作の案内が、パッドの説明でない');
  await press('B');
  is((await picked()) === '操作の案内', 'メニュー：B で一覧に戻らない');
  await find('タイトルに戻る');
  await press('A');
  await advance(pg, 0.5);

  // ---- 迷宮
  console.log('■ 迷宮');
  is((await picked()).includes('迷宮に入る'), `タイトルに戻った時、［迷宮に入る］が選ばれていない（${await picked()}）`);
  await press('A');
  await advance(pg, 1);
  is(await E(() => document.body.classList.contains('started')), '迷宮に入れない');
  await E(() => (dbg.god(true), __test.clearAll()));
  const st = () => E(() => __test.state()),
    me = async () => {
      const s = await st();
      return { x: s.pos[0], z: s.pos[1], yaw: s.yaw };
    };
  // 歩く：倒し具合が速さになる。押し込むと走る
  const walk = async (y, run = false) => {
    const a = await me();
    await stick('L', 0, y);
    if (run) {
      await set('L3', 1);
      await advance(pg, 0.05);
      await set('L3', 0);
    }
    await advance(pg, 0.5);
    await stick('L', 0, 0);
    const b = await me();
    await advance(pg, 0.5);
    return Math.hypot(b.x - a.x, b.z - a.z);
  };
  const half = await walk(-0.5),
    full = await walk(1),
    ran = await walk(-1, true);
  is(
    half > 0.2 && full > half * 1.4 && ran > full * 1.3,
    `歩く：倒し具合と走りで速さが変わらない（半分 ${half.toFixed(2)}・いっぱい ${full.toFixed(2)}・走り ${ran.toFixed(2)}）`,
  );
  // 見回す：少し倒すとゆっくり、遊びの中では動かない
  const turn = async (x) => {
    const a = (await me()).yaw;
    await stick('R', x, 0);
    await advance(pg, 0.1);
    await stick('R', 0, 0);
    await frames(pg, 1);
    return a - (await me()).yaw;
  };
  const still = await turn(0.1),
    slow = await turn(0.45),
    fast = await turn(1);
  is(still === 0 && slow > 0.005 && fast > slow * 3, `見回す：遊び ${still}・少し ${slow}・いっぱい ${fast}`);
  // 転がる
  await press('LB');
  is((await st()).roll, '転がる：LB で転がらない');
  await advance(pg, 1.5);

  // 溜めて放つ：右の引き金を引いて溜め、離し始めた時に放つ。溜めている間に左を引いておくと、右を放った後に左が続く
  await E(() => (__test.equip('L', 'orb'), __test.equip('R', 'orb')));
  await set('RT', 1);
  await advance(pg, 0.1);
  is((await st()).cast?.h === 'R', '詠唱：右の引き金で、右手が溜め始めない');
  for (let i = 0; i < 60 && !(await st()).cast?.full; i++) await advance(pg, 0.05);
  is((await st()).cast?.full, '詠唱：溜めきらない');
  await set('LT', 1);
  await advance(pg, 0.05);
  const both = await st();
  is(
    both.cast?.h === 'R' && both.want === 'L',
    `詠唱：右を溜めている間に引いた左が、待っていない（${JSON.stringify([both.cast, both.want])}）`,
  );
  await set('RT', 0.6);
  await advance(pg, 0.04);
  is((await st()).recover > 0, '詠唱：引き金を離し始めた時に放たない');
  await advance(pg, 1);
  is((await st()).cast?.h === 'L', '詠唱：右を放った後、引いたままの左が溜め始めない');
  await set('RT', 0);
  await set('LT', 0);
  await advance(pg, 0.5);
  is(await E(() => window.__pad.rumbles.some((r) => r.weakMagnitude > 0.8)), '振動：溜めきった時に、はっきり震えない');

  // 放った直後に両方を引いても、右を放った後に左が続く
  await set('RT', 1);
  for (let i = 0; i < 60 && !(await st()).cast?.full; i++) await advance(pg, 0.05);
  await set('RT', 0);
  await advance(pg, 0.04);
  await set('RT', 1);
  await set('LT', 1);
  for (let i = 0; i < 80 && !(await st()).cast?.full; i++) await advance(pg, 0.05);
  const first = (await st()).cast?.h,
    other = first === 'R' ? 'L' : 'R';
  await set(`${first}T`, 0);
  await advance(pg, 1);
  is((await st()).cast?.h === other, `詠唱：立ち直りの間に両方を引くと、後の手が忘れられる（先 ${first}・後 ${(await st()).cast?.h}）`);
  // 溜めたままメニューを開き、そこで離したら、放たずに散る
  for (let i = 0; i < 60 && !(await st()).cast?.full; i++) await advance(pg, 0.05);
  await press('START');
  await set(`${other}T`, 0);
  await advance(pg, 0.1);
  is((await open('menu')) && !(await st()).cast && !((await st()).recover > 0), 'メニュー：止まっている間に引き金を離すと、放ってしまう');
  await press('B');
  await advance(pg, 0.5);
  // 階を移る間に引いた引き金は、着いた後に溜め始める
  await E(() => dbg.to('stairs'));
  for (let i = 0; i < 40 && !(await st()).trans; i++) {
    await stick('L', 0, -1);
    await advance(pg, 0.1);
  }
  await stick('L', 0, 0);
  const going = !!(await st()).trans;
  await set('RT', 1);
  await advance(pg, 5);
  if (going) is((await st()).depth === 2 && (await st()).cast?.h === 'R', '詠唱：階を移る間に引いた引き金が、着いた後に溜め始めない');
  else errs.push('階段で下りられない（テストの前提が崩れた）');
  await set('RT', 0);
  await advance(pg, 1);
  await E(() => __test.clearAll());

  // ---- レベルアップと祭壇
  console.log('■ レベルアップ・祭壇・結果');
  await E(() => dbg.exp(60));
  await advance(pg, 0.2);
  is(await open('altarp', 'open'), 'レベルアップの画面が開かない（テストの前提が崩れた）');
  is((await text('#altarp')).includes('A で決める'), 'レベルアップ：操作の書き方が、パッドでない');
  await press('A');
  is(await open('altarp', 'open'), 'レベルアップ：開いた直後の A で決まってしまう');
  await advance(pg, 0.6);
  await press('DOWN');
  // どれも選んでいない時の1行目は「名前：効き目」、選んだ時の1行目は名前だけ
  is(!(await text('#altarp .ldet')).includes('：'), 'レベルアップ：選んだ物の詳しい説明が出ない');
  for (let i = 0; i < 6 && (await open('altarp', 'open')); i++) {
    await press('A');
    await advance(pg, 0.6);
  }
  is(!(await open('altarp', 'open')), 'レベルアップ：A で決まらない');
  await nearAltar(pg);
  await advance(pg, 0.6);
  if (await open('altarp', 'open')) {
    await press('B');
    is(!(await open('altarp', 'open')), '祭壇：B で閉じない');
  } else errs.push('祭壇の画面が開かない（テストの前提が崩れた）');

  // ---- 遊ぶ物の切り替えと、外れた時
  await pg.mouse.move(300, 300);
  await pg.mouse.move(420, 380, { steps: 4 });
  is(!(await E(() => document.body.classList.contains('pad'))), 'マウスを動かしても、マウスの遊び方に戻らない');
  // パッドの後、キーボードで歩ける（祭壇から離れた所で。近いと、また開いて止まる）
  await E(() => (dbg.go(3), __test.clearAll()));
  await advance(pg, 3);
  const from = await me();
  await pg.keyboard.down('KeyS');
  await advance(pg, 0.5);
  await pg.keyboard.up('KeyS');
  await pg.keyboard.down('KeyW');
  await advance(pg, 0.8);
  await pg.keyboard.up('KeyW');
  const to = await me();
  is(Math.hypot(to.x - from.x, to.z - from.z) > 0.2, 'パッドの後、キーボードで歩けない');
  await press('RB');
  is(await E(() => document.body.classList.contains('pad')), 'パッドを押しても、パッドの遊び方にならない');
  // 同じ操作を出すパッドが2つ見えても、押しっぱなしのボタンは1回だけ
  await E(() => {
    const get = navigator.getGamepads.bind(navigator);
    window.__one = get;
    const value = () => {
      const [p] = get();
      return p ? [p, { index: 1, connected: true, mapping: 'standard', id: p.id, axes: p.axes, buttons: p.buttons }] : [];
    };
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value });
  });
  await set('START', 1);
  const flips = [];
  for (let i = 0; i < 5; i++) {
    await frames(pg, 1);
    flips.push(await open('menu'));
  }
  is(flips.every(Boolean), `パッドが2つ見えると、START を押したままでメニューが開け閉めを繰り返す（${flips.join()}）`);
  await set('START', 0);
  await E(() => void Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: window.__one }));
  await press('B');
  await E(() => window.__pad.connect(false));
  await advance(pg, 0.1);
  is(await open('menu'), 'パッドが外れても、止まらない');
  await E(() => window.__pad.connect(true));
  await press('B');
  is(!(await open('menu')), 'つなぎ直した後、B でメニューが閉じない');

  // ---- 死んだ時の結果：開いた直後の A では進まず、少し後の A で新しい探索へ
  // 走って視点を下げたまま倒れても、遺品の間で選択が回ったり死因が隠れたりしない。
  await stick('L', 0, -1);
  await stick('R', 0, 1);
  await advance(pg, 0.08);
  await E(() => (dbg.god(false), dbg.hurt(9999)));
  await advance(pg, 0.2);
  is(await open('death'), '結果の画面が出ない（テストの前提が崩れた）');
  is((await text('#newRunB')).includes('[A]'), `結果：ボタンの表示がパッドでない（${await text('#newRunB')}）`);
  await press('A');
  await advance(pg, 0.8);
  is(await open('death'), '結果：出た直後の A で、読む前に閉じてしまう');
  is(await E(() => document.querySelector('#death .padsel')?.id === 'newRunB'), '結果：走る入力だけで遺品へ移る');
  is(await E(() => document.getElementById('death').scrollTop === 0), '結果：視点を動かしていると死因が隠れる');
  await stick('R', 0, 0);
  await stick('L', 0, 0);
  await advance(pg, 0.07);
  await stick('L', 1, 0);
  await advance(pg, 0.07);
  is(await E(() => document.querySelector('#death .padsel')?.id === 'toTitleB'), '結果：中央に戻した後もスティックが効かない');
  await stick('L', 0, 0);
  await press('LEFT');
  await press('A');
  await advance(pg, 2.5);
  is(!(await open('death')) && !(await st()).dead, '結果：A で新しい探索が始まらない');
  await pg.close();
}).catch((e) => errs.push(`途中で止まった：${String(e).slice(0, 400)}`));
if (errs.length) {
  console.error('失敗：\n' + errs.join('\n'));
  process.exit(1);
}
console.log('OK');
