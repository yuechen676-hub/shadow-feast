// 房间布局：10×8 逻辑单位，XZ 平面。后墙位于 z=0（含窗户与开关），左墙位于 x=0（含出口）。
// 相机从 +X+Z 方向俯视，因此 z=8 / x=10 两侧为开放面，不设高墙。

import type { ResourceKind } from './balance';
import type { Vec2 } from '../core/math';

export interface FurnitureDef {
  kind: ResourceKind;
  /** 包围盒中心 */
  cx: number;
  cz: number;
  /** X 方向宽度 */
  w: number;
  /** Z 方向深度 */
  d: number;
  /** 高度（决定投影长度） */
  h: number;
  /** 外部模型名（public/models/kenney/<model>.glb）；缺省或加载失败时用程序化几何体 */
  model?: string;
  /** 模型绕 Y 轴旋转（度） */
  yaw?: number;
}

/**
 * 纯装饰（不碰撞、不产生玩法投影）：贴地（地毯）、贴墙（挂画、置物架、挂灯）、
 * 以及摆在家具顶面上的小物件（高度很小，影子落在家具表面上，可忽略）。
 */
export interface DecorDef {
  /** 外部模型名；与 procedural 二选一 */
  model?: string;
  /** 程序化装饰：lantern 纸灯笼；wizardHat 从法师模型复制的巫师帽 */
  procedural?: 'lantern' | 'wizardHat';
  x: number;
  z: number;
  /** 底面高度 */
  y?: number;
  scale: number;
  yaw?: number;
  /** 压扁到指定高度（地毯：低于所有地面投影层） */
  flattenTo?: number;
  /** 绕 X 轴倾倒（度），例如让竖立的书平躺 */
  tilt?: number;
}

