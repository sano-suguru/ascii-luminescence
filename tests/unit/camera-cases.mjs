// 目が明暗の両方に慣れる過程を見るため、途中で明るさの違う場所に移る。
import { visualRandom, withVisualRand } from '../../src/lib/random.ts';
import { mulberry32 } from '../../src/lib/rng.ts';
import { blaze, graphics, currentLocation, player, ui, vfx } from '../../src/lib/state.ts';
import { CELL, MAP_HEIGHT, MAP_WIDTH, CELL_COUNT, TILE_CHASM, TILE_FLOOR, TILE_WALL, TILE_CRYSTAL } from '../../src/lib/world.ts';
import { PLACES, gen, loadEnv } from './gen-places.ts';

/** seeds：場合の数 */
export async function cameraCases(F, seeds) {
  const env = await loadEnv(),
    out = [];
  const keep = {
    currentLocation: { level: currentLocation.level, monsters: currentLocation.monsters, fixtures: currentLocation.fixtures },
    blaze: { fireLight: blaze.fireLight },
    player: { ...player },
    ui: { gallery: ui.gallery },
    vfx: { ...vfx },
    graphics: { uniforms: graphics.uniforms, finalPass: graphics.finalPass, fogBase: graphics.fogBase },
  };
  const uniforms = { uFogDen: { value: 0.05 } },
    fp = { uniforms: { uExposure: { value: 1.1 }, uHeat: { value: 0 }, uSwim: { value: 0 } } };
  Object.assign(graphics, { uniforms, finalPass: fp });
  vfx.expo = 1.1;
  const atmo = () =>
    `fog=${uniforms.uFogDen.value} expo=${vfx.expo} exp=${fp.uniforms.uExposure.value} heat=${fp.uniforms.uHeat.value} swim=${fp.uniforms.uSwim.value} flash=${vfx.flash} settle=${ui.gallery ? ui.gallery.settle : '-'}`;
  try {
    for (let s = 0; s < seeds; s++) {
      const place = PLACES[s % PLACES.length],
        R = mulberry32(5300 + s * 17);
      const D = gen(env, 7000 + s * 11, place).level;
      withVisualRand(mulberry32(31 + s), () => {
        D.stratum = { ...D.stratum, k: ['cavern', 'ruins', D.stratum.k, 'cavern'][s % 4] };
        D.rooms = D.rooms.map((r, i) => ({ ...r, cave: s % 3 === 0 ? true : s % 3 === 1 ? false : i % 2 === 0 }));
        currentLocation.level = D;
        graphics.fogBase = 0.05 + (s % 7) * 0.002;
        // プレイヤー：部屋の中・通路（部屋の外）・マップの端
        const inRoom = [],
          outRoom = [];
        for (let i = 0; i < CELL_COUNT; i++) if (D.tile[i] === TILE_FLOOR) (D.roomOf[i] >= 0 ? inRoom : outRoom).push(i);
        const put = (k) => {
          const list = k === 0 ? inRoom : outRoom.length ? outRoom : inRoom,
            pc = list[Math.floor(R() * list.length)];
          player.x = ((pc % MAP_WIDTH) + R()) * CELL;
          player.z = (Math.floor(pc / MAP_WIDTH) + R()) * CELL;
        };
        put(s % 2);
        // 火の明かり（まわりの明るさ）
        blaze.fireLight = new Float32Array(CELL_COUNT);
        const pcx = Math.floor(player.x / CELL),
          pcz = Math.floor(player.z / CELL);
        if (s % 4 === 1)
          for (let k = 0; k < 9; k++)
            blaze.fireLight[Math.max(0, pcz - 1 + (k % 3)) * MAP_WIDTH + Math.max(0, pcx - 1 + Math.floor(k / 3))] = 0.5 + R();
        // 近くの生き物と備品
        const at = (d) => {
          const a = R() * Math.PI * 2;
          return { x: player.x + Math.cos(a) * d, z: player.z + Math.sin(a) * d };
        };
        currentLocation.monsters = [0, 2.5, 4.99, 5, 5.01, 7].slice(0, 1 + (s % 6)).map((d) => ({ ...at(d), ty: { name: 'x' } }));
        currentLocation.fixtures = [
          { type: 'torch', ...at(1) },
          { type: 'torch', ...at(2.99) },
          { type: 'brazier', ...at(3.01) },
          { type: 'lava', ...at(4 + (s % 7)) },
          { type: 'crater', active: s % 2 === 0, ...at(2 + (s % 9)) },
          { type: 'crater', active: false, ...at(1) },
          { type: 'lava', ...at(10.5) },
        ].slice(0, s % 8);
        ui.gallery = s % 5 === 1 ? { mode: 'beast', settle: 2 } : s % 5 === 2 ? { mode: 'beast', settle: 1 } : null;
        player.eye = [1.62, 1.2, 0.62, 0.5, 0.9, 1.7][s % 6];
        vfx.flash = s % 3 === 0 ? 0.8 : 0;
        if (s % 4 === 2) vfx.expo = 0.55 + R() * 0.7;
        out.push(`== case ${s} place=${JSON.stringify(place)} k=${D.stratum.k} eye=${player.eye}`);
        // 目の慣れ：何フレームか。途中で暗い所（ほかの場所）へ動かし、また明るい物のそばへ
        const DTS = [1 / 30, 0.05, 0, 1 / 30, 0.2, 1 / 30, 0.7];
        for (let f = 0; f < DTS.length; f++) {
          if (f === 3) {
            put((s + 1) % 2);
            currentLocation.monsters = [];
            currentLocation.fixtures = [];
          }
          if (f === 5)
            currentLocation.monsters = [
              { x: player.x + 0.5, z: player.z, ty: { name: 'x' } },
              { x: player.x, z: player.z + 1, ty: { name: 'x' } },
            ];
          F.updateAtmosphere(DTS[f]);
          out.push(`atmo f${f} ${atmo()}`);
        }
        // 岩の中か：マップの外・壁・天井と床の境・裂け目
        let rk = '';
        const walls = [],
          chasm = [];
        for (let i = 0; i < CELL_COUNT; i += 3) {
          if (D.tile[i] === TILE_WALL || D.tile[i] === TILE_CRYSTAL) walls.push(i);
          if (D.tile[i] === TILE_CHASM) chasm.push(i);
        }
        for (let k = 0; k < 160; k++) {
          const pool = k % 4 === 0 && walls.length ? walls : k % 4 === 1 && chasm.length ? chasm : k % 4 === 2 ? inRoom : null;
          let x, z;
          if (pool) {
            const i = pool[Math.floor(R() * pool.length)];
            x = ((i % MAP_WIDTH) + R()) * CELL;
            z = (Math.floor(i / MAP_WIDTH) + R()) * CELL;
          } else {
            x = (R() * 1.1 - 0.05) * MAP_WIDTH * CELL;
            z = (R() * 1.1 - 0.05) * MAP_HEIGHT * CELL;
          }
          const ci = Math.floor(z / CELL) * MAP_WIDTH + Math.floor(x / CELL),
            ceil = D.ceil[ci] ?? 5;
          const y = [ceil, ceil + 0.001, ceil - 0.001, 0, -0.001, R() * 6 - 1][k % 6];
          rk += F.rockAt(x, y, z) ? '1' : '0';
        }
        out.push(`rock ${rk}`);
        out.push(`next=${visualRandom()}`);
      });
    }
  } finally {
    Object.assign(currentLocation, keep.currentLocation);
    Object.assign(blaze, keep.blaze);
    Object.assign(player, keep.player);
    Object.assign(ui, keep.ui);
    Object.assign(vfx, keep.vfx);
    Object.assign(graphics, keep.graphics);
  }
  return out.join('\n');
}
