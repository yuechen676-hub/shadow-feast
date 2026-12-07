// 全部玩法数值集中在此。来源：GDD V0.4 + V0.5 变更（docs/GDD_V05_CHANGES.md）。
// 标注“暂定”的为待试玩验证的提案。

export type Stage = 1 | 2 | 3;

export type ResourceKind =
  | 'toy'
  | 'book'
  | 'cup'
  | 'chair'
  | 'plant'
  | 'lamp'
  | 'desk'
  | 'bed'
  | 'wardrobe'
  | 'fragment'
  /** 装饰家具：不可吞噬（能量 0），但会投影、可藏身、阻挡移动 */
  | 'prop';

export interface ResourceType {
  name: string;
  /** 单个物件的能量 */
  energy: number;
  /** 基础吸收耗时（秒），单体速率 = energy / time */
  time: number;
  /** 开灯时需要的阶段（关灯时无视） */
  stage: Stage;
  /** 是否阻挡移动与视线（小物件墨团可以漫过） */
  solid: boolean;
}

// V0.5：吸收耗时整体 ×2（节奏起点，待试玩校准）
export const RESOURCE_TYPES: Record<ResourceKind, ResourceType> = {
  toy: { name: '靠垫', energy: 3, time: 1.6, stage: 1, solid: false },
  book: { name: '书本', energy: 5, time: 2.4, stage: 1, solid: false },
  cup: { name: '药水瓶', energy: 5, time: 2.4, stage: 1, solid: false },
  chair: { name: '椅子', energy: 10, time: 4, stage: 1, solid: true },
  plant: { name: '盆栽', energy: 12, time: 5, stage: 1, solid: true },
  lamp: { name: '台灯', energy: 15, time: 6, stage: 2, solid: true },
  desk: { name: '书桌', energy: 20, time: 8, stage: 2, solid: true },
  bed: { name: '床', energy: 25, time: 10, stage: 3, solid: true },
  wardrobe: { name: '柜子', energy: 30, time: 12, stage: 3, solid: true },
  // 被捕掉落的可回收碎片：能量与速率在生成时决定
  fragment: { name: '暗影碎片', energy: 0, time: 1, stage: 1, solid: false },
  // 装饰家具：投影从一开始就是“吃完”的灰色，玩家一看就知道吃不了
  prop: { name: '家具', energy: 0, time: 1, stage: 1, solid: true },
};

export interface StageDef {
  name: string;
  /** 进入该阶段所需成长值 */
  threshold: number;
  speed: number;
  range: number;
  next: string;
}

export const STAGES: Record<Stage, StageDef> = {
  1: { name: '微影', threshold: 0, speed: 1.0, range: 1.0, next: 'Lv.2（30）：可以关灯，黑暗中无视大小吞噬' },
  2: { name: '游影', threshold: 30, speed: 0.9, range: 1.5, next: 'Lv.3（100）：开灯也能吞噬大件，反击法师' },
  3: { name: '巨影', threshold: 100, speed: 0.8, range: 2.0, next: '房间陷入永夜：从背后吞掉法师的影子！' },
};

/** 成长值 → 体型倍率（连续插值） */
export const SCALE_CURVE: [growth: number, scale: number][] = [
  [5, 1.0],
  [30, 1.8],
  [100, 3.0],
];

export type GuardMode = 'Patrol' | 'Alert' | 'Chase' | 'Search' | 'Hunt';

