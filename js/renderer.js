(function (global) {
  'use strict';

  const TA = (global.TankArena = global.TankArena || {});
  const C = TA.CONSTANTS;

  const PU_SHORT_NAME = {
    laser: '激光',
    gatling: '机枪',
    frag: '炸弹',
    shotgun: '散弹',
    missile: '导弹',
    shield: '备用盾'
  };

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.setupHiDPI();
    }

    setupHiDPI() {
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      this.canvas.width = C.CANVAS_WIDTH * dpr;
      this.canvas.height = C.CANVAS_HEIGHT * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    render(engine) {
      const ctx = this.ctx;
      const W = C.CANVAS_WIDTH;
      const H = C.CANVAS_HEIGHT;

      ctx.fillStyle = C.BG_COLOR;
      ctx.fillRect(0, 0, W, H);

      if (!engine.maze) return;

      if (engine.showDebug) {
        this.drawDebugGrid(ctx, engine.maze);
      }

      this.drawMaze(ctx, engine.maze, engine.simScale);

      for (const pu of engine.powerups) {
        this.drawPowerup(ctx, pu, engine.roundTime, engine.simScale);
      }

      for (const beam of engine.lasers) {
        this.drawLaser(ctx, beam);
      }

      // Draw teammate power-up transfer beams & flying crate icons!
      for (const tr of engine.transfers) {
        this.drawTransferArc(ctx, tr);
      }

      for (const b of engine.bullets) {
        this.drawBullet(ctx, b);
      }

      for (const tank of engine.tanks) {
        if (!tank.alive) continue;
        this.drawTank(ctx, tank, engine);
      }

      for (const p of engine.particles) {
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const tank of engine.tanks) {
        if (!tank.alive) continue;
        this.drawTankLabelAndFlag(ctx, tank, engine);
      }

      if (engine.showDebug) {
        this.drawDebugOverlays(ctx, engine);
      }

      if (engine.mode === 'alliance' && engine.teamRadios && (engine.showRadioOverlay || engine.showDebug)) {
        this.drawAllianceRadioDebug(ctx, engine);
      }
    }

    drawMaze(ctx, maze, simScale) {
      ctx.save();
      ctx.strokeStyle = C.WALL_COLOR;
      ctx.lineWidth = simScale < 0.8 ? 5 : C.WALL_THICKNESS;
      ctx.lineCap = 'square';
      ctx.lineJoin = 'miter';

      ctx.beginPath();
      for (let i = 0; i < maze.walls.length; i++) {
        const w = maze.walls[i];
        ctx.moveTo(w.x1, w.y1);
        ctx.lineTo(w.x2, w.y2);
      }
      ctx.stroke();
      ctx.restore();
    }

    drawDebugGrid(ctx, maze) {
      ctx.save();
      ctx.strokeStyle = 'rgba(59, 57, 30, 0.08)';
      ctx.lineWidth = 1;
      for (let c = 1; c < maze.cols; c++) {
        const x = maze.pad + c * maze.cellSize;
        ctx.beginPath();
        ctx.moveTo(x, maze.pad);
        ctx.lineTo(x, maze.pad + maze.height);
        ctx.stroke();
      }
      for (let r = 1; r < maze.rows; r++) {
        const y = maze.pad + r * maze.cellSize;
        ctx.beginPath();
        ctx.moveTo(maze.pad, y);
        ctx.lineTo(maze.pad + maze.width, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawTank(ctx, tank, engine) {
      const sc = engine.simScale || 1.0;
      const hasShield = engine.hasActiveShield(tank);

      ctx.save();
      ctx.translate(tank.x, tank.y);

      // Active Shield Dome: clean translucent white vacuum bubble with gentle orbiting white dashed ring
      if (hasShield) {
        const shieldR = engine.tankRadius + 6.0 * sc;
        ctx.save();

        // Subtle hollow vacuum dome sheen
        const grad = ctx.createRadialGradient(-shieldR * 0.22, -shieldR * 0.22, shieldR * 0.1, 0, 0, shieldR);
        grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.03)');
        grad.addColorStop(0.75, 'rgba(255, 255, 255, 0.10)');
        grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.36)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, shieldR, 0, Math.PI * 2);
        ctx.fill();

        // Delicate top-left glass reflection arc
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = Math.max(1.1, 1.3 * sc);
        ctx.beginPath();
        ctx.arc(0, 0, shieldR - 2.0 * sc, -Math.PI * 0.78, -Math.PI * 0.44);
        ctx.stroke();

        // Gentle orbiting white dashed ring (moderate thickness, crisp contrast on pale yellow floor)
        ctx.rotate(engine.roundTime * 1.4);
        ctx.setLineDash([5.5 * sc, 4.0 * sc]);
        ctx.lineCap = 'round';

        ctx.strokeStyle = 'rgba(30, 41, 59, 0.28)';
        ctx.lineWidth = Math.max(2.4, 2.7 * sc);
        ctx.beginPath();
        ctx.arc(0, 0, shieldR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.98)';
        ctx.lineWidth = Math.max(1.7, 2.0 * sc);
        ctx.beginPath();
        ctx.arc(0, 0, shieldR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.restore();
      }

      ctx.scale(sc, sc);
      ctx.rotate(tank.angle);

      const L = C.TANK_BODY_LEN;
      const W = C.TANK_BODY_WID;
      const halfL = L / 2;
      const halfW = W / 2;

      // Contact shadow
      ctx.fillStyle = 'rgba(59, 57, 30, 0.14)';
      ctx.fillRect(-halfL + 1.5, -halfW + 1.5, L, W);

      // Left & right treads
      ctx.fillStyle = tank.darkColor;
      ctx.strokeStyle = '#252414';
      ctx.lineWidth = 1.4;
      ctx.fillRect(-halfL, -halfW, L, 4.2);
      ctx.fillRect(-halfL, halfW - 4.2, L, 4.2);

      // Main armored chassis body
      ctx.fillStyle = tank.color;
      ctx.beginPath();
      ctx.rect(-halfL, -halfW, L, W);
      ctx.fill();
      ctx.stroke();

      // Inner tread dividers
      ctx.strokeStyle = tank.darkColor;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-halfL + 1, -halfW + 3.8);
      ctx.lineTo(halfL - 1, -halfW + 3.8);
      ctx.moveTo(-halfL + 1, halfW - 3.8);
      ctx.lineTo(halfL - 1, halfW - 3.8);
      ctx.stroke();

      // Gun barrel
      const recoilOff = (tank.recoil || 0) / sc;
      const barrelLen = C.TANK_BARREL_LEN - recoilOff;
      const barrelW = tank.powerup === 'shotgun' || tank.powerup === 'frag' ? 5.2 : 4.0;
      ctx.fillStyle = tank.color;
      ctx.strokeStyle = '#252414';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.rect(2, -barrelW / 2, barrelLen - 2, barrelW);
      ctx.fill();
      ctx.stroke();

      // Special power-up barrel tip accent
      if (tank.powerup) {
        const puSpec = C.POWERUP_TYPES.find((p) => p.type === tank.powerup);
        if (puSpec) {
          ctx.fillStyle = puSpec.color;
          ctx.fillRect(barrelLen - 4, -barrelW / 2 - 0.5, 4.5, barrelW + 1);
        }
      }

      // Circular turret dome
      ctx.fillStyle = tank.lightColor;
      ctx.strokeStyle = '#252414';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(-1, 0, 6.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = tank.darkColor;
      ctx.beginPath();
      ctx.arc(-1, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    drawTankLabelAndFlag(ctx, tank, engine) {
      const sc = engine.simScale || 1.0;
      const isAlliance = engine.mode === 'alliance' && !!tank.flagColor;

      // 1. Large Swallowtail Battle Flag mounted on tank in Alliance mode!
      if (isAlliance) {
        ctx.save();
        const fScale = Math.max(0.85, sc);
        const poleX = tank.x - 8 * fScale;
        const poleBaseY = tank.y - 2 * fScale;
        const poleTopY = poleBaseY - 24 * fScale;
        const flutter = Math.sin(engine.roundTime * 9.5 + tank.idx) * 2.0 * fScale;

        // Tall Flagpole + finial ball
        ctx.strokeStyle = '#1f1e10';
        ctx.lineWidth = 2.2 * fScale;
        ctx.beginPath();
        ctx.moveTo(poleX, poleBaseY);
        ctx.lineTo(poleX, poleTopY);
        ctx.stroke();

        ctx.fillStyle = tank.flagColor;
        ctx.beginPath();
        ctx.arc(poleX, poleTopY, 2.2 * fScale, 0, Math.PI * 2);
        ctx.fill();

        // Bold swallowtail battle banner (2x larger & high-contrast!)
        ctx.fillStyle = tank.flagColor;
        ctx.strokeStyle = '#1f1e10';
        ctx.lineWidth = 1.5 * fScale;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(poleX, poleTopY + 1);
        ctx.lineTo(poleX + 19 * fScale, poleTopY + 3.5 * fScale + flutter);
        ctx.lineTo(poleX + 14.5 * fScale, poleTopY + 7.8 * fScale + flutter * 0.6);
        ctx.lineTo(poleX + 19 * fScale, poleTopY + 12 * fScale + flutter);
        ctx.lineTo(poleX, poleTopY + 13 * fScale);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // 2. Floating Nameplate (Solid Team-Colored Pill in Alliance Mode; Classic Text in FFA)
      ctx.save();
      let label = tank.name;
      if (tank.powerup && PU_SHORT_NAME[tank.powerup]) {
        label += ` · ${PU_SHORT_NAME[tank.powerup]}`;
      }

      if (isAlliance) {
        const fontSize = sc < 0.8 ? 10.5 : 11.5;
        ctx.font = `800 ${fontSize}px "Inter", "Segoe UI", "Microsoft YaHei", sans-serif`;
        const textWithIcon = `⚑ ${label}`;
        const textW = ctx.measureText(textWithIcon).width;
        const padX = 6;
        const pillH = fontSize + 5;
        const pillW = textW + padX * 2;
        const px = tank.x - pillW / 2;
        const py = tank.y - engine.tankRadius - 26 * Math.max(0.82, sc) - pillH * 0.5;

        // Team-colored solid pill badge
        ctx.fillStyle = tank.flagColor;
        ctx.strokeStyle = '#1f1e10';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(px, py, pillW, pillH, 999);
        ctx.fill();
        ctx.stroke();

        // Crisp white text (or dark text on bright yellow/gold flags for maximum contrast!)
        const isBrightGold = tank.flagColor.toLowerCase() === '#eab308';
        ctx.fillStyle = isBrightGold ? '#1f1e10' : '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(textWithIcon, tank.x, py + pillH / 2 + 0.5);
      } else {
        const fontSize = sc < 0.8 ? 11 : 12.5;
        ctx.font = `700 ${fontSize}px "Inter", "Segoe UI", "Microsoft YaHei", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const tx = tank.x;
        const ty = tank.y - engine.tankRadius - 6.5;

        ctx.lineWidth = 3.0;
        ctx.strokeStyle = 'rgba(251, 250, 182, 0.92)';
        ctx.strokeText(label, tx, ty);

        ctx.fillStyle = tank.darkColor;
        ctx.fillText(label, tx, ty);
      }

      if (engine.showDebug) {
        const used = engine.bullets.filter((b) => b.ownerId === tank.id && b.countsAsAmmo).length;
        const left = Math.max(0, C.MAX_AMMO - used);
        const startX = tank.x - (C.MAX_AMMO - 1) * 3.2;
        for (let i = 0; i < C.MAX_AMMO; i++) {
          ctx.fillStyle = i < left ? tank.color : 'rgba(59, 57, 30, 0.22)';
          ctx.beginPath();
          ctx.arc(startX + i * 6.4, tank.y + engine.tankRadius + 6, 1.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    drawTransferArc(ctx, tr) {
      const progress = 1 - Math.max(0, tr.life / tr.maxLife);
      const alpha = Math.min(1, (tr.life / tr.maxLife) * 1.6);
      const mx = (tr.x1 + tr.x2) * 0.5;
      const my = (tr.y1 + tr.y2) * 0.5 - 36; // upward arc control point

      // Quadratic Bezier point at t = progress
      const t = Math.min(1, progress * 1.25);
      const omt = 1 - t;
      const px = omt * omt * tr.x1 + 2 * omt * t * mx + t * t * tr.x2;
      const py = omt * omt * tr.y1 + 2 * omt * t * my + t * t * tr.y2;

      ctx.save();
      ctx.globalAlpha = alpha;

      // Dashed energy arc
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(tr.x1, tr.y1);
      ctx.quadraticCurveTo(mx, my, tr.x2, tr.y2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Flying parcel orb
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Callout text above recipient
      ctx.font = '800 11.5px "Inter", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255, 254, 240, 0.95)';
      const msg = `⚡ 传${tr.label} → ${tr.toName}`;
      ctx.strokeText(msg, tr.x2, tr.y2 - 28 - progress * 10);
      ctx.fillStyle = tr.color;
      ctx.fillText(msg, tr.x2, tr.y2 - 28 - progress * 10);

      ctx.restore();
    }

    drawBullet(ctx, b) {
      ctx.save();
      if (b.type === 'frag') {
        const pulse = 0.5 + 0.5 * Math.sin(b.age * 20);
        ctx.fillStyle = '#1f1f1a';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pulse > 0.5 ? '#ef4444' : '#f59e0b';
        ctx.beginPath();
        ctx.arc(b.x, b.y, Math.max(1.8, b.radius * 0.45), 0, Math.PI * 2);
        ctx.fill();
      } else if (b.type === 'missile') {
        const ang = Math.atan2(b.vy, b.vx);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = '#7c3aed';
        ctx.strokeStyle = '#1f1f1a';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(6.5, 0);
        ctx.lineTo(-4.5, -3.6);
        ctx.lineTo(-2.8, 0);
        ctx.lineTo(-4.5, 3.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = b.type === 'gatling' || b.type === 'shotgun' ? '#2c2917' : C.BULLET_COLOR;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawLaser(ctx, beam) {
      const alpha = Math.max(0, beam.life / beam.maxLife);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.globalAlpha = alpha * 0.75;
      ctx.strokeStyle = beam.color;
      ctx.lineWidth = 7 * alpha + 1.5;
      ctx.beginPath();
      for (const s of beam.segments) {
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
      }
      ctx.stroke();

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4 * alpha + 0.6;
      ctx.stroke();
      ctx.restore();
    }

    drawPowerup(ctx, pu, time, simScale = 1.0) {
      const bob = Math.sin(time * 4.2 + pu.bobPhase) * 2.0;
      const size = Math.round(22 * Math.max(0.82, simScale));
      const half = size / 2;

      ctx.save();
      ctx.translate(pu.x, pu.y + bob);

      ctx.fillStyle = 'rgba(59, 57, 30, 0.1)';
      ctx.beginPath();
      ctx.ellipse(0, half + 3 - bob * 0.5, half * 0.88, 3.0, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fffef4';
      ctx.strokeStyle = C.WALL_COLOR;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-half, -half, size, size, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pu.color;
      ctx.fillRect(-half + 1.5, -half + 1.5, size - 3, 3.6);

      ctx.scale(size / 22, size / 22);
      ctx.strokeStyle = pu.color;
      ctx.fillStyle = pu.color;
      ctx.lineWidth = 2;

      if (pu.type === 'laser') {
        ctx.beginPath();
        ctx.moveTo(-6, 5);
        ctx.lineTo(0, -1);
        ctx.lineTo(6, 5);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -1, 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (pu.type === 'gatling') {
        ctx.beginPath();
        ctx.arc(-4.5, 3, 2, 0, Math.PI * 2);
        ctx.arc(0, 0, 2, 0, Math.PI * 2);
        ctx.arc(4.5, 3, 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (pu.type === 'frag') {
        ctx.beginPath();
        ctx.arc(0, 2.5, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(2, -1);
        ctx.lineTo(5, -4);
        ctx.stroke();
      } else if (pu.type === 'shotgun') {
        ctx.beginPath();
        ctx.moveTo(-5, 5);
        ctx.lineTo(5, -2);
        ctx.moveTo(-5, 5);
        ctx.lineTo(5, 3);
        ctx.moveTo(-5, 5);
        ctx.lineTo(4, 7);
        ctx.stroke();
      } else if (pu.type === 'missile') {
        ctx.beginPath();
        ctx.moveTo(0, -3);
        ctx.lineTo(4.5, 6);
        ctx.lineTo(0, 3.8);
        ctx.lineTo(-4.5, 6);
        ctx.closePath();
        ctx.fill();
      } else if (pu.type === 'shield') {
        ctx.beginPath();
        ctx.moveTo(0, -3);
        ctx.lineTo(5.5, -1);
        ctx.lineTo(4.5, 4.5);
        ctx.lineTo(0, 7.5);
        ctx.lineTo(-4.5, 4.5);
        ctx.lineTo(-5.5, -1);
        ctx.closePath();
        ctx.stroke();
      }

      ctx.restore();
    }

    drawDebugOverlays(ctx, engine) {
      ctx.save();
      for (const tank of engine.tanks) {
        if (!tank.alive) continue;
        const segs = TA.Physics.raycast(tank.x, tank.y, tank.angle, engine.maze.walls, 1, 240);
        ctx.strokeStyle = tank.color;
        ctx.globalAlpha = 0.28;
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (const s of segs) {
          ctx.moveTo(s.x1, s.y1);
          ctx.lineTo(s.x2, s.y2);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    drawAllianceRadioDebug(ctx, engine) {
      const INTENT_LABELS = {
        PINCER_ATTACK: '两路夹击',
        FOCUS_FIRE: '集火目标',
        RESCUE_ALLY: '驰援护友',
        GOING_SHIELD_PASS: '捡盾传你',
        PICKUP_PASS: '抢道具支援',
        DECOY_HOLD: '牵制分压',
        SOLO_ENDGAME: '残局拉扯'
      };
      const DECISION_PREFIX = {
        PROPOSE: '📡提议:',
        ACCEPT: '✓同意:',
        COUNTER: '⇄反建议:',
        DECLINE: '✕婉拒:'
      };

      const aliveById = {};
      for (const t of engine.tanks) {
        if (t.alive) aliveById[t.id] = t;
      }

      const latestSentByTank = {};

      ctx.save();
      for (const teamId of Object.keys(engine.teamRadios)) {
        const channel = engine.teamRadios[teamId] || [];
        for (let i = 0; i < channel.length; i++) {
          const m = channel[i];
          const age = engine.roundTime - m.time;
          if (age < 0 || age > 2.4) continue;
          const sender = aliveById[m.fromId];
          if (!sender) continue;

          latestSentByTank[sender.id] = m;

          // Draw subtle animated radio link lines for fresh point-to-point or reply messages (< 1.5s)
          if (age <= 1.5) {
            const recipients = [];
            if (typeof m.to === 'string' && m.to !== 'all' && m.to !== '*') {
              if (aliveById[m.to]) recipients.push(aliveById[m.to]);
            } else if (Array.isArray(m.to)) {
              for (const rid of m.to) {
                if (aliveById[rid]) recipients.push(aliveById[rid]);
              }
            } else if (m.replyTo && aliveById[m.replyTo]) {
              recipients.push(aliveById[m.replyTo]);
            }

            if (recipients.length > 0) {
              const fade = Math.max(0.15, 1 - age / 1.5);
              ctx.save();
              ctx.strokeStyle = sender.flagColor || sender.color;
              ctx.globalAlpha = 0.48 * fade;
              ctx.lineWidth = 1.5;
              ctx.setLineDash([3, 4]);
              if (typeof ctx.lineDashOffset === 'number') {
                ctx.lineDashOffset = -engine.roundTime * 26;
              }
              for (const rec of recipients) {
                ctx.beginPath();
                ctx.moveTo(sender.x, sender.y);
                ctx.lineTo(rec.x, rec.y);
                ctx.stroke();
              }
              ctx.restore();
            }
          }
        }
      }

      // Draw compact tactical HUD callout under each tank that recently transmitted
      ctx.font = '700 10.5px "Inter", "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (const tank of engine.tanks) {
        if (!tank.alive) continue;
        const m = latestSentByTank[tank.id];
        if (!m) continue;
        const age = engine.roundTime - m.time;
        const alpha = Math.min(1, Math.max(0.25, 1.35 - age / 2.2));

        const prefix = DECISION_PREFIX[m.decision] || '📡';
        const intentTxt = INTENT_LABELS[m.intent] || m.intent;
        let toTxt = '';
        if (typeof m.to === 'string' && m.to !== 'all' && m.to !== '*' && aliveById[m.to]) {
          toTxt = `→${aliveById[m.to].name}`;
        } else if (Array.isArray(m.to) && m.to.length === 1 && aliveById[m.to[0]]) {
          toTxt = `→${aliveById[m.to[0]].name}`;
        }
        const utilTxt = Number.isFinite(m.utility) ? ` (${m.utility})` : '';
        const text = `${prefix}${intentTxt}${toTxt}${utilTxt}`;

        const tw = ctx.measureText(text).width;
        const bw = tw + 12;
        const bh = 16;
        const bx = Math.max(8, Math.min(C.CANVAS_WIDTH - bw - 8, tank.x - bw / 2));
        const by = Math.min(C.CANVAS_HEIGHT - bh - 4, tank.y + engine.tankRadius + (engine.showDebug ? 13 : 8));

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = 'rgba(24, 24, 18, 0.84)';
        ctx.strokeStyle = tank.flagColor || tank.color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle =
          m.decision === 'ACCEPT'
            ? '#86efac'
            : m.decision === 'COUNTER'
            ? '#fde047'
            : '#ffffff';
        ctx.fillText(text, bx + bw / 2, by + bh / 2 + 0.5);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  // Reusable vertical Tank SVG icon (supports optional Alliance flag overlay!)
  function createTankSVG(color, darkColor, lightColor, width = 34, height = 42, flagColor = null) {
    const flagMarkup = flagColor
      ? `<line x1="29" y1="32" x2="29" y2="10" stroke="#1f1e10" stroke-width="2.2"/>
         <polygon points="29,10 36,14 29,18" fill="${flagColor}" stroke="#ffffff" stroke-width="1"/>`
      : '';
    return `
      <svg width="${width}" height="${height}" viewBox="0 0 38 44" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="15" y="1.5" width="6" height="17" rx="1" fill="${color}" stroke="#252414" stroke-width="2"/>
        <rect x="5" y="13" width="26" height="28" rx="2.5" fill="${color}" stroke="#252414" stroke-width="2.2"/>
        <rect x="6.2" y="14.2" width="4.5" height="25.6" fill="${darkColor}"/>
        <rect x="25.3" y="14.2" width="4.5" height="25.6" fill="${darkColor}"/>
        <circle cx="18" cy="27.5" r="7.2" fill="${lightColor}" stroke="#252414" stroke-width="2"/>
        <circle cx="18" cy="27.5" r="2.5" fill="${darkColor}"/>
        ${flagMarkup}
      </svg>
    `;
  }

  // Crisp retro Team Flag SVG icon for the bottom Alliance scoreboard bar
  function createTeamFlagSVG(flagColor, darkColor, width = 34, height = 42) {
    return `
      <svg width="${width}" height="${height}" viewBox="0 0 36 44" fill="none" xmlns="http://www.w3.org/2000/svg">
        <!-- Base pedestal -->
        <rect x="4" y="38" width="12" height="3.5" rx="1.5" fill="#3b391e"/>
        <!-- Flagpole -->
        <rect x="8.5" y="4" width="3" height="35" rx="1" fill="#252414"/>
        <circle cx="10" cy="4" r="2.6" fill="${flagColor}" stroke="#252414" stroke-width="1.6"/>
        <!-- Main waving pennant flag -->
        <path d="M11.5 7 L33 13.5 L28.5 19 L33 24.5 L11.5 29 Z" fill="${flagColor}" stroke="#252414" stroke-width="2.1" stroke-linejoin="round"/>
        <!-- Subtle inner stripe highlight -->
        <path d="M13.5 11.5 L27 15.5" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" stroke-opacity="0.65"/>
      </svg>
    `;
  }

  TA.Renderer = Renderer;
  TA.createTankSVG = createTankSVG;
  TA.createTeamFlagSVG = createTeamFlagSVG;
})(window);
