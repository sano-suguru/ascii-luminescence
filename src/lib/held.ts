// 文字は世界の中に描くので、壁に沈みうる（壁が近い時は、目に向かって相似に縮める）。斜めの線の文字は、奥行きで割った「画面での傾き」で選ぶ（vmGlyphS）。
// 画面の右上3分の1はミニマップが覆うので、武器の頭や刃先をそこに入れない。
import { flashK } from './calm.ts';
import { must, nth } from './array.ts';
import { aimOrigin, handUp, vmScale } from './aim.ts';
import type { Color } from './color.ts';
import { type Side, isTwo, specOf } from './gear.ts';
import { glyphIndex } from './glyphs.ts';
import {
  type WeaponGlyph,
  type Vector3Tuple,
  VM_BRIGHT,
  VM_ARM,
  VM_ARM_L,
  VM_HOT,
  VM_K,
  VM_MIRROR,
  VM_MODELS,
  VM_PART,
  VM_REST,
  VM_REST_HOT,
  VM_TINT,
  type Quaternion,
  type VectorComponents,
  type WeaponPose,
  rotationAroundAxis,
  multiplyRotations,
  rotateVector,
  vmGauntPose,
  vmXbowPose,
  VOLLEY_GAP,
  vmGlyph,
  vmGlyphS,
  vmSwingPose,
  vmWandPose,
} from './hands.ts';
import { addDynamicGlyph, spawn } from './particles.ts';
import { visualRandom } from './random.ts';
import { elementColor } from './runes.ts';
import {
  adventure,
  clock,
  fight,
  gear,
  graphics,
  currentLocation,
  player,
  ui,
  weaponKickTime,
  bowReleaseDraw,
  punchElement,
  swingStartTime,
  wandPose,
} from './state.ts';

