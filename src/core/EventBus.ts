// 只用于状态变化通知与表现反馈；渲染/UI/音频不得通过事件反写玩法状态。

import type { GuardMode, Stage } from '../config/balance';
import type { Phase } from './GameState';

export type AbsorbStopReason = 'released' | 'invalid' | 'depleted' | 'ended' | 'modeChanged';

export interface GameEvents {
  phaseChanged: { from: Phase; to: Phase };
  stageChanged: { from: Stage; to: Stage };
  absorbStart: { ids: number[] };
  absorbStop: { ids: number[]; reason: AbsorbStopReason };
  resourceDepleted: { id: number };
  lightsChanged: { on: boolean; by: 'player' | 'timer' | 'capture' | 'final' };
  finalStarted: Record<string, never>;
  guardModeChanged: { from: GuardMode; to: GuardMode };
  captured: { loss: number; fragment: number };
}

type Handler<K extends keyof GameEvents> = (payload: GameEvents[K]) => void;

export class EventBus {
  private handlers = new Map<keyof GameEvents, Set<Handler<never>>>();

  on<K extends keyof GameEvents>(type: K, fn: Handler<K>): () => void {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    set.add(fn as Handler<never>);
    return () => set.delete(fn as Handler<never>);
  }

  emit<K extends keyof GameEvents>(type: K, payload: GameEvents[K]): void {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const fn of set) (fn as Handler<K>)(payload);
  }
}
