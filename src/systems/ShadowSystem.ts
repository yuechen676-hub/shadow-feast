// 由包围盒 + 太阳方向计算地面投影多边形，L = H / tan(θ)，裁剪到房间边界。
// 家具投影、守卫投影、窗户亮斑都用同一公式；多边形同时用于渲染与判定（不读 GPU 阴影贴图）。

import { BALANCE } from '../config/balance';
import { ROOM, type FurnitureDef } from '../config/room';
import type { GameState, SunState } from '../core/GameState';
import { clipPolygonToAABB, convexHull, degToRad, type AABB, type Vec2 } from '../core/math';

const ROOM_BOUNDS: AABB = { minX: 0, minZ: 0, maxX: ROOM.width, maxZ: ROOM.depth };

/** 每单位高度的投影偏移（太阳水平方向的反方向） */
export function shadowOffsetPerHeight(sun: SunState): Vec2 {
  const len = 1 / Math.tan(degToRad(sun.elevation));
  const az = degToRad(sun.azimuth);
  return { x: -Math.cos(az) * len, z: -Math.sin(az) * len };
}

export function computeBoxShadow(cx: number, cz: number, w: number, d: number, h: number, sun: SunState): Vec2[] {
  const hw = w / 2;
  const hd = d / 2;
  const base: Vec2[] = [
    { x: cx - hw, z: cz - hd },
    { x: cx + hw, z: cz - hd },
    { x: cx + hw, z: cz + hd },
    { x: cx - hw, z: cz + hd },
  ];
  const off = shadowOffsetPerHeight(sun);
  const top = base.map((p) => ({ x: p.x + off.x * h, z: p.z + off.z * h }));
  return clipPolygonToAABB(convexHull(base.concat(top)), ROOM_BOUNDS);
}

export function computeShadowPolygon(def: FurnitureDef, sun: SunState): Vec2[] {
  return computeBoxShadow(def.cx, def.cz, def.w, def.d, def.h, sun);
}

/** 后墙（z=0）窗框四角沿阳光方向投到地面 */
export function computeWindowPatch(sun: SunState): Vec2[] {
  const w = ROOM.window;
  const off = shadowOffsetPerHeight(sun);
  const pts: Vec2[] = [];
  for (const x of [w.x0, w.x1]) for (const y of [w.y0, w.y1]) pts.push({ x: x + off.x * y, z: off.z * y });
  return clipPolygonToAABB(convexHull(pts), ROOM_BOUNDS);
}

export function updateShadows(s: GameState): void {
  for (const r of s.resources) r.polygon = computeShadowPolygon(r.def, s.sun);
  const g = BALANCE.guard;
  s.guardShadow = computeBoxShadow(s.guard.pos.x, s.guard.pos.z, g.radius * 2, g.radius * 2, g.height, s.sun);
  s.windowPatch = computeWindowPatch(s.sun);
}
