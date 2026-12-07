// 光照伤害：被光照到持续掉成长值（血量）；阶段由 GrowthSystem 按阈值实时判定，因此会立即降级。
// 必须在 CoverageSystem（阴影/亮斑判定）与 GuardSystem（手电判定）之后运行。

import { BALANCE } from '../config/balance';
import type { GameState } from '../core/GameState';

/** 是否站在普通亮处（开灯、不在影子里、不在亮斑里） */
export const inPlainLight = (s: GameState) => s.lightsOn && !s.playerInShadow && !s.absorb.inPatch;

export function lightDamageRate(s: GameState): number {
  if (s.invulnerable > 0) return 0;
  const D = BALANCE.lightDamage;
  let rate = 0;
  if (s.absorb.inPatch) rate = D.patch;
  else if (inPlainLight(s) && s.player.litTime > D.litGrace) rate = D.lit;
  if (s.guard.playerInFlash) rate += D.flashlight;
  return rate;
}

export function updateLightDamage(s: GameState, dt: number): void {
  const p = s.player;
  p.litTime = inPlainLight(s) ? p.litTime + dt : 0;
  const rate = lightDamageRate(s);
  p.lightDamage = rate;
  if (rate <= 0) return;
  const loss = Math.min(p.growth, rate * dt);
  p.growth -= loss;
  s.stats.lightLost += loss;
}
