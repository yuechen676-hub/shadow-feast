// 地面多边形、玩家墨团、守卫视图。只读 GameState。

import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { PALETTE } from '../config/palette';
import { INK, INK_PALETTE } from '../config/style';
import type { GuardState, PlayerState, ResourceState } from '../core/GameState';
import type { Vec2 } from '../core/math';

/** 星形多边形（凸多边形或以 0 号顶点为中心的视野扇形）→ 扇形三角化地面网格 + 轮廓线 */
export class PolyMesh {
  readonly fill: THREE.Mesh;
  readonly outline: THREE.LineLoop;
  readonly fillMat: THREE.MeshBasicMaterial;
  readonly lineMat: THREE.LineBasicMaterial;
  private readonly pos: THREE.BufferAttribute;
  private readonly geo: THREE.BufferGeometry;
  private readonly lineGeo: THREE.BufferGeometry;

  constructor(
    private readonly y: number,
    private readonly maxVerts = 24,
    opts: { blending?: THREE.Blending; renderOrder?: number } = {},
  ) {
    this.pos = new THREE.BufferAttribute(new Float32Array(maxVerts * 3), 3);
    this.pos.setUsage(THREE.DynamicDrawUsage);
    const idx = new Uint16Array((maxVerts - 2) * 3);
    for (let i = 0; i < maxVerts - 2; i++) idx.set([0, i + 2, i + 1], i * 3);

    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', this.pos);
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.fillMat = new THREE.MeshBasicMaterial({
      color: PALETTE.shadow,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: opts.blending ?? THREE.NormalBlending,
    });
    this.fill = new THREE.Mesh(this.geo, this.fillMat);
    this.fill.renderOrder = opts.renderOrder ?? 1;

    this.lineGeo = new THREE.BufferGeometry();
    this.lineGeo.setAttribute('position', this.pos);
    this.lineMat = new THREE.LineBasicMaterial({ color: PALETTE.targetOutline, transparent: true, depthWrite: false });
    this.outline = new THREE.LineLoop(this.lineGeo, this.lineMat);
    this.outline.renderOrder = (opts.renderOrder ?? 1) + 1;
    this.outline.visible = false;
  }

  addTo(scene: THREE.Object3D): this {
    scene.add(this.fill, this.outline);
    return this;
  }

  setPolygon(poly: Vec2[]): void {
    const n = Math.min(poly.length, this.maxVerts);
    for (let i = 0; i < n; i++) this.pos.setXYZ(i, poly[i].x, this.y, poly[i].z);
    this.pos.needsUpdate = true;
    this.geo.setDrawRange(0, Math.max(0, n - 2) * 3);
    this.lineGeo.setDrawRange(0, n);
    this.geo.computeBoundingSphere();
    this.lineGeo.boundingSphere = this.geo.boundingSphere;
    this.fill.visible = n >= 3;
    if (n < 3) this.outline.visible = false;
  }

  setOutline(visible: boolean, color?: string, opacity = 1): void {
    this.outline.visible = visible && this.fill.visible;
    if (color) this.lineMat.color.set(color);
    this.lineMat.opacity = opacity;
  }

  hide(): void {
    this.fill.visible = false;
    this.outline.visible = false;
  }
}

export type ShadowMode = 'active' | 'target' | 'locked' | 'idle' | 'depleted';

