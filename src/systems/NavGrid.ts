// 守卫导航：0.2 单位网格 A*（8 邻接、禁止切角）+ 视线平滑。障碍按守卫半径膨胀。

import { ROOM } from '../config/room';
import { segmentIntersectsAABB, type AABB, type Vec2 } from '../core/math';

const SQRT2 = Math.SQRT2;

export class NavGrid {
  readonly cell = 0.2;
  readonly cols: number;
  readonly rows: number;
  private readonly blocked: Uint8Array;
  private readonly inflated: AABB[];

  constructor(solids: AABB[], private readonly radius: number) {
    this.cols = Math.round(ROOM.width / this.cell);
    this.rows = Math.round(ROOM.depth / this.cell);
    this.inflated = solids.map((b) => ({
      minX: b.minX - radius,
      maxX: b.maxX + radius,
      minZ: b.minZ - radius,
      maxZ: b.maxZ + radius,
    }));
    this.blocked = new Uint8Array(this.cols * this.rows);
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++) this.blocked[r * this.cols + c] = this.isFree(this.center(c, r)) ? 0 : 1;
  }

  center(c: number, r: number): Vec2 {
    return { x: (c + 0.5) * this.cell, z: (r + 0.5) * this.cell };
  }

  isFree(p: Vec2): boolean {
    const r = this.radius;
    if (p.x < r || p.x > ROOM.width - r || p.z < r || p.z > ROOM.depth - r) return false;
    for (const b of this.inflated) if (p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ) return false;
    return true;
  }

  lineClear(a: Vec2, b: Vec2): boolean {
    for (const box of this.inflated) if (segmentIntersectsAABB(a, b, box)) return false;
    return true;
  }

  private cellOf(p: Vec2): [number, number] {
    const c = Math.min(this.cols - 1, Math.max(0, Math.floor(p.x / this.cell)));
    const r = Math.min(this.rows - 1, Math.max(0, Math.floor(p.z / this.cell)));
    return [c, r];
  }

  private nearestFree(c: number, r: number): number {
    if (!this.blocked[r * this.cols + c]) return r * this.cols + c;
    for (let ring = 1; ring < Math.max(this.cols, this.rows); ring++) {
      let best = -1;
      let bestD = Infinity;
      for (let dr = -ring; dr <= ring; dr++)
        for (let dc = -ring; dc <= ring; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
          const cc = c + dc;
          const rr = r + dr;
          if (cc < 0 || rr < 0 || cc >= this.cols || rr >= this.rows || this.blocked[rr * this.cols + cc]) continue;
          const d = dc * dc + dr * dr;
          if (d < bestD) {
            bestD = d;
            best = rr * this.cols + cc;
          }
        }
      if (best >= 0) return best;
    }
    return -1;
  }

  /** 返回从 from 到 to 的路点（不含起点）；不可达时返回空数组 */
  findPath(from: Vec2, to: Vec2): Vec2[] {
    if (this.isFree(from) && this.isFree(to) && this.lineClear(from, to)) return [{ ...to }];
    const start = this.nearestFree(...this.cellOf(from));
    const goal = this.nearestFree(...this.cellOf(to));
    if (start < 0 || goal < 0) return [];

    const n = this.cols * this.rows;
    const g = new Float32Array(n).fill(Infinity);
    const came = new Int32Array(n).fill(-1);
    const closed = new Uint8Array(n);
    const heap = new MinHeap();
    const gc = goal % this.cols;
    const gr = Math.floor(goal / this.cols);
    const h = (i: number) => {
      const dx = Math.abs((i % this.cols) - gc);
      const dz = Math.abs(Math.floor(i / this.cols) - gr);
      return Math.max(dx, dz) + (SQRT2 - 1) * Math.min(dx, dz);
    };
    g[start] = 0;
    heap.push(start, h(start));
    let found = false;
    while (heap.size > 0) {
      const cur = heap.pop();
      if (cur === goal) {
        found = true;
        break;
      }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cc = cur % this.cols;
      const cr = Math.floor(cur / this.cols);
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const nc = cc + dc;
          const nr = cr + dr;
          if (nc < 0 || nr < 0 || nc >= this.cols || nr >= this.rows) continue;
          const ni = nr * this.cols + nc;
          if (this.blocked[ni] || closed[ni]) continue;
          // 禁止切角
          if (dr && dc && (this.blocked[cr * this.cols + nc] || this.blocked[nr * this.cols + cc])) continue;
          const ng = g[cur] + (dr && dc ? SQRT2 : 1);
          if (ng < g[ni]) {
            g[ni] = ng;
            came[ni] = cur;
            heap.push(ni, ng + h(ni));
          }
        }
    }
    if (!found) return [];

    const cells: Vec2[] = [];
    for (let i = goal; i !== -1 && i !== start; i = came[i]) cells.push(this.center(i % this.cols, Math.floor(i / this.cols)));
    cells.reverse();
    if (this.isFree(to)) cells.push({ ...to });

    // 视线平滑：从当前点跳到最远的可直达路点
    const out: Vec2[] = [];
    let cur = from;
    let i = 0;
    while (i < cells.length) {
      let j = i;
      for (let k = cells.length - 1; k > i; k--) {
        if (this.lineClear(cur, cells[k])) {
          j = k;
          break;
        }
      }
      out.push(cells[j]);
      cur = cells[j];
      i = j + 1;
    }
    return out;
  }
}

class MinHeap {
  private ids: number[] = [];
  private keys: number[] = [];
  get size(): number {
    return this.ids.length;
  }
  push(id: number, key: number): void {
    this.ids.push(id);
    this.keys.push(key);
    let i = this.ids.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= this.keys[i]) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop(): number {
    const top = this.ids[0];
    const lastId = this.ids.pop()!;
    const lastKey = this.keys.pop()!;
    if (this.ids.length > 0) {
      this.ids[0] = lastId;
      this.keys[0] = lastKey;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.ids.length && this.keys[l] < this.keys[m]) m = l;
        if (r < this.ids.length && this.keys[r] < this.keys[m]) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
  private swap(a: number, b: number): void {
    [this.ids[a], this.ids[b]] = [this.ids[b], this.ids[a]];
    [this.keys[a], this.keys[b]] = [this.keys[b], this.keys[a]];
  }
}
