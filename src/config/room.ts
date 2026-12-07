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

/** 纯装饰（不碰撞、不产生玩法投影）：只放贴地或悬空的物件，避免出现“没有影子的实物” */
export interface DecorDef {
  /** 外部模型名；与 procedural 二选一 */
  model?: string;
  /** 程序化装饰 */
  procedural?: 'lantern';
  x: number;
  z: number;
  /** 底面高度 */
  y?: number;
  scale: number;
  yaw?: number;
  /** 压扁到指定高度（地毯：低于所有地面投影层） */
  flattenTo?: number;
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
  furniture: [
    // 模型：KayKit（CC0）。尺寸 = 模型包围盒 × 统一缩放，模型会精确填满这个盒子。
    // —— A 初始区（前左）——
    { kind: 'toy', cx: 2.2, cz: 6.3, w: 0.39, d: 0.3, h: 0.12, model: 'furniture/pillow_A' },
    { kind: 'toy', cx: 3.9, cz: 6.7, w: 0.39, d: 0.3, h: 0.12, model: 'furniture/pillow_B' },
    { kind: 'book', cx: 1.2, cz: 7.2, w: 0.35, d: 0.16, h: 0.23, model: 'furniture/book_set' },
    { kind: 'cup', cx: 3.0, cz: 3.0, w: 0.28, d: 0.28, h: 0.28, model: 'restaurant/jar_A_small' },
    // —— 散落的小物件 ——
    { kind: 'toy', cx: 6.6, cz: 6.9, w: 0.39, d: 0.3, h: 0.12, model: 'furniture/pillow_B' },
    { kind: 'toy', cx: 7.0, cz: 2.6, w: 0.39, d: 0.3, h: 0.12, model: 'furniture/pillow_A' },
    { kind: 'book', cx: 6.6, cz: 4.6, w: 0.16, d: 0.35, h: 0.23, model: 'furniture/book_set', yaw: 90 },
    { kind: 'cup', cx: 8.0, cz: 1.6, w: 0.28, d: 0.28, h: 0.28, model: 'restaurant/jar_A_small' },
    // —— 后墙书桌组 ——
    { kind: 'desk', cx: 2.1, cz: 0.6, w: 1.6, d: 1.07, h: 0.8, model: 'furniture/table_medium_long' },
    { kind: 'chair', cx: 2.1, cz: 1.55, w: 0.53, d: 0.59, h: 0.88, model: 'furniture/chair_A_wood', yaw: 180 },
    { kind: 'lamp', cx: 3.5, cz: 0.4, w: 0.6, d: 0.6, h: 1.51, model: 'furniture/lamp_standing' },
    { kind: 'plant', cx: 0.5, cz: 2.6, w: 0.62, d: 0.59, h: 0.58, model: 'furniture/cactus_medium_A' },
    // —— B 中央区 ——
    { kind: 'desk', cx: 5.0, cz: 4.0, w: 1.4, d: 1.4, h: 0.7, model: 'furniture/table_medium' },
    { kind: 'chair', cx: 5.0, cz: 5.05, w: 0.53, d: 0.59, h: 0.88, model: 'furniture/chair_A_wood', yaw: 180 },
    // —— C 大资源区 ——
    { kind: 'wardrobe', cx: 5.6, cz: 0.45, w: 1.63, d: 0.8, h: 1.46, model: 'furniture/cabinet_medium_decorated' },
    { kind: 'bed', cx: 9.0, cz: 5.9, w: 1.38, d: 2.58, h: 0.86, model: 'furniture/bed_single_A' },
  ] as FurnitureDef[],

  decor: [
    { model: 'furniture/rug_rectangle_A', x: 5.0, z: 4.3, scale: 0.95, flattenTo: 0.008 },
    { model: 'furniture/rug_oval_A', x: 2.7, z: 6.5, scale: 0.65, flattenTo: 0.008 },
    // 挂画（贴墙，不产生地面投影）
    { model: 'furniture/pictureframe_large_A', x: 2.1, z: 0.06, y: 1.35, scale: 0.6 },
    { model: 'furniture/pictureframe_medium', x: 0.06, z: 6.2, y: 1.2, scale: 0.6, yaw: 90 },
    // 主灯：后墙两盏挂灯（开关控制）
    { model: 'halloween/lantern_hanging', x: 1.0, z: 0.25, y: 1.45, scale: 0.6 },
    { model: 'halloween/lantern_hanging', x: 4.2, z: 0.25, y: 1.45, scale: 0.6 },
  ] as DecorDef[],
};
