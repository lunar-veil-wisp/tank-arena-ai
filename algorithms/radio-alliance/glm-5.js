/* =====================================================================
 *  TANK ARENA — 联盟团队模式 · 顶尖协同决策 AI
 *  ---------------------------------------------------------------------
 *  三层架构：
 *    [反射层] 躲避一切来袭子弹（含队友流弹）· 防友军误伤 · 防自弹反弹 · 防卡死
 *    [决策层] 每帧计算 6 大战术方向的联盟期望收益 utility(0~100)，择优执行
 *    [协商层] 联盟加密电台：PROPOSE → ACCEPT / COUNTER 双向闭环 + 意图预判
 *  最高准则：
 *    · 联盟胜利 > 个人存活：有队友时敢于 1 换 2 / 兑掉敌方核心 / 卡位挡枪
 *    · 独苗残局严禁换命：转入 SOLO_ENDGAME 拉扯割草，活到最后拿 +1 分
 * ===================================================================== */

var TANK_TAU = Math.PI * 2;

/* ------------------------------ 基础工具 ------------------------------ */
function tClamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function tNorm(a) { while (a > Math.PI) a -= TANK_TAU; while (a < -Math.PI) a += TANK_TAU; return a; }
function tDist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
function tDistSeg(px, py, x1, y1, x2, y2) {
  var dx = x2 - x1, dy = y2 - y1;
  var l2 = dx * dx + dy * dy;
  var t = l2 > 0 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
  t = tClamp(t, 0, 1);
  return tDist(px, py, x1 + dx * t, y1 + dy * t);
}
function tFind(list, id) {
  if (!list) return null;
  for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}
function tNearest(list, x, y, maxD) {
  if (!list || !list.length) return null;
  var best = null, bd = (maxD == null ? 1e9 : maxD);
  for (var i = 0; i < list.length; i++) {
    var d = tDist(x, y, list[i].x, list[i].y);
    if (d < bd) { bd = d; best = list[i]; }
  }
  return best;
}

/* ------------------------------ 跨帧记忆 ------------------------------ */
function tInitMemory(M, state) {
  if (M.__ready) return;
  M.__ready = true;
  M.stuck = { t: 0, x: state.me.x, y: state.me.y, until: 0, turn: 1 };
  M.path = { key: '', t: -9, pts: [], idx: 0 };
  M.plan = null;
  M.orbitDir = Math.random() < 0.5 ? 1 : -1;
  M.radio = {
    lastSend: -9, lastPropose: -9, lastShieldCall: -9, lastDecoy: -9,
    pending: null, handled: {}, shieldIncoming: -9
  };
  M.solo = { t: -9, x: 0, y: 0, ok: false };
}

/* ------------------------------ 路径与转向 ------------------------------ */
function tPath(state, M, gx, gy) {
  var now = state.time;
  var key = Math.round(gx / 25) + ':' + Math.round(gy / 25);
  var P = M.path;
  if (P.key !== key || now - P.t > 1.2 || P.idx >= P.pts.length) {
    var pts = [];
    try { pts = state.helpers.findPath(state.me.x, state.me.y, gx, gy) || []; } catch (e) { pts = []; }
    P = M.path = { key: key, t: now, pts: pts, idx: 0 };
  }
  return P;
}

function tNextWaypoint(state, M, gx, gy) {
  var P = tPath(state, M, gx, gy);
  var pts = P.pts;
  if (!pts || !pts.length) return { x: gx, y: gy };
  var me = state.me;
  var reach = (state.maze.cellSize || 48) * 0.55;
  while (P.idx < pts.length - 1 && tDist(me.x, me.y, pts[P.idx].x, pts[P.idx].y) < reach) P.idx++;
  return pts[P.idx];
}

/* 朝目标点转向：有视线就直走，没视线就沿 findPath 路点推进 */
function tSteerTo(state, M, gx, gy) {
  var me = state.me;
  var tx = gx, ty = gy;
  var direct = true;
  try { direct = state.helpers.hasLineOfSight(me.x, me.y, gx, gy); } catch (e) { direct = true; }
  if (!direct) {
    var wp = tNextWaypoint(state, M, gx, gy);
    tx = wp.x; ty = wp.y;
  }
  var ang = Math.atan2(ty - me.y, tx - me.x);
  var diff = tNorm(ang - me.angle);
  var ad = Math.abs(diff);
  return {
    move: ad > 2.1 ? 0.4 : (ad > 1.15 ? 0.65 : 1),   // 转向越大越减速，但绝不停
    turn: tClamp(diff * 3.0, -1, 1)
  };
}

/* ------------------------------ 反射层：躲避子弹 ------------------------------ */
function tDodge(state) {
  var me = state.me, C = state.constants;
  var R = (C.tankRadius || 16) + 12;
  var ax = 0, ay = 0, wsum = 0;
  var bullets = state.bullets || [];
  for (var i = 0; i < bullets.length; i++) {
    var b = bullets[i];
    if (b.lifeLeft != null && b.lifeLeft <= 0) continue;
    var vv = b.vx * b.vx + b.vy * b.vy;
    if (vv < 4) continue;
    var rx = me.x - b.x, ry = me.y - b.y;
    var t = -(rx * b.vx + ry * b.vy) / vv;           // 到最近交会点的剩余时间
    if (t < 0 || t > 0.85) continue;
    var cx = b.x + b.vx * t, cy = b.y + b.vy * t;
    var cd = tDist(me.x, me.y, cx, cy);
    var rr = R + (b.radius || 5);
    if (cd >= rr) continue;
    var w = (1 - t / 0.85) * (1 - cd / rr);          // 越近越急
    var ex = me.x - cx, ey = me.y - cy;
    var el = Math.sqrt(ex * ex + ey * ey);
    if (el < 0.5) {                                   // 弹道几乎正中：取垂直于弹速的方向
      ex = -b.vy; ey = b.vx;
      el = Math.sqrt(ex * ex + ey * ey) || 1;
      if (ex * rx + ey * ry < 0) { ex = -ex; ey = -ey; }
    }
    ax += ex / el * w;
    ay += ey / el * w;
    wsum += w;
  }
  if (wsum < 0.08) return null;
  var l = Math.sqrt(ax * ax + ay * ay) || 1;
  return { x: ax / l, y: ay / l, w: wsum };
}

