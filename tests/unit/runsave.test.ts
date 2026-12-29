import { beforeEach, describe, expect, it } from 'vitest';
import { getLegend } from '../../src/lib/legend.ts';
import type { Rune } from '../../src/lib/runes.ts';
import { RUN_VER, applyRun, isRunSave, snapRun } from '../../src/lib/runsave.ts';
import { decode, encode } from '../../src/lib/save.ts';
import { adventure, clock, gear, currentLocation, player, saved } from '../../src/lib/state.ts';

const ru = (uid: number, type: string, extra: Partial<Rune> = {}): Rune => ({ uid, type, ...extra });

beforeEach(() => {
  // 両手持ちの短弓（左右で同じ物）・枠のルーン・次に放つ性質（枠と同じ物を指す）・体の護符・持ち物・ビルド
  const bow = ru(1, 'bolt', { traits: [{ k: 'pierce', lv: 2 }] }),
    fire = ru(2, 'fire');
  gear.hands = {
    L: { atk: bow, slots: [fire, ru(3, 'ice'), null, null], slotN: 2, turn: 1, elem: fire, trig: null },
    R: { atk: bow, slots: [ru(4, 'dodge'), null, null, null], slotN: 2, turn: 0, elem: fire, trig: null },
    B: { b0: ru(5, 'swift'), b1: null },
  };
  gear.bag = [ru(6, 'm_chain', { strong: true })];
  gear.builds = [{ L: { atk: 1, slots: [2, 3] }, R: { atk: 1, slots: [4] } }, null, null];
  gear.buildIdx = 0;
  gear.runeUid = 7;
  adventure.runSeed = 202;
  adventure.maxHp = 44;
  adventure.progress = { n: 4, exp: 3, pending: 1, bless: { tough: 1 }, strata: new Set(['cave']), firstDone: true };
  adventure.runState = {
    startChosen: true,
    altar1: true,
    taken: new Set(['123:4:rune']),
    lordsDone: new Set(['crypt']),
    slain: new Set(['123:0', '123:5']),
    bodyOpen: 1,
    slotPend: null,
  };
  adventure.runTrials = ['dim'];
  adventure.slotPairSequence = 2;
  adventure.shotSequence = 9;
  clock.gameTimeSeconds = 500;
  adventure.runStats = { kills: 12, startedAtSeconds: 200, maxDepth: 3, initialReactionCount: 1, beastsNew: 0 };
  currentLocation.depth = 3;
  currentLocation.branch = { key: 'crypt', lvl: 1, len: 2, ret: 4 };
  currentLocation.realm = null;
  currentLocation.inter = null;
  player.hp = 17.5;
  saved.legend = null;
  saved.runId = '';
});

