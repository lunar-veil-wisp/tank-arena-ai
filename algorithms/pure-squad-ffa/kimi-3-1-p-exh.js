function decide(state) {
try {
if (!state || !state.me) return { move: 0, turn: 0, fire: false };
const me = state.me;
if (me.alive === false) return { move: 0, turn: 0, fire: false };

const PI = Math.PI;
const TAU = PI * 2;
const DT = 1 / 60;
const maze = state.maze || {};
const H = state.helpers || {};
const C = state.constants || {};
const foes = (Array.isArray(state.enemies) ? state.enemies : []).filter(function (e) {
  return e && e.alive !== false;
});
const bullets = Array.isArray(state.bullets) ? state.bullets : [];
const items = Array.isArray(state.powerups) ? state.powerups : [];
const time = Number.isFinite(state.time) ? state.time : 0;
const cols = maze.cols || 10;
const rows = maze.rows || 5;
const cs = maze.cellSize || 96;
const pad = Number.isFinite(maze.pad) ? maze.pad : 16;
const width = maze.width || cols * cs;
const height = maze.height || rows * cs;
const tankR = C.tankRadius || 13;
const fwdSpeed = C.tankSpeed || 118;
const revSpeed = C.reverseSpeed || 78;
const turnSpeed = C.turnSpeed || 3.4;
const normalSpeed = C.bulletSpeed || 245;
const memory = state.memory || (state.memory = {});

if (Number.isFinite(memory.lastTime) && time < memory.lastTime - 0.5) {
  memory.traj = [];
  memory.path = [];
  memory.bank = null;
  memory.targetId = null;
  memory.stuck = 0;
  memory.escapeUntil = 0;
  memory.gatlingUntil = 0;
}
memory.lastTime = time;
memory.frame = (memory.frame || 0) + 1;
const frame = memory.frame;

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

function num(v, d) {
  return Number.isFinite(v) ? v : d;
}

function normAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function angleDiff(a, b) {
  return normAngle(a - b);
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pointSegD2(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0.000001 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  const x = x1 + dx * t - px;
  const y = y1 + dy * t - py;
  return x * x + y * y;
}

function segClosest(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const l2 = len * len;
  let t = l2 > 0.000001 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  const qx = x1 + dx * t;
  const qy = y1 + dy * t;
  return { d: Math.hypot(px - qx, py - qy), t: t, len: len };
}

function los(x1, y1, x2, y2) {
  if (![x1, y1, x2, y2].every(Number.isFinite)) return false;
  try {
    return !!H.hasLineOfSight(x1, y1, x2, y2);
  } catch (e) {
    return false;
  }
}

function cast(x, y, a, bounces, maxDist) {
  try {
    const result = H.raycast(x, y, a, bounces, maxDist);
    if (Array.isArray(result) && result.length) return result;
  } catch (e) {}
  return [{
    x1: x,
    y1: y,
    x2: x + Math.cos(a) * maxDist,
    y2: y + Math.sin(a) * maxDist,
    bounceIndex: 0
  }];
}

function clearAt(x, y, radius) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (x < pad + radius || x > pad + width - radius ||
      y < pad + radius || y > pad + height - radius) return false;

  const r = Math.floor((y - pad) / cs);
  const c = Math.floor((x - pad) / cs);
  const rr2 = radius * radius;
  const h = maze.hWalls || [];
  const v = maze.vWalls || [];

  for (let rr = r - 1; rr <= r + 1; rr++) {
    if (rr < 0 || rr >= rows) continue;
    for (let cc = c - 1; cc <= c + 1; cc++) {
      if (cc < 0 || cc >= cols) continue;
      const x1 = pad + cc * cs;
      const x2 = x1 + cs;
      const y1 = pad + rr * cs;
      const y2 = y1 + cs;

      if (h[rr] && h[rr][cc] &&
          pointSegD2(x, y, x1, y1, x2, y1) < rr2) return false;
      if (h[rr + 1] && h[rr + 1][cc] &&
          pointSegD2(x, y, x1, y2, x2, y2) < rr2) return false;
      if (v[rr] && v[rr][cc] &&
          pointSegD2(x, y, x1, y1, x1, y2) < rr2) return false;
      if (v[rr] && v[rr][cc + 1] &&
          pointSegD2(x, y, x2, y1, x2, y2) < rr2) return false;
    }
  }
  return true;
}

function navLos(a, b) {
  if (!los(a.x, a.y, b.x, b.y)) return false;
  const mx = (a.x + b.x) * 0.5;
  const my = (a.y + b.y) * 0.5;
  return clearAt(mx, my, tankR + 4) && clearAt(b.x, b.y, tankR + 3);
}

function isMissile(b) {
  return b.type === "missile" || b.type === "homing";
}

function isFrag(b) {
  return b.type === "frag" || b.type === "bomb";
}

function makeTrajectory(b, bounceCount, directOnly) {
  const vx = num(b.vx, 0);
  const vy = num(b.vy, 0);
  const speed = Math.hypot(vx, vy);
  if (speed < 1) return null;

  const homing = isMissile(b);
  const life = Math.max(0, Math.min(num(b.lifeLeft, 8.5), 1.45));
  const maxDist = Math.max(10, Math.min(1100, speed * life));
  const angle = Math.atan2(vy, vx);
  let raw = [];

  if (!homing && !directOnly) {
    raw = cast(b.x, b.y, angle, bounceCount, maxDist);
  }

  const segs = [];
  const cum = [0];
  if (!homing && !directOnly) {
    for (let i = 0; i < raw.length; i++) {
      const s = raw[i];
      const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
      if (!(len > 0.001)) continue;
      segs.push({
        x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2,
        len: len,
        ux: (s.x2 - s.x1) / len,
        uy: (s.y2 - s.y1) / len
      });
      cum.push(cum[cum.length - 1] + len);
    }
  }

  if (!homing && !segs.length) {
    segs.push({
      x1: b.x, y1: b.y,
      x2: b.x + vx / speed * maxDist,
      y2: b.y + vy / speed * maxDist,
      len: maxDist,
      ux: vx / speed,
      uy: vy / speed
    });
    cum.push(maxDist);
  }

  return {
    x: b.x, y: b.y,
    vx: vx, vy: vy,
    speed: speed,
    radius: num(b.radius, C.bulletRadius || 3.5),
    ownerId: b.ownerId,
    age: num(b.age, 0),
    bounces: num(b.bounces, 0),
    type: b.type || "",
    homing: homing,
    frag: isFrag(b),
    life: life,
    bornAt: time,
    segs: segs,
    cum: cum,
    total: cum[cum.length - 1] || maxDist
  };
}

function bulletPosition(rec, dt, target) {
  if (dt < 0 || dt > rec.life) return null;

  if (rec.homing) {
    const tx = target ? target.x : me.x;
    const ty = target ? target.y : me.y;
    const dx = tx - rec.x;
    const dy = ty - rec.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.001) return { x: rec.x, y: rec.y };
    const travel = Math.min(d, rec.speed * dt);
    return { x: rec.x + dx / d * travel, y: rec.y + dy / d * travel };
  }

  let travel = rec.speed * dt;
  if (travel > rec.total) return null;

  for (let i = 0; i < rec.segs.length; i++) {
    if (travel <= rec.cum[i + 1] + 0.0001) {
      const s = rec.segs[i];
      const local = Math.max(0, travel - rec.cum[i]);
      return { x: s.x1 + s.ux * local, y: s.y1 + s.uy * local };
    }
  }

  const last = rec.segs[rec.segs.length - 1];
  return last ? { x: last.x2, y: last.y2 } : null;
}

if (!Array.isArray(memory.traj)) memory.traj = [];
const previousBulletCount = memory.bulletCount || 0;
if (!memory.trajFrame || frame - memory.trajFrame >= 3 ||
    (previousBulletCount > 0 && bullets.length === 0)) {
  const ranked = bullets.map(function (b) {
    const vx = num(b.vx, 0);
    const vy = num(b.vy, 0);
    const sp2 = vx * vx + vy * vy;
    let t = sp2 > 1 ? ((me.x - b.x) * vx + (me.y - b.y) * vy) / sp2 : 0;
    t = clamp(t, 0, 1);
    const px = b.x + vx * t;
    const py = b.y + vy * t;
    const closest = Math.hypot(px - me.x, py - me.y);
    const d = Math.hypot(b.x - me.x, b.y - me.y);
    return {
      b: b,
      closest: closest,
      priority: closest + d * 0.055 - (isMissile(b) ? 90 : 0)
    };
  }).sort(function (a, b) {
    return a.priority - b.priority;
  });

  const trajectories = [];
  const count = Math.min(12, ranked.length);
  for (let i = 0; i < count; i++) {
    const r = ranked[i];
    const d = Math.hypot(r.b.x - me.x, r.b.y - me.y);
    let bounces = i < 7 && (r.closest < 145 || d < 310) ? 2 : (i < 10 ? 1 : 0);
    if (isMissile(r.b)) bounces = 0;
    const rec = makeTrajectory(r.b, bounces, false);
    if (rec) trajectories.push(rec);
  }
  memory.traj = trajectories;
  memory.trajFrame = frame;
}
memory.bulletCount = bullets.length;

const fresh = [];
if (frame - memory.trajFrame > 0) {
  for (let i = 0; i < bullets.length; i++) {
    if (num(bullets[i].age, 1) < 0.075) {
      const rec = makeTrajectory(bullets[i], 0, true);
      if (rec) fresh.push(rec);
    }
  }
}
const riskBullets = memory.traj.concat(fresh);
const shieldRiskFactor = me.hasShield ? 0.64 : 1;

function riskSegment(p0, p1, ahead0, ahead1) {
  let risk = 0;
  const weight = 1 / (1 + ahead1 * 0.75);

  for (let i = 0; i < riskBullets.length; i++) {
    const rec = riskBullets[i];
    const dt0 = time - rec.bornAt + ahead0;
    const dt1 = time - rec.bornAt + ahead1;

    if (rec.ownerId === me.id && rec.bounces === 0 &&
        rec.age + dt1 < 0.12) continue;

    let b0 = bulletPosition(rec, Math.max(0, dt0), p0);
    let b1 = bulletPosition(rec, Math.max(0, dt1), p1);
    if (!b0 && !b1) continue;
    if (!b0) b0 = b1;
    if (!b1) b1 = b0;

    const r0x = b0.x - p0.x;
    const r0y = b0.y - p0.y;
    const rvx = (b1.x - p1.x) - r0x;
    const rvy = (b1.y - p1.y) - r0y;
    const vv = rvx * rvx + rvy * rvy;
    let t = vv > 0.000001 ? -(r0x * rvx + r0y * rvy) / vv : 0;
    t = clamp(t, 0, 1);
    const dx = r0x + rvx * t;
    const dy = r0y + rvy * t;
    const d = Math.hypot(dx, dy);

    let extraRadius = 0;
    if (rec.frag && rec.life - dt1 < 0.18) extraRadius = 42;
    const hit = tankR + rec.radius + 1.5 + extraRadius;

    if (d < hit + 2) {
      risk += (rec.homing ? 2300 : 1800) * weight;
    } else if (d < hit + 64) {
      const q = (hit + 64 - d) / 64;
      risk += q * q * 105 * weight;
    }
  }
  return risk * shieldRiskFactor;
}

const enemyInfo = foes.map(function (e) {
  const d = Math.hypot(e.x - me.x, e.y - me.y);
  return {
    ref: e,
    id: e.id,
    x: e.x, y: e.y,
    vx: num(e.vx, 0), vy: num(e.vy, 0),
    angle: num(e.angle, 0),
    d: d,
    los: los(e.x, e.y, me.x, me.y)
  };
});

function positionalRisk(x, y) {
  let risk = 0;
  for (let i = 0; i < enemyInfo.length; i++) {
    const e = enemyInfo[i];
    const dx = x - e.x;
    const dy = y - e.y;
    const d = Math.hypot(dx, dy);

    if (d < 82) risk += (82 - d) * 0.09;

    if (e.los && d < 570) {
      const ca = Math.cos(e.angle);
      const sa = Math.sin(e.angle);
      const projection = dx * ca + dy * sa;
      const perpendicular = Math.abs(dx * sa - dy * ca);
      const currentAim = Math.abs(angleDiff(
        Math.atan2(me.y - e.y, me.x - e.x),
        e.angle
      ));

      if (projection > 0 && perpendicular < 55 && currentAim < 1.25) {
        let mult = 1;
        if (e.ref.powerup === "laser") mult = 4;
        else if (e.ref.powerup === "shotgun" || e.ref.powerup === "gatling") mult = 2;
        else if (e.ref.powerup === "missile") mult = 1.5;
        risk += (55 - perpendicular) * 0.033 * (1.3 - currentAim) * mult;
      }
    }
  }
  return risk;
}

let target = null;
let targetScore = Infinity;
for (let i = 0; i < enemyInfo.length; i++) {
  const e = enemyInfo[i];
  let score = e.d + (e.los ? 0 : 105) + (e.ref.hasShield ? 32 : 0);
  if (e.id === memory.targetId) score -= 55;
  if (e.ref.powerup === "laser" || e.ref.powerup === "missile") score -= 22;
  if (score < targetScore) {
    targetScore = score;
    target = e;
  }
}
memory.targetId = target ? target.id : null;

const weapon = me.powerup && num(me.powerupCharges, 1) > 0 ? me.powerup : null;
let solution = null;

function weaponSpeed(w) {
  if (w === "gatling") return 305;
  if (w === "shotgun") return 275;
  if (w === "frag") return 190;
  if (w === "missile") return 175;
  return normalSpeed;
}

if (target && weapon !== "missile") {
  let bestDirectScore = Infinity;
  for (let i = 0; i < enemyInfo.length; i++) {
    const e = enemyInfo[i];
    if (!e.los) continue;

    let px = e.x;
    let py = e.y;
    if (weapon !== "laser") {
      const speed = weaponSpeed(weapon);
      for (let k = 0; k < 2; k++) {
        const flight = Math.hypot(px - me.x, py - me.y) / speed;
        const lead = Math.min(flight, 1.8) * 0.84;
        px = e.x + e.vx * lead;
        py = e.y + e.vy * lead;
      }
    }

    if (!los(me.x, me.y, px, py)) continue;
    const angle = Math.atan2(py - me.y, px - me.x);
    const score = Math.abs(angleDiff(angle, me.angle)) * 95 +
      e.d * 0.045 + (e.id === memory.targetId ? -25 : 0);

    if (score < bestDirectScore) {
      bestDirectScore = score;
      solution = { angle: angle, kind: "direct", enemy: e };
    }
  }
}

function traceShot(angle, w) {
  const laser = w === "laser";
  const speed = laser ? 1000000 : weaponSpeed(w);
  const radius = w === "gatling" ? 2.6 :
    w === "shotgun" ? 3 : w === "frag" ? 5.2 : 3.5;
  const bounces = laser ? 3 : w === "frag" ? 1 :
    w === "gatling" || w === "shotgun" ? 1 : 2;
  const maxDist = laser ? 950 : w === "frag" ? 370 :
    w === "gatling" ? 720 : w === "shotgun" ? 620 : 1050;

  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const sx = me.x + ca * 18;
  const sy = me.y + sa * 18;

  if (!clearAt(sx, sy, 4.2) ||
      !los(me.x, me.y, me.x + ca * 22, me.y + sa * 22)) {
    return { safe: false, hit: false, hitDist: Infinity, hitBounces: 0 };
  }

  const segments = cast(sx, sy, angle, bounces, maxDist);
  let traveled = 0;
  let selfAt = Infinity;
  let hitAt = Infinity;
  let hitBounces = 0;

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    if (!(len > 0.001)) continue;
    const bounce = num(s.bounceIndex, 0);

    if (bounce > 0) {
      let info = segClosest(me.x, me.y, s.x1, s.y1, s.x2, s.y2);
      let arrival = laser ? 0 : (traveled + info.t * len) / speed;
      let futureX = me.x + num(me.vx, 0) * Math.min(arrival, 0.55) * 0.72;
      let futureY = me.y + num(me.vy, 0) * Math.min(arrival, 0.55) * 0.72;
      let futureInfo = segClosest(futureX, futureY, s.x1, s.y1, s.x2, s.y2);
      const selfDistance = Math.min(info.d, futureInfo.d);

      if (selfDistance < tankR + radius + 5) {
        selfAt = Math.min(selfAt, traveled + futureInfo.t * len);
      }
    }

    for (let j = 0; j < enemyInfo.length; j++) {
      const e = enemyInfo[j];
      let info = segClosest(e.x, e.y, s.x1, s.y1, s.x2, s.y2);
      let arrival = laser ? 0 : (traveled + info.t * len) / speed;
      const lead = laser ? 0 : Math.min(arrival, 2.2) * 0.84;
      const px = e.x + e.vx * lead;
      const py = e.y + e.vy * lead;
      info = segClosest(px, py, s.x1, s.y1, s.x2, s.y2);

      if (info.d < tankR + radius + 1.3) {
        const at = traveled + info.t * len;
        if (at < hitAt) {
          hitAt = at;
          hitBounces = bounce;
        }
      }
    }
    traveled += len;
  }

  const hit = hitAt < Infinity;
  const unsafeAfterHit = laser || w === "frag";
  const safe = selfAt === Infinity ||
    (!unsafeAfterHit && hit && hitAt < selfAt - 1);

  return {
    safe: safe,
    hit: hit,
    hitDist: hitAt,
    hitBounces: hitBounces,
    selfDist: selfAt
  };
}

