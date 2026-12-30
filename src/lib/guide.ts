// 一言を足す時は LESSONS に1行足す（上にある物ほど先に出す。急ぐ物を上に置く）。文は、遊び方（マウス・指・パッド）に合わせて byInput で分ける。

import { canIdentify, mobInView } from './cover.ts';
import { losClear } from './aim.ts';
import { chantHand } from './gear.ts';
import { say } from './lang.ts';
import { padKey } from './padset.ts';
import { saveMeta } from './save.ts';
import { currentLevel, type Guide, adventure, clock, gear, guide, currentLocation, keys, player, saved, ui } from './state.ts';
import { clearHint, isPaused, showHint } from './status.ts';
import { byInput } from './touch.ts';
import { CELL, cellCenter } from './world.ts';

/** マス i を見たか */
const seen = (i: number): boolean => currentLocation.explored[i] === 1;

/** 一言の案内 */
interface Lesson {
  /** 記録に残す名前（変えると、もう見た人にまた出る） */
  id: string;
  /** 出す時か */
  when: (g: Guide) => boolean;
  /** できたか */
  done: (g: Guide) => boolean;
  text: () => string;
  /** この秒だけ出し続けたら、できていなくても済みにする */
  max: number;
  /** 攻撃を受けた直後や目の前で交戦している時は読むのを後にする */
  quiet?: boolean;
}
/** 見えていて、r m より近い敵（穏やかな生き物と、倒れた物は除く） */
const foeNear = (r: number, ok: (m: (typeof currentLocation.monsters)[number]) => boolean): boolean =>
  currentLocation.monsters.some(
    (m) =>
      !m.ty.peaceful &&
      !m.ty.critter &&
      canIdentify(m) &&
      ok(m) &&
      Math.hypot(m.x - player.x, m.z - player.z) < r &&
      losClear(player.x, 1.5, player.z, m.x, 1, m.z),
  );
function castHint(): string {
  const c = gear.castSt,
    h = c?.h ?? chantHand(),
    hand = h ?? (!gear.hands?.R.atk && gear.hands?.L.atk ? 'L' : 'R'),
    key =
      hand === 'R'
        ? byInput(say('<b>右クリック</b>'), say('<b>[右手]</b>'), `<b>${padKey('RT')}</b>`)
        : byInput(say('<b>左クリック</b>'), say('<b>[左手]</b>'), `<b>${padKey('LT')}</b>`);
  if (!h) return say`${key}で攻撃`;
  if (!c) return say`${key}を長押しして詠唱`;
  return c.full ? say`${key}を離して放つ` : say`照準が満ちるまで${key}を押したまま`;
}
/** マス i までの m */
const far = (i: number): number => {
  const [x, z] = cellCenter(i);
  return Math.hypot(x - player.x, z - player.z);
};

const incoming = () => foeNear(11, (m) => (m.wind ?? 0) > 0 || (m.charge ?? 0) > 0);

export const LESSONS: Lesson[] = [
  {
    id: 'roll',
    when: incoming,
    done: () => !!player.roll,
    text: () =>
      say`<b class="evade">!</b> 左右の印が閉じる直前に ${byInput('<b>Space</b>', say('<b>[回避]</b>'), `<b>${padKey('LB')}</b>`)} で回避`,
    max: 6,
  },
  {
    id: 'cast',
    // 眠っている敵のそばでも出す（初めの一撃を、眠っている相手で試せる）
    when: (g) => foeNear(14, (m) => m.aware > 0.5) || (g.walked > 3 && foeNear(8, (m) => !!m.sleep)),
    done: (g) => g.shot,
    text: castHint,
    max: 14,
  },
  {
    id: 'hide',
    when: (g) =>
      g.walked > 3 && foeNear(16, (m) => m.aware <= 0 && !m.noticed && mobInView(m)) && !foeNear(18, (m) => m.aware > 0.5 || !!m.noticed),
    done: () => false,
    text: () => say`まだ気づかれていない。眠っている敵には、一撃が3倍効く。暗い所ほど見つかりにくい`,
    max: 6,
  },
  {
    id: 'pack',
    quiet: true,
    when: () => gear.bag.length > 0,
    done: () => ui.invOpen,
    text: () =>
      say`${byInput('<b>Tab</b>', say('<b>[装備]</b>'), `<b>${padKey('Y')}</b>`)} で装備の画面。拾ったルーンを、手や枠に付け替える`,
    max: 12,
  },
  {
    id: 'move',
    when: () => true,
    done: (g) => g.walked > 5,
    text: () =>
      byInput(
        say('<b>WASD</b> で歩く。<b>マウス</b>で見回す'),
        say('画面の<b>左半分</b>を押して倒すと歩く。<b>右半分</b>をなぞって見回す'),
        say('<b>左スティック</b>で歩く。<b>右スティック</b>で見回す'),
      ),
    max: 20,
  },
  {
    id: 'stairs',
    quiet: true,
    when: () =>
      !currentLocation.branch &&
      !currentLocation.realm &&
      !currentLevel().finalVault &&
      currentLevel().stairs >= 0 &&
      far(currentLevel().stairs) < 7 * CELL &&
      seen(currentLevel().stairs),
    done: () => false,
    text: () => say`<b>&gt;</b> は下り階段。降りると、この階には戻れない。先に見て回ってもいい`,
    max: 7,
  },
  {
    id: 'run',
    quiet: true,
    when: (g) => g.walked > 14 && !foeNear(18, () => true),
    done: (g) => g.ran > 0.8,
    text: () =>
      byInput(say('<b>Shift</b> を押しながら歩くと走る'), say('スティックを端まで倒すと走る'), say('<b>左スティック</b>を押し込むと走る')),
    max: 8,
  },
  {
    id: 'look',
    quiet: true,
    when: (g) => g.walked > 40 && !foeNear(18, () => true),
    done: () => ui.helpOn || ui.menuOpen,
    text: () =>
      byInput(
        say('操作の一覧は <b>?</b> で開く。立ち止まると、辺りを調べて隠れた物に気づく'),
        say('操作の一覧は <b>[メニュー]</b> にある。立ち止まると、辺りを調べて隠れた物に気づく'),
        say`操作の一覧は <b>${padKey('START')}</b> の中にある。立ち止まると、辺りを調べて隠れた物に気づく`,
      ),
    max: 7,
  },
];