/* 开火前检查：弹道（含两次反弹）是否会扫到队友 / 是否贴墙自弹 */
function tLaneClear(state, ang, maxDist) {
  var me = state.me, C = state.constants;
  var segs;
  try { segs = state.helpers.raycast(me.x, me.y, ang, 2, maxDist || 700) || []; } catch (e) { return true; }
  if (!segs.length) return true;
  var s0 = segs[0];
  if (tDist(s0.x1, s0.y1, s0.x2, s0.y2) < (C.tankRadius || 16) + 24) return false; // 贴墙自杀保护
  var margin = (C.tankRadius || 16) + (C.bulletRadius || 5) + 10;
  var allies = state.allies || [];
  for (var i = 0; i < allies.length; i++) {
    for (var j = 0; j < segs.length; j++) {
      var s = segs[j];
      if (tDistSeg(allies[i].x, allies[i].y, s.x1, s.y1, s.x2, s.y2) < margin) return false;
    }
  }
  for (var k = 1; k < segs.length; k++) {             // 自己反弹回来的流弹
    var s2 = segs[k];
    if (tDistSeg(me.x, me.y, s2.x1, s2.y1, s2.x2, s2.y2) < margin) return false;
  }
  return true;
}

/* ------------------------------ 战术几何 ------------------------------ */
function tPressure(state, a) {
  var n = 0, es = state.enemies || [];
  for (var i = 0; i < es.length; i++) if (tDist(es[i].x, es[i].y, a.x, a.y) < 300) n++;
  return n;
}

/* 选目标：无盾 > 持核心重武器 > 被队友包围 > 最近 */
function tPickTarget(state, M) {
  var me = state.me, allies = state.allies || [], enemies = state.enemies || [];
  var best = null, bs = -1e9;
  for (var i = 0; i < enemies.length; i++) {
    var e = enemies[i];
    var s = 0;
    if (!e.hasShield) s += 24;
    if (e.powerup) s += 20;
    if (e.powerup === 'laser' || e.powerup === 'gatling' || e.powerup === 'missile') s += 14;
    s += Math.min(20, (e.offenseScore || 0) * 0.15);
    s -= tDist(me.x, me.y, e.x, e.y) / 28;
    for (var j = 0; j < allies.length; j++) {
      if (tDist(allies[j].x, allies[j].y, e.x, e.y) < 380) s += 8;
    }
    if (s > bs) { bs = s; best = e; }
  }
  return best;
}

/* 夹击站位：从队友的对侧垂直方向切入，形成交叉火力 */
function tPincerPos(state, me, partner, tgt) {
  var pdx = partner.x - tgt.x, pdy = partner.y - tgt.y;
  var pl = Math.sqrt(pdx * pdx + pdy * pdy) || 1;
  var px = -pdy / pl, py = pdx / pl;
  var side = ((me.x - tgt.x) * px + (me.y - tgt.y) * py) >= 0 ? 1 : -1;
  return {
    x: tClamp(tgt.x + px * side * 140 - pdx / pl * 50, 40, state.maze.width - 40),
    y: tClamp(tgt.y + py * side * 140 - pdy / pl * 50, 40, state.maze.height - 40)
  };
}

function tOrbit(state, tgt, me, R, M) {
  var a0 = Math.atan2(me.y - tgt.y, me.x - tgt.x);
  var a = a0 + M.orbitDir * 0.6;
  return {
    x: tClamp(tgt.x + Math.cos(a) * R, 40, state.maze.width - 40),
    y: tClamp(tgt.y + Math.sin(a) * R, 40, state.maze.height - 40)
  };
}

/* 牵制站位：我方质心与敌方质心之间偏敌方的 chokepoint */
function tDecoyPos(state) {
  var enemies = state.enemies || [], allies = state.allies || [], me = state.me;
  if (!enemies.length) return { x: me.x, y: me.y };
  var ex = 0, ey = 0;
  for (var i = 0; i < enemies.length; i++) { ex += enemies[i].x; ey += enemies[i].y; }
  ex /= enemies.length; ey /= enemies.length;
  var ax = 0, ay = 0, n = 0;
  for (i = 0; i < allies.length; i++) { ax += allies[i].x; ay += allies[i].y; n++; }
  if (!n) return { x: me.x, y: me.y };
  ax /= n; ay /= n;
  return { x: ax + (ex - ax) * 0.42, y: ay + (ey - ay) * 0.42 };
}

