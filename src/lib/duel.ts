import { insideZone } from './acts.ts';
import { mobInView } from './cover.ts';
import { sayTitle } from './lang.ts';
import { clamp } from './rng.ts';
import { currentLocation, graphics, type Mob, ui } from './state.ts';
import { nextHit } from './tells.ts';

// 頭が画面からはみ出しても、向き合っている間は名と次の技を読める。
// 体の描画用の判定が残っているフレームでも、振り返った時や遮蔽に隠れた時に位置を教えない。
export function facingLord(m: Mob): boolean {
  if (!m.ty.boss || !m.noticed || m.sleep || !(m.hp && m.hp > 0 && m.maxHp && m.maxHp > 0)) return false;
  const eye = graphics.camera.position;
  return Math.hypot(m.x - eye.x, m.z - eye.z) <= 24 && mobInView(m);
}

export function lordInView(): Mob | undefined {
  if (currentLocation.transition || !currentLocation.level || (!currentLocation.branch && !currentLocation.finalEncounter)) return;
  return currentLocation.monsters.find(facingLord);
}

export function duelText(m: Mob) {
  const act = m.act;
  const casting = act && act.phase !== 'rest';
  const ashore =
    act?.phase === 'tell' && act.mv.shape?.t === 'wet' && act.zones.some((z) => z.delay <= 0 && z.left > 0 && insideZone(act.mv, z));
  const action = sayTitle(ashore ? '大波　岸へ' : casting ? act.mv.name : m.ty.name);
  const left = nextHit(m);
  const pressure = casting ? clamp(1 - left / Math.max(0.05, act.mv.tell), 0, 1) : 0;
  return { action, pressure, casting: !!casting, rest: act?.phase === 'rest', ratio: clamp((m.hp ?? 0) / (m.maxHp || 1), 0, 1) };
}

// Canvas に直接書くと、まだ画面に出たことのない漢字のフォントが読み込まれない。
// 装備や伝言と同じ文字で見せ、名前と技の幅が違っても体力の目盛りは動かさない。
let shown = false;
export function drawDuel(m?: Mob, top = 0): void {
  if (!m && !shown) return;
  shown = !!m;
  const tag = document.getElementById('duel');
  if (!tag) return;
  if (!m) {
    if (ui.lookEl?.hidden) ui.lookEl.hidden = false;
    if (tag.textContent) tag.textContent = '';
    delete tag.dataset['health'];
    tag.className = '';
    return;
  }
  const { action, pressure, casting, rest, ratio } = duelText(m);
  const style = casting ? 'tell' : rest ? 'rest' : '';
  if (tag.className !== style) tag.className = style;
  // 体を狙ったまま足元の予兆が見えるように、同じ主の名は上だけにまとめる。
  // 転移の進み具合、足場や別の敵の説明は残す。傷の数は技が出ていない時に目盛りの下へ。
  const hide = ui.aimMon === m && ui.lookHTML === ui.lookPend;
  if (!casting && ratio < 1) {
    const health = Math.ceil(m.hp ?? 0) + '/' + m.maxHp;
    if (tag.dataset['health'] !== health) tag.dataset['health'] = health;
  } else if (tag.dataset['health'] !== undefined) delete tag.dataset['health'];
  if (ui.lookEl && ui.lookEl.hidden !== hide) ui.lookEl.hidden = hide;
  if (casting) {
    // 先に技が始まり、主の姿に気づいてから大きな名前が出る場合もある。
    const title = document.getElementById('stratum');
    if (title?.classList.contains('show')) title.classList.remove('show');
  }
  if (tag.textContent !== action) tag.textContent = action;
  const set = (key: string, value: string) => {
    if (tag.style.getPropertyValue(key) !== value) tag.style.setProperty(key, value);
  };
  set('--top', Math.round(top) + 'px');
  set('--step', Math.round(pressure * 8) + 'px');
  set('--hp', Math.round(ratio * 1000) / 10 + '%');
}
