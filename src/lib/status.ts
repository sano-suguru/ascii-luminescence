import { eelAbove } from './moves.ts';
import { brimSigns } from './brim.ts';
import { trades } from './workshops.ts';
import { burning, lights, lanternStory, marketSigns } from './lanterns.ts';
import { carvings, rubbingRows, sigil } from './rubbings.ts';
import { lookup, nth } from './array.ts';
import { sAlarm, sAlert, sChime, sHowl, sRoar, soundStats } from './audio.ts';
import { cssOf } from './color.ts';
import { canIdentify } from './cover.ts';
import { glyphIndex } from './glyphs.ts';
import { equippedCharmCount } from './gear.ts';
import { LIGHT_COLS, LIGHT_NAMES, markHeight } from './hud.ts';
import { say, sayTitle } from './lang.ts';
import { legendLine, oracleRows } from './legend.ts';
import { cellLight } from './lightmap.ts';
import { msg } from './log.ts';
import { monsterName } from './names.ts';
import { addDynamicGlyph } from './particles.ts';
import { padKey } from './padset.ts';
import { expNeed } from './progress.ts';
import { clamp } from './rng.ts';
import { REACT } from './runes.ts';
import {
  currentLevel,
  type Mob,
  adventure,
  clock,
  currentLocation,
  hudInfo,
  keys,
  lantern,
  player,
  saved,
  stealth,
  ui,
  vfx,
} from './state.ts';
import { SPECIALS } from './strata.ts';
import { boxText, visW, wrapPlain } from './text.ts';
import { trialOn } from './unlocks.ts';
import { BRANCHES, CELL, MAP_HEIGHT, MAP_WIDTH, REALMS, TILE_WALL, TILE_CRYSTAL, cellCenter } from './world.ts';

/** 止まっているか（装備の画面・メニュー・F2 の画面・祭壇の画面・レベルアップの画面のどれかが開いている） */
export const isPaused = (): boolean =>
  ui.invOpen ||
  ui.menuOpen ||
  ui.dbgOpen ||
  ui.altarOpen ||
  ui.lvlOpen ||
  // 縦向きで止めるのは、生きて探索している間だけ（結果の画面では横にする案内が隠れるので、止めると［新しい探索へ］の後に黙って固まる）
  (ui.portrait && ui.started && !adventure.dead);
/** 今いる場所の名前（特別な階・異界・支道とその階、ふつうの階は深さ） */
export function placeLabel(): string {
  if (currentLocation.inter) return sayTitle(lookup(SPECIALS, currentLocation.inter.key).name);
  if (currentLocation.realm) return sayTitle(lookup(REALMS, currentLocation.realm.key).name);
  if (currentLocation.branch)
    return `${sayTitle(lookup(BRANCHES, currentLocation.branch.key).name)} ${currentLocation.branch.lvl}/${currentLocation.branch.len}`;
  return String(currentLocation.depth);
}
// 視界の再計算は約0.1秒おき。転移や暗転では次の計算を待つと一度前の場所を説明してしまう。
export function clearLook(): void {
  ui.aimMon = null;
  ui.lookChanged = null;
  ui.lookPend = '';
  ui.lookPendT = 0;
  if (ui.lookHTML) {
    ui.lookHTML = '';
    if (ui.lookEl) ui.lookEl.innerHTML = '';
  }
}
/** 画面の下の一言（同じなら書き直さない）。出した番号を返す（呼ぶたびに増える。clearHint に渡す） */
export function showHint(h: string): number {
  const n = ++ui.hintSeq;
  if (h === ui.hintHTML) return n;
  ui.hintHTML = h;
  const el = document.getElementById('hint');
  if (el) el.innerHTML = h;
  return n;
}
/** 番号 n の一言を消す。その後に別の一言が出ていれば（showHint が呼ばれていれば）、消さない */
export function clearHint(n: number): void {
  if (ui.hintSeq === n) showHint('');
}
/** 画面の下に一言を出し、ms ミリ秒後に消す（その間に別の一言が出ていれば、消さない） */
export function flashHint(h: string, ms: number): void {
  const n = showHint(h);
  setTimeout(() => clearHint(n), ms);
}

