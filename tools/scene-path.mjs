// 実際のキーを何歩押すか。区間の最後の1歩だけ描くので、撮影で余計に進まない。
const keys = {
  W: 'KeyW',
  A: 'KeyA',
  S: 'KeyS',
  D: 'KeyD',
  Shift: 'ShiftLeft',
  Space: 'Space',
  Left: 'ArrowLeft',
  Right: 'ArrowRight',
  Up: 'ArrowUp',
  Down: 'ArrowDown',
  L: 'left',
  R: 'right',
};
export function stepsOf(spec, every) {
  if (every != null && spec == null) throw Error('--every には --steps が必要です');
  if (spec == null) return [];
  const span = Number(every ?? 1800);
  if (!Number.isInteger(span) || span < 1 || span > 1800) throw Error('--every は撮影の間隔（1〜1800歩）');
  const parts = spec.split(',');
  if (parts.length > 120) throw Error('区間は120個まで');
  const result = [];
  for (const part of parts) {
    const m = /^([A-Za-z+]+|-):(\d+)$/.exec(part);
    if (!m || !(Number(m[2]) >= 1 && Number(m[2]) <= 1800)) throw Error('入力は W:30,Right:20,W+Shift:10,-:5 の形で1〜1800歩ずつ');
    const input =
      m[1] === '-'
        ? []
        : m[1].split('+').map((k) => {
            if (!Object.hasOwn(keys, k)) throw Error('入力は ' + Object.keys(keys).join('・') + ' または休止の -');
            return keys[k];
          });
    if (new Set(input).size !== input.length) throw Error('同じキーが重複しています');
    for (let n = Number(m[2]); n > 0; n -= span) {
      if (result.length >= 120) throw Error('連写する区間は合計120個まで。--every の歩数を増やしてください');
      result.push({ input, frames: Math.min(n, span) });
    }
  }
  return result;
}

export function poseOf(spec) {
  if (spec == null) return null;
  const nums = spec.split(',');
  if (nums.length !== 5 || nums.some((s) => !s.trim() || !Number.isFinite(Number(s))))
    throw Error('--at は足元 x,z と見る点 x,y,z の5つの数');
  return nums.map(Number);
}

// 序数は1から。名前なら同じ種別で最初のもの。見つからない場合に別の被写体を代用しない。
export function siteOf(sites, spec) {
  const [what, value = '1'] = spec.split(':');
  if (!Object.hasOwn(sites, what)) return;
  const list = sites[what];
  return /^\d+$/.test(value) ? list[Number(value) - 1] : list.find((s) => (s.kind ?? s.key ?? s.light) === value);
}

// ランドマークは正面から離れて全景を、灯籠と転移陣は歩いて触れられる所から、通り道は端から向こうを写す。
export function approach(what, site, w, h, cell, avoid = new Set()) {
  if (what === 'crater') return faceSite(what, site, w, h, cell, new Set([...avoid, ...site.flood]));
  if (what === 'flag') {
    const target = cell(site.cell);
    for (const from of [site.cell - 2, site.cell + 2]) {
      if (from < 0 || from >= w * h || Math.floor(from / w) !== Math.floor(site.cell / w) || avoid.has(from)) continue;
      const at = cell(from);
      if (at?.floor && !at.fire && !at.lava && !at.tall && !at.door && !at.thin) return [at.x, at.z, target.x, 1.72, target.z];
    }
    return;
  }
  if (what === 'shop') {
    const target = cell(site.cell),
      stand = cell(site.street),
      further = 2 * site.street - site.door;
    const outside = further >= 0 && further < w * h && Math.abs((site.street % w) - (further % w)) <= 1 ? cell(further) : null;
    const from =
      outside?.floor && !outside.lava && !outside.thin && !outside.fire && !outside.tall && !outside.door && !avoid.has(further)
        ? outside
        : stand;
    return [from.x, from.z, target.x, 1.45, target.z];
  }
  if (what === 'gallery' && site.count) {
    // 大きな窓では中央の草に視線を塞がれることがある。同じ窓の中だけで横にずらす。
    const { nx, nz, count } = site,
      center = Math.floor(count / 2);
    for (let i = 0; i < count; i++) {
      const offset = (i % 2 ? -1 : 1) * Math.ceil(i / 2);
      if (center + offset < 0 || center + offset >= count) continue;
      const pose = faceSite(what, { cell: site.cell + offset * (nx * w - nz), nx, nz }, w, h, cell, avoid);
      if (pose) return pose;
    }
    return;
  }
  return faceSite(what, site, w, h, cell, avoid);
}