function reflectPoint(p, wall) {
  if (Math.abs(wall.x2 - wall.x1) < 0.01) {
    return { x: 2 * wall.x1 - p.x, y: p.y };
  }
  if (Math.abs(wall.y2 - wall.y1) < 0.01) {
    return { x: p.x, y: 2 * wall.y1 - p.y };
  }
  return null;
}

function scanBankShot() {
  if (!target || !Array.isArray(maze.walls)) return null;
  const w = weapon || "normal";
  const walls = maze.walls.filter(function (s) {
    return Math.abs(s.x2 - s.x1) < 0.01 || Math.abs(s.y2 - s.y1) < 0.01;
  }).map(function (s) {
    const mx = (s.x1 + s.x2) * 0.5;
    const my = (s.y1 + s.y2) * 0.5;
    return {
      wall: s,
      score: Math.min(
        Math.hypot(mx - me.x, my - me.y),
        Math.hypot(mx - target.x, my - target.y)
      )
    };
  }).sort(function (a, b) {
    return a.score - b.score;
  }).slice(0, 7).map(function (v) {
    return v.wall;
  });

  const predicted = {
    x: target.x + target.vx * (w === "laser" ? 0 : 0.32),
    y: target.y + target.vy * (w === "laser" ? 0 : 0.32)
  };
  const angles = [];

  function addAngle(p) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    const a = Math.atan2(p.y - me.y, p.x - me.x);
    if (Number.isFinite(a)) angles.push(a);
  }

  for (let i = 0; i < walls.length; i++) {
    addAngle(reflectPoint(predicted, walls[i]));
  }
  for (let i = 0; i < Math.min(5, walls.length); i++) {
    for (let j = 0; j < Math.min(5, walls.length); j++) {
      if (i === j) continue;
      const first = reflectPoint(predicted, walls[j]);
      const second = first ? reflectPoint(first, walls[i]) : null;
      addAngle(second);
    }
  }
  for (let k = 0; k < 6; k++) {
    angles.push(normAngle(me.angle + k * TAU / 6));
  }

  let best = null;
  let bestScore = Infinity;
  const limit = Math.min(26, angles.length);

  for (let i = 0; i < limit; i++) {
    const tr = traceShot(angles[i], w);
    if (!tr.safe || !tr.hit || tr.hitBounces < 1) continue;
    const score = Math.abs(angleDiff(angles[i], me.angle)) * 22 +
      tr.hitDist * 0.006 + tr.hitBounces * 1.7;
    if (score < bestScore) {
      bestScore = score;
      best = { angle: angles[i], enemyId: target.id, score: score };
    }
  }
  return best;
}

