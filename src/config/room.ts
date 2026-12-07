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
    // 尺寸 = Kenney 模型包围盒 × 缩放（统一 ~2–2.4 倍；衣柜、床在宽度上略拉伸）。
    // —— A 初始区（前左）——
    { kind: 'toy', cx: 2.2, cz: 6.3, w: 0.35, d: 0.22, h: 0.41, model: 'bear', yaw: 20 },
    { kind: 'toy', cx: 3.9, cz: 6.7, w: 0.35, d: 0.22, h: 0.41, model: 'bear', yaw: -15 },
    { kind: 'book', cx: 1.2, cz: 7.2, w: 0.36, d: 0.23, h: 0.25, model: 'books' },
    { kind: 'cup', cx: 3.0, cz: 3.0, w: 0.26, d: 0.26, h: 0.35 },
    // —— 散落的小物件 ——
    { kind: 'toy', cx: 6.6, cz: 6.9, w: 0.35, d: 0.22, h: 0.41, model: 'bear', yaw: 0 },
    { kind: 'toy', cx: 7.0, cz: 2.6, w: 0.35, d: 0.22, h: 0.41, model: 'bear', yaw: 30 },
    { kind: 'book', cx: 6.6, cz: 4.6, w: 0.36, d: 0.23, h: 0.25, model: 'books', yaw: 70 },
    { kind: 'cup', cx: 8.0, cz: 1.6, w: 0.26, d: 0.26, h: 0.35 },
    // —— 后墙书桌组 ——
    { kind: 'desk', cx: 2.1, cz: 0.5, w: 1.76, d: 0.94, h: 0.92, model: 'desk' },
    // 办公椅的轮子和细杆不符合剪纸“最小细节”约定，换成敦实的木椅
    { kind: 'chair', cx: 2.1, cz: 1.45, w: 0.52, d: 0.52, h: 1.22, model: 'chair' },
    // 落地灯：程序化粗壮造型（Kenney 灯杆过细）
    { kind: 'lamp', cx: 3.5, cz: 0.4, w: 0.42, d: 0.42, h: 1.63 },
    { kind: 'plant', cx: 0.45, cz: 2.6, w: 0.38, d: 0.43, h: 1.18, model: 'pottedPlant' },
    // —— B 中央区 ——
    { kind: 'desk', cx: 5.0, cz: 4.0, w: 1.68, d: 0.89, h: 0.65, model: 'table' },
    { kind: 'chair', cx: 5.0, cz: 4.9, w: 0.44, d: 0.44, h: 1.03, model: 'chair' },
    // —— C 大资源区 ——
    { kind: 'wardrobe', cx: 5.6, cz: 0.4, w: 1.6, d: 0.65, h: 2.21, model: 'bookcaseClosedDoors' },
    { kind: 'bed', cx: 9.0, cz: 5.9, w: 1.71, d: 2.59, h: 0.75, model: 'bedSingle' },
  ] as FurnitureDef[],

  decor: [
    { model: 'rugRectangle', x: 5.0, z: 4.4, scale: 2.2, flattenTo: 0.008 },
    { model: 'rugRound', x: 2.7, z: 6.5, scale: 1.9, flattenTo: 0.008 },
    // 主灯：后墙两盏纸灯笼（开关控制的就是它们；吊灯在等距视角下像落在地上，故不用）
    { procedural: 'lantern', x: 1.0, z: 0.13, y: 1.55, scale: 1 },
    { procedural: 'lantern', x: 4.0, z: 0.13, y: 1.55, scale: 1 },
  ] as DecorDef[],
};
