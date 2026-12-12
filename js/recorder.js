(function (global) {
  'use strict';

  const TA = (global.TankArena = global.TankArena || {});
  const STORAGE_KEY = 'tank_arena_records_v1';
  const MAX_STORED_GAMES = 300;

  const CAUSE_LABELS = {
    self_ricochet_close: '近距离贴墙反弹自杀',
    self_ricochet_stray: '自身早先流弹反弹自杀',
    self_shrapnel: '自身碎片炸弹误杀',
    self_laser: '自身折射激光误杀',
    self_missile: '自身追踪导弹回头击杀',
    ally_direct: '队友直射误伤',
    ally_ricochet: '队友弹墙子弹误伤',
    ally_laser: '队友激光误伤',
    ally_missile: '队友追踪导弹误伤',
    ally_shotgun: '队友散弹误伤',
    ally_gatling: '队友机枪误伤',
    ally_frag: '队友碎片炸弹误伤',
    enemy_direct: '敌方直线子弹正面击杀',
    enemy_bankshot: '敌方弹墙折射子弹击杀',
    enemy_laser: '敌方激光击杀',
    enemy_missile: '敌方追踪导弹击杀',
    enemy_shotgun: '敌方散弹击杀',
    enemy_gatling: '敌方机枪扫射击杀',
    enemy_frag: '敌方碎片炸弹击杀',
    timeout_void: '2分钟超时本局作废'
  };

  function r1(n) {
    return Math.round(n * 10) / 10;
  }
  function r0(n) {
    return Math.round(n);
  }

  class MatchRecorder {
    constructor() {
      this.records = [];
      this.currentRound = null;
      this.load();
    }

    load() {
      try {
        const raw = global.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            this.records = parsed.slice(-MAX_STORED_GAMES);
          }
        }
      } catch (_) {
        this.records = [];
      }
    }

    save() {
      try {
        if (this.records.length > MAX_STORED_GAMES) {
          this.records = this.records.slice(-MAX_STORED_GAMES);
        }
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.records));
      } catch (_) {
        // If quota tight, trim older records and retry once
        try {
          this.records = this.records.slice(-100);
          global.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.records));
        } catch (__) {}
      }
    }

    clear() {
      this.records = [];
      this.currentRound = null;
      try {
        global.localStorage.removeItem(STORAGE_KEY);
      } catch (_) {}
    }

    startRound(gameNum, tanks) {
      const players = {};
      for (const t of tanks) {
        players[t.id] = {
          id: t.id,
          name: t.name,
          aliveT: 0,
          shots: 0,
          kills: 0,
          pu: [],
          stuckS: 0,
          closeWallShots: 0,
          shieldSaves: 0,
          death: null,
          // Lightweight transient trackers (stripped when finalizing)
          _lastCheckT: 0,
          _lastX: t.x,
          _lastY: t.y,
          _trail: [] // keeps last 3 half-second snapshots: [t, x, y, angDeg]
        };
      }
      this.currentRound = {
        g: gameNum,
        ts: Date.now(),
        dur: 0,
        res: 'playing',
        win: null,
        events: [],
        players
      };
    }

    // Called every simulation tick (extremely cheap: only samples trail every 0.5s)
    onTick(dt, roundTime, tanks) {
      if (!this.currentRound) return;
      this.currentRound.dur = roundTime;
      const players = this.currentRound.players;

      for (let i = 0; i < tanks.length; i++) {
        const t = tanks[i];
        const p = players[t.id];
        if (!p || !t.alive) continue;
        p.aliveT = roundTime;

        if (roundTime - p._lastCheckT >= 0.5) {
          const moved = Math.hypot(t.x - p._lastX, t.y - p._lastY);
          if (moved < 9) {
            p.stuckS += roundTime - p._lastCheckT;
          }
          p._lastCheckT = roundTime;
          p._lastX = t.x;
          p._lastY = t.y;

          p._trail.push([r1(roundTime), r0(t.x), r0(t.y), r0((t.angle * 180) / Math.PI)]);
          if (p._trail.length > 3) p._trail.shift();
        }
      }
    }

    recordShot(tankId, weaponType, bouncedAtMuzzle) {
      if (!this.currentRound) return;
      const p = this.currentRound.players[tankId];
      if (!p) return;
      p.shots++;
      if (bouncedAtMuzzle) p.closeWallShots++;
    }

    recordPickup(roundTime, tank, puType) {
      if (!this.currentRound) return;
      const p = this.currentRound.players[tank.id];
      if (!p) return;
      p.pu.push(puType);
      this.currentRound.events.push({
        t: r1(roundTime),
        ev: 'pu',
        a: tank.id,
        w: puType
      });
    }

    recordTransfer(roundTime, fromTank, toTank, puType) {
      if (!this.currentRound) return;
      this.currentRound.events.push({
        t: r1(roundTime),
        ev: 'pass',
        a: fromTank.id,
        v: toTank.id,
        w: puType
      });
    }

    recordShieldBreak(roundTime, tank, attackerId, weaponType) {
      if (!this.currentRound) return;
      const p = this.currentRound.players[tank.id];
      if (p) p.shieldSaves++;
      this.currentRound.events.push({
        t: r1(roundTime),
        ev: 'shield',
        a: attackerId || 'unknown',
        v: tank.id,
        w: weaponType || 'standard'
      });
    }

    recordDeath(roundTime, victimTank, info, maze, bullets, aliveCountAfter) {
      if (!this.currentRound) return;
      const p = this.currentRound.players[victimTank.id];
      if (!p) return;

      const attackerId = info.attackerId || 'unknown';
      const isSelf = attackerId === victimTank.id;
      const isAlly =
        !isSelf &&
        info.attackerTeamId &&
        victimTank.teamId &&
        info.attackerTeamId === victimTank.teamId;
      const weapon = info.weapon || 'standard';
      const bounces = info.bounces || 0;
      const bulletAge = info.bulletAge || 0;

      // Classify exact failure cause
      let cause = 'enemy_direct';
      if (isSelf) {
        if (weapon === 'laser') cause = 'self_laser';
        else if (weapon === 'missile') cause = 'self_missile';
        else if (weapon === 'shrapnel' || weapon === 'frag') cause = 'self_shrapnel';
        else if (bulletAge < 0.65) cause = 'self_ricochet_close';
        else cause = 'self_ricochet_stray';
      } else if (isAlly) {
        if (weapon === 'laser') cause = 'ally_laser';
        else if (weapon === 'missile') cause = 'ally_missile';
        else if (weapon === 'shotgun') cause = 'ally_shotgun';
        else if (weapon === 'gatling') cause = 'ally_gatling';
        else if (weapon === 'frag' || weapon === 'shrapnel') cause = 'ally_frag';
        else if (bounces > 0) cause = 'ally_ricochet';
        else cause = 'ally_direct';
      } else {
        if (weapon === 'laser') cause = 'enemy_laser';
        else if (weapon === 'missile') cause = 'enemy_missile';
        else if (weapon === 'shotgun') cause = 'enemy_shotgun';
        else if (weapon === 'gatling') cause = 'enemy_gatling';
        else if (weapon === 'frag' || weapon === 'shrapnel') cause = 'enemy_frag';
        else if (bounces > 0) cause = 'enemy_bankshot';
        else cause = 'enemy_direct';
      }

      // Check how many walls enclose the victim's current grid cell (3 = dead-end trap!)
      const cell = maze.pointToCell(victimTank.x, victimTank.y);
      let cellWalls = 0;
      if (maze.hWalls[cell.r][cell.c]) cellWalls++;
      if (maze.hWalls[cell.r + 1][cell.c]) cellWalls++;
      if (maze.vWalls[cell.r][cell.c]) cellWalls++;
      if (maze.vWalls[cell.r][cell.c + 1]) cellWalls++;

      // Count nearby threatening bullets at moment of death
      let nearBullets = 0;
      for (let i = 0; i < bullets.length; i++) {
        const b = bullets[i];
        if (Math.hypot(b.x - victimTank.x, b.y - victimTank.y) < 140) nearBullets++;
      }

      // Determine hit direction relative to tank facing
      let hitDir = 'unknown';
      if (info.vx !== undefined && info.vy !== undefined) {
        const incomingAng = Math.atan2(-info.vy, -info.vx);
        const rel = Math.abs(TA.Physics.normalizeAngle(incomingAng - victimTank.angle));
        if (rel < Math.PI * 0.35) hitDir = 'front';
        else if (rel > Math.PI * 0.65) hitDir = 'back';
        else hitDir = 'side';
      }

      const activeStd = bullets.filter((b) => b.ownerId === victimTank.id && b.countsAsAmmo).length;
      const mySpeed = Math.hypot(victimTank.vx || 0, victimTank.vy || 0);

      p.aliveT = roundTime;
      p.rank = aliveCountAfter + 1;
      p.death = {
        t: r1(roundTime),
        cause,
        killer: attackerId,
        w: weapon,
        b: bounces,
        bAge: r1(bulletAge),
        dir: hitDir,
        pos: [r0(victimTank.x), r0(victimTank.y)],
        spd: r0(mySpeed),
        ammo: Math.max(0, TA.CONSTANTS.MAX_AMMO - activeStd),
        unusedPu: victimTank.powerup || null,
        cellWalls,
        nearB: nearBullets,
        trail: p._trail.slice()
      };

      if (!isSelf && !isAlly && this.currentRound.players[attackerId]) {
        this.currentRound.players[attackerId].kills++;
      }

      this.currentRound.events.push({
        t: r1(roundTime),
        ev: isSelf ? 'self' : isAlly ? 'ff' : 'kill',
        a: attackerId,
        v: victimTank.id,
        w: weapon,
        b: bounces,
        c: cause
      });
    }

    finalizeRound(outcomeType, winnerIds) {
      if (!this.currentRound) return null;
      const rec = this.currentRound;
      rec.dur = r1(rec.dur);
      rec.res = outcomeType; // 'win' | 'draw' | 'void'
      rec.win = winnerIds; // single id string, array of draw ids, or null

      // Clean transient fields & assign final ranks
      const compactPlayers = {};
      for (const id of Object.keys(rec.players)) {
        const p = rec.players[id];
        let rank = p.rank || 1;
        if (outcomeType === 'void' && !p.death) {
          rank = 0; // voided while alive
          p.death = {
            t: rec.dur,
            cause: 'timeout_void',
            killer: null,
            w: null,
            b: 0,
            pos: [r0(p._lastX), r0(p._lastY)],
            trail: p._trail.slice()
          };
        } else if (outcomeType === 'win' && id === winnerIds) {
          rank = 1;
        }
        compactPlayers[id] = {
          name: p.name,
          rank,
          aliveT: r1(p.aliveT),
          shots: p.shots,
          kills: p.kills,
          pu: p.pu,
          stuckS: r1(p.stuckS),
          cwShots: p.closeWallShots,
          shSaves: p.shieldSaves,
          death: p.death
        };
      }

      const finalRecord = {
        g: rec.g,
        dur: rec.dur,
        res: rec.res,
        win: rec.win,
        ev: rec.events,
        p: compactPlayers
      };

      this.records.push(finalRecord);
      this.currentRound = null;
      this.save();
      return finalRecord;
    }

    // Aggregate per-AI diagnostic summary across recorded games
    getAISummary(aiId, recentLimit = 50) {
      const slice = this.records.slice(-recentLimit);
      let games = 0;
      let wins = 0;
      let draws = 0;
      let voids = 0;
      let deaths = 0;
      let selfKills = 0;
      let kills = 0;
      let totalShots = 0;
      let totalAliveT = 0;
      let totalStuckS = 0;
      let deadEndDeaths = 0;
      let unusedPuDeaths = 0;
      let closeWallShots = 0;
      const causes = {};
      const recentLosses = [];

      for (const r of slice) {
        const p = r.p && r.p[aiId];
        if (!p) continue;
        games++;
        totalAliveT += p.aliveT || 0;
        totalStuckS += p.stuckS || 0;
        totalShots += p.shots || 0;
        kills += p.kills || 0;
        closeWallShots += p.cwShots || 0;

        if (r.res === 'win') {
          const won = Array.isArray(r.win) ? r.win.includes(aiId) : r.win === aiId;
          if (won) wins++;
        } else if (r.res === 'draw') {
          draws++;
        } else if (r.res === 'void') {
          voids++;
        }

        if (p.death) {
          const c = p.death.cause || 'unknown';
          causes[c] = (causes[c] || 0) + 1;
          if (c !== 'timeout_void') deaths++;
          if (c.startsWith('self_')) selfKills++;
          if (p.death.cellWalls >= 3) deadEndDeaths++;
          if (p.death.unusedPu) unusedPuDeaths++;

          const wonRound = r.res === 'win' && (Array.isArray(r.win) ? r.win.includes(aiId) : r.win === aiId);
          if (!wonRound) {
            recentLosses.push({
              g: r.g,
              dur: r.dur,
              res: r.res,
              win: r.win,
              rank: p.rank,
              aliveT: p.aliveT,
              kills: p.kills,
              shots: p.shots,
              stuckS: p.stuckS,
              death: p.death
            });
          }
        }
      }

      const sortedCauses = Object.entries(causes)
        .sort((a, b) => b[1] - a[1])
        .map(([cause, count]) => ({
          cause,
          label: CAUSE_LABELS[cause] || cause,
          count,
          pct: deaths + voids > 0 ? Math.round((count / (deaths + voids)) * 100) : 0
        }));

      return {
        aiId,
        games,
        wins,
        draws,
        voids,
        deaths,
        selfKills,
        kills,
        winRate: games > 0 ? Math.round((wins / games) * 1000) / 10 : 0,
        selfKillRate: deaths > 0 ? Math.round((selfKills / deaths) * 1000) / 10 : 0,
        avgAliveT: games > 0 ? r1(totalAliveT / games) : 0,
        avgStuckS: games > 0 ? r1(totalStuckS / games) : 0,
        avgShots: games > 0 ? r1(totalShots / games) : 0,
        deadEndDeaths,
        unusedPuDeaths,
        closeWallShots,
        sortedCauses,
        recentLosses: recentLosses.slice(-15) // keep last 15 failure cases super compact
      };
    }

    // Build an ultra-compact, actionable self-improvement Prompt for any AI
    buildEvolutionPrompt(comp, recentLimit = 30) {
      const s = this.getAISummary(comp.id, recentLimit);
      const causeLines =
        s.sortedCauses.length > 0
          ? s.sortedCauses
              .map((c) => `  - ${c.label} (${c.cause}): ${c.count}次 (${c.pct}%)`)
              .join('\n')
          : '  - 暂无阵亡记录';

      const compactLossJson = JSON.stringify(s.recentLosses);

      return `你是《坦克动荡 (TANK ARENA)》中的参赛 AI「${comp.name}」。下面为你整理了你最近 ${s.games} 局真实对战的【轻量战报与败因诊断数据】。请你仔细分析每一类失败原因，针对性重写并大幅强化你的 decide(state) 算法，让你的胜率最大化！

【一、最近 ${s.games} 局综合表现统计】
- 胜场: ${s.wins} 胜 / ${s.draws} 平 / ${s.voids} 局超时作废（胜率: ${s.winRate}%）
- 场均存活时间: ${s.avgAliveT}s | 总击杀(KO): ${s.kills} | 场均开火: ${s.avgShots} 发
- 自杀率: ${s.selfKillRate}%（共 ${s.selfKills} 次自杀，贴墙开火次数: ${s.closeWallShots}）
- 死胡同(3面墙角落)阵亡: ${s.deadEndDeaths} 次
- 持有道具未使用即阵亡: ${s.unusedPuDeaths} 次
- 场均卡墙/停滞时间: ${s.avgStuckS}s

【二、失败原因排行榜】
${causeLines}

【三、最近失败场次轻量轨迹记录（JSON）】
字段说明：g=局号, dur=本局时长, res=结果, rank=名次, aliveT=存活秒数, kills=击杀, stuckS=卡顿秒数, death={t:阵亡时刻, cause:败因, killer:击杀者, w:武器, b:弹墙次数, bAge:子弹寿命, dir:受击方向front/side/back, pos:[x,y], spd:死时速度, ammo:剩余弹夹, unusedPu:未用道具, cellWalls:所在格墙数(3=死胡同), nearB:140px内子弹数, trail:阵亡前每0.5秒轨迹[t,x,y,角度]}
${compactLossJson}

【四、你当前正在运行的算法代码】
\`\`\`javascript
${comp.code}
\`\`\`

【五、优化要求】
1. 必须优先根治上述排行榜中占比最高的败因（例如：若自杀率高，必须加入多步反弹自伤预测与炮口安全距离校验；若敌方直线/折射击杀多，必须加入子弹前向轨迹推演与多动作躲避评估；若死胡同阵亡多，需在移动代价中惩罚3面墙格；若手持道具未释放即阵亡，需优化激光/导弹/炸弹释放触发条件；若超时作废多，需在后期提高进攻性）。
2. 保持极高运行效率（16倍速下每秒调用近千次，单帧耗时须 < 0.3ms，避免抛错）。
3. 请直接输出完整、优化后的 \`function decide(state) { ... return { move, turn, fire }; }\` 代码，接口与原代码完全一致。`;
    }

    exportCompactJSON(competitors) {
      return JSON.stringify(
        {
          format: 'tank-arena-compact-log-v1',
          exportedAt: new Date().toISOString(),
          totalRecordedGames: this.records.length,
          leaderboard: competitors.map((c) => {
            const s = this.getAISummary(c.id, MAX_STORED_GAMES);
            return {
              id: c.id,
              name: c.name,
              score: c.score,
              wins: c.wins,
              draws: c.draws,
              kos: c.kos,
              winRate: s.winRate,
              selfKillRate: s.selfKillRate,
              avgAliveT: s.avgAliveT,
              topCauses: s.sortedCauses.slice(0, 4)
            };
          }),
          games: this.records
        },
        null,
        0
      );
    }

    getCauseLabel(cause) {
      return CAUSE_LABELS[cause] || cause || '未知';
    }
  }

  // ===== Persistent Career / Exit Scoreboard History =====
  const ACTIVE_SESSION_KEY = 'tank_arena_active_session_v1';
  const PAST_SESSIONS_KEY = 'tank_arena_past_sessions_v1';
  const SETUP_CONFIG_KEY = 'tank_arena_setup_config_v1';
  const MAX_PAST_SESSIONS = 60;

  class SessionHistory {
    constructor() {
      this.pastSessions = [];
      this.currentSessionId = 'sess_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
      this.startedAt = Date.now();
      this.loadPastSessions();
      // Archive whatever session was active when the user closed/refreshed the tab last time!
      this.archiveLastExitSession();
    }

    loadPastSessions() {
      try {
        const raw = global.localStorage.getItem(PAST_SESSIONS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            this.pastSessions = parsed.slice(0, MAX_PAST_SESSIONS);
          }
        }
      } catch (_) {
        this.pastSessions = [];
      }
    }

    savePastSessions() {
      try {
        if (this.pastSessions.length > MAX_PAST_SESSIONS) {
          this.pastSessions = this.pastSessions.slice(0, MAX_PAST_SESSIONS);
        }
        global.localStorage.setItem(PAST_SESSIONS_KEY, JSON.stringify(this.pastSessions));
      } catch (_) {}
    }

    archiveLastExitSession() {
      try {
        const raw = global.localStorage.getItem(ACTIVE_SESSION_KEY);
        if (!raw) return;
        const prev = JSON.parse(raw);
        global.localStorage.removeItem(ACTIVE_SESSION_KEY);
        if (prev && (prev.gamesPlayed > 0 || prev.hasAnyScore)) {
          // Avoid duplicate sessionId
          if (!this.pastSessions.some((s) => s.sessionId === prev.sessionId)) {
            this.pastSessions.unshift(prev);
            this.savePastSessions();
          }
        }
      } catch (_) {}
    }

    buildSnapshot(engine) {
      const activeComps = engine.getActiveCompetitors();
      const teams = engine.mode === 'alliance'
        ? engine.getActiveTeams().map((tm) => ({
            id: tm.id,
            name: tm.name,
            flagColor: tm.flagColor,
            score: tm.score,
            wins: tm.wins,
            kos: activeComps
              .filter((c) => c.teamId === tm.id)
              .reduce((sum, c) => sum + c.kos, 0),
            members: activeComps
              .filter((c) => c.teamId === tm.id)
              .map((c) => ({ id: c.id, name: c.name, color: c.color, kos: c.kos }))
          }))
        : [];

      const hasAnyScore =
        engine.mode === 'alliance'
          ? teams.some((t) => t.score > 0 || t.kos > 0)
          : activeComps.some((c) => c.score > 0 || c.kos > 0);

      return {
        sessionId: this.currentSessionId,
        startedAt: this.startedAt,
        endedAt: Date.now(),
        mode: engine.mode,
        tankCount: activeComps.length,
        gamesPlayed: engine.completedGames,
        draws: engine.drawGames || 0,
        voids: engine.voidGames || 0,
        hasAnyScore,
        teams,
        tanks: activeComps.map((c) => ({
          id: c.id,
          name: c.name,
          color: c.color,
          darkColor: c.darkColor,
          teamId: c.teamId || null,
          score: c.score,
          wins: c.wins,
          kos: c.kos
        }))
      };
    }

    // Flush live state so closing browser/tab at ANY instant preserves exact final scores
    saveLiveSnapshot(engine) {
      try {
        const snap = this.buildSnapshot(engine);
        if (snap.gamesPlayed > 0 || snap.hasAnyScore) {
          global.localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(snap));
        }
      } catch (_) {}
    }

    // Archive current session before a manual Reset or Mode Switch, then start a new session ID
    commitAndStartNew(engine) {
      try {
        const snap = this.buildSnapshot(engine);
        if (snap.gamesPlayed > 0 || snap.hasAnyScore) {
          const existingIdx = this.pastSessions.findIndex((s) => s.sessionId === snap.sessionId);
          if (existingIdx !== -1) {
            this.pastSessions[existingIdx] = snap;
          } else {
            this.pastSessions.unshift(snap);
          }
          this.savePastSessions();
        }
        global.localStorage.removeItem(ACTIVE_SESSION_KEY);
      } catch (_) {}
      this.currentSessionId = 'sess_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
      this.startedAt = Date.now();
    }

    clearHistory() {
      this.pastSessions = [];
      try {
        global.localStorage.removeItem(PAST_SESSIONS_KEY);
      } catch (_) {}
    }

    static saveSetupConfig(cfg) {
      try {
        global.localStorage.setItem(SETUP_CONFIG_KEY, JSON.stringify(cfg));
      } catch (_) {}
    }

    static loadSetupConfig() {
      try {
        const raw = global.localStorage.getItem(SETUP_CONFIG_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (_) {
        return null;
      }
    }
  }

  TA.MatchRecorder = MatchRecorder;
  TA.SessionHistory = SessionHistory;
})(window);
