// 武器の手前側は画面の下で切れるようにする。壁際では壁を突き抜けないよう目の近くに縮める。
import { nth } from './array.ts';
import type { Color } from './color.ts';

/** 目から見た点（右 x・上 y・奥 z） */
export type Vector3Tuple = readonly [number, number, number];
/** 目から見た点（3つの数。途中で計算した点は配列のまま） */
export type VectorComponents = readonly number[];
/** 形の1つの文字：位置 x y z・文字・部位（VM_PART の名前）・大きさ・線の向き（線の文字の時だけ。振って回した時に、回した後の向きで文字を選び直す） */
export type WeaponGlyph = readonly [number, number, number, string, string, number, (VectorComponents | undefined)?];
/** 回り（四元数 w x y z。単位の長さ） */
export type Quaternion = readonly [number, number, number, number];
/** 剣を振る動き（見た目だけ。手元の剣を振り始めてからの秒で決まる）：振りかぶる（秒 tUp）→ 振り抜く（秒 tHit）→ 戻る（秒 tBack）。
 *  回りは拳（軸 pivot）のまわり。拳は、構えの所から hu（振りかぶり）・he（振り抜き）だけずれる（目から見た 右・上・前）。
 *  斬る剣（cut）：拳も刃も、三日月と同じ傾きで目の少し下を通る面の上を動く（その面をほぼ真横から見るので、刃は画面で三日月と同じ傾きに見える）。
 *    刃先は、右上の向きと前を含むその面の上を、右上から前を通って左下へ回り、拳も右上から左下へ画面を斜めに横切る。
 *    面の上の角は、右上を 0、前を 90 として、qUp（振りかぶりの姿）が ph0 度、振り抜きの終わりが ph1 度。q0 は角 0 の姿。
 *  突く剣（thrust）：qUp は刃先を照準の少し左上へ向けた姿で、振り抜く間はその向きのまま、拳ごと前へ出す */
export interface WeaponSwing {
  /** 剣の軸の向き（単位の長さ。拳から刃先へ。振る間、拳の文字はこの軸の上の点だけを回して、形は立てたまま付いていく） */
  axis: Vector3Tuple;
  thrust: boolean;
  n: Vector3Tuple;
  q0: Quaternion;
  qUp: Quaternion;
  ph0: number;
  ph1: number;
  hu: Vector3Tuple;
  he: Vector3Tuple;
  tUp: number;
  tHit: number;
  tBack: number;
}
/** 四元数の積（b の後に a を回す） */
export const multiplyRotations = (a: Quaternion, b: Quaternion): Quaternion => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
/** 軸 n（単位の長さ）のまわりに角 a（ラジアン）回る四元数 */
export const rotationAroundAxis = (n: VectorComponents, a: number): Quaternion => {
  const s = Math.sin(a / 2);
  return [Math.cos(a / 2), nth(n, 0) * s, nth(n, 1) * s, nth(n, 2) * s];
};
/** 点 v を q で回す */
export const rotateVector = (q: Quaternion, v: VectorComponents): Vector3Tuple => {
  const [w, x, y, z] = q,
    vx = nth(v, 0),
    vy = nth(v, 1),
    vz = nth(v, 2),
    tx = 2 * (y * vz - z * vy),
    ty = 2 * (z * vx - x * vz),
    tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
};
/** a から b へ、割合 k だけ進んだ回り（近い方を通る） */
export const slerpRotation = (a: Quaternion, b: Quaternion, k: number): Quaternion => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const bb = d < 0 ? b.map((v) => -v) : b;
  d = Math.abs(d);
  const th = Math.acos(Math.min(1, d)),
    sn = Math.sin(th),
    ka = sn < 1e-6 ? 1 - k : Math.sin((1 - k) * th) / sn,
    kb = sn < 1e-6 ? k : Math.sin(k * th) / sn;
  const m = (i: number): number => nth(a, i) * ka + nth(bb, i) * kb;
  return [m(0), m(1), m(2), m(3)];
};
/** 回らない四元数 */
export const IDENTITY_ROTATION: Quaternion = [1, 0, 0, 0];
interface WeaponModelBase {
  /** 振る・回す時の軸の点 */
  pivot: VectorComponents;
  pts: WeaponGlyph[];
  /** 両手で持つ */
  two?: boolean;
  /** 突く剣（振らずに前へ出す） */
  thrust?: boolean;
  /** 性質の火花が出る所（武器の先） */
  tip: VectorComponents;
  /** 剣を振る動き */
  swing?: WeaponSwing;
}
/** 弓：弦の両端 top・bot、握り grip、弦を引かない時の真ん中 rest と引ききった時 draw（筈。弓の形の中の点）、矢を乗せる所 seat、矢の長さ arrow、
 *  引ききった時に弓ごと動かす量 raise と、握りのまわりに傾ける角 cant（右回りが正。どちらも引き具合に比べて動かす）。
 *  形の点と draw は、構えの面の回り yaw を戻した（弓の面が正面を向いた）姿で持つ */
export interface BowModel extends WeaponModelBase {
  kind: 'bow';
  top: Vector3Tuple;
  bot: Vector3Tuple;
  grip: Vector3Tuple;
  rest: Vector3Tuple;
  draw: Vector3Tuple;
  seat: Vector3Tuple;
  arrow: number;
  raise: Vector3Tuple;
  cant: number;
  /** 構えの時に、弓の面を縦の軸のまわりに回す角（ラジアン。弓の前が右へ向き、反りと弦の間が見える）。引くほど 0 へ戻す */
  yaw: number;
  /** 引ききった時の矢じり（目から見た、右・上・前。傾けて持ち上げた後）。放った矢はここから飛ぶ */
  shot: Vector3Tuple;
}
/** 小杖：拳（pivot）で握る短い杖。形の点は構えの姿で持つ。
 *  溜める間は、溜まり具合で、拳のまわりに回り qUp・拳を up だけ動かして、先を立てて掲げる（溜めきると、先の玉は照準の右に来る）。
 *  放つと、掲げた姿から、回り qHit・拳の動き hit の姿へ手首で振り下ろし（秒 tHit）、構えへ戻る（秒 tBack） */
export interface WandModel extends WeaponModelBase {
  kind: 'wand';
  /** 構えの小杖の軸（単位の長さ。拳から先へ。拳の文字は、この軸の上の点だけを回して、形は立てたまま付いていく） */
  axis: Vector3Tuple;
  /** 先の玉の真ん中（構えの姿。玉はここから飛ぶ） */
  orb: Vector3Tuple;
  qUp: Quaternion;
  up: Vector3Tuple;
  qHit: Quaternion;
  hit: Vector3Tuple;
  tHit: number;
  tBack: number;
  /** 光る割れ目（隕鉄の小杖。並べた順に、溜まるほど多く描く。明るさは上げない） */
  cracks?: WeaponGlyph[];
  /** 先の玉の代わりに描く光の月の文字の大きさ（満ち月の長杖。月の満ち欠けと膨らみは 溜めに合わせる） */
  moon?: number;
  /** 両手杖の左手で光の弾を溜める時の持ち上げ幅。放つ時も同じ割合を使う。 */
  lowL?: number;
  /** 掲げる時、上へ動かす分だけを遅らせる冪（溜まり具合をこの冪にした割合で上げる。無ければ、回りも動きも同じ割合） */
  rise?: number;
}
/** 籠手：手首（pivot）から先の手を、手首のまわりに回す。形の点は構えの姿（握った拳。甲がこちら）で持つ。
 *  pts は、いつも描く所（前腕の筒・手首の帯・甲の板と水晶）。拳 fist は握った指、open は開いた指で、溜まり具合で入れ替える。
 *  溜める間は、溜まり具合で、手首のまわりに回り qUp・手首を up だけ動かして、手を開き、手のひらを照準へ向ける（甲がこちらを向く） */
export interface GauntletModel extends WeaponModelBase {
  kind: 'gaunt';
  fist: WeaponGlyph[];
  open: WeaponGlyph[];
  /** 手のひらの真ん中（構えの姿。光線はここから出る） */
  palm: Vector3Tuple;
  /** 甲の水晶の真ん中（構えの姿。詠唱の円は、ここのまわり） */
  gem: Vector3Tuple;
  qUp: Quaternion;
  up: Vector3Tuple;
}
/** 連弩：拳（pivot）で握り、台座の上に矢を入れる箱を載せた弩。形の点は構えの姿（弦を張っていない）で持つ。
 *  溜める間は、溜まり具合で弦を留め金まで引き、箱の上の矢筈を1本ずつ灯し、拳のまわりに回り qAim・拳を aim だけ動かして照準の方へ向ける。
 *  撃つと、1本ごとに弦が前へ跳ね、弩が跳ね上がり（qKick・kick）、矢筈が1つ消える（vmXbowPose） */