const bankAllowed = !weapon || weapon === "laser";
const resourceReady = weapon === "laser" ||
  (!weapon && num(me.ammo, 0) > 0);

if (!solution && target && bankAllowed && resourceReady &&
    num(me.cooldown, 0) < 0.12 &&
    (!memory.nextBank || frame >= memory.nextBank)) {
  memory.bank = scanBankShot();
  memory.bankFrame = frame;
  memory.nextBank = frame + 10 + frame % 3;
}

if (!solution && memory.bank && frame - (memory.bankFrame || 0) <= 14) {
  const bankTarget = enemyInfo.find(function (e) {
    return e.id === memory.bank.enemyId;
  });
  if (bankTarget) {
    solution = {
      angle: memory.bank.angle,
      kind: "bank",
      enemy: bankTarget
    };
  }
}

if (!solution && target && weapon === "missile") {
  solution = {
    angle: Math.atan2(target.y - me.y, target.x - me.x),
    kind: "missile",
    enemy: target
  };
}

let chosenItem = null;
let chosenItemScore = -Infinity;
for (let i = 0; i < items.length; i++) {
  const p = items[i];
  const d = Math.hypot(p.x - me.x, p.y - me.y);
  let value = 55;
  if (p.type === "shield") value = me.hasShield ? 30 : 108;
  else if (p.type === "laser") value = weapon === "laser" ? 20 : 100;
  else if (p.type === "missile") value = 76;
  else if (p.type === "gatling") value = 68;
  else if (p.type === "shotgun") value = 64;
  else if (p.type === "frag") value = 54;

  if (weapon === "laser" && p.type !== "shield" && p.type !== "laser") value -= 55;
  if (weapon === p.type) value -= 25;

  let danger = 0;
  for (let j = 0; j < bullets.length; j++) {
    if (Math.hypot(bullets[j].x - p.x, bullets[j].y - p.y) < 85) danger += 28;
  }

  const score = value - d * 0.17 - danger;
  if (score > chosenItemScore) {
    chosenItemScore = score;
    chosenItem = p;
  }
}

