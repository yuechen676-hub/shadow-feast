// 权威游戏状态（单一数据源）。只有 systems 可以写入。

import { BALANCE, RESOURCE_TYPES, type GuardMode, type ResourceKind, type Stage } from '../config/balance';
import { ROOM, type FurnitureDef } from '../config/room';
import type { AABB, Vec2 } from './math';

export type Phase = 'READY' | 'PLAYING' | 'PAUSED' | 'WON' | 'LOST';

/** 房间固定家具数量；ID ≥ 该值的资源为运行时生成的碎片 */
export const BASE_RESOURCE_COUNT = ROOM.furniture.length;

export interface ResourceState {
  /** 固定 ID（= 数组下标），用于同距排序 */
  id: number;
  kind: ResourceKind;
  name: string;
  stageReq: Stage;
  initial: number;
  remaining: number;
  /** 单体吸收速率（点/秒） */
  rate: number;
  def: FurnitureDef;
  aabb: AABB;
  solid: boolean;
  /** 当前地面投影多边形（XZ），视觉与判定共用 */
  polygon: Vec2[];
}

export interface PlayerState {
  pos: Vec2;
  facing: Vec2;
  growth: number;
  maxGrowth: number;
  stage: Stage;
  radius: number;
  moving: boolean;
  /** 当前每秒光照伤害（0 = 安全） */
  lightDamage: number;
  /** 在普通亮处连续逗留的时间 */
  litTime: number;
}

export interface AbsorbState {
  /** 关灯模式（无视阶段） */
  dark: boolean;
  candidateId: number | null;
  activeId: number | null;
  /** 终局：守卫影子可吞噬 / 正在吞噬 */
  guardCandidate: boolean;
  guardActive: boolean;
  /** 范围内但阶段不足的目标（显示锁标记） */
  lockedNearby: number[];
  reach: number;
  /** 玩家站在窗户亮斑里（不能吸收） */
  inPatch: boolean;
}

export interface SunState {
  /** 0..1 时间进度 */
  t: number;
  elevation: number;
  azimuth: number;
}

export interface GuardState {
  pos: Vec2;
  facing: Vec2;
  mode: GuardMode;
  stateTime: number;
  /** 通用计时（搜索张望等） */
  timer: number;
  goal: Vec2 | null;
  path: Vec2[];
  repathTimer: number;
  /** 原地停顿剩余时间 */
  pause: number;
  /** 张望时的基准朝向（弧度） */
  lookBase: number;
  patrolIndex: number;
  /** 猎杀时最近去过的搜索点 */
  huntIndex: number;
  flashlightOn: boolean;
  /** 手电相对朝向的扫动偏移（弧度） */
  flashOffset: number;
  lastSeen: Vec2 | null;
  lostTimer: number;
  seesPlayer: boolean;
  playerInView: boolean;
  playerInFlash: boolean;
  /** 被手电连续照到的时间 */
  litTimer: number;
  /** 普通视野 / 手电的可见区域（射线求出，视觉与判定共用） */
  viewPoly: Vec2[];
  flashPoly: Vec2[];
  speed: number;
}

export interface GameState {
  phase: Phase;
  /** 总游戏时间（统计用） */
  elapsed: number;
  /** 主计时：驱动太阳与 240 秒限制；终局冻结 */
  clock: number;
  sunOverride: number | null;
  sun: SunState;
  /** 窗户亮斑多边形 */
  windowPatch: Vec2[];
  /** 守卫自身投影 */
  guardShadow: Vec2[];
  lightsOn: boolean;
  /** 关灯剩余时间 */
  darkTimer: number;
  /** 再次关灯的冷却 */
  switchCooldown: number;
  nearSwitch: boolean;
  /** 房间阴影面积占比 0..1（关灯 = 1） */
  shadowFraction: number;
  coverageTimer: number;
  playerInShadow: boolean;
  exposure: number;
  invulnerable: number;
  final: {
    active: boolean;
    timer: number;
    /** 吞噬守卫的连续进度（秒） */
    drain: number;
  };
  player: PlayerState;
  absorb: AbsorbState;
  guard: GuardState;
  resources: ResourceState[];
  stats: {
    lightsOffCount: number;
    captures: number;
    /** 被光照掉的成长值总量 */
    lightLost: number;
    endReason: string | null;
  };
}

export const aabbOf = (d: FurnitureDef): AABB => ({
  minX: d.cx - d.w / 2,
  maxX: d.cx + d.w / 2,
  minZ: d.cz - d.d / 2,
  maxZ: d.cz + d.d / 2,
});

function makeResource(id: number, def: FurnitureDef, energy?: number, rate?: number): ResourceState {
  const t = RESOURCE_TYPES[def.kind];
  const e = energy ?? t.energy;
  return {
    id,
    kind: def.kind,
    name: t.name,
    stageReq: t.stage,
    initial: e,
    remaining: e,
    rate: rate ?? e / t.time,
    def,
    aabb: aabbOf(def),
    solid: t.solid,
    polygon: [],
  };
}

/** 生成可回收的暗影碎片（被捕掉落） */
export function spawnFragment(s: GameState, pos: Vec2, energy: number): ResourceState {
  const size = BALANCE.capture.fragmentSize;
  const def: FurnitureDef = { kind: 'fragment', cx: pos.x, cz: pos.z, w: size, d: size, h: 0 };
  const r = makeResource(s.resources.length, def, energy, BALANCE.capture.fragmentRate);
  s.resources.push(r);
  return r;
}

export function createInitialState(): GameState {
  const start = ROOM.patrol[0];
  return {
    phase: 'READY',
    elapsed: 0,
    clock: 0,
    sunOverride: null,
    sun: { t: 0, elevation: BALANCE.sun.elevationStart, azimuth: BALANCE.sun.azimuthStart },
    windowPatch: [],
    guardShadow: [],
    lightsOn: true,
    darkTimer: 0,
    switchCooldown: 0,
    nearSwitch: false,
    shadowFraction: 0,
    coverageTimer: 0,
    playerInShadow: false,
    exposure: 0,
    invulnerable: 0,
    final: { active: false, timer: BALANCE.final.duration, drain: 0 },
    player: {
      pos: { ...ROOM.spawn },
      facing: { x: 0, z: -1 },
      growth: BALANCE.growth.initial,
      maxGrowth: BALANCE.growth.initial,
      stage: 1,
      radius: BALANCE.player.baseRadius,
      moving: false,
      lightDamage: 0,
      litTime: 0,
    },
    absorb: {
      dark: false,
      candidateId: null,
      activeId: null,
      guardCandidate: false,
      guardActive: false,
      lockedNearby: [],
      reach: 0,
      inPatch: false,
    },
    guard: {
      pos: { ...start },
      facing: { x: -1, z: 0 },
      mode: 'Patrol',
      stateTime: 0,
      timer: 0,
      goal: null,
      path: [],
      repathTimer: 0,
      pause: 0,
      lookBase: Math.PI,
      patrolIndex: 1,
      huntIndex: -1,
      flashlightOn: false,
      flashOffset: 0,
      lastSeen: null,
      lostTimer: 0,
      seesPlayer: false,
      playerInView: false,
      playerInFlash: false,
      litTimer: 0,
      viewPoly: [],
      flashPoly: [],
      speed: 0,
    },
    resources: ROOM.furniture.map((def, id) => makeResource(id, def)),
    stats: { lightsOffCount: 0, captures: 0, lightLost: 0, endReason: null },
  };
}
