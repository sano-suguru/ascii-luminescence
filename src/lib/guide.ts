// 始めの案内：操作や決まりが初めて要る所で、画面の下（#hint）に一言だけ出す（updateGuide。src/lib/loop.ts の tick が呼ぶ）。
// 出した一言は、その通りにするか、しばらく出し続けると済んだことにし、記録 META の guide に残して二度と出さない。言われる前にできていた事は、出さずに済みにする。
// 一言を足す時は LESSONS に1行足す（上にある物ほど先に出す。急ぐ物を上に置く）。文は、遊び方（マウス・指・パッド）に合わせて byInput で分ける。
import { must } from './array.ts';
import { losClear } from './aim.ts';
import { say } from './lang.ts';
import { padKey } from './padset.ts';
import { saveMeta } from './save.ts';
import { type Guide, adv, gear, guide, here, keys, player, saved, ui } from './state.ts';
import { clearHint, isPaused, showHint } from './status.ts';
import { byInput } from './touch.ts';
import { CELL, cpos } from './world.ts';

/** 今の階 */
const level = () => must(here.D, '今の階 here.D');

/** マス i を見たか */
const seen = (i: number): boolean => here.explored[i] === 1;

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
}
/** 見えていて、r m より近い敵（穏やかな生き物と、倒れた物は除く） */
const foeNear = (r: number, ok: (m: (typeof here.monsters)[number]) => boolean): boolean =>
  here.monsters.some(
    (m) =>
      !m.ty.peaceful &&
      !m.ty.critter &&
      !m.dead &&
      m.visible &&
      ok(m) &&
      Math.hypot(m.x - player.x, m.z - player.z) < r &&
      losClear(player.x, 1.5, player.z, m.x, 1, m.z),
  );
/** 武器を持っている手（右手が先。どちらも空なら右手） */
const armed = (): 'L' | 'R' => (!gear.hands?.R.atk && gear.hands?.L.atk ? 'L' : 'R');
/** マス i までの m */
const far = (i: number): number => {
  const [x, z] = cpos(i);
  return Math.hypot(x - player.x, z - player.z);
};

export const LESSONS: Lesson[] = [
  {
    id: 'roll',
    when: () => foeNear(6, (m) => (m.wind ?? 0) > 0),
    done: () => !!player.roll,
    text: () =>
      say`<b>!</b> が出たら、攻撃が来る合図。${byInput('<b>Space</b>', say('<b>[回避]</b>'), `<b>${padKey('LB')}</b>`)} で転がって、かわす`,
    max: 6,
  },
  {
    id: 'cast',
    // 眠っている敵のそばでも出す（初めの一撃を、眠っている相手で試せる）
    when: (g) => foeNear(14, (m) => m.aware > 0.5) || (g.walked > 3 && foeNear(8, (m) => !!m.sleep)),
    done: (g) => g.shot,
    text: () =>
      say`${armed() === 'R' ? byInput(say('<b>右クリック</b>'), say('<b>[右手]</b>'), `<b>${padKey('RT')}</b>`) : byInput(say('<b>左クリック</b>'), say('<b>[左手]</b>'), `<b>${padKey('LT')}</b>`)} を押し続けて溜め、照準が満ちたら離して放つ`,
    max: 14,
  },
  {
    id: 'hide',
    when: (g) => g.walked > 3 && foeNear(16, (m) => m.aware <= 0 && !m.noticed),
    done: () => false,
    text: () => say`まだ気づかれていない。眠っている敵には、一撃が3倍効く。暗い所ほど見つかりにくい`,
    max: 6,
  },
  {
    id: 'pack',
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
    when: () => !here.branch && !here.realm && level().stairs >= 0 && far(level().stairs) < 7 * CELL && seen(level().stairs),
    done: () => false,
    text: () => say`<b>&gt;</b> は下り階段。降りると、この階には戻れない。先に見て回ってもいい`,
    max: 7,
  },
  {
    id: 'run',
    when: (g) => g.walked > 14 && !foeNear(18, () => true),
    done: (g) => g.ran > 0.8,
    text: () =>
      byInput(say('<b>Shift</b> を押しながら歩くと走る'), say('スティックを端まで倒すと走る'), say('<b>左スティック</b>を押し込むと走る')),
    max: 8,
  },
  {
    id: 'look',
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
    past = (saved.META.guide ??= []);
  if (past.length >= LESSONS.length || !ui.started || ui.gallery || adv.dead || here.trans) return;
  const c = gear.castSt,
    d = Math.hypot(player.x - g.x, player.z - g.z);
  g.x = player.x;
  g.z = player.z;
  // 1コマで大きく動いた時（階に入った・飛ばされた）は、歩いた分に数えない
  if (d < 1) g.walked += d;
  if (d > 0 && d < 1 && (keys['ShiftLeft'] || keys['ShiftRight'])) g.ran += dt;
  if (c) g.cast = c.t;
  else if (g.cast > 0) {
    if (g.cast > 0.25) g.shot = true;
    g.cast = 0;
  }
  const finish = (l: Lesson): void => {
    past.push(l.id);
    saveMeta();
    if (g.id !== l.id) return;
    clearHint(g.n);
    g.id = '';
    g.gap = 1.5;
  };
  for (const l of LESSONS) if (!past.includes(l.id) && l.done(g)) finish(l);
  if (isPaused()) return;
  const now = LESSONS.find((l) => l.id === g.id);
  if (now) {
    // ほかの一言（塞がれた・音量など）に替わっていたら、それが消えるのを待って出し直す
    if (!ui.hintHTML) g.n = showHint(now.text());
    if (ui.hintSeq === g.n) g.t += dt;
    if (g.t > now.max) {
      finish(now);
      return;
    }
  } else if ((g.gap -= dt) > 0) return;
  const next = LESSONS.find((l) => !past.includes(l.id) && (l.id === g.id || l.when(g)));
  if (!next || next.id === g.id || (!now && ui.hintHTML)) return;
  g.id = next.id;
  g.t = 0;
  g.n = showHint(next.text());
}
