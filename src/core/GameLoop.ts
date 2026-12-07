// 固定逻辑步长 + requestAnimationFrame 渲染。暂停时不累计补帧。

const MAX_STEPS_PER_FRAME = 5;

export class GameLoop {
  private acc = 0;
  private last = 0;
  private running = false;
  fps = 60;

  constructor(
    private readonly stepSize: number,
    private readonly isSimulating: () => boolean,
    private readonly step: (dt: number) => void,
    private readonly render: (frameDt: number) => void,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    const frameDt = Math.min((now - this.last) / 1000, 0.25);
    this.last = now;
    if (frameDt > 0) this.fps += (1 / frameDt - this.fps) * 0.05;

    if (this.isSimulating()) {
      this.acc += frameDt;
      let steps = 0;
      while (this.acc >= this.stepSize && steps < MAX_STEPS_PER_FRAME && this.isSimulating()) {
        this.step(this.stepSize);
        this.acc -= this.stepSize;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.acc = 0;
    } else {
      this.acc = 0;
    }

    this.render(frameDt);
    requestAnimationFrame(this.tick);
  };
}
