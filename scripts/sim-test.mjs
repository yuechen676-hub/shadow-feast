// 无界面逻辑测试：npm run test:sim
// 用 Vite SSR 直接加载 TS 源码，驱动 Simulation（与游戏同一套逻辑）。

import { createServer } from 'vite';

const server = await createServer({ root: process.cwd(), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const L = (p) => server.ssrLoadModule(p);
const { Simulation } = await L('/src/core/Simulation.ts');
const { EventBus } = await L('/src/core/EventBus.ts');
const { GROUND_BASIS } = await L('/src/config/camera.ts');
const { BALANCE } = await L('/src/config/balance.ts');
const { ROOM } = await L('/src/config/room.ts');
const { pointInPolygon, segmentIntersectsAABB } = await L('/src/core/math.ts');
const { computeWindowPatch } = await L('/src/systems/ShadowSystem.ts');
const { updateSun } = await L('/src/systems/LightSystem.ts');

let fails = 0;
const ok = (c, m) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m);
  if (!c) fails++;
};
const info = (m) => console.log('INFO ' + m);
const dt = BALANCE.fixedStep;

function makeInput() {
  return {
    mouseHeld: false,
    mousePressed: false,
    ax: { x: 0, y: 0 },
    keys: new Set(),
    axis() { return this.ax; },
    wasPressed(c) { return this.keys.has(c); },
    endStep() { this.mousePressed = false; this.keys.clear(); },
  };
}

function newSim() {
  const bus = new EventBus();
  const sim = new Simulation(bus, GROUND_BASIS);
  sim.state.phase = 'PLAYING';
  return { sim, bus, s: sim.state, input: makeInput() };
}

function run(ctx, seconds, each) {
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    each?.(ctx);
    const r = ctx.sim.step(dt, ctx.input);
    ctx.input.endStep();
    if (r) return r;
  }
  return null;
}

/** 把世界方向反解为屏幕输入轴 */
function steer(ctx, tx, tz) {
  const b = GROUND_BASIS;
  const p = ctx.s.player.pos;
  const dx = tx - p.x, dz = tz - p.z;
  const x = dx * b.right.x + dz * b.right.z;
  const y = dx * b.forward.x + dz * b.forward.z;
  const l = Math.hypot(x, y);
  ctx.input.ax = l < 0.05 ? { x: 0, y: 0 } : { x: x / l, y: y / l };
}

const { distanceToPolygon } = await L('/src/core/math.ts');
const { resolveCollisions } = await L('/src/systems/MovementSystem.ts');
const { absorbReach } = await L('/src/systems/AbsorptionSystem.ts');
/** 找到资源投影旁一个可站立、在触及距离内、离玩家最近的点 */
function standPoint(s, r) {
  const reach = absorbReach(s) * 0.8;
  const keep = { ...s.player.pos };
  let best = null, bestD = Infinity;
  for (let x = 0.3; x < 9.7; x += 0.15) for (let z = 0.3; z < 7.7; z += 0.15) {
    if (distanceToPolygon({ x, z }, r.polygon).dist > reach) continue;
    s.player.pos = { x, z }; resolveCollisions(s);
    if (Math.hypot(s.player.pos.x - x, s.player.pos.z - z) > 0.01) continue;
    const d = Math.hypot(x - keep.x, z - keep.z);
    if (d < bestD) { bestD = d; best = { x, z }; }
  }
  s.player.pos = keep;
  return best;
}
/** 沿导航网格走向目标点 */
function navSteer(ctx, to) {
  const path = ctx.sim.nav.findPath(ctx.s.player.pos, to);
  const wp = path[0] ?? to;
  steer(ctx, wp.x, wp.z);
}
const centroid = (poly) => poly.reduce((a, p) => ({ x: a.x + p.x / poly.length, z: a.z + p.z / poly.length }), { x: 0, z: 0 });
// 守恒量：成长 + 剩余资源 + 被光照消散的量
const total = (s) => s.player.growth + s.resources.reduce((a, r) => a + r.remaining, 0) + s.stats.lightLost;
/** 让守卫离场（只测玩家侧经济） */
const parkGuard = (s) => { s.guard.pos = { x: 9.6, z: 7.6 }; s.guard.pause = 1e9; s.guard.facing = { x: 1, z: 0 }; };

