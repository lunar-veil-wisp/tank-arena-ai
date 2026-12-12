function decide(state) {
  // ===================== 基础引用与工具 =====================
  const me = state.me, H = state.helpers, M = state.memory, mz = state.maze;
  const K = state.constants || {}, t = state.time || 0;
  const allies = state.allies || [], enemies = state.enemies || [];
  const bullets = state.bullets || [], pups = state.powerups || [];
  const R = K.tankRadius || 14, BR = K.bulletRadius || 3, BS = K.bulletSpeed || 300;
  const cs = mz.cellSize, pad = mz.pad || 0, PI = Math.PI;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const nrm = (a) => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
  const dst = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const sid = (o) => String(o);
  const rnd = () => { M.seed = (Math.imul(M.seed, 1103515245) + 12345) & 0x7fffffff; return M.seed / 0x7fffffff; };
  const cellCenter = (c, r) => ({ x: pad + (c + 0.5) * cs, y: pad + (r + 0.5) * cs });
  const cellIdx = (x, y) => ({ c: clamp(Math.floor((x - pad) / cs), 0, mz.cols - 1), r: clamp(Math.floor((y - pad) / cs), 0, mz.rows - 1) });
  const snap = (x, y) => { const q = cellIdx(x, y); return cellCenter(q.c, q.r); };
  const out = { move: 1, turn: 0, fire: false, transferTo: null, useShield: false, radio: null };
  const radios = [];
  const solo = allies.length === 0;
  const myN = 1 + allies.length, enN = enemies.length;

  // ===================== 记忆初始化 / 转向符号自校准 / 防卡死 =====================
  if (!M.init) {
    M.init = true; M.ts = 1; M.pt = t; M.px = me.x; M.py = me.y;
    M.unstickUntil = 0; M.unstickTurn = 1; M.detourUntil = 0; M.detourGoal = null;
    M.act = ''; M.seen = {}; M.claims = []; M.commit = null; M.partner = null; M.myProp = null;
    M.lastSend = {}; M.lastTransfer = -9; M.lastCmd = 0; M.lastAngle = me.angle; M.expShieldUntil = 0;
    M.path = null; M.pi = 0; M.pathT = -9; M.pgx = 0; M.pgy = 0; M.tgtId = null; M.safe = null; M.safeUntil = 0;
    let s = 7; const ids = sid(me.id);
    for (let i = 0; i < ids.length; i++) s = (Math.imul(s, 31) + ids.charCodeAt(i)) | 0;
    M.seed = (s & 0x7fffffff) || 12345; M.phase = (s & 255) / 40;
  } else if (Math.abs(M.lastCmd) > 0.5) {
    const dA = nrm(me.angle - M.lastAngle);
    if (Math.abs(dA) > 0.003) M.ts = dA * M.lastCmd > 0 ? 1 : -1; // 观测"指令符号→角度变化"的映射
  }
  const steerTurn = (da) => (Math.abs(da) < 0.015 ? 0 : clamp(da * 3.2, -1, 1) * M.ts);
  let _bc = null;
  const backClear = () => {
    if (_bc === null) _bc = H.hasLineOfSight(me.x, me.y, me.x - Math.cos(me.angle) * (R + 18), me.y - Math.sin(me.angle) * (R + 18));
    return _bc;
  };
  const pickDetour = () => {
    const q = cellIdx(me.x, me.y);
    const c = clamp(q.c + Math.floor(rnd() * 7) - 3, 0, mz.cols - 1), r = clamp(q.r + Math.floor(rnd() * 5) - 2, 0, mz.rows - 1);
    M.detourGoal = cellCenter(c, r); M.detourUntil = t + 1.8; M.path = null;
  };
  if (t - M.pt >= 0.6) { // 每0.6秒检查位移：位移<14px => 卡死/原地转圈，倒车脱困+换路点
    if (dst(me.x, me.y, M.px, M.py) < 14) { M.unstickUntil = t + 0.5; M.unstickTurn = rnd() < 0.5 ? -1 : 1; pickDetour(); }
    M.px = me.x; M.py = me.y; M.pt = t;
  }

  // ===================== 威胁预测（直线弹道最近点） =====================
  const threatOf = (px, py, selfId, rad) => {
    let best = null;
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      if (b.ownerId === selfId && b.age < 0.2) continue;
      const rx = b.x - px, ry = b.y - py;
      if (rx * rx + ry * ry > 640000) continue;
      const sp2 = b.vx * b.vx + b.vy * b.vy; if (sp2 < 1) continue;
      const tt = -(rx * b.vx + ry * b.vy) / sp2;
      if (tt < 0 || tt > 0.9) continue;
      if (b.lifeLeft !== undefined && tt > b.lifeLeft) continue;
      const cx = rx + b.vx * tt, cy = ry + b.vy * tt;
      if (Math.hypot(cx, cy) > rad + (b.radius || BR) + 9) continue;
      if (best && best.t <= tt) continue;
      if (!H.hasLineOfSight(b.x, b.y, px + cx, py + cy)) continue;
      best = { t: tt, cx, cy, bvx: b.vx, bvy: b.vy };
    }
    return best;
  };

  // ===================== 态势扫描 =====================
  const E = enemies.map((e) => ({ e, d: dst(me.x, me.y, e.x, e.y), los: H.hasLineOfSight(me.x, me.y, e.x, e.y) }));
  const myTh = threatOf(me.x, me.y, me.id, R);
  const A = allies.map((a) => ({ a, d: dst(me.x, me.y, a.x, a.y), th: threatOf(a.x, a.y, a.id, R) }));
  const heavy = (e) => e.powerup === 'laser' || e.powerup === 'gatling' || e.powerup === 'missile';
  const enNear = (p, r) => { let n = 0; for (const y of E) if (dst(p.x, p.y, y.e.x, y.e.y) < r) n++; return n; };
  const dang = (p, th) => (th ? 3 : 0) + Math.min(2, enNear(p, 300));
  M.claims = M.claims.filter((c) => c.until > t);
  const claim = (pos, by) => { if (pos && typeof pos.x === 'number') M.claims.push({ x: pos.x, y: pos.y, by, until: t + 6 }); };

  // 预判：已有盾队友正快速奔向 shield 道具 / 收到 GOING_SHIELD_PASS => 我可以更大胆
  let bold = t < M.expShieldUntil;
  if (!bold && !me.hasShield) {
    for (const x of A) {
      if (!x.a.hasShield) continue;
      const sp = Math.hypot(x.a.vx || 0, x.a.vy || 0); if (sp < 20) continue;
      for (const p of pups) {
        if (p.type !== 'shield') continue;
        const da = dst(x.a.x, x.a.y, p.x, p.y);
        if (da < 450 && (x.a.vx * (p.x - x.a.x) + x.a.vy * (p.y - x.a.y)) > 0.6 * sp * da && enNear(p, da) === 0) bold = true;
      }
    }
  }

  // ===================== 目标选择（集火/落单/无盾/重武器优先） =====================
  const tscore = (x) => {
    const e = x.e; let s = 100 - x.d / 10 - (x.los ? 0 : 25);
    if (!e.hasShield) s += 22;
    if (e.powerup) s += e.powerup === 'shield' ? 4 : 14;
    if (e.ammo === 0) s += 10;
    for (const a of allies) if (dst(a.x, a.y, e.x, e.y) < 350) s += 9;
    let nb = 0; for (const o of enemies) if (o !== e && dst(o.x, o.y, e.x, e.y) < 280) nb++;
    s -= nb * (solo ? 16 : 7);
    if (M.commit && t < M.commit.until && M.commit.targetId === e.id) s += 20;
    if (e.id === M.tgtId) s += 8;
    return s;
  };
  let tgt = null, tbest = -1e9;
  for (const x of E) { const s = tscore(x); if (s > tbest) { tbest = s; tgt = x; } }
  if (tgt) M.tgtId = tgt.e.id;
  let nearest = null; for (const x of E) if (!nearest || x.d < nearest.d) nearest = x;

  // ===================== 瞄准 & 射击安全检查 =====================
  const aimAt = (e) => {
    const d = dst(me.x, me.y, e.x, e.y), tt = Math.min(0.8, d / BS) * 0.7;
    return Math.atan2(e.y + (e.vy || 0) * tt - me.y, e.x + (e.vx || 0) * tt - me.x);
  };
  const shotCheck = (ang) => { // 沿弹道(含反弹)找第一个被命中的对象：enemy / ally / self
    const segs = H.raycast(me.x, me.y, ang, 2, 800) || [];
    let acc = 0;
    for (const s of segs) {
      const sx = s.x2 - s.x1, sy = s.y2 - s.y1, L2 = sx * sx + sy * sy, L = Math.sqrt(L2);
      let bu = 2, kind = null, id = null;
      const test = (o, kd, rad) => {
        if (L2 < 1e-6) return;
        const u = clamp(((o.x - s.x1) * sx + (o.y - s.y1) * sy) / L2, 0, 1);
        if (dst(o.x, o.y, s.x1 + sx * u, s.y1 + sy * u) < rad && u < bu) { bu = u; kind = kd; id = o.id; }
      };
      for (const e of enemies) test(e, 'enemy', R + BR + 5);
      for (const a of allies) test(a, 'ally', R + BR + 6);
      if (s.bounceIndex >= 1) test(me, 'self', R + BR + 5);
      if (kind) return { kind, id, dist: acc + bu * L, b: s.bounceIndex };
      acc += L;
    }
    return { kind: null };
  };

  // ===================== 路径跟随（findPath 路点推进） =====================
  const drive = (wx, wy) => {
    const da = nrm(Math.atan2(wy - me.y, wx - me.x) - me.angle), ad = Math.abs(da);
    out.turn = steerTurn(da);
    out.move = ad < 0.45 ? 1 : ad < 1.1 ? 0.7 : ad < 1.8 ? 0.35 : 0.2;
  };
  const driveDir = (dx, dy) => { // 闪避：前进或倒车，取转角更小者
    const da = nrm(Math.atan2(dy, dx) - me.angle);
    if (Math.abs(da) > PI / 2 && backClear()) { out.move = -1; out.turn = steerTurn(nrm(da + PI)); }
    else { out.move = 1; out.turn = steerTurn(da); }
  };
  const goTo = (gx, gy) => {
    let wx = gx, wy = gy;
    const direct = dst(me.x, me.y, gx, gy) < cs * 1.2 && H.hasLineOfSight(me.x, me.y, gx, gy);
    if (!direct) {
      const moved = M.path && dst(M.pgx, M.pgy, gx, gy) > cs * 0.5;
      if (!M.path || t - M.pathT > 0.5 || (moved && t - M.pathT > 0.15)) {
        M.path = H.findPath(me.x, me.y, gx, gy) || []; M.pathT = t; M.pgx = gx; M.pgy = gy; M.pi = 0;
        const p = M.path;
        if (p.length > 1 && dst(me.x, me.y, p[1].x, p[1].y) < dst(p[0].x, p[0].y, p[1].x, p[1].y)) M.pi = 1;
      }
      const p = M.path;
      while (M.pi < p.length - 1 && dst(me.x, me.y, p[M.pi].x, p[M.pi].y) < cs * 0.28) M.pi++;
      if (p.length) { wx = p[M.pi].x; wy = p[M.pi].y; }
    }
    for (const x of A) { // 友军太近时侧向拉开，避免挡射界/互撞
      if (x.d < 70) { wx += (me.x - x.a.x) * 0.8; wy += (me.y - x.a.y) * 0.8; break; }
    }
    drive(wx, wy);
  };

  // 对峙：保持射程，面向敌人，前后摆动（不静止）；无视线时走路径
  const engage = (x, range, flank) => {
    if (x.los && x.d < 720) {
      const da = nrm(aimAt(x.e) - me.angle);
      out.turn = steerTurn(da);
      let mv;
      if (x.d > range * 1.15) mv = 1;
      else if (x.d < range * 0.6) mv = backClear() ? -1 : 0.5;
      else mv = (Math.sin(t * 1.7 + M.phase) > 0 || !backClear()) ? 0.7 : -0.7;
      if (Math.abs(da) > 1.3 && mv > 0) mv = 0.35;
      out.move = mv;
    } else if (flank && dst(me.x, me.y, flank.x, flank.y) > cs * 0.7) goTo(flank.x, flank.y);
    else goTo(x.e.x, x.e.y);
  };
  const rangeFor = () => {
    const p = me.powerup;
    if (p === 'shotgun' || p === 'frag') return 170;
    if (p === 'laser' || p === 'gatling' || p === 'missile') return 380;
    return bold ? 230 : 280;
  };

  // ===================== 道具传送 / 自用护盾 =====================
  if (me.powerup === 'shield') {
    let bn = null, bd = -1;
    for (const x of A) if (!x.a.hasShield) { const dg = dang(x.a, x.th); if (dg > bd) { bd = dg; bn = x; } }
    const myDg = dang(me, myTh);
    if (!me.hasShield) {
      if (bn && bd >= 3 && bd > myDg + 0.5) out.transferTo = bn.a.id; else out.useShield = true;
    } else if (bn && t - M.lastTransfer > 0.8 && (!bn.a.powerup || bd >= 3)) out.transferTo = bn.a.id;
  } else if (me.powerup && !solo && t - M.lastTransfer > 1.5) {
    let maxOS = 1e-6; for (const x of A) maxOS = Math.max(maxOS, x.a.offenseScore || 0); maxOS = Math.max(maxOS, me.offenseScore || 0);
    let bn = null, bs = 0.3;
    for (const x of A) {
      if (x.a.powerup) continue;
      const rel = ((x.a.offenseScore || 0) - (me.offenseScore || 0)) / maxOS;
      if (rel > bs) { bs = rel; bn = x; }
    }
    if (bn) out.transferTo = bn.a.id;
  }
  if (out.transferTo !== null) M.lastTransfer = t;

  // ===================== 候选战术 utility =====================
  const cands = [];
  const advantage = clamp(myN - enN, -3, 3);
  if (tgt) {
    let u = 34 + advantage * 4 + (tgt.e.hasShield ? 0 : 14) + (tgt.los ? 8 : 0) + clamp(18 - tgt.d / 35, 0, 18) +
      (me.powerup && me.powerup !== 'shield' ? 8 : 0) + (bold ? 10 : 0);
    cands.push({ id: 'ATTACK', u, tgt });
  }
  if (!solo) { // 驰援
    let br = null;
    for (const x of A) {
      const a = x.a; let atk = null, n = 0;
      for (const y of E) if (dst(a.x, a.y, y.e.x, y.e.y) < 260) { n++; if (!atk || dst(a.x, a.y, y.e.x, y.e.y) < dst(a.x, a.y, atk.e.x, atk.e.y)) atk = y; }
      if (!n && !x.th) continue;
      let near = 0; for (const o of A) if (o !== x && dst(o.a.x, o.a.y, a.x, a.y) < 260) near++;
      const tl = a.threatLevel || 0;
      let d = (a.hasShield ? 0 : 18) + (a.ammo === 0 ? 12 : 0) + n * 14 + (n > 1 + near ? 10 : 0) +
        (x.th ? 14 + (0.9 - x.th.t) * 20 : 0) + Math.min(15, tl > 1 ? tl * 2 : tl * 15);
      const u = 22 + d * 0.85 - x.d / 28 - (me.hasShield ? 0 : 4);
      if (!br || u > br.u) br = { id: 'RESCUE', u, ally: x, atk };
    }
    if (br) cands.push(br);
  }
  if (!me.powerup) { // 抢道具
    let bp = null;
    for (const p of pups) {
      const d = dst(me.x, me.y, p.x, p.y); let skip = false;
      for (const x of A) if (!x.a.powerup && dst(x.a.x, x.a.y, p.x, p.y) < d - 60) skip = true;
      for (const c of M.claims) if (c.by !== me.id && dst(c.x, c.y, p.x, p.y) < 30 && d > 80) skip = true;
      if (skip) continue;
      let val;
      if (p.type === 'shield') { const need = (me.hasShield ? 0 : 1) + A.filter((x) => !x.a.hasShield).length; val = need ? 36 + 6 * need : 12; }
      else val = ({ laser: 42, gatling: 40, missile: 38, shotgun: 32, frag: 30 })[p.type] || 30;
      let near = false; for (const y of E) if (dst(y.e.x, y.e.y, p.x, p.y) < d * 0.75) near = true;
      const u = val - d / 30 - (near ? 18 : 0) - (myTh ? 12 : 0);
      if (!bp || u > bp.u) bp = { id: 'PICKUP', u, p, d };
    }
    if (bp) cands.push(bp);
  }
  if (!solo && myN < enN && nearest && nearest.d < 520) cands.push({ id: 'DECOY', u: 30 + (enN - myN) * 9 + (nearest.los ? 5 : 0), tgt: nearest });
  if (solo && E.length) cands.push({ id: 'SOLO', u: 50 });
  let bestC = null; for (const c of cands) if (!bestC || c.u > bestC.u) bestC = c;
  const intentOf = (c) => {
    if (!c) return 'DECOY_HOLD';
    if (c.id === 'ATTACK') { for (const x of A) if (c.tgt && dst(x.a.x, x.a.y, c.tgt.e.x, c.tgt.e.y) < 450) return 'PINCER_ATTACK'; return 'FOCUS_FIRE'; }
    if (c.id === 'RESCUE') return 'RESCUE_ALLY';
    if (c.id === 'PICKUP') return c.p.type === 'shield' ? 'GOING_SHIELD_PASS' : 'PICKUP_PASS';
    if (c.id === 'DECOY') return 'DECOY_HOLD';
    return 'SOLO_ENDGAME';
  };
  const planOf = (c) => ({
    intent: intentOf(c), utility: Math.round(c ? c.u : 0),
    targetId: c ? (c.tgt ? c.tgt.e.id : c.ally ? c.ally.a.id : undefined) : undefined,
    pos: c ? (c.p ? { x: c.p.x, y: c.p.y } : c.tgt ? { x: c.tgt.e.x, y: c.tgt.e.y } : c.ally ? { x: c.ally.a.x, y: c.ally.a.y } : undefined) : undefined,
  });

  // ===================== 电台：接收 / 协商 =====================
  const tr = state.teamRadio || {}, rm = tr.messages || [];
  const entangled = !!myTh || E.some((x) => x.los && x.d < 230);
  for (const m of rm) {
    if (m.fromId === me.id) continue;
    const key = m.fromId + ':' + m.seq; if (M.seen[key]) continue; M.seen[key] = t;
    const dec = m.decision || 'PROPOSE', mu = m.utility || 0;
    if (m.intent === 'GOING_SHIELD_PASS') { if (!me.hasShield) M.expShieldUntil = t + 7; claim(m.pos, m.fromId); continue; }
    if (m.intent === 'PICKUP_PASS') { claim(m.pos, m.fromId); continue; }
    const act = (m.intent === 'PINCER_ATTACK' || m.intent === 'FOCUS_FIRE' || m.intent === 'RESCUE_ALLY');
    if (dec === 'ACCEPT') { M.partner = { id: m.fromId, until: t + 4 }; continue; }
    if (dec === 'PROPOSE' && act && m.intent !== 'RESCUE_ALLY') {
      const bu = bestC ? bestC.u : 0;
      if (bestC && bu > mu + 10 && intentOf(bestC) !== m.intent) { // 我有更优方案 => 反建议
        radios.push(Object.assign({ to: m.fromId, decision: 'COUNTER', replyTo: m.seq }, planOf(bestC)));
      } else {
        M.commit = { intent: m.intent, targetId: m.targetId, pos: m.pos, from: m.fromId, until: t + 4, u: mu };
        radios.push({ to: m.fromId, intent: m.intent, decision: 'ACCEPT', replyTo: m.seq, targetId: m.targetId, pos: m.pos, utility: Math.round(Math.max(mu, bu)) });
      }
    } else if (dec === 'COUNTER') {
      const mine = M.myProp && t - M.myProp.t < 4 ? M.myProp.u : (bestC ? bestC.u : 0);
      if (mu > mine) {
        if (!entangled) {
          M.commit = { intent: m.intent, targetId: m.targetId, pos: m.pos, from: m.fromId, until: t + 4, u: mu };
          radios.push({ to: m.fromId, intent: m.intent, decision: 'ACCEPT', replyTo: m.seq, targetId: m.targetId, pos: m.pos, utility: Math.round(mu) });
        } else { // 被缠住：原地牵制，掩护队友执行高收益计划
          M.commit = { intent: 'DECOY_HOLD', until: t + 3, u: mu };
          radios.push({ to: m.fromId, intent: 'DECOY_HOLD', decision: 'ACCEPT', replyTo: m.seq, targetId: m.targetId, utility: Math.round(mine) });
        }
      }
    }
  }
  { const ks = Object.keys(M.seen); if (ks.length > 80) for (const k of ks) if (t - M.seen[k] > 5) delete M.seen[k]; }

  // 采纳共识后的收益加成
  const cm = (M.commit && t < M.commit.until) ? M.commit : null;
  if (cm) {
    if ((cm.intent === 'PINCER_ATTACK' || cm.intent === 'FOCUS_FIRE')) {
      const x = E.find((y) => y.e.id === cm.targetId);
      if (x) cands.push({ id: 'ATTACK', u: (cm.u || 50) + 12, tgt: x, flank: cm.intent === 'PINCER_ATTACK' ? cm.pos : null });
    } else if (cm.intent === 'DECOY_HOLD' && nearest) cands.push({ id: 'DECOY', u: (bestC ? bestC.u : 40) + 15, tgt: nearest });
    else if (cm.intent === 'RESCUE_ALLY') for (const c of cands) if (c.id === 'RESCUE') c.u += 15;
  }
  let chosen = null, cbest = -1e9;
  for (const c of cands) { const s = c.u + (c.id === M.act ? 7 : 0); if (s > cbest) { cbest = s; chosen = c; } }
  M.act = chosen ? chosen.id : '';

  // ===================== 牺牲换子判定（仅有队友时） =====================
  let sacrifice = false;
  if (!solo && E.length) {
    const near = E.filter((x) => x.d < 150 && x.los);
    const burst = me.powerup === 'frag' || me.powerup === 'shotgun';
    if (near.length >= 2 && (burst || myTh)) sacrifice = true;
    else if (near.length === 1 && heavy(near[0].e) && myN >= enN && (burst || near[0].d < 110)) sacrifice = true;
  }

  // ===================== 执行战术 =====================
  const detour = t < M.detourUntil && M.detourGoal && !sacrifice && !(nearest && nearest.los && nearest.d < 200);
  if (detour) goTo(M.detourGoal.x, M.detourGoal.y);
  else if (sacrifice) {
    const tg = nearest; const da = nrm(aimAt(tg.e) - me.angle);
    out.turn = steerTurn(da); out.move = Math.abs(da) > 1.3 ? 0.4 : 1;
  } else if (!E.length) {
    const c = cellCenter(mz.cols >> 1, mz.rows >> 1); goTo(c.x, c.y);
  } else if (!chosen) goTo(tgt.e.x, tgt.e.y);
  else if (chosen.id === 'ATTACK') {
    const T = chosen.tgt; let flank = chosen.flank || null;
    if (!flank && !T.los && !(M.commit && t < M.commit.until)) { // 无电台时的默认分路：id 大者绕侧翼
      for (const x of A) {
        if (sid(me.id) > sid(x.a.id) && dst(x.a.x, x.a.y, T.e.x, T.e.y) < 450) {
          const th = Math.atan2(x.a.y - T.e.y, x.a.x - T.e.x) + PI;
          flank = snap(T.e.x + Math.cos(th) * cs * 2.2, T.e.y + Math.sin(th) * cs * 2.2); break;
        }
      }
    }
    engage(T, rangeFor(), flank);
  } else if (chosen.id === 'RESCUE') {
    const r = chosen;
    if (r.atk) engage(r.atk, Math.min(rangeFor(), 250), null); else goTo(r.ally.a.x, r.ally.a.y);
  } else if (chosen.id === 'PICKUP') goTo(chosen.p.x, chosen.p.y);
  else if (chosen.id === 'DECOY') engage(chosen.tgt, 380, null);
  else if (chosen.id === 'SOLO') {
    // 残局绝杀：绝不换命。多敌可见 => 躲到无视线安全格；单敌 => 风筝对射；无敌可见 => 逐个猎杀落单者
    const vis = E.filter((x) => x.los && x.d < 600);
    if (vis.length >= 2) {
      if (!M.safe || t > M.safeUntil) {
        let best = null, bs = -1e9;
        for (let i = 0; i < 9; i++) {
          const p = cellCenter(Math.floor(rnd() * mz.cols), Math.floor(rnd() * mz.rows));
          let s = 0, v = 0;
          for (const x of E) { s += Math.min(dst(p.x, p.y, x.e.x, x.e.y), 600) / 8; if (H.hasLineOfSight(p.x, p.y, x.e.x, x.e.y)) v++; }
          s -= v * 60 + dst(me.x, me.y, p.x, p.y) / 12;
          if (s > bs) { bs = s; best = p; }
        }
        M.safe = best; M.safeUntil = t + 1.3;
      }
      goTo(M.safe.x, M.safe.y);
    } else if (vis.length === 1) {
      const dangerous = (vis[0].e.hasShield && !me.hasShield) || heavy(vis[0].e);
      engage(vis[0], dangerous ? 420 : 320, null);
    } else goTo(tgt.e.x, tgt.e.y);
  }

  // 脱困覆盖
  if (t < M.unstickUntil && !sacrifice) { out.move = backClear() ? -1 : 1; out.turn = M.unstickTurn; }

  // 躲避子弹覆盖（含队友流弹）
  if (myTh && !sacrifice && myTh.t < (me.hasShield ? 0.28 : 0.5)) {
    const bl = Math.hypot(myTh.bvx, myTh.bvy);
    let px = -myTh.bvy / bl, py = myTh.bvx / bl;
    if (px * -myTh.cx + py * -myTh.cy < 0) { px = -px; py = -py; }
    const clear = (dx, dy) => H.hasLineOfSight(me.x, me.y, me.x + dx * (R * 2 + 14), me.y + dy * (R * 2 + 14));
    if (!clear(px, py)) {
      if (clear(-px, -py)) { px = -px; py = -py; }
      else { px = myTh.bvx / bl; py = myTh.bvy / bl; }
    }
    driveDir(px, py);
  }

  // ===================== 开火（防误伤/防自杀） + frag 遥控引爆 =====================
  let bomb = null;
  for (const b of bullets) if (b.ownerId === me.id && b.type === 'frag' && b.age < 3) bomb = b;
  if (bomb) {
    if (bomb.age > 0.3) {
      let en = false, al = false;
      for (const e of enemies) if (dst(e.x, e.y, bomb.x, bomb.y) < 95) en = true;
      for (const a of allies) if (dst(a.x, a.y, bomb.x, bomb.y) < 115) al = true;
      if (en && !al && (dst(me.x, me.y, bomb.x, bomb.y) > 100 || sacrifice)) out.fire = true;
    }
  } else if ((me.ammo > 0 || (me.powerup && me.powerupCharges > 0)) && (me.cooldown || 0) <= 0.03) {
    const sc = shotCheck(me.angle);
    let ok = sc.kind === 'enemy' && (sc.b === 0 || sc.dist < 520);
    if (ok && me.powerup === 'shotgun') {
      ok = sc.dist < 420;
      for (const d of [-0.25, 0.25]) { const s2 = shotCheck(me.angle + d); if (s2.kind === 'ally' || s2.kind === 'self') ok = false; }
    }
    out.fire = ok;
  }

  // ===================== 电台：主动发送 =====================
  const send = (key, gap, msg) => {
    if (t - (M.lastSend[key] || -9) < gap || radios.length >= 3) return;
    M.lastSend[key] = t; radios.push(msg);
  };
  if (!solo && chosen) {
    const busy = (M.commit && t < M.commit.until) || (M.partner && t < M.partner.until);
    if (chosen.id === 'ATTACK' && !busy) {
      const T = chosen.tgt; let ba = null;
      for (const x of A) { const d = dst(x.a.x, x.a.y, T.e.x, T.e.y); if (d < 800 && (!ba || d < ba.d)) ba = { x, d }; }
      if (ba) {
        const th = Math.atan2(me.y - T.e.y, me.x - T.e.x) + PI; // 让队友走与我相反的一侧
        const fp = snap(T.e.x + Math.cos(th) * cs * 2.2, T.e.y + Math.sin(th) * cs * 2.2);
        send('prop', 1.6, { to: ba.x.a.id, intent: 'PINCER_ATTACK', decision: 'PROPOSE', targetId: T.e.id, pos: fp, utility: Math.round(chosen.u), eta: +(T.d / 100).toFixed(1) });
        M.myProp = { u: chosen.u, t };
      }
    } else if (chosen.id === 'PICKUP') {
      const need = chosen.p.type === 'shield' ? A.find((x) => !x.a.hasShield) : null;
      send('pick', 1.5, { to: need ? need.a.id : 'all', intent: chosen.p.type === 'shield' ? 'GOING_SHIELD_PASS' : 'PICKUP_PASS', decision: 'PROPOSE', itemType: chosen.p.type, pos: { x: chosen.p.x, y: chosen.p.y }, utility: Math.round(chosen.u), eta: +(chosen.d / 100).toFixed(1) });
    } else if (chosen.id === 'RESCUE') {
      send('resc', 1.0, { to: chosen.ally.a.id, intent: 'RESCUE_ALLY', decision: 'PROPOSE', targetId: chosen.atk ? chosen.atk.e.id : undefined, pos: { x: chosen.ally.a.x, y: chosen.ally.a.y }, utility: Math.round(chosen.u) });
    } else if (chosen.id === 'DECOY') {
      send('decoy', 2.0, { to: 'all', intent: 'DECOY_HOLD', decision: 'PROPOSE', targetId: chosen.tgt.e.id, utility: Math.round(chosen.u) });
    }
  }
  if (radios.length) out.radio = radios.length === 1 ? radios[0] : radios.slice(0, 3);

  // ===================== 收尾：严禁发呆 =====================
  if (Math.abs(out.move) < 0.2) out.move = out.move < 0 ? -0.2 : 0.2;
  M.lastCmd = out.turn; M.lastAngle = me.angle;
  return out;
}
