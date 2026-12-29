import { startDawn } from './dawn.ts';
import { must, nth } from './array.ts';
import { sChime, sTick, sndInit } from './audio.ts';
import { autoSt, canOfferAuto, startAuto } from './auto.ts';
import { openBestiary, openRange } from './gallery.ts';
import { folioText, pages, sheetCount } from './folio.ts';
import { isRubbings, type Rubbing } from './rubbings.ts';
import { resetRunes } from './gear.ts';
import { say } from './lang.ts';
import { buildLicencePanel } from './licence.ts';
import { appShell } from './shell.ts';
import { initFitIntro } from './layout.ts';
import { newLevel, placeLanterns, resetRunProgress, showStratum } from './levels.ts';
import { renderHotbar } from './hotbar.ts';
import { padKey } from './padset.ts';
import { type Meta, META_DEF, UNLOCKS } from './progress.ts';
import { type RunSave, applyRun, dropRun, loadRun, restoreExtra, runLabel } from './runsave.ts';
import { readRec, saveMeta } from './save.ts';
import { tryLock, updateResume } from './screens.ts';
import { settingRows, stepSetting } from './settings.ts';
import { adventure, fight, graphics, currentLocation, onlineState, explorationByPlace, player, saved, ui } from './state.ts';
import { renderStatus } from './status.ts';
import { STRATA } from './strata.ts';
import { boxText, padTo, visW } from './text.ts';
import { took } from './took.ts';
import { homeHint } from './touch.ts';
import { loreLeft, unlocked } from './unlocks.ts';
import { canOnline, forgetMe, loadWorld, setOnline, weekLeft } from './online.ts';
import { weekOf, weekSeed } from './wire.ts';

function loadMeta(): Meta {
  const v = readRec('al_meta');
  const data: Meta = Object.assign({}, META_DEF, v !== null && typeof v === 'object' ? v : {});
  if (!isRubbings(data.folio)) delete data.folio;
  return data;
}
let folioPage = 0;
function drawFolio(el: HTMLElement, seen: Rubbing[]): void {
  const count = pages(seen).length;
  folioPage %= count;
  el.innerHTML = folioText(seen, folioPage);
  const turn = (id: string, delta: number): void => {
    const button = document.getElementById(id);
    button?.addEventListener('click', () => {
      const keyboard = button.matches(':focus-visible');
      folioPage = (folioPage + delta + count) % count;
      sTick();
      drawFolio(el, seen);
      if (keyboard) document.getElementById(id)?.focus();
    });
  };
  turn('folioPrev', -1);
  turn('folioNext', 1);
  must(document.getElementById('folioBack')).addEventListener('click', () => {
    ui.introMode = 'main';
    buildIntroPanel();
  });
}

