import { must, nth } from './array.ts';
import { sTick } from './audio.ts';
import { resetRunes } from './gear.ts';
import { renderHotbar } from './hotbar.ts';
import { setInv } from './inventory.ts';
import { redrawIntroLater } from './intro.ts';
import { canNote, leaveNote } from './echo.ts';
import { noteText } from './online.ts';
import { say } from './lang.ts';
import { newLevel, newRun } from './levels.ts';
import { tryLock } from './screens.ts';
import { appShell } from './shell.ts';
import { settingRows, stepSetting } from './settings.ts';
import { adventure, gear, currentLocation, onlineState, explorationByPlace, player, saved, ui, vfx } from './state.ts';
import { bookRows, chronRows, helpRows, isPaused, renderStatus, setHelp } from './status.ts';
import { boxText, padTo } from './text.ts';
import { NOTE_T, NOTE_W } from './wire.ts';

/** メニューの中に開く物（操作の案内・年代記・魔導書・設定・書き置き）を k にする（'' なら一覧）。送った所を一番上に戻す */
export function menuGo(k: string): void {
  ui.menuPage = k;
  renderMenu();
  const el = document.getElementById('menu');
  if (el) el.scrollTop = 0;
}
const f = (t: string): string => `<span class="f">${t}</span>`;
/** メニューの1行 */
const row = (html: string): string => `${f('|')} ${html}`;
/** 書き置きを選ぶ画面：文と言葉を1つずつ選び、下に、できる文を出す */
const noteRows = (): string[] => {
  const pick = (k: string, name: string, now: string): string =>
    row(`<button class="row" data-set="${k}"><span class="mk"> </span>${padTo(name, 8)}&lt; ${now} &gt;</button>`);
  return [
    f(say('+-- 書き置き ----------------------')),
    row(say('<span class="lab">足元に残す。読む人には、その人の言葉で出る。</span>')),
    f('|'),
    pick('note-t', say('文'), say(nth(NOTE_T, onlineState.noteDraft.t)).replace('{0}', '...')),
    pick('note-w', say('言葉'), say(nth(NOTE_W, onlineState.noteDraft.w))),
    f('|'),
    row(`  <b style="color:#ffd98c">${padTo(noteText(onlineState.noteDraft.t, onlineState.noteDraft.w), 40)}</b>`),
    f('|'),
    row(say('<button class="row" data-k="leave"><span class="mk"> </span>[ここに残す]</button>')),
  ];
};
/** メニューの中に開く物の行（終わりの枠を除く） */
const pageRows = (k: string): string[] =>
  k === 'note'
    ? noteRows()
    : k === 'set'
      ? [f(say('+-- 設定 ----------------------')), ...settingRows('row', '<span class="mk"> </span>').map(row)]
      : (k === 'help' ? helpRows() : k === 'chron' ? chronRows() : bookRows()).slice(0, -1);
