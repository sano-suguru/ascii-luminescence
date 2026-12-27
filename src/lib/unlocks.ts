import { UNLOCKS, type Unlock } from './progress.ts';
import { RUNE_TYPES } from './runes.ts';
import { adventure, saved } from './state.ts';

export const unlocked = (id: string): boolean => saved.unlockAll || saved.progress.unl.includes(id);
/** 種類 kind の t が、まだ解放されていないか（解放の表に無い物は、はじめから使える。「同じ世界」では、全員の迷宮と選択肢が同じになるように、全部を使える） */
export const lockedOf = (kind: Unlock['kind'], t: string): boolean => {
  if (adventure.week !== undefined) return false;
  const u = UNLOCKS.find((x) => x.kind === kind && x.t === t);
  return !!u && !unlocked(u.id);
};
export const weaponPool = (): string[] => RUNE_TYPES.atk.filter((t) => !lockedOf('weapon', t));
/** 探索の始めに付ける試練（選んである物。「同じ世界」では、迷宮が変わらないように付けない） */
export const startTrials = (): string[] =>
  adventure.week === undefined ? (saved.progress.trials || []).filter((k) => unlocked('t_' + k)) : [];
export const trialOn = (k: string): boolean => adventure.runTrials.includes(k);
export const loreLeft = (): number => Math.max(0, (saved.progress.lore || 0) - (saved.progress.spent || 0));