/* 挡枪机会：我有盾、无盾队友即将被致命弹道命中，且我来得及卡位 */
function tBlockChance(state) {
  var me = state.me;
  if (!me.hasShield) return null;
  var C = state.constants;
  var allies = state.allies || [];
  var bullets = state.bullets || [];
  for (var i = 0; i < allies.length; i++) {
    var a = allies[i];
    if (a.hasShield) continue;
    for (var j = 0; j < bullets.length; j++) {
      var b = bullets[j];
      if (b.ownerTeamId === me.teamId) continue;      // 只挡敌弹
      if (b.lifeLeft != null && b.lifeLeft <= 0) continue;
      var vv = b.vx * b.vx + b.vy * b.vy;
      if (vv < 4) continue;
      var rx = a.x - b.x, ry = a.y - b.y;
      var t = -(rx * b.vx + ry * b.vy) / vv;
      if (t < 0 || t > 0.8) continue;
      var cx = b.x + b.vx * t, cy = b.y + b.vy * t;
      if (tDist(cx, cy, a.x, a.y) > (C.tankRadius || 16) + 26) continue;
      var myD = tDist(me.x, me.y, cx, cy);
      if (myD < 220 && myD / (C.tankSpeed || 120) < t * 0.85) {
        return { intent: 'RESCUE_ALLY', block: true, targetId: a.id, pos: { x: cx, y: cy }, utility: 84 };
      }
    }
  }
  return null;
}

/* 独苗撤退点：采样候选点，最大化「离敌距离 + 无视线掩护 + 可达性」 */
function tSoloRetreat(state, M, tgt) {
  var now = state.time;
  if (M.solo.ok && now - M.solo.t < 0.7) return { x: M.solo.x, y: M.solo.y };
  var me = state.me;
  var enemies = state.enemies || [];
  var best = { x: me.x, y: me.y }, bs = -1e9;
  for (var i = 0; i < 10; i++) {
    var ang = i / 10 * TANK_TAU + 0.31;
    var x = tClamp(me.x + Math.cos(ang) * 300, 40, state.maze.width - 40);
    var y = tClamp(me.y + Math.sin(ang) * 300, 40, state.maze.height - 40);
    var minE = 1e9, los = 0;
    for (var j = 0; j < enemies.length; j++) {
      minE = Math.min(minE, tDist(x, y, enemies[j].x, enemies[j].y));
      var l = false;
      try { l = state.helpers.hasLineOfSight(x, y, enemies[j].x, enemies[j].y); } catch (e) { l = false; }
      if (l) los++;
    }
    var s = minE - los * 100;
    if (tgt) s += tDist(x, y, tgt.x, tgt.y) * 0.2;
    var ok = true;
    try {
      var pth = state.helpers.findPath(me.x, me.y, x, y);
      if (!pth || !pth.length) ok = false;
    } catch (e) { ok = false; }
    if (!ok) s -= 600;
    if (s > bs) { bs = s; best = { x: x, y: y }; }
  }
  M.solo = { t: now, x: best.x, y: best.y, ok: true };
  return best;
}

/* ------------------------------ 残局绝杀模式 ------------------------------ */
function tSoloPlan(state, M) {
  var me = state.me;
  var enemies = state.enemies || [];
  var pows = state.powerups || [];
  var i, j;

  /* 独苗优先抢盾保命 */
  if (!me.hasShield) {
    var sp = null, sd = 1e9;
    for (i = 0; i < pows.length; i++) {
      if (pows[i].type !== 'shield') continue;
      var d = tDist(me.x, me.y, pows[i].x, pows[i].y);
      var ed = 1e9;
      for (j = 0; j < enemies.length; j++) ed = Math.min(ed, tDist(enemies[j].x, enemies[j].y, pows[i].x, pows[i].y));
      if (d < sd && d < ed * 1.25) { sd = d; sp = pows[i]; }
    }
    if (sp && sd < 520) {
      return { intent: 'PICKUP_PASS', itemType: 'shield', pos: { x: sp.x, y: sp.y }, utility: 100, dist: sd };
    }
  }

  /* 选目标：无盾 > 持重武器 > 最近 */
  var tgt = null, bs = -1e9;
  for (i = 0; i < enemies.length; i++) {
    var e = enemies[i];
    var s = 0;
    if (!e.hasShield) s += 30;
    if (e.powerup) s += 14;
    s -= tDist(me.x, me.y, e.x, e.y) / 40;
    if (s > bs) { bs = s; tgt = e; }
  }

  var pos;
  if (!tgt) {
    pos = { x: state.maze.width / 2, y: state.maze.height / 2 };
  } else {
    var d0 = tDist(me.x, me.y, tgt.x, tgt.y);
    var pack = 0;
    for (i = 0; i < enemies.length; i++) {
      if (enemies[i] !== tgt && tDist(enemies[i].x, enemies[i].y, tgt.x, tgt.y) < 280) pack++;
    }
    if (pack >= 1 || d0 < 190) pos = tSoloRetreat(state, M, tgt);   // 敌方抱团/贴脸 → 拉扯
    else pos = tOrbit(state, tgt, me, 250, M);                     // 落单 → 保持 250px 风筝
  }
  return { intent: 'SOLO_ENDGAME', targetId: tgt ? tgt.id : null, pos: pos, utility: 100 };
}