/** 解放の画面（タイトルの［解放］）を #intropanel に描く */
export function buildUnlockPanel(): void {
  const el = document.getElementById('intropanel');
  if (!el) return;
  const f = (t: string) => `<span class="f">${t}</span>`,
    KIND = { weapon: say('武器'), rune: say('ルーン'), bless: say('恩恵'), build: say('ビルド'), trial: say('試練') };
  const rows = [
    f(say('+-- 解放 ---')),
    say`${f('|')} 伝承を使って、選べるものを増やす。　使える伝承 <b style="color:#ffe3a0">${loreLeft()}</b>`,
    f('|'),
  ];
  for (const u of UNLOCKS) {
    const done = unlocked(u.id),
      can = !done && u.cost <= loreLeft();
    rows.push(
      `${f('|')} ${done ? say('<span class="lab">　解放済み　</span>') : can ? say`<button class="sl" type="button" data-unl="${u.id}">[ 解放する ]</button>` : say('<span class="dim">　伝承不足　</span>')} ${padTo(`<span class="lab">${KIND[u.kind]}</span>`, 6)} ${padTo(done ? say(u.name) : `<span${can ? '' : ' class="dim"'}>${say(u.name)}</span>`, 24)} <span class="lab">${String(u.cost).padStart(3)}</span>`,
    );
    rows.push(`${f('|')}               <span class="dim">${say(u.desc)}</span>`);
  }
  rows.push(f('|'), say`${f('|')} <button class="sl" id="unlBack" type="button">[ もどる ]</button>`, f('+---'));
  el.innerHTML = boxText(rows);
  must(document.getElementById('unlBack'), '［もどる］').addEventListener('click', () => {
    ui.introMode = 'main';
    buildIntroPanel();
  });
  for (const b of el.querySelectorAll<HTMLElement>('button[data-unl]'))
    b.addEventListener('click', () => {
      const u = UNLOCKS.find((x) => x.id === b.dataset['unl']);
      if (!u || unlocked(u.id) || u.cost > loreLeft()) return;
      saved.progress.unl = [...(saved.progress.unl || []), u.id];
      saved.progress.spent = (saved.progress.spent || 0) + u.cost;
      saveMeta();
      sndInit();
      sChime(0, 0, 0.5);
      buildUnlockPanel();
    });
}
/** 「同じ世界」の画面（タイトルの［同じ世界］）を #intropanel に描く：説明と、つなぐか、送る物、入る、自分の記録を消す */
function buildWorldPanel(el: HTMLElement): void {
  const f = (t: string) => `<span class="f">${t}</span>`,
    row = (t: string) => `${f('|')} ${t}`,
    can = canOnline(),
    // 初めて入る時は、入るボタンで、つなぐかを決めてもらう
    ask = can && onlineState.consent === null,
    btn = (id: string, label: string) => `<button class="sl" id="${id}" type="button">[ ${label} ]</button>`,
    run = saved.runSavingEnabled ? loadRun() : null,
    armed = ui.restartConfirmUntilMs > performance.now();
  el.innerHTML = boxText([
    f(say('+-- 同じ世界 ---')),
    row(say('今週は、誰もが同じ形の迷宮に挑む。')),
    row(say`<span class="lab">迷宮が変わるまで ${weekLeft()}。試練は付かず、武器もルーンも全部が出る。</span>`),
    f('|'),
    ...(can
      ? [
          row(say('つなぐと、同じ迷宮で倒れた人の残り火と、書き置きが見える。')),
          row(say('残り火に触れると、その人を倒した敵が現れる。討てば報われる。')),
          f('|'),
          row(say('<span class="lab">送る物：倒れた場所と理由・最期の10秒の動き・残した書き置きと印・</span>')),
          row(say('<span class="lab">名無しの番号。名前や連絡先は送らない。次の週が終わると消える。</span>')),
          f('|'),
          ...(ask
            ? []
            : [
                row(
                  `<button class="sl" id="netB" type="button" data-set="net">${padTo(say('オンライン'), 12)}&lt; ${onlineState.consent ? say('つなぐ') : say('切る')} &gt;</button>  <span class="lab">${linkLine()}</span>`,
                ),
                ...(onlineState.thanks || onlineState.avenged
                  ? [row(say`もらった「助かった」 <b>${onlineState.thanks}</b>　討ってもらった仇 <b>${onlineState.avenged}</b>`)]
                  : []),
                f('|'),
              ]),
        ]
      : []),
    ...(run && armed ? [row(say('<span style="color:#ffd27a">今の探索は捨てられる。よければ、もう一度押す。</span>'))] : []),
    ...(ask
      ? [row(`${btn('worldOn', say('つないで入る'))}  ${btn('worldOff', say('つながずに入る'))}  ${btn('worldBack', say('もどる'))}`)]
      : [
          row(`${btn('worldGo', say('この世界に入る'))}  ${btn('worldBack', say('もどる'))}`),
          ...(can ? [row(btn('forgetB', ui.forget || say('自分の記録を消す')))] : []),
        ]),
    f('+---'),
  ]);
  const on = (id: string, fn: () => void): void => document.getElementById(id)?.addEventListener('click', fn);
  on('worldBack', () => {
    ui.introMode = 'main';
    ui.restartConfirmUntilMs = 0;
    ui.forget = '';
    buildIntroPanel();
  });
  on('worldGo', () => enterMaze(weekOf(Date.now())));
  // 確かめ（今の探索を捨てる）の後にもう一度押すのも、同じボタンのままにするため、入る時に決める
  on('worldOn', () => enterMaze(weekOf(Date.now()), true));
  on('worldOff', () => enterMaze(weekOf(Date.now()), false));
  on('forgetB', () => {
    ui.forget = say('消している…');
    buildIntroPanel();
    void forgetMe().then((ok) => {
      ui.forget = ok ? say('消した') : say('つながらない。後でもう一度');
      redrawIntroLater();
    });
  });
  on('netB', () => {
    stepSetting('net', 1);
    ui.forget = '';
    if (onlineState.consent) void loadWorld(weekOf(Date.now()));
    buildIntroPanel();
  });
}
/** つながり具合の一言 */
function linkLine(): string {
  if (!onlineState.consent) return say('ひとりで挑む');
  if (onlineState.loadingWorld) return say('呼びかけている…');
  if (onlineState.connection === 'down') return say('今はつながらない（そのまま遊べる）');
  return onlineState.world ? say`残り火 ${onlineState.world.embers.length}　書き置き ${onlineState.world.notes.length}` : '';
}
/** 設定の画面（タイトルの［設定］）を #intropanel に描く。設定の一覧は、メニューの「設定」と同じ */
function buildSettingsPanel(el: HTMLElement): void {
  const f = (t: string) => `<span class="f">${t}</span>`;
  el.innerHTML = boxText([
    f(say('+-- 設定 ---')),
    f('|'),
    ...settingRows('sl', '').map((r) => `${f('|')} ${r}`),
    f('|'),
    say`${f('|')} <button class="sl" id="setBack" type="button">[ もどる ]</button>`,
    f('+---'),
  ]);
  must(document.getElementById('setBack'), '［もどる］').addEventListener('click', () => {
    ui.introMode = 'main';
    buildIntroPanel();
  });
  for (const b of el.querySelectorAll<HTMLElement>('button[data-set]'))
    b.addEventListener('click', () => {
      const key = must(b.dataset['set'], '設定の名前'),
        keyboard = document.activeElement === b && b.matches(':focus-visible');
      stepSetting(key, 1);
      sndInit();
      sTick();
      buildIntroPanel();
      if (keyboard) el.querySelector<HTMLElement>(`button[data-set="${key}"]`)?.focus();
    });
}
// ビルドで埋め込む値は単体テストには存在しない。
declare const __AL_VER__: string | undefined;
declare const __AL_LICENSES__: boolean | undefined;
// 設定などの間は入力欄そのものがない。空にした時も含め、タイトルに戻るまで覚える。
let seedKeep = '';
const controls = 'button,a,input';