let itemGoal = null;
if (chosenItem) {
  const d = Math.hypot(chosenItem.x - me.x, chosenItem.y - me.y);
  if (chosenItemScore > 43 ||
      (!weapon && chosenItemScore > 20) ||
      (chosenItem.type === "shield" && !me.hasShield && d < 390 && chosenItemScore > 15) ||
      (time > 96 && d < 460 && chosenItemScore > 10)) {
    itemGoal = chosenItem;
  }
}

let goal = itemGoal;
let directCombat = false;
if (!goal && target) {
  goal = { x: target.x, y: target.y };
  directCombat = target.los && target.d < 560;
}

let waypoint = null;
let usingPath = !!goal && !directCombat;

if (usingPath) {
  const goalMoved = !memory.pathGoal ||
    Math.hypot(goal.x - memory.pathGoal.x, goal.y - memory.pathGoal.y) > 68;

  if (goalMoved || !Array.isArray(memory.path) ||
      !memory.nextPath || frame >= memory.nextPath) {
    let path = [];
    try {
      const result = H.findPath(me.x, me.y, goal.x, goal.y);
      if (Array.isArray(result)) path = result.slice(0, 45);
    } catch (e) {}
    memory.path = path;
    memory.pathGoal = { x: goal.x, y: goal.y };
    memory.nextPath = frame + 12 + frame % 5;
  }

  const path = Array.isArray(memory.path) ? memory.path : [];
  while (path.length && Math.hypot(path[0].x - me.x, path[0].y - me.y) < 27) {
    path.shift();
  }

  if (path.length) {
    let index = 0;
    const limit = Math.min(3, path.length);
    for (let i = 0; i < limit; i++) {
      if (navLos(me, path[i])) index = i;
      else break;
    }
    waypoint = path[index];
    if (index > 0) memory.path = path.slice(index);
  } else if (navLos(me, goal)) {
    waypoint = goal;
  }
}

