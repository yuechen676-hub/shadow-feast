// 墨迹特效：吸收墨流、升级墨环、降级 / 被抓溅墨、吃完资源的墨点。
// 全部是不发光的扁平墨点与墨环（不新增光源）；对象池复用，数量有上限。
// 系统开启“减少动态效果”时，粒子数量减半、不做溅射。

import * as THREE from 'three';
import { THEME } from '../config/theme';
import type { Vec2 } from '../core/math';

const REDUCED = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Particle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  /** 0 = 流向目标（吸收墨流）；1 = 抛物线飞溅；2 = 原地上浮 */
  kind: 0 | 1 | 2;
  from: THREE.Vector3;
  vel: THREE.Vector3;
  size: number;
}

interface Ring {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  r0: number;
  r1: number;
}

export class InkFX {
  readonly group = new THREE.Group();
  private readonly particles: Particle[] = [];
  private readonly rings: Ring[] = [];
  private streamAcc = 0;
  /** 吸收墨流的目标点（主角位置），每帧更新 */
  private readonly sink = new THREE.Vector3();

  constructor() {
    const geo = new THREE.IcosahedronGeometry(1, 0);
    for (let i = 0; i < 90; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: THEME.player, transparent: true, depthWrite: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 8;
      this.group.add(mesh);
      this.particles.push({ mesh, mat, life: 0, maxLife: 1, kind: 0, from: new THREE.Vector3(), vel: new THREE.Vector3(), size: 0.05 });
    }
    const ringGeo = new THREE.RingGeometry(0.86, 1, 64);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: THEME.player, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.065;
      mesh.visible = false;
      mesh.renderOrder = 8;
      this.group.add(mesh);
      this.rings.push({ mesh, mat, life: 0, maxLife: 1, r0: 0, r1: 1 });
    }
  }

  private take(): Particle | null {
    return this.particles.find((p) => p.life <= 0) ?? null;
  }

  /** 升级：墨环向外扩散 */
  levelUp(at: Vec2, radius: number): void {
    const count = REDUCED ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const r = this.rings.find((x) => x.life <= 0);
      if (!r) return;
      r.maxLife = r.life = 0.7 + i * 0.25;
      r.r0 = radius * 0.9;
      r.r1 = radius * (3.2 + i * 1.2);
      r.mesh.position.x = at.x;
      r.mesh.position.z = at.z;
      r.mesh.visible = true;
    }
  }

  /** 降级 / 被抓：墨滴沿抛物线向四周飞溅 */
  splash(at: Vec2, radius: number, count = 16, color: string = THEME.player): void {
    const n = REDUCED ? Math.ceil(count / 2) : count;
    for (let i = 0; i < n; i++) {
      const p = this.take();
      if (!p) return;
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const speed = 1.2 + Math.random() * 1.6;
      p.kind = REDUCED ? 2 : 1;
      p.maxLife = p.life = 0.6 + Math.random() * 0.35;
      p.from.set(at.x + Math.cos(a) * radius * 0.6, 0.1, at.z + Math.sin(a) * radius * 0.6);
      p.vel.set(Math.cos(a) * speed, 1.4 + Math.random() * 1.2, Math.sin(a) * speed);
      p.size = radius * (0.08 + Math.random() * 0.08);
      p.mat.color.set(color);
      p.mesh.position.copy(p.from);
      p.mesh.visible = true;
    }
  }

  /** 吃完一件资源：原地冒出一小团墨点 */
  puff(at: Vec2, count = 8): void {
    const n = REDUCED ? Math.ceil(count / 2) : count;
    for (let i = 0; i < n; i++) {
      const p = this.take();
      if (!p) return;
      p.kind = 2;
      p.maxLife = p.life = 0.5 + Math.random() * 0.4;
      p.from.set(at.x + (Math.random() - 0.5) * 0.4, 0.08, at.z + (Math.random() - 0.5) * 0.4);
      p.vel.set((Math.random() - 0.5) * 0.3, 0.7 + Math.random() * 0.5, (Math.random() - 0.5) * 0.3);
      p.size = 0.04 + Math.random() * 0.03;
      p.mat.color.set(THEME.player);
      p.mesh.position.copy(p.from);
      p.mesh.visible = true;
    }
  }

  /**
   * 每帧更新。source 不为空时表示正在吸收：从 source 多边形内随机取点，墨点流向主角。
   */
  update(dt: number, player: Vec2, playerRadius: number, source: Vec2[] | null): void {
    this.sink.set(player.x, 0.08, player.z);

    if (source && source.length >= 3) {
      this.streamAcc += dt * (REDUCED ? 9 : 18);
      while (this.streamAcc >= 1) {
        this.streamAcc -= 1;
        const p = this.take();
        if (!p) break;
        const q = randomPointInPolygon(source);
        p.kind = 0;
        p.maxLife = p.life = 0.45 + Math.random() * 0.25;
        p.from.set(q.x, 0.06, q.z);
        p.size = Math.max(0.035, playerRadius * (0.09 + Math.random() * 0.06));
        p.mat.color.set(THEME.player);
        p.mesh.position.copy(p.from);
        p.mesh.visible = true;
      }
    } else {
      this.streamAcc = 0;
    }

    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      const k = 1 - Math.max(0, p.life) / p.maxLife; // 0 → 1
      if (p.kind === 0) {
        // 流向主角：先慢后快，沿途轻微抬起成弧线
        const e = k * k;
        p.mesh.position.lerpVectors(p.from, this.sink, e);
        p.mesh.position.y += Math.sin(k * Math.PI) * 0.12;
        p.mesh.scale.setScalar(p.size * (1 - 0.5 * k));
        p.mat.opacity = 0.9;
      } else if (p.kind === 1) {
        const t = k * p.maxLife;
        p.mesh.position.set(p.from.x + p.vel.x * t, Math.max(0.03, p.from.y + p.vel.y * t - 4.5 * t * t), p.from.z + p.vel.z * t);
        p.mesh.scale.setScalar(p.size);
        p.mat.opacity = 0.95 * (1 - k * k);
      } else {
        const t = k * p.maxLife;
        p.mesh.position.set(p.from.x + p.vel.x * t, p.from.y + p.vel.y * t, p.from.z + p.vel.z * t);
        p.mesh.scale.setScalar(p.size * (1 - 0.6 * k));
        p.mat.opacity = 0.8 * (1 - k);
      }
      if (p.life <= 0) p.mesh.visible = false;
    }

    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      const k = 1 - Math.max(0, r.life) / r.maxLife;
      const ease = 1 - (1 - k) * (1 - k);
      r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * ease);
      r.mat.opacity = 0.75 * (1 - k);
      if (r.life <= 0) r.mesh.visible = false;
    }
  }
}

/** 凸 / 星形多边形内随机取点（扇形三角形按面积加权） */
function randomPointInPolygon(poly: Vec2[]): Vec2 {
  const o = poly[0];
  const areas: number[] = [];
  let total = 0;
  for (let i = 1; i < poly.length - 1; i++) {
    const a = poly[i];
    const b = poly[i + 1];
    const area = Math.abs((a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x)) / 2;
    areas.push(area);
    total += area;
  }
  let pick = Math.random() * total;
  let idx = 0;
  while (idx < areas.length - 1 && pick > areas[idx]) pick -= areas[idx++];
  const a = poly[idx + 1];
  const b = poly[idx + 2];
  let u = Math.random();
  let v = Math.random();
  if (u + v > 1) {
    u = 1 - u;
    v = 1 - v;
  }
  return { x: o.x + (a.x - o.x) * u + (b.x - o.x) * v, z: o.z + (a.z - o.z) * u + (b.z - o.z) * v };
}
