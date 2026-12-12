function decide(state) {
  if (!state || !state.me || !state.me.alive) {
    return { move: 0, turn: 0, fire: false };
  }

  const me = state.me;
  const enemies = Array.isArray(state.enemies) ? state.enemies : [];
  const bullets = Array.isArray(state.bullets) ? state.bullets : [];
  const powerups = Array.isArray(state.powerups) ? state.powerups : [];
  const maze = state.maze || {};
  const helpers = state.helpers || {};
  const mem = state.memory || {};
  const C = state.constants || {};

  const DT = 1 / 60;
  const PI = Math.PI;
  const TWO_PI = PI * 2;
  const WALL_HALF = 3;
  const BARREL_LEN = 18;
  const TANK_R = C.tankRadius || 13;
  const TANK_WALL_R = TANK_R + WALL_HALF; // 16
  const FWD_SPEED = C.tankSpeed || 118;
  const REV_SPEED = C.reverseSpeed || 78;
  const TURN_SPEED = C.turnSpeed || 3.4;
  const BULLET_SPEED = C.bulletSpeed || 245;
  const BULLET_R = C.bulletRadius || 3.5;
  const MAX_AMMO = C.maxAmmo || 5;

  const cols = maze.cols || 10;
  const rows = maze.rows || 5;
  const cellSize = maze.cellSize || 96;
  const pad = maze.pad != null ? maze.pad : 16;
  const arenaW = maze.width || cols * cellSize;
  const arenaH = maze.height || rows * cellSize;
  const time = state.time || 0;
  const timeLimit = state.timeLimit || 120;

  const hasLOS = typeof helpers.hasLineOfSight === 'function'
    ? helpers.hasLineOfSight
    : () => false;
  const findPathFn = typeof helpers.findPath === 'function'
    ? helpers.findPath
    : () => [];
  const raycastFn = typeof helpers.raycast === 'function'
    ? helpers.raycast
    : () => [];

  // =========================================================
  // 1. Math & Geometry Helpers
  // =========================================================
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function wrapAngle(a) {
    a = (a + PI) % TWO_PI;
    if (a < 0) a += TWO_PI;
    return a - PI;
  }

  function dist2(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    return dx * dx + dy * dy;
  }

  function segPointInfo(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    let t = 0;
    if (l2 > 1e-9) {
      t = ((px - x1) * dx + (py - y1) * dy) / l2;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }
    const cx = x1 + dx * t;
    const cy = y1 + dy * t;
    const ex = px - cx;
    const ey = py - cy;
    return { d2: ex * ex + ey * ey, t, cx, cy };
  }

  function segPointDist2(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    let t = 0;
    if (l2 > 1e-9) {
      t = ((px - x1) * dx + (py - y1) * dy) / l2;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }
    const ex = px - (x1 + dx * t);
    const ey = py - (y1 + dy * t);
    return ex * ex + ey * ey;
  }

  // Exact relative-velocity Closest Point of Approach squared distance on [0, dur]
  function relCPA2(rx, ry, rvx, rvy, dur) {
    const v2 = rvx * rvx + rvy * rvy;
    let tau = 0;
    if (v2 > 1e-9) {
      tau = -(rx * rvx + ry * rvy) / v2;
      if (tau < 0) tau = 0;
      else if (tau > dur) tau = dur;
    }
    const dx = rx + rvx * tau;
    const dy = ry + rvy * tau;
    return dx * dx + dy * dy;
  }

  function cellCol(x) {
    return clamp(Math.floor((x - pad) / cellSize), 0, cols - 1);
  }

  function cellRow(y) {
    return clamp(Math.floor((y - pad) / cellSize), 0, rows - 1);
  }

  function cellIdx(x, y) {
    return cellRow(y) * cols + cellCol(x);
  }

  // =========================================================
  // 2. Per-Match Memory & Spatial Wall Grid Initialization
  // =========================================================
  const rawWalls = Array.isArray(maze.walls) ? maze.walls : [];
  if (
    !mem.init ||
    time < (mem.lastTime || 0) - 0.5 ||
    mem.wallCount !== rawWalls.length ||
    mem.cols !== cols ||
    mem.rows !== rows
  ) {
    const walls = [];
    if (rawWalls.length > 0) {
      for (let i = 0; i < rawWalls.length; i++) {
        const w = rawWalls[i];
        walls.push({ x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 });
      }
    } else if (Array.isArray(maze.hWalls) && Array.isArray(maze.vWalls)) {
      for (let r = 0; r <= rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (maze.hWalls[r] && maze.hWalls[r][c]) {
            const y = pad + r * cellSize;
            walls.push({ x1: pad + c * cellSize, y1: y, x2: pad + (c + 1) * cellSize, y2: y });
          }
        }
      }
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c <= cols; c++) {
          if (maze.vWalls[r] && maze.vWalls[r][c]) {
            const x = pad + c * cellSize;
            walls.push({ x1: x, y1: pad + r * cellSize, x2: x, y2: pad + (r + 1) * cellSize });
          }
        }
      }
    }

    // Build spatial wall buckets expanded by 36px so any point in a cell sees all nearby walls in O(1)
    const gridCount = cols * rows;
    const wallGrid = new Array(gridCount);
    for (let i = 0; i < gridCount; i++) wallGrid[i] = [];
    const EXPAND = 36;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      const minX = Math.min(w.x1, w.x2) - EXPAND;
      const maxX = Math.max(w.x1, w.x2) + EXPAND;
      const minY = Math.min(w.y1, w.y2) - EXPAND;
      const maxY = Math.max(w.y1, w.y2) + EXPAND;
      const c0 = clamp(Math.floor((minX - pad) / cellSize), 0, cols - 1);
      const c1 = clamp(Math.floor((maxX - pad) / cellSize), 0, cols - 1);
      const r0 = clamp(Math.floor((minY - pad) / cellSize), 0, rows - 1);
      const r1 = clamp(Math.floor((maxY - pad) / cellSize), 0, rows - 1);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          wallGrid[r * cols + c].push(w);
        }
      }
    }

    // Precompute cell open-neighbor degree (1 = dead end, 3-4 = strong junction)
    const cellDegree = new Array(gridCount).fill(2);
    const hasHW = Array.isArray(maze.hWalls);
    const hasVW = Array.isArray(maze.vWalls);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let deg = 0;
        if (hasHW && hasVW) {
          if (r > 0 && !(maze.hWalls[r] && maze.hWalls[r][c])) deg++;
          if (r < rows - 1 && !(maze.hWalls[r + 1] && maze.hWalls[r + 1][c])) deg++;
          if (c > 0 && !(maze.vWalls[r] && maze.vWalls[r][c])) deg++;
          if (c < cols - 1 && !(maze.vWalls[r] && maze.vWalls[r][c + 1])) deg++;
        } else {
          const cx = pad + (c + 0.5) * cellSize;
          const cy = pad + (r + 0.5) * cellSize;
          if (r > 0 && hasLOS(cx, cy, cx, cy - cellSize)) deg++;
          if (r < rows - 1 && hasLOS(cx, cy, cx, cy + cellSize)) deg++;
          if (c > 0 && hasLOS(cx, cy, cx - cellSize, cy)) deg++;
          if (c < cols - 1 && hasLOS(cx, cy, cx + cellSize, cy)) deg++;
        }
        cellDegree[r * cols + c] = deg;
      }
    }

    mem.init = true;
    mem.cols = cols;
    mem.rows = rows;
    mem.wallCount = rawWalls.length;
    mem.walls = walls;
    mem.wallGrid = wallGrid;
    mem.cellDegree = cellDegree;
    mem.frame = 0;
    mem.enemyTrack = {};
    mem.posHist = [];
    mem.pathCache = null;
    mem.sweepCursor = 0;
    mem.laserCursor = 0;
    mem.bestShotCache = null;
    mem.lastFireTime = -10;
    mem.lastShieldShotTime = -10;
    mem.gatlingEndTime = -10;
    mem.lastMove = 0;
    mem.lastTurn = 0;
    mem.unstuckTimer = 0;
    mem.unstuckMove = -1;
    mem.unstuckTurn = 1;
    mem.lastEnemyCount = enemies.length;
  }

  mem.frame++;
  mem.lastTime = time;
  const wallGrid = mem.wallGrid;
  const cellDegree = mem.cellDegree;

  // =========================================================
  // 3. Wall Collision, Muzzle Safety & Physics Simulation
  // =========================================================
  function getLocalWalls(x, y) {
    return wallGrid[cellIdx(x, y)] || mem.walls;
  }

  function minWallDist(x, y) {
    let minD2 = Math.min(
      (x - pad) * (x - pad),
      (pad + arenaW - x) * (pad + arenaW - x),
      (y - pad) * (y - pad),
      (pad + arenaH - y) * (pad + arenaH - y)
    );
    const local = getLocalWalls(x, y);
    for (let i = 0; i < local.length; i++) {
      const w = local[i];
      const d2 = segPointDist2(x, y, w.x1, w.y1, w.x2, w.y2);
      if (d2 < minD2) minD2 = d2;
    }
    return Math.sqrt(minD2);
  }

  function resolveWalls(x, y, rad) {
    const minD = rad + WALL_HALF;
    const minD2 = minD * minD;
    x = clamp(x, pad + minD, pad + arenaW - minD);
    y = clamp(y, pad + minD, pad + arenaH - minD);
    for (let pass = 0; pass < 2; pass++) {
      const local = getLocalWalls(x, y);
      for (let i = 0; i < local.length; i++) {
        const w = local[i];
        const info = segPointInfo(x, y, w.x1, w.y1, w.x2, w.y2);
        if (info.d2 < minD2) {
          if (info.d2 > 1e-8) {
            const d = Math.sqrt(info.d2);
            const push = minD - d;
            x += ((x - info.cx) / d) * push;
            y += ((y - info.cy) / d) * push;
          } else {
            if (Math.abs(w.x2 - w.x1) < 1) x += x >= w.x1 ? minD : -minD;
            else y += y >= w.y1 ? minD : -minD;
          }
        }
      }
      x = clamp(x, pad + minD, pad + arenaW - minD);
      y = clamp(y, pad + minD, pad + arenaH - minD);
    }
    return { x, y };
  }

  function stepTank(x, y, angle, move, turn, stepDt) {
    const dAng = turn * TURN_SPEED * stepDt;
    const midAng = angle + dAng * 0.5;
    const na = wrapAngle(angle + dAng);
    const spd = move >= 0 ? move * FWD_SPEED : move * REV_SPEED;
    const rawX = x + Math.cos(midAng) * spd * stepDt;
    const rawY = y + Math.sin(midAng) * spd * stepDt;
    const res = resolveWalls(rawX, rawY, TANK_R);
    const blocked = dist2(rawX, rawY, res.x, res.y) > 4;
    return { x: res.x, y: res.y, angle: na, blocked };
  }

  function hasThickLOS(x1, y1, x2, y2, halfW) {
    if (!hasLOS(x1, y1, x2, y2)) return false;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1e-4) return true;
    const nx = (-dy / len) * halfW;
    const ny = (dx / len) * halfW;
    return (
      hasLOS(x1 + nx, y1 + ny, x2 + nx, y2 + ny) &&
      hasLOS(x1 - nx, y1 - ny, x2 - nx, y2 - ny)
    );
  }

  // Strictly prevents wall-clipping instant-rebound self-kill
  function isMuzzleClear(ox, oy, angle, bulletRad, extraClear) {
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const mx = ox + ca * BARREL_LEN;
    const my = oy + sa * BARREL_LEN;
    const checkLen = BARREL_LEN + WALL_HALF + bulletRad + (extraClear || 4.5);
    const tipX = ox + ca * checkLen;
    const tipY = oy + sa * checkLen;
    if (
      tipX <= pad + WALL_HALF + bulletRad ||
      tipX >= pad + arenaW - WALL_HALF - bulletRad ||
      tipY <= pad + WALL_HALF + bulletRad ||
      tipY >= pad + arenaH - WALL_HALF - bulletRad
    ) {
      return false;
    }
    if (!hasLOS(ox, oy, tipX, tipY)) return false;
    const minReq = WALL_HALF + bulletRad + 1.8;
    if (minWallDist(mx, my) < minReq) return false;
    if (minWallDist(ox + ca * (BARREL_LEN + 5), oy + sa * (BARREL_LEN + 5)) < minReq) return false;
    return true;
  }

  // Update smoothed enemy velocity tracking
  const enemyMap = {};
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    enemyMap[e.id] = e;
    const prev = mem.enemyTrack[e.id];
    const ivx = e.vx || 0;
    const ivy = e.vy || 0;
    if (prev && mem.frame - prev.frame <= 3) {
      prev.svx = prev.svx * 0.6 + ivx * 0.4;
      prev.svy = prev.svy * 0.6 + ivy * 0.4;
      prev.frame = mem.frame;
    } else {
      mem.enemyTrack[e.id] = { svx: ivx, svy: ivy, frame: mem.frame };
    }
  }

  function predictEnemy(e, t) {
    const tr = mem.enemyTrack[e.id];
    const vx = tr ? tr.svx : (e.vx || 0);
    const vy = tr ? tr.svy : (e.vy || 0);
    const tc = clamp(t, 0, 1.15);
    // Dampen lead slightly over longer times because opponents weave
    const damp = tc > 0.35 ? 0.35 + (tc - 0.35) * 0.72 : tc;
    return resolveWalls(e.x + vx * damp, e.y + vy * damp, TANK_R);
  }

  // Record own position history for stuck detection
  mem.posHist.push({ x: me.x, y: me.y });
  if (mem.posHist.length > 42) mem.posHist.shift();

  // =========================================================
  // 4. Threat Analysis (Bounced Bullets, Missiles, Frags, Enemy LOF)
  // =========================================================
  const bulletSegs = [];
  const missiles = [];
  const frags = [];
  const rawBulletThreats = [];

  for (let i = 0; i < bullets.length; i++) {
    const b = bullets[i];
    const bType = b.type || 'normal';
    const bRad = b.radius || BULLET_R;
    const bvx = b.vx || 0;
    const bvy = b.vy || 0;
    const spd = Math.sqrt(bvx * bvx + bvy * bvy);
    const d = Math.sqrt(dist2(me.x, me.y, b.x, b.y));
    const isOwn = b.ownerId === me.id;
    const lifeLeft = b.lifeLeft != null ? b.lifeLeft : 4.0;
    const bAge = b.age || 0;

    if (bType === 'missile') {
      // Determine if missile is likely targeting us
      let chasingMe = !isOwn || bAge > 1.05;
      if (chasingMe && enemies.length > 0) {
        let minEnemyD2 = Infinity;
        for (let j = 0; j < enemies.length; j++) {
          const ed2 = dist2(b.x, b.y, enemies[j].x, enemies[j].y);
          if (ed2 < minEnemyD2) minEnemyD2 = ed2;
        }
        if (d * d > minEnemyD2 * 1.45 && d > 170) chasingMe = false;
      }
      missiles.push({
        x: b.x, y: b.y, vx: bvx, vy: bvy, spd: spd || 175,
        r: bRad, dist: d, age: bAge, lifeLeft, isOwn,
        hasLOS: d < 420 && hasLOS(b.x, b.y, me.x, me.y),
        chasingMe
      });
      continue;
    }

    if (bType === 'frag' || bRad >= 4.9) {
      frags.push({
        x: b.x, y: b.y, vx: bvx, vy: bvy, spd: spd || 190,
        r: bRad, dist: d, age: bAge, lifeLeft, isOwn,
        hasLOS: d < 260 && hasLOS(b.x, b.y, me.x, me.y)
      });
    }

    if (spd < 5) continue;

    // Horizon filter: only raycast bullets that can reach our neighborhood within ~1.65s
    const horizon = Math.min(lifeLeft, 1.65);
    const maxReach = spd * horizon + 45;
    if (d > maxReach) continue;

    // Ignore harmless newly-fired own bullet ONLY if it cannot bounce back quickly
    rawBulletThreats.push({
      b, spd, bRad, d, isOwn, bAge, horizon,
      isFrag: bType === 'frag' || bRad >= 4.9,
      urgency: d / spd
    });
  }

  rawBulletThreats.sort((a, b) => a.urgency - b.urgency);
  const maxTrackedBullets = Math.min(rawBulletThreats.length, 14);
  for (let i = 0; i < maxTrackedBullets; i++) {
    const item = rawBulletThreats[i];
    const b = item.b;
    const bAng = Math.atan2(b.vy, b.vx);
    const maxBounces = item.d < 250 ? 2 : 1;
    const maxDist = Math.min(item.spd * item.horizon, 490);
    const segs = raycastFn(b.x, b.y, bAng, maxBounces, maxDist);
    if (!segs || !segs.length) continue;

    let tAcc = 0;
    for (let s = 0; s < segs.length; s++) {
      const seg = segs[s];
      const dx = seg.x2 - seg.x1;
      const dy = seg.y2 - seg.y1;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 1e-4) continue;
      const segDur = len / item.spd;
      const tStart = tAcc;
      const tEnd = tAcc + segDur;
      tAcc = tEnd;

      const bIdx = seg.bounceIndex != null ? seg.bounceIndex : s;
      // Own bullet on initial unbounced segment is safe while age + t < 0.135
      let tSafeEnd = -1;
      if (item.isOwn && (b.bounces || 0) === 0 && bIdx === 0 && item.bAge < 0.14) {
        tSafeEnd = Math.max(0, 0.135 - item.bAge);
      }
      if (tSafeEnd >= tEnd) continue;

      bulletSegs.push({
        x1: seg.x1,
        y1: seg.y1,
        vx: (dx / len) * item.spd,
        vy: (dy / len) * item.spd,
        tStart,
        tEnd,
        tSafeEnd,
        r: item.r || item.bRad,
        isFrag: item.isFrag,
        bounces: (b.bounces || 0) + bIdx
      });
    }
  }

  // Enemy Line-Of-Fire threats (avoid lingering in enemy crosshairs, especially laser/shotgun/gatling)
  const enemyLOFs = [];
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    const d2 = dist2(me.x, me.y, e.x, e.y);
    const maxRange = e.powerup === 'laser' ? 760 : 480;
    if (d2 > maxRange * maxRange) continue;
    const d = Math.sqrt(d2);
    if (!hasLOS(e.x, e.y, me.x, me.y)) continue;
    const toMe = Math.atan2(me.y - e.y, me.x - e.x);
    const aimErr = Math.abs(wrapAngle(toMe - e.angle));
    const isLaser = e.powerup === 'laser';
    const isBurst = e.powerup === 'shotgun' || e.powerup === 'gatling';
    if (aimErr < (isLaser ? 0.85 : 0.55) || d < 160) {
      enemyLOFs.push({
        ex: e.x,
        ey: e.y,
        dirX: Math.cos(e.angle),
        dirY: Math.sin(e.angle),
        dist: d,
        aimErr,
        isLaser,
        isBurst,
        danger: isLaser ? 3.2 : isBurst ? 1.8 : 1.0
      });
    }
  }

  // =========================================================
  // 5. Weapon Specs, Anti-Suicide Gate & Frag Remote Detonation
  // =========================================================
  function getWeaponSpec(pw) {
    if (pw === 'laser') {
      return {
        type: 'laser', speed: Infinity, radius: 2.5, maxBounces: 3,
        maxDist: 940, isLaser: true, minFrontClear: 26, spread: [0]
      };
    }
    if (pw === 'gatling') {
      return {
        type: 'gatling', speed: 305, radius: 2.6, maxBounces: 1,
        maxDist: 480, isLaser: false, minFrontClear: 52, spread: [-0.13, 0, 0.13]
      };
    }
    if (pw === 'shotgun') {
      return {
        type: 'shotgun', speed: 275, radius: 3.0, maxBounces: 1,
        maxDist: 390, isLaser: false, minFrontClear: 38,
        spread: [-0.26, -0.13, 0, 0.13, 0.26]
      };
    }
    if (pw === 'frag') {
      return {
        type: 'frag', speed: 190, radius: 5.2, maxBounces: 1,
        maxDist: 340, isLaser: false, minFrontClear: 78, spread: [0]
      };
    }
    if (pw === 'missile') {
      return {
        type: 'missile', speed: 175, radius: 4.5, maxBounces: 0,
        maxDist: 200, isLaser: false, minFrontClear: 46, spread: [0]
      };
    }
    return {
      type: 'normal', speed: BULLET_SPEED, radius: BULLET_R, maxBounces: 2,
      maxDist: 600, isLaser: false, minFrontClear: 30, spread: [0]
    };
  }

  const activeWeapon = me.powerup || 'normal';
  const weaponSpec = getWeaponSpec(activeWeapon);

  // Remote-detonate owned frag bomb when near enemy & safe from self
  function shouldDetonateFrag() {
    if (enemies.length === 0) return false;
    for (let i = 0; i < frags.length; i++) {
      const f = frags[i];
      if (!f.isOwn || f.age < 0.28) continue;

      // Self-safety check against the 10-way shrapnel burst
      const selfSafe = f.hasLOS
        ? f.dist > 160
        : f.dist > 72;
      if (!selfSafe) continue;

      for (let j = 0; j < enemies.length; j++) {
        const e = enemies[j];
        const dE2 = dist2(f.x, f.y, e.x, e.y);
        if (dE2 > 142 * 142) continue;
        if (!hasLOS(f.x, f.y, e.x, e.y)) continue;
        const dE = Math.sqrt(dE2);
        // Detonate immediately if very close, or at closest approach / expiring
        const dot = (e.x - f.x) * f.vx + (e.y - f.y) * f.vy;
        if (dE <= 68 || dot <= 1200 || f.lifeLeft <= 0.16) {
          return true;
        }
      }
    }
    return false;
  }

  // Strict Anti-Suicide Shot Validator
  function isSafeToFire(angle, spec) {
    if (enemies.length === 0) return false;
    if (time < 0.35 || (me.cooldown || 0) > 0) return false;
    if (spec.type === 'normal' && (me.ammo || 0) <= 0) return false;

    // 1. Verify muzzle isn't clipped inside/against a wall
    const extraMuzzle = spec.type === 'frag' ? 7 : 4.5;
    if (!isMuzzleClear(me.x, me.y, angle, spec.radius, extraMuzzle)) return false;

    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const mx = me.x + ca * BARREL_LEN;
    const my = me.y + sa * BARREL_LEN;

    // 2. Check forward clearance from tank center
    const centerRay = raycastFn(me.x, me.y, angle, 0, Math.max(spec.minFrontClear + 10, 60));
    if (!centerRay || !centerRay.length) return false;
    const firstDist = Math.sqrt(dist2(centerRay[0].x1, centerRay[0].y1, centerRay[0].x2, centerRay[0].y2));
    if (firstDist < spec.minFrontClear) return false;

    if (spec.type === 'missile') {
      // Ensure missile has room ahead and won't immediately wrap onto us
      return firstDist >= 46;
    }

    // Projected self position shortly after firing
    const futPos1 = resolveWalls(me.x + (me.vx || 0) * 0.22, me.y + (me.vy || 0) * 0.22, TANK_R);
    const futPos2 = resolveWalls(me.x + (me.vx || 0) * 0.48, me.y + (me.vy || 0) * 0.48, TANK_R);

    // 3. Laser self-hit check across all 3 bounces (bounces 1..3 kill self!)
    if (spec.isLaser) {
      const segs = raycastFn(mx, my, angle, 3, 960);
      if (!segs || !segs.length) return false;
      const safeR2 = (TANK_R + 5.8) * (TANK_R + 5.8);
      for (let s = 0; s < segs.length; s++) {
        const seg = segs[s];
        const bIdx = seg.bounceIndex != null ? seg.bounceIndex : s;
        if (bIdx < 1) continue;
        if (segPointDist2(me.x, me.y, seg.x1, seg.y1, seg.x2, seg.y2) <= safeR2) return false;
        if (segPointDist2(futPos1.x, futPos1.y, seg.x1, seg.y1, seg.x2, seg.y2) <= (TANK_R + 3.5) * (TANK_R + 3.5)) {
          return false;
        }
      }
      return true;
    }

    // 4. Frag safety: never fire if an enemy is so close it detonates in our face
    if (spec.type === 'frag') {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        const d2 = dist2(me.x, me.y, e.x, e.y);
        if (d2 < 105 * 105) {
          const toE = Math.atan2(e.y - me.y, e.x - me.x);
          if (Math.abs(wrapAngle(toE - angle)) < 0.35 && hasLOS(mx, my, e.x, e.y)) {
            return false;
          }
        }
      }
    }

    // 5. Projectile rebound self-hit check across spread rays
    const spread = spec.spread || [0];
    const checkBounces = spec.type === 'frag' ? 1 : 2;
    const checkDist = spec.type === 'frag' ? 270 : 480;
    const spd = spec.speed;

    for (let k = 0; k < spread.length; k++) {
      const ra = wrapAngle(angle + spread[k]);
      if (spread.length > 1 && !isMuzzleClear(me.x, me.y, ra, spec.radius, 3)) return false;
      const rmx = me.x + Math.cos(ra) * BARREL_LEN;
      const rmy = me.y + Math.sin(ra) * BARREL_LEN;
      const segs = raycastFn(rmx, rmy, ra, checkBounces, checkDist);
      if (!segs || !segs.length) return false;

      let distAcc = 0;
      for (let s = 0; s < segs.length; s++) {
        const seg = segs[s];
        const len = Math.sqrt(dist2(seg.x1, seg.y1, seg.x2, seg.y2));
        if (len < 1e-4) continue;
        const bIdx = seg.bounceIndex != null ? seg.bounceIndex : s;
        const tSegStart = distAcc / spd;
        distAcc += len;

        if (bIdx === 0) {
          // Ensure first segment isn't super short right into a perpendicular wall
          if (s === 0 && len < 22) return false;
          continue;
        }

        // Check closest approach of bounced segment to current & short-term projected self
        const info0 = segPointInfo(me.x, me.y, seg.x1, seg.y1, seg.x2, seg.y2);
        const tHit0 = tSegStart + (len * info0.t) / spd;
        if (tHit0 < 1.25) {
          const margin = tHit0 < 0.5 ? TANK_R + spec.radius + 11 : TANK_R + spec.radius + 5.5;
          if (info0.d2 <= margin * margin) return false;
        }

        const info1 = segPointInfo(futPos1.x, futPos1.y, seg.x1, seg.y1, seg.x2, seg.y2);
        const tHit1 = tSegStart + (len * info1.t) / spd;
        if (tHit1 < 0.95) {
          const margin1 = TANK_R + spec.radius + 6.5;
          if (info1.d2 <= margin1 * margin1) return false;
        }

        if (tSegStart < 0.8) {
          const info2 = segPointInfo(futPos2.x, futPos2.y, seg.x1, seg.y1, seg.x2, seg.y2);
          if (info2.d2 <= (TANK_R + spec.radius + 4) * (TANK_R + spec.radius + 4)) return false;
        }
      }
    }
    return true;
  }

  // =========================================================
  // 6. Combat & Bank-Shot / Laser Sniper Solver
  // =========================================================
  const timeFrac = clamp(time / timeLimit, 0, 1);
  let aggression = 0.45;
  if (enemies.length === 1) aggression += 0.35;
  else if (enemies.length === 2) aggression += 0.15;
  if (me.hasShield) aggression += 0.22;
  if (timeFrac > 0.5) aggression += (timeFrac - 0.5) * 1.15;
  aggression = clamp(aggression, 0.3, 1.45);

  // Evaluate a specific firing angle to see if it hits an enemy (with lead/bounces/airburst)
  function evalShotAngle(angle, spec, requireTight) {
    if (!isMuzzleClear(me.x, me.y, angle, spec.radius, 3.5)) return null;
    const mx = me.x + Math.cos(angle) * BARREL_LEN;
    const my = me.y + Math.sin(angle) * BARREL_LEN;

    const segs = raycastFn(mx, my, angle, spec.maxBounces, spec.maxDist);
    if (!segs || !segs.length) return null;

    // Quick laser self-hit pre-rejection
    if (spec.isLaser) {
      const selfR2 = (TANK_R + 5.8) * (TANK_R + 5.8);
      for (let s = 0; s < segs.length; s++) {
        const seg = segs[s];
        const bIdx = seg.bounceIndex != null ? seg.bounceIndex : s;
        if (bIdx >= 1 && segPointDist2(me.x, me.y, seg.x1, seg.y1, seg.x2, seg.y2) <= selfR2) {
          return null;
        }
      }
    }

    let bestHit = null;
    let distAcc = 0;

    for (let s = 0; s < segs.length; s++) {
      const seg = segs[s];
      const len = Math.sqrt(dist2(seg.x1, seg.y1, seg.x2, seg.y2));
      if (len < 1e-4) continue;
      const bIdx = seg.bounceIndex != null ? seg.bounceIndex : s;

      // Also reject fast self-rebound for non-laser
      if (!spec.isLaser && bIdx >= 1) {
        const selfInfo = segPointInfo(me.x, me.y, seg.x1, seg.y1, seg.x2, seg.y2);
        const tSelf = (distAcc + len * selfInfo.t) / spec.speed;
        const selfPad = tSelf < 0.55 ? TANK_R + spec.radius + 10 : TANK_R + spec.radius + 5;
        if (tSelf < 1.15 && selfInfo.d2 <= selfPad * selfPad) {
          return null;
        }
      }

      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];

        if (spec.isLaser) {
          const hitR = requireTight ? TANK_R - 1.4 : TANK_R - 0.8;
          const info = segPointInfo(e.x, e.y, seg.x1, seg.y1, seg.x2, seg.y2);
          if (info.d2 <= hitR * hitR) {
            const totalD = distAcc + len * info.t;
            const turnErr = Math.abs(wrapAngle(angle - me.angle));
            let score = 260 - bIdx * 18 - totalD * 0.05 - turnErr * 35;
            if (!e.hasShield) score += 55;
            else if (enemies.length > 1) score -= 45;
            if (e.powerup === 'laser') score += 35;
            if (!bestHit || score > bestHit.score) {
              bestHit = {
                angle, targetId: e.id, dist: totalD, time: 0,
                bounces: bIdx, score, isDirect: bIdx === 0, targetShield: !!e.hasShield
              };
            }
          }
          continue;
        }

        // Projectile evaluation with lead prediction
        const rawInfo = segPointInfo(e.x, e.y, seg.x1, seg.y1, seg.x2, seg.y2);
        const approxDist = distAcc + len * rawInfo.t;
        const tApprox = approxDist / spec.speed;
        const maxT = bIdx === 0 ? 1.85 : bIdx === 1 ? 1.45 : 1.15;
        if (tApprox > maxT) continue;

        const ep = predictEnemy(e, tApprox);
        const pInfo = segPointInfo(ep.x, ep.y, seg.x1, seg.y1, seg.x2, seg.y2);
        const hitDist = distAcc + len * pInfo.t;
        const tHit = hitDist / spec.speed;
        if (tHit > maxT) continue;

        // Frag minimum safe impact distance
        if (spec.type === 'frag' && hitDist < 95) continue;

        const baseHitR = TANK_R + spec.radius - (requireTight ? 2.0 : 1.0);
        const hitR = Math.max(8.5, baseHitR - bIdx * 1.4 - tHit * 1.8);

        if (pInfo.d2 <= hitR * hitR) {
          const turnErr = Math.abs(wrapAngle(angle - me.angle));
          let score = 150 - tHit * 55 - bIdx * 24 - turnErr * 28 - Math.sqrt(pInfo.d2) * 1.2;
          if (!e.hasShield) score += 22;
          if (e.powerup === 'laser') score += 20;
          if (spec.type === 'shotgun' && hitDist < 280) score += 35;
          if (spec.type === 'gatling' && hitDist < 370) score += 30;
          if (!bestHit || score > bestHit.score) {
            bestHit = {
              angle, targetId: e.id, dist: hitDist, time: tHit,
              bounces: bIdx, score, isDirect: bIdx === 0, targetShield: !!e.hasShield
            };
          }
        } else if (spec.type === 'frag' && tHit >= 0.34 && tHit <= 1.65 && pInfo.d2 <= 82 * 82) {
          // Frag corner airburst shot: flies close to enemy with LOS, far from self
          const dPtMe2 = dist2(pInfo.cx, pInfo.cy, me.x, me.y);
          if (dPtMe2 > 148 * 148 && hasLOS(pInfo.cx, pInfo.cy, ep.x, ep.y)) {
            const turnErr = Math.abs(wrapAngle(angle - me.angle));
            const score = 118 - tHit * 35 - bIdx * 18 - turnErr * 25 - Math.sqrt(pInfo.d2) * 0.4;
            if (!bestHit || score > bestHit.score) {
              bestHit = {
                angle, targetId: e.id, dist: hitDist, time: tHit,
                bounces: bIdx, score, isDirect: bIdx === 0, isAirburst: true, targetShield: !!e.hasShield
              };
            }
          }
        }
      }
      distAcc += len;
    }
    return bestHit;
  }

  // Build candidate shot search: direct lead + analytical wall mirrors + rolling sweep
  function findBestShot() {
    if (enemies.length === 0) return null;

    // Missile doesn't need precise LOS; aim down open corridor toward nearest enemy
    if (activeWeapon === 'missile') {
      let bestE = null;
      let bestD2 = Infinity;
      for (let i = 0; i < enemies.length; i++) {
        const d2 = dist2(me.x, me.y, enemies[i].x, enemies[i].y);
        if (d2 < bestD2) { bestD2 = d2; bestE = enemies[i]; }
      }
      if (!bestE) return null;
      const d = Math.sqrt(bestD2);
      if (d < 560 || time > 15) {
        // Prefer aiming along direct angle if clear, else first open path direction
        let aimAng = Math.atan2(bestE.y - me.y, bestE.x - me.x);
        if (!isSafeToFire(aimAng, weaponSpec)) {
          // Find clearest open direction generally toward target
          let bestOpenAng = null;
          let bestOpenScore = -Infinity;
          for (let k = 0; k < 12; k++) {
            const a = wrapAngle(aimAng + (k * TWO_PI) / 12);
            if (!isMuzzleClear(me.x, me.y, a, weaponSpec.radius, 5)) continue;
            const segs = raycastFn(me.x, me.y, a, 0, 140);
            if (!segs || !segs.length) continue;
            const len = Math.sqrt(dist2(segs[0].x1, segs[0].y1, segs[0].x2, segs[0].y2));
            if (len < 52) continue;
            const sc = len - Math.abs(wrapAngle(a - aimAng)) * 45 - Math.abs(wrapAngle(a - me.angle)) * 20;
            if (sc > bestOpenScore) { bestOpenScore = sc; bestOpenAng = a; }
          }
          if (bestOpenAng != null) aimAng = bestOpenAng;
          else return null;
        }
        return {
          angle: aimAng, targetId: bestE.id, dist: d, time: d / 175,
          bounces: 0, score: 135, isDirect: true, isMissile: true, targetShield: !!bestE.hasShield
        };
      }
      return null;
    }

    let best = null;
    function consider(hit) {
      if (hit && (!best || hit.score > best.score)) best = hit;
    }

    // 1. Re-verify previously cached shot for angular stability (continuity bonus)
    if (mem.bestShotCache && mem.frame - mem.bestShotCache.frame <= 6 && mem.bestShotCache.weapon === activeWeapon) {
      const re = evalShotAngle(mem.bestShotCache.angle, weaponSpec, false);
      if (re) {
        re.score += 12;
        consider(re);
      }
    }

    // 2. Direct lead shots against all enemies
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const d = Math.sqrt(dist2(me.x, me.y, e.x, e.y));
      if (d > weaponSpec.maxDist + 30) continue;

      if (weaponSpec.isLaser) {
        const ang = Math.atan2(e.y - me.y, e.x - me.x);
        consider(evalShotAngle(ang, weaponSpec, false));
      } else {
        // 2-iteration lead prediction
        const t1 = clamp(d / weaponSpec.speed, 0, 1.2);
        const p1 = predictEnemy(e, t1);
        const d2 = Math.sqrt(dist2(me.x, me.y, p1.x, p1.y));
        const t2 = clamp(d2 / weaponSpec.speed, 0, 1.2);
        const p2 = predictEnemy(e, t2);
        const angLead = Math.atan2(p2.y - me.y, p2.x - me.x);
        consider(evalShotAngle(angLead, weaponSpec, false));
        // Also test unled direct shot in case enemy stops or lead is wall-clipped
        const angRaw = Math.atan2(e.y - me.y, e.x - me.x);
        if (Math.abs(wrapAngle(angRaw - angLead)) > 0.04) {
          consider(evalShotAngle(angRaw, weaponSpec, false));
        }
      }
    }

    // 3. Analytical 1-bounce & 2-bounce mirror wall candidates (every frame for laser, every 2 frames otherwise)
    const doBankSearch = weaponSpec.isLaser || (mem.frame % 2 === 0) || !best;
    if (doBankSearch && weaponSpec.maxBounces >= 1) {
      // Sort enemies by distance, analyze closest 2 (or 3 for laser)
      const sortedE = enemies.slice().sort(
        (a, b) => dist2(me.x, me.y, a.x, a.y) - dist2(me.x, me.y, b.x, b.y)
      );
      const count = Math.min(sortedE.length, weaponSpec.isLaser ? 3 : 2);
      const myC = cellCol(me.x);
      const myR = cellRow(me.y);

      for (let ei = 0; ei < count; ei++) {
        const e = sortedE[ei];
        const eC = cellCol(e.x);
        const eR = cellRow(e.y);

        // Bounding grid wall indices expanded by 1 cell
        const rMin = Math.max(0, Math.min(myR, eR) - 1);
        const rMax = Math.min(rows, Math.max(myR, eR) + 2);
        const cMin = Math.max(0, Math.min(myC, eC) - 1);
        const cMax = Math.min(cols, Math.max(myC, eC) + 2);

        const tryMirrorPoint = (tx, ty) => {
          const md = Math.sqrt(dist2(me.x, me.y, tx, ty));
          if (md > weaponSpec.maxDist + 40 || md < 35) return;
          let ang = Math.atan2(ty - me.y, tx - me.x);
          // Refine once for muzzle offset
          const rmx = me.x + Math.cos(ang) * BARREL_LEN;
          const rmy = me.y + Math.sin(ang) * BARREL_LEN;
          ang = Math.atan2(ty - rmy, tx - rmx);
          const h = evalShotAngle(ang, weaponSpec, false);
          if (h) {
            consider(h);
          } else if (weaponSpec.isLaser) {
            // Tiny ±0.018 rad nudge to compensate 3px wall half-thickness on laser bounces
            consider(evalShotAngle(wrapAngle(ang + 0.018), weaponSpec, false));
            consider(evalShotAngle(wrapAngle(ang - 0.018), weaponSpec, false));
          }
        };

        // 1-bounce across horizontal walls
        for (let r = rMin; r <= rMax; r++) {
          const wy = pad + r * cellSize;
          const rawMy = 2 * wy - e.y;
          if (weaponSpec.isLaser) {
            tryMirrorPoint(e.x, rawMy);
          } else {
            const approxT = clamp(Math.sqrt(dist2(me.x, me.y, e.x, rawMy)) / weaponSpec.speed, 0, 1.0);
            const ep = predictEnemy(e, approxT);
            tryMirrorPoint(ep.x, 2 * wy - ep.y);
          }
        }
        // 1-bounce across vertical walls
        for (let c = cMin; c <= cMax; c++) {
          const wx = pad + c * cellSize;
          const rawMx = 2 * wx - e.x;
          if (weaponSpec.isLaser) {
            tryMirrorPoint(rawMx, e.y);
          } else {
            const approxT = clamp(Math.sqrt(dist2(me.x, me.y, rawMx, e.y)) / weaponSpec.speed, 0, 1.0);
            const ep = predictEnemy(e, approxT);
            tryMirrorPoint(2 * wx - ep.x, ep.y);
          }
        }

        // 2-bounce corner mirrors for closest enemy or laser
        if (weaponSpec.maxBounces >= 2 && (ei === 0 || weaponSpec.isLaser)) {
          const rcMin = Math.max(0, Math.min(myR, eR));
          const rcMax = Math.min(rows, Math.max(myR, eR) + 1);
          const ccMin = Math.max(0, Math.min(myC, eC));
          const ccMax = Math.min(cols, Math.max(myC, eC) + 1);
          for (let r = rcMin; r <= rcMax; r++) {
            const wy = pad + r * cellSize;
            for (let c = ccMin; c <= ccMax; c++) {
              const wx = pad + c * cellSize;
              const mx2 = 2 * wx - e.x;
              const my2 = 2 * wy - e.y;
              if (weaponSpec.isLaser) {
                tryMirrorPoint(mx2, my2);
              } else {
                const approxT = clamp(Math.sqrt(dist2(me.x, me.y, mx2, my2)) / weaponSpec.speed, 0, 0.9);
                const ep = predictEnemy(e, approxT);
                tryMirrorPoint(2 * wx - ep.x, 2 * wy - ep.y);
              }
            }
          }
        }
      }
    }

    // 4. Incremental angular sweep (catches 2-3 bounce complex corridor shots)
    if (weaponSpec.isLaser) {
      const N = 180; // 2-degree precision
      const perFrame = 20;
      for (let k = 0; k < perFrame; k++) {
        const idx = (mem.laserCursor + k) % N;
        const a = -PI + (idx / N) * TWO_PI;
        consider(evalShotAngle(a, weaponSpec, false));
      }
      mem.laserCursor = (mem.laserCursor + perFrame) % N;
    } else if (weaponSpec.maxBounces >= 1) {
      const N = 72; // 5-degree precision
      const perFrame = 8;
      for (let k = 0; k < perFrame; k++) {
        const idx = (mem.sweepCursor + k) % N;
        const a = -PI + (idx / N) * TWO_PI;
        consider(evalShotAngle(a, weaponSpec, false));
      }
      mem.sweepCursor = (mem.sweepCursor + perFrame) % N;
    }

    if (best) {
      mem.bestShotCache = {
        angle: best.angle,
        score: best.score,
        weapon: activeWeapon,
        frame: mem.frame
      };
    }
    return best;
  }

  const bestShot = findBestShot();

  // =========================================================
  // 7. Macro Strategy: Target Selection, Powerups & Pathing
  // =========================================================
  const WEAPON_VAL = {
    laser: 132,
    missile: 108,
    gatling: 98,
    shotgun: 95,
    frag: 78
  };
  const currentWeaponVal = me.powerup ? (WEAPON_VAL[me.powerup] || 70) : 0;

  // Identify any weaker weapon powerups we should avoid accidentally stepping on
  const avoidPowerups = [];
  if (me.powerup && currentWeaponVal >= 95) {
    for (let i = 0; i < powerups.length; i++) {
      const p = powerups[i];
      if (p.type !== 'shield' && (WEAPON_VAL[p.type] || 0) < currentWeaponVal - 10) {
        avoidPowerups.push(p);
      }
    }
  }

  function selectStrategicGoal() {
    // LAST SURVIVOR MODE (1.8s stray-bullet buffer): Pure survival!
    if (enemies.length === 0) {
      let bestCellX = me.x;
      let bestCellY = me.y;
      let bestScore = -Infinity;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx = pad + (c + 0.5) * cellSize;
          const cy = pad + (r + 0.5) * cellSize;
          let sc = cellDegree[r * cols + c] * 25 - Math.sqrt(dist2(me.x, me.y, cx, cy)) * 0.12;
          for (let i = 0; i < bullets.length; i++) {
            const b = bullets[i];
            const bd = Math.sqrt(dist2(cx, cy, b.x, b.y));
            if (bd < 240) sc -= (240 - bd) * 0.7;
          }
          if (sc > bestScore) { bestScore = sc; bestCellX = cx; bestCellY = cy; }
        }
      }
      return { x: bestCellX, y: bestCellY, type: 'survive', priority: 1.0 };
    }

    // 1. Score all available powerups
    let bestPuGoal = null;
    for (let i = 0; i < powerups.length; i++) {
      const p = powerups[i];
      let val = 0;
      if (p.type === 'shield') {
        val = me.hasShield ? 0 : 148;
      } else {
        const pv = WEAPON_VAL[p.type] || 65;
        if (!me.powerup) val = pv;
        else if (pv > currentWeaponVal + 16) val = pv - currentWeaponVal * 0.55;
        else val = 0;
      }
      if (val <= 0) continue;

      const euclid = Math.sqrt(dist2(me.x, me.y, p.x, p.y));
      // Late game: don't detour across entire map for mediocre powerups
      if (timeFrac > 0.75 && p.type !== 'shield' && p.type !== 'laser' && euclid > 260) continue;

      let score = val - euclid * 0.21;
      if (euclid < 150) score += 25;

      // Check if an enemy is much closer and likely to snatch it first
      for (let j = 0; j < enemies.length; j++) {
        const ed = Math.sqrt(dist2(enemies[j].x, enemies[j].y, p.x, p.y));
        if (ed < euclid - 75) score -= 50;
      }

      // Check if powerup is sitting in heavy bullet fire
      for (let j = 0; j < bullets.length; j++) {
        const bd2 = dist2(bullets[j].x, bullets[j].y, p.x, p.y);
        if (bd2 < 95 * 95) score -= 22;
      }

      if (!bestPuGoal || score > bestPuGoal.score) {
        bestPuGoal = { x: p.x, y: p.y, type: 'powerup', puType: p.type, score };
      }
    }

    // 2. Score enemies to choose primary combat target
    let bestEnemy = enemies[0];
    let bestEScore = -Infinity;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const d = Math.sqrt(dist2(me.x, me.y, e.x, e.y));
      let sc = 260 - d * 0.35;
      if (hasLOS(me.x, me.y, e.x, e.y)) sc += 30;
      if (!e.hasShield) sc += 25;
      if (e.powerup === 'laser') sc += 18;
      // Avoid diving into a crowded multi-enemy cluster early in a 5-way match
      if (enemies.length >= 3 && timeFrac < 0.55) {
        let nearbyOthers = 0;
        for (let j = 0; j < enemies.length; j++) {
          if (i !== j && dist2(e.x, e.y, enemies[j].x, enemies[j].y) < 220 * 220) {
            nearbyOthers++;
          }
        }
        sc -= nearbyOthers * 24;
      }
      if (sc > bestEScore) { bestEScore = sc; bestEnemy = e; }
    }

    const dTarget = Math.sqrt(dist2(me.x, me.y, bestEnemy.x, bestEnemy.y));
    const targetHasLOS = hasLOS(me.x, me.y, bestEnemy.x, bestEnemy.y);

    // Choose powerup if high enough net value and not mid-close duel
    const puThreshold = dTarget < 175 && targetHasLOS ? 95 : (timeFrac > 0.72 ? 68 : 42);
    if (bestPuGoal && bestPuGoal.score > puThreshold) {
      return { x: bestPuGoal.x, y: bestPuGoal.y, type: 'powerup', enemy: bestEnemy };
    }

    // Combat positioning goal
    const idealDist = me.powerup === 'shotgun'
      ? 145
      : me.powerup === 'laser'
        ? 300
        : clamp(275 - aggression * 95, 135, 270);

    // If enemy has laser and direct LOS, seek nearby cover cell instead of rushing head-on
    if (bestEnemy.powerup === 'laser' && targetHasLOS && !me.hasShield && activeWeapon !== 'laser') {
      const myC = cellCol(me.x);
      const myR = cellRow(me.y);
      let coverX = me.x;
      let coverY = me.y;
      let bestCov = -Infinity;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nc = clamp(myC + dc, 0, cols - 1);
          const nr = clamp(myR + dr, 0, rows - 1);
          const cx = pad + (nc + 0.5) * cellSize;
          const cy = pad + (nr + 0.5) * cellSize;
          if (!hasLOS(cx, cy, bestEnemy.x, bestEnemy.y)) {
            const sc = cellDegree[nr * cols + nc] * 20 - Math.sqrt(dist2(me.x, me.y, cx, cy)) * 0.25;
            if (sc > bestCov) { bestCov = sc; coverX = cx; coverY = cy; }
          }
        }
      }
      if (bestCov > -Infinity) {
        return { x: coverX, y: coverY, type: 'cover', enemy: bestEnemy };
      }
    }

    // If we have LOS and are too close, kite/strafe laterally to maintain spacing
    if (targetHasLOS && dTarget < idealDist * 0.72 && !me.hasShield) {
      const angAway = Math.atan2(me.y - bestEnemy.y, me.x - bestEnemy.x);
      const strafeAng = angAway + ((mem.frame >> 6) % 2 === 0 ? 0.65 : -0.65);
      const gx = clamp(me.x + Math.cos(strafeAng) * 115, pad + 32, pad + arenaW - 32);
      const gy = clamp(me.y + Math.sin(strafeAng) * 115, pad + 32, pad + arenaH - 32);
      return { x: gx, y: gy, type: 'kite', enemy: bestEnemy };
    }

    // Otherwise pursue target enemy (or approach to get LOS / bank angle)
    return { x: bestEnemy.x, y: bestEnemy.y, type: 'engage', enemy: bestEnemy };
  }

  const goal = selectStrategicGoal();

  // Cached findPath + Thick-LOS Corner-Cutting Waypoint
  function getLookaheadWaypoint(gx, gy) {
    // Direct thick LOS shortcut
    if (dist2(me.x, me.y, gx, gy) < 380 * 380 && hasThickLOS(me.x, me.y, gx, gy, TANK_WALL_R + 1.5)) {
      return { x: gx, y: gy };
    }

    const cache = mem.pathCache;
    const needRefresh =
      !cache ||
      mem.frame - cache.frame >= 10 ||
      dist2(cache.gx, cache.gy, gx, gy) > 52 * 52 ||
      !cache.path ||
      cache.path.length === 0;

    let path = cache ? cache.path : null;
    if (needRefresh) {
      path = findPathFn(me.x, me.y, gx, gy);
      mem.pathCache = { gx, gy, path: Array.isArray(path) ? path : [], frame: mem.frame };
    }

    if (!path || path.length === 0) {
      return { x: gx, y: gy };
    }

    // Find closest node on path ahead of us
    let startIdx = 0;
    let bestD2 = Infinity;
    for (let i = 0; i < path.length; i++) {
      const d2 = dist2(me.x, me.y, path[i].x, path[i].y);
      if (d2 < bestD2) { bestD2 = d2; startIdx = i; }
    }
    if (bestD2 < 40 * 40 && startIdx + 1 < path.length) startIdx++;

    // Look ahead up to 4 waypoints if thick LOS allows smooth corner cutting
    let chosen = path[startIdx];
    const maxLook = Math.min(path.length - 1, startIdx + 4);
    for (let i = maxLook; i >= startIdx + 1; i--) {
      if (hasThickLOS(me.x, me.y, path[i].x, path[i].y, TANK_WALL_R + 2.0)) {
        chosen = path[i];
        break;
      }
    }
    return chosen;
  }

  const wp = getLookaheadWaypoint(goal.x, goal.y);
  const wpDx = wp.x - me.x;
  const wpDy = wp.y - me.y;
  const wpDist = Math.sqrt(wpDx * wpDx + wpDy * wpDy);
  const wpAng = Math.atan2(wpDy, wpDx);

  // Stuck detection (skip when intentionally holding to aim)
  const isHoldingToAim = bestShot && Math.abs(wrapAngle(bestShot.angle - me.angle)) < 0.7 && bestShot.score > 110;
  if (mem.unstuckTimer > 0) {
    mem.unstuckTimer--;
  } else if (
    !isHoldingToAim &&
    mem.posHist.length >= 36 &&
    Math.abs(mem.lastMove) > 0.35
  ) {
    const oldP = mem.posHist[mem.posHist.length - 36];
    if (dist2(me.x, me.y, oldP.x, oldP.y) < 13 * 13) {
      mem.unstuckTimer = 20;
      mem.unstuckMove = mem.lastMove >= 0 ? -1 : 1;
      mem.unstuckTurn = Math.sin(wpAng - me.angle) >= 0 ? 1 : -1;
    }
  }

  // =========================================================
  // 8. Trajectory Rollout Action Evaluator (Unified Dodge + Aim + Move)
  // =========================================================
  const turnPerTick = TURN_SPEED * DT;
  const wpFwdDiff = wrapAngle(wpAng - me.angle);
  const wpRevDiff = wrapAngle(wpAng + PI - me.angle);
  const wpFwdTurn = clamp(wpFwdDiff / turnPerTick, -1, 1);
  const wpRevTurn = clamp(wpRevDiff / turnPerTick, -1, 1);
  const wpFwdMove = Math.abs(wpFwdDiff) < 1.05 ? 1 : (Math.abs(wpFwdDiff) < 1.6 ? 0.35 : 0);

  // Should we consider aiming candidates?
  const wantAim =
    bestShot &&
    enemies.length > 0 &&
    ((me.cooldown || 0) <= 0.22) &&
    (activeWeapon !== 'normal' || (me.ammo || 0) > 0) &&
    (weaponSpec.isLaser || bestShot.isDirect || Math.abs(wrapAngle(bestShot.angle - me.angle)) < 1.55);

  const aimDiff = wantAim ? wrapAngle(bestShot.angle - me.angle) : 0;
  const aimTurn = wantAim ? clamp(aimDiff / turnPerTick, -1, 1) : 0;

  // Candidate list: { move, turn, straightenAfter, isAim, isGoal }
  const candidates = [
    { move: 1, turn: 0, sa: 0.4, isAim: false, isGoal: false },
    { move: 1, turn: 0.55, sa: 0.32, isAim: false, isGoal: false },
    { move: 1, turn: -0.55, sa: 0.32, isAim: false, isGoal: false },
    { move: 1, turn: 1, sa: 0.36, isAim: false, isGoal: false },
    { move: 1, turn: -1, sa: 0.36, isAim: false, isGoal: false },
    { move: -1, turn: 0, sa: 0.4, isAim: false, isGoal: false },
    { move: -1, turn: 0.75, sa: 0.35, isAim: false, isGoal: false },
    { move: -1, turn: -0.75, sa: 0.35, isAim: false, isGoal: false },
    { move: 0, turn: 1, sa: 0.45, isAim: false, isGoal: false },
    { move: 0, turn: -1, sa: 0.45, isAim: false, isGoal: false },
    { move: 0, turn: 0, sa: 0.5, isAim: false, isGoal: false },
    { move: wpFwdMove, turn: wpFwdTurn, sa: 0.9, isAim: false, isGoal: true }
  ];

  // Add reverse-to-waypoint candidate when waypoint is nearby behind us
  if (wpDist < 105 && Math.abs(wpRevDiff) < 0.85) {
    candidates.push({ move: -1, turn: wpRevTurn, sa: 0.5, isAim: false, isGoal: true });
  }

  // Add precision aim-lock candidates (stand, advance, or reverse while locking aim)
  if (wantAim) {
    candidates.push({ move: 0, turn: aimTurn, sa: 0.15, isAim: true, isGoal: false });
    candidates.push({ move: 1, turn: aimTurn, sa: 0.15, isAim: true, isGoal: false });
    candidates.push({ move: -1, turn: aimTurn, sa: 0.15, isAim: true, isGoal: false });
  }

  // Add unstuck escape candidate if triggered
  if (mem.unstuckTimer > 0) {
    candidates.push({
      move: mem.unstuckMove,
      turn: mem.unstuckTurn,
      sa: 0.35,
      isAim: false,
      isGoal: false,
      isUnstuck: true
    });
  }

  const SIM_STEPS = 10;
  const SIM_DT = 0.075; // 0.75s lookahead
  const gatlingActive = time < (mem.gatlingEndTime || -10);
  const hasShield = !!me.hasShield;
  const deathPenaltyScale = hasShield ? 0.55 : 1.0;

  let bestCand = candidates[0];
  let bestCandScore = -Infinity;

  for (let c = 0; c < candidates.length; c++) {
    const cand = candidates[c];
    let sx = me.x;
    let sy = me.y;
    let sa = me.angle;
    let score = 0;
    let worstBulletHit = 0;
    let blockedSteps = 0;

    for (let step = 0; step < SIM_STEPS; step++) {
      const t0 = step * SIM_DT;
      const t1 = t0 + SIM_DT;

      let stepMove = cand.move;
      let stepTurn = cand.turn;
      if (cand.isAim && wantAim) {
        const rem = wrapAngle(bestShot.angle - sa);
        stepTurn = clamp(rem / (TURN_SPEED * SIM_DT), -1, 1);
      } else if (cand.isGoal && !cand.isUnstuck) {
        const rem = wrapAngle(Math.atan2(wp.y - sy, wp.x - sx) - sa);
        stepTurn = clamp(rem / (TURN_SPEED * SIM_DT), -1, 1);
        if (cand.move >= 0) stepMove = Math.abs(rem) < 1.0 ? 1 : 0.2;
      } else if (t0 >= cand.sa) {
        stepTurn = 0;
      }

      const next = stepTank(sx, sy, sa, stepMove, stepTurn, SIM_DT);
      const vxTank = (next.x - sx) / SIM_DT;
      const vyTank = (next.y - sy) / SIM_DT;
      if (next.blocked) blockedSteps++;

      // A. Exact Relative-Velocity CPA against all predicted bullet segments
      for (let i = 0; i < bulletSegs.length; i++) {
        const bs = bulletSegs[i];
        const ts = Math.max(t0, bs.tStart, bs.tSafeEnd);
        const te = Math.min(t1, bs.tEnd);
        if (te < ts) continue;

        const dur = te - ts;
        const bStartX = bs.x1 + bs.vx * (ts - bs.tStart);
        const bStartY = bs.y1 + bs.vy * (ts - bs.tStart);
        const tStartX = sx + vxTank * (ts - t0);
        const tStartY = sy + vyTank * (ts - t0);

        const d2 = relCPA2(
          tStartX - bStartX,
          tStartY - bStartY,
          vxTank - bs.vx,
          vyTank - bs.vy,
          dur
        );

        const lethalR = TANK_R + bs.r - 0.5;
        const hardR = lethalR + 3.2;
        const warnR = lethalR + 18.0;
        const softR = lethalR + 34.0;

        if (d2 <= hardR * hardR) {
          const pen = (14000 / (0.14 + ts)) * deathPenaltyScale;
          score -= pen;
          if (pen > worstBulletHit) worstBulletHit = pen;
        } else if (d2 <= warnR * warnR) {
          const d = Math.sqrt(d2);
          const frac = (warnR - d) / (warnR - hardR);
          const pen = (950 * frac * frac / (0.2 + ts)) * deathPenaltyScale;
          score -= pen;
          if (pen > worstBulletHit) worstBulletHit = pen;
        } else if (d2 <= softR * softR) {
          const d = Math.sqrt(d2);
          const frac = (softR - d) / (softR - warnR);
          score -= (65 * frac * frac / (0.3 + ts)) * deathPenaltyScale;
        }
      }

      // B. Homing Missile Avoidance
      for (let i = 0; i < missiles.length; i++) {
        const m = missiles[i];
        if (!m.chasingMe && m.dist > 150) continue;
        // Predict missile moving along current velocity blended toward tank if LOS
        let mvx = m.vx;
        let mvy = m.vy;
        if (m.hasLOS) {
          const md = Math.sqrt(dist2(m.x, m.y, next.x, next.y)) || 1;
          mvx = mvx * 0.55 + ((next.x - m.x) / md) * m.spd * 0.45;
          mvy = mvy * 0.55 + ((next.y - m.y) / md) * m.spd * 0.45;
        }
        const mxP = m.x + mvx * t1;
        const myP = m.y + mvy * t1;
        const md2 = dist2(next.x, next.y, mxP, myP);
        const mHard = TANK_R + m.r + 6;
        if (md2 < mHard * mHard) {
          score -= (11000 / (0.18 + t1)) * deathPenaltyScale;
        } else if (md2 < 120 * 120) {
          score -= ((120 - Math.sqrt(md2)) * 4.5 / (0.25 + t1)) * deathPenaltyScale;
        }
      }

      // C. Frag Bomb Explosion Hazard Avoidance
      for (let i = 0; i < frags.length; i++) {
        const f = frags[i];
        if (!f.hasLOS && f.dist > 110) continue;
        const fxP = f.x + f.vx * t1;
        const fyP = f.y + f.vy * t1;
        const fd2 = dist2(next.x, next.y, fxP, fyP);
        const isHot = (!f.isOwn && f.age > 0.2) || f.lifeLeft < 0.65;
        const dangerRad = isHot ? 140 : 95;
        if (fd2 < dangerRad * dangerRad) {
          const fd = Math.sqrt(fd2);
          score -= ((dangerRad - fd) * (isHot ? 3.2 : 1.4)) * deathPenaltyScale;
        }
      }

      // D. Enemy Line-Of-Fire & Laser Crosshair Avoidance (checked at steps 1, 4, 7)
      if (step === 1 || step === 4 || step === 7) {
        for (let i = 0; i < enemyLOFs.length; i++) {
          const lof = enemyLOFs[i];
          const rx = next.x - lof.ex;
          const ry = next.y - lof.ey;
          const along = rx * lof.dirX + ry * lof.dirY;
          if (along > 10 && along < lof.dist + 80) {
            const perp = Math.abs(rx * lof.dirY - ry * lof.dirX);
            const cone = lof.isLaser ? 32 : lof.isBurst ? 42 : 26;
            if (perp < cone) {
              const pen = ((cone - perp) / cone) * 58 * lof.danger * (lof.isLaser ? 2.2 : 1.0);
              score -= pen * deathPenaltyScale;
            }
          }
        }
      }

      // E. Active Gatling Burst Wall-Protection (don't turn firing barrel into a close wall!)
      if (gatlingActive && step <= 3) {
        const gRay = raycastFn(next.x, next.y, next.angle, 0, 48);
        if (gRay && gRay.length) {
          const glen = Math.sqrt(dist2(gRay[0].x1, gRay[0].y1, gRay[0].x2, gRay[0].y2));
          if (glen < 42) score -= 900;
        }
      }

      // F. Don't accidentally overwrite laser/top weapon with weaker powerup
      if (avoidPowerups.length > 0 && step <= 5) {
        for (let i = 0; i < avoidPowerups.length; i++) {
          if (dist2(next.x, next.y, avoidPowerups[i].x, avoidPowerups[i].y) < 30 * 30) {
            score -= 110;
          }
        }
      }

      sx = next.x;
      sy = next.y;
      sa = next.angle;
    }

    // End-of-rollout tactical evaluation
    // 1. Wall & Dead-End Awareness
    const endWallD = minWallDist(sx, sy);
    if (endWallD < TANK_WALL_R + 4 && bulletSegs.length > 0) {
      score -= 22; // Prefer breathing room when bullets are flying
    }
    score -= blockedSteps * 10;

    const endDeg = cellDegree[cellIdx(sx, sy)];
    if (endDeg <= 1 && goal.type !== 'powerup') {
      score -= bulletSegs.length > 0 ? 75 : 28; // Avoid boxing into dead-ends
    } else if (endDeg >= 3 && bulletSegs.length > 0) {
      score += 14;
    }

    // 2. Strategic Waypoint Progress
    const endWpDist = Math.sqrt(dist2(sx, sy, wp.x, wp.y));
    const progress = wpDist - endWpDist;
    const goalWeight = goal.type === 'powerup'
      ? 1.55
      : goal.type === 'survive'
        ? 1.25
        : goal.type === 'cover'
          ? 1.65
          : 1.05;
    score += progress * goalWeight;

    // Encourage facing forward toward distant waypoints instead of reversing long distances
    if (wpDist > 105 && !cand.isAim) {
      const endWpAng = Math.atan2(wp.y - sy, wp.x - sx);
      score -= Math.abs(wrapAngle(endWpAng - sa)) * 16;
    }

    // 3. Aiming Alignment Reward (automatically overridden when bullets threaten!)
    if (wantAim) {
      const endAimErr = Math.abs(wrapAngle(bestShot.angle - sa));
      const aimWeight = weaponSpec.isLaser ? 135 : (bestShot.isDirect ? 78 : 54);
      score += (1 - endAimErr / PI) * aimWeight;
      if (cand.isAim) {
        score += weaponSpec.isLaser ? 32 : 16;
        // Prefer backing slightly if enemy is too close, or holding still for steady shot
        if (goal.enemy) {
          const eD = Math.sqrt(dist2(me.x, me.y, goal.enemy.x, goal.enemy.y));
          if (eD < 110 && cand.move < 0) score += 18;
          else if (eD > 260 && cand.move > 0) score += 12;
          else if (cand.move === 0) score += 10;
        }
      }
    }

    // 4. Unstuck Priority
    if (cand.isUnstuck) score += 95;

    // 5. Mild Hysteresis to eliminate control jitter
    if (Math.sign(cand.turn) === Math.sign(mem.lastTurn) && cand.turn !== 0) score += 6;
    if (Math.sign(cand.move) === Math.sign(mem.lastMove) && cand.move !== 0) score += 5;

    // 6. Keep safe distance from enemy tank collision unless shielded with shotgun
    for (let i = 0; i < enemies.length; i++) {
      const ed2 = dist2(sx, sy, enemies[i].x, enemies[i].y);
      if (ed2 < 52 * 52) {
        score -= (52 - Math.sqrt(ed2)) * 2.4;
      }
    }

    if (score > bestCandScore) {
      bestCandScore = score;
      bestCand = cand;
    }
  }

  let outMove = clamp(bestCand.move, -1, 1);
  let outTurn = clamp(bestCand.turn, -1, 1);

  // =========================================================
  // 9. Final Live Fire & Remote Detonation Decision
  // =========================================================
  let outFire = false;

  // NEVER fire during the 1.8s last-survivor stray-bullet buffer!
  if (enemies.length > 0) {
    // Priority 1: Remote-detonate our flying frag bomb on an enemy
    if (shouldDetonateFrag()) {
      outFire = true;
    } else if (
      time >= 0.35 &&
      (me.cooldown || 0) <= 0 &&
      (activeWeapon !== 'normal' || (me.ammo || 0) > 0)
    ) {
      // Priority 2: Verify live firing along CURRENT me.angle
      if (activeWeapon === 'missile') {
        if (
          bestShot &&
          Math.abs(wrapAngle(bestShot.angle - me.angle)) < 0.45 &&
          isSafeToFire(me.angle, weaponSpec)
        ) {
          outFire = true;
        }
      } else {
        const liveHit = evalShotAngle(me.angle, weaponSpec, true);
        if (liveHit && isSafeToFire(me.angle, weaponSpec)) {
          let allowFire = false;

          if (weaponSpec.isLaser) {
            // Laser: instantaneous kill — fire immediately if verified hit!
            // If enemy has shield and other unshielded enemies exist, hold briefly unless close/late
            if (!liveHit.targetShield || enemies.length === 1 || liveHit.dist < 220 || timeFrac > 0.65) {
              allowFire = true;
            }
          } else if (activeWeapon === 'shotgun') {
            allowFire = (liveHit.isDirect && liveHit.dist <= 325) || (liveHit.bounces <= 1 && liveHit.dist <= 245);
          } else if (activeWeapon === 'gatling') {
            allowFire = (liveHit.isDirect && liveHit.dist <= 430) || (liveHit.bounces <= 1 && liveHit.dist <= 270);
          } else if (activeWeapon === 'frag') {
            allowFire = liveHit.dist >= 95 && liveHit.dist <= 330;
          } else {
            // Normal 5-bullet clip pacing + shield post-break invulnerability pacing
            const ammo = me.ammo || 0;
            const sinceFire = time - (mem.lastFireTime || -10);
            const shieldSpacingOk = !liveHit.targetShield || (time - (mem.lastShieldShotTime || -10) >= 0.36);

            if (shieldSpacingOk) {
              if (ammo >= 4) {
                allowFire = (liveHit.isDirect && liveHit.dist <= 590) || (liveHit.bounces === 1 && liveHit.dist <= 450) || (liveHit.bounces === 2 && liveHit.dist <= 340);
              } else if (ammo >= 2) {
                allowFire = sinceFire >= 0.24 && (
                  (liveHit.isDirect && liveHit.dist <= 460) ||
                  (liveHit.bounces === 1 && liveHit.dist <= 350) ||
                  (timeFrac > 0.7 && liveHit.dist <= 480)
                );
              } else if (ammo === 1) {
                // Keep last bullet for high-confidence kills or close self-defense
                allowFire = (liveHit.isDirect && liveHit.dist <= 290) || (liveHit.bounces === 1 && liveHit.dist <= 200);
              }
            }
          }

          if (allowFire) {
            outFire = true;
            mem.lastFireTime = time;
            if (liveHit.targetShield) mem.lastShieldShotTime = time;
            if (activeWeapon === 'gatling') mem.gatlingEndTime = time + 0.68;
          }
        }
      }
    }
  }

  // Final NaN / Bounds Sanitization
  if (!Number.isFinite(outMove)) outMove = 0;
  if (!Number.isFinite(outTurn)) outTurn = 0;
  outMove = clamp(outMove, -1, 1);
  outTurn = clamp(outTurn, -1, 1);

  mem.lastMove = outMove;
  mem.lastTurn = outTurn;
  mem.lastEnemyCount = enemies.length;

  return {
    move: outMove,
    turn: outTurn,
    fire: !!outFire
  };
}