let desiredX = 0;
let desiredY = 0;

if (directCombat && target) {
  const d = Math.max(1, target.d);
  const rx = (target.x - me.x) / d;
  const ry = (target.y - me.y) / d;
  let idealRange = 265;
  if (weapon === "shotgun" || weapon === "gatling") idealRange = 190;
  else if (weapon === "laser" || weapon === "missile") idealRange = 325;
  else if (weapon === "frag") idealRange = 300;
  if (time > 96) idealRange -= 65;
  if (me.hasShield) idealRange -= 25;

  let radial = 0;
  if (d > idealRange + 55) radial = 1;
  else if (d < idealRange - 55) radial = -1.15;
  if (d < 115) radial = -1.5;

  memory.orbitSign = memory.orbitSign || 1;
  if (frame % 150 === 0) memory.orbitSign *= -1;
  const tangent = radial === 0 ? 0.52 : 0.24;
  desiredX = rx * radial - ry * tangent * memory.orbitSign;
  desiredY = ry * radial + rx * tangent * memory.orbitSign;
} else if (waypoint) {
  desiredX = waypoint.x - me.x;
  desiredY = waypoint.y - me.y;
}

let desiredLength = Math.hypot(desiredX, desiredY);
if (desiredLength > 0.001) {
  desiredX /= desiredLength;
  desiredY /= desiredLength;
}

