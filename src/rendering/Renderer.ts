// 场景、固定正交等距相机、房间与家具、投影/亮斑/视野与角色视图、开关灯明暗过渡。只读 GameState。

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPixelatedPass } from 'three/examples/jsm/postprocessing/RenderPixelatedPass.js';
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';
import { INK, OUTLINED, STYLE } from '../config/style';
import { CAMERA_DIR } from '../config/camera';
import { CLASSIC_NIGHT, LIGHT_ALPHA, THEME } from '../config/theme';
import { ROOM } from '../config/room';
import { BASE_RESOURCE_COUNT, type GameState, type ResourceState } from '../core/GameState';
import { allMaterials, buildFurniture, mat, type ColorMaterial } from './furniture';
import { placeModel } from './models';
import { GuardView, PlayerView, PolyMesh, styleShadow, type ShadowMode } from './views';

/** 关灯：经典风格用指定的夜色，其余（含墨水风格全部）按主题乘数压暗偏冷 */
const DIM = new THREE.Color(...THEME.nightTint);
const L = THEME.lighting;
/** 0.2 秒明暗过渡 */
const BLEND_SPEED = 5;

/** 竖直渐变背景贴图 */
function gradientTexture([top, bottom]: [string, string]): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 2;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Renderer {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  readonly gl: THREE.WebGLRenderer;

  private readonly center = new THREE.Vector3(ROOM.width / 2, 0, ROOM.depth / 2);
  private readonly sunLight = new THREE.DirectionalLight(L.sun, L.sunIntensity[0]);
  private readonly hemi = new THREE.HemisphereLight(L.hemiSky, L.hemiGround, L.hemiIntensity[0]);
  /** 纸灯笼的发光材质：开灯时是光，关灯后熄灭成纸 */
  private readonly lanternMats: THREE.MeshBasicMaterial[] = [];
  private readonly windowPane: THREE.MeshBasicMaterial;
  private readonly matColors = new Map<ColorMaterial, { on: THREE.Color; off: THREE.Color }>();
  /** 反向外壳描边（墨水、卡通风格） */
  private outline: OutlineEffect | null = null;
  /** 渐变背景（纪念碑谷风格），开关灯时在两张之间切换 */
  private bgTexDay: THREE.Texture | null = null;
  private bgTexNight: THREE.Texture | null = null;

  private readonly shadows: PolyMesh[] = [];
  private readonly props: (THREE.Group | null)[] = [];
  private readonly propOwner: (ResourceState | null)[] = [];
  private readonly patch: PolyMesh;
  private readonly guardShadow: PolyMesh;
  private readonly viewCone: PolyMesh;
  private readonly flashCone: PolyMesh;
  private readonly player = new PlayerView();
  private readonly guard = new GuardView();
  private readonly reachRing: THREE.Mesh;
  /** 主灯（纸灯笼）的室内补光，随开关灯淡入淡出 */
  private readonly mainLight = new THREE.PointLight(L.main, 0, 9, 1.6);
  private time = 0;
  /** 0 = 开灯，1 = 关灯 */
  private dark = 0;

  showAllOutlines = false;
  showReach = false;
  /** 像素风（试验）：>0 时用 Three.js 自带的 RenderPixelatedPass 低分辨率渲染 + 边缘描线 */
  private composer: EffectComposer | null = null;
  private pixelPass: RenderPixelatedPass | null = null;

  constructor(container: HTMLElement, opts: { pixelSize?: number } = {}) {
    this.gl = new THREE.WebGLRenderer({ antialias: true });
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(this.gl.domElement);
    this.scene.background = new THREE.Color(THEME.background);
    if (THEME.backgroundGradient) {
      this.bgTexDay = gradientTexture(THEME.backgroundGradient);
      this.bgTexNight = gradientTexture(THEME.nightBackgroundGradient ?? [THEME.nightBackground, THEME.nightBackground]);
      this.scene.background = this.bgTexDay;
    }
    if (OUTLINED && THEME.outlineThickness > 0) {
      const ink = new THREE.Color(THEME.line);
      this.outline = new OutlineEffect(this.gl, { defaultThickness: THEME.outlineThickness, defaultColor: [ink.r, ink.g, ink.b], defaultAlpha: 1 });
    }
    if (THEME.paperGrain) {
      // 纸纹叠加（CSS，几乎零开销）
      const grain = document.createElement('div');
      grain.className = 'paper-grain';
      container.appendChild(grain);
    }

    this.camera.position.copy(this.center).add(new THREE.Vector3(CAMERA_DIR.x, CAMERA_DIR.y, CAMERA_DIR.z).normalize().multiplyScalar(40));
    this.camera.lookAt(this.center);

    this.scene.add(this.sunLight, this.sunLight.target, this.hemi);
    this.sunLight.target.position.copy(this.center);

    this.windowPane = new THREE.MeshBasicMaterial({ color: THEME.light });
    this.buildRoom();
    this.buildDecor();

    // 地面层次（自下而上）：地毯 0.008 < 亮斑 < 资源投影 < 守卫投影 < 视野 < 手电 < 玩家
    // 光：同一种光色，靠透明度区分强弱；墨水风格不用加色混合（会把纸冲成白）
    const lightBlend = STYLE === 'classic' ? THREE.AdditiveBlending : THREE.NormalBlending;
    this.patch = new PolyMesh(0.015, 16, { blending: lightBlend, renderOrder: 0 }).addTo(this.scene);
    this.patch.fillMat.color.set(THEME.light);
    this.guardShadow = new PolyMesh(0.034, 16, { renderOrder: 2 }).addTo(this.scene);
    this.viewCone = new PolyMesh(0.037, 48, { renderOrder: 3 }).addTo(this.scene);
    this.flashCone = new PolyMesh(0.04, 48, { blending: lightBlend, renderOrder: 4 }).addTo(this.scene);

    this.scene.add(this.player.group, this.guard.group);

    this.reachRing = new THREE.Mesh(
      new THREE.RingGeometry(0.96, 1, 48),
      new THREE.MeshBasicMaterial({ color: THEME.debug, transparent: true, opacity: 0.7, depthWrite: false }),
    );
    this.reachRing.rotation.x = -Math.PI / 2;
    this.reachRing.position.y = 0.06;
    this.scene.add(this.reachRing);

    if (opts.pixelSize && opts.pixelSize > 1) {
      this.composer = new EffectComposer(this.gl);
      this.pixelPass = new RenderPixelatedPass(opts.pixelSize, this.scene, this.camera, {
        normalEdgeStrength: 0.35,
        depthEdgeStrength: 0.45,
      });
      this.composer.addPass(this.pixelPass);
      this.composer.addPass(new OutputPass());
    }

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private buildRoom(): void {
    const { width: W, depth: D, wallHeight: H } = ROOM;
    const T = 0.2;
    const add = (w: number, h: number, d: number, color: string, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
      m.position.set(x, y, z);
      this.scene.add(m);
      return m;
    };
    add(W, 0.2, D, THEME.floor, W / 2, -0.1, D / 2);
    add(W + T, H, T, THEME.wall, W / 2 - T / 2, H / 2, -T / 2);
    add(T, H, D, THEME.wall, -T / 2, H / 2, D / 2);
    add(W, 0.08, 0.03, THEME.trim, W / 2, 0.04, 0.015);
    add(0.03, 0.08, D, THEME.trim, 0.015, 0.04, D / 2);

    const w = ROOM.window;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w.x1 - w.x0, w.y1 - w.y0), this.windowPane);
    pane.position.set((w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, 0.005);
    this.scene.add(pane);
    // 窗框加粗到 0.08（最小细节约定）
    add(0.08, w.y1 - w.y0, 0.05, THEME.trim, (w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, 0.025);
    add(w.x1 - w.x0, 0.08, 0.05, THEME.trim, (w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, 0.025);

    add(0.24, 0.34, 0.05, THEME.switchPlate, ROOM.lightSwitch.x, 1.2, 0.025);
    add(0.08, 0.14, 0.05, THEME.switchKnob, ROOM.lightSwitch.x, 1.2, 0.06);

    add(0.05, 1.9, 1.0, THEME.door, 0.025, 0.95, ROOM.exit.z);
    add(0.06, 0.1, 0.1, THEME.doorKnob, 0.06, 0.95, ROOM.exit.z + 0.35);
  }

  private buildDecor(): void {
    for (const d of ROOM.decor) {
      if (d.procedural === 'lantern') {
        this.scene.add(this.buildLantern(d.x, d.y ?? 1.5, d.z));
        continue;
      }
      if (!d.model) continue;
      const m = placeModel(d.model, d.x, d.z, d.scale, d.yaw ?? 0, d.y ?? 0, d.flattenTo);
      if (m) this.scene.add(m);
    }
    // 主灯的室内补光：放在房间上方中央
    this.mainLight.position.set(ROOM.width / 2, 2.4, ROOM.depth / 2);
    this.scene.add(this.mainLight);
  }

  /** 挂墙纸灯笼：墨色挂架 + 发光纸罩（开灯是光，关灯熄灭成纸） */
  private buildLantern(x: number, y: number, z: number): THREE.Group {
    const g = new THREE.Group();
    const glow = new THREE.MeshBasicMaterial({ color: THEME.light });
    this.lanternMats.push(glow);
    const shade = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.2), glow);
    shade.position.set(0, 0, 0.02);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.24), mat(THEME.furnitureDark));
    cap.position.y = 0.2;
    const foot = cap.clone();
    foot.position.y = -0.2;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.14), mat(THEME.furnitureDark));
    arm.position.set(0, 0.24, -0.08);
    g.add(shade, cap, foot, arm);
    g.position.set(x, y, z);
    return g;
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.gl.setSize(w, h);
    this.composer?.setSize(w, h);
    this.fitCamera(w / h);
  }

  private fitCamera(aspect: number): void {
    const { width: W, depth: D, wallHeight: H } = ROOM;
    this.camera.updateMatrixWorld();
    const pts = [
      [0, 0, 0], [W, 0, 0], [0, 0, D], [W, 0, D],
      [0, H, 0], [W, H, 0], [0, H, D],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z).applyMatrix4(this.camera.matrixWorldInverse));
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const cx = (minX + maxX) / 2;
    const halfH = Math.max((maxY - minY) / 2, (maxX - minX) / 2 / aspect) * 1.14;
    const cy = (minY + maxY) / 2 + halfH * 0.03;
    this.camera.left = cx - halfH * aspect;
    this.camera.right = cx + halfH * aspect;
    this.camera.top = cy + halfH;
    this.camera.bottom = cy - halfH;
    this.camera.updateProjectionMatrix();
  }

  /** 世界坐标 → 屏幕像素 */
  project(x: number, y: number, z: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * window.innerWidth, y: ((1 - v.y) / 2) * window.innerHeight };
  }

  /** 资源（含运行时碎片）与视图对齐；重开时碎片视图被回收 */
  private syncResources(s: GameState): void {
    const n = Math.max(s.resources.length, this.shadows.length);
    for (let i = 0; i < n; i++) {
      const r = s.resources[i] ?? null;
      if (r && !this.shadows[i]) this.shadows[i] = new PolyMesh(0.02 + Math.min(i, 60) * 0.0002).addTo(this.scene);
      if (this.propOwner[i] === r) continue;
      const rebuild = i >= BASE_RESOURCE_COUNT || !this.props[i];
      if (rebuild) {
        const old = this.props[i];
        if (old) {
          this.scene.remove(old);
          old.traverse((o) => {
            if (o instanceof THREE.Mesh) o.geometry.dispose();
          });
        }
        this.props[i] = r ? buildFurniture(r, i) : null;
        if (this.props[i]) this.scene.add(this.props[i]!);
      }
      this.propOwner[i] = r;
      if (!r) this.shadows[i]?.hide();
    }
  }

  private applyLightBlend(s: GameState, dt: number): void {
    const target = s.lightsOn ? 0 : 1;
    this.dark += Math.sign(target - this.dark) * Math.min(Math.abs(target - this.dark), dt * BLEND_SPEED);
    const k = this.dark;
    for (const m of allMaterials().values()) {
      let c = this.matColors.get(m);
      if (!c) {
        const on = m.color.clone();
        const key = '#' + on.getHexString();
        const night = INK ? undefined : CLASSIC_NIGHT[key];
        const off = night ? new THREE.Color(night) : on.clone().multiply(DIM);
        c = { on, off };
        this.matColors.set(m, c);
      }
      m.color.copy(c.on).lerp(c.off, k);
    }
    const lerpN = (pair: [number, number]) => pair[0] + (pair[1] - pair[0]) * k;
    this.hemi.intensity = lerpN(L.hemiIntensity);
    this.hemi.color.set(L.hemiSky).lerp(new THREE.Color(L.hemiSkyNight), k);
    this.sunLight.intensity = lerpN(L.sunIntensity);
    this.windowPane.color.set(THEME.light).lerp(new THREE.Color(THEME.lightNight), k);
    if (this.bgTexDay) this.scene.background = k > 0.5 ? this.bgTexNight : this.bgTexDay;
    else (this.scene.background as THREE.Color).set(THEME.background).lerp(new THREE.Color(THEME.nightBackground), k);
    this.mainLight.intensity = L.mainIntensity * (1 - k);
    // 纸灯笼：开灯是光，关灯熄灭成夜里的纸色
    const unlit = new THREE.Color(THEME.furnitureMid).multiply(DIM);
    for (const m of this.lanternMats) m.color.set(THEME.light).lerp(unlit, k);
  }

  render(s: GameState, frameDt: number): void {
    this.time += frameDt;
    const t = this.time;
    this.syncResources(s);
    this.applyLightBlend(s, frameDt);

    const el = THREE.MathUtils.degToRad(s.sun.elevation);
    const az = THREE.MathUtils.degToRad(s.sun.azimuth);
    this.sunLight.position.set(
      this.center.x + Math.cos(el) * Math.cos(az) * 20,
      Math.sin(el) * 20,
      this.center.z + Math.cos(el) * Math.sin(az) * 20,
    );

    // 资源投影
    const a = s.absorb;
    for (const r of s.resources) {
      const v = this.shadows[r.id];
      v.setPolygon(r.polygon);
      let mode: ShadowMode = 'idle';
      if (r.remaining <= 0) mode = 'depleted';
      else if (a.activeId === r.id) mode = 'active';
      else if (a.activeId === null && !a.guardActive && a.candidateId === r.id) mode = 'target';
      else if (a.lockedNearby.includes(r.id)) mode = 'locked';
      styleShadow(v, r, mode, t, this.showAllOutlines, this.dark);
      const prop = this.props[r.id];
      if (prop && r.kind === 'fragment') {
        prop.visible = r.remaining > 0;
        const f = prop.getObjectByName('float');
        if (f) {
          f.position.y = 0.25 + Math.sin(t * 2.5 + r.id) * 0.05;
          f.rotation.y = t * 1.5;
          f.scale.setScalar(0.5 + 0.5 * (r.remaining / r.initial));
        }
      }
    }

    // 窗户亮斑（关灯时依旧存在：自然光）
    this.patch.setPolygon(s.windowPatch);
    this.patch.fillMat.opacity = LIGHT_ALPHA.patch + 0.05 * Math.sin(t * 1.3);
    this.patch.setOutline(true, THEME.light, 0.6);

    // 守卫投影：终局可吞噬时高亮
    this.guardShadow.setPolygon(s.guardShadow);
    this.guardShadow.fillMat.color.set(THEME.guardShadow);
    this.guardShadow.fillMat.opacity = a.guardActive ? 0.75 + 0.1 * Math.sin(t * 14) : 0.55;
    if (a.guardActive) this.guardShadow.setOutline(true, THEME.target, 1);
    else if (a.guardCandidate) this.guardShadow.setOutline(true, THEME.target, 0.55 + 0.35 * Math.sin(t * 5));
    else this.guardShadow.setOutline(s.final.active, THEME.danger, 0.4);

    // 视野与手电：显示即判定
    const g = s.guard;
    this.viewCone.setPolygon(g.viewPoly);
    // 安全时是光；看见玩家时变朱砂（朱砂 = 危险）
    this.viewCone.fillMat.color.set(g.playerInView ? THEME.danger : THEME.light);
    this.viewCone.fillMat.opacity = g.playerInView ? LIGHT_ALPHA.viewSeen : LIGHT_ALPHA.view;
    this.flashCone.setPolygon(g.flashPoly);
    this.flashCone.fillMat.color.set(g.playerInFlash ? THEME.danger : THEME.light);
    this.flashCone.fillMat.opacity = LIGHT_ALPHA.flashlight;
    this.flashCone.setOutline(true, THEME.light, 0.7);

    this.player.update(s.player, t, a.activeId !== null || a.guardActive, this.dark, s.invulnerable > 0);
    this.guard.update(g, t, a.guardActive);

    this.reachRing.visible = this.showReach;
    this.reachRing.position.x = s.player.pos.x;
    this.reachRing.position.z = s.player.pos.z;
    this.reachRing.scale.setScalar(a.reach || 0.01);

    if (this.composer) this.composer.render(frameDt);
    else if (this.outline) this.outline.render(this.scene, this.camera);
    else this.gl.render(this.scene, this.camera);
  }
}
