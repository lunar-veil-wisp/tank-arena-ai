(function (global) {
  'use strict';

  const TA = (global.TankArena = global.TankArena || {});
  const C = TA.CONSTANTS;
  const P = TA.Physics;

  const PU_LABELS = {
    laser: '激光',
    gatling: '机枪',
    frag: '炸弹',
    shotgun: '散弹',
    missile: '导弹',
    shield: '护盾'
  };

  class GameEngine {
    constructor() {
      this.endless = true;
      this.mode = 'ffa'; // 'ffa' | 'alliance'
      this.activeTankCount = 5; // 2..16
      this.teamCount = 2; // 2..6 (used in alliance mode)

      this.currentGame = 1;
      this.completedGames = 0;
      this.drawGames = 0;
      this.voidGames = 0;

      this.paused = false;
      this.speed = 1; // 1, 2, 4, 8, 16
      this.showDebug = false;
      this.showRadioOverlay = true; // Live Alliance encrypted radio visualization (default ON in radio suite!)
      this.activeSuiteId = TA.Suites ? TA.Suites.defaultSuiteId : 'radio_alliance';

      this.recorder = new TA.MatchRecorder();
      this.sessionHistory = new TA.SessionHistory();

      // Full pool of up to 16 competitors
      this.allCompetitors = C.TANK_POOL.map((cfg, index) => ({
        index,
        id: cfg.id,
        name: cfg.name,
        color: cfg.color,
        darkColor: cfg.darkColor,
        lightColor: cfg.lightColor,
        preset: cfg.preset,
        teamId: index % 2 === 0 ? 'team_1' : 'team_2',
        score: 0,
        kos: 0,
        wins: 0,
        draws: 0,
        transfers: 0,
        isCustom: false,
        isCurated: false,
        suiteProfile: null,
        code: '',
        decideFn: null,
        lastError: null
      }));

      // Up to 6 Alliance Teams
      this.teams = C.ALLIANCE_PRESETS.map((t, idx) => ({
        index: idx,
        id: t.id,
        name: t.name,
        flagColor: t.flagColor,
        darkColor: t.darkColor,
        bgTint: t.bgTint,
        score: 0,
        wins: 0,
        kos: 0
      }));

      // Dynamic per-round physics parameters (scaled by tank count)
      this.mazeSpec = C.getMazeSpecForTankCount(5);
      this.simScale = 1.0;
      this.tankRadius = C.TANK_RADIUS;
      this.barrelLen = C.TANK_BARREL_LEN;
      this.tankSpeed = C.TANK_SPEED;
      this.reverseSpeed = C.TANK_REVERSE_SPEED;
      this.bulletSpeed = C.BULLET_SPEED;
      this.bulletRadius = C.BULLET_RADIUS;
      this.maxPowerups = C.POWERUP_MAX_ON_FIELD;
      this.powerupInterval = C.POWERUP_INTERVAL;
      this.roundTimeLimit = C.FFA_TIME_LIMIT;

      // Active round entities
      this.maze = null;
      this.tanks = [];
      this.bullets = [];
      this.powerups = [];
      this.particles = [];
      this.lasers = [];
      this.transfers = []; // animated item-transfer arcs between teammates
      this.teamRadios = {}; // isolated per-team encrypted tactical radio channels
      this.radioSeq = 0;

      this.roundTime = 0;
      this.powerupTimer = C.POWERUP_FIRST_SPAWN;
      this.roundState = 'playing'; // 'playing' | 'grace' | 'ended'
      this.graceTimer = 0;
      this.graceWinnerTeamId = null;
      this.recentDeaths = [];
      this.bannerTimer = 0;
      this.roundOutcome = null;

      this.onUIUpdate = null;
      this.onBanner = null;
    }

    // Backwards-compatible getter returning currently participating competitors
    get competitors() {
      return this.getActiveCompetitors();
    }

    getActiveCompetitors() {
      const slice = this.allCompetitors.slice(0, this.activeTankCount);
      if (this.mode === 'alliance') {
        const validTeamIds = new Set(this.teams.slice(0, this.teamCount).map((t) => t.id));
        return slice.filter((c) => c.teamId && validTeamIds.has(c.teamId));
      }
      return slice;
    }

    getActiveTeams() {
      const activeComps = this.getActiveCompetitors();
      return this.teams
        .slice(0, this.teamCount)
        .filter((tm) => activeComps.some((c) => c.teamId === tm.id));
    }

    getTeamById(teamId) {
      return this.teams.find((t) => t.id === teamId) || null;
    }

    initAIs() {
      let bootSuiteId = TA.Suites ? TA.Suites.defaultSuiteId : 'radio_alliance';
      try {
        if (global.location && global.location.search) {
          const sp = new URLSearchParams(global.location.search);
          const q = sp.get('suite');
          if (q && TA.Suites && TA.Suites.list.some((s) => s.id === q)) {
            bootSuiteId = q;
          }
        }
      } catch (_) {}

      if (TA.Suites) {
        this.loadSuite(bootSuiteId, { commitPrevious: false, startMatch: false, saveConfig: false });
        return;
      }

      // Fallback if suites.js is absent
      for (const comp of this.allCompetitors) {
        const presetCode = TA.DefaultAIs.getPresetCode(comp.preset);
        const compiled = TA.Sandbox.compile(presetCode);
        comp.code = presetCode;
        comp.decideFn = compiled.fn;
        comp.isCustom = false;
        comp.lastError = null;
      }
      this.ensureValidAllianceFallback();
    }

    loadSuite(suiteId, opts = {}) {
      if (!TA.Suites) return;
      const suite = TA.Suites.getById(suiteId);
      if (!suite) return;

      const { commitPrevious = true, startMatch = true, saveConfig = false } = opts;
      if (commitPrevious && this.sessionHistory) {
        this.sessionHistory.commitAndStartNew(this);
      }

      this.activeSuiteId = suite.id;
      this.mode = suite.setup.mode === 'alliance' ? 'alliance' : 'ffa';
      this.activeTankCount = Math.max(2, Math.min(C.TANK_POOL.length, suite.setup.activeTankCount || 8));
      this.teamCount = Math.max(2, Math.min(C.ALLIANCE_PRESETS.length, suite.setup.teamCount || 2));
      this.showRadioOverlay = !!suite.defaultShowRadio;

      if (Array.isArray(suite.setup.teamNames)) {
        suite.setup.teamNames.forEach((nm, idx) => {
          if (this.teams[idx] && nm) this.teams[idx].name = nm;
        });
      }

      const byId = {};
      for (const entry of suite.competitors) {
        byId[entry.id] = entry;
      }

      for (const comp of this.allCompetitors) {
        const orig = C.TANK_POOL[comp.index];
        const entry = byId[comp.id] || null;
        const storageKey = `${suite.id}_${comp.id}`;
        const saved = TA.Sandbox.loadSaved(storageKey);

        comp.teamId =
          suite.setup.assignments && suite.setup.assignments[comp.id] !== undefined
            ? suite.setup.assignments[comp.id]
            : comp.index % 2 === 0
            ? 'team_1'
            : 'team_2';
        comp.suiteProfile = entry;

        if (saved && saved.isCustom && saved.code) {
          const res = TA.Sandbox.compile(saved.code);
          if (res.ok) {
            comp.name = saved.name || (entry ? entry.name : orig.name);
            comp.code = saved.code;
            comp.decideFn = res.fn;
            comp.isCustom = true;
            comp.isCurated = false;
            comp.lastError = null;
            continue;
          }
        }

        if (entry && entry.code) {
          const compiled = TA.Sandbox.compile(entry.code);
          if (compiled.ok) {
            comp.name = entry.name;
            comp.code = entry.code;
            comp.decideFn = compiled.fn;
            comp.isCustom = false;
            comp.isCurated = true;
            comp.lastError = null;
            continue;
          }
        }

        const presetCode = TA.DefaultAIs.getPresetCode(orig.preset);
        const compiled = TA.Sandbox.compile(presetCode);
        comp.name = orig.name;
        comp.code = presetCode;
        comp.decideFn = compiled.fn;
        comp.isCustom = false;
        comp.isCurated = false;
        comp.lastError = null;
      }

      this.ensureValidAllianceFallback();
      if (saveConfig) this.saveSetupConfig();
      if (startMatch) {
        this.startNewMatch(false);
      } else if (this.onUIUpdate) {
        this.onUIUpdate();
      }
    }

    ensureValidAllianceFallback() {
      if (this.mode !== 'alliance') return;
      const validTeams = this.teams.slice(0, this.teamCount);
      const validSet = new Set(validTeams.map((t) => t.id));
      const slice = this.allCompetitors.slice(0, this.activeTankCount);
      // Ensure assigned teams exist within active teamCount
      for (let i = 0; i < slice.length; i++) {
        if (slice[i].teamId && !validSet.has(slice[i].teamId)) {
          slice[i].teamId = validTeams[i % validTeams.length].id;
        }
      }
      // Ensure at least 2 teams have >= 1 member
      const nonEmpty = validTeams.filter((tm) => slice.some((c) => c.teamId === tm.id));
      if (nonEmpty.length < 2 && slice.length >= 2) {
        slice[0].teamId = validTeams[0].id;
        slice[1].teamId = validTeams[1].id;
      }
    }

    saveSetupConfig() {
      const assignments = {};
      const tankNames = {};
      for (const c of this.allCompetitors) {
        assignments[c.id] = c.teamId;
        tankNames[c.id] = c.name;
      }
      TA.SessionHistory.saveSetupConfig({
        mode: this.mode,
        activeTankCount: this.activeTankCount,
        teamCount: this.teamCount,
        teamNames: this.teams.map((t) => t.name),
        assignments,
        tankNames
      });
    }

    // Apply setup from Mode & Alliance Configuration Modal
    applyArenaSetup(config) {
      // Archive previous session scores before switching mode/roster!
      if (this.sessionHistory) {
        this.sessionHistory.commitAndStartNew(this);
      }

      this.mode = config.mode === 'alliance' ? 'alliance' : 'ffa';
      this.activeTankCount = Math.max(2, Math.min(C.TANK_POOL.length, Number(config.activeTankCount) || 5));
      this.teamCount = Math.max(2, Math.min(C.ALLIANCE_PRESETS.length, Number(config.teamCount) || 2));

      if (Array.isArray(config.teamNames)) {
        config.teamNames.forEach((nm, idx) => {
          if (this.teams[idx] && nm && nm.trim()) {
            this.teams[idx].name = nm.trim().slice(0, 12);
          }
        });
      }

      if (config.tankNames && typeof config.tankNames === 'object') {
        const suitePrefix = this.activeSuiteId || 'radio_alliance';
        for (const comp of this.allCompetitors) {
          if (config.tankNames[comp.id] && config.tankNames[comp.id].trim()) {
            comp.name = config.tankNames[comp.id].trim().slice(0, 14);
            const storageKey = `${suitePrefix}_${comp.id}`;
            const saved = TA.Sandbox.loadSaved(storageKey);
            if (saved && saved.isCustom) {
              TA.Sandbox.save(storageKey, {
                name: comp.name,
                code: saved.code,
                isCustom: true
              });
            }
          }
        }
      }

      if (config.assignments && typeof config.assignments === 'object') {
        for (const comp of this.allCompetitors) {
          if (config.assignments[comp.id] !== undefined) {
            comp.teamId = config.assignments[comp.id];
          }
        }
      }

      this.ensureValidAllianceFallback();
      this.saveSetupConfig();
      this.startNewMatch(false);
    }

    setCompetitorAlgorithm(poolIndex, name, code, isCustom = true) {
      const comp = this.allCompetitors[poolIndex];
      if (!comp) return { ok: false, error: 'Invalid AI slot' };

      const compiled = TA.Sandbox.compile(code);
      if (!compiled.ok) {
        return { ok: false, error: compiled.error };
      }

      const cleanName = (name || comp.name).trim().slice(0, 14) || comp.id;
      comp.name = cleanName;
      comp.code = code;
      comp.decideFn = compiled.fn;
      comp.isCustom = isCustom;
      comp.isCurated = !isCustom && !!comp.suiteProfile;
      comp.lastError = null;

      const storageKey = `${this.activeSuiteId || 'radio_alliance'}_${comp.id}`;
      TA.Sandbox.save(storageKey, { name: comp.name, code: comp.code, isCustom: comp.isCustom });
      this.saveSetupConfig();

      const liveTank = this.tanks.find((t) => t.poolIndex === poolIndex);
      if (liveTank) {
        liveTank.name = comp.name;
        liveTank.memory = {};
      }

      if (this.onUIUpdate) this.onUIUpdate();
      return { ok: true };
    }

    resetCompetitorToDefault(poolIndex) {
      const comp = this.allCompetitors[poolIndex];
      const orig = C.TANK_POOL[poolIndex];
      const storageKey = `${this.activeSuiteId || 'radio_alliance'}_${comp.id}`;
      TA.Sandbox.clearSaved(storageKey);
      const curated = TA.Suites ? TA.Suites.getProfile(this.activeSuiteId, comp.id) : null;
      if (curated && curated.code) {
        comp.suiteProfile = curated;
        return this.setCompetitorAlgorithm(poolIndex, curated.name, curated.code, false);
      }
      const presetCode = TA.DefaultAIs.getPresetCode(orig.preset);
      return this.setCompetitorAlgorithm(poolIndex, orig.name, presetCode, false);
    }

    startNewMatch(commitPrevious = true) {
      if (commitPrevious && this.sessionHistory) {
        this.sessionHistory.commitAndStartNew(this);
      }
      this.currentGame = 1;
      this.completedGames = 0;
      this.drawGames = 0;
      this.voidGames = 0;
      for (const comp of this.allCompetitors) {
        comp.score = 0;
        comp.kos = 0;
        comp.wins = 0;
        comp.draws = 0;
        comp.transfers = 0;
      }
      for (const tm of this.teams) {
        tm.score = 0;
        tm.wins = 0;
        tm.kos = 0;
      }
      this.startRound();
    }

    startRound() {
      const activeComps = this.getActiveCompetitors();
      const spec = C.getMazeSpecForTankCount(activeComps.length);
      this.mazeSpec = spec;
      this.simScale = spec.scale;

      // Dynamically scale tank & bullet radii/speeds for complex high-tank-count mazes
      this.tankRadius = +(C.TANK_RADIUS * spec.scale).toFixed(2);
      this.barrelLen = +(C.TANK_BARREL_LEN * spec.scale).toFixed(2);
      this.tankSpeed = +(C.TANK_SPEED * (0.84 + 0.16 * spec.scale)).toFixed(1);
      this.reverseSpeed = +(C.TANK_REVERSE_SPEED * (0.84 + 0.16 * spec.scale)).toFixed(1);
      this.bulletSpeed = +(C.BULLET_SPEED * (0.86 + 0.14 * spec.scale)).toFixed(1);
      this.bulletRadius = +Math.max(2.5, C.BULLET_RADIUS * spec.scale).toFixed(2);
      this.maxPowerups = Math.min(9, Math.max(4, Math.ceil(activeComps.length * 0.55)));
      this.powerupInterval = Math.max(3.2, C.POWERUP_INTERVAL - Math.max(0, activeComps.length - 5) * 0.22);
      this.roundTimeLimit = this.mode === 'alliance' ? C.ALLIANCE_TIME_LIMIT : C.FFA_TIME_LIMIT;

      this.maze = new TA.Maze(spec.cols, spec.rows, spec.cellSize, C.PADDING, spec.loopOpenRate);
      this.bullets = [];
      this.powerups = [];
      this.particles = [];
      this.lasers = [];
      this.transfers = [];
      this.teamRadios = {};
      this.radioSeq = 0;

      this.roundTime = 0;
      this.powerupTimer = C.POWERUP_FIRST_SPAWN;
      this.roundState = 'playing';
      this.graceTimer = 0;
      this.graceWinnerTeamId = null;
      this.recentDeaths = [];
      this.roundOutcome = null;
      this.bannerTimer = 0;

      const spawns = this.maze.pickSpawnPoints(activeComps.length);
      const isAlliance = this.mode === 'alliance';

      this.tanks = activeComps.map((comp, idx) => {
        const team = isAlliance ? this.getTeamById(comp.teamId) : null;
        return {
          idx,
          poolIndex: comp.index,
          id: comp.id,
          name: comp.name,
          color: comp.color,
          darkColor: comp.darkColor,
          lightColor: comp.lightColor,
          teamId: isAlliance && team ? team.id : null,
          teamName: isAlliance && team ? team.name : null,
          flagColor: isAlliance && team ? team.flagColor : null,
          x: spawns[idx].x,
          y: spawns[idx].y,
          vx: 0,
          vy: 0,
          angle: spawns[idx].angle,
          alive: true,
          cooldown: 0.35,
          powerup: null,
          powerupCharges: 0,
          powerupHoldTime: 0,
          transferLockTimer: 0,
          gatlingLeft: 0,
          gatlingTimer: 0,
          // Alliance mode starts every tank with a permanent 1-hit white vacuum shield!
          shieldInitial: isAlliance,
          shieldPermanent: isAlliance,
          shieldTimer: isAlliance ? 999999 : 0,
          invulnTimer: 0,
          memory: {},
          navGuard: {
            samples: [],
            sampleTimer: 0,
            lastFireTime: 0,
            assistTimer: 0,
            assistMode: null,
            assistGoal: null,
            assistStartX: spawns[idx].x,
            assistStartY: spawns[idx].y,
            assistBackTimer: 0,
            assistTurnDir: 1,
            cooldownTimer: 0
          },
          squadClock: {
            lastActiveTime: 0,
            reinforceTimer: 0,
            reinforceTargetId: null,
            reinforceGoal: null,
            reinforceCooldown: 0
          },
          lastCmd: { move: 0, turn: 0, fire: false, transferTo: undefined, useShield: false },
          recoil: 0
        };
      });

      if (this.recorder) {
        this.recorder.startRound(this.currentGame, this.tanks);
      }

      if (this.onBanner) this.onBanner(null);
      if (this.onUIUpdate) this.onUIUpdate();
    }

    skipRound() {
      this.currentGame++;
      this.startRound();
    }

    setSpeed(newSpeed) {
      const allowed = [1, 2, 4, 8, 16];
      if (allowed.includes(newSpeed)) {
        this.speed = newSpeed;
      }
    }

    cycleSpeed() {
      const allowed = [1, 2, 4, 8, 16];
      const idx = allowed.indexOf(this.speed);
      this.speed = allowed[(idx + 1) % allowed.length];
      return this.speed;
    }

    togglePause() {
      this.paused = !this.paused;
      return this.paused;
    }

    hasActiveShield(tank) {
      return tank.shieldPermanent || tank.shieldTimer > 0;
    }

    areAllies(tankA, tankB) {
      if (this.mode !== 'alliance') return false;
      if (!tankA || !tankB || !tankA.teamId || !tankB.teamId) return false;
      return tankA.teamId === tankB.teamId;
    }

    update(realDt) {
      if (this.paused) return;

      if (this.roundState === 'ended') {
        const bannerSpeedFactor = this.speed >= 8 ? 4.2 : this.speed >= 4 ? 2.5 : this.speed >= 2 ? 1.5 : 1;
        this.bannerTimer -= realDt * bannerSpeedFactor;
        this.updateVisualFX(Math.min(realDt, 0.05));
        if (this.bannerTimer <= 0) {
          this.currentGame++;
          this.startRound();
        }
        return;
      }

      const ticks = this.speed;
      for (let t = 0; t < ticks; t++) {
        if (this.roundState !== 'playing' && this.roundState !== 'grace') break;
        this.stepSimulation(C.FIXED_DT);
      }
    }

    // Compute tactical threat & offensive positioning metrics for every alive tank (used by Alliance Teamwork Layer)
    computeTacticalMetrics() {
      const walls = this.maze.walls;
      for (const t of this.tanks) {
        if (!t.alive) {
          t.threatLevel = 0;
          t.offenseScore = 0;
          continue;
        }

        // 1. Incoming bullet threat score around tank (includes ALL lethal bullets, even teammate stray shots!)
        let threat = 0;
        for (let i = 0; i < this.bullets.length; i++) {
          const b = this.bullets[i];
          if (b.ownerId === t.id && b.age < C.SELF_HIT_GRACE && b.bounces === 0) continue;

          const rx = t.x - b.x;
          const ry = t.y - b.y;
          const dist = Math.hypot(rx, ry);
          if (dist > 175) continue;

          const spd = Math.hypot(b.vx, b.vy) || 1;
          const tClose = Math.max(0, Math.min(0.65, (rx * b.vx + ry * b.vy) / (spd * spd)));
          const cx = b.x + b.vx * tClose;
          const cy = b.y + b.vy * tClose;
          const miss = Math.hypot(t.x - cx, t.y - cy);
          if (miss < 45) {
            threat += (1 - miss / 45) * (190 - dist) * 0.9;
          } else {
            threat += (175 - dist) * 0.12;
          }
        }

        // 2. Offensive opportunity score against enemies
        let offense = 0;
        let minEnemyDist = Infinity;
        let losCount = 0;
        for (let i = 0; i < this.tanks.length; i++) {
          const other = this.tanks[i];
          if (!other.alive || other.id === t.id) continue;
          if (this.areAllies(t, other)) continue;
          const d = Math.hypot(other.x - t.x, other.y - t.y);
          if (d < minEnemyDist) minEnemyDist = d;
          if (d < 420 && P.hasLineOfSight(t.x, t.y, other.x, other.y, walls)) {
            losCount++;
            offense += 120 + Math.max(0, 320 - d) * 0.45;
            // Also check if enemy is aiming back at t without shield -> adds threat!
            const angToMe = Math.atan2(t.y - other.y, t.x - other.x);
            if (Math.abs(P.normalizeAngle(other.angle - angToMe)) < 0.35 && d < 280) {
              threat += 42;
            }
          }
        }
        if (minEnemyDist < Infinity) {
          offense += Math.max(0, 460 - minEnemyDist) * 0.25;
        }
        if (this.hasActiveShield(t)) {
          offense += 28; // shielded frontline tank can safely push with offensive weapons
        }

        t.threatLevel = Math.round(threat);
        t.offenseScore = Math.round(offense);
      }
    }

    stepSimulation(dt) {
      this.roundTime += dt;

      // 1. Check round timeout (2:00 FFA / 5:00 Alliance -> VOID round)
      if (this.roundTime >= this.roundTimeLimit && (this.roundState === 'playing' || this.roundState === 'grace')) {
        this.roundTime = this.roundTimeLimit;
        this.finishRoundVoid();
        return;
      }

      // 2. Spawn random power-ups
      this.powerupTimer -= dt;
      if (this.powerupTimer <= 0) {
        this.powerupTimer = this.powerupInterval + Math.random() * 2.0;
        if (this.powerups.length < this.maxPowerups) {
          this.spawnPowerup();
        }
      }

      // 3. Compute tactical threat & offensive scores
      this.computeTacticalMetrics();

      const mazeSnapshot = this.maze.toSerializable();
      const walls = this.maze.walls;
      const pathClearance = this.tankRadius + C.WALL_HALF + 2;
      const helpers = {
        hasLineOfSight: (x1, y1, x2, y2) => P.hasLineOfSight(x1, y1, x2, y2, walls),
        findPath: (x1, y1, x2, y2) => this.maze.findPath(x1, y1, x2, y2, pathClearance),
        raycast: (x, y, angle, maxBounces = 2, maxDist = 900) =>
          P.raycast(x, y, angle, walls, Math.min(4, Math.max(0, maxBounces)), Math.min(1200, maxDist))
      };

      // 4. Query each alive tank's AI + publish intra-alliance radio + Alliance Coordinator + Locomotion Watchdog
      for (const tank of this.tanks) {
        if (!tank.alive) continue;
        const comp = this.allCompetitors[tank.poolIndex];
        const rawCmd = this.runTankAI(tank, comp, mazeSnapshot, helpers);
        if (this.mode === 'alliance' && tank.teamId && rawCmd.radio) {
          this.publishTankRadio(tank, rawCmd.radio);
        }
        const teamCmd = this.applyAllianceCoordinator(tank, rawCmd, walls, dt);
        tank.lastCmd = this.applyLocomotionGuard(tank, teamCmd, walls, dt);
      }

      // 5. Move tanks, execute item transfers, weapons & pickups
      for (const tank of this.tanks) {
        if (!tank.alive) continue;

        if (tank.cooldown > 0) tank.cooldown -= dt;
        if (!tank.shieldPermanent && tank.shieldTimer > 0) {
          tank.shieldTimer = Math.max(0, tank.shieldTimer - dt);
        }
        if (tank.invulnTimer > 0) tank.invulnTimer = Math.max(0, tank.invulnTimer - dt);
        if (tank.transferLockTimer > 0) tank.transferLockTimer = Math.max(0, tank.transferLockTimer - dt);
        if (tank.powerup) tank.powerupHoldTime += dt;
        else tank.powerupHoldTime = 0;
        if (tank.recoil > 0) tank.recoil = Math.max(0, tank.recoil - dt * 18);

        // Execute teammate power-up transfer if decided!
        if (this.mode === 'alliance' && tank.powerup && tank.lastCmd.transferTo) {
          const targetAlly = this.tanks.find(
            (t) =>
              t.alive &&
              t.id === tank.lastCmd.transferTo &&
              t.id !== tank.id &&
              this.areAllies(tank, t)
          );
          if (targetAlly) {
            this.executePowerupTransfer(tank, targetAlly);
          }
        }

        // Self-activate held shield in Alliance mode if requested
        if (this.mode === 'alliance' && tank.powerup === 'shield' && tank.lastCmd.useShield && !this.hasActiveShield(tank)) {
          tank.shieldInitial = false;
          tank.shieldPermanent = true;
          tank.shieldTimer = 999999;
          tank.powerup = null;
          tank.powerupCharges = 0;
          this.spawnPopParticles(tank.x, tank.y, '#0ea5e9', 12);
          TA.sound.playPickup(this.speed);
        }

        const move = Math.max(-1, Math.min(1, Number(tank.lastCmd.move) || 0));
        const turn = Math.max(-1, Math.min(1, Number(tank.lastCmd.turn) || 0));

        tank.angle = P.normalizeAngle(tank.angle + turn * C.TANK_TURN_SPEED * dt);
        const speed = move >= 0 ? move * this.tankSpeed : move * this.reverseSpeed;
        tank.vx = Math.cos(tank.angle) * speed;
        tank.vy = Math.sin(tank.angle) * speed;

        tank.x += tank.vx * dt;
        tank.y += tank.vy * dt;

        P.resolveCircleMaze(tank, this.tankRadius, walls);

        // Gatling burst fire continuation
        if (tank.gatlingLeft > 0) {
          tank.gatlingTimer -= dt;
          if (tank.gatlingTimer <= 0) {
            tank.gatlingTimer = 0.062;
            tank.gatlingLeft--;
            this.fireSingleBullet(tank, {
              speed: this.bulletSpeed * 1.24,
              radius: Math.max(2.2, this.bulletRadius * 0.76),
              life: 3.2,
              spread: (Math.random() - 0.5) * 0.24,
              type: 'gatling',
              countsAsAmmo: false
            });
          }
        }

        // Fire request
        if (tank.lastCmd.fire) {
          this.handleTankFire(tank);
        }

        // Power-up pickups
        const pickupDist = C.POWERUP_PICKUP_RADIUS * this.simScale + this.tankRadius * 0.55;
        for (let i = this.powerups.length - 1; i >= 0; i--) {
          const pu = this.powerups[i];
          if (Math.hypot(tank.x - pu.x, tank.y - pu.y) <= pickupDist) {
            this.applyPowerup(tank, pu.type);
            if (this.recorder) this.recorder.recordPickup(this.roundTime, tank, pu.type);
            this.powerups.splice(i, 1);
            TA.sound.playPickup(this.speed);
          }
        }
      }

      // Tank-to-tank gentle separation
      for (let i = 0; i < this.tanks.length; i++) {
        const a = this.tanks[i];
        if (!a.alive) continue;
        for (let j = i + 1; j < this.tanks.length; j++) {
          const b = this.tanks[j];
          if (!b.alive) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minDist = this.tankRadius * 2.05;
          if (dist > 1e-4 && dist < minDist) {
            const push = (minDist - dist) * 0.5;
            const nx = dx / dist;
            const ny = dy / dist;
            a.x -= nx * push;
            a.y -= ny * push;
            b.x += nx * push;
            b.y += ny * push;
            P.resolveCircleMaze(a, this.tankRadius, walls);
            P.resolveCircleMaze(b, this.tankRadius, walls);
          }
        }
      }

      // 6. Step bullets & check hits
      for (let i = this.bullets.length - 1; i >= 0; i--) {
        const b = this.bullets[i];
        b.age += dt;
        b.life -= dt;

        if (b.type === 'missile') {
          this.steerMissile(b, dt);
        }

        const bounced = P.stepBullet(b, dt, walls);
        if (bounced) {
          TA.sound.playBounce(this.speed);
        }

        if (b.life <= 0) {
          if (b.type === 'frag') {
            this.detonateFrag(b);
          } else {
            this.spawnPopParticles(b.x, b.y, '#3b391e', 4);
          }
          this.bullets.splice(i, 1);
          continue;
        }

        let hitSomething = false;
        for (const tank of this.tanks) {
          if (!tank.alive) continue;

          // Owner muzzle grace (self-ricochet and ALL teammate bullets CAN hit & kill!)
          if (tank.id === b.ownerId && b.age < C.SELF_HIT_GRACE && b.bounces === 0) {
            continue;
          }

          const dist = Math.hypot(tank.x - b.x, tank.y - b.y);
          if (dist <= this.tankRadius + b.radius - 0.5) {
            hitSomething = true;
            if (b.type === 'frag') {
              this.detonateFrag(b);
            }
            this.damageTank(tank, {
              attackerId: b.ownerId,
              attackerTeamId: b.ownerTeamId,
              weapon: b.type,
              bounces: b.bounces,
              bulletAge: b.age,
              vx: b.vx,
              vy: b.vy
            });
            break;
          }
        }

        if (hitSomething) {
          this.bullets.splice(i, 1);
        }
      }

      // 7. Record lightweight trail tick & update visual effects
      if (this.recorder) {
        this.recorder.onTick(dt, this.roundTime, this.tanks);
      }
      this.updateVisualFX(dt);

      // 8. Check win / draw conditions
      this.checkRoundStatus(dt);
    }

    // Non-intrusive Low-Level Locomotion Watchdog:
    // Preserves 100% of every AI's genuine dodging, firing, radio negotiation & strategy,
    // while breaking persistent wall-corner snags, spin-locks, and endgame stalemates!
    applyLocomotionGuard(tank, cmd, walls, dt) {
      const ng = tank.navGuard;
      if (!ng) return cmd;

      if (ng.cooldownTimer > 0) ng.cooldownTimer = Math.max(0, ng.cooldownTimer - dt);

      // 1. Yield immediately whenever an incoming lethal bullet with clear line-of-sight threatens this tank!
      let imminentBullet = false;
      for (let i = 0; i < this.bullets.length; i++) {
        const b = this.bullets[i];
        if (b.ownerId === tank.id && b.age < C.SELF_HIT_GRACE && b.bounces === 0) continue;
        const rx = tank.x - b.x;
        const ry = tank.y - b.y;
        const dSq = rx * rx + ry * ry;
        if (dSq < 105 * 105 && rx * b.vx + ry * b.vy > 0) {
          if (dSq < 48 * 48 || P.hasLineOfSight(b.x, b.y, tank.x, tank.y, walls)) {
            imminentBullet = true;
            break;
          }
        }
      }
      if (imminentBullet) {
        ng.assistTimer = 0;
        ng.assistBackTimer = 0;
        return cmd;
      }

      // 2. Sample movement history every 0.20s (up to 10 samples = 2.0s sliding window)
      ng.sampleTimer += dt;
      if (ng.sampleTimer >= 0.2) {
        ng.sampleTimer -= 0.2;
        ng.samples.push({
          x: tank.x,
          y: tank.y,
          ang: tank.angle,
          m: Number(cmd.move) || 0,
          tr: Number(cmd.turn) || 0
        });
        if (ng.samples.length > 10) ng.samples.shift();
      }

      // 3. Pick best tactical target for escape / endgame engagement
      const pickRecoveryGoal = (preferAction) => {
        // In Alliance mode, prioritize rescuing a nearby unshielded endangered ally if any
        if (preferAction && this.mode === 'alliance') {
          let bestAlly = null;
          let bestThreat = 22;
          for (const other of this.tanks) {
            if (!other.alive || other.id === tank.id || !this.areAllies(tank, other)) continue;
            if (!this.hasActiveShield(other) && (other.threatLevel || 0) > bestThreat) {
              bestThreat = other.threatLevel;
              bestAlly = other;
            }
          }
          if (bestAlly) return { x: bestAlly.x, y: bestAlly.y };
        }
        // Nearest reachable enemy
        let nearestEnemy = null;
        let minED = Infinity;
        for (const other of this.tanks) {
          if (!other.alive || other.id === tank.id || this.areAllies(tank, other)) continue;
          const d = Math.hypot(other.x - tank.x, other.y - tank.y);
          if (d < minED) {
            minED = d;
            nearestEnemy = other;
          }
        }
        if (nearestEnemy) return { x: nearestEnemy.x, y: nearestEnemy.y };
        // Fallback: open neighbor cell center
        const cell = this.maze.pointToCell(tank.x, tank.y);
        const neigh = this.maze.getNeighbors(cell.r, cell.c);
        if (neigh.length > 0) {
          const pick = neigh[Math.floor(Math.random() * neigh.length)];
          return this.maze.cellCenter(pick.r, pick.c);
        }
        return this.maze.cellCenter(cell.r, cell.c);
      };

      // 4. Detect persistent Wall-Stuck, Spin-Lock, or Endgame Freeze
      if (ng.assistTimer <= 0 && ng.cooldownTimer <= 0 && ng.samples.length >= 5) {
        // Analyze recent 1.0s window (last 5 samples)
        const n5 = ng.samples.length;
        const s0 = ng.samples[n5 - 5];
        const sLast = ng.samples[n5 - 1];
        const disp10 = Math.hypot(sLast.x - s0.x, sLast.y - s0.y);
        let sumAbsM = 0;
        let sumAbsT = 0;
        let sumAbsDA = 0;
        for (let i = n5 - 5; i < n5; i++) {
          sumAbsM += Math.abs(ng.samples[i].m);
          sumAbsT += Math.abs(ng.samples[i].tr);
          if (i > n5 - 5) {
            sumAbsDA += Math.abs(P.normalizeAngle(ng.samples[i].ang - ng.samples[i - 1].ang));
          }
        }
        const avgAbsM = sumAbsM / 5;
        const avgAbsT = sumAbsT / 5;
        const sinceFire = this.roundTime - ng.lastFireTime;

        const isWallStuck = disp10 < 12 && avgAbsM > 0.25;
        const isSpinLocked = disp10 < 15 && (sumAbsDA > 2.0 || avgAbsT > 0.58) && sinceFire > 0.9;

        let isFrozen = false;
        if (ng.samples.length >= 7 && sinceFire > 1.25) {
          const sFreeze0 = ng.samples[n5 - 7];
          const disp14 = Math.hypot(sLast.x - sFreeze0.x, sLast.y - sFreeze0.y);
          if (disp14 < 12) {
            // Only intervene if NOT actively holding a clean short-range direct LOS shot!
            const hasCloseLOS = this.tanks.some(
              (other) =>
                other.alive &&
                other.id !== tank.id &&
                !this.areAllies(tank, other) &&
                Math.hypot(other.x - tank.x, other.y - tank.y) < 230 &&
                P.hasLineOfSight(tank.x, tank.y, other.x, other.y, walls)
            );
            if (!hasCloseLOS) isFrozen = true;
          }
        }

        if (isWallStuck || isSpinLocked || isFrozen) {
          ng.assistMode = isFrozen ? 'engage' : 'escape';
          ng.assistTimer = isFrozen ? 1.85 : 1.05;
          ng.assistGoal = pickRecoveryGoal(isFrozen);
          ng.assistStartX = tank.x;
          ng.assistStartY = tank.y;
          ng.samples = [];

          // If nose is pinned right into a wall, do a crisp short reverse-and-turn first!
          const fwdRay = P.raycast(tank.x, tank.y, tank.angle, walls, 0, this.tankRadius + 20);
          const fwdLen = fwdRay.length ? Math.hypot(fwdRay[0].x2 - fwdRay[0].x1, fwdRay[0].y2 - fwdRay[0].y1) : 99;
          if (fwdLen < this.tankRadius + 13) {
            const leftRay = P.raycast(tank.x, tank.y, tank.angle - Math.PI * 0.5, walls, 0, 80);
            const rightRay = P.raycast(tank.x, tank.y, tank.angle + Math.PI * 0.5, walls, 0, 80);
            const leftD = leftRay.length ? Math.hypot(leftRay[0].x2 - leftRay[0].x1, leftRay[0].y2 - leftRay[0].y1) : 0;
            const rightD = rightRay.length ? Math.hypot(rightRay[0].x2 - rightRay[0].x1, rightRay[0].y2 - rightRay[0].y1) : 0;
            ng.assistBackTimer = 0.28;
            ng.assistTurnDir = leftD >= rightD ? -1 : 1;
          } else {
            ng.assistBackTimer = 0;
          }
        }
      }

      // 5. Execute active smooth corridor-aligned recovery maneuver
      if (ng.assistTimer > 0) {
        ng.assistTimer -= dt;
        const movedSinceStart = Math.hypot(tank.x - ng.assistStartX, tank.y - ng.assistStartY);

        // Hand control right back to AI as soon as it breaks free and sees an enemy!
        if (ng.assistMode === 'engage' && movedSinceStart > 36) {
          const seesEnemy = this.tanks.some(
            (other) =>
              other.alive &&
              other.id !== tank.id &&
              !this.areAllies(tank, other) &&
              Math.hypot(other.x - tank.x, other.y - tank.y) < 320 &&
              P.hasLineOfSight(tank.x, tank.y, other.x, other.y, walls)
          );
          if (seesEnemy) {
            ng.assistTimer = 0;
            ng.cooldownTimer = 0.35;
            return cmd;
          }
        }

        if (ng.assistTimer <= 0) {
          ng.cooldownTimer = 0.28;
          return cmd;
        }

        let move = 0;
        let turn = 0;
        if (ng.assistBackTimer > 0) {
          ng.assistBackTimer -= dt;
          move = -0.88;
          turn = ng.assistTurnDir;
        } else {
          const goal = ng.assistGoal || pickRecoveryGoal(true);
          const clearR = this.tankRadius + C.WALL_HALF + 3;
          const path = this.maze.findPath(tank.x, tank.y, goal.x, goal.y, clearR);
          let wp = path[0] || goal;
          for (let i = 0; i < path.length; i++) {
            if (Math.hypot(path[i].x - tank.x, path[i].y - tank.y) > 15) {
              wp = path[i];
              break;
            }
          }
          const wantAng = Math.atan2(wp.y - tank.y, wp.x - tank.x);
          const diff = P.normalizeAngle(wantAng - tank.angle);
          turn = Math.max(-1, Math.min(1, diff * 4.4));
          if (Math.abs(diff) < 0.65) move = 1.0;
          else if (Math.abs(diff) < 1.25) move = 0.42;
          else move = 0;
        }

        return {
          move,
          turn,
          fire: cmd.fire,
          transferTo: cmd.transferTo,
          useShield: cmd.useShield,
          radio: cmd.radio
        };
      }

      return cmd;
    }

    // Unified Alliance Coordinator Layer (v2):
    // 1. Automatic shield rescues & proactive frontline weapon transfers
    // 2. Active Squad Reinforcement: pulls idle/edge-wandering teammates straight into
    //    active ally fights (flanking attackers or grabbing nearby rescue shields)
    // 3. Safe Opportunistic Crossfire Assist: ensures hyper-cautious tanks take clean,
    //    friendly-fire-safe direct shots instead of staring blankly while allies fall!
    applyAllianceCoordinator(tank, cmd, walls, dt = C.FIXED_DT) {
      if (this.mode !== 'alliance') return cmd;

      const out = {
        move: cmd.move,
        turn: cmd.turn,
        fire: cmd.fire,
        transferTo: cmd.transferTo,
        useShield: !!cmd.useShield,
        radio: cmd.radio
      };

      const allies = [];
      const enemies = [];
      for (let i = 0; i < this.tanks.length; i++) {
        const t = this.tanks[i];
        if (!t.alive || t.id === tank.id) continue;
        if (this.areAllies(tank, t)) allies.push(t);
        else enemies.push(t);
      }

      // 1. Automatic Item Passing (Shield Medevac + Frontline Weapon Supply)
      if (tank.powerup && out.transferTo === undefined) {
        if (tank.powerup === 'shield') {
          const unshieldedAllies = allies.filter((a) => !this.hasActiveShield(a));
          let mostEndangeredAlly = null;
          let maxAllyThreat = -1;
          for (const a of unshieldedAllies) {
            if (a.threatLevel > maxAllyThreat) {
              maxAllyThreat = a.threatLevel;
              mostEndangeredAlly = a;
            }
          }

          if (this.hasActiveShield(tank)) {
            if (mostEndangeredAlly) {
              out.transferTo = mostEndangeredAlly.id;
              out.fire = false;
            } else {
              out.fire = false;
            }
          } else {
            if (mostEndangeredAlly && maxAllyThreat >= 22 && maxAllyThreat > tank.threatLevel + 15) {
              out.transferTo = mostEndangeredAlly.id;
              out.fire = false;
            } else {
              out.useShield = true;
              out.fire = false;
            }
          }
        } else if (tank.transferLockTimer <= 0 && allies.length > 0) {
          // Pass offensive weapons faster when I'm in the rear (no LOS) and an unarmed ally has active frontline LOS!
          const threshold = tank.offenseScore < 105 ? tank.offenseScore + 32 : tank.offenseScore + 55;
          let bestShooter = null;
          let bestOffense = threshold;
          for (const a of allies) {
            if (a.powerup) continue;
            if (a.offenseScore > bestOffense && a.offenseScore >= 110) {
              bestOffense = a.offenseScore;
              bestShooter = a;
            }
          }
          if (bestShooter) {
            out.transferTo = bestShooter.id;
            out.fire = false;
          }
        }
      }

      // 2. Active Squad Reinforcement & Anti-Bystander Engagement
      const sc = tank.squadClock;
      if (sc && allies.length > 0 && enemies.length > 0) {
        if (sc.reinforceCooldown > 0) sc.reinforceCooldown = Math.max(0, sc.reinforceCooldown - dt);

        // Check immediate lethal bullet threat (always yield to AI's own dodge brain!)
        let underBulletFire = false;
        for (let i = 0; i < this.bullets.length; i++) {
          const b = this.bullets[i];
          if (b.ownerId === tank.id && b.age < C.SELF_HIT_GRACE && b.bounces === 0) continue;
          const rx = tank.x - b.x;
          const ry = tank.y - b.y;
          const dSq = rx * rx + ry * ry;
          if (dSq < 110 * 110 && rx * b.vx + ry * b.vy > 0) {
            if (dSq < 50 * 50 || P.hasLineOfSight(b.x, b.y, tank.x, tank.y, walls)) {
              underBulletFire = true;
              break;
            }
          }
        }

        let minEnemyDist = Infinity;
        let hasEnemyLOS = false;
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          const d = Math.hypot(e.x - tank.x, e.y - tank.y);
          if (d < minEnemyDist) minEnemyDist = d;
          if (d < 340 && P.hasLineOfSight(tank.x, tank.y, e.x, e.y, walls)) {
            hasEnemyLOS = true;
          }
        }

        const recentlyFired = tank.navGuard && this.roundTime - tank.navGuard.lastFireTime < 1.2;
        const grabbingClosePowerup = this.powerups.some(
          (p) => Math.hypot(p.x - tank.x, p.y - tank.y) < 115 && P.hasLineOfSight(tank.x, tank.y, p.x, p.y, walls)
        );

        // Being separated from an enemy by a solid wall does NOT count as fighting!
        // Only yield as "actively fighting" if dodging a LOS bullet, holding real enemy LOS, or actively firing.
        if (underBulletFire || hasEnemyLOS || out.fire || recentlyFired) {
          sc.lastActiveTime = this.roundTime;
          if (sc.reinforceTimer > 0) {
            sc.reinforceTimer = 0;
            sc.reinforceCooldown = 0.35;
          }
        } else if (!grabbingClosePowerup) {
          const idleOutOfFight = this.roundTime - sc.lastActiveTime;

          // Trigger reinforcement if not already reinforcing
          if (sc.reinforceTimer <= 0 && sc.reinforceCooldown <= 0) {
            // Priority A: Any teammate under pressure / unshielded near enemies / outnumbered!
            let urgentAlly = null;
            let urgentAttacker = null;
            let bestUrgency = 0;

            for (let i = 0; i < allies.length; i++) {
              const al = allies[i];
              let nearEnemies = 0;
              let closestAtt = null;
              let closestAttD = Infinity;
              for (let j = 0; j < enemies.length; j++) {
                const en = enemies[j];
                const d = Math.hypot(en.x - al.x, en.y - al.y);
                if (d < 280) nearEnemies++;
                if (d < closestAttD) {
                  closestAttD = d;
                  closestAtt = en;
                }
              }
              const urgency =
                (!this.hasActiveShield(al) && closestAttD < 300 ? 60 : 0) +
                (al.threatLevel || 0) * 1.15 +
                (nearEnemies >= 2 ? 42 : nearEnemies === 1 ? 22 : 0);
              if (urgency > bestUrgency && closestAtt) {
                bestUrgency = urgency;
                urgentAlly = al;
                urgentAttacker = closestAtt;
              }
            }

            if (urgentAlly && bestUrgency >= 22 && idleOutOfFight > 1.1) {
              // If ally has NO shield, I have a shield, and a shield crate is nearby (< 205px), grab & beam it!
              const nearShield =
                !this.hasActiveShield(urgentAlly) && this.hasActiveShield(tank)
                  ? this.powerups.find(
                      (p) => p.type === 'shield' && Math.hypot(p.x - tank.x, p.y - tank.y) < 205
                    )
                  : null;
              if (nearShield) {
                sc.reinforceTargetId = null;
                sc.reinforceGoal = { x: nearShield.x, y: nearShield.y };
                sc.reinforceTimer = 1.9;
                if (!out.radio) {
                  this.publishTankRadio(tank, {
                    to: urgentAlly.id,
                    intent: 'GOING_SHIELD_PASS',
                    decision: 'PROPOSE',
                    targetId: urgentAlly.id,
                    pos: sc.reinforceGoal,
                    utility: 93
                  });
                }
              } else {
                sc.reinforceTargetId = urgentAttacker.id;
                sc.reinforceGoal = { x: urgentAttacker.x, y: urgentAttacker.y };
                sc.reinforceTimer = 2.4;
                if (!out.radio) {
                  this.publishTankRadio(tank, {
                    to: urgentAlly.id,
                    intent: 'RESCUE_ALLY',
                    decision: 'ACCEPT',
                    targetId: urgentAttacker.id,
                    pos: sc.reinforceGoal,
                    utility: 90
                  });
                }
              }
            } else if (idleOutOfFight > 1.95) {
              // Priority B: Tank out of LOS/combat for > 1.95s -> actively push to flank the enemy closest to our squad!
              let focusEnemy = enemies[0];
              let bestFocusDist = Infinity;
              for (let j = 0; j < enemies.length; j++) {
                const en = enemies[j];
                let dToSquad = Math.hypot(en.x - tank.x, en.y - tank.y);
                for (let i = 0; i < allies.length; i++) {
                  const da = Math.hypot(en.x - allies[i].x, en.y - allies[i].y);
                  if (da * 0.72 < dToSquad) dToSquad = da * 0.72;
                }
                if (dToSquad < bestFocusDist) {
                  bestFocusDist = dToSquad;
                  focusEnemy = en;
                }
              }
              sc.reinforceTargetId = focusEnemy.id;
              sc.reinforceGoal = { x: focusEnemy.x, y: focusEnemy.y };
              sc.reinforceTimer = 2.1;
              if (!out.radio) {
                this.publishTankRadio(tank, {
                  to: 'all',
                  intent: 'PINCER_ATTACK',
                  decision: 'PROPOSE',
                  targetId: focusEnemy.id,
                  pos: sc.reinforceGoal,
                  utility: 84
                });
              }
            }
          }

          // Execute smooth doorway-safe reinforcement march
          if (sc.reinforceTimer > 0) {
            sc.reinforceTimer -= dt;
            if (sc.reinforceTargetId) {
              const liveTarget = enemies.find((e) => e.id === sc.reinforceTargetId);
              if (liveTarget) {
                sc.reinforceGoal = { x: liveTarget.x, y: liveTarget.y };
              } else {
                sc.reinforceTimer = 0;
              }
            }

            if (sc.reinforceTimer > 0 && sc.reinforceGoal) {
              const clearR = this.tankRadius + C.WALL_HALF + 3;
              const path = this.maze.findPath(
                tank.x,
                tank.y,
                sc.reinforceGoal.x,
                sc.reinforceGoal.y,
                clearR
              );
              let wp = path[0] || sc.reinforceGoal;
              for (let i = 0; i < path.length; i++) {
                if (Math.hypot(path[i].x - tank.x, path[i].y - tank.y) > 15) {
                  wp = path[i];
                  break;
                }
              }
              const wantAng = Math.atan2(wp.y - tank.y, wp.x - tank.x);
              const diff = P.normalizeAngle(wantAng - tank.angle);
              out.turn = Math.max(-1, Math.min(1, diff * 4.8));
              out.move = Math.abs(diff) < 0.75 ? 1.0 : Math.abs(diff) < 1.35 ? 0.5 : 0;
            } else {
              sc.reinforceCooldown = 0.35;
            }
          }
        }
      }

      // 3. Safe Opportunistic Crossfire Assist (fires clean, zero-FF, zero-suicide direct shots!)
      if (!out.fire && !out.transferTo && tank.cooldown <= 0 && !tank.powerup && enemies.length > 0) {
        const activeAmmo = this.bullets.filter(
          (b) => b.ownerId === tank.id && b.countsAsAmmo
        ).length;
        if (activeAmmo < C.MAX_AMMO - 1) {
          const segs = P.raycast(tank.x, tank.y, tank.angle, walls, 0, 390);
          if (segs.length > 0) {
            const s0 = segs[0];
            const segLen = Math.hypot(s0.x2 - s0.x1, s0.y2 - s0.y1);
            if (segLen >= 44) {
              let allyInLine = false;
              for (let i = 0; i < allies.length; i++) {
                if (P.pointToSegmentDist(allies[i].x, allies[i].y, s0.x1, s0.y1, s0.x2, s0.y2) < 28) {
                  allyInLine = true;
                  break;
                }
              }
              if (!allyInLine) {
                const sinceFire = tank.navGuard ? this.roundTime - tank.navGuard.lastFireTime : 9;
                for (let j = 0; j < enemies.length; j++) {
                  const en = enemies[j];
                  if (P.pointToSegmentDist(en.x, en.y, s0.x1, s0.y1, s0.x2, s0.y2) <= this.tankRadius + 3.0) {
                    const threateningAlly = allies.some((a) => Math.hypot(a.x - en.x, a.y - en.y) < 280);
                    if (threateningAlly || sinceFire > 0.9) {
                      out.fire = true;
                      break;
                    }
                  }
                }
              }
            }
          }
        }
      }

      return out;
    }

    executePowerupTransfer(fromTank, toTank) {
      const puType = fromTank.powerup;
      const charges = fromTank.powerupCharges;
      if (!puType) return;

      const puSpec = C.POWERUP_TYPES.find((p) => p.type === puType);
      const color = puSpec ? puSpec.color : '#0ea5e9';
      const label = PU_LABELS[puType] || puType;

      if (puType === 'shield') {
        if (!this.hasActiveShield(toTank)) {
          toTank.shieldInitial = false;
          toTank.shieldPermanent = true;
          toTank.shieldTimer = 999999;
          this.spawnPopParticles(toTank.x, toTank.y, '#0ea5e9', 14);
        } else {
          toTank.powerup = 'shield';
          toTank.powerupCharges = 1;
          toTank.transferLockTimer = 2.0;
        }
      } else {
        toTank.powerup = puType;
        toTank.powerupCharges = charges;
        toTank.transferLockTimer = 2.0; // prevent ping-pong loops
        this.spawnPopParticles(toTank.x, toTank.y, color, 10);
      }

      fromTank.powerup = null;
      fromTank.powerupCharges = 0;
      fromTank.powerupHoldTime = 0;
      fromTank.transferLockTimer = 1.2;

      const fromComp = this.allCompetitors[fromTank.poolIndex];
      if (fromComp) fromComp.transfers++;

      // Record visual transfer arc & combat log event
      this.transfers.push({
        x1: fromTank.x,
        y1: fromTank.y,
        x2: toTank.x,
        y2: toTank.y,
        fromName: fromTank.name,
        toName: toTank.name,
        puType,
        label,
        color,
        life: 0.65,
        maxLife: 0.65
      });

      if (this.recorder) {
        this.recorder.recordTransfer(this.roundTime, fromTank, toTank, puType);
      }
      TA.sound.playPickup(this.speed);
    }

    buildTeamRadioSnapshot(tank) {
      if (this.mode !== 'alliance' || !tank.teamId) {
        return { messages: [], latestByAlly: {}, myLast: null };
      }
      const rawChannel = this.teamRadios[tank.teamId];
      if (!rawChannel || rawChannel.length === 0) {
        return { messages: [], latestByAlly: {}, myLast: null };
      }

      // Prune expired messages (> 3.5s old)
      const cutoff = this.roundTime - 3.5;
      while (rawChannel.length > 0 && rawChannel[0].time < cutoff) {
        rawChannel.shift();
      }

      const messages = [];
      const latestByAlly = {};
      let myLast = null;

      for (let i = 0; i < rawChannel.length; i++) {
        const m = rawChannel[i];
        const clone = {
          seq: m.seq,
          time: m.time,
          fromId: m.fromId,
          fromName: m.fromName,
          to: Array.isArray(m.to) ? m.to.slice() : m.to,
          intent: m.intent,
          decision: m.decision,
          replyTo: m.replyTo,
          targetId: m.targetId,
          itemType: m.itemType,
          pos: m.pos ? { x: m.pos.x, y: m.pos.y } : null,
          utility: m.utility,
          eta: m.eta,
          note: m.note
        };

        if (m.fromId === tank.id) {
          myLast = clone;
          continue;
        }

        const isRecipient =
          m.to === 'all' ||
          m.to === '*' ||
          (typeof m.to === 'string' && m.to === tank.id) ||
          (Array.isArray(m.to) && m.to.includes(tank.id));

        if (isRecipient) {
          messages.push(clone);
          latestByAlly[m.fromId] = clone;
        }
      }

      return { messages, latestByAlly, myLast };
    }

    publishTankRadio(tank, rawRadio) {
      if (this.mode !== 'alliance' || !tank.teamId || !rawRadio) return;

      const list = Array.isArray(rawRadio) ? rawRadio.slice(0, 3) : [rawRadio];
      if (!this.teamRadios[tank.teamId]) {
        this.teamRadios[tank.teamId] = [];
      }
      const channel = this.teamRadios[tank.teamId];

      // Valid alive ally IDs in THIS team only (strict enemy isolation!)
      const validAllyIds = new Set();
      for (let i = 0; i < this.tanks.length; i++) {
        const t = this.tanks[i];
        if (t.alive && t.id !== tank.id && t.teamId === tank.teamId) {
          validAllyIds.add(t.id);
        }
      }
      if (validAllyIds.size === 0) return;

      for (let k = 0; k < list.length; k++) {
        const item = list[k];
        if (!item || typeof item !== 'object') continue;

        let to = 'all';
        if (typeof item.to === 'string' && item.to !== 'all' && item.to !== '*') {
          if (!validAllyIds.has(item.to)) continue; // block addressing enemies or dead/invalid IDs
          to = item.to;
        } else if (Array.isArray(item.to)) {
          const filtered = item.to.filter((id) => typeof id === 'string' && validAllyIds.has(id));
          if (filtered.length === 0) continue;
          to = filtered;
        }

        const intent = String(item.intent || item.type || 'STATUS').slice(0, 32);
        const decision = item.decision ? String(item.decision).slice(0, 16) : 'PROPOSE';
        const replyTo =
          typeof item.replyTo === 'string' && validAllyIds.has(item.replyTo) ? item.replyTo : null;
        const targetId = item.targetId ? String(item.targetId).slice(0, 24) : null;
        const itemType = item.itemType ? String(item.itemType).slice(0, 16) : null;
        const pos =
          item.pos && Number.isFinite(item.pos.x) && Number.isFinite(item.pos.y)
            ? { x: Math.round(item.pos.x), y: Math.round(item.pos.y) }
            : null;
        const utility = Number.isFinite(item.utility) ? Math.round(item.utility) : null;
        const eta = Number.isFinite(item.eta) ? +Number(item.eta).toFixed(2) : null;
        const note = item.note !== undefined && item.note !== null ? String(item.note).slice(0, 64) : null;

        const entry = {
          seq: ++this.radioSeq,
          time: +this.roundTime.toFixed(3),
          fromId: tank.id,
          fromName: tank.name,
          to,
          intent,
          decision,
          replyTo,
          targetId,
          itemType,
          pos,
          utility,
          eta,
          note
        };

        // Deduplicate rapid 60Hz repeats of the same (fromId, intent, decision) within 0.16s
        let replaced = false;
        for (let i = channel.length - 1; i >= 0; i--) {
          const prev = channel[i];
          if (this.roundTime - prev.time > 0.16) break;
          if (
            prev.fromId === tank.id &&
            prev.intent === intent &&
            prev.decision === decision &&
            JSON.stringify(prev.to) === JSON.stringify(to)
          ) {
            channel[i] = entry;
            replaced = true;
            break;
          }
        }
        if (!replaced) {
          channel.push(entry);
          if (channel.length > 36) {
            channel.splice(0, channel.length - 36);
          }
        }
      }
    }

    runTankAI(tank, comp, mazeSnapshot, helpers) {
      if (!comp.decideFn) return { move: 0, turn: 0, fire: false };

      // Count active standard ammo per tank once
      const ammoUsedByOwner = {};
      for (let i = 0; i < this.bullets.length; i++) {
        const b = this.bullets[i];
        if (b.countsAsAmmo) {
          ammoUsedByOwner[b.ownerId] = (ammoUsedByOwner[b.ownerId] || 0) + 1;
        }
      }
      const activeStdBullets = ammoUsedByOwner[tank.id] || 0;

      // Filter enemies: in Alliance mode, teammates are placed in `allies`, NEVER in `enemies`!
      const enemies = [];
      const allies = [];
      for (let i = 0; i < this.tanks.length; i++) {
        const t = this.tanks[i];
        if (!t.alive || t.id === tank.id) continue;
        const usedAmmo = ammoUsedByOwner[t.id] || 0;
        const snap = {
          id: t.id,
          name: t.name,
          teamId: t.teamId,
          x: t.x,
          y: t.y,
          vx: t.vx,
          vy: t.vy,
          angle: t.angle,
          ammo: Math.max(0, C.MAX_AMMO - usedAmmo),
          maxAmmo: C.MAX_AMMO,
          cooldown: +Math.max(0, t.cooldown).toFixed(2),
          hasShield: this.hasActiveShield(t),
          powerup: t.powerup,
          powerupCharges: t.powerupCharges || 0,
          threatLevel: t.threatLevel || 0,
          offenseScore: t.offenseScore || 0
        };
        if (this.areAllies(tank, t)) {
          allies.push(snap);
        } else {
          enemies.push(snap);
        }
      }

      // All bullets in flight are included in `state.bullets` because friendly fire IS active!
      const threatBullets = this.bullets.map((b) => ({
        x: b.x,
        y: b.y,
        vx: b.vx,
        vy: b.vy,
        age: b.age,
        bounces: b.bounces,
        ownerId: b.ownerId,
        ownerTeamId: b.ownerTeamId || null,
        type: b.type,
        radius: b.radius,
        lifeLeft: b.life
      }));

      const teamRadio = this.buildTeamRadioSnapshot(tank);

      const state = {
        mode: this.mode,
        me: {
          id: tank.id,
          name: tank.name,
          teamId: tank.teamId,
          x: tank.x,
          y: tank.y,
          vx: tank.vx,
          vy: tank.vy,
          angle: tank.angle,
          ammo: Math.max(0, C.MAX_AMMO - activeStdBullets),
          maxAmmo: C.MAX_AMMO,
          cooldown: Math.max(0, tank.cooldown),
          powerup: tank.powerup,
          powerupCharges: tank.powerupCharges,
          hasShield: this.hasActiveShield(tank),
          threatLevel: tank.threatLevel || 0,
          offenseScore: tank.offenseScore || 0,
          alive: tank.alive
        },
        allies,
        enemies,
        teamRadio,
        bullets: threatBullets,
        powerups: this.powerups.map((p) => ({
          x: p.x,
          y: p.y,
          type: p.type
        })),
        maze: mazeSnapshot,
        time: this.roundTime,
        timeLimit: this.roundTimeLimit,
        constants: {
          tankSpeed: this.tankSpeed,
          reverseSpeed: this.reverseSpeed,
          turnSpeed: C.TANK_TURN_SPEED,
          bulletSpeed: this.bulletSpeed,
          tankRadius: this.tankRadius,
          bulletRadius: this.bulletRadius,
          maxAmmo: C.MAX_AMMO
        },
        helpers,
        memory: tank.memory
      };

      try {
        const res = comp.decideFn(state);
        comp.lastError = null;
        if (!res || typeof res !== 'object') {
          return { move: 0, turn: 0, fire: false };
        }
        return {
          move: Number.isFinite(res.move) ? res.move : 0,
          turn: Number.isFinite(res.turn) ? res.turn : 0,
          fire: !!res.fire,
          transferTo: res.transferTo,
          useShield: !!res.useShield,
          radio: res.radio !== undefined ? res.radio : res.signal
        };
      } catch (err) {
        comp.lastError = err && err.message ? err.message : String(err);
        return { move: 0, turn: 0, fire: false };
      }
    }

    handleTankFire(tank) {
      // Allow manual detonation of own active frag bomb on second fire press
      const myFrag = this.bullets.find(
        (b) => b.ownerId === tank.id && b.type === 'frag' && b.age > 0.28
      );
      if (myFrag && tank.cooldown <= 0) {
        this.detonateFrag(myFrag);
        const idx = this.bullets.indexOf(myFrag);
        if (idx !== -1) this.bullets.splice(idx, 1);
        tank.cooldown = 0.2;
        return;
      }

      if (tank.cooldown > 0) return;

      // Held 'shield' in Alliance mode: self-use if unshielded, else keep as medic reserve
      if (tank.powerup === 'shield') {
        if (!this.hasActiveShield(tank)) {
          tank.shieldInitial = false;
          tank.shieldPermanent = true;
          tank.shieldTimer = 999999;
          tank.powerup = null;
          tank.powerupCharges = 0;
          tank.cooldown = 0.2;
          this.spawnPopParticles(tank.x, tank.y, '#0ea5e9', 12);
          TA.sound.playPickup(this.speed);
        }
        return;
      }

      // Special weapon power-up
      if (tank.powerup) {
        const pu = tank.powerup;
        if (pu === 'laser') {
          this.fireLaser(tank);
          tank.powerupCharges--;
          tank.cooldown = 0.35;
        } else if (pu === 'gatling') {
          tank.gatlingLeft = 10;
          tank.gatlingTimer = 0;
          tank.powerupCharges--;
          tank.cooldown = 0.7;
          TA.sound.playShoot(this.speed);
        } else if (pu === 'frag') {
          this.fireSingleBullet(tank, {
            speed: this.bulletSpeed * 0.78,
            radius: Math.max(4.0, this.bulletRadius * 1.48),
            life: 1.9,
            type: 'frag',
            countsAsAmmo: false
          });
          tank.powerupCharges--;
          tank.cooldown = 0.3;
          TA.sound.playShoot(this.speed);
        } else if (pu === 'shotgun') {
          const angles = [-0.26, -0.13, 0, 0.13, 0.26];
          for (const da of angles) {
            this.fireSingleBullet(tank, {
              speed: this.bulletSpeed * 1.12,
              radius: Math.max(2.4, this.bulletRadius * 0.86),
              life: 3.0,
              spread: da,
              type: 'shotgun',
              countsAsAmmo: false
            });
          }
          tank.powerupCharges--;
          tank.cooldown = 0.35;
          TA.sound.playShoot(this.speed);
        } else if (pu === 'missile') {
          this.fireSingleBullet(tank, {
            speed: this.bulletSpeed * 0.72,
            radius: Math.max(3.6, this.bulletRadius * 1.28),
            life: 7.5,
            type: 'missile',
            countsAsAmmo: false
          });
          tank.powerupCharges--;
          tank.cooldown = 0.35;
          TA.sound.playShoot(this.speed);
        }

        if (tank.powerupCharges <= 0) {
          tank.powerup = null;
          tank.powerupCharges = 0;
        }
        tank.recoil = 3.5 * this.simScale;
        return;
      }

      // Standard bullet (max 5 active bullets in magazine)
      const activeAmmo = this.bullets.filter(
        (b) => b.ownerId === tank.id && b.countsAsAmmo
      ).length;
      if (activeAmmo >= C.MAX_AMMO) return;

      this.fireSingleBullet(tank, {
        speed: this.bulletSpeed,
        radius: this.bulletRadius,
        life: C.BULLET_LIFE,
        type: 'standard',
        countsAsAmmo: true
      });
      tank.cooldown = C.FIRE_COOLDOWN;
      tank.recoil = 3.0 * this.simScale;
      TA.sound.playShoot(this.speed);
    }

    fireSingleBullet(tank, opts) {
      const angle = tank.angle + (opts.spread || 0);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const muzzleDist = this.barrelLen;
      let mx = tank.x + cos * muzzleDist;
      let my = tank.y + sin * muzzleDist;
      let vx = cos * opts.speed;
      let vy = sin * opts.speed;
      let bounces = 0;

      const walls = this.maze.walls;
      let earliestHit = null;
      let hitWall = null;
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        const hit = P.segmentIntersection(tank.x, tank.y, mx, my, w.x1, w.y1, w.x2, w.y2);
        if (hit && (!earliestHit || hit.t < earliestHit.t)) {
          earliestHit = hit;
          hitWall = w;
        }
      }

      if (earliestHit && hitWall) {
        const safeT = Math.max(0.15, earliestHit.t - 0.18);
        mx = tank.x + (mx - tank.x) * safeT;
        my = tank.y + (my - tank.y) * safeT;
        if (hitWall.orientation === 'h') vy = -vy;
        else vx = -vx;
        bounces = 1;
      }

      if (this.recorder) {
        this.recorder.recordShot(tank.id, opts.type, bounces > 0);
      }
      if (tank.navGuard) {
        tank.navGuard.lastFireTime = this.roundTime;
      }

      this.bullets.push({
        x: mx,
        y: my,
        vx,
        vy,
        radius: opts.radius,
        life: opts.life,
        maxLife: opts.life,
        age: 0,
        bounces,
        ownerId: tank.id,
        ownerTeamId: tank.teamId || null,
        ownerColor: tank.color,
        type: opts.type,
        countsAsAmmo: opts.countsAsAmmo,
        repathTimer: 0,
        targetPt: null
      });
    }

    fireLaser(tank) {
      const startX = tank.x + Math.cos(tank.angle) * (this.barrelLen - 2);
      const startY = tank.y + Math.sin(tank.angle) * (this.barrelLen - 2);
      const segments = P.raycast(startX, startY, tank.angle, this.maze.walls, 3, 950);

      if (this.recorder) {
        this.recorder.recordShot(tank.id, 'laser', false);
      }
      if (tank.navGuard) {
        tank.navGuard.lastFireTime = this.roundTime;
      }

      for (const seg of segments) {
        for (const target of this.tanks) {
          if (!target.alive) continue;
          if (target.id === tank.id && seg.bounceIndex === 0) continue;
          const dist = P.pointToSegmentDist(target.x, target.y, seg.x1, seg.y1, seg.x2, seg.y2);
          if (dist <= this.tankRadius + 2) {
            this.damageTank(target, {
              attackerId: tank.id,
              attackerTeamId: tank.teamId,
              weapon: 'laser',
              bounces: seg.bounceIndex,
              bulletAge: 0,
              vx: seg.x2 - seg.x1,
              vy: seg.y2 - seg.y1
            });
          }
        }
      }

      this.lasers.push({
        segments,
        color: tank.color,
        life: 0.38,
        maxLife: 0.38
      });
      TA.sound.playLaser(this.speed);
    }

    detonateFrag(bomb) {
      const count = 10;
      const baseAngle = Math.random() * Math.PI * 2;
      const spd = this.bulletSpeed * 1.08;
      const rad = Math.max(2.2, this.bulletRadius * 0.8);
      for (let i = 0; i < count; i++) {
        const a = baseAngle + (i / count) * Math.PI * 2;
        this.bullets.push({
          x: bomb.x,
          y: bomb.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          radius: rad,
          life: 2.5,
          maxLife: 2.5,
          age: 0.2,
          bounces: 1,
          ownerId: bomb.ownerId,
          ownerTeamId: bomb.ownerTeamId || null,
          ownerColor: bomb.ownerColor,
          type: 'shrapnel',
          countsAsAmmo: false
        });
      }
      this.spawnPopParticles(bomb.x, bomb.y, '#262626', 14);
      TA.sound.playExplosion(this.speed);
    }

    steerMissile(b, dt) {
      b.repathTimer -= dt;
      if (b.repathTimer <= 0 || !b.targetPt) {
        b.repathTimer = 0.12;
        let nearest = null;
        let minDist = Infinity;
        for (const t of this.tanks) {
          if (!t.alive) continue;
          // In Alliance mode, missile NEVER locks onto teammates or shooter!
          if (this.mode === 'alliance' && b.ownerTeamId && t.teamId === b.ownerTeamId) {
            continue;
          }
          if (t.id === b.ownerId && b.age < 1.5) continue;
          const d = Math.hypot(t.x - b.x, t.y - b.y);
          if (d < minDist) {
            minDist = d;
            nearest = t;
          }
        }
        if (nearest) {
          if (P.hasLineOfSight(b.x, b.y, nearest.x, nearest.y, this.maze.walls)) {
            b.targetPt = { x: nearest.x, y: nearest.y };
          } else {
            const path = this.maze.findPath(b.x, b.y, nearest.x, nearest.y);
            b.targetPt = path[0] || { x: nearest.x, y: nearest.y };
          }
        }
      }

      if (b.targetPt) {
        const desiredAngle = Math.atan2(b.targetPt.y - b.y, b.targetPt.x - b.x);
        const curAngle = Math.atan2(b.vy, b.vx);
        const diff = P.normalizeAngle(desiredAngle - curAngle);
        const maxTurn = 5.5 * dt;
        const newAngle = curAngle + Math.max(-maxTurn, Math.min(maxTurn, diff));
        const speed = Math.hypot(b.vx, b.vy);
        b.vx = Math.cos(newAngle) * speed;
        b.vy = Math.sin(newAngle) * speed;
      }

      if (Math.random() < 0.35) {
        this.particles.push({
          x: b.x,
          y: b.y,
          vx: (Math.random() - 0.5) * 18,
          vy: (Math.random() - 0.5) * 18,
          radius: 2.3 * this.simScale,
          color: '#8b5cf6',
          life: 0.25,
          maxLife: 0.25
        });
      }
    }

    applyPowerup(tank, type) {
      if (type === 'shield') {
        if (this.mode === 'alliance') {
          // Store shield in item slot so Alliance Coordinator / AI can either save a dying ally OR equip on self!
          tank.powerup = 'shield';
          tank.powerupCharges = 1;
          this.spawnPopParticles(tank.x, tank.y, '#0ea5e9', 10);
        } else {
          tank.shieldInitial = false;
          tank.shieldTimer = C.SHIELD_DURATION;
          this.spawnPopParticles(tank.x, tank.y, '#0ea5e9', 10);
        }
      } else {
        tank.powerup = type;
        tank.powerupCharges = type === 'shotgun' ? 2 : 1;
        this.spawnPopParticles(tank.x, tank.y, tank.color, 8);
      }
    }

    spawnPowerup() {
      const candidates = [];
      const minTankClear = Math.max(38, this.maze.cellSize * 0.6);
      for (let r = 0; r < this.maze.rows; r++) {
        for (let c = 0; c < this.maze.cols; c++) {
          const pt = this.maze.cellCenter(r, c);
          const occupiedByPu = this.powerups.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < 26);
          if (occupiedByPu) continue;
          const tooCloseTank = this.tanks.some(
            (t) => t.alive && Math.hypot(t.x - pt.x, t.y - pt.y) < minTankClear
          );
          if (!tooCloseTank) candidates.push(pt);
        }
      }
      if (candidates.length === 0) return;
      const spot = candidates[Math.floor(Math.random() * candidates.length)];
      const spec = C.POWERUP_TYPES[Math.floor(Math.random() * C.POWERUP_TYPES.length)];
      this.powerups.push({
        x: spot.x,
        y: spot.y,
        type: spec.type,
        label: spec.label,
        short: spec.short,
        color: spec.color,
        bobPhase: Math.random() * Math.PI * 2
      });
    }

    damageTank(tank, hitInfo) {
      if (!tank.alive || tank.invulnTimer > 0) return;

      const info =
        typeof hitInfo === 'string'
          ? { attackerId: hitInfo, weapon: 'standard', bounces: 0, bulletAge: 0 }
          : hitInfo || { attackerId: null, weapon: 'standard', bounces: 0, bulletAge: 0 };

      // Shield absorbs 1 lethal hit (both timed FFA shield and permanent Alliance shield)!
      if (this.hasActiveShield(tank)) {
        const wasInitial = !!tank.shieldInitial;
        tank.shieldInitial = false;
        tank.shieldPermanent = false;
        tank.shieldTimer = 0;
        tank.invulnTimer = 0.32;
        this.spawnPopParticles(tank.x, tank.y, wasInitial ? '#ffffff' : '#0ea5e9', 16);
        if (this.recorder) {
          this.recorder.recordShieldBreak(this.roundTime, tank, info.attackerId, info.weapon);
        }
        TA.sound.playPickup(this.speed);
        return;
      }

      tank.alive = false;
      this.spawnExplosion(tank.x, tank.y, tank.color);
      TA.sound.playExplosion(this.speed);

      const aliveCountAfter = this.tanks.filter((t) => t.alive).length;
      if (this.recorder) {
        this.recorder.recordDeath(this.roundTime, tank, info, this.maze, this.bullets, aliveCountAfter);
      }

      // Award KO only to enemy attackers (never for self-kill or teammate friendly fire)
      const isFriendlyFire =
        this.mode === 'alliance' && info.attackerTeamId && info.attackerTeamId === tank.teamId;
      if (info.attackerId && info.attackerId !== tank.id && !isFriendlyFire) {
        const attackerComp = this.allCompetitors.find((c) => c.id === info.attackerId);
        if (attackerComp) {
          attackerComp.kos++;
          if (this.mode === 'alliance' && attackerComp.teamId) {
            const tm = this.getTeamById(attackerComp.teamId);
            if (tm) tm.kos++;
          }
        }
      }

      this.recentDeaths.push(tank.poolIndex);
      if (this.onUIUpdate) this.onUIUpdate();
    }

    checkRoundStatus(dt) {
      const aliveTanks = this.tanks.filter((t) => t.alive);

      if (this.mode === 'alliance') {
        const aliveTeams = [...new Set(aliveTanks.map((t) => t.teamId).filter(Boolean))];
        if (this.roundState === 'playing') {
          if (aliveTeams.length === 1) {
            this.roundState = 'grace';
            this.graceTimer = C.LAST_SURVIVOR_GRACE;
            this.graceWinnerTeamId = aliveTeams[0];
          } else if (aliveTeams.length === 0) {
            this.finishRoundDraw();
          }
        } else if (this.roundState === 'grace') {
          if (aliveTeams.length === 0) {
            this.finishRoundDraw();
            return;
          }
          this.graceTimer -= dt;
          if (this.graceTimer <= 0) {
            this.finishRoundAllianceWinner(aliveTeams[0]);
          }
        }
        return;
      }

      // FFA Mode
      if (this.roundState === 'playing') {
        if (aliveTanks.length === 1) {
          this.roundState = 'grace';
          this.graceTimer = C.LAST_SURVIVOR_GRACE;
        } else if (aliveTanks.length === 0) {
          this.finishRoundDraw();
        }
      } else if (this.roundState === 'grace') {
        if (aliveTanks.length === 0) {
          this.finishRoundDraw();
          return;
        }
        this.graceTimer -= dt;
        if (this.graceTimer <= 0) {
          this.finishRoundWinner(aliveTanks[0]);
        }
      }
    }

    finishRoundWinner(winnerTank) {
      this.roundState = 'ended';
      this.completedGames++;
      const comp = this.allCompetitors[winnerTank.poolIndex];
      comp.score += C.WIN_POINTS; // +1 integer point!
      comp.wins++;

      this.roundOutcome = { type: 'win', winner: comp };
      if (this.recorder) {
        this.recorder.finalizeRound('win', comp.id);
      }
      if (this.sessionHistory) {
        this.sessionHistory.saveLiveSnapshot(this);
      }

      this.bannerTimer = 1.4;
      if (this.onBanner) {
        this.onBanner({
          title: `${comp.name.toUpperCase()} WINS!`,
          sub: `+1 分 · 当前总分 ${comp.score}`,
          color: comp.color
        });
      }
      if (this.onUIUpdate) this.onUIUpdate();
    }

    finishRoundAllianceWinner(teamId) {
      this.roundState = 'ended';
      this.completedGames++;
      const team = this.getTeamById(teamId);
      const memberIds = [];
      if (team) {
        team.score += C.WIN_POINTS;
        team.wins++;
      }
      for (const comp of this.getActiveCompetitors()) {
        if (comp.teamId === teamId) {
          comp.wins++;
          comp.score += C.WIN_POINTS;
          memberIds.push(comp.id);
        }
      }

      const aliveMembers = this.tanks.filter((t) => t.alive && t.teamId === teamId).map((t) => t.name);
      this.roundOutcome = { type: 'win', team };
      if (this.recorder) {
        this.recorder.finalizeRound('win', memberIds);
      }
      if (this.sessionHistory) {
        this.sessionHistory.saveLiveSnapshot(this);
      }

      this.bannerTimer = 1.5;
      if (this.onBanner && team) {
        this.onBanner({
          title: `🚩 ${team.name} 获胜!`,
          sub: `队伍 +1 分 (当前 ${team.score} 分) · 存活功臣: ${aliveMembers.join(', ')}`,
          color: team.flagColor
        });
      }
      if (this.onUIUpdate) this.onUIUpdate();
    }

    // Mutual elimination: NO 0.5 points! Nobody scores (+0 to everyone)
    finishRoundDraw() {
      this.roundState = 'ended';
      this.completedGames++;
      this.drawGames++;

      this.roundOutcome = { type: 'draw' };
      if (this.recorder) {
        this.recorder.finalizeRound('draw', []);
      }
      if (this.sessionHistory) {
        this.sessionHistory.saveLiveSnapshot(this);
      }

      this.bannerTimer = 1.4;
      if (this.onBanner) {
        this.onBanner({
          title: '同归于尽 · 无赢家',
          sub: '本局所有坦克均不加分 (+0 分)',
          color: '#3b391e'
        });
      }
      if (this.onUIUpdate) this.onUIUpdate();
    }

    finishRoundVoid() {
      this.roundState = 'ended';
      this.completedGames++;
      this.voidGames++;
      this.roundOutcome = { type: 'void' };
      if (this.recorder) {
        this.recorder.finalizeRound('void', null);
      }
      if (this.sessionHistory) {
        this.sessionHistory.saveLiveSnapshot(this);
      }

      const mins = Math.round(this.roundTimeLimit / 60);
      this.bannerTimer = 1.5;
      if (this.onBanner) {
        this.onBanner({
          title: '本局作废 (VOID)',
          sub: `${mins}:00.0 超时未决出最终赢家 · 本局全员 0 分`,
          color: '#d93829'
        });
      }
      if (this.onUIUpdate) this.onUIUpdate();
    }

    spawnExplosion(x, y, color) {
      for (let i = 0; i < 22; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 40 + Math.random() * 165;
        this.particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          radius: (2.5 + Math.random() * 4.2) * this.simScale,
          color: i % 3 === 0 ? '#252414' : i % 3 === 1 ? '#f59e0b' : color,
          life: 0.35 + Math.random() * 0.4,
          maxLife: 0.75
        });
      }
    }

    spawnPopParticles(x, y, color, count) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 25 + Math.random() * 80;
        this.particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          radius: (1.8 + Math.random() * 2.2) * this.simScale,
          color,
          life: 0.2 + Math.random() * 0.2,
          maxLife: 0.4
        });
      }
    }

    updateVisualFX(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.lasers.length - 1; i >= 0; i--) {
        this.lasers[i].life -= dt;
        if (this.lasers[i].life <= 0) this.lasers.splice(i, 1);
      }
      for (let i = this.transfers.length - 1; i >= 0; i--) {
        this.transfers[i].life -= dt;
        if (this.transfers[i].life <= 0) this.transfers.splice(i, 1);
      }
    }
  }

  TA.GameEngine = GameEngine;
})(window);
