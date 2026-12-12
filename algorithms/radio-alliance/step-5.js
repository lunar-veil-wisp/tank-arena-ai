function decide(state) {
  "use strict";

  const now = +state.time || 0;
  const me = state.me || {};
  const allies = state.mode === "ffa" ? [] : (state.allies || []);
  const enemies = state.enemies || [];
  const bullets = state.bullets || [];
  const powerups = state.powerups || [];
  const maze = state.maze || {};
  const K = state.constants || {};
  const helpers = state.helpers || {};
  const M = state.memory || (state.memory = {});
  const TAU = Math.PI * 2;

  const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  const dxy = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
  const dist = (a, b) => dxy(a.x, a.y, b.x, b.y);
  const same = (a, b) => a === b || String(a) === String(b);

  function adiff(a, b) {
    let d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  }

  if (M.lastTime != null && now < M.lastTime - 1) M._init = false;
  if (!M._init) {
    M._init = true;
    M.path = null;
    M.pathIndex = 0;
    M.pathKey = "";
    M.pathAt = -99;
    M.anchorX = me.x || 0;
    M.anchorY = me.y || 0;
    M.stuckAt = now;
    M.reverseUntil = 0;
    M.flankSide = (String(me.id).length & 1) ? 1 : -1;
    M.lastRadioAt = -99;
    M.lastRadioKey = "";
    M.lastProposalAt = -99;
    M.lastProposalKey = "";
    M.bankAt = -99;
    M.bankTarget = null;
    M.bankAngle = null;
    M.fragShotAt = null;
    M.lastTurn = 0;
    M.turnHold = 0;
    M.lastTime = now;
    M.probeAt = 0;
  }

  const tankR = +K.tankRadius || 14;
  const bulletR = +K.bulletRadius || 3;
  const tankSpeed = +K.tankSpeed || 100;
  const bulletSpeed = +K.bulletSpeed || 520;
  const turnGain = clamp((+K.turnSpeed || 3) * 0.9, 1.5, 4.5);
  const cell = +maze.cellSize || 64;
  const pad = +maze.pad || 0;
  const mazeW = +maze.width || ((+maze.cols || 10) * cell);
  const mazeH = +maze.height || ((+maze.rows || 5) * cell);
  const margin = tankR + 3;
  const timeLeft = Math.max(0, (+state.timeLimit || 300) - now);
  const ourCount = 1 + allies.length;
  const enemyCount = enemies.length;
  const lastMan = allies.length === 0;
  const penetrating = me.powerup === "laser" || me.powerup === "gatling";
  const hasWeapon = !!me.powerup && me.powerup !== "shield" &&
    (me.powerupCharges == null || +me.powerupCharges > 0);

  function inside(x, y, r) {
    const m = r == null ? margin : r;
    return x >= pad + m && y >= pad + m &&
      x <= mazeW - pad - m && y <= mazeH - pad - m;
  }

  function los(x1, y1, x2, y2) {
    return typeof helpers.hasLineOfSight === "function"
      ? helpers.hasLineOfSight(x1, y1, x2, y2)
      : true;
  }

  function pointSegDist(px, py, s) {
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0
      ? clamp(((px - s.x1) * dx + (py - s.y1) * dy) / len2, 0, 1)
      : 0;
    return Math.hypot(px - (s.x1 + t * dx), py - (s.y1 + t * dy));
  }

  function segCircle(x1, y1, x2, y2, cx, cy, r) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const fx = x1 - cx;
    const fy = y1 - cy;
    const a = dx * dx + dy * dy;
    if (a < 1e-8) return null;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const root = Math.sqrt(disc);
    const t1 = (-b - root) / (2 * a);
    if (t1 >= 0 && t1 <= 1) return t1;
    const t2 = (-b + root) / (2 * a);
    return t2 >= 0 && t2 <= 1 ? t2 : null;
  }

  const wallSig = (maze.walls || []).length;
  if (M.wallSig !== wallSig) {
    M.wallSig = wallSig;
    M.path = null;
    M.pathAt = -99;
  }

  if (now - M.stuckAt >= 0.6) {
    const moved = dxy(M.anchorX, M.anchorY, me.x, me.y);
    if (moved < 14) {
      M.reverseUntil = now + 0.55;
      M.flankSide = -M.flankSide;
      M.path = null;
      M.pathAt = -99;
    }
    M.anchorX = me.x;
    M.anchorY = me.y;
    M.stuckAt = now;
  }

  function toMe(m) {
    const to = m.to;
    if (to == null) return false;
    if (to === "all") return true;
    if (Array.isArray(to)) return to.some(id => same(id, me.id));
    return same(to, me.id);
  }

  const tr = state.teamRadio || {};
  const msgs = Array.isArray(tr.messages) ? tr.messages : [];
  let coordTarget = null;
  let proposal = null;
  let counter = null;
  let accept = null;

  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (!m || same(m.fromId, me.id)) continue;
    if (now - (+m.time || 0) > 3.5 || !toMe(m)) continue;
    if (!proposal && m.decision === "PROPOSE") proposal = m;
    if (!counter && m.decision === "COUNTER") counter = m;
    if (!accept && m.decision === "ACCEPT") accept = m;
    if (coordTarget == null &&
        (m.intent === "FOCUS_FIRE" || m.intent === "PINCER_ATTACK") &&
        m.targetId != null) {
      coordTarget = m.targetId;
    }
  }

  function danger(e) {
    let max = 0;
    let count = 0;
    let worst = null;
    let bestT = 0.9;

    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      if (!b) continue;
      if (same(b.ownerId, e.id) && !b.bounces && (+b.age || 0) < 0.7) continue;

      const dx = b.x - e.x;
      const dy = b.y - e.y;
      if (dx * dx + dy * dy > 422500) continue;

      const rvx = (+b.vx || 0) - (+e.vx || 0);
      const rvy = (+b.vy || 0) - (+e.vy || 0);
      const den = rvx * rvx + rvy * rvy;
      if (den < 1) continue;

      const t = -(dx * rvx + dy * rvy) / den;
      if (t < 0 || t > 0.9) continue;

      const cx = b.x + (+b.vx || 0) * t;
      const cy = b.y + (+b.vy || 0) * t;
      const d = dxy(cx, cy, e.x, e.y);
      const rr = tankR + (+b.radius || bulletR) + 8;

      if (d < rr) {
        const s = (1 - t / 0.9) * (1 - d / rr);
        if (s > max) {
          max = s;
          worst = b;
          bestT = t;
        }
        count++;
      }
    }

    const base = clamp((+e.threatLevel || 0) * 0.004, 0, 0.35);
    return {
      score: clamp(base + max + Math.max(0, count - 1) * 0.07, 0, 1),
      bulletScore: max,
      bullet: worst,
      t: bestT,
      count: count
    };
  }

  const meDanger = danger(me);
  const allyDanger = allies.map(danger);

  function shieldPromise() {
    if (me.hasShield || lastMan) return false;

    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (m && !same(m.fromId, me.id) &&
          now - (+m.time || 0) <= 3.5 && toMe(m) &&
          m.intent === "GOING_SHIELD_PASS") {
        return true;
      }
    }

    for (let i = 0; i < allies.length; i++) {
      const a = allies[i];
      if (!a.hasShield) continue;
      for (let j = 0; j < powerups.length; j++) {
        const item = powerups[j];
        if (item.type !== "shield") continue;
        const da = dxy(a.x, a.y, item.x, item.y);
        const dm = dxy(me.x, me.y, item.x, item.y);
        let de = Infinity;
        for (let k = 0; k < enemies.length; k++) {
          de = Math.min(de, dxy(enemies[k].x, enemies[k].y, item.x, item.y));
        }
        const dot = (+a.vx || 0) * (item.x - a.x) +
                    (+a.vy || 0) * (item.y - a.y);
        if (da < 240 && da < de && (dot > 0 || da < dm) &&
            los(a.x, a.y, item.x, item.y)) {
          return true;
        }
      }
    }
    return false;
  }

  const expectedShield = shieldPromise();

  function powerThreat(p) {
    switch (p) {
      case "laser": return 14;
      case "missile": return 13;
      case "gatling": return 11;
      case "frag": return 9;
      case "shotgun": return 8;
      default: return 0;
    }
  }

  function rangeFor(p, e) {
    if (lastMan && !me.hasShield && !hasWeapon) return 330;
    if (p === "shotgun") return 150;
    if (p === "laser") return 310;
    if (p === "gatling") return 300;
    if (p === "missile") return 390;
    if (p === "frag") return 235;
    return e && e.powerup === "shotgun" ? 310 : 265;
  }

  function targetScore(e, d) {
    let s = 52 - Math.min(d, 1000) * 0.025;
    if (!e.hasShield) s += 18;
    if (e.ammo === 0) s += 12;
    s += powerThreat(e.powerup);
    s += Math.min(12, (+e.threatLevel || 0) * 0.25);
    s += Math.min(8, (+e.offenseScore || 0) * 0.05);

    if (coordTarget != null && same(e.id, coordTarget)) s += 22;
    if (accept && same(accept.targetId, e.id)) s += 10;

    const facing = Math.atan2(me.y - e.y, me.x - e.x);
    if (Math.abs(adiff(facing, e.angle || 0)) > 1.15) s += 8;

    if (!lastMan) {
      let nearestAlly = Infinity;
      let crossfire = 0;
      const myAngle = Math.atan2(me.y - e.y, me.x - e.x);

      for (let i = 0; i < allies.length; i++) {
        const a = allies[i];
        nearestAlly = Math.min(nearestAlly, dxy(a.x, a.y, e.x, e.y));
        if (dxy(a.x, a.y, e.x, e.y) < 420) {
          const aa = Math.atan2(a.y - e.y, a.x - e.x);
          if (Math.abs(adiff(aa, myAngle)) > 0.45) crossfire++;
        }
      }

      if (nearestAlly > 330) s += 8;
      s += Math.min(6, crossfire * 3);
      if (ourCount > enemyCount) s += 4;
      else if (ourCount < enemyCount) s -= 3;
      if (expectedShield) s += 7;
    } else {
      if (e.hasShield && !me.hasShield && !hasWeapon) s -= 22;
      if (e.hasShield && me.hasShield) s += 15;
      if (!e.hasShield && me.hasShield) s += 15;
      if (!e.hasShield && !me.hasShield && hasWeapon && d > 240) s += 8;
      if (!e.hasShield && !me.hasShield && !hasWeapon) s -= 14;
      if (enemyCount > 1) s -= 7;
    }

    if (timeLeft < 15 && ourCount > enemyCount) s += 5;
    return clamp(s, 0, 100);
  }

  const enemyInfo = [];
  let bestTarget = null;

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    const d = dxy(me.x, me.y, e.x, e.y);
    const info = { e: e, d: d, s: targetScore(e, d) };
    enemyInfo.push(info);
    if (!bestTarget || info.s > bestTarget.s) bestTarget = info;
  }

  function nearestEnemy(x, y, maxDist) {
    let best = null;
    let bd = maxDist == null ? Infinity : maxDist;
    for (let i = 0; i < enemies.length; i++) {
      const d = dxy(x, y, enemies[i].x, enemies[i].y);
      if (d < bd) {
        bd = d;
        best = enemies[i];
      }
    }
    return best;
  }

  function firingPos(e, range, opposite, preferEscape) {
    const base = opposite
      ? Math.atan2(opposite.y - e.y, opposite.x - e.x) + Math.PI
      : Math.atan2(me.y - e.y, me.x - e.x);
    const offsets = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 2.2, -2.2, Math.PI];
    let best = null;
    let bestScore = -1e9;

    for (let i = 0; i < offsets.length; i++) {
      const a = base + offsets[i];
      const px = e.x + Math.cos(a) * range;
      const py = e.y + Math.sin(a) * range;
      if (!inside(px, py)) continue;

      const visible = los(px, py, e.x, e.y);
      let s = (visible ? 45 : 0) -
        dxy(me.x, me.y, px, py) * 0.035 -
        Math.abs(dxy(px, py, e.x, e.y) - range) * 0.02;

      if (opposite) {
        const aa = Math.atan2(py - e.y, px - e.x);
        const ob = Math.atan2(opposite.y - e.y, opposite.x - e.x);
        if (Math.abs(adiff(aa, ob)) > 0.55) s += 22;
        else s -= 18;
      }

      for (let j = 0; j < allies.length; j++) {
        if (dxy(px, py, allies[j].x, allies[j].y) < 65) s -= 30;
      }
      for (let j = 0; j < enemies.length; j++) {
        if (enemies[j] !== e && dxy(px, py, enemies[j].x, enemies[j].y) < 100) s -= 25;
      }

      if (preferEscape) {
        let md = Infinity;
        for (let j = 0; j < enemies.length; j++) {
          if (enemies[j] !== e) {
            md = Math.min(md, dxy(px, py, enemies[j].x, enemies[j].y));
          }
        }
        if (md < Infinity) s += Math.min(15, md * 0.02);
      }

      if (s > bestScore) {
        bestScore = s;
        best = { x: px, y: py };
      }
    }

    return best || { x: e.x, y: e.y };
  }

  const candidates = [];

  function addCand(type, intent, utility, extra) {
    const c = { type: type, intent: intent, utility: clamp(utility, 0, 100) };
    if (extra) Object.assign(c, extra);
    candidates.push(c);
  }

  if (bestTarget) {
    const e = bestTarget.e;
    let pincer = null;
    let pincerScore = -1e9;

    if (!lastMan) {
      for (let i = 0; i < allies.length; i++) {
        const a = allies[i];
        const da = dxy(a.x, a.y, e.x, e.y);
        if (da > 580) continue;
        const aa = Math.atan2(a.y - e.y, a.x - e.x);
        const ma = Math.atan2(me.y - e.y, me.x - e.x);
        const sep = Math.abs(adiff(aa, ma));
        const s = (580 - da) * 0.06 + (sep > 0.55 ? 18 : 0) +
          (+a.offenseScore || 0) * 0.04;
        if (s > pincerScore) {
          pincerScore = s;
          pincer = a;
        }
      }
    }

    let cluster = 0;
    for (let i = 0; i < enemies.length; i++) {
      if (enemies[i] !== e && dxy(e.x, e.y, enemies[i].x, enemies[i].y) < 230) cluster++;
    }

    const range = rangeFor(me.powerup, e);
    let utility = bestTarget.s + (pincer ? 7 : 0) +
      (los(me.x, me.y, e.x, e.y) ? 5 : 0);

    if (!lastMan && cluster > 0 && (me.hasShield || hasWeapon)) {
      utility += 10 + cluster * 5;
    }

    addCand("ENGAGE", pincer ? "PINCER_ATTACK" : "FOCUS_FIRE", utility, {
      target: e,
      goal: firingPos(e, range, pincer, lastMan),
      ally: pincer,
      range: range
    });
  }

  let rescue = null;

  for (let i = 0; i < allies.length; i++) {
    const a = allies[i];
    const dg = allyDanger[i];
    let nearCount = 0;
    let attacker = null;
    let attackerScore = -1e9;

    for (let j = 0; j < enemies.length; j++) {
      const e = enemies[j];
      const d = dxy(a.x, a.y, e.x, e.y);
      if (d < 280) {
        nearCount++;
        const s = powerThreat(e.powerup) +
          (+e.threatLevel || 0) * 0.1 - d * 0.01;
        if (s > attackerScore) {
          attackerScore = s;
          attacker = e;
        }
      }
    }

    let urgency = 26 + dg.score * 58 + nearCount * 12 +
      (!a.hasShield ? 14 : 0) + (a.ammo === 0 ? 12 : 0) -
      dxy(me.x, me.y, a.x, a.y) * 0.022;

    if (me.hasShield && !a.hasShield) urgency += 10;

    if (!rescue || urgency > rescue.utility) {
      let goal;
      if (attacker) {
        goal = firingPos(attacker, 235, null, false);
      } else {
        goal = {
          x: a.x + Math.cos(a.angle || 0) * 55,
          y: a.y + Math.sin(a.angle || 0) * 55
        };
        if (!inside(goal.x, goal.y)) goal = { x: a.x, y: a.y };
      }
      rescue = {
        utility: urgency,
        target: attacker,
        goal: goal,
        allyId: a.id,
        ally: a
      };
    }
  }

  if (rescue) addCand("RESCUE_ALLY", "RESCUE_ALLY", rescue.utility, rescue);

  if (me.hasShield) {
    for (let i = 0; i < allies.length; i++) {
      const a = allies[i];
      if (a.hasShield) continue;
      const dg = allyDanger[i];
      const b = dg.bullet;
      if (!b || dg.bulletScore <= 0.12) continue;

      const sp = Math.hypot(+b.vx || 0, +b.vy || 0);
      if (sp < 1) continue;

      const t = ((a.x - b.x) * (+b.vx || 0) +
                 (a.y - b.y) * (+b.vy || 0)) / (sp * sp);
      const ti = Math.max(0, t - 0.16);
      const ix = b.x + (+b.vx || 0) * ti;
      const iy = b.y + (+b.vy || 0) * ti;
      const dm = dxy(me.x, me.y, ix, iy);

      if (dm < 380 && inside(ix, iy) && los(me.x, me.y, ix, iy)) {
        addCand("RESCUE_ALLY", "RESCUE_ALLY", 94 + dg.bulletScore * 5 - dm * 0.008, {
          target: nearestEnemy(a.x, a.y, 360),
          goal: { x: ix, y: iy },
          allyId: a.id,
          ally: a,
          bodyBlock: true
        });
      }
    }
  }

  let passAlly = null;
  let passScore = -1e9;

  for (let i = 0; i < allies.length; i++) {
    const a = allies[i];
    if (a.powerup) continue;
    const near = nearestEnemy(a.x, a.y, Infinity);
    const fd = near ? dxy(a.x, a.y, near.x, near.y) : 9999;
    const myNear = nearestEnemy(me.x, me.y, Infinity);
    const md = myNear ? dxy(me.x, me.y, myNear.x, myNear.y) : 9999;
    const s = (+a.offenseScore || 0) - (+me.offenseScore || 0) +
      (fd < md + 100 ? 20 : 0) + (+a.threatLevel || 0) * 0.06 -
      dxy(me.x, me.y, a.x, a.y) * 0.002;
    if (s > passScore) {
      passScore = s;
      passAlly = a;
    }
  }

  let shieldAlly = null;
  let shieldScore = -1e9;

  for (let i = 0; i < allies.length; i++) {
    if (allies[i].hasShield) continue;
    const s = allyDanger[i].score + (+allies[i].threatLevel || 0) * 0.003;
    if (s > shieldScore) {
      shieldScore = s;
      shieldAlly = allies[i];
    }
  }

  for (let i = 0; i < powerups.length; i++) {
    const item = powerups[i];
    const meDist = dxy(me.x, me.y, item.x, item.y);
    let ourDist = meDist;
    for (let j = 0; j < allies.length; j++) {
      ourDist = Math.min(ourDist, dxy(allies[j].x, allies[j].y, item.x, item.y));
    }

    let enemyDist = Infinity;
    for (let j = 0; j < enemies.length; j++) {
      enemyDist = Math.min(enemyDist, dxy(enemies[j].x, enemies[j].y, item.x, item.y));
    }

    let value;
    let intent = "PICKUP_PASS";

    if (item.type === "shield") {
      value = 28 + (!me.hasShield ? 26 : 0) + (shieldAlly ? 18 : 0) +
        (lastMan ? 12 : 0) + (timeLeft < 20 ? 10 : 0);
      if (me.hasShield && !shieldAlly) value = 10;
      if (shieldAlly) intent = "GOING_SHIELD_PASS";
    } else {
      value = ({
        laser: 40,
        gatling: 37,
        missile: 42,
        shotgun: 33,
        frag: 35
      })[item.type] || 30;
      if (!me.powerup) value += 18;
      if (passAlly && passScore > 5) value += 22;
      if (me.powerup && me.powerup !== "shield") value -= 26;
    }

    let utility = value - ourDist * 0.022 +
      (ourDist < enemyDist ? 7 : (enemyDist < ourDist * 0.8 ? -18 : 0));

    if (me.powerup === item.type) utility -= 18;
    if (!passAlly && item.type !== "shield" && ourDist < meDist - 90) utility -= 12;

    if (utility > 18) {
      addCand("PICKUP", intent, utility, {
        item: item,
        itemType: item.type,
        goal: { x: item.x, y: item.y },
        passAlly: item.type === "shield" ? shieldAlly : passAlly
      });
    }
  }

  if (!lastMan && ourCount < enemyCount) {
    let nearCount = 0;
    let target = null;
    let targetDist = Infinity;

    for (let i = 0; i < enemies.length; i++) {
      const d = dxy(me.x, me.y, enemies[i].x, enemies[i].y);
      if (d < 440) {
        nearCount++;
        if (d < targetDist) {
          targetDist = d;
          target = enemies[i];
        }
      }
    }

    if (target) {
      let utility = 48 + Math.min(3, nearCount) * 9 +
        (me.hasShield ? 8 : 0) + ((+me.ammo || 0) > 0 ? 4 : 0) -
        meDanger.bulletScore * 5;
      if (timeLeft < 15) utility -= 15;
      addCand("DECOY", "DECOY_HOLD", utility, {
        target: target,
        goal: firingPos(target, 275, null, false),
        range: 275
      });
    }
  }

  function safestGoal() {
    let best = null;
    let bestScore = -1e9;

    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      const p = {
        x: me.x + Math.cos(a) * 150,
        y: me.y + Math.sin(a) * 150
      };
      if (!inside(p.x, p.y)) continue;

      let md = Infinity;
      for (let j = 0; j < enemies.length; j++) {
        md = Math.min(md, dxy(p.x, p.y, enemies[j].x, enemies[j].y));
      }

      const s = (md < Infinity ? md : 250) -
        dxy(me.x, me.y, p.x, p.y) * 0.06 +
        (los(me.x, me.y, p.x, p.y) ? 35 : -120);

      if (s > bestScore) {
        bestScore = s;
        best = p;
      }
    }

    return best || {
      x: me.x + Math.cos((me.angle || 0) + Math.PI) * 90,
      y: me.y + Math.sin((me.angle || 0) + Math.PI) * 90
    };
  }

  if (meDanger.bulletScore > 0.08 || me.ammo === 0 ||
      (lastMan && enemyCount > 1)) {
    let utility = 28 + meDanger.score * 52 + (me.ammo === 0 ? 14 : 0) +
      (lastMan ? 12 : 0) + (ourCount < enemyCount ? 5 : 0) -
      (me.hasShield ? 8 : 0) - (expectedShield ? 8 : 0);
    if (timeLeft < 20 && lastMan) utility += 5;
    addCand("RETREAT", lastMan ? "SOLO_ENDGAME" : "REPOSITION", utility, {
      goal: safestGoal(),
      urgent: true
    });
  }

  if (meDanger.bullet && meDanger.bulletScore > 0.1) {
    const b = meDanger.bullet;
    const sp = Math.hypot(+b.vx || 0, +b.vy || 0);
    let best = null;
    let bestScore = -1e9;

    if (sp > 1) {
      const sides = [-1, 1];
      for (let i = 0; i < sides.length; i++) {
        const side = sides[i];
        const p = {
          x: me.x + (-(+b.vy || 0) / sp) * 80 * side - ((+b.vx || 0) / sp) * 18,
          y: me.y + ((+b.vx || 0) / sp) * 80 * side - ((+b.vy || 0) / sp) * 18
        };
        if (!inside(p.x, p.y)) continue;

        let s = los(me.x, me.y, p.x, p.y) ? 35 : 0;
        for (let j = 0; j < enemies.length; j++) {
          s -= Math.max(0, 180 - dxy(p.x, p.y, enemies[j].x, enemies[j].y)) * 0.08;
        }
        if (s > bestScore) {
          bestScore = s;
          best = p;
        }
      }
    }

    const tt = meDanger.t == null ? 0.9 : meDanger.t;
    const utility = 60 + (1 - tt) * 30 - (me.hasShield ? 12 : 0) +
      (lastMan ? 5 : 0) - (expectedShield ? 5 : 0);

    addCand("DODGE", "DODGE", utility, {
      goal: best || safestGoal(),
      urgent: true
    });
  }

  if (!candidates.length) {
    addCand("ROAM", "REPOSITION", 1, {
      goal: { x: mazeW * 0.5, y: mazeH * 0.5 }
    });
  }

  function candidateFromMsg(m) {
    if (!m) return null;
    const u = clamp(m.utility == null ? 50 : +m.utility, 0, 100);

    if (m.intent === "PINCER_ATTACK" || m.intent === "FOCUS_FIRE") {
      const e = enemies.find(x => same(x.id, m.targetId));
      if (!e) return null;
      const opposite = m.pos ? { x: +m.pos.x, y: +m.pos.y } : null;
      const range = rangeFor(me.powerup, e);
      return {
        type: "ENGAGE",
        intent: m.intent,
        utility: clamp(u + 5, 0, 100),
        target: e,
        goal: firingPos(e, range, opposite, lastMan),
        range: range,
        coop: true
      };
    }

    if (m.intent === "RESCUE_ALLY") {
      let a = allies.find(x => same(x.id, m.targetId)) ||
              allies.find(x => same(x.id, m.fromId));
      if (!a && m.pos) {
        let bd = Infinity;
        for (let i = 0; i < allies.length; i++) {
          const d = dxy(allies[i].x, allies[i].y, +m.pos.x, +m.pos.y);
          if (d < bd) {
            bd = d;
            a = allies[i];
          }
        }
      }
      if (!a) return null;

      const attacker = nearestEnemy(a.x, a.y, 360);
      const goal = m.pos && inside(+m.pos.x, +m.pos.y)
        ? { x: +m.pos.x, y: +m.pos.y }
        : (attacker
          ? firingPos(attacker, 235, null, false)
          : { x: a.x, y: a.y });

      return {
        type: "RESCUE_ALLY",
        intent: "RESCUE_ALLY",
        utility: clamp(u + 4, 0, 100),
        target: attacker,
        goal: goal,
        allyId: a.id,
        ally: a,
        coop: true
      };
    }

    if (m.intent === "GOING_SHIELD_PASS" || m.intent === "PICKUP_PASS") {
      let item = null;
      let bd = Infinity;
      for (let i = 0; i < powerups.length; i++) {
        if (m.itemType && powerups[i].type !== m.itemType) continue;
        const d = dxy(me.x, me.y, powerups[i].x, powerups[i].y);
        if (d < bd) {
          bd = d;
          item = powerups[i];
        }
      }
      if (!item) return null;
      return {
        type: "PICKUP",
        intent: m.intent,
        utility: clamp(u + 3, 0, 100),
        item: item,
        itemType: item.type,
        goal: { x: item.x, y: item.y },
        coop: true
      };
    }

    if (m.intent === "DECOY_HOLD") {
      if (lastMan) return null;
      const goal = m.pos && inside(+m.pos.x, +m.pos.y)
        ? { x: +m.pos.x, y: +m.pos.y }
        : (bestTarget
          ? firingPos(bestTarget.e, 275, null, false)
          : { x: mazeW * 0.5, y: mazeH * 0.5 });
      return {
        type: "DECOY",
        intent: "DECOY_HOLD",
        utility: clamp(u + 3, 0, 100),
        target: bestTarget ? bestTarget.e : null,
        goal: goal,
        range: 275,
        coop: true
      };
    }

    if (m.intent === "SOLO_ENDGAME") {
      if (!lastMan) return null;
      if (bestTarget) {
        const e = bestTarget.e;
        const range = rangeFor(me.powerup, e);
        return {
          type: "ENGAGE",
          intent: "SOLO_ENDGAME",
          utility: Math.max(bestTarget.s, u + 3),
          target: e,
          goal: firingPos(e, range, null, true),
          range: range,
          coop: true
        };
      }
      return {
        type: "RETREAT",
        intent: "SOLO_ENDGAME",
        utility: u + 3,
        goal: safestGoal(),
        coop: true
      };
    }

    return null;
  }

  let action = candidates[0];
  for (let i = 1; i < candidates.length; i++) {
    if (candidates[i].utility > action.utility) action = candidates[i];
  }

  let reply = null;
  let incoming = null;

  if (counter && (!proposal ||
      (+counter.seq || +counter.time || 0) >= (+proposal.seq || +proposal.time || 0))) {
    incoming = counter;
  } else {
    incoming = proposal;
  }

  if (incoming) {
    const adopted = candidateFromMsg(incoming);
    if (adopted) {
      const mu = incoming.utility == null ? 50 : +incoming.utility;
      const emergencyDodge = action.type === "DODGE" &&
        meDanger.bulletScore > 0.35 && !me.hasShield;
      const canAdopt = !emergencyDodge || incoming.intent === "RESCUE_ALLY";

      if (incoming.decision === "COUNTER") {
        if (canAdopt &&
            (mu > action.utility + 5 ||
             (mu >= action.utility - 5 && incoming.intent === action.intent))) {
          action = adopted;
          reply = { msg: incoming, decision: "ACCEPT" };
        }
      } else if (incoming.decision === "PROPOSE") {
        if (canAdopt && mu >= action.utility - 8) {
          action = adopted;
          reply = { msg: incoming, decision: "ACCEPT" };
        } else {
          reply = { msg: incoming, decision: "COUNTER" };
        }
      }
    }
  }

  let transferTo = null;
  let useShield = false;
  let transferType = null;
  let transferAlly = null;

  if (me.powerup === "shield") {
    if (lastMan) {
      if (!me.hasShield) useShield = true;
    } else {
      let best = null;
      for (let i = 0; i < allies.length; i++) {
        if (allies[i].hasShield) continue;
        const s = allyDanger[i].score + (+allies[i].threatLevel || 0) * 0.003;
        if (!best || s > best.s) {
          best = { a: allies[i], d: allyDanger[i], s: s };
        }
      }

      const md = meDanger.score;
      if (best && !me.hasShield) {
        if (best.s > md + 0.06 || (best.d.bulletScore > 0.2 && md < 0.12)) {
          transferTo = best.a.id;
          transferType = "shield";
          transferAlly = best.a;
        } else if (md > best.s + 0.05 && md > 0.08) {
          useShield = true;
        }
      } else if (best && me.hasShield && best.s > 0.08) {
        transferTo = best.a.id;
        transferType = "shield";
        transferAlly = best.a;
      }

      if (!best && !me.hasShield && meDanger.score > 0.08) {
        useShield = true;
      }
    }
  }

  if (!transferTo && !useShield && hasWeapon &&
      passAlly && passScore > 10) {
    transferTo = passAlly.id;
    transferType = me.powerup;
    transferAlly = passAlly;
  }

  function routeWaypoint(goal, urgent) {
    const local2 = cell * cell * 1.56;
    const gdx = goal.x - me.x;
    const gdy = goal.y - me.y;

    if (gdx * gdx + gdy * gdy < local2 &&
        los(me.x, me.y, goal.x, goal.y)) {
      return goal;
    }

    const key = Math.floor(goal.x / (cell * 0.5)) + "," +
                Math.floor(goal.y / (cell * 0.5));
    const interval = urgent ? 0.32 : 0.78;
    const changeDelay = urgent ? 0.12 : 0.3;

    if (!M.path || now - M.pathAt >= interval ||
        (key !== M.pathKey && now - M.pathAt >= changeDelay)) {
      let p = [];
      if (typeof helpers.findPath === "function") {
        try {
          p = helpers.findPath(me.x, me.y, goal.x, goal.y) || [];
        } catch (_) {
          p = [];
        }
      }
      M.path = Array.isArray(p) ? p : [];
      M.pathIndex = 0;
      M.pathKey = key;
      M.pathAt = now;
    }

    const reach = Math.max(10, tankR * 1.05);
    while (M.pathIndex < M.path.length &&
           dxy(me.x, me.y, M.path[M.pathIndex].x, M.path[M.pathIndex].y) < reach) {
      M.pathIndex++;
    }

    if (M.pathIndex < M.path.length) return M.path[M.pathIndex];
    if (los(me.x, me.y, goal.x, goal.y)) return goal;
    return null;
  }

  function driveTo(goal, urgent) {
    if (!goal) {
      goal = {
        x: me.x + Math.cos(me.angle || 0) * 45,
        y: me.y + Math.sin(me.angle || 0) * 45
      };
    }

    if (M.reverseUntil > now) {
      return { move: -1, turn: M.flankSide * 0.55 };
    }

    let wp = routeWaypoint(goal, urgent);

    if (!wp) {
      if (los(me.x, me.y, goal.x, goal.y)) {
        wp = goal;
      } else {
        for (let i = 0; i < 8; i++) {
          const a = i * TAU / 8;
          const p = {
            x: me.x + Math.cos(a) * cell * 0.9,
            y: me.y + Math.sin(a) * cell * 0.9
          };
          if (inside(p.x, p.y) && los(me.x, me.y, p.x, p.y)) {
            wp = p;
            break;
          }
        }
      }
    }

    if (!wp) {
      const a = (me.angle || 0) + Math.PI * 0.5 * M.flankSide;
      wp = {
        x: me.x + Math.cos(a) * 55,
        y: me.y + Math.sin(a) * 55
      };
    }

    let dx = wp.x - me.x;
    let dy = wp.y - me.y;
    let len = Math.hypot(dx, dy);

    if (len < 9) {
      const a = (me.angle || 0) + Math.PI * 0.5 * M.flankSide;
      wp = {
        x: me.x + Math.cos(a) * 45,
        y: me.y + Math.sin(a) * 45
      };
      dx = wp.x - me.x;
      dy = wp.y - me.y;
      len = Math.hypot(dx, dy);
    }

    const diff = adiff(Math.atan2(dy, dx), me.angle || 0);
    let mv = Math.abs(diff) > 1.1 ? 0.3 : 1;
    if (len < 30) mv = 0.4;
    let tn = clamp(diff * turnGain, -1, 1);

    if (now >= M.probeAt) {
      const look = tankR + 28;
      const ax = me.x + Math.cos(me.angle || 0) * look;
      const ay = me.y + Math.sin(me.angle || 0) * look;
      if (!inside(ax, ay) || !los(me.x, me.y, ax, ay)) {
        M.reverseUntil = now + 0.34;
        M.flankSide = -M.flankSide;
        M.path = null;
        M.pathAt = -99;
      }
      M.probeAt = now + 0.12;
    }

    if (M.reverseUntil > now) {
      return { move: -1, turn: M.flankSide * 0.5 };
    }

    return { move: mv, turn: tn };
  }

  function leadPoint(e) {
    const d = dxy(me.x, me.y, e.x, e.y);
    const t = Math.min(1.25, d / bulletSpeed);
    const f = me.powerup === "shotgun" ? 0.55 : 0.9;
    const x = e.x + (+e.vx || 0) * t * f;
    const y = e.y + (+e.vy || 0) * t * f;
    return inside(x, y, tankR) ? { x: x, y: y } : { x: e.x, y: e.y };
  }

  function combatMove(e, range) {
    if (M.reverseUntil > now) {
      return { move: -1, turn: M.flankSide * 0.5 };
    }

    const p = leadPoint(e);
    const aim = Math.atan2(p.y - me.y, p.x - me.x);
    const a = adiff(aim, me.angle || 0);
    const d = dxy(me.x, me.y, e.x, e.y);

    let mv;
    if (d > range * 1.18) mv = 0.9;
    else if (d < range * 0.62) mv = -0.65;
    else mv = (Math.floor(now / 1.45) & 1) ? -0.3 : 0.3;

    if (Math.abs(a) > 0.75) mv *= 0.45;
    const tn = clamp(a * turnGain, -1, 1);

    if (now >= M.probeAt) {
      const look = tankR + 30;
      const ax = me.x + Math.cos(me.angle || 0) * look;
      const ay = me.y + Math.sin(me.angle || 0) * look;
      const bx = me.x - Math.cos(me.angle || 0) * look;
      const by = me.y - Math.sin(me.angle || 0) * look;

      if (mv > 0 && (!inside(ax, ay) || !los(me.x, me.y, ax, ay))) {
        mv = -0.6;
        M.reverseUntil = now + 0.18;
      } else if (mv < 0 && (!inside(bx, by) || !los(me.x, me.y, bx, by))) {
        mv = 0.6;
      }
      M.probeAt = now + 0.1;
    }

    return { move: mv, turn: tn };
  }

  let move = 1;
  let turn = 0;

  if (action.type === "ENGAGE" && action.target &&
      los(me.x, me.y, action.target.x, action.target.y) &&
      dxy(me.x, me.y, action.target.x, action.target.y) < cell * 1.7) {
    const cm = combatMove(
      action.target,
      action.range || rangeFor(me.powerup, action.target)
    );
    move = cm.move;
    turn = cm.turn;
  } else {
    const dm = driveTo(
      action.goal,
      !!(action.urgent || action.type === "DODGE" || action.type === "RESCUE_ALLY")
    );
    move = dm.move;
    turn = dm.turn;
  }

  function endgameShotAllowed(e, direct) {
    if (!lastMan || me.hasShield || !direct) return true;
    const d = dxy(me.x, me.y, e.x, e.y);
    const surprise = Math.abs(adiff(
      Math.atan2(me.y - e.y, me.x - e.x),
      e.angle || 0
    )) > 1.15;

    if (e.hasShield && !hasWeapon && d < 210 && !surprise) return false;
    if (!e.hasShield && !hasWeapon && d < 250 && !surprise && e.ammo > 0) return false;
    return true;
  }

  function friendlySafe(angle, e, maxDist) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const targetDist = dxy(me.x, me.y, e.x, e.y);
    const extra = me.powerup === "shotgun" ? 22 : 8;

    for (let i = 0; i < allies.length; i++) {
      const a = allies[i];
      const rx = a.x - me.x;
      const ry = a.y - me.y;
      const t = rx * dx + ry * dy;
      if (t <= 0 || t > maxDist) continue;
      const perp = Math.abs(rx * dy - ry * dx);
      if (perp < tankR + bulletR + extra) {
        if (t < targetDist + tankR) return false;
        if (penetrating) return false;
      }
    }

    if ((me.powerup === "missile" || me.powerup === "frag") &&
        allies.some(a => dxy(a.x, a.y, e.x, e.y) < 95)) {
      return false;
    }
    return true;
  }

  function directShot(e) {
    if (!endgameShotAllowed(e, true)) return null;

    const p = leadPoint(e);
    const a = Math.atan2(p.y - me.y, p.x - me.x);
    const maxDist = me.powerup === "laser" ? 900 :
      (me.powerup === "gatling" ? 720 : Math.max(500, dxy(me.x, me.y, p.x, p.y) + 120));

    if (los(me.x, me.y, p.x, p.y) && friendlySafe(a, e, maxDist)) return a;

    const a2 = Math.atan2(e.y - me.y, e.x - me.x);
    if (los(me.x, me.y, e.x, e.y) && friendlySafe(a2, e, maxDist)) return a2;
    return null;
  }

  function raySafe(rays, e, requireBounce) {
    if (!rays || !rays.length) return false;

    let travel = 0;
    let hit = Infinity;
    let allyHit = Infinity;
    let selfHit = Infinity;
    let bounced = false;
    let hitAfterBounce = false;

    for (let i = 0; i < rays.length; i++) {
      const s = rays[i];
      const len = dxy(s.x1, s.y1, s.x2, s.y2);
      const bouncedSeg = i > 0 || (+s.bounceIndex || 0) > 0;
      if (bouncedSeg) bounced = true;

      let t = segCircle(s.x1, s.y1, s.x2, s.y2,
        e.x, e.y, tankR + bulletR + 2);
      if (t != null) {
        const gt = travel + len * t;
        if (gt < hit) {
          hit = gt;
          if (bouncedSeg) hitAfterBounce = true;
        }
      }

      for (let j = 0; j < allies.length; j++) {
        const a = allies[j];
        t = segCircle(s.x1, s.y1, s.x2, s.y2,
          a.x, a.y, tankR + bulletR + 2);
        if (t != null) {
          allyHit = Math.min(allyHit, travel + len * t);
        }
      }

      if (bouncedSeg) {
        t = segCircle(s.x1, s.y1, s.x2, s.y2,
          me.x, me.y, tankR + bulletR);
        if (t != null) {
          const st = travel + len * t;
          if (st > 25) selfHit = Math.min(selfHit, st);
        }
      }

      travel += len;
    }

    if (!(hit < Infinity)) return false;
    if (requireBounce && (!bounced || !hitAfterBounce)) return false;
    if (allyHit < Infinity && !(hit < allyHit - 3)) return false;
    if (penetrating && allyHit < Infinity) return false;
    if (selfHit < Infinity && !(selfHit > hit + 6)) return false;
    return true;
  }

  function bankShot(e) {
    if (penetrating || typeof helpers.raycast !== "function") return null;

    if (M.bankTarget != null && same(M.bankTarget, e.id) &&
        M.bankAngle != null && now - M.bankAt < 0.14) {
      return M.bankAngle;
    }

    M.bankAt = now;
    M.bankTarget = e.id;
    M.bankAngle = null;

    const walls = maze.walls || [];
    if (!walls.length) return null;

    const arr = [];
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      const dx = w.x2 - w.x1;
      const dy = w.y2 - w.y1;
      const len2 = dx * dx + dy * dy;
      if (len2 < 1) continue;

      const t = ((e.x - w.x1) * dx + (e.y - w.y1) * dy) / len2;
      const fx = w.x1 + t * dx;
      const fy = w.y1 + t * dy;
      const mx = 2 * fx - e.x;
      const my = 2 * fy - e.y;
      const angle = Math.atan2(my - me.y, mx - me.x);
      arr.push({ angle: angle, score: pointSegDist(me.x, me.y, w) });
    }

    arr.sort((a, b) => a.score - b.score);
    const seen = [];

    for (let i = 0; i < Math.min(12, arr.length); i++) {
      const angle = arr[i].angle;
      if (seen.some(a => Math.abs(adiff(a, angle)) < 0.015)) continue;
      seen.push(angle);

      if ((me.powerup === "missile" || me.powerup === "frag") &&
          allies.some(a => dxy(a.x, a.y, e.x, e.y) < 95)) {
        continue;
      }

      let rays;
      try {
        rays = helpers.raycast(me.x, me.y, angle, 1, 900);
      } catch (_) {
        rays = null;
      }

      if (raySafe(rays, e, true)) {
        M.bankAngle = angle;
        return angle;
      }
    }

    return null;
  }

  const canFire = (+me.cooldown || 0) <= 0.001 && (+me.ammo || 0) > 0;
  let fireTarget = null;

  if (action.target &&
      enemies.some(e => same(e.id, action.target.id)) &&
      (action.type === "ENGAGE" || los(me.x, me.y, action.target.x, action.target.y))) {
    fireTarget = action.target;
  } else {
    let bs = -1e9;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!los(me.x, me.y, e.x, e.y)) continue;
      const d = dxy(me.x, me.y, e.x, e.y);
      const s = targetScore(e, d) + 20 - d * 0.01;
      if (s > bs) {
        bs = s;
        fireTarget = e;
      }
    }
  }

  let fire = false;

  if (me.powerup === "frag" && M.fragShotAt != null &&
      now - M.fragShotAt >= 0.28) {
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      if (!same(b.ownerId, me.id) || b.type !== "frag" || (+b.age || 0) < 0.28) continue;

      let enemyNear = false;
      let allyNear = false;
      for (let j = 0; j < enemies.length; j++) {
        if (dxy(b.x, b.y, enemies[j].x, enemies[j].y) < 100) {
          enemyNear = true;
          break;
        }
      }
      for (let j = 0; j < allies.length; j++) {
        if (dxy(b.x, b.y, allies[j].x, allies[j].y) < 85) {
          allyNear = true;
          break;
        }
      }
      if (enemyNear && !allyNear) {
        fire = true;
        break;
      }
    }
  }

  if (!fire && canFire && fireTarget) {
    let angle = directShot(fireTarget);
    if (angle == null) angle = bankShot(fireTarget);

    const threshold = me.powerup === "shotgun" ? 0.2 : 0.14;
    if (angle != null && isFinite(angle) &&
        Math.abs(adiff(angle, me.angle || 0)) < threshold) {
      fire = true;
      if (me.powerup === "frag") M.fragShotAt = now;
    } else if (angle != null && isFinite(angle) &&
               action.type === "ENGAGE" &&
               !los(me.x, me.y, fireTarget.x, fireTarget.y)) {
      turn = clamp(adiff(angle, me.angle || 0) * turnGain, -1, 1);
      move = Math.abs(move) < 0.2 ? 0.3 : move * 0.6;
    }
  }

  const radioMsgs = [];
  let lastEmitKey = "";

  function radioIntent(a) {
    if (a.intent && a.intent !== "DODGE" && a.intent !== "REPOSITION") {
      return a.intent;
    }
    if (a.target) return "FOCUS_FIRE";
    return lastMan ? "SOLO_ENDGAME" : "DECOY_HOLD";
  }

  function emit(to, intent, decision, targetId, pos, utility, extra) {
    if (!allies.length || radioMsgs.length >= 3) return;
    extra = extra || {};

    const msg = { to: to, intent: intent, decision: decision };
    if (targetId != null) msg.targetId = targetId;
    if (extra.itemType) msg.itemType = extra.itemType;
    if (pos) msg.pos = { x: Math.round(pos.x), y: Math.round(pos.y) };
    msg.utility = Math.round(clamp(utility, 0, 100));
    if (pos) {
      msg.eta = Math.round(dxy(me.x, me.y, pos.x, pos.y) / tankSpeed * 10) / 10;
    }
    if (extra.replyTo != null) msg.replyTo = extra.replyTo;
    if (extra.note) msg.note = extra.note;

    const key = [
      String(to), intent, decision, String(targetId),
      pos ? Math.round(pos.x / 50) : 0,
      pos ? Math.round(pos.y / 50) : 0,
      Math.round(utility / 10),
      extra.itemType || ""
    ].join("|");

    const isReply = decision === "ACCEPT" || decision === "COUNTER";
    if (!isReply && now - M.lastRadioAt < 0.55) return;
    if (!isReply && key === M.lastRadioKey && now - M.lastRadioAt < 1.3) return;

    radioMsgs.push(msg);
    lastEmitKey = key;
  }

  if (reply) {
    const m = reply.msg;
    if (reply.decision === "ACCEPT") {
      emit(m.fromId, m.intent, "ACCEPT", m.targetId,
        action.goal, action.utility,
        { replyTo: m.seq, note: "同意协同执行" });
    } else {
      const tid = action.target ? action.target.id :
        (action.allyId != null ? action.allyId : null);
      emit(m.fromId, radioIntent(action), "COUNTER", tid,
        action.goal, action.utility,
        { replyTo: m.seq, note: "更高联盟收益方案" });
    }
  }

  if (!reply) {
    if (transferType && transferAlly) {
      emit(
        transferAlly.id,
        transferType === "shield" ? "GOING_SHIELD_PASS" : "PICKUP_PASS",
        "PROPOSE",
        null,
        { x: transferAlly.x, y: transferAlly.y },
        action.utility,
        { itemType: transferType, note: "道具已传送" }
      );
    } else {
      const intent = radioIntent(action);
      if (action.type !== "DODGE" && !(action.type === "RETREAT" && !lastMan)) {
        let to = "all";
        if (intent === "PINCER_ATTACK" && action.ally) to = action.ally.id;
        if (intent === "GOING_SHIELD_PASS" && action.passAlly) to = action.passAlly.id;
        const tid = action.target ? action.target.id :
          (action.allyId != null ? action.allyId : null);
        emit(to, intent, "PROPOSE", tid,
          action.goal, action.utility,
          { itemType: action.itemType || null, note: "执行联盟高收益计划" });
      }
    }
  }

  if (reply && transferType && transferAlly) {
    emit(
      transferAlly.id,
      transferType === "shield" ? "GOING_SHIELD_PASS" : "PICKUP_PASS",
      "PROPOSE",
      null,
      { x: transferAlly.x, y: transferAlly.y },
      action.utility,
      { itemType: transferType, note: "道具已传送" }
    );
  }

  if (radioMsgs.length) {
    M.lastRadioAt = now;
    M.lastRadioKey = lastEmitKey;
  }

  if (!isFinite(move)) move = 1;
  move = clamp(move, -1, 1);
  if (Math.abs(move) < 0.18) move = (move < 0 ? -1 : 1) * 0.22;
  if (!isFinite(turn)) turn = 0;
  turn = clamp(turn, -1, 1);

  const dt = clamp(now - (M.lastTime || now), 0, 0.1);
  if (Math.abs(turn) > 0.72 &&
      Math.sign(turn) === Math.sign(M.lastTurn || 0)) {
    M.turnHold = (M.turnHold || 0) + dt;
  } else {
    M.turnHold = 0;
  }

  if (M.turnHold > 0.9 && Math.abs(move) < 0.45) {
    M.reverseUntil = now + 0.5;
    M.flankSide = -M.flankSide;
    M.path = null;
    M.pathAt = -99;
  }

  M.lastTurn = turn;
  M.lastTime = now;

  return {
    move: move,
    turn: turn,
    fire: !!fire,
    transferTo: transferTo || null,
    useShield: !!useShield,
    radio: radioMsgs.length ? radioMsgs : null
  };
}
