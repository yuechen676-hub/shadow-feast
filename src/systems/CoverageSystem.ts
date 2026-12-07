// “阴影内”判定与房间阴影占比。
// 规则：主灯关闭后整个房间都算阴影内；开灯时阴影 = 物理投影并集减去窗户亮斑。
// 阴影占比越大守卫越快（见 BALANCE.guard.shadowSpeed）。

import { BALANCE } from '../config/balance';
import { ROOM } from '../config/room';
import type { GameState, ResourceState } from '../core/GameState';
import { pointInPolygon, type Vec2 } from '../core/math';

const castsShadow = (r: ResourceState) => r.polygon.length >= 3 && (r.kind !== 'fragment' || r.remaining > 0);

export function isInPatch(s: GameState, p: Vec2): boolean {
  return s.windowPatch.length >= 3 && pointInPolygon(p, s.windowPatch);
}

export function isPointInShadow(s: GameState, p: Vec2): boolean {
  if (!s.lightsOn) return true;
  if (isInPatch(s, p)) return false;
  for (const r of s.resources) if (castsShadow(r) && pointInPolygon(p, r.polygon)) return true;
  return false;
}

/** 网格采样估算阴影面积占比 */
export function measureShadowFraction(s: GameState): number {
  if (!s.lightsOn) return 1;
  const step = BALANCE.shadowCoverage.sampleStep;
  const casters = s.resources.filter(castsShadow);
  let hit = 0;
  let total = 0;
  for (let x = step / 2; x < ROOM.width; x += step) {
    for (let z = step / 2; z < ROOM.depth; z += step) {
      total++;
      const p = { x, z };
      if (isInPatch(s, p)) continue;
      for (const r of casters) {
        if (pointInPolygon(p, r.polygon)) {
          hit++;
          break;
        }
      }
    }
  }
  return total > 0 ? hit / total : 0;
}

export function updateCoverage(s: GameState, dt: number, force = false): void {
  s.playerInShadow = isPointInShadow(s, s.player.pos);
  if (!s.lightsOn) {
    s.shadowFraction = 1;
    s.coverageTimer = 0; // 开灯后立即重新采样
    return;
  }
  s.coverageTimer -= dt;
  if (s.coverageTimer > 0 && !force) return;
  s.coverageTimer = BALANCE.shadowCoverage.interval;
  s.shadowFraction = measureShadowFraction(s);
}
