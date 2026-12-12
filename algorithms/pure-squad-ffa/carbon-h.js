function decide(state) {
  if (!state || !state.me || !state.me.alive) {
    return { move: 0, turn: 0, fire: false };
  }

  try {
    const me = state.me;
    const enemies = Array.isArray(state.enemies) ? state.enemies : [];
    const bullets = Array.isArray(state.bullets) ? state.bullets : [];
    const powerups = Array.isArray(state.powerups) ? state.powerups : [];
    const maze = state.maze;
    const helpers = state.helpers || {};
    const mem = state.memory || {};

    if (!maze || !Array.isArray(maze.walls)) {
      return { move: 0, turn: 0, fire: false };
    }

    const PI = Math.PI;
    const TWO_PI = PI * 2;
    const DT = 1 / 60;
    const consts = state.constants || {};
    const TANK_SPEED = consts.tankSpeed || 118;
    const REV_SPEED = consts.reverseSpeed || 78;
    const TURN_SPEED = consts.turnSpeed || 3.4;
    const BULLET_SPEED = consts.bulletSpeed || 245;
    const TANK_R = consts.tankRadius || 13;
    const STD_BULLET_R = consts.bulletRadius || 3.5;
    const WALL_HALF = 3;
    const BARREL_LEN = 18;
    const now = typeof state.time === 'number' ? state.time : 0;
    const timeLimit = typeof state.timeLimit === 'number' ? state.timeLimit : 120;

    function normAngle(a) {
      a = a % TWO_PI;
      if (a > PI) a -= TWO_PI;
      else if (a < -PI) a += TWO_PI;
      return a;
    }

    function clamp(v, lo, hi) {
      return v < lo ? lo : v > hi ? hi : v;
    }

    function ptSegDistSq(px, py, ax, ay, bx, by) {
      const vx = bx - ax;
      const vy = by - ay;
      const lenSq = vx * vx + vy * vy;
      if (lenSq < 1e-8) {
        const dx = px - ax, dy = py - ay;
        return dx * dx + dy * dy;
      }
      const t = clamp(((px - ax) * vx + (py - ay) * vy) / lenSq, 0, 1);
      const dx = px - (ax + vx * t);
      const dy = py - (ay + vy * t);
      return dx * dx + dy * dy;
    }

    function segIntersectsBox(x1, y1, x2, y2, minX, maxX, minY, maxY) {
      let t0 = 0, t1 = 1;
      const dx = x2 - x1, dy = y2 - y1;
      if (Math.abs(dx) < 1e-8) {
        if (x1 < minX || x1 > maxX) return false;
      } else {
        const inv = 1 / dx;
        let ta = (minX - x1) * inv, tb = (maxX - x1) * inv;
        if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) return false;
      }
      if (Math.abs(dy) < 1e-8) {
        if (y1 < minY || y1 > maxY) return false;
      } else {
        const inv = 1 / dy;
        let ta = (minY - y1) * inv, tb = (maxY - y1) * inv;
        if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) return false;
      }
      return true;
    }

    // =========================================================================
    // 1. Per-Match Maze Topology & Spatial Wall Index Initialization
    // =========================================================================
    const cols = maze.cols || 10;
    const rows = maze.rows || 5;
    const cs = maze.cellSize || 96;
    const pad = typeof maze.pad === 'number' ? maze.pad : 16;
    const minPlayX = pad + WALL_HALF + TANK_R;
    const maxPlayX = pad + cols * cs - WALL_HALF - TANK_R;
    const minPlayY = pad + WALL_HALF + TANK_R;
    const maxPlayY = pad + rows * cs - WALL_HALF - TANK_R;

    const rawWalls = maze.walls;
    const firstW = rawWalls[0];
    const midW = rawWalls[rawWalls.length >> 1];
    const lastW = rawWalls[rawWalls.length - 1];
    const mazeSig =
      rawWalls.length + ':' +
      (firstW ? firstW.x1 + ',' + firstW.y1 + ',' + firstW.x2 : '') + ':' +
      (midW ? midW.x1 + ',' + midW.y2 : '') + ':' +
      (lastW ? lastW.x1 + ',' + lastW.y2 : '');

    if (mem.mazeSig !== mazeSig || now < (mem.lastTime || 0) - 0.5) {
      mem.mazeSig = mazeSig;
      const numCells = rows * cols;
      const wCount = rawWalls.length;

      const wMinX = new Float64Array(wCount);
      const wMaxX = new Float64Array(wCount);
      const wMinY = new Float64Array(wCount);
      const wMaxY = new Float64Array(wCount);
      const wHoriz = new Uint8Array(wCount);
      const wCoord = new Float64Array(wCount);
      const wSMin = new Float64Array(wCount);
      const wSMax = new Float64Array(wCount);
      const wOpenS = new Uint8Array(wCount);
      const wOpenE = new Uint8Array(wCount);

      for (let i = 0; i < wCount; i++) {
        const w = rawWalls[i];
        const minX = Math.min(w.x1, w.x2), maxX = Math.max(w.x1, w.x2);
        const minY = Math.min(w.y1, w.y2), maxY = Math.max(w.y1, w.y2);
        const horiz = maxX - minX >= maxY - minY ? 1 : 0;
        wMinX[i] = minX; wMaxX[i] = maxX;
        wMinY[i] = minY; wMaxY[i] = maxY;
        wHoriz[i] = horiz;
        wCoord[i] = horiz ? (minY + maxY) * 0.5 : (minX + maxX) * 0.5;
        wSMin[i] = horiz ? minX : minY;
        wSMax[i] = horiz ? maxX : maxY;
        wOpenS[i] = 1; wOpenE[i] = 1;
      }

      for (let i = 0; i < wCount; i++) {
        const horiz = wHoriz[i];
        const sx = horiz ? wSMin[i] : wCoord[i], sy = horiz ? wCoord[i] : wSMin[i];
        const ex = horiz ? wSMax[i] : wCoord[i], ey = horiz ? wCoord[i] : wSMax[i];
        for (let j = 0; j < wCount; j++) {
          if (i === j) continue;
          if (sx >= wMinX[j] - 2 && sx <= wMaxX[j] + 2 && sy >= wMinY[j] - 2 && sy <= wMaxY[j] + 2) wOpenS[i] = 0;
          if (ex >= wMinX[j] - 2 && ex <= wMaxX[j] + 2 && ey >= wMinY[j] - 2 && ey <= wMaxY[j] + 2) wOpenE[i] = 0;
        }
      }

      // Per-cell local wall index for fast wall-sliding collision checks
      const cellWalls = new Array(numCells);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx0 = pad + c * cs - 42, cx1 = pad + (c + 1) * cs + 42;
          const cy0 = pad + r * cs - 42, cy1 = pad + (r + 1) * cs + 42;
          const tmp = [];
          for (let i = 0; i < wCount; i++) {
            if (wMaxX[i] >= cx0 && wMinX[i] <= cx1 && wMaxY[i] >= cy0 && wMinY[i] <= cy1) tmp.push(i);
          }
          cellWalls[r * cols + c] = new Int16Array(tmp);
        }
      }

      // Build cell graph & peel degree-1 nodes to distinguish loop cells (0) vs dead-end pockets (>=1)
      const hW = maze.hWalls, vW = maze.vWalls;
      const adj = new Array(numCells);
      const cellX = new Float64Array(numCells);
      const cellY = new Float64Array(numCells);
      const degree = new Int8Array(numCells);

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          cellX[idx] = pad + (c + 0.5) * cs;
          cellY[idx] = pad + (r + 0.5) * cs;
          const nbrs = [];
          if (r > 0 && !(hW && hW[r] && hW[r][c])) nbrs.push((r - 1) * cols + c);
          if (r < rows - 1 && !(hW && hW[r + 1] && hW[r + 1][c])) nbrs.push((r + 1) * cols + c);
          if (c > 0 && !(vW && vW[r] && vW[r][c])) nbrs.push(r * cols + (c - 1));
          if (c < cols - 1 && !(vW && vW[r] && vW[r][c + 1])) nbrs.push(r * cols + (c + 1));
          adj[idx] = nbrs;
          degree[idx] = nbrs.length;
        }
      }

      const remDeg = new Int8Array(degree);
      const deadEndDepth = new Int8Array(numCells);
      const peelQueue = [];
      for (let i = 0; i < numCells; i++) {
        if (remDeg[i] <= 1) { peelQueue.push(i); deadEndDepth[i] = 1; }
      }
      let pqHead = 0;
      while (pqHead < peelQueue.length) {
        const u = peelQueue[pqHead++];
        const nbrs = adj[u];
        for (let k = 0; k < nbrs.length; k++) {
          const v = nbrs[k];
          if (deadEndDepth[v] > 0) continue;
          remDeg[v]--;
          if (remDeg[v] <= 1) {
            deadEndDepth[v] = deadEndDepth[u] + 1;
            peelQueue.push(v);
          }
        }
      }
      if (peelQueue.length > 0 && peelQueue.length < numCells) {
        for (let i = peelQueue.length - 1; i >= 0; i--) {
          const u = peelQueue[i], nbrs = adj[u];
          let touchesLoop = false, best = 99;
          for (let k = 0; k < nbrs.length; k++) {
            const v = nbrs[k];
            if (deadEndDepth[v] === 0) { touchesLoop = true; break; }
            if (deadEndDepth[v] > 0 && deadEndDepth[v] < best) best = deadEndDepth[v];
          }
          deadEndDepth[u] = touchesLoop ? 1 : best < 99 ? best + 1 : 1;
        }
      }

      // Lightweight 50x50 cell distance table for fast tactical scoring
      const apspDist = new Int16Array(numCells * numCells);
      apspDist.fill(999);
      const bfsQ = new Int16Array(numCells);
      for (let src = 0; src < numCells; src++) {
        const base = src * numCells;
        apspDist[base + src] = 0;
        let qh = 0, qt = 0;
        bfsQ[qt++] = src;
        while (qh < qt) {
          const u = bfsQ[qh++], du = apspDist[base + u], nbrs = adj[u];
          for (let k = 0; k < nbrs.length; k++) {
            const v = nbrs[k];
            if (du + 1 < apspDist[base + v]) {
              apspDist[base + v] = du + 1;
              bfsQ[qt++] = v;
            }
          }
        }
      }

      mem.wCount = wCount;
      mem.wMinX = wMinX; mem.wMaxX = wMaxX;
      mem.wMinY = wMinY; mem.wMaxY = wMaxY;
      mem.wHoriz = wHoriz; mem.wCoord = wCoord;
      mem.wSMin = wSMin; mem.wSMax = wSMax;
      mem.wOpenS = wOpenS; mem.wOpenE = wOpenE;
      mem.cellWalls = cellWalls;
      mem.cellX = cellX; mem.cellY = cellY;
      mem.degree = degree; mem.deadEndDepth = deadEndDepth;
      mem.apspDist = apspDist; mem.numCells = numCells;

      mem.candMove = new Float64Array(44);
      mem.candAng = new Float64Array(44);
      mem.candStartStep = new Int8Array(44);
      mem.candStopStep = new Int8Array(44);
      mem.candIsAim = new Uint8Array(44);

      mem.enemyTrack = {};
      mem.posHist = [];
      mem.unstuckUntil = 0;
      mem.gatlingUntil = 0;
      mem.lastBankShotTime = -10;
      mem.cachedBank = null;
      mem.cachedLaser = null;
      mem.pathCache = null;
      mem.shieldUntil = 0;
      mem.prevHasShield = false;
      mem.scanPhase = 0;
      mem.frame = 0;
      mem.goalCell = -1;
      mem.lastMove = 0;
      mem.lastTurn = 0;
      mem.lastTargetAng = 0;
    }
    mem.lastTime = now;
    mem.frame = (mem.frame || 0) + 1;

    const wCount = mem.wCount;
    const wMinX = mem.wMinX, wMaxX = mem.wMaxX, wMinY = mem.wMinY, wMaxY = mem.wMaxY;
    const wHoriz = mem.wHoriz, wCoord = mem.wCoord, wSMin = mem.wSMin, wSMax = mem.wSMax;
    const wOpenS = mem.wOpenS, wOpenE = mem.wOpenE;
    const cellWalls = mem.cellWalls, cellX = mem.cellX, cellY = mem.cellY;
    const degree = mem.degree, deadEndDepth = mem.deadEndDepth;
    const apspDist = mem.apspDist, numCells = mem.numCells;

    const hasLOSFn = typeof helpers.hasLineOfSight === 'function';
    const hasRayFn = typeof helpers.raycast === 'function';
    const hasPathFn = typeof helpers.findPath === 'function';

    // =========================================================================
    // 2. Geometry, Wall-Sliding Kinematics & Built-In Helper Wrappers
    // =========================================================================
    function posToCell(x, y) {
      const c = clamp(((x - pad) / cs) | 0, 0, cols - 1);
      const r = clamp(((y - pad) / cs) | 0, 0, rows - 1);
      return r * cols + c;
    }

    let _rx = 0, _ry = 0, _rpush = 0;
    function resolveTankWallsFast(x, y, radius) {
      let nx = clamp(x, minPlayX, maxPlayX);
      let ny = clamp(y, minPlayY, maxPlayY);
      const req = WALL_HALF + radius, reqSq = req * req;
      const local = cellWalls[posToCell(nx, ny)];
      let push = 0;

      for (let pass = 0; pass < 2; pass++) {
        for (let idx = 0; idx < local.length; idx++) {
          const i = local[idx];
          const cx = clamp(nx, wMinX[i], wMaxX[i]);
          const cy = clamp(ny, wMinY[i], wMaxY[i]);
          const dx = nx - cx, dy = ny - cy;
          const dSq = dx * dx + dy * dy;
          if (dSq < reqSq) {
            if (dSq > 1e-6) {
              const d = Math.sqrt(dSq), pen = req - d;
              nx += (dx / d) * pen;
              ny += (dy / d) * pen;
              push += pen;
            } else if (wHoriz[i]) {
              ny = wCoord[i] + (ny >= wCoord[i] ? req : -req);
              push += req;
            } else {
              nx = wCoord[i] + (nx >= wCoord[i] ? req : -req);
              push += req;
            }
          }
        }
      }
      _rx = nx; _ry = ny; _rpush = push;
    }

    function hasClearCorridor(x1, y1, x2, y2, clearance) {
      const sMinX = Math.min(x1, x2) - clearance, sMaxX = Math.max(x1, x2) + clearance;
      const sMinY = Math.min(y1, y2) - clearance, sMaxY = Math.max(y1, y2) + clearance;
      for (let i = 0; i < wCount; i++) {
        if (wMaxX[i] < sMinX || wMinX[i] > sMaxX || wMaxY[i] < sMinY || wMinY[i] > sMaxY) continue;
        if (segIntersectsBox(x1, y1, x2, y2, wMinX[i] - clearance, wMaxX[i] + clearance, wMinY[i] - clearance, wMaxY[i] + clearance)) {
          return false;
        }
      }
      return true;
    }

    function hasTankCorridor(x1, y1, x2, y2, clearance) {
      const dx = x2 - x1, dy = y2 - y1;
      const dist = Math.hypot(dx, dy);
      if (dist < 4) return true;
      const startOff = Math.min(6, dist * 0.25);
      const sx = x1 + (dx / dist) * startOff, sy = y1 + (dy / dist) * startOff;
      return hasClearCorridor(x1, y1, x2, y2, WALL_HALF + TANK_R - 0.6) && hasClearCorridor(sx, sy, x2, y2, clearance);
    }

    function checkLOS(x1, y1, x2, y2) {
      return hasLOSFn ? helpers.hasLineOfSight(x1, y1, x2, y2) : hasClearCorridor(x1, y1, x2, y2, WALL_HALF);
    }

    // Cast projectile trajectory using helpers.raycast (with finite-radius fallback & cap check)
    function castProjectile(sx, sy, angle, speed, radius, maxBounces, maxDist) {
      const out = [];
      if (speed < 1e-3 || maxDist <= 0) return out;

      if (hasRayFn) {
        const raw = helpers.raycast(sx, sy, angle, clamp(maxBounces, 0, 4), clamp(maxDist, 1, 1200));
        if (Array.isArray(raw)) {
          let tCur = 0;
          for (let i = 0; i < raw.length; i++) {
            const r = raw[i];
            const dx = r.x2 - r.x1, dy = r.y2 - r.y1;
            const len = Math.hypot(dx, dy);
            if (len < 1e-5) continue;
            const dt = len / speed;
            // Detect if reflection point sits right next to an exposed wall end-cap
            let nearCap = false;
            if (i < raw.length - 1) {
              const local = cellWalls[posToCell(r.x2, r.y2)];
              for (let wIdx = 0; wIdx < local.length; wIdx++) {
                const wi = local[wIdx];
                if (wHoriz[wi]) {
                  if (Math.abs(r.y2 - wCoord[wi]) < WALL_HALF + radius + 3) {
                    if ((wOpenS[wi] && Math.abs(r.x2 - wSMin[wi]) < 10) || (wOpenE[wi] && Math.abs(r.x2 - wSMax[wi]) < 10)) nearCap = true;
                  }
                } else if (Math.abs(r.x2 - wCoord[wi]) < WALL_HALF + radius + 3) {
                  if ((wOpenS[wi] && Math.abs(r.y2 - wSMin[wi]) < 10) || (wOpenE[wi] && Math.abs(r.y2 - wSMax[wi]) < 10)) nearCap = true;
                }
              }
            }
            out.push({
              x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2,
              vx: (dx / len) * speed, vy: (dy / len) * speed,
              t0: tCur, t1: tCur + dt,
              bounceIdx: typeof r.bounceIndex === 'number' ? r.bounceIndex : i,
              nearCap
            });
            tCur += dt;
          }
          return out;
        }
      }

      // Fallback slab raycast if helpers.raycast is unavailable
      const ext = WALL_HALF + radius;
      let cx = sx, cy = sy, cvx = Math.cos(angle) * speed, cvy = Math.sin(angle) * speed;
      let tCur = 0, remT = maxDist / speed, lastW = -1;
      for (let b = 0; b <= maxBounces && remT > 1e-4; b++) {
        let bestT = remT, hitV = false, hitH = false, hitW = -1;
        for (let i = 0; i < wCount; i++) {
          if (i === lastW) continue;
          const xLo = wMinX[i] - ext, xHi = wMaxX[i] + ext, yLo = wMinY[i] - ext, yHi = wMaxY[i] + ext;
          let tx0 = -Infinity, tx1 = Infinity, ty0 = -Infinity, ty1 = Infinity;
          if (Math.abs(cvx) < 1e-8) { if (cx <= xLo || cx >= xHi) continue; }
          else { const a = (xLo - cx) / cvx, c = (xHi - cx) / cvx; tx0 = a < c ? a : c; tx1 = a > c ? a : c; }
          if (Math.abs(cvy) < 1e-8) { if (cy <= yLo || cy >= yHi) continue; }
          else { const a = (yLo - cy) / cvy, c = (yHi - cy) / cvy; ty0 = a < c ? a : c; ty1 = a > c ? a : c; }
          const te = tx0 > ty0 ? tx0 : ty0, tl = tx1 < ty1 ? tx1 : ty1;
          if (te <= tl && te >= 0 && te < bestT) {
            bestT = te; hitW = i;
            hitV = tx0 >= ty0 - 1e-4;
            hitH = ty0 >= tx0 - 1e-4;
          }
        }
        const nx = cx + cvx * bestT, ny = cy + cvy * bestT;
        out.push({ x1: cx, y1: cy, x2: nx, y2: ny, vx: cvx, vy: cvy, t0: tCur, t1: tCur + bestT, bounceIdx: b, nearCap: false });
        tCur += bestT; remT -= bestT;
        if (hitW < 0 || b === maxBounces) break;
        if (hitV) cvx = -cvx;
        if (hitH) cvy = -cvy;
        cx = nx + (cvx / speed) * 0.05; cy = ny + (cvy / speed) * 0.05;
        lastW = hitW;
      }
      return out;
    }

    // =========================================================================
    // 3. Persistent Trackers (Shield Timer, Stuck Detector, Enemy Smoothing)
    // =========================================================================
    if (me.hasShield && !mem.prevHasShield) mem.shieldUntil = now + 16.0;
    else if (!me.hasShield) mem.shieldUntil = 0;
    mem.prevHasShield = !!me.hasShield;

    mem.posHist.push({ t: now, x: me.x, y: me.y, mv: Math.abs(mem.lastMove || 0) });
    while (mem.posHist.length > 0 && now - mem.posHist[0].t > 0.5) mem.posHist.shift();
    if (mem.posHist.length >= 18 && now > mem.unstuckUntil) {
      const oldest = mem.posHist[0];
      let avgCmd = 0;
      for (let i = 0; i < mem.posHist.length; i++) avgCmd += mem.posHist[i].mv;
      avgCmd /= mem.posHist.length;
      if (avgCmd > 0.45 && Math.hypot(me.x - oldest.x, me.y - oldest.y) < 6.5) {
        mem.unstuckUntil = now + 0.34;
        mem.posHist.length = 0;
      }
    }

    const ownerAmmoUsed = {};
    let myFrag = null;
    const enemyFrags = [];
    const activeMissiles = [];

    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      if (!b) continue;
      if (b.type === 'standard' && b.ownerId) ownerAmmoUsed[b.ownerId] = (ownerAmmoUsed[b.ownerId] || 0) + 1;
      if (b.type === 'frag') {
        if (b.ownerId === me.id) myFrag = b;
        else enemyFrags.push(b);
      } else if (b.type === 'missile') {
        activeMissiles.push(b);
      }
    }

    // Update enemy kinematics and prune dead enemy entries to prevent any memory growth
    const nextTrack = {};
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      let tr = mem.enemyTrack[e.id];
      if (!tr) {
        tr = { svx: e.vx || 0, svy: e.vy || 0, pvx: e.vx || 0, pvy: e.vy || 0, jitter: 0 };
      } else {
        const dv = Math.hypot((e.vx || 0) - tr.pvx, (e.vy || 0) - tr.pvy);
        tr.jitter = clamp(tr.jitter * 0.86 + (dv > 35 ? 0.22 : 0), 0, 1);
        tr.svx = tr.svx * 0.35 + (e.vx || 0) * 0.65;
        tr.svy = tr.svy * 0.35 + (e.vy || 0) * 0.65;
        tr.pvx = e.vx || 0;
        tr.pvy = e.vy || 0;
      }
      nextTrack[e.id] = tr;
      e._svx = tr.svx;
      e._svy = tr.svy;
      e._leadScale = 1.0 - tr.jitter * 0.42;
      e._usedAmmo = ownerAmmoUsed[e.id] || 0;
      e._cell = posToCell(e.x, e.y);
      e._dist = Math.hypot(e.x - me.x, e.y - me.y);
      e._hasLOS = e._dist < 440 ? checkLOS(me.x, me.y, e.x, e.y) : false;
    }
    mem.enemyTrack = nextTrack;

    let _px = 0, _py = 0;
    function predictEnemyPosFast(e, t, leadMult) {
      if (t <= 0) { _px = e.x; _py = e.y; return; }
      const scale = (leadMult !== undefined ? leadMult : 1.0) * (e._leadScale || 1.0);
      const vx = e._svx * scale, vy = e._svy * scale;
      if (vx * vx + vy * vy < 4) { _px = e.x; _py = e.y; return; }
      const steps = Math.min(6, Math.max(1, Math.ceil(t / 0.14)));
      const dtStep = t / steps;
      let px = e.x, py = e.y;
      for (let s = 0; s < steps; s++) {
        resolveTankWallsFast(px + vx * dtStep, py + vy * dtStep, TANK_R);
        px = _rx; py = _ry;
      }
      _px = px; _py = py;
    }

    // =========================================================================
    // 4. Spatio-Temporal Hazard Prediction (Bullets, Missiles, Sightlines)
    // =========================================================================
    const hazardSegs = [];
    const myCell = posToCell(me.x, me.y);

    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      if (!b || b.type === 'missile') continue;
      const br = b.radius || STD_BULLET_R;
      const bSpeed = Math.hypot(b.vx, b.vy);
      if (bSpeed < 1) continue;

      const maxHorizon = Math.min(typeof b.lifeLeft === 'number' ? b.lifeLeft : 3.0, 1.75);
      if (maxHorizon <= 0) continue;
      const distToMe = Math.hypot(b.x - me.x, b.y - me.y);
      if (distToMe > bSpeed * maxHorizon + 145) continue;

      const isMine = b.ownerId === me.id;
      const immuneLeft = isMine && (b.bounces || 0) === 0 && (b.age || 0) < 0.14 ? 0.14 - (b.age || 0) : 0;
      const maxBounces = distToMe < 320 ? 2 : 1;
      const segs = castProjectile(b.x, b.y, Math.atan2(b.vy, b.vx), bSpeed, br, maxBounces, Math.min(1150, bSpeed * maxHorizon));
      const baseHitR = TANK_R + br - 0.5;

      for (let k = 0; k < segs.length; k++) {
        const s = segs[k];
        const effBounce = (b.bounces || 0) + k;
        let tStart = s.t0, xStart = s.x1, yStart = s.y1;
        if (effBounce === 0 && immuneLeft > 0) {
          if (s.t1 <= immuneLeft) continue;
          if (immuneLeft > tStart) {
            const dtSkip = immuneLeft - tStart;
            xStart += s.vx * dtSkip;
            yStart += s.vy * dtSkip;
            tStart = immuneLeft;
          }
        }
        const reachR = 114 + baseHitR + 22 + k * 3.5;
        if (ptSegDistSq(me.x, me.y, xStart, yStart, s.x2, s.y2) > reachR * reachR) continue;

        hazardSegs.push({
          x0: xStart, y0: yStart, vx: s.vx, vy: s.vy, t0: tStart, t1: s.t1,
          hitR: baseHitR + k * 2.2 + (s.nearCap ? 3.5 : 0),
          softR: baseHitR + 15 + k * 3.5,
          lethalWeight: 1.0
        });
      }
    }

    // Homing missiles (maintain safe distance from own missile well before 1.5s self-lock!)
    const threateningMissiles = [];
    for (let i = 0; i < activeMissiles.length; i++) {
      const m = activeMissiles[i];
      const isMine = m.ownerId === me.id;
      const age = m.age || 0;
      if (isMine && age < 0.35) continue;

      const myDist = Math.hypot(me.x - m.x, me.y - m.y);
      const mCell = posToCell(m.x, m.y);
      const weight = isMine && age < 1.35 ? clamp((age - 0.3) / 1.0, 0.35, 1.0) : 1.0;
      threateningMissiles.push({ m, cell: mCell, dist: myDist, weight });

      if (myDist < 320 && (!isMine || age >= 0.65)) {
        let dirX = me.x - m.x, dirY = me.y - m.y;
        if (!checkLOS(m.x, m.y, me.x, me.y) && hasPathFn) {
          const mPath = helpers.findPath(m.x, m.y, me.x, me.y);
          if (Array.isArray(mPath) && mPath.length > 1) {
            dirX = mPath[1].x - m.x;
            dirY = mPath[1].y - m.y;
          }
        }
        const dLen = Math.hypot(dirX, dirY) || 1;
        hazardSegs.push({
          x0: m.x, y0: m.y, vx: (dirX / dLen) * 175, vy: (dirY / dLen) * 175,
          t0: isMine && age < 1.48 ? Math.max(0, 1.48 - age) : 0,
          t1: Math.min(m.lifeLeft || 2.0, 0.92),
          hitR: TANK_R + (m.radius || 4.5) + 2.0,
          softR: TANK_R + 26,
          lethalWeight: weight
        });
      }
    }

    // Enemy laser sightlines & close armed enemy muzzle anticipation
    const enemyLaserSegs = [];
    const closeArmedEnemies = [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const armed = e._usedAmmo < 5 || !!e.powerup;
      if (armed && e._dist < 220 && e._hasLOS) closeArmedEnemies.push(e);

      if (e.powerup === 'laser' && hasRayFn) {
        const segs = helpers.raycast(e.x + Math.cos(e.angle) * BARREL_LEN, e.y + Math.sin(e.angle) * BARREL_LEN, e.angle, 2, 950);
        if (Array.isArray(segs)) {
          for (let k = 0; k < segs.length; k++) enemyLaserSegs.push(segs[k]);
        }
      } else if (armed && e._dist < 265 && e._hasLOS) {
        const aimErr = Math.abs(normAngle(e.angle - Math.atan2(me.y - e.y, me.x - e.x)));
        if (aimErr < 0.42) {
          const bSpeed = e.powerup === 'gatling' ? 305 : e.powerup === 'shotgun' ? 275 : BULLET_SPEED;
          hazardSegs.push({
            x0: e.x + Math.cos(e.angle) * BARREL_LEN,
            y0: e.y + Math.sin(e.angle) * BARREL_LEN,
            vx: Math.cos(e.angle) * bSpeed,
            vy: Math.sin(e.angle) * bSpeed,
            t0: Math.max(0.02, Math.max(0, aimErr - 0.1) / TURN_SPEED),
            t1: Math.min(0.85, (e._dist + 45) / bSpeed),
            hitR: e._dist < 85 && aimErr < 0.2 ? TANK_R + 1.5 : 0,
            softR: TANK_R + 15,
            lethalWeight: e._dist < 110 ? 0.55 : 0.25
          });
        }
      }
    }

    // =========================================================================
    // 5. Remote Frag Bomb Airburst Controller
    // =========================================================================
    let forceFragDetonate = false;
    let holdFireForFrag = false;

    if (myFrag) {
      holdFireForFrag = true;
      if ((myFrag.age || 0) >= 0.28 && enemies.length > 0) {
        const myDistToFrag = Math.hypot(me.x - myFrag.x, me.y - myFrag.y);
        const losSelf = checkLOS(myFrag.x, myFrag.y, me.x, me.y);
        const safeSelfDist = me.hasShield ? 58 : 148;
        const safeFromBounce = myDistToFrag > (me.hasShield ? 48 : 84);

        if ((!losSelf || myDistToFrag > safeSelfDist) && safeFromBounce) {
          for (let i = 0; i < enemies.length; i++) {
            const e = enemies[i];
            const dNow = Math.hypot(e.x - myFrag.x, e.y - myFrag.y);
            if (dNow > 130 || !checkLOS(myFrag.x, myFrag.y, e.x, e.y)) continue;
            const dNext = Math.hypot(
              e.x + (e.vx || 0) * DT - (myFrag.x + myFrag.vx * DT),
              e.y + (e.vy || 0) * DT - (myFrag.y + myFrag.vy * DT)
            );
            if (dNow <= 58 || (dNow <= 112 && dNext >= dNow - 0.25) || (dNow <= 125 && (myFrag.lifeLeft || 1) < 0.12)) {
              forceFragDetonate = true;
              break;
            }
          }
        }
      }
    }

    // =========================================================================
    // 6. Anti-Suicide Verifier & Offensive Aim / Bank-Shot Solver
    // =========================================================================
    function weaponValue(type) {
      if (type === 'laser') return 118;
      if (type === 'shotgun') return 92;
      if (type === 'gatling') return 88;
      if (type === 'missile') return 82;
      if (type === 'frag') return 78;
      return 0;
    }

    function verifyBulletAngleSafe(angle, projRadius, projSpeed, horizonSec, predVx, predVy) {
      const ca = Math.cos(angle), sa = Math.sin(angle);
      const reqMuzzle = WALL_HALF + projRadius + 2.3;
      if (!hasClearCorridor(me.x, me.y, me.x + ca * (BARREL_LEN + 6.5), me.y + sa * (BARREL_LEN + 6.5), reqMuzzle)) {
        return null;
      }

      const bx = me.x + ca * BARREL_LEN, by = me.y + sa * BARREL_LEN;
      const segs = castProjectile(bx, by, angle, projSpeed, projRadius, 2, Math.min(900, projSpeed * horizonSec));
      if (segs.length === 0) return null;
      if (segs[0].nearCap && segs[0].t1 * projSpeed < 95) return null;

      const pvx = predVx !== undefined ? predVx : me.vx || 0;
      const pvy = predVy !== undefined ? predVy : me.vy || 0;

      for (let k = 0; k < segs.length; k++) {
        const s = segs[k];
        if (s.bounceIdx < 1) continue;
        const safeR = s.t0 < 0.45 ? 27.5 : 23.0;
        if (ptSegDistSq(me.x, me.y, s.x1, s.y1, s.x2, s.y2) < safeR * safeR) return null;
        const tMid = Math.min(0.42, (s.t0 + s.t1) * 0.5);
        if (ptSegDistSq(me.x + pvx * tMid, me.y + pvy * tMid, s.x1, s.y1, s.x2, s.y2) < (safeR - 1.5) * (safeR - 1.5)) {
          return null;
        }
      }
      return segs;
    }

    function verifyGatlingSafe(angle, predVx, predVy) {
      return (
        verifyBulletAngleSafe(angle, 2.6, 305, 0.95, predVx, predVy) &&
        verifyBulletAngleSafe(angle - 0.13, 2.6, 305, 0.75, predVx, predVy) &&
        verifyBulletAngleSafe(angle + 0.13, 2.6, 305, 0.75, predVx, predVy)
      );
    }

    function isLaserSelfSafeAt(ox, oy, angle) {
      const ca = Math.cos(angle), sa = Math.sin(angle);
      if (!hasClearCorridor(ox, oy, ox + ca * 23, oy + sa * 23, WALL_HALF + 2.8)) return false;
      const bx = ox + ca * BARREL_LEN, by = oy + sa * BARREL_LEN;
      const segs = castProjectile(bx, by, angle, 950, 1.0, 3, 950);
      for (let k = 0; k < segs.length; k++) {
        const s = segs[k];
        if (s.bounceIdx >= 1 && ptSegDistSq(ox, oy, s.x1, s.y1, s.x2, s.y2) < 21.5 * 21.5) return false;
        if (k === 0 && s.nearCap && Math.hypot(s.x2 - s.x1, s.y2 - s.y1) < 75) return false;
      }
      return segs;
    }

    function evaluateLaserAt(ox, oy, angle) {
      const segs = isLaserSelfSafeAt(ox, oy, angle);
      if (!segs) return null;
      let hitScore = 0, minDist = 9999, minErrPx = 999, totalBefore = 0;
      for (let k = 0; k < segs.length; k++) {
        const rs = segs[k];
        const segLen = Math.hypot(rs.x2 - rs.x1, rs.y2 - rs.y1);
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          const dSq = ptSegDistSq(e.x, e.y, rs.x1, rs.y1, rs.x2, rs.y2);
          if (dSq <= 11.6 * 11.6) {
            const dErr = Math.sqrt(dSq);
            hitScore += e.hasShield ? 110 : 240;
            const dAlong = totalBefore + Math.hypot(e.x - rs.x1, e.y - rs.y1);
            if (dAlong < minDist) minDist = dAlong;
            if (dErr < minErrPx) minErrPx = dErr;
          }
        }
        totalBefore += segLen;
      }
      if (hitScore <= 0) return null;
      return { angle, score: hitScore - minErrPx * 2 - minDist * 0.03, instant: true };
    }

    let bestShot = null;
    let canFireRightNow = false;
    const activePower = me.powerup && (me.powerupCharges === undefined || me.powerupCharges > 0) ? me.powerup : null;
    const inGatlingBurst = now < mem.gatlingUntil;
    const triggerReady = now >= 0.35 && me.cooldown <= 0;

    if (enemies.length > 0 && !holdFireForFrag) {
      if (activePower === 'laser') {
        // Check current barrel angle + cached laser solution
        const curLaser = evaluateLaserAt(me.x, me.y, me.angle);
        if (curLaser && triggerReady) { bestShot = curLaser; canFireRightNow = true; }

        if (mem.cachedLaser && now - mem.cachedLaser.t < 0.08) {
          const reChk = evaluateLaserAt(me.x, me.y, mem.cachedLaser.angle);
          if (reChk && (!bestShot || reChk.score > bestShot.score)) bestShot = reChk;
        }

        // Direct 0-bounce & 1-bounce mirror candidates
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          const a0 = Math.atan2(e.y - me.y, e.x - me.x);
          const ev0 = evaluateLaserAt(me.x, me.y, a0);
          if (ev0 && (!bestShot || ev0.score - Math.abs(normAngle(a0 - me.angle)) * 35 > bestShot.score - Math.abs(normAngle(bestShot.angle - me.angle)) * 35)) {
            bestShot = ev0;
          }

          for (let wi = 0; wi < wCount; wi++) {
            let a1 = null;
            if (wHoriz[wi]) {
              const sMe = me.y - wCoord[wi], sEn = e.y - wCoord[wi];
              if (sMe * sEn <= 0) continue;
              const planeY = wCoord[wi] + (sMe > 0 ? WALL_HALF : -WALL_HALF);
              const imgY = 2 * planeY - e.y;
              if (Math.hypot(e.x - me.x, imgY - me.y) > 950) continue;
              const frac = (planeY - me.y) / (imgY - me.y);
              if (frac <= 0.02 || frac >= 0.98) continue;
              const hx = me.x + (e.x - me.x) * frac;
              if (hx >= wSMin[wi] + 6 && hx <= wSMax[wi] - 6) a1 = Math.atan2(imgY - me.y, e.x - me.x);
            } else {
              const sMe = me.x - wCoord[wi], sEn = e.x - wCoord[wi];
              if (sMe * sEn <= 0) continue;
              const planeX = wCoord[wi] + (sMe > 0 ? WALL_HALF : -WALL_HALF);
              const imgX = 2 * planeX - e.x;
              if (Math.hypot(imgX - me.x, e.y - me.y) > 950) continue;
              const frac = (planeX - me.x) / (imgX - me.x);
              if (frac <= 0.02 || frac >= 0.98) continue;
              const hy = me.y + (e.y - me.y) * frac;
              if (hy >= wSMin[wi] + 6 && hy <= wSMax[wi] - 6) a1 = Math.atan2(e.y - me.y, imgX - me.x);
            }
            if (a1 !== null) {
              const ev1 = evaluateLaserAt(me.x, me.y, a1);
              if (ev1 && (!bestShot || ev1.score - Math.abs(normAngle(a1 - me.angle)) * 35 > bestShot.score - Math.abs(normAngle(bestShot.angle - me.angle)) * 35)) {
                bestShot = ev1;
              }
            }
          }
        }

        // Throttled 24-ray 3-bounce scan with local fine refinement around near-hits
        const L_RAYS = 24;
        const pShift = ((mem.scanPhase++ % 3) * TWO_PI) / (L_RAYS * 3);
        for (let r = 0; r < L_RAYS; r++) {
          const ang = -PI + pShift + (r * TWO_PI) / L_RAYS;
          const bx = me.x + Math.cos(ang) * BARREL_LEN, by = me.y + Math.sin(ang) * BARREL_LEN;
          const segs = castProjectile(bx, by, ang, 950, 1.0, 3, 950);
          let nearEnemy = false;
          for (let k = 1; k < segs.length && !nearEnemy; k++) {
            const s = segs[k];
            for (let j = 0; j < enemies.length; j++) {
              if (ptSegDistSq(enemies[j].x, enemies[j].y, s.x1, s.y1, s.x2, s.y2) < 42 * 42) {
                nearEnemy = true;
                break;
              }
            }
          }
          if (nearEnemy) {
            for (let step = -3; step <= 3; step++) {
              const fineAng = normAngle(ang + step * 0.022);
              const evF = evaluateLaserAt(me.x, me.y, fineAng);
              if (evF && (!bestShot || evF.score > bestShot.score)) {
                bestShot = evF;
                mem.cachedLaser = { t: now, angle: fineAng };
              }
            }
          }
        }
      } else if (activePower === 'missile') {
        let bestTarget = null, bestCells = 999;
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          const dc = apspDist[myCell * numCells + e._cell];
          if (dc < bestCells || (dc === bestCells && e._dist < (bestTarget ? bestTarget._dist : 9999))) {
            bestCells = dc; bestTarget = e;
          }
        }
        if (bestTarget && bestCells <= 5) {
          let tx = bestTarget.x, ty = bestTarget.y;
          let cleanLaunch = hasClearCorridor(me.x, me.y, tx, ty, WALL_HALF + 7.5);
          if (!cleanLaunch && hasPathFn) {
            const mp = helpers.findPath(me.x, me.y, bestTarget.x, bestTarget.y);
            if (Array.isArray(mp) && mp.length > 1) {
              tx = mp[1].x; ty = mp[1].y;
              cleanLaunch = hasClearCorridor(me.x, me.y, tx, ty, WALL_HALF + 8.0);
            }
          }
          if (cleanLaunch) {
            const mAng = Math.atan2(ty - me.y, tx - me.x);
            if (hasClearCorridor(me.x, me.y, me.x + Math.cos(mAng) * 60, me.y + Math.sin(mAng) * 60, WALL_HALF + 8.0)) {
              bestShot = { angle: mAng, score: 155, tol: 0.2 };
              if (triggerReady && Math.abs(normAngle(me.angle - mAng)) <= 0.2 &&
                  hasClearCorridor(me.x, me.y, me.x + Math.cos(me.angle) * 60, me.y + Math.sin(me.angle) * 60, WALL_HALF + 8.0)) {
                canFireRightNow = true;
              }
            }
          }
        }
      } else if (activePower === 'shotgun') {
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (e._dist > 440) continue;
          let t = Math.max(0, e._dist - BARREL_LEN) / 275;
          predictEnemyPosFast(e, t, 0.9);
          t = Math.max(0, Math.hypot(_px - me.x, _py - me.y) - BARREL_LEN) / 275;
          predictEnemyPosFast(e, t, 0.9);
          const px = _px, py = _py;

          const ang = Math.atan2(py - me.y, px - me.x);
          if (hasClearCorridor(me.x, me.y, px, py, WALL_HALF + 3.0)) {
            const offsets = [-0.26, -0.13, 0, 0.13, 0.26];
            let safePellets = 0, centerSafe = false;
            for (let p = 0; p < 5; p++) {
              if (verifyBulletAngleSafe(ang + offsets[p], 3.0, 275, 0.75)) {
                safePellets++;
                if (p === 2) centerSafe = true;
              }
            }
            if (centerSafe && safePellets >= 4) {
              const sc = 205 - e._dist * 0.25 + (e.hasShield ? -25 : 25);
              const tol = clamp(0.16 + 14 / Math.max(45, e._dist), 0.12, 0.28);
              if (!bestShot || sc > bestShot.score) bestShot = { angle: ang, score: sc, tol };
            }
          }
        }
        if (bestShot && triggerReady && Math.abs(normAngle(me.angle - bestShot.angle)) <= bestShot.tol) {
          const offsets = [-0.26, -0.13, 0, 0.13, 0.26];
          let safeNow = 0;
          for (let p = 0; p < 5; p++) {
            if (verifyBulletAngleSafe(me.angle + offsets[p], 3.0, 275, 0.75)) safeNow++;
          }
          if (safeNow >= 4 && verifyBulletAngleSafe(me.angle, 3.0, 275, 0.75)) canFireRightNow = true;
        }
      } else if (activePower === 'frag') {
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (e._dist >= 88 && e._dist <= 350) {
            predictEnemyPosFast(e, (e._dist - BARREL_LEN) / 190, 0.8);
            const px = _px, py = _py;
            if (hasClearCorridor(me.x, me.y, px, py, WALL_HALF + 5.5)) {
              const ang = Math.atan2(py - me.y, px - me.x);
              if (verifyBulletAngleSafe(ang, 5.2, 190, 0.85)) {
                const sc = 175 - Math.abs(e._dist - 190) * 0.25;
                if (!bestShot || sc > bestShot.score) bestShot = { angle: ang, score: sc, tol: 0.14 };
              }
            }
          }
          // 1-bounce corner throw into enemy cover
          const ext = WALL_HALF + 5.2;
          for (let wi = 0; wi < wCount; wi++) {
            let imgX = e.x, imgY = e.y;
            if (wHoriz[wi]) {
              if ((me.y - wCoord[wi]) * (e.y - wCoord[wi]) <= 0) continue;
              imgY = 2 * (wCoord[wi] + (me.y > wCoord[wi] ? ext : -ext)) - e.y;
            } else {
              if ((me.x - wCoord[wi]) * (e.x - wCoord[wi]) <= 0) continue;
              imgX = 2 * (wCoord[wi] + (me.x > wCoord[wi] ? ext : -ext)) - e.x;
            }
            const totD = Math.hypot(imgX - me.x, imgY - me.y);
            if (totD < 115 || totD > 330) continue;
            const ang = Math.atan2(imgY - me.y, imgX - me.x);
            const segs = verifyBulletAngleSafe(ang, 5.2, 190, totD / 190 + 0.1);
            if (segs && segs.length >= 2) {
              const lastS = segs[segs.length - 1];
              if (Math.hypot(me.x - lastS.x2, me.y - lastS.y2) > 125 && ptSegDistSq(e.x, e.y, lastS.x1, lastS.y1, lastS.x2, lastS.y2) < 42 * 42) {
                const sc = 168 - totD * 0.15;
                if (!bestShot || sc > bestShot.score) bestShot = { angle: ang, score: sc, tol: 0.1 };
              }
            }
          }
        }
        if (bestShot && triggerReady && Math.abs(normAngle(me.angle - bestShot.angle)) <= bestShot.tol && verifyBulletAngleSafe(me.angle, 5.2, 190, 0.85)) {
          canFireRightNow = true;
        }
      } else {
        // Standard Cannon OR Gatling (with velocity-bracket fan & Bank-Shot sniper)
        const isGat = activePower === 'gatling' || inGatlingBurst;
        const pSpeed = isGat ? 305 : BULLET_SPEED;
        const pRad = isGat ? 2.6 : STD_BULLET_R;
        const ammo = typeof me.ammo === 'number' ? me.ammo : 5;

        if (isGat || ammo >= 1) {
          const suddenDeath = now > timeLimit - 22;
          for (let j = 0; j < enemies.length; j++) {
            const e = enemies[j];
            if (ammo === 1 && !isGat && !suddenDeath && e._dist > 155) continue;

            let coverFullLead = false, coverZeroLead = false;
            if (!isGat && e._dist > 80) {
              for (let bi = 0; bi < bullets.length; bi++) {
                const b = bullets[bi];
                if (b.ownerId !== me.id || b.type !== 'standard') continue;
                const bd = Math.hypot(e.x - b.x, e.y - b.y);
                if (bd < 290) {
                  const bt = bd / BULLET_SPEED;
                  const bxEnd = b.x + b.vx * (bt + 0.12), byEnd = b.y + b.vy * (bt + 0.12);
                  predictEnemyPosFast(e, bt, 1.0);
                  if (ptSegDistSq(_px, _py, b.x, b.y, bxEnd, byEnd) < 25 * 25) coverFullLead = true;
                  if (ptSegDistSq(e.x, e.y, b.x, b.y, bxEnd, byEnd) < 23 * 23) coverZeroLead = true;
                }
              }
            }

            if (coverFullLead && coverZeroLead && (ammo <= 2 || e._dist > 235)) continue;
            if (coverFullLead && !coverZeroLead && ammo <= 2 && e._dist > 175) continue;
            const lMult = !coverFullLead ? 1.0 : !coverZeroLead ? 0.0 : -0.55;

            let t = Math.max(0, e._dist - BARREL_LEN) / pSpeed;
            predictEnemyPosFast(e, t, lMult);
            for (let it = 0; it < 2; it++) {
              t = Math.max(0, Math.hypot(_px - me.x, _py - me.y) - BARREL_LEN) / pSpeed;
              predictEnemyPosFast(e, t, lMult);
            }
            const px = _px, py = _py;
            const shotDist = Math.hypot(px - me.x, py - me.y);
            if (shotDist > (isGat ? 480 : ammo === 2 ? 360 : 500)) continue;

            if (hasClearCorridor(me.x, me.y, px, py, WALL_HALF + pRad + 0.5)) {
              const ang = Math.atan2(py - me.y, px - me.x);
              const safeOk = isGat ? verifyGatlingSafe(ang) : !!verifyBulletAngleSafe(ang, pRad, pSpeed, Math.min(1.05, t + 0.55));
              if (safeOk) {
                const hitEffR = TANK_R + pRad - 0.5;
                const tol = isGat ? clamp(Math.atan2(hitEffR + 5, Math.max(40, shotDist)), 0.06, 0.2)
                                  : clamp(Math.atan2(hitEffR * 0.78, Math.max(35, shotDist)), 0.032, 0.22);
                const sc = (isGat ? 215 : 190) - shotDist * 0.18 + (e.hasShield ? -18 : 22) - (coverFullLead ? 10 : 0);
                const turnCost = Math.abs(normAngle(ang - me.angle)) * 28;
                if (!bestShot || sc - turnCost > bestShot.score - Math.abs(normAngle(bestShot.angle - me.angle)) * 28) {
                  bestShot = { angle: ang, score: sc, tol, direct: true };
                }
              }
            }
          }

          // 1~2 Bounce Bank-Shot Sniper (mirror solver + staggered raycast cache)
          const allowBank = (isGat || ammo >= 3 || (ammo === 2 && now > timeLimit - 32)) &&
                            (isGat || now - mem.lastBankShotTime >= (ammo >= 4 ? 0.32 : 0.5));

          if (allowBank && (!bestShot || bestShot.score < 168)) {
            const ext = WALL_HALF + pRad;
            for (let j = 0; j < enemies.length; j++) {
              const e = enemies[j];
              if (e._dist > 395) continue;
              const bMinX = Math.min(me.x, e.x) - 210, bMaxX = Math.max(me.x, e.x) + 210;
              const bMinY = Math.min(me.y, e.y) - 210, bMaxY = Math.max(me.y, e.y) + 210;

              for (let wi = 0; wi < wCount; wi++) {
                if (wMaxX[wi] < bMinX || wMinX[wi] > bMaxX || wMaxY[wi] < bMinY || wMinY[wi] > bMaxY) continue;
                const horiz = wHoriz[wi], wc = wCoord[wi];
                let planeCoord = 0;
                if (horiz) {
                  if ((me.y - wc) * (e.y - wc) <= 0) continue;
                  planeCoord = wc + (me.y > wc ? ext : -ext);
                  if (Math.abs(me.y - planeCoord) + Math.abs(e.y - planeCoord) > 440) continue;
                } else {
                  if ((me.x - wc) * (e.x - wc) <= 0) continue;
                  planeCoord = wc + (me.x > wc ? ext : -ext);
                  if (Math.abs(me.x - planeCoord) + Math.abs(e.x - planeCoord) > 440) continue;
                }

                _px = e.x; _py = e.y;
                let imgX = 0, imgY = 0, totD = 0;
                for (let it = 0; it < 2; it++) {
                  imgX = horiz ? _px : 2 * planeCoord - _px;
                  imgY = horiz ? 2 * planeCoord - _py : _py;
                  totD = Math.hypot(imgX - me.x, imgY - me.y);
                  predictEnemyPosFast(e, Math.max(0, totD - BARREL_LEN) / pSpeed, 0.82);
                }
                const predX = _px, predY = _py;
                imgX = horiz ? predX : 2 * planeCoord - predX;
                imgY = horiz ? 2 * planeCoord - predY : predY;
                totD = Math.hypot(imgX - me.x, imgY - me.y);
                if (totD > (ammo >= 4 ? 435 : 325) || totD < 55) continue;

                const denom = horiz ? imgY - me.y : imgX - me.x;
                if (Math.abs(denom) < 1e-4) continue;
                const frac = (planeCoord - (horiz ? me.y : me.x)) / denom;
                if (frac <= 0.04 || frac >= 0.96) continue;
                const hitAlong = horiz ? me.x + (imgX - me.x) * frac : me.y + (imgY - me.y) * frac;
                if (hitAlong < wSMin[wi] + (wOpenS[wi] ? 10.5 : 4.5) || hitAlong > wSMax[wi] - (wOpenE[wi] ? 10.5 : 4.5)) continue;

                const ang = Math.atan2(imgY - me.y, imgX - me.x);
                const tFlight = (totD - BARREL_LEN) / pSpeed;
                const segs = isGat ? (verifyGatlingSafe(ang) ? castProjectile(me.x + Math.cos(ang) * BARREL_LEN, me.y + Math.sin(ang) * BARREL_LEN, ang, pSpeed, pRad, 2, totD + 35) : null)
                                   : verifyBulletAngleSafe(ang, pRad, pSpeed, Math.max(0.95, tFlight + 0.15));
                if (!segs || segs.length < 2) continue;

                const s1 = segs[1];
                if (ptSegDistSq(predX, predY, s1.x1, s1.y1, s1.x2, s1.y2) <= 12.5 * 12.5) {
                  const tol = clamp(Math.atan2(10.5, totD), 0.026, 0.11);
                  const sc = 150 - totD * 0.16 + (e.hasShield ? -12 : 16);
                  const turnCost = Math.abs(normAngle(ang - me.angle)) * 30;
                  if (!bestShot || sc - turnCost > bestShot.score - Math.abs(normAngle(bestShot.angle - me.angle)) * 30) {
                    bestShot = { angle: ang, score: sc, tol, isBank: true };
                  }
                }
              }
            }

            // Staggered 12-ray/frame 2-bounce raycast bank-shot scan with cache
            if (ammo >= 4 && (!bestShot || bestShot.score < 128)) {
              if (mem.cachedBank && now - mem.cachedBank.t < 0.12) {
                if (verifyBulletAngleSafe(mem.cachedBank.angle, pRad, pSpeed, 1.05)) bestShot = mem.cachedBank.shot;
              }
              const RAYS_2B = 12;
              const pShift = ((mem.scanPhase++ % 3) * TWO_PI) / (RAYS_2B * 3);
              for (let r = 0; r < RAYS_2B; r++) {
                const ang = -PI + pShift + (r * TWO_PI) / RAYS_2B;
                const segs = verifyBulletAngleSafe(ang, pRad, pSpeed, 1.5);
                if (!segs || segs.length < 3 || segs[1].nearCap) continue;
                const s2 = segs[2];
                for (let j = 0; j < enemies.length; j++) {
                  const e = enemies[j];
                  const tMid = (s2.t0 + s2.t1) * 0.5;
                  predictEnemyPosFast(e, tMid, 0.7);
                  if (ptSegDistSq(_px, _py, s2.x1, s2.y1, s2.x2, s2.y2) <= 12.5 * 12.5) {
                    const sc = 126 - tMid * pSpeed * 0.13;
                    if (!bestShot || sc > bestShot.score) {
                      bestShot = { angle: ang, score: sc, tol: 0.035, isBank: true };
                      mem.cachedBank = { t: now, angle: ang, shot: bestShot };
                    }
                  }
                }
              }
            }
          }

          if (bestShot && triggerReady && !inGatlingBurst && Math.abs(normAngle(me.angle - bestShot.angle)) <= bestShot.tol) {
            const safeNow = isGat ? verifyGatlingSafe(me.angle) : !!verifyBulletAngleSafe(me.angle, pRad, pSpeed, 1.0);
            if (safeNow) canFireRightNow = true;
          }
        }
      }
    }

    // =========================================================================
    // 7. Tactical Cell Valuation, Powerup Game Theory & Cached Smooth Pathing
    // =========================================================================
    const aliveCount = enemies.length;
    const lateUrgency = clamp((now - (timeLimit - 42)) / 24, 0, 1);
    const suddenDeath = now > timeLimit - 22;
    const curWepVal = weaponValue(activePower);

    let idealEnemyCells = 2.6;
    if (suddenDeath && aliveCount > 0 && (activePower || (me.ammo || 0) >= 1)) {
      idealEnemyCells = 0.0;
    } else if (activePower === 'shotgun' || activePower === 'gatling') {
      idealEnemyCells = me.hasShield ? 1.3 : 1.9;
    } else if (activePower === 'laser') {
      idealEnemyCells = 2.6;
    } else if ((me.ammo || 0) === 0 && !activePower) {
      idealEnemyCells = 4.2;
    } else if (aliveCount >= 3 && lateUrgency < 0.05) {
      idealEnemyCells = 3.1;
    } else if (aliveCount === 1 || lateUrgency > 0.1) {
      const onlyEn = enemies[0];
      const shieldAdv = me.hasShield && onlyEn && !onlyEn.hasShield;
      idealEnemyCells = shieldAdv ? 1.35 : 2.15 - lateUrgency * 0.95;
    }

    const powerItems = [];
    for (let i = 0; i < powerups.length; i++) {
      const p = powerups[i];
      if (!p) continue;
      const pc = posToCell(p.x, p.y);
      const myD = apspDist[myCell * numCells + pc];
      let minEnD = 999;
      for (let j = 0; j < enemies.length; j++) {
        const ed = apspDist[enemies[j]._cell * numCells + pc];
        if (ed < minEnD) minEnD = ed;
      }

      let val = 0;
      if (p.type === 'shield') {
        if (!me.hasShield) val = 148;
        else val = mem.shieldUntil - now < 5.5 ? 95 : minEnD <= 3 ? 52 : 22;
      } else {
        const wv = weaponValue(p.type);
        if (!activePower) val = wv;
        else if (wv > curWepVal + 8) val = wv - curWepVal * 0.55;
        else if (wv < curWepVal - 5) val = -35;
        if (val > 0 && minEnD <= 3) val += 18;
      }
      if (val > 0 && myD > minEnD + 1 && minEnD <= 2) val *= 0.25;
      if (val > 0 && deadEndDepth[pc] > 0 && minEnD <= 3 + deadEndDepth[pc]) {
        val *= p.type === 'shield' && !me.hasShield && myD === 0 ? 0.7 : 0.12;
      }
      powerItems.push({ p, cell: pc, val });
    }

    let bestCell = myCell, bestCellScore = -1e9;
    const myBase = myCell * numCells;

    for (let c = 0; c < numCells; c++) {
      const myDistCells = apspDist[myBase + c];
      if (myDistCells >= 900) continue;

      let sc = 0;
      const cBase = c * numCells;
      const dDepth = deadEndDepth[c];
      if (dDepth === 0) sc += 26;
      else sc -= dDepth * (aliveCount > 0 || threateningMissiles.length > 0 ? 45 : 18);

      if (degree[c] === 3) sc += 6;
      else if (degree[c] === 4 && aliveCount >= 3) sc -= 10;

      if (aliveCount > 0) {
        let minECells = 999, losCount = 0;
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          const dc = apspDist[cBase + e._cell];
          if (dc < minECells) minECells = dc;
          if (dc <= 3 && checkLOS(cellX[c], cellY[c], cellX[e._cell], cellY[e._cell])) losCount++;
        }
        sc -= Math.abs(minECells - idealEnemyCells) * (16 + lateUrgency * 28);
        if (minECells === 0 && !suddenDeath && !(me.hasShield && activePower === 'shotgun')) sc -= 82;
        if (aliveCount >= 2 && losCount >= 2) {
          sc -= (losCount - 1) * (80 - lateUrgency * 40);
        } else if (losCount === 1 && (activePower || (me.ammo || 0) >= 2)) {
          if (lateUrgency > 0.1) sc += 18 + lateUrgency * 58;
          else if (minECells >= 2) sc += 14;
        }
      }

      for (let mIdx = 0; mIdx < threateningMissiles.length; mIdx++) {
        const tm = threateningMissiles[mIdx];
        const mcDist = apspDist[cBase + tm.cell];
        sc -= (225 * tm.weight) / (mcDist + 0.6);
        for (let j = 0; j < enemies.length; j++) {
          if (apspDist[enemies[j]._cell * numCells + tm.cell] < mcDist) { sc += 36 * tm.weight; break; }
        }
      }

      for (let pi = 0; pi < powerItems.length; pi++) {
        const item = powerItems[pi];
        if (item.val > 0) sc += (item.val * 1.65) / (1 + apspDist[cBase + item.cell] * 0.95);
        else if (item.val < 0 && c === item.cell) sc += item.val;
      }

      sc -= myDistCells * 8.5;
      if (c === mem.goalCell) sc += 11;
      if (sc > bestCellScore) { bestCellScore = sc; bestCell = c; }
    }
    mem.goalCell = bestCell;

    // Determine exact goal coordinates & extract smooth lookahead waypoint via throttled helpers.findPath
    let destX = cellX[bestCell], destY = cellY[bestCell];
    let directPickup = null;
    for (let pi = 0; pi < powerItems.length; pi++) {
      const item = powerItems[pi];
      if (item.val > 25 && (item.cell === bestCell || (item.cell === myCell && Math.hypot(item.p.x - me.x, item.p.y - me.y) < 95))) {
        if (!directPickup || item.val > directPickup.val) directPickup = item;
      }
    }
    if (directPickup) {
      destX = directPickup.p.x; destY = directPickup.p.y;
    } else if (suddenDeath && aliveCount > 0 && bestCell === enemies[0]._cell) {
      destX = enemies[0].x; destY = enemies[0].y;
    }

    let goalX = destX, goalY = destY;
    if (!hasTankCorridor(me.x, me.y, destX, destY, TANK_R + WALL_HALF + 2.0) && hasPathFn) {
      const pc = mem.pathCache;
      let wps = null;
      if (pc && pc.goalCell === bestCell && mem.frame - pc.frame < 6 && Math.hypot(me.x - pc.sx, me.y - pc.sy) < 36) {
        wps = pc.wps;
      } else {
        wps = helpers.findPath(me.x, me.y, destX, destY);
        mem.pathCache = { goalCell: bestCell, frame: mem.frame, sx: me.x, sy: me.y, wps };
      }
      if (Array.isArray(wps) && wps.length > 0) {
        // Build dense doorway + cell waypoint chain for smooth corner tangent cutting
        const chainX = [], chainY = [];
        for (let k = 0; k < Math.min(wps.length, 5); k++) {
          if (k > 0) {
            chainX.push((wps[k - 1].x + wps[k].x) * 0.5);
            chainY.push((wps[k - 1].y + wps[k].y) * 0.5);
          }
          chainX.push(wps[k].x);
          chainY.push(wps[k].y);
        }
        goalX = wps.length > 1 ? wps[1].x : wps[0].x;
        goalY = wps.length > 1 ? wps[1].y : wps[0].y;
        for (let k = chainX.length - 1; k >= 0; k--) {
          if (Math.hypot(chainX[k] - me.x, chainY[k] - me.y) > 14 &&
              hasTankCorridor(me.x, me.y, chainX[k], chainY[k], TANK_R + WALL_HALF + 2.2)) {
            goalX = chainX[k]; goalY = chainY[k];
            break;
          }
        }
      }
    }

    // =========================================================================
    // 8. Kinematic Trajectory Rollout (Continuous-CPA & Time-to-First-Impact)
    // =========================================================================
    const navAngle = Math.atan2(goalY - me.y, goalX - me.x);
    const goalDist = Math.hypot(goalX - me.x, goalY - me.y);

    const candMove = mem.candMove, candAng = mem.candAng;
    const candStartStep = mem.candStartStep, candStopStep = mem.candStopStep, candIsAim = mem.candIsAim;
    let numCands = 0;

    function addCand(mv, tang, startStep, stopStep, isAim) {
      candMove[numCands] = mv;
      candAng[numCands] = tang;
      candStartStep[numCands] = startStep;
      candStopStep[numCands] = stopStep;
      candIsAim[numCands] = isAim ? 1 : 0;
      numCands++;
    }

    const aimTurnTime = bestShot ? Math.abs(normAngle(bestShot.angle - me.angle)) / TURN_SPEED : 99;
    const gunReadyIn = Math.max(0, me.cooldown || 0, 0.35 - now);
    const worthAimingNow = !!bestShot && (inGatlingBurst || bestShot.instant || gunReadyIn <= aimTurnTime + 0.14 || (bestShot.direct && gunReadyIn <= 0.28));

    addCand(0, me.angle, 99, 99, false);
    if (worthAimingNow) {
      addCand(0, bestShot.angle, 99, 99, true);
      addCand(1, bestShot.angle, 0, 99, true);
      addCand(-1, bestShot.angle, 0, 99, true);
    }
    addCand(1, navAngle, 0, 99, false);
    addCand(-1, normAngle(navAngle + PI), 0, 99, false);

    const isUnstuck = now < mem.unstuckUntil;
    const hasLocalHazards = hazardSegs.length > 0 || closeArmedEnemies.length > 0 || enemyLaserSegs.length > 0 || enemyFrags.length > 0 || isUnstuck;

    if (hasLocalHazards) {
      for (let k = 0; k < 12; k++) {
        const h = -PI + (k * TWO_PI) / 12;
        addCand(1, h, 0, 99, false);
        addCand(-1, h, 0, 99, false);
      }
      if (hazardSegs.length > 0) {
        addCand(1, me.angle, 0, 7, false);
        addCand(-1, me.angle, 0, 7, false);
        for (let q = 0; q < 4; q++) {
          const wa = -PI + (q * TWO_PI) / 4;
          addCand(1, wa, 4, 99, false);
          addCand(1, wa, 0, 8, false);
        }
      }
    } else {
      for (let k = 0; k < 4; k++) addCand(1, -PI + (k * TWO_PI) / 4, 0, 99, false);
    }

    const ROLLOUT_STEPS = hasLocalHazards ? 19 : 9;
    const FINE_DT = 0.046;

    let bestMove0 = 0, bestTurn0 = 0, bestTargetAng = me.angle;
    let bestEndVx = 0, bestEndVy = 0, bestPrimScore = -1e15;

    for (let ci = 0; ci < numCands; ci++) {
      const cMoveBase = candMove[ci], cTargetAng = candAng[ci];
      const cStart = candStartStep[ci], cStop = candStopStep[ci], cIsAim = candIsAim[ci];

      let x = me.x, y = me.y, ang = me.angle, t0 = 0;
      let diff0 = normAngle(cTargetAng - ang);
      if (Math.abs(diff0) > 2.96 && mem.lastTurn !== 0) {
        diff0 = mem.lastTurn > 0 ? Math.abs(diff0) : -Math.abs(diff0);
      }
      const turn0 = clamp(diff0 / (TURN_SPEED * DT), -1, 1);
      const move0 = cStart === 0 ? cMoveBase : 0;

      let softDangerCost = 0, firstLethalTime = 999, firstLethalPen = 0;
      let wallPushSum = 0, gatlingWallRisk = 0;

      for (let step = 0; step < ROLLOUT_STEPS; step++) {
        const dtStep = step === 0 ? DT : FINE_DT;
        const t1 = t0 + dtStep;
        const prevX = x, prevY = y;

        if (step === 0) {
          ang = normAngle(ang + turn0 * TURN_SPEED * dtStep);
        } else {
          const dAng = normAngle(cTargetAng - ang), maxRot = TURN_SPEED * dtStep;
          ang = normAngle(ang + clamp(dAng, -maxRot, maxRot));
        }

        const stepMove = step >= cStart && step < cStop ? cMoveBase : 0;
        const spd = stepMove > 0 ? stepMove * TANK_SPEED : stepMove * REV_SPEED;
        if (spd !== 0) {
          resolveTankWallsFast(x + Math.cos(ang) * spd * dtStep, y + Math.sin(ang) * spd * dtStep, TANK_R);
          x = _rx; y = _ry; wallPushSum += _rpush;
        }

        const tvx = (x - prevX) / dtStep, tvy = (y - prevY) / dtStep;

        for (let hi = 0; hi < hazardSegs.length; hi++) {
          const hs = hazardSegs[hi];
          if (hs.t1 <= t0 || hs.t0 >= t1) continue;
          const ov0 = t0 > hs.t0 ? t0 : hs.t0;
          const ov1 = t1 < hs.t1 ? t1 : hs.t1;
          const dur = ov1 - ov0;
          if (dur <= 0) continue;

          const tx0 = prevX + tvx * (ov0 - t0), ty0 = prevY + tvy * (ov0 - t0);
          const bx0 = hs.x0 + hs.vx * (ov0 - hs.t0), by0 = hs.y0 + hs.vy * (ov0 - hs.t0);
          const rx = tx0 - bx0, ry = ty0 - by0;
          const rvx = tvx - hs.vx, rvy = tvy - hs.vy;
          const rvSq = rvx * rvx + rvy * rvy;
          const tau = rvSq > 1e-6 ? clamp(-(rx * rvx + ry * rvy) / rvSq, 0, dur) : 0;
          const dx = rx + rvx * tau, dy = ry + rvy * tau;
          const dSq = dx * dx + dy * dy;

          if (dSq < hs.softR * hs.softR) {
            const d = Math.sqrt(dSq);
            const hitThresh = hs.hitR + 2.2;
            if (hs.hitR > 0 && d < hitThresh) {
              const tHit = ov0 + tau, pen = hitThresh - d;
              if (hs.lethalWeight >= 0.9) {
                if (tHit < firstLethalTime - 0.015) {
                  firstLethalTime = tHit; firstLethalPen = pen;
                } else if (Math.abs(tHit - firstLethalTime) <= 0.015 && pen > firstLethalPen) {
                  firstLethalPen = pen;
                }
              } else {
                softDangerCost += (4500 * hs.lethalWeight * (1.2 - tHit * 0.6) + pen * 400) * dtStep * 15;
              }
            } else {
              const pen = hs.softR - d;
              softDangerCost += ((pen * pen * 32 * dtStep) / (0.12 + ov0)) * hs.lethalWeight;
            }
          }
        }

        if (step < 8 && !suddenDeath && closeArmedEnemies.length > 0 && !(me.hasShield && activePower === 'shotgun')) {
          for (let ei = 0; ei < closeArmedEnemies.length; ei++) {
            const ce = closeArmedEnemies[ei];
            const ex = ce.x + ce._svx * t1 * 0.6, ey = ce.y + ce._svy * t1 * 0.6;
            const dSq = (x - ex) * (x - ex) + (y - ey) * (y - ey);
            if (dSq < 88 * 88) {
              const d = Math.sqrt(dSq);
              softDangerCost += (88 - d) * (d < 52 ? 420 : 55) * dtStep * 18;
            }
          }
        }

        if (inGatlingBurst && step < 6) {
          if (!hasClearCorridor(x, y, x + Math.cos(ang) * 26, y + Math.sin(ang) * 26, WALL_HALF + 4.5)) {
            gatlingWallRisk += 4500 / (step + 1);
          }
        }

        if (enemyLaserSegs.length > 0 && step < 8) {
          for (let li = 0; li < enemyLaserSegs.length; li++) {
            const ls = enemyLaserSegs[li];
            const ldSq = ptSegDistSq(x, y, ls.x1, ls.y1, ls.x2, ls.y2);
            if (ldSq < 25 * 25) softDangerCost += (25 - Math.sqrt(ldSq)) * 450 * dtStep * 18;
          }
        }

        t0 = t1;
      }

      let dangerCost = softDangerCost;
      if (firstLethalTime < 900) {
        dangerCost += (2.5 - firstLethalTime) * 1e8 + firstLethalPen * 2e5;
      }

      for (let hi = 0; hi < hazardSegs.length; hi++) {
        const hs = hazardSegs[hi];
        if (hs.t1 <= t0 || hs.hitR <= 0) continue;
        const ts = t0 > hs.t0 ? t0 : hs.t0;
        const ax = hs.x0 + hs.vx * (ts - hs.t0), ay = hs.y0 + hs.vy * (ts - hs.t0);
        const bx = hs.x0 + hs.vx * (hs.t1 - hs.t0), by = hs.y0 + hs.vy * (hs.t1 - hs.t0);
        const dSq = ptSegDistSq(x, y, ax, ay, bx, by);
        const endSafeR = hs.hitR + 12;
        if (dSq < endSafeR * endSafeR) {
          const d = Math.sqrt(dSq);
          dangerCost += (endSafeR - d) * (d < hs.hitR ? 6500 : 210);
        }
      }

      for (let fi = 0; fi < enemyFrags.length; fi++) {
        const ef = enemyFrags[fi];
        const fx = ef.x + ef.vx * 0.25, fy = ef.y + ef.vy * 0.25;
        const fd = Math.hypot(x - fx, y - fy);
        if (fd < 138 && checkLOS(x, y, fx, fy)) dangerCost += (138 - fd) * 62;
      }
      if (myFrag && (myFrag.lifeLeft || 2) < 0.75) {
        const fd = Math.hypot(x - myFrag.x, y - myFrag.y);
        if (fd < 130 && checkLOS(x, y, myFrag.x, myFrag.y)) dangerCost += (130 - fd) * 58;
      }

      if (curWepVal >= 90) {
        for (let pi = 0; pi < powerItems.length; pi++) {
          const item = powerItems[pi];
          if (item.val < 0 && Math.hypot(x - item.p.x, y - item.p.y) < 31) dangerCost += 260;
        }
      }

      const progress = goalDist - Math.hypot(goalX - x, goalY - y);
      const endCell = posToCell(x, y);
      const endDeadPenalty = deadEndDepth[endCell] > 0 && (hazardSegs.length > 0 || aliveCount > 0) ? deadEndDepth[endCell] * 18 : 0;
      let navReward = progress * (goalDist > 24 ? 1.65 : 0.5) - wallPushSum * 4.2 - endDeadPenalty;
      if (isUnstuck) navReward += Math.hypot(x - me.x, y - me.y) * 4.5 - wallPushSum * 7.5;

      let aimReward = 0;
      if (worthAimingNow && !isUnstuck && wallPushSum < 8.0) {
        const nextAng = normAngle(me.angle + turn0 * TURN_SPEED * DT);
        const remAngErr = Math.abs(normAngle(bestShot.angle - nextAng));
        const maxUrgency = bestShot.instant ? 240 : bestShot.direct ? clamp(bestShot.score * 0.72, 55, 145) : 78;
        aimReward = maxUrgency * (1 - remAngErr / PI);
        if (cIsAim && remAngErr < (bestShot.tol || 0.08)) aimReward += 30;
      }

      let smoothBonus = 0;
      if (move0 === mem.lastMove) smoothBonus += 9.5;
      else if (move0 * mem.lastMove < 0) smoothBonus -= 8.5;
      if (Math.abs(normAngle(cTargetAng - mem.lastTargetAng)) < 0.35) smoothBonus += 6.0;

      const totalScore = navReward + aimReward + smoothBonus - dangerCost - gatlingWallRisk;
      if (totalScore > bestPrimScore) {
        bestPrimScore = totalScore;
        bestMove0 = move0;
        bestTurn0 = turn0;
        bestTargetAng = cTargetAng;
        bestEndVx = (x - me.x) / 0.85;
        bestEndVy = (y - me.y) / 0.85;
      }
    }

    const outMove = clamp(bestMove0, -1, 1);
    let outTurn = clamp(bestTurn0, -1, 1);
    let outFire = false;

    // =========================================================================
    // 9. Pre/Post-Step Dual Trigger Verification & 1.8s Grace Period Ceasefire
    // =========================================================================
    if (enemies.length === 0 || now < 0.35) {
      outFire = false;
    } else if (holdFireForFrag) {
      outFire = forceFragDetonate;
    } else if (me.cooldown <= 0 && bestShot) {
      const postAng = normAngle(me.angle + outTurn * TURN_SPEED * DT);
      const stepSpd = outMove >= 0 ? outMove * TANK_SPEED : outMove * REV_SPEED;
      resolveTankWallsFast(me.x + Math.cos(postAng) * stepSpd * DT, me.y + Math.sin(postAng) * stepSpd * DT, TANK_R);
      const postX = _rx, postY = _ry;

      if (activePower === 'laser') {
        const snapTurn = clamp(normAngle(bestShot.angle - me.angle) / (TURN_SPEED * DT), -1, 1);
        const snapAng = normAngle(me.angle + snapTurn * TURN_SPEED * DT);
        if (Math.abs(snapTurn - outTurn) < 0.45 && isLaserSelfSafeAt(me.x, me.y, me.angle) && evaluateLaserAt(postX, postY, snapAng)) {
          outTurn = snapTurn;
          outFire = true;
        } else if (isLaserSelfSafeAt(me.x, me.y, me.angle) && isLaserSelfSafeAt(postX, postY, postAng) &&
                   (evaluateLaserAt(postX, postY, postAng) || (Math.abs(outTurn) < 0.05 && evaluateLaserAt(me.x, me.y, me.angle)))) {
          outFire = true;
        }
      } else {
        const tol = bestShot.tol || 0.08;
        const alignedPre = Math.abs(normAngle(me.angle - bestShot.angle)) <= tol;
        const alignedPost = Math.abs(normAngle(postAng - bestShot.angle)) <= tol;

        if ((canFireRightNow || alignedPost) && (alignedPre || alignedPost)) {
          if (activePower === 'missile') {
            outFire =
              hasClearCorridor(me.x, me.y, me.x + Math.cos(me.angle) * 58, me.y + Math.sin(me.angle) * 58, WALL_HALF + 7.5) &&
              hasClearCorridor(postX, postY, postX + Math.cos(postAng) * 58, postY + Math.sin(postAng) * 58, WALL_HALF + 7.5);
          } else if (activePower === 'shotgun') {
            outFire =
              !!verifyBulletAngleSafe(me.angle, 3.0, 275, 0.75, bestEndVx, bestEndVy) &&
              !!verifyBulletAngleSafe(postAng, 3.0, 275, 0.75, bestEndVx, bestEndVy);
          } else if (activePower === 'frag') {
            outFire =
              !!verifyBulletAngleSafe(me.angle, 5.2, 190, 0.85, bestEndVx, bestEndVy) &&
              !!verifyBulletAngleSafe(postAng, 5.2, 190, 0.85, bestEndVx, bestEndVy);
          } else if (activePower === 'gatling') {
            if (verifyGatlingSafe(me.angle, bestEndVx, bestEndVy) && verifyGatlingSafe(postAng, bestEndVx, bestEndVy)) {
              outFire = true;
              mem.gatlingUntil = now + 0.65;
            }
          } else {
            if (verifyBulletAngleSafe(me.angle, STD_BULLET_R, BULLET_SPEED, 1.05, bestEndVx, bestEndVy) &&
                verifyBulletAngleSafe(postAng, STD_BULLET_R, BULLET_SPEED, 1.05, bestEndVx, bestEndVy)) {
              outFire = true;
              if (bestShot.isBank) mem.lastBankShotTime = now;
            }
          }
        }
      }
    }

    mem.lastMove = outMove;
    mem.lastTurn = outTurn;
    mem.lastTargetAng = bestTargetAng;

    return {
      move: Number.isFinite(outMove) ? outMove : 0,
      turn: Number.isFinite(outTurn) ? outTurn : 0,
      fire: Boolean(outFire)
    };
  } catch (_err) {
    return { move: 0, turn: 0, fire: false };
  }
}
