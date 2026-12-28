import { lookup, must, nth } from './array.ts';
import { sChime, sRumble } from './audio.ts';
import { css } from './color.ts';
import { say, sayTitle } from './lang.ts';
import { lastMark, matched } from './rubbings.ts';
import { getLegend } from './legend.ts';
import { LEGEND_KINDS, LEGEND_ORDER } from './names.ts';
import { padKey } from './padset.ts';
import { UNLOCKS } from './progress.ts';
import { RUNE_DEF, type Rune, serializeRune, thingLabel } from './runes.ts';
import { saveMeta } from './save.ts';
import { clamp } from './rng.ts';
import { elapsedRunSeconds, adventure, fight, gear, currentLocation, keys, player, saved, ui, vfx } from './state.ts';
import { dropRun } from './runsave.ts';
import { placeLabel } from './status.ts';
import { STRATA } from './strata.ts';
import { boxText, clipHtml, padTo } from './text.ts';
import { byInput } from './touch.ts';
import { loreLeft, unlocked } from './unlocks.ts';
import { FINAL_DEPTH } from './world.ts';

/** 伝承の内訳（項目ごとの [名前, 数の説明, 伝承]・合計 base・試練の倍率 mult・得る伝承 total） */
export interface LoreResult {
  parts: [string, string, number][];
  base: number;
  mult: number;
  total: number;
}
/** 結果の画面の場所（数だけの場所の名前なら「深度n（層の名前）」、ほかは「名前（深度n）」） */
export function resultPlace(): string {
  const pl = placeLabel();
  return /^[0-9]+$/.test(String(pl).trim())
    ? say`深度${currentLocation.depth}（${(currentLocation.level && currentLocation.level.stratum && currentLocation.level.stratum.name) || ''}）`
    : say`${pl}（深度${currentLocation.depth}）`;
}
/** この探索で得る伝承（届いた深さ・倒した主・最深部へ持ち帰った伝説の物・王の影に勝った・上がったレベル・新しく記した反応・初めて会った忘れられた獣。試練で倍になる） */
export function runLore(victory: boolean): LoreResult {
  const L = getLegend(),
    parts: [string, string, number][] = [],
    add = (lab: string, n: string, v: number) => {
      if (v > 0) parts.push([lab, n, v]);
    },
    md = (adventure.runStats && adventure.runStats.maxDepth) || currentLocation.depth;
  add(say('到達した深さ'), say`深度${md}`, md * 2);
  const lords = adventure.runState.lordsDone ? adventure.runState.lordsDone.size : 0;
  add(say('倒した支道の主'), say`${lords}体`, lords * 8);
  const pl = L && md >= FINAL_DEPTH ? L.have.size : 0;
  add(say('最深部へ持ち帰った伝説の物'), say`${pl}つ`, pl * 6); // only those brought to the bottom
  if (victory) add(say('王の影に勝った'), '', 30);
  const lg = Math.max(0, (adventure.progress.n || 1) - 1);
  add(say('上がったレベル'), say`${lg}つ`, lg);
  const nb = Math.max(0, saved.knownReactions.size - (adventure.runStats?.initialReactionCount ?? 0));
  add(say('新しく記した反応'), say`${nb}つ`, nb * 3);
  const nbe = (adventure.runStats && adventure.runStats.beastsNew) || 0;
  add(say('初めて出会った忘れられた獣'), say`${nbe}体`, nbe * 4);
  const pairs = matched(adventure.runState.rubbings ?? []);
  add(say('対になった拓本'), String(pairs), pairs);
  if (
    Object.values(adventure.runState.lanterns ?? {}).some(
      (l) => l.region === 'bigroom' && l.flags?.length === 2 && l.flags.every((f) => f.lit),
    )
  )
    add(say('大広間の二本の旗'), '2', 1);
  const base = parts.reduce((a, p) => a + p[2], 0),
    mult = 1 + 0.25 * adventure.runTrials.length;
  return { parts, base, mult, total: Math.round(base * mult) };
}
/** 伝承を受け取る（探索で一度だけ。図鑑では受け取らない。2度目からは前の答え） */
export function awardLore(victory: boolean): LoreResult | null {
  if (!adventure.runStats || ui.gallery) return null;
  if (adventure.runStats.loreRes) return adventure.runStats.loreRes;
  const R = runLore(victory);
  saved.progress.lore = (saved.progress.lore || 0) + R.total;
  saveMeta();
  adventure.runStats.loreRes = R;
  return R;
}
/** 結果の画面の、残ったもの（伝承）の行（f は枠の文字を包む関数） */
export function loreRows(R: LoreResult | null, f: (t: string) => string): string[] {
  if (!R) return [];
  const rows = [
    say`${f('|')}  <b>残ったもの</b>`,
    say`${f('|')}    <b class="got">伝承 +${R.total}</b>　<span class="lab">これまでの合計 ${saved.progress.lore ?? 0}</span>`,
  ];
  for (const [lab, n, v] of R.parts)
    rows.push(`${f('|')}      <span class="lab">${padTo(lab + (n ? say`（${n}）` : ''), 34)}${String(v).padStart(4)}</span>`);
  if (R.mult > 1)
    rows.push(
      `${f('|')}      <span class="lab">${padTo(say`試練（${adventure.runTrials.map((k) => lookup({ dusk: say('薄明'), fury: say('猛り') }, k)).join(say('・'))}）`, 34)}×${R.mult.toFixed(2)}</span>`,
    );
  return rows;
}
/** 結果の画面の、次の解放の行：届いていれば知らせ、まだなら、あとどれだけかを棒で見せる */
export function unlockRows(f: (t: string) => string): string[] {
  const left = loreLeft(),
    rest = UNLOCKS.filter((u) => !unlocked(u.id)).toSorted((a, b) => a.cost - b.cost),
    nx = rest[0];
  if (!nx) return [];
  const W = 20,
    n = clamp(Math.floor((left / nx.cost) * W), 0, W),
    bar = `<span class="got">${'#'.repeat(n)}</span><span class="lab">${'.'.repeat(W - n)}</span>`;
  if (left >= nx.cost)
    return [
      `${f('|')}    ${bar} <b class="got">${say`${rest.filter((u) => u.cost <= left).length}つ解放できる`}</b>`,
      `${f('|')}    <span class="lab">${say('［タイトルに戻る］から［解放］へ')}</span>`,
    ];
  return [say`${f('|')}    ${bar} あと ${nx.cost - left} で解放：${nx.name}`];
}
/** 墓に遺せるルーン（両手の武器・枠・体の枠・袋の順。同じ物は1つ。多くても10） */
export function graveCandidates(): Rune[] {
  const out: Rune[] = [],
    seen = new Set<Rune>(),
    add = (ru: Rune | null | undefined) => {
      if (ru && !seen.has(ru)) {
        seen.add(ru);
        out.push(ru);
      }
    };
  const hands = must(gear.hands, '両手 gear.hands');
  add(hands.L.atk);
  add(hands.R.atk);
  for (const h of ['L', 'R'] as const) for (const r of hands[h].slots) add(r);
  if (hands.B) {
    add(hands.B.b0);
    add(hands.B.b1);
  }
  for (const r of gear.bag) add(r);
  return out.slice(0, 10);
}
/** 初めに選んでおく物：武器でない初めの物（性質・発動・効き方・護符）。無ければ、遺さない */
export const graveFirst = (list: readonly Rune[]): number => list.findIndex((ru) => lookup(RUNE_DEF, ru.type).cat !== 'atk') + 1;
/** 選んだ墓を記録する（勝った時は記録しない。遺さない時は墓を消す） */
export function saveGrave(): void {
  // 「同じ世界」では、墓を作らず、前の墓もそのまま次のふだんの探索に残す（墓は迷宮に物を足すので、人によって迷宮が変わる）
  if (adventure.won || adventure.week !== undefined || !ui.graveCands) return;
  const ru = ui.graveSel > 0 ? nth(ui.graveCands, ui.graveSel - 1) : null;
  saved.progress.grave = ru
    ? {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- 層が見つからない時の空の物（欄を読むための型だけ）
        k: (STRATA.find((st) => currentLocation.depth >= st.from && currentLocation.depth <= st.to) || ({} as { k?: string })).k || '',
        depth: currentLocation.depth,
        cause: adventure.runStats.cause || '',
        item: serializeRune(ru),
      }
    : null;
  saveMeta();
  ui.graveCands = [];
}
/** 結果の画面の、墓に遺す物を選ぶ行（f は枠の文字を包む関数） */
export function graveRows(f: (t: string) => string): string[] {
  const rows = [say`${f('|')}    墓に遺すもの　<span class="lab">次の探索で、同じ深さの墓から拾える</span>`];
  const opt = (i: number, label: string) =>
    `${f('|')}      <button class="row gv" data-gv="${i}"><span class="mk">${ui.graveSel === i ? '&gt;' : ' '}</span> ${label}</button>`;
  rows.push(opt(0, say('<span class="lab">遺さない</span>')));
  ui.graveCands.forEach((ru, i) => rows.push(opt(i + 1, clipHtml(thingLabel(ru), 48))));
  return rows;
}
/** タッチ操作ではキーやボタン名を省く。 */
export const newRunButton = (): string =>
  `<span class="go"><button class="row" id="newRunB">${byInput('<b>[Enter]</b> ', '', `<b>[${padKey('A')}]</b> `)}${adventure.week === undefined ? say('新しい探索へ') : say('もう一度、同じ世界へ')}</button>    <button class="row" id="toTitleB">${say('タイトルに戻る')}</button></span>`;
