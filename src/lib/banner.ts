// 画面の真ん中に少しの間出す題（#stratum）：層の名前・主と王の影の名前・光が戻った時。上に小さな1行、下に大きな名前。
let timer: ReturnType<typeof setTimeout> | undefined;

/** 題を出す（前の題が残っていれば、入れ替えて初めから。top と name は HTML） */
export function banner(top: string, name: string): void {
  const el = document.getElementById('stratum');
  if (!el) return;
  el.innerHTML = `${top}\n<b>${name}</b>`;
  el.classList.remove('show');
  // oxlint-disable-next-line typescript/no-meaningless-void-operator -- 読むと、ブラウザが配置を計算し、動きが初めからになる
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(timer);
  timer = setTimeout(() => el.classList.remove('show'), 5600);
}
/** 小さな1行を、両側の線で挟む */
export const bannerTop = (t: string): string => `<span class="r">-  -  -</span>   ${t}   <span class="r">-  -  -</span>`;
