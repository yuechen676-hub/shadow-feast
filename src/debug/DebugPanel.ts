// 调试面板：` 键切换。开发模式默认显示，正式构建默认隐藏。

import { BALANCE } from '../config/balance';
import type { GameState } from '../core/GameState';

export const DEV = import.meta.env.DEV;

export class DebugPanel {
  private readonly el: HTMLElement;
  visible = DEV;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('pre');
    this.el.className = 'debug';
    parent.appendChild(this.el);
  }

  toggle(): void {
    this.visible = !this.visible;
  }

  update(s: GameState, fps: number, flags: { polys: boolean; reach: boolean }): void {
    this.el.style.display = this.visible ? 'block' : 'none';
    if (!this.visible) return;
    const p = s.player;
    const g = s.guard;
    const left = (st: number) =>
      s.resources.filter((r) => r.stageReq === st && r.kind !== 'fragment').reduce((a, r) => a + r.remaining, 0).toFixed(0);
    const frag = s.resources.filter((r) => r.kind === 'fragment').reduce((a, r) => a + r.remaining, 0);
    this.el.textContent = [
      `FPS      ${fps.toFixed(0)}`,
      `phase    ${s.phase}${s.final.active ? `  FINAL ${s.final.timer.toFixed(1)}s drain ${s.final.drain.toFixed(2)}` : ''}`,
      `clock    ${s.clock.toFixed(1)} / ${BALANCE.timeLimit}  (total ${s.elapsed.toFixed(1)})`,
      `sun      t=${s.sun.t.toFixed(2)} el=${s.sun.elevation.toFixed(1)}° az=${s.sun.azimuth.toFixed(1)}°${s.sunOverride !== null ? ' [固定]' : ''}`,
      `growth   ${p.growth.toFixed(1)} (max ${p.maxGrowth.toFixed(1)}) Lv.${p.stage}  r=${p.radius.toFixed(2)} reach=${s.absorb.reach.toFixed(2)}`,
      `lights   ${s.lightsOn ? 'ON' : `OFF ${s.darkTimer.toFixed(1)}s`}  cd ${s.switchCooldown.toFixed(1)}`,
      `shadow   ${(s.shadowFraction * 100).toFixed(0)}%  player ${s.playerInShadow ? '阴影' : '亮处'}${s.absorb.inPatch ? ' [亮斑]' : ''}`,
      `exposure ${s.exposure.toFixed(0)}  invuln ${s.invulnerable.toFixed(1)}`,
      `guard    ${g.mode} t=${g.stateTime.toFixed(1)} v=${g.speed.toFixed(2)} lit=${g.litTimer.toFixed(2)} sees=${g.seesPlayer ? 'Y' : 'n'}`,
      `target   ${s.absorb.candidateId ?? '-'} active ${s.absorb.activeId ?? '-'}${s.absorb.guardCandidate ? ' GUARD' : ''}`,
      `res left L1 ${left(1)} / L2 ${left(2)} / L3 ${left(3)}  frag ${frag.toFixed(0)}`,
      `captures ${s.stats.captures}  lights-off ${s.stats.lightsOffCount}`,
      '',
      DEV ? '[ ] 太阳  \\ 恢复  G/H ±10成长  L 切灯' : '',
      DEV ? `P 投影轮廓 ${flags.polys ? '●' : '○'}  O 吸收半径 ${flags.reach ? '●' : '○'}` : '',
    ].join('\n');
  }
}
