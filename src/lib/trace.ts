// 最期の跡を覚えておく所（「同じ世界」の時だけ）。足どりと、放った攻撃・爆発・受けた傷・倒した敵の、直前の数秒だけを持ち、倒れた時に tracePack で送る形にする。
// 書くのは src/lib/combat.ts（放つ castNow・爆発 boom と orbBurst・傷 hurtPlayer・倒した onKilledBy）と、足どりを書く src/lib/echo.ts。遊びと乱数には触らない。
import { adv, clock, player } from './state.ts';
import { ACT, STEP_SEC, TRACE_SEC, type Trace } from './wire.ts';

interface Step {
  t: number;
  x: number;
  z: number;
}
interface Act extends Step {
  k: number;
  x2: number;
  z2: number;
  c: number;
}
let steps: Step[] = [],
  acts: Act[] = [];
const ACTS_MAX = 36;

/** 覚えた物を空にする（階に入った時） */
export function traceReset(): void {
  steps = [];
  acts = [];
}
/** 足どりを1つ書く（STEP_SEC ごと） */
export function traceStep(): void {
  const last = steps[steps.length - 1];
  if (last && clock.time - last.t < STEP_SEC) return;
  steps.push({ t: clock.time, x: player.x, z: player.z });
  if (steps.length > TRACE_SEC / STEP_SEC) steps.shift();
}
/** 色（0 から 1 ほど）を 12 ビットにする */
const col12 = (c: readonly number[] | null | undefined): number =>
  c ? [0, 1, 2].reduce((a, i) => a * 16 + Math.max(0, Math.min(15, Math.round((c[i] ?? 0) * 15))), 0) : 0xccf;
/** 出来事を1つ書く：種類・起きた所・向かう先・色 */
export function traceAct(
  kind: keyof typeof ACT,
  x: number,
  z: number,
  x2 = x,
  z2 = z,
  c: readonly number[] | null | undefined = null,
): void {
  if (adv.week === undefined || adv.dead) return;
  acts.push({ t: clock.time, k: ACT[kind], x, z, x2, z2, c: col12(c) });
  if (acts.length > ACTS_MAX) acts.shift();
}
/** 今までの跡を、送る形にする（時刻は、今から何秒前か） */
export function tracePack(): Trace {
  const u = (v: number): number => Math.max(0, Math.min(2000, Math.round(v * 10))),
    now = clock.time;
  return {
    p: steps.flatMap((s) => [u(s.x), u(s.z)]),
    a: acts
      .filter((a) => now - a.t <= TRACE_SEC)
      .flatMap((a) => [Math.max(0, Math.round((now - a.t) * 100)), a.k, u(a.x), u(a.z), u(a.x2), u(a.z2), a.c]),
  };
}
