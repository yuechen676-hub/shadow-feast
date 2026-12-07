// 守卫：视野（射线求可见多边形，视觉与判定共用）、暴露值、状态机、移动、抓捕。
// 开灯：Patrol → Alert(≥60) → Chase(≥100) → Search（丢失视野 1 秒）→ Patrol。
// 关灯（V0.5）：Hunt —— 不去开灯，愣住片刻后打开手电高速搜索；被手电连续照到 0.4 秒或被撞到即被抓。
// 速度：Patrol/Search 随房间阴影占比变快（阴影越多越快）。

import { BALANCE, type GuardMode } from '../config/balance';
import { ROOM } from '../config/room';
import type { EventBus } from '../core/EventBus';
import { spawnFragment, type GameState } from '../core/GameState';
import { angleDiff, clamp, degToRad, dist, lerp, pointInPolygon, rayAABB, rayExitAABB, type AABB, type Vec2 } from '../core/math';
import type { NavGrid } from './NavGrid';
import { setLights } from './SwitchSystem';

const G = BALANCE.guard;
const ROOM_BOUNDS: AABB = { minX: 0, minZ: 0, maxX: ROOM.width, maxZ: ROOM.depth };

/** 扇形视野：射线遇到实体家具或房间边界即停。第 0 个顶点为守卫位置（星形多边形，可扇形三角化） */
export function visionPolygon(pos: Vec2, angle: number, range: number, halfAngleDeg: number, solids: AABB[]): Vec2[] {
  const half = degToRad(halfAngleDeg);
  const poly: Vec2[] = [{ ...pos }];
  for (let i = 0; i <= G.rays; i++) {
    const a = angle - half + (2 * half * i) / G.rays;
    const d = { x: Math.cos(a), z: Math.sin(a) };
    let t = Math.min(range, rayExitAABB(pos, d, ROOM_BOUNDS));
    for (const b of solids) t = Math.min(t, rayAABB(pos, d, b));
    poly.push({ x: pos.x + d.x * t, z: pos.z + d.z * t });
  }
  return poly;
}

const angleOf = (v: Vec2) => Math.atan2(v.z, v.x);

export class GuardSystem {
  private readonly solids: AABB[];

  constructor(
    private readonly bus: EventBus,
    private readonly nav: NavGrid,
    solids: AABB[],
  ) {
    this.solids = solids;
  }

  /** 每步：灯光同步 → 视野 → 暴露 → 决策 → 移动 → 抓捕 */
  update(s: GameState, dt: number): void {
    const g = s.guard;
    g.stateTime += dt;
    this.syncLights(s);
    this.updateVision(s);
    this.updateExposure(s, dt);
    this.think(s, dt);
    this.move(s, dt);
    this.updateVision(s);
    this.checkCapture(s, dt);
  }

  updateVision(s: GameState): void {
    const g = s.guard;
    const a = angleOf(g.facing);
    g.viewPoly = s.lightsOn ? visionPolygon(g.pos, a, G.view.range, G.view.halfAngle, this.solids) : [];
    g.flashPoly = g.flashlightOn ? visionPolygon(g.pos, a + g.flashOffset, G.flashlight.range, G.flashlight.halfAngle, this.solids) : [];
    const pp = s.player.pos;
    g.playerInView = g.viewPoly.length > 2 && pointInPolygon(pp, g.viewPoly);
    g.playerInFlash = g.flashPoly.length > 2 && pointInPolygon(pp, g.flashPoly);
    g.seesPlayer = g.playerInView || g.playerInFlash;
    if (g.seesPlayer) g.lastSeen = { ...pp };
  }

  private enter(s: GameState, mode: GuardMode): void {
    const g = s.guard;
    if (g.mode === mode) return;
    const from = g.mode;
    g.mode = mode;
    g.stateTime = 0;
    g.timer = 0;
    g.goal = null;
    g.path = [];
    g.lostTimer = 0;
    g.flashlightOn = mode === 'Hunt';
    g.flashOffset = 0;
    g.lookBase = angleOf(g.facing);
    this.bus.emit('guardModeChanged', { from, to: mode });
  }

  private syncLights(s: GameState): void {
    const g = s.guard;
    if (!s.lightsOn && g.mode !== 'Hunt') {
      this.enter(s, 'Hunt');
      g.pause = 0;
      // 不直扑开关（那等于直扑刚关灯的玩家），从自己附近开始搜
      g.lastSeen = null;
      g.huntIndex = -1;
    } else if (s.lightsOn && g.mode === 'Hunt') {
      this.enter(s, g.lastSeen ? 'Search' : 'Patrol');
    }
  }

