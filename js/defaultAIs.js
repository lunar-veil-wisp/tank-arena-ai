(function (global) {
  'use strict';

  const TA = (global.TankArena = global.TankArena || {});

  // Builds readable, self-contained Tank Trouble AI code parameterized by tactical style
  function buildStrategyCode(title, cfg) {
    return `// ${title}
// 策略参数: 激进度=${cfg.aggression}, 躲弹敏感度=${cfg.dodgeRadius}, 弹墙狙击=${cfg.bankShot}, 道具偏好=${cfg.powerupWeight}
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
    if (dist > ${cfg.dodgeRadius}) continue;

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
      const maxB = me.powerup === 'laser' ? 3 : ${cfg.bankShot ? 2 : 1};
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
  if (hasLOS && bestEnemyDist < ${cfg.engageDist}) {
    // 提前量预判
    const leadT = Math.min(0.45, bestEnemyDist / 260);
    const aimX = bestEnemy.x + bestEnemy.vx * leadT;
    const aimY = bestEnemy.y + bestEnemy.vy * leadT;
    const aimAngle = Math.atan2(aimY - me.y, aimX - me.x);
    const diff = normAngle(aimAngle - me.angle);

    turn = Math.max(-1, Math.min(1, diff * 4.5));
    if (bestEnemyDist > ${cfg.idealDist + 35}) move = ${cfg.aggression};
    else if (bestEnemyDist < ${cfg.idealDist - 35}) move = -0.65;
    else move = 0.2;

    if (Math.abs(diff) < 0.11 && canFire && isShotSafe(me.angle)) {
      fire = true;
    }
    return { move, turn, fire };
  }

  // 弹墙狙击搜索（当不在直线视野内但敌人距离不远）
  if (${cfg.bankShot} && bestEnemyDist < 360 && canFire) {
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

  // 5. 选择导航目标：联盟协同博弈 + 抢附近道具 vs 迷宫追击敌人
  let targetPt = { x: bestEnemy.x, y: bestEnemy.y };
  let radioOut = null;
  if (state.mode === 'alliance' && state.allies && state.allies.length > 0 && state.teamRadio) {
    // 评估当前我方与敌方处境，参与队内战术协商
    let endangeredAlly = null;
    for (const al of state.allies) {
      if (!al.hasShield && (al.threatLevel > 24 || Math.hypot(al.x - bestEnemy.x, al.y - bestEnemy.y) < 170)) {
        if (!endangeredAlly || al.threatLevel > endangeredAlly.threatLevel) endangeredAlly = al;
      }
    }
    const shieldPu = powerups.find((p) => p.type === 'shield');
    let myPlan = { to: 'all', intent: 'PINCER_ATTACK', decision: 'PROPOSE', targetId: bestEnemy.id, pos: { x: bestEnemy.x, y: bestEnemy.y }, utility: Math.round(62 + ${cfg.aggression} * 18) };
    if (me.hasShield && shieldPu && state.allies.some((a) => !a.hasShield) && Math.hypot(shieldPu.x - me.x, shieldPu.y - me.y) < 260) {
      const needAlly = endangeredAlly || state.allies.find((a) => !a.hasShield);
      targetPt = { x: shieldPu.x, y: shieldPu.y };
      myPlan = { to: needAlly.id, intent: 'GOING_SHIELD_PASS', decision: 'PROPOSE', targetId: needAlly.id, pos: targetPt, utility: 88 };
    } else if (endangeredAlly) {
      targetPt = { x: endangeredAlly.x, y: endangeredAlly.y };
      myPlan = { to: endangeredAlly.id, intent: 'RESCUE_ALLY', decision: 'PROPOSE', targetId: endangeredAlly.id, pos: targetPt, utility: 85 };
    } else if (1 + state.allies.length < enemies.length) {
      myPlan = { to: 'all', intent: 'DECOY_HOLD', decision: 'PROPOSE', targetId: bestEnemy.id, pos: { x: me.x, y: me.y }, utility: 76 };
    }

    // 读取队友最新提议：同意配合 或 提出更高收益反建议！
    const msgs = state.teamRadio.messages || [];
    const latestProposal = msgs.length > 0 ? msgs[msgs.length - 1] : null;
    if (latestProposal && latestProposal.decision === 'PROPOSE' && time - latestProposal.time < 1.8) {
      if (myPlan.utility > (latestProposal.utility || 60) + 12) {
        radioOut = Object.assign({}, myPlan, { to: latestProposal.fromId, replyTo: latestProposal.fromId, decision: 'COUNTER' });
      } else {
        if (latestProposal.pos) targetPt = latestProposal.pos;
        radioOut = { to: latestProposal.fromId, replyTo: latestProposal.fromId, intent: latestProposal.intent, decision: 'ACCEPT', targetId: latestProposal.targetId, utility: latestProposal.utility };
      }
    } else {
      radioOut = myPlan;
    }
  } else if (state.mode === 'alliance' && (!state.allies || state.allies.length === 0)) {
    // 独苗残局模式：保持距离拉扯，绝不盲目贴脸同归于尽
    if (bestEnemyDist < 150) {
      targetPt = { x: me.x - (bestEnemy.x - me.x), y: me.y - (bestEnemy.y - me.y) };
    }
  }

  if (powerups.length > 0 && (!me.powerup || !me.hasShield) && (!radioOut || radioOut.intent !== 'RESCUE_ALLY')) {
    let bestPu = null;
    let bestPuScore = Infinity;
    for (const pu of powerups) {
      const d = Math.hypot(pu.x - me.x, pu.y - me.y);
      const score = d / ${cfg.powerupWeight};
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

  return { move, turn, fire, radio: radioOut };
}`;
  }

  // Championship-grade Tank Arena AI for Gemini:
  // Features: multi-bounce bullet trajectory prediction, 9-action rollout dodging,
  // zero-suicide bounce safety verification, analytical mirror-reflection bank shots,
  // remote frag detonation, laser 3-bounce sniping, dead-end avoidance & smooth corner-cutting.
  const GEMINI_APEX_CODE = `// Gemini Apex v2 — 极速预测闪避 + 解析镜像弹墙狙击 + 零自杀防线
function decide(state) {
  const { me, allies, enemies, bullets, powerups, maze, helpers, memory, time, constants } = state;
  const PI = Math.PI;
  const TWO_PI = PI * 2;
  const PAD = maze.pad;
  const CS = maze.cellSize;
  const COLS = maze.cols;
  const ROWS = maze.rows;
  const HW = maze.hWalls;
  const VW = maze.vWalls;
  const TR = (constants && constants.tankRadius) || 13;
  const TSPD = (constants && constants.tankSpeed) || 118;
  const RSPD = (constants && constants.reverseSpeed) || 78;
  const BSPD = (constants && constants.bulletSpeed) || 245;

  function normAngle(a) {
    while (a > PI) a -= TWO_PI;
    while (a < -PI) a += TWO_PI;
    return a;
  }

  function distToSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq > 0 ? ((px - x1) * dx + (py - y1) * dy) / lenSq : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function getCell(x, y) {
    const c = Math.max(0, Math.min(COLS - 1, Math.floor((x - PAD) / CS)));
    const r = Math.max(0, Math.min(ROWS - 1, Math.floor((y - PAD) / CS)));
    return { r, c };
  }

  function cellWallCount(r, c) {
    let n = 0;
    if (HW[r][c]) n++;
    if (HW[r + 1][c]) n++;
    if (VW[r][c]) n++;
    if (VW[r][c + 1]) n++;
    return n;
  }

  // Clamp a simulated tank position against its local cell walls (ultra-fast O(1))
  function clampTankPos(x, y) {
    const margin = TR + 3.5;
    const cell = getCell(x, y);
    const minX = PAD + cell.c * CS;
    const maxX = minX + CS;
    const minY = PAD + cell.r * CS;
    const maxY = minY + CS;
    let nx = x, ny = y;
    if (VW[cell.r][cell.c] && nx < minX + margin) nx = minX + margin;
    if (VW[cell.r][cell.c + 1] && nx > maxX - margin) nx = maxX - margin;
    if (HW[cell.r][cell.c] && ny < minY + margin) ny = minY + margin;
    if (HW[cell.r + 1][cell.c] && ny > maxY - margin) ny = maxY - margin;
    return { x: nx, y: ny };
  }

  // Predict bullet path with up to 2 exact grid-wall bounces over horizonT seconds
  function predictBullet(b, horizonT) {
    const pts = [];
    let x = b.x, y = b.y, vx = b.vx, vy = b.vy;
    let t = 0;
    const stepDt = 0.06;
    const rPad = (b.radius || 3.5) + 3.0;
    while (t < horizonT) {
      const dt = Math.min(stepDt, horizonT - t);
      const nx = x + vx * dt;
      const ny = y + vy * dt;
      const cell = getCell(x, y);
      const minX = PAD + cell.c * CS;
      const maxX = minX + CS;
      const minY = PAD + cell.r * CS;
      const maxY = minY + CS;

      if (vx < 0 && VW[cell.r][cell.c] && nx < minX + rPad) {
        x = minX + rPad;
        vx = -vx;
      } else if (vx > 0 && VW[cell.r][cell.c + 1] && nx > maxX - rPad) {
        x = maxX - rPad;
        vx = -vx;
      } else {
        x = nx;
      }

      if (vy < 0 && HW[cell.r][cell.c] && ny < minY + rPad) {
        y = minY + rPad;
        vy = -vy;
      } else if (vy > 0 && HW[cell.r + 1][cell.c] && ny > maxY - rPad) {
        y = maxY - rPad;
        vy = -vy;
      } else {
        y = ny;
      }

      t += dt;
      pts.push({ t, x, y, r: b.radius || 3.5, isFrag: b.type === 'frag', lifeLeft: b.lifeLeft - t });
    }
    return pts;
  }

  // 1. Remote-detonate our own active frag bomb when near enemy & safe from us!
  let remoteDetonate = false;
  for (let i = 0; i < bullets.length; i++) {
    const b = bullets[i];
    if (b.ownerId === me.id && b.type === 'frag' && b.age > 0.28) {
      const myD = Math.hypot(b.x - me.x, b.y - me.y);
      if (myD > 74 || me.hasShield) {
        for (let e = 0; e < enemies.length; e++) {
          const en = enemies[e];
          if (Math.hypot(b.x - en.x, b.y - en.y) < 96) {
            remoteDetonate = true;
            break;
          }
        }
      }
    }
  }

  // 2. Build threat bullet trajectories (extended 0.90s multi-bounce prediction)
  const threatTrajs = [];
  let immediateThreat = false;
  for (let i = 0; i < bullets.length; i++) {
    const b = bullets[i];
    if (b.ownerId === me.id && b.age < 0.14 && b.bounces === 0) continue;
    const dist = Math.hypot(b.x - me.x, b.y - me.y);
    const maxCheck = b.type === 'missile' ? 350 : b.type === 'gatling' ? 310 : 300;
    if (dist > maxCheck) continue;
    const horizon = Math.min(0.90, b.lifeLeft + 0.05);
    const traj = predictBullet(b, horizon);
    threatTrajs.push({ b, traj });
    if (dist < 210) {
      for (let k = 0; k < traj.length; k++) {
        if (Math.hypot(traj[k].x - me.x, traj[k].y - me.y) < 46) {
          immediateThreat = true;
          break;
        }
      }
    }
  }

  // Also detect enemies aiming directly at us in LOS (pre-dodge incoming shots!)
  const aimingEnemies = [];
  for (let i = 0; i < enemies.length; i++) {
    const en = enemies[i];
    const d = Math.hypot(en.x - me.x, en.y - me.y);
    if (d < 290 && helpers.hasLineOfSight(en.x, en.y, me.x, me.y)) {
      const toMe = Math.atan2(me.y - en.y, me.x - en.x);
      if (Math.abs(normAngle(en.angle - toMe)) < 0.28) {
        aimingEnemies.push(en);
        if (d < 190) immediateThreat = true;
      }
    }
  }

  // 3. Zero-suicide shot safety check (3-bounce deep check!)
  function isShotSafe(angle, isLaser, isFrag) {
    const segs = helpers.raycast(me.x, me.y, angle, 3, isLaser ? 920 : 580);
    if (!segs.length) return false;
    const firstLen = Math.hypot(segs[0].x2 - segs[0].x1, segs[0].y2 - segs[0].y1);
    if (firstLen < (isFrag ? 90 : 30)) return false;

    // Avoid shooting straight through an ally on the initial muzzle segment or close 1st bounce
    if (allies && allies.length > 0) {
      for (let a = 0; a < allies.length; a++) {
        const al = allies[a];
        if (distToSeg(al.x, al.y, segs[0].x1, segs[0].y1, segs[0].x2, segs[0].y2) < TR + 5) {
          return false;
        }
        if (isLaser && segs.length > 1) {
          for (let s = 1; s < segs.length; s++) {
            if (distToSeg(al.x, al.y, segs[s].x1, segs[s].y1, segs[s].x2, segs[s].y2) < TR + 3) {
              return false;
            }
          }
        }
      }
    }

    let cumDist = firstLen;
    const bSpd = isLaser ? 9999 : 245;
    for (let i = 1; i < segs.length; i++) {
      const s = segs[i];
      const segLen = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
      const midT = (cumDist + segLen * 0.5) / bSpd;
      const fx = me.x + me.vx * Math.min(0.55, midT);
      const fy = me.y + me.vy * Math.min(0.55, midT);
      const safeMargin = isLaser ? 24 : (midT < 1.5 ? 30 : 22);
      if (
        distToSeg(me.x, me.y, s.x1, s.y1, s.x2, s.y2) < safeMargin ||
        distToSeg(fx, fy, s.x1, s.y1, s.x2, s.y2) < safeMargin
      ) {
        return false;
      }
      cumDist += segLen;
    }
    return true;
  }

  // Evaluate whether a ray at 'angle' hits any enemy cleanly without self-hit
  function evalShotAngle(angle, maxBounces, maxDist, bSpeed) {
    const segs = helpers.raycast(me.x, me.y, angle, maxBounces, maxDist);
    if (!segs.length) return null;
    const firstLen = Math.hypot(segs[0].x2 - segs[0].x1, segs[0].y2 - segs[0].y1);
    if (firstLen < 27) return null;

    let cumDist = 0;
    for (let sIdx = 0; sIdx < segs.length; sIdx++) {
      const s = segs[sIdx];
      const segLen = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
      // Reject if bounced segment crosses ourselves
      if (sIdx > 0) {
        const selfD = distToSeg(me.x, me.y, s.x1, s.y1, s.x2, s.y2);
        if (selfD < 24) return null;
      }
      for (let e = 0; e < enemies.length; e++) {
        const en = enemies[e];
        const estT = Math.min(0.65, (cumDist + Math.hypot(en.x - s.x1, en.y - s.y1)) / bSpeed);
        const px = en.x + en.vx * estT * 0.72;
        const py = en.y + en.vy * estT * 0.72;
        const hitR = sIdx === 0 ? 15.5 : 14.5;
        if (
          distToSeg(px, py, s.x1, s.y1, s.x2, s.y2) < hitR ||
          distToSeg(en.x, en.y, s.x1, s.y1, s.x2, s.y2) < hitR - 1
        ) {
          return { enemy: en, bounces: sIdx, dist: cumDist + Math.hypot(en.x - s.x1, en.y - s.y1) };
        }
      }
      cumDist += segLen;
    }
    return null;
  }

  // 4. Find best target & exact shooting solution (direct lead + analytical mirror bank shot)
  const canFire = me.cooldown <= 0 && (me.ammo > 0 || !!me.powerup);
  let fire = remoteDetonate;
  let desiredAimAngle = null;
  let aimPriority = 0; // 0=none, 1=bank, 2=direct, 3=laser-kill

  let nearestEnemy = null;
  let nearestEnemyDist = Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const d = Math.hypot(enemies[i].x - me.x, enemies[i].y - me.y);
    if (d < nearestEnemyDist) {
      nearestEnemyDist = d;
      nearestEnemy = enemies[i];
    }
  }

  // Opportunistic instant trigger if current barrel is already lined up on an enemy!
  if (canFire && !fire && enemies.length > 0) {
    if (me.powerup === 'missile') {
      const segs = helpers.raycast(me.x, me.y, me.angle, 0, 58);
      if (segs.length && Math.hypot(segs[0].x2 - segs[0].x1, segs[0].y2 - segs[0].y1) > 38) {
        fire = true;
      }
    } else if (me.powerup === 'laser') {
      const hit = evalShotAngle(me.angle, 3, 920, 9999);
      if (hit && isShotSafe(me.angle, true, false)) fire = true;
    } else if (me.powerup === 'shotgun' || me.powerup === 'gatling') {
      const hit = evalShotAngle(me.angle, 1, 360, 290);
      if (
        hit &&
        isShotSafe(me.angle, false, false) &&
        isShotSafe(me.angle - 0.2, false, false) &&
        isShotSafe(me.angle + 0.2, false, false)
      ) {
        fire = true;
      }
    } else if (me.powerup === 'frag') {
      const hit = evalShotAngle(me.angle, 1, 320, 190);
      if (hit && hit.dist > 95 && isShotSafe(me.angle, false, true)) fire = true;
    } else {
      // Standard ammo management: keep 1 bullet in reserve unless high-confidence kill or close range
      const hit = evalShotAngle(me.angle, 2, 520, 245);
      if (hit && isShotSafe(me.angle, false, false)) {
        const allowAmmo = me.ammo >= 2 || hit.dist < 230 || hit.bounces === 0;
        if (allowAmmo) fire = true;
      }
    }
  }

  // Compute ideal aim angle (Direct Lead -> Analytical 1-Bounce Reflection -> Throttled 2/3-Bounce Scan)
  if (enemies.length > 0) {
    // A. Direct line of sight with 2-step iterative lead prediction
    let bestDirectScore = Infinity;
    for (let i = 0; i < enemies.length; i++) {
      const en = enemies[i];
      const d = Math.hypot(en.x - me.x, en.y - me.y);
      if (d > 480) continue;
      if (!helpers.hasLineOfSight(me.x, me.y, en.x, en.y)) continue;

      const bSpd = me.powerup === 'laser' ? 9999 : me.powerup === 'gatling' ? 305 : 245;
      let tLead = Math.min(0.55, d / bSpd);
      let tx = en.x + en.vx * tLead;
      let ty = en.y + en.vy * tLead;
      tLead = Math.min(0.55, Math.hypot(tx - me.x, ty - me.y) / bSpd);
      tx = en.x + en.vx * tLead;
      ty = en.y + en.vy * tLead;
      const clamped = clampTankPos(tx, ty);
      if (!helpers.hasLineOfSight(me.x, me.y, clamped.x, clamped.y)) {
        tx = en.x;
        ty = en.y;
      } else {
        tx = clamped.x;
        ty = clamped.y;
      }

      const ang = Math.atan2(ty - me.y, tx - me.x);
      if (d < bestDirectScore && isShotSafe(ang, me.powerup === 'laser', me.powerup === 'frag')) {
        bestDirectScore = d;
        desiredAimAngle = ang;
        aimPriority = me.powerup === 'laser' ? 3 : 2;
      }
    }

    // B. Analytical 1-Bounce Mirror Reflection Solver (exact wall reflections!)
    if (desiredAimAngle === null && canFire) {
      const myCell = getCell(me.x, me.y);
      const checked = enemies.slice().sort(
        (a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y)
      );
      const candTargets = checked.slice(0, 2);

      for (let tIdx = 0; tIdx < candTargets.length && desiredAimAngle === null; tIdx++) {
        const en = candTargets[tIdx];
        const d = Math.hypot(en.x - me.x, en.y - me.y);
        if (d > (me.powerup === 'laser' ? 680 : 440)) continue;
        const eCell = getCell(en.x, en.y);
        const lead = Math.min(0.45, (d * 1.2) / (me.powerup === 'laser' ? 9999 : 245));
        const ex = en.x + en.vx * lead * 0.6;
        const ey = en.y + en.vy * lead * 0.6;

        // Reflect enemy across walls bordering my cell and enemy's cell
        const xWalls = [
          PAD + myCell.c * CS,
          PAD + (myCell.c + 1) * CS,
          PAD + eCell.c * CS,
          PAD + (eCell.c + 1) * CS
        ];
        const yWalls = [
          PAD + myCell.r * CS,
          PAD + (myCell.r + 1) * CS,
          PAD + eCell.r * CS,
          PAD + (eCell.r + 1) * CS
        ];

        const testAngles = [];
        for (let k = 0; k < xWalls.length; k++) {
          const rx = 2 * xWalls[k] - ex;
          testAngles.push(Math.atan2(ey - me.y, rx - me.x));
        }
        for (let k = 0; k < yWalls.length; k++) {
          const ry = 2 * yWalls[k] - ey;
          testAngles.push(Math.atan2(ry - me.y, ex - me.x));
        }

        let bestTurnCost = Infinity;
        for (let k = 0; k < testAngles.length; k++) {
          const a = testAngles[k];
          const hit = evalShotAngle(a, me.powerup === 'laser' ? 3 : 2, me.powerup === 'laser' ? 880 : 520, me.powerup === 'laser' ? 9999 : 245);
          if (hit && isShotSafe(a, me.powerup === 'laser', false)) {
            const turnCost = Math.abs(normAngle(a - me.angle));
            if (turnCost < bestTurnCost) {
              bestTurnCost = turnCost;
              desiredAimAngle = a;
              aimPriority = me.powerup === 'laser' ? 3 : 1;
            }
          }
        }
      }
    }

    // C. Throttled multi-bounce scan (especially deadly with laser or around tricky corners)
    if (desiredAimAngle === null && canFire && (me.powerup === 'laser' || nearestEnemyDist < 340)) {
      if (!memory.scanT || time - memory.scanT > 0.14) {
        memory.scanT = time;
        memory.scanAngle = null;
        const nSamples = me.powerup === 'laser' ? 36 : 20;
        const maxB = me.powerup === 'laser' ? 3 : 2;
        const maxD = me.powerup === 'laser' ? 900 : 480;
        let bestCost = Infinity;
        for (let k = 0; k < nSamples; k++) {
          const a = -PI + (k / nSamples) * TWO_PI;
          const hit = evalShotAngle(a, maxB, maxD, me.powerup === 'laser' ? 9999 : 245);
          if (hit && isShotSafe(a, me.powerup === 'laser', false)) {
            const cost = Math.abs(normAngle(a - me.angle)) + hit.bounces * 0.4;
            if (cost < bestCost) {
              bestCost = cost;
              memory.scanAngle = a;
            }
          }
        }
      }
      if (memory.scanAngle !== null && memory.scanAngle !== undefined) {
        desiredAimAngle = memory.scanAngle;
        aimPriority = me.powerup === 'laser' ? 3 : 1;
      }
    }
  }

  // 5. Anti-stuck detector
  if (!memory.stuckRef) {
    memory.stuckRef = { x: me.x, y: me.y, t: time };
    memory.unstuckUntil = 0;
  }
  if (time - memory.stuckRef.t > 0.7) {
    const moved = Math.hypot(me.x - memory.stuckRef.x, me.y - memory.stuckRef.y);
    if (moved < 9 && enemies.length > 0 && aimPriority < 2) {
      memory.unstuckUntil = time + 0.42;
      memory.unstuckTurn = Math.random() < 0.5 ? 1 : -1;
    }
    memory.stuckRef = { x: me.x, y: me.y, t: time };
  }

  // 6. Macro navigation target (Power-ups vs Combat Positioning vs Late-game push)
  let navWaypoint = null;
  let wantDistanceMode = false;

  if (enemies.length > 0) {
    // Score power-ups by value and real maze path distance
    let bestPuTarget = null;
    let bestPuScore = Infinity;
    const puValue = { shield: 2.3, laser: 2.1, missile: 1.9, shotgun: 1.55, gatling: 1.5, frag: 1.25 };
    const lateGameBoost = time > 80 ? 0.65 : 1.0; // focus more on killing enemies before 2:00 void

    for (let i = 0; i < powerups.length; i++) {
      const pu = powerups[i];
      if (pu.type === 'shield' && me.hasShield) continue;
      if (pu.type !== 'shield' && me.powerup === 'laser') continue;
      const pPath = helpers.findPath(me.x, me.y, pu.x, pu.y);
      const pathDist = pPath.length * CS;
      const val = (puValue[pu.type] || 1.2) * lateGameBoost;
      const score = pathDist / val;
      if (score < bestPuScore && pathDist < 380) {
        bestPuScore = score;
        bestPuTarget = { pu, path: pPath };
      }
    }

    const enemyPath = helpers.findPath(me.x, me.y, nearestEnemy.x, nearestEnemy.y);
    const enemyPathDist = enemyPath.length * CS;

    let activePath = enemyPath;
    if (bestPuTarget && bestPuScore < enemyPathDist * 0.92 && nearestEnemyDist > 125) {
      activePath = bestPuTarget.path;
    } else if (aimPriority >= 2 && nearestEnemyDist < 260) {
      wantDistanceMode = true;
    }

    // Smooth corner cutting: skip to waypoint[1] if clear LOS and safe clearance
    if (activePath.length >= 2 && helpers.hasLineOfSight(me.x, me.y, activePath[1].x, activePath[1].y)) {
      navWaypoint = activePath[1];
    } else {
      navWaypoint = activePath[0] || { x: nearestEnemy.x, y: nearestEnemy.y };
    }
  }

  // 7. Predictive 9-Action Rollout Evaluation (Unifies Bullet Dodging + Enemy Barrel Pre-Dodge + Dead-End Avoidance + Aiming!)
  if (immediateThreat || threatTrajs.length > 0 || aimingEnemies.length > 0) {
    const actions = [
      { m: 1, t: 0 },
      { m: 1, t: 1 },
      { m: 1, t: -1 },
      { m: -1, t: 0 },
      { m: -1, t: 1 },
      { m: -1, t: -1 },
      { m: 0, t: 1 },
      { m: 0, t: -1 },
      { m: 0, t: 0 }
    ];

    const navAngle = navWaypoint ? Math.atan2(navWaypoint.y - me.y, navWaypoint.x - me.x) : me.angle;
    let bestScore = -1e9;
    let bestAct = actions[0];

    for (let aIdx = 0; aIdx < actions.length; aIdx++) {
      const act = actions[aIdx];
      let sx = me.x, sy = me.y, sa = me.angle;
      let minClearance = 999;
      let dangerPenalty = 0;

      // Roll forward 12 steps * 0.06s = 0.72s
      for (let step = 0; step < 12; step++) {
        sa = normAngle(sa + act.t * 3.4 * 0.06);
        const spd = act.m >= 0 ? act.m * TSPD : act.m * RSPD;
        const clamped = clampTankPos(sx + Math.cos(sa) * spd * 0.06, sy + Math.sin(sa) * spd * 0.06);
        sx = clamped.x;
        sy = clamped.y;

        for (let bIdx = 0; bIdx < threatTrajs.length; bIdx++) {
          const pts = threatTrajs[bIdx].traj;
          if (step >= pts.length) continue;
          const bp = pts[step];
          const d = Math.hypot(sx - bp.x, sy - bp.y) - bp.r;
          if (d < minClearance) minClearance = d;
          if (d < TR + 4.5) {
            dangerPenalty += 5200 / (step + 1);
          } else if (d < TR + 17) {
            dangerPenalty += ((TR + 17 - d) * 52) / (step + 1);
          } else if (d < TR + 35) {
            dangerPenalty += ((TR + 35 - d) * 7) / (step + 1);
          }
          // Extra warning for expiring frag bomb
          if (bp.isFrag && bp.lifeLeft < 0.28 && d < 90) {
            dangerPenalty += 700;
          }
        }
      }

      // Pre-dodge penalty for sitting right on an aiming enemy's line of fire
      for (let eIdx = 0; eIdx < aimingEnemies.length; eIdx++) {
        const en = aimingEnemies[eIdx];
        const bx = en.x + Math.cos(en.angle) * 300;
        const by = en.y + Math.sin(en.angle) * 300;
        const lineD = distToSeg(sx, sy, en.x, en.y, bx, by);
        if (lineD < 26) {
          dangerPenalty += (26 - lineD) * 14;
        }
      }

      let score = -dangerPenalty + Math.min(minClearance, 68) * 4.8;

      // Penalize fleeing into 3-wall dead-end traps
      const endCell = getCell(sx, sy);
      if (cellWallCount(endCell.r, endCell.c) >= 3) {
        score -= 95;
      }

      // If no imminent collision, blend aiming & navigation goals smoothly!
      if (!immediateThreat && dangerPenalty < 25) {
        if (desiredAimAngle !== null) {
          const aimErr = Math.abs(normAngle(desiredAimAngle - sa));
          score -= aimErr * (aimPriority === 3 ? 65 : 42);
        }
        if (navWaypoint) {
          const oldD = Math.hypot(navWaypoint.x - me.x, navWaypoint.y - me.y);
          const newD = Math.hypot(navWaypoint.x - sx, navWaypoint.y - sy);
          score += (oldD - newD) * 0.8;
        }
      } else {
        // Under fire: still prefer turning barrel toward enemy if safety is tied
        if (desiredAimAngle !== null) {
          score -= Math.abs(normAngle(desiredAimAngle - sa)) * 8;
        }
        // Slight preference for forward speed over standing still
        if (act.m > 0) score += 6;
        const navAlign = Math.cos(normAngle(navAngle - sa));
        score += navAlign * 4;
      }

      if (score > bestScore) {
        bestScore = score;
        bestAct = act;
      }
    }

    if (immediateThreat || bestScore < 180) {
      return { move: bestAct.m, turn: bestAct.t, fire };
    }
  }

  // 8. Unstuck maneuver when not dodging
  if (time < memory.unstuckUntil) {
    return { move: -0.9, turn: memory.unstuckTurn || 1, fire };
  }

  // 9. Precision Combat Aiming (when safe from bullets)
  if (desiredAimAngle !== null && (aimPriority >= 2 || (aimPriority === 1 && canFire))) {
    const diff = normAngle(desiredAimAngle - me.angle);
    const turn = Math.max(-1, Math.min(1, diff * 5.2));
    let move = 0.25;
    if (wantDistanceMode && nearestEnemy) {
      const idealDist = me.powerup === 'shotgun' ? 115 : me.powerup === 'laser' ? 240 : 175;
      if (nearestEnemyDist > idealDist + 35) move = 0.85;
      else if (nearestEnemyDist < idealDist - 35) move = -0.75;
      else move = 0.15;
    } else if (navWaypoint) {
      const navDiff = normAngle(Math.atan2(navWaypoint.y - me.y, navWaypoint.x - me.x) - me.angle);
      move = Math.abs(navDiff) < 0.85 ? 0.75 : 0.15;
    }

    if (Math.abs(diff) < 0.085 && canFire && isShotSafe(me.angle, me.powerup === 'laser', me.powerup === 'frag')) {
      fire = true;
    }
    return { move, turn, fire };
  }

  // 10. Smooth Maze Navigation + Alliance Tactical Radio
  let apexRadio = null;
  if (state.mode === 'alliance' && allies && allies.length > 0 && state.teamRadio && nearestEnemy) {
    const hurtAlly = allies.find((a) => !a.hasShield && a.threatLevel > 20);
    const basePlan = hurtAlly
      ? { to: hurtAlly.id, intent: 'RESCUE_ALLY', decision: 'PROPOSE', targetId: hurtAlly.id, pos: { x: hurtAlly.x, y: hurtAlly.y }, utility: 90 }
      : { to: allies[0].id, intent: 'PINCER_ATTACK', decision: 'PROPOSE', targetId: nearestEnemy.id, pos: { x: nearestEnemy.x, y: nearestEnemy.y }, utility: 84 };
    const msgs = state.teamRadio.messages || [];
    const lastM = msgs.length ? msgs[msgs.length - 1] : null;
    if (lastM && lastM.decision === 'PROPOSE' && time - lastM.time < 1.6) {
      apexRadio = basePlan.utility > (lastM.utility || 70) + 8
        ? Object.assign({}, basePlan, { to: lastM.fromId, replyTo: lastM.fromId, decision: 'COUNTER' })
        : { to: lastM.fromId, replyTo: lastM.fromId, intent: lastM.intent, decision: 'ACCEPT', targetId: lastM.targetId, utility: lastM.utility };
    } else {
      apexRadio = basePlan;
    }
  }
  if (navWaypoint) {
    const navAngle = Math.atan2(navWaypoint.y - me.y, navWaypoint.x - me.x);
    const diffF = normAngle(navAngle - me.angle);
    const turn = Math.max(-1, Math.min(1, diffF * 4.0));
    const move = Math.abs(diffF) < 0.75 ? 1.0 : Math.abs(diffF) < 1.45 ? 0.35 : -0.2;
    return { move, turn, fire, radio: apexRadio };
  }

  return { move: 0.4, turn: 0.4, fire: false, radio: apexRadio };
}`;

  // Full Reference Preset implementing the complete Alliance Teamwork, Utility Scoring, Sacrifice Math & Encrypted Radio Protocol
  const ALLIANCE_COMMANDER_CODE = `// 联盟协同指挥官 — 全局期望收益评估 + 电台双向协商 + 动态牺牲/残局博弈
function decide(state) {
  const { me, allies = [], enemies = [], bullets, powerups, helpers, memory, time, constants, teamRadio } = state;
  const PI = Math.PI;
  const BSPD = (constants && constants.bulletSpeed) || 245;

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

  // 1. 弹道安全检查（防反弹自杀 + 严防误伤队友！）
  function isShotSafeForTeam(angle, maxB, maxD) {
    const segs = helpers.raycast(me.x, me.y, angle, maxB, maxD);
    if (!segs.length) return false;
    if (Math.hypot(segs[0].x2 - segs[0].x1, segs[0].y2 - segs[0].y1) < 25) return false;
    for (let i = 0; i < segs.length; i++) {
      const sg = segs[i];
      if (i > 0 && distToSeg(me.x, me.y, sg.x1, sg.y1, sg.x2, sg.y2) < 22) return false;
      for (const al of allies) {
        if (distToSeg(al.x, al.y, sg.x1, sg.y1, sg.x2, sg.y2) < 24) return false;
      }
    }
    return true;
  }

  // 2. 道具隔空秒传与自用权衡
  let transferTo = undefined;
  let useShield = false;
  if (me.powerup === 'shield') {
    const hurtAllies = allies.filter((a) => !a.hasShield).sort((a, b) => b.threatLevel - a.threatLevel);
    if (me.hasShield && hurtAllies.length > 0) {
      transferTo = hurtAllies[0].id;
    } else if (!me.hasShield) {
      if (hurtAllies[0] && hurtAllies[0].threatLevel > me.threatLevel + 18 && hurtAllies[0].threatLevel >= 22) {
        transferTo = hurtAllies[0].id;
      } else {
        useShield = true;
      }
    }
  } else if (me.powerup && allies.length > 0) {
    const frontline = allies.filter((a) => !a.powerup && a.offenseScore > me.offenseScore + 50).sort((a, b) => b.offenseScore - a.offenseScore);
    if (frontline[0]) transferTo = frontline[0].id;
  }

  // 3. 预判队友是否正去捡护盾准备传给我（决定我能否打得更激进！）
  let expectingShieldFromAlly = false;
  const shieldItems = powerups.filter((p) => p.type === 'shield');
  if (!me.hasShield && shieldItems.length > 0) {
    for (const al of allies) {
      if (!al.hasShield) continue;
      for (const sp of shieldItems) {
        const dx = sp.x - al.x, dy = sp.y - al.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 220 && dx * al.vx + dy * al.vy > 20) expectingShieldFromAlly = true;
      }
    }
  }
  if (teamRadio && teamRadio.messages) {
    for (const m of teamRadio.messages) {
      if (m.intent === 'GOING_SHIELD_PASS' && m.targetId === me.id) expectingShieldFromAlly = true;
    }
  }

  // 4. 生死大局观：独苗禁同归于尽 vs 有队友敢于 1换2 牺牲突击！
  const isLastSurvivor = allies.length === 0;
  const teamCount = 1 + allies.length;
  const enemyCount = enemies.length;
  let clusteredEnemies = 0;
  let nearestEnemy = null, nearestDist = Infinity;
  for (const en of enemies) {
    const d = Math.hypot(en.x - me.x, en.y - me.y);
    if (d < 185) clusteredEnemies++;
    if (d < nearestDist) {
      nearestDist = d;
      nearestEnemy = en;
    }
  }
  const willingToSacrifice = !isLastSurvivor && (clusteredEnemies >= 2 || (teamCount > enemyCount && nearestEnemy && nearestEnemy.powerup === 'laser'));

  // 5. 高危子弹闪避（若决定 1换2 贴脸同归于尽可降低闪避阈值强行开火）
  let evadeX = 0, evadeY = 0, maxDanger = 0;
  const dodgeR = willingToSacrifice ? 95 : 170;
  for (const b of bullets) {
    if (b.ownerId === me.id && b.age < 0.18 && b.bounces === 0) continue;
    const rx = me.x - b.x, ry = me.y - b.y;
    const dist = Math.hypot(rx, ry);
    if (dist > dodgeR) continue;
    const spd = Math.hypot(b.vx, b.vy) || 1;
    const tc = Math.max(0, Math.min(0.65, (rx * b.vx + ry * b.vy) / (spd * spd)));
    const cx = b.x + b.vx * tc, cy = b.y + b.vy * tc;
    const miss = Math.hypot(me.x - cx, me.y - cy);
    if (miss < 34) {
      const px = -b.vy / spd, py = b.vx / spd;
      const side = (me.x - cx) * px + (me.y - cy) * py >= 0 ? 1 : -1;
      const w = (1 - miss / 34) * (1.25 - tc);
      evadeX += px * side * w;
      evadeY += py * side * w;
      if (w > maxDanger) maxDanger = w;
    }
  }

  // 6. 开火判定（直瞄提前量 + 弹墙折射）
  let fire = false;
  const canFire = me.cooldown <= 0 && (me.ammo > 0 || (me.powerup && me.powerup !== 'shield'));
  if (canFire && enemies.length > 0) {
    const maxB = me.powerup === 'laser' ? 3 : 2;
    const maxD = me.powerup === 'laser' ? 780 : 520;
    const segs = helpers.raycast(me.x, me.y, me.angle, maxB, maxD);
    let hitsEnemy = false;
    for (const sg of segs) {
      for (const en of enemies) {
        if (distToSeg(en.x, en.y, sg.x1, sg.y1, sg.x2, sg.y2) < 16) hitsEnemy = true;
      }
    }
    if (hitsEnemy && isShotSafeForTeam(me.angle, maxB, maxD)) fire = true;
  }

  if (maxDanger > (willingToSacrifice ? 0.45 : 0.22)) {
    const ea = Math.atan2(evadeY, evadeX);
    const df = normAngle(ea - me.angle);
    const db = normAngle(ea + PI - me.angle);
    const useFwd = Math.abs(df) <= Math.abs(db);
    const d = useFwd ? df : db;
    return {
      move: useFwd ? (Math.abs(d) < 1.1 ? 1 : 0.35) : (Math.abs(d) < 1.1 ? -1 : -0.35),
      turn: Math.max(-1, Math.min(1, d * 4.2)),
      fire,
      transferTo,
      useShield
    };
  }

  // 7. 防原地静止 & 防转圈脱困检测
  if (!memory.chk) memory.chk = { x: me.x, y: me.y, t: time, unstuckUntil: 0, dir: 1 };
  if (time - memory.chk.t > 0.6) {
    if (Math.hypot(me.x - memory.chk.x, me.y - memory.chk.y) < 14 && enemies.length > 0) {
      memory.chk.unstuckUntil = time + 0.42;
      memory.chk.dir = -memory.chk.dir;
    }
    memory.chk.x = me.x;
    memory.chk.y = me.y;
    memory.chk.t = time;
  }
  if (time < memory.chk.unstuckUntil) {
    return { move: -0.9, turn: memory.chk.dir, fire, transferTo, useShield };
  }

  if (!nearestEnemy) return { move: 0.5, turn: 0.3, fire: false, transferTo, useShield };

  // 8. 全局期望收益评估 (Expected Team Utility) + 加密电台双向协商
  let bestPlan = {
    to: 'all',
    intent: isLastSurvivor ? 'SOLO_ENDGAME' : 'PINCER_ATTACK',
    decision: 'PROPOSE',
    targetId: nearestEnemy.id,
    pos: { x: nearestEnemy.x, y: nearestEnemy.y },
    utility: isLastSurvivor ? 95 : 70
  };

  // 候选 A: 紧急驰援处于下风/被围攻的队友
  for (const al of allies) {
    const enemyNearAlly = enemies.find((e) => Math.hypot(e.x - al.x, e.y - al.y) < 220);
    if ((!al.hasShield && al.threatLevel > 20) || (enemyNearAlly && (!al.hasShield || al.ammo === 0))) {
      const u = 86 + (al.hasShield ? 0 : 8);
      if (u > bestPlan.utility) {
        const goalObj = enemyNearAlly || al;
        bestPlan = { to: al.id, intent: 'RESCUE_ALLY', decision: 'PROPOSE', targetId: goalObj.id, pos: { x: goalObj.x, y: goalObj.y }, utility: u };
      }
    }
  }

  // 候选 B: 抢护盾秒传无盾队友 / 抢强力武器递给前线队友
  for (const pu of powerups) {
    const myD = Math.hypot(pu.x - me.x, pu.y - me.y);
    const enemyD = Math.min(...enemies.map((e) => Math.hypot(pu.x - e.x, pu.y - e.y)));
    if (myD < enemyD * 1.05 && myD < 280) {
      const unshieldedAlly = allies.find((a) => !a.hasShield);
      if (pu.type === 'shield' && unshieldedAlly && me.hasShield) {
        const u = 91;
        if (u > bestPlan.utility) {
          bestPlan = { to: unshieldedAlly.id, intent: 'GOING_SHIELD_PASS', decision: 'PROPOSE', targetId: unshieldedAlly.id, pos: { x: pu.x, y: pu.y }, utility: u };
        }
      } else if (!me.powerup && (pu.type === 'laser' || pu.type === 'gatling' || pu.type === 'shotgun')) {
        const u = Math.round(78 + (280 - myD) * 0.05);
        if (u > bestPlan.utility) {
          bestPlan = { to: 'all', intent: 'PICKUP_PASS', decision: 'PROPOSE', itemType: pu.type, pos: { x: pu.x, y: pu.y }, utility: u };
        }
      }
    }
  }

  // 候选 C: 人数劣势时主动牵制分压
  if (!isLastSurvivor && teamCount < enemyCount && me.hasShield && bestPlan.utility < 82) {
    bestPlan = { to: 'all', intent: 'DECOY_HOLD', decision: 'PROPOSE', targetId: nearestEnemy.id, pos: { x: nearestEnemy.x, y: nearestEnemy.y }, utility: 80 };
  }

  // 电台协商闭环：审视队友提议/反建议
  let radio = bestPlan;
  if (teamRadio && teamRadio.messages && teamRadio.messages.length > 0) {
    const incoming = teamRadio.messages[teamRadio.messages.length - 1];
    if (time - incoming.time < 1.8) {
      if (incoming.decision === 'COUNTER' && (incoming.utility || 0) >= bestPlan.utility) {
        if (incoming.pos) bestPlan.pos = incoming.pos;
        radio = { to: incoming.fromId, replyTo: incoming.fromId, intent: incoming.intent, decision: 'ACCEPT', targetId: incoming.targetId, utility: incoming.utility };
      } else if (incoming.decision === 'PROPOSE') {
        if (bestPlan.utility > (incoming.utility || 65) + 10) {
          radio = Object.assign({}, bestPlan, { to: incoming.fromId, replyTo: incoming.fromId, decision: 'COUNTER' });
        } else {
          if (incoming.pos) {
            // 双路夹击时自动偏移侧翼坐标形成交叉火力！
            const offset = incoming.intent === 'PINCER_ATTACK' ? 75 : 0;
            bestPlan.pos = { x: incoming.pos.x + offset, y: incoming.pos.y - offset };
          }
          radio = { to: incoming.fromId, replyTo: incoming.fromId, intent: incoming.intent, decision: 'ACCEPT', targetId: incoming.targetId, utility: incoming.utility };
        }
      }
    }
  }

  // 9. 视线交战控制 vs 迷宫寻路推进
  const hasLOS = helpers.hasLineOfSight(me.x, me.y, nearestEnemy.x, nearestEnemy.y);
  if (hasLOS && nearestDist < 380 && bestPlan.intent !== 'GOING_SHIELD_PASS') {
    const leadT = Math.min(0.42, nearestDist / BSPD);
    const aimA = Math.atan2(nearestEnemy.y + nearestEnemy.vy * leadT - me.y, nearestEnemy.x + nearestEnemy.vx * leadT - me.x);
    const diff = normAngle(aimA - me.angle);
    const idealDist = isLastSurvivor ? 225 : (willingToSacrifice || expectingShieldFromAlly ? 95 : 165);
    const move = nearestDist > idealDist + 30 ? 1.0 : nearestDist < idealDist - 30 ? -0.75 : 0.35;
    if (Math.abs(diff) < 0.09 && canFire && isShotSafeForTeam(me.angle, 2, 520)) fire = true;
    return { move, turn: Math.max(-1, Math.min(1, diff * 4.8)), fire, transferTo, useShield, radio };
  }

  const path = helpers.findPath(me.x, me.y, bestPlan.pos.x, bestPlan.pos.y);
  const wp = path[0] || bestPlan.pos;
  const navA = Math.atan2(wp.y - me.y, wp.x - me.x);
  const navDiff = normAngle(navA - me.angle);
  const move = Math.abs(navDiff) < 0.85 ? 1.0 : Math.abs(navDiff) < 1.5 ? 0.4 : -0.25;
  return { move, turn: Math.max(-1, Math.min(1, navDiff * 4.0)), fire, transferTo, useShield, radio };
}`;

  const PRESETS = {
    alliance_commander: ALLIANCE_COMMANDER_CODE,
    gemini_apex: GEMINI_APEX_CODE,
    balanced: buildStrategyCode('均衡全能型 AI (Balanced)', {
      aggression: 0.85,
      dodgeRadius: 145,
      bankShot: true,
      powerupWeight: 1.35,
      engageDist: 360,
      idealDist: 165
    }),
    hunter: buildStrategyCode('激进猎手型 AI (Aggressive Hunter)', {
      aggression: 1.0,
      dodgeRadius: 120,
      bankShot: true,
      powerupWeight: 1.1,
      engageDist: 420,
      idealDist: 110
    }),
    sniper: buildStrategyCode('弹墙狙击手 AI (Ricochet Sniper)', {
      aggression: 0.55,
      dodgeRadius: 160,
      bankShot: true,
      powerupWeight: 1.25,
      engageDist: 440,
      idealDist: 230
    }),
    dodger: buildStrategyCode('生存闪避大师 AI (Tactical Dodger)', {
      aggression: 0.65,
      dodgeRadius: 195,
      bankShot: true,
      powerupWeight: 1.5,
      engageDist: 330,
      idealDist: 200
    }),
    brawler: buildStrategyCode('道具狂人 AI (Power-up Brawler)', {
      aggression: 0.95,
      dodgeRadius: 135,
      bankShot: false,
      powerupWeight: 2.3,
      engageDist: 340,
      idealDist: 125
    })
  };

  TA.DefaultAIs = {
    getPresetCode(key) {
      return PRESETS[key] || PRESETS.balanced;
    }
  };
})(window);
