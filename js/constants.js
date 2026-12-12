(function (global) {
  'use strict';

  const TA = (global.TankArena = global.TankArena || {});

  TA.CONSTANTS = {
    // Default 10x5 maze logical arena dimensions (960 x 480 playable area + 16px pad)
    BASE_COLS: 10,
    BASE_ROWS: 5,
    ARENA_WIDTH: 960,
    ARENA_HEIGHT: 480,
    PADDING: 16,
    WALL_THICKNESS: 6,
    WALL_HALF: 3,

    // Canvas logical dimensions: 960 + 32 = 992, 480 + 32 = 512
    CANVAS_WIDTH: 992,
    CANVAS_HEIGHT: 512,

    // Base Tank Trouble physics (for standard 96px cell; dynamically scaled for denser mazes)
    FIXED_DT: 1 / 60,
    TANK_RADIUS: 13,
    TANK_BODY_LEN: 26,
    TANK_BODY_WID: 20,
    TANK_BARREL_LEN: 18,
    TANK_SPEED: 118,
    TANK_REVERSE_SPEED: 78,
    TANK_TURN_SPEED: 3.4,

    // Bullets & Magazine
    MAX_AMMO: 5,
    FIRE_COOLDOWN: 0.18,
    BULLET_SPEED: 245,
    BULLET_RADIUS: 3.5,
    BULLET_LIFE: 8.5,
    SELF_HIT_GRACE: 0.14,

    // Power-ups
    POWERUP_FIRST_SPAWN: 3.8,
    POWERUP_INTERVAL: 6.2,
    POWERUP_MAX_ON_FIELD: 4,
    POWERUP_PICKUP_RADIUS: 20,
    SHIELD_DURATION: 16.0,

    // Match rules (Endless mode, Win = +1, Draw = 0!)
    ENDLESS_MODE: true,
    FFA_TIME_LIMIT: 120.0,      // 2 minutes for FFA
    ALLIANCE_TIME_LIMIT: 300.0, // 5 minutes for Alliance mode
    LAST_SURVIVOR_GRACE: 1.8,   // grace window for stray bullets
    WIN_POINTS: 1,
    DRAW_POINTS: 0,             // Mutual kill = no winner, 0 points added!

    // Visual theme
    BG_COLOR: '#fbfab6',
    WALL_COLOR: '#3b391e',
    BULLET_COLOR: '#191914',

    // Up to 16 distinct tank competitors
    TANK_POOL: [
      { id: 'gpt',      name: 'gpt',      color: '#df3c26', darkColor: '#8d1e10', lightColor: '#f56a56', preset: 'balanced' },
      { id: 'claude',   name: 'claude',   color: '#529327', darkColor: '#2c5711', lightColor: '#77bc49', preset: 'sniper' },
      { id: 'deepseek', name: 'deepseek', color: '#3b6ab0', darkColor: '#1f3d6e', lightColor: '#6694d6', preset: 'hunter' },
      { id: 'doubao',   name: 'doubao',   color: '#e59322', darkColor: '#8e560b', lightColor: '#f5b759', preset: 'brawler' },
      { id: 'gemini',   name: 'gemini',   color: '#984c9b', darkColor: '#562258', lightColor: '#bd72c0', preset: 'gemini_apex' },
      { id: 'qwen',     name: 'qwen',     color: '#0d9488', darkColor: '#115e59', lightColor: '#2dd4bf', preset: 'balanced' },
      { id: 'grok',     name: 'grok',     color: '#374151', darkColor: '#111827', lightColor: '#6b7280', preset: 'hunter' },
      { id: 'kimi',     name: 'kimi',     color: '#db2777', darkColor: '#831843', lightColor: '#f472b6', preset: 'sniper' },
      { id: 'llama',    name: 'llama',    color: '#2563eb', darkColor: '#1e3a8a', lightColor: '#60a5fa', preset: 'dodger' },
      { id: 'mistral',  name: 'mistral',  color: '#d97706', darkColor: '#78350f', lightColor: '#fbbf24', preset: 'brawler' },
      { id: 'glm',      name: 'glm',      color: '#0284c7', darkColor: '#0c4a6e', lightColor: '#38bdf8', preset: 'balanced' },
      { id: 'minimax',  name: 'minimax',  color: '#e11d48', darkColor: '#881337', lightColor: '#fb7185', preset: 'hunter' },
      { id: 'yi',       name: 'yi',       color: '#65a30d', darkColor: '#365314', lightColor: '#a3e635', preset: 'sniper' },
      { id: 'step',     name: 'step',     color: '#7c3aed', darkColor: '#4c1d95', lightColor: '#a78bfa', preset: 'dodger' },
      { id: 'ernie',    name: 'ernie',    color: '#059669', darkColor: '#064e3b', lightColor: '#34d399', preset: 'balanced' },
      { id: 'baichuan', name: 'baichuan', color: '#b45309', darkColor: '#713f12', lightColor: '#f59e0b', preset: 'brawler' }
    ],

    // Up to 6 configurable Alliance Teams (with distinct flag colors)
    ALLIANCE_PRESETS: [
      { id: 'team_1', name: '红旗联盟', flagColor: '#ef4444', darkColor: '#991b1b', bgTint: '#fee2e2' },
      { id: 'team_2', name: '蓝盾联盟', flagColor: '#2563eb', darkColor: '#1e3a8a', bgTint: '#dbeafe' },
      { id: 'team_3', name: '金星联盟', flagColor: '#eab308', darkColor: '#854d0e', bgTint: '#fef9c3' },
      { id: 'team_4', name: '翡翠联盟', flagColor: '#10b981', darkColor: '#065f46', bgTint: '#d1fae5' },
      { id: 'team_5', name: '紫电联盟', flagColor: '#8b5cf6', darkColor: '#4c1d95', bgTint: '#ede9fe' },
      { id: 'team_6', name: '黑曜联盟', flagColor: '#1f2937', darkColor: '#030712', bgTint: '#e5e7eb' }
    ],

    POWERUP_TYPES: [
      { type: 'laser',   label: '激光', short: 'L', color: '#ef4444' },
      { type: 'gatling', label: '机枪', short: 'G', color: '#f59e0b' },
      { type: 'frag',    label: '炸弹', short: 'F', color: '#262626' },
      { type: 'shotgun', label: '散弹', short: 'S', color: '#ea580c' },
      { type: 'missile', label: '导弹', short: 'M', color: '#8b5cf6' },
      { type: 'shield',  label: '护盾', short: 'D', color: '#0ea5e9' }
    ],

    // Compute dynamic maze & physics scale based on total tank count
    getMazeSpecForTankCount(tankCount) {
      if (tankCount <= 5) {
        return { cols: 10, rows: 5, cellSize: 96, loopOpenRate: 0.24, scale: 1.0, label: '10×5 标准迷宫' };
      } else if (tankCount <= 8) {
        return { cols: 12, rows: 6, cellSize: 80, loopOpenRate: 0.22, scale: 0.88, label: '12×6 进阶迷宫' };
      } else if (tankCount <= 12) {
        return { cols: 14, rows: 7, cellSize: 68.5714, loopOpenRate: 0.20, scale: 0.78, label: '14×7 复杂迷宫' };
      } else {
        return { cols: 16, rows: 8, cellSize: 60, loopOpenRate: 0.18, scale: 0.70, label: '16×8 高密战术迷宫' };
      }
    }
  };

  // Backwards-compatibility aliases
  TA.CONSTANTS.COLS = TA.CONSTANTS.BASE_COLS;
  TA.CONSTANTS.ROWS = TA.CONSTANTS.BASE_ROWS;
  TA.CONSTANTS.CELL_SIZE = 96;
  TA.CONSTANTS.ROUND_TIME_LIMIT = TA.CONSTANTS.FFA_TIME_LIMIT;
  TA.CONSTANTS.DEFAULT_AIS = TA.CONSTANTS.TANK_POOL.slice(0, 5);
})(window);