export interface CrossbowModel extends WeaponModelBase {
  kind: 'xbow';
  /** 弓の両端（弦の端。左・右） */
  ends: readonly [Vector3Tuple, Vector3Tuple];
  /** 弦の真ん中：張っていない時 loose・留め金に掛けた時 latch */
  loose: Vector3Tuple;
  latch: Vector3Tuple;
  /** 箱の上の矢筈の列の両端（撃つ本数の分を、この間に並べる） */
  nockA: Vector3Tuple;
  nockB: Vector3Tuple;
  /** 箱の上の真ん中（詠唱の円は、ここのまわり） */
  box: Vector3Tuple;
  /** 台座に乗せた矢：箱から出た所 bolt と矢じり shot（構えの姿。矢はここから飛ぶ：xbowShotPoint） */
  bolt: Vector3Tuple;
  shot: Vector3Tuple;
  qAim: Quaternion;
  aim: Vector3Tuple;
  qKick: Quaternion;
  kick: Vector3Tuple;
  /** 撃ち終わってから構えへ戻る秒 */
  tBack: number;
}
export interface OtherWeaponModel extends WeaponModelBase {
  kind: 'sword' | 'bare';
  /** 素手の衝撃波：突いた時に、拳の先（tip を伸びきった所へ動かした点）から、目から見た点 to（照準の上）へ、秒 dur で飛んで消える */
  shock?: { to: Vector3Tuple; dur: number };
}
/** 武器の種類ごとの形 */
export type WeaponModel = BowModel | WandModel | GauntletModel | CrossbowModel | OtherWeaponModel;
/** 連弩で続けて撃つ矢の間の秒（castRapid と、手元の連弩の動き vmXbowPose）。短すぎると、続けて撃っても、いっぺんに撃ったように見える */
export const VOLLEY_GAP = 0.12;

/** 剣を振る間、腕を拳から肩へ張る長さ（拳からこれだけ離れた腕の文字は、拳と一緒に動かない） */
export const VM_ARM_L = 0.45;
/** 剣の姿（振る動きの1つの時）：拳のまわりの回り q・拳を動かす量 d（目から見た 右・上・前）・振り抜く瞬間の光り flash（0 から 1）・
 *  振り抜いている途中か cut・動いている強さ on（振りかぶりと振り抜きは 1、戻る間に 0 へ。構えの暗さへ戻すのに使う） */
export interface WeaponPose {
  q: Quaternion;
  d: Vector3Tuple;
  on: number;
  flash: number;
  cut: boolean;
}
const lerp3 = (a: Vector3Tuple, b: Vector3Tuple, k: number): Vector3Tuple => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];
/** 振り始めてから s 秒の姿（振る動き w の間だけ。前と後は null）。振りかぶり・振り抜き・戻りは、どれも初めが速く終わりで遅い
 *  （振り抜きは、刃が画面の真ん中を通る所が見えるように、緩めにする） */
export function vmSwingPose(w: WeaponSwing, s: number): WeaponPose | null {
  if (!(s >= 0) || s >= w.tUp + w.tHit + w.tBack) return null;
  const at = (ph: number): Quaternion => (w.thrust ? w.qUp : multiplyRotations(rotationAroundAxis(w.n, (ph * Math.PI) / 180), w.q0)),
    zero: Vector3Tuple = [0, 0, 0];
  if (s < w.tUp) {
    const u = 1 - (1 - s / w.tUp) ** 2;
    return { q: slerpRotation(IDENTITY_ROTATION, w.qUp, u), d: lerp3(zero, w.hu, u), on: 1, flash: 0, cut: false };
  }
  if (s < w.tUp + w.tHit) {
    const k = (s - w.tUp) / w.tHit,
      u = Math.sin((k * Math.PI) / 2);
    return {
      q: at(w.ph0 + (w.ph1 - w.ph0) * u),
      d: lerp3(w.hu, w.he, u),
      on: 1,
      flash: Math.sin(Math.PI * Math.min(1, k * 1.6)),
      cut: true,
    };
  }
  const k = (s - w.tUp - w.tHit) / w.tBack,
    u = 1 - (1 - k) ** 2;
  return { q: slerpRotation(at(w.ph1), IDENTITY_ROTATION, u), d: lerp3(w.he, zero, u), on: 1 - u, flash: 0, cut: false };
}
/** 小杖の姿：拳のまわりの回り q と拳を動かす量 d。溜まり具合 chant（0 から 1）と、放ってからの秒 ago・放った時の溜まり具合 lift
 *  （溜めずに撃った時は小さい）で決まる。溜めは初めが速く終わりで遅く、振り下ろしは速く、戻りはゆっくり */
export function vmWandPose(w: WandModel, chant: number, ago: number, lift: number): { q: Quaternion; d: Vector3Tuple } {
  const c = Math.min(1, Math.max(0, chant)),
    zero: Vector3Tuple = [0, 0, 0];
  // 構えから、回り qT・動き dT の姿へ割合 k だけ進んだ姿。rise があれば、回りと横と奥は速く、上へはゆっくり動かす
  // （先に真ん中へ寄せてから上げ、右上のミニマップを避ける）
  const part = (qT: Quaternion, dT: Vector3Tuple, k: number): { q: Quaternion; d: Vector3Tuple } => {
    const f = 1 - (1 - k) ** 3,
      v = k ** (w.rise ?? 1);
    return { q: slerpRotation(IDENTITY_ROTATION, qT, f), d: [dT[0] * f, dT[1] * v, dT[2] * f] };
  };
  // 溜まり具合 k まで掲げた姿
  const raised = (k: number): { q: Quaternion; d: Vector3Tuple } => {
    if (w.rise) return part(w.qUp, w.up, k);
    const u = 1 - (1 - k) ** 2;
    return { q: slerpRotation(IDENTITY_ROTATION, w.qUp, u), d: lerp3(zero, w.up, u) };
  };
  if (ago >= 0 && ago < w.tHit + w.tBack) {
    // 掲げた所（溜めずに撃った時は、構えに近い所）から振り下ろし、戻る。溜めずに撃った時は、振りも小さい
    // （rise のある杖は、放つ前に描いていた姿 raised(lift) から）
    const from = w.rise ? raised(lift) : null,
      qFrom = from ? from.q : slerpRotation(IDENTITY_ROTATION, w.qUp, lift),
      dFrom = from ? from.d : lerp3(zero, w.up, lift),
      s = Math.max(0.35, lift),
      to = w.rise ? part(w.qHit, w.hit, s) : null,
      qTo = to ? to.q : slerpRotation(IDENTITY_ROTATION, w.qHit, s),
      dTo = to ? to.d : lerp3(zero, w.hit, s);
    if (ago < w.tHit) {
      const u = 1 - (1 - ago / w.tHit) ** 2;
      return { q: slerpRotation(qFrom, qTo, u), d: lerp3(dFrom, dTo, u) };
    }
    const u = 1 - (1 - (ago - w.tHit) / w.tBack) ** 2,
      now = raised(c);
    return { q: slerpRotation(qTo, now.q, u), d: lerp3(dTo, now.d, u) };
  }
  return raised(c);
}
/** 籠手の姿：手首のまわりの回り q・手首を動かす量 d・指を開いた割合 open。溜まり具合 k（0 から 1）と、光線を撃ち始めてからの秒 ago（撃っていなければ負）で決まる。
 *  溜めは初めが速く終わりで遅く、指は溜めの半ばで開く。撃ち始めに手が少し押し返されて戻り、撃っている間は、光線を撃ち直すたび（0.15 秒ごと）に小さく跳ねて、細かく震える */
export function vmGauntPose(w: GauntletModel, k: number, ago: number): { q: Quaternion; d: Vector3Tuple; open: number } {
  const c = Math.min(1, Math.max(0, k)),
    e = 1 - (1 - c) ** 2,
    d: [number, number, number] = [w.up[0] * e, w.up[1] * e, w.up[2] * e];
  if (ago >= 0) {
    const push = ago < 0.05 ? ago / 0.05 : Math.max(0, 1 - (ago - 0.05) / 0.25),
      tick = (1 - (ago % 0.15) / 0.15) ** 3,
      sh = Math.min(1, ago / 0.3);
    d[0] += 0.012 * push + 0.003 * sh * Math.sin(ago * 47);
    d[1] += 0.016 * push + 0.003 * sh * Math.sin(ago * 61 + 1) + 0.004 * tick;
    d[2] += -0.04 * push - 0.008 * tick;
  }
  return { q: slerpRotation(IDENTITY_ROTATION, w.qUp, e), d, open: Math.min(1, Math.max(0, (c - 0.5) / 0.3)) };
}
/** 連弩の姿：拳のまわりの回り q と拳の動き d・弦の引き具合 cock（0 は張っていない、1 は留め金）・灯った矢筈の数 lit・台座に矢が乗っているか bolt。
 *  溜まり具合 chant（0 から 1）と、撃ち始めてからの秒 ago・撃ち始めた時の溜まり具合 lift（発動で撃った時は小さい）・続けて撃つ本数 n で決まる。
 *  撃つ間は、1本ごと（VOLLEY_GAP 秒ごと）に、弦が前へ跳ねて弩が跳ね上がり、次の矢があれば弦がすぐ留め金へ戻る。最後の矢の後、弦は前のまま構えへ戻る */
