// 描画前の地形で候補を絞る。生き物や灯籠の最終配置は、実際に階に入ってから確認する。
import { placeRunesForLevel } from '../src/lib/altars.ts';
import { lanternSites } from '../src/lib/lanterns.ts';
import { archCeiling, caveField } from '../src/lib/cave-field.ts';
import { generate, interAt, levelSeed } from '../src/lib/levels.ts';
import { adventure, currentLocation } from '../src/lib/state.ts';
import { branchAtDepth } from '../src/lib/strata.ts';
import { sceneSites } from '../src/lib/test-places.ts';
import { BRANCHES, FINAL_DEPTH, REALMS } from '../src/lib/world.ts';
import { siteOf } from './scene-path.mjs';

function floor(seed, { branch, inter, lvl, realm }, depth) {
  adventure.runSeed = seed;
  Object.assign(currentLocation, {
    depth,
    inter: inter ? { key: inter, after: depth } : null,
    branch: branch ? { key: branch, lvl, len: BRANCHES[branch].len, ret: depth + 1 } : null,
    realm: realm ? { key: realm, ret: depth + 1 } : null,
  });
  const floorSeed = levelSeed();
  const l = generate(floorSeed, depth);
  let shaped = false;
  return {
    floorSeed,
    l,
    shape() {
      if (shaped) return;
      if (!branch && !realm && !inter && depth === FINAL_DEPTH) l.finalVault = true;
      for (const room of l.rooms) if (room.cave && !room.noShell) archCeiling(l, room, caveField(room));
      shaped = true;
    },
  };
}

// 同じ探索で支道の入口と3種類の門を探す時は、本道を作り直さない。次のシードには持ち越さない。
export function searchJourney(seed) {
  const main = new Map();
  function normal(d) {
    if (!main.has(d)) main.set(d, floor(seed, {}, d));
    return main.get(d);
  }
  function* depths(p, fromDepth) {
    if (fromDepth !== undefined) yield fromDepth;
    else if (p.branch) {
      for (let d = 1; d < FINAL_DEPTH; d++) {
        if (branchAtDepth(d, seed) === p.branch && normal(d).l.bstairs?.key === p.branch) yield d;
      }
    } else if (p.realm) {
      // 同じ異界でも入口の深さごとに別の階になる。
      for (let d = REALMS[p.realm].minD; d < FINAL_DEPTH; d++) if (normal(d).l.portal?.key === p.realm) yield d;
    } else {
      adventure.runSeed = seed;
      yield p.inter ? interAt(p.inter) : p.depth;
    }
  }
  return function* search(p, site, fromDepth) {
    for (const depth of depths(p, fromDepth)) {
      if (depth === undefined) throw Error('深さが決まりません');
      const { l, floorSeed, shape } = p.branch || p.inter || p.realm ? floor(seed, p, depth) : normal(depth);
      // 洞窟の天井は壁面を組み立てる時に高くなる。目印の選び方にはその高さが要る。
      if (['landmark', 'gallery'].includes(site.split(':')[0])) shape();
      // 工房や旗は、実際に入る時と同じ順で灯籠や看板の位置が決まってから探す。
      const kind = site.split(':')[0];
      if ((p.inter === 'town' && kind === 'shop') || (p.inter === 'bigroom' && kind === 'flag')) {
        currentLocation.level = l;
        placeRunesForLevel();
        l.lanterns = lanternSites(l, p.inter, floorSeed);
      }
      const hit = siteOf(
        sceneSites(
          l,
          floorSeed,
          { runSeed: seed, depth, branch: p.branch ? { key: p.branch, lvl: p.lvl } : null },
          p.branch ?? p.realm ?? p.inter,
        ),
        site,
      );
      yield { seed, depth, floorSeed, hit };
    }
  };
}
