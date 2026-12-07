// 吞噬：目标选择、长按吸收、能量逐帧转移。
// 开灯：选最近的有效投影（同距按 ID）；在投影内或距边缘 < 触及距离；满足阶段、剩余 > 0、不隔实体家具。
// 关灯（V0.5）：无视阶段要求，其余规则相同（单目标）。
// 站在窗户亮斑里不能吸收。
// 终局（永夜）：Lv.3 + 不在手电光里 + 触及守卫投影 → 吞噬守卫（优先于普通资源）；中断后进度缓慢回落。
// 按下时有高亮目标才开始；松开 / 失效 / 耗尽 / 开关灯切换即中断。

import { BALANCE, STAGES } from '../config/balance';
import type { AbsorbStopReason, EventBus } from '../core/EventBus';
import type { GameState, ResourceState } from '../core/GameState';
import { distanceToPolygon, segmentIntersectsAABB, type Vec2 } from '../core/math';
import { isInPatch } from './CoverageSystem';

export interface AbsorbInput {
  mouseHeld: boolean;
  mousePressed: boolean;
}

export function absorbReach(s: GameState): number {
  const p = s.player;
  return p.radius + BALANCE.player.absorbRadius * STAGES[p.stage].range;
}

function isBlocked(s: GameState, from: Vec2, to: Vec2, ignoreId: number): boolean {
  for (const r of s.resources) {
    if (!r.solid || r.id === ignoreId) continue;
    if (segmentIntersectsAABB(from, to, r.aabb)) return true;
  }
  return false;
}

export function canDrainGuard(s: GameState, reach: number): boolean {
  if (!s.final.active || s.lightsOn || s.player.stage < 3 || s.guard.playerInFlash) return false;
  if (s.guardShadow.length < 3) return false;
  const { dist, point } = distanceToPolygon(s.player.pos, s.guardShadow);
  return dist <= reach && (dist === 0 || !isBlocked(s, s.player.pos, point, -1));
}

export class AbsorptionSystem {
  constructor(private readonly bus: EventBus) {}

  update(s: GameState, input: AbsorbInput, dt: number): void {
    const p = s.player;
    const a = s.absorb;
    const dark = !s.lightsOn;

    if (a.dark !== dark) {
      this.stop(s, 'modeChanged');
      a.dark = dark;
    }

    const reach = absorbReach(s);
    a.reach = reach;
    a.inPatch = isInPatch(s, p.pos);

    let best: ResourceState | null = null;
    let bestDist = Infinity;
    const valid = new Set<number>();
    const locked: number[] = [];

    if (!a.inPatch) {
      for (const r of s.resources) {
        if (r.remaining <= 0 || r.polygon.length < 3) continue;
        const { dist, point } = distanceToPolygon(p.pos, r.polygon);
        if (dist > reach) continue;
        if (dist > 0 && isBlocked(s, p.pos, point, r.id)) continue;
        if (!dark && r.stageReq > p.stage) {
          locked.push(r.id);
          continue;
        }
        valid.add(r.id);
        // 按 ID 升序遍历，严格小于保证同距取较小 ID
        if (dist < bestDist - 1e-6) {
          best = r;
          bestDist = dist;
        }
      }
    }
    a.guardCandidate = !a.inPatch && canDrainGuard(s, reach);
    a.candidateId = a.guardCandidate ? null : (best?.id ?? null);
    a.lockedNearby = locked;

    // 进行中的吸收：检查中断条件
    if (a.guardActive) {
      if (!input.mouseHeld) this.stop(s, 'released');
      else if (!a.guardCandidate) this.stop(s, 'invalid');
    } else if (a.activeId !== null) {
      if (!input.mouseHeld) this.stop(s, 'released');
      else if (!valid.has(a.activeId)) this.stop(s, 'invalid');
    }

    // 开始新的吸收：必须在按下瞬间已有高亮目标
    if (!a.guardActive && a.activeId === null && input.mousePressed) {
      if (a.guardCandidate) {
        a.guardActive = true;
        this.bus.emit('absorbStart', { ids: [-1] });
      } else if (best) {
        a.activeId = best.id;
        this.bus.emit('absorbStart', { ids: [best.id] });
      }
    }

    if (a.guardActive) {
      s.final.drain += dt;
      return;
    }
    if (a.activeId === null) return;

    const r = s.resources[a.activeId];
    const amount = Math.min(r.rate * dt, r.remaining);
    r.remaining -= amount;
    p.growth += amount;
    if (r.remaining <= 1e-6) {
      r.remaining = 0;
      this.bus.emit('resourceDepleted', { id: r.id });
      a.activeId = null;
      this.bus.emit('absorbStop', { ids: [r.id], reason: 'depleted' });
    }
  }

  stop(s: GameState, reason: AbsorbStopReason): void {
    const a = s.absorb;
    if (a.guardActive) {
      a.guardActive = false; // 进度不清零，由 Simulation 缓慢回落
      this.bus.emit('absorbStop', { ids: [-1], reason });
    }
    if (a.activeId !== null) {
      const id = a.activeId;
      a.activeId = null;
      this.bus.emit('absorbStop', { ids: [id], reason });
    }
  }
}