// 1. 资源预算
{
  const { s } = newSim();
  const sum = (st) => s.resources.filter((r) => r.stageReq === st).reduce((a, r) => a + r.initial, 0);
  ok(sum(1) === 64 && sum(2) === 55 && sum(3) === 55, `budget L1=${sum(1)} L2=${sum(2)} L3=${sum(3)}`);
}

// 2. 投影与亮斑在全部太阳角度下有效
{
  const { sim, s } = newSim();
  const bad = [];
  let patchMin = Infinity, patchMax = 0;
  for (let k = 0; k <= 100; k++) {
    s.sunOverride = k / 100;
    sim.prime();
    for (const r of s.resources) {
      const inside = r.polygon.every((p) => p.x >= -1e-6 && p.x <= 10 + 1e-6 && p.z >= -1e-6 && p.z <= 8 + 1e-6);
      if (r.polygon.length < 4 || !inside || !pointInPolygon({ x: r.def.cx, z: r.def.cz }, r.polygon)) bad.push(`${k}:${r.id}`);
    }
    const area = polyArea(s.windowPatch);
    patchMin = Math.min(patchMin, area);
    patchMax = Math.max(patchMax, area);
    if (s.windowPatch.length < 3) bad.push(`${k}:patch`);
  }
  ok(bad.length === 0, `shadow + window patch valid at 101 sun angles ${bad.slice(0, 5).join(',')}`);
  const sun0 = { t: 0, elevation: 0, azimuth: 0 }, sun1 = { ...sun0 };
  updateSun({ ...s, sun: sun0, sunOverride: 0 }); updateSun({ ...s, sun: sun1, sunOverride: 1 });
  const c0 = centroid(computeWindowPatch(sun0)), c1 = centroid(computeWindowPatch(sun1));
  ok(Math.hypot(c1.x - c0.x, c1.z - c0.z) > 2, `window patch moves across room (${c0.x.toFixed(1)},${c0.z.toFixed(1)}) → (${c1.x.toFixed(1)},${c1.z.toFixed(1)}), area ${patchMin.toFixed(2)}–${patchMax.toFixed(2)}`);
}
function polyArea(p) {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j].x + p[i].x) * (p[j].z - p[i].z);
  return Math.abs(a / 2);
}

// 3. 导航：守卫能到达所有巡逻点、开关、出生点，路径不穿家具
{
  const { sim, s } = newSim();
  const solids = s.resources.filter((r) => r.solid).map((r) => r.aabb);
  const targets = [...ROOM.patrol, ROOM.lightSwitch, ROOM.spawn];
  let good = true;
  for (const from of ROOM.patrol)
    for (const to of targets) {
      const path = sim.nav.findPath(from, to);
      if (path.length === 0) good = false;
      let cur = from;
      for (const p of path) {
        if (solids.some((b) => segmentIntersectsAABB(cur, p, b))) good = false;
        cur = p;
      }
    }
  ok(good, 'guard nav reaches all patrol points / switch / spawn without crossing furniture');
}

// 4. 经济：只吃 Lv.1（守卫离场）能升到 Lv.2；能量守恒
{
  const ctx = newSim();
  const { s, input } = ctx;
  parkGuard(s);
  const e0 = total(s);
  for (const r of s.resources.filter((r) => r.stageReq === 1 && r.initial > 0)) {
    for (let i = 0; i < 900 && s.absorb.candidateId !== r.id; i++) {
      if (i % 30 === 0) r._stand = standPoint(s, r);
      if (!r._stand) break;
      navSteer(ctx, r._stand);
      run(ctx, dt, () => parkGuard(s));
    }
    input.ax = { x: 0, y: 0 };
    input.mouseHeld = true;
    input.mousePressed = true;
    // 按住直到当前目标耗尽（或中断）
    for (let i = 0; i < 60 * 20; i++) {
      run(ctx, dt, () => parkGuard(s));
      if (s.absorb.activeId === null) break;
    }
    input.mouseHeld = false;
    run(ctx, dt);
  }
  const left1 = s.resources.filter((r) => r.stageReq === 1).reduce((a, r) => a + r.remaining, 0);
  ok(left1 < 1e-6, `all Lv.1 consumed (left ${left1.toFixed(2)}), growth ${s.player.growth.toFixed(1)}, Lv.${s.player.stage}`);
  ok(Math.abs(total(s) - e0) < 1e-6, `energy conserved (${e0} → ${total(s).toFixed(4)})`);
  info(`pure Lv.1 absorb run: ${s.clock.toFixed(1)}s (含移动与等待)`);
}

