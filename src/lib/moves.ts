import type { Color } from './color.ts';
import type { Mob } from './state.ts';

/** 水面を跳ねるウナギ。phase は飛び出しから潜るまでの割合。ひれの先が見える間と、頭が水の上にある間を分ける。 */
export const EEL_LEAP = 2.6;
export const eelAbove = (phase = 0): boolean => phase > 0.08 && phase < 0.66;
export const eelLift = (phase = 0): number => 1.3 * Math.sin(Math.PI * Math.min(1, phase * 1.35));
export const eelBite = (phase: number, seconds: number): boolean => phase >= 0.16 && phase + seconds / EEL_LEAP <= 0.6;

/** ふつうの攻撃では、この間合いで構え、一歩踏み込んで放つ。 */
export const meleeReach = (m: Mob) => (m.ty.habitat === 'deep' ? 3.2 : 0.95 + 0.45 * m.ty.scale);
export const LUNGE_REACH = 0.35,
  MELEE_TELL = 0.55;

/**
 * 技の当たる所の形。disc は点のまわりの円、cone は体から向きへの扇（a は半分の角度）、line は体から向きへの帯（w は半分の幅）、
 * ring は体のまわりの輪（r0 より内側は安全）、wet は体のまわり r の中で、水に入っている者だけ
 */
export type Shape =
  | { t: 'disc'; r: number }
  | { t: 'cone'; r: number; a: number }
  | { t: 'line'; l: number; w: number }
  | { t: 'ring'; r0: number; r1: number }
  | { t: 'wet'; r: number };

/** 技1つ */
export interface Move {
  /** 傷の原因に出す名前（「（敵の名前）の」の後ろに付く） */
  name: string;
  /** 使う間合い（プレイヤーまでの距離） */
  near: number;
  far: number;
  /** 溜めの秒・放った後の隙の秒・同じ技を次に使えるまでの秒 */
  tell: number;
  rest: number;
  cd: number;
  /** 当たる所。at が 'you' なら溜め始めのプレイヤーの足元、無ければ自分の体から。n 個を gap 秒ずつ遅らせて出す（2つ目からは、その時のプレイヤーの足元。spread ずつ散らす） */
  shape?: Shape;
  at?: 'you';
  n?: number;
  gap?: number;
  spread?: number;
  /** 傷（最小・最大） */
  dmg: readonly [number, number];
  /** 床に出す文字と色 */
  ch: string;
  col: Color;
  /** 放つ時に、当たる所の先まで体ごと動く（飛びかかり・突進）。crash なら、壁に当たると目を回す秒 */
  rush?: boolean;
  crash?: number;
  /** 放つ時に、プレイヤーの背中側へ移る（溜める前に消えて現れる） */
  blink?: boolean;
  /** 飛び道具：数・開く角度（全体。360度 なら全方向）・速さ */
  shots?: { n: number; fan: number; sp: number };
  /** 当たった所に残す物 */
  leave?: 'fire' | 'web' | 'ice' | 'gas';
  /** 呼び出す生き物の種類と数（同じ種類が max 体いる間は使わない） */
  call?: { key: string; n: number; max: number };
  /** 体力が半分を切ってから使う */
  half?: boolean;
  /** 大きい技（揺れと低い音を付ける） */
  big?: boolean;
}

