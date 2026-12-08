// 程序化音效（Web Audio API 实时合成，无音频文件）。GDD 08。
// - 浏览器要求用户先交互：首次 pointerdown / keydown 时创建 AudioContext
// - 持续音（吸收、被光照、黑夜背景）在解锁时创建，之后只调音量，避免反复创建节点
// - 静音状态存 localStorage（读写失败时忽略）

import type { Stage } from '../config/balance';

const MUTE_KEY = 'shadow-feast:muted';
const MASTER_VOLUME = 0.7;

/**
 * 全部旋律性音效统一用 C 大调五声音阶（C D E G A）：任意两个音同时响都和谐。
 * note(0) = C4；每 5 个序号升一个八度。
 */
const PENTA = [261.63, 293.66, 329.63, 392.0, 440.0];
function note(i: number): number {
  const oct = Math.floor(i / 5);
  const k = ((i % 5) + 5) % 5;
  return PENTA[k] * Math.pow(2, oct);
}
/** 各阶段吸收气泡的最低音序号：Lv.1 清脆偏高（C5 起），Lv.2 居中（E4 起），Lv.3 低沉（A3 起） */
const STAGE_BASE: Record<Stage, number> = { 1: 5, 2: 2, 3: -1 };
// 注意：笔记本 / 手机扬声器基本放不出 150Hz 以下的声音，所有声音的主体频率都放在 200Hz 以上，低音只作点缀。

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
  private absorbLoop: Loop | null = null;
  private hissLoop: Loop | null = null;
  private nightLoop: Loop | null = null;
  /** 诊断用：测量最终输出音量 */
  private analyser: AnalyserNode | null = null;
  muted = readMuted();
  private wasAbsorbing = false;
  private nextBubble = 0;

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
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    comp.connect(this.analyser);

    // 1 秒白噪声，供各种“沙沙 / 撞击”声复用
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    this.absorbLoop = this.makeAbsorbLoop();
    this.hissLoop = this.makeHissLoop();
    this.nightLoop = this.makeNightLoop();
  }

  /** 诊断：音频上下文状态、是否静音、当前输出的均方根音量 */
  diagnose(): { state: string; muted: boolean; rms: number; master: number; low: number; high: number } {
    if (!this.ctx || !this.analyser) return { state: 'not-created', muted: this.muted, rms: 0, master: 0, low: 0, high: 0 };
    const buf = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    // 频段能量：low = 150Hz 以下（小扬声器放不出），high = 200Hz 以上
    const spec = new Float32Array(this.analyser.frequencyBinCount);
    this.analyser.getFloatFrequencyData(spec);
    const binHz = this.ctx.sampleRate / this.analyser.fftSize;
    let low = 0;
    let high = 0;
    spec.forEach((db, i) => {
      const e = Math.pow(10, db / 10);
      const f = i * binHz;
      if (f < 150) low += e;
      else if (f > 200) high += e;
    });
    return { state: this.ctx.state, muted: this.muted, rms: Math.sqrt(sum / buf.length), master: this.master?.gain.value ?? 0, low, high };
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

  /**
   * 吸收底噪：无音高的柔和“沙沙”吸吮声（低通噪声 + 3Hz 起伏）。
   * 旋律由 update 里的五声音阶气泡负责；底噪没有音高，所以不会和气泡打架。
   */
  private makeAbsorbLoop(): Loop {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.master!);
    const swell = ctx.createGain();
    swell.gain.value = 0.6;
    swell.connect(out);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 3;
    const depth = ctx.createGain();
    depth.gain.value = 0.35;
    lfo.connect(depth).connect(swell.gain);
    const noise = this.noiseSource(true);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.Q.value = 0.5;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 220;
    noise.connect(hp).connect(lp).connect(swell);
    noise.start();
    lfo.start();
    return {
      gain: out,
      stop: () => {
        noise.stop();
        lfo.stop();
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

  /** 黑夜：两个柔和的正弦（220Hz + 五度 330Hz）带 0.25Hz 缓慢明暗起伏，像低低的夜风。不用锯齿波（会像号声） */
  private makeNightLoop(): Loop {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.master!);
    const swell = ctx.createGain();
    swell.gain.value = 0.6;
    swell.connect(out);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.25;
    const depth = ctx.createGain();
    depth.gain.value = 0.4;
    lfo.connect(depth).connect(swell.gain);
    const a = ctx.createOscillator();
    const b = ctx.createOscillator();
    a.type = b.type = 'sine';
    a.frequency.value = 220;
    b.frequency.value = 330.5;
    const bg = ctx.createGain();
    bg.gain.value = 0.5;
    a.connect(swell);
    b.connect(bg).connect(swell);
    a.start();
    b.start();
    lfo.start();
    return {
      gain: out,
      stop: () => {
        a.stop();
        b.stop();
        lfo.stop();
      },
    };
  }

  /** 每帧调用：吸收中、阶段、当前目标的吸收进度 0..1、被光照速率、是否黑夜 */
  update(absorbing: boolean, stage: Stage, lightDamage: number, dark: boolean, progress = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    this.absorbLoop?.gain.gain.setTargetAtTime(absorbing ? 0.1 : 0, t, absorbing ? 0.05 : 0.08);
    // 吸收时按节拍冒出五声音阶的“咕嘟”气泡，音高随进度升高
    if (absorbing && !this.wasAbsorbing) {
      this.gulp(stage);
      this.nextBubble = t + 0.14;
    }
    if (absorbing && t >= this.nextBubble) {
      this.bubble(stage, progress);
      this.nextBubble = t + 0.15 + (Math.random() - 0.5) * 0.05;
    }
    this.wasAbsorbing = absorbing;
    this.hissLoop?.gain.gain.setTargetAtTime(Math.min(0.12, lightDamage * 0.02), t, 0.05);
    this.nightLoop?.gain.gain.setTargetAtTime(dark ? 0.05 : 0, t, 0.4);
  }

  /** 暂停 / 结算：所有持续音静音 */
  silenceLoops(): void {
    this.update(false, 1, 0, false, 0);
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

  /** 开始吸收：一声“吞咽”（从音阶的高音滑到低一档） */
  private gulp(stage: Stage): void {
    const b = STAGE_BASE[stage];
    this.tone(note(b + 3), 0.16, { type: 'triangle', vol: 0.2, to: note(b + 1) });
  }

  /** 吸收气泡：五声音阶上的短音，进度越高音越高；偶尔落到相邻音增加变化 */
  private bubble(stage: Stage, progress: number): void {
    const b = STAGE_BASE[stage];
    let i = b + Math.min(4, Math.floor(Math.max(0, progress) * 5));
    const r = Math.random();
    if (r < 0.2) i -= 1;
    else if (r > 0.85) i += 1;
    const f = note(i);
    this.tone(f, 0.13, { type: 'sine', vol: 0.15, to: f * 1.015 });
    this.tone(f * 2, 0.07, { type: 'triangle', vol: 0.03 });
  }

  /** 吃完一件资源：两个音阶音的轻快“叮咚” */
  pop(): void {
    this.tone(note(7), 0.12, { type: 'triangle', vol: 0.22 });
    this.tone(note(9), 0.16, { type: 'triangle', vol: 0.2, delay: 0.07 });
  }

  levelUp(stage: Stage): void {
    // C 大三和弦琶音；Lv.3 高一个八度
    const o = stage === 3 ? 2 : 1;
    [261.63, 329.63, 392.0, 523.25].forEach((f, i) => this.tone(f * o, 0.24, { type: 'triangle', vol: 0.18, delay: i * 0.07 }));
  }

  levelDown(): void {
    [392, 330, 262].forEach((f, i) => this.tone(f, 0.2, { type: 'triangle', vol: 0.16, delay: i * 0.08 }));
  }

  /** 开关的“咔哒” + 关灯下沉 / 开灯上扬 */
  lights(on: boolean): void {
    this.burst(0.03, { type: 'highpass', freq: 3000, vol: 0.3 });
    this.tone(1400, 0.025, { type: 'square', vol: 0.06 });
    if (on) this.tone(260, 0.35, { type: 'triangle', vol: 0.25, to: 620, delay: 0.03 });
    else this.tone(520, 0.55, { type: 'triangle', vol: 0.28, to: 140, delay: 0.03 });
  }

  /** 警觉过半：轻警报双音 */
  alert(): void {
    this.tone(880, 0.12, { type: 'triangle', vol: 0.14 });
    this.tone(660, 0.16, { type: 'triangle', vol: 0.14, delay: 0.14 });
  }

  /** 开始追逐 / 打开手电 */
  chase(): void {
    this.tone(440, 0.22, { type: 'triangle', vol: 0.16, to: 990 });
  }

  /** 被抓：沉闷撞击 */
  captured(): void {
    this.tone(320, 0.35, { type: 'square', vol: 0.18, to: 90 });
    this.tone(200, 0.3, { type: 'sine', vol: 0.3, to: 60 });
    this.burst(0.25, { type: 'bandpass', freq: 900, vol: 0.45 });
  }

  /** 进入终局：低沉和弦渐强 */
  finalStart(): void {
    [220, 277, 330, 440].forEach((f, i) => this.tone(f, 1.6, { type: 'triangle', vol: 0.09, delay: i * 0.08 }));
    this.tone(110, 1.8, { type: 'triangle', vol: 0.2 });
  }

  win(): void {
    [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.35, { type: 'triangle', vol: 0.16, delay: i * 0.1 }));
    this.tone(523, 1.2, { type: 'sine', vol: 0.12, delay: 0.4 });
  }

  lose(): void {
    [392, 349, 311, 262].forEach((f, i) => this.tone(f, 0.45, { type: 'triangle', vol: 0.15, delay: i * 0.18 }));
    this.tone(196, 1.2, { type: 'triangle', vol: 0.18, delay: 0.5, to: 130 });
  }
}
