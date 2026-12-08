// 顶层编排：状态机 READY → PLAYING ↔ PAUSED → WON / LOST → RESTART；连接模拟、渲染、UI。

import { BALANCE, STAGES } from '../config/balance';
import { GROUND_BASIS } from '../config/camera';
import { DebugPanel, DEV } from '../debug/DebugPanel';
import { Renderer } from '../rendering/Renderer';
import { Hud, type ScreenLabel } from '../ui/Hud';
import { EventBus } from './EventBus';
import { GameLoop } from './GameLoop';
import type { GameState, Phase } from './GameState';
import { Input } from './Input';
import { clamp } from './math';
import { Simulation } from './Simulation';

const GUARD_ICON: Record<string, string> = { Alert: '!', Chase: '!!', Search: '?', Hunt: '🔦' };

export class Game {
  readonly bus = new EventBus();
  private readonly sim: Simulation;
  private readonly renderer: Renderer;
  private readonly input: Input;
  private readonly hud: Hud;
  private readonly debug: DebugPanel;
  private readonly loop: GameLoop;
  /** 调试：?hold 模拟一直按住左键（截图用） */
  private devHold = false;

  constructor(root: HTMLElement) {
    this.sim = new Simulation(this.bus, GROUND_BASIS);
    this.renderer = new Renderer(root);
    this.input = new Input(this.renderer.gl.domElement);
    this.hud = new Hud(root);
    this.debug = new DebugPanel(root);
    this.hud.onOverlayAction = () => this.onOverlayAction();

    this.bindKeys();
    this.bindToasts();
    if (DEV) this.applyDevParams();

    this.loop = new GameLoop(
      BALANCE.fixedStep,
      () => this.state.phase === 'PLAYING',
      (dt) => this.step(dt),
      (frameDt) => this.render(frameDt),
    );
    this.loop.start();
  }

  get state(): GameState {
    return this.sim.state;
  }

  private bindToasts(): void {
    this.bus.on('stageChanged', ({ from, to }) => {
      if (this.state.phase !== 'PLAYING') return;
      const p = this.state.player;
      if (to > from) {
        this.hud.toast(`升级！Lv.${to} ${STAGES[to].name}`, 'up');
        this.renderer.fx.levelUp(p.pos, p.radius);
      } else {
        this.hud.toast(`降级… Lv.${from} → Lv.${to}`, 'down');
        this.renderer.fx.splash(p.pos, p.radius, 12);
      }
    });
    this.bus.on('captured', ({ loss }) => {
      this.hud.toast(`被抓住了！-${Math.round(loss)}（碎片留在原地）`, 'down');
      const p = this.state.player;
      this.renderer.fx.splash(p.pos, Math.max(p.radius, 0.3), 22);
    });
    this.bus.on('resourceDepleted', ({ id }) => {
      const r = this.state.resources[id];
      if (r) this.renderer.fx.puff({ x: r.def.cx, z: r.def.cz });
    });
    this.bus.on('finalStarted', () => this.hud.toast('永夜降临：吞掉法师的影子！', 'up'));
  }

