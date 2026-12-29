// 自動で遊ぶ役の頭（tools/play.mjs が、ページの中に入れて動かす。page.evaluate に渡すので、この関数の外の物は使えない）。
// 知るのは __test.eyes・eyesMap が返す事（人が画面と音から分かる事）だけ。するのは、キー（歩く・走る・転がる・装備の画面）、見回す、左右の手のボタン、画面の選択肢のクリックだけ。
// 難易度を比較できるよう、自動操作の腕前は固定する。
// 遊ぶ役の乱数は自分の並び（シードと腕前から）なので、同じシード・腕前・武器なら、同じ周になる。
/** @param {{ seed: number, skill: 'expert' | 'novice', weapon: string | null, maxMin: number }} opt */
export function installBrain(opt) {
  const game = window.__test,
    { w: mapWidth, cell: CELL } = game.eyesGrid,
    stepSeconds = game.step;
  // 腕前：react 気づいてから動くまでの秒（実時間）・see 攻撃の溜めに気づく割合・turn 1秒に回れる角度・aim 狙いのずれ（ラジアン）・
  // keep 飛び道具で保つ間・think 選ぶ画面を読む秒・look 1つの階を見て回る長さの上限（秒）・hurry 体力がこれより減ると、回復を先にする
  const SKILL = {
    expert: { react: 0.22, spread: 0.06, see: 0.92, turn: 9, aim: 0.022, keep: 6.5, think: 2.5, look: 330, hurry: 0.5, swing: 0.03 },
    novice: { react: 0.42, spread: 0.18, see: 0.55, turn: 4.5, aim: 0.075, keep: 4, think: 5, look: 260, hurry: 0.3, swing: 0.25 },
  };
  const S = SKILL[opt.skill];
  let ra = (Math.imul(opt.seed + 1, 0x9e3779b9) ^ (opt.skill === 'expert' ? 0x51ed27 : 0x7f4a7c)) >>> 0;
  const rnd = () => {
    ra = (ra + 0x6d2b79f5) | 0;
    let t = Math.imul(ra ^ (ra >>> 15), 1 | ra);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.283 * rnd());
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)),
    clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
    cx = (i) => ((i % mapWidth) + 0.5) * CELL,
    cz = (i) => (((i / mapWidth) | 0) + 0.5) * CELL,
    cellOf = (x, z) => Math.floor(z / CELL) * mapWidth + Math.floor(x / CELL);

  // ---- キーとボタン
  const down = new Set();
  const key = (code, on) => {
    if (down.has(code) === on) return;
    if (on) down.add(code);
    else down.delete(code);
    window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true }));
  };
  const tap = (code) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
  };
  const allUp = () => {
    for (const c of down) key(c, false);
  };
  /** 世界の向き (dx, dz) へ歩く（今の目の向きから、8つの向きの一番近い組のキーを押す） */
  const walk = (dx, dz, run) => {
    const l = Math.hypot(dx, dz);
    let f = 0,
      s = 0;
    if (l > 1e-3) {
      // 前は (-sin yaw, -cos yaw)、右は (cos yaw, -sin yaw)
      const sy = Math.sin(e.yaw),
        cy = Math.cos(e.yaw),
        a = Math.round(Math.atan2(dx * cy - dz * sy, -dx * sy - dz * cy) / (Math.PI / 4));
      f = Math.round(Math.cos((a * Math.PI) / 4));
      s = Math.round(Math.sin((a * Math.PI) / 4));
    }
    key('KeyW', f > 0);
    key('KeyS', f < 0);
    key('KeyD', s > 0);
    key('KeyA', s < 0);
    key('ShiftLeft', !!run && l > 1e-3);
  };

  // ---- 覚えている事
  let e = game.eyes(),
    map = game.eyesMap(),
    mapT = 0,
    tick = 0;
  const now = () => tick * stepSeconds; // 遊ぶ人の実時間（秒）
  const rec = {
    seed: opt.seed,
    skill: opt.skill,
    weapon: opt.weapon,
    result: null,
    place: '',
    depth: 1,
    cause: '',
    lvl: 1,
    realSec: 0,
    gameSec: 0,
    kills: 0,
    casts: {},
    picks: [],
    places: [],
    hurt: {},
    quiet: { sec: 0, place: '' },
    stuck: [],
    lords: [],
    rolls: 0,
    legends: 0,
  };
  let place = null, // 今の階の覚え
    lastEvent = 0,
    sig = '',
    lastHp = e.hp,
    goal = null,
    path = null,
    pathT = -9,
    ban = new Map(), // 行けなかった所（マス → いつまで行かないか）
    skipMob = new Map(), // 当てられない敵（番号 → いつまで狙わないか）
    skipN = new Map(), // 離した回数
    target = null,
    hitT = 0,
    noise = [0, 0],
    noiseT = 0,
    dodge = new Map(), // 溜めに気づいた敵（番号 → いつ動くか。気づかなければ Infinity）
    panelT = null,
    steer = [0, 0],
    steerT = 0,
    move = { x: e.x, z: e.z, t: 0, want: 0 },
    free = 0,
    freeDir = [0, 0],
    lord = null,
    bagT = -99,
    lastHand = 'R',
    fightT = -9;

  const walkable = (i) => {
    const m = map[i];
    return m === 1 || (m >= 3 && m !== 8);
  };
  /** 歩いて行ける所を、近い順に数える（to があれば、そこへの道を返す。avoid：階を移る所と罠と火は通らない） */
  const flood = (from, to, stop) => {
    const cost = new Float64Array(map.length).fill(1e9),
      prev = new Int32Array(map.length).fill(-1);
    cost[from] = 0;
    const heap = [[0, from]];
    const push = (c, i) => {
      heap.push([c, i]);
      let k = heap.length - 1;
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (heap[p][0] <= heap[k][0]) break;
        [heap[p], heap[k]] = [heap[k], heap[p]];
        k = p;
      }
    };
    const pop = () => {
      const top = heap[0],
        last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let k = 0;
        for (;;) {
          const a = 2 * k + 1,
            b = a + 1;
          let m = k;
          if (a < heap.length && heap[a][0] < heap[m][0]) m = a;
          if (b < heap.length && heap[b][0] < heap[m][0]) m = b;
          if (m === k) break;
          [heap[m], heap[k]] = [heap[k], heap[m]];
          k = m;
        }
      }
      return top;
    };
    while (heap.length) {
      const [c, i] = pop();
      if (c > cost[i]) continue;
      if (i === to || (stop && i !== from && stop(i, c))) return { end: i, cost, prev };
      const x = i % mapWidth;
      for (const [dx, dz] of DIRS) {
        if (x + dx < 0 || x + dx >= mapWidth) continue;
        const j = i + dx + dz * mapWidth;
        if (j < 0 || j >= map.length || !walkable(j)) continue;
        const tight = dx && dz && (!open1(i + dx) || !open1(i + dz * mapWidth));
        // 角のすき間：置物どうしの間と、置物と壁の角の間は通れる（置物はマスの真ん中にあって細いので）。壁の角だけなら回り込む
        const a = i + dx,
          b = i + dz * mapWidth;
        if (tight && !(gap(a) && gap(b)) && map[a] !== 8 && map[b] !== 8) continue;
        if (map[j] === 6 && j !== to) continue;
        const add =
          (tight ? 5 : 0) +
          (dx && dz ? 1.41 : 1) *
            (map[j] === 3 ? 2.6 : map[j] === 7 ? (opt.skill === 'expert' ? 6 : 1.3) : map[j] === 4 ? 25 : map[j] === 5 ? 60 : 1) +
          (avoid.has(j) ? 14 : 0) +
          (hot.has(j) ? 8 : 0);
        if (c + add < cost[j]) {
          cost[j] = c + add;
          prev[j] = i;
          push(c + add, j);
        }
      }
    }
    return { end: -1, cost, prev };
  };
  const DIRS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  const open1 = (i) => map[i] === 1 || map[i] === 3 || map[i] === 7;
  const gap = (i) => open1(i) || map[i] === 8; // 角をすり抜けられるか
  let avoid = new Set(), // 今、近づきたくない所（眠っている敵など）
    hot = new Set(); // 爆発や炎で傷を受けた所のまわり（慣れた人は、よけて通る）
  const pathTo = (r, end) => {
    const out = [];
    for (let i = end; i >= 0; i = r.prev[i]) out.push(i);
    return out.reverse();
  };
  /** a から b まで、まっすぐ歩けるか（体の幅を見て、細かく確かめる） */
  const straight = (ax, az, bx, bz, end) => {
    const d = Math.hypot(bx - ax, bz - az),
      n = Math.ceil(d / 0.4),
      px = (-(bz - az) / (d || 1)) * 0.42,
      pz = ((bx - ax) / (d || 1)) * 0.42;
    for (let k = 1; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n,
        z = az + ((bz - az) * k) / n;
      for (const s of [-1, 0, 1]) {
        const i = cellOf(x + px * s, z + pz * s);
        if (!open1(i) && i !== end) return false;
      }
    }
    return true;
  };
  /** 見通せるか（見た地図の上で、壁や柱が間に無いか。通れない物の低い物は、分からないので塞ぐとみなさない） */
  const clearShot = (m) => {
    const d = Math.hypot(m.x - e.x, m.z - e.z),
      n = Math.ceil(d / 0.5);
    for (let k = 1; k < n; k++) if (map[cellOf(e.x + ((m.x - e.x) * k) / n, e.z + ((m.z - e.z) * k) / n)] === 0) return false;
    return true;
  };

  // ---- 目を向ける
  const aimAt = (yaw, pitch, fast) => {
    const mx = S.turn * stepSeconds * (fast ? 1 : 0.6),
      dy = wrap(yaw - e.yaw),
      dp = pitch - e.pitch;
    game.turn(clamp(dy * 0.5, -mx, mx), clamp(dp * 0.5, -mx, mx));
    return Math.hypot(dy, dp);
  };
  const yawTo = (x, z) => Math.atan2(-(x - e.x), -(z - e.z));

  // ---- 武器の使い方：near・far 使う間、v 飛ぶ速さ（狙いの先読み）、kind 撃ち方
  const USE = {
    bare: { near: 0, far: 1.7, kind: 'melee' },
    blade: { near: 0, far: 2.4, wave: 4.6, kind: 'melee' },
    dash: { near: 0, far: 4.4, kind: 'melee' },
    gsweep: { near: 0, far: 2.8, wave: 3.6, kind: 'melee' },
    gwave: { near: 2.2, far: 13, v: 20, kind: 'shot' },
    bolt: { near: 0, far: 13, v: 20, kind: 'shot' },
    bpower: { near: 4, far: 18, v: 28, kind: 'shot' },
    rshot: { near: 0, far: 18, v: 24, kind: 'shot' },
    rapid: { near: 0, far: 12, v: 20, kind: 'shot' },
    mshot: { near: 0, far: 13, v: 18, kind: 'shot' },
    mmoon: { near: 3, far: 12, v: 9, kind: 'shot', hold: 1 },
    orb: { near: 1.5, far: 11, v: 12, kind: 'arc' },
    beam: { near: 0, far: 10, kind: 'beam' },
    star: { near: 1, far: 15, delay: 0.6, kind: 'ground' },
    rain: { near: 2, far: 15, delay: 0.5, kind: 'ground' },
  };
  /** 今の相手 m に、手 h の武器で狙う向き（動きの先を読む） */
  const aimFor = (m, use) => {
    const oy = e.eye - 0.1,
      d0 = Math.hypot(m.x - e.x, m.z - e.z),
      lead = use.v ? d0 / use.v : (use.delay ?? 0),
      k = opt.skill === 'expert' ? 1 : 0.4,
      x = m.x + m.vx * lead * k,
      z = m.z + m.vz * lead * k,
      d = Math.max(0.3, Math.hypot(x - e.x, z - e.z));
    let pitch = Math.atan2(m.y - oy, d);
    if (use.kind === 'ground') pitch = Math.atan2(0.05 - oy, d);
    else if (use.kind === 'arc') {
      // 弧を描く弾：放つと上へ 2.6 の速さが足される。落ちる分（重さ 9.8）を足して狙う
      const t = d / use.v;
      pitch = Math.atan2(m.y - 0.2 - oy - 2.6 * t + 4.9 * t * t, d);
    }
    return [yawTo(x, z), clamp(pitch, -1.3, 1.2)];
  };
  const cells = () => {
    const c = cellOf(e.x, e.z);
    return c;
  };

  // ---- 選ぶ
  const GOOD_BLESS = [
    'tough',
    'counter',
    'devour',
    'momentum',
    'quickdodge',
    'charge',
    'kindle',
    'desperate',
    'branch',
    'shatter',
    'swapedge',
    'reckless',
    'scorch',
  ];
  const scoreLevel = (o) => {
    if (o.kind === 'bless') return 10 - GOOD_BLESS.indexOf(o.k) * 0.7;
    const free = freeSlots();
    if (o.cat === 'elem') return free > 0 ? 9 : 4;
    if (o.cat === 'body') return 6;
    if (o.cat === 'trig') return free > 0 ? 5 : 1;
    return free > 0 ? 6 : 3;
  };
  const freeSlots = () => (e.hands ? [...e.hands.L.slots, ...e.hands.R.slots].filter((s) => !s).length : 0);
  const scoreAltar = (o) => {
    const need = 1 - e.hp / e.max;
    if (o.opt === 'heal') return need > 0.35 ? 6 + need * 10 : need * 6;
    if (o.opt === 'forge') return opt.weapon && !o.k.startsWith(opt.weapon) ? 0 : 7;
    if (o.opt === 'open') return o.k === 'body' ? 5.5 : 6;
    if (o.cat === 'atk') return opt.weapon ? -1 : 3 + o.lv * 1.5 - (o.two ? 0.5 : 0);
    if (o.cat === 'elem') return freeSlots() > 0 ? 7 : 4;
    if (o.cat === 'body') return (e.hands?.B.length ?? 0) > 0 ? 6 : 2;
    if (o.cat === 'trig') return freeSlots() > 0 ? 5 : 2;
    return freeSlots() > 0 ? 5 : 3;
  };
  const best = (list, score) => {
    // 慣れた人は良い物を選び、初めての人は、よく分からないまま選ぶ（癒しだけは、減っていれば選びやすい）
    let b = 0,
      bs = -1e9;
    list.forEach((o, i) => {
      const s =
        opt.skill === 'expert'
          ? score(o)
          : rnd() * 10 + (o.opt === 'heal' ? (1 - e.hp / e.max) * 14 - 4 : 0) + (opt.weapon && o.cat === 'atk' ? -99 : 0);
      if (s > bs) {
        bs = s;
        b = i;
      }
    });
    return [b, bs];
  };
  const panels = () => {
    const open = e.levelUp ? 'lv' : e.altar ? 'altar' : null;
    if (!open) {
      panelT = null;
      return false;
    }
    allUp();
    panelT ??= now() + S.think * (0.6 + 0.8 * rnd());
    if (now() < panelT) return true;
    panelT = null;
    const click = (sel) => document.querySelector(sel)?.click();
    if (open === 'lv') {
      const [i] = best(e.levelUp, scoreLevel),
        o = e.levelUp[i];
      rec.picks.push(`Lv:${o.k}`);
      click(`#altarp button[data-lk="${i}"]`);
    } else {
      const [i, s] = best(e.altar, scoreAltar),
        o = e.altar[i];
      if (s < 0) {
        click('#altarp button[data-cancel]');
        if (goal) ban.set(goal.i, now() + 1e6);
        goal = null;
        return true;
      }
      rec.picks.push(`${o.opt === 'rune' ? '祭壇' : o.opt}:${o.k}`);
      click(`#altarp button[data-k="${o.slot}"]`);
    }
    lastEvent = now();
    return true;
  };
  /** 袋の物を、空いた枠にはめる（装備の画面を開き、続けて2回押す）。武器は、特性の段が高い物に替える */
  const tidyBag = () => {
    if (!e.hands || now() < bagT + 6) return false;
    const free = freeSlots(),
      bodyFree = e.hands.B.some((b) => !b),
      seen = new Set();
    const want = e.bag.filter((r) => {
      if (['elem', 'trig', 'mod'].includes(r.cat)) return free > 0 && !tried.has(r.uid + ':' + free);
      if (r.cat === 'body') return bodyFree;
      if (r.cat === 'atk' && !opt.weapon && opt.skill === 'expert') {
        const cur = Math.min(e.hands.L.atk?.lv ?? -1, e.hands.R.atk?.lv ?? -1);
        return r.lv > cur + 1 && !tried.has(r.uid + 'w');
      }
      if (r.cat === 'atk' && opt.weapon && r.type === opt.weapon) {
        const cur = Math.min(e.hands.L.atk?.lv ?? -1, e.hands.R.atk?.lv ?? -1);
        return r.lv > cur && !tried.has(r.uid + 'w');
      }
      if (r.cat === 'atk' && !opt.weapon) return !tried.has(r.uid + 'w') && rnd() < 0.4;
      return false;
    });
    bagT = now();
    if (!want.length) return false;
    allUp();
    tap('Tab');
    for (const r of want.slice(0, 3)) {
      if (seen.has(r.type)) continue;
      seen.add(r.type);
      tried.add(r.cat === 'atk' ? r.uid + 'w' : r.uid + ':' + free);
      if (r.cat === 'atk' && !r.two && !e.two) {
        // 片手の武器は、特性の低い方の手に
        const h = (e.hands.L.atk?.lv ?? -1) <= (e.hands.R.atk?.lv ?? -1) ? 'L' : 'R';
        document.querySelector(`#pack button[data-b="${r.uid}"]`)?.click();
        document.querySelector(`#pack button[data-h="${h}"][data-s="atk"]`)?.click();
      } else {
        document.querySelector(`#pack button[data-b="${r.uid}"]`)?.click();
        document.querySelector(`#pack button[data-b="${r.uid}"]`)?.click();
      }
      rec.picks.push(`装備:${r.type}`);
    }
    const thinking = Math.round((S.think * 1.5) / stepSeconds); // 装備の画面を見ている時間
    tick += thinking;
    if (place.pace) place.pace.pack += thinking * stepSeconds;
    tap('Tab');
    return true;
  };
  const tried = new Set();

  // ---- 記録
  const enter = () => {
    if (place && place.key === e.place) return;
    if (place) {
      place.out = Math.round(now());
      place.hpOut = Math.round(e.hp);
    }
    place = { key: e.place, name: label(), depth: e.depth, in: Math.round(now()), hpIn: Math.round(e.hp), lvl: e.lvl, seen: 0 };
    rec.places.push(place);
    visits.set(e.place, (visits.get(e.place) ?? 0) + 1);
    ban = new Map();
    skipMob = new Map();
    skipN = new Map();
    goal = path = target = null;
    dodge.clear();
    mapT = 0;
    lord = null;
    lastEvent = now();
    move = { x: e.x, z: e.z, t: now(), want: 0 };
    avoid = new Set();
    hot = new Set();
  };
  const visits = new Map();
  const doneBranch = new Set();
  // 支道の最下層を出発した時の訪問記録。途中でまた下へ落ちても同じ往復を繰り返さない。
  const returning = new Map();
  const label = () =>
    e.branch ? `支道:${e.branch.key}${e.branch.lvl}` : e.realm ? `異界:${e.realm}` : e.inter ? `特別:${e.inter}` : `深度${e.depth}`;
  // 工房の仕事台や道案内を発見した時、品や石の話を受け取った時。一歩進むたびには数えない。
  const marketSign = (m) => (m ? [m.shops.length, m.guide, m.gifts, m.read].join('/') : '');
  const note = () => {
    // 何か起きたか：起きている敵が近くに見える・新しい部屋・部屋の出来事・新しく見た物や取った物・傷・階を移る
    const foes = e.mobs.some((m) => m.hostile && !m.sleep && Math.hypot(m.x - e.x, m.z - e.z) < 18),
      s = `${e.place}|${e.rooms}|${e.happen}|${e.items.length}|${e.items.filter((o) => o.locked).length}|${e.rec.kills}|${e.legends}|${e.arrows.length > 0 ? 1 : 0}|${e.stairsSeen}|${!!e.branchDoor}|${!!e.portal}|${marketSign(e.market)}`;
    if (foes || s !== sig || e.hp < lastHp - 0.4 || e.levelUp || e.altar) {
      sig = s;
      lastEvent = now();
    }
    const q = now() - lastEvent;
    if (q > rec.quiet.sec) rec.quiet = { sec: Math.round(q * 10) / 10, place: label() };
    if (e.hp < lastHp - 0.4) {
      const c = e.rec.hurtBy || '?';
      rec.hurt[c] = Math.round(((rec.hurt[c] ?? 0) + lastHp - e.hp) * 10) / 10;
      place.hurt = Math.round(((place.hurt ?? 0) + lastHp - e.hp) * 10) / 10;
      if (lord) lord.hurt += lastHp - e.hp;
      if (opt.skill === 'expert' && (c === '爆発' || c === '炎'))
        for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) hot.add(cells() + dx + dz * mapWidth);
    }
    lastHp = e.hp;
    // 主との戦い
    const b = e.mobs.find((m) => m.boss);
    if (b && b.noticed && !lord) {
      lord = {
        name: b.name,
        place: label(),
        depth: e.depth,
        t0: now(),
        hurt: 0,
        hp0: Math.round(e.hp),
        kills: e.rec.kills,
        win: false,
        id: b.id,
      };
      rec.lords.push(lord);
    }
  };
  /** 動けないか：歩こうとしているのに、4秒で 0.6 も動いていない */
  const watch = () => {
    if (Math.hypot(e.x - move.x, e.z - move.z) > 0.6 || e.net || e.swap) {
      move = { x: e.x, z: e.z, t: now(), want: 0 };
      return;
    }
    if (down.has('KeyW') || down.has('KeyA') || down.has('KeyS') || down.has('KeyD')) move.want += stepSeconds;
    if (move.want > 4) {
      rec.stuck.push({
        place: label(),
        x: Math.round(e.x * 10) / 10,
        z: Math.round(e.z * 10) / 10,
        t: Math.round(now()),
        goal: goal?.why ?? (target ? '戦い' : ''),
      });
      if (goal) ban.set(goal.i, now() + 40);
      goal = path = null;
      const a = rnd() * 6.283;
      freeDir = [Math.cos(a), Math.sin(a)];
      free = now() + 0.8 + rnd();
      move = { x: e.x, z: e.z, t: now(), want: 0 };
    }
  };

  // ---- 戦い
  const reachOf = (m) => (m.deep && m.s > 2 ? 3.2 : 0.95 + 0.45 * m.s) + 0.35;
  const threats = () => {
    // 溜めに気づいてから、体が動くまで
    for (const m of e.mobs) {
      if (!(m.wind > 0) && !(m.charge > 0)) {
        dodge.delete(m.id);
        continue;
      }
      if (!dodge.has(m.id))
        dodge.set(m.id, rnd() < S.see * (m.front ? 1 : 0.7) ? now() + Math.max(0.12, S.react + gauss() * S.spread) : Infinity);
    }
    let worst = null;
    for (const m of e.mobs) {
      const d = Math.hypot(m.x - e.x, m.z - e.z);
      if (
        m.wind > 0 &&
        !m.zones.length &&
        d < reachOf(m) + 0.5 &&
        now() >= (dodge.get(m.id) ?? Infinity) &&
        (!worst || m.wind < worst.wind)
      )
        worst = m;
    }
    // 床に出た当たる所：気づいた物のうち、今いる所に当たる物の、一番早い残り
    zones = e.mobs.filter((m) => m.zones.length && now() >= (dodge.get(m.id) ?? Infinity)).flatMap((m) => m.zones);
    let zone = 0;
    for (const o of zones) if (o.hit(e.x, e.z) && (!zone || o.left < zone)) zone = o.left;
    let shot = null;
    for (const s of e.shots) {
      const dx = e.x - s.x,
        dz = e.z - s.z,
        v = Math.hypot(s.vx, s.vz) || 1,
        along = (dx * s.vx + dz * s.vz) / v,
        side = Math.abs(dx * s.vz - dz * s.vx) / v;
      if (along > 0 && side < 0.9 && along / v < 0.45) shot = s;
    }
    if (shot && !shotSeen.has(Math.round(shot.vx * 100) + ':' + Math.round(shot.vz * 100))) {
      const k = Math.round(shot.vx * 100) + ':' + Math.round(shot.vz * 100);
      shotSeen.set(k, rnd() < S.see);
    }
    return { worst, zone, shot: shot && shotSeen.get(Math.round(shot.vx * 100) + ':' + Math.round(shot.vz * 100)) ? shot : null };
  };
  const shotSeen = new Map();
  let zones = [];
  /** 当たる所の外へ出る、一番近い向きと道のり（無ければ null） */
  const wayOut = () => {
    for (let d = 0.6; d <= 4.6; d += 0.5)
      for (let k = 0; k < 16; k++) {
        const a = e.yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8) + Math.PI / 2,
          dx = -Math.sin(a),
          dz = -Math.cos(a);
        if (!zones.some((o) => o.hit(e.x + dx * d, e.z + dz * d)) && canGo(dx, dz, d)) return [dx, dz, d];
      }
    return null;
  };
  /** 床に出た当たる所から出る：歩いて間に合えば歩き、間に合わなければ、当たる寸前に転がる。動いたら true */
  const leaveZone = (left) => {
    const w = wayOut(),
      late = opt.skill === 'expert' ? 0.26 : 0.4;
    if (e.roll) return true;
    if (w && w[2] / (e.cast ? 2.4 : 3) < left - 0.05) {
      walk(w[0], w[1], !e.cast);
      steer = [w[0], w[1]];
      steerT = now() + 0.1;
      return !e.cast;
    }
    if (left < late && e.rollCd <= 0) {
      const out = w ?? evade({ x: e.x + Math.sin(e.yaw), z: e.z + Math.cos(e.yaw) });
      if (out) {
        letGo();
        rollTo(out[0], out[1]);
        return true;
      }
    }
    if (w) {
      letGo();
      walk(w[0], w[1], true);
      return true;
    }
    return false;
  };
  /** (dx, dz) へ d 進んだ所まで歩けるか */
  const canGo = (dx, dz, d) => {
    for (let k = 0.5; k <= d + 0.01; k += 0.5) {
      const x = e.x + dx * k,
        z = e.z + dz * k;
      for (const [ox, oz] of [
        [0.32, 0],
        [-0.32, 0],
        [0, 0.32],
        [0, -0.32],
      ]) {
        const i = cellOf(x + ox, z + oz);
        if (!open1(i) && i !== cells()) return false;
      }
    }
    return true;
  };
  /** 8つの向きから、良い所へ動く向きを選ぶ（want：相手との間、foes：近づきたくない敵） */
  const pickSteer = (m, want, foes) => {
    let bestS = -1e9,
      out = [0, 0];
    for (let k = -1; k < 8; k++) {
      const a = e.yaw + (k * Math.PI) / 4,
        dx = k < 0 ? 0 : -Math.sin(a),
        dz = k < 0 ? 0 : -Math.cos(a);
      if (k >= 0 && !canGo(dx, dz, 1.2)) continue;
      const x = e.x + dx * 1.2,
        z = e.z + dz * 1.2,
        d = Math.hypot(m.x - x, m.z - z);
      let s = -Math.abs(d - want) * (d < want ? 1.6 : 1);
      for (const o of foes) {
        const q = Math.hypot(o.x - x, o.z - z),
          r = reachOf(o) + 0.6;
        if (o.id !== m.id && q < r) s -= (r - q) * 2.2;
      }
      // 横へ動き続ける（撃つ相手には大事）
      if (k >= 0 && dx * steer[0] + dz * steer[1] > 0.6) s += 0.5;
      if (k < 0) s -= m.shooter ? 1.5 : 0.2;
      // 行き止まりを避ける：先が開けているか
      if (k >= 0 && !canGo(dx, dz, 3)) s -= 0.5;
      s += rnd() * (opt.skill === 'expert' ? 0.2 : 1.6);
      if (s > bestS) {
        bestS = s;
        out = [dx, dz];
      }
    }
    return out;
  };
  const rollTo = (dx, dz) => {
    walk(dx, dz, false);
    tap('Space');
    rec.rolls++;
  };
  const evade = (from) => {
    // 相手から離れる向きと横のうち、進める所へ転がる
    const ax = e.x - from.x,
      az = e.z - from.z,
      l = Math.hypot(ax, az) || 1;
    let bs = -1e9,
      out = null;
    for (let k = 0; k < 8; k++) {
      const a = e.yaw + (k * Math.PI) / 4,
        dx = -Math.sin(a),
        dz = -Math.cos(a);
      if (!canGo(dx, dz, 2)) continue;
      let s = (dx * ax + dz * az) / l;
      for (const o of e.mobs) if (o !== from && o.foe && Math.hypot(o.x - e.x - dx * 2.5, o.z - e.z - dz * 2.5) < 2) s -= 0.8;
      s += rnd() * 0.3;
      if (s > bs) {
        bs = s;
        out = [dx, dz];
      }
    }
    return out;
  };
  const letGo = () => {
    if (e.cast) game.release(e.cast.h);
  };
  /** マス i から r マスの内に、code のマス（4 火・7 ガス）があるか */
  const near = (i, r, code) => {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (map[i + dx + dz * mapWidth] === code) return true;
    return false;
  };
  /** 火の中にいたら、出る。慣れた人は、火のすぐ隣と、火の近くのガスからも離れる。動いたら true */
  const flee = () => {
    const c = cells();
    if (!(opt.skill === 'expert' ? near(c, 1, 4) || (near(c, 5, 4) && near(c, 1, 7)) : map[c] === 4)) return false;
    let bs = -1e9,
      out = null;
    for (let k = 0; k < 8; k++) {
      const a = e.yaw + (k * Math.PI) / 4,
        dx = -Math.sin(a),
        dz = -Math.cos(a);
      let s = 0;
      for (const q of [1, 2, 3.5]) {
        const i = cellOf(e.x + dx * q, e.z + dz * q);
        if (!walkable(i) || map[i] === 6) {
          s -= q === 1 ? 100 : 5;
          break;
        }
        if (map[i] === 4) s -= 4;
        else if (near(i, 1, 4) || map[i] === 7) s -= 1;
        else s += 2;
      }
      for (const m of e.mobs) if (m.foe && !m.sleep && Math.hypot(m.x - e.x - dx * 2, m.z - e.z - dz * 2) < 2) s -= 2;
      if (s > bs) {
        bs = s;
        out = [dx, dz];
      }
    }
    if (!out || bs < -50) return false;
    walk(out[0], out[1], !e.cast);
    return true;
  };
  const fight = (foes) => {
    const dist = (m) => Math.hypot(m.x - e.x, m.z - e.z);
    // 相手を選ぶ：近い物。溜めている敵・撃つ敵を先に。今の相手を、なるべく続ける
    const score = (m) =>
      dist(m) +
      (m.pop ? (dist(m) < 3 ? 6 : -3) : 0) -
      (m.id === target?.id ? 2 : 0) -
      (m.shooter ? 2 : 0) +
      (m.front ? 0 : 1.5) +
      (m.boss ? 1 : 0);
    const m = foes.reduce((a, b) => (score(b) < score(a) ? b : a));
    if (target?.id !== m.id && !foes.some((o) => o.id === target?.id)) hitT = now();
    if (foes.some((o) => o.hit) || e.rec.kills !== kills0) hitT = now();
    kills0 = e.rec.kills;
    target = m;
    // ずっと当たらない相手は、しばらく狙わない（届かない所にいるなど）
    if (foes.some((o) => o.boss) || e.rec.kills !== kills1) {
      kills1 = e.rec.kills;
      killT = now();
    }
    // 長く誰も倒せない戦いからも、いったん離れる
    if (now() - hitT > (m.boss ? 45 : 14) || now() - killT > 45) {
      // 1体だけ離すと、同じ所にいる次の1体で同じ事をくり返すので、まとめて離す。何度も離した相手ほど、長く離す
      for (const o of foes) {
        const n = (skipN.get(o.id) ?? 0) + 1;
        skipN.set(o.id, n);
        skipMob.set(o.id, now() + 20 * Math.min(8, n));
      }
      killT = now();
      letGo();
      return;
    }
    const d = dist(m),
      th = threats(),
      hs = e.hands;
    const useL = USE[hs.L.use] ?? USE.bare,
      useR = USE[hs.R.use] ?? USE.bare,
      melee = useL.kind === 'melee' && useR.kind === 'melee';
    // よける：溜めの終わりに合わせて転がる。転がれなければ下がる
    if (th.shot && e.rollCd <= 0 && !e.roll) {
      const s = th.shot,
        v = Math.hypot(s.vx, s.vz) || 1,
        side = canGo(-s.vz / v, s.vx / v, 2) ? 1 : -1;
      letGo();
      rollTo((-s.vz / v) * side, (s.vx / v) * side);
      return;
    }
    if (th.zone && leaveZone(th.zone)) return;
    if (th.worst && !e.roll) {
      const o = th.worst,
        out = evade(o);
      if (e.rollCd <= 0 && o.wind < (opt.skill === 'expert' ? 0.26 : 0.4)) {
        if (out) {
          letGo();
          rollTo(out[0], out[1]);
          return;
        }
      } else if (out) {
        walk(out[0], out[1], !e.cast);
        steer = out;
        steerT = now() + 0.15;
      }
    } else if (now() >= steerT) {
      const want = m.pop
        ? 5.5
        : melee
          ? Math.max(1.2, reachOf(m) - 0.5 + (m.wind > 0 ? 1.2 : 0))
          : useL.kind === 'melee' || useR.kind === 'melee'
            ? 4
            : S.keep;
      steer = pickSteer(m, want, foes);
      steerT = now() + (opt.skill === 'expert' ? 0.2 : 0.45);
    }
    if (!th.worst && !flee()) walk(steer[0], steer[1], !e.cast && Math.abs(d - S.keep) > 3 && !melee);
    // 狙う
    if (now() > noiseT) {
      noiseT = now() + 0.25;
      noise = [noise[0] * 0.5 + gauss() * S.aim * 0.87, noise[1] * 0.5 + gauss() * S.aim * 0.6];
    }
    const h = e.cast ? e.cast.h : e.beam ? lastHand : null,
      ready = e.recover <= 0 && !e.swap && !e.roll && !e.cast && !e.beam;
    let hand = h;
    if (!hand) {
      const fit = (u) =>
        (d <= (u.wave ?? u.far) + 0.35 * m.s && d >= u.near ? (d <= u.far + 0.35 * m.s ? 2 : 1) : 0) +
        (u.kind === 'melee' && d < 2.6 ? 0.5 : 0);
      // 慣れた人は、火の性質を付けた手を、ガスの近くで使わない（爆ぜて自分も焼ける）
      const gasNear = opt.skill === 'expert' && near(cells(), 2, 7),
        safe = (h) => !(gasNear && hs[h].slots.some((r) => r?.type === 'fire')),
        fl = safe('L') ? fit(useL) : 0,
        fr = safe('R') ? fit(useR) : 0;
      if (fl > 0 || fr > 0) {
        if (fl === fr) hand = lastHand === 'L' ? 'R' : 'L';
        else hand = fl > fr ? 'L' : 'R';
        // 両手持ちは、群れか大きな相手には右（強い方）
        if (e.two && fr > 0 && (m.boss || m.elite || foes.length > 2 || m.s > 1.2) && d > useR.near) hand = 'R';
      }
    }
    const use = hand === 'L' ? useL : hand === 'R' ? useR : melee ? useL : useR,
      [ay, ap] = aimFor(m, use),
      err = aimAt(ay + noise[0], ap + noise[1], true),
      tol = 0.05 + Math.atan2(0.45 * m.s, Math.max(1, d)) * (use.kind === 'melee' ? 1.4 : 0.8);
    if (e.cast) {
      if (e.cast.full && err < tol && e.cast.hold >= (use.hold ?? 0) && clearShot(m)) {
        game.release(e.cast.h);
      } else if (e.cast.full && e.cast.hold > 1.7) game.release(e.cast.h);
    } else if (ready && hand && err < tol * (use.kind === 'melee' ? 1 : 3) && clearShot(m) && now() > swingT) {
      lastHand = hand;
      if (game.press(hand)) {
        const n = (hand === 'L' ? hs.L.use : hs.R.use) ?? 'bare';
        rec.casts[n] = (rec.casts[n] ?? 0) + 1;
      }
      swingT = now() + rnd() * S.swing * 2;
    }
  };
  let swingT = 0,
    kills0 = 0,
    kills1 = 0,
    killT = 0;

  // ---- 探索
  const frontier = (i) => {
    if (!open1(i) || (ban.get(i) ?? 0) > now()) return false;
    const x = i % mapWidth;
    for (const [dx, dz] of DIRS.slice(0, 4)) if (x + dx >= 0 && x + dx < mapWidth && map[i + dx + dz * mapWidth] === 0) return true;
    return false;
  };
  const ok = (i) => i >= 0 && (ban.get(i) ?? 0) <= now();
  const chooseGoal = () => {
    const here = cells(),
      r = flood(here, -2),
      cost = (i) => r.cost[i] ?? 1e9,
      // 置物の台などで、そのマスに入れない時は、となりのマスまで
      near = (i) => {
        let b = i,
          bc = cost(i);
        if (bc < 1e8) return [b, bc];
        for (const [dx, dz] of DIRS) {
          const j = i + dx + dz * mapWidth;
          if (cost(j) < bc) {
            bc = cost(j);
            b = j;
          }
        }
        return [b, bc];
      };
    const low = e.hp / e.max;
    const cand = [];
    const add = (i, why, bonus, exact) => {
      if (!ok(i)) return;
      const [j, c] = near(i);
      if (c < 1e8) cand.push({ i, j, why, s: c - bonus, exact });
    };
    for (const o of e.items) {
      if (o.locked) continue;
      if (o.kind === 'spring') {
        if (low < S.hurry + 0.15) add(o.i, '泉', 60, true);
        continue;
      }
      if (o.vault && (low < 0.6 || (opt.skill === 'novice' && rnd() < 0.3))) continue;
      add(o.i, o.kind === 'legend' ? '伝説の物' : o.altar ? '祭壇' : '拾う', o.kind === 'legend' ? 200 : 14, true);
    }
    if (e.lever) {
      const li = cellOf(e.lever.x, e.lever.z);
      add(li, 'レバー', 6, true);
    }
    if (cand.length) return cand.reduce((a, b) => (b.s < a.s ? b : a));
    if (e.market && now() - place.in < S.look) {
      const { step, shops } = e.market;
      if (step >= 0 && ok(step) && cost(step) > 0 && cost(step) < 1e8) return { i: step, j: step, why: '工房の印' };
      for (const cell of shops) if (cost(cell) < 1e8) add(cell, '仕事台', 0, true);
      if (cand.length) return cand.reduce((a, b) => (b.s < a.s ? b : a));
    }
    if (e.aisle) {
      // 地図の冠を目指す。まだ見ていなければ、既知の矢印の先端のうち一番近い所へ。
      // 行けない場所や今いるマスは飛ばす。光の跡の切れ目ではふつうの探索に戻る。
      const { crown, arrows } = e.aisle;
      const leads = (i) => ok(i) && cost(i) > 0 && cost(i) < 1e8;
      if (leads(crown)) return { i: crown, j: crown, why: '王座' };
      const from = new Set(arrows.map(([a]) => a));
      let end = -1;
      for (const [, b] of arrows) if (!from.has(b) && leads(b) && (end < 0 || cost(b) < cost(end))) end = b;
      if (end >= 0) return { i: end, j: end, why: '光の跡' };
    }
    const spent = now() - place.in;
    // 体力が少ない時は、見つけた泉へ（近くに無ければ、そのまま）
    // 見て回る：近い、まだ見ていない所の境
    // 支道の一番下の主が残っている間は、見失っても、階を出ずに探す（長くても 400 秒）
    const hunt = !!e.branch && !e.rec.lordGone && spent < 400;
    const full = !hunt && spent > S.look * (visits.get(e.place) > 1 ? 0.6 : 1);
    // 見えていても、まだ道の分からない階段は、見つけた事にしない
    const enter = (i) => flood(here, i).end >= 0; // 階を移る所へ、入れるか（角越しの隣まで行けるだけでは、入れない）
    const way = e.stairsSeen && enter(e.stairs);
    // 最深部では王を待てる。ほかの階は三つを集めて長く歩いた後も、道が判明するまでは探索する。
    const ready = way && (full || e.legendAll);
    if (!ready && !(full && e.final && e.legendAll)) {
      let b = null;
      for (let i = 0; i < map.length; i++) {
        const c = r.cost[i];
        if (c > 1e8 || !frontier(i)) continue;
        // 進んでいる向きを、少しひいきする
        const s = c + 0.6 * Math.abs(wrap(Math.atan2(-(cx(i) - e.x), -(cz(i) - e.z)) - e.yaw)) * 1.5;
        if (!b || s < b.s) b = { i, j: i, why: '見て回る', s };
      }
      if (b) return b;
    }
    // 出口：まだ行っていない支道 → 異界（慣れた人だけ）→ 下り階段
    if (low < 0.85) {
      const sp = e.items.find((o) => o.kind === 'spring' && ok(o.i));
      if (sp) {
        const [j, c] = near(sp.i);
        if (c < 1e8) return { i: sp.i, j, why: '泉', exact: true };
      }
    }
    // 上の階に戻る調査でも、まだ見たことのない階段へは向かわない。
    // 主と決着する前や、出口へ通じる道の分からない異界では引き返さない。
    if (opt.backtrack && !opt.lord && e.depth < 12 && ok(e.up)) {
      const origin = e.branch && returning.get(e.branch.key);
      const last = e.branch && e.branch.lvl === e.branch.len;
      const back = last ? e.rec.lordGone && (!origin || origin === place) : !!origin;
      if ((back || (e.realm && way && !e.sealed)) && enter(e.up)) {
        if (last) returning.set(e.branch.key, place);
        return { i: e.up, j: e.up, why: '上り階段', exact: true };
      }
    }
    // 封じられた最深部の手前の口は、取り残した伝説の物のある支道なので、一度行った所でも行く
    if (e.branchDoor && ((e.sealed && e.depth === 12) || !doneBranch.has(e.branchDoor.key)) && ok(e.branchDoor.i) && enter(e.branchDoor.i))
      return { i: e.branchDoor.i, j: e.branchDoor.i, why: '支道', exact: true };
    if (e.portal && !doneBranch.has(e.portal.key) && ok(e.portal.i) && low > 0.6 && enter(e.portal.i))
      return { i: e.portal.i, j: e.portal.i, why: '異界', exact: true };
    if (!hunt && e.stairsSeen && ok(e.stairs) && way && !e.sealed) return { i: e.stairs, j: e.stairs, why: '下り階段', exact: true };
    // 封じられた階段のそばへ行く（番人がいる）・覚えている敵の所へ
    if (e.sealed && e.stairsSeen && ok(e.stairs)) {
      const [j, c] = near(e.stairs);
      if (c < 1e8 && c > 2) return { i: e.stairs, j, why: '封の階段' };
    }
    // 崩れた穴（最深部には、その下が無い）
    for (let i = 0; i < map.length && !hunt && (e.depth < 13 || e.branch || e.realm); i++)
      if (map[i] === 6 && i !== e.stairs && i !== e.up && i !== e.branchDoor?.i && i !== e.portal?.i && near(i)[1] < 1e8 && ok(i))
        return { i, j: i, why: '穴', exact: true };
    // どこへも行けない：禁じた所を許して、もう一度
    if (ban.size) {
      ban = new Map();
      return null;
    }
    // 歩ける所をぶらつく（隠れた物・動く敵を待つ）
    const far = [];
    for (let i = 0; i < map.length; i++) if (r.cost[i] > 6 && r.cost[i] < 1e8 && open1(i)) far.push(i);
    if (!far.length) return null;
    const i = far[Math.floor(rnd() * far.length)];
    return { i, j: i, why: 'ぶらつく' };
  };
  let lastMarket = '';
  const travel = () => {
    if (now() < free) {
      walk(freeDir[0], freeDir[1], false);
      return;
    }
    if (target && !target.boss) target = null;
    if (tidyBag()) return;
    if (flee()) return;
    // 狙うのをやめた相手の攻撃も、よける
    const seen = threats(),
      th = seen.worst;
    if (seen.zone && leaveZone(seen.zone)) return;
    if (th && th.wind < 0.3 && e.rollCd <= 0 && !e.roll) {
      const out = evade(th);
      if (out) return rollTo(out[0], out[1]);
    }
    if (goal && now() > goal.till) {
      ban.set(goal.i, now() + 60);
      goal = null;
    }
    const signs = marketSign(e.market);
    if (goal?.why === '見て回る' && signs && lastMarket !== signs) goal = null;
    lastMarket = signs;
    if (goal?.why === '工房の印' && e.market?.step !== goal.i) goal = null;
    if (goal?.why === '仕事台' && !e.market?.shops.includes(goal.i)) goal = null;
    // 歩くうちに道の続きが見えたら、前の矢印の先で立ち止まらない。
    if (goal?.why === '光の跡' && e.aisle?.arrows.some(([a]) => a === goal.i)) goal = null;
    if (goal && goal.why === '見て回る' && !frontier(goal.i)) goal = null;
    if (goal && ['祭壇', '拾う', '泉', '伝説の物'].includes(goal.why) && !e.items.some((o) => o.i === goal.i)) goal = null;
    if (!goal) {
      goal = chooseGoal();
      path = null;
      if (!goal) {
        walk(0, 0);
        idle += stepSeconds;
        if (idle > 90) finish('止まった', '行く所が無い');
        return;
      }
      goal.till = now() + 20 + 1.2 * Math.max(5, goal.s ?? 30);
    }
    idle = 0;
    const c = cells();
    if (!path || now() > pathT) {
      const r = flood(c, goal.j);
      pathT = now() + 0.7;
      if (r.end < 0) {
        ban.set(goal.i, now() + 60);
        goal = path = null;
        walk(0, 0);
        return;
      }
      path = pathTo(r, r.end);
    }
    // 道の、まっすぐ見通せる一番先へ
    let k = path.length - 1;
    const lim = Math.min(path.length - 1, 7);
    for (k = lim; k > 0; k--) if (straight(e.x, e.z, cx(path[k]), cz(path[k]), goal.j)) break;
    const wp = path[Math.max(k, Math.min(1, path.length - 1))] ?? goal.j;
    let tx = cx(wp),
      tz = cz(wp);
    if (wp === goal.j || path.length <= 2) {
      if (goal.why === 'レバー' && e.lever) {
        tx = e.lever.x;
        tz = e.lever.z;
      } else if (goal.exact) {
        tx = cx(goal.i);
        tz = cz(goal.i);
      }
      const d = Math.hypot(tx - e.x, tz - e.z);
      if (d < (goal.exact ? 0.25 : 0.4)) {
        // 扉が開くのや、物を拾うのを、少し待つ
        goal.at ??= now();
        if (now() < goal.at + 0.8) {
          walk(0, 0);
          return;
        }
        if (goal.exact) {
          // 着いたのに何も起きない。階を移る所に着いてすぐは、一度離れないと効かないので、少し離れる
          ban.set(goal.i, now() + 30);
          const a = rnd() * 6.283;
          freeDir = [Math.cos(a), Math.sin(a)];
          free = now() + 0.8 + rnd();
        } else ban.set(goal.i, now() + 25);
        goal = null;
        return;
      }
    }
    const dx = tx - e.x,
      dz = tz - e.z;
    aimAt(yawTo(tx, tz), -0.06, false);
    // 敵が近くに見えない間は走る（眠っている大きな敵のそばでは歩く）
    const quiet = e.mobs.some((m) => m.sleep && Math.hypot(m.x - e.x, m.z - e.z) < 12);
    walk(dx, dz, !quiet && Math.hypot(dx, dz) > 0.5);
  };
  let idle = 0;
  const finish = (result, why) => {
    allUp();
    rec.result = result;
    rec.place = label();
    rec.depth = e.depth;
    rec.cause = why ?? '';
    rec.lvl = e.lvl;
    rec.realSec = Math.round(now());
    rec.gameSec = Math.round(e.rec.secs);
    rec.kills = e.rec.kills;
    rec.legends = e.legends;
    rec.hands = e.hands ? [e.hands.L.atk?.type ?? '素手', e.hands.R.atk?.type ?? '素手'] : [];
    rec.slots = e.hands ? [...e.hands.L.slots, ...e.hands.R.slots, ...e.hands.B].filter(Boolean).map((r) => r.type) : [];
    place.out = Math.round(now());
    place.hpOut = Math.round(e.hp);
  };
  /** 1歩：見て、決めて、手を動かし、ゲームを1歩進める */
  const step = (observe) => {
    e = game.eyes();
    if (now() >= mapT) {
      map = game.eyesMap();
      mapT = now() + 0.4;
    }
    // 主の試合だけは一つの階で終える。移動後に別の主を倒しても元の試合の勝ちにはできない。
    if (opt.lord && place && e.place !== place.key) return finish('離脱', place.name + 'で決着する前に階を移った');
    enter();
    if (e.branch) doneBranch.add(e.branch.key);
    if (e.realm) doneBranch.add(e.realm);
    note();
    window.__play.countStep?.(place, cellOf(e.x, e.z), e.x, e.z, stepSeconds, now() - lastEvent, CELL);
    if (lord && !lord.win && (!e.mobs.some((m) => m.boss) || e.won)) {
      // 主が見えない：倒したか（倒した数が増えていて、その階の主がもういない）
      // 王を倒すとその歩で勝利画面になるので、姿が消えてから1.5秒は待てない。
      const leaving = opt.lord && e.moving;
      // 最深部で亡霊を倒した後に王が一時的に消えても、冒険の勝利が決まるまでは続ける。
      if (e.won || (!e.final && e.rec.kills > lord.kills && (leaving || now() - lord.seen > 1.5) && e.rec.lordGone)) {
        lord.win = true;
        lord.sec = Math.round(now() - lord.t0);
        lord.hurt = Math.round(lord.hurt);
        lord = null;
      }
    } else if (lord) {
      lord.seen = now();
      lord.sec = Math.round(now() - lord.t0);
    }
    if (e.won || (opt.lord && rec.lords.some((l) => l.win))) return finish('勝ち');
    if (e.dead) return finish('倒れた', e.rec.cause);
    if (now() > opt.maxMin * 60) return finish('時間切れ', '');
    const seconds = now();
    // 選ぶ画面が開いていれば、それが先（開いている間はゲームが止まるので、階を移る途中でも先に選ぶ）
    if (panels()) {
      // 選んでいる
    } else if (e.moving) allUp();
    else {
      const foes = e.mobs.filter((m) => {
        const d = Math.hypot(m.x - e.x, m.z - e.z);
        if (!m.foe || !m.hostile || (skipMob.get(m.id) ?? 0) > now()) return false;
        if (m.sleep && !m.boss && (m.beast || m.s > 2)) return false; // 眠っている大物は起こさない（主は、倒さないと伝説の物が揃わないので、眠っていても戦う）
        return d < (m.noticed ? 18 : 13) && (m.front || m.noticed);
      });
      avoid = new Set();
      for (const m of e.mobs)
        if (m.sleep || m.pop || (skipMob.get(m.id) ?? 0) > now()) {
          const r = m.pop && opt.skill === 'expert' ? 2 : 1;
          for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) avoid.add(cellOf(m.x, m.z) + dx + dz * mapWidth);
        }
      if (foes.length && e.hands) {
        goal = path = null;
        // 主は戦いを離れても覚えている。再会前の移動や見送りの時間を、
        // 当てられなかった時間に足すと、戻るたびに一発も撃たずにまた離れてしまう。
        if (now() - fightT > 3) {
          killT = now();
          hitT = now();
        }
        fightT = now();
        fight(foes);
      } else {
        if (e.cast) letGo();
        travel();
      }
      watch();
    }
    // 写真を撮るときだけ、呼び出し側が advance の代わりに frames(1) でこの歩を進める。
    const photo = observe?.(e, seconds, seconds - lastEvent, goal, target, down);
    if (!photo) game.advance(stepSeconds);
    tick++;
    return photo;
  };
  window.__play = {
    /** n 歩進める。終わったら記録を返す（まだなら null） */
    run(n, observe) {
      for (let k = 0; k < n && !rec.result; k++) if (step(observe)) break;
      return rec.result ? rec : null;
    },
    /** 今の様子（調べる時に） */
    peek: () => ({
      now: now(),
      place: label(),
      x: e.x,
      z: e.z,
      hp: e.hp,
      lvl: e.lvl,
      goal,
      target: target?.key ?? null,
      stuck: rec.stuck.length,
      map: Array.from(map),
    }),
    rec,
  };
}