/** 入る操作と、選んだボタンを押す操作を二重に受け取らない。 */
export function titleKey(e: KeyboardEvent): boolean {
  const panel = document.getElementById('intropanel');
  if (!panel) return false;
  if (ui.introMode === 'folio' && (e.code === 'ArrowRight' || e.code === 'ArrowLeft')) {
    e.preventDefault();
    document.getElementById(e.code === 'ArrowRight' ? 'folioNext' : 'folioPrev')?.click();
    return true;
  }
  if (e.code === 'Escape' && ui.introMode !== 'main') {
    e.preventDefault();
    Array.from(panel.querySelectorAll('button'))
      .find((b) => b.id.endsWith('Back'))
      ?.click();
    return true;
  }
  if (e.code === 'Tab') {
    const buttons = Array.from(panel.querySelectorAll<HTMLElement>(controls)).filter(
      (el) => el.tabIndex >= 0 && el.offsetParent !== null && !el.matches(':disabled'),
    );
    const at = buttons.findIndex((el) => el === document.activeElement);
    // 枠の端で背後のキャンバスや、操作できないボタンに移らない。
    if (at < 0 || at === (e.shiftKey ? 0 : buttons.length - 1)) {
      e.preventDefault();
      buttons.at(e.shiftKey ? -1 : 0)?.focus();
    }
    return true;
  }
  const focus = document.activeElement;
  return (
    (e.code === 'Enter' || e.code === 'Space') && (focus?.tagName === 'BUTTON' || focus?.tagName === 'A') && !!focus.closest('#intropanel')
  );
}