/** 案内を dt 秒進める：できた事を済みにし、出す時になった一言を出す（同時に出すのは1つ。急ぐ物は、出している物を押しのける） */
export function updateGuide(dt: number): void {
  const g = guide,
    past = (saved.progress.guide ??= []);
  if (past.length >= LESSONS.length || !ui.started || ui.gallery || adventure.dead) return;
  const dismiss = (gap: number) => {
    clearHint(g.n);
    g.id = '';
    g.gap = gap;
  };
  const finish = (id: string) => {
    past.push(id);
    saveMeta();
    if (g.id === id) dismiss(1.5);
  };
  // 階を移ったら、その場で必要な案内を選び直す。読み始めた直後なら次の機会を残す。
  if (currentLocation.transition) {
    if (g.id === 'stairs' && g.t >= 2) finish(g.id);
    else if (g.id) dismiss(0.5);
    return;
  }
  // 手を離れる光と対決が済むまで、まだ読んでいない案内を後へ送る。
  const last = currentLocation.finalEncounter;
  if (last && (last.bossT > 0 || (last.boss && !last.boss.dead))) {
    if (g.id) dismiss(0.5);
    return;
  }
  const d = Math.hypot(player.x - g.x, player.z - g.z);
  g.x = player.x;
  g.z = player.z;
  // 1コマで大きく動いた時（階に入った・飛ばされた）は、歩いた分に数えない
  if (d < 1) g.walked += d;
  if (d > 0 && d < 1 && (keys['ShiftLeft'] || keys['ShiftRight'])) g.ran += dt;
  for (const l of LESSONS) if (!past.includes(l.id) && l.done(g)) finish(l.id);
  if (isPaused()) return;
  const now = LESSONS.find((l) => l.id === g.id);
  const since = clock.gameTimeSeconds - (player.lastHurt ?? -Infinity);
  const wait = (l: Lesson) =>
    l.quiet &&
    ((since >= 0 && since < 1.8) ||
      foeNear(13, (m) => !m.sleep && (!!m.noticed || m.aware > 0.5 || (m.wind ?? 0) > 0 || (m.charge ?? 0) > 0) && mobInView(m)));
  if (now && (wait(now) || ((now.id === 'hide' || now.id === 'stairs') && !now.when(g)))) {
    dismiss(0.5);
    if ((now.id === 'hide' || now.id === 'stairs') && g.t >= 2) finish(now.id);
  } else if (now) {
    // ほかの一言（塞がれた・音量など）に替わっていたら、それが消えるのを待って出し直す
    if (!ui.hintHTML) g.n = showHint(now.text());
    else if (now.id === 'cast' && ui.hintSeq === g.n) {
      const nextText = now.text();
      if (ui.hintHTML !== nextText) g.n = showHint(nextText);
    }
    if (ui.hintSeq === g.n) g.t += dt;
    if (g.t > now.max) {
      finish(now.id);
      return;
    }
  } else if ((g.gap -= dt) > 0 && (past.includes('roll') || !incoming())) return;
  const next = LESSONS.find((l) => !past.includes(l.id) && (l.id === g.id || (l.when(g) && !wait(l))));
  if (!next || next.id === g.id || (!now && ui.hintHTML)) return;
  g.id = next.id;
  g.t = 0;
  g.n = showHint(next.text());
}
