/** 王の羽や七本の首は数十文字が重なる。目の前の面はにじむ直前で抑え、口と刃の点には輝く余地を残す。
 * しきい値でいきなり平らにせず、以降も明暗の順序と色の比を保つ。 */
export function royalLight(peak: number, distance: number, accent: boolean): number {
  const near = Math.max(0, Math.min(1, (13 - distance) / 8));
  const knee = accent ? 0.88 - 0.22 * near : 0.65 - 0.2 * near;
  if (peak <= knee) return 1;
  const head = accent ? 0.94 - 0.24 * near : 0.66 - 0.36 * near;
  const extra = peak - knee;
  return (knee + (head * extra) / (head + extra)) / peak;
}