/** 技の表（種類の記号 → 技。並びの先の物ほど優先ではなく、使える物から選ぶ）。主の記号は、元の生き物の記号 sk に 'lord:' を付けた物、王の影は 'final'（二つ目の姿は 'final2'） */
export const MOVES: Record<string, readonly Move[]> = {
  // コボルト：槍で、離れた所からまっすぐ突く
  k: [
    {
      name: '槍',
      near: 0,
      far: 2.7,
      tell: 0.7,
      rest: 0.7,
      cd: 0.4,
      shape: { t: 'line', l: 3.1, w: 0.4 },
      dmg: [8, 15],
      ch: '|',
      col: [1.0, 0.6, 0.3],
    },
  ],
  // ジャッカル：身を低くしてから飛びかかる。外すと、向こう側で少し止まる
  j: [
    {
      name: '飛びかかり',
      near: 2,
      far: 5.5,
      tell: 0.65,
      rest: 0.9,
      cd: 2.6,
      shape: { t: 'line', l: 5.5, w: 0.5 },
      dmg: [12, 19],
      ch: ':',
      col: [1.0, 0.78, 0.36],
      rush: true,
    },
  ],
  // ゴブリンの呪術師：霊剣を、1本ずつ飛ばす。倒せば剣も消える
  c: [
    {
      name: '霊剣',
      near: 2.5,
      far: 11,
      tell: 0.9,
      rest: 0.5,
      cd: 2.2,
      shots: { n: 1, fan: 0, sp: 9 },
      dmg: [18, 26],
      ch: '/',
      col: [0.8, 1.4, 1.9],
    },
  ],
  // 猟犬：吐く息。火は床に残り、氷は凍え、光は目の前がくらむ
  Zf: [
    {
      name: '火の息',
      near: 0,
      far: 4,
      tell: 0.75,
      rest: 0.9,
      cd: 4,
      shape: { t: 'cone', r: 4.6, a: 0.42 },
      dmg: [24, 33],
      ch: '^',
      col: [1.0, 0.45, 0.12],
      leave: 'fire',
    },
  ],
  Zi: [
    {
      name: '凍る息',
      near: 0,
      far: 4,
      tell: 0.75,
      rest: 0.9,
      cd: 4,
      shape: { t: 'cone', r: 4.6, a: 0.42 },
      dmg: [24, 33],
      ch: '*',
      col: [0.5, 0.85, 1.0],
      leave: 'ice',
    },
  ],
  // オーガ：ゆっくり振りかぶって、足元のまわりをまとめて叩き潰す
  O: [
    {
      name: '叩き潰し',
      near: 0,
      far: 2.4,
      tell: 1.05,
      rest: 1.5,
      cd: 0.6,
      shape: { t: 'disc', r: 2.7 },
      dmg: [31, 38],
      ch: '#',
      col: [1.0, 0.5, 0.25],
      big: true,
    },
  ],
  // トロル：まっすぐ突進する。壁に当たると目を回す
  T: [
    {
      name: '突進',
      near: 3,
      far: 10,
      tell: 0.95,
      rest: 0.9,
      cd: 5,
      shape: { t: 'line', l: 10, w: 0.85 },
      dmg: [29, 36],
      ch: '=',
      col: [0.7, 1.0, 0.5],
      rush: true,
      crash: 2.4,
      big: true,
    },
  ],
  // レイス：消えて、背中側に現れてから斬る
  W: [
    {
      name: '背後からの爪',
      near: 2,
      far: 9,
      tell: 0.85,
      rest: 1.1,
      cd: 5,
      shape: { t: 'cone', r: 3, a: 0.7 },
      dmg: [12, 18],
      ch: '%',
      col: [0.72, 0.6, 1.2],
      blink: true,
    },
  ],
  // ゴーレム：地面を打ち、輪が広がる。懐は安全
  Y: [
    {
      name: '地響き',
      near: 0,
      far: 5,
      tell: 1.2,
      rest: 1.6,
      cd: 4,
      shape: { t: 'ring', r0: 2, r1: 5 },
      dmg: [15, 20],
      ch: '#',
      col: [0.9, 0.8, 0.6],
      big: true,
    },
  ],
  // サラマンダー：溶けた岩を、プレイヤーの足元へ吐く
  l: [
    {
      name: '溶けた岩',
      near: 2,
      far: 10,
      tell: 1.0,
      rest: 0.8,
      cd: 3.5,
      shape: { t: 'disc', r: 1.5 },
      at: 'you',
      dmg: [23, 30],
      ch: '^',
      col: [1.0, 0.4, 0.1],
      leave: 'fire',
    },
  ],
  // リッチ：霊の弾を扇に放つ
  L: [
    {
      name: '霊の弾',
      near: 2,
      far: 13,
      tell: 0.9,
      rest: 0.8,
      cd: 2.4,
      shots: { n: 3, fan: 0.7, sp: 8 },
      dmg: [20, 26],
      ch: '*',
      col: [1.2, 0.8, 2.2],
    },
  ],
  // 竜：炎の息を、広い扇に吐く。横と後ろは安全
  D: [
    {
      name: '炎の息',
      near: 0,
      far: 8,
      tell: 1.2,
      rest: 1.6,
      cd: 3,
      shape: { t: 'cone', r: 9, a: 0.45 },
      dmg: [28, 36],
      ch: '^',
      col: [1.0, 0.4, 0.1],
      leave: 'fire',
      big: true,
    },
  ],
  // 洞窟蜘蛛：糸の玉を足元へ吐く。落ちた所にクモの巣が張る
  S: [
    {
      name: '糸の玉',
      near: 3,
      far: 9,
      tell: 0.8,
      rest: 0.6,
      cd: 5,
      shape: { t: 'disc', r: 1.2 },
      at: 'you',
      dmg: [8, 12],
      ch: '%',
      col: [0.85, 0.8, 1.1],
      leave: 'web',
    },
  ],
  // ---- 主（1体ごとに、求める動きが違う）
  // 不死の王：動き続ける。立ち止まると、足元から墓の手が続けて出る
  'lord:L': [
    {
      name: '霊の弾',
      near: 3,
      far: 18,
      tell: 0.9,
      rest: 0.8,
      cd: 1.5,
      shots: { n: 5, fan: 1.0, sp: 8 },
      dmg: [8, 12],
      ch: '*',
      col: [0.8, 1.2, 2.0],
    },
    {
      name: '墓の手',
      near: 0,
      far: 16,
      tell: 0.85,
      rest: 1.3,
      cd: 3,
      shape: { t: 'disc', r: 1.3 },
      at: 'you',
      n: 3,
      gap: 0.55,
      dmg: [9, 13],
      ch: 'Y',
      col: [0.6, 0.75, 1.2],
    },
    {
      name: '杖の一払い',
      near: 0,
      far: 3.8,
      tell: 0.8,
      rest: 1.3,
      cd: 1,
      shape: { t: 'cone', r: 4.4, a: 1.05 },
      dmg: [11, 16],
      ch: '/',
      col: [0.75, 0.9, 1.2],
    },
    {
      name: '弔いの輪',
      near: 0,
      far: 16,
      tell: 1.15,
      rest: 1.5,
      cd: 5,
      shots: { n: 14, fan: Math.PI * 2, sp: 6 },
      dmg: [8, 12],
      ch: 'o',
      col: [0.6, 0.9, 2.0],
      half: true,
      big: true,
    },
    {
      name: '骨の呼び声',
      near: 0,
      far: 18,
      tell: 1.2,
      rest: 1.6,
      cd: 14,
      call: { key: 'x', n: 2, max: 3 },
      dmg: [0, 0],
      ch: '%',
      col: [0.8, 0.8, 1.0],
      half: true,
    },
  ],
  // 年老いた竜：正面に立たず、横へ回り込む。突進は壁にぶつける
  'lord:D': [
    {
      name: '炎の息',
      near: 0,
      far: 10,
      tell: 1.3,
      rest: 1.8,
      cd: 2.5,
      shape: { t: 'cone', r: 11, a: 0.42 },
      dmg: [17, 24],
      ch: '^',
      col: [1.0, 0.4, 0.1],
      leave: 'fire',
      big: true,
    },
    {
      name: '尾の一払い',
      near: 0,
      far: 4,
      tell: 1.2,
      rest: 1.4,
      cd: 2,
      shape: { t: 'disc', r: 3.7 },
      dmg: [14, 20],
      ch: '~',
      col: [1.0, 0.75, 0.4],
      big: true,
    },
    {
      name: '突進',
      near: 5,
      far: 14,
      tell: 1.1,
      rest: 1.1,
      cd: 5,
      shape: { t: 'line', l: 13, w: 1.4 },
      dmg: [17, 24],
      ch: '=',
      col: [1.0, 0.55, 0.25],
      rush: true,
      crash: 3,
      big: true,
    },
    {
      name: '薙ぐ炎',
      near: 0,
      far: 10,
      tell: 1.0,
      rest: 2.2,
      cd: 5,
      shape: { t: 'cone', r: 10, a: 0.28 },
      n: 3,
      gap: 0.6,
      dmg: [15, 21],
      ch: '^',
      col: [1.0, 0.5, 0.1],
      leave: 'fire',
      half: true,
      big: true,
    },
    {
      name: '落ちる岩',
      near: 0,
      far: 16,
      tell: 1.0,
      rest: 1.0,
      cd: 6,
      shape: { t: 'disc', r: 1.5 },
      at: 'you',
      n: 5,
      gap: 0.35,
      spread: 3.5,
      dmg: [10, 15],
      ch: '#',
      col: [0.85, 0.75, 0.6],
      half: true,
      big: true,
    },
  ],
  // 深みの主：足場を選ぶ。大波は水の中にいる者だけをさらう
  'lord:K': [
    {
      name: '触手の叩きつけ',
      near: 0,
      far: 12,
      tell: 1.0,
      rest: 1.4,
      cd: 1.5,
      shape: { t: 'line', l: 12.5, w: 0.85 },
      n: 2,
      gap: 0.6,
      dmg: [14, 20],
      ch: '%',
      col: [0.35, 0.9, 0.95],
      big: true,
    },
    {
      name: '大波',
      near: 0,
      far: 15,
      tell: 1.7,
      rest: 1.6,
      cd: 5,
      shape: { t: 'wet', r: 15 },
      dmg: [17, 24],
      ch: '~',
      col: [0.3, 0.7, 1.4],
      big: true,
    },
    {
      name: '墨の玉',
      near: 3,
      far: 16,
      tell: 1.0,
      rest: 1.0,
      cd: 3,
      shape: { t: 'disc', r: 1.8 },
      at: 'you',
      n: 2,
      gap: 0.7,
      dmg: [10, 15],
      ch: 'o',
      col: [0.5, 0.45, 1.1],
    },
    {
      name: '触手の林',
      near: 0,
      far: 12,
      tell: 1.3,
      rest: 2,
      cd: 5,
      shape: { t: 'line', l: 12.5, w: 0.7 },
      n: 5,
      spread: 0.6,
      dmg: [14, 20],
      ch: '%',
      col: [0.35, 0.9, 0.95],
      half: true,
      big: true,
    },
  ],
  // 蜘蛛の女王：張られた巣を焼く。巣が燃えると目を回す。焼かなければ、巣で足を取られたまま飛びかかられる
  'lord:S': [
    {
      name: '糸の雨',
      near: 0,
      far: 14,
      tell: 0.85,
      rest: 0.9,
      cd: 4,
      shape: { t: 'disc', r: 1.4 },
      at: 'you',
      n: 3,
      gap: 0.25,
      spread: 2.8,
      dmg: [3, 6],
      ch: '%',
      col: [0.85, 0.8, 1.2],
      leave: 'web',
    },
    {
      name: '飛びかかり',
      near: 3,
      far: 9,
      tell: 0.75,
      rest: 1.4,
      cd: 2.5,
      shape: { t: 'line', l: 9, w: 0.9 },
      dmg: [13, 18],
      ch: ':',
      col: [1.0, 0.5, 0.8],
      rush: true,
    },
    {
      name: '毒の牙',
      near: 0,
      far: 3,
      tell: 0.7,
      rest: 1.1,
      cd: 0.8,
      shape: { t: 'cone', r: 3.4, a: 0.75 },
      dmg: [12, 16],
      ch: 'v',
      col: [0.7, 1.2, 0.4],
    },
    {
      name: '天井からの落下',
      near: 0,
      far: 12,
      tell: 1.25,
      rest: 1.8,
      cd: 6,
      shape: { t: 'disc', r: 3 },
      at: 'you',
      dmg: [15, 21],
      ch: '#',
      col: [1.0, 0.45, 0.75],
      leave: 'web',
      half: true,
      big: true,
    },
    {
      name: '子蜘蛛の呼び声',
      near: 0,
      far: 16,
      tell: 1.1,
      rest: 1.4,
      cd: 16,
      call: { key: 'S', n: 2, max: 3 },
      dmg: [0, 0],
      ch: 's',
      col: [0.85, 0.8, 1.2],
      half: true,
    },
  ],
  // ナーガの女王：間合いを読む。尾の薙ぎは懐へ入り、締めつけは離れる
  'lord:N': [
    {
      name: '尾の薙ぎ',
      near: 0,
      far: 6,
      tell: 1.05,
      rest: 1.2,
      cd: 1.8,
      shape: { t: 'ring', r0: 2.5, r1: 6.4 },
      dmg: [14, 20],
      ch: '~',
      col: [0.6, 1.1, 0.4],
      big: true,
    },
    {
      name: '締めつけ',
      near: 0,
      far: 3,
      tell: 0.85,
      rest: 1.2,
      cd: 1.2,
      shape: { t: 'disc', r: 3 },
      dmg: [14, 20],
      ch: '@',
      col: [1.1, 0.9, 0.3],
    },
    {
      name: '毒の唾',
      near: 3.5,
      far: 16,
      tell: 0.85,
      rest: 0.8,
      cd: 2,
      shots: { n: 3, fan: 0.45, sp: 9 },
      dmg: [9, 14],
      ch: 'o',
      col: [0.6, 1.4, 0.3],
    },
    {
      name: '滑り込み',
      near: 4,
      far: 11,
      tell: 0.95,
      rest: 1.2,
      cd: 5,
      shape: { t: 'line', l: 11, w: 1.1 },
      dmg: [14, 20],
      ch: '=',
      col: [0.6, 1.1, 0.5],
      rush: true,
      half: true,
      big: true,
    },
    {
      name: '毒の雨',
      near: 0,
      far: 15,
      tell: 1.0,
      rest: 1.2,
      cd: 5,
      shape: { t: 'disc', r: 1.5 },
      at: 'you',
      n: 4,
      gap: 0.45,
      dmg: [10, 15],
      ch: 'o',
      col: [0.6, 1.4, 0.3],
      half: true,
    },
  ],
  // 王の影の一つ目の姿（六枚羽の王）：大きく動く技が1つずつ来る剣士。突きは横へかわして壁に当て、薙ぎは後ろへ回るか転がり、羽の雨は足を止めず、羽の矢は間を抜ける。
  // 名前は、体の構えが引くので、変える時は両方を変える
  final: [
    {
      name: '急降下の突き',
      near: 3,
      far: 12,
      tell: 1.0,
      rest: 1.3,
      cd: 2.5,
      shape: { t: 'line', l: 13, w: 1.1 },
      dmg: [22, 29],
      ch: '|',
      col: [0.6, 1.0, 1.6],
      rush: true,
      crash: 2.4,
      big: true,
    },
    {
      name: '剣の薙ぎ',
      near: 0,
      far: 6,
      tell: 1.15,
      rest: 1.5,
      cd: 1.8,
      shape: { t: 'cone', r: 6.6, a: 1.15 },
      dmg: [22, 29],
      ch: '-',
      col: [0.6, 1.0, 1.6],
      big: true,
    },
    {
      name: '羽の雨',
      near: 0,
      far: 20,
      tell: 0.95,
      rest: 1.2,
      cd: 3,
      shape: { t: 'disc', r: 1.7 },
      at: 'you',
      n: 4,
      gap: 0.5,
      dmg: [7, 10],
      ch: '/',
      col: [0.6, 1.0, 1.6],
    },
    {
      name: '羽の矢',
      near: 3,
      far: 20,
      tell: 1.0,
      rest: 1.2,
      cd: 3,
      dmg: [13, 18],
      ch: '/',
      col: [0.6, 1.0, 1.6],
      shots: { n: 5, fan: 1.0, sp: 9 },
    },
  ],
  // 二つ目の姿（七つ首の獣）：どの首・手足が動くかを見てかわす。尾は懐へ、踏みつけは外へと、逆の動きを求める
  final2: [
    {
      name: '爪の叩きつけ',
      near: 0,
      far: 9,
      tell: 1.1,
      rest: 1.3,
      cd: 2.5,
      shape: { t: 'disc', r: 2.6 },
      at: 'you',
      dmg: [22, 30],
      ch: '%',
      col: [1.5, 1.2, 0.8],
      big: true,
    },
    {
      name: '続けて噛みつき',
      near: 0,
      far: 9,
      tell: 0.95,
      rest: 1.2,
      cd: 3,
      shape: { t: 'disc', r: 1.7 },
      at: 'you',
      n: 3,
      gap: 0.55,
      dmg: [10, 14],
      ch: 'v',
      col: [1.6, 0.4, 0.35],
    },
    {
      name: '炎の息',
      near: 2,
      far: 14,
      tell: 1.1,
      rest: 1.4,
      cd: 4,
      shape: { t: 'line', l: 14, w: 1.3 },
      dmg: [18, 25],
      ch: '^',
      col: [1.7, 0.6, 0.2],
      leave: 'fire',
      big: true,
    },
    {
      name: '七つの火',
      near: 3,
      far: 20,
      tell: 1.1,
      rest: 1.4,
      cd: 4,
      dmg: [13, 18],
      ch: '*',
      col: [1.7, 0.6, 0.2],
      shots: { n: 7, fan: 1.5, sp: 8 },
      big: true,
    },
    {
      name: '尾の一払い',
      near: 0,
      far: 9,
      tell: 1.2,
      rest: 1.3,
      cd: 2.5,
      shape: { t: 'ring', r0: 3.2, r1: 9.5 },
      dmg: [22, 29],
      ch: '=',
      col: [1.6, 0.4, 0.35],
      big: true,
    },
    {
      name: '踏みつけ',
      near: 0,
      far: 3.2,
      tell: 1.05,
      rest: 1.3,
      cd: 1.2,
      shape: { t: 'disc', r: 3.2 },
      dmg: [22, 29],
      ch: '#',
      col: [1.5, 1.2, 0.8],
      big: true,
    },
    {
      name: '突進',
      near: 4,
      far: 14,
      tell: 0.95,
      rest: 1.4,
      cd: 2.5,
      shape: { t: 'line', l: 14, w: 1.3 },
      dmg: [22, 30],
      ch: '=',
      col: [1.6, 0.4, 0.35],
      rush: true,
      crash: 2.4,
      big: true,
    },
  ],
};
/** 点 (dx, dz)（形の元から見た位置）が、向き yaw の形 s の中か。wet は、水に入っているか（形 wet の時だけ見る） */
export function inShape(s: Shape, yaw: number, dx: number, dz: number, wet = false): boolean {
  const d = Math.hypot(dx, dz);
  switch (s.t) {
    case 'disc':
      return d < s.r;
    case 'ring':
      return d >= s.r0 && d < s.r1;
    case 'wet':
      return wet && d < s.r;
    case 'cone': {
      if (d >= s.r) return false;
      if (d < 0.3) return true;
      return (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d >= Math.cos(s.a);
    }
    case 'line': {
      const f = dx * Math.sin(yaw) + dz * Math.cos(yaw),
        side = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw));
      return f > -0.3 && f < s.l && side < s.w;
    }
  }
}
/** 形の縁の点（床に文字を並べる所。間は約 step。元から見た位置） */
export function outline(s: Shape, yaw: number, step: number): [number, number][] {
  const out: [number, number][] = [],
    fx = Math.sin(yaw),
    fz = Math.cos(yaw),
    at = (f: number, r: number): void => {
      out.push([fx * f + fz * r, fz * f - fx * r]);
    },
    arc = (r: number, a0: number, a1: number): void => {
      const n = Math.max(3, Math.round((r * (a1 - a0)) / step));
      for (let q = 0; q < n; q++) {
        const a = a0 + ((a1 - a0) * (q + 0.5)) / n;
        at(Math.cos(a) * r, Math.sin(a) * r);
      }
    },
    side = (l: number, go: (f: number) => void): void => {
      const n = Math.max(2, Math.round(l / step));
      for (let q = 0; q < n; q++) go(((q + 0.5) * l) / n);
    };
  if (s.t === 'disc' || s.t === 'wet') arc(s.r, 0, Math.PI * 2);
  else if (s.t === 'ring') {
    arc(s.r0, 0, Math.PI * 2);
    arc(s.r1, 0, Math.PI * 2);
  } else if (s.t === 'cone') {
    arc(s.r, -s.a, s.a);
    for (const k of [-1, 1]) side(s.r, (f) => at(Math.cos(s.a) * f, k * Math.sin(s.a) * f));
  } else {
    for (const k of [-1, 1]) side(s.l, (f) => at(f, k * s.w));
    at(s.l, 0);
  }
  return out;
}
