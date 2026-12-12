/* =============================================================================
 * 《坦克动荡 TANK ARENA》— 联盟团队模式 · 顶尖协同 AI
 * 函数签名：function decide(state) -> { move, turn, fire, transferTo, useShield, radio }
 * 无外部依赖；60Hz 调用；单帧仅做 O(坦克数 + 子弹数) 的轻量扫描。
 *
 * 设计主线（先全局后细节）：
 *   1. 态势扫描：存活比 / 护盾比 / 威胁度 / 弹药 / 道具归属，判定「占优 / 劣势 / 残局独苗」。
 *   2. 候选行动效用打分：驰援护友 / 集火夹击 / 抢道具传递 / 劣势牵制 / 残局绝杀，取联盟期望收益最大者。
 *   3. 电台协商：读取队友 PROPOSE / COUNTER，按效用差决定 ACCEPT 或反建议；主动发起夹击邀约。
 *   4. 导航与生存：findPath 路点推进 + 垂直弹道规避 + 防卡死/防转圈脱困。
 *   5. 开火约束：提前量瞄准、友军射界拦截校验、贴墙反弹自杀校验、弹匣/冷却闸门。
 *   6. 道具流转：护盾优先秒传濒死无盾队友，重武器让给前线高输出空手队友。
 * ========================================================================== */

