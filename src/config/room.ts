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
    // —— A 初始区（前左）——
    { kind: 'toy', cx: 2.2, cz: 6.3, w: 0.35, d: 0.35, h: 0.3 },
    { kind: 'toy', cx: 3.9, cz: 6.7, w: 0.35, d: 0.35, h: 0.3 },
    { kind: 'book', cx: 1.2, cz: 7.2, w: 0.35, d: 0.28, h: 0.3 },
    { kind: 'cup', cx: 3.0, cz: 3.0, w: 0.26, d: 0.26, h: 0.35 },
    // —— 散落的小物件 ——
    { kind: 'toy', cx: 6.6, cz: 6.9, w: 0.35, d: 0.35, h: 0.3 },
    { kind: 'toy', cx: 7.0, cz: 2.6, w: 0.35, d: 0.35, h: 0.3 },
    { kind: 'book', cx: 6.6, cz: 4.6, w: 0.35, d: 0.28, h: 0.3 },
    { kind: 'cup', cx: 8.0, cz: 1.6, w: 0.26, d: 0.26, h: 0.35 },
    // —— 后墙书桌组 ——
    { kind: 'desk', cx: 2.1, cz: 0.55, w: 1.8, d: 0.9, h: 0.85 },
    { kind: 'chair', cx: 2.1, cz: 1.45, w: 0.6, d: 0.6, h: 1.0 },
    { kind: 'lamp', cx: 3.5, cz: 0.4, w: 0.45, d: 0.45, h: 1.6 },
    { kind: 'plant', cx: 0.45, cz: 2.6, w: 0.55, d: 0.55, h: 1.1 },
    // —— B 中央区 ——
    { kind: 'desk', cx: 5.0, cz: 4.0, w: 1.6, d: 0.9, h: 0.85 },
    { kind: 'chair', cx: 5.0, cz: 4.9, w: 0.6, d: 0.6, h: 1.0 },
    // —— C 大资源区 ——
    { kind: 'wardrobe', cx: 5.6, cz: 0.45, w: 1.6, d: 0.8, h: 2.2 },
    { kind: 'bed', cx: 9.0, cz: 5.9, w: 1.8, d: 2.6, h: 0.7 },
  ] as FurnitureDef[],
};
