// PV の音（tools/pv.mjs が使う）。ゲームの音の部品 AudioContext を OfflineAudioContext に替えて、撮り終わった後に、鳴らした音をまとめて波にする。
// テスト用モードでは音の時計がゲームの時計なので（src/lib/testmode.ts）、1フレームずつゆっくり撮っても、音は絵とずれない。
import { writeFileSync } from 'node:fs';

const RATE = 44100;

/** ページを開く前に呼ぶ。sec はページで進める秒の上限、music は音楽を鳴らすか（鳴らさなければ、効果音とまわりの音だけ） */
export async function offlineSound(pg, sec, music) {
  await pg.addInitScript(
    ([n, rate, bgm]) => {
      localStorage.setItem('al_snd', '0');
      localStorage.setItem('al_bgm', bgm ? '0' : '3');
      const Off = window.OfflineAudioContext;
      window.AudioContext = function () {
        const c = new Off(2, Math.ceil(n * rate), rate);
        // ゲームは、いつも鳴らせる部品として使う（Offline の suspend は時刻が要り、close は無い）
        c.resume = c.suspend = c.close = () => Promise.resolve();
        window.__pvSound = c;
        return c;
      };
    },
    [sec, RATE, music],
  );
}

/** ページの時計の from 秒から to 秒までの音を、WAV のファイル file に書く */
export async function writeSound(pg, file, from, to) {
  const b64 = await pg.evaluate(
    async ([a, b, rate]) => {
      if (!window.__pvSound) return '';
      const buf = await window.__pvSound.startRendering(),
        i0 = Math.round(a * rate),
        n = Math.round((b - a) * rate),
        L = buf.getChannelData(0),
        R = buf.getChannelData(1),
        out = new Int16Array(n * 2);
      for (let i = 0; i < n; i++) {
        out[i * 2] = Math.max(-1, Math.min(1, L[i0 + i] ?? 0)) * 32767;
        out[i * 2 + 1] = Math.max(-1, Math.min(1, R[i0 + i] ?? 0)) * 32767;
      }
      const u = new Uint8Array(out.buffer);
      let s = '';
      for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
      return btoa(s);
    },
    [from, to, RATE],
  );
  if (!b64) return false;
  const pcm = Buffer.from(b64, 'base64'),
    h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  writeFileSync(file, Buffer.concat([h, pcm]));
  return true;
}
