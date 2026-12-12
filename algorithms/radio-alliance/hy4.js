/* ==========================================================================
 * 《坦克动荡 TANK ARENA》— 联盟团队模式 · 全局协同决策 AI
 * --------------------------------------------------------------------------
 * 唯一入口: function decide(state)   |  60Hz 调用  |  零外部依赖
 *
 * 【先看整体，再看结构】
 *  一句话: 每一帧把"我能做的所有事"都打一遍分(0~100) —— 分数不是"我活得多好",
 *  而是"这件事能让联盟赢下本局的概率提高多少" —— 然后执行分数最高的那件。
 *
 *  13 个层次(下面的编号与代码注释一一对应):
 *   0 读参  → 1 小工具 → 2 队伍价值模型 → 3 子弹威胁 → 4 防卡死/防转圈
 *   5 射线安全 → 6 道具秒传/补盾/遥控引爆 → 7 电台预判 → 8 战术候选打分
 *   9 协商闭环 → 10 定案 → 11 findPath 导航 → 12 瞄准开火 → 13 返回
 *
 * 【核心思想: 一条命值多少分?】
 *   我方一辆坦克的边际价值 vAlly  = 100 / 我方存活数
 *   敌方一辆坦克的边际价值 vEnemy = 100 / 敌方存活数
 *   · 1换1 净收益 = vEnemy - vAlly。我方人多时它为正 → 果断兑子;
 *     我是独苗时 vAlly=100, 净收益永远为负 → 数学上自然推出"严禁同归于尽"。
 *   · 1换2 净收益 = 2*vEnemy - vAlly → 几乎总是划算, 所以有爆炸道具就敢冲。
 *   · 独苗 + 仅剩 1 敌: 1换1 = 平局 0 分, 而活到最后 = +1 分 → 绝不换。
 * ========================================================================== */