/** タイトルの枠（#intropanel）を描く。解放の画面を開いていれば、そちらを描く */
export function buildIntroPanel(): void {
  const devOn = saved.unlockAll;
  if (!devOn) ui.startDepth = 1;
  const input = document.getElementById('seedIn');
  if (input && 'value' in input && typeof input.value === 'string') seedKeep = input.value;
  // 開発用の物（［開発用モード］・［自動で試す］）は、遊ぶ人には出さない。［開発用モード］は、このページで一度でも開発用モードがオンだった時（?dev=1・al_dev が残っている）か、
  // Artifact の持ち主の時だけ（Artifact では ?dev=1 が届かない）。［自動で試す］は持ち主の時だけ
  // 自動で試している間は、どちらも出さない（開発用モードを変えると、台本の中身が変わるため）
  if (devOn) ui.devSeen = true;
  const devBtn = (ui.devSeen || ui.owner) && !autoSt.on,
    autoBtn = canOfferAuto(),
    // 保存してある探索（あれば［続きから］を出し、［迷宮に入る］はもう一度押して確かめる）
    run = saved.runSavingEnabled ? loadRun() : null;
  const el = document.getElementById('intropanel');
  if (!el) return;
  el.parentElement?.classList.toggle('sub', ui.introMode !== 'main');
  const f = (t: string) => `<span class="f">${t}</span>`;
  const folio = saved.progress.folio;
  if (ui.introMode === 'folio' && folio?.length) {
    el.parentElement?.classList.add('folio');
    drawFolio(el, folio);
    return;
  }
  if (el.parentElement?.classList.contains('folio')) el.parentElement.classList.remove('folio');
  if (ui.introMode === 'unlock') {
    buildUnlockPanel();
    return;
  }
  if (ui.introMode === 'set') {
    buildSettingsPanel(el);
    return;
  }
  if (ui.introMode === 'world') {
    buildWorldPanel(el);
    return;
  }
  if (ui.introMode === 'lic') {
    buildLicencePanel(el, buildIntroPanel, () => {
      ui.introMode = 'main';
      buildIntroPanel();
    });
    return;
  }
  const galRow = say`${f('|')} <button class="sl" id="galB" type="button">[ 図鑑 ]</button>  <button class="sl" id="galR" type="button">[ 試しの間 ]</button>  <button class="sl" id="setB" type="button">[ 設定 ]</button>${appShell() ? say('  <button class="sl" id="quitB" type="button">[ 終了 ]</button>') : ''}`;
  // 指で触る端末（スマホなど）では、キーボードの操作の一覧を出さない（使えない操作で、背の低い画面ではタイトルが収まらなくなるため）
  const coarse = !ui.pad && !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const keyList: [string, string][] = ui.pad
    ? [
        [say('左スティック'), say('移動')],
        [say('右スティック'), say('視点')],
        [padKey('LT'), say('左手')],
        [padKey('RT'), say('右手')],
        [padKey('RB'), say('ビルド切替')],
        [padKey('LB'), say('回避')],
        [padKey('L3'), say('走る')],
        [padKey('Y'), say('装備')],
        [padKey('START'), say('メニュー')],
      ]
    : [
        ['WASD', say('移動')],
        [say('マウス'), say('視点')],
        [say('左クリック'), say('左手')],
        [say('右クリック'), say('右手')],
        [say('ホイール'), say('ビルド切替')],
        ['Space', say('回避')],
        ['Shift', say('走る')],
        ['Tab', say('装備')],
        ['Esc', say('メニュー')],
      ];
  const cell = ([k, v]: [string, string]) => {
    const s = `<b>[${k}]</b> ${v}`;
    return s + ' '.repeat(Math.max(1, 24 - visW(s)));
  };
  const keyRows: string[] = [];
  for (let i = 0; i < keyList.length; i += 2)
    keyRows.push(`${f('|')} ${cell(nth(keyList, i))}${keyList[i + 1] ? cell(nth(keyList, i + 1)) : ''}`);
  const seen = new Set(),
    layers: (typeof STRATA)[number][] = [];
  for (const st of STRATA) {
    if (seen.has(st.n)) continue;
    seen.add(st.n);
    layers.push(st);
  }
  // 日本語の書体を一部しか読めていなくても、下の行の押せる所を横にずらさない。
  const layerButton = (st: (typeof STRATA)[number]) => {
    const name = say(st.name),
      active = st.from === ui.startDepth;
    const width = (visW(name) + 1) / 2;
    return `<button class="sl${active ? ' on' : ''}" type="button" data-d="${st.from}" style="min-width:${width}em"><span class="mk">${active ? '&gt;' : ' '}</span>${name}</button>`;
  };
  const layerRows = devOn
    ? [
        // 3つずつ並べる（1つずつだと、1280×800 で枠が縮み、文字が小さくなる）
        ...[layers.slice(0, 3), layers.slice(3)].map(
          (row, i) =>
            `${f('|')} <span style="display:inline-block;min-width:2em">${i ? '    ' : say('開始')}</span> ` +
            row.map(layerButton).join(' '),
        ),
        f('|'),
      ]
    : [];
  el.innerHTML = boxText([
    f(say('+-- 地下迷宮へ ---')),
    say`${f('|')} 壁も床も天井も、そこに棲むものも、`,
    say`${f('|')} すべてが光る文字でできた地下迷宮。`,
    f('|'),
    // iPhone の Safari で、ホーム画面から開いていない時だけ：ホーム画面に置くと、アドレスバーの無い広い画面で遊べる。背の低い横向きの画面に収まるように1行
    ...(homeHint() ? [say`${f('|')} <span class="lab">共有の「ホーム画面に追加」で、広い画面で遊べる。</span>`, f('|')] : []),
    ...(coarse ? [] : [...keyRows, f('|')]),
    ...layerRows,
    say`${f('|')} シード [<input id="seedIn" type="text" inputmode="numeric" autocomplete="off" maxlength="10" size="10" placeholder="ランダム" aria-label="シード">]`,
    ...(UNLOCKS.some((u) => u.kind === 'trial' && unlocked(u.id))
      ? [
          say`${f('|')} 試練 ` +
            UNLOCKS.filter((u) => u.kind === 'trial' && unlocked(u.id))
              .map(
                (u) =>
                  `<button class="sl${(saved.progress.trials || []).includes(must(u.t, '試練の t')) ? ' on' : ''}" type="button" data-trial="${u.t}"><span class="mk">${(saved.progress.trials || []).includes(must(u.t, '試練の t')) ? '&gt;' : ' '}</span> ${say(u.name.replace(/試練|「|」/g, ''))}</button>`,
              )
              .join('  '),
        ]
      : []),
    say`${f('|')} 伝承 <b style="color:#ffe3a0">${loreLeft()}</b> <span class="lab">（累計 ${saved.progress.lore || 0}）</span>  <button class="sl" id="unlockB" type="button">[ 解放 ]</button>`,
    f('|'),
    ...(run
      ? [
          say`${f('|')}               <button id="cont" type="button">[ 続きから ]</button> <span class="lab">${runLabel(run)}</span>`,
          ui.restartConfirmUntilMs > performance.now()
            ? say`${f('|')}               <button id="enter" type="button">[ 今の探索を捨てて入る？ ]</button>`
            : say`${f('|')}               <button id="enter" class="sub" type="button">[ 迷宮に入る ]</button>`,
        ]
      : [say`${f('|')}               <button id="enter" type="button">[ 迷宮に入る ]</button>`]),
    say`${f('|')}               <button id="worldB" class="sub" type="button">[ 同じ世界 ]</button> <span class="lab">今週の迷宮。${weekLeft()}</span>`,
    ...(onlineState.consent && (onlineState.thanks || onlineState.avenged)
      ? [
          say`${f('|')}               <span class="lab">もらった「助かった」 <b>${onlineState.thanks}</b>　討ってもらった仇 <b>${onlineState.avenged}</b></span>`,
        ]
      : []),
    folio?.length
      ? `${f('|')} <button class="sl" id="folioB" type="button">[ ${say('拓本帳')}  ${folio.length}/${sheetCount} ]</button>`
      : f('|'),
    galRow,
    // 開発用の物は、遊ぶ人には出ない1行にまとめる（上の行に足すと、小さいスマホの縦向きで横にはみ出す）
    ...(devBtn || autoBtn
      ? [
          f('|') +
            (devBtn ? say` <button class="sl" id="galDev" type="button">[開発用モード：${devOn ? 'オン' : 'オフ'}]</button>` : '') +
            (autoBtn ? say(' <button class="sl" id="autoB" type="button">[ 自動で試す ]</button>') : ''),
        ]
      : []),
    // 版（いつ・どのコミットを組み立てたか。不具合の知らせを受けた時に、どの版の話かを見分ける）と、フォントなどのライセンス（組み立てが出すファイル。Artifact 版には無い）
    say`${f('|')} <span class="lab">版 ${typeof __AL_VER__ === 'string' ? __AL_VER__ : ''}</span>${typeof __AL_LICENSES__ === 'boolean' && __AL_LICENSES__ ? say('  <button class="sl" id="licB" type="button">[ ライセンス ]</button>') : ''}`,
    f('+---'),
  ]);
  document.getElementById('folioB')?.addEventListener('click', () => {
    folioPage = 0;
    ui.introMode = 'folio';
    buildIntroPanel();
  });
  must(document.getElementById('galB'), '［図鑑］').addEventListener('click', () => {
    sndInit();
    openBestiary();
  });
  must(document.getElementById('setB'), '［設定］').addEventListener('click', () => {
    ui.introMode = 'set';
    buildIntroPanel();
  });
  document.getElementById('licB')?.addEventListener('click', () => {
    ui.introMode = 'lic';
    buildIntroPanel();
  });
  document.getElementById('quitB')?.addEventListener('click', () => appShell()?.quit());
  must(document.getElementById('worldB'), '［同じ世界］').addEventListener('click', () => {
    ui.introMode = 'world';
    ui.restartConfirmUntilMs = 0;
    if (onlineState.consent) void loadWorld(weekOf(Date.now()));
    buildIntroPanel();
  });
  must(document.getElementById('unlockB'), '［解放］').addEventListener('click', () => {
    ui.introMode = 'unlock';
    buildIntroPanel();
  });
  for (const b of el.querySelectorAll<HTMLElement>('button[data-trial]'))
    b.addEventListener('click', () => {
      const k = must(b.dataset['trial'], '試練の鍵'),
        T = new Set(saved.progress.trials || []);
      if (T.has(k)) T.delete(k);
      else T.add(k);
      saved.progress.trials = [...T];
      saveMeta();
      buildIntroPanel();
    });
  must(document.getElementById('galR'), '［試しの間］').addEventListener('click', () => openRange());
  if (autoBtn) must(document.getElementById('autoB'), '［自動で試す］').addEventListener('click', () => startAuto());
  if (devBtn)
    must(document.getElementById('galDev'), '［開発用モード］').addEventListener('click', () => {
      saved.unlockAll = !saved.unlockAll;
      try {
        localStorage.setItem('al_dev', saved.unlockAll ? '1' : '0');
      } catch (er) {}
      buildIntroPanel();
    });
  for (const b of el.querySelectorAll<HTMLElement>('button.sl[data-d]'))
    b.addEventListener('click', () => {
      ui.startDepth = +must(b.dataset['d'], '始める深さ');
      for (const o of el.querySelectorAll('button.sl[data-d]')) {
        const on = o === b;
        o.classList.toggle('on', on);
        must(o.querySelector('.mk'), '選んだ印').innerHTML = on ? '&gt;' : ' ';
      }
    });
  // oxlint-disable-next-line typescript/consistent-type-assertions -- シードの欄は、上で <input> で作った
  const si = document.getElementById('seedIn') as HTMLInputElement | null;
  if (si) si.value = seedKeep;
}
// 後から（持ち主と分かった時・ゲームの用意ができた時）タイトルを描き直す。シードの欄に打っている間は、離れてから
// （描き直すと欄が作り直され、iPhone では打っている途中にキーボードが閉じるため）
export function redrawIntroLater(): void {
  const si = document.getElementById('seedIn');
  if (si && document.activeElement === si) {
    si.addEventListener('blur', () => buildIntroPanel(), { once: true });
    return;
  }
  buildIntroPanel();
}