/* ------------------------------ 决策层：utility 评估 ------------------------------ */
function tEvalPlans(state, M) {
  var me = state.me;
  var allies = state.allies || [];
  var enemies = state.enemies || [];
  var pows = state.powerups || [];
  var C = state.constants;
  var ourN = allies.length + 1;
  var theirN = enemies.length;
  var plans = [];
  var i, j;

  /* ===== 独苗残局：强制 SOLO_ENDGAME，严禁换命 ===== */
  if (allies.length === 0) {
    plans.push(tSoloPlan(state, M));
    return plans;
  }

  /* ===== 意图预判：队友正冲向盾道具 / 电台预告送盾 → 我可打得激进 ===== */
  var expectShield = false;
  if (!me.hasShield) {
    if (M.radio.shieldIncoming > state.time - 3.5) expectShield = true;
    if (!expectShield) {
      for (i = 0; i < allies.length; i++) {
        var aa = allies[i];
        if (!aa.hasShield) continue;
        var sp = tNearest(pows, aa.x, aa.y, 420);
        if (!sp || sp.type !== 'shield') continue;
        var ddx = sp.x - aa.x, ddy = sp.y - aa.y;
        var dl = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
        var spd = Math.sqrt((aa.vx || 0) * (aa.vx || 0) + (aa.vy || 0) * (aa.vy || 0));
        if (spd > (C.tankSpeed || 120) * 0.45 &&
            ((aa.vx || 0) * ddx + (aa.vy || 0) * ddy) / (spd * dl || 1) > 0.45) {
          expectShield = true;
          break;
        }
      }
    }
  }

  /* ===== 1. 紧急驰援护友 RESCUE_ALLY ===== */
  for (i = 0; i < allies.length; i++) {
    var a = allies[i];
    var press = 0;
    for (j = 0; j < enemies.length; j++) {
      if (tDist(enemies[j].x, enemies[j].y, a.x, a.y) < 300) press++;
    }
    var danger = 0;
    if (!a.hasShield) danger += 0.45;
    if ((a.ammo || 0) <= 0) danger += 0.18;
    danger += Math.min(0.35, (a.threatLevel || 0) * 0.5);
    danger += press * 0.14;
    if (danger >= 0.42) {
      var dA = tDist(me.x, me.y, a.x, a.y);
      plans.push({
        intent: 'RESCUE_ALLY', targetId: a.id, pos: { x: a.x, y: a.y },
        utility: 28 + danger * 48 + (press >= 2 ? 12 : 0) - Math.min(20, dA / 45)
      });
    }
  }

  /* ===== 2. 抢道具 / 隔空秒传 PICKUP_PASS ===== */
  for (i = 0; i < pows.length; i++) {
    var p = pows[i];
    var myD = tDist(me.x, me.y, p.x, p.y);
    var eD = 1e9;
    for (j = 0; j < enemies.length; j++) eD = Math.min(eD, tDist(enemies[j].x, enemies[j].y, p.x, p.y));
    var base;
    if (p.type === 'shield') {
      var unshielded = me.hasShield ? 0 : 1;
      for (j = 0; j < allies.length; j++) if (!allies[j].hasShield) unshielded++;
      base = unshielded > 0 ? 50 + unshielded * 10 : 24;
    } else {
      base = 46;
      for (j = 0; j < allies.length; j++) {
        var al = allies[j];
        if (!al.powerup && (al.offenseScore || 0) > (me.offenseScore || 0) + 8) { base += 8; break; }
      }
    }
    var closeness = tClamp(1 - myD / 1000, 0, 1);
    var contested = myD <= eD ? 1 : (myD < eD * 1.6 ? 0.55 : 0.22);
    var uP = base * (0.4 + 0.6 * closeness) * contested;
    if (p.type === 'shield' && !me.hasShield && myD < 300) uP += 10;
    plans.push({ intent: 'PICKUP_PASS', itemType: p.type, pos: { x: p.x, y: p.y }, utility: uP, dist: myD });
  }

  /* ===== 3. 双面夹击 / 集火 / 换子博弈 ===== */
  if (enemies.length) {
    var tgt = tPickTarget(state, M);
    if (tgt) {
      var dT = tDist(me.x, me.y, tgt.x, tgt.y);
      var alliesNear = 0, enemiesNear = 0;
      for (j = 0; j < allies.length; j++) if (tDist(allies[j].x, allies[j].y, tgt.x, tgt.y) < 420) alliesNear++;
      for (j = 0; j < enemies.length; j++) if (tDist(enemies[j].x, enemies[j].y, tgt.x, tgt.y) < 420) enemiesNear++;
      var adv = (alliesNear + 1) - enemiesNear;
      var uF = 38 + (ourN >= theirN ? 14 : 0) + (tgt.hasShield ? -10 : 8) +
               (tgt.powerup ? 10 : 0) + adv * 5 - Math.min(18, dT / 50);
      if (expectShield) uF += 6;
      var aggressive = false;
      var nearMe = 0;
      for (j = 0; j < enemies.length; j++) if (tDist(enemies[j].x, enemies[j].y, me.x, me.y) < 170) nearMe++;
      var explosive = me.powerup === 'shotgun' || me.powerup === 'frag' || me.powerup === 'gatling';
      if (nearMe >= 2 && (explosive || me.hasShield)) { uF += 18; aggressive = true; }  // 1 换 2 机会
      if (ourN > theirN && tgt.powerup && dT < 320) { uF += 12; aggressive = true; }    // 优势兑核心
      plans.push({
        intent: ourN >= theirN ? 'PINCER_ATTACK' : 'FOCUS_FIRE',
        targetId: tgt.id, pos: { x: tgt.x, y: tgt.y },
        utility: uF, aggressive: aggressive
      });
    }
  }

  /* ===== 4. 逆风牵制 DECOY_HOLD ===== */
  if (ourN < theirN) {
    plans.push({
      intent: 'DECOY_HOLD', pos: tDecoyPos(state),
      utility: 38 + (theirN - ourN) * 9 + Math.min(8, (me.threatLevel || 0) * 8)
    });
  }

  /* ===== 5. 卡位挡枪 ===== */
  var blk = tBlockChance(state);
  if (blk) plans.push(blk);

  return plans;
}