/** メニューを描く（開いている物があれば、それと [戻る]） */
export function renderMenu(): void {
  const el = document.getElementById('menu');
  if (!el) return;
  if (ui.menuPage) {
    const rows = pageRows(ui.menuPage);
    el.innerHTML = boxText([
      ...(rows.length ? rows : [f('+--')]),
      f('|'),
      row(say('<button class="row" data-k="back"><span class="mk"> </span>[戻る]</button>')),
      f('+---'),
    ]);
  } else {
    const items = [
      ['resume', say('探索を続ける')],
      ['pack', say('持ち物を見る')],
      ...(canNote() ? [['note', say('書き置きを残す')]] : []),
      ['help', say`操作の案内`],
      ['chron', say('年代記')],
      ['book', say('魔導書')],
      ['set', say('設定')],
      ['new', ui.newRunArm > performance.now() ? say('本当に最初からやり直す？（もう一度押す）') : say('新しい探索を始める')],
      [
        'title',
        ui.gallery
          ? say('タイトルに戻る')
          : saved.runSavingEnabled && !adventure.won
            ? say('中断してタイトルへ')
            : ui.titleArm > performance.now()
              ? say('本当にタイトルに戻る？（探索は終わる）')
              : say('タイトルに戻る'),
      ],
      ...(appShell() ? [['quit', saved.runSavingEnabled && !adventure.won ? say('中断してゲームを終える') : say('ゲームを終える')]] : []),
    ];
    el.innerHTML = boxText([
      f(say('+-- メニュー --------------------')),
      ...items.map(([k, l]) => row(`<button class="row" data-k="${k}"><span class="mk"> </span>${l}</button>`)),
      f('+--------------------------------'),
    ]);
  }
  for (const b of el.querySelectorAll<HTMLElement>('button.row'))
    b.onclick = () => {
      if (b.dataset['set'] !== undefined) menuSet(b.dataset['set'], 1);
      else menuAct(b.dataset['k']);
    };
}
/** メニューの中の設定 k（か、書き置きの文と言葉）を dir だけ動かす */
export function menuSet(k: string, dir: number): void {
  const turn = (at: number, n: number): number => (at + dir + n) % n;
  if (k === 'note-t') onlineState.noteDraft.t = turn(onlineState.noteDraft.t, NOTE_T.length);
  else if (k === 'note-w') onlineState.noteDraft.w = turn(onlineState.noteDraft.w, NOTE_W.length);
  else stepSetting(k, dir);
  sTick();
  renderMenu();
}
/** メニューを開く・閉じる（開いている物は一覧に戻し、送った所を一番上に戻す。開け閉めが変わった時は小さな音） */
export function setMenu(on: boolean): void {
  if (ui.menuOpen !== on) sTick();
  ui.menuOpen = on;
  ui.menuPage = '';
  {
    const el = document.getElementById('menu');
    if (el) el.scrollTop = 0;
  }
  document.body.classList.toggle('paused', isPaused());
  const el = document.getElementById('menu');
  if (!el) return;
  el.classList.toggle('show', on);
  if (on) renderMenu();
}
/** メニューの項目 k を押した（小さな音。閉じる項目は setMenu が鳴らす） */
export function menuAct(k: string | undefined): void {
  if (k !== 'resume' && k !== 'pack') sTick();
  if (k === 'resume') {
    setMenu(false);
    if (!ui.plFailed) tryLock();
  } else if (k === 'pack') {
    setMenu(false);
    setInv(true);
  } else if (k === 'back') menuGo('');
  else if (k === 'quit') appShell()?.quit();
  else if (k === 'leave') {
    leaveNote();
    setMenu(false);
    if (!ui.plFailed) tryLock();
  } else if (k === 'help' || k === 'chron' || k === 'book' || k === 'set' || k === 'note') {
    // 案内の欄 #help に出したままの操作の案内は消す（メニューを閉じた後に、同じ物が残って見えるため）
    if (k === 'help') setHelp(false);
    menuGo(k);
  } else if (k === 'title') {
    // 探索の途中を保存している時は、確かめずに戻る（保存は残り、タイトルの［続きから］で続けられる）
    if (ui.gallery || saved.runSavingEnabled || ui.titleArm > performance.now()) {
      ui.titleArm = 0;
      returnToTitle();
    } else {
      ui.titleArm = performance.now() + 4000;
      ui.newRunArm = 0;
      renderMenu();
      menuArmReset();
    }
  } else if (k === 'new') {
    if (ui.newRunArm > performance.now()) {
      ui.newRunArm = 0;
      setMenu(false);
      newRun();
      if (!ui.plFailed) tryLock();
    } else {
      ui.newRunArm = performance.now() + 4000;
      ui.titleArm = 0;
      renderMenu();
      menuArmReset();
    }
  }
}
// the "press again to make sure" of the menu lasts 4 real seconds (game time stands still while the menu is open), then the label goes back.
// Only one of the two is armed at a time. Draw the menu again only when one has run out (so a click in the middle is not lost)
export function menuArmReset(): void {
  setTimeout(() => {
    const now = performance.now(),
      out = (k: number): number | boolean => k && k <= now;
    if (!out(ui.titleArm) && !out(ui.newRunArm)) return;
    if (out(ui.titleArm)) ui.titleArm = 0;
    if (out(ui.newRunArm)) ui.newRunArm = 0;
    if (ui.menuOpen) renderMenu();
  }, 4050);
}

// ---------------------------------------------------------------- back to the title (the run ends)
/** タイトルへ戻る（探索を終え、始める深さの新しい階を作り直して、タイトルの画面を出す） */
export function returnToTitle(): void {
  setMenu(false);
  if (ui.invOpen) setInv(false);
  // 古いブラウザには exitPointerLock が無い（型には必ずある）
  // oxlint-disable-next-line typescript/no-unnecessary-condition
  if (ui.locked && document.exitPointerLock) document.exitPointerLock();
  ui.started = false;
  adventure.dead = false;
  adventure.won = false;
  ui.gallery = null;
  gear.castSt = null;
  gear.swapSt = null;
  vfx.zapFlash = null;
  document.body.classList.remove('started');
  const de = document.getElementById('death');
  if (de) de.classList.remove('show', 'won');
  ui.endDraw = null;
  const gp = document.getElementById('gal');
  if (gp) gp.classList.remove('show');
  adventure.week = adventure.echo = undefined;
  adventure.runSeed = (Math.random() * 1e9) >>> 0;
  adventure.shotSequence = 0;
  currentLocation.depth = ui.startDepth;
  currentLocation.branch = null;
  currentLocation.realm = null;
  currentLocation.inter = null;
  explorationByPlace.clear();
  currentLocation.arrive = null;
  currentLocation.transition = null;
  player.fall = false;
  player.hp = adventure.maxHp;
  resetRunes();
  newLevel();
  must(ui.introEl, 'タイトルの画面 #intro').classList.remove('gone');
  // タイトルの枠を描き直す（中断した探索の［続きから］を出すため）
  redrawIntroLater();
  setHelp(false);
  const st = document.getElementById('stratum');
  if (st) st.classList.remove('show');
  renderStatus();
  renderHotbar();
}