export function vmXbowPose(
  w: CrossbowModel,
  chant: number,
  ago: number,
  lift: number,
  n: number,
): { q: Quaternion; d: Vector3Tuple; cock: number; lit: number; bolt: boolean } {
  const c = Math.min(1, Math.max(0, chant)),
    last = (n - 1) * VOLLEY_GAP,
    firing = ago >= 0 && ago < last + 0.04 + w.tBack;
  let k = c,
    p = 0,
    cock = c,
    lit = Math.floor(c * n + 1e-6),
    bolt = c >= 1;
  if (firing) {
    const i = Math.min(n - 1, Math.floor(ago / VOLLEY_GAP)),
      s = ago - i * VOLLEY_GAP,
      back = Math.min(1, Math.max(0, (ago - last - 0.04) / w.tBack));
    // 跳ね：撃った瞬間から 0.02 秒で上がりきり、0.05 秒で戻る（矢は跳ねる前の所から出る）
    p = s < 0.02 ? s / 0.02 : Math.max(0, 1 - (s - 0.02) / 0.05);
    k = Math.max(c, lift * (1 - (1 - (1 - back) ** 2)));
    cock = i < n - 1 ? Math.min(1, Math.max(0, (s - 0.025) / 0.03)) : c;
    lit = Math.max(n - 1 - i, Math.floor(c * n + 1e-6));
    bolt = cock >= 1;
  }
  const e = 1 - (1 - k) ** 2;
  return {
    q: multiplyRotations(slerpRotation(IDENTITY_ROTATION, w.qKick, p), slerpRotation(IDENTITY_ROTATION, w.qAim, e)),
    d: [w.aim[0] * e + w.kick[0] * p, w.aim[1] * e + w.kick[1] * p, w.aim[2] * e + w.kick[2] * p],
    cock,
    lit,
    bolt,
  };
}
/** 小杖・籠手の点 p（構えの姿）を、姿 g（拳・手首のまわりの回りと動き）に動かした点 */
export const vmWandAt = (w: WeaponModelBase, g: { q: Quaternion; d: Vector3Tuple }, p: VectorComponents): Vector3Tuple => {
  const pv = w.pivot,
    v = rotateVector(g.q, [nth(p, 0) - nth(pv, 0), nth(p, 1) - nth(pv, 1), nth(p, 2) - nth(pv, 2)]);
  return [v[0] + nth(pv, 0) + g.d[0], v[1] + nth(pv, 1) + g.d[1], v[2] + nth(pv, 2) + g.d[2]];
};
/** 線の向き (dx, dy) に合う文字。文字の絵（正方形の枡）の中で、/ は約69°、\ は約111° に傾いているので、
 *  境は、隣どうしの文字の傾きの中点（35・80・100・145°）に引く */
export const vmGlyph = (dx: number, dy: number): string => {
  const a = Math.atan2(dy, dx);
  const d = ((a * 180) / Math.PI + 360) % 180;
  return d < 35 || d >= 145 ? '-' : d < 80 ? '/' : d < 100 ? '|' : '\\';
};
/** 目から見た2点 A・B を結ぶ線の文字（奥行きで割った、画面での傾きで選ぶ） */
export const vmGlyphS = (A: VectorComponents, B: VectorComponents): string =>
  vmGlyph(nth(B, 0) / nth(B, 2) - nth(A, 0) / nth(A, 2), nth(B, 1) / nth(B, 2) - nth(A, 1) / nth(A, 2));
export const VM_K = 1.95;
/** 左右を入れ替えた時の文字 */
export const VM_MIRROR: Record<string, string> = { '/': '\\', '\\': '/', '(': ')', ')': '(', '<': '>', '>': '<' };