// 5. 吸收规则：松开即停并保留进度；仅按住不按下不会开始；Lv.1 锁 Lv.2；亮斑里不能吸
{
  const ctx = newSim();
  const { s, input } = ctx;
  parkGuard(s);
  const toy = s.resources[0];
  s.player.pos = { x: toy.def.cx, z: toy.def.cz + 0.4 };
  input.mouseHeld = true; input.mousePressed = true;
  run(ctx, 0.3, () => parkGuard(s));
  const mid = toy.remaining;
  input.mouseHeld = false;
  run(ctx, dt);
  const after = toy.remaining;
  run(ctx, 0.2);
  ok(mid > 0 && mid < 3 && toy.remaining === after && s.absorb.activeId === null, `release stops, keeps progress (${mid.toFixed(2)} left)`);
  input.mouseHeld = true;
  run(ctx, 0.2, () => parkGuard(s));
  ok(s.absorb.activeId === null, 'holding without fresh press does not start');
  input.mouseHeld = false;

  const lamp = s.resources.find((r) => r.kind === 'lamp');
  s.player.pos = centroid(lamp.polygon);
  ctx.sim.prime();
  run(ctx, dt, () => parkGuard(s));
  ok(s.absorb.lockedNearby.includes(lamp.id) && s.absorb.candidateId !== lamp.id, 'Lv.2 resource locked at Lv.1 (lights on)');

  // 亮斑：把玩家放进亮斑中心，旁边放一个碎片
  s.player.pos = centroid(s.windowPatch);
  ctx.sim.prime();
  run(ctx, dt, () => parkGuard(s));
  ok(s.absorb.inPatch && s.absorb.candidateId === null && !s.playerInShadow, 'in window patch: lit, cannot absorb');
}

// 6. 关灯：Lv.1 可吃衣柜；12 秒后自动开灯并进入 20 秒冷却；守卫进入猎杀并打开手电
{
  const ctx = newSim();
  const { s, input } = ctx;
  s.player.growth = 35; // Lv.2 才能按开关
  s.player.pos = { x: ROOM.lightSwitch.x, z: ROOM.lightSwitch.z + 0.6 };
  ctx.sim.prime();
  input.keys.add('KeyE');
  run(ctx, dt);
  ok(!s.lightsOn && s.darkTimer > BALANCE.lightsOff.duration - 0.1, 'E at switch (Lv.2) turns lights off');
  run(ctx, 0.1);
  ok(s.guard.mode === 'Hunt' && s.guard.flashlightOn, 'guard enters Hunt with flashlight');
  ok(s.shadowFraction === 1 && s.playerInShadow, 'dark: whole room counts as shadow');

  // 无视等级吃衣柜（守卫离场，避免干扰）
  const w = s.resources.find((r) => r.kind === 'wardrobe');
  s.player.growth = 10; ctx.sim.prime();
  s.player.pos = { x: w.def.cx, z: w.def.cz + w.def.d / 2 + s.player.radius + 0.05 };
  run(ctx, dt, () => parkGuard(s));
  ok(s.absorb.candidateId === w.id, `dark: Lv.${s.player.stage} can target wardrobe`);

  run(ctx, BALANCE.lightsOff.duration + 0.2, () => parkGuard(s));
  ok(s.lightsOn && s.switchCooldown > BALANCE.lightsOff.cooldown - 1, `lights auto-restore after ${BALANCE.lightsOff.duration}s, cooldown ${s.switchCooldown.toFixed(1)}s`);
}

// 7. 猎杀抓捕：站在手电正前方 → 0.4 秒内被抓；灯亮；碎片 = 100% 损失；能量守恒
{
  const ctx = newSim();
  const { s } = ctx;
  s.player.growth = 50;
  s.guard.pos = { x: 7.5, z: 6.0 }; s.guard.facing = { x: -1, z: 0 };
  s.player.pos = { x: 5.5, z: 6.0 };
  s.lightsOn = false; s.darkTimer = 12;
  ctx.sim.prime();
  const e0 = total(s);
  let capturedAt = null;
  let lossAt = null;
  ctx.bus.on('captured', (e) => { capturedAt ??= s.elapsed; lossAt ??= e.loss; });
  run(ctx, 3, () => { if (capturedAt === null) ctx.input.ax = { x: 0, y: 0 }; });
  ok(capturedAt !== null && capturedAt < BALANCE.guard.huntSurprise + BALANCE.guard.flashCatchTime + 0.3, `flashlight catch at ${capturedAt?.toFixed(2)}s`);
  const frag = s.resources.find((r) => r.kind === 'fragment');
  ok(!!frag && Math.abs(frag.initial - lossAt) < 1e-6, `fragment holds 100% of capture loss (${frag?.initial.toFixed(1)})`);
  ok(s.lightsOn && s.stats.captures === 1, 'capture ends darkness');
  ok(Math.abs(total(s) - e0) < 1e-6, 'energy conserved through capture');
}

