function decide(state) {
  "use strict";
  var out = { move: 0, turn: 0, fire: false };
  if (!state || !state.me) return out;
  var me = state.me;
  if (me.alive === false) return out;

  /* =========================================================
   * 0. 常量与基础工具
   * ========================================================= */
  var PI = Math.PI, TAU = PI * 2;
  var C = state.constants || {};
  var TANK_R = C.tankRadius || 13;
  var BUL_R = C.bulletRadius || 3.5;
  var SPD = C.tankSpeed || 118;
  var RSPD = C.reverseSpeed || 78;
  var TURN = C.turnSpeed || 3.4;
  var BSPD = C.bulletSpeed || 245;
  var WALL_D = TANK_R + 3;            // 坦克中心到墙中心线的最小距离
  var KILL_R = TANK_R + BUL_R - 0.5;  // 子弹致命半径
  var SAFE_R = KILL_R + 6;
  var MUZZLE = 18;                    // 炮管长度
  var HS = 12;                        // 危险轨迹采样点数
  var SDT = 0.07;                     // 采样步长（预判视野 ≈ 0.84s）

  var maze = state.maze || {};
  var walls = maze.walls || [];
  var cols = maze.cols || 10, rows = maze.rows || 5;
  var cs = maze.cellSize || 96, pad = maze.pad || 16;
  var FW = maze.width || cols * cs, FH = maze.height || rows * cs;
  var helpers = state.helpers || {};
  var raycast = typeof helpers.raycast === "function" ? helpers.raycast : null;
  var findPath = typeof helpers.findPath === "function" ? helpers.findPath : null;
  var hasLOS = typeof helpers.hasLineOfSight === "function" ? helpers.hasLineOfSight : null;
  var enemies = state.enemies || [];
  var bullets = state.bullets || [];
  var powerups = state.powerups || [];
  var time = state.time || 0;
  var timeLimit = state.timeLimit || 120;
  var mem = (state.memory && typeof state.memory === "object") ? state.memory : {};
  var frame = (mem.frame || 0) + 1;
  mem.frame = frame;
  var i, k, n, d, e, a, t, u, v, w, x, y;

  function angNorm(v) { while (v > PI) v -= TAU; while (v < -PI) v += TAU; return v; }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
  function ptSeg(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
    var t = l2 > 1e-9 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    var ex = px - (x1 + dx * t), ey = py - (y1 + dy * t);
    return Math.sqrt(ex * ex + ey * ey);
  }
  function safeRay(px, py, ang, bounces, maxD) {
    if (!raycast) return null;
    try { var s = raycast(px, py, ang, bounces, maxD); return (s && s.length) ? s : null; }
    catch (err) { return null; }
  }
  function safeLOS(x1, y1, x2, y2) {
    if (!hasLOS) return true;
    try { return !!hasLOS(x1, y1, x2, y2); } catch (err) { return true; }
  }
  function cellIndex(px, py) {
    var c = clamp(Math.floor((px - pad) / cs), 0, cols - 1);
    var r = clamp(Math.floor((py - pad) / cs), 0, rows - 1);
    return r * cols + c;
  }

  /* =========================================================
   * 1. 迷宫缓存（每局只算一次）：每格开口数，用于识别死胡同
   * ========================================================= */
  var hsh = walls.length * 31 + cols * 7 + rows;
  for (i = 0; i < walls.length; i++) {
    w = walls[i];
    hsh = (hsh * 31 + Math.round(w.x1) + Math.round(w.y1) * 3 + Math.round(w.x2) * 7 + Math.round(w.y2) * 11) % 1000000007;
  }
  var sig = "m" + hsh;
  if (mem.sig !== sig) {
    mem.sig = sig;
    mem.open = [];
    var hasBorder = function (bx1, by1, bx2, by2) {
      for (var q = 0; q < walls.length; q++) {
        var ww = walls[q];
        if (Math.abs(ww.x1 - bx1) < 2 && Math.abs(ww.y1 - by1) < 2 && Math.abs(ww.x2 - bx2) < 2 && Math.abs(ww.y2 - by2) < 2) return true;
        if (Math.abs(ww.x1 - bx2) < 2 && Math.abs(ww.y1 - by2) < 2 && Math.abs(ww.x2 - bx1) < 2 && Math.abs(ww.y2 - by1) < 2) return true;
      }
      return false;
    };
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var x0 = pad + c * cs, y0 = pad + r * cs, x1 = x0 + cs, y1 = y0 + cs, cnt = 0;
        if (r > 0 && !hasBorder(x0, y0, x1, y0)) cnt++;
        if (r < rows - 1 && !hasBorder(x0, y1, x1, y1)) cnt++;
        if (c > 0 && !hasBorder(x0, y0, x0, y1)) cnt++;
        if (c < cols - 1 && !hasBorder(x1, y0, x1, y1)) cnt++;
        mem.open.push(cnt);
      }
    }
    mem.path = null; mem.pathKey = ""; mem.pathFrame = -999;
    mem.bank = null; mem.bankFrame = -999;
    mem.laserAng = null; mem.laserFrame = -999;
    mem.stuckX = me.x; mem.stuckY = me.y; mem.stuckFrame = frame;
    mem.escape = 0; mem.escapeTurn = 1;
    mem.tgtId = null; mem.lastMove = 0; mem.lastTurn = 0;
  }

  /* 附近的墙（候选机动只需要这些） */
  var nearWalls = [];
  for (i = 0; i < walls.length; i++) {
    w = walls[i];
    if (ptSeg(me.x, me.y, w.x1, w.y1, w.x2, w.y2) < 175) nearWalls.push(w);
  }
  function wallClear(px, py) {
    var best = 999;
    for (var q = 0; q < nearWalls.length; q++) {
      w = nearWalls[q];
      d = ptSeg(px, py, w.x1, w.y1, w.x2, w.y2);
      if (d < best) best = d;
    }
    return best;
  }

  /* =========================================================
   * 2. 目标选择（带粘性，避免来回切换）
   * ========================================================= */
  var nEn = enemies.length;
  var tgt = null, tgtScore = 1e9, tgtLOS = false, tgtDist = 0;
  for (i = 0; i < nEn; i++) {
    e = enemies[i];
    d = dist(me.x, me.y, e.x, e.y);
    var l = safeLOS(me.x, me.y, e.x, e.y);
    var s = d;
    if (l) s -= 140;
    if (!e.hasShield) s -= 50;
    if (e.id === mem.tgtId) s -= 60;
    if (s < tgtScore) { tgtScore = s; tgt = e; tgtLOS = l; tgtDist = d; }
  }
  mem.tgtId = tgt ? tgt.id : null;

  /* =========================================================
   * 3. 道具价值评估
   * ========================================================= */
  var PVAL = { shield: 100, laser: 95, missile: 80, gatling: 70, shotgun: 62, frag: 55 };
  var puGoal = null, puBest = 0.2;
  for (i = 0; i < powerups.length; i++) {
    var p = powerups[i];
    if (!p) continue;
    var pv = PVAL[p.type] || 50;
    if (p.type === "shield") { if (me.hasShield) pv *= 0.15; }
    else if (me.powerup) pv *= 0.5;
    var pd = dist(me.x, me.y, p.x, p.y);
    var nearE = 1e9;
    for (k = 0; k < nEn; k++) { d = dist(enemies[k].x, enemies[k].y, p.x, p.y); if (d < nearE) nearE = d; }
    if (nearE < pd * 0.55) pv *= 0.6;
    var psc = pv / (pd + 90);
    if (psc > puBest) { puBest = psc; puGoal = p; }
  }

  /* =========================================================
   * 4. 交战姿态：偏好距离 & 是否主动推进
   * ========================================================= */
  var ammo = me.ammo || 0;
  var pw = me.powerup || null;
  var pc = me.powerupCharges || 0;
  var strong = !!me.hasShield || (!!pw && pc > 0);
  var late = time > timeLimit - 28;      // 残局：必须主动收割，避免超时作废
  var finalCharge = time > timeLimit - 12; // 最后 12 秒：全力冲杀
  var mid = time > timeLimit * 0.5;      // 中期：逐步加压
  var aggro = (nEn <= 2) || late || strong || mid;
  var prefR = aggro ? 150 : 300;
  if (late) prefR = 120;
  if (finalCharge) prefR = 60;            // 宁可冒险也不作废
  if (tgt && tgt.hasShield && !strong) prefR = Math.max(prefR, 330);
  if (ammo <= 0 && !strong) prefR = Math.max(prefR, 380);
  if (nEn === 1 && late) prefR = 100;

  /* =========================================================
   * 5. 瞄准：直射提前量 / 隔墙反弹狙击 / 激光折射角
   * ========================================================= */
  var aimAngle = me.angle;
  var tpx = 0, tpy = 0;
  var tvx = 0, tvy = 0;
  if (tgt) {
    tvx = tgt.vx || 0; tvy = tgt.vy || 0;
    tpx = tgt.x; tpy = tgt.y;
    var tLead = tgtDist / BSPD;
    for (k = 0; k < 3; k++) {
      tpx = clamp(tgt.x + tvx * tLead, pad + 20, pad + FW - 20);
      tpy = clamp(tgt.y + tvy * tLead, pad + 20, pad + FH - 20);
      tLead = dist(me.x, me.y, tpx, tpy) / BSPD;
    }
    aimAngle = Math.atan2(tpy - me.y, tpx - me.x);
  }

  /* 隔墙 Bank Shot：分帧扫描 1~2 次镜面反射角 */
  var bank = null;
  if (tgt && !tgtLOS && ammo >= 2 && raycast && frame - mem.bankFrame >= 6) {
    mem.bankFrame = frame;
    var bestS = 1e9, bestA = null, NA = 44;
    for (i = 0; i < NA; i++) {
      a = -PI + i * TAU / NA;
      var bs = safeRay(me.x, me.y, a, 2, 800);
      if (!bs || bs.length < 2) continue;
      var okB = true, accB = 0;
      for (k = 0; k < bs.length; k++) {
        var g = bs[k];
        var L = dist(g.x1, g.y1, g.x2, g.y2);
        if (k >= 1) {
          if (ptSeg(me.x, me.y, g.x1, g.y1, g.x2, g.y2) < SAFE_R + 8) { okB = false; break; }
          var tArr = accB / BSPD;
          var qx = tgt.x + tvx * tArr, qy = tgt.y + tvy * tArr;
          var dd = ptSeg(qx, qy, g.x1, g.y1, g.x2, g.y2);
          if (dd < 14) { var sc2 = tArr * 0.5 + dd; if (sc2 < bestS) { bestS = sc2; bestA = a; } }
        }
        accB += L;
      }
    }
    mem.bank = bestA;
  }
  if (mem.bank != null && frame - mem.bankFrame <= 24) bank = mem.bank;

  /* 激光：寻找 0~3 次折射的必杀角（且反弹段不伤己） */
  var laserAng = null;
  if (pw === "laser" && pc > 0 && raycast && frame - mem.laserFrame >= 4) {
    mem.laserFrame = frame;
    var bestL = 1e9, LA = 48, foundL = null;
    for (i = 0; i < LA; i++) {
      a = -PI + i * TAU / LA;
      var ls = safeRay(me.x, me.y, a, 3, 950);
      if (!ls) continue;
      var okL = true, hitL = false, cost = 1e9;
      for (k = 0; k < ls.length; k++) {
        var g2 = ls[k];
        if (k >= 1 && ptSeg(me.x, me.y, g2.x1, g2.y1, g2.x2, g2.y2) < TANK_R + 9) { okL = false; break; }
        for (n = 0; n < nEn; n++) {
          e = enemies[n];
          var dl = ptSeg(e.x, e.y, g2.x1, g2.y1, g2.x2, g2.y2);
          if (dl < TANK_R + 3) {
            hitL = true;
            var c2 = k * 3 + dl + Math.abs(angNorm(a - me.angle)) * 20;
            if (c2 < cost) cost = c2;
          }
        }
      }
      if (okL && hitL && cost < bestL) { bestL = cost; foundL = a; }
    }
    mem.laserAng = foundL;
  }
  if (pw === "laser" && pc > 0 && mem.laserAng != null && frame - mem.laserFrame <= 10) laserAng = mem.laserAng;

  if (laserAng != null) aimAngle = laserAng;
  else if (tgt && !tgtLOS && bank != null) aimAngle = bank;

  /* =========================================================
   * 6. 导航点：道具优先，其次与目标保持偏好距离
   * ========================================================= */
  function navPoint(gx, gy) {
    var key = Math.round(gx / 30) + "," + Math.round(gy / 30);
    var pth = null;
    if (mem.path && mem.pathKey === key && frame - mem.pathFrame < 12) pth = mem.path;
    else {
      if (findPath) { try { pth = findPath(me.x, me.y, gx, gy); } catch (err) { pth = null; } }
      mem.path = pth; mem.pathKey = key; mem.pathFrame = frame;
    }
    if (!pth || !pth.length) return { x: gx, y: gy };
    var last = pth.length - 1;
    for (var q = Math.min(last, 3); q >= 0; q--) {       // 取「可直达」的最远航点 → 平滑切弯
      var wpt = pth[q];
      if (!wpt || dist(me.x, me.y, wpt.x, wpt.y) < 28) continue;
      if (safeLOS(me.x, me.y, wpt.x, wpt.y)) return wpt;
    }
    for (var q2 = 0; q2 <= last; q2++) {
      var w2 = pth[q2];
      if (w2 && dist(me.x, me.y, w2.x, w2.y) >= 28) return w2;
    }
    return { x: gx, y: gy };
  }

  var goalX = 0, goalY = 0, haveGoal = false, advance = false;
  if (puGoal) { goalX = puGoal.x; goalY = puGoal.y; haveGoal = true; advance = true; }
  else if (tgt) {
    haveGoal = true;
    if (tgtLOS) { goalX = tgt.x; goalY = tgt.y; advance = tgtDist > prefR + 30; }
    else { var wp = navPoint(tgt.x, tgt.y); goalX = wp.x; goalY = wp.y; advance = true; }
  }
  var navOn = false, navAng = me.angle;
  if (haveGoal && advance) {
    d = dist(me.x, me.y, goalX, goalY);
    if (d > 8) { navOn = true; navAng = Math.atan2(goalY - me.y, goalX - me.x); }
  }

  /* =========================================================
   * 7. 危险轨迹投影：子弹（含弹墙预判）+ 敌人瞄准线
   * ========================================================= */
  var tracks = [];
  function addTrack(bx, by, bvx, bvy, sp, br, life, age, b0, mine, weight, maxB, samples, step, far) {
    var kk, tt, uu, sg, L, idx, s2, sl2;
    var sx = [], sy = [], sr = [], sl = [];
    var DT = step || SDT;
    var NS = samples || (HS + 1);
    var segs = safeRay(bx, by, Math.atan2(bvy, bvx), maxB, Math.min(1200, sp * (NS - 1) * DT + 40));
    if (segs) {
      var cum = [0];
      for (kk = 0; kk < segs.length; kk++) {
        sg = segs[kk];
        cum.push(cum[kk] + dist(sg.x1, sg.y1, sg.x2, sg.y2));
      }
      var total = cum[segs.length];
      for (kk = 0; kk < NS; kk++) {
        tt = kk * DT;
        if (tt > life) break;
        var sd = sp * tt;
        if (sd > total) break;
        idx = 0;
        while (idx < segs.length - 1 && cum[idx + 1] < sd) idx++;
        s2 = segs[idx]; sl2 = cum[idx + 1] - cum[idx];
        uu = sl2 > 1e-6 ? (sd - cum[idx]) / sl2 : 0;
        sx.push(s2.x1 + (s2.x2 - s2.x1) * uu);
        sy.push(s2.y1 + (s2.y2 - s2.y1) * uu);
        var bi = s2.bounceIndex || 0;
        sr.push(KILL_R + (br - BUL_R) + (bi > 0 ? 7 : 3));
        sl.push(mine ? ((b0 + bi >= 1) || (age + tt >= 0.14)) : true);
      }
    } else {
      for (kk = 0; kk < NS; kk++) {
        tt = kk * DT;
        if (tt > life) break;
        sx.push(bx + bvx * tt); sy.push(by + bvy * tt);
        sr.push(KILL_R + (br - BUL_R) + 3);
        sl.push(mine ? ((b0 >= 1) || (age + tt >= 0.14)) : true);
      }
    }
    if (sx.length >= 2) tracks.push({ sx: sx, sy: sy, sr: sr, sl: sl, n: sx.length, w: weight, far: !!far });
  }

  var myFrag = null, myMissiles = [];
  for (i = 0; i < bullets.length; i++) {
    var b = bullets[i];
    if (!b) continue;
    var life = (b.lifeLeft == null) ? 8.5 : b.lifeLeft;
    if (!(life > 0)) continue;
    var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    if (!(sp > 20)) continue;
    var mine = (b.ownerId === me.id);
    if (mine && b.type === "frag") myFrag = b;
    if (mine && b.type === "missile") myMissiles.push(b);
    if (dist(b.x, b.y, me.x, me.y) > 340) continue;
    var br = b.radius || BUL_R;
    if (b.type === "missile") addTrack(b.x, b.y, b.vx, b.vy, sp, br + 4, life, b.age || 0, b.bounces || 0, mine, 1.3, 0);
    else {
      addTrack(b.x, b.y, b.vx, b.vy, sp, br, life, b.age || 0, b.bounces || 0, mine, 1, 2);
      /* 自己的子弹会长时间在场上弹射：再叠一条远期轨迹，防止被回旋弹误伤 */
      if (mine && life > 0.5) addTrack(b.x, b.y, b.vx, b.vy, sp, br, life, b.age || 0, b.bounces || 0, true, 0.4, 3, 24, 0.21, true);
    }
  }
  /* 敌人瞄准线：逼迫自己横向脱离对方枪口 */
  for (i = 0; i < nEn && i < 3; i++) {
    e = enemies[i];
    d = dist(e.x, e.y, me.x, me.y);
    if (d > 480 || d < 1) continue;
    if (!safeLOS(e.x, e.y, me.x, me.y)) continue;
    var ta = Math.atan2(me.y - e.y, me.x - e.x);
    addTrack(e.x, e.y, Math.cos(ta) * BSPD, Math.sin(ta) * BSPD, BSPD, BUL_R, 1.5, 1, 0, false, finalCharge ? 0.08 : 0.22, 1);
  }

  /* =========================================================
   * 8. 候选机动评估（前进/倒车/转向组合的前瞻打分）
   *    mode 0 = 匀速转向；mode 1 = 全速转到瞄准角后停住；mode 2 = 全速转到导航角后停住
   * ========================================================= */
  var AIM_REACH = TURN * HS * SDT;
  var tAimC = clamp(angNorm(aimAngle - me.angle) / AIM_REACH, -1, 1);
  var tNavC = navOn ? clamp(angNorm(navAng - me.angle) / AIM_REACH, -1, 1) : tAimC;
  var CAND = [
    { tn: 0, mv: 1, mode: 0 }, { tn: 0, mv: -1, mode: 0 }, { tn: 0, mv: 0, mode: 0 },
    { tn: 1, mv: 1, mode: 0 }, { tn: 1, mv: -1, mode: 0 }, { tn: 1, mv: 0, mode: 0 },
    { tn: -1, mv: 1, mode: 0 }, { tn: -1, mv: -1, mode: 0 }, { tn: -1, mv: 0, mode: 0 },
    { tn: 0.5, mv: 1, mode: 0 }, { tn: -0.5, mv: 1, mode: 0 },
    { tn: 0.5, mv: -1, mode: 0 }, { tn: -0.5, mv: -1, mode: 0 },
    { tn: tAimC, mv: 1, mode: 0 }, { tn: tAimC, mv: -1, mode: 0 },
    { tn: tNavC, mv: 1, mode: 0 }, { tn: tNavC, mv: -1, mode: 0 },
    { tn: 1, mv: 1, mode: 1 }, { tn: 1, mv: -1, mode: 1 }, { tn: 1, mv: 0, mode: 1 },
    { tn: 1, mv: 1, mode: 2 }, { tn: 1, mv: -1, mode: 2 }, { tn: 1, mv: 0, mode: 2 }
  ];
  var aimW = (tgt && (ammo > 0 || strong)) ? (tgtDist < 130 ? 1.9 : 1.25) : 0.3;
  var fireTol = tgt ? Math.min(0.12, 13 / Math.max(60, tgtDist)) : 0.05;
  var bestScore = -1e18, bestMv = 0, bestTn = 0, bestIdx = -1;
  var px = new Array(HS + 1), py = new Array(HS + 1);
  px[0] = me.x; py[0] = me.y;

  for (var ci = 0; ci < CAND.length; ci++) {
    {
      var tn = CAND[ci].tn, mv = CAND[ci].mv, cmode = CAND[ci].mode;
      var tgtAng = cmode === 1 ? aimAngle : (cmode === 2 ? navAng : 0);
      var sxp = me.x, syp = me.y, sa = me.angle, errSum = 0;
      for (k = 1; k <= HS; k++) {
        if (cmode > 0) {                                    // 全速转到位就停
          var e0 = angNorm(tgtAng - sa), stp = TURN * SDT;
          sa = Math.abs(e0) <= stp ? tgtAng : angNorm(sa + (e0 > 0 ? stp : -stp));
        } else sa = angNorm(sa + tn * TURN * SDT);
        errSum += Math.abs(angNorm(aimAngle - sa));
        var vsp = mv >= 0 ? SPD * mv : RSPD * mv;
        var nx = sxp + Math.cos(sa) * vsp * SDT;
        var ny = syp + Math.sin(sa) * vsp * SDT;
        for (var q = 0; q < nearWalls.length; q++) {       // 贴墙顺滑滑动
          w = nearWalls[q];
          var wdx = w.x2 - w.x1, wdy = w.y2 - w.y1, wl2 = wdx * wdx + wdy * wdy;
          var wt = wl2 > 1e-9 ? ((nx - w.x1) * wdx + (ny - w.y1) * wdy) / wl2 : 0;
          wt = wt < 0 ? 0 : (wt > 1 ? 1 : wt);
          var ex = nx - (w.x1 + wdx * wt), ey = ny - (w.y1 + wdy * wt);
          var d2 = Math.sqrt(ex * ex + ey * ey);
          if (d2 < WALL_D && d2 > 1e-6) { var push = (WALL_D - d2) / d2; nx += ex * push; ny += ey * push; }
        }
        nx = clamp(nx, pad + WALL_D, pad + FW - WALL_D);
        ny = clamp(ny, pad + WALL_D, pad + FH - WALL_D);
        sxp = nx; syp = ny;
        px[k] = sxp; py[k] = syp;
      }

      var score = 0, death = false, danger = 0;
      for (var ti = 0; ti < tracks.length; ti++) {
        var tr = tracks[ti];
        for (k = 0; k + 1 < tr.n; k++) {
          if (!tr.sl[k] && !tr.sl[k + 1]) continue;
          var ka, kb;
          if (tr.far) { ka = HS; kb = HS; }                         // 远期轨迹：按机动终点位置估算
          else { ka = k <= HS ? k : HS; kb = (k + 1) <= HS ? (k + 1) : HS; }
          var rx1 = tr.sx[k] - px[ka], ry1 = tr.sy[k] - py[ka];
          var rx2 = tr.sx[k + 1] - px[kb], ry2 = tr.sy[k + 1] - py[kb];
          var ddx = rx2 - rx1, ddy = ry2 - ry1, l2 = ddx * ddx + ddy * ddy;
          var tt = l2 > 1e-9 ? -(rx1 * ddx + ry1 * ddy) / l2 : 0;
          tt = tt < 0 ? 0 : (tt > 1 ? 1 : tt);
          var mx = rx1 + ddx * tt, my = ry1 + ddy * tt;
          var m = Math.sqrt(mx * mx + my * my);
          var R = tr.sr[k];
          if (m < R) {
            var urg = tr.far ? 0.4 : Math.max(0.25, 1.7 - (k + tt) / HS * 0.9);
            if (m < KILL_R - 1.5) { if (!tr.far && k < HS) death = true; else danger += 2 * urg; }
            danger += (R - m) / R * urg * tr.w;
          }
        }
      }
      if (death) score -= 6000;
      score -= danger * 9;

      if (navOn) {                                          // 向导航点推进
        var adv = (sxp - me.x) * Math.cos(navAng) + (syp - me.y) * Math.sin(navAng);
        score += clamp(adv / 45, -1.4, 1.4) * (finalCharge ? 2.6 : 1.5);
      }
      if (tgt && !puGoal) {                                 // 维持偏好交战距离
        d = dist(sxp, syp, tgt.x, tgt.y);
        score -= Math.abs(d - prefR) / 90 * 0.9;
      }
      var finErr = Math.abs(angNorm(sa - aimAngle));
      score -= (finErr * 0.65 + (errSum / HS) * 0.35) * aimW;   // 炮口对准（终点 + 过程）
      if (tgt && tgtLOS && finErr < fireTol) score += 1.2; // 已经拿到射击窗口
      var wc = wallClear(sxp, syp);                         // 贴墙惩罚
      if (wc < WALL_D + 8) score -= (WALL_D + 8 - wc) / 8 * 0.7;
      var op = mem.open[cellIndex(sxp, syp)];               // 死胡同惩罚
      if (op <= 1) score -= 1.3; else if (op === 2) score -= 0.3;
      for (i = 0; i < nEn; i++) {                           // 别贴脸
        e = enemies[i];
        d = dist(sxp, syp, e.x, e.y);
        if (d < 90) score -= (90 - d) / 25;
      }
      if (myFrag) {                                         // 远离自己的炸弹
        d = dist(sxp, syp, myFrag.x, myFrag.y);
        if (d < 200) score -= (200 - d) / 30;
      }
      for (i = 0; i < myMissiles.length; i++) {             // 别成为自己导弹的最近目标
        var mm = myMissiles[i];
        d = dist(sxp, syp, mm.x, mm.y);
        if (d < 130) score -= (130 - d) / 35;
        var de2 = 1e9;
        for (n = 0; n < nEn; n++) { var dm2 = dist(enemies[n].x, enemies[n].y, mm.x, mm.y); if (dm2 < de2) de2 = dm2; }
        if (d < de2) score -= Math.min(3, (de2 - d) / 40);
      }
      if (mv === 0) score -= 0.25;                          // 站桩是活靶子
      if (mem.escape > 0) {                                 // 脱困模式
        if (mv < 0 && tn * mem.escapeTurn > 0.3) score += 2.5;
      }
      if (ci === mem.lastIdx) score += 0.12;                // 决策迟滞，避免抖动
      if (score > bestScore) { bestScore = score; bestMv = mv; bestTn = tn; bestIdx = ci; }
    }
  }
  /* 把「智能转向」候选换算成本帧实际输出的 turn 值 */
  if (bestIdx >= 0 && CAND[bestIdx].mode > 0) {
    var outAng = CAND[bestIdx].mode === 1 ? aimAngle : navAng;
    bestTn = clamp(angNorm(outAng - me.angle) * 8, -1, 1);
  }
  mem.lastIdx = bestIdx;

  /* =========================================================
   * 9. 开火决策（严格防自杀）
   * ========================================================= */
  function muzzleClear(ang, br) {
    var mx = me.x + Math.cos(ang) * MUZZLE, my = me.y + Math.sin(ang) * MUZZLE;
    var need = 3 + br + 1.5;
    for (var q = 0; q < nearWalls.length; q++) {
      w = nearWalls[q];
      if (ptSeg(mx, my, w.x1, w.y1, w.x2, w.y2) < need) return false;
    }
    return true;
  }
  function fireSafe(ang, br) {
    if (!muzzleClear(ang, br)) return false;               // 炮口不能顶墙
    if (!raycast) return true;
    var s = safeRay(me.x, me.y, ang, 4, 1200);             // 尽量覆盖子弹的大半段寿命
    if (!s) return false;
    if (s[0] && dist(s[0].x1, s[0].y1, s[0].x2, s[0].y2) < MUZZLE + br + 4) return false;
    var acc = 0;
    for (var q = 0; q < s.length; q++) {
      var g = s[q], L = dist(g.x1, g.y1, g.x2, g.y2);
      if (q >= 1) {                                         // 反弹段不得回穿自己
        if (ptSeg(me.x, me.y, g.x1, g.y1, g.x2, g.y2) < SAFE_R + 6) return false;
        var tA = Math.min(acc / BSPD, 0.8);
        var qx = me.x + (me.vx || 0) * tA * 0.5, qy = me.y + (me.vy || 0) * tA * 0.5;
        if (ptSeg(qx, qy, g.x1, g.y1, g.x2, g.y2) < SAFE_R + 2) return false;
      }
      acc += L;
    }
    return true;
  }
  function directVerify(ang) {
    var s = safeRay(me.x, me.y, ang, 0, 720);
    if (!s) return safeLOS(me.x, me.y, tpx, tpy);
    return ptSeg(tpx, tpy, s[0].x1, s[0].y1, s[0].x2, s[0].y2) < 12;
  }
  function bankVerify(ang) {
    var s = safeRay(me.x, me.y, ang, 2, 800);
    if (!s || s.length < 2 || !tgt) return false;
    var acc = 0;
    for (var q = 0; q < s.length; q++) {
      var g = s[q], L = dist(g.x1, g.y1, g.x2, g.y2);
      if (q >= 1) {
        var tA = acc / BSPD;
        var qx = tgt.x + tvx * tA, qy = tgt.y + tvy * tA;
        if (ptSeg(qx, qy, g.x1, g.y1, g.x2, g.y2) < 13) return true;
      }
      acc += L;
    }
    return false;
  }
  function laserSelfSafe(ang) {
    var s = safeRay(me.x, me.y, ang, 3, 950);
    if (!s) return false;
    for (var q = 1; q < s.length; q++) {
      var g = s[q];
      if (ptSeg(me.x, me.y, g.x1, g.y1, g.x2, g.y2) < TANK_R + 9) return false;
    }
    return true;
  }
  function laserHits(ang) {
    var s = safeRay(me.x, me.y, ang, 3, 950);
    if (!s) return false;
    for (var q = 0; q < s.length; q++) {
      var g = s[q];
      for (var m2 = 0; m2 < nEn; m2++) {
        if (ptSeg(enemies[m2].x, enemies[m2].y, g.x1, g.y1, g.x2, g.y2) < TANK_R + 2) return true;
      }
    }
    return false;
  }

  var fire = false;
  var cd = me.cooldown || 0;
  var aimErr = Math.abs(angNorm(me.angle - aimAngle));
  /* 开火可能发生在本帧转向之后，因此「当前角」与「下一帧角」都要校验 */
  var angA = me.angle;
  var angB = angNorm(me.angle + bestTn * TURN / 60);

  /* frag 遥控引爆：离自己够远、离敌人够近 */
  if (nEn > 0 && pw === "frag" && pc <= 0 && myFrag && (myFrag.age || 0) >= 0.3) {
    var dmf = dist(myFrag.x, myFrag.y, me.x, me.y);
    var def = 1e9;
    for (i = 0; i < nEn; i++) { d = dist(myFrag.x, myFrag.y, enemies[i].x, enemies[i].y); if (d < def) def = d; }
    if (dmf > 135 && (def < 120 || myFrag.lifeLeft < 0.4)) fire = true;
  }

  if (nEn > 0 && cd <= 0) {
    if (pw && pc > 0) {
      if (pw === "laser") {
        if (laserAng != null && aimErr < 0.06 &&
            (laserHits(angA) || laserHits(angB)) && laserSelfSafe(angA) && laserSelfSafe(angB)) fire = true;
      } else if (pw === "gatling") {
        if (tgt && tgtLOS && tgtDist < 360 && aimErr < 0.14 &&
            fireSafe(angA, 2.6) && fireSafe(angB, 2.6)) fire = true;
      } else if (pw === "shotgun") {
        if (tgt && tgtLOS && tgtDist < 240 && aimErr < 0.11 &&
            fireSafe(angA, 3.0) && fireSafe(angB, 3.0)) fire = true;
      } else if (pw === "frag") {
        if (tgt && tgtLOS && tgtDist > 80 && tgtDist < 350 && aimErr < 0.09 &&
            fireSafe(angA, 5.2) && fireSafe(angB, 5.2)) fire = true;
      } else if (pw === "missile") {
        if (tgt && tgtDist > 140 && tgtDist < 680 && myMissiles.length === 0 && aimErr < 0.25 &&
            muzzleClear(angA, 4.5) && muzzleClear(angB, 4.5)) fire = true;
      }
    } else if (ammo > 0) {
      var reserve = (ammo <= 1 && nEn >= 3 && !(tgt && tgtLOS && tgtDist < 200));
      if (!reserve) {
        var shotOK = false;
        if (tgt && tgtLOS && tgtDist < 640) {
          var tol = tgtDist < 110 ? 0.2 : fireTol;
          if (aimErr < tol && (directVerify(angA) || directVerify(angB)) &&
              fireSafe(angA, BUL_R) && fireSafe(angB, BUL_R)) shotOK = true;
        }
        if (!shotOK && bank != null && aimErr < 0.03 && (bankVerify(angA) || bankVerify(angB)) &&
            fireSafe(angA, BUL_R) && fireSafe(angB, BUL_R)) shotOK = true;
        if (!shotOK) {                                      // 机会射击：炮口正好指着另一辆可见敌人
          for (i = 0; i < nEn; i++) {
            e = enemies[i];
            if (e === tgt) continue;
            var d2e = dist(me.x, me.y, e.x, e.y);
            if (d2e > 600) continue;
            if (Math.abs(angNorm(me.angle - Math.atan2(e.y - me.y, e.x - me.x))) > Math.min(0.1, 13 / Math.max(60, d2e))) continue;
            if (!safeLOS(me.x, me.y, e.x, e.y)) continue;
            var sv = safeRay(me.x, me.y, me.angle, 0, 720);
            if (!sv || ptSeg(e.x, e.y, sv[0].x1, sv[0].y1, sv[0].x2, sv[0].y2) > 13) continue;
            if (fireSafe(angA, BUL_R) && fireSafe(angB, BUL_R)) { shotOK = true; break; }
          }
        }
        if (shotOK) fire = true;
      }
    }
  }

  /* =========================================================
   * 10. 防卡墙：长时间原地不动 → 触发倒车脱困
   * ========================================================= */
  if (frame - mem.stuckFrame >= 36) {
    var moved = dist(me.x, me.y, mem.stuckX, mem.stuckY);
    if (moved < 9 && (mem.lastMove !== 0 || navOn)) { mem.escape = 40; mem.escapeTurn = -mem.escapeTurn; }
    mem.stuckX = me.x; mem.stuckY = me.y; mem.stuckFrame = frame;
  }
  if (mem.escape > 0) mem.escape--;

  if (!(bestScore > -1e17)) { bestMv = 0; bestTn = 0; }
  if (!isFinite(bestMv)) bestMv = 0;
  if (!isFinite(bestTn)) bestTn = 0;
  mem.lastMove = bestMv; mem.lastTurn = bestTn;

  out.move = clamp(bestMv, -1, 1);
  out.turn = clamp(bestTn, -1, 1);
  out.fire = !!fire;
  return out;
}