  private bindKeys(): void {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const s = this.state;
      switch (e.code) {
        case 'Escape':
          if (s.phase === 'PLAYING') this.setPhase('PAUSED');
          else if (s.phase === 'PAUSED') this.setPhase('PLAYING');
          break;
        case 'KeyR':
          if (s.phase === 'WON' || s.phase === 'LOST') this.restart();
          break;
        case 'Enter':
        case 'Space':
          if (s.phase === 'READY' || s.phase === 'PAUSED') this.setPhase('PLAYING');
          break;
        case 'Backquote':
          this.debug.toggle();
          break;
      }
      if (DEV) this.devKey(e.code);
    });

    const autoPause = () => {
      this.input.clear();
      if (this.state.phase === 'PLAYING') this.setPhase('PAUSED');
    };
    window.addEventListener('blur', autoPause);
    document.addEventListener('visibilitychange', () => document.hidden && autoPause());
  }

  /** 开发用 URL 参数：?autostart&sun=0.7&growth=40&dark[=秒]&px=&pz=&hold&polys&reach */
  private applyDevParams(): void {
    const q = new URLSearchParams(location.search);
    const s = this.state;
    if (q.has('sun')) s.sunOverride = clamp(Number(q.get('sun')), 0, 1);
    if (q.has('growth')) s.player.growth = Number(q.get('growth'));
    if (q.has('px') && q.has('pz')) s.player.pos = { x: Number(q.get('px')), z: Number(q.get('pz')) };
    this.renderer.showAllOutlines = q.has('polys');
    this.renderer.showReach = q.has('reach');
    this.sim.prime();
    if (q.has('autostart')) this.setPhase('PLAYING');
    this.devHold = q.has('hold');
    if (q.has('dark')) {
      // ?dark 或 ?dark=秒数（调试用，便于截图）
      s.lightsOn = false;
      s.darkTimer = Number(q.get('dark')) || BALANCE.lightsOff.duration;
    }
  }

  private devKey(code: string): void {
    const s = this.state;
    switch (code) {
      case 'BracketLeft':
      case 'BracketRight': {
        const cur = s.sunOverride ?? s.sun.t;
        s.sunOverride = clamp(cur + (code === 'BracketLeft' ? -0.1 : 0.1), 0, 1);
        this.sim.prime();
        break;
      }
      case 'Backslash':
        s.sunOverride = null;
        this.sim.prime();
        break;
      case 'KeyG':
      case 'KeyH':
        s.player.growth += code === 'KeyG' ? 10 : -10;
        this.sim.prime();
        break;
      case 'KeyL':
        // 调试：强制切换灯光（无视阶段与冷却）
        s.lightsOn = !s.lightsOn;
        s.darkTimer = s.lightsOn ? 0 : BALANCE.lightsOff.duration;
        break;
      case 'KeyP':
        this.renderer.showAllOutlines = !this.renderer.showAllOutlines;
        break;
      case 'KeyO':
        this.renderer.showReach = !this.renderer.showReach;
        break;
    }
  }

  private onOverlayAction(): void {
    const p = this.state.phase;
    if (p === 'READY' || p === 'PAUSED') this.setPhase('PLAYING');
    else if (p === 'WON' || p === 'LOST') this.restart();
  }

  private setPhase(to: Phase): void {
    const s = this.state;
    const from = s.phase;
    if (from === to) return;
    // 终局只触发一次
    if ((from === 'WON' || from === 'LOST') && to !== 'READY') return;
    s.phase = to;
    this.input.clear();
    if (to !== 'PLAYING') this.sim.stopAbsorbing();
    this.bus.emit('phaseChanged', { from, to });
  }

  private restart(): void {
    const prev = this.state.phase;
    this.sim.reset();
    this.input.clear();
    this.bus.emit('phaseChanged', { from: prev, to: 'READY' });
    this.setPhase('PLAYING');
  }

  private step(dt: number): void {
    if (this.devHold) {
      this.input.mouseHeld = true;
      const a = this.state.absorb;
      if (a.activeId === null && !a.guardActive) this.input.mousePressed = true;
    }
    const end = this.sim.step(dt, this.input);
    this.input.consumeEdges();
    if (end && this.state.phase === 'PLAYING') {
      this.state.stats.endReason = end.reason;
      this.setPhase(end.result);
    }
  }

  private render(frameDt: number): void {
    const s = this.state;
    this.renderer.render(s, s.phase === 'PLAYING' ? frameDt : frameDt * 0.3);
    this.hud.update(s);

    const labels: ScreenLabel[] = [];
    if (s.phase === 'PLAYING') {
      for (const id of s.absorb.lockedNearby) {
        const r = s.resources[id];
        labels.push({ ...this.renderer.project(r.def.cx, r.def.h + 0.25, r.def.cz), text: `🔒 Lv.${r.stageReq}`, cls: 'lock' });
      }
      const g = s.guard;
      const icon = GUARD_ICON[g.mode];
      if (icon) {
        const danger = g.mode === 'Chase' || (g.mode === 'Hunt' && g.litTimer > 0);
        labels.push({ ...this.renderer.project(g.pos.x, BALANCE.guard.height + 0.35, g.pos.z), text: icon, cls: `guard${danger ? ' danger' : ''}` });
      }
      if (s.absorb.guardActive) {
        const pct = Math.floor((s.final.drain / BALANCE.final.drainTime) * 100);
        labels.push({ ...this.renderer.project(g.pos.x, BALANCE.guard.height + 0.8, g.pos.z), text: `吞噬 ${pct}%`, cls: 'drain' });
      }
    }
    this.hud.setLabels(labels);

    this.debug.update(s, this.loop?.fps ?? 60, {
      polys: this.renderer.showAllOutlines,
      reach: this.renderer.showReach,
    });
  }
}