const speedNow = Math.hypot(num(me.vx, 0), num(me.vy, 0));
if (memory.lastAction && Math.abs(memory.lastAction.m) > 0.4 &&
    speedNow < 11 && desiredLength > 20) {
  memory.stuck = (memory.stuck || 0) + 1;
} else {
  memory.stuck = Math.max(0, (memory.stuck || 0) - 2);
}

if (memory.stuck > 43) {
  memory.escapeUntil = frame + 48;
  memory.escapeTurn = frame % 2 ? 1 : -1;
  memory.orbitSign = -(memory.orbitSign || 1);
  memory.path = [];
  memory.nextPath = frame + 20;
  memory.stuck = 0;
}

const escaping = frame < (memory.escapeUntil || 0);
if (escaping) {
  desiredX = -Math.cos(me.angle);
  desiredY = -Math.sin(me.angle);
  desiredLength = 1;
}

let aimTurn = 0;
if (solution) {
  aimTurn = clamp(angleDiff(solution.angle, me.angle) * 2.4, -1, 1);
}

let navMove = 1;
let navTurn = 0;
if (desiredLength > 0.001) {
  const heading = Math.atan2(desiredY, desiredX);
  const forwardDiff = angleDiff(heading, me.angle);
  const backwardDiff = angleDiff(heading, normAngle(me.angle + PI));
  if (Math.abs(backwardDiff) < Math.abs(forwardDiff)) {
    navMove = -1;
    navTurn = clamp(backwardDiff * 1.9, -1, 1);
  } else {
    navTurn = clamp(forwardDiff * 1.9, -1, 1);
  }
}

