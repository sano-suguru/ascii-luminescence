// 画面比較と乱数の検証で同じ構図を使う。体が切れず、画面の高さの6〜7割を占める倍率を選ぶ。
export const GALLERY_SPECIMENS = [
  { scene: 'gal-dragon', name: '竜', yaw: 0.6, pose: 'stand', zoom: 1.15 }, // 四つ足の大きな形・翼・頭
  { scene: 'gal-ogre', name: 'オーガ', yaw: 0.25, pose: 'walk', zoom: 2 }, // 人型の見た目（lookHumanoid・extraLook）と歩く足
  { scene: 'gal-lichking', name: '不死の王', yaw: 0.25, pose: 'stand', zoom: 1.7 }, // 主の形とまわりの粒子（lichAura）・冠の光
  { scene: 'gal-beast', name: '燃える鱗の竜（見本）', yaw: 0.6, pose: 'stand', zoom: 1.6 }, // 忘れられた獣の組み立て（buildForm）
];
