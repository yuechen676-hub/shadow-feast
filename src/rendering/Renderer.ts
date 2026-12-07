// 场景、固定正交等距相机、房间与家具、投影/亮斑/视野与角色视图、开关灯明暗过渡。只读 GameState。

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPixelatedPass } from 'three/examples/jsm/postprocessing/RenderPixelatedPass.js';
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';
import { INK, INK_PALETTE } from '../config/style';
import { CAMERA_DIR } from '../config/camera';
import { PALETTE } from '../config/palette';
import { ROOM } from '../config/room';
import { BASE_RESOURCE_COUNT, type GameState, type ResourceState } from '../core/GameState';
import { allMaterials, buildFurniture, mat, type ColorMaterial } from './furniture';
import { placeModel } from './models';
import { GuardView, PlayerView, PolyMesh, styleShadow, type ShadowMode } from './views';

/** 开灯配色 → 关灯配色的映射；未列出的材质按统一系数压暗偏冷 */
const OFF_COLORS: Record<string, string> = {
  [PALETTE.on.wall.toLowerCase()]: PALETTE.off.wall,
  [PALETTE.on.floor.toLowerCase()]: PALETTE.off.floor,
  [PALETTE.on.furniture.toLowerCase()]: PALETTE.off.furniture,
};
const DIM = new THREE.Color(0.42, 0.42, 0.55);
/** 0.2 秒明暗过渡 */
const BLEND_SPEED = 5;

export class Renderer {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  readonly gl: THREE.WebGLRenderer;

  private readonly center = new THREE.Vector3(ROOM.width / 2, 0, ROOM.depth / 2);
  private readonly sunLight = new THREE.DirectionalLight(PALETTE.on.light, 2.2);
  private readonly hemi = new THREE.HemisphereLight('#fff6e8', '#6d5c52', 1.6);
  private readonly windowPane: THREE.MeshBasicMaterial;
  private readonly matColors = new Map<ColorMaterial, { on: THREE.Color; off: THREE.Color }>();
  /** 墨水剪纸：反向外壳描边 */
  private outline: OutlineEffect | null = null;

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
  /** 主灯（天花板吊灯）的暖光，随开关灯淡入淡出 */
  private readonly mainLight = new THREE.PointLight('#FFD9A0', 0, 9, 1.6);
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
    this.scene.background = new THREE.Color(INK ? INK_PALETTE.paperBg : PALETTE.background);
    if (INK) {
      const ink = new THREE.Color(INK_PALETTE.ink);
      this.outline = new OutlineEffect(this.gl, { defaultThickness: 0.0042, defaultColor: [ink.r, ink.g, ink.b], defaultAlpha: 1 });
      // 纸纹叠加（CSS，几乎零开销）
      const grain = document.createElement('div');
      grain.className = 'paper-grain';
      container.appendChild(grain);
    }

    this.camera.position.copy(this.center).add(new THREE.Vector3(CAMERA_DIR.x, CAMERA_DIR.y, CAMERA_DIR.z).normalize().multiplyScalar(40));
    this.camera.lookAt(this.center);

    this.scene.add(this.sunLight, this.sunLight.target, this.hemi);
    this.sunLight.target.position.copy(this.center);

    this.windowPane = new THREE.MeshBasicMaterial({ color: PALETTE.on.light });
    this.buildRoom();
    this.buildDecor();

    // 地面层次（自下而上）：地毯 0.008 < 亮斑 < 资源投影 < 守卫投影 < 视野 < 手电 < 玩家
    this.patch = new PolyMesh(0.015, 16, { blending: INK ? THREE.NormalBlending : THREE.AdditiveBlending, renderOrder: 0 }).addTo(this.scene);
    this.patch.fillMat.color.set(INK ? '#FFF4CC' : PALETTE.windowPatch);
    this.guardShadow = new PolyMesh(0.034, 16, { renderOrder: 2 }).addTo(this.scene);
    this.viewCone = new PolyMesh(0.037, 48, { renderOrder: 3 }).addTo(this.scene);
    this.flashCone = new PolyMesh(0.04, 48, { blending: THREE.AdditiveBlending, renderOrder: 4 }).addTo(this.scene);

    this.scene.add(this.player.group, this.guard.group);

