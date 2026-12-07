// 屏幕方向移动（斜向归一化）+ 房间边界与实体家具碰撞。

import { BALANCE, STAGES } from '../config/balance';
import { ROOM } from '../config/room';
import type { GameState } from '../core/GameState';
import { clamp, resolveCircleAABB, type Vec2 } from '../core/math';

export interface MoveInput {
  axis(): { x: number; y: number };
}

export interface GroundBasis {
  /** 屏幕“上”对应的地面方向 */
  forward: Vec2;
  /** 屏幕“右”对应的地面方向 */
  right: Vec2;
}

export function updateMovement(s: GameState, input: MoveInput, dt: number, basis: GroundBasis): void {
  const p = s.player;
  const a = input.axis();
  let dx = basis.right.x * a.x + basis.forward.x * a.y;
  let dz = basis.right.z * a.x + basis.forward.z * a.y;
  const len = Math.hypot(dx, dz);
  p.moving = len > 0;
  if (len > 0) {
    dx /= len;
    dz /= len;
    p.facing = { x: dx, z: dz };
    const absorbing = s.absorb.activeId !== null || s.absorb.guardActive;
    const speed = BALANCE.player.baseSpeed * STAGES[p.stage].speed * (absorbing ? BALANCE.player.absorbMoveMul : 1);
    p.pos.x += dx * speed * dt;
    p.pos.z += dz * speed * dt;
  }
  resolveCollisions(s);
}

/** 体型增长后也需要调用，防止嵌入家具 */
export function resolveCollisions(s: GameState): void {
  const p = s.player;
  const r = p.radius;
  for (let iter = 0; iter < 3; iter++) {
    for (const res of s.resources) {
      if (res.solid) resolveCircleAABB(p.pos, r, res.aabb);
    }
    p.pos.x = clamp(p.pos.x, r, ROOM.width - r);
    p.pos.z = clamp(p.pos.z, r, ROOM.depth - r);
  }
}