/** 手元の武器を描く（1人称で、探索中だけ） */
export function drawViewWeapons(): void {
  if (!ui.started || adventure.dead || !gear.hands || !currentLocation.level) return;
  if (ui.gallery && ui.gallery.mode === 'beast') return;
  const [f, r, u] = handUp(),
    [ex, ey, ez] = aimOrigin();
  const q = vmScale(),
    spd = Math.hypot(player.vx || 0, player.vz || 0),
    bob = Math.sin(clock.gameTimeSeconds * 9) * 0.007 * Math.min(1, spd / 4),
    sway = Math.cos(clock.gameTimeSeconds * 4.5) * 0.004 * Math.min(1, spd / 4),
    two = isTwo();
  const kx = Math.min(1, (graphics.camera.aspect || 1.78) / (16 / 9)),
    W = (x: number, y: number, z: number): Vector3Tuple => {
      x *= kx;
      return [ex + (f[0] * z + r[0] * x + u[0] * y) * q, ey + (f[1] * z + u[1] * y) * q, ez + (f[2] * z + r[2] * x + u[2] * y) * q];
    };
  const one = (h: Side, type: string, mirror: boolean): void => {
    const M = must(VM_MODELS[type] || VM_MODELS['bare'], '手元の武器の形');
    const H = must(gear.hands, '両手')[h],
      el = H.elem ? H.elem.type : null,
      ec = must(elementColor(el), '性質の色');
    const chant = gear.castSt && (gear.castSt.h === h || two) ? Math.min(1, gear.castSt.t / Math.max(0.01, gear.castSt.need)) : 0,
      hold = gear.castSt && (gear.castSt.h === h || two) && gear.castSt.full ? Math.min(1, gear.castSt.hold / 2) : 0;
    const sw = M.swing ? vmSwingPose(M.swing, clock.gameTimeSeconds - swingStartTime[h]) : null,
      kick = Math.max(0, 1 - (clock.gameTimeSeconds - (weaponKickTime[h] || -9)) / 0.16);
    let th = 0,
      rq: Quaternion | null = null,
      hand: Vector3Tuple = [0, 0, 0],
      dx = sway,
      dy = bob,
      dz = 0,
      glow = 1,
      swell = 1,
      extra: readonly WeaponGlyph[] = [],
      xb: { cock: number; lit: number; bolt: boolean; n: number } | null = null;
    // 籠手で光線を撃ち続けている間も、動いている扱い（構えの暗さに戻さない）
    const beaming = M.kind === 'gaunt' && !!fight.beamRun && !fight.beamRun.auto && fight.beamRun.h === h ? 1 : 0,
      act = Math.max(chant, hold, sw ? sw.on : 0, kick, beaming),
      calm = VM_REST + (1 - VM_REST) * act,
      calmHot = VM_REST_HOT + (1 - VM_REST_HOT) * act;
    if (M.kind === 'sword' || M.kind === 'bare') {
      // 剣の振りと素手の突き（どちらも vmSwingPose）
      if (sw) {
        rq = sw.q;
        hand = sw.d;
        dx += sw.d[0];
        dy += sw.d[1];
        dz += sw.d[2];
      }
      if (M.kind === 'sword' && two && gear.castSt && gear.castSt.h === 'R') {
        th = 0.55 * chant;
        dy += 0.06 * chant;
      }
      if (M.kind === 'sword') dz += kick * 0.04;
    } else if (M.kind === 'bow') {
      // 構えでは弓の面をこちらへ回して反りを見せ、引くほど正面へ戻しながら、弓ごと真ん中寄りへ持ち上げて上を右へ傾ける。放った後は跳ね返りの間に戻す
      // （引かずに撃った時は、引ききった姿へ跳ねると1フレームで大きく回るので、少しだけ跳ねる：bowReleaseDraw）
      const lift = Math.max(chant, kick * bowReleaseDraw[h]);
      rq = multiplyRotations(rotationAroundAxis([0, 0, 1], -M.cant * lift), rotationAroundAxis([0, 1, 0], M.yaw * (1 - lift)));
      dx += M.raise[0] * lift;
      dy += M.raise[1] * lift;
      dz += M.raise[2] * lift + kick * 0.02;
    } else if (M.kind === 'xbow') {
      // 溜める間は弦を留め金まで引き、箱の上の矢筈を1本ずつ灯して、照準の方へ向ける。撃つと1本ごとに弦が前へ跳ね、弩が跳ね上がり、矢筈が1つ消える（vmXbowPose）。
      // 放たずに溜めが切れた時は、描いた溜まり具合（wandPose）を 0.2 秒で 0 へ戻す
      const ago = clock.gameTimeSeconds - (weaponKickTime[h] || -9),
        rec = wandPose[h],
        fall = Math.max(0, clock.gameTimeSeconds - rec.t) / 0.2,
        n = 3 + (specOf(h).aff.count || 0),
        firing = ago >= 0 && ago < (n - 1) * VOLLEY_GAP + 0.04 + M.tBack;
      rec.k = chant >= rec.k || firing ? chant : Math.max(chant, rec.k - fall);
      rec.t = clock.gameTimeSeconds;
      const g = vmXbowPose(M, rec.k, ago, bowReleaseDraw[h], n);
      rq = g.q;
      hand = g.d;
      dx += g.d[0];
      dy += g.d[1];
      dz += g.d[2];
      xb = { cock: g.cock, lit: g.lit, bolt: g.bolt, n };
    } else if (M.kind === 'wand') {
      // 溜める間は先を立てて掲げ、放つと照準へ振り下ろして戻る（vmWandPose）。溜まり具合は、玉の光と膨らみで見せる（白く飛ばさない）。溜めきった後は、玉が脈打つ。
      // 放たずに溜めが切れた時は、描いた溜まり具合（wandPose）を 0.2 秒で 0 へ戻す（放った時は、振り下ろしから戻るので、そのまま 0 にする）
      // 両手の杖を左手（光の弾）で溜める間は、少しだけ掲げる（M.lowL）
      const ago = clock.gameTimeSeconds - (weaponKickTime[h] || -9),
        rec = wandPose[h],
        fall = Math.max(0, clock.gameTimeSeconds - rec.t) / 0.2,
        ck = M.lowL && gear.castSt && gear.castSt.h === 'L' ? chant * M.lowL : chant;
      rec.k = ck >= rec.k || (ago >= 0 && ago < M.tHit + M.tBack) ? ck : Math.max(ck, rec.k - fall);
      rec.t = clock.gameTimeSeconds;
      const g = vmWandPose(M, rec.k, ago, bowReleaseDraw[h]),
        beat = hold * (0.5 + 0.5 * Math.sin(clock.gameTimeSeconds * 10));
      rq = g.q;
      hand = g.d;
      dx += g.d[0];
      dy += g.d[1];
      dz += g.d[2];
      if (M.moon) {
        // 満ち月の長杖：受けの月が、溜まるほど満ちる（細い月 → 半月 → 満月）。溜めきって右手で溜め続ける間は、膨らんで脈打つ。
        // 光の月を放つと（右手で撃った時。左手の光の弾は weaponKickTime の L と R の両方に同じ時刻を入れるので、R の方が新しい時が右手）、
        // 月は受けから離れて飛び、杖が戻る間の後半に細い月がまた出る。光の弾では月は残る
        const back = ago >= 0 && ago < M.tHit + M.tBack && weaponKickTime.R !== weaponKickTime.L ? ago : -1,
          ph = back < 0 ? 0.2 + 0.8 * rec.k : Math.max(0, (0.4 * (back - M.tHit)) / M.tBack - 0.2),
          grow = gear.castSt && gear.castSt.h === 'R' ? hold : 0;
        if (ph > 0.02)
          extra = [
            [
              M.orb[0],
              M.orb[1],
              M.orb[2],
              ph < 0.45 ? ')' : ph < 0.8 ? 'D' : 'O',
              'moon',
              M.moon * (0.75 + 0.25 * ph) * (1 + 0.31 * grow) * (1 + 0.065 * beat),
            ],
          ];
        // 月の満ち欠けと大きさで溜まりを伝える。月と受けの縁が白い塊にならないよう、光は少しだけ足す。
        glow = 0.86 + 0.09 * chant + flashK() * (0.14 * kick + 0.06 * beat);
      } else if (M.cracks) {
        // 隕鉄の小杖：溜まるほど、光る割れ目を増やす（明るさはほとんど上げない）。放った瞬間は全部光り、突き下ろして戻る間に消える
        const back = ago >= 0 && ago < M.tHit + M.tBack ? 1 - ago / (M.tHit + M.tBack) : 0,
          lit = Math.max(rec.k, back * bowReleaseDraw[h]);
        extra = M.cracks.slice(0, 1 + Math.round(lit * (M.cracks.length - 1)));
        glow = 1 + 0.15 * chant + 0.3 * kick + 0.2 * beat;
        swell = 1 + 0.1 * beat;
      } else {
        glow = 0.89 + 0.21 * chant + flashK() * (0.2 * kick + 0.1 * beat);
        swell = 1 + 0.12 * chant + 0.04 * beat;
      }
    } else if (M.kind === 'gaunt') {
      // 溜める間は手を上げて開き、手のひらを照準へ向ける。光線を撃つ間は開いたまま押し返されて震え、撃ち終わると握り直して下ろす（vmGauntPose）。
      // 撃ち終わった時と、放たずに溜めが切れた時は、描いた溜まり具合（wandPose）を 0.3 秒で 0 へ戻す。溜まり具合は、水晶の膨らみで見せる（白く飛ばさない）
      const br = fight.beamRun,
        firing = !!br && !br.auto && br.h === h,
        ago = firing && br ? clock.gameTimeSeconds - br.at : -1,
        aim = firing ? 1 : chant,
        rec = wandPose[h],
        fall = Math.max(0, clock.gameTimeSeconds - rec.t) / 0.3;
      rec.k = aim >= rec.k ? aim : Math.max(aim, rec.k - fall);
      rec.t = clock.gameTimeSeconds;
      const g = vmGauntPose(M, rec.k, ago),
        beat = (firing ? 1 : hold) * (0.5 + 0.5 * Math.sin(clock.gameTimeSeconds * (firing ? 40 : 10)));
      rq = g.q;
      hand = g.d;
      dx += g.d[0];
      dy += g.d[1];
      dz += g.d[2];
      extra = g.open >= 0.5 ? M.open : M.fist;
      glow = 1 + 0.15 * chant + 0.2 * beat + (firing ? 0.15 : 0);
      swell = 1 + 0.35 * rec.k + 0.12 * beat;
    }
    const pv = M.pivot,
      cs = Math.cos(th),
      sn = Math.sin(th);
    // 形の点を、回り（剣を振る間は軸 pv のまわりに3Dで rq、ほかは画面の面の中で th）・揺れと動き（dx dy dz）・左右の入れ替えを通して、世界の中の点にする
    // 剣を振る（小杖を動かす）3Dの回りでは、部位 part ごとに扱いを変える：
    //   腕（arm）は回さず、拳と肩（画面の外の下の角）の間に張る（拳の動き hand を、拳から遠い所ほど小さく足す）
    //   拳（手の文字）は、剣の軸 M.swing.axis（小杖は M.axis）の上の点だけを回し、形は立てたまま付いていく（文字ごと回すと、拳が縦に積み重なる）
    const local = (x: number, y: number, z: number, part?: string): Vector3Tuple => {
      const lx = x - nth(pv, 0),
        ly = y - nth(pv, 1),
        lz = z - nth(pv, 2);
      if (rq) {
        if (part && VM_ARM.has(part)) {
          // 手首の帯は拳に付けたまま、帯から肩の間だけを伸ばす。左右の縁を同じだけ運ぶ。
          const cuff = part === 'arm' || part === 'wrap' ? (M.kind === 'bare' ? 0.07 : 0.05) : 0;
          const length = cuff ? Math.max(0, -ly - cuff) : Math.hypot(lx, ly, lz);
          const k = Math.max(0, 1 - length / (VM_ARM_L - cuff));
          return [x + dx - hand[0] * (1 - k), y + dy - hand[1] * (1 - k), z + dz - hand[2] * (1 - k)];
        }
        const fistAxis = M.kind === 'wand' ? M.axis : M.swing?.axis;
        if ((part === 'hand' || part === 'knuckle') && fistAxis) {
          const ax = fistAxis,
            t = lx * ax[0] + ly * ax[1] + lz * ax[2],
            v = rotateVector(rq, [ax[0] * t, ax[1] * t, ax[2] * t]);
          return [
            v[0] + lx - ax[0] * t + nth(pv, 0) + dx,
            v[1] + ly - ax[1] * t + nth(pv, 1) + dy,
            v[2] + lz - ax[2] * t + nth(pv, 2) + dz,
          ];
        }
        const v = rotateVector(rq, [lx, ly, lz]);
        return [v[0] + nth(pv, 0) + dx, v[1] + nth(pv, 1) + dy, v[2] + nth(pv, 2) + dz];
      }
      return [lx * cs - ly * sn + nth(pv, 0) + dx, lx * sn + ly * cs + nth(pv, 1) + dy, z + dz];
    };
    const place = (x: number, y: number, z: number, part?: string): Vector3Tuple => {
      const [lx, ly, lz] = local(x, y, z, part);
      return W(mirror ? -lx : lx, ly, lz);
    };
    // 剣と小杖は回し、弓は傾けるので、線の文字（向き dir のある文字）を、回した後の画面での傾きで選び直す
    const put = (
      x: number,
      y: number,
      z: number,
      g: string,
      part: string,
      sz: number,
      bri?: number,
      dir?: VectorComponents,
    ): Vector3Tuple => {
      if (dir && M.kind !== 'bare') g = vmGlyphS(local(x, y, z, part), local(x + nth(dir, 0), y + nth(dir, 1), z + nth(dir, 2), part));
      if (mirror) g = VM_MIRROR[g] || g;
      // 衝撃波の輪は、殴った時の性質で染める（殴った後に、手の性質は次へ回っている）
      const pe = part === 'burst' ? punchElement[h] : el,
        pc = part === 'burst' ? must(elementColor(pe), '性質の色') : ec,
        base: Color = VM_PART[part] || [0.8, 0.8, 0.8],
        tk = pe ? VM_TINT[part] || 0 : 0,
        bb =
          (VM_BRIGHT[part] || 1) *
          (bri || 1) *
          (VM_HOT.has(part) ? glow : 1) *
          (part === 'edge' && sw ? 1 + 0.43 * sw.flash * flashK() : 1) *
          // 衝撃波の輪は、自分の薄れ方だけで薄れる（突きから戻る間に、構えの暗さへ重ねて暗くしない）
          (part === 'burst' ? 1 : VM_HOT.has(part) || part === 'edge' ? calmHot : calm);
      const p = place(x, y, z, part);
      addDynamicGlyph(
        p[0],
        p[1],
        p[2],
        glyphIndex(g),
        sz * q * (VM_HOT.has(part) ? swell : 1),
        (base[0] * (1 - tk) + nth(pc, 0) * tk) * bb,
        (base[1] * (1 - tk) + nth(pc, 1) * tk) * bb,
        (base[2] * (1 - tk) + nth(pc, 2) * tk) * bb,
      );
      return p;
    };
    // 振り抜く間は、少し前の姿の刃の縁を、薄く残す（残像）
    if (sw && M.swing) {
      const now = { rq, dx, dy, dz };
      for (const [ago, dim] of [
        [0.05, 0.22],
        [0.025, 0.45],
      ] as const) {
        const g: WeaponPose | null = vmSwingPose(M.swing, clock.gameTimeSeconds - swingStartTime[h] - ago);
        if (!g || !g.cut) continue;
        rq = g.q;
        dx = now.dx - sw.d[0] + g.d[0];
        dy = now.dy - sw.d[1] + g.d[1];
        dz = now.dz - sw.d[2] + g.d[2];
        for (const p of M.pts) if (p[4] === 'edge') put(p[0], p[1], p[2], p[3], p[4], p[5], dim, p[6]);
      }
      ({ rq, dx, dy, dz } = now);
    }
    for (const p of M.pts) put(p[0], p[1], p[2], p[3], p[4], p[5], undefined, p[6]);
    if (M.kind === 'bare' && M.swing && M.shock) {
      // 素手の衝撃波：突き始めて拳が伸びる頃に、伸びきった拳の先から、照準の方へ短く飛ぶ輪（輪に沿った向きの短い線の文字）。
      // 飛びながら広がって薄れる（遠くへ行くので、画面では小さくなる）。色は性質の色（無ければ淡い肌の色）で、白く飛ばさない。拳が戻っても、輪は飛び続ける
      const w = M.swing,
        sh = M.shock,
        p = (clock.gameTimeSeconds - swingStartTime[h] - w.tUp - w.tHit * 0.5) / sh.dur;
      if (p >= 0 && p < 1) {
        const e = 1 - (1 - p) ** 2,
          // 輪の真ん中：伸びきった拳の先から to へ（形の点の向きで持つので、今の拳の動き hand を引いておく）
          from: Vector3Tuple = [nth(M.tip, 0) + w.he[0], nth(M.tip, 1) + w.he[1], nth(M.tip, 2) + w.he[2]],
          at = (k: number): number => nth(from, k) + (nth(sh.to, k) - nth(from, k)) * e - nth(hand, k),
          cx = at(0),
          cy = at(1),
          cz = at(2),
          r = 0.05 + 0.13 * e,
          fade = 1 - p * p;
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          // 文字は輪に沿った向き（16:9 より細い画面では、輪は横に縮んで描かれるので、向きも横を縮めて選ぶ）
          put(cx + Math.cos(a) * r, cy + Math.sin(a) * r, cz, vmGlyph(-Math.sin(a) * kx, Math.cos(a)), 'burst', 0.03 * VM_K, fade);
        }
      }
    }
    for (const p of extra) put(p[0], p[1], p[2], p[3], p[4], p[5], undefined, p[6]);
    // 線の文字は、回して動かした後の位置での傾きで選ぶ
    const lineGlyph = (A: Vector3Tuple, B: Vector3Tuple): string => vmGlyphS(local(A[0], A[1], A[2]), local(B[0], B[1], B[2])),
      // A から B への線の i 番目（from から n - skip まで）に、画面の上で等しい間（gap。奥行きで割った長さ）で文字を置く。
      // 間と奥行きは、回して動かした後の点（local）で測る。目に近い所でも大きくならないように、文字の大きさ sz は奥行きに比べる
      line = (
        A: Vector3Tuple,
        B: Vector3Tuple,
        g: (i: number, n: number) => [string, string, number],
        gap: number,
        from: number,
        skip: number,
      ): void => {
        const a = local(A[0], A[1], A[2]),
          b = local(B[0], B[1], B[2]),
          sl = Math.hypot(b[0] / b[2] - a[0] / a[2], b[1] / b[2] - a[1] / a[2]),
          n = Math.max(3, Math.round(sl / gap));
        for (let i = from; i <= n - skip; i++) {
          const u = i / n,
            k = (u * a[2]) / (u * a[2] + (1 - u) * b[2]),
            z = a[2] + (b[2] - a[2]) * k,
            [ch, part, sz] = g(i, n);
          put(
            A[0] + (B[0] - A[0]) * k,
            A[1] + (B[1] - A[1]) * k,
            A[2] + (B[2] - A[2]) * k,
            ch,
            part,
            sz * Math.max(0.4, Math.min(1, z / 0.6)),
          );
        }
      };
    if (M.kind === 'bow') {
      // 放った後 0.3 秒、弦の真ん中が前と後ろへ震えて収まる
      const pull = chant,
        ago = clock.gameTimeSeconds - (weaponKickTime[h] || -9),
        twang = pull === 0 && ago >= 0 && ago < 0.3 ? 0.05 * Math.sin(ago * 75) * (1 - ago / 0.3) ** 2 : 0,
        mid: Vector3Tuple = [
          M.rest[0] + (M.draw[0] - M.rest[0]) * pull,
          M.rest[1] + (M.draw[1] - M.rest[1]) * pull,
          M.rest[2] + (M.draw[2] - M.rest[2]) * pull + twang,
        ];
      for (const end of [M.top, M.bot]) {
        const ch = lineGlyph(end, mid);
        // 弦の両端と真ん中（筈）には置かない（筈には矢羽を置き、上と下の弦が同じ所に重ねない）
        line(end, mid, () => [ch, 'string', 0.035], 0.07, 1, 1);
      }
      if (pull > 0.05) {
        // 矢：弦の真ん中（筈）から、握りの上（seat）を通って前へ。筈の側に矢羽、木の柄、性質に染まる矢じり
        const ax = M.seat[0] - mid[0],
          ay = M.seat[1] - mid[1],
          az = M.seat[2] - mid[2],
          al = Math.hypot(ax, ay, az) || 1,
          tip: Vector3Tuple = [mid[0] + (ax / al) * M.arrow, mid[1] + (ay / al) * M.arrow, mid[2] + (az / al) * M.arrow],
          shaft = lineGlyph(mid, tip);
        line(
          mid,
          tip,
          (i, n) =>
            i === n ? ['^', 'edge', 0.065] : i <= Math.max(1, Math.round(n * 0.15)) ? ['v', 'fletch', 0.04] : [shaft, 'woodedge', 0.038],
          0.045,
          0,
          0,
        );
      }
    }
    if (M.kind === 'xbow' && xb) {
      // 連弩の弦（弓の両端から、引き具合の所の真ん中へ）・箱の上の灯った矢筈・台座に乗せた矢
      const c = xb.cock,
        mid: Vector3Tuple = [
          M.loose[0] + (M.latch[0] - M.loose[0]) * c,
          M.loose[1] + (M.latch[1] - M.loose[1]) * c,
          M.loose[2] + (M.latch[2] - M.loose[2]) * c,
        ];
      for (const end of M.ends) {
        const ch = lineGlyph(end, mid);
        line(end, mid, () => [ch, 'string', 0.04], 0.05, 1, 0);
      }
      for (let i = 0; i < xb.lit; i++) {
        const u = xb.n > 1 ? i / (xb.n - 1) : 0.5;
        put(
          M.nockA[0] + (M.nockB[0] - M.nockA[0]) * u,
          M.nockA[1] + (M.nockB[1] - M.nockA[1]) * u,
          M.nockA[2] + (M.nockB[2] - M.nockA[2]) * u,
          'v',
          'nock',
          0.05,
        );
      }
      if (xb.bolt) {
        const ch = lineGlyph(M.bolt, M.shot);
        line(M.bolt, M.shot, (i, n) => (i === n ? ['^', 'edge', 0.08] : [ch, 'woodedge', 0.04]), 0.04, 0, 0);
      }
    }
    if (el && visualRandom() < 0.08 * (1 + chant * 3)) {
      // 火花は、武器の先（剣の刃先・弓の握り・弩の弓の真ん中・杖の頭・素手の拳頭）から、文字と同じ回りと動きで出す
      const p = place(nth(M.tip, 0), nth(M.tip, 1), nth(M.tip, 2)),
        g2 = el === 'fire' ? '^' : el === 'ice' ? '*' : el === 'thunder' ? '/' : '%';
      spawn(
        p[0],
        p[1],
        p[2],
        (visualRandom() - 0.5) * 0.15,
        0.15 + visualRandom() * 0.2,
        (visualRandom() - 0.5) * 0.15,
        0.35,
        glyphIndex(g2),
        0.03 * q,
        nth(ec, 0) * 2.2,
        nth(ec, 1) * 2.2,
        nth(ec, 2) * 2.2,
        0,
      );
    }
  };
  if (two) {
    const w = gear.hands.R.atk;
    if (w) one('R', w.type, false);
    return;
  }
  for (const h of ['L', 'R'] as const) {
    const w = gear.hands[h].atk;
    one(h, w ? w.type : 'bare', h === 'L');
  }
}