const actions = [
  { m: navMove, t: navTurn },
  { m: 1, t: aimTurn },
  { m: 0, t: aimTurn },
  { m: -1, t: aimTurn },
  { m: 1, t: 0 },
  { m: 1, t: -1 },
  { m: 1, t: 1 },
  { m: 1, t: -0.55 },
  { m: 1, t: 0.55 },
  { m: -1, t: 0 },
  { m: -1, t: -1 },
  { m: -1, t: 1 },
  { m: 0.55, t: 0 },
  { m: 0, t: -1 },
  { m: 0, t: 1 },
  { m: 0, t: 0 }
];
if (escaping) actions.unshift({ m: -1, t: memory.escapeTurn || 1 });

function evaluateAction(action, critical) {
  let x = me.x;
  let y = me.y;
  let angle = me.angle;
  let risk = 0;
  let blocked = 0;
  const step = 0.1;
  const steps = foes.length === 0 ? 10 : 8;

  for (let i = 0; i < steps; i++) {
    const oldX = x;
    const oldY = y;
    angle = normAngle(angle + action.t * turnSpeed * step);

    const velocity = action.m >= 0 ?
      fwdSpeed * action.m : revSpeed * action.m;
    const intendedX = Math.cos(angle) * velocity * step;
    const intendedY = Math.sin(angle) * velocity * step;
    const nx = x + intendedX;
    const ny = y + intendedY;

    if (clearAt(nx, ny, tankR + 3)) {
      x = nx;
      y = ny;
    } else if (clearAt(nx, y, tankR + 3)) {
      x = nx;
      blocked += Math.abs(intendedY);
    } else if (clearAt(x, ny, tankR + 3)) {
      y = ny;
      blocked += Math.abs(intendedX);
    } else {
      blocked += Math.hypot(intendedX, intendedY);
    }

    risk += riskSegment(
      { x: oldX, y: oldY },
      { x: x, y: y },
      i * step,
      (i + 1) * step
    );
    risk += positionalRisk(x, y) * step * 1.5;

    if (!clearAt(x, y, tankR + 2.5)) risk += 5000;
  }

  let score = risk;
  if (desiredLength > 0.001) {
    const progress = (x - me.x) * desiredX + (y - me.y) * desiredY;
    score -= progress * (critical ? 0.14 : 1.35);
  }

  if (solution) {
    const aimError = Math.abs(angleDiff(angle, solution.angle));
    score += aimError * (critical ? 1.8 : solution.kind === "bank" ? 16 : 12);
  }

  score += blocked * (critical ? 0.1 : 0.65);
  if (time > 100 && action.m === 0) score += 2.2;
  if (memory.lastAction) {
    score += Math.abs(action.m - memory.lastAction.m) * 0.12;
    score += Math.abs(action.t - memory.lastAction.t) * 0.08;
  }

  return { score: score, risk: risk, action: action, angle: angle };
}

const baseEvaluation = evaluateAction({ m: 0, t: 0 }, false);
const critical = baseEvaluation.risk > 105;
let best = null;

for (let i = 0; i < actions.length; i++) {
  const evaluation = evaluateAction(actions[i], critical);
  if (!best || evaluation.score < best.score) best = evaluation;
}

