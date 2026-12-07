// 画面主题：渲染层唯一的取色来源。渲染代码禁止直接写十六进制颜色，一律引用 THEME。
// 风格：KayKit（圆润卡通，家具保留 KayKit 原贴图），见 docs/ART_STYLE.md。
// 这里的颜色只用于程序化几何体（墙、地板、门、灯笼、角色、地面标记），与 KayKit 贴图的暖棕 / 天蓝 / 明黄协调。

export interface Theme {
  // —— 房间 ——
  background: string;
  nightBackground: string;
  wall: string;
  floor: string;
  trim: string;
  door: string;
  doorKnob: string;
  switchPlate: string;
  switchKnob: string;
  /** 程序化家具三档（灯笼等） */
  furnitureLight: string;
  furnitureMid: string;
  furnitureDark: string;
  /** 关灯时世界颜色的乘数（压暗偏冷） */
  nightTint: [number, number, number];
  // —— 影子与角色 ——
  shadow: string;
  shadowDepleted: string;
  guardShadow: string;
  player: string;
  playerNight: string;
  eye: string;
  pupil: string;
  /** 关灯后主角外轮廓 */
  playerHalo: string;
  /** 墨团表面光泽 */
  playerSheen: string;
  guardBody: string;
  guardSkin: string;
  torchBody: string;
  torchOff: string;
  fragment: string;
  fragmentMark: string;
  // —— 光 ——
  light: string;
  lightNight: string;
  // —— 地面标记 ——
  target: string;
  locked: string;
  // —— 危险 ——
  danger: string;
  /** 调试专用 */
  debug: string;
  /** 灯光参数（照明用，不是可见颜色） */
  lighting: {
    sun: string;
    sunIntensity: [on: number, off: number];
    hemiSky: string;
    hemiSkyNight: string;
    hemiGround: string;
    hemiIntensity: [on: number, off: number];
    main: string;
    mainIntensity: number;
  };
}

export const THEME: Theme = {
  background: '#221E2E',
  nightBackground: '#17151F',
  // 法师卧室：偏紫的墙面，地板保持较亮的木色，保证影子对比度
  wall: '#8A7FB0',
  floor: '#CFA67C',
  trim: '#4E4370',
  door: '#6B4A35',
  doorKnob: '#F2C14E',
  switchPlate: '#FFF7EC',
  switchKnob: '#E38B5B',
  furnitureLight: '#FFF1DC',
  furnitureMid: '#D9956A',
  furnitureDark: '#8E5B3E',
  nightTint: [0.36, 0.38, 0.6],

  shadow: '#2B2540',
  shadowDepleted: '#B5A493',
  guardShadow: '#2B2540',
  player: '#1B1726',
  playerNight: '#1B1726',
  eye: '#FFFFFF',
  pupil: '#1B1726',
  playerHalo: '#B8A9FF',
  playerSheen: '#6E6390',
  guardBody: '#3D5A80',
  guardSkin: '#F2C9A0',
  torchBody: '#2B2D42',
  torchOff: '#5A6072',
  fragment: '#3B2F5C',
  fragmentMark: '#B9A8F0',

  light: '#FFF1C9',
  lightNight: '#FFE08A',
  target: '#FFE08A',
  locked: '#F4EDE4',
  danger: '#E2554F',
  debug: '#ff3fa4',

  lighting: {
    sun: '#fff6ea',
    sunIntensity: [2.0, 1.0],
    hemiSky: '#ffffff',
    hemiSkyNight: '#8E9AFF',
    hemiGround: '#b8977a',
    hemiIntensity: [1.5, 0.75],
    main: '#FFE2A8',
    mainIntensity: 1.4,
  },
};

/** 光的透明度规则：同一种光色，靠透明度区分强弱 */
export const LIGHT_ALPHA = {
  pane: 1,
  flashlight: 0.5,
  patch: 0.38,
  view: 0.1,
  viewSeen: 0.24,
} as const;
