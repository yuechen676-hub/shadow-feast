// 成长值连续驱动体型，阈值驱动能力；降级立即更新。

import { BALANCE, SCALE_CURVE, STAGES, type Stage } from '../config/balance';
import type { EventBus } from '../core/EventBus';
import type { GameState } from '../core/GameState';
import { clamp, piecewise } from '../core/math';

export function stageFor(growth: number): Stage {
  if (growth >= STAGES[3].threshold) return 3;
  if (growth >= STAGES[2].threshold) return 2;
  return 1;
}

export function updateGrowth(s: GameState, bus: EventBus): void {
  const p = s.player;
  p.growth = clamp(p.growth, 0, BALANCE.growth.cap);
  p.maxGrowth = Math.max(p.maxGrowth, p.growth);
  p.radius = BALANCE.player.baseRadius * piecewise(SCALE_CURVE, p.growth);

  const stage = stageFor(p.growth);
  if (stage !== p.stage) {
    const from = p.stage;
    p.stage = stage;
    bus.emit('stageChanged', { from, to: stage });
  }
}