/* ------------------------------ 计划有效性 / 滞回切换 ------------------------------ */
function tPlanValid(state, plan) {
  if (!plan || plan.dead) return false;
  if (plan.block || plan.intent === 'RESCUE_ALLY') {
    if (!tFind(state.allies, plan.targetId)) return false;
  } else if (plan.targetId) {
    if (!tFind(state.enemies, plan.targetId)) return false;
  }
  if (plan.partner && !tFind(state.allies, plan.partner)) return false;
  if (plan.intent === 'PICKUP_PASS') {
    var found = false;
    var pows = state.powerups || [];
    for (var i = 0; i < pows.length; i++) {
      if (pows[i].type === plan.itemType &&
          tDist(pows[i].x, pows[i].y, plan.pos.x, plan.pos.y) < 90) { found = true; break; }
    }
    if (!found) return false;
  }
  return true;
}

function tUpdatePlan(state, M, plans) {
  var now = state.time;
  var best = null;
  for (var i = 0; i < plans.length; i++) {
    if (!best || plans[i].utility > best.utility) best = plans[i];
  }
  var cur = M.plan;
  /* 已锁定的协同计划（队友已 ACCEPT）优先维持 */
  if (cur && cur.locked && cur.until > now && tPlanValid(state, cur)) return cur;
  /* 计划惯性：新方案必须明显更优（+12）才切换，防止摇摆 */
  if (cur && cur.until > now && tPlanValid(state, cur)) {
    if (!best || best.utility < cur.utility + 12) return cur;
  }
  if (best) {
    M.plan = {
      intent: best.intent, targetId: best.targetId, itemType: best.itemType,
      pos: best.pos, utility: best.utility, until: now + 2.4,
      partner: best.partner || null, aggressive: !!best.aggressive, block: !!best.block
    };
    return M.plan;
  }
  M.plan = null;
  return null;
}

/* ------------------------------ 道具动作：秒传 / 上盾 ------------------------------ */
function tPowerupActions(state, M) {
  var me = state.me;
  var allies = state.allies || [];
  var res = { transferTo: null, useShield: false };
  var i;

  if (me.powerup === 'shield') {
    /* 1) 有无盾队友 → 秒传救他（除非我自己濒死，先自保才能继续传） */
    var need = null, ns = -1e9;
    for (i = 0; i < allies.length; i++) {
      var a = allies[i];
      if (a.hasShield) continue;
      var sc = tPressure(state, a) * 40 + (a.threatLevel || 0) * 70 - tDist(me.x, me.y, a.x, a.y) / 70;
      if (sc > ns) { ns = sc; need = a; }
    }
    var imCritical = !me.hasShield && (me.threatLevel || 0) > 0.7;
    if (need && !imCritical) { res.transferTo = need.id; return res; }
    /* 2) 自己无盾且处境危险 / 正在进攻 → 自用 */
    if (!me.hasShield) {
      var near = tNearest(state.enemies || [], me.x, me.y, 340);
      var attacking = M.plan && (M.plan.intent === 'PINCER_ATTACK' || M.plan.intent === 'FOCUS_FIRE');
      if ((me.threatLevel || 0) > 0.28 || near || (attacking && tNearest(state.enemies || [], me.x, me.y, 460))) {
        res.useShield = true;
      }
    }
    /* 3) 全队有盾 → 留作战地医疗预备盾 */
    return res;
  }

  /* 进攻道具：秒传给前线输出位更高的空手队友 */
  if (me.powerup && me.powerup !== 'shield') {
    var best = null, bs = -1e9;
    for (i = 0; i < allies.length; i++) {
      var al = allies[i];
      if (al.powerup) continue;
      var os = al.offenseScore || 0;
      if (os <= (me.offenseScore || 0) + 6) continue;
      var sc2 = os - tDist(me.x, me.y, al.x, al.y) / 90;
      if (sc2 > bs) { bs = sc2; best = al; }
    }
    if (best) res.transferTo = best.id;
  }
  return res;
}

