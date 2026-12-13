# 🛠️ 手把手从零复刻 TANK ARENA：架构原理、加密电台设计与 7 大踩坑实录

> 这篇教程面向**想自己动手写一个 AI 算法对战平台、想搞懂多智能体协作与游戏物理底层原理的学习者**。全文尽量用大白话 + 真实源码行号 + 动图讲透，不堆晦涩术语——哪怕你只学过基础 JavaScript，也能跟着一步步复刻出一个属于自己的竞技场！

<div align="center">
  <img src="../demos/demo-encrypted-radio.gif" alt="隔离加密电台原理演示" width="84%"/>
</div>

---

## 目录
1. [整体架构蓝图：为什么选择纯原生零构建？](#1-整体架构蓝图为什么选择纯原生零构建)
2. [物理引擎核心：为什么 16x 快进子弹绝不会穿墙？](#2-物理引擎核心为什么-16x-快进子弹绝不会穿墙)
3. [加密电台全解：同队加密协商到底是怎么“加密”与隔离的？](#3-加密电台全解同队加密协商到底是怎么加密与隔离的)
4. [安全热编译沙盒：怎样让用户粘贴代码立刻跑还不崩全场？](#4-安全热编译沙盒怎样让用户粘贴代码立刻跑还不崩全场)
5. [真实开发踩过的 7 大经典坑与修复全过程](#5-真实开发踩过的-7-大经典坑与修复全过程)
6. [新手周末独立复刻 7 步实战路线图](#6-新手周末独立复刻-7-步实战路线图)

---

## 1. 整体架构蓝图：为什么选择纯原生零构建？

很多同学一开始做项目就下意识先 `create-react-app`、装几十个 npm 包。但做一个 **60Hz 实时物理模拟 + 多 AI 评测平台**，最核心的是**“物理引擎、AI 沙盒、画面渲染三者彻底解耦”**——不仅打开快，还能让同一套物理引擎**一字不改直接丢进 Node.js 命令行以 3,500 帧/秒无头跑评测**！

```mermaid
flowchart TB
    subgraph Core["核心仿真层（不依赖任何 DOM / Canvas，可在 Node 无头运行！）"]
      M["js/maze.js<br/>随机生成树 + 成环迷宫 + 转角净空 BFS"]
      P["js/physics.js<br/>圆-线段滑动碰撞 + 镜面反射 + 多跳射线"]
      S["js/sandbox.js<br/>Markdown 剥离 + new Function 编译 + Mock 干跑"]
      E["js/engine.js<br/>60Hz 固定步长主循环 + 隔离加密电台 + 道具秒传"]
      R["js/recorder.js<br/>20 类败因诊断 + ~2KB 轻量战报"]
      M --> E
      P --> E
      S --> E
      E --> R
    end

    subgraph View["浏览器表现层（只负责画画、放声音和交互按钮）"]
      C["js/renderer.js<br/>HiDPI Canvas 渲染 + 白色真空盾 + 电台气泡"]
      A["js/sound.js<br/>Web Audio API 程序化合成音效（0外链）"]
      U["js/ui.js & js/academy.js<br/>拖拽分队 · 热改代码 · 21坦源码教室"]
    end

    E --> C
    E --> A
    E <--> U
```

**给初学者的第一条架构忠告：**
> **永远不要把坦克坐标更新写在 `renderer.js` 或 `requestAnimationFrame` 的绘图代码里！**  
> 只要保证 `engine.js` 完全不碰 `document` / `canvas`，你就白赚了一个「浏览器可视化观战 + Node.js 极速自动化跑分」双模平台（见 [`benchmark/run-bench.js`](../../benchmark/run-bench.js)）。

---

## 2. 物理引擎核心：为什么 16x 快进子弹绝不会穿墙？

### 2.1 新手最容易踩的快进穿墙坑
假设一颗子弹速度是 `245 px/s`，一堵迷宫墙厚 `6 px`：
- 正常 `1x`（`dt = 1/60s`）：每帧子弹前进 `245 / 60 ≈ 4.08 px`，不会跳过 `6 px` 的墙。
- 如果你用偷懒写法实现 `16x` 快进：`x += vx * (dt * 16)`，那么子弹一帧就会直接瞬移 **`65.3 px`**——瞬间穿过整整一堵墙甚至两堵墙！

### 2.2 正确做法：确定性固定子步进（Fixed Sub-stepping）
打开 [`js/engine.js` 第 559 行](../../js/engine.js#L559) 和 [`js/physics.js` 第 132 行](../../js/physics.js#L132)，你会看到两个核心设计：
1. **倍速 = 多跑几次 1/60 秒，而不是把步长乘大**：
   - `1x` 时每渲染帧跑 `1` 次 `stepSimulation(1/60)`；
   - `16x` 时每渲染帧严格循环跑 `16` 次 `stepSimulation(1/60)`！
2. **子弹用“线段连续碰撞检测（CCD）+ 镜面反射”**：
   - 不只检查“终点在不在墙里”，而是检查“起点到终点这条移动线段有没有与墙面（加上子弹半径+墙厚膨胀后的胶囊体）相交”。如果撞到了，就把子弹停在碰撞点、按法线翻转速度向量（水平墙 `vy = -vy`，竖直墙 `vx = -vx`），再把这一帧剩余的时间沿着反射方向继续走完！

<div align="center">
  <img src="../demos/demo-capsule-raycast.gif" alt="胶囊体圆帽射线对比" width="80%"/>
</div>

### 2.3 迷宫怎么生成才不会全是死胡同？
纯随机 DFS/Prim 生成树迷宫有一个致命缺点：**任意两点之间只有唯一路径**——这在 14 辆坦克的混战里意味着走到哪都会被堵死！
- 看看 [`js/maze.js`](../../js/maze.js) 的解法：先用随机生成树保证 **100% 全图连通（绝无孤岛）**，然后按人数动态拆掉 **18% ~ 24% 的内部墙壁（`loopOpenRate`）** 人为制造环路和绕后通道，同时按参赛人数自动把棋盘从 `10×5` 升级到 `16×8`，并等比微调坦克半径与弹速（见 [`js/constants.js` 第 98 行](../../js/constants.js#L98-L108)）！

---

## 3. 加密电台全解：同队加密协商到底是怎么“加密”与隔离的？

很多同学最好奇的问题是：**“坦克之间互相发 `PROPOSE / ACCEPT / COUNTER` 电报，怎么保证敌方听不到、也冒充不了队友发假消息？”**

这里要区分 **「单机沙盒仿真环境」** 和 **「多人联机网络环境」** 两种层面的加密隔离：

### 3.1 本项目单机沙盒里的「密室对讲机」物理隔离（真实源码逐行讲）
在浏览器/Node 沙盒里，所有 AI 都是同一进程里的纯函数 `decide(state)`。如果把所有消息混在一个全局数组里再用简单密码“加密”，其实没必要且徒增开销；**更彻底、数学上不可攻破的做法是“引擎权威内存隔离 + 零伪造签发”**。

请直接对照真实源码 [`js/engine.js` 第 1422 ~ 1567 行](../../js/engine.js#L1422-L1567) 的 **4 道铁律**：

1. **铁律一：按 `teamId` 建独立内存频道（敌队物理零可见）**
   ```javascript
   // js/engine.js L1484-1487
   if (!this.teamRadios[tank.teamId]) {
     this.teamRadios[tank.teamId] = [];
   }
   const channel = this.teamRadios[tank.teamId];
   ```
   红旗联盟消息只进 `teamRadios['team_1']`，蓝盾联盟只进 `teamRadios['team_2']`。调用某辆坦克的 `decide(state)` 时，引擎调用 `buildTeamRadioSnapshot(tank)`（[`L1422-L1478`](../../js/engine.js#L1422-L1478)），**只读取属于它自己 `teamId` 的数组并做深拷贝**，敌方连对方发了多少条消息、有没有发消息都根本看不到！

2. **铁律二：收件人白名单校验（阻断跨队发信与骚扰）**
   ```javascript
   // js/engine.js L1490-1511
   const validAllyIds = new Set();
   for (let i = 0; i < this.tanks.length; i++) {
     const t = this.tanks[i];
     if (t.alive && t.id !== tank.id && t.teamId === tank.teamId) {
       validAllyIds.add(t.id);
     }
   }
   if (typeof item.to === 'string' && item.to !== 'all') {
     if (!validAllyIds.has(item.to)) continue; // 填了敌方 ID？直接静默丢弃！
   }
   ```

3. **铁律三：引擎权威签发身份与时钟（防冒充、防重放）**
   ```javascript
   // js/engine.js L1527-1532
   const entry = {
     seq: ++this.radioSeq,          // 引擎全局单调递增序号，AI 无法篡改
     time: +this.roundTime.toFixed(3), // 引擎权威时间戳
     fromId: tank.id,               // 强制使用引擎内的真实发送者 ID
     fromName: tank.name,
     ...
   };
   ```
   就算某个“调皮 AI”在返回对象里故意写 `fromId: 'ally_leader'` 想冒充队长发假命令，引擎压根不读它的 `fromId`，永远由引擎盖章签发！

4. **铁律四：`0.16s` 语义去重 + `3.5s` 自动过期（防 60Hz 刷屏爆内存）**
   - AI 每秒执行 60 次，如果不加节流，一秒就能塞进 60 条一模一样的 `PINCER_ATTACK`。
   - [`L1545-L1565`](../../js/engine.js#L1545-L1565) 会在 `0.16s` 窗口内自动用最新一条覆盖同发送者、同意图、同决策的旧帧，且每频道最多保留 36 条、超过 `3.5s` 自动淘汰！

### 3.2 🌐 进阶拓展：如果你要复刻成「跨网络多人联机版」，怎么加真密码学加密？
如果未来你想把坦克 AI 放到**多台电脑联网对战（WebSocket 广播服务器 / P2P 房间）**，数据会在公网上跑，此时就需要真正的现代密码学了——用浏览器自带的 **`Web Crypto API (crypto.subtle)`** 零依赖就能写出来：

```javascript
// 1. 开局服务端为每个队伍生成一把独立的 256-bit AES-GCM 对称会话密钥（只发给同队成员）
const teamKey = await crypto.subtle.generateKey(
  { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']
);

// 2. 发报时：用随机 12 字节 IV（绝不复用！）做 AES-GCM 认证加密（同时防窃听 + 防篡改）
async function encryptRadio(teamKey, payloadObj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(payloadObj));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, teamKey, data);
  return { iv: Array.from(iv), cipher: Array.from(new Uint8Array(cipher)) };
}

// 3. 收报时：只有持有同队 teamKey 的队友能解开；敌队或中间人篡改 1 bit 都会直接抛异常拒收！
async function decryptRadio(teamKey, packet) {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(packet.iv) },
    teamKey,
    new Uint8Array(packet.cipher)
  );
  return JSON.parse(new TextDecoder().decode(plain));
}
```
> **面试官最爱听的总结**：单机沙盒用**引擎内存物理隔离 + 权威签发**（零加密开销且绝对防窃听）；分布式联机用 **每队独立会话密钥 + AES-GCM 认证加密（AEAD）**（同时保证机密性、完整性与防重放）！

---

## 4. 安全热编译沙盒：怎样让用户粘贴代码立刻跑还不崩全场？

打开 [`js/sandbox.js` 第 8 ~ 99 行](../../js/sandbox.js#L8-L99)，你会发现让任意网友粘贴大模型回复“一键参战”，其实只需要精心设计 **4 道安检门**：

1. **自动清洗 Markdown 外壳（`extractCode`, L8-20）**：用户经常连着大模型的 ```` ```javascript ... ``` ```` 和 `export default` 一起粘进来，正则先剥壳再编译，体验瞬间拉满。
2. **多入口函数自动探测（`compile`, L29-79）**：用 `new Function(wrapperSource)` 在严格模式下执行，依次探测 `decide / update / think / step / ai / control`；哪怕用户只粘了函数体没写 `function decide(state)`，也会自动回退兜底包装成 `new Function('state', cleaned)`！
3. **Mock 战场干跑安检（`createMockState`, L82-96）**：编译通过还不够！沙盒立刻造一份包含队友、敌人、飞行子弹、护盾与模拟电台消息的 `mockState` 空跑一帧，确认不会报 `TypeError` 且确实返回了 `{ move, turn, fire }` 对象，才允许点击“确定并植入”。
4. **运行时 `try-catch` 单车熔断**：真正开打后，每辆 AI 的 `decide(state)` 调用都包在独立 `try-catch` 里。某辆 AI 第 300 帧突然除以零或访问空对象？只记录它的 `comp.lastError` 并让它原地停车，**其余 13 辆坦克丝毫不受影响继续激战**！

---

## 5. 真实开发踩过的 7 大经典坑与修复全过程

这部分是整个项目最值钱的“避雷经验”——每一条都是我们真跑了几十局、盯着录像和遥测日志抓出来的真 Bug！

| 坑号 | 实测现象（很尴尬） | 真实根因 | 最终优雅解法（附源码位置） |
| :-: | :--- | :--- | :--- |
| **坑 1** | **坦克在门洞反复前后蹭墙卡死** | 普通 BFS 返回的是一串“格子中心点”，两格斜角连通时坦克实体半径比中心线胖，一斜切就挂在门角上 | 升级 [`js/maze.js` L178-L265](../../js/maze.js#L178-L265)：新增 `hasCorridorClearance()` 检查实体净空，不通过时自动插入**门洞中点过渡点**，直穿门心！ |
| **坑 2** | **残局多辆 AI 原地转圈或静止发呆** | 高密度迷宫中部分 AI 躲弹势场与目标导航向量刚好抵消，导致长时间零位移或原地高速自转 | 在 [`js/engine.js` L855](../../js/engine.js#L855) 设计**非侵入式运动守护层 `applyLocomotionGuard`**，且严格遵守**子弹视线优先让权（LOS-gated）**——有真子弹逼近时立刻把控制权 100% 交还给 AI 自己躲弹，卡墙率压到 **0.4%**！ |
| **坑 3** | **队友在不远处挨打，另一辆 AI 隔着墙发呆不增援** | 初版增援逻辑用欧氏直线距离 `< 170px` 判断“我自己在交火”，结果隔着一堵实心墙也被误判成正在激战，导致谁也不去救队友！ | 改用真实 `hasLineOfSight` + 开火状态判断交火，彻底打通侧翼驰援与安全交叉火力（[`js/engine.js` L1070](../../js/engine.js#L1070)），旁观率从 35% 骤降到 < 5%！ |
| **坑 4** | **900 行代码无故扣着护盾不传、频繁喊撤退** | 引擎传入的 `threatLevel` 是 `0 ~ 250`，多个 AI 写代码时靠猜当成了 `0 ~ 1`，写死了 `> 0.7` | 详见 [`ALGORITHM-ACADEMY.md`](ALGORITHM-ACADEMY.md) 里的 `hy4.js` L68：对接任何外部 API 数值字段，**永远加一行归一化防御函数 `n01(v)`**！ |
| **坑 5** | **AI 见盾就 5 连发，结果敌人破盾后毫发无伤** | 破盾后引擎给 0.32s 无敌帧防止单发散弹穿盾秒杀，普通 AI 一口气全打在无敌帧上浪费弹夹 | 学习 `Neon ExHIGH`（[`neon-exhigh.js` L1598](../../algorithms/pure-squad-ffa/neon-exhigh.js#L1598)）：对有盾目标打完破盾一枪后强制延迟 `0.36s` 再补第二枪！ |
| **坑 6** | **只顾不让队友互相瞄准，忘了流弹物理真实性** | 早期如果把友军子弹设为完全穿模免疫，团战就会退化成无脑往队友身后疯狂泼水 | 坚持**真实物理友伤**：AI 绝不主动瞄队友，但队友的反弹流弹、激光与散弹仍会真实击碎护盾甚至击杀队友（不计 KO 分），逼出真正高级的站位拉扯与 `castHit` 首碰安全审计！ |
| **坑 7** | **切换预设模式后旧浏览器缓存把新阵容覆盖了** | 所有模式共用同一个 `localStorage` 键名 `tank_arena_ai_v1_gpt`，导致老数据污染新模式 | 升级 `STORAGE_PREFIX = 'tank_arena_ai_v2_'` 并按 `${suiteId}_${comp.id}` 分套组隔离存储（[`js/sandbox.js` L5](../../js/sandbox.js#L5)），同时兼容导入旧版 v1 导出包！ |

---

## 6. 新手周末独立复刻 7 步实战路线图

如果你也想亲手做一个类似项目放进简历或 GitHub，推荐按这 7 步循序渐进，每一步都能马上看到成果、正反馈极强：

1. **Step 1（2 小时）画迷宫**：新建 `index.html` + `<canvas>`，实现 `10×5` 随机生成树迷宫，再随机拆掉 22% 内部墙造出环路。*（参考 [`js/maze.js`](../../js/maze.js)）*
2. **Step 2（3 小时）动起来 & 弹墙**：给坦克加上 `x, y, angle, move, turn`，实现圆-线段贴墙滑动碰撞 + 子弹镜面反射（记得用固定 `1/60s` 步长！）。*（参考 [`js/physics.js`](../../js/physics.js)）*
3. **Step 3（2 小时）做 AI 工具箱**：封装 3 个最实用的几何 API 喂给 AI：`hasLineOfSight(x1,y1,x2,y2)`、`findPath(x1,y1,x2,y2)`、`raycast(x,y,angle,maxBounces)`。
4. **Step 4（2 小时）写出第一辆基线 AI**：照着 [`bot-baseline.js`](../../algorithms/pure-squad-ffa/bot-baseline.js)（仅 222 行）写出“躲子弹 → 直线提前量瞄准 → 24 方向弹墙扫射”，看着两辆坦克自己打起来！
5. **Step 5（2 小时）做代码热插拔弹窗**：加上 `<textarea>` + `new Function` 沙盒 + Mock 干跑安检，现在你就可以让各种大模型生成代码直接粘贴 PK 了！*（参考 [`js/sandbox.js`](../../js/sandbox.js)）*
6. **Step 6（3 小时）加联盟、护盾与隔离电台**：把坦克按 `teamId` 分组，加开局护盾、道具隔空传队友，并按第 3 章实现 `teamRadios[teamId]` 隔离频道 + 在 Canvas 上画出彩色电台协商气泡！*（参考 [`js/engine.js`](../../js/engine.js) & [`js/renderer.js`](../../js/renderer.js)）*
7. **Step 7（1 小时）写 Node.js 无头跑分脚本**：用 Node 内置 `vm` 模块加载你的引擎文件，一口气跑 20 局输出胜率、击杀、传盾数和报错数——**有了可复现的定量数据，你的项目瞬间就从“小游戏”升级成面试官眼前一亮的“工程基准平台”！** *（参考 [`benchmark/run-bench.js`](../../benchmark/run-bench.js)）*

---

> 💡 **推荐下一步**：去翻阅 **[《21 套大模型坦克 AI 源码精讲与强弱解剖宝典》](ALGORITHM-ACADEMY.md)**，或者直接点开 **[在线竞技场 → 🎓 算法课堂](https://lunar-veil-wisp.github.io/tank-arena-ai/)** 亲手改造你最喜欢的那辆坦克算法！