/**
 * 明るさと気配：足元の明るさ（灯り・光る生き物・手元の灯り）から明るさの段を決め、生き物に気づかれる範囲と手元の灯りを変える。
 * 段か忍び足か見つかっているかが変わったら、状態の表示を描き直す
 */
export function updateStealth(dt: number): void {
  const l = cellLight(player.x, player.z);
  let L = 0.3 * nth(l, 0) + 0.55 * nth(l, 1) + 0.15 * nth(l, 2);
  for (const m of currentLocation.monsters) {
    if (m.ty.light > 0 && !m.ty.invisible && m.down === undefined && (m.ty.form !== 'eel' || eelAbove(m.surf))) {
      const d = Math.hypot(m.x - player.x, m.z - player.z);
      if (d < m.ty.light) L += (1 - d / m.ty.light) ** 2 * 0.6;
    }
  }
  L += stealth.sneak ? 0.02 : 0.12;
  stealth.lum += (L - stealth.lum) * Math.min(1, dt * 4);
  stealth.level = stealth.lum < 0.25 ? 0 : stealth.lum < 0.85 ? 1 : 2;
  const moving = Math.hypot(player.vx, player.vz) > 0.3,
    running = moving && (keys['ShiftLeft'] || keys['ShiftRight']) && !stealth.sneak;
  stealth.range =
    nth([4.5, 8, 14], stealth.level) *
    (stealth.sneak ? 0.6 : 1) *
    (running ? 1.6 : moving ? 1 : 0.75) *
    Math.max(0.4, 1 - 0.25 * equippedCharmCount('hush')) *
    (trialOn('dusk') ? 0.7 : 1);
  lantern.r += ((stealth.sneak ? 3.4 : 8.2) * (trialOn('dusk') ? 0.6 : 1) - lantern.r) * Math.min(1, dt * 3);
  lantern.k += ((stealth.sneak ? 0.35 : 1) - lantern.k) * Math.min(1, dt * 3);
  const seen = currentLocation.monsters.some((m) => m.noticed && !m.dead && Math.hypot(m.x - player.x, m.z - player.z) < 26);
  const key = stealth.level + '|' + stealth.sneak + '|' + seen + (ui.started ? brimSigns() : '');
  stealth.seen = seen;
  if (key !== stealth.hudKey) {
    stealth.hudKey = key;
    renderStatus();
  }
}
/** 状態の表示：体力（取り戻せる体力も）・経験とレベル・場所・明るさの段・伝説の物・見つかっているか・速さ（速さの表示がオンの時） */
export function renderStatus(): void {
  const el = document.getElementById('status');
  if (!el || !currentLocation.level) return;
  const lv = stealth.level,
    lc = LIGHT_COLS[lv];
  const meter = ['.', ':', '*']
    .map((g, k) => (k <= lv ? `<span class="glow" style="color:${String(lc)}">${g}</span>` : `<span class="dim">${g}</span>`))
    .join(' ');
  let l4 = '';
  if (stealth.seen) l4 += say('<span class="glow" style="color:#ff6a4a">!</span> <span class="lab">見つかっている</span>');
  const warning = ui.started ? brimSigns() : '';
  if (warning) l4 += (l4 ? '  ' : '') + '<span style="color:#ffd26c">* ' + say('硫黄') + ' ' + warning + '</span>';
  const light = burning(currentLocation.level.lanterns);
  const place = placeLabel(),
    rubbing = currentLocation.level.rubbing;
  let sign = '';
  if (rubbing) {
    const mark = '  [' + sigil(rubbing.key) + ']' + (rubbing.paired ? ' +1' : '');
    const long = mark + ' ' + say(carvings[rubbing.key].name);
    sign = ' <span style="color:#98e6dc">' + (visW(place + long) <= 32 ? long : mark) + '</span>';
  }
  const hp = player.hp || 0,
    hpR = clamp(hp / adventure.maxHp, 0, 1),
    hpN = Math.round(hpR * 20),
    rlN = Math.max(0, Math.min(20 - hpN, Math.round(clamp((hp + (player.rally || 0)) / adventure.maxHp, 0, 1) * 20) - hpN)),
    hpC = vfx.hpFlash > 0 ? '#fff0d8' : hpR > 0.5 ? '#ff8a7a' : hpR > 0.25 ? '#ffb05a' : '#ff4a3a';
  const hpLine = say`<span class="glow" style="color:${hpC}">${'#'.repeat(hpN)}</span><span style="color:#d9874a">${'='.repeat(rlN)}</span><span class="dim">${'.'.repeat(20 - hpN - rlN)}</span>  <span class="lab">体力 ${Math.ceil(hp)}/${adventure.maxHp}</span>`;
  const xf = Math.round(clamp(adventure.progress.exp / expNeed(adventure.progress.n), 0, 1) * 20),
    xpLine = `<span style="color:#c8b6ff">${'-'.repeat(xf)}</span><span class="dim">${'.'.repeat(20 - xf)}</span>  <span class="lab">Lv${adventure.progress.n}</span>`;
  el.innerHTML =
    hpLine +
    '\n' +
    xpLine +
    `\n<span class="glow" style="color:#ffbf6a">&gt; ${place}</span>${sign}\n${meter}  <span class="lab">${say(String(LIGHT_NAMES[lv]))}</span>` +
    (light
      ? '  <span style="color:#98e6dc">' + lights[light].rune + ' <span class="lab">' + say(lights[light].name) + '</span></span>'
      : '') +
    (ui.started ? '\n' + legendLine() : '') +
    (l4 ? '\n' + l4 : '') +
    (ui.perfOn
      ? say`\n<span class="lab">${hudInfo.fps} fps   文字 ${(hudInfo.glyphCount / 10000).toFixed(1)}万   描画 ${(hudInfo.chunksDrawn / 10000).toFixed(1)}万   生き物 ${currentLocation.monsters.length}</span>` +
        sndLine()
      : '');
}
/** 速度の表示の、音切れを測る行（音の部品が無ければ空。途切れの数が取れないブラウザでは「-」） */
function sndLine(): string {
  const s = soundStats();
  if (!s) return '';
  const under = s.under === null ? '-' : say`${s.under}回 ${s.underMs ?? 0}ms`;
  return say`\n<span class="lab">音の途切れ ${under}   曲の遅れ ${s.late}回 最大 ${s.lateMax}ms</span>`;
}
const f = (t: string): string => `<span class="f">${t}</span>`;
/** 年代記の枠の行（この探索の文明と、王たちの出来事。年代記が無ければ空）。案内の欄 #help と、メニューの中に出す */
export function chronRows(compact = false, screenWidth = globalThis.innerWidth): string[] {
  const H = adventure.history;
  if (!H) return [];
  // メニューの文字を縮められる下限でも、左右の枠と余白を残す。長い時は縦に送る。
  const width = screenWidth ? Math.max(32, Math.floor((screenWidth - 64) / 7) - 4) : Infinity;
  const title = say`+-- 年代記 ── ${H.civ.name}（${H.civ.ep}）`;
  const narrow = visW(title) + 4 > width;
  const lines = [f(narrow ? '+-- ' + say('年代記') : title)];
  if (narrow) lines.push(f('|') + ' ' + say`${H.civ.name}（${H.civ.ep}）`);
  for (const kind of adventure.runState.trades ?? []) {
    const item = trades[kind];
    lines.push(f('|') + ' ' + item.rune + ' ' + say(item.name) + (compact ? '' : '  ' + say(item.hint)));
  }
  lines.push(...oracleRows(f('|')));
  if (adventure.runState.rubbings?.length) lines.push(...rubbingRows(adventure.runState.rubbings, f('|'), compact), f('|'));
  H.events.forEach((e) => {
    const r = nth(H.rulers, e.ruler);
    lines.push(`${f('|')} <b>${say`${r.title} ${r.name}`}</b>`);
    lines.push(`${f('|')}   ${say(e.text)}`);
  });
  const count = Object.values(adventure.runState.lanterns ?? {}).filter((v) => v.chosen).length;
  if (count) lines.push(f('|') + ' ' + say('火を宿した灯籠') + '  ' + count);
  const lamps = currentLocation.level?.lanterns;
  if (lamps?.chosen) lines.push(f('|') + ' ' + say(lanternStory(lamps.region)));
  if (Object.values(adventure.runState.lanterns ?? {}).some((s) => s.region === 'town' && s.read))
    for (const s of marketSigns(adventure.runSeed, adventure.runState.layout)) lines.push(f('|') + ' ' + s);
  const light = burning(lamps);
  if (light) lines.push(f('|') + ' ' + say(lights[light].name) + '  ' + say(lights[light].hint));
  lines.push(f('+------------------------------'));
  const edge = f('|');
  return lines.flatMap((line) => {
    if (!line.startsWith(edge) || visW(line) <= width) return [line];
    // 本文だけを折る。タグをまたいで切ると、右端の縦線まで本文の色になる。
    const text = line
      .slice(edge.length)
      .replace(/<[^>]*>/g, '')
      .trimStart();
    return wrapPlain(text, width - 3).map((t) => edge + '  ' + t);
  });
}
/** 年代記を、案内の欄 #help に書く */
export function renderChron(): void {
  const el = document.getElementById('help');
  if (!el || !adventure.history) return;
  el.innerHTML = boxText(chronRows(true));
}
/**
 * 操作の案内の枠の行（操作と、今の深さ・場所・見たマスの割合・シード）。案内の欄 #help と、メニューの中に出す。
 * 操作案内は最後に使った入力機器に合わせる。
 */
