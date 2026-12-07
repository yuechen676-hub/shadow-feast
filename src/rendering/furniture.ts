// Low Poly 家具：Box / Cylinder / Sphere 组合，严格位于逻辑包围盒之内（投影按包围盒计算）。

import * as THREE from 'three';
import { PALETTE } from '../config/palette';
import type { ResourceState } from '../core/GameState';
import { fitModel } from './models';

const mats = new Map<string, THREE.MeshStandardMaterial>();

/** 所有共享家具/房间材质（明暗过渡时统一调色） */
export function allMaterials(): Map<string, THREE.MeshStandardMaterial> {
  return mats;
}
export function mat(color: string): THREE.MeshStandardMaterial {
  let m = mats.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, flatShading: true });
    mats.set(color, m);
  }
  return m;
}

const C = {
  wood: PALETTE.on.furniture,
  woodLight: '#C49A7E',
  woodDark: '#8A6352',
  fabric: '#E9E0D0',
  pillow: '#F3ECDF',
  leaf: '#7E9B6E',
  pot: '#B5714F',
  toyA: '#D98C6A',
  toyB: '#7FA3B5',
  toyC: '#E2C46E',
  book: '#8C6C9A',
  bookB: '#6E8FA6',
  cup: '#EFE6D6',
  shade: PALETTE.on.light,
};

function box(w: number, h: number, d: number, color: string, x = 0, y = h / 2, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  return m;
}

function cyl(rTop: number, rBot: number, h: number, color: string, y = h / 2, seg = 10): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat(color));
  m.position.y = y;
  return m;
}

function legs(g: THREE.Group, w: number, d: number, h: number, t: number, color: string): void {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(t, h, t, color, sx * (w / 2 - t / 2), h / 2, sz * (d / 2 - t / 2)));
}

export function buildFurniture(r: ResourceState, variant: number): THREE.Group {
  const { w, d, h, cx, cz } = r.def;
  // 优先使用外部模型（精确填满逻辑包围盒）
  if (r.def.model) {
    const m = fitModel(r.def.model, r.def, r.def.yaw ?? 0);
    if (m) {
      const holder = new THREE.Group();
      holder.add(m);
      return holder;
    }
  }
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);

  switch (r.kind) {
    case 'toy': {
      const colors = [C.toyA, C.toyB, C.toyC];
      g.add(box(w * 0.8, h * 0.55, d * 0.8, colors[variant % 3]));
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(Math.min(w, d) * 0.3, 0), mat(colors[(variant + 1) % 3]));
      s.position.y = h * 0.55 + Math.min(w, d) * 0.25;
      g.add(s);
      break;
    }
    case 'book': {
      g.add(box(w, h * 0.45, d, variant % 2 ? C.book : C.bookB));
      const top = box(w * 0.85, h * 0.45, d * 0.9, variant % 2 ? C.bookB : C.book, 0, h * 0.45 + h * 0.225);
      top.rotation.y = 0.3;
      g.add(top);
      break;
    }
    case 'cup':
      g.add(cyl(Math.min(w, d) * 0.45, Math.min(w, d) * 0.38, h, C.cup));
      break;
    case 'chair': {
      const seatH = 0.45;
      legs(g, w, d, seatH, 0.06, C.woodDark);
      g.add(box(w, 0.08, d, C.wood, 0, seatH));
      g.add(box(w, h - seatH, 0.07, C.wood, 0, seatH + (h - seatH) / 2, d / 2 - 0.035));
      break;
    }
    case 'plant': {
      g.add(cyl(0.22, 0.17, 0.4, C.pot));
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), mat(C.leaf));
      leaf.position.y = h - 0.3;
      leaf.scale.set(1, 1.15, 1);
      g.add(leaf);
      break;
    }
    case 'lamp': {
      g.add(cyl(0.18, 0.2, 0.05, C.woodDark));
      g.add(cyl(0.025, 0.025, h - 0.3, C.woodDark, (h - 0.3) / 2));
      g.add(cyl(0.11, 0.21, 0.3, C.shade, h - 0.15, 8));
      break;
    }
    case 'desk': {
      legs(g, w, d, h - 0.07, 0.07, C.woodDark);
      g.add(box(w, 0.07, d, C.wood, 0, h - 0.035));
      break;
    }
    case 'bed': {
      g.add(box(w, 0.35, d, C.wood));
      g.add(box(w * 0.94, 0.15, d * 0.94, C.fabric, 0, 0.35 + 0.075, 0.02));
      g.add(box(w * 0.6, 0.1, 0.35, C.pillow, 0, 0.55, -d / 2 + 0.3));
      g.add(box(w, h, 0.08, C.woodDark, 0, h / 2, -d / 2 + 0.04));
      break;
    }
    case 'wardrobe': {
      g.add(box(w, h, d, C.wood));
      g.add(box(0.02, h * 0.85, 0.02, C.woodDark, 0, h * 0.5, d / 2 + 0.005));
      g.add(box(0.04, 0.2, 0.03, C.woodLight, -0.08, h * 0.5, d / 2 + 0.01));
      g.add(box(0.04, 0.2, 0.03, C.woodLight, 0.08, h * 0.5, d / 2 + 0.01));
      break;
    }
    case 'fragment': {
      // 漂浮的暗影碎片
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), new THREE.MeshBasicMaterial({ color: '#3b2f5c' }));
      m.position.y = 0.25;
      m.name = 'float';
      g.add(m);
      break;
    }
  }
  return g;
}
