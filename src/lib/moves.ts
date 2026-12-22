// 敵の技の表 MOVES（種類ごとの、溜めて放つ攻撃）と、技の当たる所の形 Shape（円・扇・線・輪・水の中）の中にいるかの判定 inShape。
// どの技も「溜め（床に当たる所が文字で出る）→ 放つ → 隙」の順。当たる所は溜め始めに決まって動かないので、溜めの間に歩いて外へ出るか、放つ瞬間に転がればかわせる。
// 技を進めるのは src/lib/acts.ts。この表は値だけで、状態にも乱数にも頼らない（単体テスト moves.test.ts が、どの技もかわせることを確かめる）。

import type { Color } from './color.ts';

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

/** 技の表（種類の記号 → 技。並びの先の物ほど優先ではなく、使える物から選ぶ）。主の記号は、元の生き物の記号 sk に 'lord:' を付けた物、王の影は 'final' */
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
      dmg: [2, 5],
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
      dmg: [3, 6],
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
      dmg: [3, 6],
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
      dmg: [4, 7],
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
      dmg: [4, 7],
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
      dmg: [12, 17],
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
      dmg: [12, 17],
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
      dmg: [7, 13],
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
      dmg: [8, 12],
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
      dmg: [7, 12],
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
      dmg: [7, 11],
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
      dmg: [14, 20],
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
      dmg: [1, 2],
      ch: '%',
      col: [0.85, 0.8, 1.1],
      leave: 'web',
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
