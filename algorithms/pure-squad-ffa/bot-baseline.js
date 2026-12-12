// 均衡全能型 AI (Balanced)
// 策略参数: 激进度=0.85, 躲弹敏感度=145, 弹墙狙击=true, 道具偏好=1.35
function decide(state) {
  const { me, enemies, bullets, powerups, helpers, memory, time } = state;
  const PI = Math.PI;

  function normAngle(a) {
    while (a > PI) a -= PI * 2;
    while (a < -PI) a += PI * 2;
    return a;
  }

  function distToSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq > 0 ? ((px - x1) * dx + (py - y1) * dy) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  // 检查当前朝向开火是否会近距离反弹误伤自己
  function isShotSafe(angle) {
    const segs = helpers.raycast(me.x, me.y, angle, 2, 340);
    if (!segs.length) return false;
    const firstLen = Math.hypot(segs[0].x2 - segs[0].x1, segs[0].y2 - segs[0].y1);
    if (firstLen < 24) return false; // 贴墙禁止射击
    for (let i = 1; i < segs.length; i++) {
      if (distToSeg(me.x, me.y, segs[i].x1, segs[i].y1, segs[i].x2, segs[i].y2) < 22) {
        return false; // 反弹路径穿过自己
      }
    }
    return true;
  }

  // 检测某条射线是否能命中任意敌人
  function rayHitsEnemy(angle, maxBounces, maxDist) {
    const segs = helpers.raycast(me.x, me.y, angle, maxBounces, maxDist);
    for (let s = 0; s < segs.length; s++) {
      const seg = segs[s];
      // 检查反弹段是否误伤自己
      if (s > 0 && distToSeg(me.x, me.y, seg.x1, seg.y1, seg.x2, seg.y2) < 20) {
        return null;
      }
      for (let e = 0; e < enemies.length; e++) {
        const en = enemies[e];
        if (distToSeg(en.x, en.y, seg.x1, seg.y1, seg.x2, seg.y2) < 16) {
          return { enemy: en, bounces: s };
        }
      }
    }
    return null;
  }

  // 1. 躲避威胁子弹（最高优先级）
  let dangerX = 0, dangerY = 0, maxThreat = 0;
  for (let i = 0; i < bullets.length; i++) {
    const b = bullets[i];
    if (b.ownerId === me.id && b.age < 0.18 && b.bounces === 0) continue;
    const rx = me.x - b.x;
    const ry = me.y - b.y;
    const dist = Math.hypot(rx, ry);
    if (dist > 145) continue;

    const spd = Math.hypot(b.vx, b.vy) || 1;
    const tClosest = Math.max(0, Math.min(0.65, (rx * b.vx + ry * b.vy) / (spd * spd)));
    const cx = b.x + b.vx * tClosest;
    const cy = b.y + b.vy * tClosest;
    const missDist = Math.hypot(me.x - cx, me.y - cy);

    if (missDist < 34) {
      // 垂直于子弹速度方向闪避
      const perp1x = -b.vy / spd, perp1y = b.vx / spd;
      const side = (me.x - cx) * perp1x + (me.y - cy) * perp1y >= 0 ? 1 : -1;
      const weight = (1 - missDist / 34) * (1.2 - tClosest);
      dangerX += perp1x * side * weight;
      dangerY += perp1y * side * weight;
      if (weight > maxThreat) maxThreat = weight;
    }
  }

  let move = 0, turn = 0, fire = false;

  // 2. 开火判定：直瞄 / 弹墙折射瞄准
  const canFire = me.cooldown <= 0 && (me.ammo > 0 || me.powerup);
  if (canFire && enemies.length > 0) {
    if (me.powerup === 'missile') {
      // 追踪导弹无需直瞄，前方有空间即可发射
      const segs = helpers.raycast(me.x, me.y, me.angle, 0, 60);
      if (segs.length && Math.hypot(segs[0].x2 - segs[0].x1, segs[0].y2 - segs[0].y1) > 36) {
        fire = true;
      }
    } else {
      const maxB = me.powerup === 'laser' ? 3 : 2;
      const maxD = me.powerup === 'laser' ? 760 : 520;
      const hit = rayHitsEnemy(me.angle, maxB, maxD);
      if (hit && isShotSafe(me.angle)) {
        fire = true;
      }
    }
  }

  // 如果存在高危来袭子弹，优先闪避！
  if (maxThreat > 0.22 && (dangerX !== 0 || dangerY !== 0)) {
    const evadeAngle = Math.atan2(dangerY, dangerX);
    const diffF = normAngle(evadeAngle - me.angle);
    const diffB = normAngle(evadeAngle + PI - me.angle);
    if (Math.abs(diffF) <= Math.abs(diffB)) {
      turn = Math.max(-1, Math.min(1, diffF * 3.8));
      move = Math.abs(diffF) < 1.1 ? 1 : 0.3;
    } else {
      turn = Math.max(-1, Math.min(1, diffB * 3.8));
      move = Math.abs(diffB) < 1.1 ? -1 : -0.3;
    }
    return { move, turn, fire };
  }

  // 3. 卡墙检测与脱困机制
  if (!memory.lastPos) {
    memory.lastPos = { x: me.x, y: me.y, t: time };
    memory.unstuckUntil = 0;
  }
  if (time - memory.lastPos.t > 0.75) {
    const moved = Math.hypot(me.x - memory.lastPos.x, me.y - memory.lastPos.y);
    if (moved < 10 && enemies.length > 0) {
      memory.unstuckUntil = time + 0.45;
      memory.unstuckTurn = Math.random() < 0.5 ? 1 : -1;
    }
    memory.lastPos = { x: me.x, y: me.y, t: time };
  }
  if (time < memory.unstuckUntil) {
    return { move: -0.85, turn: memory.unstuckTurn || 1, fire };
  }

  // 4. 寻找最佳瞄准角（直瞄或弹墙折射角）
  let bestEnemy = null;
  let bestEnemyDist = Infinity;
  for (const en of enemies) {
    const d = Math.hypot(en.x - me.x, en.y - me.y);
    if (d < bestEnemyDist) {
      bestEnemyDist = d;
      bestEnemy = en;
    }
  }

  if (!bestEnemy) {
    return { move: 0, turn: 0.4, fire: false };
  }

  // 如果敌人就在视线内且距离适中，优先精确瞄准射击
  const hasLOS = helpers.hasLineOfSight(me.x, me.y, bestEnemy.x, bestEnemy.y);
  if (hasLOS && bestEnemyDist < 360) {
    // 提前量预判
    const leadT = Math.min(0.45, bestEnemyDist / 260);
    const aimX = bestEnemy.x + bestEnemy.vx * leadT;
    const aimY = bestEnemy.y + bestEnemy.vy * leadT;
    const aimAngle = Math.atan2(aimY - me.y, aimX - me.x);
    const diff = normAngle(aimAngle - me.angle);

    turn = Math.max(-1, Math.min(1, diff * 4.5));
    if (bestEnemyDist > 200) move = 0.85;
    else if (bestEnemyDist < 130) move = -0.65;
    else move = 0.2;

    if (Math.abs(diff) < 0.11 && canFire && isShotSafe(me.angle)) {
      fire = true;
    }
    return { move, turn, fire };
  }

  // 弹墙狙击搜索（当不在直线视野内但敌人距离不远）
  if (true && bestEnemyDist < 360 && canFire) {
    if (!memory.bankScanT || time - memory.bankScanT > 0.16) {
      memory.bankScanT = time;
      memory.bankAngle = null;
      const samples = 24;
      for (let k = 0; k < samples; k++) {
        const testA = (k / samples) * PI * 2 - PI;
        const hit = rayHitsEnemy(testA, 2, 460);
        if (hit && isShotSafe(testA)) {
          memory.bankAngle = testA;
          break;
        }
      }
    }
    if (memory.bankAngle !== null && memory.bankAngle !== undefined) {
      const diff = normAngle(memory.bankAngle - me.angle);
      turn = Math.max(-1, Math.min(1, diff * 4.2));
      move = 0.25;
      if (Math.abs(diff) < 0.08) fire = true;
      return { move, turn, fire };
    }
  }

  // 5. 选择导航目标：抢附近道具 vs 迷宫追击敌人
  let targetPt = { x: bestEnemy.x, y: bestEnemy.y };
  if (powerups.length > 0 && (!me.powerup || !me.hasShield)) {
    let bestPu = null;
    let bestPuScore = Infinity;
    for (const pu of powerups) {
      const d = Math.hypot(pu.x - me.x, pu.y - me.y);
      const score = d / 1.35;
      if (score < bestPuScore) {
        bestPuScore = score;
        bestPu = pu;
      }
    }
    if (bestPu && bestPuScore < bestEnemyDist * 0.95) {
      targetPt = { x: bestPu.x, y: bestPu.y };
    }
  }

  const path = helpers.findPath(me.x, me.y, targetPt.x, targetPt.y);
  const wp = path[0] || targetPt;
  const navAngle = Math.atan2(wp.y - me.y, wp.x - me.x);
  const navDiff = normAngle(navAngle - me.angle);

  turn = Math.max(-1, Math.min(1, navDiff * 3.6));
  move = Math.abs(navDiff) < 0.85 ? 1.0 : Math.abs(navDiff) < 1.5 ? 0.35 : -0.25;

  return { move, turn, fire };
}