const chosen = best ? best.action : { m: 0, t: 0 };
memory.lastAction = chosen;

let fire = false;

if (foes.length > 0) {
  let ownFrag = null;
  for (let i = 0; i < bullets.length; i++) {
    const b = bullets[i];
    if (b.ownerId === me.id && isFrag(b)) {
      ownFrag = b;
      break;
    }
  }

  if (ownFrag) {
    if (num(ownFrag.age, 0) >= 0.28) {
      let nearest = Infinity;
      let nearestEnemy = null;
      for (let i = 0; i < enemyInfo.length; i++) {
        const e = enemyInfo[i];
        const d = Math.hypot(e.x - ownFrag.x, e.y - ownFrag.y);
        if (d < nearest) {
          nearest = d;
          nearestEnemy = e;
        }
      }

      const selfDistance = Math.hypot(me.x - ownFrag.x, me.y - ownFrag.y);
      const blastLos = nearestEnemy &&
        (nearest < 48 || los(ownFrag.x, ownFrag.y, nearestEnemy.x, nearestEnemy.y));
      const selfProtected = selfDistance > 205 ||
        (selfDistance > 115 && !los(ownFrag.x, ownFrag.y, me.x, me.y));

      if (nearest < 108 && blastLos && selfProtected) fire = true;
    }
  } else if (!(memory.gatlingUntil > time) && num(me.cooldown, 0) <= 0 && solution) {
    const aimError = Math.abs(angleDiff(solution.angle, me.angle));
    const targetDistance = solution.enemy ? solution.enemy.d : 500;

    if (weapon === "laser") {
      if (aimError < clamp(Math.atan2(15, Math.max(30, targetDistance)) * 0.8, 0.012, 0.075)) {
        const tr = traceShot(solution.angle, "laser");
        fire = tr.safe && tr.hit;
      }
    } else if (weapon === "gatling") {
      if (aimError < 0.13 && targetDistance < 470 && solution.enemy.los) {
        const tr = traceShot(solution.angle, "gatling");
        const left = traceShot(solution.angle - 0.12, "gatling");
        const right = traceShot(solution.angle + 0.12, "gatling");
        fire = tr.safe && left.safe && right.safe && (tr.hit || targetDistance < 190);
        if (fire) memory.gatlingUntil = time + 0.68;
      }
    } else if (weapon === "shotgun") {
      if (aimError < 0.15 && targetDistance < 370 && solution.enemy.los) {
        const tr = traceShot(solution.angle, "shotgun");
        const left = traceShot(solution.angle - 0.26, "shotgun");
        const right = traceShot(solution.angle + 0.26, "shotgun");
        fire = tr.safe && left.safe && right.safe && (tr.hit || targetDistance < 210);
      }
    } else if (weapon === "frag") {
      if (aimError < 0.09 && targetDistance > 125 &&
          targetDistance < 500 && solution.enemy.los) {
        const tr = traceShot(solution.angle, "frag");
        fire = tr.safe && (tr.hit || targetDistance < 410);
      }
    } else if (weapon === "missile") {
      if (aimError < 0.24 && targetDistance > 245 && baseEvaluation.risk < 500) {
        const mx = me.x + Math.cos(solution.angle) * 22;
        const my = me.y + Math.sin(solution.angle) * 22;
        fire = clearAt(me.x + Math.cos(solution.angle) * 18,
          me.y + Math.sin(solution.angle) * 18, 4) &&
          los(me.x, me.y, mx, my);
      }
    } else if (!weapon && num(me.ammo, 0) > 0 && aimError < 0.16) {
      const tr = traceShot(solution.angle, "normal");
      if (tr.safe && tr.hit) {
        const threshold = solution.kind === "bank" ?
          clamp(Math.atan2(14, Math.max(35, tr.hitDist)) * 0.72, 0.012, 0.052) :
          clamp(Math.atan2(17, Math.max(35, tr.hitDist)) * 0.8, 0.024, 0.095);
        const ammoPermission = me.ammo > 1 ||
          time > 96 || foes.length === 1 || tr.hitDist < 185;
        fire = aimError < threshold && ammoPermission;
      }
    }
  }
}

if (foes.length === 0) fire = false;

return {
  move: clamp(num(chosen.m, 0), -1, 1),
  turn: clamp(num(chosen.t, 0), -1, 1),
  fire: !!fire
};
} catch (error) {
return { move: 0, turn: 0, fire: false };
}
}
