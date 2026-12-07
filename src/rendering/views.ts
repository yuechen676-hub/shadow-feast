// 地面多边形、玩家墨团、守卫视图。只读 GameState。

import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { THEME } from '../config/theme';
import { mat } from './furniture';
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
      color: THEME.shadow,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: opts.blending ?? THREE.NormalBlending,
    });
    this.fill = new THREE.Mesh(this.geo, this.fillMat);
    this.fill.renderOrder = opts.renderOrder ?? 1;

    this.lineGeo = new THREE.BufferGeometry();
    this.lineGeo.setAttribute('position', this.pos);
    this.lineMat = new THREE.LineBasicMaterial({ color: THEME.target, transparent: true, depthWrite: false });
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
    v.fillMat.color.set(THEME.shadowDepleted);
    v.fillMat.opacity = 0.22 * (1 - dark * 0.5);
  } else {
    v.fillMat.color.set(r.kind === 'fragment' ? THEME.fragment : THEME.shadow);
    const pulse = mode === 'active' ? 0.08 * Math.sin(t * 14) : 0;
    v.fillMat.opacity = 0.28 + 0.32 * ratio + pulse + (r.kind === 'fragment' ? 0.2 : 0);
  }
  if (mode === 'active') v.setOutline(true, THEME.target, 1);
  else if (mode === 'target') v.setOutline(true, THEME.target, 0.55 + 0.35 * Math.sin(t * 5));
  else if (mode === 'locked') v.setOutline(true, THEME.locked, 0.45);
  else if (r.kind === 'fragment') v.setOutline(true, THEME.fragmentMark, 0.5 + 0.3 * Math.sin(t * 3));
  else if (debugOutline && mode !== 'depleted') v.setOutline(true, THEME.debug, 0.8);
  // 黑暗中暗色影子与地板对比不足：给可吃的影子加淡轮廓（可读性不只依赖颜色）
  else v.setOutline(mode === 'idle' && dark > 0.05, THEME.playerHalo, 0.4 * dark);
}

/**
 * 主角墨团：贴地的墨迹。
 * - 边缘缓慢蠕动；Lv.1 光滑小墨滴，Lv.2 三条短触须，Lv.3 六条长触须（缓慢旋转、伸缩）
 * - 身边绕着几颗小墨滴（随阶段增多），身上一点光泽
 * - 被光照时边缘“蒸发”：墨点向上飘散并淡出
 */
export class PlayerView {
  readonly group = new THREE.Group();
  private readonly bodyGeo: THREE.CircleGeometry;
  private readonly baseAngles: number[] = [];
  private readonly eyes: THREE.Mesh[] = [];
  private readonly pupils: THREE.Mesh[] = [];
  private readonly halo: THREE.Mesh;
  private readonly haloMat: THREE.MeshBasicMaterial;
  private readonly bodyMat: THREE.MeshBasicMaterial;
  private readonly sheen: THREE.Mesh;
  private readonly drops: THREE.Mesh[] = [];
  private readonly vapor: { mesh: THREE.Mesh; life: number; vx: number; vz: number }[] = [];
  private readonly vaporMat: THREE.MeshBasicMaterial;
  private vaporAcc = 0;

