(function (global) {
  'use strict';

  const TA = (global.TankArena = global.TankArena || {});
  const C = TA.CONSTANTS;

  const Physics = {
    // Closest point on line segment AB to point P
    closestPointOnSegment(px, py, x1, y1, x2, y2) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) return { x: x1, y: y1 };
      let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      return { x: x1 + t * dx, y: y1 + t * dy };
    },

    // Resolve circle against all maze wall segments (3 iterations for smooth corner sliding)
    resolveCircleMaze(entity, radius, walls) {
      const minDist = radius + C.WALL_HALF;
      for (let iter = 0; iter < 3; iter++) {
        for (let i = 0; i < walls.length; i++) {
          const w = walls[i];
          const cp = this.closestPointOnSegment(entity.x, entity.y, w.x1, w.y1, w.x2, w.y2);
          const dx = entity.x - cp.x;
          const dy = entity.y - cp.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq);
            if (dist > 1e-6) {
              const overlap = minDist - dist;
              entity.x += (dx / dist) * overlap;
              entity.y += (dy / dist) * overlap;
            } else {
              // Fallback push orthogonal to wall
              if (w.orientation === 'h') entity.y += minDist;
              else entity.x += minDist;
            }
          }
        }
      }
    },

    // Segment vs Segment intersection (returns param t in [0, 1] for seg1, or null)
    segmentIntersection(ax, ay, bx, by, cx, cy, dx, dy) {
      const rX = bx - ax;
      const rY = by - ay;
      const sX = dx - cx;
      const sY = dy - cy;
      const denom = rX * sY - rY * sX;
      if (Math.abs(denom) < 1e-9) return null;
      const uNum = (cx - ax) * rY - (cy - ay) * rX;
      const tNum = (cx - ax) * sY - (cy - ay) * sX;
      const t = tNum / denom;
      const u = uNum / denom;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
        return { t, x: ax + t * rX, y: ay + t * rY };
      }
      return null;
    },

    // Check clear line of sight between two points (with small padding around walls)
    hasLineOfSight(x1, y1, x2, y2, walls) {
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        if (this.segmentIntersection(x1, y1, x2, y2, w.x1, w.y1, w.x2, w.y2)) {
          return false;
        }
      }
      return true;
    },

    // Raycast with wall bounces: returns array of segments [{x1,y1,x2,y2}]
    raycast(startX, startY, angle, walls, maxBounces = 2, maxDist = 900) {
      const segments = [];
      let ox = startX;
      let oy = startY;
      let dx = Math.cos(angle);
      let dy = Math.sin(angle);
      let remaining = maxDist;

      for (let b = 0; b <= maxBounces && remaining > 1; b++) {
        const ex = ox + dx * remaining;
        const ey = oy + dy * remaining;
        let closestT = 1.0001;
        let hitWall = null;
        let hitX = ex;
        let hitY = ey;

        for (let i = 0; i < walls.length; i++) {
          const w = walls[i];
          const hit = this.segmentIntersection(ox, oy, ex, ey, w.x1, w.y1, w.x2, w.y2);
          if (hit && hit.t > 1e-4 && hit.t < closestT) {
            closestT = hit.t;
            hitWall = w;
            hitX = hit.x;
            hitY = hit.y;
          }
        }

        segments.push({ x1: ox, y1: oy, x2: hitX, y2: hitY, bounceIndex: b });

        if (!hitWall) break;

        const traveled = Math.hypot(hitX - ox, hitY - oy);
        remaining -= traveled;

        // Reflect direction across horizontal or vertical wall
        if (hitWall.orientation === 'h') {
          dy = -dy;
        } else {
          dx = -dx;
        }

        // Nudge slightly off wall to prevent immediate self-re-hit
        ox = hitX + dx * 0.6;
        oy = hitY + dy * 0.6;
      }

      return segments;
    },

    // Distance from point P to segment AB
    pointToSegmentDist(px, py, x1, y1, x2, y2) {
      const cp = this.closestPointOnSegment(px, py, x1, y1, x2, y2);
      return Math.hypot(px - cp.x, py - cp.y);
    },

    // Move bullet with substepping & crisp wall reflection (prevents tunneling even at 16x speed!)
    stepBullet(bullet, dt, walls) {
      const speed = Math.hypot(bullet.vx, bullet.vy);
      const totalMove = speed * dt;
      const steps = Math.max(1, Math.ceil(totalMove / 2.2));
      const subDt = dt / steps;
      const hitDist = bullet.radius + C.WALL_HALF;
      let bounced = false;

      for (let s = 0; s < steps; s++) {
        bullet.x += bullet.vx * subDt;
        bullet.y += bullet.vy * subDt;

        // Check wall collisions
        let bestWall = null;
        let bestCp = null;
        let bestDistSq = hitDist * hitDist;

        for (let i = 0; i < walls.length; i++) {
          const w = walls[i];
          const cp = this.closestPointOnSegment(bullet.x, bullet.y, w.x1, w.y1, w.x2, w.y2);
          const dx = bullet.x - cp.x;
          const dy = bullet.y - cp.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestWall = w;
            bestCp = cp;
          }
        }

        if (bestWall) {
          const dx = bullet.x - bestCp.x;
          const dy = bullet.y - bestCp.y;
          const dist = Math.sqrt(bestDistSq);
          let nx, ny;

          // Determine if hitting flat side or rounded cap corner
          if (dist > 1e-5) {
            nx = dx / dist;
            ny = dy / dist;
          } else if (bestWall.orientation === 'h') {
            nx = 0;
            ny = bullet.vy >= 0 ? -1 : 1;
          } else {
            nx = bullet.vx >= 0 ? -1 : 1;
            ny = 0;
          }

          // Push out of wall
          const push = hitDist - dist + 0.15;
          bullet.x += nx * push;
          bullet.y += ny * push;

          // Reflect velocity only if moving into wall normal
          const dot = bullet.vx * nx + bullet.vy * ny;
          if (dot < 0) {
            bullet.vx -= 2 * dot * nx;
            bullet.vy -= 2 * dot * ny;
            bullet.bounces++;
            bounced = true;
          }
        }
      }

      return bounced;
    },

    normalizeAngle(a) {
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    }
  };

  TA.Physics = Physics;
})(window);
