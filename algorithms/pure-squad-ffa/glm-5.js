function decide(state) {
  'use strict';

  /* ============================================================
   *  TANK ARENA —— 5 人混战顶级 AI
   *  架构：墙体几何 → 弹道威胁采样 → 候选动作打分（危险度场）
   *        → 精确解算（直射提前量 / 镜面反弹狙击）
   *        → 武器博弈（激光/导弹/散弹/机枪/碎片遥控）
   *        → 防自杀开火闸门 + 卡墙脱困 + 残局节奏
   * ============================================================ */

  /* ---------------- 0. 守卫 ---------------- */
  if (!state || !state.me) return { move: 0, turn: 0, fire: false };
  const me = state.me;
  if (me.alive === false) return { move: 0, turn: 0, fire: false };
  if (!isFinite(me.x) || !isFinite(me.y)) return { move: 0, turn: 0, fire: false };

  const M = state.memory || (state.memory = {});
  const H = state.helpers || {};
  const frame = (M.f = ((M.f | 0) + 1) >>> 0);

  /* ---------------- 1. 常量 ---------------- */
  const FWD = 118, REV = 78, TURN = 3.4, SAFE = 16;
  const MINX = 32, MAXX = 960, MINY = 32, MAXY = 480;
  const TAU = Math.PI * 2, BSPD = 245;
  const now = (typeof state.time === 'number' && isFinite(state.time)) ? state.time : 0;
  const late = now > 103;

  const enemies = Array.isArray(state.enemies) ? state.enemies : [];
  const bullets = Array.isArray(state.bullets) ? state.bullets : [];
  const pus = Array.isArray(state.powerups) ? state.powerups : [];

  /* ---------------- 2. 数学工具 ---------------- */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function norm(a) { a %= TAU; if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU; return a; }
  function adiff(a, b) { return norm(a - b); }
  function hyp(ax, ay, bx, by) { const dx = bx - ax, dy = by - ay; return Math.sqrt(dx * dx + dy * dy); }
  function segDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 1e-9 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - x1 - dx * t, ey = py - y1 - dy * t;
    return Math.sqrt(ex * ex + ey * ey);
  }

  /* ---------------- 3. 墙体几何（每局缓存） ---------------- */
  function pushWall(list, x1, y1, x2, y2) {
    list.push({
      x1: x1, y1: y1, x2: x2, y2: y2,
      bx0: (x1 < x2 ? x1 : x2) - 52, bx1: (x1 < x2 ? x2 : x1) + 52,
      by0: (y1 < y2 ? y1 : y2) - 52, by1: (y1 < y2 ? y2 : y1) + 52
    });
  }

  function ensureWalls() {
    const src = (state.maze && state.maze.walls) || [];
    const w0 = src.length ? src[0] : null;
    const sig = src.length + '|' + (w0 ? (w0.x1 + ',' + w0.y1 + ',' + w0.x2 + ',' + w0.y2) : '');
    if (M.walls && M.wsig === sig) return M.walls;
    const list = [];
    for (let i = 0; i < src.length; i++) {
      const w = src[i];
      if (!w) continue;
      const a = +w.x1, b = +w.y1, c = +w.x2, d = +w.y2;
      if (!isFinite(a) || !isFinite(b) || !isFinite(c) || !isFinite(d)) continue;
      if (Math.abs(a - c) < 0.01 && Math.abs(b - d) < 0.01) continue;
      pushWall(list, a, b, c, d);
    }
    if (!list.length && state.maze) {
      const cs = state.maze.cellSize || 96, pd = state.maze.pad || 16;
      const hw = state.maze.hWalls, vw = state.maze.vWalls;
      if (hw) for (let r = 0; r < hw.length; r++) for (let c = 0; c < hw[r].length; c++)
        if (hw[r][c]) pushWall(list, pd + c * cs, pd + r * cs, pd + (c + 1) * cs, pd + r * cs);
      if (vw) for (let r = 0; r < vw.length; r++) for (let c = 0; c < vw[r].length; c++)
        if (vw[r][c]) pushWall(list, pd + c * cs, pd + r * cs, pd + c * cs, pd + (r + 1) * cs);
    }
    /* 外围边界（重复加入无害） */
    pushWall(list, 16, 16, 976, 16);
    pushWall(list, 976, 16, 976, 496);
    pushWall(list, 976, 496, 16, 496);
    pushWall(list, 16, 496, 16, 16);
    M.walls = list; M.wsig = sig;
    return list;
  }
  const WALLS = ensureWalls();

  function distToWalls(x, y) {
    let best = 1e9;
    for (let i = 0; i < WALLS.length; i++) {
      const s = WALLS[i];
      if (x < s.bx0 || x > s.bx1 || y < s.by0 || y > s.by1) continue;
      const d = segDist(x, y, s.x1, s.y1, s.x2, s.y2);
      if (d < best) best = d;
    }
    return best;
  }

  const RP = { x: 0, y: 0 };
  function resolvePos(x, y) {
    for (let it = 0; it < 3; it++) {
      let hit = false;
      for (let i = 0; i < WALLS.length; i++) {
        const s = WALLS[i];
        if (x < s.bx0 || x > s.bx1 || y < s.by0 || y > s.by1) continue;
        const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
        const l2 = dx * dx + dy * dy;
        let t = l2 > 1e-9 ? ((x - s.x1) * dx + (y - s.y1) * dy) / l2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = x - s.x1 - dx * t, ey = y - s.y1 - dy * t;
        const d = Math.sqrt(ex * ex + ey * ey);
        if (d < SAFE && d > 1e-6) {
          const k = (SAFE - d) / d;
          x += ex * k; y += ey * k; hit = true;
        }
      }
      if (x < MINX) { x = MINX; hit = true; } else if (x > MAXX) { x = MAXX; hit = true; }
      if (y < MINY) { y = MINY; hit = true; } else if (y > MAXY) { y = MAXY; hit = true; }
      if (!hit) break;
    }
    RP.x = x; RP.y = y;
    return RP;
  }

  function los(x1, y1, x2, y2) {
    if (typeof H.hasLineOfSight === 'function') {
      try { return !!H.hasLineOfSight(x1, y1, x2, y2); } catch (e) { /* 回退 */ }
    }
    for (let i = 0; i < WALLS.length; i++) {
      const s = WALLS[i];
      const d1 = (x2 - x1) * (s.y1 - y1) - (y2 - y1) * (s.x1 - x1);
      const d2 = (x2 - x1) * (s.y2 - y1) - (y2 - y1) * (s.x2 - x1);
      const d3 = (s.x2 - s.x1) * (y1 - s.y1) - (s.y2 - s.y1) * (x1 - s.x1);
      const d4 = (s.x2 - s.x1) * (y2 - s.y1) - (s.y2 - s.y1) * (x2 - s.x1);
      if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return false;
    }
    return true;
  }

  /* ---------------- 4. 弹道采样 ---------------- */
  function samplePath(segs, speed, horizon, dt) {
    const n = Math.ceil(horizon / dt) + 1;
    const pts = new Array(n);
    let acc = 0;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const len = hyp(s.x1, s.y1, s.x2, s.y2);
      if (!(len > 1e-6)) continue;
      const ux = (s.x2 - s.x1) / len, uy = (s.y2 - s.y1) / len;
      const i0 = Math.max(0, Math.ceil(acc / speed / dt));
      const i1 = Math.min(n - 1, Math.floor((acc + len) / speed / dt));
      for (let k = i0; k <= i1; k++) {
        const d = k * dt * speed - acc;
        pts[k] = { x: s.x1 + ux * d, y: s.y1 + uy * d };
      }
      acc += len;
    }
    return pts;
  }

  /* ---------------- 5. 开火安全闸门 ---------------- */
  function muzzleSafe(ang) {
    let segs = null;
    if (typeof H.raycast === 'function') {
      try { segs = H.raycast(me.x, me.y, ang, 2, 220); } catch (e) { segs = null; }
    }
    if (segs && segs.length) {
      const s0 = segs[0];
      const d0 = hyp(s0.x1, s0.y1, s0.x2, s0.y2);
      if (d0 < 50) return false;                       /* 炮口顶墙 / 立刻反弹自杀 */
      for (let i = 1; i < segs.length; i++) {
        if (segDist(me.x, me.y, segs[i].x1, segs[i].y1, segs[i].x2, segs[i].y2) < 28) return false;
      }
      return true;
    }
    /* 回退：沿射线检查墙壁距离 */
    for (let d = 18; d <= 66; d += 6) {
      if (distToWalls(me.x + Math.cos(ang) * d, me.y + Math.sin(ang) * d) < 10) return false;
    }
    return true;
  }

  function laserOk(ang) {
    let segs = null;
    if (typeof H.raycast === 'function') {
      try { segs = H.raycast(me.x, me.y, ang, 3, 950); } catch (e) { segs = null; }
    }
    if (!segs || !segs.length) return false;
    for (let i = 1; i < segs.length; i++) {           /* 第 1~3 段折射会伤己 */
      if (segDist(me.x, me.y, segs[i].x1, segs[i].y1, segs[i].x2, segs[i].y2) < 30) return false;
    }
    for (let j = 0; j < enemies.length; j++) {
      const e = enemies[j];
      if (!e || !isFinite(e.x)) continue;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (segDist(e.x, e.y, s.x1, s.y1, s.x2, s.y2) < 15) return true;
      }
    }
    return false;
  }

  /* ---------------- 6. 镜面反弹狙击扫描（节流） ---------------- */
  function scanBank(tgt) {
    let best = null;
    for (let i = 0; i < WALLS.length; i++) {
      const s = WALLS[i];
      const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
      const L = Math.sqrt(dx * dx + dy * dy);
      if (L < 24) continue;
      const ux = dx / L, uy = dy / L;
      const tp = (tgt.x - s.x1) * ux + (tgt.y - s.y1) * uy;
      if (tp < 8 || tp > L - 8) continue;             /* 反射点必须落在墙段内 */
      const qx = s.x1 + ux * tp, qy = s.y1 + uy * tp;
      const dMe = hyp(me.x, me.y, qx, qy);
      if (dMe < 64 || dMe > 520) continue;
      const dEn = hyp(tgt.x, tgt.y, qx, qy);
      if (dEn < 50 || dEn > 520) continue;
      const nx = -uy, ny = ux;
      const off = (tgt.x - qx) * nx + (tgt.y - qy) * ny;
      if (Math.abs(off) < 1e-6) continue;
      const mx2 = tgt.x - 2 * off * nx, my2 = tgt.y - 2 * off * ny;
      const ang = Math.atan2(my2 - me.y, mx2 - me.x);
      let segs = null;
      if (typeof H.raycast === 'function') {
        try { segs = H.raycast(me.x, me.y, ang, 2, dMe + 150); } catch (e) { segs = null; }
      }
      if (!segs || !segs.length) continue;
      const s0 = segs[0];
      if (hyp(s0.x2, s0.y2, qx, qy) > 24) continue;   /* 反射点校验 */
      if (!los(s0.x2, s0.y2, tgt.x, tgt.y)) continue; /* 反射后必须有视线 */
      if (segs.length > 1 && segDist(me.x, me.y, segs[1].x1, segs[1].y1, segs[1].x2, segs[1].y2) < 30) continue;
      const total = dMe + dEn;
      if (!best || total < best.total) best = { mx: mx2, my: my2, total: total, t: frame };
    }
    return best;
  }

  /* ---------------- 7. 射击解算 ---------------- */
  function computeSolution(tgt) {
    if (!tgt || !isFinite(tgt.x) || !isFinite(tgt.y)) return null;
    let px = tgt.x, py = tgt.y;
    let t = hyp(me.x, me.y, tgt.x, tgt.y) / BSPD;
    for (let i = 0; i < 3; i++) {                     /* 速度提前量迭代 */
      px = tgt.x + (tgt.vx || 0) * t;
      py = tgt.y + (tgt.vy || 0) * t;
      t = hyp(me.x, me.y, px, py) / BSPD;
    }
    px = clamp(px, 40, 936); py = clamp(py, 40, 456);
    const d = hyp(me.x, me.y, px, py);
    if (los(me.x, me.y, px, py)) {
      return { angle: Math.atan2(py - me.y, px - me.x), ok: true, kind: 'direct', dist: d };
    }
    if (frame % 6 === 0 || !M.bank) M.bank = scanBank(tgt);
    if (M.bank && M.bank.t > frame - 45) {
      return { angle: Math.atan2(M.bank.my - me.y, M.bank.mx - me.x), ok: true, kind: 'bank', dist: d };
    }
    return { angle: Math.atan2(py - me.y, px - me.x), ok: false, kind: 'none', dist: d };
  }

  /* ---------------- 8. 目标 / 移动目标 ---------------- */
  function pickTarget() {
    let best = null, bs = -1e18;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e || !isFinite(e.x) || !isFinite(e.y)) continue;
      const d = hyp(me.x, me.y, e.x, e.y);
      let s = -d;
      if (los(me.x, me.y, e.x, e.y)) s += 150;        /* 优先能直接打到的人 */
      if (e.hasShield) s -= 45;
      if (e.powerup === 'laser' || e.powerup === 'missile') s -= 25;
      if (s > bs) { bs = s; best = e; }
    }
    return best;
  }

  function puRank(t) {
    if (t === 'laser') return 5;
    if (t === 'missile') return 4;
    if (t === 'shotgun') return 3;
    if (t === 'gatling') return 2;
    if (t === 'frag') return 1;
    return 0;
  }

  function pickGoal(target) {
    if (!enemies.length) return null;                 /* 残局缓冲期只求生存 */
    let bestPU = null, bestV = -1e18;
    for (let i = 0; i < pus.length; i++) {
      const p = pus[i];
      if (!p || !isFinite(p.x) || !isFinite(p.y)) continue;
      const d = hyp(me.x, me.y, p.x, p.y);
      if (d > 560) continue;
      let base;
      if (p.type === 'shield') base = me.hasShield ? 45 : 215;
      else if (p.type === 'laser') base = 175;
      else if (p.type === 'missile') base = 150;
      else if (p.type === 'shotgun') base = 120;
      else if (p.type === 'gatling') base = 105;
      else if (p.type === 'frag') base = 95;
      else base = 90;
      if (me.powerup && me.powerup !== 'shield' && p.type !== 'shield' && puRank(p.type) <= puRank(me.powerup)) base *= 0.45;
      let v = base - d * 0.42;
      for (let j = 0; j < enemies.length; j++) {      /* 敌人更近则放弃 */
        const e = enemies[j];
        if (e && hyp(e.x, e.y, p.x, p.y) < d * 0.62) { v -= 95; break; }
      }
      if (v > bestV) { bestV = v; bestPU = p; }
    }
    if (bestPU && bestV > 25) return { x: bestPU.x, y: bestPU.y, w: 0.42, kind: 1 };
    if (target) return { x: target.x, y: target.y, w: late ? 0.40 : 0.30, kind: 0 };
    return null;
  }

  function updateNav(goal) {
    if (!goal) { M.path = null; return null; }
    const gx = Math.round(goal.x / 48), gy = Math.round(goal.y / 48);
    if (frame % 10 === 0 || !M.path || M.pgx !== gx || M.pgy !== gy) {
      M.pgx = gx; M.pgy = gy; M.path = null; M.pi = 0;
      if (typeof H.findPath === 'function') {
        try {
          const p = H.findPath(me.x, me.y, goal.x, goal.y);
          if (p && p.length) M.path = p;
        } catch (e) { M.path = null; }
      }
    }
    if (!M.path) return goal;
    let idx = M.pi | 0;
    while (idx < M.path.length - 1 && hyp(me.x, me.y, M.path[idx].x, M.path[idx].y) < 44) idx++;
    M.pi = idx;
    const p = M.path[idx];
    return p ? p : goal;
  }

  /* ============================================================
   *  主流程
   * ============================================================ */
  try {
    /* ---------- 8.1 弹道威胁采样 ---------- */
    const threats = [];
    let nearestBullet = 1e18;
    {
      const cand = [];
      for (let i = 0; i < bullets.length; i++) {
        const b = bullets[i];
        if (!b || !isFinite(b.x) || !isFinite(b.y)) continue;
        /* 自己刚发射、尚未反弹的子弹无害 */
        if (b.ownerId === me.id && (b.age || 0) < 0.14 && (b.bounces || 0) === 0) continue;
        const dx = me.x - b.x, dy = me.y - b.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < nearestBullet) nearestBullet = d;
        const sp = Math.sqrt((b.vx || 0) * (b.vx || 0) + (b.vy || 0) * (b.vy || 0)) || BSPD;
        const dot = ((b.vx || 0) * dx + (b.vy || 0) * dy) / (sp * (d || 1));
        if (d < 300 || (dot > 0.30 && d < 640)) cand.push({ b: b, d: d, sp: sp });
      }
      cand.sort(function (a, b) { return a.d - b.d; });
      const n = Math.min(cand.length, 6);
      for (let i = 0; i < n; i++) {
        const c = cand[i], b = c.b, sp = c.sp;
        const ang = Math.atan2(b.vy || 0, b.vx || 0);
        let pts = null;
        if (typeof H.raycast === 'function') {
          try {
            const segs = H.raycast(b.x, b.y, ang, 3, 340);
            if (segs && segs.length) pts = samplePath(segs, sp, 0.95, 0.05);
          } catch (e) { pts = null; }
        }
        if (!pts) {
          pts = new Array(20);
          for (let k = 0; k < 20; k++) pts[k] = { x: b.x + Math.cos(ang) * sp * k * 0.05, y: b.y + Math.sin(ang) * sp * k * 0.05 };
        }
        threats.push({ pts: pts });
      }
    }

    /* ---------- 8.2 目标与解算 ---------- */
    const target = pickTarget();
    const sol = computeSolution(target);
    const goal = pickGoal(target);
    const wp = updateNav(goal);

    const charges = (me.powerupCharges === undefined || me.powerupCharges === null) ? 1 : me.powerupCharges;
    const hasAmmo = (me.ammo || 0) > 0 || (!!me.powerup && charges > 0);
    const hot = !!(sol && sol.ok && (me.cooldown || 0) <= 0 && hasAmmo && enemies.length);

    let desired, alignW;
    if (hot) { desired = sol.angle; alignW = 26; }
    else if (wp) {
      const dd = hyp(me.x, me.y, wp.x, wp.y);
      desired = dd > 26 ? Math.atan2(wp.y - me.y, wp.x - me.x) : norm(me.angle || 0);
      alignW = late ? 18 : 14;
    } else { desired = norm(me.angle || 0); alignW = 6; }

    /* ---------- 8.3 候选动作评估（危险度场打分） ---------- */
    const DT = 0.07, STEPS = 8, A0 = norm(me.angle || 0);
    const openW = enemies.length ? 0.18 : 0.55;

    function evalAct(mv, tr) {
      let x = me.x, y = me.y, ang = A0;
      let score = 0;
      for (let i = 1; i <= STEPS; i++) {
        ang = norm(ang + tr * TURN * DT);
        const sp = mv >= 0 ? FWD * mv : REV * mv;
        if (sp !== 0) {
          const p = resolvePos(x + Math.cos(ang) * sp * DT, y + Math.sin(ang) * sp * DT);
          x = p.x; y = p.y;
        }
        const t = i * DT;
        const idx = Math.round(t / 0.05);
        /* --- 子弹碰撞危险（越早命中惩罚越重） --- */
        for (let k = 0; k < threats.length; k++) {
          const bp = threats[k].pts[idx];
          if (!bp) continue;
          const dx = bp.x - x, dy = bp.y - y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 2025) {                            /* 45px 影响圈 */
            const d = Math.sqrt(d2);
            const w = (45 - d) / 45;
            score -= w * w * 420 / (t + 0.12);
          }
        }
      }

      /* --- 敌方瞄准线威胁 --- */
      for (let j = 0; j < enemies.length; j++) {
        const e = enemies[j];
        if (!e || !isFinite(e.x)) continue;
        const d = hyp(x, y, e.x, e.y);
        if (d > 340) continue;
        const aim = Math.abs(adiff(Math.atan2(y - e.y, x - e.x), e.angle || 0));
        if (aim < 0.22) {
          const w = 1 - aim / 0.22;
          if (los(e.x, e.y, x, y)) score -= 30 * w * (1 - d / 340);
        }
        if (d < 120) score -= (120 - d) * 0.5;
        if (e.powerup) score -= 8 * (1 - d / 300);
      }

      /* --- 位置场 --- */
      if (goal) score -= hyp(x, y, goal.x, goal.y) * goal.w;
      if (target) {
        const d = hyp(x, y, target.x, target.y);
        if (d < 145) score -= (145 - d) * 1.0;        /* 保持安全接战距离 */
        else if (d > 330) score -= (d - 330) * 0.10;
      }
      score += Math.min(distToWalls(x, y), 80) * openW; /* 偏好开阔地 / 忌死角 */

      /* --- 朝向收益（转向可达模型） --- */
      const e0 = adiff(desired, A0);
      const reach = (tr !== 0 && (e0 > 0 ? 1 : -1) === tr)
        ? Math.max(0, Math.abs(e0) - TURN * DT * STEPS)
        : Math.abs(e0) + (tr !== 0 ? TURN * DT * STEPS : 0);
      score += alignW * (Math.cos(reach) - 1);

      return score;
    }

    let bm = 0, bt = 0, bs = -1e18;
    for (let mi = 0; mi < 3; mi++) {
      for (let ti = 0; ti < 3; ti++) {
        const mv = mi - 1, tr = ti - 1;
        let s = evalAct(mv, tr);
        if (mv === (M.lm | 0) && tr === (M.lt | 0)) s += 4;  /* 动作滞回，抑制抖动 */
        if (s > bs) { bs = s; bm = mv; bt = tr; }
      }
    }

    /* ---------- 8.4 卡墙脱困 ---------- */
    if (frame % 15 === 0) {
      if (!M.hp) M.hp = [];
      M.hp.push(me.x, me.y, now);
      if (M.hp.length > 27) M.hp.splice(0, 3);
    }
    M.mv = (bm !== 0) ? ((M.mv | 0) + 1) : 0;
    let stuck = false;
    if (M.hp && M.hp.length >= 18 && (M.mv | 0) > 22 && nearestBullet > 110) {
      const i0 = M.hp.length - 18;
      const dx = me.x - M.hp[i0], dy = me.y - M.hp[i0 + 1];
      if (dx * dx + dy * dy < 144) stuck = true;
    }
    if (stuck && !(M.esc > 0)) {
      M.esc = 44;
      M.escT = (frame & 1) ? 1 : -1;
    }
    if (M.esc > 0) {
      M.esc--;
      const ph = (44 - M.esc) % 30;
      M.lm = (ph < 14 ? -1 : 1); M.lt = M.escT;
      return { move: M.lm, turn: M.escT, fire: false };
    }

    /* ---------- 8.5 输出平滑转向 ---------- */
    const err = adiff(desired, A0);
    let turnOut;
    if (bt === 0) turnOut = 0;
    else if ((err > 0 ? 1 : -1) === bt) turnOut = clamp(err * 7, -1, 1);
    else turnOut = bt;

    M.lm = bm; M.lt = bt;

    /* ---------- 8.6 开火决策 ---------- */
    let fire = false;
    if (enemies.length) {
      /* frag 遥控引爆 */
      for (let i = 0; i < bullets.length; i++) {
        const b = bullets[i];
        if (!b || b.ownerId !== me.id) continue;
        if (b.type !== 'frag' && b.type !== 'fragBomb') continue;
        if ((b.age || 0) < 0.28) continue;
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (!e) continue;
          const d = hyp(e.x, e.y, b.x, b.y);
          if (d < 120 || (d < 175 && (b.lifeLeft === undefined || b.lifeLeft < 0.09))) {
            if (muzzleSafe(A0)) fire = true;
          }
        }
      }

      if (!fire && (me.cooldown || 0) <= 0) {
        const pu = me.powerup;
        const ch = charges;
        if (pu === 'laser' && ch > 0) {
          fire = laserOk(A0);
        } else if (pu === 'missile' && ch > 0) {
          const e = target;
          fire = !!e && hyp(me.x, me.y, e.x, e.y) > 140 && hyp(me.x, me.y, e.x, e.y) < 640;
        } else if (sol && sol.ok) {
          const aerr = Math.abs(adiff(sol.angle, A0));
          const d = sol.dist;
          if (pu === 'shotgun' && ch > 0) {
            fire = sol.kind === 'direct' && d < 340 && aerr < 0.17 && muzzleSafe(A0);
          } else if (pu === 'gatling' && ch > 0) {
            fire = sol.kind === 'direct' && d < 400 && aerr < 0.22 && muzzleSafe(A0);
          } else if (pu === 'frag' && ch > 0) {
            fire = sol.kind === 'direct' && d > 120 && d < 400 && aerr < 0.15 && muzzleSafe(A0);
          } else if ((me.ammo || 0) > 0) {
            if (sol.kind === 'direct') {
              const tol = clamp(17 / Math.max(70, d), 0.028, 0.13);
              if (aerr <= tol && muzzleSafe(A0)) {
                const reserve = (enemies.length >= 2 && now < 102) ? 1 : 0;
                if (me.ammo > reserve || d <= 165) fire = true;
              }
            } else if (sol.kind === 'bank') {
              fire = aerr < 0.05 && muzzleSafe(A0);
            }
          }
        }
      }
    }

    return { move: bm, turn: turnOut, fire: fire };

  } catch (err) {
    return { move: 0, turn: 0, fire: false };
  }
}