/**
 * 王の影 m を倒した瞬間（倒れた後に、残った炎や毒で倒れた時は、勝ちにしない）：勝ちを決めて、伝承を受け取り、途中の保存を消す（この後の見せ場の途中で閉じても、失わない）。
 * 演出が終わるまで勝利画面を出さない。
 */
export function winRun(m: { x: number; z: number }): void {
  if (adventure.won || adventure.dead) return;
  adventure.won = true;
  dropRun();
  awardLore(true);
  if (currentLocation.finalEncounter) currentLocation.finalEncounter.won = { x: m.x, z: m.z, t: 0 };
  // 裂け目へ落ちる途中なら、落ちずに、暗くなった所から明るく戻す
  if (currentLocation.transition?.phase === 'out') currentLocation.transition = { phase: 'in', t: currentLocation.fade * 1.3 };
  player.fall = false;
  fight.hitStopUntil = performance.now() + 420;
  vfx.shake = Math.max(vfx.shake, 0.8);
  // 至近で倒すと、砕けた文字が目の前を埋める。これより明るくすると、止まっている間、画面がほとんど白くなる
  vfx.flash = Math.max(vfx.flash, 0.35);
  sRumble(0.8, 3);
}
/** 勝った（王の影を倒した）時の画面（死んだ時の画面と同じ所に、明るく。墓は遺さない） */
export function victory(): void {
  if (adventure.dead) return;
  adventure.dead = true;
  keys.KeyW = keys.KeyA = keys.KeyS = keys.KeyD = false;
  const el = document.getElementById('death');
  if (!el) return;
  const L = getLegend();
  const secs = Math.floor(elapsedRunSeconds()),
    mm = Math.floor(secs / 60),
    ss = String(secs % 60).padStart(2, '0'),
    f = (t: string) => `<span class="f">${t}</span>`;
  const R = awardLore(true);
  ui.graveCands = [];
  if (ui.locked && document.exitPointerLock) document.exitPointerLock();
  document.body.classList.add('over');
  const draw = () => {
    el.innerHTML = boxText([
      f(say('+-- 光 は 戻 っ た ---')),
      f('|'),
      ...LEGEND_ORDER.map(
        (k) =>
          `${f('|')}  <b style="color:${css(lookup(LEGEND_KINDS, k).col)}">${lookup(LEGEND_KINDS, k).ch}</b> ${sayTitle(lookup(must(L, '伝説の物').items, k).name)}`,
      ),
      f('|'),
      say`${f('|')}  Lv${adventure.progress.n}　倒した敵 ${adventure.runStats.kills}　時間 ${mm}:${ss}　シード ${adventure.runSeed}`,
      f('|'),
      ...loreRows(R, f),
      ...lastMark(adventure.runState.rubbings, f('|')),
      ...unlockRows(f),
      f('|'),
      say`${f('|')}  ${must(adventure.history).civ.name}の地の底に、ひとつの灯りがともった。`,
      ...(adventure.week === undefined && adventure.runTrials.length < 2
        ? [`${f('|')}  <span class="lab">${say('さらに深い闇には、タイトルの［試練］をつけて挑める。')}</span>`]
        : []),
      f('|'),
      `${f('|')}  ${newRunButton()}`,
      f('+---'),
    ]);
  };
  ui.endDraw = draw;
  draw();
  // 指で遊ぶ時はキーが無いので、［新しい探索へ］を押して進む（死んだ時の画面と同じ）
  el.onclick = (e) => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- 押された所は画面の部品（死んだ時の画面 die と同じ読み方）
    const b = (e.target as Element).closest && (e.target as Element).closest('button');
    if (b && b.id === 'newRunB') startNewRun();
  };
  el.classList.add('show', 'won');
  for (let k = 0; k < 3; k++) setTimeout(() => sChime(player.x, player.z, 0.5), k * 380);
}
/**
 * 次の迷宮の生成は暗転が完了するまで待つ。
 * 新しい階を作るのは重く、スマホでは何百ミリ秒も止まるので、止まるのを真っ暗な間にする。階を移る途中なら、今の暗さから続けて暗くする
 */
export function startNewRun(): void {
  if (currentLocation.transition?.run) return;
  const el = document.getElementById('death');
  if (el) el.classList.remove('show', 'won');
  currentLocation.transition = { phase: 'out', t: clamp((1 - currentLocation.fade) * 0.8, 0, 0.8), run: true };
}