/** タイトルの画面を用意する：記録を読み、タイトルを描き、[迷宮に入る] を受け取る */
export function initIntro(): void {
  seedKeep = '';
  saved.progress = loadMeta();
  // タイトルの試練欄が開発モードに依存するので、描画前に設定を読む。
  try {
    saved.unlockAll = localStorage.getItem('al_dev') === '1';
  } catch (e) {}
  buildIntroPanel();
  initFitIntro();
  // the title panel can be rebuilt, so its [迷宮に入る] is caught on the panel itself
  must(document.getElementById('intropanel'), 'タイトルの枠 #intropanel').addEventListener('click', (e) => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- 押された所は画面の部品
    const tg = e.target as Element | null,
      hit = (sel: string): boolean => !!(tg && tg.closest && tg.closest(sel));
    if (hit('#cont')) {
      const s = saved.runSavingEnabled ? loadRun() : null;
      if (s) resumeRun(s);
      else buildIntroPanel();
      return;
    }
    if (hit('#enter')) enterMaze();
  });
}
/**
 * 新しい探索に入る。week があれば、その週の「同じ世界」（online は、入る時に決めた、つなぐか）。
 * 保存してある探索がある時は、もう一度押して確かめる（4秒）。確かめたら、保存を消して新しく入る
 */