export const BALANCE = {
  fixedStep: 1 / 60,
  /** 主计时（进入终局后冻结） */
  timeLimit: 240,

  growth: {
    initial: 5,
    cap: 200,
  },

  player: {
    /** 1× 体型下的碰撞半径（逻辑单位） */
    baseRadius: 0.22,
    /** 100% 速度（单位/秒） */
    baseSpeed: 2.6,
    /** 触及距离 = 碰撞半径 + absorbRadius × 阶段范围 */
    absorbRadius: 0.35,
    /** V0.5：边走边吸，吸收时速度 70% */
    absorbMoveMul: 0.7,
  },

  sun: {
    elevationStart: 50,
    elevationEnd: 20,
    /** 方位角：太阳所在的水平方向，-90° = 窗户所在的 -Z 后墙一侧 */
    azimuthStart: -125,
    azimuthEnd: -55,
  },

  /**
   * 光照伤害（V0.5 试玩后新增）：被光照到持续掉成长值（血量），低于阈值立即降级。
   * 掉的血直接消失（不生成碎片）。被抓后的无敌时间内不掉血。
   */
  lightDamage: {
    /** 开灯时站在所有影子之外（逗留超过 litGrace 秒才开始） */
    lit: 0.6,
    /** 普通亮处的缓冲：快速穿过不掉血，逗留才掉 */
    litGrace: 1.5,
    /** 站在窗户亮斑里（取代 lit） */
    patch: 5,
    /** 被守卫手电照到（叠加） */
    flashlight: 8,
  },

  /** 窗户亮斑：移动的危险区 */
  windowPatch: {
    /** 站在亮斑里暴露值持续上涨（即使不在守卫视野内） */
    exposureRate: 20,
  },

  lightSwitch: {
    /** 玩家中心到开关点的交互距离（另加玩家半径） */
    interactRadius: 0.8,
    requiredStage: 2 as Stage,
  },

  lightsOff: {
    /** 关灯持续时间，到时自动恢复 */
    duration: 10,
    /** 灯恢复后到可以再次关灯的冷却 */
    cooldown: 20,
  },

  shadowCoverage: {
    sampleStep: 0.2,
    interval: 0.25,
  },

  exposure: {
    shadowHidden: -25,
    litHidden: 0,
    shadowSeen: 8,
    litSeen: 30,
    /** 阶段系数，仅作用于正向增量 */
    stageMul: { 1: 1, 2: 1.25, 3: 1.5 } as Record<Stage, number>,
    alert: 60,
    chase: 100,
    calm: 40,
  },

  guard: {
    radius: 0.28,
    height: 1.3,
    /**
     * 各状态在“房间全暗（阴影占比 100%）”时的移动速度。
     * shadowSpeed.modes 内的状态乘以 lerp(minMul, maxMul, 阴影占比)：阴影越多守卫越快。
     * 太阳下落使影子变长 → 开灯时守卫也会随时间变快。
     */
    speeds: { Patrol: 1.8, Alert: 0, Chase: 2.0, Search: 1.8, Hunt: 2.0 } as Record<GuardMode, number>,
    shadowSpeed: {
      minMul: 0.6,
      maxMul: 1.0,
      modes: ['Patrol', 'Search'] as GuardMode[],
    },
    turnRate: 6,
    huntTurnRate: 4,
    view: { range: 4.5, halfAngle: 45 },
    flashlight: { range: 4.0, halfAngle: 18 },
    rays: 36,
    /** 关灯后愣住的时间 */
    huntSurprise: 1.5,
    /** 猎杀时到达搜索点后的张望时间 */
    huntLook: 0.4,
    /** 手电左右扫动幅度（弧度）与频率 */
    flashSweep: 0.5,
    flashSweepSpeed: 3,
    /** 被手电连续照到多久算被抓 */
    flashCatchTime: 1.0,
    loseSightTime: 1.0,
    searchLook: 3,
    patrolPause: 1.0,
    capturePause: 1.0,
    repathInterval: 0.3,
    /** 被玩家吞噬时的速度倍率 */
    drainedSpeedMul: 0.35,
  },

  capture: {
    lossRatio: 0.2,
    minLoss: 8,
    /** V0.5：损失 100% 化为可回收碎片，总资源守恒，杜绝软锁 */
    recoverRatio: 1.0,
    invulnerable: 2,
    knockback: 1.2,
    fragmentSize: 0.45,
    fragmentRate: 6,
  },

  final: {
    /** 终局倒计时（主计时冻结）；终局期间房间永夜，开关失效 */
    duration: 45,
    /** 累计吞噬守卫影子多久获胜 */
    drainTime: 3,
    /** 中断吞噬后进度每秒回落量（不清零） */
    drainDecay: 1,
    /** 终局中守卫心虚：猎杀速度倍率 */
    huntSpeedMul: 0.6,
  },
} as const;
