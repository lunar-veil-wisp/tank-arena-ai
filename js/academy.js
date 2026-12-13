// Interactive Algorithm Academy & Live 2-Tank Teaching Demo Lab for TANK ARENA
// Zero-dependency educational module: slices live source code from TA.Suites,
// provides verified line-by-line annotations for ALL 21 real LLM algorithms,
// and drives a 60fps interactive 2-tank Canvas visualizer for every highlight.
(function (global) {
  'use strict';

  const TA = (global.TankArena = global.TankArena || {});
  const GH_REPO = 'https://github.com/lunar-veil-wisp/tank-arena-ai/blob/main/';

  // =========================================================================
  // 1. Complete Curriculum for ALL 21 Real LLM Algorithms (Verified Line Ranges)
  // =========================================================================
  const LESSONS = [
    // ---------- ALL 21 REAL LLM ALGORITHMS (14 IN 7v7 RADIO ALLIANCE + 13 IN PURE/FFA, 6 DUAL-ROSTER) ----------
    // Ordered so learners see the flagship comparisons first, grouped cleanly in UI.
    {
      key: 'pure_opus',
      suiteId: 'pure_squad',
      tankId: 'claude',
      poolIndex: 1,
      radio7v7: { poolIndex: 8, team: '红旗', flag: '🟥', badge: '7v7首发·引擎协同' },
      name: 'Opus 5.5 H',
      group: 'pure',
      groupLabel: '⚔ 诸神/纯组队 · 7v7红旗王牌',
      file: 'algorithms/pure-squad-ffa/opus-5-5-h.js',
      tier: 'S+',
      verdict: '940 行做到物理建模天花板 · 14P 混战冠军 / 7v7 红旗 9 杀王',
      scores: { nav: 4, physics: 5, offense: 4, teamwork: 4, perf: 5 },
      whyStrong:
        '普通 AI 直接调用引擎自带的零宽度 raycast()，在门洞和墙角经常因为忽略「子弹半径 + 墙厚」而算偏。Opus 5.5 H 不堆花哨套路，而是把代码预算全部砸在底层的“物理一比一复刻”上：自己写了带圆帽墙角的胶囊体射线内核、零垃圾回收（Zero-GC）预分配数组、连续时间弹坦交会解算，因此走位稳如泰山、弹墙命中率全场顶级。',
      weakness:
        '原生代码基于混战/纯组队提示词编写，本身没有写 teamRadio 电台协商（进联盟由引擎协同层接管传盾）；遇到极高频贴脸快攻时，偏向稳健反杀而非冒险抢第一枪。',
      highlights: [
        {
          id: 'opus_caps',
          title: '胶囊体圆帽碰撞射线 testWall(caps)',
          badge: '✨ 物理巅峰',
          startLine: 123,
          endLine: 169,
          demoType: 'capsule_raycast',
          effect: '子弹擦过墙角圆帽时精确算出偏折法线，不再把“必撞角弹飞”的球当成“能穿门洞”的直球！',
          annotations: [
            { line: 124, tag: '核心差异', text: 'R 不是 0，而是 BULLET_R + WALL_HALF（子弹半径+半墙厚），相当于把墙“膨胀”成胶囊体，把子弹缩小成质点。' },
            { line: 128, tag: '解析求交', text: '一行代数公式直接算出撞击水平墙面的精确时间 t，无需步进采样，既快又零误差。' },
            { line: 145, tag: '圆帽精华', text: '普通 AI 全漏了这一段！墙段两端其实是半圆形“墙帽”，子弹擦角时必须解一元二次方程求射线与圆相交。' },
            { line: 162, tag: '真实法线', text: '算出圆帽碰撞点的真实单位法向量 (tnx, tny)，后续镜面反射角才能和引擎物理 100% 吻合！' }
          ]
        },
        {
          id: 'opus_zerogc',
          title: '零 GC 预分配 TypedArray 缓冲池',
          badge: '⚡ 工程极致',
          startLine: 15,
          endLine: 55,
          demoType: 'capsule_raycast',
          effect: '60Hz 高频推演每帧几乎零对象创建，长时间 16x 快进跑局帧耗时极稳，绝不因浏览器 GC 卡顿。',
          annotations: [
            { line: 24, tag: '内存复用', text: '用 Int16Array 预分配 BFS 距离图与队列，每局只创建一次，彻底告别 new Array() 带来的垃圾回收抖动。' },
            { line: 28, tag: '扁平数组', text: '将弹道折线拆成 SX/SY/SVX/SVY 扁平 Float64Array（类似游戏引擎 ECS 的 SoA 结构），CPU 缓存命中率极高。' },
            { line: 45, tag: '动作库', text: '启动时一次性生成前进/后退/静止 × 不同转向时长的候选动作表 CANDS，每帧直接复用评估。' }
          ]
        },
        {
          id: 'opus_camove',
          title: '实体净空 fatClear + 连续运动交会 caMove',
          badge: '🎯 精准预判',
          startLine: 258,
          endLine: 299,
          demoType: 'continuous_intercept',
          effect: '既按坦克真实宽度验路防止过弯蹭墙，又用解析几何求子弹与移动敌坦的精确最小交会距离。',
          annotations: [
            { line: 258, tag: '实体走廊', text: '每隔 9px 查一次 wallDist，确认整条路径留足车体半径，解决“视线通但车卡墙角”的老大难。' },
            { line: 275, tag: '连续时间', text: 'caSeg 求出子弹段与移动目标相对速度的最短接触时刻 tau，比逐帧离散采样准一个数量级。' },
            { line: 287, tag: '防过预测', text: '细节魔鬼：超过 TCAP=0.45s 后假设敌人可能变向减速，把敌人当静止点算，避免远距离预瞄跑偏！' }
          ]
        }
      ]
    },

    {
      key: 'pure_carbon',
      suiteId: 'pure_squad',
      tankId: 'gpt',
      poolIndex: 0,
      radio7v7: { poolIndex: 10, team: '蓝盾', flag: '🟦', badge: '7v7首发·引擎协同' },
      name: 'Carbon H',
      group: 'pure',
      groupLabel: '⚔ 诸神/纯组队 · 7v7蓝盾后勤核',
      file: 'algorithms/pure-squad-ffa/carbon-h.js',
      tier: 'S+',
      verdict: '寻路过弯与战场存活之王 · 5v8 狂送 14 盾 / 7v7 再送 7 传',
      scores: { nav: 5, physics: 4, offense: 4, teamwork: 5, perf: 4 },
      whyStrong:
        '为什么 1555 行的 Carbon H 写得长却极其好用？因为它的每一行都在做“空间加速与生存建模”：开局建好每格局部墙体索引，把碰撞检测从 O(W) 降到 O(1)；并用实体宽度走廊检查 hasTankCorridor 彻底告别卡门洞，靠极高存活率垄断全图护盾并持续秒传队友！',
      weakness:
        '为了极高存活率，在没有明显优势时更倾向控图与抢盾而非贴脸换命，正面瞬时爆发略低于 Neon ExHIGH。',
      highlights: [
        {
          id: 'carbon_corridor',
          title: '局部墙体极速滑动 + 实体走廊 hasTankCorridor',
          badge: '🧭 寻路标杆',
          startLine: 297,
          endLine: 350,
          demoType: 'corridor_and_shield',
          effect: '过弯时像真车一样贴墙丝滑切过门洞、绝不挂角卡死，靠超稳身法全场收割护盾支援队友！',
          annotations: [
            { line: 301, tag: '空间索引', text: '只取当前格子附近的局部墙体 cellWalls[posToCell]，避免每帧遍历全图上百面墙，提速 10 倍以上。' },
            { line: 304, tag: '两遍推挤', text: '用 2 遍迭代解算圆-线段推挤并记录推挤量 _rpush，能精准预演“往这走会不会被墙卡住”。' },
            { line: 342, tag: '双段校验', text: '不仅检查整条线段是否够坦克通过，还前移起点校验，避免车体贴墙起步时被误判堵死。' }
          ]
        },
        {
          id: 'carbon_predict',
          title: '贴墙滑动预测敌位 + 三重时空危险场',
          badge: '🛡 生存大师',
          startLine: 495,
          endLine: 535,
          demoType: 'corridor_and_shield',
          effect: '预测敌人走位时连敌人撞墙后的滑动路线都一起算出来，同时叠加全图反弹弹道躲掉死角流弹。',
          annotations: [
            { line: 498, tag: '速度平滑', text: '使用指数平滑后的敌方速度 _svx/_svy 而不是单帧原始速度，防止敌人左右微抖导致瞄准乱晃。' },
            { line: 504, tag: '含墙推演', text: '绝妙之处：普通 AI 预测敌人直接 x + vx*t 会穿墙算到墙外面去，Carbon 每步都做墙体滑动修正！' },
            { line: 529, tag: '自弹宽限', text: '精准建模引擎 0.14s 炮口自弹免疫窗，近身对枪时不被自己刚射出的子弹吓跑。' }
          ]
        },
        {
          id: 'carbon_laser',
          title: '激光三跳防自杀 + 穿透多杀评估',
          badge: '🔴 激光专家',
          startLine: 705,
          endLine: 740,
          demoType: 'track_cloud_muzzle',
          effect: '拿到激光后先验墙角圆帽防瞬反弹自杀，再算出能同时串烧无盾敌坦的最优折射角。',
          annotations: [
            { line: 707, tag: '枪口通道', text: '发射前先确保枪口 23px 内绝无墙角干涉，彻底杜绝激光贴墙秒杀自己。' },
            { line: 713, tag: '墙帽防抖', text: '如果第一段激光距离不足 75px 且贴近墙角帽（nearCap），直接放弃，防止微小误差反折杀己！' },
            { line: 730, tag: '优先无盾', text: '无盾目标权重 240、有盾 110，自动把宝贵激光优先瞄向能一发淘汰的敌方核心。' }
          ]
        }
      ]
    },

    {
      key: 'pure_neon',
      suiteId: 'pure_squad',
      tankId: 'gemini',
      poolIndex: 4,
      radio7v7: { poolIndex: 11, team: '蓝盾', flag: '🟦', badge: '7v7首发·引擎协同' },
      name: 'Neon ExHIGH',
      group: 'pure',
      groupLabel: '⚔ 诸神/纯组队 · 7v7蓝盾第一杀神',
      file: 'algorithms/pure-squad-ffa/neon-exhigh.js',
      tier: 'S+',
      verdict: '极限正面进攻杀神 · 5v8 狂砍 22 杀 / 7v7 13 杀 + 10 传 MVP',
      scores: { nav: 4, physics: 5, offense: 5, teamwork: 4, perf: 3 },
      whyStrong:
        '全库最强“压迫感与精准击杀机器”！它不靠粗糙的网格离散采样躲弹，而是直接用中学二次函数闭式解出“连续时间相对最近擦肩距 relCPA2”，敢在密集弹幕缝隙里贴身反打；更绝的是它看穿了引擎破盾后 0.32s 无敌帧机制，专门写了 0.36s 破盾控枪节奏！',
      weakness:
        '代码体量达 1641 行且每帧执行多动作 Rollout 与镜面反演扫描，单帧 CPU 消耗偏高（在 14 坦同场时帧耗时高于 Opus/Sonnet）。',
      highlights: [
        {
          id: 'neon_cpa',
          title: '10 行闭式解析最近接触距 relCPA2',
          badge: '📐 数学降维打击',
          startLine: 100,
          endLine: 111,
          demoType: 'cpa_dodge',
          effect: '用 O(1) 二次函数求导瞬间算出子弹与移动坦克的最小擦肩距，能精确分辨“擦边 2px 安全弹”与“必死弹”！',
          annotations: [
            { line: 100, tag: '相对运动', text: '把坦克当静止参照系，子弹相对速度 (rvx, rvy) = 子弹速度 - 坦克速度，问题立刻退化成“点到线段距离”！' },
            { line: 104, tag: '微积分极值', text: '对距离平方 |r + rv·t|² 求导等于 0，直接得到最近时刻 tau = -(r·rv)/|rv|²，完全不需要循环采样！' },
            { line: 110, tag: '免开方提速', text: '直接返回距离平方 dx²+dy²，把昂贵的 Math.sqrt 省掉，每帧可以多算几十倍候选走位！' }
          ]
        },
        {
          id: 'neon_shield_pace',
          title: '破盾 0.36s 控枪节奏 shieldSpacingOk',
          badge: '🔥 绝杀细节',
          startLine: 1595,
          endLine: 1612,
          demoType: 'shield_timing',
          effect: '打碎敌人护盾后，精准等过引擎 0.32s 破盾无敌帧，在 0.36s 无敌刚结束的瞬间补出第二发一击必杀！',
          annotations: [
            { line: 1598, tag: '读透引擎', text: '普通 AI 见到有盾敌人一口气把 5 发连射全打进 0.32s 无敌保护期里白白浪费弹夹，Neon 强制间隔 0.36s！' },
            { line: 1601, tag: '弹夹管理', text: '4~5 发满弹时敢打 2 跳弹墙狙击；弹夹剩 2~3 发自动收紧开火条件，永远给自己留着关键保命弹。' }
          ]
        },
        {
          id: 'neon_steptank',
          title: '中点法动力学推演 + 加厚视线 hasThickLOS',
          badge: '🎮 真实微操',
          startLine: 288,
          endLine: 330,
          demoType: 'cpa_dodge',
          effect: '用二阶中点角积分模拟坦克真实轨迹，并用“双边平行射线”验证走廊不会卡炮管。',
          annotations: [
            { line: 290, tag: '中点积分', text: '不用初始角而用 midAng = angle + dAng*0.5 推算位移，弯道轨迹预测精度翻倍！' },
            { line: 300, tag: '加厚视线', text: '把中心线向左右各偏移 halfW 再发两条平行视线，一次性验出一条足够子弹/车身无阻通过的“宽走廊”。' },
            { line: 315, tag: '枪口闸门', text: '严格检查炮管前端 + 墙厚 + 子弹半径净空，贴墙对射绝不会把子弹吐在墙里炸死自己。' }
          ]
        }
      ]
    },

    {
      key: 'pure_sonnet',
      suiteId: 'pure_squad',
      tankId: 'yi',
      poolIndex: 12,
      radio7v7: { poolIndex: 9, team: '红旗', flag: '🟥', badge: '7v7首发·原生电台' },
      name: 'Sonnet',
      group: 'pure',
      groupLabel: '⚔ 诸神/纯组队 · 7v7红旗神将',
      file: 'algorithms/pure-squad-ffa/sonnet.js',
      tier: 'S',
      verdict: '仅 439 行的性价比奇迹 · 7v7 狂砍 8 杀反超多位千行算法！',
      scores: { nav: 4, physics: 3, offense: 4, teamwork: 5, perf: 5 },
      whyStrong:
        '回答「为什么短代码能吊打长代码」的最佳范本！仅 439 行就同时塞进了躲弹、首碰防误伤、传盾与完整 PROPOSE/ACCEPT/COUNTER 电台协议，还独创了全库唯一的「动力学在线自校准」，代码零冗余、执行极快，在 7v7 实测中斩获 8 杀（反超 1693 行的 kimi 与 1492 行的 step 5）！',
      weakness:
        '没有自建局部墙体空间索引与复杂二跳弹墙镜面反演，在 1v1 极远距离绕墙对狙中精度不如 Opus 5.5 H。',
      highlights: [
        {
          id: 'sonnet_calib',
          title: '全库独创：5 行转向动力学在线自校准',
          badge: '💎 神级巧思',
          startLine: 23,
          endLine: 37,
          demoType: 'self_calibration',
          effect: '开局第一帧转一下方向，实时观测“turn 正负号 → angle 实际增减方向”，哪怕换一套坐标系相反的引擎也能自动纠偏！',
          annotations: [
            { line: 24, tag: '假设初值', text: '先假设 M.ts = 1（右转角度增加），并记住上一帧发出的转向指令 M.lastCmd 和朝向 M.lastAngle。' },
            { line: 33, tag: '在线观测', text: '下一帧计算真实角度变化 dA，如果 dA 与指令同号就保持 +1，反号就立刻翻转为 -1！' },
            { line: 36, tag: '闭环纠偏', text: '后续所有转向都乘以 M.ts —— 这是控制工程里经典的「自适应系统辨识」，仅用 5 行就彻底告别转反死循环。' }
          ]
        },
        {
          id: 'sonnet_shotcheck',
          title: '19 行极简首碰安全审计 shotCheck',
          badge: '🎯 短小精悍',
          startLine: 120,
          endLine: 138,
          demoType: 'first_hit_safety',
          effect: '只用 19 行就按真实飞行顺序找出子弹第一个撞到的是敌、友还是自己，绝不盲目禁射也不误伤队友！',
          annotations: [
            { line: 123, tag: '按段顺序', text: '沿着 raycast 折线从近到远逐段扫描，每一段只保留投影参数 u 最小的最近命中者（bu）。' },
            { line: 133, tag: '零误伤门', text: '同时把 enemies、allies 和反弹后的 me 放进同一把尺子比较谁先被撞到，逻辑清爽无 Bug！' }
          ]
        },
        {
          id: 'sonnet_radio',
          title: '30 行完备三态电台协商闭环',
          badge: '📡 极简协同',
          startLine: 268,
          endLine: 299,
          demoType: 'pincer_radio',
          effect: '在 439 行极小体积内跑通完整的提议/同意/反建议/牵制掩护闭环，在 7v7 实战中与国产电台 AI 无缝互通！',
          annotations: [
            { line: 273, tag: '防重放', text: '用 fromId:seq 记录已处理电报，并在 L300 自动清理 5 秒前旧记录防止内存泄漏。' },
            { line: 281, tag: '拒绝盲从', text: '仅当自己手头方案比队友高出 +10 分以上才发 COUNTER 反建议，避免无意义扯皮。' },
            { line: 293, tag: '被缠牵制', text: '想配合但被敌人贴脸缠住（entangled）时，自动回复 DECOY_HOLD 帮队友拖住敌人！' }
          ]
        }
      ]
    },

    {
      key: 'radio_hy4',
      suiteId: 'radio_alliance',
      tankId: 'claude',
      poolIndex: 1,
      radio7v7: { poolIndex: 1, team: '蓝盾', flag: '🟦', badge: '原生电台' },
      name: 'hy4',
      group: 'radio',
      groupLabel: '📡 通信联盟 · 蓝盾核心',
      file: 'algorithms/radio-alliance/hy4.js',
      tier: 'S',
      verdict: '统一效用数学大师 · 仅 830 行零量纲坑，4v4 蓝盾 60% 胜率基石',
      scores: { nav: 4, physics: 4, offense: 5, teamwork: 5, perf: 5 },
      whyStrong:
        '全库可读性最高、数学思想最清晰的算法教材！它用「一条命值 100/存活人数」把进攻、救人、传盾、牺牲换子全部映射到同一把 0~100 尺子上，且仅用一行 n01() 免疫了困扰 glm 5 和 qwen 的 threatLevel 量纲大坑！',
      weakness:
        '未自建局部墙体空间索引与胶囊体物理核，在 14 坦混编面对 Opus/Neon 这种物理微操怪兽时，1v1 对枪吃亏。',
      highlights: [
        {
          id: 'hy4_value',
          title: '博弈论精髓：一条命值多少分？',
          badge: '🧠 顶层哲学',
          startLine: 15,
          endLine: 22,
          demoType: 'utility_life_value',
          effect: '不用写一堆 if/else 规则，仅靠两条价值公式就自然涌现出“优势敢换子、劣势打拉扯、独苗绝不同归于尽”！',
          annotations: [
            { line: 16, tag: '边际价值', text: 'vAlly = 100 / 我方人数，vEnemy = 100 / 敌方人数。我方 4 打 2 时，我一命值 25 分、敌一命值 50 分！' },
            { line: 18, tag: '数学涌现', text: '1换1净收益 = vEnemy - vAlly。人多时为正（+25分）果断兑子；变独苗时 vAlly=100 必为负，数学上自动禁止换命！' }
          ]
        },
        {
          id: 'hy4_n01',
          title: '价值千金的一行代码：n01() 量纲免疫',
          badge: '🛡️ 防御编程',
          startLine: 63,
          endLine: 75,
          demoType: 'scale_pitfall',
          effect: '自动兼容 0~1 小数与 0~100+ 整数输入，彻底避免其他多个 AI 栽跟头的“误判濒死不敢攻”隐形 Bug！',
          annotations: [
            { line: 68, tag: '黄金一行', text: '引擎实际传出的 threatLevel 是 0~250！glm 5 和 qwen 当成 0~1 直接比 >0.7 导致随时以为要死了，hy4 一行 n01 完美防坑！' }
          ]
        },
        {
          id: 'hy4_evalray',
          title: '精准射界分层 evalRay + 溅射保险 splashBlock',
          badge: '🎯 聪明开火',
          startLine: 219,
          endLine: 261,
          demoType: 'first_hit_safety',
          effect: '只拦截“敌人前面”的队友（敌人身后的队友绝不耽误开枪），同时对散弹/炸弹加宽扇形防误伤角！',
          annotations: [
            { line: 221, tag: '核心洞察', text: '极其聪明！如果连敌方身后的队友也拦截，14 坦混战几乎永远开不了枪。只拦 allyDist <= hitDist 立刻释放火力！' },
            { line: 238, tag: '武器特化', text: '散弹有扇形扩散、炸弹有爆圈，只查中心射线会误伤侧边队友，splashBlock 补上最后一块安全拼图。' }
          ]
        }
      ]
    },

    {
      key: 'radio_minimax',
      suiteId: 'radio_alliance',
      tankId: 'grok',
      poolIndex: 6,
      radio7v7: { poolIndex: 6, team: '蓝盾', flag: '🟦', badge: '原生电台' },
      name: 'minimax',
      group: 'radio',
      groupLabel: '📡 通信联盟 · 蓝盾主攻手',
      file: 'algorithms/radio-alliance/minimax.js',
      tier: 'S',
      verdict: '4v4 20 局 17 杀击杀王 · 自建通道图 + 实时算力预算 + 电台瞬时响应',
      scores: { nav: 4, physics: 4, offense: 5, teamwork: 5, perf: 4 },
      whyStrong:
        '通信组里最具工业级工程味的代表：自带 performance.now() 帧算力守卫、自建迷宫网格避险 BFS（gridPath）、完整双向电台博弈（含独立重算对方提案收益）以及持盾队友矢量预判，进攻嗅觉和响应速度都是通信组顶尖。',
      weakness:
        '代码达 1269 行结构较重；默认 3 帧节流战略层虽由新电报打破，但在 14 坦高频乱战中瞬时微操仍略逊于专精 CPA 解析的 Neon。',
      highlights: [
        {
          id: 'minimax_grid',
          title: '自建带避险权重的迷宫距离场 fieldFrom',
          badge: '🗺️ 路径工程',
          startLine: 175,
          endLine: 202,
          demoType: 'pincer_radio',
          effect: '不死板照搬最短路径，能给危险区域加权重 avoid[n]，绕开敌方火力走廊走侧翼包抄路线！',
          annotations: [
            { line: 176, tag: '零分配槽位', text: '复用预分配 slot.d / slot.p / slot.q 数组跑 BFS，大幅降低 GC 开销。' },
            { line: 185, tag: '避险权重', text: '相邻格代价 = dc + 1 + avoid[n]，遇到敌弹/火线密集格子自动绕路走安全侧翼。' }
          ]
        },
        {
          id: 'minimax_nego',
          title: '独立重算收益的双向协商闭环',
          badge: '📡 博弈典范',
          startLine: 677,
          endLine: 724,
          demoType: 'pincer_radio',
          effect: '收到队友提议不盲从吹牛分，自己站在当前视角独立重算收益，更优才同意、否则发 COUNTER 反建议！',
          annotations: [
            { line: 685, tag: '独立审计', text: '队友喊“夹击 90 分”？我先看自己过去有没有墙堵、有没有风险，重算一个属于自己的 their 分数！' },
            { line: 700, tag: '高收益反建议', text: '只有当我自己的计划比对方高出 10 分以上才发 COUNTER，防止两辆坦克互相吵架僵持。' },
            { line: 709, tag: '动态分工', text: '如果自己被 2 个敌人缠住（pinned），自动切换为原地牵制掩护队友执行高收益计划！' }
          ]
        },
        {
          id: 'minimax_predict',
          title: '非语言动作预判：看穿持盾队友去捡盾',
          badge: '🔮 默契预判',
          startLine: 838,
          endLine: 866,
          demoType: 'shield_promise',
          effect: '不用等队友发消息，看到满盾队友正朝护盾箱加速冲去（速度夹角 < 0.5 rad），就知道盾即将传给我，立刻提前激进前压！',
          annotations: [
            { line: 852, tag: '矢量读心', text: '比较队友速度方向 atan2(vy, vx) 与指向盾箱方向夹角 < 0.5 弧度，直接读出队友真实意图！' },
            { line: 853, tag: '激进窗口', text: '开启 R.cover 激进窗口，不等护盾到手就先抢占高价值射位，把团队节奏提快整整 1.5 秒！' }
          ]
        }
      ]
    },

    {
      key: 'radio_deepseek',
      suiteId: 'radio_alliance',
      tankId: 'deepseek',
      poolIndex: 2,
      radio7v7: { poolIndex: 2, team: '红旗', flag: '🟥', badge: '原生电台' },
      name: 'deepseek',
      group: 'radio',
      groupLabel: '📡 通信联盟 · 红旗主力',
      file: 'algorithms/radio-alliance/deepseek.js',
      tier: 'A+',
      verdict: '754 行清晰 7 段流水线 · 4v4 15 杀 / 7v7 通信组红旗最高 5 杀',
      scores: { nav: 4, physics: 4, offense: 4, teamwork: 4, perf: 5 },
      whyStrong:
        '结构极度干净利落的教科书流水线！仅 754 行就实现了极低误伤的 castHit() 首碰判定、frag 遥控空爆防误伤、独苗严禁自弹反弹铁律，在 4v4（15 杀）和 7v7（国产通信组红旗第一 5 杀）里表现都非常扎实。',
      weakness:
        'L736 传递进攻道具时写了 (a6.threatLevel || 0) < 0.6，因为引擎 threatLevel 实际范围是 0~250，导致它在实战中几乎从不把进攻重武器传给前线正在交火的队友！',
      highlights: [
        {
          id: 'ds_casthit',
          title: '极净首碰求交 castHit()：零友军误伤秘诀',
          badge: '🎯 精准安全门',
          startLine: 143,
          endLine: 174,
          demoType: 'first_hit_safety',
          effect: '沿着 3 跳反弹射线逐段扫描，谁最先撞到子弹就返回谁，先撞队友或自己直接熔断禁射！',
          annotations: [
            { line: 156, tag: '统一排序', text: '把敌人(bk=1)、队友(bk=2)、反弹后的自己(bk=3)按累计飞行距离 ad 同场竞争最小距离 bd。' },
            { line: 166, tag: '出膛过滤', text: 'acc > 45 才检测命中自己，既免除了刚出炮口时的误报，又能拦截反弹回射自己的致命球！' }
          ]
        },
        {
          id: 'ds_frag',
          title: '遥控碎片炸弹精准空爆 + 独苗反杀铁律',
          badge: '💥 武器掌控',
          startLine: 639,
          endLine: 675,
          demoType: 'first_hit_safety',
          effect: '发射 frag 后持续追踪其位置，敌人进 95px 爆圈且队友在 110px 安全圈外瞬间遥控引爆！',
          annotations: [
            { line: 646, tag: '内外双圈', text: '敌方触发圈 95px、友方/己方安全保护圈 110px，15px 缓冲带确保只炸敌人不误伤队友！' },
            { line: 671, tag: '独苗铁律', text: '全队只剩自己时强制二次复核 castHit，确保发出的每一枪绝对只命中敌人、绝不弹墙自杀。' }
          ]
        },
        {
          id: 'ds_pitfall',
          title: '⚠️ 避坑复盘：L736 为什么很少传进攻武器？',
          badge: '⚠️ 避坑教材',
          startLine: 728,
          endLine: 742,
          demoType: 'scale_pitfall',
          effect: '典型量纲误判案例：前线队友只要稍微有威胁（threatLevel=20），就被 < 0.6 条件刷掉导致传武器失败！',
          annotations: [
            { line: 736, tag: '隐形大坑', text: '看这里：(a6.threatLevel || 0) < 0.6！引擎给的是 0~250，前线交火队友几乎必大于 1，导致这行条件常年为 false！改为 < 60 立刻激活递枪协作！' }
          ]
        }
      ]
    },

    {
      key: 'pure_gpt6',
      suiteId: 'pure_squad',
      tankId: 'mistral',
      poolIndex: 9,
      radio7v7: { poolIndex: 12, team: '蓝盾', flag: '🟦', badge: '7v7首发·引擎协同' },
      name: 'GPT 6Luna High',
      group: 'pure',
      groupLabel: '⚔ 诸神/纯组队 · 7v7蓝盾狙击手',
      file: 'algorithms/pure-squad-ffa/gpt-6luna-high.js',
      tier: 'A+',
      verdict: '682 行解析几何射手 · 精确二次方程拦截角 + 7v7 斩获 6 杀',
      scores: { nav: 4, physics: 4, offense: 4, teamwork: 3, perf: 4 },
      whyStrong:
        '仅 682 行就把经典解析弹道做到了极致：不靠粗糙迭代，直接列写一元二次方程严格求解移动目标的精确拦截角 interceptAngle()，配合沿整条弹道采样的自弹防误伤 safeShotPath()，中远距离移动靶命中率非常漂亮。',
      weakness:
        'pointClearance() L85 每帧线性遍历全图墙体且将车体净空写死为常量 16（未随 16×8 迷宫缩放），在窄走廊极限贴墙闪避时稍显吃紧。',
      highlights: [
        {
          id: 'gpt6_intercept',
          title: '一元二次方程精确求解移动拦截角 interceptAngle',
          badge: '📐 教科书弹道',
          startLine: 143,
          endLine: 177,
          demoType: 'continuous_intercept',
          effect: '把“子弹飞到哪时刚好撞上移动的敌人”化成标准一元二次方程，一算一个准，专治横移风筝对手！',
          annotations: [
            { line: 148, tag: '追及方程', text: '由 |r + v·t|² = (speed·t)² 展开得到 (v² - s²)t² + 2(r·v)t + r² = 0，经典的导弹拦截闭式解！' },
            { line: 153, tag: '退化保护', text: '当目标速度恰等于弹速（a ≈ 0）时自动退化为一次方程 -c/b，避免除以 0 产生 NaN！' },
            { line: 162, tag: '取最小正根', text: '两个正根代表最早/最晚拦截时刻，取 Math.min(t1, t2) 实现最快命中！' }
          ]
        },
        {
          id: 'gpt6_safepath',
          title: '全弹道动态自位校验 safeShotPath',
          badge: '🛡️ 反弹防自杀',
          startLine: 179,
          endLine: 210,
          demoType: 'track_cloud_muzzle',
          effect: '把子弹反弹路径每隔 20px 采样，并同步外推自己未来移动的位置，防止“开完枪一脚油门撞上自己反弹球”！',
          annotations: [
            { line: 181, tag: '枪口净空', text: '先查炮口位置离墙是否至少 4px，杜绝贴墙卡模。' },
            { line: 203, tag: '时空对齐', text: '按子弹飞到采样点的时间 elapsed，同步推算自己届时开到的 (selfX, selfY)，这才是真正的动态防自杀！' }
          ]
        }
      ]
    },

    {
      key: 'pure_minimax_m4',
      suiteId: 'pure_squad',
      tankId: 'deepseek',
      poolIndex: 2,
      radio7v7: { poolIndex: 13, team: '红旗', flag: '🟥', badge: '7v7首发·引擎协同' },
      name: 'MiNimax_M4 ExH',
      group: 'pure',
      groupLabel: '⚔ 诸神/纯组队 · 7v7红旗猛将',
      file: 'algorithms/pure-squad-ffa/minimax-m4-exh.js',
      tier: 'A+',
      verdict: '646 行前瞻轨迹点云手 · 7v7 红旗并列第二 8 杀 + 2 传！',
      scores: { nav: 4, physics: 4, offense: 4, teamwork: 4, perf: 5 },
      whyStrong:
        '仅 646 行却在 7v7 14 坦乱战中砍下 8 杀（与 Sonnet 并列红旗第二）！秘诀在于把每颗飞行子弹展开成 0.84s 未来轨迹点云 addTrack()，并独创了「同时校验当前角 angA 与下一帧转向角 angB」的双帧开火保险，几乎不自杀且补枪果断！',
      weakness:
        '主要面向混战/纯组队编写，无原生电台协议；高密度多弹同时反弹时点云采样步长固定，极限擦弹精度略低于 Neon 的连续解析解。',
      highlights: [
        {
          id: 'mm4_track',
          title: '0.84s 未来轨迹点云生成 addTrack',
          badge: '☁️ 时空轨迹',
          startLine: 297,
          endLine: 335,
          demoType: 'track_cloud_muzzle',
          effect: '提前把子弹沿反弹墙后的 0.84 秒完整轨迹离散成带时间戳的点云，反弹段自动加宽预警半径！',
          annotations: [
            { line: 309, tag: '累计里程', text: '用累计弧长数组 cum[] 把任意时刻 tt 映射到对应的折线段，反弹拐弯也能精准定位子弹在哪。' },
            { line: 322, tag: '反弹加宽', text: '反弹后的子弹（bi > 0）额外加 +7px 预警半径（直射仅 +3px），非常懂人类实战里“反弹球更难防”的经验！' },
            { line: 323, tag: '自弹激活', text: '精准标记自己刚射出的子弹在 0.14s 后或首次反弹后才变致命（sl 数组），躲弹毫不慌乱。' }
          ]
        },
        {
          id: 'mm4_dualframe',
          title: '炮口净空 + 双帧转角安全开火门',
          badge: '🔥 零贴墙自杀',
          startLine: 496,
          endLine: 523,
          demoType: 'track_cloud_muzzle',
          effect: '不只查当前炮口，连下一帧转向后的炮口方向（L569-570 angA / angB）一起验，彻底消灭转向瞬间蹭墙自爆！',
          annotations: [
            { line: 496, tag: '局部墙体', text: '只遍历 nearWalls 检查炮口到墙的精确距离，兼顾速度和精度。' },
            { line: 508, tag: '四跳前瞻', text: '一口气查 4 次反弹（1200px），连“打到对面墙又弹回来追尾自己”的回旋镖球都提前拦掉！' }
          ]
        }
      ]
    },

    {
      key: 'pure_glm5',
      suiteId: 'pure_squad',
      tankId: 'kimi',
      poolIndex: 7,
      name: 'Glm 5 (混战版)',
      group: 'pure',
      groupLabel: '⚔ 诸神/纯组队 · 13P 混战亚军',
      file: 'algorithms/pure-squad-ffa/glm-5.js',
      tier: 'A+',
      verdict: '557 行危险度场典范 · 13P 诸神混战亚军（2 胜 9 杀）',
      scores: { nav: 4, physics: 4, offense: 4, teamwork: 3, perf: 5 },
      whyStrong:
        '只有 557 行却勇夺 13P 诸神大混战亚军！代码组织像教科书般清晰：9 动作前向推演 evalAct() 同时综合「时间衰减子弹危险场 + 敌方炮口瞄准线惩罚 + 开阔地偏好 + 动作滞回防抖」，加上专门的激光安全门 laserOk()，在混战乱局里存活率极高。',
      weakness:
        '缺少对移动敌坦的贴墙滑动预测，且未加入针对联盟模式的队友协同逻辑（在 5v8 中需靠引擎外壳接管传盾）。',
      highlights: [
        {
          id: 'pglm_evalact',
          title: '9 动作时空危险度场打分 + 防抖滞回',
          badge: '🌊 势场艺术',
          startLine: 398,
          endLine: 465,
          demoType: 'exposure_heatmap',
          effect: '每帧推演 3×3=9 种油门/转向组合，越早撞到的子弹扣分越狠，同时用 +4 滞回分消除车身左右抽搐！',
          annotations: [
            { line: 419, tag: '时间加权', text: '惩罚公式 w² × 420 / (t + 0.12)：0.1 秒后要撞的球权重是 1 秒后球的近 10 倍，永远先躲最致命的那颗！' },
            { line: 430, tag: '炮口威慑', text: '不仅躲已飞出的子弹，还躲“敌人炮口正指着我”的死亡视线，抢在对手扣扳机前侧移！' },
            { line: 463, tag: '动作滞回', text: '维持上一帧动作给 +4 惯性加分——极其聪明的工程细节，彻底治好了势场 AI 常见的左右高频抖动！' }
          ]
        },
        {
          id: 'pglm_laser',
          title: '激光三跳折射安全门 laserOk',
          badge: '🔴 一击必杀',
          startLine: 183,
          endLine: 201,
          demoType: 'track_cloud_muzzle',
          effect: '只有确保 3 段激光折线绝对不扫到自己（>30px）且确实穿过至少一名敌人（<15px）才瞬发扣扳机！',
          annotations: [
            { line: 189, tag: '自伤否决', text: '激光是瞬发穿透，第 1~3 段反弹只要离自己中心小于 30px 立刻禁射，杜绝激光乌龙自杀。' },
            { line: 197, tag: '必中验证', text: '确认整条折射光路确实命中敌坦才消耗宝贵激光充能，绝不放空枪。' }
          ]
        }
      ]
    },

    {
      key: 'pure_kimi31',
      suiteId: 'pure_squad',
      tankId: 'doubao',
      poolIndex: 3,
      name: 'kimi 3.1 p ExH',
      group: 'pure',
      groupLabel: '⚔ 诸神/纯组队 · 5v8国模传盾劳模',
      file: 'algorithms/pure-squad-ffa/kimi-3-1-p-exh.js',
      tier: 'A',
      verdict: '988 行多武器特化控场手 · navLos 路径拉直 + 导弹/炸弹专项识别',
      scores: { nav: 4, physics: 4, offense: 3, teamwork: 4, perf: 4 },
      whyStrong:
        '寻路细节和特殊弹种识别做得非常细致：用 navLos() 自动拉直 BFS 格子锯齿路径抄近路；用 reflectPoint() 精确镜像敌人位置找弹墙狙击角；并专门识别追踪导弹与碎片炸弹单独建轨。',
      weakness:
        'scanBankShot() L536 每帧对全图墙体做 filter + map + sort 产生不少临时数组分配；进攻策略偏中庸，单局爆发击杀数不如 Neon/Opus。',
      highlights: [
        {
          id: 'pkimi_navlos',
          title: '实体网格安全检查 clearAt + 路径拉直 navLos',
          badge: '✂️ 丝滑抄近路',
          startLine: 111,
          endLine: 158,
          demoType: 'nav_shortcut_missile',
          effect: '普通 BFS 只能走直角锯齿，navLos 检查中点和终点实体净空后直接拉直斜切，跑图与抢盾快人一步！',
          annotations: [
            { line: 122, tag: '3×3 局部查', text: '只检查目标所在格周围 3×3 范围的 hWalls/vWalls，O(1) 判定该点离墙够不够安全。' },
            { line: 144, tag: '安全拉直', text: '有视线还不算完，必须同时确认中点和终点都留足 tankR+4 净空才允许拉直抄近路，避免斜切撞墙角！' },
            { line: 151, tag: '弹种特化', text: '专门区分追踪导弹（homing）和碎片炸弹（frag），不按普通直线子弹错误预测它们的轨迹！' }
          ]
        },
        {
          id: 'pkimi_mirror',
          title: '光学镜像法求弹墙狙击角 reflectPoint',
          badge: '🪞 几何优雅',
          startLine: 524,
          endLine: 558,
          demoType: 'bank_shot_baseline',
          effect: '用初中物理「平面镜成像」直接把敌人镜像到墙对面，一条直线连过去就是精准一跳弹墙角，无需盲扫 360°！',
          annotations: [
            { line: 525, tag: '平面镜公式', text: '竖直墙镜像 (2·x_wall - x, y)，水平墙镜像 (x, 2·y_wall - y)，两行代码秒解光学反射角！' },
            { line: 549, tag: '剪枝加速', text: '只取离自己和目标最近的 7 面墙做镜像测试，兼顾命中率与算力。' }
          ]
        }
      ]
    },

    {
      key: 'pure_step5',
      suiteId: 'pure_squad',
      tankId: 'llama',
      poolIndex: 8,
      name: 'Step 5 ExH',
      group: 'pure',
      groupLabel: '⚔ 诸神/纯组队 · 暴露度控图专家',
      file: 'algorithms/pure-squad-ffa/step-5-exh.js',
      tier: 'A',
      verdict: '673 行地形暴露度控图手 · 懂得避开十字路口火线抢掩体',
      scores: { nav: 4, physics: 3, offense: 3, teamwork: 3, perf: 4 },
      whyStrong:
        '非常有战术意识的一份精简代码！不仅躲子弹，还专门写了 exposureAt(x, y) 评估每个坐标暴露在多少敌人炮口锥形射界内（拿激光的敌人权重 ×1.45），再结合 9 动作前向推演主动找掩体，极少在开阔十字路口暴毙。',
      weakness:
        'simulateAction() 推演步长 0.12s（较粗）且只检查 k=2 和 k=6 两步的暴露度；进攻端缺乏破盾无敌帧控枪，正面火拼压制力一般。',
      highlights: [
        {
          id: 'pstep_exposure',
          title: '地形暴露度热图评估 exposureAt + 动态道具估值',
          badge: '🛡️ 掩体意识',
          startLine: 182,
          endLine: 217,
          demoType: 'exposure_heatmap',
          effect: '能“看见”每个敌人炮口前方危险扇区，自动把开阔十字路口标成高危红区，优先借墙角掩体推进！',
          annotations: [
            { line: 190, tag: '炮口扇区', text: '敌人朝向偏差 < 0.2 rad 扣 58 分、0.2~0.55 rad 扣 24 分，精准量化“被瞄准的危险感”。' },
            { line: 192, tag: '武器加权', text: '对方手里拿激光直接危险度 ×1.45，瞬间拉响最高警报躲掩体！' },
            { line: 211, tag: '边际递减', text: '已有护盾时盾箱价值从 190 暴跌到 22，手持高级武器时自动忽略低级武器，绝不贪小失大。' }
          ]
        },
        {
          id: 'pstep_sim',
          title: '9 动作带轴向滑动的前向模拟 simulateAction',
          badge: '🎮 轨迹前瞻',
          startLine: 595,
          endLine: 629,
          demoType: 'exposure_heatmap',
          effect: '向前模拟 0.72 秒车身运动并支持撞墙后沿单轴滑动，选出既安全又贴近战术目标的走位！',
          annotations: [
            { line: 613, tag: '贴墙滑动', text: '斜撞墙时分别测试仅沿 X 或仅沿 Y 移动，模拟真实游戏里的贴墙滑行手感。' },
            { line: 627, tag: '反贴死角', text: '终点离墙不足 16px 直接重罚 -40 分，天生讨厌钻死角。' }
          ]
        }
      ]
    },

    {
      key: 'pure_hy4',
      suiteId: 'pure_squad',
      tankId: 'minimax',
      poolIndex: 11,
      name: 'Hy 4 ExH',
      group: 'pure',
      groupLabel: '⚔ 诸神/纯组队 · 静态距离场战术家',
      file: 'algorithms/pure-squad-ffa/hy-4-exh.js',
      tier: 'A',
      verdict: '621 行静态距离场 + 双线性插值 · 空间查询 O(1) 极速典范',
      scores: { nav: 4, physics: 4, offense: 3, teamwork: 3, perf: 5 },
      whyStrong:
        '把游戏图形学里的「有符号距离场（SDF）」搬进了坦克 AI！每局开场一次性预计算全图 24px 网格的墙体距离场存入 Float32Array，运行期用双线性插值 O(1) 瞬间查任意点离墙净空，工程优雅度极高。',
      weakness:
        'safeShot() L331-351 同时拦截了未来前进/后退共 7 个位置点的 23~30px 范围，非常安全但有时过于谨慎，会错失狭窄走廊里的先手击杀窗口。',
      highlights: [
        {
          id: 'phy4_sdf',
          title: '游戏引擎级技巧：预计算墙体距离场 + 双线性插值',
          badge: '🚀 O(1) 黑科技',
          startLine: 78,
          endLine: 112,
          demoType: 'exposure_heatmap',
          effect: '每局只算 1 次全图距离场，之后每帧查墙距只需 4 次数组读取 + 线性插值，快到几乎零耗时！',
          annotations: [
            { line: 80, tag: '静态距离场', text: '把迷宫切分成 24px 网格，用紧凑的 Float32Array 存下每个格点到最近墙壁的精确距离。' },
            { line: 107, tag: '双线性插值', text: '查任意浮点坐标 (x,y) 时取周围 4 个格点平滑插值，实现图形学经典的平滑连续距离场！' }
          ]
        },
        {
          id: 'phy4_safeshot',
          title: '7 点未来位严格防自杀门 safeShot',
          badge: '🛡️ 零自杀铁壁',
          startLine: 327,
          endLine: 354,
          demoType: 'track_cloud_muzzle',
          effect: '同时预测自己未来前进/后退 0.12s/0.26s/0.42s 共 7 个落点，确保散弹/激光反弹绝对打不到自己！',
          annotations: [
            { line: 337, tag: '散弹包络', text: '面对有散射角的武器，自动展开 5 条扇形射线全包络校验，不留丝毫死角。' },
            { line: 348, tag: '时空剪枝', text: '超过 1.35 秒后才反弹回来的远距流弹不再误拦，因为到那时自己早就开走了！' }
          ]
        }
      ]
    },

    {
      key: 'pure_qwen4',
      suiteId: 'pure_squad',
      tankId: 'grok',
      poolIndex: 6,
      name: 'qwen 4 MAX',
      group: 'pure',
      groupLabel: '⚔ 诸神/纯组队 · 流弹缓冲收官专家',
      file: 'algorithms/pure-squad-ffa/qwen-4-max.js',
      tier: 'A',
      verdict: '522 行跨帧子弹追踪 + 缓存折线 · 极懂 1.8s 终局流弹规则',
      scores: { nav: 4, physics: 4, offense: 3, teamwork: 3, perf: 5 },
      whyStrong:
        '仅 522 行就实现了跨帧子弹目标跟踪器（Bullet Tracker）与 raycast 折线缓存：只要一颗子弹没发生新反弹，就完全复用上一帧的反弹折线，大幅省掉重复射线计算；且专门处理了碎片炸弹引爆后的破片扩散区与终局 1.8s 流弹保命期！',
      weakness:
        '进攻逻辑以直线直射为主，高阶弹墙狙击覆盖面小于 Opus / Neon / Carbon。',
      highlights: [
        {
          id: 'pqwen_tracker',
          title: '跨帧子弹跟踪器 + 弹道 raycast 缓存复用',
          badge: '⚡ 帧预算大师',
          startLine: 78,
          endLine: 103,
          demoType: 'dual_freq_budget',
          effect: '给每颗飞行子弹建立跨帧身份追踪，未反弹、未变向的子弹直接复用缓存折线，CPU 开销直降 70%！',
          annotations: [
            { line: 85, tag: '帧间关联', text: '按上一帧位置 + v/60 预测本帧位置，用最小距离匹配把无 ID 的子弹流连成跨帧轨道！' },
            { line: 95, tag: '精准失效', text: '只有当反弹次数改变、角度偏移 > 0.035 rad 或超 0.4s 时才清缓存重算射线，极致省算力。' },
            { line: 103, tag: '终局冷静', text: '所有敌人死光进入 1.8s 胜负缓冲期且场上无子弹时，立刻停车零风险坐等拿分！' }
          ]
        },
        {
          id: 'pqwen_fragzone',
          title: '碎片炸弹两阶段模型（飞行期 → 爆片扩散区）',
          badge: '💣 细节拉满',
          startLine: 145,
          endLine: 166,
          demoType: 'track_cloud_muzzle',
          effect: '不只是把炸弹当普通球，而是建出“爆炸前小圈 → 爆炸瞬间 95px 破片圈”的两阶段时空模型！',
          annotations: [
            { line: 154, tag: '破片建模', text: '炸弹寿命结束后的 0.5 秒内自动切为 95px 破片扩散预警圈，比只躲弹体的 AI 提前半秒撤出爆心！' }
          ]
        }
      ]
    },

    {
      key: 'radio_glm5',
      suiteId: 'radio_alliance',
      tankId: 'gpt',
      poolIndex: 0,
      radio7v7: { poolIndex: 0, team: '蓝盾', flag: '🟦', badge: '原生电台' },
      name: 'glm 5 (电台版)',
      group: 'radio',
      groupLabel: '📡 通信联盟 · 蓝盾三层协防手',
      file: 'algorithms/radio-alliance/glm-5.js',
      tier: 'A',
      verdict: '943 行经典三层解耦架构 · 传盾积极，但踩中了 threatLevel 量纲暗坑！',
      scores: { nav: 4, physics: 3, offense: 3, teamwork: 4, perf: 4 },
      whyStrong:
        '架构非常工整，是初学者学习「反射层 → 6维效用决策层 → 电台协商层」分层解耦的绝佳蓝本；包含完整的挡枪保护 tBlockChance()、抢盾秒传 tPowerupActions() 与电台三态闭环，7v7 中多次送出关键传盾。',
      weakness:
        '【经典反面教材】在 L517、L523、L653 多处把引擎传入的 threatLevel（实际 0~250）误当成 0~1 小数与 0.7 比较！导致只要自身受一丁点威胁就误判为“濒死”，频繁广播 DECOY_HOLD 或扣下护盾不传队友，白白拉低了它的真实实力上限！',
      highlights: [
        {
          id: 'rglm_dodge',
          title: '反射层矢量合力避弹 tDodge + 垂直脱险',
          badge: '✨ 清晰可读',
          startLine: 99,
          endLine: 131,
          demoType: 'cpa_dodge',
          effect: '对所有 0.85s 内逼近的子弹求最近交会点，按紧急度叠加排斥合力；弹道正中眉心时自动取垂直方向侧移！',
          annotations: [
            { line: 110, tag: '最近时刻', text: '用向量投影求出子弹飞到离我最近处的剩余时间 t，只关心未来 0.85 秒内的真实威胁。' },
            { line: 119, tag: '奇异点处理', text: '如果子弹正对车心飞来（el < 0.5），逃离向量会退化成零向量！这里立刻取速度的垂直法向量 (-vy, vx) 侧身躲开，非常细致！' }
          ]
        },
        {
          id: 'rglm_pitfall',
          title: '⚠️ 教科书级避坑：L517 & L653 量纲误判！',
          badge: '⚠️ 必看大坑',
          startLine: 508,
          endLine: 529,
          demoType: 'scale_pitfall',
          effect: '因为把 0~250 的 threatLevel 当成 0~1，只要威胁度 > 0.7 就以为自己快死了，结果好心写的传盾救队友经常被 !imCritical 拦截！',
          annotations: [
            { line: 517, tag: '致命量纲坑', text: '快看这一行：imCritical = !me.hasShield && (me.threatLevel || 0) > 0.7！引擎的 threatLevel 是 0~250，稍微靠近敌人就是 15~80，远超 0.7！' },
            { line: 518, tag: '连锁后果', text: '由于 imCritical 几乎恒为 true，一旦自己掉盾就很难把盾传给更惨的队友；同理 L653 也会误判被缠住。把 0.7 改成 70（或学 hy4 加 n01()）立刻脱胎换骨！' }
          ]
        }
      ]
    },

    {
      key: 'radio_step5',
      suiteId: 'radio_alliance',
      tankId: 'gemini',
      poolIndex: 4,
      radio7v7: { poolIndex: 4, team: '红旗', flag: '🟥', badge: '原生电台' },
      name: 'step 5 (电台版)',
      group: 'radio',
      groupLabel: '📡 通信联盟 · 红旗预判大师',
      file: 'algorithms/radio-alliance/step-5.js',
      tier: 'A',
      verdict: '1492 行护盾承诺预判大师 · 4v4 斩获 14 杀，但 7v7 乱战显沉重',
      scores: { nav: 3, physics: 3, offense: 4, teamwork: 5, perf: 3 },
      whyStrong:
        '团队意图建模极其浪漫且深刻：独创 shieldPromise() 同时监听队友电报和观察持盾队友冲向盾箱的速度点积，预判到“盾马上到”就主动前压；firingPos() 沿敌坦周围 10 个角度采样解算最佳反侧交叉火力点，4v4 中砍下 14 杀。',
      weakness:
        '【为什么 1492 行在 7v7 仅拿 1 杀？】逻辑分支极多、开火前叠加了 endgameShotAllowed + friendlySafe + raySafe 多重保守闸门；在 14 坦狭小 16×8 迷宫里队友密集，多重保守闸门叠加后开火窗口被大幅压缩，反而被精简果断的 Sonnet(439行) 抢尽风头！',
      highlights: [
        {
          id: 'rstep_promise',
          title: '护盾承诺预判 shieldPromise（电报 + 视觉双通道）',
          badge: '🔮 团队默契',
          startLine: 213,
          endLine: 248,
          demoType: 'shield_promise',
          effect: '无论队友发了电报还是默默朝盾箱加速，step 5 都能提前感知“护盾在路上”，立刻切换为大胆压制打法！',
          annotations: [
            { line: 219, tag: '通道一：电台', text: '监听 3.5 秒内收到的 GOING_SHIELD_PASS 电报，直接信任队友的送盾承诺。' },
            { line: 237, tag: '通道二：视觉', text: '就算队友是不会发电台的混战 AI（如 Carbon H），只要它满盾且速度向量点积 dot > 0 冲向盾箱，依然能读懂它的意图！' }
          ]
        },
        {
          id: 'rstep_firingpos',
          title: '10 向交叉火力射位求解器 firingPos',
          badge: '📐 战术站位',
          startLine: 341,
          endLine: 391,
          demoType: 'pincer_radio',
          effect: '绕着敌方目标采样 10 个候选射位，专门避开队友射界、拉开夹击角度，形成教科书级交叉火力网！',
          annotations: [
            { line: 343, tag: '对侧基准', text: '如果有配合队友 opposite，基准角直接定在队友的 180° 反方向，天然形成夹击！' },
            { line: 368, tag: '防扎堆', text: '离任意队友 < 65px 直接扣 30 分，防止友军扎堆被一发散弹/炸弹一锅端。' }
          ]
        }
      ]
    },

    {
      key: 'radio_qwen',
      suiteId: 'radio_alliance',
      tankId: 'qwen',
      poolIndex: 5,
      radio7v7: { poolIndex: 5, team: '红旗', flag: '🟥', badge: '原生电台' },
      name: 'qwen (电台版)',
      group: 'radio',
      groupLabel: '📡 通信联盟 · 双频架构指挥官',
      file: 'algorithms/radio-alliance/qwen.js',
      tier: 'A',
      verdict: '703 行双频引擎架构典范 · 算力极优，但同样踩中 threatLevel 量纲坑',
      scores: { nav: 4, physics: 3, offense: 3, teamwork: 4, perf: 5 },
      whyStrong:
        '软件工程分层最像正规商业游戏 AI：明确拆成「60Hz 轻量反射层（躲弹/防卡/开火审计）」+「0.12s 低频节流战略层（全局效用 + 电台协商）」，把单帧耗时压到 0.4ms 级别，非常值得作为实时系统性能控制范本学习！',
      weakness:
        'L189 写 `(a.threatLevel || 0) * 32`、L364 写 `(me.threatLevel || 0) > 0.6`，和 glm 5 一样把 0~250 当成 0~1，导致救援得分动辄爆表压过正常进攻，使整体打法过于偏向四处救火而少了主动终结。',
      highlights: [
        {
          id: 'rqwen_dualfreq',
          title: '游戏引擎级双频架构 + 激光/散弹分级安全门',
          badge: '⏱️ 帧预算标杆',
          startLine: 97,
          endLine: 132,
          demoType: 'dual_freq_budget',
          effect: '60Hz 反射层专管保命与激光穿透禁射，0.12s 战略层专管大局规划，互不拖慢！',
          annotations: [
            { line: 101, tag: '武器分级半径', text: '按武器扩散度动态加宽队友禁射保护带：散弹 +20px、机枪 +12px、普弹 +6px，细腻！' },
            { line: 116, tag: '激光穿透特判', text: '普通子弹打到敌人就会停，但激光会穿透敌人继续打后面的队友！所以激光必须 w === "laser" 全程禁穿队友！' }
          ]
        },
        {
          id: 'rqwen_pitfall',
          title: '⚠️ 避坑复盘：L189 乘以 32 的救援分爆炸',
          badge: '⚠️ 量纲警钟',
          startLine: 187,
          endLine: 204,
          demoType: 'scale_pitfall',
          effect: '队友 threatLevel=20 时，distress 直接飙到 640+，强行压死所有进攻和抢道具计划！',
          annotations: [
            { line: 189, tag: '爆炸源头', text: '(a.threatLevel || 0) * 32：作者以为 threatLevel 最大是 1（满值 32 分），实际引擎传 0~250，一乘直接上千分！' },
            { line: 201, tag: '教训总结', text: '对接第三方仿真引擎 API 时，永远不要靠猜范围，务必先 clamp/归一化（学 hy4 的 n01）！' }
          ]
        }
      ]
    },

    {
      key: 'radio_kimi',
      suiteId: 'radio_alliance',
      tankId: 'kimi',
      poolIndex: 7,
      radio7v7: { poolIndex: 7, team: '红旗', flag: '🟥', badge: '原生电台' },
      name: 'kimi (电台版)',
      group: 'radio',
      groupLabel: '📡 通信联盟 · 全库最长 1693 行架构师',
      file: 'algorithms/radio-alliance/kimi.js',
      tier: 'A',
      verdict: '1693 行最完备协议与几何状态机 · 深度解析「为什么最长 ≠ 最强」',
      scores: { nav: 4, physics: 3, offense: 3, teamwork: 5, perf: 3 },
      whyStrong:
        '全仓库代码量最大（1693 行），协议严谨度与几何细节无可挑剔：独创 samePlan() 给达成共识的计划加 +9 滞回分防止电台反复摇摆；chooseCombatGoal(oppositeAlly) 显式计算与队友夹角最大化以执行标准反侧包抄；shotOK() 连散弹双边偏移射线和 1 换 2 炸弹爆圈收益都逐项校验。',
      weakness:
        '【千行代码为什么反而不如 439 行的 Sonnet 杀得多？】三个真实原因：① 1693 行大量开销花在宏观状态机和协议完整性上，底层依然依赖引擎零宽 raycast（不像 Opus 5.5 H 把预算砸在胶囊体物理核）；② shotOK() 对散弹、爆圈、自伤做了层层加严门禁，在 14 坦窄巷里极难同时满足全部苛刻条件而频繁放弃开火；③ 多目标选点偏向安全距离拉扯，缺乏 Neon 的贴身抓无敌帧强杀魄力。',
      highlights: [
        {
          id: 'rkimi_pincer',
          title: '显式最大夹角反侧包抄 chooseCombatGoal',
          badge: '📐 战术几何',
          startLine: 443,
          endLine: 481,
          demoType: 'pincer_radio',
          effect: '围绕敌坦扫描 8 个方位角，谁离队友的夹角越接近 180° 分越高，自动走出漂亮的双面夹击！',
          annotations: [
            { line: 473, tag: '反侧量化', text: '计算自己与队友相对敌人的夹角 separation，越接近 π（180° 对面）加分越接近满分 +5！' },
            { line: 476, tag: '防叠罗汉', text: '离队友太近（< 3R）直接扣 5 分，防止两辆友军站同一条线上互相挡子弹。' }
          ]
        },
        {
          id: 'rkimi_sameplan',
          title: '共识稳定性守护 samePlan（防电台震荡）',
          badge: '📡 协议工程',
          startLine: 850,
          endLine: 877,
          demoType: 'pincer_radio',
          effect: '达成团队协议后在有效期内给一致方案加 +9 分黏性，彻底消除“这一帧同意夹击、下一帧反悔”的抖动！',
          annotations: [
            { line: 866, tag: '共识黏性', text: '非常成熟的多智能体工程思路：用滞回加分（Hysteresis）代替死锁，既稳定配合，又允许真正十万火急的高分事件抢占！' }
          ]
        },
        {
          id: 'rkimi_shotok',
          title: '⚠️ 过犹不及剖析：超严格 shotOK 为何错失战机？',
          badge: '⚖️ 长代码反思',
          startLine: 1355,
          endLine: 1401,
          demoType: 'why_short_beats_long',
          effect: '对散弹加双边射线、对爆圈加 100px 严苛禁区且要求换 2 才肯牺牲，安全拉满却在 7v7 乱战中大幅降低了出手频次。',
          annotations: [
            { line: 1365, tag: '双边审计', text: '散弹左右各偏移 0.09 rad 扫射线，14 坦混战中只要外缘轻轻擦到远处队友就整枪否决，出手率大跌。' },
            { line: 1393, tag: '门槛偏高', text: '连换子都要求必须 1 换 2 或对方武器价值 >= 88，过度追求完美交易反而常在等待完美时机时被对面先手破盾。' }
          ]
        }
      ]
    },

    {
      key: 'radio_doubao',
      suiteId: 'radio_alliance',
      tankId: 'doubao',
      poolIndex: 3,
      radio7v7: { poolIndex: 3, team: '蓝盾', flag: '🟦', badge: '原生电台' },
      name: 'doubao (电台版)',
      group: 'radio',
      groupLabel: '📡 通信联盟 · O(N+B) 轻量残局手',
      file: 'algorithms/radio-alliance/doubao.js',
      tier: 'A',
      verdict: '480 行极简通信全能手 · 单帧零负担 + endgameCorner 残局拉扯',
      scores: { nav: 3, physics: 3, offense: 3, teamwork: 4, perf: 5 },
      whyStrong:
        '通信组里最精简好读的一份（仅 480 行），从 0 到 10 十个清晰章节一气呵成！用 O(N+B) 极简复杂度就塞进了全套电台协商、友军侧翼交叉火力点、独苗四角拉扯 endgameCorner() 与隔空传盾，非常适合初学者通读第一份完整通信 AI 源码！',
      weakness:
        '仅在 plan.intent 为进攻态且直线 LOS 内才开火（L395 & L431），缺乏主动弹墙狙击与高级轨迹预演，导致进攻压制力偏温和。',
      highlights: [
        {
          id: 'rdou_endgame',
          title: '残局独苗四角逃逸点 + 侧翼交叉火力点',
          badge: '🏃 残局思维',
          startLine: 284,
          endLine: 325,
          demoType: 'utility_life_value',
          effect: '变身独苗时挑离所有敌人最远的地图角落拉扯保命；救队友时自动偏转 30% 垂直分量切到侧翼，绝不挡队友射界！',
          annotations: [
            { line: 284, tag: '最大最小安全', text: '经典的 Max-Min 策略：对四个角落求“离最近敌人的距离”，选那个离敌人最远的角落拉开战线。' },
            { line: 309, tag: '3行交叉火力', text: '把友军-敌军连线中点沿垂直向量偏移 0.3 倍，仅用两行小学加减法就绕到了侧翼！' }
          ]
        },
        {
          id: 'rdou_ff',
          title: '极简点积/叉积防友军误伤 friendlyFireBlocked',
          badge: '📚 新手必学',
          startLine: 405,
          endLine: 434,
          demoType: 'first_hit_safety',
          effect: '不用复杂射线，只用向量的点积（前方距离）和叉积（侧向偏距）两行算清队友有没有站在枪口线上！',
          annotations: [
            { line: 409, tag: '点积投影', text: 'along = dx·cos + dy·sin 算出队友在我枪口前方多远；小于 0 说明在身后，安全！' },
            { line: 411, tag: '叉积侧距', text: 'perp = |-dx·sin + dy·cos| 算出队友离射线的垂直距离，小于车半径+弹半径立刻禁射！几何直觉满分！' }
          ]
        }
      ]
    },

    {
      key: 'pure_doubao',
      suiteId: 'pure_squad',
      tankId: 'qwen',
      poolIndex: 5,
      name: 'Doubao (混战版)',
      group: 'pure',
      groupLabel: '⚔ 诸神/纯组队 · 330 行入门快攻',
      file: 'algorithms/pure-squad-ffa/doubao.js',
      tier: 'B',
      verdict: '330 行极速入门范本 · 14 方向弹墙扫射，但硬编码尺寸在 16×8 吃亏',
      scores: { nav: 3, physics: 3, offense: 3, teamwork: 2, perf: 5 },
      whyStrong:
        '全库最容易 10 分钟读完的进阶入门教材！330 行内完整示范了「反弹威胁扫描 bounceThreat」「防自弹反弹 muzzleSafe」「14 方向弹墙狙击 scanBank」与道具抢夺权重公式，逻辑直观、零晦涩概念。',
      weakness:
        '【为什么 5v8 0 杀？】① L110-111 把地图宽高硬编码为 950×474；② L159 弹墙只均匀扫 14 个方向（每 25.7° 一条线），在 16×8 窄通道迷宫里几乎扫不到穿门洞的窄角度；③ 没有敌方贴墙预判与破盾控枪。',
      highlights: [
        {
          id: 'pdou_bank',
          title: '14 方向弹墙扫描 scanBank + 硬编码边缘反思',
          badge: '📚 入门对比',
          startLine: 108,
          endLine: 171,
          demoType: 'bank_shot_baseline',
          effect: '15 行写完一个能用的弹墙狙击器，但也直观暴露了“粗角度均匀盲扫”与“平面镜精确求解”的巨大差距！',
          annotations: [
            { line: 110, tag: '硬编码坑', text: '把边界写死成 950 和 474，一旦地图缩放或改尺寸就失效——应该动态读 state.maze.width/height！' },
            { line: 159, tag: '粒度对比', text: 'N=14 意味着相邻两条测试射线隔了 25.7°！200px 远处漏掉的缝隙足有 90px 宽，这就是为什么精确镜像法（kimi/Neon）命中率高得多！' }
          ]
        }
      ]
    },

    {
      key: 'pure_baseline',
      suiteId: 'pure_squad',
      tankId: 'glm',
      poolIndex: 10,
      name: '人机 (Baseline)',
      group: 'pure',
      groupLabel: '⚔ 对照基准 · 222 行经典规则 AI',
      file: 'algorithms/pure-squad-ffa/bot-baseline.js',
      tier: 'B',
      verdict: '222 行经典规则对照基准 · 新手第一份手写坦克 AI 绝佳起点',
      scores: { nav: 2, physics: 2, offense: 3, teamwork: 2, perf: 5 },
      whyStrong:
        '作为整个 Benchmark 的“对照组标尺”，仅 222 行就实现了完整可玩的躲弹、防贴墙自杀、简单提前量预瞄与 24 方向弹墙扫描，居然还在 5v8 实测中混到 2 杀！非常适合刚接触游戏 AI 的同学作为第一块踏脚石抄写并逐步魔改升级。',
      weakness:
        '没有反弹子弹预警、没有迷宫空间索引、没有动作前向模拟，遇到密集交叉弹幕或复杂死胡同容易被动挨打——而它的存在正好让观众直观感受到前沿大模型千行算法的能力跃迁！',
      highlights: [
        {
          id: 'base_core',
          title: '222 行最小可行坦克 AI：安全门 + 简易提前量 + 24 向弹墙',
          badge: '🌱 零基础起点',
          startLine: 149,
          endLine: 185,
          demoType: 'bank_shot_baseline',
          effect: '35 行代码讲清任何坦克 AI 必备的三板斧：直瞄提前量、贴墙防自杀、卡视线时扫弹墙角！',
          annotations: [
            { line: 153, tag: '简易提前量', text: '一阶线性估算 leadT = dist / 260，虽然不如 GPT 6Luna 的一元二次方程精确，但 3 行代码立刻就能打中移动靶！' },
            { line: 164, tag: '最小安全门', text: '只做“对准角 < 0.11 rad + 炮口不贴墙 + 反弹不打自己”三道检查即可上场战斗。' },
            { line: 175, tag: '改造入口', text: '🎓 新手作业：试着把这里的 24 向盲扫改成平面镜反射（参考 kimi 3.1 p L524），你的胜率立刻翻倍！' }
          ]
        }
      ]
    }
  ];

  // =========================================================================
  // 2. Interactive 60fps 2-Tank Teaching Mini-Demo Engine (Canvas Visualizer)
  // =========================================================================
  class MiniDemoPlayer {
    constructor(canvas, captionEl) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.captionEl = captionEl;
      this.demoType = 'capsule_raycast';
      this.t = 0;
      this.paused = false;
      this.slowMo = false;
      this.rafId = null;
      this.lastTs = 0;
    }

    setDemo(demoType) {
      this.demoType = demoType || 'capsule_raycast';
      this.t = 0;
    }

    start() {
      if (this.rafId) return;
      this.lastTs = performance.now();
      const loop = (now) => {
        const dt = Math.min(0.05, Math.max(0, (now - this.lastTs) / 1000));
        this.lastTs = now;
        if (!this.paused) {
          this.t += dt * (this.slowMo ? 0.45 : 1.0);
        }
        this.render();
        this.rafId = global.requestAnimationFrame(loop);
      };
      this.rafId = global.requestAnimationFrame(loop);
    }

    stop() {
      if (this.rafId) {
        global.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    restart() {
      this.t = 0;
      this.paused = false;
    }

    // --- Shared crisp vector drawing primitives ---
    drawPaperBg(ctx, W, H) {
      ctx.fillStyle = '#fbfab6';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(138, 134, 86, 0.18)';
      ctx.lineWidth = 1;
      for (let x = 28; x < W; x += 28) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      }
      for (let y = 28; y < H; y += 28) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }
      ctx.strokeStyle = '#3b391e';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, W - 4, H - 4);
    }

    drawWall(ctx, x1, y1, x2, y2, highlightCap = false) {
      ctx.save();
      ctx.strokeStyle = '#3b391e';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      if (highlightCap) {
        ctx.strokeStyle = 'rgba(220, 38, 38, 0.55)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(x2, y2, 13, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawTank(ctx, x, y, ang, bodyColor, darkColor, label, opts = {}) {
      ctx.save();
      ctx.translate(x, y);

      if (opts.shield) {
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.beginPath();
        ctx.arc(0, 0, 19, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([6, 4]);
        ctx.rotate(this.t * 1.4);
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (opts.invuln) {
        ctx.save();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.rotate(ang);
      if (opts.dead) ctx.globalAlpha = 0.25;
      // Body
      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = '#252414';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-13, -10, 26, 20, 4);
      ctx.fill();
      ctx.stroke();
      // Tracks
      ctx.fillStyle = darkColor;
      ctx.fillRect(-11, -9, 22, 3.5);
      ctx.fillRect(-11, 5.5, 22, 3.5);
      // Barrel
      ctx.fillStyle = bodyColor;
      ctx.fillRect(4, -3, 15, 6);
      ctx.strokeRect(4, -3, 15, 6);
      // Turret
      ctx.beginPath();
      ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Team flag
      if (opts.flag) {
        ctx.fillStyle = opts.flag;
        ctx.strokeStyle = '#252414';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-6, -11);
        ctx.lineTo(-6, -24);
        ctx.lineTo(5, -20);
        ctx.lineTo(-6, -16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      if (label) {
        ctx.font = '800 11px "Inter","Microsoft YaHei",sans-serif';
        const tw = ctx.measureText(label).width + 12;
        ctx.fillStyle = opts.flag || '#252414';
        ctx.beginPath();
        ctx.roundRect(-tw / 2, -38, tw, 16, 8);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 0, -30);
      }
      ctx.restore();
    }

    drawTag(ctx, x, y, text, bg = '#252414', fg = '#fbfab6') {
      ctx.save();
      ctx.font = '800 11px "Inter","Microsoft YaHei",sans-serif';
      const w = ctx.measureText(text).width + 14;
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - 10, w, 20, 6);
      ctx.fill();
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y);
      ctx.restore();
    }

    drawBullet(ctx, x, y, r = 4.2, color = '#191914') {
      ctx.save();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawExplosion(ctx, x, y, p) {
      if (p <= 0 || p >= 1) return;
      ctx.save();
      ctx.strokeStyle = `rgba(239,68,68,${1 - p})`;
      ctx.lineWidth = 3 * (1 - p) + 1;
      ctx.beginPath();
      ctx.arc(x, y, 8 + p * 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(249,115,22,${(1 - p) * 0.55})`;
      ctx.beginPath();
      ctx.arc(x, y, 5 + p * 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawArrow(ctx, x1, y1, x2, y2, color, dashed = false) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2.2;
      if (dashed) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
      const a = Math.atan2(y2 - y1, x2 - x1);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - Math.cos(a - 0.4) * 8, y2 - Math.sin(a - 0.4) * 8);
      ctx.lineTo(x2 - Math.cos(a + 0.4) * 8, y2 - Math.sin(a + 0.4) * 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    render() {
      const ctx = this.ctx;
      const W = this.canvas.width;
      const H = this.canvas.height;
      this.drawPaperBg(ctx, W, H);
      let caption = '';

      switch (this.demoType) {
        case 'capsule_raycast':
          caption = this.sceneCapsuleRaycast(ctx, W, H);
          break;
        case 'continuous_intercept':
          caption = this.sceneContinuousIntercept(ctx, W, H);
          break;
        case 'corridor_and_shield':
          caption = this.sceneCorridorAndShield(ctx, W, H);
          break;
        case 'cpa_dodge':
          caption = this.sceneCpaDodge(ctx, W, H);
          break;
        case 'shield_timing':
          caption = this.sceneShieldTiming(ctx, W, H);
          break;
        case 'self_calibration':
          caption = this.sceneSelfCalibration(ctx, W, H);
          break;
        case 'first_hit_safety':
          caption = this.sceneFirstHitSafety(ctx, W, H);
          break;
        case 'utility_life_value':
          caption = this.sceneUtilityLifeValue(ctx, W, H);
          break;
        case 'scale_pitfall':
          caption = this.sceneScalePitfall(ctx, W, H);
          break;
        case 'pincer_radio':
          caption = this.scenePincerRadio(ctx, W, H);
          break;
        case 'shield_promise':
          caption = this.sceneShieldPromise(ctx, W, H);
          break;
        case 'dual_freq_budget':
          caption = this.sceneDualFreqBudget(ctx, W, H);
          break;
        case 'nav_shortcut_missile':
          caption = this.sceneNavShortcutMissile(ctx, W, H);
          break;
        case 'exposure_heatmap':
          caption = this.sceneExposureHeatmap(ctx, W, H);
          break;
        case 'track_cloud_muzzle':
          caption = this.sceneTrackCloudMuzzle(ctx, W, H);
          break;
        case 'why_short_beats_long':
          caption = this.sceneWhyShortBeatsLong(ctx, W, H);
          break;
        case 'radio_isolation_arch':
          caption = this.sceneRadioIsolationArch(ctx, W, H);
          break;
        default:
          caption = this.sceneBankShotBaseline(ctx, W, H);
          break;
      }

      if (this.captionEl) this.captionEl.textContent = caption;
    }

    // --- 16 Dedicated Interactive Teaching Scenes ---
    sceneCapsuleRaycast(ctx, W, H) {
      const cyc = this.t % 4.6;
      const midY = H / 2;
      // Divider between Top (Naive zero-width ray) and Bottom (Opus capsule ray)
      ctx.strokeStyle = 'rgba(59,57,30,0.28)';
      ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(8, midY); ctx.lineTo(W - 8, midY); ctx.stroke();
      ctx.setLineDash([]);

      // Top panel: zero-width ray thinks shot passes corner, bullet actually clips cap & bounces off!
      this.drawWall(ctx, 220, 34, 220, 70, true);
      this.drawTag(ctx, 134, 18, '❌ 普通零宽射线：忽略墙帽擦角打偏', '#991b1b', '#fff');
      this.drawTank(ctx, 72, 84, -0.08, '#9ca3af', '#4b5563', '普通AI');
      this.drawTank(ctx, 376, 70, Math.PI, '#dc2626', '#7f1d1d', '敌坦');
      // Dashed naive ray going straight through corner gap
      ctx.save();
      ctx.strokeStyle = 'rgba(220,38,38,0.45)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(90, 82); ctx.lineTo(376, 62); ctx.stroke();
      ctx.restore();
      // Actual bullet clips corner cap at (212, 73) and deflects downwards!
      const p1 = Math.min(1, cyc / 1.4);
      const p2 = Math.max(0, Math.min(1, (cyc - 1.4) / 1.6));
      if (cyc < 1.4) {
        this.drawBullet(ctx, 90 + (212 - 90) * p1, 82 + (73 - 82) * p1, 4.5, '#dc2626');
      } else {
        this.drawBullet(ctx, 212 + (295 - 212) * p2, 73 + (118 - 73) * p2, 4.5, '#dc2626');
        this.drawTag(ctx, 290, 100, '擦角偏飞！', '#dc2626', '#fff');
      }

      // Bottom panel: Opus capsule ray accounts for R=BULLET_R+WALL_HALF, aims lower & hits cleanly!
      this.drawWall(ctx, 220, midY + 34, 220, midY + 66, true);
      this.drawTag(ctx, 146, midY + 18, '✅ Opus 胶囊体射线：计入圆帽半径命中', '#166534', '#fff');
      this.drawTank(ctx, 72, midY + 86, -0.02, '#2563eb', '#1e3a8a', 'Opus 5.5');
      const hitNow = cyc > 2.55;
      this.drawTank(ctx, 376, midY + 82, Math.PI, '#dc2626', '#7f1d1d', '敌坦', { dead: hitNow });
      ctx.save();
      ctx.strokeStyle = 'rgba(22,163,74,0.65)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.beginPath(); ctx.moveTo(90, midY + 86); ctx.lineTo(376, midY + 82); ctx.stroke();
      ctx.restore();
      const q = Math.min(1, cyc / 2.55);
      if (!hitNow) {
        this.drawBullet(ctx, 90 + (376 - 90) * q, midY + 86 + (-4) * q, 4.5, '#16a34a');
      } else {
        this.drawExplosion(ctx, 376, midY + 82, (cyc - 2.55) / 1.2);
        this.drawTag(ctx, 360, midY + 52, '精准命中 KO!', '#16a34a', '#fff');
      }
      return '对比动画：上方普通零宽射线以为能过门角，实弹擦圆帽弹飞；下方 Opus 计入胶囊半径精准避开墙帽一击命中。';
    }

    sceneContinuousIntercept(ctx, W, H) {
      const cyc = this.t % 4.0;
      const hitT = 2.2;
      const p = Math.min(1, cyc / hitT);
      const sx = 82, sy = H - 62;
      const ex0 = 320, ey0 = 42, evy = 74;
      const ex = ex0, ey = ey0 + evy * Math.min(cyc, hitT);
      const predY = ey0 + evy * hitT;
      const aimAng = Math.atan2(predY - sy, ex0 - sx);

      this.drawTag(ctx, 136, 22, '📐 解析几何提前量拦截 (t 闭式解)', '#1e3a8a', '#fff');
      // Enemy velocity trail
      this.drawArrow(ctx, ex0, ey0, ex0, predY, '#9333ea', true);
      // Ghost future intercept point
      ctx.save();
      ctx.strokeStyle = '#16a34a';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.arc(ex0, predY, 14, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      this.drawTag(ctx, ex0 + 68, predY, '预测交会点', '#166534', '#fff');

      // Naive direct line (misses behind!)
      ctx.save();
      ctx.strokeStyle = 'rgba(220,38,38,0.35)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex0, ey0); ctx.stroke();
      ctx.restore();
      this.drawTag(ctx, 210, 86, '直瞄打空 ❌', '#991b1b', '#fff');

      // Intercept line
      ctx.save();
      ctx.strokeStyle = '#16a34a';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex0, predY); ctx.stroke();
      ctx.restore();

      const dead = cyc >= hitT;
      this.drawTank(ctx, sx, sy, aimAng, '#65a30d', '#365314', '拦截射手');
      this.drawTank(ctx, ex, ey, Math.PI / 2, '#dc2626', '#7f1d1d', '高速敌坦', { dead });
      if (!dead) {
        this.drawBullet(ctx, sx + (ex0 - sx) * p, sy + (predY - sy) * p, 4.5, '#16a34a');
      } else {
        this.drawExplosion(ctx, ex0, predY, (cyc - hitT) / 1.1);
        this.drawTag(ctx, ex0, predY - 30, '提前量正中靶心 ✅', '#16a34a', '#fff');
      }
      return '方程 |r + v·t|² = (s·t)² 瞬间算出精确拦截点，子弹与高速横向移动的敌坦在未来交会点分秒不差相撞！';
    }

    sceneCorridorAndShield(ctx, W, H) {
      const cyc = this.t % 4.8;
      this.drawTag(ctx, 142, 22, '🧭 实体走廊过弯 + 隔空秒传护盾', '#0c4a6e', '#fff');
      // Narrow doorway walls
      this.drawWall(ctx, 185, 10, 185, 92);
      this.drawWall(ctx, 185, 168, 185, H - 10);

      // Highlight tank corridor clearance ribbon
      ctx.save();
      ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
      ctx.fillRect(72, 106, 200, 48);
      ctx.restore();

      // Carbon H glides smoothly through center of doorway to grab shield crate at (248, 130)
      const pMove = Math.min(1, cyc / 2.0);
      const cx = 75 + (242 - 75) * pMove;
      const cy = 195 + (130 - 195) * Math.sin((pMove * Math.PI) / 2);
      const ang = pMove < 0.95 ? -0.35 * (1 - pMove) : 0;

      // Shield pickup crate before t=2.0
      if (cyc < 2.0) {
        ctx.save();
        ctx.fillStyle = '#0ea5e9';
        ctx.strokeStyle = '#0c4a6e';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(238, 118, 22, 22, 5); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = '900 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('D', 249, 129);
        ctx.restore();
      }

      // Endangered unshielded ally on right under enemy fire!
      const allyGotShield = cyc >= 2.55;
      this.drawTank(ctx, cx, cy, ang, '#0284c7', '#0c4a6e', 'Carbon H', { shield: true, flag: '#2563eb' });
      this.drawTank(ctx, 372, 178, -0.4, '#e11d48', '#881337', '残血队友', { shield: allyGotShield, flag: '#2563eb' });
      this.drawTank(ctx, 412, 68, 1.85, '#dc2626', '#7f1d1d', '追击敌坦', { flag: '#ef4444' });

      // Animated shield transfer arc between t=2.0 and t=2.7
      if (cyc >= 2.0 && cyc <= 2.8) {
        const tp = Math.min(1, (cyc - 2.0) / 0.55);
        ctx.save();
        ctx.strokeStyle = '#0ea5e9';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(242, 130);
        ctx.quadraticCurveTo(320, 72, 372, 178);
        ctx.stroke();
        ctx.restore();
        const bx = (1 - tp) * (1 - tp) * 242 + 2 * (1 - tp) * tp * 320 + tp * tp * 372;
        const by = (1 - tp) * (1 - tp) * 130 + 2 * (1 - tp) * tp * 72 + tp * tp * 178;
        this.drawBullet(ctx, bx, by, 7, '#38bdf8');
        this.drawTag(ctx, 315, 92, '⚡ 隔空秒传护盾!', '#0284c7', '#fff');
      }
      // Enemy bullet hits ally's newly arrived shield safely!
      if (cyc >= 2.6 && cyc <= 4.0) {
        const bp = Math.min(1, (cyc - 2.6) / 0.8);
        this.drawBullet(ctx, 405 + (378 - 405) * bp, 84 + (160 - 84) * bp, 4.5, '#191914');
        if (cyc >= 3.4) this.drawTag(ctx, 365, 220, '护盾挡下致命一枪 ✅', '#166534', '#fff');
      }
      return 'Carbon H 凭 hasTankCorridor 丝滑穿窄门零蹭角，抢到护盾后瞬间隔空传给前线无盾队友挡下致命弹！';
    }

    sceneCpaDodge(ctx, W, H) {
      const cyc = this.t % 4.2;
      const p = Math.min(1, cyc / 2.6);
      this.drawTag(ctx, 138, 22, '⚡ 连续时间 relCPA2 极限擦弹闪避', '#881337', '#fff');
      // Enemy shoots fast horizontal bullet
      const bx0 = 86, by0 = 132;
      const bx = bx0 + 340 * p;
      this.drawTank(ctx, 64, by0, 0, '#dc2626', '#7f1d1d', '敌坦');
      // Bullet line
      ctx.save();
      ctx.strokeStyle = 'rgba(220,38,38,0.4)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(bx0, by0); ctx.lineTo(430, by0); ctx.stroke();
      ctx.restore();

      // Neon calculates perpendicular dodge to slide just outside kill radius (22px)!
      const dodgeY = 132 + Math.min(1, cyc / 1.1) * 34;
      this.drawTank(ctx, 290, dodgeY, Math.PI + 0.15, '#e11d48', '#881337', 'Neon');
      this.drawArrow(ctx, 290, 132, 290, 166, '#16a34a', false);

      // Highlight CPA minimum distance gap when bullet passes x=290
      ctx.save();
      ctx.strokeStyle = '#16a34a';
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.arc(290, dodgeY, 17, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      this.drawBullet(ctx, bx, by0, 4.8, '#191914');

      if (cyc > 1.75) {
        this.drawTag(ctx, 290, 96, '最小擦肩距 d_min > R_kill · 完美擦弹！', '#166534', '#fff');
      } else {
        this.drawTag(ctx, 290, 206, 'relCPA2 算出切线逃逸向量', '#0c4a6e', '#fff');
      }
      return 'relCPA2 通过一次微积分求导算出子弹最小擦肩距，Neon 只横移刚好躲开必杀半径的最小位移，无缝衔接反打！';
    }

    sceneShieldTiming(ctx, W, H) {
      const cyc = this.t % 5.0;
      this.drawTag(ctx, 146, 22, '🔥 破盾 0.36s 控枪节奏 (卡死 0.32s 无敌帧)', '#991b1b', '#fff');
      this.drawTank(ctx, 84, 134, 0, '#e11d48', '#881337', 'Neon ExHIGH');
      const cracked = cyc >= 1.15;
      const invulnEnd = 2.55; // scaled visually for learner clarity (represents 0.32s)
      const killed = cyc >= 3.65;

      this.drawTank(ctx, 356, 134, Math.PI, '#2563eb', '#1e3a8a', '有盾敌坦', {
        shield: !cracked,
        invuln: cracked && cyc < invulnEnd,
        dead: killed
      });

      // Shot #1: breaks shield
      if (cyc < 1.15) {
        const p1 = cyc / 1.15;
        this.drawBullet(ctx, 102 + (338 - 102) * p1, 134, 4.8, '#191914');
        this.drawTag(ctx, 220, 94, '第 1 枪：精准破盾', '#252414', '#fbfab6');
      } else if (cyc < invulnEnd) {
        // Invulnerability bar! Neon holds fire!
        const frac = (cyc - 1.15) / (invulnEnd - 1.15);
        ctx.fillStyle = '#fef3c7';
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(145, 72, 180, 24, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(149, 76, 172 * (1 - frac), 16);
        this.drawTag(ctx, 235, 58, '⏳ 敌方破盾无敌 0.32s · Neon 刻意压枪不浪费弹！', '#b45309', '#fff');
      } else if (!killed) {
        const p2 = (cyc - invulnEnd) / (3.65 - invulnEnd);
        this.drawBullet(ctx, 102 + (350 - 102) * p2, 134, 5, '#dc2626');
        this.drawTag(ctx, 225, 90, '⚡ 0.36s 窗口到！第 2 枪致命补刀！', '#dc2626', '#fff');
      } else {
        this.drawExplosion(ctx, 356, 134, (cyc - 3.65) / 1.1);
        this.drawTag(ctx, 340, 88, '无敌刚结束瞬间 KO ✅', '#166534', '#fff');
      }
      return '普通 AI 连射把子弹全打在 0.32s 破盾无敌帧上；Neon 刻意延迟 0.36s，等无敌消失瞬间精准第二枪带走！';
    }

    sceneSelfCalibration(ctx, W, H) {
      const cyc = this.t % 4.6;
      this.drawTag(ctx, 146, 22, '💎 Sonnet 独创：5 行转向动力学在线自校准', '#92400e', '#fff');
      this.drawTank(ctx, 368, 128, Math.PI, '#dc2626', '#7f1d1d', '目标敌坦');
      let ang = -0.8;
      if (cyc < 1.3) {
        // Test phase: sends turn=+1, observes angle moving opposite (-)!
        ang = -0.8 - (cyc / 1.3) * 0.55;
        this.drawTag(ctx, 170, 68, '第 1 帧观测：下发 turn=+1 → Δangle < 0 (反了!)', '#b45309', '#fff');
      } else if (cyc < 2.2) {
        ang = -1.35;
        this.drawTag(ctx, 195, 68, '🔧 触发自校准：自动翻转 M.ts = -1！', '#2563eb', '#fff');
      } else {
        const p = Math.min(1, (cyc - 2.2) / 1.2);
        ang = -1.35 + (0 - -1.35) * p;
        this.drawTag(ctx, 195, 68, '✅ 校准锁定：炮口精准转向敌坦！', '#166534', '#fff');
      }
      this.drawTank(ctx, 118, 128, ang, '#d97706', '#78350f', 'Sonnet (439行)');
      if (cyc >= 3.4) {
        const bp = Math.min(1, (cyc - 3.4) / 0.8);
        this.drawBullet(ctx, 136 + (355 - 136) * bp, 128, 4.6, '#16a34a');
      }
      return 'Sonnet 仅用 5 行代码实现“控制理论在线系统辨识”：发现转向与预期反向，1 帧自动翻转符号锁死目标！';
    }

    sceneFirstHitSafety(ctx, W, H) {
      const cyc = this.t % 4.4;
      this.drawTag(ctx, 140, 22, '🎯 首碰顺序安全审计 (先碰队友立刻熔断)', '#1f3d6e', '#fff');
      const allyY = 58 + Math.sin(cyc * 1.45) * 68 + 66;
      const blocked = Math.abs(allyY - 134) < 25;

      this.drawTank(ctx, 74, 134, 0, '#3b6ab0', '#1f3d6e', '射手', { flag: '#ef4444' });
      this.drawTank(ctx, 218, allyY, Math.PI / 2, '#984c9b', '#562258', '横穿队友', { flag: '#ef4444' });
      this.drawTank(ctx, 378, 134, Math.PI, '#0284c7', '#0c4a6e', '敌坦', { flag: '#2563eb' });

      ctx.save();
      ctx.strokeStyle = blocked ? '#dc2626' : '#16a34a';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(94, 134);
      ctx.lineTo(blocked ? 218 : 362, 134);
      ctx.stroke();
      ctx.restore();

      if (blocked) {
        this.drawTag(ctx, 222, 62, '🚫 首碰 = 队友 (d_ally < d_enemy) · 熔断禁射！', '#dc2626', '#fff');
      } else {
        this.drawTag(ctx, 232, 62, '✅ 队友让开射界 · 首碰 = 敌人 → 安全开火！', '#166534', '#fff');
        const bp = (cyc * 1.8) % 1;
        this.drawBullet(ctx, 98 + (362 - 98) * bp, 134, 4.5, '#16a34a');
      }
      return '沿射线按距离排序找“第一个碰撞对象”：队友横穿枪口瞬间熔断禁射，让开后立刻开火——零误伤也不耽误输出！';
    }

    sceneUtilityLifeValue(ctx, W, H) {
      const cyc = this.t % 4.6;
      this.drawTag(ctx, 146, 22, '🧠 一条命价值模型：独苗绝不 1换1 拿 0 分！', '#166534', '#fff');
      this.drawWall(ctx, 228, 72, 228, 178);
      // Solo ally kites around center pillar instead of charging head-on
      const a = cyc * 1.1;
      const mx = 148 + Math.cos(a) * 34;
      const my = 128 + Math.sin(a) * 44;
      const ex = 328 - Math.min(1, cyc / 2.2) * 35;
      this.drawTank(ctx, mx, my, Math.atan2(128 - my, 290 - mx), '#529327', '#2c5711', '独苗 hy4', { flag: '#2563eb' });
      this.drawTank(ctx, ex, 128, Math.PI, '#dc2626', '#7f1d1d', '敌方独苗', { flag: '#ef4444' });

      // Live math HUD card
      ctx.fillStyle = 'rgba(37,36,20,0.92)';
      ctx.beginPath(); ctx.roundRect(124, H - 56, 232, 42, 8); ctx.fill();
      ctx.fillStyle = '#fbfab6';
      ctx.font = '800 11px "Inter","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('vAlly=100 vs vEnemy=100 → 1换1=平局0分 ❌', 240, H - 40);
      ctx.fillStyle = '#4ade80';
      ctx.fillText('绕柱拉扯风筝 · 活到最后赢 +1 分 ✅', 240, H - 23);
      return 'vAlly = 100/我方人数：变为独苗时自身生命价值=100，数学上自然拒绝同归于尽，转入绕掩体拉扯单杀！';
    }

    sceneScalePitfall(ctx, W, H) {
      const cyc = this.t % 4.2;
      const midX = W / 2;
      ctx.strokeStyle = 'rgba(59,57,30,0.3)';
      ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(midX, 8); ctx.lineTo(midX, H - 8); ctx.stroke();
      ctx.setLineDash([]);

      // Left: Wrong scale (threatLevel = 18 > 0.7 => false panic!)
      this.drawTag(ctx, midX / 2, 22, '❌ 量纲踩坑：把 0~250 当 0~1', '#991b1b', '#fff');
      this.drawTank(ctx, 84, 134, Math.sin(cyc * 5) * 0.6, '#df3c26', '#8d1e10', '误判AI', { flag: '#2563eb' });
      this.drawTag(ctx, midX / 2, 74, 'threatLevel = 18 > 0.7 !', '#dc2626', '#fff');
      this.drawTag(ctx, midX / 2, 188, '以为自己濒死 → 扣盾不传/原地犹豫', '#7f1d1d', '#fee2e2');

      // Right: Normalized n01(18) = 0.18 => calm shield pass & fire!
      this.drawTag(ctx, midX + midX / 2, 22, '✅ 加 1 行 n01()：精准归一化', '#166534', '#fff');
      this.drawTank(ctx, midX + 68, 134, 0, '#529327', '#2c5711', 'hy4', { shield: true, flag: '#2563eb' });
      this.drawTank(ctx, midX + 178, 134, 0, '#3b6ab0', '#1f3d6e', '队友', { shield: cyc > 1.6, flag: '#2563eb' });
      this.drawTag(ctx, midX + midX / 2, 74, 'n01(18) = 0.18 (安全!)', '#166534', '#fff');
      if (cyc >= 0.8 && cyc <= 2.2) {
        this.drawArrow(ctx, midX + 86, 124, midX + 160, 124, '#0ea5e9', true);
      }
      this.drawTag(ctx, midX + midX / 2, 188, '冷静秒传护盾 + 协同集火 ✅', '#14532d', '#dcfce7');
      return '真实源码踩坑对比：同样收到 threatLevel=18，未归一化会误判濒死扣盾犹豫；加 1 行 n01() 立刻冷静传盾破局！';
    }

    scenePincerRadio(ctx, W, H) {
      const cyc = this.t % 5.0;
      this.drawTag(ctx, 148, 22, '📡 队内加密电台：PROPOSE → ACCEPT 反侧夹击', '#991b1b', '#fff');
      // Enemy in center
      const killed = cyc > 3.8;
      this.drawTank(ctx, 250, 134, 0.3, '#0284c7', '#0c4a6e', '敌坦(听不见🔒)', { flag: '#2563eb', dead: killed });

      // Red Ally A on left, Red Ally B swings to exact 180° opposite flank on right!
      const p = Math.min(1, Math.max(0, (cyc - 1.2) / 1.8));
      const bx = 135 + (366 - 135) * p;
      const by = 204 + (134 - 204) * p - Math.sin(p * Math.PI) * 58;
      this.drawTank(ctx, 118, 134, 0, '#db2777', '#831843', '红队 A', { flag: '#ef4444' });
      this.drawTank(ctx, bx, by, Math.atan2(134 - by, 250 - bx), '#374151', '#111827', '红队 B', { flag: '#ef4444' });

      // Encrypted radio dashed link between A and B
      ctx.save();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(118, 134); ctx.lineTo(bx, by); ctx.stroke();
      ctx.restore();

      if (cyc < 1.3) {
        this.drawTag(ctx, 135, 86, '📡 PROPOSE: 两路夹击(84分)', '#991b1b', '#fff');
      } else if (cyc < 3.0) {
        this.drawTag(ctx, bx, by - 48, '✓ ACCEPT: 我绕 180° 反侧！', '#166534', '#fff');
      } else if (!killed) {
        const bp = (cyc - 3.0) / 0.8;
        this.drawBullet(ctx, 136 + (242 - 136) * bp, 134, 4.5, '#ef4444');
        this.drawBullet(ctx, 348 + (258 - 348) * bp, 134, 4.5, '#ef4444');
        this.drawTag(ctx, 250, 74, '⚡ 180° 交叉火力合围！', '#dc2626', '#fff');
      } else {
        this.drawExplosion(ctx, 250, 134, (cyc - 3.8) / 1.0);
        this.drawTag(ctx, 250, 74, '夹击瞬杀！敌方完全无法窃听电台 ✅', '#166534', '#fff');
      }
      return '加密频道按 teamId 物理隔离：红队 A 提议夹击 → B 同意并绕到敌坦 180° 反侧形成交叉火力，蓝队全程零感知！';
    }

    sceneShieldPromise(ctx, W, H) {
      const cyc = this.t % 4.8;
      this.drawTag(ctx, 148, 22, '🔮 意图预判：看穿持盾队友抢盾 → 提前激进前压', '#562258', '#fff');
      const allyX = 76 + Math.min(1, cyc / 2.0) * 100;
      const gotShield = cyc >= 2.2;
      // Shield crate
      if (cyc < 2.0) {
        ctx.fillStyle = '#0ea5e9';
        ctx.beginPath(); ctx.roundRect(168, 178, 22, 22, 5); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = '900 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('D', 179, 189);
      }
      this.drawTank(ctx, allyX, 189, 0, '#0284c7', '#0c4a6e', '持盾队友', { shield: true, flag: '#ef4444' });
      if (cyc < 2.0) this.drawArrow(ctx, allyX + 16, 189, 165, 189, '#0ea5e9', true);

      // Step 5 detects velocity dot > 0 and aggressively advances!
      const sx = 200 + Math.min(1, cyc / 2.6) * 90;
      const enemyDead = cyc >= 3.7;
      this.drawTank(ctx, sx, 94, 0, '#984c9b', '#562258', 'step 5', { shield: gotShield, flag: '#ef4444' });
      this.drawTank(ctx, 396, 94, Math.PI, '#2563eb', '#1e3a8a', '敌坦', { flag: '#2563eb', dead: enemyDead });

      if (cyc < 2.0) {
        this.drawTag(ctx, 236, 48, '⚡ 检测到队友冲向盾箱(dot>0) · 提前激进前压！', '#6b21a8', '#fff');
      } else if (cyc < 2.5) {
        this.drawArrow(ctx, 176, 178, sx, 108, '#38bdf8', true);
        this.drawTag(ctx, 236, 48, '🛡️ 护盾隔空送达！硬抗反打！', '#0284c7', '#fff');
      } else if (!enemyDead) {
        const bp = (cyc - 2.5) / 1.2;
        this.drawBullet(ctx, sx + 18 + (388 - sx - 18) * bp, 94, 4.8, '#dc2626');
      } else {
        this.drawExplosion(ctx, 396, 94, (cyc - 3.7) / 1.0);
        this.drawTag(ctx, 340, 48, '预判节奏领先 1.5 秒拿下击杀 ✅', '#166534', '#fff');
      }
      return '不需要等护盾落地：通过点积 dot > 0 看穿满盾队友在替自己抢盾，提前压进射程，接盾瞬间完成反杀！';
    }

    sceneDualFreqBudget(ctx, W, H) {
      const cyc = this.t % 4.0;
      this.drawTag(ctx, 148, 22, '⏱️ 双频引擎架构：60Hz 反射躲弹 + 0.12s 战略规划', '#115e59', '#fff');
      // Fast 60Hz dodging tank weaving two bullets
      const ty = 132 + Math.sin(cyc * 4.2) * 34;
      this.drawTank(ctx, 240, ty, Math.cos(cyc * 4.2) * 0.25, '#0d9488', '#115e59', '双频引擎AI');
      const b1x = (cyc * 180) % W;
      const b2x = W - ((cyc * 160 + 180) % W);
      this.drawBullet(ctx, b1x, 102, 4.5, '#dc2626');
      this.drawBullet(ctx, b2x, 162, 4.5, '#dc2626');

      // Dual radar ring pulsing every 0.8s (representing 0.12s strategic tick)
      const pulse = (cyc % 0.8) / 0.8;
      ctx.save();
      ctx.strokeStyle = `rgba(13, 148, 136, ${1 - pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(240, ty, 20 + pulse * 68, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();

      // HUD cards
      this.drawTag(ctx, 118, H - 30, '⚡ 反射层 60Hz：每 16ms 躲弹', '#dc2626', '#fff');
      this.drawTag(ctx, 344, H - 30, '🧠 战略层 8Hz：每 120ms 重规划', '#0f766e', '#fff');
      return '快慢双频分离 + 射线/寻路缓存：高频层专管微操躲弹零延迟，低频层管大局规划，单帧 CPU 压到 0.4ms！';
    }

    sceneNavShortcutMissile(ctx, W, H) {
      const cyc = this.t % 4.6;
      this.drawTag(ctx, 146, 22, '✂️ navLos 实体拉直抄近路 + 导弹轨迹特判', '#8e560b', '#fff');
      this.drawWall(ctx, 235, 110, 235, 220);
      // Old jagged BFS path
      ctx.save();
      ctx.strokeStyle = 'rgba(107,114,128,0.55)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(76, 178); ctx.lineTo(156, 178); ctx.lineTo(156, 76); ctx.lineTo(380, 76);
      ctx.stroke();
      ctx.restore();
      this.drawTag(ctx, 142, 204, '普通 BFS 锯齿折线 ❌', '#6b7280', '#fff');

      // Smoothed navLos diagonal shortcut!
      ctx.save();
      ctx.strokeStyle = '#16a34a';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(76, 178); ctx.lineTo(200, 76); ctx.lineTo(380, 76); ctx.stroke();
      ctx.restore();
      this.drawTag(ctx, 198, 52, 'navLos 实体净空拉直抄近路 ✅', '#166534', '#fff');

      const p = Math.min(1, cyc / 3.4);
      let tx, ty, ta;
      if (p < 0.48) {
        const k = p / 0.48;
        tx = 76 + (200 - 76) * k; ty = 178 + (76 - 178) * k; ta = Math.atan2(76 - 178, 200 - 76);
      } else {
        const k = (p - 0.48) / 0.52;
        tx = 200 + (380 - 200) * k; ty = 76; ta = 0;
      }
      this.drawTank(ctx, tx, ty, ta, '#e59322', '#8e560b', 'kimi 3.1 p');
      return '普通 BFS 路点必须沿着格子中心走直角锯齿；navLos 验证实体净空后直接拉直斜切，抢道具与转场提速 30%！';
    }

    sceneExposureHeatmap(ctx, W, H) {
      const cyc = this.t % 4.4;
      this.drawTag(ctx, 144, 22, '🌡️ 地形暴露度热图 / 势场选点：避开火力靶心', '#4c1d95', '#fff');
      this.drawWall(ctx, 210, 118, 210, 215);
      // Red danger cone from enemy turret
      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
      ctx.beginPath();
      ctx.moveTo(395, 118);
      ctx.lineTo(135, 42);
      ctx.lineTo(135, 194);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // Safe green cover zone behind wall
      ctx.save();
      ctx.fillStyle = 'rgba(22, 163, 74, 0.22)';
      ctx.beginPath(); ctx.roundRect(108, 134, 92, 76, 10); ctx.fill();
      ctx.restore();
      this.drawTag(ctx, 286, 86, '高暴露火线区 (-58分)', '#dc2626', '#fff');
      this.drawTag(ctx, 148, 224, '低暴露掩体区 ✅', '#166534', '#fff');

      const p = Math.min(1, cyc / 2.2);
      const ty = 92 + (172 - 92) * p;
      this.drawTank(ctx, 152, ty, Math.PI / 2, '#7c3aed', '#4c1d95', '控图AI');
      this.drawTank(ctx, 395, 118, Math.PI, '#dc2626', '#7f1d1d', '激光敌坦');
      return '不用等敌人开枪：通过炮口锥形暴露度与墙体距离场提前识别“死亡十字路口”，主动滑入掩体安全区！';
    }

    sceneTrackCloudMuzzle(ctx, W, H) {
      const cyc = this.t % 4.4;
      this.drawTag(ctx, 144, 22, '☁️ 0.84s 弹道点云 + 炮口贴墙/反弹自杀禁射门', '#1e3a8a', '#fff');
      this.drawWall(ctx, 268, 42, 268, 212);

      // Show point-blank wall danger turning into safe angled bank shot
      const safeAngle = cyc > 2.2;
      const ang = safeAngle ? -0.46 : 0.02;
      this.drawTank(ctx, 222, 146, ang, '#3b6ab0', '#1f3d6e', '安全门AI');
      this.drawTank(ctx, 126, 62, 0.3, '#dc2626', '#7f1d1d', '敌坦', { dead: cyc > 3.7 });

      if (!safeAngle) {
        // Point-blank rebound back onto self!
        ctx.save();
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(240, 146); ctx.lineTo(264, 146); ctx.lineTo(212, 150); ctx.stroke();
        ctx.restore();
        this.drawTag(ctx, 165, 198, '🚫 贴墙直弹会回杀自己 → 禁射！', '#dc2626', '#fff');
      } else {
        // Clean angled bank shot hitting enemy!
        ctx.save();
        ctx.strokeStyle = '#16a34a';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(238, 138); ctx.lineTo(264, 125); ctx.lineTo(126, 62); ctx.stroke();
        ctx.restore();
        const bp = Math.min(1, (cyc - 2.2) / 1.5);
        if (bp < 0.25) {
          const k = bp / 0.25;
          this.drawBullet(ctx, 238 + (264 - 238) * k, 138 + (125 - 138) * k, 4.5, '#16a34a');
        } else if (cyc <= 3.7) {
          const k = (bp - 0.25) / 0.75;
          this.drawBullet(ctx, 264 + (126 - 264) * k, 125 + (62 - 125) * k, 4.5, '#16a34a');
        } else {
          this.drawExplosion(ctx, 126, 62, (cyc - 3.7) / 0.7);
        }
        this.drawTag(ctx, 172, 198, '✅ 转向找安全反射角 → 零自杀反弹击杀！', '#166534', '#fff');
      }
      return '发射前先验炮口净空与 2~4 跳反弹折线：会回穿自己立刻禁射，转出安全反射角瞬间一发弹墙反杀！';
    }

    sceneWhyShortBeatsLong(ctx, W, H) {
      const cyc = this.t % 4.6;
      const midX = W / 2;
      ctx.strokeStyle = 'rgba(59,57,30,0.3)';
      ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(midX, 8); ctx.lineTo(midX, H - 8); ctx.stroke();
      ctx.setLineDash([]);

      this.drawTag(ctx, midX / 2, 22, '🐢 过度严苛门禁 (1693行犹豫错失)', '#991b1b', '#fff');
      this.drawTank(ctx, 64, 134, 0, '#db2777', '#831843', '保守长代码', { flag: '#ef4444' });
      this.drawTank(ctx, 178, 134, Math.PI, '#0284c7', '#0c4a6e', '残血敌', { flag: '#2563eb' });
      this.drawTag(ctx, midX / 2, 82, '散弹边缘擦远处队友 → 否决开火 ❌', '#dc2626', '#fff');
      this.drawTag(ctx, midX / 2, 194, '等待“完美机会”反被对手先手破盾', '#7f1d1d', '#fee2e2');

      this.drawTag(ctx, midX + midX / 2, 22, '⚡ 精炼果断首碰门 (439行 Sonnet)', '#166534', '#fff');
      const dead = cyc > 2.2;
      this.drawTank(ctx, midX + 64, 134, 0, '#d97706', '#78350f', 'Sonnet', { flag: '#ef4444' });
      this.drawTank(ctx, midX + 178, 134, Math.PI, '#0284c7', '#0c4a6e', '残血敌', { flag: '#2563eb', dead });
      if (!dead) {
        const bp = Math.min(1, cyc / 2.2);
        this.drawBullet(ctx, midX + 82 + (96) * bp, 134, 4.5, '#16a34a');
      } else {
        this.drawExplosion(ctx, midX + 178, 134, (cyc - 2.2) / 1.2);
        this.drawTag(ctx, midX + midX / 2, 82, '确认首碰敌人 → 瞬间终结 ✅', '#166534', '#fff');
      }
      this.drawTag(ctx, midX + midX / 2, 194, '代码精炼 ≠ 能力弱，抓住窗口才是王道', '#14532d', '#dcfce7');
      return '核心启示：写 1693 行并不自动变强！过度保守的层层门禁会错失击杀窗口，反而不如 439 行精准果断的策略！';
    }

    sceneBankShotBaseline(ctx, W, H) {
      const cyc = this.t % 4.6;
      this.drawTag(ctx, 146, 22, '🪞 平面镜精确弹墙 vs 粗角度盲扫', '#252414', '#fbfab6');
      this.drawWall(ctx, 30, 56, W - 30, 56);
      this.drawWall(ctx, 236, 108, 236, 220);

      // Virtual mirror image of enemy above top wall!
      ctx.save();
      ctx.globalAlpha = 0.45;
      this.drawTank(ctx, 366, 10, Math.PI, '#dc2626', '#7f1d1d', '');
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = 'rgba(139,92,246,0.55)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(366, 16); ctx.lineTo(366, 152); ctx.stroke();
      ctx.restore();

      const dead = cyc > 3.1;
      this.drawTank(ctx, 98, 164, -0.58, '#529327', '#2c5711', '弹墙狙击手');
      this.drawTank(ctx, 366, 152, Math.PI, '#dc2626', '#7f1d1d', '掩体后敌坦', { dead });

      // Bounce trajectory hitting top wall at x=240, y=59
      ctx.save();
      ctx.strokeStyle = '#16a34a';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([5, 3]);
      ctx.beginPath(); ctx.moveTo(114, 154); ctx.lineTo(240, 60); ctx.lineTo(366, 152); ctx.stroke();
      ctx.restore();

      if (!dead) {
        const bp = Math.min(1, cyc / 3.1);
        if (bp < 0.5) {
          const k = bp / 0.5;
          this.drawBullet(ctx, 114 + (240 - 114) * k, 154 + (60 - 154) * k, 4.5, '#16a34a');
        } else {
          const k = (bp - 0.5) / 0.5;
          this.drawBullet(ctx, 240 + (366 - 240) * k, 60 + (152 - 60) * k, 4.5, '#16a34a');
        }
      } else {
        this.drawExplosion(ctx, 366, 152, (cyc - 3.1) / 1.1);
        this.drawTag(ctx, 342, 108, '隔墙反弹击杀 ✅', '#166534', '#fff');
      }
      return '隔墙无直线视野时：将敌坦关于墙面做“平面镜对称”，朝镜像点开火即可隔山打牛！';
    }

    sceneRadioIsolationArch(ctx, W, H) {
      const cyc = this.t % 4.6;
      // Left isolated room (team_1) vs Right isolated room (team_2) separated by Engine Firewall!
      const midX = W / 2;
      ctx.fillStyle = 'rgba(239,68,68,0.08)';
      ctx.fillRect(10, 38, midX - 24, H - 56);
      ctx.fillStyle = 'rgba(37,99,235,0.08)';
      ctx.fillRect(midX + 14, 38, midX - 24, H - 56);

      // Center Engine Firewall
      ctx.fillStyle = '#252414';
      ctx.fillRect(midX - 10, 34, 20, H - 48);
      ctx.save();
      ctx.translate(midX, H / 2 + 6);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = '#fbfab6';
      ctx.font = '800 10px "Inter","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🔒 引擎内存物理隔离防火墙', 0, 4);
      ctx.restore();

      this.drawTag(ctx, midX / 2 - 6, 22, '频道 teamRadios["team_1"]', '#991b1b', '#fff');
      this.drawTag(ctx, midX + midX / 2 + 6, 22, '频道 teamRadios["team_2"]', '#1e40af', '#fff');

      this.drawTank(ctx, 64, 118, 0, '#dc2626', '#7f1d1d', '红坦A', { flag: '#ef4444' });
      this.drawTank(ctx, 174, 174, Math.PI, '#984c9b', '#562258', '红坦B', { flag: '#ef4444' });
      this.drawTank(ctx, midX + 66, 118, 0, '#2563eb', '#1e3a8a', '蓝坦C', { flag: '#2563eb' });
      this.drawTank(ctx, midX + 176, 174, Math.PI, '#0d9488', '#115e59', '蓝坦D', { flag: '#2563eb' });

      const p = (cyc % 2.2) / 2.2;
      // Red packet traveling inside team_1
      this.drawArrow(ctx, 78, 126, 160, 166, '#ef4444', true);
      this.drawBullet(ctx, 78 + (160 - 78) * p, 126 + (166 - 126) * p, 5, '#ef4444');
      // Blue packet traveling inside team_2
      this.drawArrow(ctx, midX + 80, 126, midX + 162, 166, '#2563eb', true);
      this.drawBullet(ctx, midX + 80 + (82) * p, 126 + (40) * p, 5, '#2563eb');

      // Cross-team spy attempt blocked at firewall!
      const sp = Math.min(1, (cyc % 2.3) / 1.1);
      const sx = 86 + (midX - 18 - 86) * sp;
      this.drawBullet(ctx, sx, 76, 4.2, '#f59e0b');
      if (sp > 0.85) {
        this.drawTag(ctx, midX, 68, '🚫 跨队发信/窃听直接丢弃!', '#d97706', '#fff');
      }
      this.drawTag(ctx, midX / 2 - 6, H - 24, '权威签发 fromId+seq · 0.16s防刷屏', '#7f1d1d', '#fee2e2');
      this.drawTag(ctx, midX + midX / 2 + 6, H - 24, '白名单投递 · 敌队完全零可见', '#1e3a8a', '#dbeafe');
      return '引擎为每支联盟分配独立队内频道 + 权威签发身份 + 白名单过滤，物理断绝跨队窃听与身份伪造！';
    }
  }

  // =========================================================================
  // 3. Academy Classroom Controller (Renders inside #codexModal)
  // =========================================================================
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function stars(n) {
    return '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));
  }

  function getLiveCodeForLesson(lesson) {
    if (!TA.Suites) return '';
    const suite = TA.Suites.getById(lesson.suiteId);
    if (!suite) return '';
    const comp = suite.competitors.find((c) => c.id === lesson.tankId || c.name === lesson.name);
    return comp && comp.code ? comp.code : '';
  }

  const Academy = {
    lessons: LESSONS,
    activeKey: LESSONS[0].key,
    activeSection: 'radio',
    activeHighlightIdx: 0,
    player: null,
    archPlayer: null,
    uiRef: null,

    mount(uiRef) {
      this.uiRef = uiRef;
      this.renderClassroomTab();
      this.renderCompareTab();
      this.renderGuideTab();
    },

    onModalOpen(tabName) {
      if (tabName === 'classroom' || tabName === 'deepdive') {
        if (this.player) this.player.start();
        if (this.archPlayer) this.archPlayer.stop();
      } else if (tabName === 'guide' || tabName === 'arch') {
        if (this.player) this.player.stop();
        if (this.archPlayer) this.archPlayer.start();
      } else {
        if (this.player) this.player.stop();
        if (this.archPlayer) this.archPlayer.stop();
      }
    },

    onModalClose() {
      if (this.player) this.player.stop();
      if (this.archPlayer) this.archPlayer.stop();
    },

    selectLesson(key, highlightIdx = 0, section = null) {
      const lesson = LESSONS.find((l) => l.key === key) || LESSONS[0];
      this.activeKey = lesson.key;
      if (section === 'radio' || section === 'pure') {
        this.activeSection = section;
      } else {
        this.activeSection = lesson.radio7v7 ? 'radio' : 'pure';
      }
      this.activeHighlightIdx = Math.max(0, Math.min(lesson.highlights.length - 1, highlightIdx));
      this.updateClassroomDetail();
    },

    renderClassroomTab() {
      const container = document.getElementById('codexTabDeepdive');
      if (!container) return;

      const radioLessons = LESSONS.filter((l) => !!l.radio7v7);
      const pureLessons = LESSONS.filter((l) => l.group === 'pure');

      const buildNavItem = (l, section) => {
        const tierCls = l.tier === 'S+' ? 'tier-sp' : l.tier === 'S' ? 'tier-s' : l.tier === 'A+' ? 'tier-ap' : 'tier-a';
        const isActive = l.key === this.activeKey && section === this.activeSection;
        const metaText =
          section === 'radio' && l.radio7v7
            ? `${l.radio7v7.flag}${l.radio7v7.team} · ${l.highlights[0].badge}`
            : `${l.highlights[0].badge}${l.radio7v7 ? ' · 兼7v7' : ''}`;
        return `
          <button type="button" class="acad-nav-item ${isActive ? 'active' : ''}" data-acad-key="${l.key}" data-acad-section="${section}">
            <div class="acad-nav-top">
              <span class="acad-nav-name">${escapeHtml(l.name)}</span>
              <span class="acad-tier ${tierCls}">${l.tier}</span>
            </div>
            <div class="acad-nav-meta">${escapeHtml(metaText)}</div>
          </button>
        `;
      };

      container.innerHTML = `
        <div class="acad-layout">
          <aside class="acad-sidebar">
            <div class="acad-side-head">
              <strong>🎓 全部 21 份源码精讲</strong>
              <span>7v7 通信(${radioLessons.length}坦) + 诸神(${pureLessons.length}坦) · 6 坦双栖</span>
            </div>
            <div class="acad-side-group-title">📡 通信协同联盟 7v7 (${radioLessons.length} 坦)</div>
            <div class="acad-side-list">${radioLessons.map((l) => buildNavItem(l, 'radio')).join('')}</div>
            <div class="acad-side-group-title">⚔ 诸神纯组队 & 混战 (${pureLessons.length} 坦)</div>
            <div class="acad-side-list">${pureLessons.map((l) => buildNavItem(l, 'pure')).join('')}</div>
          </aside>

          <section class="acad-main">
            <div class="acad-hero" id="acadHero"></div>
            <div class="acad-stage-row">
              <div class="acad-demo-box">
                <div class="acad-demo-top">
                  <span class="acad-demo-label">🎬 双坦效果实时动画演示</span>
                  <div class="acad-demo-ctrls">
                    <button type="button" class="acad-mini-btn" id="btnAcadPlayPause">⏸ 暂停</button>
                    <button type="button" class="acad-mini-btn" id="btnAcadSlow">🐢 0.5x慢放</button>
                    <button type="button" class="acad-mini-btn" id="btnAcadReplay">↺ 重播</button>
                  </div>
                </div>
                <canvas id="acadDemoCanvas" width="480" height="252" class="acad-demo-canvas"></canvas>
                <div id="acadDemoCaption" class="acad-demo-caption"></div>
              </div>

              <div class="acad-diagnosis-box" id="acadDiagnosis"></div>
            </div>

            <div class="acad-highlights-bar" id="acadHighlightsBar"></div>
            <div class="acad-code-workbench" id="acadCodeWorkbench"></div>
          </section>
        </div>
      `;

      const canvas = document.getElementById('acadDemoCanvas');
      const caption = document.getElementById('acadDemoCaption');
      if (this.player) this.player.stop();
      this.player = new MiniDemoPlayer(canvas, caption);

      container.querySelectorAll('[data-acad-key]').forEach((btn) => {
        btn.addEventListener('click', () => this.selectLesson(btn.dataset.acadKey, 0, btn.dataset.acadSection));
      });

      const btnPP = document.getElementById('btnAcadPlayPause');
      const btnSlow = document.getElementById('btnAcadSlow');
      const btnReplay = document.getElementById('btnAcadReplay');

      btnPP.addEventListener('click', () => {
        this.player.paused = !this.player.paused;
        btnPP.textContent = this.player.paused ? '▶ 播放' : '⏸ 暂停';
      });
      btnSlow.addEventListener('click', () => {
        this.player.slowMo = !this.player.slowMo;
        btnSlow.classList.toggle('active', this.player.slowMo);
        btnSlow.textContent = this.player.slowMo ? '⚡ 切回原速' : '🐢 0.5x慢放';
      });
      btnReplay.addEventListener('click', () => {
        this.player.restart();
        btnPP.textContent = '⏸ 暂停';
      });

      this.updateClassroomDetail();
    },

    updateClassroomDetail() {
      const lesson = LESSONS.find((l) => l.key === this.activeKey) || LESSONS[0];
      const hl = lesson.highlights[this.activeHighlightIdx] || lesson.highlights[0];
      const fullCode = getLiveCodeForLesson(lesson);
      const codeLines = fullCode ? fullCode.split(/\r?\n/) : [];
      const totalLines = codeLines.length;
      const inRadioView = this.activeSection === 'radio' && !!lesson.radio7v7;

      // Update sidebar active state (highlight only the clicked section entry)
      document.querySelectorAll('[data-acad-key]').forEach((b) => {
        b.classList.toggle(
          'active',
          b.dataset.acadKey === lesson.key && b.dataset.acadSection === this.activeSection
        );
      });

      // 1. Hero header
      const heroEl = document.getElementById('acadHero');
      if (heroEl) {
        const ghUrl = `${GH_REPO}${lesson.file}#L${hl.startLine}-L${hl.endLine}`;
        const radioPillHtml = lesson.radio7v7
          ? `<span class="acad-radio-pill">${lesson.radio7v7.flag} 7v7${lesson.radio7v7.team} · ${escapeHtml(lesson.radio7v7.badge)}</span>`
          : '';
        const editBtnText = inRadioView ? '🛠 载入 7v7 战场热改' : '🛠 载入战场热改此 AI';
        heroEl.innerHTML = `
          <div>
            <div class="acad-hero-title-row">
              <span class="acad-hero-name">${escapeHtml(lesson.name)}</span>
              <span class="acad-group-pill">${escapeHtml(lesson.groupLabel)}</span>
              ${radioPillHtml}
              <span class="acad-lines-pill">${totalLines} 行真实 JS</span>
            </div>
            <div class="acad-hero-verdict">${escapeHtml(lesson.verdict)}</div>
          </div>
          <div class="acad-hero-actions">
            <a class="acad-action-link" href="${ghUrl}" target="_blank" rel="noopener noreferrer">🔗 GitHub 直达 L${hl.startLine}-L${hl.endLine}</a>
            <button type="button" class="acad-action-btn" id="btnAcadEditLive">${editBtnText}</button>
          </div>
        `;
        const editBtn = document.getElementById('btnAcadEditLive');
        if (editBtn && this.uiRef) {
          editBtn.addEventListener('click', () => {
            const targetSuiteId = inRadioView ? 'radio_alliance' : lesson.suiteId;
            const targetPoolIndex = inRadioView ? lesson.radio7v7.poolIndex : lesson.poolIndex;
            this.uiRef.closeCodexModal();
            if (this.uiRef.engine.activeSuiteId !== targetSuiteId) {
              this.uiRef.switchSuite(targetSuiteId);
            }
            this.uiRef.openModal(targetPoolIndex);
          });
        }
      }

      // 2. Diagnosis & 5-dim rating box
      const diagEl = document.getElementById('acadDiagnosis');
      if (diagEl) {
        const s = lesson.scores;
        diagEl.innerHTML = `
          <div class="acad-scores-grid">
            <div><span>寻路过弯</span><b>${stars(s.nav)}</b></div>
            <div><span>物理弹道</span><b>${stars(s.physics)}</b></div>
            <div><span>正面进攻</span><b>${stars(s.offense)}</b></div>
            <div><span>团队协作</span><b>${stars(s.teamwork)}</b></div>
            <div><span>帧耗时工程</span><b>${stars(s.perf)}</b></div>
          </div>
          <div class="acad-pros-box">
            <strong>💪 为什么强（核心亮点）：</strong>
            <p>${escapeHtml(lesson.whyStrong)}</p>
          </div>
          <div class="acad-cons-box">
            <strong>🔍 短板与踩坑复盘（为何有时打不过别人）：</strong>
            <p>${escapeHtml(lesson.weakness)}</p>
          </div>
        `;
      }

      // 3. Clickable line-range highlight pills
      const hlBar = document.getElementById('acadHighlightsBar');
      if (hlBar) {
        hlBar.innerHTML =
          `<span class="acad-hl-prefix">📌 点击精选行号，立即看源码与逐行教学批注：</span>` +
          lesson.highlights
            .map(
              (h, idx) => `
              <button type="button" class="acad-hl-pill ${idx === this.activeHighlightIdx ? 'active' : ''}" data-hl-idx="${idx}">
                <span class="acad-hl-range">第 ${h.startLine} ~ ${h.endLine} 行</span>
                <span>${escapeHtml(h.badge)} ${escapeHtml(h.title)}</span>
              </button>
            `
            )
            .join('');
        hlBar.querySelectorAll('[data-hl-idx]').forEach((btn) => {
          btn.addEventListener('click', () => {
            this.activeHighlightIdx = Number(btn.dataset.hlIdx);
            this.updateClassroomDetail();
          });
        });
      }

      // 4. Switch live animation demo!
      if (this.player) {
        this.player.setDemo(hl.demoType);
        this.player.start();
      }

      // 5. Annotated real source code workbench!
      const wb = document.getElementById('acadCodeWorkbench');
      if (wb) {
        const annoMap = {};
        for (const a of hl.annotations || []) {
          annoMap[a.line] = a;
        }
        const start = Math.max(1, hl.startLine);
        const end = Math.min(totalLines, hl.endLine);
        let codeRowsHtml = '';
        for (let ln = start; ln <= end; ln++) {
          const text = codeLines[ln - 1] !== undefined ? codeLines[ln - 1] : '';
          const anno = annoMap[ln];
          codeRowsHtml += `
            <div class="acad-code-line ${anno ? 'has-anno' : ''}">
              <span class="acad-ln">${ln}</span>
              <code class="acad-src">${escapeHtml(text) || ' '}</code>
            </div>
            ${
              anno
                ? `<div class="acad-inline-anno"><span class="acad-anno-tag">💡 L${ln} · ${escapeHtml(anno.tag)}</span><span>${escapeHtml(anno.text)}</span></div>`
                : ''
            }
          `;
        }

        const annoCardsHtml = (hl.annotations || [])
          .map(
            (a) => `
            <div class="acad-note-card">
              <div class="acad-note-head">
                <span class="acad-note-line">第 ${a.line} 行</span>
                <span class="acad-note-tag">${escapeHtml(a.tag)}</span>
              </div>
              <div class="acad-note-body">${escapeHtml(a.text)}</div>
            </div>
          `
          )
          .join('');

        wb.innerHTML = `
          <div class="acad-effect-banner">
            <strong>✨ 第 ${start} ~ ${end} 行达成的实战效果：</strong>${escapeHtml(hl.effect)}
          </div>
          <div class="acad-wb-split">
            <div class="acad-code-panel">
              <div class="acad-code-panel-head">
                <span>📄 ${escapeHtml(lesson.file)} (第 ${start} ~ ${end} 行真实源码)</span>
                <span class="acad-code-hint">高亮行附逐行大白话教学批注</span>
              </div>
              <div class="acad-code-scroll">${codeRowsHtml}</div>
            </div>
            <div class="acad-notes-panel">
              <div class="acad-notes-head">📝 老师逐行精讲笔记</div>
              ${annoCardsHtml}
            </div>
          </div>
        `;
      }
    },

    // =========================================================================
    // 4. Tab #2: Why 1,600 Lines Sometimes Lose to 439~940 Lines?
    // =========================================================================
    renderCompareTab() {
      const el = document.getElementById('codexTabCompare');
      if (!el) return;
      el.innerHTML = `
        <div class="codex-bench-banner">
          <div>
            <div class="codex-bench-title">⚖️ 核心课题：为什么有些 AI 写了 1600+ 行却打不过 439~940 行的算法？</div>
            <div class="codex-bench-sub">翻完 21 份源码 + 跑完 50+ 局 7v7 / 5v8 / 13P 无头基准后，我们总结出 4 条直接决定算法天花板的底层铁律（点击任意案例立刻跳回源码教室看动画和批注）：</div>
          </div>
          <button type="button" class="codex-bench-cta" data-codex-launch="radio_alliance">▶ 立刻去 7v7 验证</button>
        </div>

        <div class="deepdive-grid">
          <div class="deepdive-card">
            <div class="deepdive-head">
              <span class="deepdive-title">① 物理建模精度 > 堆砌千行状态机</span>
              <span class="deepdive-badge">Opus 940行 vs kimi 1693行</span>
            </div>
            <div class="deepdive-why"><strong>真相：</strong>很多千行代码把 70% 的篇幅花在写“如果A且B就做C”的复杂规则树上，却直接依赖引擎零宽度的 <code>raycast()</code>。</div>
            <ul class="deepdive-bullets">
              <li><code>Opus 5.5 H</code>（仅 940 行）用 <strong>47 行 <code>testWall(caps)</code></strong> 把子弹半径+墙角圆帽算准，弹墙命中率立刻高出两个档次；</li>
              <li><code>Neon ExHIGH</code> 用 <strong>10 行 <code>relCPA2</code></strong> 闭式微积分求擦肩距，比几百行离散网格采样更准更果断。</li>
            </ul>
            <div class="codex-card-foot">
              <button type="button" class="codex-inspect-btn" data-jump-lesson="pure_opus" data-jump-hl="0">🎬 看 Opus 胶囊体射线动画</button>
              <button type="button" class="codex-inspect-btn" data-jump-lesson="pure_neon" data-jump-hl="0">🎬 看 Neon relCPA2</button>
            </div>
          </div>

          <div class="deepdive-card">
            <div class="deepdive-head">
              <span class="deepdive-title">② 隐形量纲暗坑：1 行代码毁掉 900 行心血</span>
              <span class="deepdive-badge">hy4 830行 vs glm 5 943行</span>
            </div>
            <div class="deepdive-why"><strong>真相：</strong>引擎传出的 <code>state.me.threatLevel</code> 范围是 <strong>0 ~ 250</strong>，但有 3 位大模型想当然把它当成 <strong>0 ~ 1</strong> 来写判断！</div>
            <ul class="deepdive-bullets">
              <li><code>glm 5</code>（L517/L653）、<code>qwen</code>（L189）、<code>deepseek</code>（L736）都写死了 <code>&gt; 0.7</code> 或 <code>&lt; 0.6</code>，结果一交火就误判“十万火急”扣着道具不传；</li>
              <li><code>hy4</code> 只写了一行 <code>n01(v) = clamp(v &gt; 1 ? v/100 : v, 0, 1)</code> 就彻底免疫！<strong>工程防御力往往就差这一行。</strong></li>
            </ul>
            <div class="codex-card-foot">
              <button type="button" class="codex-inspect-btn" data-jump-lesson="radio_glm5" data-jump-hl="1">⚠️ 直击 glm 5 L517 踩坑现场</button>
              <button type="button" class="codex-inspect-btn" data-jump-lesson="radio_hy4" data-jump-hl="1">✅ 看 hy4 L68 黄金一行</button>
            </div>
          </div>

          <div class="deepdive-card">
            <div class="deepdive-head">
              <span class="deepdive-title">③ 过犹不及：层层保守门禁锁死开火窗口</span>
              <span class="deepdive-badge">Sonnet 439行 8杀 vs 长代码 1~2杀</span>
            </div>
            <div class="deepdive-why"><strong>真相：</strong>在 14 坦高密度 16×8 迷宫里，战机稍纵即逝。代码越长，往往叠加越多重“绝对安全才准开火”的锁。</div>
            <ul class="deepdive-bullets">
              <li><code>kimi</code>（1693行）与 <code>step 5</code>（1492行）把散弹扇区、爆圈、敌后队友全部层层否决，导致 7v7 里极难满足开火条件（仅 1~2 杀）；</li>
              <li><code>Sonnet</code>（仅 439 行）只用 19 行 <code>shotCheck</code> 查清“首碰是谁”，果断出手在 7v7 狂砍 <strong>8 杀</strong>！</li>
            </ul>
            <div class="codex-card-foot">
              <button type="button" class="codex-inspect-btn" data-jump-lesson="pure_sonnet" data-jump-hl="1">🎬 看 Sonnet 439行精妙设计</button>
              <button type="button" class="codex-inspect-btn" data-jump-lesson="radio_kimi" data-jump-hl="2">⚖️ 看 kimi 过度门禁复盘</button>
            </div>
          </div>

          <div class="deepdive-card">
            <div class="deepdive-head">
              <span class="deepdive-title">④ 团队后勤与引擎规则洞察决定最终胜率</span>
              <span class="deepdive-badge">7v7 蓝盾 24:4 传盾以 8:2 碾压</span>
            </div>
            <div class="deepdive-why"><strong>真相：</strong>7v7 实测中红旗与蓝盾总击杀几乎持平（<strong>36 KO vs 37 KO</strong>），但蓝盾胜率高达 <strong>80%</strong>！</div>
            <ul class="deepdive-bullets">
              <li>核心差距在于 <strong>24 次 vs 4 次隔空传盾与递枪</strong>（<code>Carbon H</code> + <code>Neon</code> 靠高存活率持续给前线续盾）；</li>
              <li>再加上 <code>Neon</code> 读透了 <strong>0.32s 破盾无敌帧</strong>（L1598 刻意延迟 0.36s 补枪），不浪费一发弹夹！</li>
            </ul>
            <div class="codex-card-foot">
              <button type="button" class="codex-inspect-btn" data-jump-lesson="pure_carbon" data-jump-hl="0">🎬 看 Carbon 走廊与传盾</button>
              <button type="button" class="codex-inspect-btn" data-jump-lesson="pure_neon" data-jump-hl="1">🔥 看 Neon 0.36s 破盾绝杀</button>
            </div>
          </div>
        </div>

        <div class="compare-matrix-wrap">
          <div class="compare-matrix-title">📊 全部 21 辆坦克代码量 vs 实战评级全景榜（点击任意坦克名直达源码教室）</div>
          <table class="compare-matrix">
            <thead>
              <tr>
                <th>坦克名</th>
                <th>源码行数</th>
                <th>评级</th>
                <th>核心杀手锏 / 典型特点</th>
                <th>寻路</th>
                <th>物理</th>
                <th>进攻</th>
                <th>协同</th>
                <th>性能</th>
              </tr>
            </thead>
            <tbody>
              ${LESSONS.map((l) => {
                const full = getLiveCodeForLesson(l);
                const ln = full ? full.split(/\r?\n/).length : 0;
                return `
                  <tr>
                    <td><button type="button" class="acad-table-link" data-jump-lesson="${l.key}" data-jump-hl="0">${escapeHtml(l.name)}</button></td>
                    <td>${ln} 行</td>
                    <td><strong>${l.tier}</strong></td>
                    <td>${escapeHtml(l.verdict)}</td>
                    <td>${stars(l.scores.nav)}</td>
                    <td>${stars(l.scores.physics)}</td>
                    <td>${stars(l.scores.offense)}</td>
                    <td>${stars(l.scores.teamwork)}</td>
                    <td>${stars(l.scores.perf)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;

      el.querySelectorAll('[data-jump-lesson]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.jumpLesson;
          const hlIdx = Number(btn.dataset.jumpHl) || 0;
          if (this.uiRef) this.uiRef.switchCodexTab('deepdive');
          this.selectLesson(key, hlIdx);
        });
      });
    },

    // =========================================================================
    // 5. Tab #3: Encrypted Radio Mechanics & Build-From-Scratch Guide
    // =========================================================================
    renderGuideTab() {
      const el = document.getElementById('codexTabArch');
      if (!el) return;

      el.innerHTML = `
        <div class="codex-bench-banner">
          <div>
            <div class="codex-bench-title">🔐 加密电台怎么实现？整套项目如何从零手写复刻？（面向新手通俗全解）</div>
            <div class="codex-bench-sub">零黑话、图文并茂讲透这套 0 依赖竞技场背后的 4 大系统原理 + 7 个开发踩坑实录 + 完整复刻步骤！</div>
          </div>
          <a class="codex-bench-cta" style="text-decoration:none" href="${GH_REPO}docs/learn/BUILD-FROM-SCRATCH.md" target="_blank" rel="noopener noreferrer">📖 在 GitHub 读完整开发教程</a>
        </div>

        <div class="acad-guide-hero">
          <div class="acad-demo-box">
            <div class="acad-demo-top">
              <span class="acad-demo-label">🔐 物理隔离加密电台原理实时动画</span>
              <span style="font-size:11px;color:#78754e;font-weight:700">对应源码 js/engine.js L1422-L1567</span>
            </div>
            <canvas id="acadArchCanvas" width="480" height="240" class="acad-demo-canvas"></canvas>
            <div id="acadArchCaption" class="acad-demo-caption"></div>
          </div>

          <div class="acad-guide-card">
            <h3>1. 队内「加密电台」到底是怎么加密与隔离的？</h3>
            <p>很多初学者一听“加密通信”就以为要写很复杂的 RSA/AES。在单机沙盒多智能体引擎里，最安全、零开销的其实是 <strong>“密室对讲机”式物理内存隔离 + 引擎权威签发</strong>（见 <code>js/engine.js L1422-1567</code>）：</p>
            <ol class="acad-ol">
              <li><strong>独立频道隔离</strong>：引擎内部维护 <code>this.teamRadios[teamId]</code> 字典，红队和蓝队的消息存在两个完全不交集的数组里。</li>
              <li><strong>权威身份签发</strong>：AI 发出消息时，引擎强制覆写 <code>fromId = tank.id</code>、自增 <code>seq</code> 与引擎时钟 <code>time</code>——任何 AI 都无法冒充别人或伪造时间戳！</li>
              <li><strong>收件人白名单校验</strong>：只允许发给存活且同队的 <code>validAllyIds</code>，跨队目标直接丢弃；收件时通过 <code>buildTeamRadioSnapshot()</code> 深拷贝并仅投递发给自己的电报。</li>
              <li><strong>0.16s 语义去重</strong>：AI 每秒跑 60 次，引擎把 0.16 秒内同一人发的相同意图直接原地覆盖，防刷屏又省内存。</li>
              <li><strong>🌐 如果你复刻成联机/服务端版？</strong>只需把内存频道换成 WebSocket 房间，并给每支队伍开局分发一把 256-bit 会话密钥，用浏览器原生 <code>crypto.subtle</code> 做 <strong>AES-GCM 加密 + HMAC 鉴权</strong>即可无缝升级！</li>
            </ol>
          </div>
        </div>

        <div class="deepdive-grid" style="margin-top:12px">
          <div class="deepdive-card">
            <div class="deepdive-head">
              <span class="deepdive-title">2. 为什么 16x 快进子弹绝不穿墙？</span>
              <span class="deepdive-badge">js/engine.js · js/physics.js</span>
            </div>
            <div class="deepdive-why">新手写游戏常犯的错：快进时把时间步长 <code>dt</code> 直接乘以 16（<code>x += vx * dt * 16</code>），结果子弹一帧飞 65px，直接瞬移穿墙！</div>
            <ul class="deepdive-bullets">
              <li><strong>正确做法（确定性固定子步进）</strong>：16x 倍速不是把 <code>dt</code> 放大 16 倍，而是在一帧里<strong>严格循环调用 16 次 <code>stepSimulation(1/60)</code></strong>！</li>
              <li>同时配合线段连续碰撞检测 + 镜面反射，保证 1x 肉眼观战与 16x 甚至 Node 3500 ticks/s 无头评测结果完全一致。</li>
            </ul>
          </div>

          <div class="deepdive-card">
            <div class="deepdive-head">
              <span class="deepdive-title">3. 浏览器粘贴代码热运行怎么做才安全？</span>
              <span class="deepdive-badge">js/sandbox.js L22-L99</span>
            </div>
            <div class="deepdive-why">允许玩家直接粘贴大模型的整段 Markdown 回复并立刻开战，必须过「4 道安检门」：</div>
            <ul class="deepdive-bullets">
              <li><strong>① 自动剥离</strong>：正则提取 <code>\`\`\`js ... \`\`\`</code> 代码块、去掉 <code>export default</code>；</li>
              <li><strong>② 动态编译</strong>：用 <code>new Function()</code> 自动探测 <code>decide / update / think</code> 入口；</li>
              <li><strong>③ Mock 干跑安检</strong>：用模拟战场数据先空跑一帧，确认返回合法 <code>{move, turn, fire}</code> 对象才允许上线；</li>
              <li><strong>④ 运行时熔断</strong>：每帧 <code>try-catch</code> 隔离单车异常，单辆 AI 报错只停它自己，绝不拖垮全场！</li>
            </ul>
          </div>

          <div class="deepdive-card">
            <div class="deepdive-head">
              <span class="deepdive-title">4. 开发踩过的 5 个最坑实录（照着避雷！）</span>
              <span class="deepdive-badge">真实 Debug 复盘</span>
            </div>
            <ul class="deepdive-bullets">
              <li><strong>坑① 门洞擦角卡死</strong>：BFS 只给格子中心点，坦克斜切门洞必卡墙角 → 升级 <code>maze.js</code> 插入门洞中点并验实体净空！</li>
              <li><strong>坑② 残局保守原地转圈</strong>：多 AI 在窄走廊相互忌惮 → 加 LOS 子弹让权的 <code>applyLocomotionGuard</code>，卡墙率由 31%→0.4%！</li>
              <li><strong>坑③ 欧氏距离穿墙误判</strong>：只算两点直线距离小于 170px 就以为“正在交火”导致不去救队友 → 必须加 <code>hasLineOfSight</code> 视线校验！</li>
              <li><strong>坑④ 破盾无敌帧连射浪费弹夹</strong>：破盾有 0.32s 无敌，AI 一口气打光 5 发 → 学 Neon 卡 0.36s 补枪！</li>
              <li><strong>坑⑤ 队友误伤真实物理</strong>：AI 不瞄队友不等于不误伤——流弹反弹与激光穿透依然要按物理真实生效！</li>
            </ul>
          </div>

          <div class="deepdive-card">
            <div class="deepdive-head">
              <span class="deepdive-title">5. 新手周末从零复刻 7 步路线图</span>
              <span class="deepdive-badge">零依赖 · 纯 JS/Canvas</span>
            </div>
            <ol class="acad-ol" style="margin:6px 0 0 16px;font-size:12px;line-height:1.65">
              <li><strong>Step 1</strong>：Canvas 画出 10×5 随机生成树迷宫 + 随机拆 22% 内墙造环路；</li>
              <li><strong>Step 2</strong>：写圆-线段碰撞推挤（坦克贴墙滑动）与镜面反射子弹；</li>
              <li><strong>Step 3</strong>：固定 <code>1/60s</code> 步长循环 + 封装 <code>raycast / findPath / hasLineOfSight</code>；</li>
              <li><strong>Step 4</strong>：写 1 个 200 行基线 AI（参考 <code>bot-baseline.js</code>），让 2 辆车动起来互射；</li>
              <li><strong>Step 5</strong>：接入 <code>new Function</code> 沙盒弹窗，实现粘贴大模型代码热更新；</li>
              <li><strong>Step 6</strong>：加上联盟阵营、护盾、道具隔空传递与隔离电台 <code>teamRadios</code>；</li>
              <li><strong>Step 7</strong>：写 150 行 Node.js <code>vm</code> 无头评测脚本，让数据替你科学对比算法强弱！</li>
            </ol>
          </div>
        </div>
      `;

      const archCanvas = document.getElementById('acadArchCanvas');
      const archCaption = document.getElementById('acadArchCaption');
      if (this.archPlayer) this.archPlayer.stop();
      this.archPlayer = new MiniDemoPlayer(archCanvas, archCaption);
      this.archPlayer.setDemo('radio_isolation_arch');
    }
  };

  TA.Academy = Academy;
})(window);
