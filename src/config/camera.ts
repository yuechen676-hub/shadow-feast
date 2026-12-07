// 固定正交等距相机方向。移动的“屏幕方向”由它推导，逻辑与渲染共用。

import type { GroundBasis } from '../systems/MovementSystem';

/** 从房间中心指向相机的方向（未归一化） */
export const CAMERA_DIR = { x: 1, y: 1.15, z: 1 } as const;

function computeBasis(): GroundBasis {
  // 屏幕“上” = 视线方向在地面的投影
  const len = Math.hypot(CAMERA_DIR.x, CAMERA_DIR.z);
  const forward = { x: -CAMERA_DIR.x / len, z: -CAMERA_DIR.z / len };
  return { forward, right: { x: -forward.z, z: forward.x } };
}

export const GROUND_BASIS: GroundBasis = computeBasis();