function decide(state) {
  'use strict';

  /* ------------------------- 0. 状态读取与默认值 ------------------------- */
  const me       = state.me || {};
  const allies   = state.allies   || [];
  const enemies  = state.enemies  || [];
  const bullets  = state.bullets   || [];
  const powerups = state.powerups || [];
  const maze     = state.maze     || {};
  const C        = state.constants || {};
  const helpers  = state.helpers  || {};
  const mem      = state.memory  || {};
  const radioIn  = state.teamRadio || { messages: [], latestByAlly: {} };

  const TANK_R   = C.tankRadius    || 16;
  const BULLET_R = C.bulletRadius  || 5;
  const BULLET_V = C.bulletSpeed   || 320;
  const TIME      = state.time      || 0;

  /* ------------------------- 1. 几何与安全工具 ------------------------- */
  const clamp = (v, lo, hi) => v < lo ? lo : (v > hi ? hi : v);
  const dist  = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const angTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  const angDiff = (a, b) => {
    let d = a - b;
    while (d >  Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  };

  function safePath(x1, y1, x2, y2) {
    try { return helpers.findPath ? helpers.findPath(x1, y1, x2, y2) : null; }
    catch (e) { return null; }
  }
  function hasLos(a, b) {
    try { return helpers.hasLineOfSight ? helpers.hasLineOfSight(a.x, a.y, b.x, b.y) : true; }
    catch (e) { return true; }
  }
  function raycast(x, y, angle, bounces, maxDist) {
    try { return helpers.raycast ? helpers.raycast(x, y, angle, bounces, maxDist) : null; }
    catch (e) { return null; }
  }

  /* ------------------------- 2. 弹道威胁场扫描 ------------------------- */
  // 复演每颗子弹未来 0.7s 的最近逼近点，返回威胁度 0~1 与最危险子弹。
  function threatOf(tank) {
    let worst = 0, bullet = null;
    for (const b of bullets) {
      const rx = tank.x - b.x, ry = tank.y - b.y;
      const vv = b.vx * b.vx + b.vy * b.vy;
      if (vv < 1) continue;
      const proj = rx * b.vx + ry * b.vy;
      if (proj < 0) continue;                       // 已飞过
      const tHit = proj / vv;
      if (tHit > 0.7) continue;
      const cx = b.x + b.vx * tHit, cy = b.y + b.vy * tHit;
      const d = Math.hypot(tank.x - cx, tank.y - cy);
      const danger = clamp(1 - d / (TANK_R + BULLET_R + 14), 0, 1) * (1 - tHit / 0.7);
      if (danger > worst) { worst = danger; bullet = b; }
    }
    return { level: worst, bullet };
  }

  function nearestEnemyTo(t) {
    let best = null, bd = Infinity;
    for (const e of enemies) { const d = dist(t, e); if (d < bd) { bd = d; best = e; } }
    return best;
  }
  function findEnemyById(id) {
    for (const e of enemies) if (e.id === id) return e;
    return null;
  }
  function findAllyById(id) {
    for (const a of allies) if (a.id === id) return a;
    return null;
  }

  /* ------------------------- 3. 全局态势统计 ------------------------- */
  const teamAlive  = 1 + allies.length;
  const enemyAlive = enemies.length;
  const outnumbered = teamAlive < enemyAlive;
  const lastOne      = allies.length === 0;          // 全队独苗：严禁同归于尽
  const myShield     = !!me.hasShield;
  const myThreat     = me.threatLevel || 0;
  const myThreatDyn  = threatOf(me).level;

  /* ------------------------- 4. 候选行动效用评估 ------------------------- */

  /* 4.1 紧急驰援护友 RESCUE_ALLY */
  let rescueAlly = null, rescueScore = 0;
  for (const a of allies) {
    let s = 0;
    if (!a.hasShield) s += 28;
    s += (a.threatLevel || 0) * 12;
    if (a.ammo === 0) s += 14;
    const nearE = nearestEnemyTo(a);
    if (nearE) {
      const nd = dist(a, nearE);
      if (nd < 260) s += 26 * (1 - nd / 260);
    }
    s += threatOf(a).level * 30;
    if (s > rescueScore) { rescueScore = s; rescueAlly = a; }
  }
  const rescueUtil = lastOne ? 0 : clamp(rescueScore, 0, 100);

  /* 4.2 集火 / 夹击 FOCUS_FIRE · PINCER_ATTACK */
  let atkTarget = null, atkScore = 0, atkLos = false;
  for (const e of enemies) {
    let s = 0;
    s += (e.threatLevel || 0) * 10;
    s += (e.offenseScore || 0) * 0.4;
    if (!e.hasShield) s += 18;
    if (e.ammo === 0) s += 12;
    if (e.powerup) s += 10;                            // 持重武器的核心优先兑
    const d = dist(me, e);
    s += 18 * (1 - clamp(d / 450, 0, 1));
    const los = hasLos(me, e);
    if (los) s += 14;
    for (const a of allies) {                           // 队友已在集火 → 跟进
      if (dist(a, e) < 220 && Math.abs(angDiff(angTo(a, e), a.angle || 0)) < 0.6) { s += 10; break; }
    }
    if (s > atkScore) { atkScore = s; atkTarget = e; atkLos = los; }
  }

  let atkUtil = atkScore;
  if (lastOne) {
    /* 残局绝杀模式：绝不硬拼，只挑落单 / 无盾残血 */
    let near = 0;
    for (const e of enemies) if (dist(me, e) < 260) near++;
    if (near > 1 || (atkTarget && atkTarget.hasShield)) atkUtil *= 0.35;
  } else {
    /* 换子博弈：身边 2 敌可 1 换 2；或兑掉高威胁核心；有盾友军贴身兜底则更激进 */
    let nearCount = 0;
    for (const e of enemies) if (dist(me, e) < 180) nearCount++;
    const core = atkTarget && ((atkTarget.threatLevel || 0) >= 3 || !!atkTarget.powerup);
    if (nearCount >= 2 || core) atkUtil += 12;
    const covered = allies.some(a => a.hasShield && dist(a, me) < 240);
    if (covered) atkUtil += 6;
  }
  if (me.ammo === 0) atkUtil *= 0.5;                     // 空弹匣不推进
  atkUtil = clamp(atkUtil, 0, 100);                     // 最终封顶，保证电台效用可比

  /* 4.3 抢道具与隔空传递 PICKUP_PASS */
  let pickup = null, pickupScore = 0;
  for (const p of powerups) {
    const d = dist(me, p);
    let value = p.type === 'shield' ? 34 : 24;
    if (p.type === 'shield') {
      if (allies.some(a => !a.hasShield)) value += 12;
      if (!myShield) value += 6;
    }
    let score = value + 50 * (1 - clamp(d / 380, 0, 1));
    for (const e of enemies) {                         // 敌方更近则贬值
      if (dist(e, p) < d) { score -= 18; break; }
    }
    if (score > pickupScore) { pickupScore = score; pickup = p; }
  }
  const pickupUtil = clamp(pickupScore, 0, 100);

  /* 4.4 劣势牵制 DECOY_HOLD */
  let decoyUtil = 0;
  if (outnumbered && !lastOne) {
    decoyUtil = 34 + Math.min(20, enemies.length * 4);
  }

  /* 4.5 残局求生 SOLO_ENDGAME */
  const endUtil = lastOne ? 55 : 0;

  /* 4.6 取联盟期望收益最大者 */
  const candidates = [
    { intent: 'RESCUE_ALLY',   util: rescueUtil,  target: rescueAlly },
    { intent: 'FOCUS_FIRE',    util: atkUtil,     target: atkTarget },
    { intent: 'PICKUP_PASS',   util: pickupUtil,  target: pickup },
    { intent: 'DECOY_HOLD',    util: decoyUtil,   target: null },
    { intent: 'SOLO_ENDGAME',  util: endUtil,    target: null }
  ];
  candidates.sort((a, b) => b.util - a.util);

  const plan = {
    intent:  candidates[0].intent,
    utility: candidates[0].util,
    target:  candidates[0].target,
    goal:    { x: me.x, y: me.y },
    note:    ''
  };

  /* ------------------------- 5. 队内加密电台协商 ------------------------- */
  const radioOut = [];
  const msgs = radioIn.messages || [];
  const incoming = {};
  for (const m of msgs) {
    const toMe = m.to === me.id || m.to === 'all' ||
                 (Array.isArray(m.to) && m.to.includes(me.id));
    if (toMe) incoming[m.fromId] = m;
  }

  for (const id in incoming) {
    const m = incoming[id];
    if (m.decision === 'PROPOSE') {
      if (plan.utility > (m.utility || 0) + 10) {
        /* 己方方案收益更高 → 反建议 COUNTER，绝不盲从 */
        radioOut.push({
          to: id, intent: plan.intent, decision: 'COUNTER', replyTo: m.seq,
          targetId: plan.target && plan.target.id,
          pos: { x: plan.goal.x, y: plan.goal.y },
          utility: Math.round(plan.utility), note: '己方方案收益更高'
        });
      } else {
        /* 认同提议 → ACCEPT 并采纳其目标与包抄位 */
        radioOut.push({
          to: id, intent: m.intent, decision: 'ACCEPT', replyTo: m.seq,
          targetId: m.targetId, pos: m.pos, utility: m.utility, note: '接受协同'
        });
        plan.intent = m.intent;
        plan.target = findEnemyById(m.targetId) || plan.target;
        if (m.pos) plan.goal = { x: m.pos.x, y: m.pos.y };
        plan.utility = m.utility || plan.utility;
        mem.agreed = { with: id, seq: m.seq, until: TIME + 4 };
      }
    } else if (m.decision === 'COUNTER') {
      if ((m.utility || 0) >= plan.utility - 5) {
        radioOut.push({
          to: id, intent: m.intent, decision: 'ACCEPT', replyTo: m.seq,
          targetId: m.targetId, pos: m.pos, utility: m.utility, note: '采纳反建议'
        });
        plan.intent = m.intent;
        plan.target = findEnemyById(m.targetId) || plan.target;
        if (m.pos) plan.goal = { x: m.pos.x, y: m.pos.y };
      } else {
        radioOut.push({
          to: id, intent: plan.intent, decision: 'COUNTER', replyTo: m.seq,
          targetId: plan.target && plan.target.id,
          pos: { x: plan.goal.x, y: plan.goal.y },
          utility: Math.round(plan.utility), note: '维持原方案'
        });
      }
    }
  }

  /* 主动发起夹击邀约：挑一名离目标较近的队友走另一侧通道 */
  if (!lastOne && (plan.intent === 'FOCUS_FIRE' || plan.intent === 'PINCER_ATTACK') && atkTarget) {
    const partner = allies.find(a => dist(a, atkTarget) < 320);
    if (partner) {
      const dx = atkTarget.x - me.x, dy = atkTarget.y - me.y;
      const l = Math.hypot(dx, dy) || 1;
      const flank = {
        x: atkTarget.x - dx / l * 120 + (-dy / l) * 90,
        y: atkTarget.y - dy / l * 120 + ( dx / l) * 90
      };
      plan.intent = 'PINCER_ATTACK';
      radioOut.push({
        to: partner.id, intent: 'PINCER_ATTACK', decision: 'PROPOSE',
        targetId: atkTarget.id, pos: flank,
        utility: Math.round(plan.utility), eta: 1.5, note: '两路包抄，腹背夹击'
      });
    }
  }

  /* 捡盾通报：让无盾队友预判护盾兜底 */
  if (pickup && pickup.type === 'shield' && allies.some(a => !a.hasShield)) {
    radioOut.push({
      to: 'all', intent: 'GOING_SHIELD_PASS', decision: 'PROPOSE',
      itemType: 'shield', pos: { x: pickup.x, y: pickup.y },
      utility: Math.round(pickupUtil), note: '捡盾后秒传无盾队友'
    });
  }

  /* ------------------------- 6. 目标点解算 ------------------------- */
  function endgameCorner() {
    const pad = maze.pad || 20;
    const W = maze.width || 400, H = maze.height || 300;
    const corners = [
      { x: pad,            y: pad },
      { x: W - pad,       y: pad },
      { x: pad,            y: H - pad },
      { x: W - pad,       y: H - pad }
    ];
    let best = corners[0], bd = -1;
    for (const c of corners) {
      let md = Infinity;
      for (const e of enemies) md = Math.min(md, dist(c, e));
      if (md > bd) { bd = md; best = c; }
    }
    return best;
  }

  if (plan.target) {
    if (plan.intent === 'RESCUE_ALLY') {
      const a = plan.target;
      const e = nearestEnemyTo(a);
      if (e) {
        /* 卡到友军侧翼，形成交叉火力，而不是叠在友军身上挡射界 */
        plan.goal = {
          x: (a.x + e.x) / 2 + (a.y - e.y) * 0.3,
          y: (a.y + e.y) / 2 - (a.x - e.x) * 0.3
        };
      } else {
        plan.goal = { x: a.x, y: a.y };
      }
    } else if (plan.intent === 'FOCUS_FIRE' || plan.intent === 'PINCER_ATTACK') {
      plan.goal = { x: atkTarget.x, y: atkTarget.y };
    } else if (plan.intent === 'PICKUP_PASS') {
      plan.goal = { x: pickup.x, y: pickup.y };
    }
  }
  if (plan.intent === 'DECOY_HOLD') {
    plan.goal = { x: (maze.width || 400) / 2, y: (maze.height || 300) / 2 };
  } else if (plan.intent === 'SOLO_ENDGAME') {
    plan.goal = endgameCorner();
  }

  /* ------------------------- 7. 导航 · 避弹 · 防卡死 ------------------------- */
  const path = safePath(me.x, me.y, plan.goal.x, plan.goal.y) || [];
  let wx = plan.goal.x, wy = plan.goal.y;
  if (path.length >= 2) { wx = path[1].x; wy = path[1].y; }

  const desired = angTo(me, { x: wx, y: wy });
  const diff = angDiff(desired, me.angle || 0);
  let turn = clamp(diff * 2.2, -1, 1);
  let move;
  if (Math.abs(diff) < 0.5) move = 1;
  else if (Math.abs(diff) < 1.1) move = 0.5;
  else move = 0;                                        // 先对准方向，避免横移卡墙

  /* 7.1 防卡死 / 防转圈：0.6s 窗口位移不足 14px 即脱困 */
  mem.trail = mem.trail || [];
  mem.trail.push({ x: me.x, y: me.y });
  if (mem.trail.length > 36) mem.trail.shift();
  let stuck = false;
  if (mem.trail.length >= 24) {
    const p0 = mem.trail[0], p1 = mem.trail[mem.trail.length - 1];
    if (Math.hypot(p1.x - p0.x, p1.y - p0.y) < 14) stuck = true;
  }
  if (stuck) {
    mem.unstick = (mem.unstick || 0) + 1;
    if (mem.unstick < 12) {
      move = -1;                                        // 短暂倒车脱困
      turn = -turn;
    } else {
      const alt = powerups[0] || nearestEnemyTo(me);
      if (alt) plan.goal = { x: alt.x, y: alt.y };
      mem.unstick = 0;
      mem.trail = [];
    }
  } else {
    mem.unstick = 0;
  }

  /* 7.2 子弹规避：垂直于弹道选更安全的一侧逃逸 */
  const threat = threatOf(me);
  if (threat.level > 0.35 && threat.bullet) {
    const b = threat.bullet;
    const bAng = Math.atan2(b.vy, b.vx);
    const perp = bAng + Math.PI / 2;
    const lx = me.x + Math.cos(perp) * 60, ly = me.y + Math.sin(perp) * 60;
    const rx = me.x + Math.cos(perp + Math.PI) * 60, ry = me.y + Math.sin(perp + Math.PI) * 60;
    let l = 0, r = 0;
    for (const e of enemies) {
      if (Math.hypot(e.x - lx, e.y - ly) < 150) l++;
      if (Math.hypot(e.x - rx, e.y - ry) < 150) r++;
    }
    const side = l <= r ? 0 : Math.PI;
    const dg = {
      x: me.x + Math.cos(perp + side) * 70,
      y: me.y + Math.sin(perp + side) * 70
    };
    if (threat.level > 0.6) {
      plan.goal = dg; move = 1;                         // 高威胁：优先脱离弹道
    } else {
      plan.goal = {
        x: me.x + (plan.goal.x - me.x) * 0.6 + Math.cos(perp + side) * 50,
        y: me.y + (plan.goal.y - me.y) * 0.6 + Math.sin(perp + side) * 50
      };
    }
  }

  /* ------------------------- 8. 开火决策与误伤校验 ------------------------- */
  let fire = false;
  let aimTarget = null;
  if (plan.intent === 'FOCUS_FIRE' || plan.intent === 'PINCER_ATTACK') aimTarget = atkTarget;

  /* 残局独苗开火闸门：多敌环绕或面对有盾目标时绝不抢先暴露、绝不换命 */
  if (lastOne && aimTarget) {
    let otherNear = 0;
    for (const e of enemies) if (e.id !== aimTarget.id && dist(me, e) < 260) otherNear++;
    const weak = !aimTarget.hasShield && aimTarget.ammo === 0;
    if (otherNear > 0 || (aimTarget.hasShield && !weak)) aimTarget = null;
  }

  function friendlyFireBlocked(aimAngle) {
    const range = 460;
    for (const a of allies) {
      const dx = a.x - me.x, dy = a.y - me.y;
      const along = dx * Math.cos(aimAngle) + dy * Math.sin(aimAngle);
      if (along < 10 || along > range) continue;
      const perp = Math.abs(-dx * Math.sin(aimAngle) + dy * Math.cos(aimAngle));
      if (perp < TANK_R + BULLET_R + 4) return true;    // 射界扫到队友 → 禁射
    }
    return false;
  }
  function bounceSuicide(aimAngle) {
    const segs = raycast(me.x, me.y, aimAngle, 1, 90);
    if (segs && segs.length) {
      const s = segs[0];
      if (Math.hypot(s.x2 - me.x, s.y2 - me.y) < 60) return true; // 贴墙盲射易反弹回杀
    }
    return false;
  }

  if (aimTarget && (me.cooldown || 0) <= 0 && (me.ammo == null || me.ammo > 0)) {
    const d = dist(me, aimTarget);
    const tHit = d / BULLET_V;
    const px = aimTarget.x + (aimTarget.vx || 0) * tHit; // 提前量预判
    const py = aimTarget.y + (aimTarget.vy || 0) * tHit;
    const aim = Math.atan2(py - me.y, px - me.x);
    if (!friendlyFireBlocked(aim) && !bounceSuicide(aim) && hasLos(me, aimTarget) && d < 430) {
      fire = true;
    }
  }

  /* frag 遥控引爆：投出超过 0.28s 后再次 fire 引爆 */
  if (me.powerup === 'frag') {
    if (!mem.fragAt) {
      mem.fragAt = TIME;
    } else if (TIME - mem.fragAt > 0.28) {
      fire = true;
      mem.fragAt = null;
    }
  }

  /* ------------------------- 9. 道具隔空传递 ------------------------- */
  let transferTo = null;
  let useShield = false;

  if (me.powerup === 'shield') {
    /* 护盾：优先秒传濒死无盾队友；自己更危险则自补；否则留作战地预备盾 */
    const needy = allies.find(a => !a.hasShield &&
      ((a.threatLevel || 0) >= 2 || threatOf(a).level > 0.4));
    if (needy) {
      transferTo = needy.id;
    } else if (!myShield && (myThreat >= 2 || myThreatDyn > 0.5)) {
      useShield = true;
    }
  } else if (me.powerup) {
    /* 进攻重武器：让给前线输出更高的空手队友完成致命一击 */
    const carrier = allies.find(a => !a.powerup &&
      (a.offenseScore || 0) > (me.offenseScore || 0) + 10);
    if (carrier) transferTo = carrier.id;
  }

  /* 已发出传递后，清空本帧持盾预备标记 */
  if (transferTo) mem.fragAt = null;

  /* ------------------------- 10. 组装返回 ------------------------- */
  if (radioOut.length > 3) radioOut.length = 3;
  return {
    move:       clamp(move, -1, 1),
    turn:       clamp(turn, -1, 1),
    fire:       fire,
    transferTo: transferTo,
    useShield:  useShield,
    radio:      radioOut.length ? (radioOut.length === 1 ? radioOut[0] : radioOut) : null
  };
}
