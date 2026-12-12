function decide(state) {
  'use strict';

  const perfNow = (typeof performance !== 'undefined' && performance.now)
    ? function () { return performance.now(); }
    : function () { return Date.now(); };
  const T0 = perfNow();
  const out = { move: 1, turn: 0, fire: false, transferTo: null, useShield: false, radio: null };
  const M = (state.memory = state.memory || {});

  try {
    /* ================================================================
     * 0. 环境读取：迷宫尺寸 / 物理参数全部动态读取，绝不写死
     * ================================================================ */
    const C = state.constants || {};
    const maze = state.maze || {};
    const H = state.helpers || {};
    const me = state.me;
    if (!me) return out;

    const ffa = state.mode === 'ffa';
    const allies = ffa ? [] : (state.allies || []);
    const enemies = state.enemies || [];
    const bullets = state.bullets || [];
    const powerups = state.powerups || [];
    const radioIn = state.teamRadio || {};
    const msgs = radioIn.messages || [];

    let now = +state.time || 0;
    const timeLimit = +state.timeLimit || 300;
    if (now > timeLimit * 1.5) now = now / 1000;          // 兼容毫秒制时钟
    const timeLeft = Math.max(0, timeLimit - now);
    const frame = (M.frame = (M.frame || 0) + 1);

    const cellSize = maze.cellSize || 64;
    const pad = maze.pad || 0;
    const cols = maze.cols || 10;
    const rows = maze.rows || 5;
    const W = maze.width || (pad * 2 + cols * cellSize);
    const HH = maze.height || (pad * 2 + rows * cellSize);
    const tankSpeed = C.tankSpeed || 150;
    const bulletSpeed = C.bulletSpeed || 420;
    const tankR = C.tankRadius || 16;
    const bulletR = C.bulletRadius || 4;
    const PI = Math.PI, TAU = PI * 2;
    const walls = maze.walls || [];

    /* ================================================================
     * 1. 数学 / 几何工具
     * ================================================================ */
    const clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
    const d2 = function (ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
    const dist = function (ax, ay, bx, by) { return Math.sqrt(d2(ax, ay, bx, by)); };
    const angTo = function (ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); };
    const angDiff = function (a, b) {
      let d = (a - b) % TAU;
      if (d > PI) d -= TAU; else if (d < -PI) d += TAU;
      return d;
    };
    const norm01 = function (v) { v = +v || 0; return v > 1.0001 ? clamp(v / 100, 0, 1) : clamp(v, 0, 1); };
    const steerTo = function (a) { return clamp(angDiff(a, me.angle) / 0.26, -1, 1); };
    const segDist = function (px, py, x1, y1, x2, y2) {
      const vx = x2 - x1, vy = y2 - y1;
      const l2 = vx * vx + vy * vy;
      let t = l2 > 1e-9 ? ((px - x1) * vx + (py - y1) * vy) / l2 : 0;
      t = t < 0 ? 0 : (t > 1 ? 1 : t);
      const qx = x1 + vx * t, qy = y1 + vy * t;
      return Math.sqrt((px - qx) * (px - qx) + (py - qy) * (py - qy));
    };
    const raySeg = function (px, py, dx, dy, x1, y1, x2, y2) {
      const sx = x2 - x1, sy = y2 - y1;
      const den = dx * sy - dy * sx;
      if (Math.abs(den) < 1e-9) return null;
      const t = ((x1 - px) * sy - (y1 - py) * sx) / den;
      const u = ((x1 - px) * dy - (y1 - py) * dx) / den;
      if (t > 0 && u >= 0 && u <= 1) return t;
      return null;
    };
    const idStr = String(me.id == null ? 'x' : me.id);
    const ph = (idStr.charCodeAt(0) % 13) * 0.077;       // 每车独立的机动相位，避免全队同步抖动

    /* ---- 射线/视线：优先用引擎 helper，缺失或异常时用自研实现兜底 ---- */
    let budget = 12;      // 本帧射线预算
    let losBudget = 14;   // 本帧视线预算
    const los = function (x1, y1, x2, y2) {
      if (losBudget <= 0) return true;
      losBudget--;
      if (H.hasLineOfSight) {
        try { return !!H.hasLineOfSight(x1, y1, x2, y2); } catch (e) { /* 落到自研 */ }
      }
      const dx = x2 - x1, dy = y2 - y1;
      const L = Math.sqrt(dx * dx + dy * dy);
      if (L < 1e-6) return true;
      const ux = dx / L, uy = dy / L;
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        const t = raySeg(x1, y1, ux, uy, w.x1, w.y1, w.x2, w.y2);
        if (t !== null && t > 0.5 && t < L - 0.5) return false;
      }
      return true;
    };
    const ownRaycast = function (x, y, a, maxBounces, maxDist) {
      const segs = [];
      let px = x, py = y, dx = Math.cos(a), dy = Math.sin(a), remain = maxDist;
      for (let n = 0; n <= maxBounces; n++) {
        let bt = remain, hit = null;
        for (let i = 0; i < walls.length; i++) {
          const w = walls[i];
          const t = raySeg(px, py, dx, dy, w.x1, w.y1, w.x2, w.y2);
          if (t !== null && t > 0.5 && t < bt) { bt = t; hit = w; }
        }
        const ex = px + dx * bt, ey = py + dy * bt;
        segs.push({ x1: px, y1: py, x2: ex, y2: ey, bounceIndex: n });
        remain -= bt;
        if (!hit || remain <= 1) break;
        const wx = hit.x2 - hit.x1, wy = hit.y2 - hit.y1;
        const wl = Math.sqrt(wx * wx + wy * wy) || 1;
        let nx = -wy / wl, ny = wx / wl;
        if (dx * nx + dy * ny > 0) { nx = -nx; ny = -ny; }
        const dot = dx * nx + dy * ny;
        dx = dx - 2 * dot * nx; dy = dy - 2 * dot * ny;
        px = ex; py = ey;
      }
      return segs;
    };
    const cast = function (x, y, a, bounces, maxD) {
      if (budget <= 0) return null;
      budget--;
      if (H.raycast) {
        try {
          const r = H.raycast(x, y, a, bounces, maxD);
          if (r && r.length) return r;
        } catch (e) { /* 落到自研 */ }
      }
      return ownRaycast(x, y, a, bounces, maxD);
    };

    /* ================================================================
     * 2. 迷宫图（缓存）：用于通道分析、两路包抄、路径兜底
     * ================================================================ */
    let G = M.grid;
    if (!G || G.cols !== cols || G.rows !== rows || G.cs !== cellSize || G.pad !== pad || G.nw !== walls.length) {
      const hE = new Uint8Array((rows + 1) * cols);
      const vE = new Uint8Array(rows * (cols + 1));
      for (let c = 0; c < cols; c++) { hE[c] = 1; hE[rows * cols + c] = 1; }
      for (let r = 0; r < rows; r++) { vE[r * (cols + 1)] = 1; vE[r * (cols + 1) + cols] = 1; }
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        if (Math.abs(w.y1 - w.y2) <= Math.abs(w.x1 - w.x2)) {
          const r = Math.round((w.y1 - pad) / cellSize);
          const c0 = Math.round((Math.min(w.x1, w.x2) - pad) / cellSize);
          const c1 = Math.round((Math.max(w.x1, w.x2) - pad) / cellSize) - 1;
          if (r >= 0 && r <= rows) for (let c = c0; c <= c1; c++) if (c >= 0 && c < cols) hE[r * cols + c] = 1;
        } else {
          const c = Math.round((w.x1 - pad) / cellSize);
          const r0 = Math.round((Math.min(w.y1, w.y2) - pad) / cellSize);
          const r1 = Math.round((Math.max(w.y1, w.y2) - pad) / cellSize) - 1;
          if (c >= 0 && c <= cols) for (let r = r0; r <= r1; r++) if (r >= 0 && r < rows) vE[r * (cols + 1) + c] = 1;
        }
      }
      const n = cols * rows;
      const mk = function () { return { d: new Int16Array(n), p: new Int16Array(n), q: new Int16Array(n) }; };
      G = M.grid = {
        cols: cols, rows: rows, cs: cellSize, pad: pad, nw: walls.length, hE: hE, vE: vE,
        sMe: mk(), sA: mk(), sB: mk(), sC: mk()
      };
    }
    const cellOf = function (x, y) {
      const c = clamp(Math.floor((x - pad) / cellSize), 0, cols - 1);
      const r = clamp(Math.floor((y - pad) / cellSize), 0, rows - 1);
      return r * cols + c;
    };
    const cxOf = function (ci) { return pad + ((ci % cols) + 0.5) * cellSize; };
    const cyOf = function (ci) { return pad + (Math.floor(ci / cols) + 0.5) * cellSize; };
    const fieldFrom = function (start, avoid, slot) {
      const D = slot.d, P = slot.p, Q = slot.q;
      D.fill(-1);
      let head = 0, tail = 0;
      D[start] = 0; P[start] = -1; Q[tail++] = start;
      const hE = G.hE, vE = G.vE;
      while (head < tail) {
        const cur = Q[head++];
        const c = cur % cols, r = (cur - c) / cols;
        const dc = D[cur];
        if (c > 0) { const n = cur - 1; if (D[n] < 0 && !vE[r * (cols + 1) + c]) { D[n] = dc + 1 + (avoid ? avoid[n] : 0); P[n] = cur; Q[tail++] = n; } }
        if (c < cols - 1) { const n = cur + 1; if (D[n] < 0 && !vE[r * (cols + 1) + c + 1]) { D[n] = dc + 1 + (avoid ? avoid[n] : 0); P[n] = cur; Q[tail++] = n; } }
        if (r > 0) { const n = cur - cols; if (D[n] < 0 && !hE[r * cols + c]) { D[n] = dc + 1 + (avoid ? avoid[n] : 0); P[n] = cur; Q[tail++] = n; } }
        if (r < rows - 1) { const n = cur + cols; if (D[n] < 0 && !hE[(r + 1) * cols + c]) { D[n] = dc + 1 + (avoid ? avoid[n] : 0); P[n] = cur; Q[tail++] = n; } }
      }
      return slot;
    };
    const gridPath = function (gx, gy, avoid) {
      const slot = fieldFrom(cellOf(gx, gy), avoid, G.sA);
      const my = cellOf(me.x, me.y);
      if (slot.d[my] < 0) return null;
      const pts = [];
      let cur = my, guard = 0;
      while (cur >= 0 && guard++ <= cols * rows) { pts.push({ x: cxOf(cur), y: cyOf(cur) }); cur = slot.p[cur]; }
      if (pts.length > 1) pts.shift();
      pts.push({ x: gx, y: gy });
      return pts;
    };
    const clearOfWalls = function (x, y, r) {
      if (x < pad + r || y < pad + r || x > W - pad - r || y > HH - pad - r) return false;
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        const minx = (w.x1 < w.x2 ? w.x1 : w.x2) - r, maxx = (w.x1 > w.x2 ? w.x1 : w.x2) + r;
        if (x < minx || x > maxx) continue;
        const miny = (w.y1 < w.y2 ? w.y1 : w.y2) - r, maxy = (w.y1 > w.y2 ? w.y1 : w.y2) + r;
        if (y < miny || y > maxy) continue;
        if (segDist(x, y, w.x1, w.y1, w.x2, w.y2) < r) return false;
      }
      return true;
    };

    /* ================================================================
     * 3. 导航：跨格必须走 findPath；带缓存、防抖、通道避让
     * ================================================================ */
    const navTo = function (gx, gy, avoid, sig) {
      let P = M.path;
      const far = P && P.goal ? d2(P.goal.x, P.goal.y, gx, gy) : 1e9;
      if (!P || far > cellSize * cellSize * 0.5 || now - P.t > 1.4 || P.sig !== sig) {
        let pts = null;
        if (H.findPath) { try { pts = H.findPath(me.x, me.y, gx, gy); } catch (e) { pts = null; } }
        if (!pts || pts.length < 1) {
          pts = gridPath(gx, gy, avoid);
        } else if (avoid) {
          let shared = 0;
          for (let i = 0; i < pts.length; i++) if (avoid[cellOf(pts[i].x, pts[i].y)]) shared++;
          if (pts.length > 1 && shared / pts.length > 0.45) {
            const alt = gridPath(gx, gy, avoid);   // 与队友路线重叠过多 → 换通道，真正两路包抄
            if (alt) pts = alt;
          }
        }
        P = M.path = { pts: pts || [], i: 0, goal: { x: gx, y: gy }, t: now, sig: sig };
      }
      const pts = P.pts;
      const reach = Math.max(tankR * 1.15, cellSize * 0.3);
      const r2 = reach * reach;
      while (P.i < pts.length - 1 && d2(me.x, me.y, pts[P.i].x, pts[P.i].y) < r2) P.i++;
      if (!pts.length) return { x: gx, y: gy, done: d2(me.x, me.y, gx, gy) < r2, nopath: true };
      const last = pts.length - 1;
      if (P.i >= last) {
        const wp = pts[last];
        if (d2(wp.x, wp.y, gx, gy) > r2 && los(me.x, me.y, gx, gy)) return { x: gx, y: gy, done: false };
        return { x: wp.x, y: wp.y, done: d2(me.x, me.y, wp.x, wp.y) < r2 };
      }
      return { x: pts[P.i].x, y: pts[P.i].y, done: false };
    };

    /* ================================================================
     * 4. 态势：兵力 / 护盾 / 道具 / 威胁
     * ================================================================ */
    const val = function (t) {
      return 100 * (1 + (t.hasShield ? 0.4 : 0) + (t.powerup ? 0.5 + 0.15 * Math.min(3, t.powerupCharges || 1) : 0));
    };
    let myPower = val(me), enPower = 0;
    for (let i = 0; i < allies.length; i++) myPower += val(allies[i]);
    for (let i = 0; i < enemies.length; i++) enPower += val(enemies[i]);
    const myCount = 1 + allies.length, enCount = enemies.length;
    const solo = allies.length === 0;                     // 全队最后一辆独苗
    const adv = (myPower - enPower) / Math.max(1, myPower + enPower);
    // 死亡代价：独苗时一换一只拿 0 分平局 → 代价极高；人数占优/劣势时鼓励换子
    const deathCost = solo ? 4.0 : (adv > 0.1 ? 0.85 : (adv < -0.1 ? 0.72 : 1.0));
    const nearE = function (x, y, r) {
      let n = 0; const rr = r * r;
      for (let i = 0; i < enemies.length; i++) if (d2(x, y, enemies[i].x, enemies[i].y) < rr) n++;
      return n;
    };
    const presserOf = function (a) {
      let best = null, bd = 330;
      for (let i = 0; i < enemies.length; i++) {
        const d = dist(a.x, a.y, enemies[i].x, enemies[i].y);
        if (d < bd) { bd = d; best = enemies[i]; }
      }
      return best;
    };
    const findById = function (id) {
      for (let i = 0; i < enemies.length; i++) if (enemies[i].id === id) return enemies[i];
      for (let i = 0; i < allies.length; i++) if (allies[i].id === id) return allies[i];
      return null;
    };
    // 某坦克在 0.9s 内是否会被弹道命中（onlyEnemy=true 时只看敌方子弹）
    const threatAt = function (tx, ty, onlyEnemy) {
      let best = null;
      for (let i = 0; i < bullets.length; i++) {
        const b = bullets[i];
        if (onlyEnemy && b.ownerTeamId === me.teamId) continue;
        const vx = b.vx || 0, vy = b.vy || 0;
        const vv = vx * vx + vy * vy;
        if (vv < 9) continue;
        const t = ((tx - b.x) * vx + (ty - b.y) * vy) / vv;
        if (t < -0.02 || t > 0.9) continue;
        const px = b.x + vx * t, py = b.y + vy * t;
        const rad = (b.radius || bulletR) + tankR + 6;
        if (d2(tx, ty, px, py) > rad * rad) continue;
        if (!best || t < best.t) best = { b: b, t: t, rad: rad, px: px, py: py };
      }
      return best;
    };

    /* ================================================================
     * 5. 队内加密电台：接收 / 协商 / 承诺
     * ================================================================ */
    const R = (M.radio = M.radio || {
      seen: {}, lastSend: -99, key: '', keyT: -99, seq: 0,
      agree: {}, cover: null, commit: null, decoy: null, incoming: null
    });
    const inbox = [];
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (!m || m.fromId === me.id) continue;
      const k = (m.seq != null ? m.seq : (m.fromId + '|' + m.time + '|' + m.intent + '|' + m.decision));
      if (R.seen[k]) continue;
      R.seen[k] = 1;
      const to = m.to;
      const mine = (to === 'all' || to === me.id || (Array.isArray(to) && to.indexOf(me.id) >= 0));
      if (!mine) continue;
      inbox.push(m);
    }
    if (frame % 240 === 0) {
      const ks = Object.keys(R.seen);
      for (let i = 0; i < ks.length - 40; i++) delete R.seen[ks[i]];
    }
    // 队友最新表态（用于协同加成）
    const said = {};
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (m && m.fromId !== me.id) said[m.fromId] = m;
    }
    const mk = function (to, intent, decision, extra) {
      const m = {
        to: to, intent: intent, decision: decision, replyTo: null, targetId: null,
        itemType: null, pos: null, utility: 0, eta: 0, note: ''
      };
      if (extra) for (const k in extra) m[k] = extra[k];
      return m;
    };

    /* ================================================================
     * 6. 战略层：联盟期望收益最大化（每 3 帧刷新一次，有新电报立即刷新）
     * ================================================================ */
    const fieldMe = fieldFrom(cellOf(me.x, me.y), null, G.sMe);
    const plan0 = M.plan;
    const needPlan = (frame % 3 === 0) || inbox.length > 0 || !plan0 || (now - plan0.t > 0.5);

    const pincerWith = function (e) {
      const mine = angTo(me.x, me.y, e.x, e.y);
      for (let i = 0; i < allies.length; i++) {
        const a = allies[i];
        if (d2(a.x, a.y, e.x, e.y) > 640 * 640) continue;
        if (Math.abs(angDiff(angTo(a.x, a.y, e.x, e.y), mine)) > 1.45) return a;
      }
      return null;
    };
    // 可邀请的包抄队友：目标附近、且尚未与我集火同一目标
    const pincerMate = function (e) {
      const mine = angTo(me.x, me.y, e.x, e.y);
      let best = null, bs = -1e9;
      for (let i = 0; i < allies.length; i++) {
        const a = allies[i];
        const d = dist(a.x, a.y, e.x, e.y);
        if (d > 720) continue;
        const sm = said[a.id];
        if (sm && sm.targetId === e.id && (sm.intent === 'FOCUS_FIRE' || sm.intent === 'PINCER_ATTACK')) continue;
        const s = Math.min(Math.abs(angDiff(angTo(a.x, a.y, e.x, e.y), mine)), PI) * 10 - d * 0.03;
        if (s > bs) { bs = s; best = a; }
      }
      return best;
    };
    const saidFocus = function (e) {
      for (const id in said) {
        const m = said[id];
        if (!m || m.targetId !== e.id) continue;
        if (m.intent === 'FOCUS_FIRE' || m.intent === 'PINCER_ATTACK') return true;
      }
      return false;
    };
    const killChance = function (e, d, withLos) {
      let p = 0.16;
      if (withLos) p += 0.14;
      p += e.hasShield ? -0.06 : 0.14;
      if ((me.ammo || 0) >= 3) p += 0.10; else if ((me.ammo || 0) === 2) p += 0.05; else if ((me.ammo || 0) <= 0) p -= 0.4;
      if (d < 190) p += 0.16; else if (d < 330) p += 0.07; else if (d > 620) p -= 0.12;
      if (me.powerup && me.powerup !== 'shield') p += 0.14;
      if (e.powerup && e.powerup !== 'shield') p -= 0.05;
      let sup = 0;
      for (let i = 0; i < allies.length; i++) {
        const a = allies[i];
        const da = dist(a.x, a.y, e.x, e.y);
        if (da < 520 && (a.ammo || 0) > 0) sup += los(a.x, a.y, e.x, e.y) ? 0.13 : 0.05;
      }
      p += Math.min(0.32, sup);
      if (pincerWith(e)) p += 0.12;
      return clamp(p, 0.02, 0.9);
    };
    const deathRisk = function (x, y, aggressive) {
      let r = 0.05;
      r += 0.09 * nearE(x, y, 300) + 0.08 * nearE(x, y, 170);
      if (me.hasShield) r -= 0.14;
      if ((me.ammo || 0) <= 0) r += 0.10;
      if (R.cover && now < R.cover.until) r -= 0.08;     // 预判队友会传盾 → 敢于冒险
      if (aggressive) r += 0.08;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.powerup && e.powerup !== 'shield' && d2(e.x, e.y, x, y) < 420 * 420) r += 0.06;
      }
      return clamp(r, 0.02, 0.85);
    };
    const attackUtility = function (e, pos) {
      const d = dist(pos.x, pos.y, e.x, e.y);
      const withLos = d2(pos.x, pos.y, e.x, e.y) < 460 * 460 ? los(pos.x, pos.y, e.x, e.y) : false;
      const pK = killChance(e, d, withLos);
      const gain = pK * val(e);
      const loss = deathRisk(pos.x, pos.y, false) * val(me) * deathCost;
      let u = 52 + (gain - loss) * 0.26;
      if (e.powerup && e.powerup !== 'shield') u += 6;
      if (saidFocus(e)) u += 8;
      const ag = R.agree['FOCUS_FIRE|' + e.id] || R.agree['PINCER_ATTACK|' + e.id];
      if (ag && now - ag < 2.5) u += 5;                    // 队友已回电同意集火/夹击 → 共识加成
      if (R.decoy && now < R.decoy.until && d2(R.decoy.x, R.decoy.y, e.x, e.y) < 400 * 400) u += 6;
      if (timeLeft < 50) u += adv > 0 ? -14 : 8;
      if (solo && (e.hasShield || nearE(e.x, e.y, 260) >= 2)) u -= 8;   // 残局先挑软柿子
      return clamp(u, 0, 100);
    };
    const rescueUtility = function (a, pr) {
      let urg = 0;
      if (!a.hasShield) urg += 24;
      urg += norm01(a.threatLevel) * 26;
      if ((a.ammo || 0) === 0) urg += 16;
      const press = nearE(a.x, a.y, 260);
      urg += Math.min(3, press) * 12;
      if (a.powerup) urg += 6;
      if (allies.length === 1) urg += 8;
      urg = clamp(urg, 0, 100);
      const d = dist(me.x, me.y, a.x, a.y);
      let u = 30 + urg * 0.62 - d * 0.035;
      if ((me.ammo || 0) <= 0) u -= 18;
      if (me.hasShield) u += 6;
      if (!pr) u -= 22;
      if (R.decoy && R.decoy.id === a.id && now < R.decoy.until && a.hasShield) u -= 12; // 队友主动诱敌，不必救
      if (timeLeft < 50 && adv > 0) u -= 8;
      return clamp(u, 0, 100);
    };
    const itemVal = { shield: 36, laser: 40, gatling: 30, missile: 34, shotgun: 28, frag: 26 };
    const pickupUtility = function (p) {
      const dm = dist(me.x, me.y, p.x, p.y);
      let nearEnemy = 1e9, nearAlly = 1e9;
      for (let i = 0; i < enemies.length; i++) { const d = dist(enemies[i].x, enemies[i].y, p.x, p.y); if (d < nearEnemy) nearEnemy = d; }
      for (let i = 0; i < allies.length; i++) { const d = dist(allies[i].x, allies[i].y, p.x, p.y); if (d < nearAlly) nearAlly = d; }
      let v = itemVal[p.type] || 28;
      if (p.type === 'shield') {
        let noShield = me.hasShield ? 0 : 1;
        for (let i = 0; i < allies.length; i++) if (!allies[i].hasShield) noShield++;
        v += noShield * 6;
        if (myCount <= enCount) v += 6;
      } else {
        if (me.powerup) v -= 30;
        let enShield = 0;
        for (let i = 0; i < enemies.length; i++) if (enemies[i].hasShield) enShield++;
        v += enShield * 3;
      }
      let u = 22 + v - dm * 0.045;
      if (nearEnemy < dm * 0.95) u -= 28;              // 敌军更近，大概率抢不到
      if (nearAlly < dm * 0.75) u -= 22;               // 队友更近，让给他
      if (adv < -0.1) u += 8;                          // 逆风翻盘窗口
      if (me.powerup === p.type) u -= 40;
      for (const id in said) {                         // 队友已声明去捡 → 不重复跑
        const m = said[id];
        if (m && (m.intent === 'PICKUP_PASS' || m.intent === 'GOING_SHIELD_PASS') && m.pos && d2(m.pos.x, m.pos.y, p.x, p.y) < 60 * 60) u -= 30;
      }
      if (timeLeft < 30) u -= 10;
      return clamp(u, 0, 100);
    };
    const decoyUtility = function () {
      if (solo) return 0;
      let u = 26 + (enCount - myCount) * 9;
      u += me.hasShield ? 10 : -6;
      if (R.commit && now < R.commit.until && R.commit.from) u += 16;   // 队友在执行高收益计划 → 我来牵制
      if (adv < -0.15) u += 8;
      if (timeLeft < 60 && adv > 0) u -= 25;                            // 领先时不冒险
      if (timeLeft < 40 && adv < 0) u += 6;
      return clamp(u, 0, 78);
    };
    const sacrificeUtility = function () {
      if (solo) return null;                          // 独苗严禁换命：一换一只拿 0 分
      let best = null;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        const d = dist(me.x, me.y, e.x, e.y);
        if (d > 440) continue;
        let cluster = 1;
        for (let j = 0; j < enemies.length; j++) if (j !== i && d2(e.x, e.y, enemies[j].x, enemies[j].y) < 160 * 160) cluster++;
        const heavy = me.powerup === 'shotgun' || me.powerup === 'frag';
        let pK = 0.22 + 0.10 * Math.min(3, cluster) - (e.hasShield ? 0.12 : 0) + ((me.ammo || 0) >= 2 ? 0.10 : -0.05);
        if (heavy) pK += 0.22;
        if (me.powerup === 'laser' || me.powerup === 'missile') pK += 0.12;
        pK = clamp(pK, 0.05, 0.85);
        const kills = Math.min(cluster, heavy ? 3 : 2);
        const ev = pK * kills * val(e);
        const cost = val(me) * (myCount > enCount ? 0.6 : (adv < -0.1 ? 0.8 : 1.0));
        let u = 50 + (ev - cost) * 0.22;
        if (kills >= 2) u += 22;                                        // 1 换 2：果断牺牲
        if (e.powerup && e.powerup !== 'shield') u += 10;               // 兑掉核心重火力
        if (myCount > enCount) u += 14;                                 // 人数占优，果断兑子
        if (enCount === 1 && myCount >= 2) u += 14;                     // 最后一个敌人：换掉即全胜
        if (!me.hasShield && myCount > enCount) u += 4;
        if (timeLeft < 45 && adv < 0) u += 6;
        u = clamp(u, 0, 100);
        if (!best || u > best.u) best = { u: u, e: e, kills: kills, cluster: cluster };
      }
      return best;
    };
    const endgameUtility = function () {
      let best = null;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        let iso = 900;
        for (let j = 0; j < enemies.length; j++) {
          if (j === i) continue;
          const d = dist(e.x, e.y, enemies[j].x, enemies[j].y);
          if (d < iso) iso = d;
        }
        const d = dist(me.x, me.y, e.x, e.y);
        let u = 48 + Math.min(30, iso * 0.05) - Math.max(0, 260 - d) * 0.06;
        u += e.hasShield ? -4 : 6;
        u += me.hasShield ? 6 : 0;
        u = clamp(u, 0, 100);
        if (!best || u > best.u) best = { u: u, e: e, iso: iso };
      }
      return best;
    };
    // 攻击站位：与队友拉开夹角、不挡队友射界、不贴脸队友、远离其他敌人
    const pickAttackPos = function (e, rad, costX, costY, sepX, sepY, isoW) {
      let best = null;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU + 0.2;
        const x = e.x + Math.cos(a) * rad, y = e.y + Math.sin(a) * rad;
        if (!clearOfWalls(x, y, tankR + 4)) continue;
        if (!los(x, y, e.x, e.y)) continue;
        let sc = -dist(costX, costY, x, y) * 0.045;
        const pd = fieldMe.d[cellOf(x, y)];
        if (pd >= 0) sc -= pd * 1.6;
        let minSep = PI, pen = 0;
        for (let j = 0; j < allies.length; j++) {
          const al = allies[j];
          const sep = Math.abs(angDiff(angTo(e.x, e.y, al.x, al.y), a));
          if (sep < minSep) minSep = sep;
          const dl = dist(al.x, al.y, x, y), de = dist(al.x, al.y, e.x, e.y);
          if (dl < de && sep < 0.45) pen += 24;         // 会挡住队友射界
          if (dl < tankR * 3) pen += 16;                // 贴太近容易误伤
        }
        sc += Math.min(minSep, PI) * 7 - pen;
        let minE = 900;
        for (let j = 0; j < enemies.length; j++) {
          if (enemies[j] === e) continue;
          const d = dist(enemies[j].x, enemies[j].y, x, y);
          if (d < minE) minE = d;
        }
        sc += Math.min(minE, 340) * (isoW || 0.05);
        if (!best || sc > best.sc) best = { x: x, y: y, sc: sc };
      }
      return best;
    };
    const decoyPos = function () {
      let ex = 0, ey = 0, ax = 0, ay = 0;
      for (let i = 0; i < enemies.length; i++) { ex += enemies[i].x; ey += enemies[i].y; }
      ex /= Math.max(1, enemies.length); ey /= Math.max(1, enemies.length);
      if (allies.length) { for (let i = 0; i < allies.length; i++) { ax += allies[i].x; ay += allies[i].y; } ax /= allies.length; ay /= allies.length; }
      else { ax = me.x; ay = me.y; }
      const tx = ex + (ax - ex) * 0.55, ty = ey + (ay - ey) * 0.55;
      const base = cellOf(tx, ty), bc = base % cols, br = (base - bc) / cols;
      let best = null;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const c = (br + dr) * cols + (bc + dc);
          if (c < 0 || c >= cols * rows) continue;
          const x = cxOf(c), y = cyOf(c);
          if (!clearOfWalls(x, y, tankR + 4)) continue;
          let sc = -dist(x, y, tx, ty) * 0.05, seen = 0, minE = 900;
          for (let i = 0; i < enemies.length; i++) {
            const d = dist(enemies[i].x, enemies[i].y, x, y);
            if (d < minE) minE = d;
            if (los(x, y, enemies[i].x, enemies[i].y)) seen++;
          }
          sc += Math.min(seen, 2) * 6;                        // 要被看见才能牵制
          sc += clamp((minE - 220) * 0.05, -12, 8);           // 但不能被贴脸
          if (fieldMe.d[c] >= 0) sc -= fieldMe.d[c] * 1.2;
          if (!best || sc > best.sc) best = { x: x, y: y, sc: sc };
        }
      }
      return best || { x: tx, y: ty };
    };
    const clusterCenter = function (e) {
      let sx = e.x, sy = e.y, n = 1;
      for (let i = 0; i < enemies.length; i++) {
        const o = enemies[i];
        if (o !== e && d2(o.x, o.y, e.x, e.y) < 170 * 170) { sx += o.x; sy += o.y; n++; }
      }
      return { x: sx / n, y: sy / n };
    };

    let plan = plan0;
    let outRadio = null;                                       // 电报必须逐帧重新生成，避免重复发送
    if (needPlan) {
      const cands = [];
      // (1) 紧急驰援护友
      for (let i = 0; i < allies.length; i++) {
        const a = allies[i];
        const pr = presserOf(a);
        if (!pr && norm01(a.threatLevel) < 0.5 && (a.ammo || 0) > 0) continue;
        const u = rescueUtility(a, pr);
        if (u > 8) cands.push({ kind: 'RESCUE_ALLY', u: u, ally: a, enemy: pr });
      }
      // (2) 抢道具 + 隔空秒传
      for (let i = 0; i < powerups.length; i++) {
        const u = pickupUtility(powerups[i]);
        if (u > 8) cands.push({ kind: 'PICKUP_PASS', u: u, item: powerups[i] });
      }
      // (3) 协同推进 / 集火：先粗排，只为前 3 名精算站位
      const pre = [];
      for (let i = 0; i < enemies.length; i++) pre.push({ e: enemies[i], u: attackUtility(enemies[i], { x: me.x, y: me.y }) });
      pre.sort(function (p, q) { return q.u - p.u; });
      for (let i = 0; i < pre.length; i++) {
        const e = pre[i].e;
        let u = pre[i].u, pos = null;
        if (i < 3 && perfNow() - T0 < 0.24) {
          const rad = clamp(dist(me.x, me.y, e.x, e.y) * 0.75, 150, 320);
          pos = pickAttackPos(e, rad, me.x, me.y, me.x, me.y, solo ? 0.09 : 0.05);
          if (pos) u = attackUtility(e, pos);
        }
        const pin = pincerWith(e);
        const mate = pin || pincerMate(e);
        cands.push({ kind: mate ? 'PINCER_ATTACK' : 'FOCUS_FIRE', u: u, enemy: e, pos: pos, pinAlly: pin });
      }
      // (4) 逆风牵制
      cands.push({ kind: 'DECOY_HOLD', u: decoyUtility() });
      // (5) 牺牲换子（仅在还有队友时允许）
      if (!solo) {
        const s = sacrificeUtility();
        if (s && s.u > 8) cands.push({ kind: 'SACRIFICE', u: s.u, enemy: s.e, kills: s.kills });
      }
      // (6) 残局绝杀
      if (solo) {
        const g = endgameUtility();
        if (g) {
          const pos = perfNow() - T0 < 0.24 ? pickAttackPos(g.e, 300, me.x, me.y, me.x, me.y, 0.09) : null;
          cands.push({ kind: 'SOLO_ENDGAME', u: g.u, enemy: g.e, pos: pos });
        }
      }
      // 迟滞：避免方案抖动
      let best = null;
      for (let i = 0; i < cands.length; i++) {
        const c = cands[i];
        let u = c.u;
        if (plan0 && now - plan0.t < 1.2 && plan0.kind === c.kind) {
          const same = c.enemy ? (c.enemy.id === plan0.enemyId) : (c.ally ? c.ally.id === plan0.allyId : true);
          if (same) u += 5;
        }
        if (R.commit && now < R.commit.until && R.commit.kind === c.kind) {
          const same = c.enemy ? (c.enemy.id === R.commit.enemyId) : (c.ally ? c.ally.id === R.commit.allyId : true);
          if (same) u += 7;
        }
        c.adj = u;
        if (!best || u > best.adj) best = c;
      }

      /* ---- 双向协商闭环 ---- */
      const outMsgs = [];
      let replied = false;
      const pinned = nearE(me.x, me.y, 190) >= 2 || (nearE(me.x, me.y, 190) >= 1 && !me.hasShield);
      for (let i = 0; i < inbox.length; i++) {
        const m = inbox[i];
        const it = m.intent;
        if (m.decision === 'ACCEPT') {
          R.agree[it + '|' + (m.targetId == null ? '' : m.targetId)] = now;
        } else if (m.decision === 'PROPOSE' || m.decision === 'COUNTER') {
          // 我对对方方案的独立评估
          let their = 0;
          const t = findById(m.targetId);
          if (it === 'PINCER_ATTACK' || it === 'FOCUS_FIRE') {
            if (t && t.teamId !== me.teamId) {
              const mp = (m.pos && clearOfWalls(m.pos.x, m.pos.y, tankR + 2)) ? m.pos
                : pickAttackPos(t, 240, me.x, me.y, me.x, me.y, 0.05);
              their = mp ? attackUtility(t, mp) : attackUtility(t, { x: me.x, y: me.y });
            }
          } else if (it === 'RESCUE_ALLY') {
            if (t && t.id === me.id) their = 62;                      // 队友要来救我
            else if (t) their = rescueUtility(t, presserOf(t));
          } else if (it === 'GOING_SHIELD_PASS') {
            their = (m.targetId === me.id) ? 72 : 30;
          } else if (it === 'PICKUP_PASS') {
            their = (m.targetId === me.id) ? 62 : 30;
          } else if (it === 'DECOY_HOLD') {
            their = 44;
          } else {
            their = m.utility || 40;
          }
          const bar = Math.max(their, m.utility || 0) + 10;
          if (best && best.adj > bar) {
            // 我有对联盟更有利的方案 → 反建议（intent 保持在标准枚举内）
            const tgt = best.enemy ? best.enemy.id : (best.ally ? best.ally.id : null);
            const kind = (best.kind === 'SACRIFICE') ? 'FOCUS_FIRE' : best.kind;
            outMsgs.push(mk(m.fromId, kind, 'COUNTER', {
              replyTo: m.seq, targetId: tgt, pos: best.pos || null,
              utility: Math.round(best.u), eta: 0, note: 'better for team'
            }));
            replied = true;
          } else if (pinned && it !== 'RESCUE_ALLY') {
            // 被缠住无法脱身 → 原地牵制，掩护队友执行
            outMsgs.push(mk('all', 'DECOY_HOLD', 'ACCEPT', {
              replyTo: m.seq, targetId: m.targetId, pos: { x: Math.round(me.x), y: Math.round(me.y) },
              utility: 50, eta: 0, note: 'pinned, covering you'
            }));
            replied = true;
          } else {
            // 采纳对方方案并承诺执行
            outMsgs.push(mk(m.fromId, it, 'ACCEPT', {
              replyTo: m.seq, targetId: m.targetId, pos: m.pos || null,
              utility: Math.round(their), eta: 0, note: 'accepted'
            }));
            R.commit = {
              kind: it, enemyId: (t && t.teamId !== me.teamId) ? t.id : null,
              allyId: (t && t.teamId === me.teamId && t.id !== me.id) ? t.id : null,
              pos: (m.pos && clearOfWalls(m.pos.x, m.pos.y, tankR + 2)) ? { x: m.pos.x, y: m.pos.y } : null,
              from: m.fromId, until: now + 1.6
            };
            replied = true;
          }
        }
        // 情报型消息
        if (it === 'GOING_SHIELD_PASS' && (m.targetId === me.id || m.targetId === 'all')) {
          R.cover = { until: now + Math.max(1.2, (m.eta || 1) + 1.0), from: m.fromId };   // 队友要传盾给我 → 敢打敢拼
        } else if (it === 'DECOY_HOLD' && m.pos) {
          R.decoy = { id: m.fromId, x: m.pos.x, y: m.pos.y, until: now + 1.5 };
        } else if (it === 'PICKUP_PASS' && m.targetId === me.id) {
          R.incoming = { item: m.itemType, until: now + 2.0 };
        }
      }

      // 承诺到期或目标失效 → 清理
      if (R.commit && now >= R.commit.until) R.commit = null;
      if (R.commit) {
        const t = findById(R.commit.enemyId != null ? R.commit.enemyId : R.commit.allyId);
        if (!t) R.commit = null;
      }
      // 承诺仍然有效且我评估它依然不差 → 执行队友方案
      if (R.commit && best) {
        const k = R.commit.kind;
        let c = null;
        for (let i = 0; i < cands.length; i++) {
          const x = cands[i];
          if (x.kind !== k) continue;
          const same = x.enemy ? x.enemy.id === R.commit.enemyId : (x.ally ? x.ally.id === R.commit.allyId : true);
          if (same) { c = x; break; }
        }
        if (c && c.u >= best.u - 12) {
          best = c;
          if (R.commit.pos) best.pos = R.commit.pos;
        }
      }

      plan = best || { kind: 'DECOY_HOLD', u: 0 };
      plan.enemyId = plan.enemy ? plan.enemy.id : null;
      plan.allyId = plan.ally ? plan.ally.id : null;
      plan.t = now;
      M.plan = plan;

      /* ---- 主动发起提议 ---- */
      if (!replied && allies.length && now - R.lastSend > 0.28 + 0.04 * allies.length) {
        const key = plan.kind + '|' + (plan.enemyId != null ? plan.enemyId : (plan.allyId != null ? plan.allyId : (plan.item ? plan.item.type : '')));
        if (key !== R.key || now - R.keyT > 1.1 + 0.08 * allies.length) {
          let m = null;
          if ((plan.kind === 'PINCER_ATTACK' || plan.kind === 'FOCUS_FIRE') && plan.enemy) {
            const e = plan.enemy;
            let ba = null, bs = -1e9;
            for (let i = 0; i < allies.length; i++) {
              const a = allies[i];
              const d = dist(a.x, a.y, e.x, e.y);
              if (d > 900) continue;
              let s = -d * 0.05 + Math.min(Math.abs(angDiff(angTo(a.x, a.y, e.x, e.y), angTo(me.x, me.y, e.x, e.y))), PI) * 8;
              if (a.powerup && a.powerup !== 'shield') s += 10;
              if ((a.ammo || 0) > 0) s += 6;
              if (a.hasShield) s += 4;
              const sm = said[a.id];
              if (sm && sm.targetId === e.id && (sm.intent === 'FOCUS_FIRE' || sm.intent === 'PINCER_ATTACK')) s -= 30;
              if (s > bs) { bs = s; ba = a; }
            }
            if (ba) {
              const fp = pickAttackPos(e, 250, ba.x, ba.y, me.x, me.y, 0.05);
              m = mk(plan.kind === 'PINCER_ATTACK' ? ba.id : 'all', plan.kind, 'PROPOSE', {
                targetId: e.id, pos: fp || null, utility: Math.round(plan.u),
                eta: fp ? Math.round(dist(ba.x, ba.y, fp.x, fp.y) / tankSpeed * 10) / 10 : 0,
                note: 'me=@' + Math.round(plan.pos ? plan.pos.x : me.x) + ',' + Math.round(plan.pos ? plan.pos.y : me.y)
              });
            }
          } else if (plan.kind === 'RESCUE_ALLY' && plan.ally) {
            m = mk('all', 'RESCUE_ALLY', 'PROPOSE', {
              targetId: plan.ally.id, pos: plan.pos || { x: Math.round(me.x), y: Math.round(me.y) },
              utility: Math.round(plan.u), eta: Math.round(dist(me.x, me.y, plan.ally.x, plan.ally.y) / tankSpeed * 10) / 10,
              note: 'enemy=' + (plan.enemy ? plan.enemy.id : '')
            });
          } else if (plan.kind === 'PICKUP_PASS' && plan.item) {
            const recv = shieldReceiver();
            if (plan.item.type === 'shield' && recv) {
              m = mk(recv.id, 'GOING_SHIELD_PASS', 'PROPOSE', {
                targetId: recv.id, itemType: 'shield', pos: { x: Math.round(plan.item.x), y: Math.round(plan.item.y) },
                utility: Math.round(plan.u), eta: Math.round(dist(me.x, me.y, plan.item.x, plan.item.y) / tankSpeed * 10) / 10,
                note: 'shield for you'
              });
            } else {
              m = mk('all', 'PICKUP_PASS', 'PROPOSE', {
                targetId: recv ? recv.id : null, itemType: plan.item.type,
                pos: { x: Math.round(plan.item.x), y: Math.round(plan.item.y) },
                utility: Math.round(plan.u), eta: Math.round(dist(me.x, me.y, plan.item.x, plan.item.y) / tankSpeed * 10) / 10,
                note: 'grabbing'
              });
            }
          } else if (plan.kind === 'DECOY_HOLD') {
            let ne = null, nd = 1e9;
            for (let i = 0; i < enemies.length; i++) { const d = dist(me.x, me.y, enemies[i].x, enemies[i].y); if (d < nd) { nd = d; ne = enemies[i]; } }
            m = mk('all', 'DECOY_HOLD', 'PROPOSE', {
              targetId: ne ? ne.id : null, pos: { x: Math.round(me.x), y: Math.round(me.y) },
              utility: Math.round(plan.u), eta: 0, note: 'drawing fire'
            });
          } else if (plan.kind === 'SOLO_ENDGAME') {
            m = null;                                              // 独苗没有队友可协商
          }
          if (m) { outMsgs.push(m); R.key = key; R.keyT = now; }
        }
      }
      if (outMsgs.length) {
        R.lastSend = now;
        outRadio = outMsgs.length === 1 ? outMsgs[0] : outMsgs.slice(0, 3);
      }
    }

    /* ---- 动作预判：持盾队友正冲向 shield 道具 → 我可以打得更激进 ---- */
    if (!me.hasShield && frame % 6 === 0 && !(R.cover && now < R.cover.until)) {
      for (let i = 0; i < powerups.length; i++) {
        const p = powerups[i];
        if (p.type !== 'shield') continue;
        let ne = 1e9;
        for (let j = 0; j < enemies.length; j++) ne = Math.min(ne, dist(enemies[j].x, enemies[j].y, p.x, p.y));
        for (let j = 0; j < allies.length; j++) {
          const a = allies[j];
          if (!a.hasShield) continue;
          const sp = Math.sqrt((a.vx || 0) * (a.vx || 0) + (a.vy || 0) * (a.vy || 0));
          if (sp < 20) continue;
          const da = dist(a.x, a.y, p.x, p.y);
          if (da > 420 || ne < da) continue;
          if (Math.abs(angDiff(angTo(a.x, a.y, p.x, p.y), Math.atan2(a.vy, a.vx))) > 0.5) continue;
          R.cover = { until: now + Math.min(2.0, da / Math.max(60, sp) + 0.6), from: a.id };
        }
      }
    }

    /* ================================================================
     * 7. 护盾 / 道具的隔空秒传（瞬时动作，优先级最高）
     * ================================================================ */
    function shieldReceiver() {
      let recv = null, need = 0;
      for (let i = 0; i < allies.length; i++) {
        const a = allies[i];
        if (a.hasShield) continue;
        let n = norm01(a.threatLevel) * 40;
        if (threatAt(a.x, a.y, true)) n += 45;
        n += Math.min(3, nearE(a.x, a.y, 260)) * 14;
        if ((a.ammo || 0) === 0) n += 8;
        if (plan && plan.allyId === a.id) n += 10;
        if (n > need) { need = n; recv = a; }
      }
      R.needScore = need;
      return recv;
    }
    let transferTo = null, useShield = false;
    if (me.powerup === 'shield') {
      const recv = shieldReceiver();
      const myNeed = norm01(me.threatLevel) * 40 + (threatAt(me.x, me.y, false) ? 40 : 0)
        + Math.min(3, nearE(me.x, me.y, 240)) * 12 + ((me.ammo || 0) === 0 ? 6 : 0);
      if (M.shieldHeldAt == null) M.shieldHeldAt = now;
      const held = now - M.shieldHeldAt;
      if (!me.hasShield && ((myNeed >= 30 && myNeed >= R.needScore - 5) || held > 18 || solo)) {
        useShield = true;                                  // 自己更危险 → 给自己补盾
      } else if (recv && R.needScore >= 36) {
        transferTo = recv.id;                              // 队友碎盾/无盾受威胁 → 秒传救命
        M.shieldHeldAt = null;
      }
    } else {
      M.shieldHeldAt = null;
      if (me.powerup) {
        // 空手且输出位更好的队友 → 把重武器秒传给他完成致命一击
        let recv = null, bs = 0;
        const mo = norm01(me.offenseScore) * 100;
        for (let i = 0; i < allies.length; i++) {
          const a = allies[i];
          if (a.powerup) continue;
          const ao = norm01(a.offenseScore) * 100;
          if (ao < mo + 12) continue;
          let s = ao - mo + Math.min(3, nearE(a.x, a.y, 320)) * 8 - dist(me.x, me.y, a.x, a.y) * 0.02;
          if (a.hasShield) s += 6;
          if (s > bs) { bs = s; recv = a; }
        }
        if (recv && bs >= 18) transferTo = recv.id;
      }
    }

    /* ================================================================
     * 8. 弹道：危险子弹扫描（敌我通吃）与闪避
     * ================================================================ */
    const thr = M._thr || (M._thr = []);
    thr.length = 0;
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      const vx = b.vx || 0, vy = b.vy || 0;
      const vv = vx * vx + vy * vy;
      if (vv < 9) continue;
      const t = ((me.x - b.x) * vx + (me.y - b.y) * vy) / vv;
      if (t < -0.03 || t > 1.0) continue;
      const px = b.x + vx * t, py = b.y + vy * t;
      const rad = (b.radius || bulletR) + tankR + 8;
      const miss = Math.sqrt(d2(me.x, me.y, px, py));
      if (miss > rad) continue;
      thr.push({ b: b, t: t, miss: miss, rad: rad });
    }
    thr.sort(function (p, q) { return p.t - q.t; });
    let dodge = null;
    if (thr.length) {
      const th = thr[0], b = th.b;
      const sp = Math.sqrt((b.vx || 0) * (b.vx || 0) + (b.vy || 0) * (b.vy || 0)) || 1;
      const ux = b.vx / sp, uy = b.vy / sp;
      const side = ((me.x - b.x) * (-uy) + (me.y - b.y) * ux) >= 0 ? 1 : -1;
      const need = (th.rad - th.miss) + 10;
      let nx = -uy * side, ny = ux * side;
      const p1 = cast(me.x, me.y, Math.atan2(ny, nx), 0, need + tankR);
      const room1 = p1 && p1.length ? Math.sqrt(d2(p1[0].x1, p1[0].y1, p1[0].x2, p1[0].y2)) : 999;
      if (room1 < need + tankR * 0.6) {
        const p2 = cast(me.x, me.y, Math.atan2(-ny, -nx), 0, need + tankR);
        const room2 = p2 && p2.length ? Math.sqrt(d2(p2[0].x1, p2[0].y1, p2[0].x2, p2[0].y2)) : 999;
        if (room2 > room1) { nx = -nx; ny = -ny; }
      }
      dodge = {
        x: me.x + nx * (need + 6), y: me.y + ny * (need + 6), t: th.t,
        urgency: (need / Math.max(1, tankSpeed)) / Math.max(0.05, th.t)
      };
    }

    /* ---- 有盾时主动卡位，替无盾队友挡下致命弹道 ---- */
    let block = null;
    if (me.hasShield && allies.length) {
      for (let i = 0; i < allies.length; i++) {
        const a = allies[i];
        if (a.hasShield) continue;
        const th = threatAt(a.x, a.y, true);
        if (!th || th.t > 0.55) continue;
        const b = th.b;
        const sp = Math.sqrt((b.vx || 0) * (b.vx || 0) + (b.vy || 0) * (b.vy || 0)) || 1;
        const ix = a.x - (b.vx / sp) * (tankR + bulletR + 10);
        const iy = a.y - (b.vy / sp) * (tankR + bulletR + 10);
        if (dist(me.x, me.y, ix, iy) > th.t * tankSpeed * 0.9) continue;
        if (!clearOfWalls(ix, iy, tankR * 0.7) || !los(me.x, me.y, ix, iy)) continue;
        block = { x: ix, y: iy, ally: a };
        break;
      }
    }

    /* ================================================================
     * 9. 火控：直射 / 弹墙反弹 / 道具武器 / 友军误伤与反弹自杀防护
     * ================================================================ */
    const evalShot = function (a, spread) {
      const segs = cast(me.x, me.y, a, 2, 900);
      if (!segs || !segs.length) return { ok: false };
      const hitR = tankR + bulletR + 3;
      // 贴墙正对墙面：弹道不可控，禁止盲射
      if (d2(segs[0].x1, segs[0].y1, segs[0].x2, segs[0].y2) < (tankR + bulletR + 6) * (tankR + bulletR + 6)) return { ok: false };
      // 友军误伤（物理友伤真实存在）
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const sl = Math.sqrt(d2(s.x1, s.y1, s.x2, s.y2));
        for (let j = 0; j < allies.length; j++) {
          const al = allies[j];
          const ax = al.x + (al.vx || 0) * 0.12, ay = al.y + (al.vy || 0) * 0.12;
          if (segDist(ax, ay, s.x1, s.y1, s.x2, s.y2) < hitR + (spread ? spread * sl : 0) + 6) return { ok: false };
        }
      }
      // 反弹自杀
      for (let i = 1; i < segs.length; i++) {
        const s = segs[i];
        if (segDist(me.x, me.y, s.x1, s.y1, s.x2, s.y2) < tankR + bulletR + 6) return { ok: false };
      }
      // 是否真的能打到敌人（不浪费弹药、不制造流弹）
      let hit = null, bt = 1e9;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const sl = Math.sqrt(d2(s.x1, s.y1, s.x2, s.y2));
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (segDist(e.x, e.y, s.x1, s.y1, s.x2, s.y2) < hitR + (spread ? spread * sl : 0)) {
            const tt = i * 2000 + dist(e.x, e.y, s.x1, s.y1);
            if (tt < bt) { bt = tt; hit = e; }
          }
        }
      }
      return hit ? { ok: true, hit: hit, segs: segs } : { ok: false };
    };

    const canFire = (me.ammo || 0) > 0 && (me.cooldown || 0) <= 0.02;
    // frag：已射出的炸弹在 0.28s 后可用再次 fire 遥控引爆
    let fragBusy = false, detonate = false;
    if (me.powerup === 'frag') {
      for (let i = 0; i < bullets.length; i++) {
        const b = bullets[i];
        if (b.ownerId !== me.id || b.type !== 'frag') continue;
        fragBusy = true;
        if (M.fragAt && now - M.fragAt > 0.28) {
          let ne = 1e9;
          for (let j = 0; j < enemies.length; j++) { const d = dist(b.x, b.y, enemies[j].x, enemies[j].y); if (d < ne) ne = d; }
          if (ne < 115 || (b.bounces || 0) >= 2 || (b.lifeLeft != null && b.lifeLeft < 0.25)) detonate = true;
        }
      }
    }
    let aim = null;
    const cs = M._cs || (M._cs = []);
    cs.length = 0;
    let nearEnemyD = 1e9;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const d = dist(me.x, me.y, e.x, e.y);
      if (d < nearEnemyD) nearEnemyD = d;
      if (d > 900) continue;
      const tt = d / bulletSpeed;
      let tx = e.x + (e.vx || 0) * tt * 0.9, ty = e.y + (e.vy || 0) * tt * 0.9;
      if (!los(me.x, me.y, tx, ty)) {
        if (!los(me.x, me.y, e.x, e.y)) continue;
        tx = e.x; ty = e.y;
      }
      const a = angTo(me.x, me.y, tx, ty);
      const err = Math.abs(angDiff(a, me.angle));
      const sc = -err * 30 - d * 0.03 + (e.hasShield ? -5 : 7) + (e.powerup ? 5 : 0)
        + norm01(e.threatLevel) * 6 + (plan && plan.enemyId === e.id ? 8 : 0);
      cs.push({ e: e, a: a, err: err, d: d, sc: sc });
    }
    cs.sort(function (p, q) { return q.sc - p.sc; });
    const spread = me.powerup === 'shotgun' ? 0.22 : (me.powerup === 'gatling' ? 0.08 : 0);
    for (let i = 0; i < cs.length && i < 3; i++) {
      if (budget <= 1) break;
      const c = cs[i];
      const r = evalShot(c.a, spread);
      if (r.ok) { aim = { a: c.a, err: c.err, e: r.hit, d: c.d, direct: true }; break; }
    }
    // 弹墙反弹射击：分帧扇形扫描，找到"拐角杀"
    if (!aim && canFire && !fragBusy && (me.ammo || 0) >= 2 && nearEnemyD < 760 && me.powerup !== 'laser') {
      const B = (M.bank = M.bank || { a: 0, sc: -1e9, t: -99 });
      if (now - B.t > 0.5) B.sc = -1e9;
      if (frame % 2 === 0 && budget > 4 && perfNow() - T0 < 0.26) {
        const N = 16, p2 = (frame >> 1) % 2;
        for (let k = 0; k < 8; k++) {
          const a = -PI + ((k * 2 + p2) / N) * TAU;
          const r = evalShot(a, 0);
          if (r.ok) {
            const nb = r.segs ? Math.max(0, r.segs.length - 1) : 1;
            const sc = -dist(me.x, me.y, r.hit.x, r.hit.y) * 0.02 - nb * 6 + (r.hit.hasShield ? -4 : 5);
            if (sc > B.sc) { B.sc = sc; B.a = a; B.t = now; }
          }
        }
      }
      if (now - B.t < 0.35 && budget > 1) {
        const r = evalShot(B.a, 0);
        if (r.ok) {
          aim = { a: B.a, err: Math.abs(angDiff(B.a, me.angle)), e: r.hit, d: dist(me.x, me.y, r.hit.x, r.hit.y), direct: false };
        } else {
          B.t = -99;
        }
      }
    }

    /* ================================================================
     * 10. 战术层：目标点 → 路径 → 移动/瞄准融合
     * ================================================================ */
    let goal = null, wantMin = 140, wantMax = 300, aggressive = false, kite = false;
    const P = plan || { kind: 'NONE' };
    if (P.kind === 'PICKUP_PASS' && P.item) {
      goal = { x: P.item.x, y: P.item.y }; wantMin = 0; wantMax = 0;
    } else if (P.kind === 'SACRIFICE' && P.enemy) {
      goal = clusterCenter(P.enemy); aggressive = true; wantMin = 0; wantMax = 110;
    } else if (P.kind === 'SOLO_ENDGAME' && P.enemy) {
      goal = P.pos || { x: P.enemy.x, y: P.enemy.y }; kite = true; wantMin = 240; wantMax = 400;
    } else if (P.kind === 'DECOY_HOLD') {
      // 牵制点：站在敌军与队友之间、能被看见但不被贴脸的走廊口
      if (!M.decoy || now - M.decoy.t > 0.8) { const dp = decoyPos(); M.decoy = { x: dp.x, y: dp.y, t: now }; }
      goal = { x: M.decoy.x, y: M.decoy.y };
      if (Math.floor(now / 0.9) % 2) {            // 在走廊里来回游走牵制，绝不站桩
        const wa = now * 1.3 + ph * 40;
        const tx = goal.x + Math.cos(wa) * cellSize * 0.6, ty = goal.y + Math.sin(wa) * cellSize * 0.6;
        if (clearOfWalls(tx, ty, tankR + 3)) goal = { x: tx, y: ty };
      }
      kite = true; wantMin = 230; wantMax = 420;
    } else if (P.kind === 'RESCUE_ALLY' && P.ally) {
      if (P.enemy) {
        // 赶到队友侧翼：从包抄位猛攻围剿队友的敌坦，形成交叉火力
        const RP = M.rescuePos;
        if (!RP || now - RP.t > 0.6 || !clearOfWalls(RP.x, RP.y, tankR + 2)) {
          const rp = pickAttackPos(P.enemy, 220, me.x, me.y, P.ally.x, P.ally.y, 0.05);
          M.rescuePos = { x: rp ? rp.x : P.ally.x, y: rp ? rp.y : P.ally.y, t: now };
        }
        goal = { x: M.rescuePos.x, y: M.rescuePos.y };
      } else {
        goal = { x: P.ally.x, y: P.ally.y };
      }
      wantMin = 130; wantMax = 280;
    } else if (P.enemy) {
      goal = P.pos || { x: P.enemy.x, y: P.enemy.y };
    } else {
      goal = { x: pad + cellSize * (0.5 + ((frame >> 7) % cols)), y: pad + cellSize * 0.5 };
    }
    if (!goal) goal = { x: me.x, y: me.y };
    if (block) goal = { x: block.x, y: block.y };

    // 两路包抄：避开队友的行进通道
    let avoid = null, sig = 0;
    if ((P.kind === 'PINCER_ATTACK' || P.kind === 'FOCUS_FIRE') && P.pinAlly && P.enemy) {
      const slot = fieldFrom(cellOf(P.enemy.x, P.enemy.y), null, G.sB);
      const ac = cellOf(P.pinAlly.x, P.pinAlly.y);
      if (slot.d[ac] >= 0) {
        avoid = M._avoid && M._avoid.length === cols * rows ? M._avoid : (M._avoid = new Uint8Array(cols * rows));
        avoid.fill(0);
        let cur = ac, guard = 0;
        while (cur >= 0 && guard++ <= cols * rows) { avoid[cur] = 2; cur = slot.p[cur]; }
        sig = 1;
      }
    }
    let wp = navTo(goal.x, goal.y, avoid, sig);
    if (wp.done && !block && P.kind !== 'PICKUP_PASS') {
      // 到达站位后绕点机动，保持位移（落点必须在墙外，避免顶墙）
      const oa = now * 2.1 + ph * 40;
      let ox = goal.x, oy = goal.y;
      for (let k = 0; k < 8; k++) {
        const a = oa + k * (TAU / 8);
        const tx = goal.x + Math.cos(a) * cellSize * 0.55, ty = goal.y + Math.sin(a) * cellSize * 0.55;
        if (clearOfWalls(tx, ty, tankR + 3)) { ox = tx; oy = ty; break; }
      }
      goal = { x: ox, y: oy };
      wp = navTo(goal.x, goal.y, avoid, sig);
    }

    let move = 1, turn = 0;
    const pathAng = angTo(me.x, me.y, wp.x, wp.y);
    const nearGoal = d2(me.x, me.y, goal.x, goal.y) < (cellSize * 1.7) * (cellSize * 1.7);
    const engaged = aim && aim.d < 460 && (nearGoal || (plan && plan.enemyId === aim.e.id) || P.kind === 'SACRIFICE');
    // 交战机动状态：侧向绕行方向 + 沿轴线进退方向（都带迟滞，避免来回抖动被判成"原地踏步"）
    const ST = (M.strafe = M.strafe || { side: 1, flipAt: 0, fwd: 1, fwdAt: 0 });
    if (now >= ST.flipAt) { ST.side = -ST.side; ST.flipAt = now + 1.5 + ph * 3; }
    if (dodge && (dodge.urgency < 1 || !aggressive)) {
      // 闪避最高优先：敌我子弹一律躲开
      const da = angTo(me.x, me.y, dodge.x, dodge.y);
      if (Math.abs(angDiff(da, me.angle)) < 1.6) { move = 1; turn = steerTo(da); }
      else { move = -1; turn = steerTo(da + PI); }
      if (aim && aim.err < 0.1 && canFire) turn = steerTo(aim.a);   // 能顺手开火就保持炮口
    } else if (engaged) {
      if (canFire) {
        // 炮口就绪：车头锁敌，沿轴线进退保持最佳射程
        turn = steerTo(aim.a);
        if (aim.d < wantMin) ST.fwd = -1;
        else if (aim.d > wantMax) ST.fwd = 1;
        else if (now >= ST.fwdAt) { ST.fwd = -ST.fwd; ST.fwdAt = now + 1.1 + ph * 2; }
        move = ST.fwd;
      } else {
        // 装填/冷却：侧向绕行（垂直于目标方向），保持位移与闪避面
        const sa = aim.a + ST.side * 1.35;
        if (!clearOfWalls(me.x + Math.cos(sa) * cellSize * 0.8, me.y + Math.sin(sa) * cellSize * 0.8, tankR)) {
          ST.side = -ST.side; ST.flipAt = now + 1.5 + ph * 3;
        }
        const sb = aim.a + ST.side * 1.35;
        if (!clearOfWalls(me.x + Math.cos(sb) * cellSize * 0.8, me.y + Math.sin(sb) * cellSize * 0.8, tankR)) {
          // 两侧都是墙（狭窄走廊）：改为沿轴线进退
          turn = steerTo(aim.a);
          move = aim.d > (wantMin + wantMax) * 0.5 ? 1 : -1;
        } else {
          const dd = angDiff(sb, me.angle);
          if (Math.abs(dd) > 1.85) { move = -1; turn = steerTo(sb + PI); }
          else { move = 1; turn = steerTo(sb); }
          if (aim.d < wantMin * 0.85) move = -1;             // 太近：边退边绕
        }
      }
    } else if (aim && aim.d < 520 && Math.abs(angDiff(aim.a, pathAng)) < 1.1) {
      move = 1; turn = steerTo(aim.a);                    // 行军中顺路开火
    } else {
      const dd = angDiff(pathAng, me.angle);
      if (Math.abs(dd) > 1.85) { move = -1; turn = steerTo(pathAng + PI); }   // 大角度转向：倒车更快，避免原地打转
      else { move = 1; turn = steerTo(pathAng); }
    }
    if (!move) move = 1;

    /* ================================================================
     * 11. 防卡死 / 防转圈（0.6s 滑动窗口，按实际行驶路程统计）
     * ================================================================ */
    const S = (M.stick = M.stick || { t: now, x: me.x, y: me.y, lx: me.x, ly: me.y, acc: 0, la: me.angle, fails: 0, revUntil: -1, revDir: 1, spin: 0 });
    S.acc += dist(me.x, me.y, S.lx, S.ly);
    S.lx = me.x; S.ly = me.y;
    if (now - S.t >= 0.6) {
      const turned = Math.abs(angDiff(me.angle, S.la));
      if (S.acc < 14) {
        // 顶墙 / 被卡 / 发呆 → 倒车脱困并作废路径
        S.fails++;
        S.revUntil = now + 0.3 + 0.08 * (S.fails % 4);
        S.revDir = (S.fails % 2) ? 1 : -1;
        M.path = null; M.bank = null;
        if (S.fails >= 3) { plan = M.plan = null; }         // 连续受困 → 重新规划
      } else {
        S.fails = 0;
        if (turned > 2.6 && S.acc < 40) {                   // 原地打转 → 强制直线脱困
          S.spin++;
          S.revUntil = now + 0.35; S.revDir = 1;
        }
      }
      S.t = now; S.acc = 0; S.la = me.angle;
    }
    if (now < S.revUntil) {
      // 脱困：优先退回当前格中心（格心必然无墙），否则倒车/前进交替并带转向
      const ccx = cxOf(cellOf(me.x, me.y)), ccy = cyOf(cellOf(me.x, me.y));
      if (dist(me.x, me.y, ccx, ccy) > 6) {
        const ea = angTo(me.x, me.y, ccx, ccy);
        if (Math.abs(angDiff(ea, me.angle)) < 1.7) { move = 1; turn = steerTo(ea); }
        else { move = -1; turn = steerTo(ea + PI); }
      } else {
        move = (S.fails % 3 === 1) ? 1 : -1;
        turn = S.revDir;
      }
    }

    /* ================================================================
     * 12. 开火判定
     * ================================================================ */
    let fire = false;
    if (detonate) {
      fire = true; M.fragAt = 0;
    } else if (!fragBusy && canFire && aim && aim.err < 0.1) {
      const pw = me.powerup;
      let ok = true;
      if (pw === 'shotgun') ok = aim.d < 280;
      else if (pw === 'frag') ok = aim.direct && aim.d < 330;
      else if (pw === 'laser') ok = aim.direct && aim.err < 0.06;
      else if (pw === 'missile') ok = aim.d < 640;
      else if (pw === 'gatling') ok = aim.d < 460;
      else if (!aim.direct && aim.d > 700) ok = false;
      if (ok && aim.direct && aim.d > 640 && Math.sqrt((aim.e.vx || 0) * (aim.e.vx || 0) + (aim.e.vy || 0) * (aim.e.vy || 0)) > 60) ok = false;
      if (ok) { fire = true; if (pw === 'frag') M.fragAt = now; }
    }
    if (me.powerup === 'frag' && !fire && !fragBusy) M.fragAt = M.fragAt || 0;

    out.move = move > 0 ? 1 : -1;
    out.turn = clamp(turn, -1, 1);
    out.fire = !!fire;
    out.transferTo = transferTo;
    out.useShield = !!useShield;
    out.radio = outRadio;
  } catch (err) {
    // 任何异常都不得让坦克发呆：退化为安全巡逻
    M.err = String(err && err.message ? err.message : err);
    const f = M.frame || 0;
    out.move = 1;
    out.turn = (f % 120 < 60) ? 0.6 : -0.6;
    out.fire = false;
    out.transferTo = null;
    out.useShield = false;
    out.radio = null;
  }
  return out;
}
