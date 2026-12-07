// 外部模型：KayKit（Kay Lousberg，CC0，www.kaylousberg.com）的 Furniture / Restaurant / Halloween Bits。
// 模型名形如 'furniture/bed_single_A'（→ .gltf）或 'dungeon/bottle_A_green.glb'。保留原贴图材质。
// 模型被精确缩放进逻辑包围盒：画面上的实物与投影计算用的盒子一致。
// 加载失败（例如直接用 file:// 打开）时回退到程序化几何体。

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { registerMaterial, type ColorMaterial } from './furniture';

const templates = new Map<string, THREE.Object3D>();

export async function loadModels(names: string[]): Promise<void> {
  const loader = new GLTFLoader();
  const base = import.meta.env.BASE_URL;
  await Promise.all(
    names.map(async (n) => {
      try {
        // 模型名可带扩展名（地牢包是 .glb），默认 .gltf
        const file = /\.(glb|gltf)$/.test(n) ? n : `${n}.gltf`;
        const gltf = await loader.loadAsync(`${base}models/kaykit/${file}`);
        gltf.scene.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            const m = o.material as ColorMaterial;
            m.roughness = Math.max(m.roughness, 0.85);
            m.metalness = 0;
            registerMaterial(m);
          }
        });
        templates.set(n, gltf.scene);
      } catch (e) {
        console.warn(`[models] ${n} 加载失败，使用程序化几何体`, e);
      }
    }),
  );
}

export const hasModel = (name?: string): boolean => !!name && templates.has(name);

/**
 * 克隆模型，绕 Y 轴旋转 yaw（度），再按轴缩放到 w×h×d，底面落在 y0、水平中心在 (cx, cz)。
 */
export function fitModel(
  name: string,
  box: { cx: number; cz: number; w: number; d: number; h: number },
  yawDeg = 0,
  y0 = 0,
  tiltDeg = 0,
): THREE.Object3D | null {
  const t = templates.get(name);
  if (!t) return null;
  const inner = t.clone(true);
  // 先绕 Y 转朝向，再在自身坐标里绕 X 倾倒（例如让竖立的书平躺）
  inner.rotation.set(THREE.MathUtils.degToRad(tiltDeg), THREE.MathUtils.degToRad(yawDeg), 0, 'YXZ');
  const wrap = new THREE.Group();
  wrap.add(inner);
  wrap.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(wrap);
  const size = bb.getSize(new THREE.Vector3());
  const sx = box.w / size.x;
  const sy = box.h / size.y;
  const sz = box.d / size.z;
  wrap.scale.set(sx, sy, sz);
  wrap.position.set(box.cx - sx * (bb.min.x + size.x / 2), y0 - sy * bb.min.y, box.cz - sz * (bb.min.z + size.z / 2));
  return wrap;
}

/** 按统一比例放置装饰物（尺寸由模型自身决定） */
export function placeModel(name: string, x: number, z: number, scale: number, yawDeg = 0, y0 = 0, flattenTo?: number, tiltDeg = 0): THREE.Object3D | null {
  const t = templates.get(name);
  if (!t) return null;
  const probe = t.clone(true);
  probe.rotation.set(THREE.MathUtils.degToRad(tiltDeg), THREE.MathUtils.degToRad(yawDeg), 0, 'YXZ');
  const g = new THREE.Group();
  g.add(probe);
  g.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());
  return fitModel(name, { cx: x, cz: z, w: size.x * scale, d: size.z * scale, h: flattenTo ?? size.y * scale }, yawDeg, y0, tiltDeg);
}

// —— 角色（带骨骼动画；场景里只有一个实例，直接使用原对象，不克隆）——
export interface CharacterAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}
const characters = new Map<string, CharacterAsset>();

export async function loadCharacter(name: string): Promise<void> {
  try {
    const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/kaykit/${name}.glb`);
    gltf.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const m = o.material as ColorMaterial;
        m.roughness = Math.max(m.roughness, 0.85);
        m.metalness = 0;
        registerMaterial(m);
      }
    });
    characters.set(name, { scene: gltf.scene, animations: gltf.animations });
  } catch (e) {
    console.warn(`[models] 角色 ${name} 加载失败，使用程序化守卫`, e);
  }
}

export const getCharacter = (name: string): CharacterAsset | null => characters.get(name) ?? null;
