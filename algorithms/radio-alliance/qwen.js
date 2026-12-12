function decide(state) {
  'use strict';
  /* ══════════════════════════════════════════════════════════════════
     TANK ARENA · 联盟团队模式 —— 顶层决策引擎
     设计要点（60Hz / 单帧 < 0.4ms 预算）：
     · 每帧轻量层：弹道威胁预测闪避、防卡死/防转圈、开火安全审计、frag 引爆
     · 0.12s 节流战略层：全联盟期望收益评估(0~100) + 加密电台双向协商闭环
     · findPath / raycast 严格限频缓存；所有几何参数动态读自 state
     ══════════════════════════════════════════════════════════════════ */
  const me = state.me, C = state.constants, M = state.maze, H = state.helpers;
  const t = state.time, mem = state.memory;
  const allies = state.allies || [], enemies = state.enemies || [];
  const bullets = state.bullets || [], powerups = state.powerups || [];
  const CELL = M.cellSize, TR = C.tankRadius, BR = C.bulletRadius;
  const SPD = C.tankSpeed || 120, BSPD = C.bulletSpeed || 300;
  const PI = Math.PI, TAU = PI * 2;
  const BX0 = M.pad + TR + 2, BY0 = M.pad + TR + 2;
  const BX1 = M.width - M.pad - TR - 2, BY1 = M.height - M.pad - TR - 2;

  /* ── 0. 跨帧持久化内存 ── */
  if (!mem.__init) {
    mem.__init = true;
    mem.plan = null; mem.planAt = -9; mem.planUtil = -1;
    mem.path = null; mem.pathIdx = 0; mem.pathGoal = null; mem.pathAt = -9;
    mem.chk = { x: me.x, y: me.y, at: t, spin: 0, lastAngle: me.angle };
    mem.revUntil = -9; mem.revTurn = 0.8; mem.escapes = 0; mem.lastMove = 1;
    mem.orbitSign = Math.random() < 0.5 ? 1 : -1; mem.orbitFlip = -9;
    mem.bounceAt = -9; mem.bounceAngle = null;
    mem.radio = {
      seq: 0, sentAt: -9, proposal: null, pendingProp: null,
      lastPropKey: '', lastPropAt: -9, lastInfoKey: '',
      partnerPos: null, partnerUntil: -9,
      shieldEta: -9, rescuedBy: -9, decoyAlly: -9, replied: {}
    };
  }
  const R = mem.radio;
  const out = { move: 0, turn: 0, fire: false, transferTo: null, useShield: false, radio: null };
  const outbox = [];

  /* ── 1. 数学 / 几何工具 ── */
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const d2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
  const dist = (a, b) => Math.sqrt(d2(a.x, a.y, b.x, b.y));
  const angTo = (x, y) => Math.atan2(y - me.y, x - me.x);
  const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; };
  const clampPt = p => ({ x: clamp(p.x, BX0, BX1), y: clamp(p.y, BY0, BY1) });
  function segHit(s, px, py) {
    const dx = s.x2 - s.x1, dy = s.y2 - s.y1, L2 = dx * dx + dy * dy;
    let u = L2 > 0 ? ((px - s.x1) * dx + (py - s.y1) * dy) / L2 : 0;
    u = clamp(u, 0, 1);
    return { d: Math.sqrt(d2(s.x1 + dx * u, s.y1 + dy * u, px, py)), u: u };
  }
  function countWithin(list, x, y, r) {
    let n = 0; const r2 = r * r;
    for (let i = 0; i < list.length; i++) if (d2(list[i].x, list[i].y, x, y) < r2) n++;
    return n;
  }
  function nearestEnemyTo(p) {
    let best = null, bd = Infinity;
    for (const e of enemies) { const dd = d2(e.x, e.y, p.x, p.y); if (dd < bd) { bd = dd; best = e; } }
    return best;
  }
  function findTank(id) {
    for (const e of enemies) if (e.id === id) return e;
    for (const a of allies) if (a.id === id) return a;
    return null;
  }
  function flankPt(e, side) {
    const dx = e.x - me.x, dy = e.y - me.y, L = Math.sqrt(dx * dx + dy * dy) || 1;
    return clampPt({ x: e.x + (-dy / L) * side * CELL * 1.6, y: e.y + (dx / L) * side * CELL * 1.6 });
  }
  function send(msg) { if (outbox.length < 3) outbox.push(msg); }

  /* ── 2. 弹道威胁预测（含友军流弹与自弹反弹，相对运动最近点法） ── */
  function threatAt(x, y, vx, vy, horizon) {
    let best = null, bs = 0;
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      const rx = b.x - x, ry = b.y - y;
      const bvx = b.vx - vx, bvy = b.vy - vy;
      const v2 = bvx * bvx + bvy * bvy;
      if (v2 < 1) continue;
      const tc = -(rx * bvx + ry * bvy) / v2;           // 最近接近时刻
      if (tc < 0 || tc > horizon) continue;
      const cx = rx + bvx * tc, cy = ry + bvy * tc;
      const miss2 = cx * cx + cy * cy;
      const rr = TR + (b.radius || BR) + 9;
      if (miss2 < rr * rr) {
        const s = (1 - tc / horizon) * (1 - Math.sqrt(miss2) / rr);
        if (s > bs) { bs = s; best = { score: s, b: b, tc: tc }; }
      }
    }
    return best;
  }

  /* ── 3. 开火安全审计：友军误伤 / 反弹自杀 / 贴墙盲射 全链路 raycast ── */
  function shotSafe(angle, opts) {
    const w = me.powerup;
    const segs = H.raycast(me.x, me.y, angle, w === 'laser' ? 0 : 3, 900);
    if (!segs || !segs.length) return false;
    const allyR = TR + BR + (w === 'shotgun' ? 20 : w === 'gatling' ? 12 : 6);
    let acc = 0, enemyAt = Infinity, firstLen = Infinity;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const sl = Math.sqrt(d2(s.x1, s.y1, s.x2, s.y2));
      if (i === 0) firstLen = sl;
      for (const e of enemies) {                        // 先记录敌方命中里程
        const h = segHit(s, e.x, e.y);
        if (h.d < TR + BR + 4) { const at = acc + h.u * sl; if (at < enemyAt) enemyAt = at; }
      }
      if (!opts.sacrifice || w === 'laser') {           // 友军误伤：激光穿透一律否决
        for (const a of allies) {
          const h = segHit(s, a.x, a.y);
          if (h.d < allyR) {
            const at = acc + h.u * sl;
            if (w === 'laser' || at < enemyAt) return false;
          }
        }
      }
      if ((s.bounceIndex || 0) >= 1 && !opts.sacrifice) { // 反弹段扫到自己 → 否决
        const h = segHit(s, me.x, me.y);
        if (h.d < TR + BR + 10) {
          const at = acc + h.u * sl;
          if (at > TR * 1.5 && at < enemyAt) return false;
        }
      }
      acc += sl;
    }
    if (firstLen < TR * 2.6 && enemyAt > firstLen) return false; // 贴墙正射 = 自杀
    if (enemyAt < Infinity) return true;
    return !!opts.suppress && me.ammo >= (C.maxAmmo || 5) * 0.6 && firstLen > CELL * 1.5;
  }

  /* ── 4. 战略层：联盟期望收益最大化（0~100 效用引擎） ── */
  function buildPlan() {
    const teamN = 1 + allies.length, foeN = enemies.length, adv = teamN - foeN;
    const timeLeft = (state.timeLimit || 300) - t;
    const cands = [];
    const add = (intent, util, targetId, goal, extra) => {
      if (util > 0) cands.push(Object.assign(
        { intent: intent, utility: clamp(util, 0, 100), targetId: targetId || null, goal: goal || null },
        extra || {}));
    };
    // 非语言预判带来的激进加成：队友捡盾兜底 / 队友驰援我 / 队友牵制中
    const aggr = (t - R.shieldEta < 3 && !me.hasShield ? 10 : 0)
               + (t - R.rescuedBy < 3 ? 6 : 0) + (t - R.decoyAlly < 3 ? 6 : 0);

    /* A. 终局斩首：敌仅剩 1 辆且我有队友 → 换掉它联盟即胜，敢死！ */
    if (foeN === 1 && allies.length >= 1) {
      const e = enemies[0];
      add('SACRIFICE', 96 - dist(me, e) / CELL * 2, e.id, { x: e.x, y: e.y },
        { sacrifice: true, range: CELL * 0.9 });
    }
    if (allies.length >= 1) {
      for (const e of enemies) {
        const dMe = dist(me, e);
        /* B. 1 换 2 集群兑子 */
        let n = 0, soft = 0;
        for (const o of enemies)
          if (d2(e.x, e.y, o.x, o.y) < CELL * 1.35 * CELL * 1.35) { n++; if (!o.hasShield) soft++; }
        if (n >= 2 && dMe < CELL * 3.5 &&
            (me.powerup === 'frag' || me.powerup === 'shotgun' || me.hasShield || soft >= 2)) {
          add('SACRIFICE', 88 + n * 3 - dMe / CELL * 2, e.id, { x: e.x, y: e.y },
            { sacrifice: true, range: CELL * 0.8 });
        }
        /* C. 人数不亏时兑掉敌方核心重火力 */
        const core = e.powerup === 'laser' || e.powerup === 'gatling' || e.powerup === 'missile';
        if (core && adv >= 0 && dMe < CELL * 2.6 && (me.hasShield || !e.hasShield)) {
          add('SACRIFICE', 79 - dMe / CELL * 2 + (timeLeft < 45 ? 6 : 0), e.id,
            { x: e.x, y: e.y }, { sacrifice: true, range: CELL * 1.0 });
        }
      }
      /* D. 有盾肉身挡枪：拦截即将命中无盾队友的致命弹道 */
      for (const a of allies) {
        if (a.hasShield || !me.hasShield) continue;
        const dg = threatAt(a.x, a.y, a.vx || 0, a.vy || 0, 0.55);
        if (dg && dg.score > 0.34) {
          const b = dg.b, L = Math.sqrt(d2(b.x, b.y, a.x, a.y)) || 1;
          const ix = a.x + (b.x - a.x) / L * (TR * 2 + 8);
          const iy = a.y + (b.y - a.y) / L * (TR * 2 + 8);
          if (Math.sqrt(d2(me.x, me.y, ix, iy)) / SPD < dg.tc + 0.12)
            add('RESCUE_ALLY', 85, a.id, clampPt({ x: ix, y: iy }), { block: true });
        }
      }
    }
    /* E. 紧急驰援：队友无盾 / 高威胁 / 空弹 / 被围 → 侧击压迫者 */
    for (const a of allies) {
      const near = countWithin(enemies, a.x, a.y, 260);
      const distress = (a.hasShield ? 0 : 26) + (a.threatLevel || 0) * 32
                     + (a.ammo === 0 ? 14 : 0) + near * 11;
      if (distress > 30) {
        const dMe = dist(me, a);
        let goal = { x: a.x, y: a.y }, tid = a.id;
        const press = nearestEnemyTo(a);
        if (press && d2(press.x, press.y, a.x, a.y) < 260 * 260) {
          const L = dist(me, press) || 1;
          goal = { x: press.x + (me.x - press.x) / L * CELL * 1.7,
                   y: press.y + (me.y - press.y) / L * CELL * 1.7 };
          tid = press.id;
        }
        add('RESCUE_ALLY', 34 + distress - dMe / CELL * 4 + (me.hasShield ? 8 : 0) + aggr,
          tid, clampPt(goal), { rescueAlly: a.id, range: CELL * 2 });
      }
    }
    /* F. 抢道具 + 隔空秒传：与敌军赛跑，评估传给更优射手 */
    for (const p of powerups) {
      const dMe = dist(me, p);
      if (dMe > CELL * 6) continue;
      let dFoe = Infinity; for (const e of enemies) dFoe = Math.min(dFoe, dist(e, p));
      let dAlly = Infinity, nearAlly = null;
      for (const a of allies) { const dd = dist(a, p); if (dd < dAlly) { dAlly = dd; nearAlly = a; } }
      if (nearAlly && dAlly < dMe * 0.6 && dAlly < dFoe) continue;   // 队友更顺路，让他捡
      const race = clamp((dFoe - dMe) / CELL, -3, 3);
      let base, recipient = null;
      if (p.type === 'shield') {
        let needy = null, ns = 0;
        for (const a of allies) if (!a.hasShield) {
          const s = (a.threatLevel || 0) * 40 + countWithin(enemies, a.x, a.y, 260) * 15;
          if (s > ns) { ns = s; needy = a; }
        }
        base = 44 + (needy ? 14 + ns * 0.2 : 0) + (me.hasShield ? -16 : 8);
        recipient = needy;
      } else {
        const wv = { laser: 16, missile: 14, gatling: 12, shotgun: 9, frag: 9 }[p.type] || 8;
        let shooter = null, ss = me.offenseScore || 0;
        for (const a of allies)
          if (!a.powerup && (a.offenseScore || 0) > ss + 12 &&
              countWithin(enemies, a.x, a.y, CELL * 3) >= 1) { ss = a.offenseScore; shooter = a; }
        base = 38 + wv + (shooter ? 8 : 0);
        recipient = shooter;
      }
      add('PICKUP_PASS', base + race * 7 - dMe / CELL * 3, null, { x: p.x, y: p.y },
        { itemType: p.type, recipient: recipient ? recipient.id : null, px: p.x, py: p.y });
    }
    /* G. 进攻：集火 / 双路夹击 / 残局绝杀 */
    const solo = allies.length === 0;
    if (t - mem.orbitFlip > 3.2) { mem.orbitSign *= -1; mem.orbitFlip = t; }
    for (const e of enemies) {
      const dMe = dist(me, e);
      let iso = Infinity;
      for (const o of enemies) if (o !== e) iso = Math.min(iso, dist(o, e));
      const core = e.powerup === 'laser' || e.powerup === 'gatling' || e.powerup === 'missile';
      const vuln = (e.hasShield ? 0 : 24) + (e.ammo === 0 ? 14 : 0)
                 + (iso > CELL * 2.5 ? 12 : 0) + (core ? 8 : 0);
      const los = H.hasLineOfSight(me.x, me.y, e.x, e.y);
      if (solo) {
        /* 独苗残局：严禁换命！只拉扯落单弱敌，几何弹墙分割击破 */
        const util = 40 + vuln + (iso > CELL * 2.5 ? 14 : -10) - dMe / CELL * 2
                   + (me.hasShield ? 6 : -6);
        const ang = Math.atan2(me.y - e.y, me.x - e.x) + mem.orbitSign * 0.55;
        add('SOLO_ENDGAME', util, e.id,
          clampPt({ x: e.x + Math.cos(ang) * CELL * 2.6, y: e.y + Math.sin(ang) * CELL * 2.6 }),
          { cautious: true, range: CELL * 2.6 });
      } else {
        let util = 34 + vuln - dMe / CELL * 3 + (los ? 8 : 0) + (adv > 0 ? 10 : 0) + aggr;
        if (timeLeft < 45) util += adv > 0 ? 14 : 8;   // 临近作废：优势加速收官，劣势搏杀
        let partner = null, pd = Infinity;
        for (const a of allies) { const dd = dist(a, e); if (dd < pd) { pd = dd; partner = a; } }
        let intent = 'FOCUS_FIRE', goal;
        if (partner && pd < CELL * 5) {
          intent = 'PINCER_ATTACK'; util += 10;
          let side = String(me.id) < String(partner.id) ? 1 : -1;   // 无通信时的确定性分边
          if (R.partnerPos && t < R.partnerUntil) {                 // 已协商：走队友对侧
            const g1 = flankPt(e, 1), g2 = flankPt(e, -1);
            side = d2(g1.x, g1.y, R.partnerPos.x, R.partnerPos.y) >
                   d2(g2.x, g2.y, R.partnerPos.x, R.partnerPos.y) ? 1 : -1;
          }
          goal = flankPt(e, side);
        } else {
          const L = dMe || 1;
          goal = clampPt({ x: e.x + (me.x - e.x) / L * CELL * 1.8,
                           y: e.y + (me.y - e.y) / L * CELL * 1.8 });
        }
        add(intent, util, e.id, goal,
          { partner: partner ? partner.id : null, range: adv > 0 ? CELL * 1.8 : CELL * 2.3 });
      }
    }
    /* H. 逆风牵制：人少时主动吸火力，为队友创造窗口 */
    if (adv < 0 && !solo && foeN > 0) {
      let cx = 0, cy = 0;
      for (const e of enemies) { cx += e.x; cy += e.y; }
      cx /= foeN; cy /= foeN;
      const L = Math.sqrt(d2(me.x, me.y, cx, cy)) || 1;
      add('DECOY_HOLD',
        42 + Math.min(countWithin(enemies, me.x, me.y, CELL * 4), 3) * 7 + (me.hasShield ? 8 : 0),
        null, clampPt({ x: me.x + (me.x - cx) / L * CELL * 2.2, y: me.y + (me.y - cy) / L * CELL * 2.2 }),
        { range: CELL * 2.5 });
    }
    /* I. 独苗且多敌无盾：先拉扯分割敌群 */
    if (solo && foeN >= 2 && !me.hasShield) {
      let cx = 0, cy = 0;
      for (const e of enemies) { cx += e.x; cy += e.y; }
      cx /= foeN; cy /= foeN;
      const L = Math.sqrt(d2(me.x, me.y, cx, cy)) || 1;
      add('SOLO_ENDGAME', 56, null,
        clampPt({ x: me.x + (me.x - cx) / L * CELL * 2.4, y: me.y + (me.y - cy) / L * CELL * 2.4 }),
        { cautious: true, split: true, range: CELL * 3 });
    }
    if (!cands.length)
      add('HUNT', 20, enemies[0] ? enemies[0].id : null,
        enemies[0] ? { x: enemies[0].x, y: enemies[0].y } : { x: M.width / 2, y: M.height / 2 },
        { range: CELL * 2 });
    cands.sort((a, b) => b.utility - a.utility);
    return cands;
  }

  /* ── 5. 加密电台：PROPOSE → ACCEPT / COUNTER → 动态共识 ── */
  function syncMyLast() {
    const ml = state.teamRadio && state.teamRadio.myLast;
    if (R.pendingProp && ml && ml.intent === R.pendingProp.intent &&
        ml.targetId === R.pendingProp.targetId) {
      R.proposal = { seq: ml.seq, at: R.pendingProp.at, intent: ml.intent, targetId: ml.targetId };
      R.pendingProp = null;
    }
  }
  function planFromMsg(msg) {
    const e = msg.targetId ? enemies.find(x => x.id === msg.targetId) : null;
    const a = msg.targetId ? allies.find(x => x.id === msg.targetId) : null;
    let goal = msg.pos ? clampPt(msg.pos) : null;
    if (msg.intent === 'PINCER_ATTACK' && e) {
      const g1 = flankPt(e, 1), g2 = flankPt(e, -1);
      goal = msg.pos
        ? (d2(g1.x, g1.y, msg.pos.x, msg.pos.y) > d2(g2.x, g2.y, msg.pos.x, msg.pos.y) ? g1 : g2)
        : g1;
    } else if (e) goal = goal || { x: e.x, y: e.y };
    else if (a) goal = goal || { x: a.x, y: a.y };
    if (!goal) return null;
    return { intent: msg.intent || 'FOCUS_FIRE', utility: clamp(msg.utility || 50, 0, 100),
             targetId: msg.targetId || null, goal: goal, range: CELL * 2, partner: msg.fromId };
  }
  function handleRadio(best) {
    const inbox = (state.teamRadio && state.teamRadio.messages) || [];
    let adopted = null;
    for (const msg of inbox) {
      if (!msg || msg.seq <= R.seq) continue;
      R.seq = msg.seq;
      if (msg.fromId === me.id) continue;
      const forMe = msg.to === 'all' || msg.to === me.id ||
        (Array.isArray(msg.to) && msg.to.indexOf(me.id) >= 0);
      if (!forMe || R.replied[msg.seq]) continue;
      if (msg.decision === 'PROPOSE' &&
          (msg.intent === 'PINCER_ATTACK' || msg.intent === 'FOCUS_FIRE' || msg.intent === 'RESCUE_ALLY')) {
        if ((msg.utility || 0) + 8 >= best.utility) {          // 认同：采纳并配合
          const p = planFromMsg(msg);
          if (p) {
            adopted = p; R.replied[msg.seq] = 1;
            send({ to: msg.fromId, intent: p.intent, decision: 'ACCEPT', replyTo: msg.seq,
                   targetId: p.targetId, pos: p.goal, utility: Math.round(best.utility) });
          }
        } else {                                             // 有更高收益：反建议
          R.replied[msg.seq] = 1;
          send({ to: msg.fromId, intent: best.intent, decision: 'COUNTER', replyTo: msg.seq,
                 targetId: best.targetId, pos: best.goal, utility: Math.round(best.utility),
                 itemType: best.itemType || undefined });
        }
      } else if (msg.decision === 'COUNTER' && R.proposal && msg.replyTo === R.proposal.seq) {
        if ((msg.utility || 0) > best.utility + 5) {         // 队友方案更优：立即转向配合
          const p = planFromMsg(msg);
          if (p) {
            adopted = p; R.replied[msg.seq] = 1;
            send({ to: msg.fromId, intent: p.intent, decision: 'ACCEPT', replyTo: msg.seq,
                   targetId: p.targetId, pos: p.goal, utility: Math.round(msg.utility) });
          }
        } else if ((me.threatLevel || 0) > 0.6) {            // 我被缠住：原地牵制掩护队友
          R.replied[msg.seq] = 1;
          send({ to: msg.fromId, intent: 'DECOY_HOLD', decision: 'PROPOSE',
                 pos: { x: me.x, y: me.y }, utility: 40, note: '我被缠住，你执行高收益计划' });
        }
        R.proposal = null;
      } else if (msg.decision === 'ACCEPT' && R.proposal && msg.replyTo === R.proposal.seq) {
        R.partnerPos = msg.pos || null; R.partnerUntil = t + 2.5; R.proposal = null;
      } else {                                               // 情报类电报
        if (msg.intent === 'GOING_SHIELD_PASS' && !me.hasShield &&
            (!msg.targetId || msg.targetId === me.id)) R.shieldEta = t;
        if (msg.intent === 'RESCUE_ALLY' && msg.targetId === me.id) R.rescuedBy = t;
        if (msg.intent === 'DECOY_HOLD') R.decoyAlly = t;
      }
    }
    if (adopted && allies.length === 0 && adopted.intent === 'SACRIFICE') adopted = null;
    return adopted;
  }

  /* ── 6. 执行层：导航 / 战斗微操 / 闪避 / 防卡死 ── */
  function steer(px, py) {
    const aim = angTo(px, py), diff = angDiff(aim, me.angle), ad = Math.abs(diff);
    if (ad > 2.35) {   // 目标在正后方：倒车转向，杜绝原地画圈
      out.move = -1;
      out.turn = clamp(angDiff(aim + PI, me.angle) * 2.6, -1, 1);
    } else {
      out.move = ad > 1.05 ? 0.3 : 1;
      out.turn = clamp(diff * 2.6, -1, 1);
    }
  }
  function navigate(goal) {
    if (H.hasLineOfSight(me.x, me.y, goal.x, goal.y)) { steer(goal.x, goal.y); return; }
    const stale = !mem.path || mem.pathIdx >= mem.path.length || t - mem.pathAt > 1.1 ||
      !mem.pathGoal || d2(goal.x, goal.y, mem.pathGoal.x, mem.pathGoal.y) > CELL * 0.6 * CELL * 0.6;
    if (stale) {
      mem.path = H.findPath(me.x, me.y, goal.x, goal.y) || null;
      mem.pathIdx = 0; mem.pathGoal = { x: goal.x, y: goal.y }; mem.pathAt = t;
    }
    let wp = null;
    if (mem.path) {
      while (mem.pathIdx < mem.path.length &&
             d2(me.x, me.y, mem.path[mem.pathIdx].x, mem.path[mem.pathIdx].y) < CELL * 0.32 * CELL * 0.32)
        mem.pathIdx++;
      if (mem.pathIdx < mem.path.length) wp = mem.path[mem.pathIdx];
    }
    if (wp) steer(wp.x, wp.y); else steer(goal.x, goal.y);
  }
  function combat(target, range, opts) {
    const d = dist(me, target);
    const lead = clamp(d / BSPD, 0, 0.5);                    // 提前量预判
    const ax = target.x + (target.vx || 0) * lead, ay = target.y + (target.vy || 0) * lead;
    const diff = angDiff(angTo(ax, ay), me.angle), ad = Math.abs(diff);
    out.turn = clamp(diff * 3, -1, 1);
    if (opts.sacrifice) out.move = ad < 1.3 ? 1 : 0.35;      // 敢死突脸
    else if (d > range * 1.15) out.move = ad < 1.2 ? 1 : 0.35;
    else if (d < range * 0.72) out.move = -0.85;             // 保持射程
    else out.move = Math.sin(t * 1.9 + me.x * 0.01) > 0 ? 0.4 : -0.4;  // 蛇形机动，绝不发呆
    out.fire = false;
    if (me.cooldown <= 0 && me.ammo > 0) {
      const w = me.powerup;
      const maxR = w === 'shotgun' ? CELL * 2.2 : w === 'frag' ? CELL * 2.0 : CELL * 7.5;
      const tol = Math.max(Math.atan2(TR * 0.85, Math.max(d, 1)),
        w === 'gatling' ? 0.13 : w === 'missile' ? 0.2 : w === 'shotgun' ? 0.18 : 0.055);
      if (ad <= tol && d <= maxR &&
          (w === 'missile' || opts.sacrifice || H.hasLineOfSight(me.x, me.y, target.x, target.y)))
        out.fire = shotSafe(me.angle, opts);
    }
  }
  function updateStuck() {
    const chk = mem.chk;
    chk.spin += Math.abs(angDiff(me.angle, chk.lastAngle));
    chk.lastAngle = me.angle;
    if (t - chk.at >= 0.6) {
      const disp = Math.sqrt(d2(me.x, me.y, chk.x, chk.y));
      if ((disp < 14 || chk.spin > 5.5) && Math.abs(mem.lastMove) > 0.2 && t > mem.revUntil) {
        mem.escapes++;
        mem.revUntil = t + 0.4 + (mem.escapes % 3) * 0.12;   // 倒车脱困
        mem.revTurn = mem.escapes % 2 ? 0.8 : -0.8;
        mem.path = null;
        if (mem.escapes >= 3) { mem.planAt = -9; mem.escapes = 0; }  // 连续卡死 → 换目标
      } else if (disp >= 14) mem.escapes = 0;
      chk.x = me.x; chk.y = me.y; chk.at = t; chk.spin = 0;
    }
  }
  function bounceSearch(target) {                            // 残局几何弹墙冷枪（限频）
    mem.bounceAt = t; mem.bounceAngle = null;
    const base = angTo(target.x, target.y);
    for (let k = -2; k <= 2; k++) {
      if (k === 0) continue;
      const a = base + k * 0.5;
      const segs = H.raycast(me.x, me.y, a, 1, CELL * 5.5);
      if (!segs || segs.length < 2) continue;
      let acc = 0, hitE = false, selfHit = false;
      for (const s of segs) {
        const sl = Math.sqrt(d2(s.x1, s.y1, s.x2, s.y2));
        if ((s.bounceIndex || 0) >= 1) {
          for (const e of enemies) if (segHit(s, e.x, e.y).d < TR + BR + 6) hitE = true;
          const h = segHit(s, me.x, me.y);
          if (h.d < TR + BR + 12 && acc + h.u * sl > TR * 1.5) selfHit = true;
        }
        acc += sl;
      }
      if (hitE && !selfHit) { mem.bounceAngle = a; break; }
    }
  }
  function planValid(p) {
    if (!p) return false;
    if (p.targetId && !findTank(p.targetId)) return false;
    if (p.itemType) {
      let ok = false;
      for (const q of powerups)
        if (q.type === p.itemType && d2(q.x, q.y, p.px, p.py) < 100) { ok = true; break; }
      if (!ok) return false;
    }
    return true;
  }
  const samePlan = (c, p) => c.intent === p.intent && c.targetId === p.targetId &&
    (c.itemType || null) === (p.itemType || null) &&
    (!c.itemType || d2(c.px, c.py, p.px, p.py) < 100);

  /* ══════════════ 主流程 ══════════════ */
  syncMyLast();
  updateStuck();

  /* 战略层（0.12s 节流 + 计划失效即时重算） */
  if (!planValid(mem.plan) || t - mem.planAt > 0.12) {
    const cands = buildPlan();
    const best = cands[0];
    const adopted = allies.length ? handleRadio(best) : null;
    let chosen = adopted || best;
    if (!adopted && mem.plan && planValid(mem.plan) && t - mem.planAt < 2.5 &&
        !samePlan(best, mem.plan)) {
      const cur = cands.find(c => samePlan(c, mem.plan));
      if (cur && best.utility < cur.utility + 8) chosen = cur;   // 迟滞防抖：收益差<8不换目标
    }
    mem.plan = chosen; mem.planUtil = chosen.utility; mem.planAt = t;

    /* 非语言预判：有队友正冲向更近的 shield 道具 → 预判秒传兜底，敢打激进 */
    if (!me.hasShield) {
      for (const p of powerups) if (p.type === 'shield') {
        for (const a of allies) {
          const dd = dist(a, p);
          if (dd > CELL * 3) continue;
          const vx = a.vx || 0, vy = a.vy || 0, sp = Math.sqrt(vx * vx + vy * vy);
          if (sp < SPD * 0.4) continue;
          const dot = ((p.x - a.x) * vx + (p.y - a.y) * vy) / (dd * sp);
          let foeCloser = false;
          for (const e of enemies) if (dist(e, p) < dd * 0.8) { foeCloser = true; break; }
          if (dot > 0.75 && !foeCloser) R.shieldEta = t;
        }
      }
    }
    /* 发起协商 / 情报广播（限频去重） */
    const plan = mem.plan;
    if (allies.length && (plan.intent === 'PINCER_ATTACK' || plan.intent === 'FOCUS_FIRE') &&
        plan.targetId) {
      const key = plan.intent + ':' + plan.targetId;
      if ((R.lastPropKey !== key || t - R.lastPropAt > 2.4) && t - R.sentAt > 0.3 &&
          (!R.proposal || t - R.proposal.at > 1.6)) {
        const tgt = findTank(plan.targetId);
        const partner = plan.partner ||
          (allies.length ? allies.reduce((a, b) => dist(a, tgt) < dist(b, tgt) ? a : b) : null);
        if (partner) {
          send({ to: partner.id || partner, intent: plan.intent, decision: 'PROPOSE',
                 targetId: plan.targetId, pos: plan.goal, utility: Math.round(plan.utility),
                 eta: +(dist(me, tgt) / SPD).toFixed(2) });
          R.pendingProp = { intent: plan.intent, targetId: plan.targetId, at: t };
          R.lastPropKey = key; R.lastPropAt = t; R.sentAt = t;
        }
      }
    }
    if (plan.intent === 'PICKUP_PASS' && plan.recipient) {
      const key = plan.itemType + ':' + plan.recipient;
      if (R.lastInfoKey !== key && t - R.sentAt > 0.3) {
        send({ to: plan.recipient,
               intent: plan.itemType === 'shield' ? 'GOING_SHIELD_PASS' : 'PICKUP_PASS',
               decision: 'PROPOSE', itemType: plan.itemType, targetId: plan.recipient,
               pos: { x: plan.px, y: plan.py }, utility: Math.round(plan.utility),
               eta: +(Math.sqrt(d2(me.x, me.y, plan.px, plan.py)) / SPD).toFixed(2) });
        R.lastInfoKey = key; R.sentAt = t;
      }
    } else if (plan.intent !== 'PICKUP_PASS') R.lastInfoKey = '';
  }

  const plan = mem.plan;
  const target = plan && plan.targetId ? findTank(plan.targetId) : null;
  const targetIsEnemy = target && enemies.indexOf(target) >= 0;

  /* 我的 frag 炸弹在场检测（再次 fire = 遥控引爆） */
  let myFrag = null;
  for (const b of bullets) if (b.ownerId === me.id && b.type === 'frag') { myFrag = b; break; }

  /* 执行层 */
  if (t < mem.revUntil) {                                    // 防卡死倒车窗口
    out.move = -1; out.turn = mem.revTurn;
  } else if (!enemies.length) {                              // 已获胜：安全巡航
    out.move = 1; out.turn = Math.sin(t * 0.7) * 0.3;
  } else if (plan) {
    switch (plan.intent) {
      case 'SACRIFICE':
        if (targetIsEnemy) {
          if (H.hasLineOfSight(me.x, me.y, target.x, target.y) && dist(me, target) < CELL * 2.5)
            combat(target, plan.range || CELL * 0.9, { sacrifice: true });
          else navigate({ x: target.x, y: target.y });
        }
        break;
      case 'RESCUE_ALLY':
        if (plan.block) navigate(plan.goal);                 // 全速卡位挡枪
        else if (targetIsEnemy && H.hasLineOfSight(me.x, me.y, target.x, target.y) &&
                 dist(me, target) < CELL * 4.5)
          combat(target, CELL * 2, {});
        else navigate(plan.goal);
        break;
      case 'PICKUP_PASS': {
        const e = nearestEnemyTo(me);
        if (e && dist(me, e) < CELL * 1.4 && H.hasLineOfSight(me.x, me.y, e.x, e.y))
          combat(e, CELL * 1.6, {});                         // 贴脸自保
        else navigate(plan.goal);
        break;
      }
      case 'PINCER_ATTACK': case 'FOCUS_FIRE': case 'HUNT':
        if (targetIsEnemy && H.hasLineOfSight(me.x, me.y, target.x, target.y) &&
            dist(me, target) < CELL * 6)
          combat(target, plan.range || CELL * 2, {});
        else if (target) navigate(plan.goal || { x: target.x, y: target.y });
        else navigate(plan.goal || { x: M.width / 2, y: M.height / 2 });
        break;
      case 'DECOY_HOLD': {
        const e = nearestEnemyTo(me);
        if (e && H.hasLineOfSight(me.x, me.y, e.x, e.y) && dist(me, e) < CELL * 5)
          combat(e, CELL * 2.6, { suppress: true });         // 走廊弹墙封路牵制
        else navigate(plan.goal);
        break;
      }
      case 'SOLO_ENDGAME': {
        if (plan.split || !targetIsEnemy) { navigate(plan.goal); break; }
        const d = dist(me, target);
        const los = H.hasLineOfSight(me.x, me.y, target.x, target.y);
        const aimedAtMe = Math.abs(angDiff(
          Math.atan2(me.y - target.y, me.x - target.x), target.angle || 0)) < 0.25;
        if (!me.hasShield && los && d < CELL * 1.7 && aimedAtMe) {
          const L = d || 1;                                  // 无盾被炮口锁定：立刻脱离
          navigate(clampPt({ x: me.x + (me.x - target.x) / L * CELL * 2,
                             y: me.y + (me.y - target.y) / L * CELL * 2 }));
        } else if (los && d < CELL * 4.5) {
          combat(target, plan.range || CELL * 2.6, {});
        } else if (!los) {
          if (t - mem.bounceAt > 0.6) bounceSearch(target);  // 找一次反弹几何冷枪
          if (mem.bounceAngle != null) {
            const diff = angDiff(mem.bounceAngle, me.angle);
            if (Math.abs(diff) < 0.06 && me.cooldown <= 0 && me.ammo > 0) {
              out.fire = shotSafe(mem.bounceAngle, {});
              mem.bounceAngle = null;
            } else { out.turn = clamp(diff * 3, -1, 1); out.move = 0.35; }
          } else navigate(plan.goal);
        } else navigate(plan.goal);
        break;
      }
      default: navigate(plan.goal || { x: M.width / 2, y: M.height / 2 });
    }
  }

  /* 紧急闪避（覆盖机动，保留已审计的开火；敢死模式不躲） */
  const dg = threatAt(me.x, me.y, me.vx || 0, me.vy || 0, 0.6);
  if (dg && dg.score > 0.24 && !(plan && plan.sacrifice) && t >= mem.revUntil) {
    const b = dg.b;
    const bv = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
    const px = -b.vy / bv, py = b.vx / bv;
    const side = ((me.x - b.x) * px + (me.y - b.y) * py) >= 0 ? 1 : -1;
    let ex = me.x + px * side * CELL * 0.9, ey = me.y + py * side * CELL * 0.9;
    if (!H.hasLineOfSight(me.x, me.y, ex, ey)) {             // 侧向有墙 → 反向闪
      ex = me.x - px * side * CELL * 0.9; ey = me.y - py * side * CELL * 0.9;
    }
    ex = clamp(ex, BX0, BX1); ey = clamp(ey, BY0, BY1);
    const aim = angTo(ex, ey), diff = angDiff(aim, me.angle);
    if (Math.abs(diff) > 2.0) {
      out.move = -1; out.turn = clamp(angDiff(aim + PI, me.angle) * 3, -1, 1);
    } else { out.move = 1; out.turn = clamp(diff * 3, -1, 1); }
  }

  /* 机会开火：任何机动下炮口恰好对准安全射界内的敌人 */
  if (!out.fire && !myFrag && me.cooldown <= 0 && me.ammo > 0 && enemies.length) {
    const e = nearestEnemyTo(me);
    if (e) {
      const d = dist(me, e);
      if (d < CELL * 4 && H.hasLineOfSight(me.x, me.y, e.x, e.y)) {
        const lead = clamp(d / BSPD, 0, 0.5);
        const ad = Math.abs(angDiff(angTo(e.x + (e.vx || 0) * lead, e.y + (e.vy || 0) * lead), me.angle));
        if (ad < Math.max(0.05, Math.atan2(TR * 0.8, d)))
          out.fire = shotSafe(me.angle, { sacrifice: !!(plan && plan.sacrifice) });
      }
    }
  }

  /* frag 遥控引爆：敌入爆圈且无友军波及（敢死模式除外）才按下 */
  if (myFrag) {
    let want = false;
    if (myFrag.age > 0.3 && me.cooldown <= 0) {
      let foeNear = 0, allyNear = 0;
      for (const e of enemies)
        if (d2(e.x, e.y, myFrag.x, myFrag.y) < CELL * 1.15 * CELL * 1.15) foeNear++;
      for (const a of allies)
        if (d2(a.x, a.y, myFrag.x, myFrag.y) < CELL * 1.3 * CELL * 1.3) allyNear++;
      want = foeNear >= 1 && (allyNear === 0 || (plan && plan.sacrifice));
    }
    out.fire = want;
  }

  /* 护盾秒传 / 自补盾 / 重武器秒传前线射手 */
  if (me.powerup === 'shield') {
    let needy = null, ns = 0.3;
    for (const a of allies) {
      if (a.hasShield) continue;
      const dgA = threatAt(a.x, a.y, a.vx || 0, a.vy || 0, 0.5);
      const s = Math.max(dgA ? dgA.score : 0,
        (a.threatLevel || 0) > 0.7 && countWithin(enemies, a.x, a.y, 260) > 0 ? 0.45 : 0);
      if (s > ns) { ns = s; needy = a; }
    }
    if (needy) out.transferTo = needy.id;                    // 碎盾瞬间秒传救命
    else if (!me.hasShield && ((me.threatLevel || 0) > 0.45 || dg ||
             countWithin(enemies, me.x, me.y, CELL * 2.5) > 0))
      out.useShield = true;                                  // 自己更危险 → 自补
    // 全队有盾且都安全 → 留在手里做战地医疗预备盾
  } else if (me.powerup && allies.length && !(plan && plan.sacrifice) && !out.transferTo) {
    for (const a of allies) {
      if (!a.powerup && (a.offenseScore || 0) > (me.offenseScore || 0) + 12 &&
          countWithin(enemies, a.x, a.y, CELL * 3) >= 1) {
        out.transferTo = a.id;                               // 重武器秒传绝佳输出位
        break;
      }
    }
  }

  out.move = clamp(out.move, -1, 1);
  out.turn = clamp(out.turn, -1, 1);
  out.radio = outbox.length ? (outbox.length === 1 ? outbox[0] : outbox) : null;
  mem.lastMove = out.move;
  return out;
}
