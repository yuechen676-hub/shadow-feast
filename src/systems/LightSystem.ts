// 自然光：随 240 秒主计时连续改变高度角与方位角。关灯不重置自然光时间；终局时冻结。

import { BALANCE } from '../config/balance';
import type { GameState } from '../core/GameState';
import { clamp, lerp } from '../core/math';

export function updateSun(s: GameState): void {
  const t = s.sunOverride ?? clamp(s.clock / BALANCE.timeLimit, 0, 1);
  s.sun.t = t;
  s.sun.elevation = lerp(BALANCE.sun.elevationStart, BALANCE.sun.elevationEnd, t);
  s.sun.azimuth = lerp(BALANCE.sun.azimuthStart, BALANCE.sun.azimuthEnd, t);
}