/* ------------------------------ 协商层：加密电台 ------------------------------ */
function tRadio(state, M, bestPlan) {
  var me = state.me;
  var now = state.time;
  var R = M.radio;
  var out = [];
  var msgs = (state.teamRadio && state.teamRadio.messages) || [];
  var i, j;

  /* 记忆清理 */
  var hk = 0;
  for (var k in R.handled) { if (R.handled.hasOwnProperty(k)) hk++; }
  if (hk > 120) R.handled = {};
  if (R.pending && now - R.pending.t > 3) R.pending = null;

  /* ===== 处理队友电报 ===== */
  for (i = 0; i < msgs.length; i++) {
    var m = msgs[i];
    if (!m || m.fromId === me.id) continue;
    var mKey = m.seq != null ? 's' + m.seq :
      (m.fromId + '|' + m.intent + '|' + m.targetId + '|' + m.decision + '|' + (m.time || 0));
    if (R.handled[mKey]) continue;
    R.handled[mKey] = 1;
    var toMe = m.to === 'all' || m.to === me.id ||
               (Array.isArray(m.to) && m.to.indexOf(me.id) >= 0);
    if (!toMe) continue;

    if (m.decision === 'PROPOSE') {
      if (m.intent === 'GOING_SHIELD_PASS') { R.shieldIncoming = now; continue; }
      if (m.intent === 'DECOY_HOLD') continue;

      var myU = bestPlan ? bestPlan.utility : 0;
      var tgtE = m.targetId ? tFind(state.enemies, m.targetId) : null;
      var tgtA = m.targetId ? tFind(state.allies, m.targetId) : null;
      var beneficial = (tgtE && (m.intent === 'PINCER_ATTACK' || m.intent === 'FOCUS_FIRE')) ||
                       (tgtA && m.intent === 'RESCUE_ALLY');

      if (beneficial && (m.utility || 0) + 10 >= myU) {
        /* ACCEPT：从提议者对侧包抄，形成双面夹击 */
        var pos = m.pos ? { x: m.pos.x, y: m.pos.y } : (tgtE ? { x: tgtE.x, y: tgtE.y } : { x: me.x, y: me.y });
        if (tgtE && m.pos && tgtE !== null) {
          pos = {
            x: tClamp(tgtE.x * 2 - m.pos.x, 40, state.maze.width - 40),
            y: tClamp(tgtE.y * 2 - m.pos.y, 40, state.maze.height - 40)
          };
        }
        M.plan = {
          intent: m.intent, targetId: m.targetId, pos: pos,
          utility: Math.max(m.utility || 0, myU), until: now + 4,
          partner: m.fromId, locked: true
        };
        out.push({
          to: m.fromId, intent: m.intent, decision: 'ACCEPT', replyTo: m.seq,
          targetId: m.targetId, pos: pos, utility: Math.max(m.utility || 0, myU),
          eta: 2, note: '接受协同，我从另一侧包抄'
        });
        R.lastSend = now;
      } else if (bestPlan && (m.utility || 0) + 10 < myU) {
        /* COUNTER：我有更高收益的行动，绝不盲从 */
        out.push({
          to: m.fromId, intent: bestPlan.intent, decision: 'COUNTER', replyTo: m.seq,
          targetId: bestPlan.targetId || null, itemType: bestPlan.itemType || null,
          pos: bestPlan.pos || null, utility: myU, eta: 2,
          note: '反建议：先执行更高收益行动'
        });
        R.lastSend = now;
      } else if (tgtE || tgtA) {
        /* 收益接近：接受协同 */
        M.plan = {
          intent: m.intent, targetId: m.targetId,
          pos: m.pos || { x: me.x, y: me.y },
          utility: Math.max(m.utility || 0, myU), until: now + 4,
          partner: m.fromId, locked: true
        };
        out.push({
          to: m.fromId, intent: m.intent, decision: 'ACCEPT', replyTo: m.seq,
          targetId: m.targetId, utility: Math.max(m.utility || 0, myU), note: '接受'
        });
        R.lastSend = now;
      }
    } else if (m.decision === 'ACCEPT' && R.pending && m.fromId === R.pending.partner &&
               (!m.intent || m.intent === R.pending.plan.intent)) {
      /* 对方接受了我的提议 → 锁定共同计划 */
      M.plan = {
        intent: R.pending.plan.intent, targetId: R.pending.plan.targetId,
        pos: R.pending.plan.pos, utility: R.pending.plan.utility,
        until: now + 4, partner: m.fromId, locked: true
      };
      R.pending = null;
    } else if (m.decision === 'COUNTER' && R.pending && m.fromId === R.pending.partner) {
      var myU2 = R.pending.plan.utility;
      if ((m.utility || 0) > myU2 + 5 && (me.threatLevel || 0) < 0.7 && m.targetId &&
          tFind(state.enemies, m.targetId)) {
        /* 对方方案确实更优 → 采纳 */
        M.plan = {
          intent: m.intent, targetId: m.targetId,
          pos: m.pos || { x: me.x, y: me.y },
          utility: m.utility || 0, until: now + 4,
          partner: m.fromId, locked: true
        };
        out.push({
          to: m.fromId, intent: m.intent, decision: 'ACCEPT', replyTo: m.seq,
          targetId: m.targetId, pos: m.pos || null, utility: m.utility || 0,
          note: '采纳你的更优方案'
        });
        R.lastSend = now;
      } else if ((me.threatLevel || 0) >= 0.7 && now - R.lastDecoy > 3) {
        /* 被敌军缠住无法脱身 → 广播转为牵制掩护 */
        out.push({
          to: 'all', intent: 'DECOY_HOLD', decision: 'PROPOSE',
          utility: myU2, note: '我被敌军缠住，转为牵制掩护，你们执行高收益计划'
        });
        R.lastDecoy = now;
        R.lastSend = now;
      }
      R.pending = null;
    }
  }

  /* ===== 主动发起协商：约队友双路夹击 ===== */
  if (now - R.lastPropose > 2.2 && bestPlan && state.allies && state.allies.length &&
      (bestPlan.intent === 'PINCER_ATTACK' || bestPlan.intent === 'FOCUS_FIRE')) {
    var tgt2 = tFind(state.enemies, bestPlan.targetId);
    if (tgt2) {
      var partner = null, ps = -1e9;
      for (j = 0; j < state.allies.length; j++) {
        var pa = state.allies[j];
        var sc3 = -tDist(pa.x, pa.y, tgt2.x, tgt2.y) / 50 +
                  (pa.hasShield ? 8 : 0) + ((pa.ammo || 0) > 0 ? 6 : 0);
        if (sc3 > ps) { ps = sc3; partner = pa; }
      }
      if (partner && (!R.pending || now - R.pending.t > 2)) {
        var pp = tPincerPos(state, me, partner, tgt2);
        R.pending = {
          plan: { intent: bestPlan.intent, targetId: tgt2.id, pos: pp, utility: bestPlan.utility },
          partner: partner.id, t: now
        };
        out.push({
          to: partner.id, intent: bestPlan.intent, decision: 'PROPOSE',
          targetId: tgt2.id, pos: pp, utility: bestPlan.utility, eta: 2,
          note: '提议双路夹击，我从侧翼切入'
        });
        R.lastPropose = now;
        R.lastSend = now;
      }
    }
  }

  /* ===== 捡盾广播：让无盾队友预判即将收到护盾 ===== */
  if (bestPlan && bestPlan.intent === 'PICKUP_PASS' && bestPlan.itemType === 'shield' &&
      now - R.lastShieldCall > 2.5) {
    out.push({
      to: 'all', intent: 'GOING_SHIELD_PASS', decision: 'PROPOSE', itemType: 'shield',
      pos: bestPlan.pos, utility: bestPlan.utility,
      eta: Math.max(1, Math.round((bestPlan.dist || 200) / 120)),
      note: '我去抢盾，无盾队友可适当激进，稍后秒传护盾'
    });
    R.lastShieldCall = now;
    R.lastSend = now;
  }

  if (out.length > 3) out.length = 3;
  return out;
}

