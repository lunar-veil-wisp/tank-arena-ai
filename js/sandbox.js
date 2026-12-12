(function (global) {
  'use strict';

  const TA = (global.TankArena = global.TankArena || {});
  const STORAGE_PREFIX = 'tank_arena_ai_v2_';

  const Sandbox = {
    extractCode(rawText) {
      let text = String(rawText || '').trim();
      // If user pasted an LLM response containing a markdown fenced code block, extract it
      const fenceMatch = text.match(/```(?:javascript|js|typescript|ts)?\s*([\s\S]*?)```/i);
      if (fenceMatch && fenceMatch[1]) {
        text = fenceMatch[1].trim();
      }
      // Strip common export statements so ES/CommonJS snippets work cleanly
      text = text.replace(/^\s*export\s+default\s+/gm, '');
      text = text.replace(/^\s*export\s+/gm, '');
      text = text.replace(/module\.exports\s*=\s*/g, 'const __exported = ');
      return text;
    },

    compile(rawCode) {
      const cleaned = this.extractCode(rawCode);
      if (!cleaned) {
        return { ok: false, error: '代码不能为空，请输入有效的 JavaScript 决策函数。' };
      }

      // Wrap code to detect standard entry function names OR direct return body
      const wrapperSource = `
        "use strict";
        ${cleaned}
        if (typeof decide === 'function') return decide;
        if (typeof update === 'function') return update;
        if (typeof think === 'function') return think;
        if (typeof step === 'function') return step;
        if (typeof ai === 'function') return ai;
        if (typeof control === 'function') return control;
        if (typeof __exported === 'function') return __exported;
        if (typeof __exported === 'object' && __exported && typeof __exported.decide === 'function') {
          return __exported.decide.bind(__exported);
        }
        return null;
      `;

      let fn = null;
      try {
        const factory = new Function(wrapperSource);
        fn = factory();
      } catch (err1) {
        // Fallback: maybe user pasted just the body of decide(state)
        try {
          fn = new Function('state', `"use strict";\n${cleaned}`);
        } catch (err2) {
          return {
            ok: false,
            error: `语法编译失败: ${err1.message}`
          };
        }
      }

      if (typeof fn !== 'function') {
        // Fallback: maybe user pasted an anonymous function expression or arrow function
        try {
          const exprFactory = new Function(`"use strict"; return (${cleaned});`);
          const maybeFn = exprFactory();
          if (typeof maybeFn === 'function') {
            fn = maybeFn;
          }
        } catch (_) {
          // ignore
        }
      }

      if (typeof fn !== 'function') {
        return {
          ok: false,
          error: '未找到入口函数！请定义 function decide(state) { return { move, turn, fire }; }'
        };
      }

      // Dry-run validation with a realistic mock state
      const mockState = this.createMockState();
      try {
        const out = fn(mockState);
        if (!out || typeof out !== 'object') {
          return {
            ok: false,
            error: '运行测试失败：函数必须返回一个对象，例如 { move: 1, turn: 0, fire: false }'
          };
        }
      } catch (runErr) {
        return {
          ok: false,
          error: `运行测试报错: ${runErr.message}`
        };
      }

      return { ok: true, fn };
    },

    createMockState() {
      const dummyMaze = new TA.Maze();
      const walls = dummyMaze.walls;
      const mockAllyMsg = {
        seq: 1,
        time: 4.8,
        fromId: 'ally1',
        fromName: 'ally1',
        to: 'all',
        intent: 'PINCER_ATTACK',
        decision: 'PROPOSE',
        replyTo: null,
        targetId: 'enemy1',
        itemType: null,
        pos: { x: 480, y: 220 },
        utility: 78,
        eta: 1.4,
        note: 'flank_north'
      };
      return {
        mode: 'alliance',
        me: {
          id: 'test',
          name: 'test',
          teamId: 'team_1',
          x: 160,
          y: 160,
          vx: 0,
          vy: 0,
          angle: 0,
          ammo: 5,
          maxAmmo: 5,
          cooldown: 0,
          powerup: null,
          powerupCharges: 0,
          hasShield: true,
          threatLevel: 10,
          offenseScore: 65,
          alive: true
        },
        allies: [
          {
            id: 'ally1',
            name: 'ally1',
            teamId: 'team_1',
            x: 240,
            y: 320,
            vx: 90,
            vy: -30,
            angle: -0.32,
            ammo: 4,
            maxAmmo: 5,
            cooldown: 0.05,
            hasShield: true,
            powerup: null,
            powerupCharges: 0,
            threatLevel: 15,
            offenseScore: 72
          }
        ],
        enemies: [
          {
            id: 'enemy1',
            name: 'enemy1',
            teamId: 'team_2',
            x: 520,
            y: 260,
            vx: 0,
            vy: 0,
            angle: Math.PI,
            ammo: 5,
            maxAmmo: 5,
            cooldown: 0,
            hasShield: false,
            powerup: null,
            powerupCharges: 0,
            threatLevel: 40,
            offenseScore: 50
          }
        ],
        teamRadio: {
          messages: [mockAllyMsg],
          latestByAlly: { ally1: mockAllyMsg },
          myLast: null
        },
        bullets: [
          {
            x: 340,
            y: 160,
            vx: -200,
            vy: 0,
            age: 0.5,
            bounces: 0,
            ownerId: 'enemy1',
            ownerTeamId: 'team_2',
            type: 'standard',
            radius: 3.5,
            lifeLeft: 7.5
          }
        ],
        powerups: [{ x: 320, y: 260, type: 'shield' }],
        maze: dummyMaze.toSerializable(),
        time: 5.0,
        timeLimit: 300.0,
        constants: {
          tankSpeed: TA.CONSTANTS.TANK_SPEED,
          reverseSpeed: TA.CONSTANTS.TANK_REVERSE_SPEED,
          turnSpeed: TA.CONSTANTS.TANK_TURN_SPEED,
          bulletSpeed: TA.CONSTANTS.BULLET_SPEED,
          tankRadius: TA.CONSTANTS.TANK_RADIUS,
          bulletRadius: TA.CONSTANTS.BULLET_RADIUS,
          maxAmmo: TA.CONSTANTS.MAX_AMMO
        },
        helpers: {
          hasLineOfSight: (x1, y1, x2, y2) => TA.Physics.hasLineOfSight(x1, y1, x2, y2, walls),
          findPath: (x1, y1, x2, y2) => dummyMaze.findPath(x1, y1, x2, y2),
          raycast: (x, y, a, b = 2, d = 900) => TA.Physics.raycast(x, y, a, walls, b, d)
        },
        memory: {}
      };
    },

    save(id, payload) {
      try {
        global.localStorage.setItem(STORAGE_PREFIX + id, JSON.stringify(payload));
      } catch (_) {
        // Ignore storage quota / private mode failures
      }
    },

    loadSaved(id) {
      try {
        const raw = global.localStorage.getItem(STORAGE_PREFIX + id);
        return raw ? JSON.parse(raw) : null;
      } catch (_) {
        return null;
      }
    },

    clearSaved(id) {
      try {
        global.localStorage.removeItem(STORAGE_PREFIX + id);
      } catch (_) {}
    },

    getLLMPrompt(mode = 'ffa') {
      if (mode === 'alliance') {
        return `请为《坦克动荡 (TANK ARENA) — 联盟团队模式》编写一个具备全局大局观、深度战术协同、互相意图预判与队内加密协商能力的顶尖 JavaScript AI 决策算法。

==================================================
一、核心胜负法则与“团队至上”牺牲哲学（最高准则）
==================================================
1. 唯一终极目标：**让你的联盟赢得本局胜利（+1 分）**，而不是贪生怕死保全自己！荣誉属于整个联盟：只要最后场上仅剩你们联盟的任意 ≥1 辆坦克存活，全队即获胜 +1 分；若同归于尽全场无人生还，则全员 0 分平局；5 分钟（300 秒）未决出胜负本局作废（0 分）。
2. 动态生死与换子博弈（极其关键）：
   - **当还有存活队友时（state.allies.length >= 1）：你可以死，且应当死得极具价值！**
     * 若你评估自己强行突脸/散弹/炸弹或卡死走位能与 **2 名及以上敌坦同归于尽（1换2）**，果断牺牲换子！
     * 若我方总人数占优，或你能 **1 换 1 兑掉敌方最具威胁的核心坦克**（如持有激光/机枪/导弹或敌方唯一强坦），果断换掉他！
     * 若身边残血/无盾主力队友即将被致命弹道命中，而你有护盾，可主动卡位替队友挡枪或贴身火力掩护！
   - **当你已是全队最后一辆独苗时（state.allies.length === 0）：严禁同归于尽！**
     * 此时一换一只能拿 0 分平局！必须立刻切换为【残局绝杀模式】：绝不盲目硬拼换命，利用迷宫拐角、视野差与几何弹墙反弹，将敌方坦克分割拉扯、逐一击破，活到最后为团队拿下 +1 分！

==================================================
二、铁律禁令（严禁发呆、严禁转圈、防误伤、防自杀）
==================================================
1. **严禁静止不动 & 严禁原地转圈圈**：
   - 绝不允许长时间停在原地蹲坑（move === 0），也绝不允许固定转向在原地画圈打转！
   - 跨格机动必须调用 \`state.helpers.findPath(me.x, me.y, goal.x, goal.y)\` 获取路径路点推进；并在 \`state.memory\` 中维护防卡死/防转圈检测（例如每 0.6s 检查位移，若位移 < 14px 或连续空转，立即切换备选路点或短暂倒车脱困）。
2. **物理友军误伤警告（Friendly Fire 真实存在）**：
   - \`state.enemies\` 仅包含敌军，\`state.allies\` 为本队存活队友；但**物理上所有子弹和道具都会误伤队友**！
   - 你的直射子弹、弹墙流弹、激光(laser)、机枪(gatling)、散弹(shotgun)、炸弹碎片(frag)一旦扫到队友，同样会击碎队友护盾甚至直接杀死队友！开火前务必用 \`raycast\` 检查弹道是否会误伤队友，同时在闪避时必须躲避 \`state.bullets\` 中的所有危险子弹（包括队友射出的密集流弹）。
3. **严防反弹自杀**：你自己发射的子弹撞墙反弹后同样会击杀你自己！切勿贴墙正对墙面盲目开火。
4. **动态迷宫与物理参数**：坦克总数 2~16 可变，迷宫尺寸（10x5 ~ 16x8）动态缩放，请务必从 \`state.maze\` 和 \`state.constants\` 动态读取参数，切勿写死坐标或网格常数。

==================================================
三、全局态势感知与“联盟期望收益最大化”决策引擎
==================================================
每一帧你都必须有自己的独立思考：全面扫描友军与敌军的真实处境——我方存活数 \`1 + allies.length\` vs 敌方数 \`enemies.length\`、双方护盾数量、友军站位是否处于交叉火力上风、弹药余量(\`ammo\`)、受威胁度(\`threatLevel\`)、进攻窗口分(\`offenseScore\`)、以及场上道具 \`state.powerups\` 的位置离我军更近还是离敌军更近。

请每帧实时计算以下战术方向的**团队期望收益分 \`utility\` (0 ~ 100)**，永远执行对联盟总收益最大的选择：
1. **紧急驰援护友 (\`RESCUE_ALLY\`)**：当发现队友处于下风（无护盾 \`!ally.hasShield\`、\`ally.threatLevel\` 高、弹药打空 \`ally.ammo === 0\`，或队友周围 260px 内有敌军压迫/被多打少）时，严禁见死不救！若驰援收益最高，立即全速赶赴友军侧翼主动出击猛攻围剿队友的敌坦，用交叉火力逼退或击杀敌军！
2. **抢夺道具与隔空秒传配合 (\`PICKUP_PASS\`)**：精准权衡“此刻去捡道具传给队友” vs “直接进攻敌坦” vs “立刻赶到队友身边护驾”哪个收益更高：
   - 开局每车自带 1 层白色永久护盾（抵挡第 1 次致命伤后消失）。
   - 当捡到场上 \`shield\` 道具时（存于 \`me.powerup === 'shield'\`）：
     * 若有无盾队友正被子弹威胁，立刻返回 \`transferTo: ally.id\` 隔空秒传护盾救他一命！
     * 若自己无盾且处境更危险，返回 \`useShield: true\` 给自己补盾；若全队都有盾，先留在手里做“战地医疗预备盾”，一旦队友碎盾瞬间秒传！
   - 当捡到进攻道具（\`laser\`/\`gatling\`/\`shotgun\`/\`missile\`/\`frag\`）时：若某位空手队友（\`!ally.powerup\`）正卡在前线绝佳输出位（\`ally.offenseScore\` 明显高于你），立即返回 \`transferTo: ally.id\` 把重武器秒传给他完成致命一击！
3. **协同推进与双面夹击 (\`PINCER_ATTACK\` / \`FOCUS_FIRE\`)**：优势局面或抓到落单/无盾敌坦时，与队友从迷宫两条不同通道包抄夹击，让敌坦腹背受敌无处可逃。
4. **逆风牵制分担压力 (\`DECOY_HOLD\`)**：当我方人数少于敌方（\`1 + allies.length < enemies.length\`）处于劣势时，主动站出来利用走廊地形与弹墙封路牵制多名敌坦的注意力与火力，为队友分担压力、创造局部 1v1 击破或捡道具翻盘的窗口！

==================================================
四、队友意图预判与队内加密战术电台协商（核心机制）
==================================================
1. **非语言动作预判（Mutual Prediction）**：
   - 观察队友的速度向量 \`(ally.vx, ally.vy)\` 与位置：若你当前没护盾，看到某位已有护盾的队友 B 正朝附近的 \`shield\` 道具快速移动（且我方比敌军更近，或收到 B 的捡盾信号），你应预判 B 捡起后大概率瞬间把护盾传给你——此时你可果断打得更激进、卡住关键枪线，哪怕冒一点险也有队友护盾兜底！
   - 若身边 240px 内有友军一同压进，预判友军协同作战：自觉拉开侧翼夹角避免挡住队友射界或互相误伤，打出双枪交叉火力！
2. **联盟加密战术电台协商协议（\`state.teamRadio\` & 返回 \`radio\`）**：
   - 系统为每支联盟提供物理隔离的专属加密电台：敌方**绝对无法窃听、干扰或向你们发送任何信息**，只有同队队友能收发。你可以发给**单个队友**（\`to: ally.id\`）、**指定几名队友**（\`to: [id1, id2]\`）或**全队广播**（\`to: 'all'\`）。
   - **双向协商闭环（A 提议 → B 评估同意 \`ACCEPT\` 或提出更优反建议 \`COUNTER\` → A 审视采纳）**：
     * **发起提议 (\`PROPOSE\`)**：如坦克 A 想约队友 B 两路夹击某敌坦，返回：
       \`radio: { to: allyB.id, intent: 'PINCER_ATTACK', decision: 'PROPOSE', targetId: enemy.id, pos: { x: flankX, y: flankY }, utility: myUtility }\`
     * **队友独立思考与反建议 (\`ACCEPT\` / \`COUNTER\`)**：坦克 B 从 \`state.teamRadio.messages\` 读取发给自己的最新提议，与自己评估的全场最高收益行动对比：
       - 若认同夹击收益高，B 回复 \`decision: 'ACCEPT'\` 并立刻走另一侧通道包抄配合！
       - 若 B 发现此时有对本联盟**更有利**的操作（例如救另一名濒死队友、秒杀眼前无盾残敌、或抢近在咫尺的激光，即 \`bUtility > msg.utility + 10\`），B 绝不盲从，而是回复 \`decision: 'COUNTER'\`，附上 B 推荐的 \`intent\`、\`targetId\`、\`pos\` 和 \`utility: bUtility\` 发回给 A！
     * **动态共识**：A 在下一帧看到 B 的 \`COUNTER\` 反提议后，对比双方 \`utility\` 与实时态势——若 B 的方案确实对联盟收益更大，A 立即同意（回复 \`ACCEPT\`）并转向配合 B；若 A 已被敌军缠住无法脱身，则广播 \`intent: 'DECOY_HOLD'\` 原地牵制掩护 B 执行高收益计划！
   - 推荐标准 \`intent\` 枚举（便于同队不同算法无缝互通）：
     \`'PINCER_ATTACK'\`(双路夹击) | \`'FOCUS_FIRE'\`(集火目标) | \`'RESCUE_ALLY'\`(驰援队友) | \`'GOING_SHIELD_PASS'\`(我去捡盾传你) | \`'PICKUP_PASS'\`(抢道具支援) | \`'DECOY_HOLD'\`(牵制拖延敌军) | \`'SOLO_ENDGAME'\`(残局拉扯)

==================================================
五、函数签名与完整接口说明
==================================================
请只输出纯 JavaScript 代码（定义 \`function decide(state)\`，无外部依赖，60Hz 调用，单帧耗时 < 0.4ms）：

function decide(state) {
  // state.mode: 'alliance' | 'ffa'
  // state.me: { id, name, teamId, x, y, vx, vy, angle, ammo, maxAmmo, cooldown, powerup, powerupCharges, hasShield, threatLevel, offenseScore }
  // state.allies: [{ id, name, teamId, x, y, vx, vy, angle, ammo, maxAmmo, cooldown, hasShield, powerup, powerupCharges, threatLevel, offenseScore }]
  // state.enemies: [{ id, name, teamId, x, y, vx, vy, angle, ammo, maxAmmo, cooldown, hasShield, powerup, powerupCharges, threatLevel, offenseScore }]
  // state.teamRadio: {
  //   messages: [{ seq, time, fromId, fromName, to, intent, decision, replyTo, targetId, itemType, pos, utility, eta, note }], // 最近3.5秒队友发给你或全队的战术电报
  //   latestByAlly: { [allyId]: latestMsgObj },
  //   myLast: lastMsgSentByMeOrNull
  // }
  // state.bullets: [{ x, y, vx, vy, age, bounces, ownerId, ownerTeamId, type, radius, lifeLeft }] (含敌我全部飞行子弹，注意防友军流弹误伤！)
  // state.powerups: [{ x, y, type }] // 'laser' | 'gatling' | 'frag' | 'shotgun' | 'missile' | 'shield'
  // state.maze: { cols, rows, cellSize, pad, width, height, walls: [{x1,y1,x2,y2}], hWalls, vWalls }
  // state.time / state.timeLimit (300s) / state.constants: { tankSpeed, reverseSpeed, turnSpeed, bulletSpeed, tankRadius, bulletRadius, maxAmmo }
  // state.helpers: {
  //   hasLineOfSight(x1, y1, x2, y2) -> boolean,
  //   findPath(x1, y1, x2, y2) -> [{x, y}, ...],
  //   raycast(x, y, angle, maxBounces = 2, maxDist = 900) -> [{x1, y1, x2, y2, bounceIndex}, ...]
  // }
  // state.memory: {} (本局跨帧持久化私有对象，可用于路径缓存、防转圈检测、电台状态跟踪)

  return {
    move: 1,            // -1(全速后退) ~ 1(全速前进)，严禁长期为 0 发呆！
    turn: 0,            // -1(左转) ~ 1(右转)，严禁原地打转！
    fire: false,        // boolean，开火（若已射出 frag 炸弹超过 0.28s，再次 fire 可遥控引爆）
    transferTo: null,   // 可选：填入存活队友 ally.id 即可瞬间将当前持有的道具隔空传送给他
    useShield: false,   // 可选：当 state.me.powerup === 'shield' 且自身无盾时，设为 true 给自己套上永久护盾
    radio: null         // 可选：发送单条对象或最多3条数组 [{ to: 'all' | allyId | [id1,id2], intent, decision: 'PROPOSE'|'ACCEPT'|'COUNTER', replyTo, targetId, itemType, pos: {x,y}, utility, eta, note }]
  };
}

请直接给出完整、可直接粘贴运行的高智商联盟协同 \`function decide(state)\` 实现代码！`;
      }

      return `请为《坦克动荡 (TANK ARENA)》无尽混战竞技场编写一个最强的 JavaScript AI 决策算法。

【游戏核心规则】
1. 动态网格迷宫（坦克越多迷宫越复杂，10x5 ~ 16x8，请从 state.maze 动态读取 cols, rows, cellSize, pad=16），墙壁厚度 6px。
2. 多坦克无尽自由混战（Free-for-all，无限局数持续积分），最后唯一存活者得 1 分；同归于尽无赢家全员 0 分；超过 2 分钟(120秒)未决出胜负则本局作废(0分)。
3. 物理参数请从 state.constants 动态读取：{ tankSpeed, reverseSpeed, turnSpeed, bulletSpeed, tankRadius, bulletRadius, maxAmmo: 5 }。
4. 子弹弹夹与弹墙：普通弹夹上限 5 发同时在场，射速冷却 0.18s，存活 8.5 秒，撞墙镜面反弹。
   【重要】子弹弹墙后会伤害发射者自己！开火前必须严防近距离贴墙反弹自杀。
5. 随机道具：laser(折射激光)、gatling(10发高速机枪)、frag(爆裂10发碎片炸弹，发射0.28s后再次fire可遥控引爆)、shotgun(5发扇形散弹)、missile(寻路追踪导弹)、shield(护盾抵挡1次致命伤)。
6. 兼容联盟模式：该代码若放入联盟模式，系统会自动为你过滤队友并挂载「自动传盾救人与递枪协同外壳」；你也可以通过 state.allies 和返回 transferTo: ally.id 自定义团队配合。

【函数签名与 state 接口】
请只输出一个纯 JavaScript 函数（无外部依赖，每帧 60Hz 调用，执行时间需极快 < 0.3ms）：

function decide(state) {
  // state.me: { id, x, y, vx, vy, angle, ammo, maxAmmo, cooldown, powerup, powerupCharges, hasShield }
  // state.allies: 联盟模式下的存活队友数组（混战模式为空数组 []）
  // state.enemies: [{ id, name, x, y, vx, vy, angle, hasShield, powerup }]
  // state.bullets: [{ x, y, vx, vy, age, bounces, ownerId, type, radius, lifeLeft }]
  // state.powerups: [{ x, y, type }]
  // state.maze: { cols, rows, cellSize, pad, width, height, walls: [{x1,y1,x2,y2}], hWalls, vWalls }
  // state.time / state.timeLimit / state.constants
  // state.helpers: hasLineOfSight(x1,y1,x2,y2), findPath(x1,y1,x2,y2), raycast(x,y,angle,maxBounces=2,maxDist=900)
  // state.memory: {} (本局持久对象，可用于跨帧缓存)

  return {
    move: 0,    // -1 ~ 1
    turn: 0,    // -1 ~ 1
    fire: false // boolean
  };
}`;
    }
  };

  TA.Sandbox = Sandbox;
})(window);