  constructor() {
    this.bodyGeo = new THREE.CircleGeometry(1, 96);
    const p = this.bodyGeo.getAttribute('position');
    for (let i = 0; i < p.count; i++) this.baseAngles.push(Math.atan2(p.getY(i), p.getX(i)));
    this.bodyMat = new THREE.MeshBasicMaterial({ color: THEME.player });
    const body = new THREE.Mesh(this.bodyGeo, this.bodyMat);
    body.rotation.x = -Math.PI / 2;
    body.position.y = 0.05;
    body.renderOrder = 6;

    // 暗处可读性 / 被光照警示：外轮廓
    this.haloMat = new THREE.MeshBasicMaterial({ color: THEME.playerHalo, transparent: true, opacity: 0, depthWrite: false });
    this.halo = new THREE.Mesh(this.bodyGeo, this.haloMat);
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.position.y = 0.045;
    this.halo.renderOrder = 5;
    this.group.add(this.halo, body);

    // 光泽：朝向屏幕上方（远离相机的 -X-Z 方向）的一小块高光
    this.sheen = new THREE.Mesh(
      new THREE.CircleGeometry(1, 24),
      new THREE.MeshBasicMaterial({ color: THEME.playerSheen, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.sheen.rotation.x = -Math.PI / 2;
    this.sheen.position.y = 0.055;
    this.sheen.renderOrder = 7;
    this.group.add(this.sheen);

    // 绕身小墨滴
    const dropGeo = new THREE.CircleGeometry(1, 16);
    for (let i = 0; i < 6; i++) {
      const d = new THREE.Mesh(dropGeo, this.bodyMat);
      d.rotation.x = -Math.PI / 2;
      d.position.y = 0.05;
      d.renderOrder = 6;
      this.drops.push(d);
      this.group.add(d);
    }

    // 蒸发墨点（对象池）
    this.vaporMat = new THREE.MeshBasicMaterial({ color: THEME.player, transparent: true, opacity: 0.8, depthWrite: false });
    const vaporGeo = new THREE.IcosahedronGeometry(1, 0);
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(vaporGeo, this.vaporMat.clone());
      m.visible = false;
      this.vapor.push({ mesh: m, life: 0, vx: 0, vz: 0 });
      this.group.add(m);
    }

    const eyeGeo = new THREE.SphereGeometry(1, 16, 10);
    const eyeMat = new THREE.MeshBasicMaterial({ color: THEME.eye });
    const pupilMat = new THREE.MeshBasicMaterial({ color: THEME.pupil });
    for (let i = 0; i < 2; i++) {
      const e = new THREE.Mesh(eyeGeo, eyeMat);
      const pu = new THREE.Mesh(eyeGeo, pupilMat);
      this.eyes.push(e);
      this.pupils.push(pu);
      this.group.add(e, pu);
    }
  }

  update(p: PlayerState, t: number, absorbing: boolean, dark: number, invulnerable: boolean, dt = 1 / 60): void {
    const hurt = p.lightDamage > 0;
    this.group.position.set(p.pos.x, 0, p.pos.z);
    this.group.visible = !invulnerable || Math.sin(t * 30) > -0.3;
    const r = p.radius;

    // —— 轮廓 ——
    const tendrils = p.stage === 1 ? 0 : p.stage === 2 ? 3 : 6;
    const tLen = p.stage === 2 ? 0.3 : 0.5;
    const tSharp = p.stage === 2 ? 12 : 18;
    const faceA = Math.atan2(-p.facing.z, p.facing.x); // 圆在 XY 平面，旋转到地面后 y → -z
    const pos = this.bodyGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 1; i < pos.count; i++) {
      const a = this.baseAngles[i];
      let k = 1 + 0.05 * Math.sin(3 * a + t * 2.1) + 0.035 * Math.sin(5 * a - t * 3.3);
      for (let j = 0; j < tendrils; j++) {
        const c = (j * Math.PI * 2) / tendrils + t * 0.25 + 0.3 * Math.sin(t * 0.7 + j);
        const reach = tLen * (0.75 + 0.25 * Math.sin(t * 2 + j * 1.7));
        k += reach * Math.pow(Math.max(0, Math.cos(a - c)), tSharp);
      }
      if (absorbing) k += 0.06 * Math.sin(8 * a + t * 12);
      if (hurt) k -= 0.06 * Math.abs(Math.sin(11 * a + t * 9));
      if (p.moving) k += 0.1 * Math.pow(Math.max(0, Math.cos(a - faceA)), 2);
      pos.setXY(i, Math.cos(a) * k * r, Math.sin(a) * k * r);
    }
    pos.needsUpdate = true;

    // —— 外轮廓：被光照时警示色闪烁；关灯后淡色轮廓 ——
    this.halo.scale.setScalar(hurt ? 1.2 + 0.05 * Math.sin(t * 20) : 1.12);
    this.haloMat.color.set(hurt ? THEME.danger : THEME.playerHalo);
    this.haloMat.opacity = hurt ? 0.45 + 0.25 * Math.sin(t * 12) : 0.55 * dark;
    this.bodyMat.color.set(THEME.player).lerp(new THREE.Color(THEME.playerNight), dark);

    // —— 光泽 ——
    this.sheen.position.x = -0.32 * r;
    this.sheen.position.z = -0.32 * r;
    this.sheen.rotation.z = Math.PI / 4;
    this.sheen.scale.set(r * 0.3, r * 0.13, 1);

    // —— 绕身小墨滴 ——
    const dropCount = p.stage === 1 ? 2 : p.stage === 2 ? 4 : 6;
    this.drops.forEach((d, i) => {
      d.visible = i < dropCount;
      if (!d.visible) return;
      const a = (i / dropCount) * Math.PI * 2 + t * (0.5 + 0.1 * i);
      const dist = r * (1.3 + 0.12 * Math.sin(t * 1.7 + i * 2.1));
      d.position.x = Math.cos(a) * dist;
      d.position.z = Math.sin(a) * dist;
      d.scale.setScalar(r * (0.1 + 0.04 * Math.sin(t * 2.3 + i)));
    });

    // —— 蒸发 ——
    if (hurt) {
      this.vaporAcc += dt * (8 + p.lightDamage * 3);
      while (this.vaporAcc >= 1) {
        this.vaporAcc -= 1;
        const v = this.vapor.find((x) => x.life <= 0);
        if (!v) break;
        const a = Math.random() * Math.PI * 2;
        v.life = 1;
        v.mesh.visible = true;
        v.mesh.position.set(Math.cos(a) * r * 0.9, 0.08, Math.sin(a) * r * 0.9);
        v.vx = Math.cos(a) * 0.15;
        v.vz = Math.sin(a) * 0.15;
      }
    }
    for (const v of this.vapor) {
      if (v.life <= 0) continue;
      v.life -= dt * 1.4;
      v.mesh.position.x += v.vx * dt;
      v.mesh.position.z += v.vz * dt;
      v.mesh.position.y += dt * 0.6;
      v.mesh.scale.setScalar(r * 0.07 * Math.max(0, v.life));
      (v.mesh.material as THREE.MeshBasicMaterial).opacity = 0.8 * Math.max(0, v.life);
      if (v.life <= 0) v.mesh.visible = false;
    }

    // —— 眼睛 ——
    const f = p.facing;
    const side = { x: -f.z, z: f.x };
    const er = r * 0.2;
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? -1 : 1;
      const ex = f.x * r * 0.32 + side.x * sgn * r * 0.34;
      const ez = f.z * r * 0.32 + side.z * sgn * r * 0.34;
      const blink = Math.sin(t * 0.9 + i * 0.05) > 0.985 ? 0.15 : 1;
      const squint = hurt ? 0.55 : 1;
      this.eyes[i].position.set(ex, 0.07 + er, ez);
      this.eyes[i].scale.set(er, er * blink * squint, er);
      this.pupils[i].position.set(ex + f.x * er * 0.55, 0.07 + er * 1.15, ez + f.z * er * 0.55);
      this.pupils[i].scale.setScalar(er * 0.5 * blink * squint);
    }
  }
}

