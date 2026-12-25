// PV の台本の決まり（tools/pv.mjs が読む）。ブラウザを使わない部分なので、単体テスト（tests/unit/pv-script.test.mjs）で確かめる。
// 1つの場面＝1つのページ。時刻は動画の秒（1秒＝30フレーム）。台本は tools/pv/scenes.mjs。
//   name    : 場面の名前（写真の置き場所の名前にもなる。ほかの場面と重ならないこと）
//   place   : ページの URL の指定（?test=1 の後ろ。例 'seed=7&depth=3&god=1'）。title が真なら要らない
//   title   : 真ならタイトルの画面を撮る（ロゴだけを見せる）
//   sec     : 長さ（秒）
//   skip    : 始めのこの秒数は進めるだけで、動画に入れない（撃ってから当たるまでを縮める。既定 0）。時刻は、入れない間も数える
//   setup   : 置く物（上から順に）。['clear'] 生き物を全部消す・['equip', 手, 武器]・['elem', 手, 性質]・['give', 物]（dbg.give）・
//             ['summon', 種類, {ahead: 距離, angle: 向き（ラジアン。左が正。既定 0）, spread: そこからのずれ（既定 0.3）, as: 名前}]（プレイヤーの前の、見えている床に置く）・
//             ['hold', 名前, {face: 'player'}]（その場に止めて、プレイヤーの方を向かせる）・
//             ['adopt', 種類, {as: 名前}]（もういる物のうち一番近い物に名前を付ける。主など）・['keep']（名前を付けた物の他の種類を描かない）
//   water   : {key, count, as, weapon, elem}：水の中の場面（tests/lib.mjs の waterScene）。生き物を全部消し、水のマスが固まっている所に種類 key を count 体置いて止め、
//             プレイヤーを 3.5〜5.5 離れた水の外の床に立たせ、右手を weapon（既定 bolt）にして性質 elem（既定 thunder）を付ける。setup より先に置く。
//             名前は as に 1 から番号を付けた物（as1 が真ん中の1体）
//   target  : カメラと照準の的にする生き物の名前（summon の as）。倒れた後は、倒れた所を的にする
//   cam     : 無ければプレイヤーの目のまま撮る。
//             {from, to, at}：的とプレイヤーを結ぶ線から見た位置（side 横・back 後ろ（負なら前）・up 高さ）を、from から to へ動かす。
//             {orbit: {r, a0, a1, up}, at}：的のまわりを、半径 r で角度 a0 から a1 へ回る（度。0 がプレイヤーの側）。
//             at は見る所（'target' 的・'between' プレイヤーと的の間）。clear は壁から離す距離（既定 1.2。横にこれだけ、見る向きの斜め前に2倍）。
//             決めた位置が岩の中・壁に近い・見る所まで岩を通る時は、左右を入れ替える・近づけるを試して置ける所を探す
//   eye     : プレイヤーの目のまま撮る時の動き。walk: [始め, 終わり]（W を押す秒）・sway 左右に振る量・pan 左右の向きを変える量（ラジアン）・
//             track 真なら、的へ少しずつ向き直る（1フレームに残りの角度の track の割合。1人称の戦いに。target が要る）
//   events  : [時刻, 動作, 引数]。上から順に1つずつ起こす（前の物が起きるまで、後の物は待つ）。時刻の代わりに 'afterHit' と書くと、前の strike が当たってから 0.2 秒後、
//             'afterHit+0.5' なら 0.5 秒後。
//             'strike' 手（押して、溜めきったら押した時の的へ向き直して離す。溜めない武器は押した時に当たる。当たったかも押した時の的で見る）・'key' キー・
//             'click' {bag: 袋のルーンの名前 {ja, en}} か {slot: [手, 枠]}（装備の画面のボタン）・'kill'（一番近い生き物を倒す）・
//             'ignite' 半径（的の足もとの、燃える物のあるマスに火をつける）・'aim' 名前（的を替える。eye.track なら、そちらへ向き直り始める）
//   hide    : 消す物。'hud'（画面の表示）・'hands'（手元の武器と詠唱の円）・'others'（的の他の生き物を描かない）。
//             既定は 'hud' と、cam のある場面の 'hands'
//   show    : hud の中で見せる物（'pack' 装備の画面・'status' 体力など・'hotbar' 手の武器・'cross' 照準・'mapwrap' 地図）
//   expect  : 撮った後に確かめること。book: 反応の種類（al_book に記されたか）・visible: 的が半ばで画面に写っているか・
//             burning: 燃えているマスの数の下限・away: 生き物が火から離れた距離の下限（場面の間で一番離れた時。逃げるのは 1.6 秒ほど）・hand: 手の名前が変わったか（真）・
//             hurt: 名前を付けた生き物のうち、体力が減った（倒れたも含む）数の下限・frozen: 凍らせた水のマスの数の下限（場面の間で一番多い時）
//   go      : 置く前に移る所。['inter', 特別な階の鍵]（dbg.inter）・['to', 'lord' など]（dbg.to）・
//             ['stand', 'pool' 水のそば・'wide' 一番遠くまで見通せる所・'lord' 主から少し離れた所]
//   size    : 写真の大きさ [幅, 高さ]（無ければ 960×540、本番と --stills は 1920×1080）
//   level   : 始める前に、経験を足して上げておくレベル（選ぶ画面では、恩恵を先に選ぶ）
//   caption : 字幕 {ja, en}（無ければ出さない）
//   fade    : 前の場面と重ねて切り替える秒（既定 0.4。0 ならすぐ切り替える）
export const FPS = 30;
const SETUP = ['clear', 'equip', 'elem', 'give', 'summon', 'hold', 'adopt', 'keep'];
const GO = ['inter', 'to', 'stand'];
const EVENTS = ['strike', 'key', 'click', 'kill', 'ignite', 'aim'];
const HIDE = ['hud', 'hands', 'others'];
const SHOW = ['pack', 'status', 'hotbar', 'cross', 'mapwrap'];
const EXPECT = ['book', 'visible', 'burning', 'away', 'hand', 'hurt', 'frozen'];
const num = (v) => typeof v === 'number' && Number.isFinite(v);