/* ------------------------------ 计划执行 ------------------------------ */
function tExecute(state, M, plan, act) {
  var me = state.me;
  var now = state.time;
  var enemies = state.enemies || [];
  var allies = state.allies || [];
  var C = state.constants;
  var goal = null, aimTarget = null;
  var i, j;

  if (!plan || !enemies.length) {
    var c = { x: state.maze.width / 2, y: state.maze.height / 2 };
    var mv0 = tSteerTo(state, M, c.x, c.y);
    act.move = mv0.move; act.turn = mv0.turn;
    return;
  }

  switch (plan.intent) {
    case 'RESCUE_ALLY': {
      var a = tFind(allies, plan.targetId);
      if (!a) { plan.dead = true; return; }
      if (plan.block && plan.pos) { goal = plan.pos; break; }
      var foe = tNearest(enemies, a.x, a.y, 340);
      if (foe) {
        /* 从队友侧翼 90px 处切入，形成交叉火力 */
        var dx = foe.x - a.x, dy = foe.y - a.y;
        var L = Math.sqrt(dx * dx + dy * dy) || 1;
        var px = -dy / L, py = dx / L;
        var side = ((me.x - a.x) * px + (me.y - a.y) * py) >= 0 ? 1 : -1;
        goal = {
          x: tClamp(a.x + dx / L * 80 + px * side * 90, 40, state.maze.width - 40),
          y: tClamp(a.y + dy / L * 80 + py * side * 90, 40, state.maze.height - 40)
        };
        aimTarget = foe;
      } else {
        /* 无明显威胁：贴身护航 */
        var dxm = me.x - a.x, dym = me.y - a.y;
        var lm = Math.sqrt(dxm * dxm + dym * dym) || 1;
        goal = { x: a.x + dxm / lm * 60, y: a.y + dym / lm * 60 };
        aimTarget = tNearest(enemies, me.x, me.y, 520);
      }
      break;
    }
    case 'PICKUP_PASS': {
      var p = null, bd = 1e9;
      var pows = state.powerups || [];
      for (i = 0; i < pows.length; i++) {
        if (plan.itemType && pows[i].type !== plan.itemType) continue;
        var dd = tDist(me.x, me.y, pows[i].x, pows[i].y);
        if (dd < bd) { bd = dd; p = pows[i]; }
      }
      if (!p) { plan.dead = true; return; }
      plan.pos = { x: p.x, y: p.y };
      goal = { x: p.x, y: p.y };
      aimTarget = tNearest(enemies, me.x, me.y, 460);
      break;
    }
    case 'PINCER_ATTACK':
    case 'FOCUS_FIRE': {
      var t = tFind(enemies, plan.targetId) || tPickTarget(state, M);
      if (!t) { plan.dead = true; return; }
      plan.targetId = t.id;
      var d = tDist(me.x, me.y, t.x, t.y);
      var partner = plan.partner ? tFind(allies, plan.partner) : tNearest(allies, t.x, t.y, 460);
      if (plan.aggressive) {
        goal = { x: t.x, y: t.y };                       // 换子博弈：突脸
      } else if (plan.intent === 'PINCER_ATTACK' && partner &&
                 tDist(partner.x, partner.y, t.x, t.y) < 520) {
        goal = tPincerPos(state, me, partner, t);         // 双面夹击
      } else if (d > 330) {
        goal = { x: t.x, y: t.y };
      } else if (d < 175) {
        goal = {
          x: tClamp(me.x + (me.x - t.x), 40, state.maze.width - 40),
          y: tClamp(me.y + (me.y - t.y), 40, state.maze.height - 40)
        };
      } else {
        goal = tOrbit(state, t, me, 250, M);             // 保持 250px 环绕输出
      }
      aimTarget = t;
      break;
    }
    case 'DECOY_HOLD': {
      var dp = tDecoyPos(state);
      goal = {
        x: tClamp(dp.x + Math.cos(now * 1.6) * 70, 40, state.maze.width - 40),
        y: tClamp(dp.y + Math.sin(now * 1.6) * 70, 40, state.maze.height - 40)
      };
      aimTarget = tNearest(enemies, me.x, me.y, 560);
      break;
    }
    case 'SOLO_ENDGAME': {
      goal = plan.pos;
      if (plan.targetId) {
        var st = tFind(enemies, plan.targetId);
        if (st) aimTarget = st;
      }
      break;
    }
    default: {
      goal = { x: state.maze.width / 2, y: state.maze.height / 2 };
    }
  }

  if (!goal) goal = { x: state.maze.width / 2, y: state.maze.height / 2 };

  var mv = tSteerTo(state, M, goal.x, goal.y);
  act.move = mv.move;
  act.turn = mv.turn;

  /* ---- 瞄准与开火（含提前量预瞄） ---- */
  if (aimTarget) {
    var bs = C.bulletSpeed || 420;
    var d0 = tDist(me.x, me.y, aimTarget.x, aimTarget.y);
    var tt = d0 / bs, ax = aimTarget.x, ay = aimTarget.y;
    for (var q = 0; q < 2; q++) {
      ax = aimTarget.x + (aimTarget.vx || 0) * tt;
      ay = aimTarget.y + (aimTarget.vy || 0) * tt;
      tt = tDist(me.x, me.y, ax, ay) / bs;
    }
    var aimAng = Math.atan2(ay - me.y, ax - me.x);
    var adiff = tNorm(aimAng - me.angle);
    var canShoot = (me.ammo || 0) > 0;
    if (me.powerup === 'frag') {                         // 场上有未爆 frag 时不再发射
      var bl = state.bullets || [];
      for (var z = 0; z < bl.length; z++) {
        if (bl[z].ownerId === me.id && bl[z].type === 'frag') { canShoot = false; break; }
      }
    }
    if (canShoot && Math.abs(adiff) < 0.15 && d0 < 640) {
      var losOk = false;
      try { losOk = state.helpers.hasLineOfSight(me.x, me.y, aimTarget.x, aimTarget.y); } catch (e) { losOk = true; }
      if (losOk && tLaneClear(state, aimAng, Math.min(d0 + 80, 760))) act.fire = true;
    }
    /* 转向瞄准优先于寻路（独苗贴脸撤退时除外，避免"倒车充电"） */
    if (d0 < 540 && Math.abs(adiff) < 1.15) {
      var allowAimTurn = !(plan.intent === 'SOLO_ENDGAME' && d0 < 240 && !plan.aggressive);
      if (allowAimTurn) {
        act.turn = tClamp(adiff * 3.2, -1, 1);
        if (Math.abs(adiff) < 0.4) act.move = Math.max(act.move, 0.5);
      }
    }
  }
}