// 8. 开灯时被追逐撞到也会被抓
{
  const ctx = newSim();
  const { s } = ctx;
  s.player.growth = 20;
  s.guard.pos = { x: 5, z: 6.2 }; s.guard.facing = { x: -1, z: 0 };
  s.player.pos = { x: 3.4, z: 6.2 };
  s.exposure = 100;
  ctx.sim.prime();
  let captured = false;
  ctx.bus.on('captured', () => (captured = true));
  run(ctx, 4);
  ok(captured && s.player.growth < 20, `lit chase catches player (growth ${s.player.growth.toFixed(1)})`);
}

// 9. 阴影越多守卫越快：傍晚的巡逻速度 > 清晨
{
  const speedAt = (t) => {
    const ctx = newSim();
    ctx.s.sunOverride = t;
    ctx.s.player.pos = { x: 0.6, z: 7.4 };
    ctx.sim.prime();
    let max = 0;
    run(ctx, 4, () => { max = Math.max(max, ctx.s.guard.speed); ctx.s.player.pos = { x: 0.6, z: 7.4 }; });
    return { v: max, f: ctx.s.shadowFraction };
  };
  const a = speedAt(0), b = speedAt(1);
  ok(b.v > a.v && b.f > a.f, `patrol speed ${a.v.toFixed(2)} (shadow ${(a.f * 100).toFixed(0)}%) → ${b.v.toFixed(2)} (shadow ${(b.f * 100).toFixed(0)}%)`);
}

// 10. 终局：到 100 冻结主计时；关灯后从背后吞噬守卫 3 秒获胜
{
  const ctx = newSim();
  const { s, input } = ctx;
  s.player.growth = 100;
  ctx.sim.prime();
  run(ctx, dt);
  const clock0 = s.clock;
  run(ctx, 1, () => parkGuard(s));
  ok(s.final.active && s.clock === clock0 && s.final.timer < BALANCE.final.duration, 'Lv.3 starts final, main clock frozen');
  ok(!s.lightsOn, 'final: room falls into eternal night automatically');
  ctx.input.keys.add('KeyE'); s.player.pos = { x: ROOM.lightSwitch.x, z: ROOM.lightSwitch.z + 0.6 };
  run(ctx, 12, () => parkGuard(s));
  ok(!s.lightsOn, 'final: switch disabled, darkness never ends');

  // 守卫背对玩家、关灯
  s.guard.pos = { x: 5, z: 6.5 }; s.guard.facing = { x: 1, z: 0 }; s.guard.pause = 0;
  s.lightsOn = false; s.darkTimer = 12;
  ctx.sim.prime();
  s.player.pos = { x: 3.9, z: 6.5 };
  const result = run(ctx, 10, (c) => {
    const tgt = centroid(s.guardShadow);
    steer(c, tgt.x, tgt.z);
    c.input.mouseHeld = true;
    if (s.absorb.guardCandidate && !s.absorb.guardActive) c.input.mousePressed = true;
  });
  ok(result?.result === 'WON', `final drain wins (${result?.reason ?? 'no result'}, drain ${s.final.drain.toFixed(2)}, guard ${s.guard.mode})`);
}

// 10b. 装饰家具：不可吞噬，但投影计入阴影、阻挡移动
{
  const ctx = newSim();
  const { s } = ctx;
  parkGuard(s);
  const props = s.resources.filter((r) => r.kind === 'prop');
  const pr = props[0];
  s.player.pos = centroid(pr.polygon);
  ctx.sim.prime();
  run(ctx, 0.2, () => parkGuard(s));
  ok(props.length > 0 && props.every((r) => r.remaining === 0 && r.solid), `props: ${props.length} non-edible solid pieces`);
  ok(s.absorb.candidateId !== pr.id && !s.absorb.lockedNearby.includes(pr.id), 'prop shadow is never a target');
}