export function styleShadow(v: PolyMesh, r: ResourceState, mode: ShadowMode, t: number, debugOutline: boolean, dark: number): void {
  const ratio = r.initial > 0 ? r.remaining / r.initial : 0;
  if (r.kind === 'fragment' && r.remaining <= 0) return v.hide();
  if (mode === 'depleted') {
    v.fillMat.color.set(PALETTE.shadowDepleted);
    v.fillMat.opacity = 0.22 * (1 - dark * 0.5);
  } else {
    v.fillMat.color.set(r.kind === 'fragment' ? PALETTE.fragment : INK ? INK_PALETTE.shadow : PALETTE.shadow);
    const pulse = mode === 'active' ? 0.08 * Math.sin(t * 14) : 0;
    v.fillMat.opacity = 0.28 + 0.32 * ratio + pulse + (r.kind === 'fragment' ? 0.2 : 0);
  }
  if (mode === 'active') v.setOutline(true, PALETTE.targetOutline, 1);
  else if (mode === 'target') v.setOutline(true, PALETTE.targetOutline, 0.55 + 0.35 * Math.sin(t * 5));
  else if (mode === 'locked') v.setOutline(true, PALETTE.lockedOutline, 0.45);
  else if (r.kind === 'fragment') v.setOutline(true, PALETTE.fragmentOutline, 0.5 + 0.3 * Math.sin(t * 3));
  else if (debugOutline && mode !== 'depleted') v.setOutline(true, PALETTE.debug, 0.8);
  // 黑暗中暗色影子与地板对比不足：给可吃的影子加淡轮廓（可读性不只依赖颜色）
  else v.setOutline(mode === 'idle' && dark > 0.05, PALETTE.fragmentOutline, 0.4 * dark);
}

/** 贴地墨团 + 两只浅色眼睛，边缘随时间蠕动 */
export class PlayerView {
  readonly group = new THREE.Group();
  private readonly bodyGeo: THREE.CircleGeometry;
  private readonly baseAngles: number[] = [];
  private readonly eyes: THREE.Mesh[] = [];
  private readonly pupils: THREE.Mesh[] = [];
  private readonly halo: THREE.Mesh;
  private readonly haloMat: THREE.MeshBasicMaterial;
  private readonly bodyMat: THREE.MeshBasicMaterial;

  constructor() {
    this.bodyGeo = new THREE.CircleGeometry(1, 48);
    const p = this.bodyGeo.getAttribute('position');
    for (let i = 0; i < p.count; i++) this.baseAngles.push(Math.atan2(p.getY(i), p.getX(i)));
    this.bodyMat = new THREE.MeshBasicMaterial({ color: PALETTE.on.player });
    const body = new THREE.Mesh(this.bodyGeo, this.bodyMat);
    body.rotation.x = -Math.PI / 2;
    body.position.y = 0.05;
    body.renderOrder = 6;
    // 墨团本身就是墨，不需要描边
    this.bodyMat.userData.outlineParameters = { visible: false };

    // 暗处可读性：淡色外轮廓
    this.haloMat = new THREE.MeshBasicMaterial({ color: '#8f88b8', transparent: true, opacity: 0, depthWrite: false });
    this.halo = new THREE.Mesh(this.bodyGeo, this.haloMat);
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.position.y = 0.045;
    this.halo.renderOrder = 5;
    this.haloMat.userData.outlineParameters = { visible: false };
    this.group.add(this.halo, body);

    const eyeGeo = new THREE.SphereGeometry(1, 12, 8);
    const eyeMat = new THREE.MeshBasicMaterial({ color: '#EDE8F4' });
    const pupilMat = new THREE.MeshBasicMaterial({ color: '#131219' });
    pupilMat.userData.outlineParameters = { visible: false };
    for (let i = 0; i < 2; i++) {
      const e = new THREE.Mesh(eyeGeo, eyeMat);
      const pu = new THREE.Mesh(eyeGeo, pupilMat);
      this.eyes.push(e);
      this.pupils.push(pu);
      this.group.add(e, pu);
    }
  }

