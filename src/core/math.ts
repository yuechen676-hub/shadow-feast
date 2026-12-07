// XZ 平面几何工具。玩法判定与投影渲染共用这里的多边形数据。

export interface Vec2 {
  x: number;
  z: number;
}

export interface AABB {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const degToRad = (d: number): number => (d * Math.PI) / 180;

/** 分段线性插值，points 需按 x 升序 */
export function piecewise(points: readonly (readonly [number, number])[], x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x <= x1) {
      const [x0, y0] = points[i - 1];
      return lerp(y0, y1, (x - x0) / (x1 - x0));
    }
  }
  return points[points.length - 1][1];
}

/** Andrew 单调链凸包 */
export function convexHull(points: Vec2[]): Vec2[] {
  // 量化到 1e-7 网格：避免 cos(-90°)≈6e-17 之类的浮点残差制造“近似共线”点导致凸包出错
  const q = (v: number) => Math.round(v * 1e7) / 1e7;
  const pts = points.map((p) => ({ x: q(p.x), z: q(p.z) })).sort((a, b) => a.x - b.x || a.z - b.z);
  if (pts.length < 3) return pts;
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const lower: Vec2[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-9) lower.pop();
    lower.push(p);
  }
  const upper: Vec2[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-9) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/** Sutherland–Hodgman：把多边形裁剪到矩形内 */
export function clipPolygonToAABB(poly: Vec2[], b: AABB): Vec2[] {
  const atX = (a: Vec2, c: Vec2, x: number): Vec2 => ({ x, z: a.z + ((c.z - a.z) * (x - a.x)) / (c.x - a.x) });
  const atZ = (a: Vec2, c: Vec2, z: number): Vec2 => ({ x: a.x + ((c.x - a.x) * (z - a.z)) / (c.z - a.z), z });
  const planes: [(p: Vec2) => boolean, (a: Vec2, c: Vec2) => Vec2][] = [
    [(p) => p.x >= b.minX, (a, c) => atX(a, c, b.minX)],
    [(p) => p.x <= b.maxX, (a, c) => atX(a, c, b.maxX)],
    [(p) => p.z >= b.minZ, (a, c) => atZ(a, c, b.minZ)],
    [(p) => p.z <= b.maxZ, (a, c) => atZ(a, c, b.maxZ)],
  ];
  let out = poly;
  for (const [inside, intersect] of planes) {
    if (out.length === 0) break;
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const cur = input[i];
      const prev = input[(i + input.length - 1) % input.length];
      const ci = inside(cur);
      const pi = inside(prev);
      if (ci) {
        if (!pi) out.push(intersect(prev, cur));
        out.push(cur);
      } else if (pi) {
        out.push(intersect(prev, cur));
      }
    }
  }
  return out;
}

export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

export function closestPointOnSegment(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / len2, 0, 1) : 0;
  return { x: a.x + dx * t, z: a.z + dz * t };
}

/** 点到多边形的距离与最近点；点在内部时距离为 0、最近点为自身 */
export function distanceToPolygon(p: Vec2, poly: Vec2[]): { dist: number; point: Vec2 } {
  if (poly.length === 0) return { dist: Infinity, point: p };
  if (poly.length >= 3 && pointInPolygon(p, poly)) return { dist: 0, point: p };
  let best = Infinity;
  let bestPt = p;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const q = closestPointOnSegment(p, poly[j], poly[i]);
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d < best) {
      best = d;
      bestPt = q;
    }
  }
  return { dist: best, point: bestPt };
}

/** Liang–Barsky：线段是否穿过矩形 */
export function segmentIntersectsAABB(a: Vec2, b: Vec2, box: AABB): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const p = [-dx, dx, -dz, dz];
  const q = [a.x - box.minX, box.maxX - a.x, a.z - box.minZ, box.maxZ - a.z];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return true;
}

export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);

/** 射线与矩形的进入距离（d 为单位向量）；未命中返回 Infinity */
export function rayAABB(o: Vec2, d: Vec2, b: AABB): number {
  let tmin = -Infinity;
  let tmax = Infinity;
  const axes: [number, number, number, number][] = [
    [o.x, d.x, b.minX, b.maxX],
    [o.z, d.z, b.minZ, b.maxZ],
  ];
  for (const [oc, dc, lo, hi] of axes) {
    if (Math.abs(dc) < 1e-12) {
      if (oc < lo || oc > hi) return Infinity;
    } else {
      let t1 = (lo - oc) / dc;
      let t2 = (hi - oc) / dc;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return Infinity;
    }
  }
  if (tmax < 0) return Infinity;
  return Math.max(tmin, 0);
}

/** 射线从矩形内部射出到边界的距离 */
export function rayExitAABB(o: Vec2, d: Vec2, b: AABB): number {
  const tx = d.x > 1e-12 ? (b.maxX - o.x) / d.x : d.x < -1e-12 ? (b.minX - o.x) / d.x : Infinity;
  const tz = d.z > 1e-12 ? (b.maxZ - o.z) / d.z : d.z < -1e-12 ? (b.minZ - o.z) / d.z : Infinity;
  return Math.max(0, Math.min(tx, tz));
}

/** 角度差归一化到 (-π, π] */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

/** 把圆推出矩形，返回是否发生碰撞（原地修改 pos） */
export function resolveCircleAABB(pos: Vec2, r: number, box: AABB): boolean {
  const cx = clamp(pos.x, box.minX, box.maxX);
  const cz = clamp(pos.z, box.minZ, box.maxZ);
  const dx = pos.x - cx;
  const dz = pos.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return false;
  if (d2 > 1e-12) {
    const d = Math.sqrt(d2);
    pos.x = cx + (dx / d) * r;
    pos.z = cz + (dz / d) * r;
    return true;
  }
  // 圆心在矩形内：沿最小穿透轴推出
  const left = pos.x - box.minX;
  const right = box.maxX - pos.x;
  const top = pos.z - box.minZ;
  const bottom = box.maxZ - pos.z;
  const m = Math.min(left, right, top, bottom);
  if (m === left) pos.x = box.minX - r;
  else if (m === right) pos.x = box.maxX + r;
  else if (m === top) pos.z = box.minZ - r;
  else pos.z = box.maxZ + r;
  return true;
}
