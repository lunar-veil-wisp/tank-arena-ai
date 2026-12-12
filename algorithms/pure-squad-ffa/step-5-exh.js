function decide(state) {
  const me = state.me;
  const enemies = (state.enemies || []).filter(e => e && e.alive !== false);
  const bullets = state.bullets || [];
  const powerups = state.powerups || [];
  const maze = state.maze || {};
  const helpers = state.helpers || {};
  const mem = state.memory || (state.memory = {});
  const now = Number(state.time) || 0;
  const timeLimit = Number(state.timeLimit) || 120;
  const C = state.constants || {};

  const tankSpeed = Number(C.tankSpeed) || 118;
  const reverseSpeed = Number(C.reverseSpeed) || 78;
  const turnSpeed = Number(C.turnSpeed) || 3.4;
  const tankRadius = Number(C.tankRadius) || 13;
  const pad = Number(maze.pad) || 16;
  const width = Number(maze.width) || 960;
  const height = Number(maze.height) || 480;
  const cell = Number(maze.cellSize) || 96;
  const walls = maze.walls || [];
  const TAU = Math.PI * 2;

  if (!mem.ready || mem.meId !== me.id || now + 0.5 < (mem.lastTime || 0)) {
    for (const k of Object.keys(mem)) delete mem[k];
    mem.ready = true;
    mem.meId = me.id;
    mem.frame = 0;
    mem.orbitSign = 1;
    mem.escapeSign = 1;
    mem.lastAction = { move: 0, turn: 0 };
  }
  mem.frame = (mem.frame || 0) + 1;
  mem.lastTime = now;

  function clamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }

  function wrap(a) {
    a = (a + Math.PI) % TAU;
    if (a < 0) a += TAU;
    return a - Math.PI;
  }

  function dist2(x1, y1, x2, y2) {
    const dx = x1 - x2;
    const dy = y1 - y2;
    return dx * dx + dy * dy;
  }

  function pointSegDist2(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    if (len2 < 0.000001) return dist2(px, py, x1, y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / len2;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return dist2(px, py, x1 + dx * t, y1 + dy * t);
  }

  function isFree(x, y, r) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (x < pad + r || x > width - pad - r || y < pad + r || y > height - pad - r) return false;
    const rr = (r + 3.2) * (r + 3.2);
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      const minX = Math.min(w.x1, w.x2);
      const maxX = Math.max(w.x1, w.x2);
      const minY = Math.min(w.y1, w.y2);
      const maxY = Math.max(w.y1, w.y2);
      if (Math.abs(w.x1 - w.x2) < 0.01) {
        const dy = y - clamp(y, minY, maxY);
        const dx = x - w.x1;
        if (dx * dx + dy * dy < rr) return false;
      } else {
        const dx = x - clamp(x, minX, maxX);
        const dy = y - w.y1;
        if (dx * dx + dy * dy < rr) return false;
      }
    }
    return true;
  }

  function los(x1, y1, x2, y2) {
    try {
      return !!helpers.hasLineOfSight(x1, y1, x2, y2);
    } catch (e) {
      return false;
    }
  }

  function castRay(x, y, angle, maxBounces, maxDist) {
    try {
      const r = helpers.raycast(x, y, angle, maxBounces, maxDist);
      return Array.isArray(r) ? r : [];
    } catch (e) {
      return [];
    }
  }

  function buildThreats() {
    const list = [];
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      if (!b) continue;
      const d2 = dist2(b.x, b.y, me.x, me.y);
      if (d2 > 520 * 520) continue;
      const speed = Math.hypot(b.vx || 0, b.vy || 0);
      if (speed < 1) continue;
      const horizon = 0.9;
      let rays = [];
      if (d2 < 340 * 340) {
        rays = castRay(b.x, b.y, Math.atan2(b.vy, b.vx), 1, Math.min(1000, speed * horizon));
      }
      const segments = [];
      if (rays.length) {
        let cum = 0;
        for (let j = 0; j < rays.length; j++) {
          const s = rays[j];
          const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
          segments.push({
            x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2,
            d0: cum, d1: cum + len
          });
          cum += len;
        }
      } else {
        segments.push({
          x1: b.x, y1: b.y,
          x2: b.x + b.vx * horizon,
          y2: b.y + b.vy * horizon,
          d0: 0, d1: speed * horizon
        });
      }
      list.push({
        ownerId: b.ownerId,
        age: Number(b.age) || 0,
        bounces: Number(b.bounces) || 0,
        speed: speed,
        segments: segments,
        d0: d2
      });
    }
    list.sort((a, b) => a.d0 - b.d0);
    return list.slice(0, 10);
  }

  if (!mem.threats || mem.frame % 2 === 1) mem.threats = buildThreats();
  const threats = mem.threats || [];

  function dangerAt(x, y, t) {
    let total = 0;
    for (let i = 0; i < threats.length; i++) {
      const th = threats[i];
      if (th.ownerId === me.id && th.bounces === 0 && th.age + t < 0.14) continue;
      const travel = th.speed * t;
      let px = null;
      let py = null;
      for (let j = 0; j < th.segments.length; j++) {
        const s = th.segments[j];
        if (travel <= s.d1 || j === th.segments.length - 1) {
          const len = s.d1 - s.d0;
          let f = len > 0.0001 ? (travel - s.d0) / len : 0;
          f = f < 0 ? 0 : (f > 1 ? 1 : f);
          px = s.x1 + (s.x2 - s.x1) * f;
          py = s.y1 + (s.y2 - s.y1) * f;
          break;
        }
      }
      if (px === null) continue;
      const d = Math.hypot(x - px, y - py);
      if (d < 44) {
        const p = 1 - d / 44;
        total += p * p * 560 / (1 + t * 1.3);
        if (d < 18) total += 950;
      }
    }
    return total;
  }

  function exposureAt(x, y) {
    let total = 0;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const d = Math.hypot(x - e.x, y - e.y);
      if (d > 430 || d < 1) continue;
      if (!los(e.x, e.y, x, y)) continue;
      const aimDiff = Math.abs(wrap(Math.atan2(y - e.y, x - e.x) - (e.angle || 0)));
      if (aimDiff < 0.55) {
        let w = aimDiff < 0.2 ? 58 : 24;
        if (e.powerup === 'laser') w *= 1.45;
        else if (e.powerup === 'gatling' || e.powerup === 'shotgun') w *= 1.18;
        total += (1 - d / 430) * w;
      }
    }
    return me.hasShield ? total * 0.55 : total;
  }

  const rank = { gatling: 2, shotgun: 3, frag: 4, missile: 5, laser: 6 };

  function pickupValue(type) {
    const base = {
      shield: 190,
      laser: 175,
      missile: 158,
      frag: 132,
      shotgun: 122,
      gatling: 110
    }[type] || 80;
    if (type === 'shield') return me.hasShield ? 22 : base;
    let v = base;
    if (!me.powerup) v += 30;
    else if ((me.powerupCharges || 0) <= 0) v += 10;
    else if ((rank[type] || 0) <= (rank[me.powerup] || 0)) v -= 65;
    return v;
  }

  function nearestEnemy() {
    let best = null;
    let bd = Infinity;
    for (let i = 0; i < enemies.length; i++) {
      const d = dist2(me.x, me.y, enemies[i].x, enemies[i].y);
      if (d < bd) {
        bd = d;
        best = enemies[i];
      }
    }
    return best;
  }

  function chooseObjective() {
    if (!enemies.length) return null;
    let bestE = null;
    let bestES = -1e9;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const d = Math.hypot(e.x - me.x, e.y - me.y);
      const visible = los(me.x, me.y, e.x, e.y);
      let s = 260 - d * 0.28 + (visible ? 115 : 0) + (e.hasShield ? 0 : 42);
      if (enemies.length <= 2) s += 75;
      if (visible && d < 230) s += 45;
      if (now > timeLimit - 15) s += 85;
      if (s > bestES) {
        bestES = s;
        bestE = { type: 'enemy', target: e, x: e.x, y: e.y, d: d, vis: visible };
      }
    }

    let bestP = null;
    let bestPS = -1e9;
    for (let i = 0; i < powerups.length; i++) {
      const p = powerups[i];
      const d = Math.hypot(p.x - me.x, p.y - me.y);
      if (d > 620) continue;
      const danger = dangerAt(p.x, p.y, 0);
      const exp = exposureAt(p.x, p.y);
      let s = pickupValue(p.type) - d * 0.18 + 25;
      s -= Math.min(120, danger * 0.12);
      s -= Math.min(50, exp * 0.5);
      if (!me.powerup && p.type !== 'shield') s += 15;
      if (now > timeLimit - 15) s -= 40;
      if (bestE && bestE.vis && bestE.d < 240) s -= 55;
      if (s > bestPS) {
        bestPS = s;
        bestP = { type: 'pickup', target: p, x: p.x, y: p.y, d: d, pickupType: p.type };
      }
    }

    if (bestP && (!bestE || bestPS > bestES - 38 ||
      (bestE.vis && bestP.d < 58 && bestPS > bestES - 90))) {
      return bestP;
    }
    return bestE;
  }

  function getPath(tx, ty, tag) {
    const cx = Math.floor((tx - pad) / cell);
    const cy = Math.floor((ty - pad) / cell);
    const key = tag + ':' + cx + ':' + cy;
    if (mem.pathKey !== key || now - (mem.pathTime || -99) > 0.55 || !Array.isArray(mem.path)) {
      let p = [];
      try {
        const r = helpers.findPath(me.x, me.y, tx, ty);
        if (Array.isArray(r)) {
          p = r.filter(q => q && Number.isFinite(q.x) && Number.isFinite(q.y));
        }
      } catch (e) {
        p = [];
      }
      mem.path = p;
      mem.pathKey = key;
      mem.pathTime = now;
    }
    return mem.path;
  }

  function followPath(path, tx, ty) {
    if (!path || !path.length) return { x: tx, y: ty };
    let i = 0;
    while (i < path.length - 1) {
      const p = path[i];
      const near = dist2(me.x, me.y, p.x, p.y) < 26 * 26;
      const skip = near || los(me.x, me.y, path[i + 1].x, path[i + 1].y);
      if (!skip) break;
      i++;
    }
    let p = path[i];
    if (dist2(me.x, me.y, p.x, p.y) < 18 * 18 && i < path.length - 1) p = path[i + 1];
    return p;
  }

  const hasPower = !!(me.powerup && (me.powerupCharges || 0) > 0);
  const weapon = hasPower ? me.powerup : 'normal';

  function projectileSpeed(w) {
    if (w === 'laser') return Infinity;
    if (w === 'gatling') return 305;
    if (w === 'shotgun') return 275;
    if (w === 'frag') return 190;
    if (w === 'missile') return 175;
    return Number(C.bulletSpeed) || 245;
  }

  function leadAngle(e, speed) {
    if (!Number.isFinite(speed)) return Math.atan2(e.y - me.y, e.x - me.x);
    let t = Math.hypot(e.x - me.x, e.y - me.y) / speed;
    for (let i = 0; i < 3; i++) {
      const px = e.x + (e.vx || 0) * t;
      const py = e.y + (e.vy || 0) * t;
      t = Math.hypot(px - me.x, py - me.y) / speed;
    }
    return Math.atan2(e.y + (e.vy || 0) * t - me.y, e.x + (e.vx || 0) * t - me.x);
  }

  function raysSelfSafe(rays, firstMin) {
    if (!rays || !rays.length) return false;
    const first = rays[0];
    if (Math.hypot(first.x2 - first.x1, first.y2 - first.y1) < firstMin) return false;
    const fx = me.x + (me.vx || 0) * 0.22;
    const fy = me.y + (me.vy || 0) * 0.22;
    for (let i = 1; i < rays.length; i++) {
      const s = rays[i];
      if (pointSegDist2(me.x, me.y, s.x1, s.y1, s.x2, s.y2) < 21 * 21) return false;
      if (pointSegDist2(fx, fy, s.x1, s.y1, s.x2, s.y2) < 20 * 20) return false;
    }
    return true;
  }

  function safeToFire(angle, w) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const mx = me.x + c * 18;
    const my = me.y + s * 18;
    if (!isFree(mx, my, 3.5) || !los(me.x, me.y, mx, my)) return false;
    if (w === 'missile') return true;
    const maxB = w === 'laser' ? 3 : 2;
    const maxD = w === 'laser' ? 950 : 720;
    const rays = castRay(mx, my, angle, maxB, maxD);
    const firstMin = w === 'laser' ? 6 :
      (w === 'shotgun' ? 30 : (w === 'gatling' ? 27 : (w === 'frag' ? 22 : 34)));
    return raysSelfSafe(rays, firstMin);
  }

  function scanBank(target) {
    const key = target.id + '|' + weapon + '|' +
      Math.round(target.x / 24) + ':' + Math.round(target.y / 24);
    if (mem.bankKey === key && now < (mem.bankUntil || 0)) return mem.bankSol || null;
    if (mem.bankKey === key && mem.frame % 10 !== 0) return mem.bankSol || null;

    const speed = projectileSpeed(weapon);
    const maxB = weapon === 'laser' ? 3 : (weapon === 'frag' ? 1 : 2);
    const maxDist = weapon === 'laser' ? 950 : (weapon === 'frag' ? 800 : 1050);
    const steps = weapon === 'laser' ? 40 : (weapon === 'frag' ? 24 : 30);
    const firstMin = weapon === 'laser' ? 6 : (weapon === 'frag' ? 22 : 34);
    let best = null;

    for (let i = 0; i < steps; i++) {
      const a = -Math.PI + i * TAU / steps;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const mx = me.x + c * 18;
      const my = me.y + s * 18;
      if (!isFree(mx, my, 3.5) || !los(me.x, me.y, mx, my)) continue;
      const rays = castRay(mx, my, a, maxB, maxDist);
      if (!raysSelfSafe(rays, firstMin)) continue;
      let cum = 0;
      for (let j = 0; j < rays.length; j++) {
        const seg = rays[j];
        const len = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
        const t = Number.isFinite(speed) ? cum / speed : 0;
        const px = target.x + (target.vx || 0) * t;
        const py = target.y + (target.vy || 0) * t;
        const d2 = pointSegDist2(px, py, seg.x1, seg.y1, seg.x2, seg.y2);
        const allow = weapon === 'laser' ? 15 : (weapon === 'frag' ? 20 : 16);
        if (d2 < allow * allow) {
          const bounce = seg.bounceIndex === undefined ? j : seg.bounceIndex;
          const q = 120 - Math.sqrt(d2) * 1.1 - bounce * 9 - cum * 0.012;
          if (!best || q > best.quality) {
            best = {
              angle: a,
              target: target,
              dist: Math.hypot(target.x - me.x, target.y - me.y),
              bank: true,
              quality: q
            };
          }
        }
        cum += len;
      }
    }

    mem.bankKey = key;
    mem.bankUntil = now + 0.22;
    mem.bankSol = best;
    return best;
  }

  function computeAim() {
    const visible = [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (los(me.x, me.y, e.x, e.y)) visible.push(e);
    }
    visible.sort((a, b) => {
      const da = Math.hypot(a.x - me.x, a.y - me.y);
      const db = Math.hypot(b.x - me.x, b.y - me.y);
      const aa = Math.abs(wrap(Math.atan2(a.y - me.y, a.x - me.x) - me.angle));
      const ab = Math.abs(wrap(Math.atan2(b.y - me.y, b.x - me.x) - me.angle));
      return (-da - aa * 30 + (a.hasShield ? -15 : 0)) -
        (-db - ab * 30 + (b.hasShield ? -15 : 0));
    });

    const direct = visible[0];
    if (direct) {
      const sol = {
        angle: leadAngle(direct, projectileSpeed(weapon)),
        target: direct,
        dist: Math.hypot(direct.x - me.x, direct.y - me.y),
        bank: false,
        quality: 130
      };
      if (weapon !== 'laser' || safeToFire(sol.angle, 'laser')) return sol;
    }

    if (weapon === 'missile') {
      const e = nearestEnemy();
      if (e) {
        return {
          angle: Math.atan2(e.y - me.y, e.x - me.x),
          target: e,
          dist: Math.hypot(e.x - me.x, e.y - me.y),
          bank: false,
          quality: 100
        };
      }
    }

    if (weapon === 'normal' || weapon === 'laser' || weapon === 'frag') {
      const target = direct ? direct.target : nearestEnemy();
      if (target) {
        const bank = scanBank(target);
        if (bank) return bank;
      }
    }
    return null;
  }

  if (!enemies.length && !threats.length) {
    return { move: 0, turn: 0, fire: false };
  }

  let objective = enemies.length ? chooseObjective() : null;
  let desiredPoint = { x: width * 0.5, y: height * 0.5 };
  let movementAngle = me.angle;
  let waypointDist = Math.hypot(desiredPoint.x - me.x, desiredPoint.y - me.y);

  if (objective) {
    if (objective.type === 'pickup') {
      const path = getPath(objective.x, objective.y, 'p');
      desiredPoint = followPath(path, objective.x, objective.y);
    } else {
      const e = objective.target;
      const d = Math.hypot(e.x - me.x, e.y - me.y);
      if (los(me.x, me.y, e.x, e.y)) {
        let pref = weapon === 'shotgun' ? 145 :
          (weapon === 'gatling' ? 185 :
            (weapon === 'frag' ? 235 :
              (weapon === 'laser' ? 360 :
                (weapon === 'missile' ? 310 : 275))));
        if (me.hasShield) pref -= 42;
        if (enemies.length === 1 || now > timeLimit - 15) pref -= 42;
        if (weapon === 'normal' && (me.ammo || 0) <= 1 && enemies.length > 1) pref -= 65;
        pref = Math.max(85, pref);

        const dx = (e.x - me.x) / Math.max(1, d);
        const dy = (e.y - me.y) / Math.max(1, d);
        if (d > pref + 55) {
          desiredPoint = { x: e.x, y: e.y };
        } else if (d < pref - 50 || (weapon === 'normal' && (me.ammo || 0) <= 0)) {
          desiredPoint = { x: me.x - dx * 120, y: me.y - dy * 120 };
        } else {
          desiredPoint = { x: me.x, y: me.y };
        }
      } else {
        const path = getPath(e.x, e.y, 'e');
        desiredPoint = followPath(path, e.x, e.y);
      }
    }
    waypointDist = Math.hypot(desiredPoint.x - me.x, desiredPoint.y - me.y);
    if (waypointDist > 8) movementAngle = Math.atan2(desiredPoint.y - me.y, desiredPoint.x - me.x);
  }

  if (objective && now - (mem.stuckCheckT || 0) > 0.45) {
    const moved = Math.hypot(me.x - (mem.stuckX === undefined ? me.x : mem.stuckX),
      me.y - (mem.stuckY === undefined ? me.y : mem.stuckY));
    if (waypointDist > 32 && moved < 2.2) mem.stuck = (mem.stuck || 0) + 0.45;
    else mem.stuck = 0;
    if (mem.stuck > 0.65) {
      mem.escapeUntil = now + 0.85;
      mem.escapeSign = -(mem.escapeSign || 1);
      mem.stuck = 0;
      mem.path = [];
      mem.pathKey = '';
    }
    mem.stuckCheckT = now;
    mem.stuckX = me.x;
    mem.stuckY = me.y;
  }

  if (now < (mem.escapeUntil || 0)) {
    const a = me.angle + (mem.escapeSign || 1) * Math.PI * 0.5;
    desiredPoint = { x: me.x + Math.cos(a) * 110, y: me.y + Math.sin(a) * 110 };
    movementAngle = a;
    waypointDist = 110;
  }

  let aimSol = computeAim();
  const escaping = now < (mem.escapeUntil || 0);
  const effectiveAimSol = escaping ? null : aimSol;
  const desiredAim = effectiveAimSol ? effectiveAimSol.angle : movementAngle;

  let fire = false;
  if (enemies.length && now >= 0.35 && !escaping) {
    if (weapon === 'frag') {
      for (let i = 0; i < bullets.length; i++) {
        const b = bullets[i];
        if (!b || b.ownerId !== me.id || b.type !== 'frag') continue;
        if ((b.age || 0) < 0.29) continue;
        const selfD = Math.hypot(b.x - me.x, b.y - me.y);
        if (selfD < 82) continue;
        let near = false;
        for (let j = 0; j < enemies.length; j++) {
          const d = Math.hypot(b.x - enemies[j].x, b.y - enemies[j].y);
          if (d < 78 || ((b.lifeLeft || 1) < 0.2 && d < 110)) {
            near = true;
            break;
          }
        }
        if (near) {
          fire = true;
          break;
        }
      }
    }

    if (!fire && (me.cooldown || 0) <= 0.001 && aimSol) {
      const err = Math.abs(wrap(me.angle - aimSol.angle));
      let threshold;
      if (weapon === 'laser') threshold = aimSol.bank ? 0.045 : 0.06;
      else if (weapon === 'missile') threshold = 0.45;
      else if (weapon === 'shotgun') threshold = 0.17;
      else if (weapon === 'gatling') threshold = 0.21;
      else if (weapon === 'frag') threshold = 0.11;
      else threshold = aimSol.bank ? 0.065 :
        Math.min(0.15, Math.atan2(16, Math.max(45, aimSol.dist)) + 0.02);

      const maxRange = weapon === 'shotgun' ? 340 :
        (weapon === 'gatling' ? 390 :
          (weapon === 'frag' ? 470 :
            (weapon === 'laser' ? 950 : (weapon === 'missile' ? 9999 : 900))));

      if (err <= threshold && aimSol.dist <= maxRange && safeToFire(aimSol.angle, weapon)) {
        if (weapon !== 'normal') {
          if (weapon !== 'missile' || aimSol.dist > 95) fire = true;
        } else if ((me.ammo || 0) > 0) {
          const reserve = enemies.length > 1 && (me.ammo || 0) <= 1 &&
            aimSol.dist > 240 && now < timeLimit - 15;
          if (!reserve) fire = true;
        }
      }
    }
  }

  function simulateAction(action) {
    let x = me.x;
    let y = me.y;
    let a = me.angle;
    let collided = false;
    let score = 0;
    const step = 0.12;

    for (let k = 0; k <= 6; k++) {
      const t = k * step;
      if (k > 0) {
        a = wrap(a + action.turn * turnSpeed * step);
        const sp = action.move > 0 ? tankSpeed * action.move : reverseSpeed * action.move;
        const nx = x + Math.cos(a) * sp * step;
        const ny = y + Math.sin(a) * sp * step;
        if (isFree(nx, ny, tankRadius + 1)) {
          x = nx;
          y = ny;
        } else if (isFree(nx, y, tankRadius + 1)) {
          x = nx;
          collided = true;
        } else if (isFree(x, ny, tankRadius + 1)) {
          y = ny;
          collided = true;
        } else {
          collided = true;
        }
      }
      score -= dangerAt(x, y, t) * (k === 0 ? 1.1 : 1);
      if (k === 2 || k === 6) score -= exposureAt(x, y);
    }

    if (!isFree(x, y, 16)) score -= 40;
    return { x: x, y: y, angle: a, score: score, collided: collided };
  }

  const actions = [
    { move: 1, turn: -1 }, { move: 1, turn: 0 }, { move: 1, turn: 1 },
    { move: 0, turn: -1 }, { move: 0, turn: 0 }, { move: 0, turn: 1 },
    { move: -1, turn: -1 }, { move: -1, turn: 0 }, { move: -1, turn: 1 }
  ];

  let best = null;
  const startD = Math.hypot(desiredPoint.x - me.x, desiredPoint.y - me.y);

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    const sim = simulateAction(action);
    const endD = Math.hypot(desiredPoint.x - sim.x, desiredPoint.y - sim.y);
    const progress = clamp((startD - endD) * 1.7, -110, 110);
    const aimErr = Math.abs(wrap(sim.angle - desiredAim));
    let score = sim.score + progress - aimErr * (effectiveAimSol ? 46 : 30);
    if (action.move === 1) score += 6;
    if (action.move === 0 && !threats.length) score -= 4;
    if (action.turn !== 0) score -= 1;
    if (sim.collided) score -= 120;
    if (mem.lastAction) {
      if (action.move === mem.lastAction.move) score += 2;
      if (action.turn === mem.lastAction.turn) score += 1;
    }
    if (!best || score > best.score) {
      best = { move: action.move, turn: action.turn, score: score };
    }
  }

  if (!best) best = { move: 0, turn: 0, score: 0 };

  let outTurn = best.turn;
  const immediateDanger = dangerAt(me.x, me.y, 0.16);
  if (immediateDanger < 38) {
    const diff = wrap(desiredAim - me.angle);
    outTurn = clamp(diff * 3.4, -1, 1);
    if (Math.abs(diff) < 0.012) outTurn = 0;
  }

  mem.lastAction = { move: best.move, turn: outTurn };
  return { move: best.move, turn: outTurn, fire: !!fire };
}