  update(p: PlayerState, t: number, absorbing: boolean, dark: number, invulnerable: boolean): void {
    const hurt = p.lightDamage > 0;
    this.group.position.set(p.pos.x, 0, p.pos.z);
    this.group.visible = !invulnerable || Math.sin(t * 30) > -0.3;
    const r = p.radius;

    const pos = this.bodyGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 1; i < pos.count; i++) {
      const a = this.baseAngles[i];
      let k = 1 + 0.05 * Math.sin(3 * a + t * 2.1) + 0.035 * Math.sin(5 * a - t * 3.3);
      if (absorbing) k += 0.06 * Math.sin(8 * a + t * 12);
      if (p.lightDamage > 0) k -= 0.05 * Math.abs(Math.sin(11 * a + t * 9));
      if (p.moving) k += 0.08 * Math.max(0, Math.cos(a - Math.atan2(-p.facing.z, p.facing.x)));
      pos.setXY(i, Math.cos(a) * k * r, Math.sin(a) * k * r);
    }
    pos.needsUpdate = true;
    // 被光照：红色外圈闪烁，身体边缘“蒸发”抖动
    this.halo.scale.setScalar(hurt ? 1.2 + 0.05 * Math.sin(t * 20) : 1.12);
    this.haloMat.color.set(hurt ? PALETTE.danger : '#8f88b8');
    this.haloMat.opacity = hurt ? 0.45 + 0.25 * Math.sin(t * 12) : 0.55 * dark;
    this.bodyMat.color.set(PALETTE.on.player).lerp(new THREE.Color(PALETTE.off.player), dark);

    const f = p.facing;
    const side = { x: -f.z, z: f.x };
    const er = r * 0.17;
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? -1 : 1;
      const ex = f.x * r * 0.35 + side.x * s * r * 0.32;
      const ez = f.z * r * 0.35 + side.z * s * r * 0.32;
      const blink = Math.sin(t * 0.9 + i * 0.05) > 0.985 ? 0.15 : 1;
      this.eyes[i].position.set(ex, 0.07 + er, ez);
      this.eyes[i].scale.set(er, er * blink, er);
      this.pupils[i].position.set(ex + f.x * er * 0.55, 0.07 + er * 1.15, ez + f.z * er * 0.55);
      this.pupils[i].scale.setScalar(er * 0.5 * blink);
    }
  }
}

/** 胶囊身体 + 球头 + 手电 */
export class GuardView {
  readonly group = new THREE.Group();
  private readonly torchLens: THREE.MeshBasicMaterial;
  private readonly body: THREE.Mesh;

  constructor() {
    const h = BALANCE.guard.height;
    const r = BALANCE.guard.radius * 0.8;
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#4f5d7a', roughness: 1, flatShading: true });
    this.body = new THREE.Mesh(new THREE.CapsuleGeometry(r, h - r * 2 - 0.3, 4, 10), bodyMat);
    this.body.position.y = (h - 0.3) / 2 + 0.02;
    const head = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.16, 1),
      new THREE.MeshStandardMaterial({ color: '#e3c4a0', roughness: 1, flatShading: true }),
    );
    head.position.y = h - 0.15;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 10), bodyMat);
    cap.position.y = h - 0.05;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.12), bodyMat);
    visor.position.set(0, h - 0.07, 0.17);

    const torch = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8), new THREE.MeshStandardMaterial({ color: '#2b2b33' }));
    handle.rotation.x = Math.PI / 2;
    this.torchLens = new THREE.MeshBasicMaterial({ color: '#555' });
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10), this.torchLens);
    lens.rotation.x = Math.PI / 2;
    lens.position.z = 0.12;
    torch.add(handle, lens);
    torch.position.set(r + 0.06, 0.7, 0.12);

    this.group.add(this.body, head, cap, visor, torch);
  }

  update(g: GuardState, t: number, drained: boolean): void {
    this.group.position.set(g.pos.x, 0, g.pos.z);
    this.group.rotation.y = Math.atan2(g.facing.x, g.facing.z);
    this.torchLens.color.set(g.flashlightOn ? '#FFF6CC' : '#555');
    // 走路的轻微起伏；被吞噬时颤抖
    const bob = g.speed > 0 ? Math.abs(Math.sin(t * 9)) * 0.04 : 0;
    this.group.position.y = bob;
    this.body.scale.x = drained ? 1 + Math.sin(t * 40) * 0.05 : 1;
  }
}