export function helpRows(): string[] {
  const K = (t: string): string => `<b>${t}</b>${' '.repeat(Math.max(1, 15 - visW(t)))}`;
  // キーとマウスの案内は、2組ずつ並べる。列の幅は、今の言葉で一番長い物に合わせる
  const keys = [
      ['WASD', say('移動'), say('マウス'), say('視点')],
      [say('左クリック'), say('左手'), say('右クリック'), say('右手')],
      [say('ホイール'), say('次のビルド'), 'Space', say('回避')],
      ['Shift', say('走る')],
      ['Tab', say('装備'), 'Esc', say('メニュー')],
    ],
    wide = [0, 1, 2].map((c) => Math.max(...keys.map((r) => visW(r[c] ?? '')))),
    keyRow = (i: number): string => {
      const r = nth(keys, i);
      return `${f('|')} ${r.map((t, c) => (c % 2 ? '' : '<b>') + t + (c % 2 ? '' : '</b>') + (c < r.length - 1 ? ' '.repeat(nth(wide, c) - visW(t) + (c % 2 ? 3 : 2)) : '')).join('')}`;
    };
  const keysRows = ui.pad
    ? [
        say`${f('|')} ${K(say('左スティック'))}移動。押し込むと走る（止まるまで）`,
        say`${f('|')} ${K(say('右スティック'))}視点`,
        say`${f('|')} ${K(`${padKey('LT')} ${padKey('RT')}`)}左手と右手。引いて詠唱、満ちたら離して放つ`,
        say`${f('|')} ${K(say`${padKey('LB')} か ${padKey('A')}`)}転がってかわす`,
        say`${f('|')} ${K(padKey('RB'))}次のビルドへ`,
        say`${f('|')} ${K(padKey('Y'))}装備の画面`,
        say`${f('|')} ${K(padKey('START'))}メニュー`,
      ]
    : ui.touch
      ? [
          say`${f('|')} ${K(say('左半分'))}押すとスティック。倒して移動、端まで倒すと走る`,
          say`${f('|')} ${K(say('右半分'))}なぞって視点`,
          say`${f('|')} ${K(say('[右手] [左手]'))}押して詠唱、満ちたら離して放つ`,
          say`${f('|')} ${K(say('[回避]'))}転がってかわす`,
          say`${f('|')} ${K(say('[持ち替え]'))}次のビルドへ（2つ以上保存した時に出る）`,
          say`${f('|')} ${K(say('[装備]'))}装備の画面`,
          say`${f('|')} ${K(say('[メニュー]'))}メニュー`,
          say`${f('|')} 選ぶ画面は、1回押すと説明、もう1回で決まる`,
        ]
      : [keyRow(0), keyRow(1), say`${f('|')} 押して詠唱、満ちたら離して放つ`, keyRow(2), keyRow(3), keyRow(4)];
  return [
    f(say('+-- 操作 ----------------------')),
    ...keysRows,
    say`${f('|')} 方位の輪は上が正面。金の > は下り階段`,
    say`${f('|')} 立ち止まると、辺りを自動で調べる`,
    f('|'),
    say`${f('|')} 深度 ${currentLocation.depth}${currentLocation.branch || currentLocation.realm ? say`（${placeLabel()}）` : ''}    地図 ${hudInfo.explored}%`,
    say`${f('|')} シード ${adventure.runSeed}`,
    f('+------------------------------'),
  ];
}
/** 操作の案内を、案内の欄 #help に書く */
export function renderHelp(): void {
  const el = document.getElementById('help');
  if (!el || !currentLocation.level) return;
  el.innerHTML = boxText(helpRows());
}
/** 操作の案内を出す・消す（年代記は閉じる） */
export function setHelp(on: boolean): void {
  ui.helpOn = on;
  ui.chronOn = false;
  const el = document.getElementById('help');
  if (!el) return;
  if (on) renderHelp();
  el.classList.toggle('off', !on);
}
/** 魔導書の枠の行（見つけた反応と、まだ見ていない反応）。メニューの中に出す */
export function bookRows(): string[] {
  return [
    f(say('+-- 魔導書 ── 見つけた反応')),
    ...Object.entries(REACT).map(([k, r]) =>
      saved.knownReactions.has(k)
        ? `${f('|')} <b>${say(r.name)}</b>  <span class="lab">${say(r.pair)}</span>\n${f('|')}   ${say(r.desc)}`
        : say`${f('|')} <span class="dim">？？？　まだ見ていない</span>`,
    ),
    f('|'),
    say`${f('|')} <span class="lab">両手に違う性質を宿し、同じ敵に重ねると何かが起きる</span>`,
    say`${f('|')} <span class="lab">記録は探索をまたいで残る</span>`,
    f('+------------------------------'),
  ];
}
/** 表示の量を、通常・最小・なしの順に変える（dir が -1 なら逆に。なし以外は、画面の下に少しの間だけ出す） */
export function cycleUi(dir = 1): void {
  ui.uiMode = (ui.uiMode + dir + 3) % 3;
  document.body.classList.toggle('ui-min', ui.uiMode === 1);
  document.body.classList.toggle('ui-none', ui.uiMode === 2);
  if (ui.uiMode < 2) {
    flashHint(ui.uiMode === 0 ? say('表示：通常') : say('表示：最小'), 1200);
  }
}
/**
 * 生き物 m がこちらに気づいた。監視の機械は警報を鳴らして周りを起こし、野営の群れは遠吠えで仲間を起こし、猟犬は遠吠えを上げ、
 * 忘れられた獣は目を覚ます（伝言を出してここで終わる）。ほかは群れごと気づき、同じ群れの伝言は12秒あける
 */
