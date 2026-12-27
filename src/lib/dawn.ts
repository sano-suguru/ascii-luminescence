// 見た目だけで、敵や自分の明るさ（見つかりやすさ）は変えない。敵・手元・床の物は、初めから見える（灯る前に襲われても、敵が見えるように）。
import { flashK } from './calm.ts';
import { graphics } from './state.ts';
import { must } from './array.ts';

/** 灯りきるまでの秒と、その時の広がり（m） */
const SEC = 2.8,
  REACH = 60;
let t = -1;

/** 灯し始める（新しい探索・続きから・新しい層に着いた時） */
export const startDawn = (): void => void (t = 0);
/** 毎フレーム：広がりを進め、シェーダーに渡す（負なら、何もしない） */
export function stepDawn(dt: number): void {
  if (t >= 0) t += dt;
  if (t > SEC) t = -1;
  const u = must(graphics.uniforms).uDawn.value;
  u.x = t < 0 ? -1 : 0.5 + REACH * (t / SEC) ** 1.7;
  u.y = flashK();
}
