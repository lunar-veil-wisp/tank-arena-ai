function decide(state) {
  var mem = state && state.memory && typeof state.memory === 'object' ? state.memory : {};
  if (typeof mem.__tk !== 'function') {
    try { mem.__tk = makeKernel(); } catch (e) { return { move: 0, turn: 0, fire: false }; }
  }
  var out = null;
  try { out = mem.__tk(state, mem); } catch (e) { mem.__err = (mem.__err | 0) + 1; mem.__errMsg = String(e && e.stack ? e.stack : e); out = null; }
  if (!out || !isFinite(out.move) || !isFinite(out.turn)) return { move: 0, turn: 0, fire: false };
  return {
    move: out.move > 1 ? 1 : out.move < -1 ? -1 : out.move,
    turn: out.turn > 1 ? 1 : out.turn < -1 ? -1 : out.turn,
    fire: !!out.fire
  };

  function makeKernel() {
    var PI = Math.PI, TAU = PI * 2;
    var PAD = 16, CS = 96, COLS = 10, ROWS = 5, NC = 50;
    var TR = 13, BAR = 18, TS = 118, RSPD = 78, TURN = 3.4, DT = 1 / 60;
    var HS = 27, HDT = 1 / 30, HOR = HS * HDT, KP = HS + 1;
    var TCAP = 0.45;

    // ---------- geometry ----------
    var geoSig = NaN, W = [], cellW = [], NB = [], wStamp = new Int32Array(1), stampN = 1;
    var DM = new Int16Array(64), PRV = new Int16Array(64), MINED = new Int16Array(64), TMPD = new Int16Array(64), QU = new Int16Array(64);

    // ---------- trace buffers ----------
    var MAXS = 16;
    var SX = new Float64Array(MAXS), SY = new Float64Array(MAXS), SVX = new Float64Array(MAXS), SVY = new Float64Array(MAXS);
    var ST0 = new Float64Array(MAXS), ST1 = new Float64Array(MAXS), SB = new Int32Array(MAXS);
    var NS = 0, hnx = 0, hny = 0, tnx = 0, tny = 0, CA_T = 0;

    // ---------- threat buffers ----------
    var MAXT = 80;
    var TPX = new Float64Array(MAXT * KP), TPY = new Float64Array(MAXT * KP), TAR = new Uint8Array(MAXT * KP);
    var THR = new Float64Array(MAXT), TWT = new Float64Array(MAXT), TKIND = new Uint8Array(MAXT), TLIFE = new Float64Array(MAXT), TOWN = new Uint8Array(MAXT);
    var NT = 0;
    var CX = new Float64Array(KP), CY = new Float64Array(KP);
    var EN = [], MIS = [], LAS = [], BADPU = [];

    // shot result registers
    var RS_E = -1, RS_T = Infinity, RS_MISS = Infinity, RS_MS = Infinity, RS_B = 0;

    var IDLE = { move: 0, turn: 0, fire: false };
    var CANDS = [];
    (function () {
      var ms = [1, -1, 0], tts = [0.1, 0.25, 0.45, 0.9];
      for (var i = 0; i < ms.length; i++) {
        CANDS.push({ m: ms[i], t: 0, tt: 0 });
        for (var s = -1; s <= 1; s += 2) for (var k = 0; k < tts.length; k++) CANDS.push({ m: ms[i], t: s, tt: tts[k] });
      }
      CANDS.push({ m: 0.5, t: 0, tt: 0 });
      CANDS.push({ m: -0.5, t: 0, tt: 0 });
    })();

    var PUVAL = { shield: 3.0, laser: 3.4, missile: 1.9, shotgun: 2.1, gatling: 1.9, frag: 1.3 };

    function norm(a) {
      if (!(a === a)) return 0;
      while (a > PI) a -= TAU;
      while (a < -PI) a += TAU;
      return a;
    }
    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
    function colOf(x) { var c = Math.floor((x - PAD) / CS); return c < 0 ? 0 : c >= COLS ? COLS - 1 : c; }
    function rowOf(y) { var r = Math.floor((y - PAD) / CS); return r < 0 ? 0 : r >= ROWS ? ROWS - 1 : r; }
    function cellOf(x, y) { return rowOf(y) * COLS + colOf(x); }
    function cellCX(ci) { return PAD + ((ci % COLS) + 0.5) * CS; }
    function cellCY(ci) { return PAD + (Math.floor(ci / COLS) + 0.5) * CS; }

    function edgeBlocked(xm, ym, horiz) {
      for (var i = 0; i < W.length; i++) {
        var w = W[i];
        if (horiz) { if (w.h && Math.abs(w.y1 - ym) < 1 && xm >= w.x1 - 0.5 && xm <= w.x2 + 0.5) return true; }
        else if (!w.h && Math.abs(w.x1 - xm) < 1 && ym >= w.y1 - 0.5 && ym <= w.y2 + 0.5) return true;
      }
      return false;
    }

    function buildGeo(mz, sig) {
      geoSig = sig;
      PAD = isFinite(mz.pad) ? +mz.pad : 16;
      CS = isFinite(mz.cellSize) && mz.cellSize > 0 ? +mz.cellSize : 96;
      COLS = (mz.cols | 0) > 0 ? mz.cols | 0 : 10;
      ROWS = (mz.rows | 0) > 0 ? mz.rows | 0 : 5;
      NC = COLS * ROWS;
      W = [];
      var ws = mz.walls || [];
      for (var i = 0; i < ws.length; i++) {
        var w = ws[i];
        if (!w) continue;
        var x1 = Math.min(w.x1, w.x2), x2 = Math.max(w.x1, w.x2), y1 = Math.min(w.y1, w.y2), y2 = Math.max(w.y1, w.y2);
        if (!isFinite(x1 + x2 + y1 + y2)) continue;
        W.push({ x1: x1, y1: y1, x2: x2, y2: y2, h: y2 - y1 < x2 - x1 });
      }
      wStamp = new Int32Array(W.length + 1);
      stampN = 1;
      cellW = new Array(NC);
      NB = new Array(NC);
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          var lx = PAD + c * CS - 20, hx = PAD + (c + 1) * CS + 20, ly = PAD + r * CS - 20, hy = PAD + (r + 1) * CS + 20;
          var list = [];
          for (var j = 0; j < W.length; j++) {
            var q = W[j];
            if (q.x2 >= lx && q.x1 <= hx && q.y2 >= ly && q.y1 <= hy) list.push(j);
          }
          cellW[r * COLS + c] = list;
          var nb = [];
          var cx = PAD + (c + 0.5) * CS, cy = PAD + (r + 0.5) * CS;
          if (r > 0 && !edgeBlocked(cx, PAD + r * CS, true)) nb.push((r - 1) * COLS + c);
          if (r < ROWS - 1 && !edgeBlocked(cx, PAD + (r + 1) * CS, true)) nb.push((r + 1) * COLS + c);
          if (c > 0 && !edgeBlocked(PAD + c * CS, cy, false)) nb.push(r * COLS + c - 1);
          if (c < COLS - 1 && !edgeBlocked(PAD + (c + 1) * CS, cy, false)) nb.push(r * COLS + c + 1);
          NB[r * COLS + c] = nb;
        }
      }
      if (DM.length < NC) {
        DM = new Int16Array(NC); PRV = new Int16Array(NC); MINED = new Int16Array(NC); TMPD = new Int16Array(NC); QU = new Int16Array(NC);
      }
    }

    // ---------- capsule ray casting (matches engine bullet/wall collision radius) ----------
    function testWall(w, x, y, vx, vy, R, caps) {
      var best = Infinity, t, side, hx, hy;
      if (w.h) {
        if (vy !== 0) {
          side = y < w.y1 ? -1 : 1;
          if (side * vy < 0) {
            t = (w.y1 + side * R - y) / vy;
            if (t >= -1e-7) {
              hx = x + vx * t;
              if (hx >= w.x1 && hx <= w.x2) { best = t < 0 ? 0 : t; tnx = 0; tny = side; return best; }
            }
          }
        }
      } else if (vx !== 0) {
        side = x < w.x1 ? -1 : 1;
        if (side * vx < 0) {
          t = (w.x1 + side * R - x) / vx;
          if (t >= -1e-7) {
            hy = y + vy * t;
            if (hy >= w.y1 && hy <= w.y2) { best = t < 0 ? 0 : t; tnx = side; tny = 0; return best; }
          }
        }
      }
      if (caps && R > 0) {
        var vv = vx * vx + vy * vy;
        for (var e = 0; e < 2; e++) {
          var cx = e ? w.x2 : w.x1, cy = e ? w.y2 : w.y1;
          var dx = x - cx, dy = y - cy, b = dx * vx + dy * vy;
          if (b >= 0) continue;
          var c0 = dx * dx + dy * dy - R * R;
          if (c0 <= 0) {
            var L = Math.sqrt(dx * dx + dy * dy) || 1;
            if (0 < best) { best = 0; tnx = dx / L; tny = dy / L; }
            continue;
          }
          var disc = b * b - vv * c0;
          if (disc < 0) continue;
          t = (-b - Math.sqrt(disc)) / vv;
          if (t < best) {
            best = t;
            tnx = (x + vx * t - cx) / R;
            tny = (y + vy * t - cy) / R;
          }
        }
      }
      return best;
    }

    function rayHit(x, y, vx, vy, R, tMax, caps) {
      var c = Math.floor((x - PAD) / CS), r = Math.floor((y - PAD) / CS);
      if (c < 0) c = 0; else if (c >= COLS) c = COLS - 1;
      if (r < 0) r = 0; else if (r >= ROWS) r = ROWS - 1;
      var sc = vx > 0 ? 1 : vx < 0 ? -1 : 0, sr = vy > 0 ? 1 : vy < 0 ? -1 : 0;
      var tNX = sc > 0 ? (PAD + (c + 1) * CS - x) / vx : sc < 0 ? (PAD + c * CS - x) / vx : Infinity;
      var tNY = sr > 0 ? (PAD + (r + 1) * CS - y) / vy : sr < 0 ? (PAD + r * CS - y) / vy : Infinity;
      var dX = sc ? CS / Math.abs(vx) : Infinity, dY = sr ? CS / Math.abs(vy) : Infinity;
      var best = Infinity, bnx = 0, bny = 0;
      stampN++;
      if (stampN > 2000000000) { wStamp.fill(0); stampN = 1; }
      for (var guard = 0; guard < 40; guard++) {
        var list = cellW[r * COLS + c];
        for (var i = 0; i < list.length; i++) {
          var wi = list[i];
          if (wStamp[wi] === stampN) continue;
          wStamp[wi] = stampN;
          var t = testWall(W[wi], x, y, vx, vy, R, caps);
          if (t < best) { best = t; bnx = tnx; bny = tny; }
        }
        var tExit = tNX < tNY ? tNX : tNY;
        if (best <= tExit || tExit >= tMax) break;
        if (tNX < tNY) { c += sc; tNX += dX; if (c < 0 || c >= COLS) break; }
        else { r += sr; tNY += dY; if (r < 0 || r >= ROWS) break; }
      }
      if (best > tMax) return Infinity;
      hnx = bnx; hny = bny;
      return best;
    }

    function trace(x, y, vx, vy, R, T, maxB, caps) {
      NS = 0;
      var t = 0, b = 0;
      while (NS < MAXS) {
        var th = rayHit(x, y, vx, vy, R, T - t, caps);
        SX[NS] = x; SY[NS] = y; SVX[NS] = vx; SVY[NS] = vy; ST0[NS] = t; SB[NS] = b;
        if (th === Infinity) { ST1[NS] = T; NS++; return; }
        ST1[NS] = t + th; NS++;
        x += vx * th; y += vy * th; t += th;
        var dot = vx * hnx + vy * hny;
        vx -= 2 * dot * hnx; vy -= 2 * dot * hny;
        if (!caps) { var L = Math.sqrt(vx * vx + vy * vy) || 1; x += vx / L * 0.6; y += vy / L * 0.6; }
        else { x += hnx * 0.15; y += hny * 0.15; }
        b++;
        if (b > maxB || t >= T - 1e-9) return;
      }
    }

    function losClear(x1, y1, x2, y2) { return rayHit(x1, y1, x2 - x1, y2 - y1, 0, 1, false) === Infinity; }

    function wallDist(x, y) {
      var c = Math.floor((x - PAD) / CS), r = Math.floor((y - PAD) / CS);
      if (c < 0) c = 0; else if (c >= COLS) c = COLS - 1;
      if (r < 0) r = 0; else if (r >= ROWS) r = ROWS - 1;
      var list = cellW[r * COLS + c], best = 1e9;
      for (var i = 0; i < list.length; i++) {
        var w = W[list[i]], dx, dy;
        if (w.h) { dx = x < w.x1 ? w.x1 - x : x > w.x2 ? x - w.x2 : 0; dy = y - w.y1; }
        else { dy = y < w.y1 ? w.y1 - y : y > w.y2 ? y - w.y2 : 0; dx = x - w.x1; }
        var d = dx * dx + dy * dy;
        if (d < best) best = d;
      }
      return Math.sqrt(best);
    }

    var RX = 0, RY = 0;
    function resolveTank(x, y) {
      for (var it = 0; it < 2; it++) {
        var c = Math.floor((x - PAD) / CS), r = Math.floor((y - PAD) / CS);
        if (c < 0) c = 0; else if (c >= COLS) c = COLS - 1;
        if (r < 0) r = 0; else if (r >= ROWS) r = ROWS - 1;
        var list = cellW[r * COLS + c];
        for (var i = 0; i < list.length; i++) {
          var w = W[list[i]], cx, cy;
          if (w.h) { cx = x < w.x1 ? w.x1 : x > w.x2 ? w.x2 : x; cy = w.y1; }
          else { cy = y < w.y1 ? w.y1 : y > w.y2 ? w.y2 : y; cx = w.x1; }
          var dx = x - cx, dy = y - cy, d2 = dx * dx + dy * dy;
          if (d2 < 256) {
            var d = Math.sqrt(d2);
            if (d > 1e-6) { x += dx / d * (16 - d); y += dy / d * (16 - d); }
            else if (w.h) y += 16; else x += 16;
          }
        }
      }
      RX = x; RY = y;
    }

    function fatClear(x1, y1, x2, y2, clr) {
      var dx = x2 - x1, dy = y2 - y1, L = Math.sqrt(dx * dx + dy * dy);
      var n = Math.ceil(L / 9);
      for (var i = 1; i <= n; i++) {
        var f = i / n;
        if (wallDist(x1 + dx * f, y1 + dy * f) < clr) return false;
      }
      return true;
    }

    function distPtSeg(px, py, x1, y1, x2, y2) {
      var dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy, t = 0;
      if (L > 1e-9) { t = ((px - x1) * dx + (py - y1) * dy) / L; t = t < 0 ? 0 : t > 1 ? 1 : t; }
      var ex = x1 + dx * t - px, ey = y1 + dy * t - py;
      return Math.sqrt(ex * ex + ey * ey);
    }

    function caSeg(bx, by, bvx, bvy, ta, tb, ex, ey, evx, evy) {
      var rx = bx - ex, ry = by - ey, vx = bvx - evx, vy = bvy - evy;
      var vv = vx * vx + vy * vy, tau = 0, span = tb - ta;
      if (vv > 1e-9) { tau = -(rx * vx + ry * vy) / vv; tau = tau < 0 ? 0 : tau > span ? span : tau; }
      CA_T = ta + tau;
      var dx = rx + vx * tau, dy = ry + vy * tau;
      return Math.sqrt(dx * dx + dy * dy);
    }

    function caMove(si, ta, tb, e) {
      var best = Infinity, bt = ta, d;
      var s0 = ST0[si];
      if (ta < TCAP) {
        var t2 = tb < TCAP ? tb : TCAP;
        d = caSeg(SX[si] + SVX[si] * (ta - s0), SY[si] + SVY[si] * (ta - s0), SVX[si], SVY[si], ta, t2, e.x + e.vx * ta, e.y + e.vy * ta, e.vx, e.vy);
        best = d; bt = CA_T;
      }
      if (tb > TCAP) {
        var t1 = ta > TCAP ? ta : TCAP;
        d = caSeg(SX[si] + SVX[si] * (t1 - s0), SY[si] + SVY[si] * (t1 - s0), SVX[si], SVY[si], t1, tb, e.x + e.vx * TCAP, e.y + e.vy * TCAP, 0, 0);
        if (d < best) { best = d; bt = CA_T; }
      }
      CA_T = bt;
      return best;
    }

    // Evaluate a projectile shot. Returns 1 hit, 0 safe miss, -1 unsafe/blocked.
    function evalShot(px, py, ang, spd, rad, T, near) {
      RS_E = -1; RS_T = Infinity; RS_MISS = Infinity; RS_MS = Infinity; RS_B = 0;
      var c = Math.cos(ang), s = Math.sin(ang);
      var mx = px + c * BAR, my = py + s * BAR, R = rad + 3;
      if (!losClear(px, py, mx, my)) return -1;
      if (wallDist(mx, my) < R + 0.8) return -1;
      trace(mx, my, c * spd, s * spd, R, T, 6, true);
      var hitR = TR + rad - 0.5, thr = hitR + near;
      var tSelf = Infinity, bestT = Infinity, bestE = -1, bestMiss = Infinity, bestB = 0, bestMS = Infinity;
      for (var si = 0; si < NS; si++) {
        var t0 = ST0[si], t1 = ST1[si];
        if (t0 > bestT || t0 > tSelf) break;
        var ta = SB[si] > 0 ? t0 : (t0 > 0.14 ? t0 : 0.14);
        if (ta < t1) {
          var d = caSeg(SX[si] + SVX[si] * (ta - t0), SY[si] + SVY[si] * (ta - t0), SVX[si], SVY[si], ta, t1, px, py, 0, 0);
          var marg = CA_T < 1.1 ? 7 : 3;
          if (d < hitR + marg && CA_T < tSelf) tSelf = CA_T;
        }
        for (var i = 0; i < EN.length; i++) {
          var e = EN[i];
          var dA = caMove(si, t0, t1, e);
          if (dA < thr && CA_T < bestT) {
            bestT = CA_T; bestE = i; bestMiss = dA; bestB = SB[si];
            bestMS = caSeg(SX[si], SY[si], SVX[si], SVY[si], t0, t1, e.x, e.y, 0, 0);
          }
        }
      }
      if (tSelf < bestT) return -1;
      if (bestE < 0) return 0;
      RS_E = bestE; RS_T = bestT; RS_MISS = bestMiss; RS_MS = bestMS; RS_B = bestB;
      return 1;
    }

    // Laser: instant, 3 bounces, 950 px, segments vs wall center lines
    function evalLaser(px, py, ang) {
      RS_E = -1; RS_T = Infinity; RS_MISS = Infinity; RS_B = 0;
      var c = Math.cos(ang), s = Math.sin(ang);
      trace(px + c * 16, py + s * 16, c, s, 0, 950, 3, false);
      var bestE = -1, bestMiss = Infinity, bestB = 0, bestD = Infinity, acc = 0;
      for (var si = 0; si < NS; si++) {
        var x1 = SX[si], y1 = SY[si], L = ST1[si] - ST0[si];
        var x2 = x1 + SVX[si] * L, y2 = y1 + SVY[si] * L;
        if (SB[si] > 0 && distPtSeg(px, py, x1, y1, x2, y2) < 20) return -1;
        for (var i = 0; i < EN.length; i++) {
          var e = EN[i];
          var d = distPtSeg(e.x + e.vx * DT, e.y + e.vy * DT, x1, y1, x2, y2);
          if (d < 11.5 && (bestE < 0 || (e.sh ? 1 : 0) < (EN[bestE].sh ? 1 : 0) || d < bestMiss)) {
            bestE = i; bestMiss = d; bestB = SB[si]; bestD = acc;
          }
        }
        acc += L;
      }
      if (bestE < 0) return 0;
      RS_E = bestE; RS_MISS = bestMiss; RS_B = bestB; RS_T = bestD / 3000;
      return 1;
    }

    function bfs(src, D, P) {
      for (var i = 0; i < NC; i++) D[i] = -1;
      var h = 0, tl = 0;
      D[src] = 0; if (P) P[src] = -1;
      QU[tl++] = src;
      while (h < tl) {
        var cur = QU[h++], nb = NB[cur];
        for (var k = 0; k < nb.length; k++) {
          var n = nb[k];
          if (D[n] < 0) { D[n] = D[cur] + 1; if (P) P[n] = cur; QU[tl++] = n; }
        }
      }
    }

    function weaponParams(pu) {
      if (pu === 'gatling') return { spd: 305, rad: 2.6, T: 1.3, near: -2.5 };
      if (pu === 'shotgun') return { spd: 275, rad: 3.0, T: 1.1, near: -2.0 };
      if (pu === 'frag') return { spd: 190, rad: 5.2, T: 1.6, near: 14 };
      return { spd: 245, rad: 3.5, T: 1.9, near: -2.5 };
    }

    // ================= main =================
    return function run(st, M) {
      var me = st && st.me;
      if (!me || !isFinite(me.x) || !isFinite(me.y)) return IDLE;
      var mz = st.maze;
      if (mz && mz.walls && mz.walls.length) {
        var sig = mz.walls.length * 1000.5;
        for (var i = 0; i < mz.walls.length; i++) {
          var w0 = mz.walls[i];
          if (w0) sig += w0.x1 * 1.3 + w0.y1 * 2.7 + w0.x2 * 3.1 + w0.y2 * 5.9;
        }
        if (sig !== geoSig) buildGeo(mz, sig);
      }
      if (!W.length) return IDLE;

      var time = isFinite(st.time) ? st.time : 0;
      var px = me.x, py = me.y, pa = isFinite(me.angle) ? me.angle : 0;
      var myId = me.id;
      var myCell = cellOf(px, py);
      var pu = me.powerup || null;
      var ammo = isFinite(me.ammo) ? me.ammo : 0;
      var cdReady = !(me.cooldown > DT + 1e-6);
      var shield = !!me.hasShield;
      M.f = (M.f | 0) + 1;

      // ---------- enemies (velocity measured from position history) ----------
      var prev = M.prev || (M.prev = {});
      var enemiesIn = Array.isArray(st.enemies) ? st.enemies : [];
      EN = [];
      for (i = 0; i < enemiesIn.length; i++) {
        var e0 = enemiesIn[i];
        if (!e0 || !isFinite(e0.x) || !isFinite(e0.y)) continue;
        if (e0.id === myId) continue;
        var p0 = prev[e0.id], vx = 0, vy = 0;
        if (p0 && time > p0.t && time - p0.t < 0.2) {
          var dtt = time - p0.t;
          vx = (e0.x - p0.x) / dtt; vy = (e0.y - p0.y) / dtt;
          if (vx * vx + vy * vy > 160 * 160) { vx = p0.vx; vy = p0.vy; }
          vx = 0.6 * vx + 0.4 * p0.vx; vy = 0.6 * vy + 0.4 * p0.vy;
        } else if (isFinite(e0.vx) && isFinite(e0.vy)) { vx = e0.vx * 0.5; vy = e0.vy * 0.5; }
        prev[e0.id] = { x: e0.x, y: e0.y, t: time, vx: vx, vy: vy };
        EN.push({ id: e0.id, x: e0.x, y: e0.y, vx: vx, vy: vy, a: isFinite(e0.angle) ? e0.angle : 0, sh: !!e0.hasShield, pu: e0.powerup || null, cell: cellOf(e0.x, e0.y), d: Math.hypot(e0.x - px, e0.y - py) });
      }
      var nE = EN.length;

      // ---------- BFS ----------
      bfs(myCell, DM, PRV);
      for (i = 0; i < NC; i++) MINED[i] = 999;
      for (i = 0; i < nE; i++) {
        bfs(EN[i].cell, TMPD, null);
        EN[i].pd = DM[EN[i].cell] < 0 ? 99 : DM[EN[i].cell];
        for (var k = 0; k < NC; k++) if (TMPD[k] >= 0 && TMPD[k] < MINED[k]) MINED[k] = TMPD[k];
      }

      // ---------- threats ----------
      var bullets = Array.isArray(st.bullets) ? st.bullets : [];
      NT = 0; MIS = []; LAS = [];
      var myFrag = null;
      for (i = 0; i < bullets.length && NT < MAXT - 12; i++) {
        var b = bullets[i];
        if (!b || !isFinite(b.x) || !isFinite(b.y) || !isFinite(b.vx) || !isFinite(b.vy)) continue;
        var own = b.ownerId === myId;
        var bt = b.type || 'standard';
        var life = isFinite(b.lifeLeft) ? b.lifeLeft : 3;
        if (life <= 0) continue;
        if (own && bt === 'frag') myFrag = b;
        var spd = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
        var dist = Math.hypot(b.x - px, b.y - py);
        if (bt === 'missile') {
          if (dist < 520) MIS.push({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, age: b.age || 0, own: own, life: life });
          continue;
        }
        if (spd < 1) continue;
        if (dist - spd * Math.min(HOR, life) > 120) continue;
        var rad = isFinite(b.radius) ? b.radius : 3.5;
        trace(b.x, b.y, b.vx, b.vy, rad + 3, Math.min(HOR, life), 10, true);
        var base = NT * KP, s = 0, age = b.age || 0, b0 = b.bounces || 0;
        var lastEnd = ST1[NS - 1];
        for (k = 0; k < KP; k++) {
          var tk = k * HDT, idx = base + k;
          while (s < NS - 1 && tk > ST1[s]) s++;
          if (tk > lastEnd + 1e-9 || tk > life) { TAR[idx] = 0; TPX[idx] = k ? TPX[idx - 1] : b.x; TPY[idx] = k ? TPY[idx - 1] : b.y; continue; }
          var dd = tk - ST0[s];
          TPX[idx] = SX[s] + SVX[s] * dd; TPY[idx] = SY[s] + SVY[s] * dd;
          TAR[idx] = (!own || b0 > 0 || SB[s] > 0 || age + tk >= 0.14) ? 1 : 0;
        }
        var reach = false, hrr = TR + rad + 24;
        for (k = 0; k < KP; k++) {
          if (!TAR[base + k]) continue;
          var ddx = TPX[base + k] - px, ddy = TPY[base + k] - py;
          var lim0 = hrr + TS * k * HDT;
          if (ddx * ddx + ddy * ddy < lim0 * lim0) { reach = true; break; }
        }
        if (!reach && bt !== 'frag') continue;
        THR[NT] = TR + rad - 0.5;
        TWT[NT] = 1;
        TKIND[NT] = bt === 'frag' ? (own ? 3 : 2) : 0;
        TLIFE[NT] = life;
        TOWN[NT] = own ? 1 : 0;
        NT++;
      }

      // virtual threats: enemy barrels that could fire now
      for (i = 0; i < nE && NT < MAXT - 4; i++) {
        var en = EN[i];
        if (en.d > 340) continue;
        if (en.pu === 'laser') {
          var lc = Math.cos(en.a), ls = Math.sin(en.a);
          trace(en.x + lc * 16, en.y + ls * 16, lc, ls, 0, 950, 3, false);
          var segs = [];
          for (s = 0; s < NS; s++) {
            var L0 = ST1[s] - ST0[s];
            segs.push(SX[s], SY[s], SX[s] + SVX[s] * L0, SY[s] + SVY[s] * L0);
          }
          LAS.push({ segs: segs, x: en.x, y: en.y });
          continue;
        }
        var vspd = en.pu === 'gatling' ? 305 : en.pu === 'shotgun' ? 275 : 245;
        var spreads = en.pu === 'shotgun' ? [-0.13, 0, 0.13] : en.pu === 'gatling' ? [-0.08, 0.08] : [0];
        for (var sp = 0; sp < spreads.length; sp++) {
          var va = en.a + spreads[sp], vc = Math.cos(va), vs = Math.sin(va);
          var vmx = en.x + vc * BAR, vmy = en.y + vs * BAR;
          if (!losClear(en.x, en.y, vmx, vmy)) continue;
          trace(vmx, vmy, vc * vspd, vs * vspd, 6.5, HOR, 3, true);
          var near = false;
          for (s = 0; s < NS && !near; s++) {
            var Ls = ST1[s] - ST0[s];
            if (distPtSeg(px, py, SX[s], SY[s], SX[s] + SVX[s] * Ls, SY[s] + SVY[s] * Ls) < 70) near = true;
          }
          if (!near) continue;
          base = NT * KP; s = 0;
          for (k = 0; k < KP; k++) {
            var tv = k * HDT - DT;
            idx = base + k;
            if (tv < 0) { TAR[idx] = 0; TPX[idx] = vmx; TPY[idx] = vmy; continue; }
            while (s < NS - 1 && tv > ST1[s]) s++;
            if (tv > ST1[NS - 1]) { TAR[idx] = 0; TPX[idx] = TPX[idx - 1]; TPY[idx] = TPY[idx - 1]; continue; }
            var dv = tv - ST0[s];
            TPX[idx] = SX[s] + SVX[s] * dv; TPY[idx] = SY[s] + SVY[s] * dv;
            TAR[idx] = 1;
          }
          THR[NT] = TR + 3;
          TWT[NT] = (en.d < 150 ? 0.32 : 0.2) / spreads.length * (spreads.length > 1 ? 1.6 : 1);
          TKIND[NT] = 0; TLIFE[NT] = 9; TOWN[NT] = 0;
          NT++;
        }
      }

      // unwanted powerups (would replace a better weapon)
      var pus = Array.isArray(st.powerups) ? st.powerups : [];
      BADPU = [];
      var curVal = pu ? (PUVAL[pu] || 1) : 0;
      for (i = 0; i < pus.length; i++) {
        var pp = pus[i];
        if (!pp || !isFinite(pp.x)) continue;
        if (pp.type !== 'shield' && pu && (PUVAL[pp.type] || 1) < curVal - 0.05) BADPU.push(pp);
      }

      // ================= BRAIN: desired action =================
      var dM = 0, dT = 0, aimAng = null, aimE = -1;
      var wp = weaponParams(pu);
      var canShootSoon = nE > 0 && (pu ? true : ammo > 0) && !(myFrag && pu === null);

      // ---- shot search (direct lead + 1-bounce mirrors + throttled multi-bounce sweep) ----
      var doSearch = cdReady || (M.f & 1) === 0 || M.aimAng == null || !(time - (M.aimTime || -9) < 0.1);
      if (canShootSoon && pu !== 'missile' && !doSearch) {
        if (M.aimAng != null) {
          for (i = 0; i < nE; i++) if (EN[i].id === M.aimId) { aimAng = M.aimAng; aimE = i; }
        }
      }
      if (canShootSoon && pu !== 'missile' && doSearch) {
        var bestSc = Infinity, bestA = null, bestE = -1;
        var evalCand = function (ang) {
          var r = pu === 'laser' ? evalLaser(px, py, ang) : evalShot(px, py, ang, wp.spd, wp.rad, wp.T, wp.near);
          if (r !== 1) return r;
          var tc = Math.abs(norm(ang - pa)) / TURN;
          var sc = RS_T + tc + 0.05 * RS_B + (EN[RS_E].sh ? 0.6 : 0) + (pu === 'laser' ? 0 : (RS_MS < TR + wp.rad ? 0 : 0.2));
          if (sc < bestSc) { bestSc = sc; bestA = ang; bestE = RS_E; }
          return r;
        };
        var R0 = (pu === 'laser' ? 0 : wp.rad + 3);
        for (i = 0; i < nE; i++) {
          en = EN[i];
          if (en.d > 700) continue;
          if (pu === 'laser') {
            evalCand(Math.atan2(en.y + en.vy * DT - py, en.x + en.vx * DT - px));
          } else {
            var tl = Math.max(0, (en.d - BAR) / wp.spd);
            for (var it = 0; it < 3; it++) {
              var tt2 = Math.min(tl, TCAP);
              var lx = en.x + en.vx * tt2, ly = en.y + en.vy * tt2;
              tl = Math.max(0, (Math.hypot(lx - px, ly - py) - BAR) / wp.spd);
            }
            tt2 = Math.min(tl, TCAP);
            evalCand(Math.atan2(en.y + en.vy * tt2 - py, en.x + en.vx * tt2 - px));
            evalCand(Math.atan2(en.y - py, en.x - px));
          }
          if (en.d > 520 && pu !== 'laser') continue;
          var spdM = pu === 'laser' ? 1e9 : wp.spd;
          for (var cc = 0; cc <= COLS; cc++) {
            var X = PAD + cc * CS;
            if ((px < X) !== (en.x < X)) continue;
            var Lx = px < X ? X - R0 : X + R0;
            if (Math.abs(Lx - px) < 4) continue;
            var tf = (Math.abs(Lx - px) + Math.abs(Lx - en.x) + Math.abs(en.y - py)) / spdM;
            tt2 = Math.min(tf, TCAP);
            var ex = en.x + en.vx * tt2, ey = en.y + en.vy * tt2;
            var mxx = 2 * Lx - ex;
            var yb = py + (ey - py) * (Lx - px) / (mxx - px);
            var rb = Math.floor((yb - PAD) / CS);
            if (rb < 0 || rb >= ROWS) continue;
            if (wallDist(X, yb) > 0.5) continue;
            evalCand(Math.atan2(ey - py, mxx - px));
          }
          for (var rr = 0; rr <= ROWS; rr++) {
            var Y = PAD + rr * CS;
            if ((py < Y) !== (en.y < Y)) continue;
            var Ly = py < Y ? Y - R0 : Y + R0;
            if (Math.abs(Ly - py) < 4) continue;
            tf = (Math.abs(Ly - py) + Math.abs(Ly - en.y) + Math.abs(en.x - px)) / spdM;
            tt2 = Math.min(tf, TCAP);
            ex = en.x + en.vx * tt2; ey = en.y + en.vy * tt2;
            var myy = 2 * Ly - ey;
            var xb = px + (ex - px) * (Ly - py) / (myy - py);
            var cb = Math.floor((xb - PAD) / CS);
            if (cb < 0 || cb >= COLS) continue;
            if (wallDist(xb, Y) > 0.5) continue;
            evalCand(Math.atan2(myy - py, ex - px));
          }
        }
        var NSW = pu === 'laser' ? 360 : 240;
        var PER = pu === 'laser' ? 48 : 16;
        if (!M.sw || M.sw.length !== NSW) { M.sw = new Float64Array(NSW); M.swk = 0; for (i = 0; i < NSW; i++) M.sw[i] = -9; }
        var sw = M.sw;
        for (i = 0; i < PER; i++) {
          var kk = M.swk; M.swk = (M.swk + 1) % NSW;
          var sa = -PI + (kk + 0.5) * TAU / NSW;
          var rr2 = evalCand(sa);
          sw[kk] = rr2 === 1 ? time : -9;
        }
        var picks = [];
        for (i = 0; i < NSW; i++) {
          if (time - sw[i] < 0.22 && time !== sw[i]) {
            var ang2 = -PI + (i + 0.5) * TAU / NSW;
            picks.push([Math.abs(norm(ang2 - pa)), ang2]);
          }
        }
        if (picks.length) {
          picks.sort(function (a, b2) { return a[0] - b2[0]; });
          for (i = 0; i < picks.length && i < 4; i++) {
            var rc = evalCand(picks[i][1]);
            if (rc !== 1) { var ix = Math.floor((picks[i][1] + PI) / TAU * NSW); if (ix >= 0 && ix < NSW) sw[ix] = -9; }
          }
        }
        if (bestA !== null) {
          var cA = bestA, cMiss = Infinity;
          var r0 = pu === 'laser' ? evalLaser(px, py, cA) : evalShot(px, py, cA, wp.spd, wp.rad, wp.T, wp.near);
          if (r0 === 1) cMiss = RS_MISS;
          var steps = pu === 'laser' ? [0.004, -0.004, 0.008, -0.008] : [0.006, -0.006, 0.012, -0.012];
          for (i = 0; i < steps.length; i++) {
            var a2 = bestA + steps[i];
            var r1 = pu === 'laser' ? evalLaser(px, py, a2) : evalShot(px, py, a2, wp.spd, wp.rad, wp.T, wp.near);
            if (r1 === 1 && RS_MISS < cMiss - 0.3) { cMiss = RS_MISS; cA = a2; }
          }
          aimAng = norm(cA); aimE = bestE;
          M.aimSc = bestSc;
        }
        M.aimAng = aimAng; M.aimTime = time; M.aimId = aimE >= 0 ? EN[aimE].id : null;
      }

      // ---- navigation goal ----
      var goalX = px, goalY = py, goalCell = myCell, mode = 'idle', tgt = null;
      var aggr = time < 25 ? 0.9 : time < 50 ? 1.3 : time < 75 ? 2.0 : time < 95 ? 3.2 : 5;
      if (shield) aggr *= 1.4;
      if (pu === 'laser' || pu === 'missile' || pu === 'shotgun') aggr *= 1.6;
      if (nE === 1) aggr *= 1.3;
      var noWeapon = !pu && ammo <= 0;
      var bestG = -1;
      for (i = 0; i < pus.length; i++) {
        pp = pus[i];
        if (!pp || !isFinite(pp.x)) continue;
        var v = PUVAL[pp.type] || 1;
        if (pp.type === 'shield') { if (shield) continue; }
        else if (pu) { v = v - curVal * 0.9; if (v <= 0.15) continue; }
        var ci = cellOf(pp.x, pp.y), dm = DM[ci];
        if (dm < 0) continue;
        var de = MINED[ci];
        if (de < dm) v *= 0.3; else if (de === dm) v *= 0.7;
        var sc2 = v / (1 + dm * 0.85 + Math.hypot(pp.x - px, pp.y - py) / 400);
        if (noWeapon) sc2 *= 1.5;
        if (sc2 > bestG) { bestG = sc2; goalX = pp.x; goalY = pp.y; goalCell = ci; mode = 'pu'; }
      }
      if (nE > 0) {
        var bestTe = null, bestTs = Infinity;
        for (i = 0; i < nE; i++) {
          en = EN[i];
          var cost = en.pd + en.d / 300 + (en.sh ? 1.5 : 0) + (en.pu === 'laser' ? 1 : 0);
          if (cost < bestTs) { bestTs = cost; bestTe = en; }
        }
        tgt = bestTe;
        var es = noWeapon ? 0 : aggr / (1 + tgt.pd * 1.1);
        if (es > bestG) { bestG = es; mode = 'hunt'; goalX = tgt.x; goalY = tgt.y; goalCell = tgt.cell; }
      }
      if (mode === 'idle' || (noWeapon && mode !== 'pu')) {
        var bestR = -1e9;
        for (ci = 0; ci < NC; ci++) {
          if (DM[ci] < 0 || DM[ci] > 3) continue;
          var nw = 4 - NB[ci].length;
          var scr = Math.min(MINED[ci], 6) * 1.0 - DM[ci] * 0.35 - (nw >= 3 ? 0.8 : 0);
          if (scr > bestR) { bestR = scr; goalCell = ci; }
        }
        goalX = cellCX(goalCell); goalY = cellCY(goalCell); mode = 'retreat';
      }

      // homing missile chasing me? flee
      var missileChase = false;
      for (i = 0; i < MIS.length; i++) {
        var mi = MIS[i];
        if (mi.own && mi.age < 1.2) continue;
        var dme = Math.hypot(mi.x - px, mi.y - py), closerOther = false;
        for (k = 0; k < nE; k++) if (Math.hypot(mi.x - EN[k].x, mi.y - EN[k].y) < dme) { closerOther = true; break; }
        if (!closerOther && dme < 330) { missileChase = true; M.misX = mi.x; M.misY = mi.y; }
      }
      if (missileChase) {
        var bestMc = -1e9;
        for (ci = 0; ci < NC; ci++) {
          if (DM[ci] < 0 || DM[ci] > 3) continue;
          var mcs = Math.hypot(cellCX(ci) - M.misX, cellCY(ci) - M.misY) - 60 * Math.min(MINED[ci], 3) - 25 * DM[ci];
          if (mcs > bestMc) { bestMc = mcs; goalCell = ci; }
        }
        goalX = cellCX(goalCell); goalY = cellCY(goalCell); mode = 'retreat';
      }

      // ---- carrot / path following with corner cutting ----
      var navX = goalX, navY = goalY;
      if (goalCell !== myCell && DM[goalCell] > 0) {
        var chain = [], cur = goalCell, guard = 0;
        while (cur !== myCell && cur >= 0 && guard++ < 60) { chain.push(cur); cur = PRV[cur]; }
        chain.reverse();
        var wps = [];
        for (i = 0; i < chain.length; i++) wps.push([cellCX(chain[i]), cellCY(chain[i])]);
        if (mode !== 'retreat') wps[wps.length - 1] = [goalX, goalY];
        navX = wps[0][0]; navY = wps[0][1];
        for (i = Math.min(3, wps.length - 1); i >= 1; i--) {
          if (fatClear(px, py, wps[i][0], wps[i][1], 14.5)) { navX = wps[i][0]; navY = wps[i][1]; break; }
        }
        if (i < 1 && !fatClear(px, py, navX, navY, 12)) {
          var ccx = cellCX(myCell), ccy = cellCY(myCell);
          if (Math.hypot(ccx - px, ccy - py) > 10) {
            var toWx = navX - ccx, toWy = navY - ccy, Lw = Math.hypot(toWx, toWy) || 1;
            navX = ccx + toWx / Lw * 20; navY = ccy + toWy / Lw * 20;
          }
        }
      }
      var navAng = Math.atan2(navY - py, navX - px), navDist = Math.hypot(navX - px, navY - py);

      // ---- compose desired action ----
      var navDiff = norm(navAng - pa);
      var navM = Math.abs(navDiff) < 0.35 ? 1 : Math.abs(navDiff) < 0.8 ? 0.6 : Math.abs(navDiff) < 1.5 ? 0.15 : 0;
      if (navDist < 6) navM = 0;
      var navT = clamp(navDiff * 5, -1, 1);

      var los = tgt ? (tgt.d < 600 && losClear(px, py, tgt.x, tgt.y)) : false;
      var holdDist = pu === 'shotgun' ? 120 : pu === 'gatling' ? 150 : pu === 'frag' ? 170 : 190;
      if (aimAng !== null && (M.aimSc < 1.6 || mode !== 'pu')) {
        var ad = norm(aimAng - pa);
        dT = clamp(ad / (TURN * DT), -1, 1);
        dM = 0;
        if (mode === 'pu' && navDist > 10 && Math.abs(navDiff) < 0.5 && Math.abs(ad) < 0.6) dM = 0.5;
        var ae = EN[aimE];
        if (ae && ae.d < 95) dM = -0.6;
      } else if (mode === 'hunt' && tgt && los && tgt.d < holdDist + 60 && canShootSoon) {
        var fa = Math.atan2(tgt.y - py, tgt.x - px), fd = norm(fa - pa);
        dT = clamp(fd / (TURN * DT), -1, 1);
        dM = tgt.d < holdDist - 50 ? -0.6 : 0;
      } else {
        dM = navM; dT = navT;
      }
      if (pu === 'missile' && tgt && cdReady && !missileChase) { dM = navM; dT = navT; }

      // anti-stuck
      if (!M.stk) M.stk = { x: px, y: py, t: time, want: 0, n: 0 };
      M.stk.want += Math.abs(dM) > 0.3 ? 1 : 0; M.stk.n++;
      if (time - M.stk.t > 0.6) {
        if (Math.hypot(px - M.stk.x, py - M.stk.y) < 5 && M.stk.want > M.stk.n * 0.7) {
          M.unstuckT = time + 0.35; M.unstuckTurn = Math.random() < 0.5 ? 1 : -1;
        }
        M.stk = { x: px, y: py, t: time, want: 0, n: 0 };
      }
      if (M.unstuckT && time < M.unstuckT) { dM = -1; dT = M.unstuckTurn || 1; }

      // ================= ROLLOUT SAFETY (candidate maneuver scoring) =================
      var hasHaz = NT > 0 || MIS.length > 0 || LAS.length > 0 || BADPU.length > 0;
      var outM = dM, outT = dT;
      if (hasHaz) {
        var hitScale = shield ? 0.45 : 1;
        var costCand = function (m, tu, tt, bound) {
          var x = px, y = py, a = pa;
          CX[0] = x; CY[0] = y;
          var vsp = m >= 0 ? m * TS : m * RSPD;
          for (var k2 = 1; k2 < KP; k2++) {
            if ((k2 - 1) * HDT < tt) a += tu * TURN * HDT;
            x += Math.cos(a) * vsp * HDT; y += Math.sin(a) * vsp * HDT;
            resolveTank(x, y); x = RX; y = RY;
            CX[k2] = x; CY[k2] = y;
          }
          var cost2 = 0;
          for (var j = 0; j < NT; j++) {
            var hr = THR[j], wt = TWT[j] * hitScale, bs = j * KP, soft = 0;
            var kind = TKIND[j];
            for (k2 = 1; k2 < KP; k2++) {
              if (!TAR[bs + k2] && !TAR[bs + k2 - 1]) continue;
              var r0x = TPX[bs + k2 - 1] - CX[k2 - 1], r0y = TPY[bs + k2 - 1] - CY[k2 - 1];
              var rvx = (TPX[bs + k2] - TPX[bs + k2 - 1]) - (CX[k2] - CX[k2 - 1]);
              var rvy = (TPY[bs + k2] - TPY[bs + k2 - 1]) - (CY[k2] - CY[k2 - 1]);
              var vv = rvx * rvx + rvy * rvy, tau = 0;
              if (vv > 1e-9) { tau = -(r0x * rvx + r0y * rvy) / vv; tau = tau < 0 ? 0 : tau > 1 ? 1 : tau; }
              var qx = r0x + rvx * tau, qy = r0y + rvy * tau;
              var d = Math.sqrt(qx * qx + qy * qy);
              var tkk = (k2 - 1 + tau) * HDT;
              var mg = 1.5 + 5 * tkk;
              if (d < hr + mg) { soft = -1; cost2 += wt * (1000 + 700 * (HOR - tkk) / HOR); break; }
              var band = d - hr - mg;
              if (band < 18) { var sv = (18 - band) * (18 - band) * 0.03 / (1 + 2 * tkk); if (sv > soft) soft = sv; }
              if (kind >= 2) {
                var tLeft = TLIFE[j] - tkk;
                if (tLeft < 0.15 && d < 130) { var fz = (130 - d) * 5; if (fz > soft) soft = fz; }
                else if (kind === 2 && d < 85) { var fz2 = (85 - d) * 2.2; if (fz2 > soft) soft = fz2; }
              }
            }
            if (soft > 0) cost2 += soft * wt;
            if (cost2 > bound) return cost2;
          }
          for (j = 0; j < MIS.length; j++) {
            var ms = MIS[j];
            var mxp = ms.x, myp = ms.y, mvx = ms.vx, mvy = ms.vy, msp = Math.sqrt(mvx * mvx + mvy * mvy) || 175;
            if (!losClear(mxp, myp, px, py)) {
              var dmz = Math.hypot(mxp - px, myp - py);
              if (dmz < 200) cost2 += (200 - dmz) * 0.3 * hitScale;
              continue;
            }
            for (k2 = 1; k2 < KP; k2++) {
              var tq = k2 * HDT;
              var meElig = !(ms.own && ms.age + tq < 1.5);
              var tx = 0, ty = 0, bd = Infinity, isMe = false;
              if (meElig) { bd = Math.hypot(CX[k2 - 1] - mxp, CY[k2 - 1] - myp); tx = CX[k2 - 1]; ty = CY[k2 - 1]; isMe = true; }
              for (var q = 0; q < nE; q++) {
                var dq = Math.hypot(EN[q].x - mxp, EN[q].y - myp);
                if (dq < bd) { bd = dq; tx = EN[q].x; ty = EN[q].y; isMe = false; }
              }
              if (bd === Infinity) break;
              var des = Math.atan2(ty - myp, tx - mxp), curA = Math.atan2(mvy, mvx);
              var df = norm(des - curA), mt = 5.5 * HDT;
              curA += df > mt ? mt : df < -mt ? -mt : df;
              mvx = Math.cos(curA) * msp; mvy = Math.sin(curA) * msp;
              mxp += mvx * HDT; myp += mvy * HDT;
              if (tq > ms.life) break;
              var dm2 = Math.hypot(mxp - CX[k2], myp - CY[k2]);
              if (meElig && dm2 < 17 + 2 + 3 * tq) { cost2 += hitScale * (900 + 600 * (HOR - tq) / HOR); break; }
              if (!isMe && k2 > 6) break;
            }
            if (cost2 > bound) return cost2;
          }
          for (j = 0; j < LAS.length; j++) {
            var sg = LAS[j].segs, worst = 0;
            for (k2 = 1; k2 < 13; k2++) {
              for (q = 0; q < sg.length; q += 4) {
                var dl = distPtSeg(CX[k2], CY[k2], sg[q], sg[q + 1], sg[q + 2], sg[q + 3]);
                if (dl < 26) { var lv = 380 * (1 - k2 / 15); if (lv > worst) worst = lv; }
              }
            }
            if (losClear(LAS[j].x, LAS[j].y, CX[HS], CY[HS])) worst += 25;
            cost2 += worst * hitScale;
          }
          for (j = 0; j < BADPU.length; j++) {
            for (k2 = 1; k2 < 16; k2 += 2) {
              if (Math.hypot(CX[k2] - BADPU[j].x, CY[k2] - BADPU[j].y) < 30) { cost2 += 60; break; }
            }
          }
          return cost2;
        };
        var dCost = costCand(dM, dT, HOR, Infinity);
        if (dCost > 3.5) {
          var bestC = dCost, bm = dM, bt2 = dT;
          for (i = 0; i < CANDS.length; i++) {
            var cd = CANDS[i];
            var pref = 1.5 + 2.5 * Math.abs(cd.m - dM) + 1.5 * Math.abs(cd.t - dT) * Math.min(1, cd.tt / 0.45);
            if (pref >= bestC) continue;
            var cc2 = costCand(cd.m, cd.t, cd.tt, bestC - pref) + pref;
            if (cc2 < bestC) { bestC = cc2; bm = cd.m; bt2 = cd.t; }
          }
          outM = bm; outT = bt2;
        }
      }

      // ================= FIRE DECISION (evaluated on next-frame pose) =================
      var fire = false;
      if (nE > 0) {
        var na = norm(pa + outT * TURN * DT);
        var vsp2 = outM >= 0 ? outM * TS : outM * RSPD;
        resolveTank(px + Math.cos(na) * vsp2 * DT, py + Math.sin(na) * vsp2 * DT);
        var fx = RX, fy = RY;
        if (myFrag) {
          if (cdReady && (myFrag.age || 0) > 0.29) {
            var bx = myFrag.x + myFrag.vx * DT, by = myFrag.y + myFrag.vy * DT;
            var dMe = Math.hypot(bx - fx, by - fy);
            var best2 = Infinity, closing = false;
            for (i = 0; i < nE; i++) {
              en = EN[i];
              var de2 = Math.hypot(bx - en.x, by - en.y);
              if (de2 < best2) {
                best2 = de2;
                var nxp = bx + myFrag.vx * 0.05 - (en.x + en.vx * 0.05), nyp = by + myFrag.vy * 0.05 - (en.y + en.vy * 0.05);
                closing = Math.hypot(nxp, nyp) < de2 - 0.5;
              }
            }
            if ((dMe > 105 || shield) && (best2 < 30 || (best2 < 46 && !closing))) fire = true;
          }
        } else if (cdReady) {
          if (pu === 'laser') {
            if (evalLaser(fx, fy, na) === 1) fire = true;
          } else if (pu === 'missile') {
            var nearOk = false;
            for (i = 0; i < nE; i++) if (EN[i].pd <= 2 || (EN[i].pd <= 3 && EN[i].d < 270)) nearOk = true;
            var mcx = fx + Math.cos(na) * 46, mcy = fy + Math.sin(na) * 46;
            if (nearOk && losClear(fx, fy, mcx, mcy) && wallDist(fx + Math.cos(na) * BAR, fy + Math.sin(na) * BAR) > 9) fire = true;
          } else if (pu === 'shotgun') {
            if (evalShot(fx, fy, na, 275, 3.0, 1.1, -2) === 1 && RS_T < 0.75) {
              var ok = true, offs = [-0.26, -0.13, 0.13, 0.26];
              for (i = 0; i < 4 && ok; i++) if (evalShot(fx, fy, na + offs[i], 275, 3.0, 1.6, -2) === -1) ok = false;
              if (ok) fire = true;
            }
          } else if (pu === 'gatling') {
            if (evalShot(fx, fy, na, 305, 2.6, 1.3, -2.5) === 1 && RS_T < 0.85) {
              if (evalShot(fx, fy, na - 0.12, 305, 2.6, 1.6, -2) !== -1 && evalShot(fx, fy, na + 0.12, 305, 2.6, 1.6, -2) !== -1) fire = true;
            }
          } else if (pu === 'frag') {
            if (evalShot(fx, fy, na, 190, 5.2, 1.6, 14) === 1 && RS_T < 1.5 && RS_T > 0.2) {
              var hx2 = EN[RS_E].x, hy2 = EN[RS_E].y;
              if (Math.hypot(hx2 - fx, hy2 - fy) > 95 || shield) fire = true;
            }
          } else if (ammo > 0) {
            var r3 = evalShot(fx, fy, na, 245, 3.5, 1.9, -2.5);
            if (r3 === 1) {
              var lim = ammo >= 5 ? 1.55 : ammo === 4 ? 1.35 : ammo === 3 ? 1.1 : ammo === 2 ? 0.85 : 0.6;
              if (time > 60) lim += 0.25;
              var tE = EN[RS_E];
              var robust = RS_T < 0.42 || RS_MS < TR + 3.5 + 3 || RS_MISS < 5;
              var pend = M.pend || (M.pend = {});
              var pendOk = !(pend[tE.id] > time) || ammo >= 4 || RS_T < 0.3;
              if (RS_T <= lim && robust && pendOk) {
                fire = true;
                pend[tE.id] = time + Math.min(RS_T, 1.2) + 0.08;
              }
            }
          }
        }
      }
      return { move: outM, turn: outT, fire: fire };
    };
  }
}
