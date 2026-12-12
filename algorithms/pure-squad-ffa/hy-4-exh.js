function decide(state) {
  'use strict';
  /* =====================================================================
     TANK ARENA (OLD RULES) - 5 tank FFA - long-running competitive AI
     Pipeline: static geometry -> bullet/bank-shot threat field -> shot
     planner -> powerup & goal planner -> candidate maneuver evaluation ->
     strict anti-suicide gate -> output.  All caches live in state.memory.
     ===================================================================== */
  var ST = state || {};
  var PI = Math.PI, TAU2 = 2 * PI, DT = 1 / 60, EPS = 1e-6;

  /* ---------- 0. safe numeric primitives ---------- */
  var num = function (v, d) { return (typeof v === 'number' && isFinite(v)) ? v : (d === undefined ? 0 : d); };
  var cl  = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  var hyp = function (x, y) { return Math.sqrt(x * x + y * y); };
  var dst = function (ax, ay, bx, by) { return hyp(ax - bx, ay - by); };
  var wr  = function (a) { a = num(a, 0); var t = (a + PI) % TAU2; if (t < 0) t += TAU2; return t - PI; };
  var G   = function (o, k, d) { return num(o && o[k], d); };
  var cos = Math.cos, sin = Math.sin, atan2 = Math.atan2;

  /* ---------- 1. snapshot ---------- */
  var me  = ST.me || {};
  var M   = ST.memory || (ST.memory = {});
  var H   = ST.helpers || {};
  var C   = ST.constants || {};
  var MZ  = ST.maze || {};
  var WALLS = Array.isArray(MZ.walls) ? MZ.walls : [];
  var PAD = num(MZ.pad, 16), MW = num(MZ.width, 960), MH = num(MZ.height, 480);
  var MINX = PAD, MAXX = PAD + MW, MINY = PAD, MAXY = PAD + MH;
  var TR   = num(C.tankRadius, 13);
  var FSPD = num(C.tankSpeed, 118), RSPD = num(C.reverseSpeed, 78);
  var TSPD = num(C.turnSpeed, 3.4), BSPD = num(C.bulletSpeed, 245);

  var mx = num(me.x, 480), my = num(me.y, 240), ma = wr(me.angle);
  var time = num(ST.time, 0), timeLeft = Math.max(0, num(ST.timeLimit, 120) - time);
  var ens = Array.isArray(ST.enemies) ? ST.enemies : [];
  var bls = Array.isArray(ST.bullets) ? ST.bullets : [];
  var its = Array.isArray(ST.powerups) ? ST.powerups : [];
  var ammo = num(me.ammo, 5), cool = num(me.cooldown, 0), shield = !!me.hasShield;
  var weapon = me.powerup || null, charges = num(me.powerupCharges, 0);
  var hasW = !!weapon && charges > 0;
  var solo = ens.length === 0;                 // last tank alive / 1.8s buffer
  var frame = (M.f = (M.f | 0) + 1);
  var myId = me.id;

  /* ---------- helper wrappers (never throw) ---------- */
  var los = function (x1, y1, x2, y2) {
    try { return H.hasLineOfSight ? !!H.hasLineOfSight(x1, y1, x2, y2) : true; }
    catch (e) { return true; }
  };
  var fpath = function (x1, y1, x2, y2) {
    try { var p = H.findPath ? H.findPath(x1, y1, x2, y2) : null; return (p && p.length) ? p : null; }
    catch (e) { return null; }
  };
  var cast = function (x, y, a, b, d) {
    try { var s = H.raycast ? H.raycast(x, y, a, b, d) : null; return (s && s.length) ? s : null; }
    catch (e) { return null; }
  };

  var segInfo = function (s, px, py) {
    var x1 = num(s.x1, 0), y1 = num(s.y1, 0), x2 = num(s.x2, 0), y2 = num(s.y2, 0);
    var dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy;
    var t = L2 > EPS ? cl(((px - x1) * dx + (py - y1) * dy) / L2, 0, 1) : 0;
    return { d: dst(px, py, x1 + t * dx, y1 + t * dy), t: t, L: Math.sqrt(L2) };
  };
  var segD = function (s, px, py) { return segInfo(s, px, py).d; };
  var normSeg = function (s, fx, fy) {
    return { x1: G(s, 'x1', fx), y1: G(s, 'y1', fy), x2: G(s, 'x2', fx), y2: G(s, 'y2', fy), bi: (G(s, 'bounceIndex', 0) | 0) };
  };

  /* ---------- 2. static wall distance field (built once per maze) ---------- */
  var wkey = WALLS.length + '|' + num(MZ.cols, 10) + '|' + num(MZ.rows, 5) + '|';
  for (var wk = 0; wk < WALLS.length && wk < 9; wk += 3) {
    var wq = WALLS[wk] || {};
    wkey += Math.round(num(wq.x1, 0)) + ',' + Math.round(num(wq.y1, 0)) + ',' +
            Math.round(num(wq.x2, 0)) + ',' + Math.round(num(wq.y2, 0)) + ';';
  }
  if (!M.wg || M.wgKey !== wkey) {
    var GS = 24, gw = Math.floor(MW / GS) + 2, gh = Math.floor(MH / GS) + 2;
    var arr = new Float32Array(gw * gh), segs = [];
    for (var i = 0; i < WALLS.length; i++) {
      var w = WALLS[i]; if (!w) continue;
      segs.push([num(w.x1, 0), num(w.y1, 0), num(w.x2, 0), num(w.y2, 0)]);
    }
    for (var gy = 0; gy < gh; gy++) for (var gx = 0; gx < gw; gx++) {
      var px = PAD + gx * GS, py = PAD + gy * GS, best = 1e9;
      for (var k = 0; k < segs.length; k++) {
        var s = segs[k], dx = s[2] - s[0], dy = s[3] - s[1], L2 = dx * dx + dy * dy;
        var t = L2 > EPS ? cl(((px - s[0]) * dx + (py - s[1]) * dy) / L2, 0, 1) : 0;
        var d = dst(px, py, s[0] + t * dx, s[1] + t * dy);
        if (d < best) best = d;
      }
      best = Math.min(best, px - MINX, MAXX - px, py - MINY, MAXY - py);
      arr[gy * gw + gx] = best;
    }
    /* axis aligned wall lines, used for mirror (bank shot) angles */
    var lines = [];
    for (var q = 0; q < segs.length; q++) {
      var z = segs[q];
      if (Math.abs(z[0] - z[2]) < 1) lines.push({ v: true,  c: (z[0] + z[2]) / 2, a: Math.min(z[1], z[3]), b: Math.max(z[1], z[3]) });
      else if (Math.abs(z[1] - z[3]) < 1) lines.push({ v: false, c: (z[1] + z[3]) / 2, a: Math.min(z[0], z[2]), b: Math.max(z[0], z[2]) });
    }
    M.wg = { g: GS, gw: gw, gh: gh, arr: arr, segs: segs, lines: lines };
    M.wgKey = wkey;
  }
  var WG = M.wg;
  var clearance = function (x, y) {
    var fx = cl((x - PAD) / WG.g, 0, WG.gw - 1.001), fy = cl((y - PAD) / WG.g, 0, WG.gh - 1.001);
    var ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, a = WG.arr, w = WG.gw;
    var v00 = a[iy * w + ix], v10 = a[iy * w + ix + 1], v01 = a[(iy + 1) * w + ix], v11 = a[(iy + 1) * w + ix + 1];
    return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
  };

  /* ---------- 3. bullet threat polylines (raycast, throttled) ---------- */
  var dangerous = function (b) {
    if (!b) return false;
    if (b.ownerId === myId && num(b.age, 0) < 0.14 && (G(b, 'bounces', 0) | 0) === 0) return false;
    return true;                       // own ricochets / old shots CAN kill us
  };
  var hitR = function (b) { return TR + num(b.radius, 3.5) - 0.5; };

  var buildThreat = function () {
    var cand = [];
    for (var i = 0; i < bls.length; i++) {
      var b = bls[i]; if (!dangerous(b)) continue;
      var bx = G(b, 'x', 0), by = G(b, 'y', 0), d0 = dst(bx, by, mx, my);
      if (d0 > 760) continue;
      cand.push({ b: b, bx: bx, by: by, d0: d0 });
    }
    cand.sort(function (a, b) { return a.d0 - b.d0; });
    var paths = [], take = cand.slice(0, 15);
    for (var j = 0; j < take.length; j++) {
      var o = take[j], bb = o.b;
      var bvx = G(bb, 'vx', 0), bvy = G(bb, 'vy', 0);
      var sp = Math.max(60, hyp(bvx, bvy) || BSPD);
      var ang = atan2(bvy, bvx);
      var typ = String(bb.type || 'normal');
      var isMis = typ.indexOf('miss') >= 0;
      var life = Math.max(0.18, Math.min(1.45, G(bb, 'lifeLeft', 2)));
      var maxArc = Math.min(1150, sp * life);
      var pts = [{ x: o.bx, y: o.by, s: 0 }], bsegs = [], acc = 0;

      if (isMis) {
        /* homing missile: integrate a turn-limited pursuit of nearest tank */
        var hx = o.bx, hy = o.by, hd = ang, age = G(bb, 'age', 0);
        for (var m = 0; m < 14; m++) {
          var txp = null, td = 1e9;
          for (var e2 = 0; e2 < ens.length; e2++) {
            var dd = dst(hx, hy, G(ens[e2], 'x', mx), G(ens[e2], 'y', my));
            if (dd < td) { td = dd; txp = ens[e2]; }
          }
          if (age > 1.4 && dst(hx, hy, mx, my) < td) txp = { x: mx, y: my };
          if (txp) hd += cl(wr(atan2(G(txp, 'y', hy) - hy, G(txp, 'x', hx) - hx) - hd), -0.42, 0.42);
          var step = sp * 0.09;
          var nx = hx + cos(hd) * step, ny = hy + sin(hd) * step;
          bsegs.push({ x1: hx, y1: hy, x2: nx, y2: ny, bi: 0, s0: acc, s1: acc + step });
          hx = nx; hy = ny; acc += step;
          pts.push({ x: hx, y: hy, s: acc });
          if (acc >= maxArc) break;
        }
      } else {
        var segs = cast(o.bx, o.by, ang, 2, Math.min(1200, maxArc + 70));
        if (!segs) segs = [{ x1: o.bx, y1: o.by, x2: o.bx + cos(ang) * maxArc, y2: o.by + sin(ang) * maxArc, bounceIndex: 0 }];
        for (var k2 = 0; k2 < segs.length; k2++) {
          var sg = normSeg(segs[k2], o.bx, o.by), L = dst(sg.x1, sg.y1, sg.x2, sg.y2);
          if (L < 0.4) continue;
          bsegs.push({ x1: sg.x1, y1: sg.y1, x2: sg.x2, y2: sg.y2, bi: sg.bi, s0: acc, s1: acc + L });
          acc += L;
          pts.push({ x: sg.x2, y: sg.y2, s: acc });
        }
      }
      if (pts.length < 2) pts.push({ x: o.bx + cos(ang) * maxArc, y: o.by + sin(ang) * maxArc, s: maxArc });
      var mine = bb.ownerId === myId;
      paths.push({
        pts: pts, segs: bsegs, sp: sp, maxArc: maxArc,
        r: isMis ? 30 : hitR(bb) + 1,
        w: isMis ? (mine ? 0.9 : 1.7) : (mine ? 0.85 : 1.0)
      });
    }
    return paths;
  };
  if (frame - (M.thrF | 0) >= 4 || !M.thrP) { M.thrP = buildThreat(); M.thrF = frame; M.thrT = time; }
  var TP = M.thrP || [];
  var elapsed = cl(time - num(M.thrT, time), 0, 0.25);

  var pointAt = function (p, arc) {
    var pts = p.pts;
    if (arc <= 0) return pts[0];
    for (var i = 1; i < pts.length; i++) {
      if (arc <= pts[i].s) {
        var a = pts[i - 1], b = pts[i], L = b.s - a.s;
        var t = L > EPS ? cl((arc - a.s) / L, 0, 1) : 0;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
    }
    return pts[pts.length - 1];
  };

  /* bullet positions sampled once per frame at each simulated step */
  var STEPS = 6, SH = 0.075;
  var BH = [];
  for (var st = 0; st < STEPS; st++) {
    var tau = (st + 1) * SH, row = [];
    for (var bi2 = 0; bi2 < TP.length; bi2++) {
      var p = TP[bi2], arc = p.sp * (elapsed + tau);
      if (arc > p.maxArc + 55) continue;
      var q2 = pointAt(p, arc);
      row.push({ x: q2.x, y: q2.y, r: p.r + 9, w: p.w });
    }
    BH.push(row);
  }
  /* spatial field for 1~2 bounce trajectories beyond the short horizon */
  var fieldRisk = function (px, py) {
    var r = 0;
    for (var i = 0; i < TP.length; i++) {
      var p = TP[i], ss = p.segs;
      for (var j = 0; j < ss.length; j++) {
        var s = ss[j], wgt = s.bi >= 1 ? 0.60 : 0.22, tol = p.r + (s.bi >= 1 ? 20 : 12);
        var d = segD(s, px, py);
        if (d < tol) r += p.w * wgt * (1 - d / tol) * Math.max(0.25, 1 - s.s1 / 950);
      }
    }
    return Math.min(1.3, r);
  };
  var immed = 0;
  for (var ib = 0; ib < bls.length; ib++) {
    var ibb = bls[ib]; if (!dangerous(ibb)) continue;
    if (dst(G(ibb, 'x', 0), G(ibb, 'y', 0), mx, my) < 48) { immed = 1; break; }
  }

  /* ---------- 4. enemy motion prediction & shot geometry ---------- */
  var predict = function (e, spd) {
    var ex = G(e, 'x', mx), ey = G(e, 'y', my), evx = G(e, 'vx', 0), evy = G(e, 'vy', 0);
    var t = cl(dst(mx, my, ex, ey) / Math.max(60, spd), 0, 3);
    for (var i = 0; i < 3; i++) t = cl(dst(mx, my, ex + evx * t, ey + evy * t) / Math.max(60, spd), 0, 3);
    return { x: ex + evx * t, y: ey + evy * t, t: t, vx: evx, vy: evy, ex: ex, ey: ey };
  };
  var directTargets = function (spd) {
    var out = [];
    for (var i = 0; i < ens.length; i++) {
      var e = ens[i], p = predict(e, spd);
      if (!los(mx, my, p.x, p.y)) continue;
      var d = dst(mx, my, p.x, p.y);
      var qv = cl(1.08 - d / 1050, 0.08, 1);
      if (e.hasShield) qv *= 0.55;
      qv *= 1 - 0.12 * cl(hyp(p.vx, p.vy) / FSPD, 0, 1);
      out.push({ a: atan2(p.y - my, p.x - mx), d: d, q: qv, e: e, p: p });
    }
    out.sort(function (a, b) { return b.q - a.q; });
    return out;
  };
  var preDirect = directTargets(BSPD);
  var preQ = preDirect.length ? preDirect[0].q : 0;

  /* mirror-image bank shot search (throttled, cached) */
  var findBank = function (maxB, maxD, spd, isLaser) {
    if (!ens.length) return null;
    var angs = [], lines = WG.lines, i, j;
    for (i = 0; i < lines.length; i++) {
      var L = lines[i];
      if (Math.abs((L.v ? mx : my) - L.c) > 340) continue;
      for (j = 0; j < ens.length; j++) {
        var e = ens[j], ex = G(e, 'x', mx), ey = G(e, 'y', my);
        if ((L.v ? (mx - L.c) * (ex - L.c) : (my - L.c) * (ey - L.c)) <= 0) continue;
        var pp = predict(e, spd);
        var qx = L.v ? 2 * L.c - pp.x : pp.x, qy = L.v ? pp.y : 2 * L.c - pp.y;
        var proj = L.v ? qy : qx;
        if (proj < L.a - 5 || proj > L.b + 5) continue;
        var a0 = atan2(qy - my, qx - mx);
        angs.push(a0, a0 + 0.018, a0 - 0.018);
      }
    }
    for (j = 0; j < ens.length; j++) {
      var base = atan2(G(ens[j], 'y', my) - my, G(ens[j], 'x', mx) - mx);
      for (var k = -3; k <= 3; k++) angs.push(base + k * 0.19);
    }
    var uniq = [], seen = {};
    for (i = 0; i < angs.length && uniq.length < 16; i++) {
      var aa = wr(angs[i]), key = Math.round(aa * 220);
      if (seen[key]) continue;
      seen[key] = 1; uniq.push(aa);
    }
    var best = null;
    for (i = 0; i < uniq.length; i++) {
      var ang = uniq[i], segs = cast(mx, my, ang, maxB, maxD);
      if (!segs || !segs.length) continue;
      var f = normSeg(segs[0], mx, my);
      if (dst(f.x1, f.y1, f.x2, f.y2) < 26) continue;      // wall too close => suicide
      var acc = 0, pl = [], selfBad = false;
      for (j = 0; j < segs.length; j++) {
        var sg = normSeg(segs[j], mx, my), L2 = dst(sg.x1, sg.y1, sg.x2, sg.y2);
        if (L2 < 0.4) continue;
        pl.push({ x1: sg.x1, y1: sg.y1, x2: sg.x2, y2: sg.y2, bi: sg.bi, s0: acc, s1: acc + L2 });
        acc += L2;
        if (sg.bi >= 1 && segD(pl[pl.length - 1], mx, my) < (isLaser ? 32 : 25)) selfBad = true;
      }
      if (selfBad || !pl.length) continue;
      var hits = 0, firstS = 1e9;
      for (j = 0; j < ens.length; j++) {
        var ep = predict(ens[j], spd);
        for (var k2 = 0; k2 < pl.length; k2++) {
          if (pl[k2].bi < 1) continue;
          var si = segInfo(pl[k2], ep.x, ep.y);
          if (si.d < (isLaser ? 21 : 18)) {
            hits += (ens[j].hasShield && !isLaser) ? 0.45 : 1;
            firstS = Math.min(firstS, pl[k2].s0 + si.t * (pl[k2].s1 - pl[k2].s0));
            break;
          }
        }
      }
      if (hits <= 0) continue;
      var qv = hits * cl(1 - firstS / Math.max(300, maxD), 0.15, 1) * (isLaser ? 1.3 : 1.0);
      if (!best || qv > best.q) best = { angle: ang, q: qv, hits: hits, pathLen: firstS };
    }
    return best;
  };
  var bankKey = hasW ? weapon : 'normal';
  var bankNeed = (hasW && weapon === 'laser') || preQ < 0.72;   // no need to burn rays on a clean kill
  if (bankNeed && (frame - (M.bankF | 0) >= 8 || M.bankK !== bankKey || M.bankR === undefined)) {
    M.bankR = findBank(hasW && weapon === 'laser' ? 3 : 2, hasW && weapon === 'laser' ? 950 : 900,
                       hasW && weapon === 'laser' ? 4000 : BSPD, hasW && weapon === 'laser');
    M.bankF = frame; M.bankK = bankKey; M.bankT = time;
  }
  var bank = (M.bankK === bankKey && time - num(M.bankT, time) < 0.5) ? M.bankR : null;

  /* ---------- 5. strict anti-suicide gate ---------- */
  var safeShot = function (ang, maxB, maxD, spread, isLaser) {
    var c = cos(ang), s = sin(ang);
    if (!los(mx, my, mx + c * 24, my + s * 24)) return false;       // muzzle into wall
    if (clearance(mx + c * 18, my + s * 18) < 9) return false;
    var fut = [{ x: mx, y: my }], taus = [0.12, 0.26, 0.42];
    for (var i = 0; i < taus.length; i++) {
      var t = taus[i];
      fut.push({ x: mx + c * FSPD * t, y: my + s * FSPD * t });
      fut.push({ x: mx - c * RSPD * t, y: my - s * RSPD * t });
    }
    var rays = spread > 0 ? [ang - spread, ang - spread * 0.5, ang, ang + spread * 0.5, ang + spread] : [ang];
    for (var r = 0; r < rays.length; r++) {
      var segs = cast(mx, my, rays[r], maxB, maxD);
      if (!segs || !segs.length) continue;
      var f0 = normSeg(segs[0], mx, my);
      if (dst(f0.x1, f0.y1, f0.x2, f0.y2) < 25) return false;      // immediate reverse bounce
      var acc = 0;
      for (var k = 0; k < segs.length; k++) {
        var sg = normSeg(segs[k], mx, my), L = dst(sg.x1, sg.y1, sg.x2, sg.y2);
        var bi = sg.bi; acc += L;
        if (bi < 1) continue;
        if (!isLaser && acc > BSPD * 1.35) continue;                 // arrives late, we will have moved
        var tol = isLaser ? 30 : 23;
        for (var u = 0; u < fut.length; u++) if (segD(sg, fut[u].x, fut[u].y) < tol) return false;
      }
    }
    return true;
  };

  /* ---------- 6. shot planner (weapons, ammo rhythm, frag remote) ---------- */
  var wpn = (hasW && (weapon === 'laser' || weapon === 'gatling' || weapon === 'frag' ||
                      weapon === 'shotgun' || weapon === 'missile')) ? weapon : null;
  var fragBomb = null, myMissiles = 0, ownOldNear = 0;
  for (var fb = 0; fb < bls.length; fb++) {
    var b2 = bls[fb]; if (!b2) continue;
    var typ2 = String(b2.type || 'normal');
    var mine2 = b2.ownerId === myId;
    if (mine2 && typ2.indexOf('miss') >= 0) myMissiles++;
    if (mine2 && (G(b2, 'age', 0) >= 0.14 || (G(b2, 'bounces', 0) | 0) >= 1) &&
        dst(G(b2, 'x', 0), G(b2, 'y', 0), mx, my) < 270) ownOldNear++;
    if (mine2 && (typ2.indexOf('frag') >= 0 || typ2.indexOf('bomb') >= 0 ||
        Math.abs(G(b2, 'radius', 3.5) - 5.2) < 0.7)) fragBomb = b2;
  }
  var shoot = null, holdFire = false;
  var ammoN = cl(ammo, 0, 5);
  var gapOK = time - num(M.lastFireT, -9) >= (0.20 + 0.13 * (5 - ammoN));
  var minQ = 0.36 + 0.055 * (5 - ammoN);
  if (ownOldNear >= 4) holdFire = true;      // our own ricochets already saturate the room

  if (fragBomb) {
    var bage = G(fragBomb, 'age', 0), bx2 = G(fragBomb, 'x', mx), by2 = G(fragBomb, 'y', my);
    var dMe = dst(bx2, by2, mx, my), dEn = 1e9;
    for (var ei = 0; ei < ens.length; ei++) dEn = Math.min(dEn, dst(bx2, by2, G(ens[ei], 'x', mx), G(ens[ei], 'y', my)));
    if (bage >= 0.28) {
      if ((dEn < 120 && dMe > 150) || (G(fragBomb, 'lifeLeft', 2) < 0.4 && dMe > 135)) {
        shoot = { angle: ma, q: 1, tol: PI, kind: 'detonate', maxB: 0, maxD: 0, spread: 0, charge: false };
      } else holdFire = true;
    } else holdFire = true;
  } else if (wpn) {
    var nearE = 1e9;
    for (var ne = 0; ne < ens.length; ne++) nearE = Math.min(nearE, dst(mx, my, G(ens[ne], 'x', mx), G(ens[ne], 'y', my)));
    if (wpn === 'laser') {
      var dl = directTargets(4000), bestL = null;
      if (dl.length) bestL = { angle: dl[0].a, q: dl[0].q * 1.55, kind: 'laser', maxB: 3, maxD: 950, spread: 0, tol: 0.075, charge: true };
      if (bank) {
        var bq = bank.q * 1.35;
        if (!bestL || bq > bestL.q) bestL = { angle: bank.angle, q: bq, kind: 'laser', maxB: 3, maxD: 950, spread: 0, tol: 0.055, charge: true };
      }
      shoot = bestL;                                  // hold the charge until a real kill line exists
    } else if (wpn === 'missile') {
      if (myMissiles < 1 && nearE > (ens.length >= 2 ? 135 : 200) && nearE < 720) {
        var ta = null, td2 = 1e9;
        for (var t2 = 0; t2 < ens.length; t2++) {
          var ddd = dst(mx, my, G(ens[t2], 'x', mx), G(ens[t2], 'y', my));
          if (ddd < td2) { td2 = ddd; ta = atan2(G(ens[t2], 'y', my) - my, G(ens[t2], 'x', mx) - mx); }
        }
        shoot = { angle: ta === null ? ma : ta, q: 0.85, kind: 'missile', maxB: 0, maxD: 60, spread: 0, tol: 0.40, charge: true };
      }
    } else {
      var sp = wpn === 'gatling' ? 305 : (wpn === 'shotgun' ? 275 : 190);
      var lo = wpn === 'shotgun' ? 55 : (wpn === 'gatling' ? 110 : 95);
      var hi = wpn === 'shotgun' ? 285 : (wpn === 'gatling' ? 460 : 380);
      var dt3 = directTargets(sp), pick = null;
      for (var p3 = 0; p3 < dt3.length; p3++) {
        if (dt3[p3].d >= lo && dt3[p3].d <= hi) { pick = dt3[p3]; break; }
      }
      if (pick) {
        var spread = wpn === 'shotgun' ? 0.26 : (wpn === 'gatling' ? 0.12 : 0);
        var qw = pick.q * (wpn === 'shotgun' ? 1.35 : (wpn === 'gatling' ? 1.2 : 1.05));
        shoot = { angle: pick.a, q: qw, kind: wpn, maxB: 1, maxD: 420, spread: spread,
                  tol: wpn === 'shotgun' ? 0.17 : 0.12, charge: true };
      }
    }
  } else {
    /* normal ammo: direct lead shot or cached bank snipe */
    var bestN = null;
    if (preDirect.length) bestN = { angle: preDirect[0].a, q: preDirect[0].q, kind: 'normal', maxB: 2, maxD: 720, spread: 0, tol: 0.105, charge: false };
    if (bank) {
      var bq2 = bank.q * 0.92;
      if (!bestN || bq2 > bestN.q) bestN = { angle: bank.angle, q: bq2, kind: 'normal', maxB: 2, maxD: 900, spread: 0, tol: 0.065, charge: false };
    }
    shoot = bestN;
  }
  if (solo) { shoot = null; holdFire = true; }        // 1.8s stray-bullet buffer: never fire

  /* ---------- 7. powerup contest + goal / standoff planner ---------- */
  var puVal = { shield: 100, laser: 92, missile: 80, shotgun: 70, gatling: 65, frag: 57 };
  var bestItem = null, bestItemQ = -1e9;
  for (var ii = 0; ii < its.length; ii++) {
    var it = its[ii]; if (!it) continue;
    var ix2 = G(it, 'x', mx), iy2 = G(it, 'y', my), tt = String(it.type || '');
    var v = puVal[tt] || 42;
    if (tt === 'shield' && shield) v = 24;
    if (tt !== 'shield' && hasW) v *= 0.55;
    if (tt === 'shield' && ens.length >= 2) v *= 1.2;
    var dRaw = dst(mx, my, ix2, iy2);
    var d4 = dRaw * (los(mx, my, ix2, iy2) ? 1 : 1.45);
    var sc = v / (1 + d4 / 360);
    var minE = 1e9;
    for (var jj = 0; jj < ens.length; jj++) minE = Math.min(minE, dst(ix2, iy2, G(ens[jj], 'x', mx), G(ens[jj], 'y', my)));
    if (minE < dRaw * 0.62) sc *= 0.42;
    if (clearance((mx + ix2) / 2, (my + iy2) / 2) < 19) sc *= 0.65;
    if (timeLeft < 18) sc *= 0.32;
    if (sc > bestItemQ) { bestItemQ = sc; bestItem = { x: ix2, y: iy2 }; }
  }

  var target = null, bestTS = -1e9;
  for (var te = 0; te < ens.length; te++) {
    var ee = ens[te], d5 = dst(mx, my, G(ee, 'x', mx), G(ee, 'y', my));
    var s5 = -d5 + (los(mx, my, G(ee, 'x', mx), G(ee, 'y', my)) ? 190 : 0) - (ee.hasShield ? 65 : 0);
    var crowd = 0;
    for (var ce = 0; ce < ens.length; ce++) if (ce !== te && dst(G(ee, 'x', 0), G(ee, 'y', 0), G(ens[ce], 'x', 0), G(ens[ce], 'y', 0)) < 170) crowd++;
    s5 -= crowd * 32;
    if (s5 > bestTS) { bestTS = s5; target = ee; }
  }
  var pref = 235;
  if (wpn) pref = wpn === 'shotgun' ? 150 : wpn === 'gatling' ? 225 : wpn === 'laser' ? 380 :
                  wpn === 'missile' ? 340 : 250;
  if (timeLeft < 25) pref *= 0.6;
  if (time - num(M.strafeT, -9) > 2.6) { M.strafeS = -(num(M.strafeS, 1) || 1); M.strafeT = time; }
  var strafe = num(M.strafeS, 1) || 1;

  var gx, gy;
  var engageScore = 33 + 26 * (shoot ? shoot.q : 0) + (timeLeft < 25 ? 14 : 0);
  if (solo) {
    /* last alive: pick the emptiest nearby point, away from all bullet paths */
    var bestSafe = -1e9; gx = mx; gy = my;
    for (var k3 = 0; k3 < 12; k3++) {
      var a3 = k3 * TAU2 / 12, rr = 110, sx = mx + cos(a3) * rr, sy = my + sin(a3) * rr;
      if (sx < MINX + 34 || sx > MAXX - 34 || sy < MINY + 34 || sy > MAXY - 34) continue;
      var sc3 = cl(clearance(sx, sy) - 20, -20, 60) * 0.06 - fieldRisk(sx, sy) * 1.6;
      for (var q3 = 0; q3 < BH[2].length; q3++) sc3 -= 0.7 * cl(1 - dst(sx, sy, BH[2][q3].x, BH[2][q3].y) / 90, 0, 1);
      if (sc3 > bestSafe) { bestSafe = sc3; gx = sx; gy = sy; }
    }
  } else if (bestItem && bestItemQ > engageScore && timeLeft > 10) {
    gx = bestItem.x; gy = bestItem.y;
  } else if (target) {
    var ex3 = G(target, 'x', mx), ey3 = G(target, 'y', my);
    var dx3 = mx - ex3, dy3 = my - ey3, dd3 = hyp(dx3, dy3) || 1;
    var ux = dx3 / dd3, uy = dy3 / dd3;
    var px3 = ex3 + ux * pref, py3 = ey3 + uy * pref;
    gx = px3 - uy * strafe * 78; gy = py3 + ux * strafe * 78;
    if (clearance(gx, gy) < 20 || !los(gx, gy, ex3, ey3)) {
      gx = px3 + uy * strafe * 78; gy = py3 - ux * strafe * 78;
    }
    if (clearance(gx, gy) < 19) { gx = px3; gy = py3; }
    if (timeLeft < 25) { gx = mx + (ex3 - mx) * 0.62; gy = my + (ey3 - my) * 0.62; }
  } else { gx = MINX + MW / 2; gy = MINY + MH / 2; }
  gx = cl(gx, MINX + 28, MAXX - 28); gy = cl(gy, MINY + 28, MAXY - 28);

  /* smooth path following with look-ahead waypoints (findPath throttled) */
  var gAng = atan2(gy - my, gx - mx);
  if (!los(mx, my, gx, gy) || dst(mx, my, gx, gy) > 120) {
    var pkey = Math.round(gx / 24) + ',' + Math.round(gy / 24);
    if (frame - (M.pathF | 0) >= 8 || M.pathK !== pkey || M.pathP === undefined) {
      M.pathP = fpath(mx, my, gx, gy); M.pathK = pkey; M.pathF = frame;
    }
    if (M.pathP && M.pathP.length) {
      var wp = null, bestD = 0;
      for (var pw = 0; pw < Math.min(5, M.pathP.length); pw++) {
        var q4 = M.pathP[pw], wx = G(q4, 'x', gx), wy = G(q4, 'y', gy), dw = dst(mx, my, wx, wy);
        if (dw > 115) break;
        if (los(mx, my, wx, wy) && dw > bestD) { bestD = dw; wp = { x: wx, y: wy }; }
      }
      if (!wp) { var q5 = M.pathP[Math.min(1, M.pathP.length - 1)]; wp = { x: G(q5, 'x', gx), y: G(q5, 'y', gy) }; }
      var wa = atan2(wp.y - my, wp.x - mx);
      if (isFinite(wa)) gAng = wa;
    }
  }

  /* ---------- 8. stuck detection / escape ---------- */
  if (M.lx === undefined) { M.lx = mx; M.ly = my; M.stuck = 0; }
  var moved = dst(mx, my, num(M.lx, mx), num(M.ly, my));
  M.lx = mx; M.ly = my;
  if (moved < 0.75 && Math.abs(num(M.lm, 0)) > 0.2) M.stuck = num(M.stuck, 0) + DT;
  else M.stuck = Math.max(0, num(M.stuck, 0) - DT * 1.6);
  if (M.stuck > 0.45) {
    var leftC = clearance(mx + cos(ma - PI / 2) * 38, my + sin(ma - PI / 2) * 38);
    var rightC = clearance(mx + cos(ma + PI / 2) * 38, my + sin(ma + PI / 2) * 38);
    M.escTurn = leftC >= rightC ? -1 : 1;
    M.escT = time + 0.75; M.stuck = 0;
    M.strafeS = -strafe; M.strafeT = time;
  }
  var escaping = time < num(M.escT, -9);

  /* ---------- 9. candidate maneuver evaluation ---------- */
  var desired = gAng;
  if (shoot && shoot.kind !== 'detonate' && shoot.q > 0.30) desired = wr(gAng + wr(shoot.angle - gAng) * 0.86);
  var goalD = dst(mx, my, gx, gy) || 1, uxg = (gx - mx) / goalD, uyg = (gy - my) / goalD;
  var RW = solo ? 5.0 : (immed ? 4.3 : 3.1);
  if (shield) RW *= 0.72;                      // shield absorbs one lethal hit
  var aimW = (shoot && shoot.kind !== 'detonate' && shoot.q > 0.3) ? cl(shoot.q, 0.3, 1) : 0;

  var CAND = [
    [1, 0], [1, -0.5], [1, 0.5], [1, -1], [1, 1],
    [0, -1], [0, 1], [0, 0], [0, -0.5], [0, 0.5],
    [-1, 0], [-1, -0.5], [-1, 0.5], [-1, -1], [-1, 1],
    [0.5, -0.5], [0.5, 0.5], [0.5, 0]
  ];
  var bestScore = -1e18, bm = 0, bt = 0;
  for (var ci = 0; ci < CAND.length; ci++) {
    var mv = CAND[ci][0], tn = CAND[ci][1];
    var ang = ma, x = mx, y = my, risk = 0, fx = mx, fy = my;
    for (var s = 0; s < STEPS; s++) {
      ang = wr(ang + tn * TSPD * SH);
      var spd = mv >= 0 ? FSPD * mv : RSPD * mv;
      x += cos(ang) * spd * SH; y += sin(ang) * spd * SH;
      fx = x; fy = y;
      var cw = clearance(x, y), edge = Math.min(x - MINX, MAXX - x, y - MINY, MAXY - y);
      if (cw < 18) risk += (18 - cw) * 0.16;
      if (edge < 19) risk += (19 - edge) * 0.28;
      var row = BH[s];
      for (var bj = 0; bj < row.length; bj++) {
        var bb3 = row[bj], d6 = dst(x, y, bb3.x, bb3.y);
        if (d6 < bb3.r) risk += bb3.w * (1 - d6 / bb3.r) * (1 - 0.45 * s / STEPS) * 3.0;
      }
    }
    risk += 0.65 * fieldRisk(fx, fy);
    var cf = clearance(fx, fy);
    var progress = cl(((fx - mx) * uxg + (fy - my) * uyg) / 70, -1, 1);
    var align = cos(wr(ang - desired));
    var cross = 0, close = 0;
    for (var ej = 0; ej < ens.length; ej++) {
      var ee2 = ens[ej], e2x = G(ee2, 'x', mx), e2y = G(ee2, 'y', my);
      var de = dst(fx, fy, e2x, e2y);
      if (de < 230) close++;
      if (de > 560 || !los(e2x, e2y, fx, fy)) continue;
      var da = Math.abs(wr(atan2(fy - e2y, fx - e2x) - wr(ee2.angle)));
      if (da < 0.32) cross += (1 - da / 0.32) * cl(1 - de / 560, 0, 1);
    }
    var scoreV = -risk * RW
      + 1.15 * progress
      + (1.05 + 1.45 * aimW) * align
      + 0.65 * cl((cf - 18) / 26, -1, 1)
      - 1.15 * cross
      - 0.55 * Math.max(0, close - 1) * (ens.length >= 3 ? 1 : 0.35)
      + 0.10 * (mv === num(M.lm, 0) ? 1 : 0)
      + 0.07 * (tn === num(M.lt, 0) ? 1 : 0)
      - 0.06 * Math.abs(tn) - 0.16 * (mv < 0 ? 1 : 0);
    if (escaping) scoreV += (mv < 0 ? 1.3 : 0) + (tn === num(M.escTurn, 1) ? 0.95 : 0);
    if (solo) scoreV -= 0.22 * Math.abs(mv);
    if (!isFinite(scoreV)) scoreV = -1e17;
    if (scoreV > bestScore) { bestScore = scoreV; bm = mv; bt = tn; }
  }
  var moveOut = cl(bm, -1, 1), turnOut = cl(bt, -1, 1);
  M.lm = moveOut; M.lt = turnOut;

  /* ---------- 10. final fire decision ---------- */
  var fire = false;
  if (!solo && shoot && shoot.kind === 'detonate') {
    fire = true;                       // remote frag is time critical: bypass cooldown / rate gates
  } else if (!solo && !holdFire && shoot && cool <= 0 && gapOK &&
             shoot.q >= (shoot.kind === 'normal' ? minQ : 0.30)) {
    var na = wr(ma + turnOut * TSPD * DT);
    var aligned = Math.abs(wr(shoot.angle - ma)) <= shoot.tol && Math.abs(wr(shoot.angle - na)) <= shoot.tol;
    if (aligned) {
      if (shoot.charge ? charges > 0 : ammo > 0) {
        var reserveOK = !(shoot.kind === 'normal' && ammo <= 1 && shoot.q < 0.78 && ens.length >= 2);
        if (reserveOK) {
          if (shoot.kind === 'missile') {
            fire = los(mx, my, mx + cos(shoot.angle) * 24, my + sin(shoot.angle) * 24) &&
                   clearance(mx + cos(shoot.angle) * 18, my + sin(shoot.angle) * 18) >= 9;
          } else {
            fire = safeShot(shoot.angle, shoot.maxB, shoot.maxD, shoot.spread, shoot.kind === 'laser');
          }
        }
      }
    }
  }
  if (fire) M.lastFireT = time;
  if (!isFinite(moveOut)) moveOut = 0;
  if (!isFinite(turnOut)) turnOut = 0;
  return { move: moveOut, turn: turnOut, fire: !!fire };
}