export const ROOM = {
  width: 10,
  depth: 8,
  wallHeight: 2.6,

  spawn: { x: 3.0, z: 7.1 } as Vec2,

  /** 后墙窗户（x 范围，y 范围）；阳光穿过窗户在地面形成移动的亮斑 */
  window: { x0: 6.6, x1: 8.4, y0: 0.8, y1: 2.2 },
  /** D 开关区：远离出生点，挂在后墙 */
  lightSwitch: { x: 9.2, z: 0.5 } as Vec2,
  /** E 出口：左墙上的门，与开关分离 */
  exit: { x: 0.3, z: 4.7 } as Vec2,

  /** 守卫预设巡逻点；猎杀模式也用它们作为搜索点 */
  patrol: [
    { x: 7.0, z: 2.6 },
    { x: 3.2, z: 2.3 },
    { x: 2.0, z: 5.0 },
    { x: 6.5, z: 6.2 },
  ] as Vec2[],

  // 资源配置：Lv.1 共 64 点，Lv.2 共 55 点，Lv.3 共 55 点（GDD 第03节）。
  // 数组下标即资源固定 ID（同距排序用）。
  // 布局按生活场景分区：书桌角（左后）/ 阅读角（左前）/ 餐桌（中央）/ 卧室角（右）。
  // 尺寸 = KayKit 模型包围盒 × 统一缩放，模型精确填满这个盒子。
  // 前 16 项是可吞噬资源（下标即固定 ID，顺序不可改）；之后的 prop 是不可吞噬的装饰家具。
  furniture: [
    // —— 散落的小物件 ——
    { kind: 'toy', cx: 2.3, cz: 6.2, w: 0.39, d: 0.3, h: 0.12, model: 'furniture/pillow_A', yaw: 25 },
    { kind: 'toy', cx: 3.3, cz: 6.85, w: 0.39, d: 0.3, h: 0.12, model: 'furniture/pillow_B', yaw: -40 },
    { kind: 'book', cx: 1.75, cz: 5.5, w: 0.13, d: 0.19, h: 0.26, model: 'adventurers/spellbook_closed', yaw: 15 },
    { kind: 'cup', cx: 2.8, cz: 1.75, w: 0.2, d: 0.2, h: 0.48, model: 'dungeon/bottle_A_labeled_green.glb' },
    { kind: 'toy', cx: 7.75, cz: 7.3, w: 0.39, d: 0.3, h: 0.12, model: 'furniture/pillow_B', yaw: 60 },
    { kind: 'toy', cx: 7.2, cz: 2.75, w: 0.39, d: 0.3, h: 0.12, model: 'furniture/pillow_A', yaw: 10 },
    { kind: 'book', cx: 6.35, cz: 4.45, w: 0.16, d: 0.35, h: 0.23, model: 'furniture/book_set', yaw: 80 },
    { kind: 'cup', cx: 3.95, cz: 3.6, w: 0.26, d: 0.26, h: 0.42, model: 'dungeon/bottle_B_green.glb' },
    // —— 书桌角 ——
    { kind: 'desk', cx: 2.1, cz: 0.6, w: 1.6, d: 1.07, h: 0.8, model: 'furniture/table_medium_long' },
    { kind: 'chair', cx: 2.05, cz: 1.6, w: 0.53, d: 0.59, h: 0.88, model: 'furniture/chair_A_wood', yaw: 168 },
    { kind: 'lamp', cx: 3.45, cz: 0.42, w: 0.6, d: 0.6, h: 1.51, model: 'furniture/lamp_standing' },
    { kind: 'plant', cx: 0.5, cz: 0.5, w: 0.62, d: 0.59, h: 0.58, model: 'furniture/cactus_medium_A' },
    // —— 餐桌 ——
    { kind: 'desk', cx: 5.0, cz: 4.0, w: 1.4, d: 1.4, h: 0.7, model: 'furniture/table_medium' },
    { kind: 'chair', cx: 5.15, cz: 5.05, w: 0.53, d: 0.59, h: 0.88, model: 'furniture/chair_A_wood', yaw: 195 },
    // —— 大件 ——
    { kind: 'wardrobe', cx: 5.6, cz: 0.45, w: 1.63, d: 0.8, h: 1.46, model: 'furniture/cabinet_medium_decorated' },
    { kind: 'bed', cx: 9.0, cz: 5.9, w: 1.38, d: 2.58, h: 0.86, model: 'furniture/bed_single_A' },

    // —— 装饰家具（不可吞噬，可藏身）——
    { kind: 'prop', cx: 4.85, cz: 2.95, w: 0.53, d: 0.59, h: 0.88, model: 'furniture/chair_A_wood', yaw: 8 },
    { kind: 'prop', cx: 1.0, cz: 6.4, w: 0.88, d: 0.99, h: 0.67, model: 'furniture/armchair_pillows', yaw: 90 },
    { kind: 'prop', cx: 7.75, cz: 4.95, w: 0.52, d: 0.55, h: 0.81, model: 'furniture/cabinet_small_decorated' },
    // 法师卧室：窗前的炼药锅、床尾的三联蜡烛
    { kind: 'prop', cx: 8.3, cz: 2.2, w: 1.0, d: 0.6, h: 0.38, model: 'restaurant/pot_large' },
    { kind: 'prop', cx: 6.9, cz: 7.55, w: 0.23, d: 0.18, h: 0.39, model: 'halloween/candle_triple' },
    // 床尾的法师木箱
    { kind: 'prop', cx: 9.0, cz: 7.6, w: 0.68, d: 0.59, h: 0.45, model: 'dungeon/trunk_large_A.glb' },
  ] as FurnitureDef[],

  decor: [
    { model: 'furniture/rug_rectangle_A', x: 5.0, z: 4.0, scale: 0.95, flattenTo: 0.008 },
    { model: 'furniture/rug_oval_A', x: 2.6, z: 6.45, scale: 0.62, flattenTo: 0.008 },
    // 墙面（贴墙，不产生地面投影）
    { model: 'furniture/pictureframe_large_A', x: 2.1, z: 0.06, y: 1.35, scale: 0.6 },
    { model: 'furniture/pictureframe_medium', x: 0.06, z: 6.4, y: 1.3, scale: 0.6, yaw: 90 },
    { model: 'furniture/shelf_B_large_decorated', x: 0.14, z: 2.4, y: 1.45, scale: 0.55, yaw: 90 },
    // 法师卧室：施法桌（魔法书平躺、蜡烛、药水瓶）
    { model: 'adventurers/spellbook_open', x: 1.8, z: 0.55, y: 0.8, scale: 0.55, tilt: -90 },
    { model: 'halloween/candle', x: 2.65, z: 0.35, y: 0.8, scale: 0.45 },
    { model: 'dungeon/bottle_C_brown.glb', x: 1.35, z: 0.3, y: 0.8, scale: 0.35 },
    // 中央桌：融化的蜡烛、一杯饮料
    { model: 'halloween/candle_melted', x: 5.3, z: 3.75, y: 0.7, scale: 0.55 },
    { model: 'adventurers/mug_full', x: 4.7, z: 4.2, y: 0.7, scale: 0.5 },
    { model: 'adventurers/spellbook_closed', x: 4.75, z: 3.7, y: 0.7, scale: 0.5, yaw: 30, tilt: -90 },
    // 柜子上方的药水架
    { model: 'furniture/shelf_A_big', x: 5.6, z: 0.13, y: 1.72, scale: 0.6 },
    { model: 'dungeon/bottle_A_green.glb', x: 5.2, z: 0.16, y: 1.76, scale: 0.45 },
    { model: 'dungeon/bottle_A_labeled_green.glb', x: 5.95, z: 0.16, y: 1.76, scale: 0.45 },
    { model: 'halloween/candle', x: 5.6, z: 0.16, y: 1.76, scale: 0.4 },
    // 法师丢在床上的备用巫师帽
    { procedural: 'wizardHat', x: 9.05, z: 6.35, y: 0.42, scale: 0.78, yaw: -30 },
    // 纹章旗帜、蜡烛墙架、钥匙串
    { model: 'dungeon/banner_patternA_blue.glb', x: 3.25, z: 0.09, y: 0.95, scale: 0.45 },
    { model: 'dungeon/banner_thin_blue.glb', x: 0.09, z: 3.45, y: 0.95, scale: 0.45, yaw: 90 },
    { model: 'dungeon/banner_thin_blue.glb', x: 0.09, z: 7.4, y: 0.95, scale: 0.45, yaw: 90 },
    { model: 'dungeon/shelf_small_candles.glb', x: 9.5, z: 0.13, y: 1.7, scale: 0.5 },
    { model: 'dungeon/keyring_hanging.glb', x: 0.09, z: 5.5, y: 1.05, scale: 0.4, yaw: 90 },
    // 主灯：后墙两盏挂灯（开关控制）
    { model: 'halloween/lantern_hanging', x: 1.0, z: 0.25, y: 1.45, scale: 0.6 },
    { model: 'halloween/lantern_hanging', x: 4.3, z: 0.25, y: 1.45, scale: 0.6 },
  ] as DecorDef[],
};
