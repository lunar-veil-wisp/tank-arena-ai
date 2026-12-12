function decide(state) {
  // ================= 基础工具 =================
  const M = state.memory;
  const me = state.me;
  const maze = state.maze;
  const H = state.helpers;
  const C = state.constants || {};
  const PI = Math.PI, TAU = PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
  const norm = a => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };
  const adiff = (a, b) => norm(a - b);
  const ptSeg = (px, py, x1, y1, x2, y2) => {
    const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy;
    let t = L2 > 1e-9 ? ((px - x1) * dx + (py - y1) * dy) / L2 : 0;
    t = clamp(t, 0, 1);
    return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
  };
  const SPD = C.tankSpeed || 118, RSPD = C.reverseSpeed || 78, TSPD = C.turnSpeed || 3.4;
  const BSPD = C.bulletSpeed || 245, TR = C.tankRadius || 13;
  const WALL_SAFE = TR + 3; // 距墙中心线最小安全距离 16

  // ================= 局内初始化（跨局防污染） =================
  if (!M.boot || state.time < (M.lt || 0) - 0.5 || M.mid !== me.id) {
    M.boot = 1; M.mid = me.id; M.frame = 0; M.tracks = []; M.buckets = null;
    M.path = null; M.pathT = -9; M.pathGoal = null; M.wp = 0;
    M.bank = null; M.scanIdx = 0; M.scanList = null; M.scanTid = null;
    M.hist = []; M.stuckT = -9; M.escTurn = 1; M.lastMove = 0; M.lastTurn = 0;
    M.strafe = 1; M.strafeT = 0; M.gatT = -9; M.lt = state.time;
  }
  M.lt = state.time; M.frame++;
  const T = state.time;
  if (!me.alive || !isFinite(me.x + me.y + me.angle)) return { move: 0, turn: 0, fire: false };
  const enemies = state.enemies || [];
  const bullets = state.bullets || [];
  const powerups = state.powerups || [];
  const buffer = enemies.length === 0; // 唯一存活：1.8s 流弹缓冲期
  const aggro = clamp((T - 98) / 18, 0, 1) + (enemies.length === 1 ? 0.25 : 0);
  const wval = { laser: 9, missile: 8, shotgun: 7, gatling: 6, frag: 5, shield: 10 };

  // ================= 墙体空间哈希（每局建一次） =================
  const cell = maze.cellSize || 96, pad = maze.pad || 16;
  const cols = maze.cols || 10, rows = maze.rows || 5;
  if (!M.buckets) {
    let walls = maze.walls;
    if (!walls || !walls.length) {
      walls = [];
      const hw = maze.hWalls || [], vw = maze.vWalls || [];
      for (let r = 0; r <= rows; r++) for (let c = 0; c < cols; c++)
        if (hw[r] && hw[r][c]) walls.push({ x1: pad + c * cell, y1: pad + r * cell, x2: pad + (c + 1) * cell, y2: pad + r * cell });
      for (let r = 0; r < rows; r++) for (let c = 0; c <= cols; c++)
        if (vw[r] && vw[r][c]) walls.push({ x1: pad + c * cell, y1: pad + r * cell, x2: pad + c * cell, y2: pad + (r + 1) * cell });
    }
    const bk = [];
    for (let i = 0; i < cols * rows; i++) bk.push([]);
    for (const seg of walls) {
      const c0 = clamp(Math.floor((Math.min(seg.x1, seg.x2) - 22 - pad) / cell), 0, cols - 1);
      const c1 = clamp(Math.floor((Math.max(seg.x1, seg.x2) + 22 - pad) / cell), 0, cols - 1);
      const r0 = clamp(Math.floor((Math.min(seg.y1, seg.y2) - 22 - pad) / cell), 0, rows - 1);
      const r1 = clamp(Math.floor((Math.max(seg.y1, seg.y2) + 22 - pad) / cell), 0, rows - 1);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) bk[r * cols + c].push(seg);
    }
    M.buckets = bk;
  }
  const wallDist = (x, y) => {
    const c = clamp(Math.floor((x - pad) / cell), 0, cols - 1);
    const r = clamp(Math.floor((y - pad) / cell), 0, rows - 1);
    const list = M.buckets[r * cols + c];
    let m = 1e9;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const d = ptSeg(x, y, s.x1, s.y1, s.x2, s.y2);
      if (d < m) m = d;
    }
    return m;
  };

  // ================= 子弹跟踪 + 弹道 raycast 缓存 =================
  const tracks = M.tracks;
  for (const t of tracks) t.seen = false;
  for (const b of bullets) {
    let best = null, bd = 169;
    for (const t of tracks) {
      if (t.seen || t.owner !== b.ownerId || t.type !== b.type) continue;
      const px = t.x + t.vx / 60, py = t.y + t.vy / 60;
      const d2 = (b.x - px) * (b.x - px) + (b.y - py) * (b.y - py);
      if (d2 < bd && (t.bounces === b.bounces || d2 < 49)) { best = t; bd = d2; }
    }
    if (!best) {
      best = { owner: b.ownerId, type: b.type, ray: null, rayT: -9, rayB: -1, rayA: 0, cum: null, total: 0 };
      tracks.push(best);
    }
    best.seen = true;
    const na = Math.atan2(b.vy, b.vx);
    if (best.ray && (best.rayB !== b.bounces || Math.abs(adiff(na, best.rayA)) > 0.035 || T - best.rayT > 0.4)) best.ray = null;
    best.x = b.x; best.y = b.y; best.vx = b.vx; best.vy = b.vy;
    best.age = b.age; best.life = b.lifeLeft; best.bounces = b.bounces;
    best.r = b.radius || 3.5; best.ang = na; best.spd = Math.hypot(b.vx, b.vy) || BSPD;
  }
  let k2 = 0;
  for (let i = 0; i < tracks.length; i++) if (tracks[i].seen) tracks[k2++] = tracks[i];
  tracks.length = k2;
  if (buffer && tracks.length === 0) return { move: 0, turn: 0, fire: false };

  // 沿缓存折线取子弹 t 时刻位置
  const rayPos = (t, tt) => {
    const L = t.spd * tt;
    if (!t.ray || !t.ray.length || L >= t.total) return null;
    let i = 0;
    while (i < t.ray.length - 1 && t.cum[i + 1] <= L) i++;
    const s = t.ray[i], segL = t.cum[i + 1] - t.cum[i];
    const f = segL > 1e-6 ? (L - t.cum[i]) / segL : 0;
    return { x: s.x1 + (s.x2 - s.x1) * f, y: s.y1 + (s.y2 - s.y1) * f };
  };

  // ================= 威胁列表（含反弹预判 / 导弹 / 炸弹） =================
  const threats = [];
  let rayBudget = buffer ? 6 : 4;
  for (const t of tracks) {
    const mine = t.owner === me.id;
    const homing = t.type === 'missile';
    if (mine && t.bounces === 0 && t.age < 0.14) continue;       // 己方新弹无自伤
    if (mine && homing && t.age < 1.35) continue;                // 己方导弹未回追
    const d = dist(t.x, t.y, me.x, me.y);
    const cos = d > 1 ? ((me.x - t.x) * t.vx + (me.y - t.y) * t.vy) / (d * t.spd) : 1;
    if (mine && t.bounces === 0 && cos < -0.15) continue;        // 己方直射弹正在远离
    if (!homing && d > 470 && cos < 0.25) continue;
    if (homing && d > 560) continue;
    const needRay = d < 360 || cos > 0.35 || buffer || mine;
    if (needRay && !t.ray && rayBudget > 0 && t.life > 0.05) {
      const md = clamp(t.spd * Math.min(t.life, 1.9), 60, 560);
      const segs = H.raycast(t.x, t.y, t.ang, 2, md);
      let cum = [0], tot = 0;
      if (segs) for (const s of segs) { tot += Math.hypot(s.x2 - s.x1, s.y2 - s.y1); cum.push(tot); }
      t.ray = segs || []; t.cum = cum; t.total = tot;
      t.rayT = T; t.rayB = t.bounces; t.rayA = t.ang; rayBudget--;
    }
    const pri = (d < 210 ? 3 : d < 330 ? 1 : 0) + (cos > 0.55 ? 2 : 0) + (mine ? 1 : 0) + (homing ? 2 : 0);
    threats.push({ t, d, cos, pri, homing });
  }
  threats.sort((a, b) => b.pri - a.pri);
  if (threats.length > 10) threats.length = 10;

  // 威胁在 tt 时刻的位置与危险半径
  const threatAt = (th, tt) => {
    const t = th.t;
    if (t.type === 'frag') {
      if (tt > t.life + 0.5) return null;
      const te = Math.min(tt, t.life);
      let ex, ey;
      const rp = t.ray && t.ray.length ? rayPos(t, te) : null;
      if (rp) { ex = rp.x; ey = rp.y; } else { ex = t.x + t.vx * te; ey = t.y + t.vy * te; }
      if (tt < t.life) return { x: ex, y: ey, R: 40, kill: 18 };
      const k = (tt - t.life) / 0.5; // 爆炸破片扩散区
      return { x: ex, y: ey, R: 95 - 55 * k, kill: 62 - 32 * k };
    }
    if (tt > t.life) return null;
    if (th.homing) return { x: t.x + t.vx * tt * 0.85, y: t.y + t.vy * tt * 0.85, R: 52, kill: 26 };
    let x, y;
    const rp = t.ray && t.ray.length ? rayPos(t, tt) : null;
    if (rp) { x = rp.x; y = rp.y; }
    else if (t.ray && t.ray.length) return null;
    else { x = t.x + t.vx * tt; y = t.y + t.vy * tt; }
    const kr = TR + t.r - 0.5;
    return { x, y, R: kr + 24, kill: kr + 2 };
  };

  // 当前即时危险度
  let D0 = 0;
  for (const th of threats) {
    const p = threatAt(th, 0.001);
    if (p) { const d = dist(p.x, p.y, me.x, me.y); if (d < p.R) D0 = Math.max(D0, (p.R - d) / p.R); }
    const p2 = threatAt(th, 0.18);
    if (p2 && dist(p2.x, p2.y, me.x + me.vx * 0.18, me.y + me.vy * 0.18) < p2.kill + 6) D0 = 1;
  }

  // ================= 目标选择与提前量 =================
  let target = null, tScore = -1e9, nearest = null, nd = 1e9;
  for (const e of enemies) {
    const d = dist(me.x, me.y, e.x, e.y);
    if (d < nd) { nd = d; nearest = e; }
    const los = H.hasLineOfSight(me.x, me.y, e.x, e.y);
    const aimAtMe = Math.abs(adiff(e.angle, Math.atan2(me.y - e.y, me.x - e.x))) < 0.25;
    const s = (los ? clamp(1 - d / 480, 0, 1) * 1.3 : 0.12) + (aimAtMe && los ? 0.7 : 0)
      + (d < 170 ? 0.5 : 0) + (wval[e.powerup] || 0) * 0.06 - (e.hasShield ? 0.55 : 0);
    if (s > tScore) { tScore = s; target = e; }
  }
  const weapon = (me.powerup && me.powerupCharges > 0) ? me.powerup : null;
  const ammo = me.ammo | 0;
  const canFire = me.cooldown <= 0;
  const leadPos = (e, spd) => {
    let t = dist(me.x, me.y, e.x, e.y) / spd;
    let px = e.x + e.vx * t, py = e.y + e.vy * t;
    t = dist(me.x, me.y, px, py) / spd;
    px = e.x + e.vx * t; py = e.y + e.vy * t;
    return { x: px, y: py, t };
  };
  let directAim = null, directDist = 0;
  if (target && !buffer) {
    if (weapon === 'laser') {
      const a0 = Math.atan2(target.y - me.y, target.x - me.x);
      const at = Math.abs(adiff(a0, me.angle)) / TSPD; // 激光瞬发：只补转向耗时
      const px = target.x + target.vx * at, py = target.y + target.vy * at;
      if (H.hasLineOfSight(me.x, me.y, px, py)) { directAim = Math.atan2(py - me.y, px - me.x); directDist = dist(me.x, me.y, px, py); }
    } else {
      const lp = leadPos(target, weapon === 'shotgun' ? 275 : weapon === 'gatling' ? 305 : BSPD);
      if (H.hasLineOfSight(me.x, me.y, lp.x, lp.y)) { directAim = Math.atan2(lp.y - me.y, lp.x - me.x); directDist = dist(me.x, me.y, lp.x, lp.y); }
    }
  }

  // ================= 隔墙反弹狙击扫描（分帧节流） =================
  const needBank = target && !directAim && !buffer && (weapon === 'laser' || weapon === 'gatling' || ammo >= 2);
  if (needBank && M.frame % 2 === 0) {
    const maxB = weapon === 'laser' ? 3 : 2;
    const maxD = weapon === 'laser' ? 950 : 580;
    const projSpd = weapon === 'laser' ? 0 : BSPD;
    if (!M.scanList || M.scanTid !== target.id) {
      const base = Math.atan2(target.y - me.y, target.x - me.x);
      const list = [];
      for (let k = 0; k < 26; k++) list.push(norm(base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.105));
      for (let k = 0; k < 12; k++) list.push(-PI + k * TAU / 12);
      M.scanList = list; M.scanIdx = 0; M.scanTid = target.id;
    }
    for (let n = 0; n < 5; n++) {
      const a = M.scanList[M.scanIdx % M.scanList.length]; M.scanIdx++;
      const segs = H.raycast(me.x, me.y, a, maxB, maxD);
      if (!segs) continue;
      let cum = 0, ok = true, hit = false;
      for (const s of segs) {
        const L = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
        if (s.bounceIndex >= 1) {
          const tArr = projSpd > 0 ? (cum + L * 0.5) / projSpd : 0.05;
          const px = target.x + target.vx * tArr, py = target.y + target.vy * tArr;
          if (ptSeg(px, py, s.x1, s.y1, s.x2, s.y2) < 15) hit = true;
          if (ptSeg(me.x, me.y, s.x1, s.y1, s.x2, s.y2) < 19 ||
            ptSeg(me.x + me.vx * 0.35, me.y + me.vy * 0.35, s.x1, s.y1, s.x2, s.y2) < 21) ok = false;
        }
        cum += L;
      }
      if (hit && ok) { M.bank = { a, tid: target.id, t: T }; break; }
    }
  }
  if (M.bank && (T - M.bank.t > 0.7 || !enemies.some(e => e.id === M.bank.tid))) M.bank = null;
  let desiredAim = null, wantShoot = false;
  if (!buffer && target) {
    if (directAim != null) { desiredAim = directAim; wantShoot = true; }
    else if (M.bank) { desiredAim = M.bank.a; wantShoot = true; }
  }

  // ================= 道具博弈 =================
  let puGoal = null, puScore = 2.2;
  const myVal = weapon ? wval[weapon] : 0;
  for (const p of powerups) {
    const v = wval[p.type] || 4;
    if (p.type === 'shield' && me.hasShield) continue;
    if (weapon && p.type !== 'shield' && myVal >= v - 1) continue;
    const d = dist(me.x, me.y, p.x, p.y) * 1.22;
    let ec = 1e9;
    for (const e of enemies) ec = Math.min(ec, dist(e.x, e.y, p.x, p.y));
    if (p.type !== 'shield' && ec < d * 0.7) continue;
    if (p.type === 'shield' && ec < d * 0.45) continue;
    let danger = 0;
    for (const e of enemies) {
      const de = dist(e.x, e.y, p.x, p.y);
      if (de < 190 && H.hasLineOfSight(e.x, e.y, p.x, p.y)) danger += (1 - de / 190) * 3;
    }
    const s = v * 2.1 - d / 80 - danger + (ammo === 0 && !weapon ? 3 : 0);
    if (s > puScore) { puScore = s; puGoal = p; }
  }

  // ================= 战略目标（残局 / 超时进攻 / 环绕拉扯） =================
  const cx = pad + (maze.width || 960) / 2, cy = pad + (maze.height || 480) / 2;
  let goal = null, goalW = 1.0;
  if (buffer) goal = null;
  else if (T > 100 && nearest && !(puGoal && puGoal.type === 'shield' && dist(me.x, me.y, puGoal.x, puGoal.y) < 170)) {
    goal = { x: nearest.x, y: nearest.y }; goalW = 1.5;
  } else if (puGoal) { goal = { x: puGoal.x, y: puGoal.y }; goalW = 1.35; }
  else if (target) {
    const d = dist(me.x, me.y, target.x, target.y);
    const los = H.hasLineOfSight(me.x, me.y, target.x, target.y);
    if (ammo === 0 && !weapon) { goal = { x: (target.x + cx) / 2, y: (target.y + cy) / 2 }; goalW = 0.5; }
    else if (los && d < 145) {
      const a = Math.atan2(me.y - target.y, me.x - target.x);
      goal = { x: me.x + Math.cos(a) * 80, y: me.y + Math.sin(a) * 80 }; goalW = 0.9;
    } else if (los && d < 285) {
      if (T - M.strafeT > 1.5) { M.strafe = -M.strafe; M.strafeT = T; }
      let a = Math.atan2(target.y - me.y, target.x - me.x) + M.strafe * PI / 2;
      let gx = target.x + Math.cos(a) * 95, gy = target.y + Math.sin(a) * 95;
      if (wallDist(gx, gy) < 24) {
        M.strafe = -M.strafe; M.strafeT = T; a -= M.strafe * PI;
        gx = target.x + Math.cos(a) * 95; gy = target.y + Math.sin(a) * 95;
      }
      goal = { x: gx, y: gy }; goalW = 0.85;
    } else { goal = { x: target.x, y: target.y }; goalW = 1.0; }
  } else if (T < 4.2) { goal = { x: cx, y: cy }; goalW = 0.8; }
  if (!goal && !buffer) { goal = { x: cx, y: cy }; goalW = 0.4; }

  // ================= 寻路缓存 + 航点平滑 =================
  let wp = null;
  if (goal) {
    const gMoved = !M.pathGoal || dist(goal.x, goal.y, M.pathGoal.x, M.pathGoal.y) > 46;
    if (!M.path || gMoved || T - M.pathT > 0.3 || M.wp >= M.path.length) {
      if (H.hasLineOfSight(me.x, me.y, goal.x, goal.y)) M.path = [{ x: goal.x, y: goal.y }];
      else {
        const p = H.findPath(me.x, me.y, goal.x, goal.y);
        M.path = (p && p.length) ? p : [{ x: goal.x, y: goal.y }];
      }
      M.pathT = T; M.pathGoal = { x: goal.x, y: goal.y }; M.wp = 0;
    }
    while (M.wp < M.path.length - 1 &&
      (dist(me.x, me.y, M.path[M.wp].x, M.path[M.wp].y) < 24 ||
        H.hasLineOfSight(me.x, me.y, M.path[M.wp + 1].x, M.path[M.wp + 1].y))) M.wp++;
    wp = M.path[M.wp];
  }

  // ================= 候选机动评估（躲避 + 走位 + 瞄准一体） =================
  const steps = buffer ? 12 : 8, dt = 0.075;
  const Wsafe = buffer ? 170 : (D0 > 0.55 ? 120 : 62) * (me.hasShield ? 0.8 : 1);
  const Wgoal = goal ? goalW : 0;
  const Waim = wantShoot ? 2.6 : 0.5;
  const Wlane = (me.hasShield ? 2.6 : 5.5) * (1 - aggro * 0.45);
  const moves = [1, 0, -1], turns = [1, 0.55, 0, -0.55, -1];
  const laneEnemies = enemies.filter(e => dist(me.x, me.y, e.x, e.y) < 460);
  let best = { mv: 0, tn: 0 }, bestScore = -1e18, bestSamples = null;
  for (const mv of moves) for (const tn of turns) {
    let a = me.angle, px = me.x, py = me.y, sc = 0;
    const samples = [];
    const sp = mv >= 0 ? mv * SPD : mv * RSPD;
    for (let i = 1; i <= steps; i++) {
      a = norm(a + tn * TSPD * dt);
      let nx = px + Math.cos(a) * sp * dt, ny = py + Math.sin(a) * sp * dt;
      if (wallDist(nx, ny) < WALL_SAFE - 0.5) { // 沿墙滑动近似
        const dxok = wallDist(nx, py) >= WALL_SAFE - 0.5, dyok = wallDist(px, ny) >= WALL_SAFE - 0.5;
        if (dxok && (!dyok || wallDist(nx, py) >= wallDist(px, ny))) ny = py;
        else if (dyok) nx = px;
        else { nx = px; ny = py; }
      }
      px = nx; py = ny;
      const tt = i * dt;
      samples.push({ x: px, y: py, t: tt, a });
      const wd = wallDist(px, py);
      if (wd < 19) sc -= (19 - wd) * 2.4;
      if (i === steps) sc += Math.min(wd, 44) * 0.14; // 开阔度奖励
    }
    for (const th of threats) {
      for (const s of samples) {
        const p = threatAt(th, s.t);
        if (!p) continue;
        const d = dist(p.x, p.y, s.x, s.y);
        if (d < p.kill) sc -= 420; // 必死硬否决
        else if (d < p.R) sc -= ((p.R - d) / p.R) * Wsafe * (s.t < 0.3 ? 1.45 : 1);
      }
    }
    if (wp && Wgoal > 0) {
      const d0 = dist(me.x, me.y, wp.x, wp.y), d1 = dist(px, py, wp.x, wp.y);
      sc += clamp(d0 - d1, -26, 26) * 0.9 * Wgoal;
      if (d1 < 22) sc += 3 * Wgoal;
      if (mv !== 0) sc -= Math.abs(adiff(a, Math.atan2(wp.y - py, wp.x - px))) * 0.55 * Wgoal;
    }
    if (desiredAim != null) sc -= Math.abs(adiff(a, desiredAim)) * Waim;
    else if (wp && mv !== 0) sc -= Math.abs(adiff(a, Math.atan2(wp.y - me.y, wp.x - me.x))) * 0.35;
    let losCnt = 0;
    for (const e of laneEnemies) {
      const d = dist(e.x, e.y, px, py);
      if (d > 430) continue;
      if (d < 70) sc -= (70 - d) * 0.12;
      if (!H.hasLineOfSight(e.x, e.y, px, py)) continue;
      losCnt++;
      if (Math.abs(adiff(e.angle, Math.atan2(py - e.y, px - e.x))) < 0.24) {
        let lw = (1 - d / 430) * Wlane;
        if (e.powerup === 'laser') lw *= 3;
        else if (e.powerup === 'shotgun' && d < 240) lw *= 1.8;
        else if (e.powerup === 'gatling' && d < 300) lw *= 1.5;
        sc -= lw;
      }
    }
    if (losCnt >= 2) sc -= 6 * (1 - aggro * 0.5); // 避免被夹击
    if (mv === M.lastMove && tn === M.lastTurn) sc += 0.9;
    if (buffer && mv !== 0) sc += 1.2; // 缓冲期保持机动
    if (sc > bestScore) { bestScore = sc; best = { mv, tn }; bestSamples = samples; }
  }

  // ================= 卡墙检测与脱困 =================
  M.hist.push({ x: me.x, y: me.y });
  if (M.hist.length > 42) M.hist.shift();
  if (M.hist.length >= 42 && T > M.stuckT) {
    const h0 = M.hist[0];
    if (dist(me.x, me.y, h0.x, h0.y) < 7 && M.lastMove !== 0) {
      M.stuckT = T + 0.5;
      const a = me.angle + PI / 2;
      M.escTurn = wallDist(me.x + Math.cos(a) * 26, me.y + Math.sin(a) * 26) >=
        wallDist(me.x - Math.cos(a) * 26, me.y - Math.sin(a) * 26) ? 1 : -1;
    }
  }
  let move = best.mv, turn = best.tn;
  const stuck = T < M.stuckT;
  if (stuck) { move = -1; turn = M.escTurn; }

  // ================= 开火防线（防自杀 + 武器博弈） =================
  let fire = false;
  const muz = a => ({ x: me.x + Math.cos(a) * 18, y: me.y + Math.sin(a) * 18 });
  const muzzleSafe = a => {
    const m = muz(a);
    return wallDist(m.x, m.y) >= 7.5 && wallDist(me.x + Math.cos(a) * 10, me.y + Math.sin(a) * 10) >= 6.5;
  };
  const fut = bestSamples ? [bestSamples[Math.min(3, bestSamples.length - 1)], bestSamples[bestSamples.length - 1]] : [];
  // 普通/散弹/机枪：炮口安全 + 前 1~2 次反弹不回穿自己（命中拦截可豁免）
  const shotSafe = (a, spd, hitDist) => {
    if (!muzzleSafe(a)) return false;
    const m = muz(a);
    const segs = H.raycast(m.x, m.y, a, 2, Math.min(560, spd * 1.8));
    if (!segs || !segs.length) return true;
    let cum = 0;
    for (const s of segs) {
      const L = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
      if (s.bounceIndex === 0 && hitDist > 0 && hitDist < cum + L - 6) return true;
      if (s.bounceIndex >= 1) {
        const t0 = cum / spd, t1 = (cum + L) / spd;
        if (t0 < 1.6 && ptSeg(me.x, me.y, s.x1, s.y1, s.x2, s.y2) < 18) return false;
        for (const f of fut)
          if (f.t >= t0 - 0.12 && f.t <= t1 + 0.12 && ptSeg(f.x, f.y, s.x1, s.y1, s.x2, s.y2) < 19) return false;
        if (t1 > 0.2 && ptSeg(me.x + me.vx * Math.min(t0, 0.6), me.y + me.vy * Math.min(t0, 0.6), s.x1, s.y1, s.x2, s.y2) < 17) return false;
      }
      cum += L;
      if (cum / spd > 1.7) break;
    }
    return true;
  };
  // 激光：瞬发穿透，第 1~3 段反弹不得伤己
  const laserPlan = a => {
    const m = muz(a);
    const segs = H.raycast(m.x, m.y, a, 3, 950);
    if (!segs) return null;
    const hitIds = [];
    let selfHit = false;
    for (const s of segs) {
      for (const e of enemies)
        if (hitIds.indexOf(e.id) < 0 && ptSeg(e.x, e.y, s.x1, s.y1, s.x2, s.y2) < 15) hitIds.push(e.id);
      if (s.bounceIndex >= 1 && ptSeg(me.x, me.y, s.x1, s.y1, s.x2, s.y2) < 18) selfHit = true;
    }
    return { hits: hitIds.length, selfHit };
  };
  let myBomb = null, myMissile = false;
  for (const t of tracks) {
    if (t.owner === me.id && t.type === 'frag') myBomb = t;
    if (t.owner === me.id && t.type === 'missile') myMissile = true;
  }
  const normalBlocked = (me.powerup === 'frag' && myBomb) || (me.powerup === 'gatling' && T - M.gatT < 0.65);

  if (!buffer && canFire && !stuck) {
    // frag 遥控引爆：炸弹贴近敌人且远离自己
    if (me.powerup === 'frag' && myBomb && myBomb.age > 0.3) {
      let de = 1e9;
      for (const e of enemies) de = Math.min(de, dist(e.x, e.y, myBomb.x, myBomb.y));
      if (de < 92 && dist(me.x, me.y, myBomb.x, myBomb.y) > 118) fire = true;
    }
    if (!fire && weapon === 'laser') {
      const a = directAim != null ? directAim : (M.bank ? M.bank.a : null);
      if (a != null && Math.abs(adiff(me.angle, a)) < clamp(12 / Math.max(nd, 60), 0.03, 0.09)) {
        const plan = laserPlan(me.angle);
        if (plan && plan.hits > 0 && !plan.selfHit) fire = true;
      }
    }
    if (!fire && weapon === 'missile' && nearest && nd > 150 && nd < 640 && !myMissile) fire = true;
    if (!fire && weapon === 'shotgun' && target && directAim != null && directDist < 265) {
      const tol = clamp(15 / Math.max(directDist, 50), 0.06, 0.2);
      if (Math.abs(adiff(me.angle, directAim)) < tol &&
        (directDist < 130 ? muzzleSafe(me.angle) : shotSafe(me.angle, 275, directDist))) fire = true;
    }
    if (!fire && weapon === 'gatling' && T - M.gatT > 0.75 && target) {
      const a = directAim != null ? directAim : (M.bank ? M.bank.a : null);
      if (a != null && Math.abs(adiff(me.angle, a)) < 0.28 && dist(me.x, me.y, target.x, target.y) < 380 &&
        shotSafe(me.angle, 305, directAim != null ? directDist : 0) &&
        shotSafe(me.angle + 0.12, 305, 0) && shotSafe(me.angle - 0.12, 305, 0)) { fire = true; M.gatT = T; }
    }
    if (!fire && weapon === 'frag' && target && directAim != null) {
      const dd = dist(me.x, me.y, target.x, target.y);
      if (dd > 115 && dd < 370 && Math.abs(adiff(me.angle, directAim)) < 0.1 && muzzleSafe(me.angle)) {
        const lp = leadPos(target, 190);
        if (dist(me.x, me.y, lp.x, lp.y) > 105) fire = true;
      }
    }
    // 普通弹：弹夹节奏 + 精准直射 / 复核反弹狙击 / 近身机会射击
    if (!fire && ammo > 0 && target && !weapon && !normalBlocked) {
      const reserveOk = ammo >= 2 || enemies.length === 1 || aggro > 0.5 || nd < 160;
      const shieldOk = !target.hasShield || ammo >= 3 || nd < 130 || enemies.length === 1;
      if (reserveOk && shieldOk) {
        if (directAim != null) {
          const tol = clamp(13 / Math.max(directDist, 40), 0.035, 0.11) * (1 + aggro * 0.35);
          if (Math.abs(adiff(me.angle, directAim)) < tol && shotSafe(me.angle, BSPD, directDist)) fire = true;
        } else if (M.bank && T - M.bank.t < 0.6 && Math.abs(adiff(me.angle, M.bank.a)) < 0.055) {
          const e2 = enemies.find(e => e.id === M.bank.tid);
          if (e2 && shotSafe(me.angle, BSPD, 0)) {
            const m = muz(me.angle);
            const segs = H.raycast(m.x, m.y, me.angle, 2, 580);
            let cum = 0, ok = false;
            for (const s of segs || []) {
              const L = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
              if (s.bounceIndex >= 1) {
                const ta = (cum + L * 0.5) / BSPD;
                if (ptSeg(e2.x + e2.vx * ta, e2.y + e2.vy * ta, s.x1, s.y1, s.x2, s.y2) < 20) ok = true;
              }
              cum += L;
            }
            if (ok) fire = true;
          }
        }
        if (!fire && nearest && nd < 155 && ammo >= 2) {
          const a = Math.atan2(nearest.y - me.y, nearest.x - me.x);
          if (Math.abs(adiff(me.angle, a)) < 0.13 && H.hasLineOfSight(me.x, me.y, nearest.x, nearest.y) &&
            shotSafe(me.angle, BSPD, nd)) fire = true;
        }
      }
    }
  }

  M.lastMove = move; M.lastTurn = turn;
  if (!isFinite(move)) move = 0;
  if (!isFinite(turn)) turn = 0;
  return { move: clamp(move, -1, 1), turn: clamp(turn, -1, 1), fire: !!fire && !buffer };
}
