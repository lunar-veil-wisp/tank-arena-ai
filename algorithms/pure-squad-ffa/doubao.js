// ============================================================
// TANK ARENA — 5-player FFA competitive AI
// Entry: decide(state) -> { move, turn, fire }
// ============================================================
function decide(state) {
  const me = state.me;
  const mem = state.memory;
  const helpers = state.helpers || {};
  const consts = state.constants || {};

  // ---- new-match reset (time rolls back to ~0) ----
  if (mem.lastTime !== undefined && state.time < mem.lastTime - 10) {
    for (const k in mem) delete mem[k];
  }
  mem.lastTime = state.time;
  mem.frame = (mem.frame || 0) + 1;

  if (!me || !me.alive) return { move: 0, turn: 0, fire: false };

  const enemies = state.enemies || [];
  const bullets = state.bullets || [];
  const powerups = state.powerups || [];

  const R = consts.tankRadius || 13;
  const BR = consts.bulletRadius || 3.5;
  const BULLET_SPEED = consts.bulletSpeed || 245;
  const TANK_SPEED = consts.tankSpeed || 118;
  const REV_SPEED = consts.reverseSpeed || 78;
  const TURN_SPEED = consts.turnSpeed || 3.4;

  // ------------------------- math utils -------------------------
  function norm(a) {
    while (a > Math.PI) a -= 2 * Math.PI;
    while (a < -Math.PI) a += 2 * Math.PI;
    return a;
  }
  function angDiff(a, b) { return norm(a - b); }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function dist(x1, y1, x2, y2) { return Math.hypot(x2 - x1, y2 - y1); }
  function segDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-6) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / l2;
    t = clamp(t, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  // -------------------- trajectory prediction --------------------
  function predict(move, turn, dt) {
    let x = me.x, y = me.y, a = me.angle;
    const sp = move >= 0 ? TANK_SPEED : REV_SPEED;
    a += turn * TURN_SPEED * dt;
    const v = move * sp;
    x += Math.cos(a) * v * dt;
    y += Math.sin(a) * v * dt;
    return { x, y, a };
  }

  // -------------------- danger field --------------------
  function dangerAt(x, y) {
    let d = 0;
    const hit = R + BR + 6;
    for (const b of bullets) {
      // own just-fired fresh round cannot hurt yet
      if (b.ownerId === me.id && b.age < 0.14 && b.bounces === 0) continue;
      const dx = x - b.x, dy = y - b.y;
      const bd = Math.hypot(dx, dy);
      if (bd > 230) continue;
      const sp = Math.hypot(b.vx || 0, b.vy || 0) || 1;
      const ux = dx / bd, uy = dy / bd;
      const approach = -(b.vx * ux + b.vy * uy);
      if (approach <= 0) continue;
      const t = bd / sp;
      const cross = Math.abs((b.vx || 0) * dy - (b.vy || 0) * dx) / sp;
      if (cross < hit) {
        d += (1 / (t + 0.15)) * (1 - cross / hit);
      }
    }
    return d;
  }

  // close-in high-threat bullets: 1-bounce raycast lookahead (throttled)
  function bounceThreat() {
    if (mem.frame % 4 !== 0) return mem.cachedBounce || 0;
    let th = 0;
    const near = bullets
      .filter(b => b.ownerId !== me.id || b.bounces > 0 || b.age > 0.14)
      .map(b => ({ b, d: dist(b.x, b.y, me.x, me.y) }))
      .filter(o => o.d < 110)
      .sort((a, c) => a.d - c.d)
      .slice(0, 2);
    for (const o of near) {
      const b = o.b;
      const ang = Math.atan2(b.vy || 0, b.vx || 0);
      if (!helpers.raycast) continue;
      const segs = helpers.raycast(b.x, b.y, ang, 1, 260) || [];
      for (const s of segs) {
        if (segDist(me.x, me.y, s.x1, s.y1, s.x2, s.y2) < R + BR + 8) {
          th += 1.5 / (o.d / 60 + 0.3);
        }
      }
    }
    mem.cachedBounce = th;
    return th;
  }

  function edgePenalty(p) {
    let pen = 0;
    if (p.x < 42 || p.x > 950) pen += 1.2;
    if (p.y < 42 || p.y > 474) pen += 1.2;
    return pen;
  }

  // -------------------- fire safety --------------------
  function muzzleSafe(angle, bounces) {
    if (!helpers.raycast) return true;
    const segs = helpers.raycast(me.x, me.y, angle, bounces || 2, 320) || [];
    if (segs.length) {
      const s0 = segs[0];
      // wall right at the barrel -> point-blank self bounce
      if (dist(me.x, me.y, s0.x2, s0.y2) < 21) return false;
    }
    const margin = R + BR + 2;
    const fp = predict(1, 0, 0.2);
    for (const s of segs) {
      if (s.bounceIndex === 0) continue; // outgoing segment leaves me
      if (segDist(me.x, me.y, s.x1, s.y1, s.x2, s.y2) < margin) return false;
      if (segDist(fp.x, fp.y, s.x1, s.y1, s.x2, s.y2) < margin) return false;
    }
    return true;
  }

  // -------------------- target selection --------------------
  const PVAL = { shield: 100, laser: 90, missile: 72, frag: 62, shotgun: 56, gatling: 46 };

  let bestPU = null, bestPUScore = -1;
  for (const p of powerups) {
    const d = dist(me.x, me.y, p.x, p.y);
    if (d > 430) continue;
    let s = (PVAL[p.type] || 40) / (d / 90 + 0.25);
    if (p.type === 'shield' && me.hasShield) s *= 0.25;
    if (s > bestPUScore) { bestPUScore = s; bestPU = p; }
  }

  let target = null, bestEScore = -1;
  for (const e of enemies) {
    const d = dist(me.x, me.y, e.x, e.y);
    let s = 100 / (d / 80 + 0.3);
    if (e.hasShield) s *= 0.7;
    if (s > bestEScore) { bestEScore = s; target = e; }
  }

  const grabPU = !!bestPU && (!target || bestPUScore > bestEScore * 0.85);

  // -------------------- bank-shot scan (throttled) --------------------
  function scanBank(e) {
    if (!helpers.raycast) return null;
    const N = 14;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const segs = helpers.raycast(me.x, me.y, a, 2, 420) || [];
      let hit = false, selfHit = false;
      for (const s of segs) {
        if (segDist(e.x, e.y, s.x1, s.y1, s.x2, s.y2) < 22) hit = true;
        if (s.bounceIndex > 0 && segDist(me.x, me.y, s.x1, s.y1, s.x2, s.y2) < R + BR + 2) selfHit = true;
      }
      if (hit && !selfHit) return { angle: a, enemyId: e.id, until: state.time + 0.4 };
    }
    return null;
  }

  function computeAim(e) {
    const d = dist(me.x, me.y, e.x, e.y);
    const leadT = d / BULLET_SPEED;
    const ax = e.x + (e.vx || 0) * leadT * 0.7;
    const ay = e.y + (e.vy || 0) * leadT * 0.7;
    let angle = Math.atan2(ay - me.y, ax - me.x);
    let locked = false;
    if (helpers.hasLineOfSight && helpers.hasLineOfSight(me.x, me.y, ax, ay)) locked = true;

    if (!locked) {
      if (mem.frame % 12 === 0) mem.bank = scanBank(e);
      if (mem.bank && mem.bank.enemyId === e.id && state.time < mem.bank.until) {
        angle = mem.bank.angle; locked = true;
      }
    }
    return { angle, locked, dist: d };
  }

  // -------------------- navigation waypoint --------------------
  let navX = me.x, navY = me.y;
  if (grabPU && bestPU) { navX = bestPU.x; navY = bestPU.y; }
  else if (target) { navX = target.x; navY = target.y; }

  let wp = null;
  if (helpers.findPath) {
    try {
      const path = helpers.findPath(me.x, me.y, navX, navY);
      if (path && path.length) wp = path[Math.min(1, path.length - 1)];
    } catch (err) { wp = null; }
  }
  if (!wp) wp = { x: navX, y: navY };

  // -------------------- stuck detection --------------------
  mem.trail = mem.trail || [];
  mem.trail.push({ x: me.x, y: me.y });
  if (mem.trail.length > 30) mem.trail.shift();
  if (mem.trail.length >= 20) {
    const t0 = mem.trail[0];
    if (dist(me.x, me.y, t0.x, t0.y) < 9) mem.stuckUntil = state.time + 0.55;
  }
  if (state.time < (mem.stuckUntil || 0)) {
    return { move: -1, turn: 1, fire: false };
  }

  // -------------------- situation assessment --------------------
  const curDanger = dangerAt(me.x, me.y) + bounceThreat();
  const endgame = enemies.length === 0;
  const aim = target ? computeAim(target) : null;

  // desired body heading: aim when engaging, otherwise nav heading
  let desired;
  if (!endgame && aim && aim.locked) desired = aim.angle;
  else desired = Math.atan2(wp.y - me.y, wp.x - me.x);

  let turn = clamp(angDiff(desired, me.angle) * 2.5, -1, 1);
  if (Math.abs(angDiff(desired, me.angle)) < 0.07) turn = 0;

  let move = 0;
  const navDist = dist(me.x, me.y, wp.x, wp.y);

  // -------------------- dodge evaluation --------------------
  const cands = [
    { m: 0, t: 0 },
    { m: 1, t: 0 }, { m: -1, t: 0 },
    { m: 1, t: 1 }, { m: 1, t: -1 },
    { m: -1, t: 1 }, { m: -1, t: -1 }
  ];

  function pickDodge() {
    let best = cands[0], bestScore = Infinity;
    for (const c of cands) {
      const p = predict(c.m, c.t, 0.32);
      let sc = dangerAt(p.x, p.y) * 3.2;
      sc += edgePenalty(p);
      sc += dist(wp.x, wp.y, p.x, p.y) * 0.02;
      if (c.m === 0) sc += 0.06;
      if (sc < bestScore) { bestScore = sc; best = c; }
    }
    return best;
  }

  // -------------------- movement --------------------
  if (endgame) {
    // last tank: only dodge residual fire, never shoot
    const d = pickDodge();
    return { move: d.m, turn: d.t, fire: false };
  }

  if (curDanger > 0.35) {
    const d = pickDodge();
    move = d.m; turn = d.t;
  } else {
    const dAng = Math.abs(angDiff(desired, me.angle));
    if (dAng > 1.2) {
      move = 0; // pivot in place toward heading
    } else {
      move = dAng > 0.45 ? 0.4 : 1;
      if (grabPU && bestPU && dist(me.x, me.y, bestPU.x, bestPU.y) < 24) move = 0;
      if (!grabPU && navDist < 26 && !target) move = 0;
    }
  }

  // -------------------- fire decision --------------------
  let fire = false;
  const canFire = me.cooldown <= 0 && (me.ammo > 0 || me.powerup);

  if (!endgame && curDanger <= 0.35 && target && aim && aim.locked && canFire) {
    const weapon = me.powerup;
    let bounces = 2;
    let inWindow = true;

    if (!weapon) {
      // normal round: keep one reserve unless late / aggressive
      const reserve = state.time > 105 ? 0 : 1;
      if (me.ammo <= reserve) inWindow = false;
      if (aim.dist > 430) inWindow = false;
    } else if (weapon === 'laser') {
      bounces = 3;
    } else if (weapon === 'gatling') {
      inWindow = aim.dist < 250 && Math.abs(angDiff(aim.angle, me.angle)) < 0.28;
    } else if (weapon === 'shotgun') {
      inWindow = aim.dist < 190 && Math.abs(angDiff(aim.angle, me.angle)) < 0.28;
    } else if (weapon === 'missile') {
      inWindow = aim.dist > 90 && aim.dist < 380 && Math.abs(angDiff(aim.angle, me.angle)) < 0.5;
    } else if (weapon === 'frag') {
      inWindow = aim.dist > 130 && aim.dist < 320;
    }

    if (inWindow && muzzleSafe(aim.angle, bounces)) fire = true;
  }

  // ---- frag remote detonation ----
  if (me.powerup === 'frag') {
    const bomb = bullets.find(b => b.ownerId === me.id && (b.type === 'frag' || b.type === 'bomb'));
    if (bomb) mem.fragBomb = { x: bomb.x, y: bomb.y, t: state.time };
  }
  if (mem.fragBomb) {
    const age = state.time - mem.fragBomb.t;
    if (age > 0.28) {
      let nearEnemy = false;
      for (const e of enemies) {
        if (dist(e.x, e.y, mem.fragBomb.x, mem.fragBomb.y) < 75) { nearEnemy = true; break; }
      }
      const myD = dist(me.x, me.y, mem.fragBomb.x, mem.fragBomb.y);
      if (nearEnemy && myD > 55) fire = true;
    }
    if (age > 2.2) mem.fragBomb = null;
  }

  // hard sanity clamp
  move = clamp(move, -1, 1);
  turn = clamp(turn, -1, 1);
  if (isNaN(move)) move = 0;
  if (isNaN(turn)) turn = 0;

  return { move, turn, fire: !!fire };
}
