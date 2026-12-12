function decide(state) {
  'use strict';

  const me = state.me;
  const allies = Array.isArray(state.allies) ? state.allies : [];
  const enemies = Array.isArray(state.enemies) ? state.enemies : [];
  const bullets = Array.isArray(state.bullets) ? state.bullets : [];
  const powerups = Array.isArray(state.powerups) ? state.powerups : [];
  const maze = state.maze || {};
  const walls = Array.isArray(maze.walls) ? maze.walls : [];
  const constants = state.constants || {};
  const helpers = state.helpers || {};
  const radioState = state.teamRadio || { messages: [] };
  const messages = Array.isArray(radioState.messages) ? radioState.messages : [];
  const memory = state.memory || (state.memory = {});
  const now = Number.isFinite(state.time) ? state.time : 0;

  const PI = Math.PI;
  const TAU = PI * 2;
  const cell = Math.max(16, finite(maze.cellSize, 64));
  const pad = finite(maze.pad, 0);
  const cols = Math.max(1, finite(maze.cols, 10) | 0);
  const rows = Math.max(1, finite(maze.rows, 5) | 0);
  const mapWidth = Math.max(cell, finite(maze.width, cols * cell + pad * 2));
  const mapHeight = Math.max(cell, finite(maze.height, rows * cell + pad * 2));
  const R = Math.max(4, finite(constants.tankRadius, 14));
  const BR = Math.max(1, finite(constants.bulletRadius, 3));
  const SPEED = Math.max(1, finite(constants.tankSpeed, 120));
  const BULLET_SPEED = Math.max(30, finite(constants.bulletSpeed, 300));
  const teamSize = 1 + allies.length;
  const lastAlive = allies.length === 0;
  const numbersAdvantage = teamSize - enemies.length;
  const allyById = new Map();
  const enemyById = new Map();

  for (const ally of allies) allyById.set(ally.id, ally);
  for (const enemy of enemies) enemyById.set(enemy.id, enemy);

  const mapKey = [
    me.id, me.teamId, cols, rows, cell, pad, mapWidth, mapHeight
  ].join('|');

  if (
    memory.mapKey !== mapKey ||
    (Number.isFinite(memory.now) && now < memory.now - 1)
  ) {
    for (const key of Object.keys(memory)) delete memory[key];
    memory.mapKey = mapKey;
    memory.nav = {
      checkAt: now,
      checkX: me.x,
      checkY: me.y,
      spinAt: now,
      spinX: me.x,
      spinY: me.y,
      spinAmount: 0,
      previousAngle: finite(me.angle, 0),
      reverseUntil: -1,
      escapeSide: 1,
      path: null,
      pathAt: -100,
      pathGoal: null,
      pathIndex: 0
    };
    memory.radio = {
      answered: Object.create(null),
      lastProposalAt: -100,
      lastProposalSignature: '',
      agreement: null,
      cleanupAt: now + 2
    };
    memory.scanAt = -100;
  }

  memory.now = now;
  if (!memory.nav) {
    memory.nav = {
      checkAt: now,
      checkX: me.x,
      checkY: me.y,
      spinAt: now,
      spinX: me.x,
      spinY: me.y,
      spinAmount: 0,
      previousAngle: finite(me.angle, 0),
      reverseUntil: -1,
      escapeSide: 1,
      path: null,
      pathAt: -100,
      pathGoal: null,
      pathIndex: 0
    };
  }
  if (!memory.radio) {
    memory.radio = {
      answered: Object.create(null),
      lastProposalAt: -100,
      lastProposalSignature: '',
      agreement: null,
      cleanupAt: now + 2
    };
  }

  const nav = memory.nav;
  const radioMemory = memory.radio;

  function finite(value, fallback) {
    return Number.isFinite(value) ? value : fallback;
  }

  function clamp(value, low, high) {
    return value < low ? low : value > high ? high : value;
  }

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function distXY(x1, y1, x2, y2) {
    return Math.hypot(x2 - x1, y2 - y1);
  }

  function normalizeAngle(angle) {
    angle %= TAU;
    if (angle > PI) angle -= TAU;
    if (angle < -PI) angle += TAU;
    return angle;
  }

  function angleTo(a, b) {
    return Math.atan2(b.y - a.y, b.x - a.x);
  }

  function level(value) {
    value = finite(value, 0);
    return clamp(value <= 1 ? value * 100 : value, 0, 100);
  }

  function weaponValue(type) {
    switch (type) {
      case 'laser': return 98;
      case 'missile': return 93;
      case 'gatling': return 88;
      case 'shotgun': return 82;
      case 'frag': return 78;
      case 'shield': return 84;
      default: return 0;
    }
  }

  function clampPoint(point) {
    const minX = Math.min(pad + R, mapWidth * 0.5);
    const minY = Math.min(pad + R, mapHeight * 0.5);
    const maxX = Math.max(minX, mapWidth - pad - R);
    const maxY = Math.max(minY, mapHeight - pad - R);
    return {
      x: clamp(finite(point && point.x, me.x), minX, maxX),
      y: clamp(finite(point && point.y, me.y), minY, maxY)
    };
  }

  function pointSegmentDistance(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared < 0.0001) return distXY(px, py, x1, y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lengthSquared, 0, 1);
    return distXY(px, py, x1 + dx * t, y1 + dy * t);
  }

  function pointFree(point, margin) {
    point = clampPoint(point);
    margin = finite(margin, R * 0.7);

    if (
      point.x < pad + margin * 0.35 ||
      point.y < pad + margin * 0.35 ||
      point.x > mapWidth - pad - margin * 0.35 ||
      point.y > mapHeight - pad - margin * 0.35
    ) {
      // Outer maze boundaries are not required to be duplicated in maze.walls.
    }

    for (let i = 0; i < walls.length; i++) {
      const wall = walls[i];
      if (
        !Number.isFinite(wall.x1) || !Number.isFinite(wall.y1) ||
        !Number.isFinite(wall.x2) || !Number.isFinite(wall.y2)
      ) continue;
      if (pointSegmentDistance(
        point.x, point.y, wall.x1, wall.y1, wall.x2, wall.y2
      ) < margin) {
        return false;
      }
    }
    return true;
  }

  function hasLOS(x1, y1, x2, y2) {
    if (typeof helpers.hasLineOfSight !== 'function') return true;
    try {
      return !!helpers.hasLineOfSight(x1, y1, x2, y2);
    } catch (_) {
      return true;
    }
  }

  function findPath(goal) {
    if (typeof helpers.findPath !== 'function') return [];
    try {
      const result = helpers.findPath(me.x, me.y, goal.x, goal.y);
      return Array.isArray(result) ? result : [];
    } catch (_) {
      return [];
    }
  }

  function castRay(angle, maxBounces) {
    if (typeof helpers.raycast !== 'function') return [];
    try {
      const result = helpers.raycast(
        me.x, me.y, angle,
        maxBounces == null ? 2 : maxBounces,
        900
      );
      return Array.isArray(result) ? result : [];
    } catch (_) {
      return [];
    }
  }

  function nearestFree(point) {
    point = clampPoint(point);
    if (pointFree(point, R * 0.6)) return point;

    for (let ring = 1; ring <= 2; ring++) {
      const radius = ring * Math.max(R * 1.5, cell * 0.25);
      for (let i = 0; i < 8; i++) {
        const angle = i * TAU / 8;
        const candidate = clampPoint({
          x: point.x + Math.cos(angle) * radius,
          y: point.y + Math.sin(angle) * radius
        });
        if (pointFree(candidate, R * 0.6)) return candidate;
      }
    }
    return point;
  }

  function nearestEnemy(x, y, exceptId) {
    let best = null;
    let bestDistance = Infinity;
    for (const enemy of enemies) {
      if (enemy.id === exceptId) continue;
      const d = distXY(x, y, enemy.x, enemy.y);
      if (d < bestDistance) {
        bestDistance = d;
        best = enemy;
      }
    }
    return best;
  }

  function bulletDanger(tank) {
    let best = {
      score: 0,
      eta: Infinity,
      bullet: null,
      blockX: tank.x,
      blockY: tank.y
    };

    for (const bullet of bullets) {
      const bx = finite(bullet.x, 0);
      const by = finite(bullet.y, 0);
      const bvx = finite(bullet.vx, 0);
      const bvy = finite(bullet.vy, 0);
      const tvx = finite(tank.vx, 0);
      const tvy = finite(tank.vy, 0);
      const speedSquared = bvx * bvx + bvy * bvy;
      const currentDistance = distXY(tank.x, tank.y, bx, by);

      if (speedSquared < 4) {
        if (bullet.type === 'frag' && currentDistance < R * 5 + 55) {
          const score = clamp(100 - currentDistance * 0.45, 0, 88);
          if (score > best.score) {
            best = {
              score,
              eta: 0.18,
              bullet,
              blockX: tank.x,
              blockY: tank.y
            };
          }
        }
        continue;
      }

      const rx = tank.x - bx;
      const ry = tank.y - by;
      const rvx = bvx - tvx;
      const rvy = bvy - tvy;
      const relativeSpeedSquared = rvx * rvx + rvy * rvy;
      if (relativeSpeedSquared < 1) continue;

      const eta = -((rx * rvx + ry * rvy) / relativeSpeedSquared);
      if (eta < 0 || eta > 1.3) continue;
      if (
        Number.isFinite(bullet.lifeLeft) &&
        bullet.lifeLeft >= 0 &&
        bullet.lifeLeft < eta
      ) continue;

      const closestX = rx + rvx * eta;
      const closestY = ry + rvy * eta;
      const missDistance = Math.hypot(closestX, closestY);
      const hitRadius = R + finite(bullet.radius, BR) + 5;
      if (missDistance > hitRadius + 36) continue;

      let score = clamp(
        108 - eta * 72 - Math.max(0, missDistance - hitRadius) * 2.4,
        0,
        100
      );
      if (bullet.type === 'frag' || bullet.type === 'missile') score += 8;
      score = clamp(score, 0, 100);

      if (score > best.score) {
        const bulletSpeed = Math.sqrt(speedSquared);
        const ux = bvx / bulletSpeed;
        const uy = bvy / bulletSpeed;
        best = {
          score,
          eta,
          bullet,
          blockX: tank.x + tvx * eta - ux * (R + 9),
          blockY: tank.y + tvy * eta - uy * (R + 9)
        };
      }
    }
    return best;
  }

  const myBulletDanger = bulletDanger(me);
  const allyDangers = new Map();
  for (const ally of allies) allyDangers.set(ally.id, bulletDanger(ally));

  const myThreat = Math.max(
    myBulletDanger.score,
    level(me.threatLevel) * 0.78
  );

  let shieldPromise = false;
  if (!me.hasShield) {
    for (const ally of allies) {
      if (!ally.hasShield) continue;

      for (const item of powerups) {
        if (item.type !== 'shield') continue;
        const allyDistance = distance(ally, item);
        if (allyDistance > Math.max(280, cell * 3)) continue;

        const dx = item.x - ally.x;
        const dy = item.y - ally.y;
        const closing = allyDistance > 1
          ? (dx * finite(ally.vx, 0) + dy * finite(ally.vy, 0)) / allyDistance
          : 0;

        if (
          closing > SPEED * 0.12 &&
          allyDistance < distance(me, item) + 45
        ) {
          shieldPromise = true;
          break;
        }
      }
      if (shieldPromise) break;
    }

    for (const message of messages) {
      if (
        message &&
        allyById.has(message.fromId) &&
        message.intent === 'GOING_SHIELD_PASS' &&
        (
          message.to === me.id ||
          message.to === 'all' ||
          (Array.isArray(message.to) && message.to.includes(me.id))
        )
      ) {
        shieldPromise = true;
      }
    }
  }

  function targetScore(enemy) {
    const d = distance(me, enemy);
    let score = 45;
    if (!enemy.hasShield) score += 24;
    if (finite(enemy.ammo, 1) <= 0) score += 10;
    score += weaponValue(enemy.powerup) * 0.19;
    score += level(enemy.offenseScore) * 0.12;
    score -= d / Math.max(45, cell * 0.8);
    if (hasLOS(me.x, me.y, enemy.x, enemy.y)) score += 9;
    if (memory.targetId === enemy.id) score += 5;

    let friendlyPressure = 0;
    for (const ally of allies) {
      if (distance(ally, enemy) < Math.max(270, cell * 3)) {
        friendlyPressure++;
      }
    }
    score += friendlyPressure * 5;
    return score;
  }

  let primaryTarget = null;
  let primaryTargetScore = -Infinity;
  for (const enemy of enemies) {
    const score = targetScore(enemy);
    if (score > primaryTargetScore) {
      primaryTargetScore = score;
      primaryTarget = enemy;
    }
  }

  function idealRange(enemy, cautious, decoy) {
    let range;
    switch (me.powerup) {
      case 'shotgun': range = Math.max(95, cell * 1.25); break;
      case 'frag': range = Math.max(170, cell * 2.1); break;
      case 'laser': range = Math.max(280, cell * 3.6); break;
      case 'gatling': range = Math.max(220, cell * 2.8); break;
      case 'missile': range = Math.max(240, cell * 3); break;
      default: range = Math.max(190, cell * 2.5);
    }
    if (cautious) range += Math.max(65, cell * 0.65);
    if (decoy) range += Math.max(65, cell * 0.8);
    if (shieldPromise && !cautious) range -= Math.max(25, cell * 0.3);
    return clamp(range, R * 3.5, cell * 4.5);
  }

  function chooseCombatGoal(enemy, oppositeAlly, cautious, decoy) {
    if (!enemy) return clampPoint({ x: me.x + cell, y: me.y });

    const range = idealRange(enemy, cautious, decoy);
    const baseAngle = Math.atan2(me.y - enemy.y, me.x - enemy.x);
    const offsets = [0, 0.45, -0.45, 0.95, -0.95, 1.57, -1.57, PI];
    let best = null;
    let bestScore = -Infinity;

    for (const offset of offsets) {
      const angle = baseAngle + offset;
      const point = clampPoint({
        x: enemy.x + Math.cos(angle) * range,
        y: enemy.y + Math.sin(angle) * range
      });
      if (!pointFree(point, R * 0.62)) continue;

      const travel = distance(me, point);
      const rangeError = Math.abs(distance(point, enemy) - range);
      let score = -travel / Math.max(80, cell * 1.8) - rangeError / cell;

      const canShoot = hasLOS(point.x, point.y, enemy.x, enemy.y);
      score += canShoot ? 3.2 : cautious ? 0.8 : -2.5;
      if (hasLOS(me.x, me.y, point.x, point.y)) score += 0.7;

      if (oppositeAlly) {
        const allyAngle = Math.atan2(
          oppositeAlly.y - enemy.y,
          oppositeAlly.x - enemy.x
        );
        const separation = Math.abs(normalizeAngle(angle - allyAngle));
        score += clamp(separation / PI, 0, 1) * 5;

        if (distance(point, oppositeAlly) < R * 3) score -= 5;
      }

      for (const ally of allies) {
        if (distance(point, ally) < R * 2.4) score -= 3.5;
      }

      for (const other of enemies) {
        if (other.id === enemy.id) continue;
        const otherDistance = distance(point, other);
        if (otherDistance < cell * 1.6) score -= cautious ? 5 : 2.5;
        if (
          cautious &&
          otherDistance < cell * 4.5 &&
          hasLOS(other.x, other.y, point.x, point.y)
        ) {
          score -= 2.5;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        best = point;
      }
    }

    if (best) return best;

    const away = Math.atan2(me.y - enemy.y, me.x - enemy.x);
    return nearestFree({
      x: me.x + Math.cos(away) * cell * 0.65,
      y: me.y + Math.sin(away) * cell * 0.65
    });
  }

  function chooseEvadeGoal(danger) {
    const bullet = danger.bullet;
    let baseAngle;

    if (bullet) {
      const velocity = Math.hypot(finite(bullet.vx, 0), finite(bullet.vy, 0));
      if (velocity > 1) {
        const ux = bullet.vx / velocity;
        const uy = bullet.vy / velocity;
        baseAngle = Math.atan2(ux, -uy);
      } else {
        baseAngle = Math.atan2(me.y - bullet.y, me.x - bullet.x);
      }
    } else {
      const enemy = nearestEnemy(me.x, me.y);
      baseAngle = enemy
        ? Math.atan2(me.y - enemy.y, me.x - enemy.x)
        : finite(me.angle, 0);
    }

    const offsets = [0, PI, 0.55, -0.55, 1.1, -1.1, PI * 0.5, -PI * 0.5];
    const step = Math.max(R * 4.5, cell * 0.9);
    let best = null;
    let bestScore = -Infinity;

    for (const offset of offsets) {
      const angle = baseAngle + offset;
      const point = clampPoint({
        x: me.x + Math.cos(angle) * step,
        y: me.y + Math.sin(angle) * step
      });

      let score = pointFree(point, R * 0.85) ? 12 : -30;
      if (hasLOS(me.x, me.y, point.x, point.y)) score += 5;

      if (bullet) {
        const bvx = finite(bullet.vx, 0);
        const bvy = finite(bullet.vy, 0);
        const vv = bvx * bvx + bvy * bvy;
        if (vv > 1) {
          const rx = point.x - bullet.x;
          const ry = point.y - bullet.y;
          const t = clamp(-(rx * bvx + ry * bvy) / vv, 0, 0.85);
          const miss = Math.hypot(rx + bvx * t, ry + bvy * t);
          score += clamp(miss / Math.max(5, R), 0, 8);
        }
      }

      for (const enemy of enemies) {
        const d = distance(point, enemy);
        if (d < cell * 1.4) score -= 6;
        else if (d > cell * 2.2) score += 0.5;
      }

      if (score > bestScore) {
        bestScore = score;
        best = point;
      }
    }

    return best || nearestFree({
      x: me.x + Math.cos(baseAngle) * step,
      y: me.y + Math.sin(baseAngle) * step
    });
  }

  const plans = [];

  function addPlan(plan) {
    plan.utility = clamp(finite(plan.utility, 0), 0, 100);
    plan.goal = plan.goal ? nearestFree(plan.goal) : null;
    plans.push(plan);
    return plan;
  }

  if (primaryTarget) {
    const d = distance(me, primaryTarget);
    let utility = 39;
    if (!primaryTarget.hasShield) utility += 19;
    if (finite(primaryTarget.ammo, 1) <= 0) utility += 7;
    utility += weaponValue(primaryTarget.powerup) * 0.11;
    utility += numbersAdvantage * 3.5;
    utility -= d / Math.max(80, cell * 1.3);
    if (hasLOS(me.x, me.y, primaryTarget.x, primaryTarget.y)) utility += 8;
    if (shieldPromise) utility += 8;
    if (lastAlive) utility += 5 + enemies.length * 1.5;

    addPlan({
      intent: lastAlive ? 'SOLO_ENDGAME' : 'FOCUS_FIRE',
      utility,
      target: primaryTarget,
      goal: chooseCombatGoal(primaryTarget, null, lastAlive, false),
      cautious: lastAlive
    });
  }

  if (!lastAlive && primaryTarget) {
    let partner = null;
    let partnerScore = -Infinity;

    for (const ally of allies) {
      const score =
        level(ally.offenseScore) * 0.25 +
        finite(ally.ammo, 0) * 3 -
        distance(ally, primaryTarget) / Math.max(80, cell);
      if (score > partnerScore) {
        partnerScore = score;
        partner = ally;
      }
    }

    if (partner) {
      let utility = 49 + numbersAdvantage * 4;
      if (!primaryTarget.hasShield) utility += 15;
      if (distance(partner, primaryTarget) < cell * 4) utility += 8;
      if (distance(me, partner) < Math.max(240, cell * 3)) utility += 5;
      if (shieldPromise) utility += 6;

      addPlan({
        intent: 'PINCER_ATTACK',
        utility,
        target: primaryTarget,
        partner,
        goal: chooseCombatGoal(primaryTarget, partner, false, false)
      });
    }
  }

  for (const ally of allies) {
    const danger = allyDangers.get(ally.id);
    let nearbyEnemyCount = 0;
    let attacker = null;
    let attackerDistance = Infinity;

    for (const enemy of enemies) {
      const d = distance(ally, enemy);
      if (d <= Math.max(260, cell * 3)) nearbyEnemyCount++;
      if (d < attackerDistance) {
        attackerDistance = d;
        attacker = enemy;
      }
    }

    let utility = 16;
    utility += level(ally.threatLevel) * 0.28;
    utility += danger.score * 0.35;
    if (!ally.hasShield) utility += 14;
    if (finite(ally.ammo, 0) <= 0) utility += 11;
    utility += nearbyEnemyCount * 8;
    utility += Math.max(0, nearbyEnemyCount - 1) * 11;
    utility -= distance(me, ally) / Math.max(55, cell * 0.8);
    if (me.hasShield) utility += 4;

    addPlan({
      intent: 'RESCUE_ALLY',
      utility,
      ally,
      target: attacker,
      goal: attacker
        ? chooseCombatGoal(attacker, ally, false, false)
        : {
            x: ally.x + Math.cos(finite(me.angle, 0)) * R * 3,
            y: ally.y + Math.sin(finite(me.angle, 0)) * R * 3
          }
    });

    if (
      me.hasShield &&
      !ally.hasShield &&
      danger.score > 42 &&
      danger.bullet
    ) {
      const blockPoint = clampPoint({
        x: danger.blockX,
        y: danger.blockY
      });
      const travelTime = distance(me, blockPoint) / SPEED;
      if (travelTime < danger.eta + 0.15) {
        addPlan({
          intent: 'RESCUE_ALLY',
          utility: 99,
          ally,
          target: attacker,
          goal: blockPoint,
          block: true,
          direct: true
        });
      }
    }
  }

  for (const item of powerups) {
    const myDistance = distance(me, item);
    let enemyDistance = Infinity;
    for (const enemy of enemies) {
      enemyDistance = Math.min(enemyDistance, distance(enemy, item));
    }
    if (!Number.isFinite(enemyDistance)) enemyDistance = cell * 8;

    let receiver = null;
    let receiverScore = -Infinity;

    for (const ally of allies) {
      if (item.type === 'shield') {
        if (ally.hasShield) continue;
      } else if (ally.powerup) {
        continue;
      }

      const danger = allyDangers.get(ally.id);
      let score =
        danger.score * 0.45 +
        level(ally.threatLevel) * 0.2 +
        level(ally.offenseScore) * 0.2 -
        distance(ally, item) / Math.max(70, cell);

      if (
        item.type !== 'shield' &&
        level(ally.offenseScore) > level(me.offenseScore) + 6
      ) {
        score += 18;
      }

      if (score > receiverScore) {
        receiverScore = score;
        receiver = ally;
      }
    }

    let utility = 27 + weaponValue(item.type) * 0.36;
    utility += clamp((enemyDistance - myDistance) / Math.max(15, cell * 0.25), -18, 18);
    utility -= myDistance / Math.max(55, cell);
    if (!me.powerup) utility += 10;
    else if (item.type !== 'shield') utility -= 17;
    if (!enemies.length) utility += 20;

    if (item.type === 'shield') {
      if (receiver) utility += 17 + receiverScore * 0.1;
      if (!me.hasShield) utility += 12;
      if (lastAlive && !me.hasShield) utility += 20;
      if (!receiver && me.hasShield) utility -= 25;
    } else if (receiver) {
      utility += 8;
    }

    const passShield =
      item.type === 'shield' &&
      receiver &&
      receiverScore > myThreat + 5;

    addPlan({
      intent: passShield ? 'GOING_SHIELD_PASS' : 'PICKUP_PASS',
      utility,
      target: primaryTarget,
      receiver,
      item,
      itemType: item.type,
      goal: item
    });
  }

  if (!lastAlive && numbersAdvantage < 0 && enemies.length) {
    const decoyTarget = nearestEnemy(me.x, me.y);
    addPlan({
      intent: 'DECOY_HOLD',
      utility:
        51 -
        numbersAdvantage * 10 +
        (me.hasShield ? 9 : 0) +
        Math.min(12, enemies.length * 2) -
        myThreat * 0.12,
      target: decoyTarget,
      goal: chooseCombatGoal(decoyTarget, null, false, true)
    });
  }

  if (state.mode === 'alliance' && !lastAlive) {
    for (const enemy of enemies) {
      const d = distance(me, enemy);
      if (d > Math.max(175, cell * 1.45)) continue;

      let cluster = 0;
      for (const other of enemies) {
        if (distance(enemy, other) < Math.max(95, R * 4.5)) cluster++;
      }

      const deliveryWeapon =
        me.powerup === 'frag' ||
        me.powerup === 'shotgun' ||
        me.powerup === 'missile';

      if (
        cluster >= 2 &&
        (deliveryWeapon || myThreat > 72)
      ) {
        addPlan({
          intent: 'FOCUS_FIRE',
          utility: 100,
          target: enemy,
          goal: { x: enemy.x, y: enemy.y },
          sacrifice: true,
          direct: true
        });
      } else if (
        weaponValue(enemy.powerup) >= 88 &&
        d < Math.max(135, cell) &&
        (deliveryWeapon || myThreat > 80)
      ) {
        addPlan({
          intent: 'FOCUS_FIRE',
          utility: 89,
          target: enemy,
          goal: { x: enemy.x, y: enemy.y },
          sacrifice: true,
          direct: true
        });
      }
    }
  }

  if (!plans.length) {
    let hash = 0;
    const idText = String(me.id);
    for (let i = 0; i < idText.length; i++) {
      hash = (hash * 31 + idText.charCodeAt(i)) >>> 0;
    }
    const index = (hash + Math.floor(now / 3.5)) % (cols * rows);
    const column = index % cols;
    const row = Math.floor(index / cols) % rows;
    addPlan({
      intent: 'PATROL',
      utility: 5,
      goal: {
        x: pad + (column + 0.5) * cell,
        y: pad + (row + 0.5) * cell
      }
    });
  }

  function samePlan(a, agreement) {
    if (!a || !agreement || a.intent !== agreement.intent) return false;
    if (!agreement.targetId) return true;
    return (
      (a.target && a.target.id === agreement.targetId) ||
      (a.receiver && a.receiver.id === agreement.targetId) ||
      (a.ally && a.ally.id === agreement.targetId)
    );
  }

  if (
    radioMemory.agreement &&
    now < radioMemory.agreement.until
  ) {
    for (const plan of plans) {
      if (samePlan(plan, radioMemory.agreement)) {
        plan.utility = clamp(plan.utility + 9, 0, 100);
        if (
          radioMemory.agreement.pos &&
          plan.intent === 'PINCER_ATTACK'
        ) {
          plan.goal = nearestFree(radioMemory.agreement.pos);
        }
      }
    }
  } else {
    radioMemory.agreement = null;
  }

  function bestPlan() {
    let best = plans[0];
    for (let i = 1; i < plans.length; i++) {
      if (plans[i].utility > best.utility) best = plans[i];
    }
    return best;
  }

  let ownBest = bestPlan();
  let consensusPlan = null;
  const radioOut = [];
  let handledProposal = false;

  function addressedToMe(message) {
    return (
      message.to === me.id ||
      message.to === 'all' ||
      (Array.isArray(message.to) && message.to.includes(me.id))
    );
  }

  function sendRadio(message) {
    if (radioOut.length < 3) radioOut.push(message);
  }

  function planTargetId(plan) {
    if (!plan) return null;
    if (plan.target) return plan.target.id;
    if (plan.receiver) return plan.receiver.id;
    if (plan.ally) return plan.ally.id;
    return null;
  }

  function radioFromPlan(plan, to, decision, replyTo) {
    const goal = plan.goal ||
      (plan.target ? { x: plan.target.x, y: plan.target.y } : { x: me.x, y: me.y });
    return {
      to,
      intent: plan.intent,
      decision,
      replyTo: replyTo == null ? undefined : replyTo,
      targetId: planTargetId(plan),
      itemType: plan.itemType || undefined,
      pos: { x: goal.x, y: goal.y },
      utility: Math.round(clamp(plan.utility, 0, 100)),
      eta: Math.round(distance(me, goal) / SPEED * 100) / 100
    };
  }

  function planFromMessage(message) {
    if (lastAlive && message.intent === 'DECOY_HOLD') return null;

    let target = message.targetId != null
      ? enemyById.get(message.targetId)
      : null;
    let receiver = message.targetId != null
      ? allyById.get(message.targetId)
      : null;

    if (
      (message.intent === 'PINCER_ATTACK' ||
        message.intent === 'FOCUS_FIRE') &&
      message.targetId != null &&
      !target
    ) {
      return null;
    }

    target = target || primaryTarget || nearestEnemy(me.x, me.y);
    const partner = allyById.get(message.fromId) || null;
    let goal = message.pos ? nearestFree(message.pos) : null;

    if (!goal) {
      if (message.intent === 'PINCER_ATTACK' && target) {
        goal = chooseCombatGoal(target, partner, false, false);
      } else if (target) {
        goal = chooseCombatGoal(
          target,
          partner,
          message.intent === 'SOLO_ENDGAME',
          message.intent === 'DECOY_HOLD'
        );
      } else {
        return null;
      }
    }

    return {
      intent: message.intent,
      utility: clamp(finite(message.utility, 45), 0, 100),
      target,
      receiver,
      partner,
      goal,
      itemType: message.itemType,
      cautious: message.intent === 'SOLO_ENDGAME',
      coordinated: true
    };
  }

  if (now >= radioMemory.cleanupAt) {
    for (const key of Object.keys(radioMemory.answered)) {
      if (now - radioMemory.answered[key] > 4) {
        delete radioMemory.answered[key];
      }
    }
    radioMemory.cleanupAt = now + 2;
  }

  for (
    let i = messages.length - 1, inspected = 0;
    i >= 0 && inspected < 8;
    i--, inspected++
  ) {
    const message = messages[i];
    if (
      !message ||
      message.fromId === me.id ||
      !allyById.has(message.fromId) ||
      !addressedToMe(message) ||
      (Number.isFinite(message.time) && now - message.time > 3.6)
    ) {
      continue;
    }

    if (message.decision === 'ACCEPT') {
      radioMemory.agreement = {
        intent: message.intent,
        targetId: message.targetId,
        pos: message.pos || null,
        until: now + 2.4
      };
      continue;
    }

    if (
      message.decision !== 'PROPOSE' &&
      message.decision !== 'COUNTER'
    ) {
      continue;
    }

    if (
      message.intent === 'GOING_SHIELD_PASS' ||
      (
        message.intent === 'PICKUP_PASS' &&
        message.targetId === me.id
      )
    ) {
      shieldPromise = true;
    }

    const key = String(
      message.seq != null
        ? message.seq
        : message.fromId + ':' + message.time + ':' + message.decision
    );
    if (radioMemory.answered[key] != null) continue;

    const incoming = planFromMessage(message);
    if (!incoming) continue;

    ownBest = bestPlan();
    const sameIntent =
      ownBest.intent === incoming.intent &&
      (
        !incoming.target ||
        (ownBest.target && ownBest.target.id === incoming.target.id)
      );

    if (message.decision === 'PROPOSE') {
      radioMemory.answered[key] = now;
      handledProposal = true;

      if (
        !sameIntent &&
        ownBest.utility > incoming.utility + 10
      ) {
        sendRadio(radioFromPlan(
          ownBest,
          message.fromId,
          'COUNTER',
          message.seq
        ));
      } else {
        incoming.utility = Math.max(
          incoming.utility,
          ownBest.utility - 5
        );
        consensusPlan = incoming;
        radioMemory.agreement = {
          intent: incoming.intent,
          targetId: planTargetId(incoming),
          pos: incoming.goal,
          until: now + 2.4
        };
        sendRadio(radioFromPlan(
          incoming,
          message.fromId,
          'ACCEPT',
          message.seq
        ));
      }
      break;
    }

    if (message.decision === 'COUNTER') {
      radioMemory.answered[key] = now;
      handledProposal = true;

      if (
        incoming.utility >= ownBest.utility - 5 ||
        myThreat > 72
      ) {
        incoming.utility = Math.max(
          incoming.utility,
          ownBest.utility - 3
        );
        consensusPlan = incoming;
        radioMemory.agreement = {
          intent: incoming.intent,
          targetId: planTargetId(incoming),
          pos: incoming.goal,
          until: now + 2.4
        };
        sendRadio(radioFromPlan(
          incoming,
          message.fromId,
          'ACCEPT',
          message.seq
        ));
      } else if (myThreat > 45 && !lastAlive) {
        const decoy = {
          intent: 'DECOY_HOLD',
          utility: Math.max(55, myThreat),
          target: nearestEnemy(me.x, me.y),
          goal: chooseCombatGoal(
            nearestEnemy(me.x, me.y),
            null,
            false,
            true
          )
        };
        sendRadio(radioFromPlan(
          decoy,
          message.fromId,
          'PROPOSE',
          message.seq
        ));
      }
      break;
    }
  }

  let plan = consensusPlan || bestPlan();

  if (
    !handledProposal &&
    !lastAlive &&
    plan.intent !== 'PATROL' &&
    plan.intent !== 'SOLO_ENDGAME'
  ) {
    let recipient = null;

    if (plan.intent === 'PINCER_ATTACK' && plan.partner) {
      recipient = plan.partner.id;
    } else if (
      (plan.intent === 'PICKUP_PASS' ||
        plan.intent === 'GOING_SHIELD_PASS') &&
      plan.receiver
    ) {
      recipient = plan.receiver.id;
    } else if (plan.intent === 'DECOY_HOLD') {
      recipient = 'all';
    } else if (plan.intent === 'RESCUE_ALLY') {
      const helper = allies.find(ally => !plan.ally || ally.id !== plan.ally.id);
      if (helper) recipient = helper.id;
    } else if (plan.intent === 'FOCUS_FIRE' && allies.length) {
      let nearest = null;
      let nearestDistance = Infinity;
      for (const ally of allies) {
        const d = plan.target ? distance(ally, plan.target) : distance(me, ally);
        if (d < nearestDistance) {
          nearestDistance = d;
          nearest = ally;
        }
      }
      if (nearest) recipient = nearest.id;
    }

    if (recipient != null) {
      const signature = [
        recipient,
        plan.intent,
        planTargetId(plan),
        plan.itemType || ''
      ].join('|');
      const cooldown =
        signature === radioMemory.lastProposalSignature ? 0.85 : 0.35;

      if (now - radioMemory.lastProposalAt >= cooldown) {
        sendRadio(radioFromPlan(plan, recipient, 'PROPOSE'));
        radioMemory.lastProposalAt = now;
        radioMemory.lastProposalSignature = signature;
      }
    }
  }

  if (!plan.goal && plan.target) {
    plan.goal = chooseCombatGoal(
      plan.target,
      plan.partner || null,
      lastAlive,
      plan.intent === 'DECOY_HOLD'
    );
  }
  if (!plan.goal) {
    plan.goal = nearestFree({
      x: me.x + Math.cos(finite(me.angle, 0) + PI * 0.5) * cell,
      y: me.y + Math.sin(finite(me.angle, 0) + PI * 0.5) * cell
    });
  }

  let evadeThreshold = lastAlive ? 31 : me.hasShield ? 79 : 51;
  if (shieldPromise) evadeThreshold += 10;

  if (
    !plan.sacrifice &&
    !plan.block &&
    myBulletDanger.bullet &&
    myBulletDanger.score > evadeThreshold
  ) {
    plan = Object.assign({}, plan, {
      goal: chooseEvadeGoal(myBulletDanger),
      evading: true,
      direct: true
    });
  }

  let transferTo = null;
  let useShield = false;

  if (me.powerup === 'shield') {
    let needyAlly = null;
    let needyScore = -Infinity;

    for (const ally of allies) {
      if (ally.hasShield) continue;
      const danger = allyDangers.get(ally.id);
      const score =
        Math.max(danger.score, level(ally.threatLevel) * 0.8) +
        (finite(ally.ammo, 0) <= 0 ? 8 : 0);
      if (score > needyScore) {
        needyScore = score;
        needyAlly = ally;
      }
    }

    if (
      needyAlly &&
      needyScore > 43 &&
      (me.hasShield || needyScore >= myThreat - 5)
    ) {
      transferTo = needyAlly.id;
    } else if (
      !me.hasShield &&
      (
        lastAlive ||
        myThreat > 32 ||
        (!needyAlly && enemies.length > 0)
      )
    ) {
      useShield = true;
    }
  } else if (
    weaponValue(me.powerup) > 0 &&
    !plan.sacrifice
  ) {
    let receiver = null;
    let receiverScore = -Infinity;

    for (const ally of allies) {
      if (ally.powerup) continue;
      const nearbyEnemy = nearestEnemy(ally.x, ally.y);
      const frontline = nearbyEnemy
        ? distance(ally, nearbyEnemy) < cell * 4.2
        : false;
      const betterPosition =
        level(ally.offenseScore) > level(me.offenseScore) + 6;
      const ammoSupport =
        finite(me.ammo, 0) <= 0 && finite(ally.ammo, 0) > 0;

      if ((betterPosition && frontline) || ammoSupport) {
        const score =
          level(ally.offenseScore) +
          (frontline ? 15 : 0) +
          (ammoSupport ? 20 : 0);
        if (score > receiverScore) {
          receiverScore = score;
          receiver = ally;
        }
      }
    }

    if (receiver) transferTo = receiver.id;
  }

  const rayTanks = allies.concat(enemies);

  function rayInfo(angle) {
    let segments = castRay(angle, 2);
    if (!segments.length) {
      segments = [{
        x1: me.x,
        y1: me.y,
        x2: me.x + Math.cos(angle) * 900,
        y2: me.y + Math.sin(angle) * 900,
        bounceIndex: 0
      }];
    }

    let best = null;

    for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex++) {
      const segment = segments[segmentIndex];
      const sx = finite(segment.x1, me.x);
      const sy = finite(segment.y1, me.y);
      const ex = finite(segment.x2, sx);
      const ey = finite(segment.y2, sy);
      const dx = ex - sx;
      const dy = ey - sy;
      const length = Math.hypot(dx, dy);
      if (length < 0.001) continue;
      const ux = dx / length;
      const uy = dy / length;

      for (let pass = 0; pass < 2; pass++) {
        const count = pass === 0 ? rayTanks.length : 1;

        for (let i = 0; i < count; i++) {
          const tank = pass === 0 ? rayTanks[i] : me;
          const along = (tank.x - sx) * ux + (tank.y - sy) * uy;
          if (along < 0 || along > length) continue;

          const isSelf = tank === me;
          if (isSelf && segmentIndex === 0 && along < R * 1.8) continue;

          const closestX = sx + ux * along;
          const closestY = sy + uy * along;
          const miss = distXY(tank.x, tank.y, closestX, closestY);
          const radius = R + BR + (isSelf ? 3 : 8);
          if (miss > radius) continue;

          if (!best || along < best.localDistance) {
            best = {
              kind: isSelf
                ? 'self'
                : allyById.has(tank.id) ? 'ally' : 'enemy',
              tank,
              localDistance: along,
              x: closestX,
              y: closestY,
              segmentIndex
            };
          }
        }
      }

      // A raycast segment ends at a wall. No tank beyond that wall can be
      // hit before a hit already found on this segment.
      if (best && best.segmentIndex === segmentIndex) return best;
    }

    return best;
  }

  function shotOK(angle, sacrifice, fullCheck) {
    const hit = rayInfo(angle);
    if (!hit || hit.kind !== 'enemy') return null;

    if (fullCheck) {
      let spread = 0;
      if (me.powerup === 'shotgun') spread = 0.09;
      else if (me.powerup === 'gatling') spread = 0.035;

      if (spread) {
        for (const offset of [-spread, spread]) {
          const sideHit = rayInfo(angle + offset);
          if (
            sideHit &&
            (sideHit.kind === 'ally' || sideHit.kind === 'self')
          ) {
            return null;
          }
        }
      }

      if (me.powerup === 'frag' || me.powerup === 'missile') {
        const blast = me.powerup === 'frag'
          ? Math.max(100, R * 4.5)
          : Math.max(65, R * 3);

        for (const ally of allies) {
          if (distXY(ally.x, ally.y, hit.x, hit.y) < blast) return null;
        }

        const selfInBlast = distXY(me.x, me.y, hit.x, hit.y) < blast;
        if (selfInBlast && (!sacrifice || lastAlive)) return null;

        if (selfInBlast && sacrifice) {
          let tradeCount = 0;
          for (const enemy of enemies) {
            if (distXY(enemy.x, enemy.y, hit.x, hit.y) < blast) tradeCount++;
          }
          if (tradeCount < 2 && weaponValue(hit.tank.powerup) < 88) {
            return null;
          }
        }
      }
    }

    return { angle, hit };
  }

  function firingSolution(target, sacrifice) {
    if (
      !target ||
      transferTo != null ||
      finite(me.ammo, 0) <= 0 ||
      finite(me.cooldown, 0) > 0
    ) {
      return null;
    }

    const d = distance(me, target);
    const leadTime = clamp(d / BULLET_SPEED, 0, 0.8);
    const predicted = {
      x: target.x + finite(target.vx, 0) * leadTime * 0.85,
      y: target.y + finite(target.vy, 0) * leadTime * 0.85
    };
    const directAngle = Math.atan2(predicted.y - me.y, predicted.x - me.x);

    let solution = shotOK(directAngle, sacrifice, true);
    if (solution) return solution;

    solution = shotOK(finite(me.angle, 0), sacrifice, true);
    if (solution) return solution;

    if (
      memory.shotCache &&
      memory.shotCache.targetId === target.id &&
      now - memory.shotCache.time < 0.2 &&
      Number.isFinite(memory.shotCache.angle)
    ) {
      solution = shotOK(memory.shotCache.angle, sacrifice, false);
      if (solution) return solution;
    }

    if (now - finite(memory.scanAt, -100) < 0.16 || d > 820) {
      return null;
    }
    memory.scanAt = now;

    let best = null;
    let bestScore = -Infinity;
    const samples = 12;

    for (let i = 0; i < samples; i++) {
      const angle = i * TAU / samples;
      const candidate = shotOK(angle, sacrifice, false);
      if (!candidate) continue;

      let score = candidate.hit.tank.id === target.id ? 20 : 7;
      score -= candidate.hit.localDistance / 900;
      if (!candidate.hit.tank.hasShield) score += 3;

      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }

    memory.shotCache = best
      ? { targetId: target.id, angle: best.angle, time: now }
      : { targetId: target.id, angle: null, time: now };

    return best;
  }

  let fire = false;

  if (finite(me.powerupCharges, 0) !== 0 || me.powerup === 'frag') {
    let bestFrag = null;
    let bestFragCount = 0;

    for (const bullet of bullets) {
      if (
        bullet.ownerId !== me.id ||
        bullet.type !== 'frag' ||
        finite(bullet.age, 0) < 0.28
      ) {
        continue;
      }

      const blast = Math.max(100, R * 4.5);
      let enemyCount = 0;
      let friendlyCount = 0;

      for (const enemy of enemies) {
        if (distance(bullet, enemy) < blast) enemyCount++;
      }
      for (const ally of allies) {
        if (distance(bullet, ally) < blast) friendlyCount++;
      }

      if (
        enemyCount > 0 &&
        friendlyCount === 0 &&
        enemyCount >= bestFragCount
      ) {
        const selfRisk = distance(bullet, me) < blast;
        const valuableSacrifice =
          plan.sacrifice &&
          !lastAlive &&
          (
            enemyCount >= 2 ||
            enemies.some(enemy =>
              distance(bullet, enemy) < blast &&
              weaponValue(enemy.powerup) >= 88
            )
          );

        if (!selfRisk || valuableSacrifice) {
          bestFrag = bullet;
          bestFragCount = enemyCount;
        }
      }
    }

    if (bestFrag) fire = true;
  }

  let solution = null;
  if (!fire) {
    solution = firingSolution(
      plan.target || primaryTarget,
      !!plan.sacrifice
    );
  }

  function triggerStuck() {
    nav.reverseUntil = now + 0.34;
    nav.escapeSide = -(nav.escapeSide || 1);
    nav.path = null;
    nav.pathAt = -100;
    nav.spinAmount = 0;
  }

  if (now - nav.checkAt >= 0.6) {
    const moved = distXY(me.x, me.y, nav.checkX, nav.checkY);
    if (moved < 14 && now > 0.8) triggerStuck();
    nav.checkAt = now;
    nav.checkX = me.x;
    nav.checkY = me.y;
  }

  const currentAngle = finite(me.angle, 0);
  nav.spinAmount += Math.abs(normalizeAngle(currentAngle - nav.previousAngle));
  nav.previousAngle = currentAngle;

  if (now - nav.spinAt >= 0.9) {
    const moved = distXY(me.x, me.y, nav.spinX, nav.spinY);
    if (nav.spinAmount > 4.8 && moved < 14) triggerStuck();
    nav.spinAt = now;
    nav.spinX = me.x;
    nav.spinY = me.y;
    nav.spinAmount = 0;
  }

  function navigationWaypoint(goal) {
    const goalChanged =
      !nav.pathGoal ||
      distance(nav.pathGoal, goal) > Math.max(24, cell * 0.28);

    if (
      goalChanged ||
      !nav.path ||
      now - nav.pathAt > 0.28
    ) {
      nav.path = findPath(goal);
      nav.pathAt = now;
      nav.pathGoal = { x: goal.x, y: goal.y };
      nav.pathIndex = 0;
    }

    const path = nav.path;
    if (path && path.length) {
      while (
        nav.pathIndex < path.length - 1 &&
        distance(me, path[nav.pathIndex]) < Math.max(20, R * 1.45)
      ) {
        nav.pathIndex++;
      }
      return path[Math.min(nav.pathIndex, path.length - 1)];
    }

    return goal;
  }

  let goal = nearestFree(plan.goal);
  let waypoint;

  if (
    plan.direct &&
    distance(me, goal) < cell * 1.4 &&
    hasLOS(me.x, me.y, goal.x, goal.y)
  ) {
    waypoint = goal;
  } else {
    waypoint = navigationWaypoint(goal);
  }

  let desiredAngle = Math.atan2(
    waypoint.y - me.y,
    waypoint.x - me.x
  );
  let aiming = false;

  if (solution && !plan.evading && !plan.block) {
    desiredAngle = solution.angle;
    aiming = true;
  }

  const reversing = now < nav.reverseUntil;
  if (reversing) {
    const escapeAngle = currentAngle + nav.escapeSide * PI * 0.5;
    let escapeGoal = clampPoint({
      x: me.x + Math.cos(escapeAngle) * cell * 0.7,
      y: me.y + Math.sin(escapeAngle) * cell * 0.7
    });

    if (!pointFree(escapeGoal, R * 0.75)) {
      const alternate = escapeAngle + PI;
      escapeGoal = clampPoint({
        x: me.x + Math.cos(alternate) * cell * 0.7,
        y: me.y + Math.sin(alternate) * cell * 0.7
      });
    }

    desiredAngle = Math.atan2(
      escapeGoal.y - me.y,
      escapeGoal.x - me.x
    ) + PI;
    aiming = false;
  }

  const difference = normalizeAngle(desiredAngle - currentAngle);
  const absoluteDifference = Math.abs(difference);
  let turn = clamp(difference * 3.1, -1, 1);
  let move;

  if (reversing) {
    move = -1;
  } else if (aiming) {
    move = absoluteDifference < 0.25 ? 0.38 : 0.55;
    if (
      plan.target &&
      !plan.sacrifice &&
      distance(me, plan.target) < R * 3.2
    ) {
      move = -0.45;
    }
  } else if (absoluteDifference > 2.45) {
    move = -0.9;
  } else if (absoluteDifference > 1.4) {
    move = 0.5;
  } else {
    move = 1;
  }

  if (plan.sacrifice && !reversing) {
    move = absoluteDifference > 2.35 ? -1 : 1;
  }
  if (plan.evading && !reversing) {
    move = absoluteDifference > 2.35 ? -1 : 1;
  }
  if (move === 0) move = 0.35;

  if (
    !fire &&
    solution &&
    !reversing &&
    Math.abs(normalizeAngle(solution.angle - currentAngle)) < 0.06
  ) {
    const actualShot = shotOK(currentAngle, !!plan.sacrifice, true);
    if (actualShot && actualShot.hit.kind === 'enemy') fire = true;
  }

  memory.targetId = plan.target
    ? plan.target.id
    : primaryTarget ? primaryTarget.id : null;
  memory.lastMove = move;

  return {
    move: clamp(move, -1, 1),
    turn: clamp(turn, -1, 1),
    fire: !!fire,
    transferTo,
    useShield,
    radio: radioOut.length === 0
      ? null
      : radioOut.length === 1 ? radioOut[0] : radioOut
  };
}
