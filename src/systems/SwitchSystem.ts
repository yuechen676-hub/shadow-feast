// 主灯开关：Lv.2 以上在交互半径内按 E。超出范围不改变状态。
// 关灯持续 duration 秒后自动恢复；玩家可提前开灯；恢复后进入冷却。

import { BALANCE } from '../config/balance';
import { ROOM } from '../config/room';
import type { EventBus } from '../core/EventBus';
import type { GameState } from '../core/GameState';
import { dist } from '../core/math';

export function setLights(s: GameState, on: boolean, by: 'player' | 'timer' | 'capture' | 'final', bus: EventBus): void {
  if (s.lightsOn === on) return;
  s.lightsOn = on;
  if (on) {
    s.darkTimer = 0;
    s.switchCooldown = BALANCE.lightsOff.cooldown;
  } else {
    s.darkTimer = BALANCE.lightsOff.duration;
    s.stats.lightsOffCount++;
  }
  bus.emit('lightsChanged', { on, by });
}

export function updateSwitch(s: GameState, dt: number, ePressed: boolean, bus: EventBus): void {
  s.switchCooldown = Math.max(0, s.switchCooldown - dt);
  // 终局永夜：开关失效，黑暗不会结束
  if (s.final.active) {
    s.nearSwitch = false;
    return;
  }
  if (!s.lightsOn) {
    s.darkTimer -= dt;
    if (s.darkTimer <= 0) setLights(s, true, 'timer', bus);
  }

  const p = s.player;
  s.nearSwitch = dist(p.pos, ROOM.lightSwitch) <= BALANCE.lightSwitch.interactRadius + p.radius;
  if (!ePressed || !s.nearSwitch || p.stage < BALANCE.lightSwitch.requiredStage) return;

  if (s.lightsOn) {
    if (s.switchCooldown <= 0) setLights(s, false, 'player', bus);
  } else {
    setLights(s, true, 'player', bus);
  }
}
