import { must, nth } from './array.ts';
import { say } from './lang.ts';
import { msg } from './log.ts';
import { SND_LV, SND_NAME } from './sound.ts';
import { musicLevel } from './music.ts';
import { musicState, soundState, adventure, ui } from './state.ts';
import { flashHint, isPaused } from './status.ts';

/**
 * 捕まえる遊び方（一度でも捕まえていて、捕まえられないと決めていない）で、探索中なのにマウスが外れているか
 * （祭壇・装備の画面を Esc で閉じた後や、外した直後に掛け直して断られた後）。この時は「クリックで視点操作に戻る」を出し、
 * 描く画面のクリックは捕まえ直すだけにする（攻撃しない）。パッドで遊んでいる間は、マウスが要らないので出さない
 */
export const lockLost = (): boolean => ui.started && !adventure.dead && ui.lockedOnce && !ui.plFailed && !ui.locked && !ui.pad;

/** 描く画面を押した時：lockLost なら捕まえ直すだけにして true を返す（攻撃・詠唱・ドラッグを始めない）。そうでなければ何もせず false */
export function relockClick(): boolean {
  if (!lockLost()) return false;
  tryLock();
  return true;
}

/** 探索中で、止まっている画面（メニュー・装備・レベルアップ・祭壇・F2 など）が開いていないか */
const playing = (): boolean => ui.started && !adventure.dead && !isPaused();
/** マウスが外れた時（pointerlockchange）に、メニューを開くか。playing の時だけ */
export const menuOnUnlock = (was: boolean): boolean => was && !ui.locked && playing();
/**
 * ページが隠れた時（visibilitychange。アプリや窓の切り替え・画面を消した時）に、メニューを開くか。playing の時だけ。
 * 指で遊ぶ時はマウスを捕まえていないので、外れた事件が来ず、開かないと、戻った瞬間から敵が動くため（マウスの時も同じ扱い）
 */
export const menuOnHide = (): boolean => playing();

/** 「クリックで視点操作に戻る」の一言（#resume）を、lockLost の時だけ出す。止まっている間・死んだ時・タイトルでは CSS が隠す（src/index.html） */
export function updateResume(): void {
  must(document.getElementById('resume'), '#resume').style.display = lockLost() ? 'block' : 'none';
}

/**
 * マウスを捕まえるのに失敗した時（pointerlockerror・Promise の reject・例外・requestPointerLock が無い）。どれから来ても同じ扱い。
 * このページで一度も捕まえられていなければ、捕まえられないと決め（ui.plFailed）、それからは捕まえようとしない。案内の伝言は1回だけ出す。
 * 一度でも捕まえられていれば、最後に捕まえてから3回続けて失敗するまでは（外れてから1.5秒の間の分は数えない）、そのたびの失敗とみなし、
 * 「クリックで視点操作に戻る」を出すだけにする（Esc で外した直後に掛け直すと断られるため。次のクリックで、また捕まえる）
 */
export function lockFailed(): void {
  if (ui.plFailed) return;
  if (ui.lockedOnce && ui.lockTries < 3) {
    updateResume();
    return;
  }
  ui.plFailed = true;
  updateResume();
  msg(say('<b style="color:#8fe9ff">i</b>マウスをドラッグして視点を動かせます。'));
}

/**
 * マウスを捕まえる（描く画面 #gl で）。失敗したら lockFailed。捕まえられないと決めた後（ui.plFailed）は、捕まえようとしない。
 * Esc のキーを処理している間（ui.escKey）も捕まえにいかない（Esc のキーで掛けたロックは、ブラウザがすぐ外すため。次のクリックで捕まえる）
 * 指かパッドで遊んでいる間（ui.touch・ui.pad）も捕まえにいかない（マウスで見回さないので要らない。失敗を数えると、マウスのドラッグの案内が出てしまう）
 */
export function tryLock(): void {
  const canvas = must(document.getElementById('gl'), '#gl');
  if (ui.plFailed || ui.escKey || ui.touch || ui.pad) return;
  // 外れてから1.5秒の間はブラウザが断ることがあるので、その間の分は数えない
  if (performance.now() - ui.unlockedAt > 1500) ui.lockTries++;
  // requestPointerLock が無いブラウザ（iPhone の Safari など。型には必ずある）
  // oxlint-disable-next-line typescript/no-unnecessary-condition
  if (!canvas.requestPointerLock) {
    lockFailed();
    return;
  }
  try {
    const p: unknown = canvas.requestPointerLock();
    // 古いブラウザの requestPointerLock は Promise を返さない（catch が無い）
    if (typeof p === 'object' && p !== null && 'catch' in p && typeof p.catch === 'function') p.catch(lockFailed);
  } catch {
    lockFailed();
  }
}

/** 残した段（音量 al_snd・音楽の音量 al_bgm）を読む（ページを開いた時に1回。無い・読めない・表に無い番号なら、初めの段のまま） */
export function loadSndLevel(): void {
  try {
    const level = (key: string): number => {
      const s = localStorage.getItem(key),
        v = s !== null && /^\d$/.test(s) ? Number(s) : -1;
      return v < SND_LV.length ? v : -1;
    };
    const v = level('al_snd'),
      m = level('al_bgm');
    if (v >= 0) {
      soundState.volumeLevel = v;
      soundState.on = nth(SND_LV, v) > 0;
    }
    if (m >= 0) musicState.volumeLevel = m;
  } catch {
    // 読めない時（サンドボックスなど）は、初めの段のまま
  }
}
/** 音量を dir だけ隣の段にする（大・中・小・オフの順に回る）。音を鳴らし始めていれば、0.25秒かけて変える。画面の下に1.2秒（実時間）出す。選んだ段は al_snd に残す（残せなくても続ける） */
export function stepSnd(dir = 1): void {
  soundState.volumeLevel = (soundState.volumeLevel + dir + SND_LV.length) % SND_LV.length;
  soundState.on = nth(SND_LV, soundState.volumeLevel) > 0;
  try {
    localStorage.setItem('al_snd', String(soundState.volumeLevel));
  } catch {
    // 残せない時は、残さないだけ
  }
  if (soundState.master)
    soundState.master.gain.setTargetAtTime(
      nth(SND_LV, soundState.volumeLevel),
      must(soundState.ctx, 'オーディオコンテキスト').currentTime,
      0.25,
    );
  flashHint(say`音量：${nth(SND_NAME, soundState.volumeLevel)}`, 1200);
}
/** 音楽の音量を dir だけ隣の段にする（大・中・小・オフの順に回る）。選んだ段は al_bgm に残す（残せなくても続ける） */
export function stepMusic(dir = 1): void {
  musicState.volumeLevel = (musicState.volumeLevel + dir + SND_LV.length) % SND_LV.length;
  try {
    localStorage.setItem('al_bgm', String(musicState.volumeLevel));
  } catch {
    // 残せない時は、残さないだけ
  }
  musicLevel();
  flashHint(say`音楽：${nth(SND_NAME, musicState.volumeLevel)}`, 1200);
}
