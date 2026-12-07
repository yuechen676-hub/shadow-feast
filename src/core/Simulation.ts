// 纯逻辑模拟（不依赖 DOM / Three.js），Game 与无界面测试共用。

import { BALANCE } from '../config/balance';
import { AbsorptionSystem, type AbsorbInput } from '../systems/AbsorptionSystem';
import { updateCoverage } from '../systems/CoverageSystem';
import { updateGrowth } from '../systems/GrowthSystem';
import { GuardSystem } from '../systems/GuardSystem';
import { updateSun } from '../systems/LightSystem';
import { resolveCollisions, updateMovement, type GroundBasis } from '../systems/MovementSystem';
import { updateLightDamage } from '../systems/LightDamageSystem';
import { NavGrid } from '../systems/NavGrid';
import { updateShadows } from '../systems/ShadowSystem';
import { setLights, updateSwitch } from '../systems/SwitchSystem';
import type { EventBus } from './EventBus';
import { createInitialState, type GameState } from './GameState';
import type { AABB } from './math';

export interface SimInput extends AbsorbInput {
  axis(): { x: number; y: number };
  wasPressed(code: string): boolean;
}

export type StepResult = { result: 'WON' | 'LOST'; reason: string } | null;

export class Simulation {
  state: GameState = createInitialState();
  readonly nav: NavGrid;
  readonly absorption: AbsorptionSystem;
  readonly guard: GuardSystem;

  constructor(
    readonly bus: EventBus,
    private readonly basis: GroundBasis,
  ) {
    // 家具位置固定，导航与视线遮挡只需构建一次
    const solids: AABB[] = this.state.resources.filter((r) => r.solid).map((r) => r.aabb);
    this.nav = new NavGrid(solids, BALANCE.guard.radius);
    this.absorption = new AbsorptionSystem(bus);
    this.guard = new GuardSystem(bus, this.nav, solids);
    this.prime();
  }

  reset(): void {
    this.state = createInitialState();
    this.prime();
  }

  /** 不推进时间，刷新所有派生数据（开局 / 调试修改后） */
  prime(): void {
    const s = this.state;
    updateSun(s);
    updateShadows(s);
    updateGrowth(s, this.bus);
    resolveCollisions(s);
    updateCoverage(s, 0, true);
    this.guard.updateVision(s);
  }

  /** 固定步长：时间与光源 → 投影 → 开关 → 移动碰撞 → 吞噬与成长 → 阴影覆盖 → 守卫 → 光照伤害 → 降级/终局 */
  step(dt: number, input: SimInput): StepResult {
    const s = this.state;
    s.elapsed += dt;
    if (s.final.active) s.final.timer -= dt;
    else s.clock += dt;
    s.invulnerable = Math.max(0, s.invulnerable - dt);

    updateSun(s);
    updateShadows(s);
    updateSwitch(s, dt, input.wasPressed('KeyE'), this.bus);
    updateMovement(s, input, dt, this.basis);
    this.absorption.update(s, input, dt);
    updateGrowth(s, this.bus);
    resolveCollisions(s);
    this.checkFinalStart();
    if (!s.absorb.guardActive) s.final.drain = Math.max(0, s.final.drain - BALANCE.final.drainDecay * dt);
    updateCoverage(s, dt);
    this.guard.update(s, dt);
    updateLightDamage(s, dt);
    updateGrowth(s, this.bus);
    resolveCollisions(s);

    if (s.final.drain >= BALANCE.final.drainTime) return { result: 'WON', reason: '法师的影子被吞噬了' };
    if (s.player.growth <= 0) return { result: 'LOST', reason: '成长值归零，影子消散了' };
    if (s.final.active && s.final.timer <= 0) return { result: 'LOST', reason: '天亮了，法师醒过神来，把你封印了' };
    if (!s.final.active && s.clock >= BALANCE.timeLimit) return { result: 'LOST', reason: '时间耗尽，天亮了' };
    return null;
  }

  /** 首次达到 Lv.3 进入终局：主计时冻结，房间陷入永夜直到结束 */
  private checkFinalStart(): void {
    const s = this.state;
    if (s.final.active || s.player.stage < 3) return;
    s.final.active = true;
    s.final.timer = BALANCE.final.duration;
    s.switchCooldown = 0;
    this.absorption.stop(s, 'modeChanged');
    if (s.lightsOn) setLights(s, false, 'final', this.bus);
    this.bus.emit('finalStarted', {});
  }

  stopAbsorbing(): void {
    this.absorption.stop(this.state, 'ended');
  }
}
