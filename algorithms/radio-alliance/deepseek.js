function decide(state) {
  'use strict';

  /* =========================================================================
   * 坦克动荡 · 联盟团队模式 AI
   * 流水线：感知 → 候选收益评估 → 电台协商 → 角色选择 → 目标点 → 机动 → 火控
   * 设计要点：
   *   1) 团队优先：有队友时可换子，独苗时禁用自杀式打法（solo 分支强制拉距+弹墙）
   *   2) 全程不停车：任何分支 move 绝对值不低于 0.3；卡死 0.55s 自动倒车脱困
   *   3) 真实弹道校验：castHit 逐段求交，第一个命中的是队友/自己 → 绝不开火
   *   4) 电台：PROPOSE / ACCEPT / COUNTER 双向闭环，带迟滞与发言冷却
   * ========================================================================= */

  /* ---------- 0. 环境 ---------- */
  var me      = state.me;
  var K       = state.constants || {};
  var H       = state.helpers   || {};
  var MZ      = state.maze      || {};
  var allies  = state.allies    || [];
  var enemies = state.enemies   || [];
  var bullets = state.bullets   || [];
  var powerups= state.powerups  || [];
  var now     = state.time      || 0;
  var mem     = state.memory    || (state.memory = {});

  var PI = Math.PI, TAU = PI * 2;
  var abs = Math.abs, min = Math.min, max = Math.max, sqrt = Math.sqrt;
  var cos = Math.cos, sin = Math.sin, atan2 = Math.atan2;

  var TANK_R  = K.tankRadius  || 14;
  var BUL_R   = K.bulletRadius|| 3;
  var BUL_SPD = K.bulletSpeed || 420;
  var MAPW    = MZ.width  || 900;
  var MAPH    = MZ.height || 600;

  /* ---------- 1. 工具 ---------- */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function d2(ax, ay, bx, by) { var dx = bx - ax, dy = by - ay; return dx * dx + dy * dy; }
  function dist(ax, ay, bx, by) { return sqrt(d2(ax, ay, bx, by)); }
  function normAng(a) { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; }
  function clampPt(p) {
    return { x: clamp(p.x, 34, MAPW - 34), y: clamp(p.y, 34, MAPH - 34) };
  }
  function nearestEnemy(x, y, maxR) {
    var best = null, bd = (maxR == null ? 1e12 : maxR * maxR);
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i], dd = d2(x, y, e.x, e.y);
      if (dd < bd) { bd = dd; best = e; }
    }
    return best;
  }
  function enemyById(id) { for (var i = 0; i < enemies.length; i++) if (enemies[i].id === id) return enemies[i]; return null; }
  function allyById(id)  { for (var i = 0; i < allies.length; i++)  if (allies[i].id === id)  return allies[i];  return null; }
  function idLess(a, b) {
    if (typeof a === 'number' && typeof b === 'number') return a < b;
    return String(a) < String(b);
  }
  function prefRange(p) {
    switch (p) {
      case 'shotgun': return 150;
      case 'gatling': return 250;
      case 'frag':    return 165;
      case 'missile': return 380;
      case 'laser':   return 430;
      default:        return 240;
    }
  }

  /* ---------- 2. 记忆初始化 ---------- */
  if (!mem.__v1) {
    mem.__v1 = 1;
    mem.path = null; mem.pathGoal = null; mem.pathT = -1e9; mem.pi = 0;
    mem.chk   = { t: now, x: me.x, y: me.y };
    mem.stuck = { until: -1, dir: 1 };
    mem.stuckCount = 0;
    mem.radioCd = -1e9; mem.lastPropose = -1e9;
    mem.replied = {}; mem.plan = null;
    mem.role = null; mem.roleTarget = null; mem.roleU = 0; mem.roleSince = -1e9;
    mem.bank = null; mem.bankT = -1e9;
    mem.soloPt = null; mem.soloT = -1e9;
    mem.lastXfer = { id: null, t: -1e9 };
    mem.frame = 0;
  }
  mem.frame++;
  if (!mem.chk)   mem.chk   = { t: now, x: me.x, y: me.y };
  if (!mem.stuck) mem.stuck = { until: -1, dir: 1 };

  /* ---------- 3. 弹道威胁感知 ---------- */
  function incoming(x, y, rad) {
    var wx = 0, wy = 0, wmax = 0, tbest = 99;
    for (var i = 0; i < bullets.length; i++) {
      var b = bullets[i];
      var bvx = b.vx || 0, bvy = b.vy || 0;
      var vv = bvx * bvx + bvy * bvy;
      if (vv < 100) continue;
      if (d2(x, y, b.x, b.y) > 480 * 480) continue;
      var rx = x - b.x, ry = y - b.y;
      var tp = (rx * bvx + ry * bvy) / vv;
      if (tp < -0.05) continue;
      var t = tp > 0 ? tp : 0;
      if (t > 0.9) continue;
      var cx = b.x + bvx * t, cy = b.y + bvy * t;
      var dm = dist(x, y, cx, cy);
      var hr = rad + (b.radius || BUL_R) + 5;
      if (dm > hr + 34) continue;
      var u = (1 - t / 0.9) * (1 - clamp(dm / (hr + 34), 0, 1) * 0.75);
      var pl = sqrt(vv);
      var px = -bvy / pl, py = bvx / pl;
      var side = ((x - cx) * px + (y - cy) * py) >= 0 ? 1 : -1;
      wx += px * side * u;
      wy += py * side * u;
      if (u > wmax) wmax = u;
      if (t < tbest) tbest = t;
    }
    return { w: wmax, x: wx, y: wy, t: tbest };
  }

  var myIn        = incoming(me.x, me.y, TANK_R);
  var myThreat    = clamp(myIn.w, 0, 1);
  var bulletUrgent= (myIn.t < 0.40 && myIn.w > 0.42);

  /* ---------- 4. 探墙 ---------- */
  function probe(angle, maxD) {
    if (!H.raycast) return maxD;
    var segs = H.raycast(me.x, me.y, angle, 0, maxD);
    if (!segs || !segs.length) return maxD;
    var s0 = segs[0];
    var dd = dist(s0.x1, s0.y1, s0.x2, s0.y2);
    return dd < 1 ? maxD : dd;
  }

  /* ---------- 5. 弹道求交（核心：防误伤 / 防反弹自杀） ---------- */
  function segT(sx, sy, ux, uy, L, px, py, rad) {
    var t = (px - sx) * ux + (py - sy) * uy;
    if (t < -rad || t > L + rad) return -1;
    var tc = t < 0 ? 0 : (t > L ? L : t);
    var qx = sx + ux * tc, qy = sy + uy * tc;
    var dx = px - qx, dy = py - qy;
    if (dx * dx + dy * dy > rad * rad) return -1;
    return tc;
  }

  function castHit(angle, bounces) {
    if (!H.raycast) return null;
    var segs = H.raycast(me.x, me.y, angle, bounces == null ? 3 : bounces, 950);
    if (!segs || !segs.length) return null;
    var acc = 0;
    for (var i = 0; i < segs.length; i++) {
      var sg = segs[i];
      var vx = sg.x2 - sg.x1, vy = sg.y2 - sg.y1;
      var L = sqrt(vx * vx + vy * vy);
      if (L < 1) continue;
      var ux = vx / L, uy = vy / L;
      var bd = 1e9, bk = 0, bo = null, td, ad, k;

      for (k = 0; k < enemies.length; k++) {
        var e = enemies[k];
        td = segT(sg.x1, sg.y1, ux, uy, L, e.x, e.y, TANK_R + BUL_R + 2);
        if (td >= 0) { ad = acc + td; if (ad < bd) { bd = ad; bk = 1; bo = e; } }
      }
      for (k = 0; k < allies.length; k++) {
        var a = allies[k];
        td = segT(sg.x1, sg.y1, ux, uy, L, a.x, a.y, TANK_R + BUL_R + 2);
        if (td >= 0) { ad = acc + td; if (ad < bd) { bd = ad; bk = 2; bo = a; } }
      }
      if (acc > 45) {
        td = segT(sg.x1, sg.y1, ux, uy, L, me.x, me.y, TANK_R + BUL_R);
        if (td >= 0) { ad = acc + td; if (ad < bd) { bd = ad; bk = 3; bo = me; } }
      }
      if (bk) return { kind: (bk === 1 ? 'enemy' : (bk === 2 ? 'ally' : 'me')), obj: bo, d: bd };
      acc += L;
    }
    return null;
  }

  /* ---------- 6. 队形与全局态势 ---------- */
  var nAlly     = 1 + allies.length;
  var nEnemy    = enemies.length;
  var alone     = allies.length === 0;         // 独苗：绝命模式
  var advantage = nAlly - nEnemy;
  var myRange   = prefRange(me.powerup);

  // 预判：有盾队友正扑向盾道具 → 他大概率会传给我，我可以打得更凶
  var allyShieldIncoming = false;
  if (!me.hasShield) {
    for (var si = 0; si < allies.length; si++) {
      var sa = allies[si];
      if (!sa.hasShield) continue;
      for (var sp = 0; sp < powerups.length; sp++) {
        if (powerups[sp].type !== 'shield') continue;
        var da = dist(sa.x, sa.y, powerups[sp].x, powerups[sp].y);
        var dm2 = dist(me.x, me.y, powerups[sp].x, powerups[sp].y);
        if (da < 240 && da < dm2) { allyShieldIncoming = true; break; }
      }
      if (allyShieldIncoming) break;
    }
  }

  function allyDanger(a) {
    var d = 0;
    var inc = incoming(a.x, a.y, TANK_R);
    d += inc.w * 55;
    var ne = nearestEnemy(a.x, a.y, 360);
    if (ne) d += (1 - dist(a.x, a.y, ne.x, ne.y) / 360) * 34;
    d += (a.threatLevel || 0) * 22;
    if (!a.hasShield) d += 12;
    if (a.ammo === 0) d += 8;
    if (a.powerup === 'shield') d -= 8;
    return d;
  }

  /* ---------- 7. 候选行动收益评估 ---------- */
  var cands = [];
  var PP_VAL = { laser: 92, missile: 80, gatling: 74, shotgun: 68, frag: 62, shield: 74 };

  // 7.1 主攻目标
  var atkE = null, atkS = -1e9;
  for (var i = 0; i < enemies.length; i++) {
    var e = enemies[i];
    var s = 0;
    s += e.hasShield ? 0 : 26;
    s += (e.ammo === 0 ? 12 : 0);
    s += (e.powerup ? 16 : 0);
    s += (e.threatLevel || 0) * 20;
    s += clamp(1 - dist(me.x, me.y, e.x, e.y) / 900, 0, 1) * 30;
    if (mem.roleTarget === e.id) s += 6;
    if (s > atkS) { atkS = s; atkE = e; }
  }

  if (atkE) {
    var dE = dist(me.x, me.y, atkE.x, atkE.y);
    var uAtk = 40 + clamp(1 - dE / 820, 0, 1) * 22 + (atkE.hasShield ? 0 : 12) + (atkE.threatLevel || 0) * 12;
    if (myIn.w > 0.55) uAtk -= 12;
    if (me.ammo === 0) uAtk -= 40;
    if (me.hasShield)  uAtk += 6;
    if (advantage > 0) uAtk += 8; else if (advantage < 0) uAtk -= 7;
    if (allyShieldIncoming) uAtk += 7;
    cands.push({ intent: 'FOCUS_FIRE', u: uAtk, targetId: atkE.id });

    if (!alone) {
      var helper = null, hd = 1e9;
      for (var j = 0; j < allies.length; j++) {
        var a2 = allies[j];
        var ad2 = dist(a2.x, a2.y, atkE.x, atkE.y);
        if (ad2 < 560 && ad2 < hd) { hd = ad2; helper = a2; }
      }
      if (helper) {
        var uP = uAtk + 7 - (dist(me.x, me.y, helper.x, helper.y) > 650 ? 14 : 0);
        cands.push({ intent: 'PINCER_ATTACK', u: uP, targetId: atkE.id, allyId: helper.id });
      }
    }
  }

  // 7.2 驰援队友（严禁见死不救）
  var rescueA = null, rescueU = 0;
  for (var ri = 0; ri < allies.length; ri++) {
    var ra = allies[ri];
    var dgr = allyDanger(ra);
    if (dgr < 26) continue;
    var rdist = dist(me.x, me.y, ra.x, ra.y);
    var uR = dgr * (1.2 - clamp(rdist / 820, 0, 0.5));
    if (me.hasShield) uR += 6;
    if (ra.powerup === 'shield') uR -= 10;      // 他自己有盾就不急
    if (uR > rescueU) { rescueU = uR; rescueA = ra; }
  }
  if (rescueA) {
    cands.push({ intent: 'RESCUE_ALLY', u: rescueU, allyId: rescueA.id, targetId: atkE ? atkE.id : null });
  }

  // 7.3 抢夺道具 / 隔空秒传
  var ppBestIdx = -1, ppBestU = 0;
  for (var pi = 0; pi < powerups.length; pi++) {
    var pu = powerups[pi];
    var base = PP_VAL[pu.type] || 58;
    var dm = dist(me.x, me.y, pu.x, pu.y);
    var nen = nearestEnemy(pu.x, pu.y, 700);
    var den = nen ? dist(nen.x, nen.y, pu.x, pu.y) : 999;
    var contest = den < dm - 40 ? 0.55 : 1;
    var uPk = base * contest - dm * 0.07 + 10;
    if (me.powerup === 'shield' && pu.type === 'shield') uPk -= 26;
    if (me.powerup && pu.type !== 'shield') uPk -= 18;      // 手里已有货
    if (pu.type === 'shield') {
      var needS = false;
      for (var ni = 0; ni < allies.length; ni++) {
        if (!allies[ni].hasShield && (allies[ni].threatLevel || 0) > 0.22) needS = true;
      }
      if (!me.hasShield) uPk += 12;
      if (needS) uPk += 18;
    }
    if (me.ammo === 0 && (pu.type === 'laser' || pu.type === 'gatling' || pu.type === 'shotgun' || pu.type === 'missile')) uPk += 22;
    if (uPk > ppBestU) { ppBestU = uPk; ppBestIdx = pi; }
  }
  if (ppBestIdx >= 0) {
    var ppTargetAlly = null;
    if (powerups[ppBestIdx].type === 'shield') {
      var bestNeed = 0;
      for (var na = 0; na < allies.length; na++) {
        var aa = allies[na];
        if (aa.hasShield) continue;
        var vv2 = (aa.threatLevel || 0) * 100 + allyDanger(aa) - dist(me.x, me.y, aa.x, aa.y) * 0.04;
        if (vv2 > bestNeed) { bestNeed = vv2; ppTargetAlly = aa; }
      }
    }
    cands.push({
      intent: 'PICKUP_PASS', u: clamp(ppBestU, 0, 100),
      ppIdx: ppBestIdx, ppType: powerups[ppBestIdx].type,
      allyId: ppTargetAlly ? ppTargetAlly.id : null
    });
  }

  // 7.4 逆风牵制
  if (advantage < 0 && !alone) {
    var uD = 40 + (-advantage) * 7 + (me.hasShield ? 10 : 0) + (me.powerup ? 6 : 0);
    cands.push({ intent: 'DECOY_HOLD', u: clamp(uD, 0, 92), targetId: atkE ? atkE.id : null });
  }

  // 7.5 独苗残局
  if (alone) {
    var uS = 74 + myThreat * 14 + (me.hasShield ? 4 : 0);
    cands.push({ intent: 'SOLO_ENDGAME', u: clamp(uS, 0, 100), targetId: atkE ? atkE.id : null });
  }

  // 7.6 团队换子：1 换 2（仅在还有队友时允许）
  var sacE = null;
  if (!alone && me.powerup === 'frag' && me.ammo > 0) {
    var nearN = 0, cxs = 0, cys = 0;
    for (var qi = 0; qi < enemies.length; qi++) {
      var qe = enemies[qi];
      if (dist(me.x, me.y, qe.x, qe.y) < 165) { nearN++; cxs += qe.x; cys += qe.y; }
    }
    if (nearN >= 2 && (myThreat > 0.45 || (me.threatLevel || 0) > 0.55)) {
      sacE = { x: cxs / nearN, y: cys / nearN };
      cands.push({ intent: 'SUICIDE_FRAG', u: 88, targetId: atkE ? atkE.id : null, pos: sacE });
    }
  }

  if (!cands.length) cands.push({ intent: 'FOCUS_FIRE', u: 30, targetId: atkE ? atkE.id : null });

  cands.sort(function (x, y) { return y.u - x.u; });
  var bestU = cands[0].u;

  /* ---------- 8. 目标点解算 ---------- */
  function goalFor(c) {
    var t = c.targetId != null ? enemyById(c.targetId) : null;
    switch (c.intent) {
      case 'PICKUP_PASS': {
        var p = powerups[c.ppIdx];
        return (p && p.type === c.ppType) ? { x: p.x, y: p.y } : null;
      }
      case 'RESCUE_ALLY': {
        var a = allyById(c.allyId);
        if (!a) return null;
        var ne = nearestEnemy(a.x, a.y, 720);
        if (!ne) return clampPt({ x: a.x, y: a.y });
        var ux = a.x - ne.x, uy = a.y - ne.y, ul = sqrt(ux * ux + uy * uy) || 1;
        if (me.hasShield && ((a.threatLevel || 0) > 0.3 || !a.hasShield)) {
          // 举盾卡位：挡在队友与威胁之间
          return clampPt({ x: a.x + ux / ul * 66, y: a.y + uy / ul * 66 });
        }
        // 侧翼包抄压迫者
        var bx = -uy, by = ux;
        var side = ((me.x - ne.x) * bx + (me.y - ne.y) * by) >= 0 ? 1 : -1;
        return clampPt({ x: ne.x + bx / ul * 140 * side - ux / ul * 55, y: ne.y + by / ul * 140 * side - uy / ul * 55 });
      }
      case 'PINCER_ATTACK': {
        if (!t) return null;
        var hlp = allyById(c.allyId) || me;
        var vx = t.x - hlp.x, vy = t.y - hlp.y, vl = sqrt(vx * vx + vy * vy) || 1;
        return clampPt({ x: t.x + vx / vl * 150, y: t.y + vy / vl * 150 });
      }
      case 'FOCUS_FIRE': {
        if (!t) return null;
        var tx = me.x - t.x, ty = me.y - t.y, tl = sqrt(tx * tx + ty * ty) || 1;
        var keep = clamp(myRange, 130, 420);
        if (tl > keep + 70) return { x: t.x, y: t.y };
        return clampPt({ x: t.x + tx / tl * keep, y: t.y + ty / tl * keep });
      }
      case 'DECOY_HOLD': {
        var ecx = 0, ecy = 0, en = 0;
        for (var i2 = 0; i2 < enemies.length; i2++) {
          var e2 = enemies[i2];
          if (dist(me.x, me.y, e2.x, e2.y) < 820) { ecx += e2.x; ecy += e2.y; en++; }
        }
        if (!en) return null;
        ecx /= en; ecy /= en;
        var acx = me.x, acy = me.y;
        for (var j2 = 0; j2 < allies.length; j2++) { acx += allies[j2].x; acy += allies[j2].y; }
        acx /= (allies.length + 1); acy /= (allies.length + 1);
        return clampPt({ x: acx + (ecx - acx) * 0.45, y: acy + (ecy - acy) * 0.45 });
      }
      case 'SOLO_ENDGAME': {
        if (!t) return null;
        if (!mem.soloPt || now - mem.soloT > 0.55) {
          mem.soloT = now;
          var ka = atan2(me.y - t.y, me.x - t.x) + 0.55 * sin(now * 1.3);
          mem.soloPt = clampPt({ x: me.x + cos(ka) * 175, y: me.y + sin(ka) * 175 });
        }
        return mem.soloPt;
      }
      case 'SUICIDE_FRAG':
        return c.pos ? clampPt(c.pos) : null;
    }
    return null;
  }

  /* ---------- 9. 电台协商 ---------- */
  var tr = state.teamRadio || {};
  var msgs = tr.messages || [];
  var myId = me.id;
  var radioOut = null;

  function addrToMe(to) {
    if (to === 'all' || to === myId) return true;
    if (Object.prototype.toString.call(to) === '[object Array]') {
      for (var i3 = 0; i3 < to.length; i3++) if (to[i3] === myId) return true;
    }
    return false;
  }

  var propMsg = null, cntMsg = null, accMsg = null;
  for (var mi = msgs.length - 1; mi >= 0; mi--) {
    var m = msgs[mi];
    if (!m || m.fromId === myId) continue;
    if (now - (m.time || 0) > 3.4) continue;
    if (!addrToMe(m.to)) continue;
    if (m.decision === 'ACCEPT') { if (!accMsg) accMsg = m; }
    else if (m.decision === 'COUNTER') { if (!cntMsg) cntMsg = m; }
    else if (!propMsg) propMsg = m;
  }
  var myLast = tr.myLast || null;
  var preGoal = goalFor(cands[0]);

  // 9.1 我的提议被采纳 → 锁死计划更久
  if (accMsg && myLast && accMsg.replyTo === myLast.seq && mem.plan) {
    mem.plan.confirmed = true;
    mem.plan.until = max(mem.plan.until, now + 4.5);
  }

  // 9.2 我的提议被反建议 → 比较收益，服软
  if (cntMsg && myLast && cntMsg.replyTo === myLast.seq && !mem.replied['c' + cntMsg.seq]) {
    mem.replied['c' + cntMsg.seq] = 1;
    var cu = cntMsg.utility || 0;
    if (cu > bestU + 9 && cntMsg.intent) {
      mem.plan = { intent: cntMsg.intent, targetId: cntMsg.targetId, allyId: cntMsg.fromId, utility: cu, until: now + 4.5, confirmed: true };
      radioOut = { to: cntMsg.fromId, intent: cntMsg.intent, decision: 'ACCEPT', replyTo: cntMsg.seq, targetId: cntMsg.targetId || null, utility: Math.round(bestU) };
      mem.radioCd = now + 0.8;
    }
  }

  // 9.3 收到提议 → ACCEPT 或 COUNTER
  if (!radioOut && propMsg && !mem.replied['p' + propMsg.seq]) {
    mem.replied['p' + propMsg.seq] = 1;
    var pu2 = propMsg.utility || 0;
    if (bestU >= pu2 + 10) {
      radioOut = {
        to: propMsg.fromId, intent: cands[0].intent, decision: 'COUNTER', replyTo: propMsg.seq,
        targetId: cands[0].targetId || null,
        pos: preGoal ? { x: Math.round(preGoal.x), y: Math.round(preGoal.y) } : null,
        utility: Math.round(bestU), note: '我这边收益更高'
      };
      mem.radioCd = now + 0.9;
    } else {
      radioOut = {
        to: propMsg.fromId, intent: propMsg.intent, decision: 'ACCEPT', replyTo: propMsg.seq,
        targetId: propMsg.targetId || null, utility: Math.round(bestU)
      };
      mem.plan = { intent: propMsg.intent, targetId: propMsg.targetId, allyId: propMsg.fromId, utility: pu2, until: now + 4.5, confirmed: true };
      mem.radioCd = now + 0.9;
    }
  }

  // 9.4 计划失效清理
  if (mem.plan) {
    if (mem.plan.until <= now) mem.plan = null;
    else if (mem.plan.targetId != null && !enemyById(mem.plan.targetId)) mem.plan = null;
  }

  // 9.5 把计划作为高优候选并入
  if (mem.plan) {
    cands.push({
      intent: mem.plan.intent || 'FOCUS_FIRE',
      u: clamp(mem.plan.utility || 50, 0, 100) + (mem.plan.confirmed ? 10 : 8),
      targetId: mem.plan.targetId != null ? mem.plan.targetId : null,
      allyId: mem.plan.allyId != null ? mem.plan.allyId : null,
      plan: true
    });
    cands.sort(function (x, y) { return y.u - x.u; });
  }

  // 9.6 迟滞：避免每帧抖动换角色
  var best = cands[0];
  if (mem.role) {
    for (var ci = 0; ci < cands.length; ci++) {
      var cc = cands[ci];
      if (cc.intent === mem.role && cc.targetId === mem.roleTarget && cc.u + 10 >= best.u) { best = cc; break; }
    }
  }
  if (best.intent !== mem.role || best.targetId !== mem.roleTarget) mem.roleSince = now;
  mem.role = best.intent; mem.roleTarget = best.targetId; mem.roleU = best.u;

  // 9.7 主动提议（队长低频广播 / 高价值机会抢麦）
  if (!radioOut && mem.radioCd <= now && allies.length > 0 && now - mem.lastPropose > 2.6 && best.u >= 55 && !best.plan) {
    var leadId = myId;
    for (var li = 0; li < allies.length; li++) if (idLess(allies[li].id, leadId)) leadId = allies[li].id;
    var isLead = (leadId === myId);
    if (isLead || best.u >= 82) {
      radioOut = {
        to: 'all', intent: best.intent, decision: 'PROPOSE',
        targetId: best.targetId != null ? best.targetId : null,
        pos: preGoal ? { x: Math.round(preGoal.x), y: Math.round(preGoal.y) } : null,
        utility: Math.round(best.u), note: isLead ? '队形推进' : '我抓住机会了'
      };
      mem.lastPropose = now;
      mem.radioCd = now + 0.9;
    }
  }
  if (mem.replied && Object.keys(mem.replied).length > 32) mem.replied = {};

  /* ---------- 10. 目标与交战判定 ---------- */
  var goal = goalFor(best);
  var tgt = best.targetId != null ? enemyById(best.targetId) : null;
  if (!tgt && best.intent !== 'PICKUP_PASS' && atkE) tgt = atkE;

  var los = false, dT = 9999;
  if (tgt) {
    dT = dist(me.x, me.y, tgt.x, tgt.y);
    los = H.hasLineOfSight ? H.hasLineOfSight(me.x, me.y, tgt.x, tgt.y) : true;
  }

  var wantRange = myRange;
  if (alone) wantRange = max(290, myRange);     // 独苗：拉距，绝不贴身
  if (me.ammo === 0) wantRange = 430;

  var combat = !!(tgt && los && dT < 580 && me.ammo > 0);
  if (alone && tgt && dT < 170) combat = true;  // 独苗被贴脸必须应对

  /* ---------- 11. 机动 ---------- */
  var desired = me.angle, mode = 'nav';

  if (bulletUrgent || (myIn.w > 0.6 && myIn.t < 0.6)) {
    mode = 'evade';
    var ex = myIn.x, ey = myIn.y;
    var el = sqrt(ex * ex + ey * ey);
    if (el > 1e-3) {
      desired = atan2(ey / el, ex / el);
      if (probe(desired, TANK_R + 30) < TANK_R + 14) desired = normAng(desired + PI);
    } else {
      desired = normAng(me.angle + 1.2);
    }
  } else if (combat && tgt) {
    mode = 'combat';
    var spdRef = (me.powerup === 'laser') ? 1e9 : BUL_SPD;
    var tt = dT / spdRef;
    var ipx = tgt.x + (tgt.vx || 0) * tt * 0.9;
    var ipy = tgt.y + (tgt.vy || 0) * tt * 0.9;
    desired = atan2(ipy - me.y, ipx - me.x);
  } else {
    var gx = goal ? goal.x : (tgt ? tgt.x : me.x + cos(me.angle) * 220);
    var gy = goal ? goal.y : (tgt ? tgt.y : me.y + sin(me.angle) * 220);

    // 路径缓存：目标漂移 48px 或超时 1.05s 才重算
    var needPath = !mem.path || !mem.path.length || !mem.pathGoal ||
                   d2(mem.pathGoal.x, mem.pathGoal.y, gx, gy) > 48 * 48 ||
                   (now - mem.pathT) > 1.05;
    if (needPath && now - mem.pathT > 0.16) {
      mem.pathT = now;
      mem.pathGoal = { x: gx, y: gy };
      var pp = H.findPath ? H.findPath(me.x, me.y, gx, gy) : null;
      if (pp && pp.length) { mem.path = pp; mem.pi = 0; }
      else { mem.path = [{ x: gx, y: gy }]; mem.pi = 0; }
    }
    var wpt = null;
    if (mem.path && mem.path.length) {
      var idx = mem.pi || 0;
      while (idx < mem.path.length - 1 && dist(me.x, me.y, mem.path[idx].x, mem.path[idx].y) < 26) idx++;
      mem.pi = idx;
      wpt = mem.path[idx];
      if (idx < mem.path.length - 1 && H.hasLineOfSight && H.hasLineOfSight(me.x, me.y, mem.path[idx + 1].x, mem.path[idx + 1].y)) {
        wpt = mem.path[idx + 1];
      }
    }
    if (wpt) desired = atan2(wpt.y - me.y, wpt.x - me.x);
  }

  // 顺路开火：把枪口微微偏向可见目标（仅小角度，不破坏寻路）
  if (mode === 'nav' && tgt && los) {
    var aimA0 = atan2(tgt.y - me.y, tgt.x - me.x);
    if (abs(normAng(aimA0 - desired)) < 0.5) desired = aimA0;
  }

  var diff = normAng(desired - me.angle);
  var turn = 0, spd = 0;

  if (mode === 'evade') {
    if (abs(diff) > 2.0) { turn = clamp(diff * 2.4, -1, 1); spd = -0.95; }
    else { turn = clamp(diff * 2.2, -1, 1); spd = 1; }
  } else if (mode === 'combat') {
    turn = clamp(diff * 2.2, -1, 1);
    var err = dT - wantRange;
    spd = clamp(err / 110, -0.9, 1);
    if (abs(spd) < 0.32) spd = (sin(now * 2.2) > 0 ? 0.34 : -0.34);  // 绝不停死
    if (abs(diff) > 1.9) spd = -0.85;
    else if (abs(diff) > 1.1) spd = min(spd, 0.45);
  } else {
    turn = clamp(diff * 2.4, -1, 1);
    spd = abs(diff) > 1.9 ? -0.8 : (abs(diff) > 1.05 ? 0.45 : 1);
  }

  // 贴墙保护
  if (spd > 0.15) {
    if (probe(me.angle, TANK_R + 22) < TANK_R + 7) spd = -0.55;
  } else if (spd < -0.15) {
    if (probe(normAng(me.angle + PI), TANK_R + 22) < TANK_R + 7) spd = 0.45;
  }

  // 防卡死 / 防原地打转
  if (now - mem.chk.t >= 0.55) {
    var moved = dist(me.x, me.y, mem.chk.x, mem.chk.y);
    if (moved < 12 && now > mem.stuck.until) {
      mem.stuck.until = now + 0.5;
      mem.stuck.dir = (mem.frame & 1) ? 1 : -1;
      mem.path = null; mem.pathT = -1e9;
      mem.stuckCount = (mem.stuckCount || 0) + 1;
    }
    mem.chk.t = now; mem.chk.x = me.x; mem.chk.y = me.y;
  }
  if (now < mem.stuck.until) { spd = -0.85; turn = mem.stuck.dir; }

  // 死区兜底：任何情况下 move 不为 0
  if (spd >= 0) spd = max(spd, 0.30); else spd = min(spd, -0.30);
  spd = clamp(spd, -1, 1);
  turn = clamp(turn, -1, 1);

  /* ---------- 12. 火控 ---------- */
  var fire = false;
  var ready = (me.cooldown == null || me.cooldown <= 0.05);

  if (me.ammo > 0 && ready) {
    // 12.1 遥控引爆 frag（多敌在爆心，且不误伤队友与自己）
    if (me.powerup === 'frag') {
      for (var fi = 0; fi < bullets.length; fi++) {
        var fb = bullets[fi];
        if (fb.ownerId !== me.id || fb.type !== 'frag') continue;
        if ((fb.age || 0) < 0.3) continue;
        var okDet = false, badDet = false;
        for (var ej = 0; ej < enemies.length; ej++) if (dist(fb.x, fb.y, enemies[ej].x, enemies[ej].y) < 95) okDet = true;
        for (var aj = 0; aj < allies.length; aj++) if (dist(fb.x, fb.y, allies[aj].x, allies[aj].y) < 110) badDet = true;
        if (dist(fb.x, fb.y, me.x, me.y) < 110) badDet = true;
        if (okDet && !badDet) fire = true;
      }
    }

    // 12.2 直射 / 弹墙
    if (!fire) {
      var hit = castHit(me.angle, 3);
      if (hit && hit.kind === 'enemy') {
        if (hit.d < 720 || !hit.obj.hasShield) fire = true;
      } else if (!hit && tgt && !los) {
        if (now - mem.bankT > 0.4) {
          mem.bankT = now;
          mem.bank = findBankAngle(tgt);
        }
        if (mem.bank != null && abs(normAng(mem.bank - me.angle)) < 0.10) {
          var hb = castHit(me.angle, 3);
          if (hb && hb.kind === 'enemy') fire = true;
        }
      }
    }

    // 12.3 独苗铁律：任何可能反弹回自己身上的射击一律放弃（castHit 已过滤 kind==='me'）
    if (alone && fire) {
      var chk = castHit(me.angle, 3);
      if (!chk || chk.kind !== 'enemy') fire = false;
    }
  }

  function findBankAngle(t) {
    var walls = MZ.walls || [];
    var sx = me.x, sy = me.y;
    var dx = t.x - sx, dy = t.y - sy;
    var L2 = dx * dx + dy * dy;
    if (L2 < 400) return null;
    var cand = [];
    for (var i4 = 0; i4 < walls.length; i4++) {
      var w = walls[i4];
      var wx = (w.x1 + w.x2) / 2, wy = (w.y1 + w.y2) / 2;
      var tt2 = ((wx - sx) * dx + (wy - sy) * dy) / L2;
      if (tt2 < 0.05 || tt2 > 0.97) continue;
      var perp = dist(wx, wy, sx + dx * tt2, sy + dy * tt2);
      if (perp > 165) continue;
      cand.push({ w: w, d: perp });
    }
    cand.sort(function (a5, b5) { return a5.d - b5.d; });
    for (var k5 = 0; k5 < cand.length && k5 < 5; k5++) {
      var wl = cand[k5].w;
      var vx2 = wl.x2 - wl.x1, vy2 = wl.y2 - wl.y1;
      var wl2 = vx2 * vx2 + vy2 * vy2;
      if (wl2 < 50) continue;
      var t1 = ((t.x - wl.x1) * vx2 + (t.y - wl.y1) * vy2) / wl2;
      if (t1 < 0.03 || t1 > 0.97) continue;
      var fx = wl.x1 + vx2 * t1, fy = wl.y1 + vy2 * t1;
      var mx = 2 * fx - t.x, my = 2 * fy - t.y;
      var aa2 = atan2(my - me.y, mx - me.x);
      var hh = castHit(aa2, 3);
      if (hh && hh.kind === 'enemy') return aa2;
    }
    return null;
  }

  /* ---------- 13. 道具使用与隔空秒传 ---------- */
  var transferTo = null, useShield = false;
  var xferGap = now - (mem.lastXfer.t || -1e9);

  if (me.powerup === 'shield') {
    var needA = null, needV = -1e9;
    for (var i5 = 0; i5 < allies.length; i5++) {
      var a5 = allies[i5];
      if (a5.hasShield) continue;
      var v5 = (a5.threatLevel || 0) * 100 + allyDanger(a5) - dist(me.x, me.y, a5.x, a5.y) * 0.05;
      if (v5 > needV) { needV = v5; needA = a5; }
    }
    if (needA && needV > 26 && xferGap > 0.9 && mem.lastXfer.id !== needA.id) {
      transferTo = needA.id;
      mem.lastXfer = { id: needA.id, t: now };
    } else if (!me.hasShield && (myThreat > 0.35 || !needA || needV < 18)) {
      useShield = true;
    }
  } else if (me.powerup && me.powerup !== 'shield' && xferGap > 1.4) {
    var myNE = nearestEnemy(me.x, me.y, 1200);
    var myNEd = myNE ? dist(me.x, me.y, myNE.x, myNE.y) : 9999;
    for (var i6 = 0; i6 < allies.length; i6++) {
      var a6 = allies[i6];
      if (a6.powerup || !(a6.ammo > 0)) continue;
      var ane = nearestEnemy(a6.x, a6.y, 1200);
      var aned = ane ? dist(a6.x, a6.y, ane.x, ane.y) : 9999;
      if (aned < myNEd * 0.75 && aned < 380 && (a6.threatLevel || 0) < 0.6 && dist(me.x, me.y, a6.x, a6.y) < 520) {
        transferTo = a6.id;
        mem.lastXfer = { id: a6.id, t: now };
        break;
      }
    }
  }

  /* ---------- 14. 输出 ---------- */
  return {
    move: spd,
    turn: turn,
    fire: !!fire,
    transferTo: transferTo,
    useShield: useShield,
    radio: radioOut
  };
}
