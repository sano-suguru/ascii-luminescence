// レベルアップ・祭壇・メニューのパネル（src/lib/panels.ts・src/lib/menu.ts）と命の一歩 updateLife（src/lib/combat.ts）の単体テスト。
// 指紋は、panels-cases.mjs の場合の結果。今の動き（魔導書の印は操作の案内・年代記で閉じる。レベルアップの説明は5行）の値。
// 場合は、新しい関数をわざと1か所変える（護符を選ぶ割合・開いてすぐのクリックを選ばない間・祭壇が開く距離・確かめ待ちが戻る間・タイトルに戻る深さ・閉じた祭壇の記録・
// 傷の光りが薄まる速さ）と、違いが出ることを確かめてある。
// 動きを意図して変えた時は、変わり方を確かめてから作り直す（何が変わったかは、コミットと PR に書く）。
// 階は Node で本物の迷宮を生成するので、迷宮の生成を変えると、この指紋も変わる（その時は generate.test.ts の指紋と一緒に作り直す）。
// テストを .mjs で書くのは、偽の画面の部品を、本物の型に合わせられないため。
import { describe, expect, it, vi } from 'vitest';
import { adv, here, ui } from '../../src/lib/state.ts';
import { fnv } from './fight-cases.mjs';
import { NAMES, panelCases, panelDom, panelText } from './panels-cases.mjs';
import { swapGlobals } from './ui-cases.mjs';
import { caseOut } from './case-out.mjs';

// ここで確かめない重い処理は、呼んだ時の記録だけ取る（新しい階・新しい探索・装備の画面の開け閉め・タイトルの描き直し）
const mocked = vi.hoisted(() => []);
vi.mock('../../src/lib/levels.ts', async (orig) => {
  const { here, adv, ui: u } = await import('../../src/lib/state.ts');
  return {
    ...(await orig()),
    newLevel: () => mocked.push(['newLevel', here.depth, adv.runSeed, u.started]),
    newRun: () => mocked.push(['newRun', here.depth, u.started]),
  };
});
vi.mock('../../src/lib/intro.ts', async (orig) => ({
  ...(await orig()),
  redrawIntroLater: () => mocked.push(['redrawIntroLater']),
}));
// 言葉の設定は、変えない（場合の書き出しを、日本語のまま比べる。英語は lang.test.ts と tests/english.mjs が確かめる）
vi.mock('../../src/lib/lang.ts', async (orig) => ({ ...(await orig()), stepLang: (dir) => mocked.push(['stepLang', dir]) }));
// 文字の大きさは、本物の画面の部品とキャンバスを変える（ブラウザの tests/text.mjs が確かめる）
vi.mock('../../src/lib/textsize.ts', async (orig) => ({ ...(await orig()), stepText: (dir) => mocked.push(['stepText', dir]) }));
vi.mock('../../src/lib/minimap.ts', async (orig) => ({ ...(await orig()), sizeMap: () => mocked.push(['sizeMap']) }));
vi.mock('../../src/lib/inventory.ts', async (orig) => {
  const { ui: u } = await import('../../src/lib/state.ts');
  return { ...(await orig()), setInv: (on) => (mocked.push(['setInv', on]), (u.invOpen = on)) };
});

const SEEDS = 24;
// 関数を返す（ui は panelCases が場合ごとに初めの値に戻す。ここでは、タイトルの画面の部品を入れ直す）
const makeF = async () => {
  const P = await import('../../src/lib/panels.ts'),
    M = await import('../../src/lib/menu.ts'),
    C = await import('../../src/lib/combat.ts');
  ui.introEl = document.getElementById('intro');
  return { ...P, ...M, updateLife: C.updateLife };
};

