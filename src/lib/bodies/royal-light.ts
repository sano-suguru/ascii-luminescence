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

/** にじみなしで王の羽軸や獣の首の字が数画素を下回る所だけ、途切れを補う。
 *  距離だけで決めると小画面で早く消え、大きな画面では羽が一枚の色面になる。 */
export function fineInk(px: number, scale: number, distance: number): number {
  const size = (px * 0.062 * scale) / Math.max(1, distance);
  return Math.max(0, Math.min(1, (4.8 - size) / 2.6)) * Math.max(0, Math.min(1, (distance - 2) / 3.5));
}
