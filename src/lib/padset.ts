// ゲームパッドの設定と計算：見回す速さ・曲線・遊び・振動・狙いの手助けの段（設定の画面で変え、localStorage に段の番号で残す）と、
// スティックの倒しを速さに直す shapeStick、引き金をいつ押した・離したとみなすか trigStep、ボタンの呼び名 padKey（つないだ機器に合わせる）。
// パッドを毎フレーム読んで動かす処理は src/lib/gamepad.ts、パネルの中を選ぶ処理は src/lib/padnav.ts。
import { lookup, nth } from './array.ts';
import { clamp } from './rng.ts';
import { ui } from './state.ts';

/** 1つの設定（残す名前・段の値・段の名前・初めの段） */
interface Dial {
  key: string;
  values: readonly number[];
  names: readonly string[];
  at: number;
}
/**
 * look：いっぱいに倒した時に、1秒に何ラジアン回るか。curve：倒し具合を何乗するか（大きいほど、少し倒した時にゆっくり回り、狙いやすい）。
 * dead：スティックの遊び（これより浅い倒しは無い物とする。手を離しても勝手に動くパッドでは大きくする）。rumble：振動の強さ。assist：狙いの手助け（gamepad.ts の lookStep と aim.ts の aimTarget）
 */
export const PADSET: Record<'look' | 'curve' | 'dead' | 'rumble' | 'assist', Dial> = {
  look: { key: 'al_padlook', values: [1.7, 2.3, 3, 3.9, 5], names: ['とても遅い', '遅い', 'ふつう', '速い', 'とても速い'], at: 2 },
  curve: { key: 'al_padcurve', values: [1, 1.7, 2.4], names: ['まっすぐ', 'なめらか', 'とてもなめらか'], at: 1 },
  dead: { key: 'al_paddead', values: [0.06, 0.12, 0.2, 0.3], names: ['小さい', 'ふつう', '大きい', 'とても大きい'], at: 1 },
  rumble: { key: 'al_padrumble', values: [0, 0.5, 1], names: ['オフ', '弱い', '強い'], at: 2 },
  assist: { key: 'al_padassist', values: [0, 1], names: ['なし', 'あり'], at: 1 },
};
export type PadDial = keyof typeof PADSET;

/** 設定 k の今の値 */
export const padVal = (k: PadDial): number => nth(PADSET[k].values, PADSET[k].at);
/** 設定 k の今の段の名前 */
export const padName = (k: PadDial): string => nth(PADSET[k].names, PADSET[k].at);
/** 設定 k を dir だけ隣の段にして（端を越えたら反対の端へ）、残す */
export function turnDial(k: PadDial, dir: number): void {
  const d = PADSET[k],
    n = d.values.length;
  d.at = (d.at + dir + n) % n;
  try {
    localStorage.setItem(d.key, String(d.at));
  } catch {
    // 残せない時（プライベートモードなど）は、残さないだけ
  }
}
/** 残した設定を読む（ページを開いた時に1回。無い・読めない・表に無い番号なら、初めのまま） */
export function loadPadset(): void {
  try {
    for (const d of Object.values(PADSET)) {
      const s = localStorage.getItem(d.key);
      if (s !== null && /^\d$/.test(s) && Number(s) < d.values.length) d.at = Number(s);
    }
  } catch {
    // 読めない時（サンドボックスなど）は、初めのまま
  }
}

/** いっぱいに倒したとみなす深さ（端まで倒しても 1 にならないパッドがあるため） */
const FULL = 0.94;
/**
 * スティックの倒し (x, y) を、向きはそのままで、倒し具合だけ直す：遊び dead までは 0、FULL で 1、間は curve 乗。
 * 遊びを縦と横で別に取らない（別に取ると、斜めから真横へ吸い付き、ゆっくり狙う時に階段のように動く）
 */
export function shapeStick(x: number, y: number, dead: number, curve: number): [number, number] {
  const r = Math.hypot(x, y);
  if (r <= dead) return [0, 0];
  const m = Math.pow(clamp((r - dead) / (FULL - dead), 0, 1), curve);
  return [(x / r) * m, (y / r) * m];
}

/** 引き金の今：引いているか down と、引いている間は一番深い所・離している間は一番浅い所 ref */
export interface Trig {
  down: boolean;
  ref: number;
}
/**
 * 引き金：TRIG.on まで引いたら「押した」。引いた一番深い所から TRIG.back 戻ったら、その瞬間に「離した」とする（決まった深さまで戻るのを待たない。
 * 待つと、狙って離してから放つまでに遅れが出る）。離した後は、一番浅い所から TRIG.again 引けば、また「押した」。浅く引いただけの時は、TRIG.off まで戻れば「離した」。
 */
export const TRIG = { on: 0.28, back: 0.32, again: 0.16, off: 0.1 };
/** 引き金 t の深さが v になった。押した・離した時だけ 1・-1、ほかは 0 */
export function trigStep(t: Trig, v: number): -1 | 0 | 1 {
  if (t.down) {
    t.ref = Math.max(t.ref, v);
    if (v > Math.max(TRIG.off, t.ref - TRIG.back)) return 0;
    t.down = false;
    t.ref = v;
    return -1;
  }
  t.ref = Math.min(t.ref, v);
  if (v < Math.max(TRIG.on, t.ref + TRIG.again)) return 0;
  t.down = true;
  t.ref = v;
  return 1;
}

/** つないだ機器の種類（ボタンの呼び名が違う） */
export type PadKind = 'xbox' | 'ps' | 'nin' | 'deck';
/** 機器の名前（Gamepad の id）から種類を決める。分からなければ Xbox の呼び名にする（Steam は、どのパッドも Xbox 360 のパッドに見せる） */
export function padKind(id: string): PadKind {
  if (/054c|dualsense|dualshock|playstation|^wireless controller/i.test(id)) return 'ps';
  if (/057e|nintendo|joy-con|pro controller/i.test(id)) return 'nin';
  if (/28de|steam deck/i.test(id)) return 'deck';
  return 'xbox';
}
/** ボタンの呼び名（標準の並びの場所ごと。A は下、B は右、X は左、Y は上） */
const KEYS: Record<PadKind, Record<string, string>> = {
  xbox: { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT', START: 'START', L3: 'L3', R3: 'R3' },
  ps: { A: '×', B: '○', X: '□', Y: '△', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', START: 'OPTIONS', L3: 'L3', R3: 'R3' },
  nin: { A: 'B', B: 'A', X: 'Y', Y: 'X', LB: 'L', RB: 'R', LT: 'ZL', RT: 'ZR', START: '+', L3: 'L3', R3: 'R3' },
  deck: { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', START: 'START', L3: 'L3', R3: 'R3' },
};
/** 今つないでいる機器での、ボタン k の呼び名 */
export const padKey = (k: string): string => lookup(KEYS[ui.padKind], k);