    this.reachRing = new THREE.Mesh(
      new THREE.RingGeometry(0.96, 1, 48),
      new THREE.MeshBasicMaterial({ color: PALETTE.debug, transparent: true, opacity: 0.7, depthWrite: false }),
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
    const floorC = INK ? INK_PALETTE.floor : PALETTE.on.floor;
    const wallC = INK ? INK_PALETTE.wall : PALETTE.on.wall;
    const addRaw = (w: number, h: number, d: number, color: string, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, INK));
      m.position.set(x, y, z);
      this.scene.add(m);
      return m;
    };
    addRaw(W, 0.2, D, floorC, W / 2, -0.1, D / 2);
    addRaw(W + T, H, T, wallC, W / 2 - T / 2, H / 2, -T / 2);
    addRaw(T, H, D, wallC, -T / 2, H / 2, D / 2);
    add(W, 0.08, 0.03, '#d4c4a8', W / 2, 0.04, 0.015);
    add(0.03, 0.08, D, '#d4c4a8', 0.015, 0.04, D / 2);

    const w = ROOM.window;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w.x1 - w.x0, w.y1 - w.y0), this.windowPane);
    pane.position.set((w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, 0.005);
    this.scene.add(pane);
    add(0.05, w.y1 - w.y0, 0.04, '#d4c4a8', (w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, 0.02);
    add(w.x1 - w.x0, 0.05, 0.04, '#d4c4a8', (w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, 0.02);

    add(0.22, 0.32, 0.05, '#F4EEE2', ROOM.lightSwitch.x, 1.2, 0.025);
    add(0.06, 0.12, 0.04, '#9a8f7e', ROOM.lightSwitch.x, 1.2, 0.06);

    add(0.05, 1.9, 1.0, '#7d5c4b', 0.025, 0.95, ROOM.exit.z);
    add(0.04, 0.06, 0.06, '#E2C46E', 0.06, 0.95, ROOM.exit.z + 0.35);
  }

  private buildDecor(): void {
    for (const d of ROOM.decor) {
      const m = placeModel(d.model, d.x, d.z, d.scale, d.yaw ?? 0, d.y ?? 0, d.flattenTo);
      if (m) this.scene.add(m);
    }
    // 主灯的室内补光：放在房间上方中央
    this.mainLight.position.set(ROOM.width / 2, 2.4, ROOM.depth / 2);
    this.scene.add(this.mainLight);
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
        const off = OFF_COLORS[key] ? new THREE.Color(OFF_COLORS[key]) : on.clone().multiply(DIM);
        c = { on, off };
        this.matColors.set(m, c);
      }
      m.color.copy(c.on).lerp(c.off, k);
    }
    if (INK) {
      // 纸要显出纸本身的颜色：中性偏暖的白光，强度压低，避免平涂材质饱和发黄
      this.hemi.intensity = 1.25 - 0.55 * k;
      this.hemi.color.set('#ffffff').lerp(new THREE.Color('#9aa0d8'), k);
      this.hemi.groundColor.set('#c9bda6');
      this.sunLight.intensity = 1.35 - 0.6 * k;
      this.sunLight.color.set('#fff7ea');
    } else {
      this.hemi.intensity = 1.6 - 0.8 * k;
      this.hemi.color.set('#fff6e8').lerp(new THREE.Color('#9aa0d8'), k);
      this.sunLight.intensity = 2.2 - 1.0 * k;
    }
    this.windowPane.color.set(PALETTE.on.light).lerp(new THREE.Color(PALETTE.off.light), k);
    if (INK) (this.scene.background as THREE.Color).set(INK_PALETTE.paperBg).lerp(new THREE.Color(INK_PALETTE.nightBg), k);
    this.mainLight.intensity = (INK ? 0.8 : 2.5) * (1 - k);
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

    // 窗户亮斑（加色混合，关灯时依旧存在：自然光）
    this.patch.setPolygon(s.windowPatch);
    this.patch.fillMat.opacity = 0.32 + 0.06 * Math.sin(t * 1.3);
    this.patch.setOutline(true, PALETTE.windowPatch, 0.35);

    // 守卫投影：终局可吞噬时高亮
    this.guardShadow.setPolygon(s.guardShadow);
    this.guardShadow.fillMat.color.set(PALETTE.guardShadow);
    this.guardShadow.fillMat.opacity = a.guardActive ? 0.75 + 0.1 * Math.sin(t * 14) : 0.55;
    if (a.guardActive) this.guardShadow.setOutline(true, PALETTE.targetOutline, 1);
    else if (a.guardCandidate) this.guardShadow.setOutline(true, PALETTE.targetOutline, 0.55 + 0.35 * Math.sin(t * 5));
    else this.guardShadow.setOutline(s.final.active, PALETTE.danger, 0.4);

    // 视野与手电：显示即判定
    const g = s.guard;
    this.viewCone.setPolygon(g.viewPoly);
    this.viewCone.fillMat.color.set(g.playerInView ? PALETTE.danger : PALETTE.view);
    this.viewCone.fillMat.opacity = g.playerInView ? 0.22 : 0.1;
    this.flashCone.setPolygon(g.flashPoly);
    this.flashCone.fillMat.color.set(g.playerInFlash ? PALETTE.danger : PALETTE.flashlight);
    this.flashCone.fillMat.opacity = 0.45;
    this.flashCone.setOutline(true, PALETTE.flashlight, 0.5);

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