function decide(state) {
  'use strict';

  /* ===== 0. 把战场读进来：所有尺寸/速度都动态取，绝不写死网格常数 ===== */
  const me       = state.me;
  const allies   = state.allies   || [];
  const enemies  = state.enemies  || [];
  const bullets  = state.bullets  || [];
  const powerups = state.powerups || [];
  const C        = state.constants || {};
  const M        = state.maze      || {};
  const H        = state.helpers   || {};
  const mem      = state.memory    || (state.memory = {});
  const TR       = state.teamRadio || {};
  const msgs     = TR.messages     || [];
  const now      = state.time || 0;

  const cell    = M.cellSize      || 40;
  const pad     = M.pad           || 0;
  const cols    = M.cols          || 12;
  const rows    = M.rows          || 6;
  const W       = M.width         || (cols * cell + 2 * pad);
  const HH      = M.height        || (rows * cell + 2 * pad);
  const tankR   = C.tankRadius    || 12;
  const bR      = C.bulletRadius  || 3;
  const speed   = C.tankSpeed     || 120;
  const bSpeed  = C.bulletSpeed   || 320;
  const turnK   = C.turnSpeed     || 2.4;
  const teamId  = me.teamId;

  const myCount    = 1 + allies.length;      // state.allies 不含自己
  const enemyCount = enemies.length;
  const lastStand  = allies.length === 0;    // 全队最后一辆独苗
  const remaining  = Math.max(0, (state.timeLimit || 300) - now);
  // 300 秒未分胜负本局作废 0 分 → 最后 45 秒必须主动求战
  const urgency    = clamp((45 - remaining) / 45, 0, 1);
  const vAlly      = 100 / myCount;
  const vEnemy     = enemyCount > 0 ? 100 / enemyCount : 100;

  /* ===== 1. 通用小工具（尽量用平方距离，省 sqrt） ===== */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function d2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function dist(a, b) { return Math.sqrt(d2(a.x, a.y, b.x, b.y)); }
  function len(x, y) { return Math.sqrt(x * x + y * y); }
  // threatLevel / offenseScore 可能是 0~1，也可能是 0~100，统一压到 0~1
  function n01(v) { const x = +v || 0; return clamp(x > 1 ? x / 100 : x, 0, 1); }
  function wrap(a) {
    a = a % 6.283185307179586;
    if (a > 3.141592653589793) a -= 6.283185307179586;
    else if (a < -3.141592653589793) a += 6.283185307179586;
    return a;
  }
  function angTo(a, b) { return Math.atan2(b.y - a.y, b.x - a.x); }
  // 点到线段的最近点：{t, d2, cx, cy}。t 用来判断"先打到谁"
  function nearest(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy;
    let t = L2 > 1e-9 ? ((px - x1) * dx + (py - y1) * dy) / L2 : 0;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    const cx = x1 + dx * t, cy = y1 + dy * t;
    return { t: t, d2: (px - cx) * (px - cx) + (py - cy) * (py - cy), cx: cx, cy: cy };
  }
  function inField(x, y) {
    const m = tankR + 3;
    return { x: clamp(x, pad + m, W - pad - m), y: clamp(y, pad + m, HH - pad - m) };
  }
  function los(a, b) {
    return H.hasLineOfSight ? !!H.hasLineOfSight(a.x, a.y, b.x, b.y) : true;
  }
  const STRONG = { laser: 1, gatling: 1, missile: 1, frag: 1, shotgun: 1 };
  const BOOM   = { frag: 1, shotgun: 1, missile: 1 };
  function isCore(t) {
    return !!(t.powerup && STRONG[t.powerup]) || n01(t.offenseScore) > 0.65 || n01(t.threatLevel) > 0.7;
  }
  function nearestEnemy(p) {
    let best = null, bd = Infinity;
    for (let i = 0; i < enemies.length; i++) {
      const q = d2(p.x, p.y, enemies[i].x, enemies[i].y);
      if (q < bd) { bd = q; best = enemies[i]; }
    }
    return best;
  }
  function countNear(arr, p, r2) {
    let n = 0;
    for (let i = 0; i < arr.length; i++) if (d2(arr[i].x, arr[i].y, p.x, p.y) < r2) n++;
    return n;
  }

  /* ===== 2. 全局态势：护盾对比、火力对比、谁在挨打 ===== */
  let myShield = me.hasShield ? 1 : 0, enShield = 0;
  for (let i = 0; i < allies.length; i++)  if (allies[i].hasShield)  myShield++;
  for (let i = 0; i < enemies.length; i++) if (enemies[i].hasShield) enShield++;
  const advantage  = myCount - enemyCount;
  const shieldEdge = myShield - enShield;
  const myDanger   = n01(me.threatLevel);

  /* ===== 3. 子弹扫描：躲【所有】危险弹（含队友流弹）+ 给队友算受威胁度 ===== */
  let dodgeX = 0, dodgeY = 0, urgentDodge = false, minTTC = 9;
  const allyDanger = new Array(allies.length).fill(0);
  const horizon = 0.55;                       // 只看未来 0.55 秒
  const rHitMe  = (bR + tankR + 8) * (bR + tankR + 8);
  for (let k = 0; k < bullets.length; k++) {
    const b = bullets[k];
    if (b.ownerId === me.id && (b.age || 0) < 0.12) continue; // 自己炮口刚出的弹不算威胁
    const sp = len(b.vx, b.vy) || bSpeed;
    const ux = b.vx / sp, uy = b.vy / sp;
    const L  = sp * horizon;
    const ex = b.x + ux * L, ey = b.y + uy * L;
    const rB = b.radius || bR;

    // 3a. 对我的威胁（友军子弹同样要躲 —— 物理误伤真实存在）
    const qm = nearest(me.x, me.y, b.x, b.y, ex, ey);
    const along = (me.x - b.x) * ux + (me.y - b.y) * uy;
    if (along > 0 && qm.d2 < rHitMe) {
      const ttc = Math.max(0, (along - Math.sqrt(qm.d2) - rB - tankR) / sp);
      if (ttc < minTTC) minTTC = ttc;
      const wgt = 1 / (0.10 + ttc);
      // 沿弹道法线方向侧移；选"我已经偏的那一侧"继续偏，避免左右横跳
      const px = -uy, py = ux;
      const off = (me.x - (b.x + ux * along)) * px + (me.y - (b.y + uy * along)) * py;
      const side = off >= 0 ? 1 : -1;
      dodgeX += px * side * wgt; dodgeY += py * side * wgt;
      if (ttc < 0.32) urgentDodge = true;
    }
    // 3b. 队友是否正被致命弹道指向 → 后面用于"秒传护盾 / 驰援"
    for (let i = 0; i < allies.length; i++) {
      const a = allies[i];
      const qa = nearest(a.x, a.y, b.x, b.y, ex, ey);
      const al = (a.x - b.x) * ux + (a.y - b.y) * uy;
      if (al > 0 && qa.d2 < (rB + tankR + 6) * (rB + tankR + 6)) {
        allyDanger[i] += a.hasShield ? 0.45 : 1;
      }
    }
  }
  for (let i = 0; i < allyDanger.length; i++) allyDanger[i] = Math.min(1.5, allyDanger[i]);

  /* ===== 4. 防卡死 / 防原地转圈（每 0.6s 采样一次，写进 state.memory） ===== */
  const S = mem.stuck || (mem.stuck = {
    at: now, x: me.x, y: me.y, lastA: me.angle, turnAbs: 0,
    n: 0, escUntil: 0, dir: 1, escGoal: null
  });
  S.turnAbs += Math.abs(wrap(me.angle - S.lastA));
  S.lastA = me.angle;
  if (now - S.at >= 0.6) {
    const moved = len(me.x - S.x, me.y - S.y);
    // 位移 < 14px 视为卡死；累计转角 > 2.2rad 而位移 < 26px 视为原地画圈
    if (moved < 14 || (S.turnAbs > 2.2 && moved < 26)) {
      S.n++;
      S.escUntil = now + 0.5;
      S.dir = (S.n % 2) ? 1 : -1;          // 交替左右，避免每次都卡同一个坑
      const a = me.angle + S.dir * 1.05;
      S.escGoal = inField(me.x + Math.cos(a) * cell * 1.8, me.y + Math.sin(a) * cell * 1.8);
      mem.path = null;                      // 强制换备选路点、重算路径
    } else S.n = 0;
    S.at = now; S.x = me.x; S.y = me.y; S.turnAbs = 0;
  }
  const escaping = now < S.escUntil;

  /* ===== 5. 开火安全：raycast 查友军误伤 / 反弹自杀 / 贴墙盲射 ===== */
  // 每帧最多 3 次真实 raycast；结果缓存 0.05s（角度+自身位置量化为 key）
  let rayBudget = 3;
  function evalRay(ang) {
    const key = Math.round(ang * 16) + ':' + Math.round(me.x / 10) + ':' + Math.round(me.y / 10);
    const c = mem.rayCache;
    if (c && c.key === key && now - c.t < 0.05) return c;
    if (rayBudget-- <= 0) return null;
    let segs = H.raycast ? H.raycast(me.x, me.y, ang, 2, 900) : null;
    if (!segs || !segs.length) {
      segs = [{ x1: me.x, y1: me.y,
                x2: me.x + Math.cos(ang) * 900, y2: me.y + Math.sin(ang) * 900, bounceIndex: 0 }];
    }
    let safe = true, selfRisk = false, hitEnemy = null, hitDist = Infinity;
    const firstLen = len(segs[0].x2 - segs[0].x1, segs[0].y2 - segs[0].y1);
    if (firstLen < tankR * 2.4 + bR) selfRisk = true;   // 枪口正怼墙 → 反弹弹会打死自己
    const allyHits = [];                                 // 记录"弹道上多远处会碰到队友"
    let acc = 0;
    for (let k = 0; k < segs.length; k++) {
      const s = segs[k];
      const L = len(s.x2 - s.x1, s.y2 - s.y1);
      if (L < 1e-6) continue;
      for (let i = 0; i < enemies.length; i++) {
        const q = nearest(enemies[i].x, enemies[i].y, s.x1, s.y1, s.x2, s.y2);
        const at = acc + L * q.t;
        if (q.d2 < (tankR + bR + 3) * (tankR + bR + 3) && at < hitDist) {
          hitDist = at; hitEnemy = enemies[i];
        }
      }
      for (let i = 0; i < allies.length; i++) {
        const q = nearest(allies[i].x, allies[i].y, s.x1, s.y1, s.x2, s.y2);
        if (q.d2 < (tankR + bR + 5) * (tankR + bR + 5)) allyHits.push(acc + L * q.t);
      }
      const qs = nearest(me.x, me.y, s.x1, s.y1, s.x2, s.y2);
      if (acc + L * qs.t > tankR * 1.8 && qs.d2 < (tankR + bR + 4) * (tankR + bR + 4)) {
        selfRisk = true;                                  // 自己射出的反弹弹折回来
      }
      acc += L;
    }
    // 只拦"子弹打到敌人之前"那段：敌人身后的队友不会被这一发误伤，
    // 否则满编混战时会因为远处有队友而永远不敢开火。没打到敌人则检查全程。
    const limit = hitEnemy ? hitDist + 1 : Infinity;
    let allyBlocked = false;
    for (let i = 0; i < allyHits.length; i++) {
      if (allyHits[i] <= limit) { safe = false; allyBlocked = true; break; }
    }
    let score = 0;
    if (hitEnemy) {
      score = 54 + (hitEnemy.hasShield ? -18 : 13) + (isCore(hitEnemy) ? 17 : 0)
            - Math.min(20, hitDist / (cell * 6) * 20);
    }
    const out = { key: key, t: now, ang: ang, safe: safe && !selfRisk,
                  score: score, hitEnemy: hitEnemy, hitDist: hitDist,
                  selfRisk: selfRisk, allyBlocked: allyBlocked };
    mem.rayCache = out;
    return out;
  }
  // 扇形/爆炸类道具会扫到主线之外的队友，额外加一道保险
  function splashBlock(ang) {
    if (!me.powerup || (me.powerupCharges !== undefined && me.powerupCharges <= 0)) return false;
    if (!BOOM[me.powerup] && me.powerup !== 'laser' && me.powerup !== 'gatling') return false;
    const reach = cell * (me.powerup === 'frag' ? 2.2 : 3.2);
    for (let i = 0; i < allies.length; i++) {
      const a = allies[i];
      const dd = Math.sqrt(d2(me.x, me.y, a.x, a.y));
      if (dd > reach) continue;
      if (Math.abs(wrap(angTo(me, a) - ang)) < (me.powerup === 'frag' ? 1.5 : 0.34)) return true;
    }
    return false;
  }

  /* ===== 6. 手上有道具：秒传 / 补盾 / frag 遥控引爆（最高优先级的即时动作） ===== */
  let transferTo = null, useShield = false, remoteDetonate = false;
  const R = mem.radio || (mem.radio = {});
  if (!R.prevShields) R.prevShields = {};
  let brokenShield = null, needyAlly = null, needyScore = -1;
  for (let i = 0; i < allies.length; i++) {
    const a = allies[i];
    if (R.prevShields[a.id] === true && !a.hasShield) brokenShield = a;   // 队友刚碎盾 → 立刻秒传
    if (!a.hasShield) {
      const s = n01(a.threatLevel) * 40 + allyDanger[i] * 35
              + countNear(enemies, a, 260 * 260) * 9 + (a.ammo === 0 ? 12 : 0);
      if (s > needyScore) { needyScore = s; needyAlly = a; }
    }
    R.prevShields[a.id] = !!a.hasShield;
  }
  if (me.powerup === 'shield') {
    const recipient = brokenShield || (needyScore > 30 ? needyAlly : null);
    if (recipient) transferTo = recipient.id;                 // 隔空秒传救队友一命
    else if (!me.hasShield && (myDanger > 0.5 || minTTC < 0.5)) useShield = true;
    // 全队都有盾 → 什么都不做：留在手里当"战地医疗预备盾"
    R.holdingShield = !recipient && !useShield;
  } else if (me.powerup) {
    // 进攻道具：交给"空手 + 输出位更好"的队友，让重武器出现在最致命的位置
    let best = null, bs = -1;
    for (let i = 0; i < allies.length; i++) {
      const a = allies[i];
      if (a.powerup) continue;
      const ne = nearestEnemy(a);
      const s = n01(a.offenseScore) * 62 + (a.ammo > 0 ? 10 : 0)
              - (ne ? Math.sqrt(d2(a.x, a.y, ne.x, ne.y)) / (cell * 5) * 12 : 0);
      if (s > bs) { bs = s; best = a; }
    }
    const mine = n01(me.offenseScore) * 62 + 10;
    if (best && bs > mine * 1.15) transferTo = best.id;
    R.holdingShield = false;
  } else R.holdingShield = false;

  // 已射出的 frag 炸弹超过 0.28s → 再次 fire 遥控引爆（前提：不炸到自己/队友）
  if (me.powerup === 'frag' || (me.powerupCharges || 0) > 0) {
    for (let k = 0; k < bullets.length; k++) {
      const b = bullets[k];
      if (b.ownerId !== me.id || b.type !== 'frag' || (b.age || 0) < 0.28) continue;
      let hurtOwn = false;
      if (d2(b.x, b.y, me.x, me.y) < (cell * 1.15) * (cell * 1.15)) hurtOwn = true;
      for (let i = 0; i < allies.length; i++) {
        if (d2(b.x, b.y, allies[i].x, allies[i].y) < (cell * 1.15) * (cell * 1.15)) hurtOwn = true;
      }
      let worth = false;
      for (let i = 0; i < enemies.length; i++) {
        if (d2(b.x, b.y, enemies[i].x, enemies[i].y) < (cell * 2.1) * (cell * 2.1)) worth = true;
      }
      if (!hurtOwn && worth) remoteDetonate = true;
      break;
    }
  }

  /* ===== 7. 加密电台：读队友电报 + 非语言动作预判 ===== */
  function addressedToMe(m) {
    if (m.fromId === me.id) return false;
    if (m.to === 'all' || m.to === me.id) return true;
    if (Array.isArray(m.to)) { for (let i = 0; i < m.to.length; i++) if (m.to[i] === me.id) return true; }
    return false;
  }
  let incoming = null;
  for (let i = msgs.length - 1; i >= 0; i--) {   // 倒序：数组末尾即最新电报
    const m = msgs[i];
    if (!m || !addressedToMe(m)) continue;
    if (m.time !== undefined && now - m.time > 3.5) continue;
    incoming = m; break;
  }
  const radioOut = [];
  function reply(decision, intent, targetId, pos, utility, to, note) {
    radioOut.push({
      to: to !== undefined ? to : (incoming ? incoming.fromId : 'all'),
      intent: intent, decision: decision,
      replyTo: incoming ? (incoming.seq !== undefined ? incoming.seq : incoming.time) : undefined,
      targetId: targetId || null, pos: pos || null,
      utility: Math.round(utility), eta: pos ? Math.round(dist(me, pos) / speed * 100) / 100 : 0,
      note: note || ''
    });
  }

  // 7a. 护盾预判：有盾队友 B 正高速冲向更近的 shield 道具 → 大概率捡到就传我
  let shieldIncoming = false;
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    if (m && m.intent === 'GOING_SHIELD_PASS' && addressedToMe(m)) shieldIncoming = true;
  }
  for (let i = 0; i < allies.length && !shieldIncoming; i++) {
    const a = allies[i];
    if (!a.hasShield) continue;
    const sp = len(a.vx || 0, a.vy || 0);
    if (sp < speed * 0.35) continue;
    for (let k = 0; k < powerups.length; k++) {
      const p = powerups[k];
      if (p.type !== 'shield') continue;
      const da = Math.sqrt(d2(a.x, a.y, p.x, p.y));
      const dm = Math.sqrt(d2(me.x, me.y, p.x, p.y));
      const heading = ((a.vx * (p.x - a.x) + a.vy * (p.y - a.y)) / (sp * da + 1e-6));
      let enemyCloser = false;
      for (let j = 0; j < enemies.length; j++) {
        if (Math.sqrt(d2(enemies[j].x, enemies[j].y, p.x, p.y)) < da) enemyCloser = true;
      }
      if (da < dm && da < cell * 5 && heading > 0.55 && !enemyCloser) shieldIncoming = true;
    }
  }
  // 有队友盾兜底 → 我敢卡关键枪线、打得更激进（但绝不因此去自杀）
  const riskTolerance = shieldIncoming ? 0.32 : 0;
  const aggression = (shieldIncoming ? 9 : 0) + urgency * 12;

  /* ===== 8. 生成全部战术候选并打"联盟期望收益分" ===== */
  const plans = [];
  function add(intent, utility, pos, targetId, mode, itemType, note) {
    plans.push({ intent: intent, utility: clamp(utility, 0, 100),
                 pos: inField(pos.x, pos.y), targetId: targetId || null,
                 mode: mode || 'move', itemType: itemType || null, note: note || '' });
  }
  // 侧翼点：绕到"压迫队友的敌人"的侧面，形成交叉火力，而不是傻冲队友身边
  function flankPoint(a) {
    let e = null, bd = Infinity;
    for (let i = 0; i < enemies.length; i++) {
      const q = d2(a.x, a.y, enemies[i].x, enemies[i].y);
      if (q < bd) { bd = q; e = enemies[i]; }
    }
    if (!e) return { x: a.x, y: a.y };
    const L = Math.sqrt(bd) + 1e-6;
    const ux = (e.x - a.x) / L, uy = (e.y - a.y) / L;
    const px = -uy, py = ux;
    const s = (String(me.id) < String(a.id)) ? 1 : -1;
    return { x: a.x + px * s * cell * 1.3, y: a.y + py * s * cell * 1.3 };
  }
  // 包抄点：站在敌人的"队友对面那一侧"，让敌坦腹背受敌
  function pincerPoint(e) {
    let a = null, bd = Infinity;
    for (let i = 0; i < allies.length; i++) {
      const q = d2(allies[i].x, allies[i].y, e.x, e.y);
      if (q < bd) { bd = q; a = allies[i]; }
    }
    if (!a) return { x: e.x, y: e.y };
    const L = Math.sqrt(bd) + 1e-6;
    return { x: e.x - (a.x - e.x) / L * cell * 1.6, y: e.y - (a.y - e.y) / L * cell * 1.6 };
  }

  // 8-1 RESCUE_ALLY：严禁见死不救
  for (let i = 0; i < allies.length; i++) {
    const a = allies[i];
    const pressers = countNear(enemies, a, 260 * 260);
    const need = (a.hasShield ? 0 : 26) + n01(a.threatLevel) * 30
               + (a.ammo === 0 ? 20 : 0) + pressers * 11 + allyDanger[i] * 24;
    const reach = clamp(1 - dist(me, a) / (cell * 10), 0.25, 1);
    const u = need * (0.55 + 0.45 * reach) + (a.hasShield ? 0 : 8) + urgency * 4;
    add('RESCUE_ALLY', u, flankPoint(a), a.id, 'flank', null, '驰援侧翼');
  }

  // 8-2 PICKUP_PASS：抢道具 / 秒传，权衡"谁离得更近"和"是否已被队友认领"
  let gunRecipient = null, gunScore = -1;
  for (let i = 0; i < allies.length; i++) {
    const a = allies[i];
    if (a.powerup) continue;
    const s = n01(a.offenseScore) * 60 + (a.ammo > 0 ? 8 : 0);
    if (s > gunScore) { gunScore = s; gunRecipient = a; }
  }
  for (let k = 0; k < powerups.length; k++) {
    const p = powerups[k];
    const dMe = Math.sqrt(d2(me.x, me.y, p.x, p.y));
    let dAlly = Infinity, dEnemy = Infinity;
    for (let i = 0; i < allies.length; i++)  dAlly  = Math.min(dAlly,  Math.sqrt(d2(allies[i].x,  allies[i].y,  p.x, p.y)));
    for (let i = 0; i < enemies.length; i++) dEnemy = Math.min(dEnemy, Math.sqrt(d2(enemies[i].x, enemies[i].y, p.x, p.y)));
    let claimed = false;
    for (let i = 0; i < allies.length; i++) {
      const a = allies[i];
      const da = Math.sqrt(d2(a.x, a.y, p.x, p.y));
      if (da < dMe * 0.75 && (a.vx * (p.x - a.x) + a.vy * (p.y - a.y)) > 0) claimed = true;
    }
    let u = (p.type === 'shield' ? 44 : 52)
          + clamp((dEnemy - dMe) / (cell * 1.5), -22, 22)      // 敌我争夺差
          - clamp(dMe / (cell * 8), 0, 1) * 24
          + (p.type === 'shield' && !me.hasShield ? 12 : 0)
          + (p.type === 'shield' && lastStand ? 16 : 0)         // 独苗的一条命最贵
          + (p.type !== 'shield' && gunRecipient && gunScore > n01(me.offenseScore) * 60 + 8 ? 14 : 0)
          - (claimed ? 26 : 0)                                   // 别和队友抢同一个道具
          - (me.powerup ? 30 : 0) + urgency * 5 + aggression * 0.3;
    add('PICKUP_PASS', u, { x: p.x, y: p.y },
        gunRecipient ? gunRecipient.id : null, 'pickup', p.type, '抢道具/隔空秒传');
  }

  // 8-3 FOCUS_FIRE / PINCER_ATTACK：集火、夹击、换子
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    const d = Math.sqrt(d2(me.x, me.y, e.x, e.y));
    const nearAllies = countNear(allies, e, 260 * 260);
    const nearR = cell * 2.2;
    const nearEnemies = countNear(enemies, e, nearR * nearR) - 1;
    const core = isCore(e);
    let u = 34 + (e.hasShield ? -12 : 16) + (core ? 16 : 0)
          + (nearEnemies === 0 ? 12 : 0) + Math.min(3, nearAllies) * 7
          + clamp(advantage, -3, 3) * 4 + clamp(shieldEdge, -3, 3) * 3
          - clamp(d / (cell * 10), 0, 1) * 22 + (los(me, e) ? 10 : -4)
          + urgency * 12 + aggression;
    if (!lastStand) {
      // 团队数学：1换1 只有当我方人多(vEnemy > vAlly)时才正收益
      const trade11 = vEnemy - vAlly;
      if (trade11 > 0) u += clamp(trade11, 0, 26);
      if (core && trade11 > -8) u += 9;               // 兑掉敌方唯一强坦
      if (enemyCount === 1) u += 16;                  // 打掉最后一个敌人 = 直接胜利
    } else {
      // 独苗：绝不贴脸、绝不换命；只打"安全窗口"里的落单无盾敌
      const safeWindow = !e.hasShield && d > cell * 2 && nearEnemies === 0 && los(me, e)
                         && (me.ammo || 0) > 0;
      u = safeWindow ? 84 + urgency * 6 : Math.min(u, 58) - (d < cell * 1.3 ? 26 : 0);
    }
    add('FOCUS_FIRE', u, {
      x: e.x - Math.cos(angTo(me, e)) * cell * 2.2,
      y: e.y - Math.sin(angTo(me, e)) * cell * 2.2
    }, e.id, lastStand ? 'survive' : 'aggressive', null, '集火');
    if (allies.length && nearAllies >= 1 && !lastStand) {
      add('PINCER_ATTACK', u + 8, pincerPoint(e), e.id, 'flank', null, '双路夹击');
    }
  }

  // 8-4 1换2 牺牲：有队友兜底 + 爆炸/散弹道具 + 敌群扎堆 → 果断开撞
  if (!lastStand && me.powerup && BOOM[me.powerup] && enemyCount >= 2) {
    let cx = 0, cy = 0, n = 0;
    for (let i = 0; i < enemies.length; i++) {
      if (d2(me.x, me.y, enemies[i].x, enemies[i].y) > (cell * 3.4) * (cell * 3.4)) continue;
      cx += enemies[i].x; cy += enemies[i].y; n++;
    }
    let ownTooClose = false;
    for (let i = 0; i < allies.length; i++) {
      if (n && d2(allies[i].x, allies[i].y, cx / n, cy / n) < (cell * 1.6) * (cell * 1.6)) ownTooClose = true;
    }
    if (n >= 2 && !ownTooClose) {
      const net = 2 * vEnemy - vAlly;                 // 团队净赚
      add('FOCUS_FIRE', 58 + Math.max(0, net) * 0.7,
          { x: cx / n, y: cy / n }, null, 'trade', null, '1换2牺牲换子');
    }
  }

  // 8-5 DECOY_HOLD：劣势时站出来牵制，替队友分担火力（动态巡逻，绝不蹲坑）
  function corridorPoints() {
    if (mem.hold && now - mem.hold.at < 0.9) return mem.hold;
    // 线性取前两名（不排序、不建大数组）；大迷宫隔格抽样，压住单帧耗时
    const step = cols * rows > 48 ? 2 : 1;
    let p1 = { x: W / 2, y: HH / 2 }, p2 = { x: W / 2, y: HH / 2 }, s1 = -1e9, s2 = -1e9;
    for (let r = 0; r < rows; r += step) for (let c = 0; c < cols; c += step) {
      const px = pad + (c + 0.5) * cell, py = pad + (r + 0.5) * cell;
      let dE = Infinity, dA = Infinity;
      for (let i = 0; i < enemies.length; i++) dE = Math.min(dE, Math.sqrt(d2(px, py, enemies[i].x, enemies[i].y)));
      for (let i = 0; i < allies.length; i++)  dA = Math.min(dA, Math.sqrt(d2(px, py, allies[i].x,  allies[i].y)));
      const s = -Math.abs(dE - cell * 2.8) + Math.min(dA, cell * 4) * 0.3
                - Math.abs(px - W / 2) / W * cell - Math.abs(py - HH / 2) / HH * cell;
      if (s > s1) { s2 = s1; p2 = p1; s1 = s; p1 = { x: px, y: py }; }
      else if (s > s2) { s2 = s; p2 = { x: px, y: py }; }
    }
    mem.hold = { at: now, pts: [inField(p1.x, p1.y), inField(p2.x, p2.y)], i: 0 };
    return mem.hold;
  }
  let holdPos = null;
  if (myCount < enemyCount && allies.length) {
    const hd = corridorPoints();
    if (d2(me.x, me.y, hd.pts[hd.i].x, hd.pts[hd.i].y) < (cell * 0.6) * (cell * 0.6)) hd.i = 1 - hd.i;
    holdPos = hd.pts[hd.i];
    add('DECOY_HOLD', 40 + (enemyCount - myCount) * 9 + urgency * 8 + myDanger * 6,
        holdPos, null, 'hold', null, '牵制分担压力');
  }

  // 8-6 SOLO_ENDGAME：独苗拉扯 —— 分割敌群、拐角弹墙、逐一击破、活到最后
  function survivalPoint() {
    // 网格 × 敌人数 × LOS 是全场最贵的一段：缓存 0.45s + 大迷宫隔格抽样
    if (mem.soloPos && now - mem.soloPos.at < 0.45) return mem.soloPos.p;
    const step = cols * rows > 48 ? 2 : 1;
    let best = null, bs = -1e9;
    for (let r = 0; r < rows; r += step) for (let c = 0; c < cols; c += step) {
      const p = { x: pad + (c + 0.5) * cell, y: pad + (r + 0.5) * cell };
      let dMin = Infinity, seen = 0;
      for (let i = 0; i < enemies.length; i++) {
        const dd = Math.sqrt(d2(p.x, p.y, enemies[i].x, enemies[i].y));
        if (dd < dMin) dMin = dd;
        if (los(p, enemies[i])) seen++;                 // 被几条枪线看到
      }
      // 近了危险、太远则拖到 300 秒判 0 分，所以给"距离"一个甜点区
      const sweet = -Math.abs(dMin - cell * (3.2 - urgency * 1.4));
      const s = sweet - seen * cell * 0.85 + (dMin > cell * 2 ? cell * 0.5 : 0)
                - Math.sqrt(d2(me.x, me.y, p.x, p.y)) * 0.12;
      if (s > bs) { bs = s; best = p; }
    }
    const out = best || { x: me.x + cell, y: me.y + cell };
    mem.soloPos = { at: now, p: out };
    return out;
  }
  if (lastStand) {
    add('SOLO_ENDGAME', 78 + urgency * 12, survivalPoint(), null, 'survive', null, '残局绝杀:严禁换命');
    if (mem.soloAt === undefined || now - mem.soloAt > 2.5) {
      mem.soloAt = now;
      radioOut.push({ to: 'all', intent: 'SOLO_ENDGAME', decision: 'PROPOSE',
                      replyTo: null, targetId: null, pos: null, utility: 80, eta: 0,
                      note: '我已是独苗,转为拉扯绝杀' });
    }
  } else mem.soloAt = undefined;

  /* ===== 9. 队内加密协商：PROPOSE → ACCEPT / COUNTER → 动态共识 ===== */
  // 先算"不含协同加成"的本帧最优，作为接受/反提议的比较基准
  let baseBest = plans[0] || { intent: 'FOCUS_FIRE', utility: 0,
                               pos: { x: me.x, y: me.y }, targetId: null, mode: 'move' };
  for (let i = 1; i < plans.length; i++) if (plans[i].utility > baseBest.utility) baseBest = plans[i];
  const baseU = baseBest.utility;
  const entangled = myDanger > 0.6 || minTTC < 0.35 ||
                    countNear(enemies, me, (cell * 2) * (cell * 2)) >= 2;
  const CONSENSUS_KEEP = 2.4;

  // 9a. 已有共识且未过期 → 给同类方案加分，让配合稳定执行（不朝令夕改）
  if (R.consensus && now - R.consensus.at < CONSENSUS_KEEP) {
    const cs = R.consensus;
    for (let i = 0; i < plans.length; i++) {
      if (plans[i].intent === cs.intent && (!cs.targetId || plans[i].targetId === cs.targetId)) {
        plans[i].utility += 14;
        if (cs.pos && d2(plans[i].pos.x, plans[i].pos.y, cs.pos.x, cs.pos.y) < (cell * 3) * (cell * 3)) {
          plans[i].pos = inField(cs.pos.x, cs.pos.y);
        }
      }
    }
  } else R.consensus = null;

  // 9b. 处理队友发来的最新电报（每条 seq 只回一次，避免刷屏）
  if (incoming) {
    const seqKey = incoming.seq !== undefined ? incoming.seq : incoming.time;
    if (R.lastReplyKey !== seqKey) {
      const theirU = +incoming.utility || 0;
      if (incoming.decision === 'ACCEPT') {
        // 对方 ACCEPT 时会把"被采纳的方案"原样回显，直接锁定它，闭环完成
        const ci = incoming.intent || (R.pending ? R.pending.intent : 'FOCUS_FIRE');
        const ct = incoming.targetId || (R.pending ? R.pending.targetId : null);
        const cp = incoming.pos || (R.pending ? R.pending.pos : null);
        R.consensus = { at: now, intent: ci, targetId: ct,
                        pos: cp ? inField(cp.x, cp.y) : null };
        R.pending = null;
        R.lastReplyKey = seqKey;
      } else if (incoming.decision === 'PROPOSE') {
        // 独立思考：盲从只在"我的最优没有明显更好"时才发生
        if (baseU > theirU + 10) {
          reply('COUNTER', baseBest.intent, baseBest.targetId, baseBest.pos, baseU,
                incoming.fromId, '我有更高收益方案');
          R.pending = { at: now, round: 1, utility: baseU, intent: baseBest.intent,
                        targetId: baseBest.targetId, pos: baseBest.pos };
        } else {
          reply('ACCEPT', incoming.intent, incoming.targetId, incoming.pos, theirU,
                incoming.fromId, '同意协同');
          R.consensus = { at: now, intent: incoming.intent, targetId: incoming.targetId,
                          pos: incoming.pos ? inField(incoming.pos.x, incoming.pos.y) : null };
          R.pending = null;
          if (incoming.pos) {
            add(incoming.intent, theirU + 6, incoming.pos, incoming.targetId, 'flank', null, '采纳队友提议');
          }
        }
        R.lastReplyKey = seqKey;
      } else if (incoming.decision === 'COUNTER') {
        const pendingU = R.pending ? R.pending.utility : baseU;
        if (theirU > pendingU) {
          // B 的方案确实对联盟更有利 → 立刻同意并转向配合
          reply('ACCEPT', incoming.intent, incoming.targetId, incoming.pos, theirU,
                incoming.fromId, '采纳反提议');
          R.consensus = { at: now, intent: incoming.intent, targetId: incoming.targetId,
                          pos: incoming.pos ? inField(incoming.pos.x, incoming.pos.y) : null };
          R.pending = null;
          if (incoming.pos) add(incoming.intent, theirU + 8, incoming.pos, incoming.targetId, 'flank', null, '配合B');
        } else if (entangled) {
          // 我被缠住脱不了身 → 广播牵制，掩护 B 去执行高收益计划
          for (let i = 0; i < plans.length; i++) if (plans[i].intent === 'DECOY_HOLD') plans[i].utility += 30;
          radioOut.push({ to: 'all', intent: 'DECOY_HOLD', decision: 'PROPOSE',
                          replyTo: seqKey, targetId: null, pos: holdPos || baseBest.pos,
                          utility: baseU, eta: 0, note: '我被缠住,原地牵制掩护' });
        } else if (!R.round || R.round < 2) {
          // 坚持原案，但最多来回 2 轮，防止无限协商
          R.round = (R.round || 0) + 1;
          reply('COUNTER', baseBest.intent, baseBest.targetId, baseBest.pos, baseU,
                incoming.fromId, '维持原案');
        }
        R.lastReplyKey = seqKey;
      } else {
        R.lastReplyKey = seqKey;
      }
    }
    // 电报里的"我去捡盾传你"等信号，本身就是可预判的意图
    if (incoming.intent === 'GOING_SHIELD_PASS') shieldIncoming = true;
  }

  /* ===== 10. 定案：选联盟收益最大的方案，再做两层意图微调 ===== */
  let best = plans[0];
  for (let i = 1; i < plans.length; i++) if (plans[i].utility > best.utility) best = plans[i];
  if (!best) best = { intent: 'FOCUS_FIRE', utility: 20, pos: { x: me.x + cell, y: me.y },
                      targetId: null, mode: 'move' };

  // 10a. 主动发起夹击/集火/驰援提议（1.2s 节流，无未决提议时才发）
  const wantPropose = !lastStand && !R.pending && allies.length &&
                      (best.intent === 'PINCER_ATTACK' || best.intent === 'FOCUS_FIRE' || best.intent === 'RESCUE_ALLY') &&
                      (now - (R.lastProposalAt || -9)) > 1.2;
  if (wantPropose && radioOut.length < 3) {
    let mate = null, bd = Infinity;
    for (let i = 0; i < allies.length; i++) {
      const q = d2(allies[i].x, allies[i].y, best.pos.x, best.pos.y);
      if (q < bd) { bd = q; mate = allies[i]; }
    }
    if (mate) {
      const myPos = best.pos;
      const theirPos = inField(myPos.x + (myPos.y - me.y) * 0.6, myPos.y - (myPos.x - me.x) * 0.6);
      radioOut.push({ to: mate.id, intent: best.intent, decision: 'PROPOSE',
                      replyTo: null, targetId: best.targetId, pos: theirPos,
                      utility: Math.round(best.utility),
                      eta: Math.round(dist(me, myPos) / speed * 100) / 100,
                      note: '两路包抄/集火' });
      R.lastProposalAt = now;
      R.pending = { at: now, round: 0, utility: best.utility, intent: best.intent,
                    targetId: best.targetId, pos: myPos };
    }
  }
  if (R.pending && now - R.pending.at > 3.0) R.pending = null;  // 提议超时作废

  // 10b. 非语言协同：240px 内有友军一同压进 → 自觉拉开侧翼夹角，别挡枪线/别互伤
  let goal = { x: best.pos.x, y: best.pos.y };
  for (let i = 0; i < allies.length; i++) {
    const a = allies[i];
    if (d2(me.x, me.y, a.x, a.y) > 240 * 240) continue;
    const ne = nearestEnemy(me);
    if (!ne) break;
    const dx = ne.x - me.x, dy = ne.y - me.y, L = len(dx, dy) || 1;
    const side = (String(me.id) < String(a.id)) ? 1 : -1;       // 确定性分边，无需通信
    goal = inField(goal.x - dy / L * side * cell * 0.9, goal.y + dx / L * side * cell * 0.9);
    break;
  }
  // 10b2. 上一帧发现"枪线全被队友挡住" → 主动让位拉开射界（读上帧结果，跨帧生效）
  if (mem.giveWay && now - mem.giveWay.at < 0.7) {
    const ne = nearestEnemy(me);
    if (ne) {
      const dx = ne.x - me.x, dy = ne.y - me.y, L = len(dx, dy) || 1;
      const s = mem.giveWay.side;
      goal = inField(goal.x - dy / L * s * cell * 1.6, goal.y + dx / L * s * cell * 1.6);
    }
  }
  // 10c. 预备盾信号：留着 shield 时告诉队友"碎盾就喊我，秒传"
  if (R.holdingShield && allies.length && (now - (R.lastMedicAt || -9)) > 2.2 && radioOut.length < 3) {
    radioOut.push({ to: 'all', intent: 'GOING_SHIELD_PASS', decision: 'PROPOSE',
                    replyTo: null, targetId: null, pos: null, utility: 70, eta: 0,
                    note: '我持预备盾,碎盾即秒传' });
    R.lastMedicAt = now;
  }

  /* ===== 11. 导航：findPath 跨格路点 + 闪避 + 脱困，move 永不为 0 ===== */
  // 11a. 目标平滑：避免每帧微抖导致反复重算路径
  if (!mem.navGoal || d2(mem.navGoal.x, mem.navGoal.y, goal.x, goal.y) > (cell * 0.7) * (cell * 0.7)
      || now - (mem.navGoalAt || 0) > 1.4) {
    mem.navGoal = goal; mem.navGoalAt = now; mem.path = null;
  }
  let navGoal = escaping && S.escGoal ? S.escGoal : mem.navGoal;

  // 11b. 跨格机动必须调用 state.helpers.findPath；0.4s 或目标变更才重算
  const gKey = Math.round(navGoal.x / (cell * 0.5)) + ':' + Math.round(navGoal.y / (cell * 0.5));
  if (!mem.path || mem.path.key !== gKey || now - mem.path.at > 0.4) {
    const pts = H.findPath ? H.findPath(me.x, me.y, navGoal.x, navGoal.y) : null;
    mem.path = { key: gKey, at: now, idx: 0,
                 pts: (pts && pts.length) ? pts : [{ x: navGoal.x, y: navGoal.y }] };
  }
  const P = mem.path;
  while (P.idx < P.pts.length - 1 &&
         d2(me.x, me.y, P.pts[P.idx].x, P.pts[P.idx].y) < (cell * 0.45) * (cell * 0.45)) P.idx++;
  let wp = P.pts[P.idx] || navGoal;

  // 11c. 紧急闪避是"同格内切向微调"，直接覆盖路点，不打断已缓存的路径
  if (urgentDodge && (dodgeX || dodgeY)) {
    const dl = len(dodgeX, dodgeY) || 1;
    wp = inField(me.x + dodgeX / dl * cell * 1.25, me.y + dodgeY / dl * cell * 1.25);
  }

  // 11d. 脱困：短暂倒车 + 交替转向（同时也在推进备选路点，绝不原地画圈）
  let navAng = Math.atan2(wp.y - me.y, wp.x - me.x);
  let move = 1, turn = 0;
  if (escaping) {
    move = -1;
    turn = S.dir * 0.85;
  } else {
    let diff = wrap(navAng - me.angle);
    if (Math.abs(diff) > 2.35) {
      move = -1;                                  // 目标在正后方：倒车比原地掉头快
      diff = wrap(navAng + Math.PI - me.angle);
    }
    turn = clamp(diff / Math.max(0.18, turnK * 0.25), -1, 1);
    // 大角度转弯时减速但不停车；move 恒 > 0（或 -1 倒车）
    if (Math.abs(diff) > 1.0) move = 0.62;
    if (urgentDodge) move = 1;
    if (best.mode === 'hold' && P.idx >= P.pts.length - 1) move = 0.75; // 牵制也要持续机动
  }

  /* ===== 12. 瞄准与开火：优先直射，其次缓存的弹墙反弹角 ===== */
  let bestAim = mem.bestAim && (now - mem.bestAim.t < 0.28) ? mem.bestAim : null;
  const canShoot = (me.cooldown || 0) <= 0.02 && (me.ammo === undefined || me.ammo > 0);
  let fire = remoteDetonate;
  if (canShoot && !remoteDetonate) {
    const cands = [];
    // 12a. 直射候选：带提前量预判（按飞行时间外推敌坦速度），并按"枪线清晰度"排序
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const L = Math.sqrt(d2(me.x, me.y, e.x, e.y));
      const tf = Math.min(0.6, L / bSpeed);
      const ex = e.x + (e.vx || 0) * tf * 0.8, ey = e.y + (e.vy || 0) * tf * 0.8;
      const ang = Math.atan2(ey - me.y, ex - me.x);
      // 有队友挡在同一条枪线上就降权：把有限的 raycast 预算让给真正能打的角
      let blocked = 0;
      for (let j = 0; j < allies.length; j++) {
        const a = allies[j];
        const da = Math.sqrt(d2(me.x, me.y, a.x, a.y));
        if (da < L - tankR && Math.abs(wrap(angTo(me, a) - ang)) < 0.17) blocked++;
      }
      cands.push({ ang: ang, pri: 100 - blocked * 45 - L / (cell * 10) * 12 + (e.hasShield ? -4 : 4) });
    }
    // 12b. 弹墙反弹候选：每 5 帧才扫一次，其余帧复用缓存角
    mem.tick = (mem.tick || 0) + 1;
    if (!bestAim && mem.tick % 5 === 0) {
      const ne = nearestEnemy(me);
      if (ne) {
        const base = angTo(me, ne);
        const offs = [0.35, -0.35, 0.7, -0.7, 1.1, -1.1];
        for (let i = 0; i < offs.length; i++) cands.push({ ang: base + offs[i], pri: 30 - i * 2 });
      }
    }
    if (bestAim) cands.unshift({ ang: bestAim.ang, pri: 200 });
    cands.sort(function (a, b) { return b.pri - a.pri; });
    let bestEv = null, sawAllyBlock = false;
    const tryN = Math.min(cands.length, 4);
    for (let i = 0; i < tryN; i++) {
      const ang = cands[i].ang;
      const ev = evalRay(ang);
      if (ev && ev.allyBlocked) sawAllyBlock = true;
      if (!ev || !ev.safe || splashBlock(ang)) continue;
      let sc = ev.score;
      if (best && ev.hitEnemy && ev.hitEnemy.id === best.targetId) sc += 12;   // 集火加成
      if (!bestEv || sc > bestEv.sc) bestEv = { ev: ev, sc: sc };
      if (rayBudget <= 0) break;
    }
    if (bestEv && bestEv.ev.hitEnemy) {
      bestAim = { t: now, ang: bestEv.ev.ang, sc: bestEv.sc };
      mem.bestAim = bestAim;
      // 12c. 阈值：独苗从紧、有队友盾兜底/优势时放宽；"反弹自杀"永远一票否决
      let threshold = lastStand ? 56 : 44;
      threshold -= riskTolerance * 30;
      if (advantage > 0) threshold -= 4;
      if (best.mode === 'trade' && !lastStand) threshold -= 12;   // 允许 1换2 的高风险对射
      if (bestEv.sc >= threshold && Math.abs(wrap(me.angle - bestEv.ev.ang)) < 0.34) fire = true;
    } else mem.bestAim = null;
    // 12c2. 枪线长期被队友挡住 → 记下来，下一帧走位主动让开射界
    if (sawAllyBlock && !fire) {
      const g = mem.giveWay;
      if (!g || now - g.at > 0.7) mem.giveWay = { at: now, side: g ? -g.side : 1 };
    } else if (fire) mem.giveWay = null;
  }
  // 12d. 有好射击窗口时，把"炮口朝向"融进导航角，边走边瞄
  if (bestAim && !escaping && !urgentDodge) {
    const blend = clamp((bestAim.sc - 35) / 45, 0.15, 0.7);
    navAng += wrap(bestAim.ang - navAng) * blend;
    const diff2 = wrap(navAng - me.angle);
    turn = clamp(diff2 / Math.max(0.18, turnK * 0.25), -1, 1);
    if (Math.abs(diff2) > 2.35) { move = -1; }
  }

  /* ===== 13. 输出：radio 最多 3 条，且"协商回复"优先于"主动提议" ===== */
  if (radioOut.length > 3) {
    radioOut.sort(function (a, b) {
      const pa = a.replyTo !== undefined && a.replyTo !== null ? 0 : 1;
      const pb = b.replyTo !== undefined && b.replyTo !== null ? 0 : 1;
      return pa - pb;
    });
  }
  return {
    move: move === 0 ? 1 : clamp(move, -1, 1),
    turn: clamp(turn, -1, 1),
    fire: !!fire,
    transferTo: transferTo,
    useShield: !!useShield,
    radio: radioOut.length === 0 ? null : (radioOut.length === 1 ? radioOut[0] : radioOut.slice(0, 3))
  };
}
