function decide(state) {
  const me = state && state.me ? state.me : {};
  const maze = state && state.maze ? state.maze : {};
  const helpers = state && state.helpers ? state.helpers : {};
  const memory = state && state.memory && typeof state.memory === "object"
    ? state.memory
    : {};

  const enemies = Array.isArray(state && state.enemies)
    ? state.enemies.filter(e => e && e.alive !== false)
    : [];
  const bullets = Array.isArray(state && state.bullets) ? state.bullets : [];
  const powerups = Array.isArray(state && state.powerups) ? state.powerups : [];

  const result = { move: 0, turn: 0, fire: false };
  if (me.alive === false || !Number.isFinite(me.x) || !Number.isFinite(me.y)) {
    return result;
  }

  const PI = Math.PI;
  const TAU = PI * 2;
  const tankRadius = Number.isFinite(state.constants && state.constants.tankRadius)
    ? state.constants.tankRadius
    : 13;
  const bulletSpeed = Number.isFinite(state.constants && state.constants.bulletSpeed)
    ? state.constants.bulletSpeed
    : 245;
  const turnSpeed = Number.isFinite(state.constants && state.constants.turnSpeed)
    ? state.constants.turnSpeed
    : 3.4;
  const forwardSpeed = Number.isFinite(state.constants && state.constants.tankSpeed)
    ? state.constants.tankSpeed
    : 118;
  const reverseSpeed = Number.isFinite(state.constants && state.constants.reverseSpeed)
    ? state.constants.reverseSpeed
    : 78;
  const pad = Number.isFinite(maze.pad) ? maze.pad : 16;
  const width = Number.isFinite(maze.width) ? maze.width : 960;
  const height = Number.isFinite(maze.height) ? maze.height : 480;
  const cellSize = Number.isFinite(maze.cellSize) ? maze.cellSize : 96;
  const cols = Number.isFinite(maze.cols) ? maze.cols : 10;
  const rows = Number.isFinite(maze.rows) ? maze.rows : 5;
  const walls = Array.isArray(maze.walls) ? maze.walls : [];
  const frame = (Number.isFinite(memory.frame) ? memory.frame : 0) + 1;
  memory.frame = frame;

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function finite(v, fallback) {
    return Number.isFinite(v) ? v : fallback;
  }

  function wrap(a) {
    while (a > PI) a -= TAU;
    while (a < -PI) a += TAU;
    return a;
  }

  function angleDiff(a, b) {
    return wrap(a - b);
  }

  function distance(x1, y1, x2, y2) {
    return Math.hypot(x2 - x1, y2 - y1);
  }

  function pointSegmentDistance(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lengthSq = dx * dx + dy * dy;
    if (lengthSq < 1e-8) return distance(px, py, x1, y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lengthSq, 0, 1);
    return distance(px, py, x1 + dx * t, y1 + dy * t);
  }

  function pointClearance(x, y) {
    let gap = Math.min(
      x - (pad + 16),
      (pad + width - 16) - x,
      y - (pad + 16),
      (pad + height - 16) - y
    );
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (!w || !Number.isFinite(w.x1) || !Number.isFinite(w.y1) ||
          !Number.isFinite(w.x2) || !Number.isFinite(w.y2)) continue;
      const d = pointSegmentDistance(x, y, w.x1, w.y1, w.x2, w.y2) - 16;
      if (d < gap) gap = d;
    }
    return gap;
  }

  function muzzleAt(angle) {
    return {
      x: me.x + Math.cos(angle) * 18,
      y: me.y + Math.sin(angle) * 18
    };
  }

  function lineOfSight(x1, y1, x2, y2) {
    if (typeof helpers.hasLineOfSight !== "function") return true;
    try {
      return !!helpers.hasLineOfSight(x1, y1, x2, y2);
    } catch (_) {
      return false;
    }
  }

  function getRay(x, y, angle, bounces, maxDist) {
    if (typeof helpers.raycast !== "function") {
      return [{
        x1: x,
        y1: y,
        x2: x + Math.cos(angle) * maxDist,
        y2: y + Math.sin(angle) * maxDist,
        bounceIndex: 0
      }];
    }
    try {
      const path = helpers.raycast(x, y, angle, bounces, maxDist);
      return Array.isArray(path) ? path : [];
    } catch (_) {
      return [];
    }
  }

  function pathPoint(path, travelled) {
    let left = travelled;
    for (let i = 0; i < path.length; i++) {
      const s = path[i];
      const len = distance(s.x1, s.y1, s.x2, s.y2);
      if (left <= len || i === path.length - 1) {
        const t = len > 1e-8 ? clamp(left / len, 0, 1) : 0;
        return { x: s.x1 + (s.x2 - s.x1) * t, y: s.y1 + (s.y2 - s.y1) * t };
      }
      left -= len;
    }
    return { x: me.x, y: me.y };
  }

  function interceptAngle(target, speed, origin) {
    const rx = target.x - origin.x;
    const ry = target.y - origin.y;
    const vx = finite(target.vx, 0);
    const vy = finite(target.vy, 0);
    const a = vx * vx + vy * vy - speed * speed;
    const b = 2 * (rx * vx + ry * vy);
    const c = rx * rx + ry * ry;
    let t = 0;

    if (Math.abs(a) < 1e-7) {
      if (Math.abs(b) > 1e-7) {
        const candidate = -c / b;
        if (candidate > 0) t = candidate;
      }
    } else {
      const disc = b * b - 4 * a * c;
      if (disc >= 0) {
        const root = Math.sqrt(disc);
        const t1 = (-b - root) / (2 * a);
        const t2 = (-b + root) / (2 * a);
        if (t1 > 0 && t2 > 0) t = Math.min(t1, t2);
        else if (t1 > 0) t = t1;
        else if (t2 > 0) t = t2;
      }
    }

    t = clamp(t, 0, 2.5);
    return {
      angle: Math.atan2(ry + vy * t, rx + vx * t),
      x: target.x + vx * t,
      y: target.y + vy * t,
      time: t
    };
  }

  function safeShotPath(angle, type, speed) {
    const muzzle = muzzleAt(angle);
    if (pointClearance(muzzle.x, muzzle.y) < 4) return false;

    const isLaser = type === "laser";
    const path = getRay(muzzle.x, muzzle.y, angle, isLaser ? 3 : 2, isLaser ? 950 : 900);
    if (!path.length) return false;

    for (let i = 0; i < path.length; i++) {
      const s = path[i];
      const len = distance(s.x1, s.y1, s.x2, s.y2);
      const samples = Math.max(2, Math.ceil(len / 20));
      for (let j = 0; j <= samples; j++) {
        const t = j / samples;
        const px = s.x1 + (s.x2 - s.x1) * t;
        const py = s.y1 + (s.y2 - s.y1) * t;
        const travelled = len * t;

        if (isLaser) {
          if ((s.bounceIndex || 0) === 0) continue;
        } else if ((s.bounceIndex || 0) === 0 && travelled / speed < 0.14) {
          continue;
        }

        const elapsed = travelled / Math.max(1, speed);
        const selfX = me.x + finite(me.vx, 0) * Math.min(elapsed, 0.8);
        const selfY = me.y + finite(me.vy, 0) * Math.min(elapsed, 0.8);
        if (distance(px, py, selfX, selfY) < tankRadius + 7) return false;
      }
    }
    return true;
  }

  function predictHitOnRay(path, target, speed, tolerance) {
    let travelledBefore = 0;
    let best = null;

    for (let i = 0; i < path.length; i++) {
      const s = path[i];
      const dx = s.x2 - s.x1;
      const dy = s.y2 - s.y1;
      const len = Math.hypot(dx, dy);
      if (len < 1e-6) continue;

      const vx = finite(target.vx, 0);
      const vy = finite(target.vy, 0);
      let t = clamp(
        ((target.x - s.x1) * dx + (target.y - s.y1) * dy) / (len * len),
        0,
        1
      );

      for (let k = 0; k < 2; k++) {
        const along = travelledBefore + t * len;
        const lead = clamp(along / Math.max(1, speed), 0, 1.8);
        const tx = target.x + vx * lead;
        const ty = target.y + vy * lead;
        t = clamp(((tx - s.x1) * dx + (ty - s.y1) * dy) / (len * len), 0, 1);
      }

      const hitX = s.x1 + dx * t;
      const hitY = s.y1 + dy * t;
      const along = travelledBefore + t * len;
      const lead = clamp(along / Math.max(1, speed), 0, 1.8);
      const tx = target.x + vx * lead;
      const ty = target.y + vy * lead;
      const miss = distance(hitX, hitY, tx, ty);
      const score = miss <= tolerance ? 1 - miss / tolerance : 0;

      if (score > 0 && (!best || score > best.score)) {
        best = { score, along, bounceIndex: s.bounceIndex || 0 };
      }
      travelledBefore += len;
    }

    return best;
  }

  function scanBankShot(kind, targetList) {
    if (!targetList.length) return null;

    const muzzle = muzzleAt(me.angle);
    const laser = kind === "laser";
    const bounces = laser ? 3 : 2;
    const maxDist = laser ? 950 : 900;
    const speed = laser ? 1200 : bulletSpeed;
    const tolerance = tankRadius + 8;
    let best = null;

    function evaluate(angle) {
      const path = getRay(muzzle.x, muzzle.y, angle, bounces, maxDist);
      if (!path.length) return;

      for (let i = 0; i < targetList.length; i++) {
        const e = targetList[i];
        const hit = predictHitOnRay(path, e, speed, tolerance);
        if (!hit) continue;

        const shieldPenalty = e.hasShield ? 0.78 : 1;
        const distancePenalty = 1 / (1 + hit.along / 1600);
        const score = hit.score * shieldPenalty * distancePenalty;
        if (!best || score > best.score) {
          best = {
            angle: wrap(angle),
            targetId: e.id,
            score,
            bounceIndex: hit.bounceIndex,
            path
          };
        }
      }
    }

    const count = 36;
    for (let i = 0; i < count; i++) evaluate(-PI + TAU * i / count);

    if (best) {
      const step = TAU / count;
      const center = best.angle;
      evaluate(center - step * 0.55);
      evaluate(center - step * 0.28);
      evaluate(center + step * 0.28);
      evaluate(center + step * 0.55);
    }
    return best;
  }

  function chooseEnemy() {
    let best = null;
    let bestScore = -Infinity;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!Number.isFinite(e.x) || !Number.isFinite(e.y)) continue;
      const d = distance(me.x, me.y, e.x, e.y);
      const score = (1 / (110 + d)) * (e.hasShield ? 0.78 : 1);
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  const target = chooseEnemy();
  const nearestEnemyDistance = target
    ? distance(me.x, me.y, target.x, target.y)
    : Infinity;

  function pickupValue(p) {
    if (!p || typeof p.type !== "string") return 0;
    if (p.type === "shield") return me.hasShield ? 15 : 240;
    if (p.type === "laser") return 205;
    if (p.type === "missile") return 165;
    if (p.type === "shotgun") return 125;
    if (p.type === "gatling") return 118;
    if (p.type === "frag") return 90;
    return 0;
  }

  let objective = null;
  let objectiveKey = "roam";
  let objectiveScore = -Infinity;

  if (target) {
    objective = { x: target.x, y: target.y };
    objectiveKey = "enemy:" + String(target.id);
    objectiveScore = 35;
  }

  for (let i = 0; i < powerups.length; i++) {
    const p = powerups[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const d = distance(me.x, me.y, p.x, p.y);
    const score = pickupValue(p) - d * 0.52;

    if (score > Math.max(20, objectiveScore)) {
      objective = { x: p.x, y: p.y };
      objectiveKey = "power:" + p.type + ":" +
        Math.round(p.x / 12) + ":" + Math.round(p.y / 12);
      objectiveScore = score;
    }
  }

  if (!objective) {
    objective = {
      x: pad + (Math.floor(cols / 2) + 0.5) * cellSize,
      y: pad + (Math.floor(rows / 2) + 0.5) * cellSize
    };
  }

  let route = memory.route;
  if (!route || route.key !== objectiveKey || frame - finite(route.frame, 0) >= 10) {
    let points = [];
    if (typeof helpers.findPath === "function") {
      try {
        const found = helpers.findPath(me.x, me.y, objective.x, objective.y);
        if (Array.isArray(found)) {
          points = found
            .filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y))
            .slice(0, 60)
            .map(p => ({ x: p.x, y: p.y }));
        }
      } catch (_) {
        points = [];
      }
    }
    route = { key: objectiveKey, frame, points };
    memory.route = route;
  }

  let waypoint = objective;
  const routePoints = route && Array.isArray(route.points) ? route.points : [];

  if (routePoints.length) {
    let first = 0;
    while (first < routePoints.length &&
        distance(me.x, me.y, routePoints[first].x, routePoints[first].y) < 24) {
      first++;
    }

    let selected = Math.min(first, routePoints.length - 1);
    for (let i = first; i < routePoints.length && i < first + 7; i++) {
      if (lineOfSight(me.x, me.y, routePoints[i].x, routePoints[i].y)) selected = i;
      else break;
    }
    waypoint = routePoints[selected];
  }

  const priorX = finite(memory.prevX, me.x);
  const priorY = finite(memory.prevY, me.y);
  const priorMove = finite(memory.lastMove, 0);

  if (distance(me.x, me.y, priorX, priorY) < 2.2 && priorMove !== 0) {
    memory.stuck = Math.min(20, finite(memory.stuck, 0) + 1);
  } else {
    memory.stuck = Math.max(0, finite(memory.stuck, 0) - 1);
  }

  memory.prevX = me.x;
  memory.prevY = me.y;

  const bulletPaths = [];
  const simStep = 0.1;
  const sampleCount = 9;

  for (let i = 0; i < bullets.length; i++) {
    const b = bullets[i];
    if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;

    const vx = finite(b.vx, 0);
    const vy = finite(b.vy, 0);
    const speed = Math.hypot(vx, vy);
    if (speed < 1) continue;

    if (b.ownerId === me.id && finite(b.age, 0) < 0.14 && finite(b.bounces, 0) === 0) {
      continue;
    }

    const d = distance(me.x, me.y, b.x, b.y);
    const toward = ((me.x - b.x) * vx + (me.y - b.y) * vy) / speed;
    if (d > 430 && toward < 0) continue;

    const angle = Math.atan2(vy, vx);
    let path = getRay(b.x, b.y, angle, 2, Math.min(700, speed * 1.2));
    if (!path.length) {
      const len = Math.min(700, speed * 1.2);
      path = [{
        x1: b.x,
        y1: b.y,
        x2: b.x + vx / speed * len,
        y2: b.y + vy / speed * len,
        bounceIndex: 0
      }];
    }

    bulletPaths.push({
      speed,
      path,
      lifeLeft: finite(b.lifeLeft, 10)
    });
  }

  const actions = [];
  const turns = [-1, -0.5, 0, 0.5, 1];
  const moves = [-1, 0, 1];

  for (let mi = 0; mi < moves.length; mi++) {
    for (let ti = 0; ti < turns.length; ti++) {
      const move = moves[mi];
      const turn = turns[ti];
      let x = me.x;
      let y = me.y;
      let angle = finite(me.angle, 0);
      const trajectory = [{ x, y }];
      let invalid = false;

      for (let step = 1; step <= sampleCount; step++) {
        angle = wrap(angle + turn * turnSpeed * simStep);
        const speed = move >= 0 ? move * forwardSpeed : move * reverseSpeed;
        x += Math.cos(angle) * speed * simStep;
        y += Math.sin(angle) * speed * simStep;
        if (pointClearance(x, y) < 0) invalid = true;
        trajectory.push({ x, y });
      }

      let score = invalid ? -45 : 0;
      const startGoalDistance = distance(me.x, me.y, waypoint.x, waypoint.y);
      const endGoalDistance = distance(x, y, waypoint.x, waypoint.y);
      score += (startGoalDistance - endGoalDistance) * 0.012;

      if (target) {
        const endTargetDistance = distance(x, y, target.x, target.y);
        const desiredRange = enemies.length >= 3 ? 220 : 175;
        score -= Math.abs(endTargetDistance - desiredRange) * 0.003;
        const desiredAngle = Math.atan2(target.y - y, target.x - x);
        score += Math.cos(angleDiff(desiredAngle, angle)) * 0.20;

        if (enemies.length >= 2 && endTargetDistance < 105) {
          score -= (105 - endTargetDistance) * 0.045;
        }
      } else {
        score += Math.cos(
          angleDiff(Math.atan2(waypoint.y - y, waypoint.x - x), angle)
        ) * 0.08;
      }

      const clearance = pointClearance(x, y);
      if (clearance < 28) score -= (28 - clearance) * 0.025;
      if (move === 0) score -= 0.025;

      if (memory.stuck >= 4) {
        if (move === 0) score -= 1.8;
        const escapeSign =
          ((Math.floor(finite(me.id, 0)) + frame) % 2 === 0) ? 1 : -1;
        if (move !== 0 && turn === escapeSign) score += 0.5;
      }

      for (let bi = 0; bi < bulletPaths.length; bi++) {
        const item = bulletPaths[bi];
        let closest = Infinity;

        for (let si = 1; si <= sampleCount; si++) {
          const t = si * simStep;
          if (t > item.lifeLeft) continue;
          const bp = pathPoint(item.path, item.speed * t);
          const tp = trajectory[si];
          const sep = distance(tp.x, tp.y, bp.x, bp.y);
          if (sep < closest) closest = sep;
        }

        if (closest < 48) {
          const shieldFactor = me.hasShield ? 0.28 : 1;
          if (closest < tankRadius + 8) score -= 34 * shieldFactor;
          else score -= (48 - closest) * 0.09 * shieldFactor;
        }
      }

      for (let ei = 0; ei < enemies.length; ei++) {
        const e = enemies[ei];
        const ex = e.x + finite(e.vx, 0) * 0.9;
        const ey = e.y + finite(e.vy, 0) * 0.9;
        const d = distance(x, y, ex, ey);
        if (d < 38) score -= (38 - d) * 0.08;
      }

      actions.push({ move, turn, score });
    }
  }

  actions.sort((a, b) => b.score - a.score);
  const chosen = actions[0] || { move: 0, turn: 0 };
  result.move = chosen.move;
  result.turn = chosen.turn;
  memory.lastMove = result.move;

  let directShot = null;
  let bestVisibleScore = -Infinity;
  const muzzle = muzzleAt(finite(me.angle, 0));

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    const lead = interceptAngle(e, bulletSpeed, muzzle);
    if (!lineOfSight(muzzle.x, muzzle.y, lead.x, lead.y)) continue;

    const d = distance(me.x, me.y, e.x, e.y);
    const score = (1 / (100 + d)) * (e.hasShield ? 0.75 : 1);

    if (score > bestVisibleScore) {
      bestVisibleScore = score;
      directShot = {
        target: e,
        angle: lead.angle,
        distance: d,
        predicted: { x: lead.x, y: lead.y }
      };
    }
  }

  const weapon = typeof me.powerup === "string" ? me.powerup : null;
  const charges = Number.isFinite(me.powerupCharges) ? me.powerupCharges : 0;
  const activeWeapon = weapon && charges > 0 ? weapon : null;

  let bankShot = null;
  const needsBank = enemies.length > 0 && (!directShot || activeWeapon === "laser");

  if (needsBank && (frame % 8 === 0 || !memory.bankShot)) {
    bankShot = scanBankShot(activeWeapon === "laser" ? "laser" : "bullet", enemies);
    memory.bankShot = bankShot
      ? {
          angle: bankShot.angle,
          targetId: bankShot.targetId,
          score: bankShot.score,
          frame,
          kind: activeWeapon === "laser" ? "laser" : "bullet"
        }
      : null;
  } else if (memory.bankShot && frame - finite(memory.bankShot.frame, 0) <= 8) {
    bankShot = memory.bankShot;
  }

  let aimAngle = directShot ? directShot.angle : null;
  if (!directShot && bankShot && bankShot.score > 0.12) aimAngle = bankShot.angle;
  if (aimAngle === null && target) {
    aimAngle = Math.atan2(target.y - me.y, target.x - me.x);
  }

  if (aimAngle !== null) {
    const delta = angleDiff(aimAngle, finite(me.angle, 0));
    const wantedTurn = clamp(delta / Math.max(0.05, turnSpeed * (1 / 60) * 2), -1, 1);
    result.turn = clamp(result.turn * 0.58 + wantedTurn * 0.42, -1, 1);
  }

  const cooldownReady = finite(me.cooldown, 0) <= 0;
  const ammo = Number.isFinite(me.ammo) ? me.ammo : 0;
  const currentAngle = finite(me.angle, 0);
  const weaponShotAngle = directShot
    ? directShot.angle
    : (bankShot ? bankShot.angle : null);

  if (enemies.length > 0 && cooldownReady && weaponShotAngle !== null) {
    const aimError = Math.abs(angleDiff(weaponShotAngle, currentAngle));

    if (activeWeapon === "laser") {
      const angle = directShot ? directShot.angle : bankShot.angle;
      const safe = safeShotPath(angle, "laser", 1200);
      const hit = directShot || (bankShot && bankShot.score > 0.16);
      if (hit && safe && aimError < 0.095) result.fire = true;

    } else if (activeWeapon === "missile") {
      if (target && nearestEnemyDistance > 135 && aimError < 0.16) {
        result.fire = true;
      }

    } else if (activeWeapon === "shotgun") {
      if (directShot && directShot.distance < 310 && aimError < 0.19 &&
          safeShotPath(directShot.angle, "shotgun", 275)) {
        result.fire = true;
      }

    } else if (activeWeapon === "gatling") {
      if (directShot && directShot.distance < 650 && aimError < 0.14 &&
          safeShotPath(directShot.angle, "gatling", 305)) {
        result.fire = true;
      }

    } else if (activeWeapon === "frag") {
      let ownedFrag = null;
      for (let i = 0; i < bullets.length; i++) {
        const b = bullets[i];
        if (b && b.ownerId === me.id &&
            String(b.type || "").toLowerCase().indexOf("frag") >= 0) {
          ownedFrag = b;
          break;
        }
      }

      if (ownedFrag) {
        if (finite(ownedFrag.age, 0) >= 0.28 && target &&
            distance(ownedFrag.x, ownedFrag.y, target.x, target.y) < 165 &&
            distance(me.x, me.y, ownedFrag.x, ownedFrag.y) > 90) {
          result.fire = true;
        }
      } else if (directShot && directShot.distance > 105 &&
                 directShot.distance < 370 && aimError < 0.15 &&
                 safeShotPath(directShot.angle, "frag", 190)) {
        result.fire = true;
      }

    } else if (ammo > 0) {
      const chosenShot = directShot
        ? { angle: directShot.angle, score: 1, distance: directShot.distance }
        : bankShot;

      if (chosenShot && aimError < 0.105 &&
          (directShot || chosenShot.score > 0.22) &&
          (!directShot || directShot.distance < 720) &&
          safeShotPath(chosenShot.angle, "bullet", bulletSpeed)) {
        result.fire = true;
      }
    }
  }

  return result;
}
