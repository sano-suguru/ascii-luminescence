/** 鼻先の胴や翼でも一文字の内側に隙間が残るようにする。見かけの幅が小さい文字はそのまま。
 * 大きい字は一定の角度へ滑らかに近づける。目と刃の光は胴より広く残す。 */
export function nearInk(size: number, distance2: number, accent: boolean): number {
  const knee = accent ? 0.12 : 0.087;
  if (size * size <= knee * knee * distance2 || size <= 0) return 1;
  const distance = Math.sqrt(distance2);
  const extra = size - knee * distance;
  const head = knee * distance;
  return 1 - (extra * extra) / (size * (head + extra));
}