/** 場面 s の誤りの一覧（無ければ空）。names は、それより前の場面の名前（重なりを見る） */
export function checkScene(s, names = new Set()) {
  const errs = [],
    at = (m) => errs.push(`${s && s.name ? s.name : '(名前なし)'}：${m}`);
  if (!s || typeof s !== 'object') return ['場面がオブジェクトでない'];
  if (typeof s.name !== 'string' || !s.name) at('name が無い');
  else if (names.has(s.name)) at('name がほかの場面と重なる');
  if (!num(s.sec) || s.sec <= 0) at('sec は正の数');
  if (s.skip !== undefined && !(num(s.skip) && s.skip >= 0 && s.skip < s.sec)) at('skip は 0 以上で sec より短い');
  if (s.level !== undefined && !(num(s.level) && s.level > 0)) at('level は正の数');
  if (!s.title && typeof s.place !== 'string') at('place が無い（title でなければ要る）');
  const named = new Set();
  if (s.water !== undefined) {
    const w = s.water;
    if (!w || typeof w.key !== 'string' || !num(w.count) || w.count < 1 || typeof w.as !== 'string')
      at('water には {key, count, as} が要る');
    else for (let i = 1; i <= w.count; i++) named.add(`${w.as}${i}`);
  }
  for (const step of s.setup ?? []) {
    if (!Array.isArray(step) || !SETUP.includes(step[0])) {
      at(`setup に知らない物：${JSON.stringify(step)}`);
      continue;
    }
    if (step[0] === 'summon') {
      const o = step[2];
      if (typeof step[1] !== 'string' || !o || !num(o.ahead) || typeof o.as !== 'string')
        at(`summon には種類と {ahead, as} が要る：${JSON.stringify(step)}`);
      else if ((o.angle !== undefined && !num(o.angle)) || (o.spread !== undefined && !num(o.spread)))
        at(`summon の angle・spread は数：${JSON.stringify(step)}`);
      else named.add(o.as);
    }
    if (step[0] === 'adopt') {
      if (typeof step[1] !== 'string' || typeof step[2]?.as !== 'string') at(`adopt には種類と {as} が要る：${JSON.stringify(step)}`);
      else named.add(step[2].as);
    }
    if (step[0] === 'hold' && !named.has(step[1])) at(`hold の ${step[1]} は、前の summon で置いていない`);
  }
  if (s.target !== undefined && !named.has(s.target)) at(`target の ${s.target} は summon で置いていない`);
  if (s.cam) {
    const c = s.cam,
      pos = (p) => p && num(p.side) && num(p.back) && num(p.up);
    if (c.orbit) {
      if (!(num(c.orbit.r) && num(c.orbit.a0) && num(c.orbit.a1) && num(c.orbit.up))) at('cam.orbit には r・a0・a1・up が要る');
      if (s.target === undefined) at('cam.orbit には target が要る');
    } else if (!pos(c.from) || !pos(c.to)) at('cam には from と to（side・back・up）か orbit が要る');
    if (!['target', 'between'].includes(c.at)) at("cam.at は 'target' か 'between'");
    if (c.at && s.target === undefined) at('cam.at には target が要る');
  }
  for (const e of s.events ?? []) {
    if (!Array.isArray(e) || !(num(e[0]) || afterHit(e[0]) !== null) || !EVENTS.includes(e[1])) {
      at(`events に知らない物：${JSON.stringify(e)}`);
      continue;
    }
    if (num(e[0]) && (e[0] < 0 || e[0] >= s.sec)) at(`events の時刻 ${e[0]} が場面の外`);
    if (
      e[1] === 'click' &&
      !(
        e[2] &&
        ((typeof e[2].bag?.ja === 'string' && typeof e[2].bag?.en === 'string') || (Array.isArray(e[2].slot) && e[2].slot.length === 2))
      )
    )
      at('click には {bag} か {slot} が要る');
    if ((e[1] === 'strike' || e[1] === 'ignite') && s.target === undefined) at(`${e[1]} には target が要る`);
    if (e[1] === 'aim' && !named.has(e[2])) at(`aim の ${e[2]} は summon で置いていない`);
  }
  if (s.eye?.track !== undefined && !(num(s.eye.track) && s.eye.track > 0 && s.eye.track <= 1)) at('eye.track は 0 より大きく 1 以下の数');
  if (s.eye?.track && s.target === undefined) at('eye.track には target が要る');
  for (const g of s.go ?? [])
    if (!Array.isArray(g) || !GO.includes(g[0]) || typeof g[1] !== 'string') at(`go に知らない物：${JSON.stringify(g)}`);
  if (s.caption !== undefined && !(typeof s.caption?.ja === 'string' && typeof s.caption?.en === 'string'))
    at('caption には {ja, en} が要る');
  if (s.fade !== undefined && !(num(s.fade) && s.fade >= 0)) at('fade は 0 以上の数');
  for (const h of s.hide ?? []) if (!HIDE.includes(h)) at(`hide に知らない物：${h}`);
  for (const h of s.show ?? []) if (!SHOW.includes(h)) at(`show に知らない物：${h}`);
  for (const k of Object.keys(s.expect ?? {})) if (!EXPECT.includes(k)) at(`expect に知らない物：${k}`);
  return errs;
}

/** 台本全体の誤りの一覧 */
export function checkScenes(list) {
  const names = new Set(),
    errs = [];
  for (const s of list) {
    errs.push(...checkScene(s, names));
    if (s && s.name) names.add(s.name);
  }
  return errs;
}

/** 'afterHit' か 'afterHit+秒' なら、当たってから待つ秒（'afterHit' は 0.2）。ほかは null */
export function afterHit(at) {
  const m = typeof at === 'string' ? /^afterHit(?:\+(\d+(?:\.\d+)?))?$/.exec(at) : null;
  return m ? (m[1] === undefined ? 0.2 : Number(m[1])) : null;
}

/** 消す物（既定を足した物） */
export const hideOf = (s) => new Set(s.hide ?? (s.cam ? ['hud', 'hands'] : ['hud']));

/** 字幕の濃さ（f フレーム目、全部で n フレーム。出だしと終わりの 12 フレームで出し入れする） */
export const captionAlpha = (f, n) => Math.max(0, Math.min(1, (f - 9) / 12, (n - 6 - f) / 12));

/** 0〜1 の進み k を、ゆっくり始まってゆっくり止まる形にする（カメラの動き） */
export const ease = (k) => k * k * (3 - 2 * k);
