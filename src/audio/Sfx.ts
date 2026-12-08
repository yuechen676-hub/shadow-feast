// 程序化音效（Web Audio API 实时合成，无音频文件）。GDD 08。
// - 浏览器要求用户先交互：首次 pointerdown / keydown 时创建 AudioContext
// - 持续音（吸收、被光照、黑夜背景）在解锁时创建，之后只调音量，避免反复创建节点
// - 静音状态存 localStorage（读写失败时忽略）

import type { Stage } from '../config/balance';

const MUTE_KEY = 'shadow-feast:muted';
const MASTER_VOLUME = 0.55;

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMuted(m: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
  } catch {
    /* 隐私模式等：忽略 */
  }
}

interface Loop {
  gain: GainNode;
  stop(): void;
}

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private absorbLoop: (Loop & { osc: OscillatorNode }) | null = null;
  private hissLoop: Loop | null = null;
  private nightLoop: Loop | null = null;
  muted = readMuted();

  constructor() {
    const unlock = () => this.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  /** 首次交互时创建音频上下文与持续音 */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    // 主音量 → 轻压缩（防止叠加爆音）→ 输出
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : MASTER_VOLUME;
    this.master.connect(comp);

    // 1 秒白噪声，供各种“沙沙 / 撞击”声复用
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    this.absorbLoop = this.makeAbsorbLoop();
    this.hissLoop = this.makeHissLoop();
    this.nightLoop = this.makeNightLoop();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    writeMuted(m);
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(m ? 0 : MASTER_VOLUME, this.ctx.currentTime, 0.05);
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  // ———————————————————————————— 持续音 ————————————————————————————

  /** 吸收：低沉三角波 + 6Hz 起伏 + 低通噪声的“咕噜”声 */
  private makeAbsorbLoop(): Loop & { osc: OscillatorNode } {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.master!);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 110;
    const wobble = ctx.createGain();
    wobble.gain.value = 0.55;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 6;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0.45;
    lfo.connect(lfoDepth).connect(wobble.gain);
    osc.connect(wobble).connect(out);

    const noise = this.noiseSource(true);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 380;
    const ng = ctx.createGain();
    ng.gain.value = 0.35;
    noise.connect(lp).connect(ng).connect(out);

    osc.start();
    lfo.start();
    noise.start();
    return {
      gain: out,
      osc,
      stop: () => {
        osc.stop();
        lfo.stop();
        noise.stop();
      },
    };
  }

  /** 被光照：高通噪声的“滋滋”蒸发声 */
  private makeHissLoop(): Loop {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.master!);
    const noise = this.noiseSource(true);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3200;
    noise.connect(hp).connect(out);
    noise.start();
    return { gain: out, stop: () => noise.stop() };
  }

  /** 黑夜：两个略微失谐的低音正弦形成缓慢拍频的嗡鸣 */
  private makeNightLoop(): Loop {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 240;
    lp.connect(out).connect(this.master!);
    const a = ctx.createOscillator();
    const b = ctx.createOscillator();
    a.frequency.value = 55;
    b.frequency.value = 55.6;
    a.type = b.type = 'sawtooth';
    a.connect(lp);
    b.connect(lp);
    a.start();
    b.start();
    return {
      gain: out,
      stop: () => {
        a.stop();
        b.stop();
      },
    };
  }

  /** 每帧调用：吸收中、被光照速率、是否黑夜 */
  update(absorbing: boolean, stage: Stage, lightDamage: number, dark: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (this.absorbLoop) {
      this.absorbLoop.gain.gain.setTargetAtTime(absorbing ? 0.22 : 0, t, absorbing ? 0.03 : 0.06);
      // 阶段越高越低沉
      this.absorbLoop.osc.frequency.setTargetAtTime(stage === 1 ? 120 : stage === 2 ? 95 : 72, t, 0.2);
    }
    this.hissLoop?.gain.gain.setTargetAtTime(Math.min(0.09, lightDamage * 0.012), t, 0.05);
    this.nightLoop?.gain.gain.setTargetAtTime(dark ? 0.07 : 0, t, 0.4);
  }

  /** 暂停 / 结算：所有持续音静音 */
  silenceLoops(): void {
    this.update(false, 1, 0, false);
  }

  // ———————————————————————————— 一次性音效 ————————————————————————————

  private noiseSource(loop = false): AudioBufferSourceNode {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = loop;
    return src;
  }

  /** 单个音：可滑音，带快速起音与指数衰减 */
  private tone(freq: number, dur: number, opts: { type?: OscillatorType; vol?: number; to?: number; delay?: number } = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
    const g = ctx.createGain();
    const vol = opts.vol ?? 0.25;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  /** 一段滤波噪声 */
  private burst(dur: number, opts: { vol?: number; type?: BiquadFilterType; freq?: number; delay?: number } = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const src = this.noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? 'bandpass';
    f.frequency.value = opts.freq ?? 1200;
    const g = ctx.createGain();
    const vol = opts.vol ?? 0.25;
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  /** 吃完一件资源：短促的“啵” */
  pop(): void {
    this.tone(520, 0.09, { type: 'sine', vol: 0.2, to: 900 });
  }

  levelUp(stage: Stage): void {
    const base = stage === 2 ? 262 : 330;
    [1, 1.25, 1.5, 2].forEach((m, i) => this.tone(base * m, 0.22, { type: 'triangle', vol: 0.18, delay: i * 0.07 }));
    this.tone(base / 2, 0.5, { type: 'sine', vol: 0.15, to: base });
  }

  levelDown(): void {
    [392, 330, 262].forEach((f, i) => this.tone(f, 0.2, { type: 'triangle', vol: 0.16, delay: i * 0.08 }));
  }

  /** 开关的“咔哒” + 关灯下沉 / 开灯上扬 */
  lights(on: boolean): void {
    this.burst(0.03, { type: 'highpass', freq: 3000, vol: 0.3 });
    this.tone(1400, 0.025, { type: 'square', vol: 0.06 });
    if (on) this.tone(140, 0.35, { type: 'sine', vol: 0.2, to: 320, delay: 0.03 });
    else this.tone(220, 0.5, { type: 'sine', vol: 0.25, to: 55, delay: 0.03 });
  }

  /** 警觉过半：轻警报双音 */
  alert(): void {
    this.tone(880, 0.12, { type: 'square', vol: 0.07 });
    this.tone(660, 0.16, { type: 'square', vol: 0.07, delay: 0.14 });
  }

  /** 开始追逐 / 打开手电 */
  chase(): void {
    this.tone(330, 0.25, { type: 'sawtooth', vol: 0.08, to: 880 });
  }

  /** 被抓：沉闷撞击 */
  captured(): void {
    this.tone(180, 0.35, { type: 'sine', vol: 0.4, to: 40 });
    this.burst(0.22, { type: 'lowpass', freq: 600, vol: 0.35 });
  }

  /** 进入终局：低沉和弦渐强 */
  finalStart(): void {
    [110, 165, 220, 277].forEach((f) => this.tone(f, 1.6, { type: 'sawtooth', vol: 0.05 }));
    this.tone(55, 1.8, { type: 'sine', vol: 0.25 });
  }

  win(): void {
    [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.35, { type: 'triangle', vol: 0.16, delay: i * 0.1 }));
    this.tone(262, 1.2, { type: 'sine', vol: 0.15, delay: 0.4 });
  }

  lose(): void {
    [392, 349, 311, 262].forEach((f, i) => this.tone(f, 0.45, { type: 'triangle', vol: 0.15, delay: i * 0.18 }));
    this.tone(98, 1.2, { type: 'sine', vol: 0.2, delay: 0.5, to: 65 });
  }
}