function faceSite(what, site, w, h, cell, avoid) {
  const at = site.cell,
    tx = at % w,
    tz = Math.floor(at / w);
  const target = cell(at);
  if (what === 'path') {
    const end = cell(site.end);
    if (!avoid.has(at)) return [target.x, target.z, end.x, 1.3, end.z];
    if (!avoid.has(site.end)) return [end.x, end.z, target.x, 1.3, target.z];
    return;
  }
  const gallery = what === 'gallery',
    crater = what === 'crater';
  const far = what === 'landmark' || what === 'court' || what === 'refuge' || what === 'formation',
    yaw = site.yaw ?? 0,
    y = crater
      ? 1.62
      : gallery
        ? 2.06
        : far
          ? Math.min(3.5, Math.max(target.tall ? 3 : 1.3, site.height * 0.36))
          : what === 'foe'
            ? Math.min(3, site.height * 0.75)
            : 0.95;
  let best,
    min = Infinity;
  for (let dz = -7; dz <= 7; dz++)
    for (let dx = -7; dx <= 7; dx++) {
      const d = Math.hypot(dx, dz);
      if ((!gallery && d < 1) || (gallery && dx * site.nx + dz * site.nz > 0) || tx + dx < 0 || tx + dx >= w || tz + dz < 0 || tz + dz >= h)
        continue;
      const i = at + dx + dz * w;
      if (avoid.has(i)) continue;
      const stand = cell(i);
      if (!stand.floor || stand.lava || stand.thin || stand.fire || stand.tall || stand.door) continue;
      const score = gallery
        ? Math.abs(d - 2) + 0.5 * Math.abs(dx * site.nz - dz * site.nx)
        : Math.abs(d - (crater ? 4 : far ? 5 : what === 'foe' ? 3 : 2)) +
          (far ? 2 * (1 - Math.abs((dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d)) : 0);
      if (score >= min) continue;
      let clear = true;
      for (let s = 0.25; s < d; s += 0.25) {
        const c = cell(at + Math.round((dx * s) / d) + w * Math.round((dz * s) / d));
        // 高い天蓋は草の上にある。手前の草と閉じた扉は避け、対岸は水越しに見る。
        const sightY = y + ((1.5 - y) * s) / d;
        if ((!c.floor && !c.chasm && !c.lava && !c.water) || c.door || (c.tall && (!far || sightY < 2.5))) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      min = score;
      // 窓そのものは通れない。細い廊下では窓際に立って、手すりの向こうを見る。
      best = gallery ? [stand.x, stand.z, target.x + site.nx * 3, y, target.z + site.nz * 3] : [stand.x, stand.z, target.x, y, target.z];
    }
  return best;
}

export async function walkFrame(pg, previous, step, draw = true) {
  const press = (code, method) => (code === 'left' || code === 'right' ? pg.mouse[method]({ button: code }) : pg.keyboard[method](code));
  for (const code of previous) if (!step.input.includes(code)) await press(code, 'up');
  for (const code of step.input) if (!previous.includes(code)) await press(code, 'down');
  await pg.evaluate(
    ([n, draw]) => {
      const game = globalThis.__test;
      if (!draw) return game.advance(n * game.step);
      if (n > 1) game.advance((n - 1) * game.step);
      return game.frames(1);
    },
    [step.frames, draw],
  );
}