describe('探索の途中の保存', () => {
  it('工房でもらった道具だけを持ち越す。まだ町を訪れていない探索と以前の版も読み直せる', () => {
    const before = snapRun();
    expect(before.rs.trades).toBeUndefined();
    adventure.runState.trades = ['book', 'wick'];
    const a = snapRun();
    adventure.runState.trades.push('bridge');
    const b = decode(encode(a));
    if (!isRunSave(b)) throw Error('工房の記録を読み出せない');
    applyRun(b);
    expect(adventure.runState.trades).toEqual(['book', 'wick']);
    for (const trades of [null, {}, 'bridge', ['stone'], ['constructor'], ['book', 'book'], [12]])
      expect(isRunSave({ ...a, rs: { ...a.rs, trades } })).toBe(false);
    applyRun(before);
    expect(adventure.runState.trades).toBeUndefined();
  });
  it('神託の二つの言葉を番号で残す。巻物のない時の保存も読める', () => {
    const lamp = { region: 'oracle', stands: [{ i: 41, light: 'way' as const }], spent: false, read: true };
    const reading = { ruler: 1, past: 0, future: 3 };
    adventure.runState.lanterns = { o: { ...lamp, reading } };
    const a = snapRun(),
      b = decode(encode(a));
    if (!isRunSave(b)) throw Error('神託を復元できない');
    applyRun(b);
    expect(adventure.runState.lanterns?.['o']?.reading).toEqual(reading);
    const canRead = (o: unknown) => isRunSave({ ...a, rs: { ...a.rs, lanterns: { o } } });
    expect(canRead(lamp)).toBe(true);
    expect(canRead({ ...lamp, reading, read: false })).toBe(false);
    expect(canRead({ ...lamp, reading, region: 'town' })).toBe(false);
    for (const bad of [
      null,
      '',
      {},
      0,
      { ...reading, past: 3 },
      { ...reading, ruler: -1 },
      { ...reading, future: 30 },
      { ...reading, future: 1.1 },
    ])
      expect(canRead({ ...lamp, reading: bad })).toBe(false);
  });
  it('拓本は文字列でなく場所の鍵で残し、同じ印を二度数える保存は受け取らない', () => {
    adventure.runState.rubbings = ['pier', 'wreck'];
    const a = snapRun();
    adventure.runState.rubbings.push('well');
    expect(a.rs.rubbings).toEqual(['pier', 'wreck']);
    const restored = decode(encode(a));
    if (!isRunSave(restored)) throw new Error('拓本を保存できない');
    applyRun(restored);
    expect(adventure.runState.rubbings).toEqual(['pier', 'wreck']);
    for (const rubbings of [null, {}, 'well', ['x'], ['constructor'], ['pier', 'pier'], [12]]) {
      expect(isRunSave({ ...a, rs: { ...a.rs, rubbings } })).toBe(false);
    }
  });
  it('以前の保存は、再開後にもう一度保存しても以前の地形のまま。新しい探索は新しい道を含む', () => {
    const current = snapRun();
    expect(current.layout).toBe(14);
    const grove = { ...current, layout: 13 as const };
    expect(isRunSave(grove)).toBe(true);
    applyRun(grove);
    expect(snapRun()).toEqual(grove);
    const shore = { ...current, layout: 12 as const };
    expect(isRunSave(shore)).toBe(true);
    applyRun(shore);
    expect(snapRun()).toEqual(shore);
    const bridge = { ...current, layout: 11 as const };
    expect(isRunSave(bridge)).toBe(true);
    applyRun(bridge);
    expect(snapRun()).toEqual(bridge);
    const well = { ...current, layout: 10 as const };
    expect(isRunSave(well)).toBe(true);
    applyRun(well);
    expect(snapRun()).toEqual(well);
    const town = { ...current, layout: 9 as const };
    expect(isRunSave(town)).toBe(true);
    applyRun(town);
    expect(snapRun()).toEqual(town);
    const ribs = { ...current, layout: 8 as const };
    expect(isRunSave(ribs)).toBe(true);
    applyRun(ribs);
    expect(snapRun()).toEqual(ribs);
    const bookStacks = { ...current, layout: 7 as const };
    expect(isRunSave(bookStacks)).toBe(true);
    applyRun(bookStacks);
    expect(snapRun()).toEqual(bookStacks);
    const arcade = { ...current, layout: 6 as const };
    expect(isRunSave(arcade)).toBe(true);
    applyRun(arcade);
    expect(snapRun()).toEqual(arcade);
    const lord = { ...current, layout: 5 as const };
    expect(isRunSave(lord)).toBe(true);
    applyRun(lord);
    expect(snapRun()).toEqual(lord);
    const branch = { ...current, layout: 4 as const };
    expect(isRunSave(branch)).toBe(true);
    applyRun(branch);
    expect(snapRun()).toEqual(branch);
    const refuge = { ...current, layout: 3 as const };
    expect(isRunSave(refuge)).toBe(true);
    applyRun(refuge);
    expect(snapRun()).toEqual(refuge);
    expect(isRunSave({ ...current, layout: 15 })).toBe(false);
    const courts = { ...current, layout: 2 as const };
    expect(isRunSave(courts)).toBe(true);
    applyRun(courts);
    expect(snapRun()).toEqual(courts);
    const byways = { ...current, layout: 1 as const };
    expect(isRunSave(byways)).toBe(true);
    applyRun(byways);
    expect(adventure.runState.layout).toBe(1);
    expect(snapRun()).toEqual(byways);
    const old = { ...current };
    delete old.layout;
    expect(isRunSave(old)).toBe(true);
    for (let i = 0; i < 2; i++) {
      const copy = decode(encode(old));
      if (!isRunSave(copy)) throw new Error('以前の保存が読めない');
      applyRun(copy);
      expect(adventure.runState.layout).toBe(0);
      expect(snapRun()).toEqual(old);
    }
    applyRun(current);
    expect(adventure.runState.layout).toBe(14);
    expect(snapRun()).toEqual(current);
  });
  it('作って、化かして、読んで、戻して、もう一度作ると、同じ形になる', () => {
    const a = snapRun('p');
    expect(a.v).toBe(RUN_VER);
    expect(a.stats.secs).toBe(300);
    const back = decode(encode(a));
    expect(isRunSave(back)).toBe(true);
    if (!isRunSave(back)) return;
    // 戻す前に、ほかの値で上書きしておく
    adventure.runSeed = 1;
    currentLocation.depth = 9;
    player.hp = 1;
    clock.gameTimeSeconds = 900;
    gear.bag = [];
    applyRun(back);
    expect(adventure.runStats.startedAtSeconds).toBe(600);
    expect(snapRun('p')).toEqual(a);
  });
  it('同じルーンを指していた所は、戻した後も同じ1つの物を指す（両手の武器・枠と次に放つ性質）', () => {
    const back = decode(encode(snapRun()));
    if (!isRunSave(back)) throw new Error('読めない');
    applyRun(back);
    const H = gear.hands;
    if (!H) throw new Error('手が無い');
    expect(H.L.atk).toBe(H.R.atk);
    expect(H.L.elem).toBe(H.L.slots[0]);
    expect(H.R.elem).toBe(H.L.slots[0]);
  });
  it('手にした伝説の物を、戻した時に入れる（年代記から伝説の物を作り直して）', () => {
    applyRun(snapRun());
    const L0 = saved.legend;
    if (!L0) throw new Error('伝説の物が無い');
    L0.have.add('candle');
    const s = snapRun();
    expect(s.legend).toEqual(['candle']);
    saved.legend = null;
    applyRun(s);
    expect([...(getLegend()?.have ?? [])]).toEqual(['candle']);
  });
  it('初めてのレベルアップを選ぶ画面を開いたまま保存すると、選び終えていない事にする（続きで、同じ選択肢が出るように）', () => {
    adventure.progress = { n: 2, exp: 0, pending: 1, bless: {}, strata: new Set(), firstDone: true };
    expect(snapRun().lvl.firstDone).toBe(false);
    adventure.progress.pending = 0;
    expect(snapRun().lvl.firstDone).toBe(true);
  });
  it('「同じ世界」の週と、済ませた残り火を覚える。ふだんの探索と、週の欄の無い前の保存は、ふだんの探索のまま', () => {
    expect(snapRun()).not.toHaveProperty('week');
    adventure.week = 2950;
    adventure.echo = new Set(['d4', 'gd1']);
    const s = snapRun();
    adventure.week = adventure.echo = undefined;
    const v = decode(encode(s));
    if (!isRunSave(v)) throw new Error('保存の形でない');
    applyRun(v);
    expect([adventure.week, [...(adventure.echo ?? [])]]).toEqual([2950, ['d4', 'gd1']]);
    const { week: _w, echo: _e, ...old } = v;
    if (!isRunSave(old)) throw new Error('週の欄の無い前の保存が、読めない');
    applyRun(old);
    expect([adventure.week, adventure.echo]).toEqual([undefined, undefined]);
    // 週だけあって、済ませた事の無い物は、壊れている
    expect(isRunSave({ ...old, week: 2950 })).toBe(false);
  });
  it('版が違う・欄が足りない物は、保存の形と見なさない', () => {
    const s = snapRun();
    expect(isRunSave({ ...s, v: RUN_VER + 1 })).toBe(false);
    expect(isRunSave({ ...s, rs: { ...s.rs, slain: undefined } })).toBe(false);
    expect(isRunSave(null)).toBe(false);
    expect(isRunSave('x')).toBe(false);
  });
  it('探索の番号は、初めて作った時に決まり、新しい探索まで変わらない', () => {
    const a = snapRun().rid;
    expect(a).not.toBe('');
    expect(snapRun().rid).toBe(a);
  });
});
