// ストアの写真の台本（node tools/pv.mjs --stills で撮る。決まりは tools/pv/script.mjs の頭）。各場面の最後の1枚だけを残す。
// SHOTS：遊ぶ画面そのまま（1920×1080。画面の表示も手元も、そのまま写す）。前から順に、ストアでの並び順。
// ART：題名の絵の下地（文字も画面の表示も無い絵）。題名を重ねて、決まった寸法に切るのは tools/store.mjs。
const clear = ['clear'];
const lord = [['adopt', 'lord', { as: 'lord' }]];

export const SHOTS = [
  {
    name: '01-dragon',
    level: 12,
    place: 'seed=7&depth=11&god=1',
    sec: 2.2,
    setup: [
      clear,
      ['equip', 'L', 'gsword'],
      ['elem', 'L', 'ice'],
      ['summon', 'D', { ahead: 8, as: 'dragon' }],
      ['hold', 'dragon', { face: 'player' }],
    ],
    target: 'dragon',
    eye: { track: 0.2 },
  },
  {
    name: '02-fire',
    place: 'seed=7&depth=3&god=1',
    sec: 2.9,
    setup: [
      clear,
      ['equip', 'R', 'orb'],
      ['elem', 'R', 'fire'],
      ['summon', 'O', { ahead: 5.5, as: 'g1' }],
      ['summon', 'O', { ahead: 6.5, angle: 0.4, spread: 0.2, as: 'g2' }],
      ['summon', 'T', { ahead: 7, angle: -0.4, spread: 0.2, as: 'g3' }],
    ],
    target: 'g1',
    eye: { track: 0.12 },
    events: [[0.1, 'strike', 'R']],
  },
  {
    name: '03-naga',
    level: 8,
    place: 'seed=5&branch=snake:2&god=1',
    go: [['stand', 'lord']],
    sec: 1.6,
    setup: [...lord, ['equip', 'R', 'star'], ['elem', 'R', 'thunder']],
    target: 'lord',
    eye: { track: 0.3 },
  },
  {
    name: '04-greatsword',
    level: 8,
    place: 'seed=7&depth=6&god=1',
    sec: 2.3,
    setup: [
      clear,
      ['equip', 'L', 'gsword'],
      ['elem', 'L', 'thunder'],
      ['summon', 'T', { ahead: 5, as: 'troll' }],
      ['summon', 'O', { ahead: 6, spread: 0.5, as: 'g1' }],
    ],
    target: 'troll',
    eye: { track: 0.15 },
    events: [[0.1, 'strike', 'R']],
  },
  {
    name: '05-lich',
    level: 9,
    place: 'seed=33&branch=crypt:2&god=1',
    go: [['stand', 'lord']],
    sec: 1.6,
    setup: [...lord, ['equip', 'R', 'beam'], ['elem', 'R', 'fire']],
    target: 'lord',
    eye: { track: 0.3 },
  },
  {
    name: '06-pack',
    place: 'seed=7&depth=3&god=1',
    sec: 2,
    setup: [clear, ['give', 'runes'], ['equip', 'R', 'orb']],
    events: [
      [0.4, 'key', 'Tab'],
      [1, 'click', { bag: { ja: '雨降らしの長弓', en: 'Rain Longbow' } }],
    ],
  },
  {
    name: '07-spider',
    level: 8,
    place: 'seed=12&branch=nest:2&god=1',
    go: [['stand', 'lord']],
    sec: 1.6,
    setup: [...lord, ['equip', 'R', 'bolt'], ['elem', 'R', 'fire']],
    target: 'lord',
    eye: { track: 0.3 },
  },
  {
    name: '08-levelup',
    place: 'seed=7&depth=3&god=1',
    sec: 4,
    setup: [
      clear,
      ['equip', 'R', 'rain'],
      ['elem', 'R', 'fire'],
      ['summon', 'g', { ahead: 7, as: 'g1' }],
      ['summon', 'g', { ahead: 7.5, spread: 0.5, as: 'g2' }],
      ['summon', 'k', { ahead: 8, spread: 0.5, as: 'k1' }],
    ],
    target: 'g1',
    eye: { track: 0.12 },
    events: [[0.1, 'strike', 'R']],
  },
  {
    name: '09-kraken',
    level: 9,
    place: 'seed=33&branch=sunken:2&god=1',
    go: [['stand', 'lord']],
    sec: 1.6,
    setup: [...lord, ['equip', 'R', 'beam'], ['elem', 'R', 'thunder']],
    target: 'lord',
    eye: { track: 0.3 },
  },
  {
    name: '10-town',
    level: 3,
    place: 'seed=33&depth=3&god=1',
    go: [
      ['inter', 'town'],
      ['stand', 'pool'],
    ],
    sec: 1,
    eye: { pan: 0.6 },
  },
].map((s) => ({ hide: [], ...s }));

const dragon = {
  place: 'seed=7&depth=11&god=1',
  sec: 1,
  setup: [clear, ['summon', 'D', { ahead: 9, as: 'dragon' }], ['hold', 'dragon', { face: 'player' }]],
  target: 'dragon',
};
const cam = (r, a, up) => ({ orbit: { r, a0: a, a1: a, up }, at: 'target' });
export const ART = [
  { ...dragon, name: 'art-wide', size: [1920, 1080], cam: cam(6.5, 8, 1.3) },
  { ...dragon, name: 'art-tall', size: [900, 1350], cam: cam(8.5, 8, 1.3) },
  { ...dragon, name: 'art-hero', size: [5600, 1240], cam: cam(7.5, 20, 1.5) },
];