// 11. 光照伤害与降级
{
  const ctx = newSim();
  const { s } = ctx;
  parkGuard(s);
  // 找一个开灯时不在任何影子、也不在亮斑里的点
  ctx.sim.prime();
  let litPt = null;
  for (let x = 0.5; x < 9.5 && !litPt; x += 0.25) for (let z = 0.5; z < 7.5 && !litPt; z += 0.25) {
    s.player.pos = { x, z }; ctx.sim.prime();
    if (!s.playerInShadow && !s.absorb.inPatch && !pointInPolygon(s.player.pos, s.windowPatch)) litPt = { x, z };
  }
  s.player.growth = 20; s.player.pos = { ...litPt }; ctx.sim.prime();
  const g0 = s.player.growth;
  run(ctx, BALANCE.lightDamage.litGrace - 0.1, () => { parkGuard(s); s.player.pos = { ...litPt }; });
  ok(s.player.growth === g0, `crossing light: no drain within ${BALANCE.lightDamage.litGrace}s grace`);
  run(ctx, 2.1, () => { parkGuard(s); s.player.pos = { ...litPt }; });
  ok(Math.abs(g0 - s.player.growth - 2 * BALANCE.lightDamage.lit) < 0.05, `lingering in light drains ${BALANCE.lightDamage.lit}/s (${g0} → ${s.player.growth.toFixed(2)})`);

  const shade = s.resources.find((r) => r.kind === 'wardrobe');
  const sp = centroid(shade.polygon);
  s.player.pos = { ...sp }; ctx.sim.prime();
  const g1 = s.player.growth;
  run(ctx, 2, () => { parkGuard(s); s.player.pos = { ...sp }; });
  ok(s.player.growth === g1 && s.player.lightDamage === 0, 'no drain inside shadow');

  // 降级：Lv.2 边缘站进亮斑
  s.player.growth = 32; ctx.sim.prime();
  let down = null;
  ctx.bus.on('stageChanged', (e) => (down ??= e));
  const pp = centroid(s.windowPatch);
  s.player.pos = { ...pp }; ctx.sim.prime();
  run(ctx, 1, () => { parkGuard(s); s.player.pos = { ...pp }; });
  ok(down && down.from === 2 && down.to === 1 && s.player.stage === 1, `window patch drains ${BALANCE.lightDamage.patch}/s → downgrade Lv.2→Lv.1 (growth ${s.player.growth.toFixed(1)})`);

  // 关灯（无手电照射）时不掉血
  s.lightsOn = false; s.darkTimer = 10; s.player.pos = { ...litPt }; ctx.sim.prime();
  const g2 = s.player.growth;
  run(ctx, 1, () => { parkGuard(s); s.player.pos = { ...litPt }; });
  ok(s.player.growth === g2 || s.guard.playerInFlash, 'no ambient drain in darkness');
}

// 12. 全流程机器人：简单贪心（不躲守卫），观察节奏
{
  const ctx = newSim();
  const { s, input } = ctx;
  let result = null;
  let lv2At = null;
  for (let i = 0; i < 60 * 300 && !result; i++) {
    const tgt = s.resources.filter((r) => r.remaining > 0 && (r.stageReq <= s.player.stage)).sort((a, b) => {
      const ca = centroid(a.polygon), cb = centroid(b.polygon);
      return Math.hypot(ca.x - s.player.pos.x, ca.z - s.player.pos.z) - Math.hypot(cb.x - s.player.pos.x, cb.z - s.player.pos.z);
    })[0];
    if (s.absorb.activeId === null) {
      if (s.absorb.candidateId !== null) { input.mousePressed = true; input.mouseHeld = true; input.ax = { x: 0, y: 0 }; }
      else if (tgt) { input.mouseHeld = false; if (i % 30 === 0 || !tgt._stand) tgt._stand = standPoint(s, tgt); if (tgt._stand) navSteer(ctx, tgt._stand); }
    }
    result = ctx.sim.step(dt, input);
    input.endStep();
    if (lv2At === null && s.player.stage >= 2) lv2At = s.clock;
  }
  info(`greedy bot (no stealth): Lv.2 at ${lv2At?.toFixed(1) ?? '-'}s, end=${result?.result ?? 'none'} (${result?.reason ?? ''}), clock ${s.clock.toFixed(0)}s, growth ${s.player.growth.toFixed(0)} (max ${s.player.maxGrowth.toFixed(0)}), captures ${s.stats.captures}, light lost ${s.stats.lightLost.toFixed(0)}`);
}

await server.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