function enterMaze(week?: number, online?: boolean): void {
  if (saved.runSavingEnabled && !(ui.restartConfirmUntilMs > performance.now()) && loadRun()) {
    ui.restartConfirmUntilMs = performance.now() + 4000;
    redrawIntroLater();
    setTimeout(() => {
      if (ui.restartConfirmUntilMs && ui.restartConfirmUntilMs <= performance.now() && !ui.started) {
        ui.restartConfirmUntilMs = 0;
        redrawIntroLater();
      }
    }, 4100);
    return;
  }
  ui.restartConfirmUntilMs = 0;
  dropRun();
  if (online !== undefined) setOnline(online);
  const t0 = performance.now();
  sndInit();
  // oxlint-disable-next-line typescript/consistent-type-assertions -- シードの欄は buildIntroPanel が <input> で作る
  const seedInput = ((document.getElementById('seedIn') as HTMLInputElement | null)?.value || '').trim();
  let regenerateLevel = false;
  adventure.week = week;
  adventure.echo = undefined;
  if (week !== undefined) {
    adventure.runSeed = weekSeed(week);
    adventure.shotSequence = 0;
    ui.introMode = 'main';
    ui.startDepth = 1;
    regenerateLevel = true;
  } else if (/^[0-9]{1,10}$/.test(seedInput)) {
    const n = Number(seedInput) >>> 0;
    if (n !== adventure.runSeed) {
      adventure.runSeed = n;
      adventure.shotSequence = 0;
      regenerateLevel = true;
    }
  }
  if (ui.startDepth !== currentLocation.depth) {
    currentLocation.depth = ui.startDepth;
    regenerateLevel = true;
  }
  if (regenerateLevel) {
    currentLocation.branch = null;
    currentLocation.realm = null;
    currentLocation.inter = null;
  }
  fight.rains = [];
  fight.marks = [];
  fight.zones = [];
  fight.laters = [];
  adventure.dead = false;
  {
    const de = document.getElementById('death');
    if (de) de.classList.remove('show', 'won');
  }
  resetRunProgress();
  if (regenerateLevel) newLevel();
  placeLanterns();
  beginPlay();
  took('start', t0);
}
/** タイトルを閉じて、迷宮で遊び始める（新しく入る時と、続きから遊ぶ時） */
function beginPlay(): void {
  ui.started = true;
  document.body.classList.add('started');
  if (currentLocation.level) showStratum(currentLocation.level.stratum);
  startDawn();
  must(ui.introEl, 'タイトルの画面 #intro').classList.add('gone');
  must(graphics.canvas, '描く画面').focus();
  tryLock();
  updateResume();
}
/**
 * 保存してある探索 s の続きから遊ぶ：探索の始めの手に戻してから、保存した状態を入れ、今いる場所の階を入り口から作り、体力を保存した値に戻す
 * （階を作る処理は、階段を降りた時の回復をしない。まだ遊び始めていないため）
 */
function resumeRun(s: RunSave): void {
  const t0 = performance.now();
  sndInit();
  fight.rains = [];
  fight.marks = [];
  fight.zones = [];
  fight.laters = [];
  {
    const de = document.getElementById('death');
    if (de) de.classList.remove('show', 'won');
  }
  resetRunes();
  explorationByPlace.clear();
  currentLocation.arrive = null;
  currentLocation.transition = null;
  currentLocation.lastStratum = null;
  player.fall = false;
  applyRun(s);
  // タイトルの裏の階を外してから作る（階を作る初めに、選んでいない枠の選択を、今の階で片付ける処理があり、タイトルの裏の階で片付けると枠を失うため）
  currentLocation.level = null;
  newLevel();
  placeLanterns();
  restoreExtra(s);
  player.hp = s.hp;
  renderHotbar();
  renderStatus();
  beginPlay();
  took('resume', t0);
}