export function onNoticed(m: Mob): void {
  const seen = canIdentify(m),
    // 座標なしの音は左右を無作為に振る。向きの分からない警報は聞き手の真ん中で鳴らす。
    x = seen ? m.x : player.x,
    z = seen ? m.z : player.z;
  if (m.ty.watcher && !m.alarmed) {
    m.alarmed = true;
    sAlarm(x, z);
    vfx.shake = Math.max(vfx.shake, 0.15);
    msg(
      seen
        ? say`<b style="color:${cssOf(m.ty.col)}">R</b>${monsterName(m)}が赤い光を明滅させ、警報を鳴らした！`
        : say('警報が鳴り響いた！'),
    );
    for (const o of currentLocation.monsters) {
      if (o === m || o.ty.critter || o.dead) continue;
      if (Math.hypot(o.x - m.x, o.z - m.z) < 22) {
        o.sleep = false;
        o.aware = Math.max(o.aware ?? NaN, 1.05);
      }
    }
  }
  if (m.ty.snap && !m.howled) {
    for (const o of currentLocation.monsters) if (o.ty.snap) o.howled = true;
    sHowl(x, z);
    msg(
      seen
        ? say`<b style="color:${cssOf(m.ty.col)}">s</b>${monsterName(m)}が遠吠えを上げた。野営地じゅうが、こちらを向く。`
        : say('遠吠えが重なり、辺りが騒がしくなる。'),
    );
    for (const o of currentLocation.monsters) {
      if (!o.ty.snap || o === m) continue;
      if (Math.hypot(o.x - m.x, o.z - m.z) < 30) {
        o.sleep = false;
        o.aware = Math.max(o.aware ?? NaN, 1.05);
      }
    }
  }
  if (m.ty.hound && !m.howled) {
    for (const o of currentLocation.monsters) if (o.g === m.g) o.howled = true;
    sHowl(x, z);
  }
  if (m.ty.beast && !m.woke) {
    m.woke = true;
    m.noticed = true;
    m.sleep = false;
    m.aware = 1.25;
    vfx.shake = Math.max(vfx.shake, 0.6);
    sRoar();
    if (seen) beastAwake(m);
    else {
      m.seen = false;
      msg(say('地を揺らす咆哮が響いた。'));
    }
    return;
  }
  const g = m.g ?? NaN,
    grp = g >= 0 ? currentLocation.monsters.filter((o) => o.g === m.g) : [m];
  for (const o of grp) {
    o.noticed = true;
    o.sleep = false;
    o.aware = Math.max(o.aware ?? NaN, 1);
    o.mark = 0;
  }
  const k = g >= 0 ? 'g' + g : 'm' + currentLocation.monsters.indexOf(m);
  if (clock.gameTimeSeconds - (ui.noticeMsgT[k] || -99) > 12) {
    ui.noticeMsgT[k] = clock.gameTimeSeconds;
    const together = seen && grp.some((o) => o !== m && canIdentify(o));
    msg(
      seen
        ? say`<b style="color:#ff6a4a">!</b>${monsterName(m)}${together ? 'の群れ' : ''}があなたに気づいた！`
        : say('<b style="color:#ff6a4a">!</b>何かに気づかれた！'),
    );
    sAlert(x, z);
  }
}

