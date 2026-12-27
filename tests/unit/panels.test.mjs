import { describe, expect, it, vi } from 'vitest';
import { adventure, currentLocation, ui } from '../../src/lib/state.ts';
import { fnv } from './fight-cases.mjs';
import { NAMES, panelCases, panelDom, panelText } from './panels-cases.mjs';
import { swapGlobals } from './ui-cases.mjs';
import { caseOut } from './case-out.mjs';

// ここで確かめない重い処理は、呼んだ時の記録だけ取る（新しい階・新しい探索・装備の画面の開け閉め・タイトルの描き直し）
const mocked = vi.hoisted(() => []);
vi.mock('../../src/lib/levels.ts', async (orig) => {
  const { currentLocation, adventure, ui: u } = await import('../../src/lib/state.ts');
  return {
    ...(await orig()),
    newLevel: () => mocked.push(['newLevel', currentLocation.depth, adventure.runSeed, u.started]),
    newRun: () => mocked.push(['newRun', currentLocation.depth, u.started]),
  };
});
vi.mock('../../src/lib/intro.ts', async (orig) => ({
  ...(await orig()),
  redrawIntroLater: () => mocked.push(['redrawIntroLater']),
}));
// 日本語の指紋を比較するため、言語設定は固定する。
vi.mock('../../src/lib/lang.ts', async (orig) => ({ ...(await orig()), stepLang: (dir) => mocked.push(['stepLang', dir]) }));
// フォントの実寸はブラウザで確かめる。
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
    expect([fnv(body), body.length]).toEqual(['80a5d01a', 1548777]);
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
      old = { pending: adventure.progress.pending, dead: adventure.dead, D: currentLocation.level };
    try {
      Object.assign(ui, { started: true, lvlOpen: false, altarOpen: false, invOpen: false, menuOpen: false, dbgOpen: false });
      currentLocation.level = { items: [] };
      adventure.dead = false;
      adventure.progress.pending = 1;
      currentLocation.transition = { phase: 'out', t: 0, regen: false };
      updateAltarPanel();
      expect(ui.lvlOpen).toBe(false);
      currentLocation.transition = null;
      updateAltarPanel();
      expect(ui.lvlOpen).toBe(true);
    } finally {
      Object.assign(ui, { started: false, lvlOpen: false });
      adventure.progress.pending = old.pending;
      adventure.dead = old.dead;
      currentLocation.level = old.D;
      currentLocation.transition = null;
      restore();
    }
  });
});

describe('王の影を倒した後', () => {
  it('レベルが上がっていても、レベルアップの画面を開かない（勝った時の画面に重なるため）。生きている間は開く', async () => {
    const { updateAltarPanel } = await import('../../src/lib/panels.ts'),
      restore = swapGlobals({ document: panelDom().document, performance: { now: () => 1000 } }),
      old = {
        pending: adventure.progress.pending,
        dead: adventure.dead,
        D: currentLocation.level,
        finalEncounter: currentLocation.finalEncounter,
      };
    try {
      Object.assign(ui, { started: true, lvlOpen: false, altarOpen: false, invOpen: false, menuOpen: false, dbgOpen: false });
      currentLocation.level = { items: [] };
      adventure.dead = false;
      adventure.progress.pending = 1;
      currentLocation.finalEncounter = { c0: 0, boss: { dead: true }, bossT: 0, summonT: 0, said: true };
      updateAltarPanel();
      expect(ui.lvlOpen).toBe(false);
      currentLocation.finalEncounter.boss.dead = false;
      updateAltarPanel();
      expect(ui.lvlOpen).toBe(true);
    } finally {
      Object.assign(ui, { started: false, lvlOpen: false });
      adventure.progress.pending = old.pending;
      adventure.dead = old.dead;
      currentLocation.level = old.D;
      currentLocation.finalEncounter = old.finalEncounter;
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