/* ============================== 主入口 ============================== */
function decide(state) {
  var M = state.memory;
  tInitMemory(M, state);
  var me = state.me;
  var now = state.time;

  /* 1. 全局态势评估 → 候选战术 */
  var plans = tEvalPlans(state, M);
  var bestPlan = null;
  for (var i = 0; i < plans.length; i++) {
    if (!bestPlan || plans[i].utility > bestPlan.utility) bestPlan = plans[i];
  }
  var plan = tUpdatePlan(state, M, plans);

  /* 2. 电台协商（可能改写计划） */
  var radioOut = tRadio(state, M, bestPlan);
  if (M.plan && M.plan.until > now && tPlanValid(state, M.plan)) plan = M.plan;

  /* 3. 执行战术 */
  var act = { move: 0.6, turn: 0, fire: false };
  tExecute(state, M, plan, act);

  /* 4. 道具动作：隔空秒传 / 自用护盾 */
  var pa = tPowerupActions(state, M);

  /* 5. 反射层：躲避一切来袭子弹（含队友流弹） */
  var dg = tDodge(state);
  if (dg && dg.w > 0.1) {
    var esc = Math.atan2(dg.y, dg.x);
    var ediff = tNorm(esc - me.angle);
    if (Math.abs(ediff) < 2.2) {
      act.turn = tClamp(ediff * 3.0, -1, 1);
      act.move = 1;
    } else {
      act.turn = tClamp(ediff * 2.0, -1, 1);
      act.move = -1;                                     // 朝身后安全区倒车脱险
    }
  }

  /* 6. 防卡死 / 防转圈：每 0.6s 检查位移 */
  if (now - M.stuck.t >= 0.6) {
    var moved = tDist(me.x, me.y, M.stuck.x, M.stuck.y);
    if (moved < 14 && now > M.stuck.until) {
      M.stuck.until = now + 0.8;
      M.stuck.turn = Math.random() < 0.5 ? 1 : -1;
      M.path.key = '';                                  // 强制重算路径
    }
    M.stuck.t = now;
    M.stuck.x = me.x;
    M.stuck.y = me.y;
  }
  if (now < M.stuck.until) {
    act.move = -1;
    act.turn = M.stuck.turn;
  }
  if (Math.abs(act.move) < 0.3) act.move = act.move < 0 ? -0.35 : 0.35;

  /* 7. frag 遥控引爆：敌人在爆炸圈内且不会误伤队友 */
  if (me.powerup === 'frag') {
    var bl2 = state.bullets || [];
    for (var k = 0; k < bl2.length; k++) {
      var b = bl2[k];
      if (b.ownerId !== me.id || b.type !== 'frag' || !(b.age > 0.28)) continue;
      var hitE = false, hitA = false;
      var es = state.enemies || [];
      var as = state.allies || [];
      for (var q = 0; q < es.length; q++) {
        if (tDist(b.x, b.y, es[q].x, es[q].y) < 150) { hitE = true; break; }
      }
      for (q = 0; q < as.length; q++) {
        if (tDist(b.x, b.y, as[q].x, as[q].y) < 160) { hitA = true; break; }
      }
      if (hitE && !hitA) { act.fire = true; break; }
    }
  }

  return {
    move: tClamp(act.move, -1, 1),
    turn: tClamp(act.turn, -1, 1),
    fire: !!act.fire,
    transferTo: pa.transferTo,
    useShield: !!pa.useShield,
    radio: radioOut && radioOut.length ? (radioOut.length === 1 ? radioOut[0] : radioOut) : null
  };
}
