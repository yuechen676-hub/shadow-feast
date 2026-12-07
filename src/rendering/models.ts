// 外部 Low Poly 模型（Kenney Furniture Kit，CC0，www.kenney.nl）。
// 模型被精确缩放进逻辑包围盒：画面上的实物与投影计算用的盒子一致。
// 加载失败（例如直接用 file:// 打开）时回退到程序化几何体。

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mat } from './furniture';

/** Kenney 材质名 → 本项目调色（压低饱和度，与墙面、地板协调） */
const MATERIAL_REMAP: Record<string, string> = {
  wood: '#B98A62',
  woodDark: '#8A6352',
  carpet: '#C46A5C',
  carpetDarker: '#8E4A42',
  carpetWhite: '#EDE6DA',
  metal: '#BCC4C6',
  metalMedium: '#6F7C80',
  metalDark: '#4E585C',
  fur: '#A8754C',
  plant: '#6FA27A',
  lamp: '#FFF0B3',
};

const templates = new Map<string, THREE.Object3D>();

export async function loadModels(names: string[]): Promise<void> {
  const loader = new GLTFLoader();
  const base = import.meta.env.BASE_URL;
  await Promise.all(
    names.map(async (n) => {
      try {
        const gltf = await loader.loadAsync(`${base}models/kenney/${n}.glb`);
        gltf.scene.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            const src = o.material as THREE.MeshStandardMaterial;
            const color = MATERIAL_REMAP[src.name] ?? `#${src.color.getHexString()}`;
            o.material = mat(color);
            src.dispose();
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
): THREE.Object3D | null {
  const t = templates.get(name);
  if (!t) return null;
  const inner = t.clone(true);
  inner.rotation.y = THREE.MathUtils.degToRad(yawDeg);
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
export function placeModel(name: string, x: number, z: number, scale: number, yawDeg = 0, y0 = 0, flattenTo?: number): THREE.Object3D | null {
  const t = templates.get(name);
  if (!t) return null;
  const probe = t.clone(true);
  probe.rotation.y = THREE.MathUtils.degToRad(yawDeg);
  const g = new THREE.Group();
  g.add(probe);
  g.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());
  return fitModel(name, { cx: x, cz: z, w: size.x * scale, d: size.z * scale, h: flattenTo ?? size.y * scale }, yawDeg, y0);
}
