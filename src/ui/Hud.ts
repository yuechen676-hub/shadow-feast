// HTML HUD：成长条、阶段、计时、警觉、灯光状态、底部提示、覆盖层、屏幕标签。只读 GameState。

import { BALANCE, STAGES } from '../config/balance';
import type { GameState, Phase } from '../core/GameState';

export interface ScreenLabel {
  x: number;
  y: number;
  text: string;
  cls?: string;
}

const fmt = (sec: number) => {
  const t = Math.max(0, Math.ceil(sec));
  return `${Math.floor(t / 60)}:${(t % 60).toString().padStart(2, '0')}`;
};

export class Hud {
  private readonly root: HTMLElement;
  private readonly el: Record<string, HTMLElement> = {};
  private readonly labelPool: HTMLElement[] = [];
  private shownPhase: Phase | null = null;

  onOverlayAction: () => void = () => {};
  onMuteToggle: () => void = () => {};
  private helpOpen = false;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hud';
    this.root.innerHTML = `
      <div class="hud-top-left card">
        <div class="stage"><span data-k="stage"></span> <span class="growth-num" data-k="growth"></span></div>
        <div class="growth-bar"><div class="growth-fill" data-k="fill"></div><div data-k="marks"></div></div>
        <div class="next" data-k="next"></div>
        <div class="drain" data-k="drain"></div>
      </div>
      <div class="toasts" data-k="toasts"></div>
      <div class="hud-top-center card">
        <div class="expo-label" data-k="expoLabel">警觉</div>
        <div class="expo-bar"><div class="expo-fill" data-k="expo"></div><div class="expo-mark" style="left:60%"></div></div>
        <div class="light-state" data-k="light"></div>
      </div>
      <div class="hud-top-right card">
        <div class="timer-label" data-k="timerLabel"></div>
        <div class="timer" data-k="timer"></div>
        <button class="mute" data-k="mute" title="静音（M）" aria-label="静音"></button>
      </div>
      <div class="hud-bottom"><div class="hint" data-k="hint"></div></div>
      <div class="labels" data-k="labels"></div>
      <div class="title-screen" data-k="title">
        <img class="title-bg" src="${import.meta.env.BASE_URL}cover.jpg" alt="吞影 Shadow Feast 封面：法师提着灯，墨影在卧室里张开触手" />
        <div class="title-tagline">
          <div class="title-cn">吞影</div>
          <p>法师的魔法实验出了岔子，卧室里诞生了一团奇怪的影子——就是你。<br>吞噬影子、慢慢长大，最后吞掉法师的影子。</p>
        </div>
        <nav class="title-menu" aria-label="主菜单">
          <button class="menu-btn primary" data-k="tStart">开始游戏</button>
          <button class="menu-btn" data-k="tHelp">操作说明</button>
          <button class="menu-btn" data-k="tSound"></button>
          <div class="menu-hint">按 <kbd>Enter</kbd> 开始</div>
          <div class="touch-note">本游戏需要键盘和鼠标，请在电脑上游玩</div>
        </nav>
        <div class="help-card card" data-k="tHelpCard" role="dialog" aria-label="操作说明">
          <h2>操作说明</h2>
          <table class="keys">
            <tr><td><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / 方向键</td><td>移动</td></tr>
            <tr><td>按住 <kbd>鼠标左键</kbd></td><td>吸收附近的影子</td></tr>
            <tr><td><kbd>E</kbd></td><td>在开关旁开 / 关灯（Lv.2 以后）</td></tr>
            <tr><td><kbd>Esc</kbd></td><td>暂停</td></tr>
            <tr><td><kbd>M</kbd></td><td>静音</td></tr>
          </table>
          <h3>怎么玩</h3>
          <ol class="rules">
            <li><b>影子就是食物</b>：家具的影子随太阳移动，看到的影子就是能吃的范围。</li>
            <li><b>光会让你消散</b>：成长值就是血量，站在亮处会慢慢掉，阳光和手电掉得更快，掉到阈值以下会降级。</li>
            <li><b>关灯是一场赌博</b>：Lv.2 后可在开关旁关灯，黑暗中什么都能吃，但法师会拿着手电搜捕。</li>
            <li><b>吞掉法师</b>：长到 Lv.3 房间陷入永夜，绕到法师背后吞掉他的影子就赢了。</li>
          </ol>
          <button class="menu-btn primary" data-k="tHelpBack">知道了</button>
        </div>
      </div>
      <div class="overlay" data-k="overlay">
        <div class="panel">
          <h1 data-k="otitle"></h1>
          <div class="obody" data-k="obody"></div>
          <button data-k="obtn"></button>
        </div>
      </div>`;
    parent.appendChild(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-k]').forEach((e) => (this.el[e.dataset.k!] = e));
    this.el.obtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onOverlayAction();
    });
    // 标题画面
    const stop = (e: Event) => e.stopPropagation();
    this.el.tStart.addEventListener('click', (e) => {
      stop(e);
      this.onOverlayAction();
    });
    this.el.tHelp.addEventListener('click', (e) => {
      stop(e);
      this.setHelp(true);
    });
    this.el.tHelpBack.addEventListener('click', (e) => {
      stop(e);
      this.setHelp(false);
    });
    this.el.tSound.addEventListener('click', (e) => {
      stop(e);
      this.onMuteToggle();
    });
    this.el.mute.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onMuteToggle();
    });
    // 防止点按钮时同时触发画布上的吸收
    this.el.mute.addEventListener('mousedown', (e) => e.stopPropagation());

    for (const st of [2, 3] as const) {
      const m = document.createElement('div');
      m.className = 'mark';
      m.style.left = `${(STAGES[st].threshold / this.barMax()) * 100}%`;
      this.el.marks.appendChild(m);
    }
  }

  private barMax(): number {
    return STAGES[3].threshold * 1.2;
  }

  update(s: GameState): void {
    const p = s.player;
    const e = this.el;
    e.stage.textContent = `Lv.${p.stage} ${STAGES[p.stage].name}`;
    // 血量：当前 / 下一级所需；靠近降级线时提示
    const nextStage = p.stage < 3 ? STAGES[(p.stage + 1) as 2 | 3] : null;
    e.growth.textContent = nextStage ? `${Math.floor(p.growth)} / ${nextStage.threshold}` : `${Math.floor(p.growth)}`;
    e.fill.style.width = `${Math.min(1, p.growth / this.barMax()) * 100}%`;
    const floor = STAGES[p.stage].threshold;
    const nearDrop = p.stage > 1 && p.growth - floor < 6;
    e.next.textContent = nearDrop ? `⚠ 低于 ${floor} 会降回 Lv.${p.stage - 1}` : STAGES[p.stage].next;
    e.next.classList.toggle('warn', nearDrop);
    const hurt = p.lightDamage > 0 && s.phase === 'PLAYING';
    const graceLeft = BALANCE.lightDamage.litGrace - p.litTime;
    e.drain.textContent = hurt
      ? `☀ 被光照到 -${p.lightDamage.toFixed(0)}/秒`
      : p.litTime > 0 && graceLeft > 0 && s.phase === 'PLAYING'
        ? `☀ 亮处：${graceLeft.toFixed(1)} 秒后开始消散`
        : '';
    e.fill.classList.toggle('hurt', hurt);

    // 计时：终局时显示终局倒计时
    if (s.final.active) {
      e.timerLabel.textContent = '终局';
      e.timer.textContent = fmt(s.final.timer);
      e.timer.classList.toggle('low', s.final.timer <= 15);
    } else {
      e.timerLabel.textContent = '';
      const left = BALANCE.timeLimit - s.clock;
      e.timer.textContent = fmt(left);
      e.timer.classList.toggle('low', left <= 30);
    }

    // 警觉 / 灯光
    const dark = !s.lightsOn;
    e.expo.style.width = `${s.exposure}%`;
    e.expo.classList.toggle('alert', s.exposure >= BALANCE.exposure.alert);
    e.expoLabel.textContent = dark ? '黑暗 · 避开手电！' : '警觉';
    e.expo.parentElement!.style.visibility = dark ? 'hidden' : 'visible';
    if (s.final.active) e.light.textContent = '永夜';
    else if (dark) e.light.textContent = `关灯 ${s.darkTimer.toFixed(1)}s`;
    else if (s.switchCooldown > 0) e.light.textContent = `开关冷却 ${Math.ceil(s.switchCooldown)}s`;
    else e.light.textContent = p.stage >= BALANCE.lightSwitch.requiredStage ? '开关可用' : '';
    e.light.classList.toggle('dark', dark);

    e.hint.textContent = this.hint(s);

    if (this.shownPhase !== s.phase) {
      this.shownPhase = s.phase;
      this.showOverlay(s);
    }
  }

  private hint(s: GameState): string {
    if (s.phase !== 'PLAYING') return '';
    const a = s.absorb;
    const p = s.player;
    if (a.guardActive) return `吞噬法师！${s.final.drain.toFixed(1)} / ${BALANCE.final.drainTime}s · 别被手电照到`;
    if (s.final.active && p.stage < 3) return '被抓后变小了：先吃回暗影碎片，回到 Lv.3 才能吞噬法师';
    if (a.activeId !== null) {
      const r = s.resources[a.activeId];
      return `吸收中：${r.name}  ${Math.ceil(r.remaining)}/${Math.round(r.initial)} · 松开停止`;
    }
    if (s.nearSwitch) {
      if (p.stage < BALANCE.lightSwitch.requiredStage) return '开关：需要 Lv.2 才能关灯';
      if (!s.lightsOn) return '按 E 提前开灯';
      if (s.switchCooldown > 0) return `开关冷却中（${Math.ceil(s.switchCooldown)}s）`;
      return `按 E 关灯 ${BALANCE.lightsOff.duration} 秒：无视大小吞噬，但法师会拿着手电高速搜捕`;
    }
    if (a.inPatch) return '站在阳光里：无法吸收，掉血很快，而且很显眼！';
    if (a.guardCandidate) return '按住左键吞噬法师的影子！';
    if (a.candidateId !== null) return `按住鼠标左键吸收「${s.resources[a.candidateId].name}」的影子`;
    if (a.lockedNearby.length > 0) {
      const r = s.resources[a.lockedNearby[0]];
      return `「${r.name}」的影子太大了：需要 Lv.${r.stageReq}，或者关灯`;
    }
    if (s.final.active) return s.final.drain > 0 ? `吞噬进度 ${s.final.drain.toFixed(1)}s 正在回落，快回去！` : '永夜：绕到法师背后，吞掉他的影子';
    if (!s.lightsOn) return '黑暗中：躲开手电，抢吃大件！';
    if (p.lightDamage > 0) return '你在亮处，正在慢慢消散：躲进影子里！';
    return 'WASD / 方向键移动 · 靠近家具的影子 · 避开阳光和法师视线';
  }

  private showOverlay(s: GameState): void {
    const e = this.el;
    const set = (title: string, body: string, btn: string) => {
      e.otitle.textContent = title;
      e.obody.innerHTML = body;
      e.obtn.textContent = btn;
      e.overlay.classList.add('show');
    };
    switch (s.phase) {
      case 'PLAYING':
        e.overlay.classList.remove('show');
        this.showTitle(false);
        return;
      case 'READY':
        // 开始前：全屏封面标题画面（游戏界面隐藏）
        e.overlay.classList.remove('show');
        this.showTitle(true);
        return;
      case 'PAUSED':
        this.showTitle(false);
        return set('已暂停', '', '继续');
      case 'WON':
      case 'LOST': {
        this.showTitle(false);
        const won = s.phase === 'WON';
        return set(
          won ? 'NOW THE ROOM IS YOURS' : '影子消散了',
          `${won ? '' : `${s.stats.endReason ?? ''}<br><br>`}
           用时 ${fmt(s.elapsed)} · 最大成长 ${Math.floor(s.player.maxGrowth)} ·
           关灯 ${s.stats.lightsOffCount} 次 · 被抓 ${s.stats.captures} 次 · 被光照掉 ${Math.floor(s.stats.lightLost)}`,
          '重新开始 (R)',
        );
      }
    }
  }

  setMuted(m: boolean): void {
    this.el.mute.textContent = m ? '🔇' : '🔊';
    this.el.mute.setAttribute('aria-label', m ? '取消静音' : '静音');
    this.el.tSound.textContent = m ? '声音：关' : '声音：开';
  }

  private showTitle(show: boolean): void {
    this.el.title.classList.toggle('show', show);
    this.root.classList.toggle('on-title', show);
    if (!show) this.setHelp(false);
  }

  private setHelp(open: boolean): void {
    this.helpOpen = open;
    this.el.tHelpCard.classList.toggle('show', open);
    this.el.title.classList.toggle('help-open', open);
    (open ? this.el.tHelpBack : this.el.tStart).focus({ preventScroll: true });
  }

  /** 标题画面是否打开了“操作说明”（此时回车 / Esc 用来关闭说明） */
  get isHelpOpen(): boolean {
    return this.helpOpen;
  }

  closeHelp(): void {
    this.setHelp(false);
  }

  /** 短暂提示（升级 / 降级 / 被抓等） */
  toast(text: string, cls = ''): void {
    const t = document.createElement('div');
    t.className = `toast ${cls}`;
    t.textContent = text;
    this.el.toasts.appendChild(t);
    setTimeout(() => t.remove(), 2200);
  }

  setLabels(items: ScreenLabel[]): void {
    while (this.labelPool.length < items.length) {
      const el = document.createElement('div');
      this.el.labels.appendChild(el);
      this.labelPool.push(el);
    }
    this.labelPool.forEach((el, i) => {
      const it = items[i];
      if (!it) {
        el.style.display = 'none';
        return;
      }
      el.style.display = 'block';
      el.className = `screen-label ${it.cls ?? ''}`;
      el.textContent = it.text;
      el.style.transform = `translate(${it.x}px, ${it.y}px) translate(-50%, -100%)`;
    });
  }
}