/** 見えない所で目覚めた時は、姿を見せた時に初めて名前と伝承を告げる。 */
export function beastAwake(m: Mob, justWoke = true): void {
  m.seen = true;
  msg(
    justWoke
      ? say`<b style="color:${cssOf(m.ty.col)}">X</b>${monsterName(m)}が目を覚まし、こちらを見た。`
      : say`<b style="color:${cssOf(m.ty.col)}">X</b>${monsterName(m)}がこちらを見ている。`,
  );
  msg(say`<b style="color:${cssOf(m.ty.col)}">X</b>──年代記に記された、あの獣だ。${String(m.ty.lore)}`);
}
/** 物音（x・z から r まで。近いほど、生き物の気づく度合いを amt まで上げる。0.35 を超えた眠っている生き物は起きる） */
export function makeNoise(x: number, z: number, r: number, amt: number): void {
  for (const m of currentLocation.monsters) {
    const d = Math.hypot(m.x - x, m.z - z);
    if (d > r) continue;
    m.aware = Math.min(1.25, (m.aware ?? NaN) + amt * (1 - d / r));
    if (m.sleep && m.aware > 0.35) {
      m.sleep = false;
      m.wait = 0.6;
    }
  }
}
/** 飛ぶ生き物が通れる所か（マップの中で、壁と水晶の塊のほか） */
export const flyOpen = (x: number, z: number): boolean => {
  const cx = Math.floor(x / CELL),
    cz = Math.floor(z / CELL);
  if (cx < 0 || cz < 0 || cx >= MAP_WIDTH || cz >= MAP_HEIGHT) return false;
  const tt = currentLevel().tile[cz * MAP_WIDTH + cx];
  return tt !== TILE_WALL && tt !== TILE_CRYSTAL;
};
/**
 * 立ち止まって辺りを調べる：1.5秒立ち止まると、そのマスで一度だけ、近くの隠された罠（4.5マス）と、化けた生き物（9）を見つける。
 * 見つけたら、音と伝言で知らせる
 */
