// 画面主题：渲染层唯一的取色来源（docs/ART_STYLE_INK.md 第 1 节）。
// 渲染代码禁止直接写十六进制颜色，一律引用 THEME。
// INK = 墨水剪纸（默认）；CLASSIC = 原 Kenney 配色（?style=classic 对比用）。

import { PALETTE } from './palette';
import { INK } from './style';

export interface Theme {
  // —— 世界：纸 ——
  background: string;
  nightBackground: string;
  wall: string;
  floor: string;
  trim: string;
  door: string;
  doorKnob: string;
  switchPlate: string;
  switchKnob: string;
  /** 家具三档 */
  furnitureLight: string;
  furnitureMid: string;
  furnitureDark: string;
  /** 关灯时世界颜色的乘数（压暗偏冷） */
  nightTint: [number, number, number];
  // —— 墨 ——
  line: string;
  shadow: string;
  shadowDepleted: string;
  guardShadow: string;
  player: string;
  playerNight: string;
  eye: string;
  pupil: string;
  /** 关灯后主角外轮廓 */
  playerHalo: string;
  guardBody: string;
  guardSkin: string;
  torchBody: string;
  torchOff: string;
  fragment: string;
  fragmentMark: string;
  // —— 光 ——
  light: string;
  lightNight: string;
  // —— 标记 ——
  target: string;
  locked: string;
  // —— 朱砂（危险） ——
  danger: string;
  /** 调试专用，不受色板约束 */
  debug: string;
  /** Kenney 模型材质名 → 颜色 */
  modelMaterials: Record<string, string>;
  /** 灯光参数（照明用，不是可见颜色）；k = 关灯程度 0..1 */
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

/** 墨水剪纸色板（与文档一致） */
export const INK_COLORS = {
  paperLight: '#F3ECDD',
  paperWall: '#EFE6D3',
  paperBg: '#E6DCC6',
  paperFloor: '#DDCFB3',
  paperMid: '#D2C2A3',
  paperDark: '#B3A07E',
  inkDeep: '#15131B',
  inkLine: '#211D29',
  inkWash: '#1E1B26',
  lightWarm: '#FFF6DC',
  cinnabar: '#B5523B',
  nightBg: '#23212F',
} as const;

const C = INK_COLORS;

const INK_THEME: Theme = {
  background: C.paperBg,
  nightBackground: C.nightBg,
  wall: C.paperWall,
  floor: C.paperFloor,
  trim: C.paperDark,
  door: C.paperDark,
  doorKnob: C.paperMid,
  switchPlate: C.paperLight,
  switchKnob: C.paperDark,
  furnitureLight: C.paperLight,
  furnitureMid: C.paperMid,
  furnitureDark: C.paperDark,
  nightTint: [0.42, 0.42, 0.55],
  line: C.inkLine,
  shadow: C.inkWash,
  shadowDepleted: C.paperDark,
  guardShadow: C.inkWash,
  player: C.inkDeep,
  playerNight: C.inkDeep,
  eye: C.paperLight,
  pupil: C.inkDeep,
  playerHalo: C.paperMid,
  guardBody: C.inkDeep,
  guardSkin: C.inkDeep,
  torchBody: C.inkDeep,
  torchOff: C.inkLine,
  fragment: C.inkDeep,
  fragmentMark: C.paperLight,
  light: C.lightWarm,
  lightNight: C.lightWarm,
  target: C.lightWarm,
  locked: C.inkLine,
  danger: C.cinnabar,
  debug: '#ff3fa4',
  // 墨水风格只用三档纸色；灯罩用光色
  modelMaterials: {
    wood: C.paperMid,
    woodDark: C.paperDark,
    carpet: C.paperDark,
    carpetDarker: C.paperMid,
    carpetWhite: C.paperLight,
    metal: C.paperLight,
    metalMedium: C.paperMid,
    metalDark: C.paperDark,
    fur: C.paperMid,
    plant: C.paperDark,
    lamp: C.lightWarm,
  },
  // 纸要显出纸本身的颜色：中性偏暖的白光、低强度，避免平涂材质饱和发黄
  lighting: {
    sun: '#fff7ea',
    sunIntensity: [1.35, 0.75],
    hemiSky: '#ffffff',
    hemiSkyNight: '#9aa0d8',
    hemiGround: '#c9bda6',
    hemiIntensity: [1.25, 0.7],
    main: '#fff3dc',
    mainIntensity: 0.8,
  },
};

const CLASSIC_THEME: Theme = {
  background: PALETTE.background,
  nightBackground: PALETTE.background,
  wall: PALETTE.on.wall,
  floor: PALETTE.on.floor,
  trim: '#d4c4a8',
  door: '#7d5c4b',
  doorKnob: '#E2C46E',
  switchPlate: '#F4EEE2',
  switchKnob: '#9a8f7e',
  furnitureLight: '#C49A7E',
  furnitureMid: PALETTE.on.furniture,
  furnitureDark: '#8A6352',
  nightTint: [0.42, 0.42, 0.55],
  line: '#211D29',
  shadow: PALETTE.shadow,
  shadowDepleted: PALETTE.shadowDepleted,
  guardShadow: PALETTE.guardShadow,
  player: PALETTE.on.player,
  playerNight: PALETTE.off.player,
  eye: '#EDE8F4',
  pupil: '#131219',
  playerHalo: '#8f88b8',
  guardBody: '#4f5d7a',
  guardSkin: '#e3c4a0',
  torchBody: '#2b2b33',
  torchOff: '#555555',
  fragment: PALETTE.fragment,
  fragmentMark: PALETTE.fragmentOutline,
  light: PALETTE.on.light,
  lightNight: PALETTE.off.light,
  target: PALETTE.targetOutline,
  locked: PALETTE.lockedOutline,
  danger: PALETTE.danger,
  debug: PALETTE.debug,
  modelMaterials: {
    wood: '#B98A62',
    woodDark: '#8A6352',
    carpet: '#C46A5C',
    carpetDarker: '#8E4A42',
    carpetWhite: '#EDE6DA',
    metal: '#BCC4C6',
    metalMedium: '#6F7C80',
    metalDark: '#4E585C',
    fur: '#A8754C',
    plant: '#6FA27A',
    lamp: '#FFF0B3',
  },
  lighting: {
    sun: PALETTE.on.light,
    sunIntensity: [2.2, 1.2],
    hemiSky: '#fff6e8',
    hemiSkyNight: '#9aa0d8',
    hemiGround: '#6d5c52',
    hemiIntensity: [1.6, 0.8],
    main: '#FFD9A0',
    mainIntensity: 2.5,
  },
};

/** 经典风格里墙、地、家具的关灯颜色（墨水风格统一用 nightTint 乘数） */
export const CLASSIC_NIGHT: Record<string, string> = {
  [PALETTE.on.wall.toLowerCase()]: PALETTE.off.wall,
  [PALETTE.on.floor.toLowerCase()]: PALETTE.off.floor,
  [PALETTE.on.furniture.toLowerCase()]: PALETTE.off.furniture,
};

export const THEME: Theme = INK ? INK_THEME : CLASSIC_THEME;

/** 光的透明度规则：同一种光色，靠透明度区分强弱 */
export const LIGHT_ALPHA = {
  pane: 1,
  flashlight: 0.55,
  patch: 0.4,
  view: 0.1,
  viewSeen: 0.22,
} as const;