  private updateExposure(s: GameState, dt: number): void {
    const E = BALANCE.exposure;
    const g = s.guard;
    let rate: number;
    if (!s.lightsOn) rate = E.shadowHidden; // 关灯时由手电直接判定抓捕，暴露值回落
    else if (g.playerInView) rate = s.playerInShadow ? E.shadowSeen : E.litSeen;
    else rate = s.playerInShadow ? E.shadowHidden : E.litHidden;
    if (s.lightsOn && s.absorb.inPatch) rate = Math.max(rate, 0) + BALANCE.windowPatch.exposureRate;
    if (rate > 0) rate *= s.invulnerable > 0 ? 0 : E.stageMul[s.player.stage];
    s.exposure = clamp(s.exposure + rate * dt, 0, 100);
  }

  private setGoal(s: GameState, goal: Vec2): void {
    const g = s.guard;
    if (!g.goal || dist(g.goal, goal) > 0.15) {
      g.goal = { ...goal };
      g.path = [];
      g.repathTimer = 0;
    }
  }

  private reached(s: GameState, tol = 0.12): boolean {
    const g = s.guard;
    return !!g.goal && dist(g.pos, g.goal) < tol;
  }

  private nextPatrolPoint(s: GameState): void {
    const g = s.guard;
    g.patrolIndex = (g.patrolIndex + 1) % ROOM.patrol.length;
  }

  private think(s: GameState, dt: number): void {
    const g = s.guard;
    const E = BALANCE.exposure;
    g.flashOffset = 0;

    switch (g.mode) {
      case 'Patrol': {
        if (s.exposure >= E.alert) return this.enter(s, 'Alert');
        if (g.pause > 0) {
          g.pause -= dt;
          g.goal = null;
          return;
        }
        this.setGoal(s, ROOM.patrol[g.patrolIndex]);
        if (this.reached(s)) {
          this.nextPatrolPoint(s);
          g.pause = G.patrolPause;
          g.lookBase = angleOf(g.facing);
        }
        return;
      }
      case 'Alert': {
        if (s.exposure >= E.chase) return this.enter(s, 'Chase');
        if (s.exposure < E.calm) return this.enter(s, 'Patrol');
        // 原地盯着最后位置（不逼近），给玩家拉开距离的机会
        g.goal = null;
        return;
      }
      case 'Chase': {
        if (g.seesPlayer) {
          g.lostTimer = 0;
          this.setGoal(s, s.player.pos);
        } else {
          g.lostTimer += dt;
          if (g.lastSeen) this.setGoal(s, g.lastSeen);
          if (g.lostTimer >= G.loseSightTime) this.enter(s, 'Search');
        }
        return;
      }
      case 'Search': {
        if (g.seesPlayer && g.stateTime > 0.2) return this.enter(s, 'Chase');
        if (g.lastSeen && !this.reached(s, 0.3) && g.timer === 0) {
          this.setGoal(s, g.lastSeen);
          return;
        }
        g.goal = null;
        g.timer += dt;
        if (g.timer >= G.searchLook) this.enter(s, 'Patrol');
        return;
      }
      case 'Hunt': {
        if (g.stateTime < G.huntSurprise) {
          g.goal = null;
          return;
        }
        if (g.playerInFlash) {
          // 锁定：手电对准玩家，直扑过去
          this.setGoal(s, s.player.pos);
          g.pause = 0;
          return;
        }
        g.flashOffset = Math.sin(g.stateTime * G.flashSweepSpeed) * G.flashSweep;
        if (g.pause > 0) {
          g.pause -= dt;
          g.goal = null;
          return;
        }
        if (g.lastSeen) {
          this.setGoal(s, g.lastSeen);
          if (this.reached(s, 0.3)) {
            g.lastSeen = null;
            g.pause = G.huntLook;
            g.lookBase = angleOf(g.facing);
          }
          return;
        }
        if (g.goal && this.reached(s, 0.3)) {
          g.pause = G.huntLook;
          g.lookBase = angleOf(g.facing);
          g.goal = null;
          return;
        }
        if (!g.goal) {
          // 从最近的搜索点开始，按顺序扫过整个房间
          if (g.huntIndex < 0) {
            let bestD = Infinity;
            ROOM.patrol.forEach((p, i) => {
              const d = dist(g.pos, p);
              if (d < bestD) {
                bestD = d;
                g.huntIndex = i;
              }
            });
          } else {
            g.huntIndex = (g.huntIndex + 1) % ROOM.patrol.length;
          }
          this.setGoal(s, ROOM.patrol[g.huntIndex]);
        }
        return;
      }
    }
  }