/** 武器の種類ごとの形（読み込んだ時に1回だけ作る。乱数は引かない）。表に無い種類は素手 bare で描く */
export const VM_MODELS = ((): Record<string, WeaponModel> => {
  const TV = Math.tan((37 * Math.PI) / 180),
    AS = 16 / 9,
    SZ = 0.03,
    K = VM_K;
  const S = (sx: number, sy: number, z: number): Vector3Tuple => [sx * TV * AS * z, sy * TV * z, z];
  // a stroke of glyphs along a line, spaced so that each glyph stands apart
  const stroke = (
    o: WeaponGlyph[],
    A: VectorComponents,
    B: VectorComponents,
    part: string,
    sz?: number,
    g?: string | null,
    gap?: number,
  ): void => {
    sz = (sz || SZ) * K;
    const dx = nth(B, 0) - nth(A, 0),
      dy = nth(B, 1) - nth(A, 1),
      dz = nth(B, 2) - nth(A, 2),
      L = Math.hypot(dx, dy, dz),
      n = Math.max(1, Math.round(L / (sz * (gap || 0.5)))),
      gg = g || vmGlyphS(A, B),
      dir: VectorComponents | undefined = g ? undefined : [dx, dy, dz];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      o.push([nth(A, 0) + dx * t, nth(A, 1) + dy * t, nth(A, 2) + dz * t, gg, part, sz, dir]);
    }
  };
  const curve = (
    o: WeaponGlyph[],
    A: VectorComponents,
    C: VectorComponents,
    B: VectorComponents,
    part: string,
    sz?: number,
    g?: string,
  ): void => {
    const N = 8;
    let P = A;
    for (let i = 1; i <= N; i++) {
      const t = i / N,
        Quaternion = [0, 1, 2].map((k) => (1 - t) * (1 - t) * nth(A, k) + 2 * (1 - t) * t * nth(C, k) + t * t * nth(B, k));
      stroke(o, P, Quaternion, part, sz, g);
      P = Quaternion;
    }
  };
  // 手首の両端から肩へ二本の輪郭を張る。振り抜きで伸びる内側は文字を詰める。
  const sleeve = (o: WeaponGlyph[], c: VectorComponents, wide: boolean): void => {
    const x = nth(c, 0),
      y = nth(c, 1),
      z = nth(c, 2);
    const cuff = wide ? 0.068 : 0.046;
    for (const side of [-1, 1]) {
      const from: Vector3Tuple = [x + 0.011 + side * (wide ? 0.048 : 0.032), y - cuff, z - 0.014];
      const to: Vector3Tuple = [x + 0.105 + side * 0.058, y - 0.45, z - 0.111];
      stroke(o, from, to, 'arm', 0.021, null, wide ? 0.52 : 0.32);
      o.push([from[0], from[1], from[2] - 0.004, side < 0 ? '(' : ')', 'wrap', 0.022 * K]);
    }
    for (const s of [-1, 1]) {
      o.push([x + 0.012 + s * (wide ? 0.021 : 0.015), y - cuff + 0.004 * s, z - 0.024, '=', 'wrap', 0.019 * K]);
      o.push([x + 0.017 + s * 0.014, y - cuff - 0.025, z - 0.025, s < 0 ? '\\' : '/', 'arm', 0.018 * K]);
    }
    for (let i = 0; i < 3; i++) {
      const drop = cuff + 0.047 + i * 0.041;
      o.push([x + 0.012 + (drop - cuff) * 0.245, y - drop, z - 0.023 - drop * 0.19, i === 1 ? '.' : 'x', 'wrap', 0.016 * K]);
    }
  };
  const fist = (o: WeaponGlyph[], c: VectorComponents, arm = true): void => {
    const put = (x: number, y: number, z: number, g: string, sz: number, part = 'hand') => {
      o.push([nth(c, 0) + x, nth(c, 1) + y, nth(c, 2) + z, g, part, sz * K]);
    };
    // 指を柄の手前に回す。親指の付け根と小指側を暗くし、節にだけ光を残す。
    put(-0.049, 0.018, -0.004, '(', 0.029, 'knuckle');
    put(-0.037, 0.039, -0.006, 'o', 0.021, 'knuckle');
    put(-0.027, 0.018, -0.009, '\\', 0.023, 'knuckle');
    put(-0.039, -0.012, -0.008, '\\', 0.027);
    put(-0.018, -0.032, -0.009, '=', 0.021);
    for (let i = 0; i < 3; i++) {
      const off = i - 1;
      put(0.011 + 0.026 * off, 0.034 - i * 0.006, -0.013 + off * 0.002, i === 0 ? 'O' : 'o', 0.022 - i * 0.001, 'knuckle');
      put(0.011 + 0.025 * off, 0.004 - i * 0.006, -0.015 + off * 0.003, i === 2 ? ')' : '/', 0.019);
      put(0.011 + 0.018 * off, -0.022 - i * 0.004, -0.012 + off * 0.003, i === 2 ? '/' : '-', 0.018, 'arm');
    }
    put(0.063, 0.003, -0.003, ')', 0.025);
    put(0.029, -0.031, -0.006, '/', 0.022);
    if (arm) sleeve(o, c, false);
  };
  // a sword held in the fist F along the unit axis A (len from the fist to the tip): a pommel below the fist, the grip,
  // a broad guard square to the axis, and the blade: two bright edges that run side by side and narrow to the point only near the tip,
  // the flat between them filled, a fuller (a darker groove) down the middle
  const sword = (
    o: WeaponGlyph[],
    F: Vector3Tuple,
    A: Vector3Tuple,
    len: number,
    guard: number,
    w0: number,
    guardW: number,
  ): Vector3Tuple => {
    const wl = Math.hypot(A[1], A[0]) || 1,
      wd: Vector3Tuple = [A[1] / wl, -A[0] / wl, 0],
      at = (t: number, w = 0): VectorComponents => [F[0] + A[0] * t + wd[0] * w, F[1] + A[1] * t + wd[1] * w, F[2] + A[2] * t + wd[2] * w],
      dot = (P: VectorComponents, g: string, part: string, sz: number): void => {
        o.push([nth(P, 0), nth(P, 1), nth(P, 2), g, part, sz]);
      };
    const T = at(len),
      tip: Vector3Tuple = [nth(T, 0), nth(T, 1), nth(T, 2)];
    dot(at(-0.075), 'o', 'metal', 0.034 * K);
    fist(o, F);
    stroke(o, at(0.03), at(guard), 'wood', 0.03);
    for (const k of [-0.01, 0.01]) stroke(o, at(guard + k, -guardW), at(guard + k, guardW), 'metal', 0.034);
    for (const k of [-1, 1]) dot(at(guard, k * guardW), 'o', 'metal', 0.03 * K);
    const b0 = guard + 0.025,
      sh = b0 + (len - b0) * 0.8;
    // the flat: rows between the edges (narrow blades have one row), the fuller, then the edges and the point
    const rows = Math.max(1, Math.round(w0 / 0.014));
    for (let i = 0; i < rows; i++) {
      const k = rows === 1 ? 0 : -0.6 + (1.2 * i) / (rows - 1);
      stroke(o, at(b0, w0 * k), at(sh + (len - sh) * 0.5 * (1 - Math.abs(k)), w0 * k * 0.5), 'fill', 0.026, '#', 0.8);
    }
    stroke(o, at(b0), at(b0 + (sh - b0) * 0.75), 'fuller', 0.02, null, 0.8);
    for (const k of [-1, 1]) {
      stroke(o, at(b0, k * w0), at(sh, k * w0), 'edge', 0.03);
      stroke(o, at(sh, k * w0), T, 'edge', 0.03);
    }
    dot(T, '^', 'edge', 0.034);
    return tip;
  };
  const unit = (v: Vector3Tuple): Vector3Tuple => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const cross = (a: VectorComponents, b: VectorComponents): Vector3Tuple => [
    nth(a, 1) * nth(b, 2) - nth(a, 2) * nth(b, 1),
    nth(a, 2) * nth(b, 0) - nth(a, 0) * nth(b, 2),
    nth(a, 0) * nth(b, 1) - nth(a, 1) * nth(b, 0),
  ];
  // the way across a stick along the axis a, level and to its right
  const side = (a: Vector3Tuple): Vector3Tuple => {
    const l = Math.hypot(a[1], a[0]) || 1;
    return [a[1] / l, -a[0] / l, 0];
  };
  // the turn that takes the axis a0 (and its side w0) to the axis a1 (and its side w1): built from the two frames
  const qFrames = (a0: Vector3Tuple, w0: Vector3Tuple, a1: Vector3Tuple, w1: Vector3Tuple): Quaternion => {
    const A = [a0, w0, cross(a0, w0)],
      B = [a1, w1, cross(a1, w1)],
      // the matrix of the turn: the sum over k of B[k] times A[k] laid across
      m = (i: number, j: number): number => [0, 1, 2].reduce((t, k) => t + nth(nth(B, k), i) * nth(nth(A, k), j), 0),
      tr = m(0, 0) + m(1, 1) + m(2, 2);
    if (tr > 0) {
      const S2 = Math.sqrt(tr + 1) * 2;
      return [S2 / 4, (m(2, 1) - m(1, 2)) / S2, (m(0, 2) - m(2, 0)) / S2, (m(1, 0) - m(0, 1)) / S2];
    }
    if (m(0, 0) > m(1, 1) && m(0, 0) > m(2, 2)) {
      const S2 = Math.sqrt(1 + m(0, 0) - m(1, 1) - m(2, 2)) * 2;
      return [(m(2, 1) - m(1, 2)) / S2, S2 / 4, (m(0, 1) + m(1, 0)) / S2, (m(0, 2) + m(2, 0)) / S2];
    }
    if (m(1, 1) > m(2, 2)) {
      const S2 = Math.sqrt(1 + m(1, 1) - m(0, 0) - m(2, 2)) * 2;
      return [(m(0, 2) - m(2, 0)) / S2, (m(0, 1) + m(1, 0)) / S2, S2 / 4, (m(1, 2) + m(2, 1)) / S2];
    }
    const S2 = Math.sqrt(1 + m(2, 2) - m(0, 0) - m(1, 1)) * 2;
    return [(m(1, 0) - m(0, 1)) / S2, (m(0, 2) + m(2, 0)) / S2, (m(1, 2) + m(2, 1)) / S2, S2 / 4];
  };
  // a cut, in the plane of the crescent: the plane holds the forward way and the way up and right (tilted tilt degrees from level,
  // as the crescent is) and passes yoff below the eye, so it is seen nearly edge on and every blade in it lies along the crescent's slant
  // (a plane through the fist low in the view would show the forward-pointing blade as a line to the middle, slanted the other way).
  // The fist (resting at F) moves in that plane, depth b: up and out to aUp along the slant, then down and in to aEnd, crossing a little below the aim.
  // The blade turns in the same plane: at angle 0 it points up and out, its edge leading (its side forward); at 90 it points forward
  const cutSwing = (
    A: Vector3Tuple,
    F: Vector3Tuple,
    plane: { tilt: number; yoff: number; b: number; aUp: number; aEnd: number; ph0: number; ph1: number },
    tUp: number,
    tHit: number,
    tBack: number,
  ): WeaponSwing => {
    const t = (plane.tilt * Math.PI) / 180,
      u1: Vector3Tuple = [Math.cos(t), Math.sin(t), 0],
      n: Vector3Tuple = [Math.sin(t), -Math.cos(t), 0],
      wl = Math.hypot(A[1], A[0]) || 1,
      q0 = qFrames(A, [A[1] / wl, -A[0] / wl, 0], u1, [0, 0, 1]),
      fistAt = (a: number): Vector3Tuple => [u1[0] * a - F[0], u1[1] * a - plane.yoff - F[1], plane.b - F[2]];
    return {
      axis: A,
      thrust: false,
      n,
      q0,
      qUp: multiplyRotations(rotationAroundAxis(n, (plane.ph0 * Math.PI) / 180), q0),
      ph0: plane.ph0,
      ph1: plane.ph1,
      hu: fistAt(plane.aUp),
      he: fistAt(plane.aEnd),
      tUp,
      tHit,
      tBack,
    };
  };
  const M: Record<string, WeaponModel> = {};
  {
    const o: WeaponGlyph[] = [],
      F = S(0.62, -0.97, 0.5),
      A = unit([-0.1, 0.6, 0.65]),
      T = sword(o, F, A, 0.31, 0.055, 0.028, 0.08);
    M['blade'] = {
      kind: 'sword',
      pivot: F,
      tip: T,
      pts: o,
      swing: cutSwing(A, F, { tilt: 33, yoff: 0.08, b: 0.52, aUp: 0.22, aEnd: -0.2, ph0: 50, ph1: 160 }, 0.05, 0.12, 0.18),
    };
  }
  {
    const o: WeaponGlyph[] = [],
      F = S(0.62, -0.97, 0.5),
      A = unit([-0.12, 0.55, 0.7]),
      T = sword(o, F, A, 0.34, 0.05, 0.013, 0.055),
      // the thrust points the blade a little up and left of the aim (pointed right at it, it would shrink to a dot)
      aim = unit([-0.55 - F[0], 0.35 - F[1], 2 - F[2]]),
      wl = Math.hypot(A[1], A[0]) || 1,
      al = Math.hypot(aim[1], aim[0]) || 1,
      qUp = qFrames(A, [A[1] / wl, -A[0] / wl, 0], aim, [aim[1] / al, -aim[0] / al, 0]);
    M['dash'] = {
      kind: 'sword',
      thrust: true,
      pivot: F,
      tip: T,
      pts: o,
      swing: {
        axis: A,
        thrust: true,
        n: [0, 0, 1],
        q0: qUp,
        qUp,
        ph0: 0,
        ph1: 0,
        hu: [0.02, 0.02, -0.08],
        he: [-0.06, 0.04, 0.2],
        tUp: 0.05,
        tHit: 0.08,
        tBack: 0.2,
      },
    };
  }
  {
    const o: WeaponGlyph[] = [],
      F = S(0.5, -0.98, 0.48),
      A = unit([-0.1, 0.6, 0.7]);
    // the lower hand has no forearm: it turns with the sword round the upper fist, and a forearm left behind would hang loose
    fist(o, [F[0] - A[0] * 0.11, F[1] - A[1] * 0.11, F[2] - A[2] * 0.11], false);
    const T = sword(o, F, A, 0.42, 0.065, 0.042, 0.12);
    M['gsword'] = {
      kind: 'sword',
      two: true,
      pivot: F,
      tip: T,
      pts: o,
      swing: cutSwing(A, F, { tilt: 8, yoff: 0.07, b: 0.5, aUp: 0.28, aEnd: -0.32, ph0: 25, ph1: 155 }, 0.055, 0.15, 0.26),
    };
  }
  // bows: held upright a little left of the middle with the top tilted a little to the right, and built as a real bow in its own upright plane:
  // the grip foremost, the limbs curving back toward you to the tips (the short bow's tips curl forward again), the string straight between the tips.
  // 真横から見ると弓が一本の棒に見えるため、構えでは弦と弓の両端が離れて見える角度にする。
  // A leather wrap (=) above and below the left fist on the grip. No arms.
  // Drawing turns the plane back to face forward, brings the whole bow up toward the middle (raise), tilts its top right (cant: the limbs then lie
  // along the slope of /) and pulls the string back toward you. At full draw the arrow points at the aim, where the shot flies: its nock (draw)
  // is near the eye on the line from the aim through the seat on the fist, so on the screen it is down and left of the bow, the string closes
  // there in a VectorComponents, and the arrow is a long line rising over the fist toward the aim, its head just past the bow. The drawing hand is not drawn
  const bow = (tall: boolean): BowModel => {
    const o: WeaponGlyph[] = [],
      g: Vector3Tuple = [-0.24, tall ? -0.31 : -0.27, 0.6],
      H = tall ? 0.33 : 0.25,
      brace = tall ? 0.12 : 0.14,
      curl = tall ? 0 : 0.05,
      ct = Math.cos(0.1),
      st = Math.sin(0.1),
      // the point of the bow at s (-1 the lower tip, 0 the grip, 1 the upper tip), moved sideways by w (+ to the right), tilted round the grip
      at = (s: number, w = 0): Vector3Tuple => {
        const ly = s * H,
          z = g[2] - brace * s * s + curl * Math.max(0, (Math.abs(s) - 0.72) / 0.28) ** 2;
        return [g[0] + w * ct + ly * st, g[1] - w * st + ly * ct, z];
      };
    for (const side of [1, -1])
      for (let i = 0; i < 12; i++) {
        const s0 = (side * i) / 12,
          s1 = (side * (i + 1)) / 12;
        stroke(o, at(s0), at(s1), 'woodedge', 0.026);
      }
    for (const y of [0.085, -0.085]) o.push([...at(y / H, -0.01), '=', 'woodedge', 0.03 * K]);
    // the left fist round the grip: the knuckles stacked up the grip, the fingers wrapped round its front
    for (const y of [0.035, 0.011, -0.013, -0.037]) {
      o.push([...at(y / H, -0.016), y > 0 ? 'O' : 'o', 'knuckle', 0.021 * K]);
      o.push([...at(y / H, 0.003), '=', 'hand', 0.018 * K]);
    }
    for (const y of [0.023, -0.023]) o.push([...at(y / H, 0.021), ')', 'hand', 0.024 * K]);
    o.push([...at(0.039 / H, 0.023), 'o', 'knuckle', 0.02 * K]);
    const top = at(1),
      bot = at(-1),
      rest: Vector3Tuple = [(top[0] + bot[0]) / 2, (top[1] + bot[1]) / 2, (top[2] + bot[2]) / 2],
      seat = at(0.055 / H, -0.012),
      raise: Vector3Tuple = [0.06, 0.085, 0],
      cant = 0.3,
      c = Math.cos(cant),
      n = Math.sin(cant),
      // at full draw (tilted by the cant round the grip and moved by the raise) and back
      seen = (p: Vector3Tuple): Vector3Tuple => {
        const x = p[0] - g[0],
          y = p[1] - g[1];
        return [g[0] + x * c + y * n + raise[0], g[1] - x * n + y * c + raise[1], p[2] + raise[2]];
      },
      unseen = (p: Vector3Tuple): Vector3Tuple => {
        const x = p[0] - g[0] - raise[0],
          y = p[1] - g[1] - raise[1];
        return [g[0] + x * c - y * n, g[1] + x * n + y * c, p[2] - raise[2]];
      },
      sSeat = seen(seat),
      // the arrow at full draw points at the aim (where the shot flies), and its nock is near the eye: behind the seat on that line
      aim = S(0, 0, 40),
      ax = aim[0] - sSeat[0],
      ay = aim[1] - sSeat[1],
      az = aim[2] - sSeat[2],
      al = Math.hypot(ax, ay, az),
      back = (sSeat[2] - 0.24) / (az / al),
      nock: Vector3Tuple = [sSeat[0] - (ax / al) * back, sSeat[1] - (ay / al) * back, sSeat[2] - (az / al) * back],
      wx = sSeat[0] - nock[0],
      wy = sSeat[1] - nock[1],
      wz = sSeat[2] - nock[2],
      wl = Math.hypot(wx, wy, wz),
      arrow = wl + 0.1,
      // the arrowhead at full draw, as seen (the shot leaves from here: shotFrame)
      shot: Vector3Tuple = [nock[0] + (wx / wl) * arrow, nock[1] + (wy / wl) * arrow, nock[2] + (wz / wl) * arrow];
    return {
      kind: 'bow',
      two: true,
      pivot: g,
      tip: [g[0] - 0.012, g[1], g[2]],
      top,
      bot,
      grip: g,
      rest,
      draw: unseen(nock),
      seat,
      arrow,
      raise,
      cant,
      yaw: 0.6,
      shot,
      pts: o,
    };
  };
  M['bolt'] = bow(false);
  M['rain'] = bow(true);
  // the repeating crossbow (one hand): a wooden stock from the lower right toward the middle, gripped in the fist, a box for the bolts on top of it,
  // a steel bow across its front whose tips bend back toward you, and a string from the tips. The top of the crossbow is turned partly toward the eye,
  // so the bow and the string open into a wide shape instead of a flat bar. At rest the string is loose (at the bow); chanting draws it back to the latch,
  // lights the nocks on the box one by one and turns the crossbow toward the aim. Each shot snaps the string forward and kicks the crossbow up (vmXbowPose)
  {
    const o: WeaponGlyph[] = [],
      B0 = S(0.6, -1.2, 0.38),
      F1 = S(0.3, -0.45, 0.78),
      A = unit([F1[0] - B0[0], F1[1] - B0[1], F1[2] - B0[2]]),
      L = Math.hypot(F1[0] - B0[0], F1[1] - B0[1], F1[2] - B0[2]),
      // the top of the crossbow: up, square to the stock (the stock rises toward the front, so the top leans back toward the eye
      // and the string opens into a VectorComponents below the bow)
      U = unit([-A[0] * A[1], 1 - A[1] * A[1], -A[2] * A[1]]),
      Wd = cross(U, A),
      // the crossbow's frame: t along the stock from its back end, w across it (to the right), h up from it
      at = (t: number, w = 0, h = 0): Vector3Tuple => [
        B0[0] + A[0] * t + Wd[0] * w + U[0] * h,
        B0[1] + A[1] * t + Wd[1] * w + U[1] * h,
        B0[2] + A[2] * t + Wd[2] * w + U[2] * h,
      ];
    // the stock: a dark core between bright edges above and below
    // the box: its back face framed and filled, its top running forward. The stock is hidden under it
    const m0 = 0.23,
      m1 = 0.36,
      mh = 0.14,
      mw = 0.075;
    for (const [t0, t1] of [
      [0.04, m0],
      [m1 + 0.04, L],
    ] as const) {
      for (const k of [-1, 1]) stroke(o, at(t0, 0, k * 0.024), at(t1, 0, k * 0.018), 'woodedge', 0.026);
      stroke(o, at(t0 + 0.02, 0), at(t1, 0), 'wood', 0.026, '#', 0.9);
    }
    const G0 = at(0.13, 0.01, -0.07);
    fist(o, G0);
    for (const k of [-1, 1]) stroke(o, at(m0, k * mw, 0.02), at(m0, k * mw, mh), 'woodedge', 0.03, '|');
    stroke(o, at(m0, -mw, mh), at(m0, mw, mh), 'woodedge', 0.03, '=');
    stroke(o, at(m0, -mw, 0.02), at(m0, mw, 0.02), 'woodedge', 0.03, '=');
    for (const w of [-0.028, 0.028]) stroke(o, at(m0, w, 0.045), at(m0, w, mh - 0.03), 'wood', 0.03, '#', 0.8);
    // the bow: from the front of the stock out to each side, the tips bending back
    const pw = 0.26,
      ends: [Vector3Tuple, Vector3Tuple] = [at(L - 0.08, -pw, 0), at(L - 0.08, pw, 0)];
    for (const [k, E] of [
      [-1, ends[0]],
      [1, ends[1]],
    ] as const)
      for (const h of [0, -0.014])
        curve(o, at(L - 0.02, 0, 0.01 + h), at(L + 0.04, k * pw * 0.7, 0.01 + h), [E[0], E[1] + h, E[2]], 'metal', 0.036);
    const shot = at(L + 0.06, 0, 0.05);
    // chanting: turned halfway toward the aim and raised a little toward the middle
    const aim: Vector3Tuple = [-0.04, 0.035, 0.02],
      far = S(0, 0, 40),
      Fa: Vector3Tuple = [F1[0] + aim[0], F1[1] + aim[1], F1[2] + aim[2]],
      T = unit([far[0] - Fa[0], far[1] - Fa[1], far[2] - Fa[2]]),
      A1 = unit([(A[0] + T[0]) / 2, (A[1] + T[1]) / 2, (A[2] + T[2]) / 2]),
      W1 = unit(cross(U, A1));
    M['rapid'] = {
      kind: 'xbow',
      pivot: G0,
      tip: at(L - 0.02, 0, 0.01),
      ends,
      loose: at(L - 0.06, 0, 0.012),
      latch: at(0.15, 0, 0.025),
      nockA: at(m1 - 0.03, -mw * 0.8, mh + 0.03),
      nockB: at(m1 - 0.03, mw * 0.8, mh + 0.03),
      box: at((m0 + m1) / 2, 0, mh + 0.04),
      bolt: at(m1 + 0.02, 0, 0.05),
      shot,
      qAim: qFrames(A, Wd, A1, W1),
      aim,
      qKick: rotationAroundAxis(Wd, -0.14),
      kick: [0, 0.012, -0.035],
      tBack: 0.25,
      pts: o,
    };
  }
  // the oak wand (one hand): a short gnarled stick held in the fist, leaning a little toward the middle. Bark: a dark filled core between bright edges,
  // thick at the fist and thinner toward the tip, a knot, a twig with an oak leaf, and at the tip a fork whose two claws hold a small orb.
  // Chanting turns it up round the fist and raises the fist (qUp, up): the orb comes up to the right of the aim. Releasing snaps it down
  // toward the aim (qHit, hit), the way one throws, and it swings back. The shot leaves from the orb (wandPoint)
  {
    const o: WeaponGlyph[] = [],
      F = S(0.55, -0.88, 0.5),
      A = unit([-0.16, 0.58, 0.8]),
      wd = side(A),
      at = (t: number, w = 0): Vector3Tuple => [F[0] + A[0] * t + wd[0] * w, F[1] + A[1] * t + wd[1] * w, F[2] + A[2] * t + wd[2] * w],
      dot = (P: Vector3Tuple, g: string, part: string, sz: number): void => {
        o.push([...P, g, part, sz * K]);
      };
    dot(at(-0.055), 'o', 'woodedge', 0.03);
    fist(o, F);
    const t0 = 0.035,
      t1 = 0.235;
    for (const k of [-1, 1]) stroke(o, at(t0, k * 0.009), at(t1, k * 0.005), 'bark', 0.026, '#', 0.8);
    for (const k of [-1, 1]) stroke(o, at(t0, k * 0.026), at(t1, k * 0.015), 'woodedge', 0.026);
    dot(at(0.12, 0.032), 'o', 'woodedge', 0.032);
    stroke(o, at(0.17, 0.02), at(0.19, 0.05), 'woodedge', 0.022);
    dot(at(0.2, 0.065), '&', 'leaf', 0.034);
    dot(at(0.25), 'Y', 'woodedge', 0.04);
    dot(at(0.29, -0.048), '(', 'woodedge', 0.046);
    dot(at(0.29, 0.048), ')', 'woodedge', 0.046);
    const orb = at(0.292);
    dot(orb, 'O', 'head', 0.05);
    dot([orb[0], orb[1], orb[2] - 0.004], '*', 'glow', 0.014);
    const up: Vector3Tuple = [-0.07, 0.07, 0.02],
      A1 = unit([-0.42, 0.85, 0.32]),
      hit: Vector3Tuple = [up[0] - 0.02, up[1] - 0.05, up[2] + 0.06],
      F3: Vector3Tuple = [F[0] + hit[0], F[1] + hit[1], F[2] + hit[2]],
      A3 = unit([-F3[0], -F3[1] - 0.3, 3 - F3[2]]);
    M['orb'] = {
      kind: 'wand',
      pivot: F,
      axis: A,
      tip: orb,
      orb,
      qUp: qFrames(A, wd, A1, side(A1)),
      up,
      qHit: qFrames(A, wd, A3, side(A3)),
      hit,
      tHit: 0.06,
      tBack: 0.28,
      pts: o,
    };
  }
  // the crystal gauntlet (one hand): a steel vambrace from the lower right, a cuff at the wrist, a plated hand with a faceted crystal set in its back.
  // At rest the hand is a fist, its back toward the eye. Chanting raises the hand toward the middle, turns it back at the wrist and opens it:
  // the fingers stand up, the palm faces the aim, the back (and the crystal) faces the eye. The beam leaves the palm (gauntPoint)
  {
    const o: WeaponGlyph[] = [],
      fistPts: WeaponGlyph[] = [],
      openPts: WeaponGlyph[] = [],
      Wr = S(0.6, -0.9, 0.48),
      N = unit([-Wr[0], -Wr[1] * 0.4, -Wr[2]]),
      A = (() => {
        const a: Vector3Tuple = [-0.25, 0.55, 0.8],
          t = a[0] * N[0] + a[1] * N[1] + a[2] * N[2];
        return unit([a[0] - N[0] * t, a[1] - N[1] * t, a[2] - N[2] * t]);
      })(),
      Sd = cross(N, A),
      // the hand's frame: t along the hand from the wrist, w across it (toward the little finger), h out of the back
      at = (t: number, w = 0, h = 0): Vector3Tuple => [
        Wr[0] + A[0] * t + Sd[0] * w + N[0] * h,
        Wr[1] + A[1] * t + Sd[1] * w + N[1] * h,
        Wr[2] + A[2] * t + Sd[2] * w + N[2] * h,
      ],
      dot = (to: WeaponGlyph[], P: Vector3Tuple, g: string, part: string, sz: number): void => {
        to.push([...P, g, part, sz * K]);
      };
    // the vambrace: a steel tube from the wrist out of the view, its rims bright, plate seams across it, rivets on the seams
    const E = unit([0.32, -0.85, -0.42]),
      arm = (u: number, v: number): Vector3Tuple => [
        Wr[0] + E[0] * u + Sd[0] * v,
        Wr[1] + E[1] * u + Sd[1] * v,
        Wr[2] + E[2] * u + Sd[2] * v,
      ];
    for (const k of [-1, 1]) stroke(o, arm(0.04, k * 0.055), arm(0.5, k * 0.085), 'armedge', 0.03);
    stroke(o, arm(0.05, 0), arm(0.5, 0), 'armplate', 0.026, '#', 0.8);
    for (const u of [0.13, 0.25]) {
      stroke(o, arm(u, -0.045 - u * 0.06), arm(u, 0.045 + u * 0.06), 'armedge', 0.024, '=');
      for (const k of [-1, 1]) dot(o, arm(u, k * (0.05 + u * 0.06)), 'o', 'armrivet', 0.022);
    }
    // the cuff at the wrist
    stroke(o, at(0.005, -0.075), at(0.005, 0.075), 'steeledge', 0.03, '=');
    // the back of the hand: a plate between bright rims, narrowing to the wrist, filled with rows of lames
    for (const k of [-1, 1]) stroke(o, at(0.02, k * 0.058), at(0.16, k * 0.078), 'steeledge', 0.026);
    for (const t of [0.035, 0.145]) stroke(o, at(t, -0.05, 0.004), at(t, 0.055, 0.004), 'steel', 0.024, '=');
    for (const k of [-1, 1]) stroke(o, at(0.06, k * 0.045, 0.004), at(0.125, k * 0.05, 0.004), 'steel', 0.022, ':');
    // the crystal: a faceted stone on the back of the hand, a glowing core
    const g0 = 0.092,
      gem = at(g0, 0, 0.02),
      P4: [number, number][] = [
        [0.038, 0],
        [0, 0.026],
        [-0.032, 0],
        [0, -0.026],
      ];
    // one glyph on each facet's edge, chosen by the edge's slant on screen (a stroke of several would pile up into X's)
    for (let i = 0; i < 4; i++) {
      const p = nth(P4, i),
        q = nth(P4, (i + 1) % 4),
        a = at(g0 + p[0], p[1], 0.02),
        b = at(g0 + q[0], q[1], 0.02),
        m: Vector3Tuple = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      o.push([...m, vmGlyphS(a, b), 'gem', 0.03 * K, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]]);
    }
    dot(o, gem, '*', 'gemglow', 0.03);
    // a fist: the plated knuckles in a row, the curled fingers under them, the thumb across the front
    for (let i = 0; i < 4; i++) dot(fistPts, at(0.18, -0.057 + i * 0.038, -0.005), 'n', 'steeledge', 0.034);
    for (let i = 0; i < 4; i++) dot(fistPts, at(0.19, -0.057 + i * 0.038, -0.05), '=', 'steel', 0.03);
    stroke(fistPts, at(0.11, -0.085, -0.03), at(0.18, -0.06, -0.075), 'steeledge', 0.028);
    // an open hand: four plated fingers fanning a little, each of three lames with joints between, and the thumb out to the side
    const len = [0.11, 0.125, 0.118, 0.095];
    for (let i = 0; i < 4; i++) {
      const w0 = -0.057 + i * 0.038,
        w1 = w0 * 1.35,
        L = nth(len, i),
        t0 = 0.17,
        f = (u: number): Vector3Tuple => at(t0 + L * u, w0 + (w1 - w0) * u);
      dot(openPts, f(0), 'o', 'steel', 0.026);
      for (const [u0, u1] of [
        [0.12, 0.42],
        [0.55, 0.78],
      ] as const)
        stroke(openPts, f(u0), f(u1), 'steeledge', 0.028);
      dot(openPts, f(0.49), '-', 'steel', 0.024);
      dot(openPts, f(0.95), 'n', 'steeledge', 0.03);
    }
    stroke(openPts, at(0.06, -0.08, -0.01), at(0.125, -0.13, -0.02), 'steeledge', 0.028);
    dot(openPts, at(0.14, -0.14, -0.02), 'n', 'steeledge', 0.028);
    // raised: the wrist up toward the middle, the fingers up, the back of the hand facing the eye (the palm facing the aim)
    const W1 = S(0.22, -0.82, 0.56),
      N1 = unit([-W1[0] * 0.6, -W1[1] * 0.3, -1]),
      A1 = (() => {
        const a: Vector3Tuple = [-0.12, 1, 0.12],
          t = a[0] * N1[0] + a[1] * N1[1] + a[2] * N1[2];
        return unit([a[0] - N1[0] * t, a[1] - N1[1] * t, a[2] - N1[2] * t]);
      })();
    M['beam'] = {
      kind: 'gaunt',
      pivot: Wr,
      tip: gem,
      gem,
      palm: at(0.09, 0, -0.04),
      qUp: qFrames(A, N, A1, N1),
      up: [W1[0] - Wr[0], W1[1] - Wr[1], W1[2] - Wr[2]],
      fist: fistPts,
      open: openPts,
      pts: o,
    };
  }
  // the meteor-iron wand (one hand): a short rod of black rough iron, a leather wrap above the fist, and at the tip an uncut angular lump of iron
  // whose cracks glow faintly. Held more upright than the oak wand. Chanting lifts it nearly straight up, high, the fist toward the middle;
  // the more it gathers, the more cracks glow (cracks: drawn in order, more as the chant fills; never brighter). Releasing stabs the tip down
  // at the floor in front, the fist pushed forward (qHit, hit), and it comes back. The chant circle is round the lump (wandPoint)
  {
    const o: WeaponGlyph[] = [],
      cracks: WeaponGlyph[] = [],
      F = S(0.56, -0.9, 0.5),
      A = unit([-0.08, 0.72, 0.68]),
      wd = side(A),
      nd = cross(wd, A),
      at = (t: number, w = 0, h = 0): Vector3Tuple => [
        F[0] + A[0] * t + wd[0] * w + nd[0] * h,
        F[1] + A[1] * t + wd[1] * w + nd[1] * h,
        F[2] + A[2] * t + wd[2] * w + nd[2] * h,
      ],
      dot = (to: WeaponGlyph[], P: Vector3Tuple, g: string, part: string, sz: number): void => {
        to.push([...P, g, part, sz * K]);
      };
    dot(o, at(-0.05), 'o', 'iron', 0.03);
    // the forearm is dense: raising the wand takes the fist far from the shoulder, and a sparse forearm would fall apart
    fist(o, F);
    for (const t of [0.04, 0.062]) stroke(o, at(t, -0.022), at(t, 0.022), 'leather', 0.026, '=');
    // the rod: a dark core between dark rims (thin lines, so it does not melt into the walls' # glyphs, nor shine like a blade's edges)
    stroke(o, at(0.08), at(0.2), 'iron', 0.026, '#', 0.8);
    for (const k of [-1, 1]) stroke(o, at(0.075, k * 0.018), at(0.205, k * 0.016), 'iron', 0.022);
    // the lump: an uneven ring of corners round c (t along the rod, w across), one glyph on each edge chosen by its slant on screen
    const c = 0.255,
      P: [number, number][] = [
        [-0.04, -0.03],
        [-0.005, -0.058],
        [0.035, -0.04],
        [0.058, 0.0],
        [0.03, 0.05],
        [-0.012, 0.055],
        [-0.042, 0.022],
      ];
    for (let i = 0; i < P.length; i++) {
      const p = nth(P, i),
        q = nth(P, (i + 1) % P.length),
        a = at(c + p[0], p[1]),
        b = at(c + q[0], q[1]);
      o.push([
        (a[0] + b[0]) / 2,
        (a[1] + b[1]) / 2,
        (a[2] + b[2]) / 2,
        vmGlyphS(a, b),
        'ironedge',
        0.028 * K,
        [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      ]);
    }
    // the face of the lump: dark rough iron (h: toward the eye is negative), the cracks in front of it
    for (const [t, w] of [
      [0.012, -0.018],
      [0.012, 0.022],
      [-0.018, 0.0],
      [0.035, 0.0],
    ] as const)
      dot(o, at(c + t, w, -0.002), '#', 'iron', 0.028);
    // the cracks, from the middle outward (the first glows even at rest)
    for (const [t, w, g] of [
      [0.0, 0.0, "'"],
      [-0.016, 0.02, ','],
      [0.022, -0.02, "'"],
      [-0.02, -0.022, ','],
      [0.026, 0.026, "'"],
      [0.004, -0.04, ','],
    ] as const)
      dot(cracks, at(c + t, w, -0.008), g, 'crack', 0.03);
    // the middle of the lump's face, on the first crack (the chant circle is round it)
    const tip = at(c, 0, -0.008),
      up: Vector3Tuple = [-0.25, 0.14, 0.04],
      A1 = unit([-0.04, 1, 0.12]),
      hit: Vector3Tuple = [-0.1, 0.16, 0.12],
      A3 = unit([-0.05, -1, 0.3]);
    M['star'] = {
      kind: 'wand',
      pivot: F,
      axis: A,
      tip,
      orb: tip,
      qUp: qFrames(A, wd, A1, side(A1)),
      up,
      qHit: qFrames(A, wd, A3, side(A3)),
      hit,
      tHit: 0.07,
      tBack: 0.34,
      pts: o,
      cracks,
    };
  }
  // the full-moon staff (two hands): only the top of a long dark-wood shaft, a silver collar, and on top a crescent cradle with its horns up,
  // cradling a moon of light (based on charge: a thin moon at rest, half, full, swelling while the full chant is held).
  // Chanting raises the staff upright toward the middle (the moon right of the crosshair and below it, left of the minimap);
  // releasing pushes the staff forward (the moon leaves the cradle and flies), and it comes back. The left hand's light shot only lifts it a little (lowL)
  {
    const o: WeaponGlyph[] = [],
      F = S(0.62, -1.55, 0.6),
      Hr = S(0.44, -0.5, 0.8),
      R = 0.13,
      L = Math.hypot(Hr[0] - F[0], Hr[1] - F[1], Hr[2] - F[2]),
      A = unit([Hr[0] - F[0], Hr[1] - F[1], Hr[2] - F[2]]),
      wd = side(A),
      at = (t: number, w = 0): Vector3Tuple => [F[0] + A[0] * t + wd[0] * w, F[1] + A[1] * t + wd[1] * w, F[2] + A[2] * t + wd[2] * w];
    // the shaft: a dark core between thin rims, from below the view up to the collar
    const base = L - R * 1.0;
    stroke(o, at(0.1), at(base - 0.02), 'bark', 0.036, null, 0.7);
    for (const k of [-1, 1]) stroke(o, at(0.1, k * 0.022), at(base - 0.02, k * 0.017), 'woodedge', 0.026);
    stroke(o, at(base - 0.012, -0.03), at(base - 0.012, 0.03), 'silver', 0.032, '=');
    // the cradle: an outer arc through the bottom, horns up, and an inner arc a little higher, so it is thick below and sharp at the horns.
    // One glyph on each edge, chosen by its slant on screen
    // (the cradle faces the eye: its up is the shaft's axis with most of the depth taken out, or it would be squashed flat on screen)
    const Hc = at(L),
      U = unit([A[0], A[1], A[2] * 0.2]),
      on = (v: number, w: number): Vector3Tuple => [
        Hc[0] + U[0] * v + wd[0] * w,
        Hc[1] + U[1] * v + wd[1] * w,
        Hc[2] + U[2] * v + wd[2] * w,
      ];
    const arc = (cv: number, r: number, a0: number, a1: number, n: number): void => {
      const p = (i: number): Vector3Tuple => {
        const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
        return on(cv + Math.sin(a) * r, Math.cos(a) * r);
      };
      for (let i = 0; i < n; i++) {
        const a = p(i),
          b = p(i + 1);
        o.push([
          (a[0] + b[0]) / 2,
          (a[1] + b[1]) / 2,
          (a[2] + b[2]) / 2,
          vmGlyphS(a, b),
          'silver',
          0.036 * K,
          [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        ]);
      }
    };
    arc(0, R, 150, 390, 13);
    arc(0.03, R * 0.8, 195, 345, 6);
    for (const a of [150, 30]) {
      const r = (a * Math.PI) / 180;
      o.push([...on(Math.sin(r) * R + 0.012, Math.cos(r) * R), "'", 'silver', 0.034 * K]);
    }
    // raised: the head right of the crosshair and below it; pushed: further forward and toward the middle (same axis)
    const Hf = S(0.18, -0.2, 0.85),
      F1 = S(0.5, -1.55, 0.62),
      A1 = unit([Hf[0] - F1[0], Hf[1] - F1[1], Hf[2] - F1[2]]),
      Hp = S(0.12, -0.1, 1.02),
      moonC = on(0.01, 0),
      q1 = qFrames(A, wd, A1, side(A1)),
      from = (H: Vector3Tuple): Vector3Tuple => [H[0] - A1[0] * L - F[0], H[1] - A1[1] * L - F[1], H[2] - A1[2] * L - F[2]];
    M['mstaff'] = {
      kind: 'wand',
      two: true,
      pivot: F,
      axis: A,
      tip: moonC,
      orb: moonC,
      qUp: q1,
      up: from(Hf),
      qHit: q1,
      hit: from(Hp),
      tHit: 0.08,
      tBack: 0.4,
      pts: o,
      moon: 0.1 * K,
      lowL: 0.3,
      rise: 2,
    };
  }
  // bare hands: a clenched fist of skin, its back toward the eye, raised so the whole fist and the wrist show
  // (round glyphs and skin colour, so it is not mistaken for the gauntlet's steel plates). The knuckles in a row on top, the curled fingers under them,
  // the thumb across the front from the inner side, the forearm leaving the view down and out.
  // A punch is a short jab, on the sword's swing (a thrust that does not turn): drawn back for a frame, then a little forward and in, and back
  // (the arm does not stretch). From the knuckles a ring of shock flies a short way toward the aim, spreading and fading (shock)
  {
    const o: WeaponGlyph[] = [],
      c = S(0.58, -0.7, 0.5),
      dot = (x: number, y: number, z: number, g: string, part: string, sz: number): void => {
        o.push([c[0] + x, c[1] + y, c[2] + z, g, part, sz * K]);
      };
    sleeve(o, c, true);
    // 甲は斜めに向ける。人さし指の手前へ親指を巻き込み、小指側へ節を下げていく。
    for (let i = 0; i < 4; i++) {
      const x = -0.05 + 0.033 * i,
        y = 0.054 + 0.006 * i - 0.0046 * i * i,
        z = 0.018 - 0.008 * i;
      dot(x, y, z, i < 2 ? 'O' : 'o', 'knuckle', 0.027 - i * 0.001);
      dot(x + 0.004, y - 0.029, z - 0.005, i === 3 ? ')' : '/', 'hand', 0.02);
      if (i < 3) dot(x + 0.006, y - 0.051, z - 0.012, '-', 'hand', 0.017);
    }
    dot(-0.077, 0.022, 0.015, '(', 'hand', 0.026);
    dot(-0.077, -0.011, 0.008, '(', 'knuckle', 0.029);
    dot(-0.06, -0.009, 0.002, 'o', 'hand', 0.023);
    dot(-0.054, -0.025, 0.002, '\\', 'knuckle', 0.025);
    dot(-0.03, -0.024, -0.005, '=', 'knuckle', 0.021);
    dot(0.001, -0.029, -0.012, 'o', 'knuckle', 0.022);
    dot(0.03, -0.024, -0.01, ')', 'hand', 0.019);
    dot(0.078, 0.004, -0.007, ')', 'hand', 0.029);
    dot(0.067, -0.034, -0.009, '/', 'hand', 0.026);
    dot(0.039, -0.05, -0.01, '/', 'hand', 0.021);
    dot(-0.047, -0.054, -0.007, '\\', 'hand', 0.024);
    dot(-0.013, -0.052, -0.011, '-', 'hand', 0.022);
    // the jab: the fist a little forward and toward the middle
    const T = S(0.44, -0.56, 0.62);
    M['bare'] = {
      kind: 'bare',
      pivot: c,
      tip: [c[0], c[1] + 0.05, c[2] + 0.01],
      pts: o,
      shock: { to: [0, 0, 1.5], dur: 0.18 },
      swing: {
        axis: [0, 1, 0],
        thrust: true,
        n: [0, 0, 1],
        q0: IDENTITY_ROTATION,
        qUp: IDENTITY_ROTATION,
        ph0: 0,
        ph1: 0,
        hu: [0.01, -0.025, -0.04],
        he: [T[0] - c[0], T[1] - c[1], T[2] - c[2]],
        tUp: 0.03,
        tHit: 0.05,
        tBack: 0.15,
      },
    };
  }
  return M;
})();
/** 部位ごとの色 */
export const VM_PART: Record<string, Color> = {
  fill: [0.46, 0.48, 0.56],
  fuller: [0.3, 0.32, 0.4],
  edge: [0.86, 0.89, 0.96],
  metal: [0.7, 0.72, 0.8],
  wood: [0.42, 0.3, 0.19],
  woodedge: [0.66, 0.49, 0.32],
  hand: [0.5, 0.35, 0.25],
  knuckle: [0.66, 0.48, 0.34],
  arm: [0.28, 0.199, 0.14],
  wrap: [0.56, 0.43, 0.27],
  steel: [0.36, 0.4, 0.5],
  steeledge: [0.6, 0.66, 0.76],
  armplate: [0.28, 0.31, 0.38],
  armedge: [0.55, 0.6, 0.7],
  armrivet: [0.78, 0.62, 0.34],
  gem: [0.4, 0.78, 1],
  gemglow: [0.6, 0.9, 1],
  bark: [0.3, 0.2, 0.12],
  leaf: [0.36, 0.56, 0.26],
  head: [0.95, 0.9, 0.75],
  glow: [1, 0.95, 0.82],
  string: [0.7, 0.66, 0.58],
  fletch: [0.78, 0.74, 0.66],
  nock: [0.95, 0.86, 0.62],
  iron: [0.26, 0.26, 0.3],
  ironedge: [0.5, 0.5, 0.56],
  leather: [0.45, 0.3, 0.2],
  crack: [1, 0.72, 0.42],
  silver: [0.74, 0.77, 0.86],
  moon: [0.98, 0.94, 0.78],
  burst: [0.95, 0.8, 0.62],
};
/** 武器 weapon を左手で溜めて放った時の、掲げていた割合（両手の杖の lowL。ほかは 1） */
export const vmLowL = (weapon: string | undefined): number => {
  const M = weapon ? VM_MODELS[weapon] : undefined;
  return M && M.kind === 'wand' ? (M.lowL ?? 1) : 1;
};
/** 部位ごとの明るさ */
export const VM_BRIGHT: Record<string, number> = {
  fill: 0.8,
  fuller: 0.7,
  edge: 1.1,
  metal: 0.95,
  wood: 0.78,
  woodedge: 1.0,
  hand: 0.75,
  knuckle: 0.9,
  arm: 0.4,
  wrap: 0.66,
  steel: 0.85,
  steeledge: 1.0,
  armplate: 0.6,
  armedge: 0.7,
  armrivet: 0.7,
  gem: 1.0,
  gemglow: 1.0,
  bark: 0.8,
  leaf: 0.8,
  head: 1.06,
  glow: 1.17,
  string: 0.6,
  fletch: 0.75,
  nock: 1.0,
  iron: 0.85,
  ironedge: 0.9,
  leather: 0.8,
  crack: 0.9,
  silver: 0.95,
  moon: 0.95,
  burst: 0.85,
};
// at rest the weapons in hand are dimmed, so they do not outshine the creatures in front: the bright parts (a staff's head and glow, a blade's edge) to VM_REST_HOT,
// the rest to VM_REST. Chanting, holding a full chant, a swing and the kick of a shot bring them back up to full
export const VM_REST = 0.75,
  VM_REST_HOT = 0.65;
/** 性質の色に染める割合（部位ごと） */
export const VM_TINT: Record<string, number> = {
  edge: 0.7,
  head: 0.85,
  glow: 0.85,
  fill: 0.25,
  gem: 0.7,
  gemglow: 0.85,
  crack: 0.8,
  moon: 0.6,
  nock: 0.7,
  burst: 0.8,
};
/** 光る部位（溜めると明るく膨らみ、構えでは VM_REST_HOT まで暗くする） */
export const VM_HOT = new Set(['head', 'glow', 'gem', 'gemglow', 'crack', 'moon']);
/** 前腕の部位（剣を振る・籠手を上げる間も回さず、拳・手首と肩の間に張る） */
export const VM_ARM = new Set(['arm', 'wrap', 'armplate', 'armedge', 'armrivet']);