describe('指紋', () => {
  it(`レベルアップ・祭壇・メニュー・命の一歩（${SEEDS}の場合）の指紋`, { timeout: 120000 }, async () => {
    // モジュールを、場合の前に読んでおく（初めて読む時に、モジュールの一番外が見た目の乱数を引くことがあるため）
    await Promise.all([import('../../src/lib/panels.ts'), import('../../src/lib/menu.ts'), import('../../src/lib/combat.ts')]);
    const all = await panelCases(makeF, SEEDS, panelDom(), mocked),
      body = panelText(all),
      calls = all.flatMap((c) => c.calls);
    caseOut('panels', body);
    expect([fnv(body), body.length]).toEqual(['3e0946d0', 1465049]);
    // 場合が中身を通っているか：確かめる関数が全部呼ばれ、どれも止まらず、待たせた処理も止まらない
    expect(new Set(calls.map((c) => c.name).filter((n) => NAMES.includes(n)))).toEqual(new Set(NAMES));
    expect(calls.filter((c) => c.threw).map((c) => [c.name, c.threw])).toEqual([]);
    expect(all.every((c) => c.timers === 0)).toBe(true);
  });
});

describe('階を移る間', () => {
  it('裂け目や階段で階を移っている間は、レベルアップや祭壇の画面を開かず、着いてから開く', async () => {
    const { updateAltarPanel } = await import('../../src/lib/panels.ts'),
      restore = swapGlobals({ document: panelDom().document, performance: { now: () => 1000 } }),
      old = { pending: adv.lvl.pending, dead: adv.dead, D: here.D };
    try {
      Object.assign(ui, { started: true, lvlOpen: false, altarOpen: false, invOpen: false, menuOpen: false, dbgOpen: false });
      here.D = { items: [] };
      adv.dead = false;
      adv.lvl.pending = 1;
      here.trans = { phase: 'out', t: 0, regen: false };
      updateAltarPanel();
      expect(ui.lvlOpen).toBe(false);
      here.trans = null;
      updateAltarPanel();
      expect(ui.lvlOpen).toBe(true);
    } finally {
      Object.assign(ui, { started: false, lvlOpen: false });
      adv.lvl.pending = old.pending;
      adv.dead = old.dead;
      here.D = old.D;
      here.trans = null;
      restore();
    }
  });
});

describe('王の影を倒した後', () => {
  it('レベルが上がっていても、レベルアップの画面を開かない（勝った時の画面に重なるため）。生きている間は開く', async () => {
    const { updateAltarPanel } = await import('../../src/lib/panels.ts'),
      restore = swapGlobals({ document: panelDom().document, performance: { now: () => 1000 } }),
      old = { pending: adv.lvl.pending, dead: adv.dead, D: here.D, finalSt: here.finalSt };
    try {
      Object.assign(ui, { started: true, lvlOpen: false, altarOpen: false, invOpen: false, menuOpen: false, dbgOpen: false });
      here.D = { items: [] };
      adv.dead = false;
      adv.lvl.pending = 1;
      here.finalSt = { c0: 0, boss: { dead: true }, bossT: 0, summonT: 0, said: true };
      updateAltarPanel();
      expect(ui.lvlOpen).toBe(false);
      here.finalSt.boss.dead = false;
      updateAltarPanel();
      expect(ui.lvlOpen).toBe(true);
    } finally {
      Object.assign(ui, { started: false, lvlOpen: false });
      adv.lvl.pending = old.pending;
      adv.dead = old.dead;
      here.D = old.D;
      here.finalSt = old.finalSt;
      restore();
    }
  });
});

describe('メニューの中に開く物', () => {
  it('操作の案内・年代記・魔導書・設定は、どの遊び方でもメニューの中に開き、戻ると一覧になる', async () => {
    const M = await import('../../src/lib/menu.ts'),
      page = panelDom(),
      keep = { ...ui },
      restore = swapGlobals({ document: page.document, performance: { now: () => 0 } });
    try {
      const html = () => page.document.getElementById('menu').innerHTML;
      for (const by of [{}, { touch: true }, { pad: true }]) {
        Object.assign(ui, { started: true, touch: false, pad: false, ...by });
        M.setMenu(true);
        for (const [k, title] of Object.entries({ help: '操作', chron: '', book: '魔導書', set: '音量' })) {
          M.menuAct(k);
          expect(html(), k).toContain(title);
          expect(html(), k).toContain('[戻る]');
          M.menuAct('back');
          expect(html(), k).toContain('探索を続ける');
        }
        M.setMenu(false);
      }
    } finally {
      restore();
      Object.assign(ui, keep);
    }
  });
});