  private currentSpeed(s: GameState): number {
    const g = s.guard;
    let v = G.speeds[g.mode];
    if (G.shadowSpeed.modes.includes(g.mode)) v *= lerp(G.shadowSpeed.minMul, G.shadowSpeed.maxMul, s.shadowFraction);
    if (g.mode === 'Hunt' && s.final.active) v *= BALANCE.final.huntSpeedMul;
    if (s.absorb.guardActive) v *= G.drainedSpeedMul;
    return v;
  }

  private turnToward(s: GameState, target: number, dt: number): void {
    const g = s.guard;
    const rate = g.mode === 'Hunt' ? G.huntTurnRate : G.turnRate;
    const cur = angleOf(g.facing);
    const d = angleDiff(target, cur);
    const step = clamp(d, -rate * dt, rate * dt);
    const a = cur + step;
    g.facing = { x: Math.cos(a), z: Math.sin(a) };
  }

  private move(s: GameState, dt: number): void {
    const g = s.guard;
    g.speed = 0;

    if (!g.goal) {
      // 原地：警戒时盯着最后位置，否则张望
      if (g.mode === 'Alert' && g.lastSeen) {
        this.turnToward(s, angleOf({ x: g.lastSeen.x - g.pos.x, z: g.lastSeen.z - g.pos.z }), dt);
      } else {
        this.turnToward(s, g.lookBase + Math.sin(g.stateTime * 1.6) * 0.9, dt);
      }
      return;
    }

    g.repathTimer -= dt;
    if (g.path.length === 0 || g.repathTimer <= 0) {
      g.path = this.nav.findPath(g.pos, g.goal);
      g.repathTimer = G.repathInterval;
    }

    const speed = this.currentSpeed(s);
    let budget = speed * dt;
    let moved = false;
    while (budget > 1e-9 && g.path.length > 0) {
      const t = g.path[0];
      const dx = t.x - g.pos.x;
      const dz = t.z - g.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 1e-6) {
        g.path.shift();
        continue;
      }
      if (!moved) this.turnToward(s, Math.atan2(dz, dx), dt);
      moved = true;
      if (d <= budget) {
        g.pos = { ...t };
        g.path.shift();
        budget -= d;
      } else {
        g.pos = { x: g.pos.x + (dx / d) * budget, z: g.pos.z + (dz / d) * budget };
        budget = 0;
      }
    }
    if (moved) g.speed = speed;
    // 锁定玩家时手电始终朝向玩家
    if (g.mode === 'Hunt' && g.playerInFlash) {
      const p = s.player.pos;
      this.turnToward(s, Math.atan2(p.z - g.pos.z, p.x - g.pos.x), dt);
    }
  }

  private checkCapture(s: GameState, dt: number): void {
    const g = s.guard;
    const p = s.player;
    if (s.invulnerable > 0) {
      g.litTimer = 0;
      return;
    }
    const touching = dist(g.pos, p.pos) < G.radius + p.radius;
    if (g.mode === 'Hunt') {
      // 黑暗中唯一的威胁是手电（终局要贴近守卫吞噬它的影子，因此不做接触抓捕）
      g.litTimer = g.playerInFlash ? g.litTimer + dt : 0;
      if (g.stateTime >= G.huntSurprise && g.litTimer >= G.flashCatchTime) this.capture(s);
    } else if (g.mode === 'Chase' && touching) {
      this.capture(s);
    }
  }

  private capture(s: GameState): void {
    const C = BALANCE.capture;
    const g = s.guard;
    const p = s.player;
    const loss = Math.min(p.growth, Math.max(p.growth * C.lossRatio, C.minLoss));
    const at = { ...p.pos };
    p.growth -= loss;
    const fragment = p.growth > 0 ? loss * C.recoverRatio : 0;
    if (fragment > 0) spawnFragment(s, at, fragment);

    // 击退
    let dx = p.pos.x - g.pos.x;
    let dz = p.pos.z - g.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) {
      dx = -g.facing.x;
      dz = -g.facing.z;
    } else {
      dx /= d;
      dz /= d;
    }
    p.pos = { x: p.pos.x + dx * C.knockback, z: p.pos.z + dz * C.knockback };

    s.invulnerable = C.invulnerable;
    s.exposure = 0;
    g.litTimer = 0;
    s.stats.captures++;
    this.bus.emit('captured', { loss, fragment });

    // 被抓结束黑暗（终局永夜除外）
    if (!s.lightsOn && !s.final.active) setLights(s, true, 'capture', this.bus);
    this.enter(s, s.lightsOn ? 'Patrol' : 'Hunt');
    g.pause = C.invulnerable > 0 ? G.capturePause : 0;
    g.lastSeen = null;
  }
}