export function updateSearch(dt: number): void {
  const still = Math.hypot(player.vx, player.vz) < 0.3,
    pc = Math.floor(player.z / CELL) * MAP_WIDTH + Math.floor(player.x / CELL);
  if (!still) {
    player.stillT = 0;
    return;
  }
  player.stillT += dt;
  if (player.stillT < 1.5 || player.searchedAt === pc) return;
  player.searchedAt = pc;
  let found = 0;
  for (const tr of currentLevel().traps || []) {
    if (!tr.hidden) continue;
    const [x, z] = cellCenter(tr.i);
    if (Math.hypot(x - player.x, z - player.z) < CELL * 4.5) {
      tr.hidden = false;
      found++;
    }
  }
  let mim = 0;
  for (const m of currentLocation.monsters) {
    if (m.hidden && Math.hypot(m.x - player.x, m.z - player.z) < 9) {
      m.revealNow = true;
      mim++;
    }
  }
  if (found || mim) {
    sChime(player.x, player.z, 0.2);
    msg(
      say`<b style="color:#bfe4ff">?</b>立ち止まって辺りを見回した。${found ? say`隠された罠を${found}つ見つけた。` : ''}${mim ? '浮かんでいた巻物が、ぴくりと動いた。' : ''}`,
    );
  }
}