/** 守卫手电：手柄 + 镜头（开灯时镜头发光） */
function buildTorch(lensMat: THREE.MeshBasicMaterial): THREE.Group {
  const torch = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.24, 10), mat(THEME.torchBody));
  handle.rotation.x = Math.PI / 2;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.045, 0.08, 12), mat(THEME.torchBody));
  head.rotation.x = Math.PI / 2;
  head.position.z = 0.14;
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.02, 12), lensMat);
  lens.rotation.x = Math.PI / 2;
  lens.position.z = 0.185;
  torch.add(handle, head, lens);
  return torch;
}

/** 守卫角色：KayKit 法师。保留法杖作为光源，其余手持物隐藏 */
export const GUARD_CHARACTER = {
  file: 'characters/Mage',
  hidden: ['Spellbook', 'Spellbook_open', '1H_Wand'],
  /** 发光的手持物：光从它的顶端射出 */
  lightProp: '2H_Staff',
  idle: '2H_Melee_Idle',
} as const;

/**
 * 守卫：KayKit 法师（CC0，带动画），举着法杖巡视自己的卧室；模型缺失时回退为胶囊体 + 手电。
 * 关灯后杖顶宝珠发光（视野里的光锥就是它照出的光）。动画按速度在待机 / 走路 / 跑步间切换，被吞噬时挣扎。
 */
export class GuardView {
  readonly group = new THREE.Group();
  private readonly torchLens: THREE.MeshBasicMaterial;
  private readonly body: THREE.Object3D;
  private mixer: THREE.AnimationMixer | null = null;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private current = '';
  /** 杖顶光晕与点光源 */
  private glow: THREE.Mesh | null = null;
  private staffLight: THREE.PointLight | null = null;

