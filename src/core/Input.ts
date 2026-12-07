// 输入状态。边沿事件（按下瞬间）在逻辑步消费后清空。

const PREVENT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  mouseHeld = false;
  mousePressed = false;

  constructor(canvas: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (PREVENT.has(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      this.mouseHeld = true;
      this.mousePressed = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseHeld = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  wasPressed(code: string): boolean {
    return this.pressed.has(code);
  }

  /** 屏幕方向输入：x 右为正，y 上为正 */
  axis(): { x: number; y: number } {
    const x = (this.isDown('KeyD') || this.isDown('ArrowRight') ? 1 : 0) - (this.isDown('KeyA') || this.isDown('ArrowLeft') ? 1 : 0);
    const y = (this.isDown('KeyW') || this.isDown('ArrowUp') ? 1 : 0) - (this.isDown('KeyS') || this.isDown('ArrowDown') ? 1 : 0);
    return { x, y };
  }

  consumeEdges(): void {
    this.pressed.clear();
    this.mousePressed = false;
  }

  /** 失焦/暂停/开局时清空所有按键状态 */
  clear(): void {
    this.keys.clear();
    this.pressed.clear();
    this.mouseHeld = false;
    this.mousePressed = false;
  }
}