/**
 * 生き物の頭の上の印：眠っている z（上へ流れる2つ）・気づいた v（出た時に大きく）・怪しんでいる ?。
 * 争わない生き物・見えていない生き物・見えない生き物と、22より遠い（dp はカメラからの距離）時は出さない。近いほど、暗く小さくする
 * （すぐそばの敵の印が、画面の上を覆って白く飛ばないように）
 */
export function drawMark(m: Mob, t: number, dp: number): void {
  if (m.ty.peaceful || m.hidden || !m.visible || dp > 22) return;
  m.mark = (m.mark ?? NaN) + 1 / 60;
  const y = (m.y ?? NaN) + markHeight(m.ty),
    near = clamp(dp / 5, 0.25, 1),
    big = clamp(dp / 3.5, 0.4, 1);
  if (m.sleep) {
    for (let k = 0; k < 2; k++) {
      const q = (t * 0.45 + k * 0.5) % 1;
      addDynamicGlyph(
        m.x + q * 0.25,
        y + q * 0.45,
        m.z,
        glyphIndex('z'),
        (0.16 + 0.1 * (1 - q)) * (k ? 0.8 : 1) * big,
        0.55 * (1 - q) * near,
        0.6 * (1 - q) * near,
        1.0 * (1 - q) * near,
      );
    }
  } else if (m.noticed) {
    if ((m.wind ?? 0) > 0 || (m.charge ?? 0) > 0) return;
    const pop = 1 + Math.max(0, 1 - m.mark * 3) * 0.6;
    addDynamicGlyph(m.x, y + Math.sin(t * 6) * 0.03, m.z, glyphIndex('v'), 0.29 * pop * big, 1.45 * near, 0.63 * near, 0.27 * near);
  } else if ((m.aware ?? NaN) > 0.35) {
    addDynamicGlyph(m.x, y + Math.sin(t * 3) * 0.04, m.z, glyphIndex('?'), 0.32 * big, 2.0 * near, 1.7 * near, 0.5 * near);
  }
}