  constructor(character: { scene: THREE.Group; animations: THREE.AnimationClip[] } | null) {
    this.torchLens = new THREE.MeshBasicMaterial({ color: THEME.torchOff });

    if (character) {
      const model = character.scene;
      for (const n of GUARD_CHARACTER.hidden) {
        const o = model.getObjectByName(n);
        if (o) o.visible = false;
      }
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const k = BALANCE.guard.height / size.y;
      const wrap = new THREE.Group();
      wrap.add(model);
      wrap.scale.setScalar(k);
      wrap.position.y = -box.min.y * k;
      this.body = wrap;
      this.group.add(wrap);

      // 杖顶光晕：放在法杖几何体最高点
      const staff = model.getObjectByName(GUARD_CHARACTER.lightProp) as THREE.Mesh | undefined;
      if (staff?.geometry) {
        staff.geometry.computeBoundingBox();
        const bb = staff.geometry.boundingBox!;
        const tip = new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.max.y, (bb.min.z + bb.max.z) / 2);
        const orb = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
        const glowMat = new THREE.MeshBasicMaterial({ color: THEME.light, transparent: true, opacity: 0.85, depthWrite: false });
        this.glow = new THREE.Mesh(new THREE.SphereGeometry(orb * 1.1, 16, 12), glowMat);
        // 杖顶的小点光源：关灯后照亮法师周围一圈
        const staffLight = new THREE.PointLight(THEME.light, 0, 0, 1.4);
        this.glow.add(staffLight);
        this.staffLight = staffLight;
        this.glow.position.copy(tip).add(new THREE.Vector3(0, -orb * 0.45, 0));
        this.glow.visible = false;
        staff.add(this.glow);
      }

      this.mixer = new THREE.AnimationMixer(model);
      for (const clip of character.animations) this.actions.set(clip.name, this.mixer.clipAction(clip));
      this.play(GUARD_CHARACTER.idle);
    } else {
      const torch = buildTorch(this.torchLens);
      const h = BALANCE.guard.height;
      const r = BALANCE.guard.radius * 0.8;
      const capsule = new THREE.Mesh(new THREE.CapsuleGeometry(r, h - r * 2 - 0.3, 4, 10), mat(THEME.guardBody));
      capsule.position.y = (h - 0.3) / 2 + 0.02;
      const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), mat(THEME.guardSkin));
      head.position.y = h - 0.15;
      torch.position.set(r + 0.06, 0.7, 0.12);
      this.body = capsule;
      this.group.add(capsule, head, torch);
    }
  }

  private play(name: string, fade = 0.2): void {
    if (this.current === name) return;
    const next = this.actions.get(name);
    if (!next) return;
    const prev = this.actions.get(this.current);
    next.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(fade).play();
    prev?.fadeOut(fade);
    this.current = name;
  }

  update(g: GuardState, t: number, drained: boolean, dt = 1 / 60): void {
    this.group.position.set(g.pos.x, 0, g.pos.z);
    this.group.rotation.y = Math.atan2(g.facing.x, g.facing.z);
    this.torchLens.color.set(g.flashlightOn ? THEME.light : THEME.torchOff);
    if (this.glow) {
      this.glow.visible = g.flashlightOn;
      this.glow.scale.setScalar(1 + 0.12 * Math.sin(t * 6));
    }
    if (this.staffLight) {
      this.staffLight.intensity = g.flashlightOn ? 2.2 + 0.3 * Math.sin(t * 6) : 0;
      this.staffLight.distance = 2.6;
    }

    if (this.mixer) {
      if (drained) this.play('Hit_B', 0.1);
      else if (g.speed > 1.6) this.play('Running_A');
      else if (g.speed > 0.05) this.play('Walking_A');
      else this.play(GUARD_CHARACTER.idle);
      const a = this.actions.get(this.current);
      if (a) a.timeScale = this.current === 'Walking_A' ? Math.max(0.6, g.speed / 1.2) : this.current === 'Running_A' ? Math.max(0.8, g.speed / 2.4) : 1;
      this.mixer.update(dt);
    } else {
      // 胶囊体：走路起伏；被吞噬时颤抖
      this.group.position.y = g.speed > 0 ? Math.abs(Math.sin(t * 9)) * 0.04 : 0;
      this.body.scale.x = drained ? 1 + Math.sin(t * 40) * 0.05 : 1;
    }
  }
}
