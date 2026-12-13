# 🎓 21 套大模型坦克 AI 源码精讲与强弱解剖宝典

> 💡 **强烈建议配合在线网页食用**：打开 **[在线竞技场](https://lunar-veil-wisp.github.io/tank-arena-ai/)** → 点击顶部 **「🎓 算法课堂」**，即可**点哪辆坦克看哪辆坦克的双坦 60fps 实时演示动画**，点击 **「第 X~Y 行」** 直接展开高亮批注源码并一键热改参战！

---

## ⚖️ 核心课题：为什么有些 AI 写了 1600+ 行，实战却打不过 439 ~ 940 行的算法？

很多同学刚打开 `algorithms/` 目录时会下意识觉得：“代码越长一定越强”。但跑完 50+ 局 7v7 / 5v8 / 13P 无头基准测试并逐行读完 21 份源码后，我们发现了一个极其反直觉、却对学写代码极有启发性的真相：

<div align="center">
  <img src="../demos/demo-why-short-beats-long.gif" alt="为什么千行代码有时打不过精炼算法" width="84%"/>
</div>

1. **底层的物理建模精度，远比堆砌千行 if/else 规则值钱**
   - [`Opus 5.5 H`](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L123-L169) 只有 **940 行**（不到 [`kimi.js`](../../algorithms/radio-alliance/kimi.js) 1693 行的六成），但它把代码预算全砸在了最核心的物理本质——用 47 行 `testWall(caps)` 把引擎的**子弹半径 + 墙角圆帽** 1:1 复刻进了大脑，还用 `Float64Array` 实现零 GC，最终拿下 14P 混战冠军、7v7 红旗最高 9 杀！
2. **隐形量纲暗坑：1 行防御编程的缺失，能拖垮 900 行漂亮架构**
   - 引擎给 AI 传入的 `state.me.threatLevel` 实际范围是 **`0 ~ 250`**。但 [`glm-5.js`](../../algorithms/radio-alliance/glm-5.js#L517)（L517/L653）、[`qwen.js`](../../algorithms/radio-alliance/qwen.js#L189)（L189）和 [`deepseek.js`](../../algorithms/radio-alliance/deepseek.js#L736)（L736）都误以为它是 `0 ~ 1`，写死了 `> 0.7` 或 `< 0.6`，导致稍微交火就误判“自己濒死”，扣着道具不传或放弃进攻！
   - 而 [`hy4.js`](../../algorithms/radio-alliance/hy4.js#L68) 仅仅在 **第 68 行** 多写了一行 `function n01(v) { const x = +v || 0; return clamp(x > 1 ? x / 100 : x, 0, 1); }`，彻底免疫量纲差异！
3. **过犹不及：层层保守门禁锁死了狭小迷宫里的开火窗口**
   - 在 14 坦 16×8 迷宫里，战机往往只有 0.2 秒。[`kimi.js`](../../algorithms/radio-alliance/kimi.js#L1355-L1401)（1693 行）和 [`step-5.js`](../../algorithms/radio-alliance/step-5.js#L1135-L1175)（1492 行）叠加了多重极严苛的防误伤与牺牲门禁，结果 7v7 里出手率骤降（仅 1~2 杀）；反观仅 **439 行** 的 [`sonnet.js`](../../algorithms/pure-squad-ffa/sonnet.js#L120-L138) 只用 19 行 `shotCheck()` 判断“首碰是谁”，果断出手狂砍 **8 杀**！
4. **读透引擎规则 + 团队后勤协作，才是高胜率的真正胜负手**
   - 在 7v7 10 局基准测试中，蓝盾与红旗总击杀几乎持平（**37 KO vs 36 KO**），但蓝盾胜率高达 **80%（8:2）**——核心在于 [`Neon ExHIGH`](../../algorithms/pure-squad-ffa/neon-exhigh.js#L1595-L1608)（读透 0.32s 破盾无敌帧，卡 0.36s 补枪 + 10 次传道具）和 [`Carbon H`](../../algorithms/pure-squad-ffa/carbon-h.js#L297-L350)（极高存活率 + 7 次传盾）打出了 **24 : 4** 的碾压级后勤接力！

<table><tr>
<td width="50%" align="center"><img src="../demos/demo-capsule-raycast.gif" alt="Opus胶囊体射线"/><br/><sub><b>Opus 5.5 H：胶囊体圆帽射线 vs 普通零宽射线</b></sub></td>
<td width="50%" align="center"><img src="../demos/demo-cpa-shield-timing.gif" alt="Neon 0.36s 破盾控枪"/><br/><sub><b>Neon ExHIGH：读透引擎 0.32s 无敌帧，0.36s 精准补枪</b></sub></td>
</tr><tr>
<td width="50%" align="center"><img src="../demos/demo-corridor-pass.gif" alt="Carbon H 实体走廊与传盾"/><br/><sub><b>Carbon H：实体走廊过弯零蹭角 + 隔空秒传护盾</b></sub></td>
<td width="50%" align="center"><img src="../demos/demo-encrypted-radio.gif" alt="隔离加密电台原理"/><br/><sub><b>通信联盟：物理隔离电台 PROPOSE → ACCEPT 闭环</b></sub></td>
</tr></table>

---

## 📋 全部 21 辆坦克全景索引表（点击直达精讲）

> **阵容说明**：默认 **📡 通信联盟 7v7（14 坦）** 由 **8 辆原生加密电台 AI**（🟥 红旗 `deepseek / step 5 / qwen / kimi` ｜ 🟦 蓝盾 `glm 5 / hy4 / doubao / minimax`）+ **6 辆跨组全明星**（🟥 红旗 `Opus 5.5 H / Sonnet / MiNimax_M4 ExH` ｜ 🟦 蓝盾 `Carbon H / Neon ExHIGH / GPT 6Luna High`）组成；其中 6 辆全明星同时出战 **⚔ 诸神纯组队 5v8 / 🏆 13P 混战**，合计 **21 份独立真实大模型源码**（`14 + 13 - 6 = 21`）。

| # | 坦克名 | 参赛阵容归属 | 真实行数 | 综合评级 | 一句话定位 | 精选必读行号 |
| :-: | :--- | :--- | :-: | :-: | :--- | :--- |
| 1 | [**Opus 5.5 H**](#tank-1) | 📡 7v7红旗 · ⚔ 诸神 | 942 行 | **S+** | 940 行做到物理建模天花板 · 14P 混战冠军 / 7v7 红旗 9 杀王 | [`L123-L169`](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L123-L169) · [`L15-L55`](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L15-L55) · [`L258-L299`](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L258-L299) |
| 2 | [**Carbon H**](#tank-2) | 📡 7v7蓝盾 · ⚔ 诸神 | 1557 行 | **S+** | 寻路过弯与战场存活之王 · 5v8 狂送 14 盾 / 7v7 再送 7 传 | [`L297-L350`](../../algorithms/pure-squad-ffa/carbon-h.js#L297-L350) · [`L495-L535`](../../algorithms/pure-squad-ffa/carbon-h.js#L495-L535) · [`L705-L740`](../../algorithms/pure-squad-ffa/carbon-h.js#L705-L740) |
| 3 | [**Neon ExHIGH**](#tank-3) | 📡 7v7蓝盾 · ⚔ 诸神 | 1643 行 | **S+** | 极限正面进攻杀神 · 5v8 狂砍 22 杀 / 7v7 13 杀 + 10 传 MVP | [`L100-L111`](../../algorithms/pure-squad-ffa/neon-exhigh.js#L100-L111) · [`L1595-L1612`](../../algorithms/pure-squad-ffa/neon-exhigh.js#L1595-L1612) · [`L288-L330`](../../algorithms/pure-squad-ffa/neon-exhigh.js#L288-L330) |
| 4 | [**Sonnet**](#tank-4) | 📡 7v7红旗(电台) · ⚔ 诸神 | 439 行 | **S** | 仅 439 行的性价比奇迹 · 7v7 狂砍 8 杀反超多位千行算法！ | [`L23-L37`](../../algorithms/pure-squad-ffa/sonnet.js#L23-L37) · [`L120-L138`](../../algorithms/pure-squad-ffa/sonnet.js#L120-L138) · [`L268-L299`](../../algorithms/pure-squad-ffa/sonnet.js#L268-L299) |
| 5 | [**hy4**](#tank-5) | 📡 7v7蓝盾(原生电台) | 830 行 | **S** | 统一效用数学大师 · 仅 830 行零量纲坑，4v4 蓝盾 60% 胜率基石 | [`L15-L22`](../../algorithms/radio-alliance/hy4.js#L15-L22) · [`L63-L75`](../../algorithms/radio-alliance/hy4.js#L63-L75) · [`L219-L261`](../../algorithms/radio-alliance/hy4.js#L219-L261) |
| 6 | [**minimax**](#tank-6) | 📡 7v7蓝盾(原生电台) | 1270 行 | **S** | 4v4 20 局 17 杀击杀王 · 自建通道图 + 实时算力预算 + 电台瞬时响应 | [`L175-L202`](../../algorithms/radio-alliance/minimax.js#L175-L202) · [`L677-L724`](../../algorithms/radio-alliance/minimax.js#L677-L724) · [`L838-L866`](../../algorithms/radio-alliance/minimax.js#L838-L866) |
| 7 | [**deepseek**](#tank-7) | 📡 7v7红旗(原生电台) | 754 行 | **A+** | 754 行清晰 7 段流水线 · 4v4 15 杀 / 7v7 通信组红旗最高 5 杀 | [`L143-L174`](../../algorithms/radio-alliance/deepseek.js#L143-L174) · [`L639-L675`](../../algorithms/radio-alliance/deepseek.js#L639-L675) · [`L728-L742`](../../algorithms/radio-alliance/deepseek.js#L728-L742) |
| 8 | [**GPT 6Luna High**](#tank-8) | 📡 7v7蓝盾 · ⚔ 诸神 | 684 行 | **A+** | 682 行解析几何射手 · 精确二次方程拦截角 + 7v7 斩获 6 杀 | [`L143-L177`](../../algorithms/pure-squad-ffa/gpt-6luna-high.js#L143-L177) · [`L179-L210`](../../algorithms/pure-squad-ffa/gpt-6luna-high.js#L179-L210) |
| 9 | [**MiNimax_M4 ExH**](#tank-9) | 📡 7v7红旗 · ⚔ 诸神 | 647 行 | **A+** | 646 行前瞻轨迹点云手 · 7v7 红旗并列第二 8 杀 + 2 传！ | [`L297-L335`](../../algorithms/pure-squad-ffa/minimax-m4-exh.js#L297-L335) · [`L496-L523`](../../algorithms/pure-squad-ffa/minimax-m4-exh.js#L496-L523) |
| 10 | [**Glm 5 (混战版)**](#tank-10) | ⚔ 诸神/混战 | 558 行 | **A+** | 557 行危险度场典范 · 13P 诸神混战亚军（2 胜 9 杀） | [`L398-L465`](../../algorithms/pure-squad-ffa/glm-5.js#L398-L465) · [`L183-L201`](../../algorithms/pure-squad-ffa/glm-5.js#L183-L201) |
| 11 | [**kimi 3.1 p ExH**](#tank-11) | ⚔ 诸神/混战 | 988 行 | **A** | 988 行多武器特化控场手 · navLos 路径拉直 + 导弹/炸弹专项识别 | [`L111-L158`](../../algorithms/pure-squad-ffa/kimi-3-1-p-exh.js#L111-L158) · [`L524-L558`](../../algorithms/pure-squad-ffa/kimi-3-1-p-exh.js#L524-L558) |
| 12 | [**Step 5 ExH**](#tank-12) | ⚔ 诸神/混战 | 673 行 | **A** | 673 行地形暴露度控图手 · 懂得避开十字路口火线抢掩体 | [`L182-L217`](../../algorithms/pure-squad-ffa/step-5-exh.js#L182-L217) · [`L595-L629`](../../algorithms/pure-squad-ffa/step-5-exh.js#L595-L629) |
| 13 | [**Hy 4 ExH**](#tank-13) | ⚔ 诸神/混战 | 621 行 | **A** | 621 行静态距离场 + 双线性插值 · 空间查询 O(1) 极速典范 | [`L78-L112`](../../algorithms/pure-squad-ffa/hy-4-exh.js#L78-L112) · [`L327-L354`](../../algorithms/pure-squad-ffa/hy-4-exh.js#L327-L354) |
| 14 | [**qwen 4 MAX**](#tank-14) | ⚔ 诸神/混战 | 522 行 | **A** | 522 行跨帧子弹追踪 + 缓存折线 · 极懂 1.8s 终局流弹规则 | [`L78-L103`](../../algorithms/pure-squad-ffa/qwen-4-max.js#L78-L103) · [`L145-L166`](../../algorithms/pure-squad-ffa/qwen-4-max.js#L145-L166) |
| 15 | [**glm 5 (电台版)**](#tank-15) | 📡 7v7蓝盾(原生电台) | 943 行 | **A** | 943 行经典三层解耦架构 · 传盾积极，但踩中了 threatLevel 量纲暗坑！ | [`L99-L131`](../../algorithms/radio-alliance/glm-5.js#L99-L131) · [`L508-L529`](../../algorithms/radio-alliance/glm-5.js#L508-L529) |
| 16 | [**step 5 (电台版)**](#tank-16) | 📡 7v7红旗(原生电台) | 1492 行 | **A** | 1492 行护盾承诺预判大师 · 4v4 斩获 14 杀，但 7v7 乱战显沉重 | [`L213-L248`](../../algorithms/radio-alliance/step-5.js#L213-L248) · [`L341-L391`](../../algorithms/radio-alliance/step-5.js#L341-L391) |
| 17 | [**qwen (电台版)**](#tank-17) | 📡 7v7红旗(原生电台) | 703 行 | **A** | 703 行双频引擎架构典范 · 算力极优，但同样踩中 threatLevel 量纲坑 | [`L97-L132`](../../algorithms/radio-alliance/qwen.js#L97-L132) · [`L187-L204`](../../algorithms/radio-alliance/qwen.js#L187-L204) |
| 18 | [**kimi (电台版)**](#tank-18) | 📡 7v7红旗(原生电台) | 1693 行 | **A** | 1693 行最完备协议与几何状态机 · 深度解析「为什么最长 ≠ 最强」 | [`L443-L481`](../../algorithms/radio-alliance/kimi.js#L443-L481) · [`L850-L877`](../../algorithms/radio-alliance/kimi.js#L850-L877) · [`L1355-L1401`](../../algorithms/radio-alliance/kimi.js#L1355-L1401) |
| 19 | [**doubao (电台版)**](#tank-19) | 📡 7v7蓝盾(原生电台) | 480 行 | **A** | 480 行极简通信全能手 · 单帧零负担 + endgameCorner 残局拉扯 | [`L284-L325`](../../algorithms/radio-alliance/doubao.js#L284-L325) · [`L405-L434`](../../algorithms/radio-alliance/doubao.js#L405-L434) |
| 20 | [**Doubao (混战版)**](#tank-20) | ⚔ 诸神/混战 | 330 行 | **B** | 330 行极速入门范本 · 14 方向弹墙扫射，但硬编码尺寸在 16×8 吃亏 | [`L108-L171`](../../algorithms/pure-squad-ffa/doubao.js#L108-L171) |
| 21 | [**人机 (Baseline)**](#tank-21) | ⚔ 诸神/混战 | 222 行 | **B** | 222 行经典规则对照基准 · 新手第一份手写坦克 AI 绝佳起点 | [`L149-L185`](../../algorithms/pure-squad-ffa/bot-baseline.js#L149-L185) |

---

## 🔬 21 辆坦克逐一源码精讲与逐行批注教学

<a id="tank-1"></a>
### 1. `Opus 5.5 H`（S+ 级 · 942 行 · ⚔ 诸神/纯组队 · 7v7红旗王牌）

- **完整源码**：[`algorithms/pure-squad-ffa/opus-5-5-h.js`](../../algorithms/pure-squad-ffa/opus-5-5-h.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★★★` ｜ 正面进攻 `★★★★☆` ｜ 团队协作 `★★★★☆` ｜ 帧耗时工程 `★★★★★`
- **💪 为什么强**：普通 AI 直接调用引擎自带的零宽度 raycast()，在门洞和墙角经常因为忽略「子弹半径 + 墙厚」而算偏。Opus 5.5 H 不堆花哨套路，而是把代码预算全部砸在底层的“物理一比一复刻”上：自己写了带圆帽墙角的胶囊体射线内核、零垃圾回收（Zero-GC）预分配数组、连续时间弹坦交会解算，因此走位稳如泰山、弹墙命中率全场顶级。
- **🔍 短板 / 避坑复盘**：原生代码基于混战/纯组队提示词编写，本身没有写 teamRadio 电台协商（进联盟由引擎协同层接管传盾）；遇到极高频贴脸快攻时，偏向稳健反杀而非冒险抢第一枪。

#### ✨ 物理巅峰 精选代码：胶囊体圆帽碰撞射线 testWall(caps)（[`第 123 ~ 169 行`](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L123-L169)）
> **实战效果**：子弹擦过墙角圆帽时精确算出偏折法线，不再把“必撞角弹飞”的球当成“能穿门洞”的直球！

**📝 逐行教学批注：**
- **[第 124 行](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L124) · `核心差异`**：R 不是 0，而是 BULLET_R + WALL_HALF（子弹半径+半墙厚），相当于把墙“膨胀”成胶囊体，把子弹缩小成质点。
- **[第 128 行](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L128) · `解析求交`**：一行代数公式直接算出撞击水平墙面的精确时间 t，无需步进采样，既快又零误差。
- **[第 145 行](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L145) · `圆帽精华`**：普通 AI 全漏了这一段！墙段两端其实是半圆形“墙帽”，子弹擦角时必须解一元二次方程求射线与圆相交。
- **[第 162 行](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L162) · `真实法线`**：算出圆帽碰撞点的真实单位法向量 (tnx, tny)，后续镜面反射角才能和引擎物理 100% 吻合！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/opus-5-5-h.js L123-L169）</summary>

```javascript
 123 |     function testWall(w, x, y, vx, vy, R, caps) {
 124 |       var best = Infinity, t, side, hx, hy;
 125 |       if (w.h) {
 126 |         if (vy !== 0) {
 127 |           side = y < w.y1 ? -1 : 1;
 128 |           if (side * vy < 0) {
 129 |             t = (w.y1 + side * R - y) / vy;
 130 |             if (t >= -1e-7) {
 131 |               hx = x + vx * t;
 132 |               if (hx >= w.x1 && hx <= w.x2) { best = t < 0 ? 0 : t; tnx = 0; tny = side; return best; }
 133 |             }
 134 |           }
 135 |         }
 136 |       } else if (vx !== 0) {
 137 |         side = x < w.x1 ? -1 : 1;
 138 |         if (side * vx < 0) {
 139 |           t = (w.x1 + side * R - x) / vx;
 140 |           if (t >= -1e-7) {
 141 |             hy = y + vy * t;
 142 |             if (hy >= w.y1 && hy <= w.y2) { best = t < 0 ? 0 : t; tnx = side; tny = 0; return best; }
 143 |           }
 144 |         }
 145 |       }
 146 |       if (caps && R > 0) {
 147 |         var vv = vx * vx + vy * vy;
 148 |         for (var e = 0; e < 2; e++) {
 149 |           var cx = e ? w.x2 : w.x1, cy = e ? w.y2 : w.y1;
 150 |           var dx = x - cx, dy = y - cy, b = dx * vx + dy * vy;
 151 |           if (b >= 0) continue;
 152 |           var c0 = dx * dx + dy * dy - R * R;
 153 |           if (c0 <= 0) {
 154 |             var L = Math.sqrt(dx * dx + dy * dy) || 1;
 155 |             if (0 < best) { best = 0; tnx = dx / L; tny = dy / L; }
 156 |             continue;
 157 |           }
 158 |           var disc = b * b - vv * c0;
 159 |           if (disc < 0) continue;
 160 |           t = (-b - Math.sqrt(disc)) / vv;
 161 |           if (t < best) {
 162 |             best = t;
 163 |             tnx = (x + vx * t - cx) / R;
 164 |             tny = (y + vy * t - cy) / R;
 165 |           }
 166 |         }
 167 |       }
 168 |       return best;
 169 |     }
```
</details>

#### ⚡ 工程极致 精选代码：零 GC 预分配 TypedArray 缓冲池（[`第 15 ~ 55 行`](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L15-L55)）
> **实战效果**：60Hz 高频推演每帧几乎零对象创建，长时间 16x 快进跑局帧耗时极稳，绝不因浏览器 GC 卡顿。

**📝 逐行教学批注：**
- **[第 24 行](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L24) · `内存复用`**：用 Int16Array 预分配 BFS 距离图与队列，每局只创建一次，彻底告别 new Array() 带来的垃圾回收抖动。
- **[第 28 行](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L28) · `扁平数组`**：将弹道折线拆成 SX/SY/SVX/SVY 扁平 Float64Array（类似游戏引擎 ECS 的 SoA 结构），CPU 缓存命中率极高。
- **[第 45 行](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L45) · `动作库`**：启动时一次性生成前进/后退/静止 × 不同转向时长的候选动作表 CANDS，每帧直接复用评估。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/opus-5-5-h.js L15-L55）</summary>

```javascript
  15 |   function makeKernel() {
  16 |     var PI = Math.PI, TAU = PI * 2;
  17 |     var PAD = 16, CS = 96, COLS = 10, ROWS = 5, NC = 50;
  18 |     var TR = 13, BAR = 18, TS = 118, RSPD = 78, TURN = 3.4, DT = 1 / 60;
  19 |     var HS = 27, HDT = 1 / 30, HOR = HS * HDT, KP = HS + 1;
  20 |     var TCAP = 0.45;
  21 | 
  22 |     // ---------- geometry ----------
  23 |     var geoSig = NaN, W = [], cellW = [], NB = [], wStamp = new Int32Array(1), stampN = 1;
  24 |     var DM = new Int16Array(64), PRV = new Int16Array(64), MINED = new Int16Array(64), TMPD = new Int16Array(64), QU = new Int16Array(64);
  25 | 
  26 |     // ---------- trace buffers ----------
  27 |     var MAXS = 16;
  28 |     var SX = new Float64Array(MAXS), SY = new Float64Array(MAXS), SVX = new Float64Array(MAXS), SVY = new Float64Array(MAXS);
  29 |     var ST0 = new Float64Array(MAXS), ST1 = new Float64Array(MAXS), SB = new Int32Array(MAXS);
  30 |     var NS = 0, hnx = 0, hny = 0, tnx = 0, tny = 0, CA_T = 0;
  31 | 
  32 |     // ---------- threat buffers ----------
  33 |     var MAXT = 80;
  34 |     var TPX = new Float64Array(MAXT * KP), TPY = new Float64Array(MAXT * KP), TAR = new Uint8Array(MAXT * KP);
  35 |     var THR = new Float64Array(MAXT), TWT = new Float64Array(MAXT), TKIND = new Uint8Array(MAXT), TLIFE = new Float64Array(MAXT), TOWN = new Uint8Array(MAXT);
  36 |     var NT = 0;
  37 |     var CX = new Float64Array(KP), CY = new Float64Array(KP);
  38 |     var EN = [], MIS = [], LAS = [], BADPU = [];
  39 | 
  40 |     // shot result registers
  41 |     var RS_E = -1, RS_T = Infinity, RS_MISS = Infinity, RS_MS = Infinity, RS_B = 0;
  42 | 
  43 |     var IDLE = { move: 0, turn: 0, fire: false };
  44 |     var CANDS = [];
  45 |     (function () {
  46 |       var ms = [1, -1, 0], tts = [0.1, 0.25, 0.45, 0.9];
  47 |       for (var i = 0; i < ms.length; i++) {
  48 |         CANDS.push({ m: ms[i], t: 0, tt: 0 });
  49 |         for (var s = -1; s <= 1; s += 2) for (var k = 0; k < tts.length; k++) CANDS.push({ m: ms[i], t: s, tt: tts[k] });
  50 |       }
  51 |       CANDS.push({ m: 0.5, t: 0, tt: 0 });
  52 |       CANDS.push({ m: -0.5, t: 0, tt: 0 });
  53 |     })();
  54 | 
  55 |     var PUVAL = { shield: 3.0, laser: 3.4, missile: 1.9, shotgun: 2.1, gatling: 1.9, frag: 1.3 };
```
</details>

#### 🎯 精准预判 精选代码：实体净空 fatClear + 连续运动交会 caMove（[`第 258 ~ 299 行`](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L258-L299)）
> **实战效果**：既按坦克真实宽度验路防止过弯蹭墙，又用解析几何求子弹与移动敌坦的精确最小交会距离。

**📝 逐行教学批注：**
- **[第 258 行](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L258) · `实体走廊`**：每隔 9px 查一次 wallDist，确认整条路径留足车体半径，解决“视线通但车卡墙角”的老大难。
- **[第 275 行](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L275) · `连续时间`**：caSeg 求出子弹段与移动目标相对速度的最短接触时刻 tau，比逐帧离散采样准一个数量级。
- **[第 287 行](../../algorithms/pure-squad-ffa/opus-5-5-h.js#L287) · `防过预测`**：细节魔鬼：超过 TCAP=0.45s 后假设敌人可能变向减速，把敌人当静止点算，避免远距离预瞄跑偏！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/opus-5-5-h.js L258-L299）</summary>

```javascript
 258 |     function fatClear(x1, y1, x2, y2, clr) {
 259 |       var dx = x2 - x1, dy = y2 - y1, L = Math.sqrt(dx * dx + dy * dy);
 260 |       var n = Math.ceil(L / 9);
 261 |       for (var i = 1; i <= n; i++) {
 262 |         var f = i / n;
 263 |         if (wallDist(x1 + dx * f, y1 + dy * f) < clr) return false;
 264 |       }
 265 |       return true;
 266 |     }
 267 | 
 268 |     function distPtSeg(px, py, x1, y1, x2, y2) {
 269 |       var dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy, t = 0;
 270 |       if (L > 1e-9) { t = ((px - x1) * dx + (py - y1) * dy) / L; t = t < 0 ? 0 : t > 1 ? 1 : t; }
 271 |       var ex = x1 + dx * t - px, ey = y1 + dy * t - py;
 272 |       return Math.sqrt(ex * ex + ey * ey);
 273 |     }
 274 | 
 275 |     function caSeg(bx, by, bvx, bvy, ta, tb, ex, ey, evx, evy) {
 276 |       var rx = bx - ex, ry = by - ey, vx = bvx - evx, vy = bvy - evy;
 277 |       var vv = vx * vx + vy * vy, tau = 0, span = tb - ta;
 278 |       if (vv > 1e-9) { tau = -(rx * vx + ry * vy) / vv; tau = tau < 0 ? 0 : tau > span ? span : tau; }
 279 |       CA_T = ta + tau;
 280 |       var dx = rx + vx * tau, dy = ry + vy * tau;
 281 |       return Math.sqrt(dx * dx + dy * dy);
 282 |     }
 283 | 
 284 |     function caMove(si, ta, tb, e) {
 285 |       var best = Infinity, bt = ta, d;
 286 |       var s0 = ST0[si];
 287 |       if (ta < TCAP) {
 288 |         var t2 = tb < TCAP ? tb : TCAP;
 289 |         d = caSeg(SX[si] + SVX[si] * (ta - s0), SY[si] + SVY[si] * (ta - s0), SVX[si], SVY[si], ta, t2, e.x + e.vx * ta, e.y + e.vy * ta, e.vx, e.vy);
 290 |         best = d; bt = CA_T;
 291 |       }
 292 |       if (tb > TCAP) {
 293 |         var t1 = ta > TCAP ? ta : TCAP;
 294 |         d = caSeg(SX[si] + SVX[si] * (t1 - s0), SY[si] + SVY[si] * (t1 - s0), SVX[si], SVY[si], t1, tb, e.x + e.vx * TCAP, e.y + e.vy * TCAP, 0, 0);
 295 |         if (d < best) { best = d; bt = CA_T; }
 296 |       }
 297 |       CA_T = bt;
 298 |       return best;
 299 |     }
```
</details>

---

<a id="tank-2"></a>
### 2. `Carbon H`（S+ 级 · 1557 行 · ⚔ 诸神/纯组队 · 7v7蓝盾后勤核）

- **完整源码**：[`algorithms/pure-squad-ffa/carbon-h.js`](../../algorithms/pure-squad-ffa/carbon-h.js)
- **五维评分**：寻路过弯 `★★★★★` ｜ 物理弹道 `★★★★☆` ｜ 正面进攻 `★★★★☆` ｜ 团队协作 `★★★★★` ｜ 帧耗时工程 `★★★★☆`
- **💪 为什么强**：为什么 1555 行的 Carbon H 写得长却极其好用？因为它的每一行都在做“空间加速与生存建模”：开局建好每格局部墙体索引，把碰撞检测从 O(W) 降到 O(1)；并用实体宽度走廊检查 hasTankCorridor 彻底告别卡门洞，靠极高存活率垄断全图护盾并持续秒传队友！
- **🔍 短板 / 避坑复盘**：为了极高存活率，在没有明显优势时更倾向控图与抢盾而非贴脸换命，正面瞬时爆发略低于 Neon ExHIGH。

#### 🧭 寻路标杆 精选代码：局部墙体极速滑动 + 实体走廊 hasTankCorridor（[`第 297 ~ 350 行`](../../algorithms/pure-squad-ffa/carbon-h.js#L297-L350)）
> **实战效果**：过弯时像真车一样贴墙丝滑切过门洞、绝不挂角卡死，靠超稳身法全场收割护盾支援队友！

**📝 逐行教学批注：**
- **[第 301 行](../../algorithms/pure-squad-ffa/carbon-h.js#L301) · `空间索引`**：只取当前格子附近的局部墙体 cellWalls[posToCell]，避免每帧遍历全图上百面墙，提速 10 倍以上。
- **[第 304 行](../../algorithms/pure-squad-ffa/carbon-h.js#L304) · `两遍推挤`**：用 2 遍迭代解算圆-线段推挤并记录推挤量 _rpush，能精准预演“往这走会不会被墙卡住”。
- **[第 342 行](../../algorithms/pure-squad-ffa/carbon-h.js#L342) · `双段校验`**：不仅检查整条线段是否够坦克通过，还前移起点校验，避免车体贴墙起步时被误判堵死。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/carbon-h.js L297-L350）</summary>

```javascript
 297 |     function resolveTankWallsFast(x, y, radius) {
 298 |       let nx = clamp(x, minPlayX, maxPlayX);
 299 |       let ny = clamp(y, minPlayY, maxPlayY);
 300 |       const req = WALL_HALF + radius, reqSq = req * req;
 301 |       const local = cellWalls[posToCell(nx, ny)];
 302 |       let push = 0;
 303 | 
 304 |       for (let pass = 0; pass < 2; pass++) {
 305 |         for (let idx = 0; idx < local.length; idx++) {
 306 |           const i = local[idx];
 307 |           const cx = clamp(nx, wMinX[i], wMaxX[i]);
 308 |           const cy = clamp(ny, wMinY[i], wMaxY[i]);
 309 |           const dx = nx - cx, dy = ny - cy;
 310 |           const dSq = dx * dx + dy * dy;
 311 |           if (dSq < reqSq) {
 312 |             if (dSq > 1e-6) {
 313 |               const d = Math.sqrt(dSq), pen = req - d;
 314 |               nx += (dx / d) * pen;
 315 |               ny += (dy / d) * pen;
 316 |               push += pen;
 317 |             } else if (wHoriz[i]) {
 318 |               ny = wCoord[i] + (ny >= wCoord[i] ? req : -req);
 319 |               push += req;
 320 |             } else {
 321 |               nx = wCoord[i] + (nx >= wCoord[i] ? req : -req);
 322 |               push += req;
 323 |             }
 324 |           }
 325 |         }
 326 |       }
 327 |       _rx = nx; _ry = ny; _rpush = push;
 328 |     }
 329 | 
 330 |     function hasClearCorridor(x1, y1, x2, y2, clearance) {
 331 |       const sMinX = Math.min(x1, x2) - clearance, sMaxX = Math.max(x1, x2) + clearance;
 332 |       const sMinY = Math.min(y1, y2) - clearance, sMaxY = Math.max(y1, y2) + clearance;
 333 |       for (let i = 0; i < wCount; i++) {
 334 |         if (wMaxX[i] < sMinX || wMinX[i] > sMaxX || wMaxY[i] < sMinY || wMinY[i] > sMaxY) continue;
 335 |         if (segIntersectsBox(x1, y1, x2, y2, wMinX[i] - clearance, wMaxX[i] + clearance, wMinY[i] - clearance, wMaxY[i] + clearance)) {
 336 |           return false;
 337 |         }
 338 |       }
 339 |       return true;
 340 |     }
 341 | 
 342 |     function hasTankCorridor(x1, y1, x2, y2, clearance) {
 343 |       const dx = x2 - x1, dy = y2 - y1;
 344 |       const dist = Math.hypot(dx, dy);
 345 |       if (dist < 4) return true;
 346 |       const startOff = Math.min(6, dist * 0.25);
 347 |       const sx = x1 + (dx / dist) * startOff, sy = y1 + (dy / dist) * startOff;
 348 |       return hasClearCorridor(x1, y1, x2, y2, WALL_HALF + TANK_R - 0.6) && hasClearCorridor(sx, sy, x2, y2, clearance);
 349 |     }
 350 | 
```
</details>

#### 🛡 生存大师 精选代码：贴墙滑动预测敌位 + 三重时空危险场（[`第 495 ~ 535 行`](../../algorithms/pure-squad-ffa/carbon-h.js#L495-L535)）
> **实战效果**：预测敌人走位时连敌人撞墙后的滑动路线都一起算出来，同时叠加全图反弹弹道躲掉死角流弹。

**📝 逐行教学批注：**
- **[第 498 行](../../algorithms/pure-squad-ffa/carbon-h.js#L498) · `速度平滑`**：使用指数平滑后的敌方速度 _svx/_svy 而不是单帧原始速度，防止敌人左右微抖导致瞄准乱晃。
- **[第 504 行](../../algorithms/pure-squad-ffa/carbon-h.js#L504) · `含墙推演`**：绝妙之处：普通 AI 预测敌人直接 x + vx*t 会穿墙算到墙外面去，Carbon 每步都做墙体滑动修正！
- **[第 529 行](../../algorithms/pure-squad-ffa/carbon-h.js#L529) · `自弹宽限`**：精准建模引擎 0.14s 炮口自弹免疫窗，近身对枪时不被自己刚射出的子弹吓跑。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/carbon-h.js L495-L535）</summary>

```javascript
 495 |     function predictEnemyPosFast(e, t, leadMult) {
 496 |       if (t <= 0) { _px = e.x; _py = e.y; return; }
 497 |       const scale = (leadMult !== undefined ? leadMult : 1.0) * (e._leadScale || 1.0);
 498 |       const vx = e._svx * scale, vy = e._svy * scale;
 499 |       if (vx * vx + vy * vy < 4) { _px = e.x; _py = e.y; return; }
 500 |       const steps = Math.min(6, Math.max(1, Math.ceil(t / 0.14)));
 501 |       const dtStep = t / steps;
 502 |       let px = e.x, py = e.y;
 503 |       for (let s = 0; s < steps; s++) {
 504 |         resolveTankWallsFast(px + vx * dtStep, py + vy * dtStep, TANK_R);
 505 |         px = _rx; py = _ry;
 506 |       }
 507 |       _px = px; _py = py;
 508 |     }
 509 | 
 510 |     // =========================================================================
 511 |     // 4. Spatio-Temporal Hazard Prediction (Bullets, Missiles, Sightlines)
 512 |     // =========================================================================
 513 |     const hazardSegs = [];
 514 |     const myCell = posToCell(me.x, me.y);
 515 | 
 516 |     for (let i = 0; i < bullets.length; i++) {
 517 |       const b = bullets[i];
 518 |       if (!b || b.type === 'missile') continue;
 519 |       const br = b.radius || STD_BULLET_R;
 520 |       const bSpeed = Math.hypot(b.vx, b.vy);
 521 |       if (bSpeed < 1) continue;
 522 | 
 523 |       const maxHorizon = Math.min(typeof b.lifeLeft === 'number' ? b.lifeLeft : 3.0, 1.75);
 524 |       if (maxHorizon <= 0) continue;
 525 |       const distToMe = Math.hypot(b.x - me.x, b.y - me.y);
 526 |       if (distToMe > bSpeed * maxHorizon + 145) continue;
 527 | 
 528 |       const isMine = b.ownerId === me.id;
 529 |       const immuneLeft = isMine && (b.bounces || 0) === 0 && (b.age || 0) < 0.14 ? 0.14 - (b.age || 0) : 0;
 530 |       const maxBounces = distToMe < 320 ? 2 : 1;
 531 |       const segs = castProjectile(b.x, b.y, Math.atan2(b.vy, b.vx), bSpeed, br, maxBounces, Math.min(1150, bSpeed * maxHorizon));
 532 |       const baseHitR = TANK_R + br - 0.5;
 533 | 
 534 |       for (let k = 0; k < segs.length; k++) {
 535 |         const s = segs[k];
```
</details>

#### 🔴 激光专家 精选代码：激光三跳防自杀 + 穿透多杀评估（[`第 705 ~ 740 行`](../../algorithms/pure-squad-ffa/carbon-h.js#L705-L740)）
> **实战效果**：拿到激光后先验墙角圆帽防瞬反弹自杀，再算出能同时串烧无盾敌坦的最优折射角。

**📝 逐行教学批注：**
- **[第 707 行](../../algorithms/pure-squad-ffa/carbon-h.js#L707) · `枪口通道`**：发射前先确保枪口 23px 内绝无墙角干涉，彻底杜绝激光贴墙秒杀自己。
- **[第 713 行](../../algorithms/pure-squad-ffa/carbon-h.js#L713) · `墙帽防抖`**：如果第一段激光距离不足 75px 且贴近墙角帽（nearCap），直接放弃，防止微小误差反折杀己！
- **[第 730 行](../../algorithms/pure-squad-ffa/carbon-h.js#L730) · `优先无盾`**：无盾目标权重 240、有盾 110，自动把宝贵激光优先瞄向能一发淘汰的敌方核心。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/carbon-h.js L705-L740）</summary>

```javascript
 705 |     function isLaserSelfSafeAt(ox, oy, angle) {
 706 |       const ca = Math.cos(angle), sa = Math.sin(angle);
 707 |       if (!hasClearCorridor(ox, oy, ox + ca * 23, oy + sa * 23, WALL_HALF + 2.8)) return false;
 708 |       const bx = ox + ca * BARREL_LEN, by = oy + sa * BARREL_LEN;
 709 |       const segs = castProjectile(bx, by, angle, 950, 1.0, 3, 950);
 710 |       for (let k = 0; k < segs.length; k++) {
 711 |         const s = segs[k];
 712 |         if (s.bounceIdx >= 1 && ptSegDistSq(ox, oy, s.x1, s.y1, s.x2, s.y2) < 21.5 * 21.5) return false;
 713 |         if (k === 0 && s.nearCap && Math.hypot(s.x2 - s.x1, s.y2 - s.y1) < 75) return false;
 714 |       }
 715 |       return segs;
 716 |     }
 717 | 
 718 |     function evaluateLaserAt(ox, oy, angle) {
 719 |       const segs = isLaserSelfSafeAt(ox, oy, angle);
 720 |       if (!segs) return null;
 721 |       let hitScore = 0, minDist = 9999, minErrPx = 999, totalBefore = 0;
 722 |       for (let k = 0; k < segs.length; k++) {
 723 |         const rs = segs[k];
 724 |         const segLen = Math.hypot(rs.x2 - rs.x1, rs.y2 - rs.y1);
 725 |         for (let j = 0; j < enemies.length; j++) {
 726 |           const e = enemies[j];
 727 |           const dSq = ptSegDistSq(e.x, e.y, rs.x1, rs.y1, rs.x2, rs.y2);
 728 |           if (dSq <= 11.6 * 11.6) {
 729 |             const dErr = Math.sqrt(dSq);
 730 |             hitScore += e.hasShield ? 110 : 240;
 731 |             const dAlong = totalBefore + Math.hypot(e.x - rs.x1, e.y - rs.y1);
 732 |             if (dAlong < minDist) minDist = dAlong;
 733 |             if (dErr < minErrPx) minErrPx = dErr;
 734 |           }
 735 |         }
 736 |         totalBefore += segLen;
 737 |       }
 738 |       if (hitScore <= 0) return null;
 739 |       return { angle, score: hitScore - minErrPx * 2 - minDist * 0.03, instant: true };
 740 |     }
```
</details>

---

<a id="tank-3"></a>
### 3. `Neon ExHIGH`（S+ 级 · 1643 行 · ⚔ 诸神/纯组队 · 7v7蓝盾第一杀神）

- **完整源码**：[`algorithms/pure-squad-ffa/neon-exhigh.js`](../../algorithms/pure-squad-ffa/neon-exhigh.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★★★` ｜ 正面进攻 `★★★★★` ｜ 团队协作 `★★★★☆` ｜ 帧耗时工程 `★★★☆☆`
- **💪 为什么强**：全库最强“压迫感与精准击杀机器”！它不靠粗糙的网格离散采样躲弹，而是直接用中学二次函数闭式解出“连续时间相对最近擦肩距 relCPA2”，敢在密集弹幕缝隙里贴身反打；更绝的是它看穿了引擎破盾后 0.32s 无敌帧机制，专门写了 0.36s 破盾控枪节奏！
- **🔍 短板 / 避坑复盘**：代码体量达 1641 行且每帧执行多动作 Rollout 与镜面反演扫描，单帧 CPU 消耗偏高（在 14 坦同场时帧耗时高于 Opus/Sonnet）。

#### 📐 数学降维打击 精选代码：10 行闭式解析最近接触距 relCPA2（[`第 100 ~ 111 行`](../../algorithms/pure-squad-ffa/neon-exhigh.js#L100-L111)）
> **实战效果**：用 O(1) 二次函数求导瞬间算出子弹与移动坦克的最小擦肩距，能精确分辨“擦边 2px 安全弹”与“必死弹”！

**📝 逐行教学批注：**
- **[第 100 行](../../algorithms/pure-squad-ffa/neon-exhigh.js#L100) · `相对运动`**：把坦克当静止参照系，子弹相对速度 (rvx, rvy) = 子弹速度 - 坦克速度，问题立刻退化成“点到线段距离”！
- **[第 104 行](../../algorithms/pure-squad-ffa/neon-exhigh.js#L104) · `微积分极值`**：对距离平方 |r + rv·t|² 求导等于 0，直接得到最近时刻 tau = -(r·rv)/|rv|²，完全不需要循环采样！
- **[第 110 行](../../algorithms/pure-squad-ffa/neon-exhigh.js#L110) · `免开方提速`**：直接返回距离平方 dx²+dy²，把昂贵的 Math.sqrt 省掉，每帧可以多算几十倍候选走位！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/neon-exhigh.js L100-L111）</summary>

```javascript
 100 |   function relCPA2(rx, ry, rvx, rvy, dur) {
 101 |     const v2 = rvx * rvx + rvy * rvy;
 102 |     let tau = 0;
 103 |     if (v2 > 1e-9) {
 104 |       tau = -(rx * rvx + ry * rvy) / v2;
 105 |       if (tau < 0) tau = 0;
 106 |       else if (tau > dur) tau = dur;
 107 |     }
 108 |     const dx = rx + rvx * tau;
 109 |     const dy = ry + rvy * tau;
 110 |     return dx * dx + dy * dy;
 111 |   }
```
</details>

#### 🔥 绝杀细节 精选代码：破盾 0.36s 控枪节奏 shieldSpacingOk（[`第 1595 ~ 1612 行`](../../algorithms/pure-squad-ffa/neon-exhigh.js#L1595-L1612)）
> **实战效果**：打碎敌人护盾后，精准等过引擎 0.32s 破盾无敌帧，在 0.36s 无敌刚结束的瞬间补出第二发一击必杀！

**📝 逐行教学批注：**
- **[第 1598 行](../../algorithms/pure-squad-ffa/neon-exhigh.js#L1598) · `读透引擎`**：普通 AI 见到有盾敌人一口气把 5 发连射全打进 0.32s 无敌保护期里白白浪费弹夹，Neon 强制间隔 0.36s！
- **[第 1601 行](../../algorithms/pure-squad-ffa/neon-exhigh.js#L1601) · `弹夹管理`**：4~5 发满弹时敢打 2 跳弹墙狙击；弹夹剩 2~3 发自动收紧开火条件，永远给自己留着关键保命弹。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/neon-exhigh.js L1595-L1612）</summary>

```javascript
1595 |             // Normal 5-bullet clip pacing + shield post-break invulnerability pacing
1596 |             const ammo = me.ammo || 0;
1597 |             const sinceFire = time - (mem.lastFireTime || -10);
1598 |             const shieldSpacingOk = !liveHit.targetShield || (time - (mem.lastShieldShotTime || -10) >= 0.36);
1599 | 
1600 |             if (shieldSpacingOk) {
1601 |               if (ammo >= 4) {
1602 |                 allowFire = (liveHit.isDirect && liveHit.dist <= 590) || (liveHit.bounces === 1 && liveHit.dist <= 450) || (liveHit.bounces === 2 && liveHit.dist <= 340);
1603 |               } else if (ammo >= 2) {
1604 |                 allowFire = sinceFire >= 0.24 && (
1605 |                   (liveHit.isDirect && liveHit.dist <= 460) ||
1606 |                   (liveHit.bounces === 1 && liveHit.dist <= 350) ||
1607 |                   (timeFrac > 0.7 && liveHit.dist <= 480)
1608 |                 );
1609 |               } else if (ammo === 1) {
1610 |                 // Keep last bullet for high-confidence kills or close self-defense
1611 |                 allowFire = (liveHit.isDirect && liveHit.dist <= 290) || (liveHit.bounces === 1 && liveHit.dist <= 200);
1612 |               }
```
</details>

#### 🎮 真实微操 精选代码：中点法动力学推演 + 加厚视线 hasThickLOS（[`第 288 ~ 330 行`](../../algorithms/pure-squad-ffa/neon-exhigh.js#L288-L330)）
> **实战效果**：用二阶中点角积分模拟坦克真实轨迹，并用“双边平行射线”验证走廊不会卡炮管。

**📝 逐行教学批注：**
- **[第 290 行](../../algorithms/pure-squad-ffa/neon-exhigh.js#L290) · `中点积分`**：不用初始角而用 midAng = angle + dAng*0.5 推算位移，弯道轨迹预测精度翻倍！
- **[第 300 行](../../algorithms/pure-squad-ffa/neon-exhigh.js#L300) · `加厚视线`**：把中心线向左右各偏移 halfW 再发两条平行视线，一次性验出一条足够子弹/车身无阻通过的“宽走廊”。
- **[第 315 行](../../algorithms/pure-squad-ffa/neon-exhigh.js#L315) · `枪口闸门`**：严格检查炮管前端 + 墙厚 + 子弹半径净空，贴墙对射绝不会把子弹吐在墙里炸死自己。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/neon-exhigh.js L288-L330）</summary>

```javascript
 288 |   function stepTank(x, y, angle, move, turn, stepDt) {
 289 |     const dAng = turn * TURN_SPEED * stepDt;
 290 |     const midAng = angle + dAng * 0.5;
 291 |     const na = wrapAngle(angle + dAng);
 292 |     const spd = move >= 0 ? move * FWD_SPEED : move * REV_SPEED;
 293 |     const rawX = x + Math.cos(midAng) * spd * stepDt;
 294 |     const rawY = y + Math.sin(midAng) * spd * stepDt;
 295 |     const res = resolveWalls(rawX, rawY, TANK_R);
 296 |     const blocked = dist2(rawX, rawY, res.x, res.y) > 4;
 297 |     return { x: res.x, y: res.y, angle: na, blocked };
 298 |   }
 299 | 
 300 |   function hasThickLOS(x1, y1, x2, y2, halfW) {
 301 |     if (!hasLOS(x1, y1, x2, y2)) return false;
 302 |     const dx = x2 - x1;
 303 |     const dy = y2 - y1;
 304 |     const len = Math.sqrt(dx * dx + dy * dy);
 305 |     if (len < 1e-4) return true;
 306 |     const nx = (-dy / len) * halfW;
 307 |     const ny = (dx / len) * halfW;
 308 |     return (
 309 |       hasLOS(x1 + nx, y1 + ny, x2 + nx, y2 + ny) &&
 310 |       hasLOS(x1 - nx, y1 - ny, x2 - nx, y2 - ny)
 311 |     );
 312 |   }
 313 | 
 314 |   // Strictly prevents wall-clipping instant-rebound self-kill
 315 |   function isMuzzleClear(ox, oy, angle, bulletRad, extraClear) {
 316 |     const ca = Math.cos(angle);
 317 |     const sa = Math.sin(angle);
 318 |     const mx = ox + ca * BARREL_LEN;
 319 |     const my = oy + sa * BARREL_LEN;
 320 |     const checkLen = BARREL_LEN + WALL_HALF + bulletRad + (extraClear || 4.5);
 321 |     const tipX = ox + ca * checkLen;
 322 |     const tipY = oy + sa * checkLen;
 323 |     if (
 324 |       tipX <= pad + WALL_HALF + bulletRad ||
 325 |       tipX >= pad + arenaW - WALL_HALF - bulletRad ||
 326 |       tipY <= pad + WALL_HALF + bulletRad ||
 327 |       tipY >= pad + arenaH - WALL_HALF - bulletRad
 328 |     ) {
 329 |       return false;
 330 |     }
```
</details>

---

<a id="tank-4"></a>
### 4. `Sonnet`（S 级 · 439 行 · ⚔ 诸神/纯组队 · 7v7红旗神将）

- **完整源码**：[`algorithms/pure-squad-ffa/sonnet.js`](../../algorithms/pure-squad-ffa/sonnet.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★☆☆` ｜ 正面进攻 `★★★★☆` ｜ 团队协作 `★★★★★` ｜ 帧耗时工程 `★★★★★`
- **💪 为什么强**：回答「为什么短代码能吊打长代码」的最佳范本！仅 439 行就同时塞进了躲弹、首碰防误伤、传盾与完整 PROPOSE/ACCEPT/COUNTER 电台协议，还独创了全库唯一的「动力学在线自校准」，代码零冗余、执行极快，在 7v7 实测中斩获 8 杀（反超 1693 行的 kimi 与 1492 行的 step 5）！
- **🔍 短板 / 避坑复盘**：没有自建局部墙体空间索引与复杂二跳弹墙镜面反演，在 1v1 极远距离绕墙对狙中精度不如 Opus 5.5 H。

#### 💎 神级巧思 精选代码：全库独创：5 行转向动力学在线自校准（[`第 23 ~ 37 行`](../../algorithms/pure-squad-ffa/sonnet.js#L23-L37)）
> **实战效果**：开局第一帧转一下方向，实时观测“turn 正负号 → angle 实际增减方向”，哪怕换一套坐标系相反的引擎也能自动纠偏！

**📝 逐行教学批注：**
- **[第 24 行](../../algorithms/pure-squad-ffa/sonnet.js#L24) · `假设初值`**：先假设 M.ts = 1（右转角度增加），并记住上一帧发出的转向指令 M.lastCmd 和朝向 M.lastAngle。
- **[第 33 行](../../algorithms/pure-squad-ffa/sonnet.js#L33) · `在线观测`**：下一帧计算真实角度变化 dA，如果 dA 与指令同号就保持 +1，反号就立刻翻转为 -1！
- **[第 36 行](../../algorithms/pure-squad-ffa/sonnet.js#L36) · `闭环纠偏`**：后续所有转向都乘以 M.ts —— 这是控制工程里经典的「自适应系统辨识」，仅用 5 行就彻底告别转反死循环。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/sonnet.js L23-L37）</summary>

```javascript
  23 |   if (!M.init) {
  24 |     M.init = true; M.ts = 1; M.pt = t; M.px = me.x; M.py = me.y;
  25 |     M.unstickUntil = 0; M.unstickTurn = 1; M.detourUntil = 0; M.detourGoal = null;
  26 |     M.act = ''; M.seen = {}; M.claims = []; M.commit = null; M.partner = null; M.myProp = null;
  27 |     M.lastSend = {}; M.lastTransfer = -9; M.lastCmd = 0; M.lastAngle = me.angle; M.expShieldUntil = 0;
  28 |     M.path = null; M.pi = 0; M.pathT = -9; M.pgx = 0; M.pgy = 0; M.tgtId = null; M.safe = null; M.safeUntil = 0;
  29 |     let s = 7; const ids = sid(me.id);
  30 |     for (let i = 0; i < ids.length; i++) s = (Math.imul(s, 31) + ids.charCodeAt(i)) | 0;
  31 |     M.seed = (s & 0x7fffffff) || 12345; M.phase = (s & 255) / 40;
  32 |   } else if (Math.abs(M.lastCmd) > 0.5) {
  33 |     const dA = nrm(me.angle - M.lastAngle);
  34 |     if (Math.abs(dA) > 0.003) M.ts = dA * M.lastCmd > 0 ? 1 : -1; // 观测"指令符号→角度变化"的映射
  35 |   }
  36 |   const steerTurn = (da) => (Math.abs(da) < 0.015 ? 0 : clamp(da * 3.2, -1, 1) * M.ts);
  37 |   let _bc = null;
```
</details>

#### 🎯 短小精悍 精选代码：19 行极简首碰安全审计 shotCheck（[`第 120 ~ 138 行`](../../algorithms/pure-squad-ffa/sonnet.js#L120-L138)）
> **实战效果**：只用 19 行就按真实飞行顺序找出子弹第一个撞到的是敌、友还是自己，绝不盲目禁射也不误伤队友！

**📝 逐行教学批注：**
- **[第 123 行](../../algorithms/pure-squad-ffa/sonnet.js#L123) · `按段顺序`**：沿着 raycast 折线从近到远逐段扫描，每一段只保留投影参数 u 最小的最近命中者（bu）。
- **[第 133 行](../../algorithms/pure-squad-ffa/sonnet.js#L133) · `零误伤门`**：同时把 enemies、allies 和反弹后的 me 放进同一把尺子比较谁先被撞到，逻辑清爽无 Bug！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/sonnet.js L120-L138）</summary>

```javascript
 120 |   const shotCheck = (ang) => { // 沿弹道(含反弹)找第一个被命中的对象：enemy / ally / self
 121 |     const segs = H.raycast(me.x, me.y, ang, 2, 800) || [];
 122 |     let acc = 0;
 123 |     for (const s of segs) {
 124 |       const sx = s.x2 - s.x1, sy = s.y2 - s.y1, L2 = sx * sx + sy * sy, L = Math.sqrt(L2);
 125 |       let bu = 2, kind = null, id = null;
 126 |       const test = (o, kd, rad) => {
 127 |         if (L2 < 1e-6) return;
 128 |         const u = clamp(((o.x - s.x1) * sx + (o.y - s.y1) * sy) / L2, 0, 1);
 129 |         if (dst(o.x, o.y, s.x1 + sx * u, s.y1 + sy * u) < rad && u < bu) { bu = u; kind = kd; id = o.id; }
 130 |       };
 131 |       for (const e of enemies) test(e, 'enemy', R + BR + 5);
 132 |       for (const a of allies) test(a, 'ally', R + BR + 6);
 133 |       if (s.bounceIndex >= 1) test(me, 'self', R + BR + 5);
 134 |       if (kind) return { kind, id, dist: acc + bu * L, b: s.bounceIndex };
 135 |       acc += L;
 136 |     }
 137 |     return { kind: null };
 138 |   };
```
</details>

#### 📡 极简协同 精选代码：30 行完备三态电台协商闭环（[`第 268 ~ 299 行`](../../algorithms/pure-squad-ffa/sonnet.js#L268-L299)）
> **实战效果**：在 439 行极小体积内跑通完整的提议/同意/反建议/牵制掩护闭环，在 7v7 实战中与国产电台 AI 无缝互通！

**📝 逐行教学批注：**
- **[第 273 行](../../algorithms/pure-squad-ffa/sonnet.js#L273) · `防重放`**：用 fromId:seq 记录已处理电报，并在 L300 自动清理 5 秒前旧记录防止内存泄漏。
- **[第 281 行](../../algorithms/pure-squad-ffa/sonnet.js#L281) · `拒绝盲从`**：仅当自己手头方案比队友高出 +10 分以上才发 COUNTER 反建议，避免无意义扯皮。
- **[第 293 行](../../algorithms/pure-squad-ffa/sonnet.js#L293) · `被缠牵制`**：想配合但被敌人贴脸缠住（entangled）时，自动回复 DECOY_HOLD 帮队友拖住敌人！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/sonnet.js L268-L299）</summary>

```javascript
 268 |   // ===================== 电台：接收 / 协商 =====================
 269 |   const tr = state.teamRadio || {}, rm = tr.messages || [];
 270 |   const entangled = !!myTh || E.some((x) => x.los && x.d < 230);
 271 |   for (const m of rm) {
 272 |     if (m.fromId === me.id) continue;
 273 |     const key = m.fromId + ':' + m.seq; if (M.seen[key]) continue; M.seen[key] = t;
 274 |     const dec = m.decision || 'PROPOSE', mu = m.utility || 0;
 275 |     if (m.intent === 'GOING_SHIELD_PASS') { if (!me.hasShield) M.expShieldUntil = t + 7; claim(m.pos, m.fromId); continue; }
 276 |     if (m.intent === 'PICKUP_PASS') { claim(m.pos, m.fromId); continue; }
 277 |     const act = (m.intent === 'PINCER_ATTACK' || m.intent === 'FOCUS_FIRE' || m.intent === 'RESCUE_ALLY');
 278 |     if (dec === 'ACCEPT') { M.partner = { id: m.fromId, until: t + 4 }; continue; }
 279 |     if (dec === 'PROPOSE' && act && m.intent !== 'RESCUE_ALLY') {
 280 |       const bu = bestC ? bestC.u : 0;
 281 |       if (bestC && bu > mu + 10 && intentOf(bestC) !== m.intent) { // 我有更优方案 => 反建议
 282 |         radios.push(Object.assign({ to: m.fromId, decision: 'COUNTER', replyTo: m.seq }, planOf(bestC)));
 283 |       } else {
 284 |         M.commit = { intent: m.intent, targetId: m.targetId, pos: m.pos, from: m.fromId, until: t + 4, u: mu };
 285 |         radios.push({ to: m.fromId, intent: m.intent, decision: 'ACCEPT', replyTo: m.seq, targetId: m.targetId, pos: m.pos, utility: Math.round(Math.max(mu, bu)) });
 286 |       }
 287 |     } else if (dec === 'COUNTER') {
 288 |       const mine = M.myProp && t - M.myProp.t < 4 ? M.myProp.u : (bestC ? bestC.u : 0);
 289 |       if (mu > mine) {
 290 |         if (!entangled) {
 291 |           M.commit = { intent: m.intent, targetId: m.targetId, pos: m.pos, from: m.fromId, until: t + 4, u: mu };
 292 |           radios.push({ to: m.fromId, intent: m.intent, decision: 'ACCEPT', replyTo: m.seq, targetId: m.targetId, pos: m.pos, utility: Math.round(mu) });
 293 |         } else { // 被缠住：原地牵制，掩护队友执行高收益计划
 294 |           M.commit = { intent: 'DECOY_HOLD', until: t + 3, u: mu };
 295 |           radios.push({ to: m.fromId, intent: 'DECOY_HOLD', decision: 'ACCEPT', replyTo: m.seq, targetId: m.targetId, utility: Math.round(mine) });
 296 |         }
 297 |       }
 298 |     }
 299 |   }
```
</details>

---

<a id="tank-5"></a>
### 5. `hy4`（S 级 · 830 行 · 📡 通信联盟 · 蓝盾核心）

- **完整源码**：[`algorithms/radio-alliance/hy4.js`](../../algorithms/radio-alliance/hy4.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★★☆` ｜ 正面进攻 `★★★★★` ｜ 团队协作 `★★★★★` ｜ 帧耗时工程 `★★★★★`
- **💪 为什么强**：全库可读性最高、数学思想最清晰的算法教材！它用「一条命值 100/存活人数」把进攻、救人、传盾、牺牲换子全部映射到同一把 0~100 尺子上，且仅用一行 n01() 免疫了困扰 glm 5 和 qwen 的 threatLevel 量纲大坑！
- **🔍 短板 / 避坑复盘**：未自建局部墙体空间索引与胶囊体物理核，在 14 坦混编面对 Opus/Neon 这种物理微操怪兽时，1v1 对枪吃亏。

#### 🧠 顶层哲学 精选代码：博弈论精髓：一条命值多少分？（[`第 15 ~ 22 行`](../../algorithms/radio-alliance/hy4.js#L15-L22)）
> **实战效果**：不用写一堆 if/else 规则，仅靠两条价值公式就自然涌现出“优势敢换子、劣势打拉扯、独苗绝不同归于尽”！

**📝 逐行教学批注：**
- **[第 16 行](../../algorithms/radio-alliance/hy4.js#L16) · `边际价值`**：vAlly = 100 / 我方人数，vEnemy = 100 / 敌方人数。我方 4 打 2 时，我一命值 25 分、敌一命值 50 分！
- **[第 18 行](../../algorithms/radio-alliance/hy4.js#L18) · `数学涌现`**：1换1净收益 = vEnemy - vAlly。人多时为正（+25分）果断兑子；变独苗时 vAlly=100 必为负，数学上自动禁止换命！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/hy4.js L15-L22）</summary>

```javascript
  15 |  * 【核心思想: 一条命值多少分?】
  16 |  *   我方一辆坦克的边际价值 vAlly  = 100 / 我方存活数
  17 |  *   敌方一辆坦克的边际价值 vEnemy = 100 / 敌方存活数
  18 |  *   · 1换1 净收益 = vEnemy - vAlly。我方人多时它为正 → 果断兑子;
  19 |  *     我是独苗时 vAlly=100, 净收益永远为负 → 数学上自然推出"严禁同归于尽"。
  20 |  *   · 1换2 净收益 = 2*vEnemy - vAlly → 几乎总是划算, 所以有爆炸道具就敢冲。
  21 |  *   · 独苗 + 仅剩 1 敌: 1换1 = 平局 0 分, 而活到最后 = +1 分 → 绝不换。
  22 |  * ========================================================================== */
```
</details>

#### 🛡️ 防御编程 精选代码：价值千金的一行代码：n01() 量纲免疫（[`第 63 ~ 75 行`](../../algorithms/radio-alliance/hy4.js#L63-L75)）
> **实战效果**：自动兼容 0~1 小数与 0~100+ 整数输入，彻底避免其他多个 AI 栽跟头的“误判濒死不敢攻”隐形 Bug！

**📝 逐行教学批注：**
- **[第 68 行](../../algorithms/radio-alliance/hy4.js#L68) · `黄金一行`**：引擎实际传出的 threatLevel 是 0~250！glm 5 和 qwen 当成 0~1 直接比 >0.7 导致随时以为要死了，hy4 一行 n01 完美防坑！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/hy4.js L63-L75）</summary>

```javascript
  63 |   function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  64 |   function d2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  65 |   function dist(a, b) { return Math.sqrt(d2(a.x, a.y, b.x, b.y)); }
  66 |   function len(x, y) { return Math.sqrt(x * x + y * y); }
  67 |   // threatLevel / offenseScore 可能是 0~1，也可能是 0~100，统一压到 0~1
  68 |   function n01(v) { const x = +v || 0; return clamp(x > 1 ? x / 100 : x, 0, 1); }
  69 |   function wrap(a) {
  70 |     a = a % 6.283185307179586;
  71 |     if (a > 3.141592653589793) a -= 6.283185307179586;
  72 |     else if (a < -3.141592653589793) a += 6.283185307179586;
  73 |     return a;
  74 |   }
  75 |   function angTo(a, b) { return Math.atan2(b.y - a.y, b.x - a.x); }
```
</details>

#### 🎯 聪明开火 精选代码：精准射界分层 evalRay + 溅射保险 splashBlock（[`第 219 ~ 261 行`](../../algorithms/radio-alliance/hy4.js#L219-L261)）
> **实战效果**：只拦截“敌人前面”的队友（敌人身后的队友绝不耽误开枪），同时对散弹/炸弹加宽扇形防误伤角！

**📝 逐行教学批注：**
- **[第 221 行](../../algorithms/radio-alliance/hy4.js#L221) · `核心洞察`**：极其聪明！如果连敌方身后的队友也拦截，14 坦混战几乎永远开不了枪。只拦 allyDist <= hitDist 立刻释放火力！
- **[第 238 行](../../algorithms/radio-alliance/hy4.js#L238) · `武器特化`**：散弹有扇形扩散、炸弹有爆圈，只查中心射线会误伤侧边队友，splashBlock 补上最后一块安全拼图。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/hy4.js L219-L261）</summary>

```javascript
 219 |     // 只拦"子弹打到敌人之前"那段：敌人身后的队友不会被这一发误伤，
 220 |     // 否则满编混战时会因为远处有队友而永远不敢开火。没打到敌人则检查全程。
 221 |     const limit = hitEnemy ? hitDist + 1 : Infinity;
 222 |     let allyBlocked = false;
 223 |     for (let i = 0; i < allyHits.length; i++) {
 224 |       if (allyHits[i] <= limit) { safe = false; allyBlocked = true; break; }
 225 |     }
 226 |     let score = 0;
 227 |     if (hitEnemy) {
 228 |       score = 54 + (hitEnemy.hasShield ? -18 : 13) + (isCore(hitEnemy) ? 17 : 0)
 229 |             - Math.min(20, hitDist / (cell * 6) * 20);
 230 |     }
 231 |     const out = { key: key, t: now, ang: ang, safe: safe && !selfRisk,
 232 |                   score: score, hitEnemy: hitEnemy, hitDist: hitDist,
 233 |                   selfRisk: selfRisk, allyBlocked: allyBlocked };
 234 |     mem.rayCache = out;
 235 |     return out;
 236 |   }
 237 |   // 扇形/爆炸类道具会扫到主线之外的队友，额外加一道保险
 238 |   function splashBlock(ang) {
 239 |     if (!me.powerup || (me.powerupCharges !== undefined && me.powerupCharges <= 0)) return false;
 240 |     if (!BOOM[me.powerup] && me.powerup !== 'laser' && me.powerup !== 'gatling') return false;
 241 |     const reach = cell * (me.powerup === 'frag' ? 2.2 : 3.2);
 242 |     for (let i = 0; i < allies.length; i++) {
 243 |       const a = allies[i];
 244 |       const dd = Math.sqrt(d2(me.x, me.y, a.x, a.y));
 245 |       if (dd > reach) continue;
 246 |       if (Math.abs(wrap(angTo(me, a) - ang)) < (me.powerup === 'frag' ? 1.5 : 0.34)) return true;
 247 |     }
 248 |     return false;
 249 |   }
 250 | 
 251 |   /* ===== 6. 手上有道具：秒传 / 补盾 / frag 遥控引爆（最高优先级的即时动作） ===== */
 252 |   let transferTo = null, useShield = false, remoteDetonate = false;
 253 |   const R = mem.radio || (mem.radio = {});
 254 |   if (!R.prevShields) R.prevShields = {};
 255 |   let brokenShield = null, needyAlly = null, needyScore = -1;
 256 |   for (let i = 0; i < allies.length; i++) {
 257 |     const a = allies[i];
 258 |     if (R.prevShields[a.id] === true && !a.hasShield) brokenShield = a;   // 队友刚碎盾 → 立刻秒传
 259 |     if (!a.hasShield) {
 260 |       const s = n01(a.threatLevel) * 40 + allyDanger[i] * 35
 261 |               + countNear(enemies, a, 260 * 260) * 9 + (a.ammo === 0 ? 12 : 0);
```
</details>

---

<a id="tank-6"></a>
### 6. `minimax`（S 级 · 1270 行 · 📡 通信联盟 · 蓝盾主攻手）

- **完整源码**：[`algorithms/radio-alliance/minimax.js`](../../algorithms/radio-alliance/minimax.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★★☆` ｜ 正面进攻 `★★★★★` ｜ 团队协作 `★★★★★` ｜ 帧耗时工程 `★★★★☆`
- **💪 为什么强**：通信组里最具工业级工程味的代表：自带 performance.now() 帧算力守卫、自建迷宫网格避险 BFS（gridPath）、完整双向电台博弈（含独立重算对方提案收益）以及持盾队友矢量预判，进攻嗅觉和响应速度都是通信组顶尖。
- **🔍 短板 / 避坑复盘**：代码达 1269 行结构较重；默认 3 帧节流战略层虽由新电报打破，但在 14 坦高频乱战中瞬时微操仍略逊于专精 CPA 解析的 Neon。

#### 🗺️ 路径工程 精选代码：自建带避险权重的迷宫距离场 fieldFrom（[`第 175 ~ 202 行`](../../algorithms/radio-alliance/minimax.js#L175-L202)）
> **实战效果**：不死板照搬最短路径，能给危险区域加权重 avoid[n]，绕开敌方火力走廊走侧翼包抄路线！

**📝 逐行教学批注：**
- **[第 176 行](../../algorithms/radio-alliance/minimax.js#L176) · `零分配槽位`**：复用预分配 slot.d / slot.p / slot.q 数组跑 BFS，大幅降低 GC 开销。
- **[第 185 行](../../algorithms/radio-alliance/minimax.js#L185) · `避险权重`**：相邻格代价 = dc + 1 + avoid[n]，遇到敌弹/火线密集格子自动绕路走安全侧翼。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/minimax.js L175-L202）</summary>

```javascript
 175 |     const fieldFrom = function (start, avoid, slot) {
 176 |       const D = slot.d, P = slot.p, Q = slot.q;
 177 |       D.fill(-1);
 178 |       let head = 0, tail = 0;
 179 |       D[start] = 0; P[start] = -1; Q[tail++] = start;
 180 |       const hE = G.hE, vE = G.vE;
 181 |       while (head < tail) {
 182 |         const cur = Q[head++];
 183 |         const c = cur % cols, r = (cur - c) / cols;
 184 |         const dc = D[cur];
 185 |         if (c > 0) { const n = cur - 1; if (D[n] < 0 && !vE[r * (cols + 1) + c]) { D[n] = dc + 1 + (avoid ? avoid[n] : 0); P[n] = cur; Q[tail++] = n; } }
 186 |         if (c < cols - 1) { const n = cur + 1; if (D[n] < 0 && !vE[r * (cols + 1) + c + 1]) { D[n] = dc + 1 + (avoid ? avoid[n] : 0); P[n] = cur; Q[tail++] = n; } }
 187 |         if (r > 0) { const n = cur - cols; if (D[n] < 0 && !hE[r * cols + c]) { D[n] = dc + 1 + (avoid ? avoid[n] : 0); P[n] = cur; Q[tail++] = n; } }
 188 |         if (r < rows - 1) { const n = cur + cols; if (D[n] < 0 && !hE[(r + 1) * cols + c]) { D[n] = dc + 1 + (avoid ? avoid[n] : 0); P[n] = cur; Q[tail++] = n; } }
 189 |       }
 190 |       return slot;
 191 |     };
 192 |     const gridPath = function (gx, gy, avoid) {
 193 |       const slot = fieldFrom(cellOf(gx, gy), avoid, G.sA);
 194 |       const my = cellOf(me.x, me.y);
 195 |       if (slot.d[my] < 0) return null;
 196 |       const pts = [];
 197 |       let cur = my, guard = 0;
 198 |       while (cur >= 0 && guard++ <= cols * rows) { pts.push({ x: cxOf(cur), y: cyOf(cur) }); cur = slot.p[cur]; }
 199 |       if (pts.length > 1) pts.shift();
 200 |       pts.push({ x: gx, y: gy });
 201 |       return pts;
 202 |     };
```
</details>

#### 📡 博弈典范 精选代码：独立重算收益的双向协商闭环（[`第 677 ~ 724 行`](../../algorithms/radio-alliance/minimax.js#L677-L724)）
> **实战效果**：收到队友提议不盲从吹牛分，自己站在当前视角独立重算收益，更优才同意、否则发 COUNTER 反建议！

**📝 逐行教学批注：**
- **[第 685 行](../../algorithms/radio-alliance/minimax.js#L685) · `独立审计`**：队友喊“夹击 90 分”？我先看自己过去有没有墙堵、有没有风险，重算一个属于自己的 their 分数！
- **[第 700 行](../../algorithms/radio-alliance/minimax.js#L700) · `高收益反建议`**：只有当我自己的计划比对方高出 10 分以上才发 COUNTER，防止两辆坦克互相吵架僵持。
- **[第 709 行](../../algorithms/radio-alliance/minimax.js#L709) · `动态分工`**：如果自己被 2 个敌人缠住（pinned），自动切换为原地牵制掩护队友执行高收益计划！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/minimax.js L677-L724）</summary>

```javascript
 677 |         } else if (m.decision === 'PROPOSE' || m.decision === 'COUNTER') {
 678 |           // 我对对方方案的独立评估
 679 |           let their = 0;
 680 |           const t = findById(m.targetId);
 681 |           if (it === 'PINCER_ATTACK' || it === 'FOCUS_FIRE') {
 682 |             if (t && t.teamId !== me.teamId) {
 683 |               const mp = (m.pos && clearOfWalls(m.pos.x, m.pos.y, tankR + 2)) ? m.pos
 684 |                 : pickAttackPos(t, 240, me.x, me.y, me.x, me.y, 0.05);
 685 |               their = mp ? attackUtility(t, mp) : attackUtility(t, { x: me.x, y: me.y });
 686 |             }
 687 |           } else if (it === 'RESCUE_ALLY') {
 688 |             if (t && t.id === me.id) their = 62;                      // 队友要来救我
 689 |             else if (t) their = rescueUtility(t, presserOf(t));
 690 |           } else if (it === 'GOING_SHIELD_PASS') {
 691 |             their = (m.targetId === me.id) ? 72 : 30;
 692 |           } else if (it === 'PICKUP_PASS') {
 693 |             their = (m.targetId === me.id) ? 62 : 30;
 694 |           } else if (it === 'DECOY_HOLD') {
 695 |             their = 44;
 696 |           } else {
 697 |             their = m.utility || 40;
 698 |           }
 699 |           const bar = Math.max(their, m.utility || 0) + 10;
 700 |           if (best && best.adj > bar) {
 701 |             // 我有对联盟更有利的方案 → 反建议（intent 保持在标准枚举内）
 702 |             const tgt = best.enemy ? best.enemy.id : (best.ally ? best.ally.id : null);
 703 |             const kind = (best.kind === 'SACRIFICE') ? 'FOCUS_FIRE' : best.kind;
 704 |             outMsgs.push(mk(m.fromId, kind, 'COUNTER', {
 705 |               replyTo: m.seq, targetId: tgt, pos: best.pos || null,
 706 |               utility: Math.round(best.u), eta: 0, note: 'better for team'
 707 |             }));
 708 |             replied = true;
 709 |           } else if (pinned && it !== 'RESCUE_ALLY') {
 710 |             // 被缠住无法脱身 → 原地牵制，掩护队友执行
 711 |             outMsgs.push(mk('all', 'DECOY_HOLD', 'ACCEPT', {
 712 |               replyTo: m.seq, targetId: m.targetId, pos: { x: Math.round(me.x), y: Math.round(me.y) },
 713 |               utility: 50, eta: 0, note: 'pinned, covering you'
 714 |             }));
 715 |             replied = true;
 716 |           } else {
 717 |             // 采纳对方方案并承诺执行
 718 |             outMsgs.push(mk(m.fromId, it, 'ACCEPT', {
 719 |               replyTo: m.seq, targetId: m.targetId, pos: m.pos || null,
 720 |               utility: Math.round(their), eta: 0, note: 'accepted'
 721 |             }));
 722 |             R.commit = {
 723 |               kind: it, enemyId: (t && t.teamId !== me.teamId) ? t.id : null,
 724 |               allyId: (t && t.teamId === me.teamId && t.id !== me.id) ? t.id : null,
```
</details>

#### 🔮 默契预判 精选代码：非语言动作预判：看穿持盾队友去捡盾（[`第 838 ~ 866 行`](../../algorithms/radio-alliance/minimax.js#L838-L866)）
> **实战效果**：不用等队友发消息，看到满盾队友正朝护盾箱加速冲去（速度夹角 < 0.5 rad），就知道盾即将传给我，立刻提前激进前压！

**📝 逐行教学批注：**
- **[第 852 行](../../algorithms/radio-alliance/minimax.js#L852) · `矢量读心`**：比较队友速度方向 atan2(vy, vx) 与指向盾箱方向夹角 < 0.5 弧度，直接读出队友真实意图！
- **[第 853 行](../../algorithms/radio-alliance/minimax.js#L853) · `激进窗口`**：开启 R.cover 激进窗口，不等护盾到手就先抢占高价值射位，把团队节奏提快整整 1.5 秒！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/minimax.js L838-L866）</summary>

```javascript
 838 |     /* ---- 动作预判：持盾队友正冲向 shield 道具 → 我可以打得更激进 ---- */
 839 |     if (!me.hasShield && frame % 6 === 0 && !(R.cover && now < R.cover.until)) {
 840 |       for (let i = 0; i < powerups.length; i++) {
 841 |         const p = powerups[i];
 842 |         if (p.type !== 'shield') continue;
 843 |         let ne = 1e9;
 844 |         for (let j = 0; j < enemies.length; j++) ne = Math.min(ne, dist(enemies[j].x, enemies[j].y, p.x, p.y));
 845 |         for (let j = 0; j < allies.length; j++) {
 846 |           const a = allies[j];
 847 |           if (!a.hasShield) continue;
 848 |           const sp = Math.sqrt((a.vx || 0) * (a.vx || 0) + (a.vy || 0) * (a.vy || 0));
 849 |           if (sp < 20) continue;
 850 |           const da = dist(a.x, a.y, p.x, p.y);
 851 |           if (da > 420 || ne < da) continue;
 852 |           if (Math.abs(angDiff(angTo(a.x, a.y, p.x, p.y), Math.atan2(a.vy, a.vx))) > 0.5) continue;
 853 |           R.cover = { until: now + Math.min(2.0, da / Math.max(60, sp) + 0.6), from: a.id };
 854 |         }
 855 |       }
 856 |     }
 857 | 
 858 |     /* ================================================================
 859 |      * 7. 护盾 / 道具的隔空秒传（瞬时动作，优先级最高）
 860 |      * ================================================================ */
 861 |     function shieldReceiver() {
 862 |       let recv = null, need = 0;
 863 |       for (let i = 0; i < allies.length; i++) {
 864 |         const a = allies[i];
 865 |         if (a.hasShield) continue;
 866 |         let n = norm01(a.threatLevel) * 40;
```
</details>

---

<a id="tank-7"></a>
### 7. `deepseek`（A+ 级 · 754 行 · 📡 通信联盟 · 红旗主力）

- **完整源码**：[`algorithms/radio-alliance/deepseek.js`](../../algorithms/radio-alliance/deepseek.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★★☆` ｜ 正面进攻 `★★★★☆` ｜ 团队协作 `★★★★☆` ｜ 帧耗时工程 `★★★★★`
- **💪 为什么强**：结构极度干净利落的教科书流水线！仅 754 行就实现了极低误伤的 castHit() 首碰判定、frag 遥控空爆防误伤、独苗严禁自弹反弹铁律，在 4v4（15 杀）和 7v7（国产通信组红旗第一 5 杀）里表现都非常扎实。
- **🔍 短板 / 避坑复盘**：L736 传递进攻道具时写了 (a6.threatLevel || 0) < 0.6，因为引擎 threatLevel 实际范围是 0~250，导致它在实战中几乎从不把进攻重武器传给前线正在交火的队友！

#### 🎯 精准安全门 精选代码：极净首碰求交 castHit()：零友军误伤秘诀（[`第 143 ~ 174 行`](../../algorithms/radio-alliance/deepseek.js#L143-L174)）
> **实战效果**：沿着 3 跳反弹射线逐段扫描，谁最先撞到子弹就返回谁，先撞队友或自己直接熔断禁射！

**📝 逐行教学批注：**
- **[第 156 行](../../algorithms/radio-alliance/deepseek.js#L156) · `统一排序`**：把敌人(bk=1)、队友(bk=2)、反弹后的自己(bk=3)按累计飞行距离 ad 同场竞争最小距离 bd。
- **[第 166 行](../../algorithms/radio-alliance/deepseek.js#L166) · `出膛过滤`**：acc > 45 才检测命中自己，既免除了刚出炮口时的误报，又能拦截反弹回射自己的致命球！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/deepseek.js L143-L174）</summary>

```javascript
 143 |   function castHit(angle, bounces) {
 144 |     if (!H.raycast) return null;
 145 |     var segs = H.raycast(me.x, me.y, angle, bounces == null ? 3 : bounces, 950);
 146 |     if (!segs || !segs.length) return null;
 147 |     var acc = 0;
 148 |     for (var i = 0; i < segs.length; i++) {
 149 |       var sg = segs[i];
 150 |       var vx = sg.x2 - sg.x1, vy = sg.y2 - sg.y1;
 151 |       var L = sqrt(vx * vx + vy * vy);
 152 |       if (L < 1) continue;
 153 |       var ux = vx / L, uy = vy / L;
 154 |       var bd = 1e9, bk = 0, bo = null, td, ad, k;
 155 | 
 156 |       for (k = 0; k < enemies.length; k++) {
 157 |         var e = enemies[k];
 158 |         td = segT(sg.x1, sg.y1, ux, uy, L, e.x, e.y, TANK_R + BUL_R + 2);
 159 |         if (td >= 0) { ad = acc + td; if (ad < bd) { bd = ad; bk = 1; bo = e; } }
 160 |       }
 161 |       for (k = 0; k < allies.length; k++) {
 162 |         var a = allies[k];
 163 |         td = segT(sg.x1, sg.y1, ux, uy, L, a.x, a.y, TANK_R + BUL_R + 2);
 164 |         if (td >= 0) { ad = acc + td; if (ad < bd) { bd = ad; bk = 2; bo = a; } }
 165 |       }
 166 |       if (acc > 45) {
 167 |         td = segT(sg.x1, sg.y1, ux, uy, L, me.x, me.y, TANK_R + BUL_R);
 168 |         if (td >= 0) { ad = acc + td; if (ad < bd) { bd = ad; bk = 3; bo = me; } }
 169 |       }
 170 |       if (bk) return { kind: (bk === 1 ? 'enemy' : (bk === 2 ? 'ally' : 'me')), obj: bo, d: bd };
 171 |       acc += L;
 172 |     }
 173 |     return null;
 174 |   }
```
</details>

#### 💥 武器掌控 精选代码：遥控碎片炸弹精准空爆 + 独苗反杀铁律（[`第 639 ~ 675 行`](../../algorithms/radio-alliance/deepseek.js#L639-L675)）
> **实战效果**：发射 frag 后持续追踪其位置，敌人进 95px 爆圈且队友在 110px 安全圈外瞬间遥控引爆！

**📝 逐行教学批注：**
- **[第 646 行](../../algorithms/radio-alliance/deepseek.js#L646) · `内外双圈`**：敌方触发圈 95px、友方/己方安全保护圈 110px，15px 缓冲带确保只炸敌人不误伤队友！
- **[第 671 行](../../algorithms/radio-alliance/deepseek.js#L671) · `独苗铁律`**：全队只剩自己时强制二次复核 castHit，确保发出的每一枪绝对只命中敌人、绝不弹墙自杀。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/deepseek.js L639-L675）</summary>

```javascript
 639 |     // 12.1 遥控引爆 frag（多敌在爆心，且不误伤队友与自己）
 640 |     if (me.powerup === 'frag') {
 641 |       for (var fi = 0; fi < bullets.length; fi++) {
 642 |         var fb = bullets[fi];
 643 |         if (fb.ownerId !== me.id || fb.type !== 'frag') continue;
 644 |         if ((fb.age || 0) < 0.3) continue;
 645 |         var okDet = false, badDet = false;
 646 |         for (var ej = 0; ej < enemies.length; ej++) if (dist(fb.x, fb.y, enemies[ej].x, enemies[ej].y) < 95) okDet = true;
 647 |         for (var aj = 0; aj < allies.length; aj++) if (dist(fb.x, fb.y, allies[aj].x, allies[aj].y) < 110) badDet = true;
 648 |         if (dist(fb.x, fb.y, me.x, me.y) < 110) badDet = true;
 649 |         if (okDet && !badDet) fire = true;
 650 |       }
 651 |     }
 652 | 
 653 |     // 12.2 直射 / 弹墙
 654 |     if (!fire) {
 655 |       var hit = castHit(me.angle, 3);
 656 |       if (hit && hit.kind === 'enemy') {
 657 |         if (hit.d < 720 || !hit.obj.hasShield) fire = true;
 658 |       } else if (!hit && tgt && !los) {
 659 |         if (now - mem.bankT > 0.4) {
 660 |           mem.bankT = now;
 661 |           mem.bank = findBankAngle(tgt);
 662 |         }
 663 |         if (mem.bank != null && abs(normAng(mem.bank - me.angle)) < 0.10) {
 664 |           var hb = castHit(me.angle, 3);
 665 |           if (hb && hb.kind === 'enemy') fire = true;
 666 |         }
 667 |       }
 668 |     }
 669 | 
 670 |     // 12.3 独苗铁律：任何可能反弹回自己身上的射击一律放弃（castHit 已过滤 kind==='me'）
 671 |     if (alone && fire) {
 672 |       var chk = castHit(me.angle, 3);
 673 |       if (!chk || chk.kind !== 'enemy') fire = false;
 674 |     }
 675 |   }
```
</details>

#### ⚠️ 避坑教材 精选代码：⚠️ 避坑复盘：L736 为什么很少传进攻武器？（[`第 728 ~ 742 行`](../../algorithms/radio-alliance/deepseek.js#L728-L742)）
> **实战效果**：典型量纲误判案例：前线队友只要稍微有威胁（threatLevel=20），就被 < 0.6 条件刷掉导致传武器失败！

**📝 逐行教学批注：**
- **[第 736 行](../../algorithms/radio-alliance/deepseek.js#L736) · `隐形大坑`**：看这里：(a6.threatLevel || 0) < 0.6！引擎给的是 0~250，前线交火队友几乎必大于 1，导致这行条件常年为 false！改为 < 60 立刻激活递枪协作！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/deepseek.js L728-L742）</summary>

```javascript
 728 |   } else if (me.powerup && me.powerup !== 'shield' && xferGap > 1.4) {
 729 |     var myNE = nearestEnemy(me.x, me.y, 1200);
 730 |     var myNEd = myNE ? dist(me.x, me.y, myNE.x, myNE.y) : 9999;
 731 |     for (var i6 = 0; i6 < allies.length; i6++) {
 732 |       var a6 = allies[i6];
 733 |       if (a6.powerup || !(a6.ammo > 0)) continue;
 734 |       var ane = nearestEnemy(a6.x, a6.y, 1200);
 735 |       var aned = ane ? dist(a6.x, a6.y, ane.x, ane.y) : 9999;
 736 |       if (aned < myNEd * 0.75 && aned < 380 && (a6.threatLevel || 0) < 0.6 && dist(me.x, me.y, a6.x, a6.y) < 520) {
 737 |         transferTo = a6.id;
 738 |         mem.lastXfer = { id: a6.id, t: now };
 739 |         break;
 740 |       }
 741 |     }
 742 |   }
```
</details>

---

<a id="tank-8"></a>
### 8. `GPT 6Luna High`（A+ 级 · 684 行 · ⚔ 诸神/纯组队 · 7v7蓝盾狙击手）

- **完整源码**：[`algorithms/pure-squad-ffa/gpt-6luna-high.js`](../../algorithms/pure-squad-ffa/gpt-6luna-high.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★★☆` ｜ 正面进攻 `★★★★☆` ｜ 团队协作 `★★★☆☆` ｜ 帧耗时工程 `★★★★☆`
- **💪 为什么强**：仅 682 行就把经典解析弹道做到了极致：不靠粗糙迭代，直接列写一元二次方程严格求解移动目标的精确拦截角 interceptAngle()，配合沿整条弹道采样的自弹防误伤 safeShotPath()，中远距离移动靶命中率非常漂亮。
- **🔍 短板 / 避坑复盘**：pointClearance() L85 每帧线性遍历全图墙体且将车体净空写死为常量 16（未随 16×8 迷宫缩放），在窄走廊极限贴墙闪避时稍显吃紧。

#### 📐 教科书弹道 精选代码：一元二次方程精确求解移动拦截角 interceptAngle（[`第 143 ~ 177 行`](../../algorithms/pure-squad-ffa/gpt-6luna-high.js#L143-L177)）
> **实战效果**：把“子弹飞到哪时刚好撞上移动的敌人”化成标准一元二次方程，一算一个准，专治横移风筝对手！

**📝 逐行教学批注：**
- **[第 148 行](../../algorithms/pure-squad-ffa/gpt-6luna-high.js#L148) · `追及方程`**：由 |r + v·t|² = (speed·t)² 展开得到 (v² - s²)t² + 2(r·v)t + r² = 0，经典的导弹拦截闭式解！
- **[第 153 行](../../algorithms/pure-squad-ffa/gpt-6luna-high.js#L153) · `退化保护`**：当目标速度恰等于弹速（a ≈ 0）时自动退化为一次方程 -c/b，避免除以 0 产生 NaN！
- **[第 162 行](../../algorithms/pure-squad-ffa/gpt-6luna-high.js#L162) · `取最小正根`**：两个正根代表最早/最晚拦截时刻，取 Math.min(t1, t2) 实现最快命中！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/gpt-6luna-high.js L143-L177）</summary>

```javascript
 143 |   function interceptAngle(target, speed, origin) {
 144 |     const rx = target.x - origin.x;
 145 |     const ry = target.y - origin.y;
 146 |     const vx = finite(target.vx, 0);
 147 |     const vy = finite(target.vy, 0);
 148 |     const a = vx * vx + vy * vy - speed * speed;
 149 |     const b = 2 * (rx * vx + ry * vy);
 150 |     const c = rx * rx + ry * ry;
 151 |     let t = 0;
 152 | 
 153 |     if (Math.abs(a) < 1e-7) {
 154 |       if (Math.abs(b) > 1e-7) {
 155 |         const candidate = -c / b;
 156 |         if (candidate > 0) t = candidate;
 157 |       }
 158 |     } else {
 159 |       const disc = b * b - 4 * a * c;
 160 |       if (disc >= 0) {
 161 |         const root = Math.sqrt(disc);
 162 |         const t1 = (-b - root) / (2 * a);
 163 |         const t2 = (-b + root) / (2 * a);
 164 |         if (t1 > 0 && t2 > 0) t = Math.min(t1, t2);
 165 |         else if (t1 > 0) t = t1;
 166 |         else if (t2 > 0) t = t2;
 167 |       }
 168 |     }
 169 | 
 170 |     t = clamp(t, 0, 2.5);
 171 |     return {
 172 |       angle: Math.atan2(ry + vy * t, rx + vx * t),
 173 |       x: target.x + vx * t,
 174 |       y: target.y + vy * t,
 175 |       time: t
 176 |     };
 177 |   }
```
</details>

#### 🛡️ 反弹防自杀 精选代码：全弹道动态自位校验 safeShotPath（[`第 179 ~ 210 行`](../../algorithms/pure-squad-ffa/gpt-6luna-high.js#L179-L210)）
> **实战效果**：把子弹反弹路径每隔 20px 采样，并同步外推自己未来移动的位置，防止“开完枪一脚油门撞上自己反弹球”！

**📝 逐行教学批注：**
- **[第 181 行](../../algorithms/pure-squad-ffa/gpt-6luna-high.js#L181) · `枪口净空`**：先查炮口位置离墙是否至少 4px，杜绝贴墙卡模。
- **[第 203 行](../../algorithms/pure-squad-ffa/gpt-6luna-high.js#L203) · `时空对齐`**：按子弹飞到采样点的时间 elapsed，同步推算自己届时开到的 (selfX, selfY)，这才是真正的动态防自杀！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/gpt-6luna-high.js L179-L210）</summary>

```javascript
 179 |   function safeShotPath(angle, type, speed) {
 180 |     const muzzle = muzzleAt(angle);
 181 |     if (pointClearance(muzzle.x, muzzle.y) < 4) return false;
 182 | 
 183 |     const isLaser = type === "laser";
 184 |     const path = getRay(muzzle.x, muzzle.y, angle, isLaser ? 3 : 2, isLaser ? 950 : 900);
 185 |     if (!path.length) return false;
 186 | 
 187 |     for (let i = 0; i < path.length; i++) {
 188 |       const s = path[i];
 189 |       const len = distance(s.x1, s.y1, s.x2, s.y2);
 190 |       const samples = Math.max(2, Math.ceil(len / 20));
 191 |       for (let j = 0; j <= samples; j++) {
 192 |         const t = j / samples;
 193 |         const px = s.x1 + (s.x2 - s.x1) * t;
 194 |         const py = s.y1 + (s.y2 - s.y1) * t;
 195 |         const travelled = len * t;
 196 | 
 197 |         if (isLaser) {
 198 |           if ((s.bounceIndex || 0) === 0) continue;
 199 |         } else if ((s.bounceIndex || 0) === 0 && travelled / speed < 0.14) {
 200 |           continue;
 201 |         }
 202 | 
 203 |         const elapsed = travelled / Math.max(1, speed);
 204 |         const selfX = me.x + finite(me.vx, 0) * Math.min(elapsed, 0.8);
 205 |         const selfY = me.y + finite(me.vy, 0) * Math.min(elapsed, 0.8);
 206 |         if (distance(px, py, selfX, selfY) < tankRadius + 7) return false;
 207 |       }
 208 |     }
 209 |     return true;
 210 |   }
```
</details>

---

<a id="tank-9"></a>
### 9. `MiNimax_M4 ExH`（A+ 级 · 647 行 · ⚔ 诸神/纯组队 · 7v7红旗猛将）

- **完整源码**：[`algorithms/pure-squad-ffa/minimax-m4-exh.js`](../../algorithms/pure-squad-ffa/minimax-m4-exh.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★★☆` ｜ 正面进攻 `★★★★☆` ｜ 团队协作 `★★★★☆` ｜ 帧耗时工程 `★★★★★`
- **💪 为什么强**：仅 646 行却在 7v7 14 坦乱战中砍下 8 杀（与 Sonnet 并列红旗第二）！秘诀在于把每颗飞行子弹展开成 0.84s 未来轨迹点云 addTrack()，并独创了「同时校验当前角 angA 与下一帧转向角 angB」的双帧开火保险，几乎不自杀且补枪果断！
- **🔍 短板 / 避坑复盘**：主要面向混战/纯组队编写，无原生电台协议；高密度多弹同时反弹时点云采样步长固定，极限擦弹精度略低于 Neon 的连续解析解。

#### ☁️ 时空轨迹 精选代码：0.84s 未来轨迹点云生成 addTrack（[`第 297 ~ 335 行`](../../algorithms/pure-squad-ffa/minimax-m4-exh.js#L297-L335)）
> **实战效果**：提前把子弹沿反弹墙后的 0.84 秒完整轨迹离散成带时间戳的点云，反弹段自动加宽预警半径！

**📝 逐行教学批注：**
- **[第 309 行](../../algorithms/pure-squad-ffa/minimax-m4-exh.js#L309) · `累计里程`**：用累计弧长数组 cum[] 把任意时刻 tt 映射到对应的折线段，反弹拐弯也能精准定位子弹在哪。
- **[第 322 行](../../algorithms/pure-squad-ffa/minimax-m4-exh.js#L322) · `反弹加宽`**：反弹后的子弹（bi > 0）额外加 +7px 预警半径（直射仅 +3px），非常懂人类实战里“反弹球更难防”的经验！
- **[第 323 行](../../algorithms/pure-squad-ffa/minimax-m4-exh.js#L323) · `自弹激活`**：精准标记自己刚射出的子弹在 0.14s 后或首次反弹后才变致命（sl 数组），躲弹毫不慌乱。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/minimax-m4-exh.js L297-L335）</summary>

```javascript
 297 |   function addTrack(bx, by, bvx, bvy, sp, br, life, age, b0, mine, weight, maxB, samples, step, far) {
 298 |     var kk, tt, uu, sg, L, idx, s2, sl2;
 299 |     var sx = [], sy = [], sr = [], sl = [];
 300 |     var DT = step || SDT;
 301 |     var NS = samples || (HS + 1);
 302 |     var segs = safeRay(bx, by, Math.atan2(bvy, bvx), maxB, Math.min(1200, sp * (NS - 1) * DT + 40));
 303 |     if (segs) {
 304 |       var cum = [0];
 305 |       for (kk = 0; kk < segs.length; kk++) {
 306 |         sg = segs[kk];
 307 |         cum.push(cum[kk] + dist(sg.x1, sg.y1, sg.x2, sg.y2));
 308 |       }
 309 |       var total = cum[segs.length];
 310 |       for (kk = 0; kk < NS; kk++) {
 311 |         tt = kk * DT;
 312 |         if (tt > life) break;
 313 |         var sd = sp * tt;
 314 |         if (sd > total) break;
 315 |         idx = 0;
 316 |         while (idx < segs.length - 1 && cum[idx + 1] < sd) idx++;
 317 |         s2 = segs[idx]; sl2 = cum[idx + 1] - cum[idx];
 318 |         uu = sl2 > 1e-6 ? (sd - cum[idx]) / sl2 : 0;
 319 |         sx.push(s2.x1 + (s2.x2 - s2.x1) * uu);
 320 |         sy.push(s2.y1 + (s2.y2 - s2.y1) * uu);
 321 |         var bi = s2.bounceIndex || 0;
 322 |         sr.push(KILL_R + (br - BUL_R) + (bi > 0 ? 7 : 3));
 323 |         sl.push(mine ? ((b0 + bi >= 1) || (age + tt >= 0.14)) : true);
 324 |       }
 325 |     } else {
 326 |       for (kk = 0; kk < NS; kk++) {
 327 |         tt = kk * DT;
 328 |         if (tt > life) break;
 329 |         sx.push(bx + bvx * tt); sy.push(by + bvy * tt);
 330 |         sr.push(KILL_R + (br - BUL_R) + 3);
 331 |         sl.push(mine ? ((b0 >= 1) || (age + tt >= 0.14)) : true);
 332 |       }
 333 |     }
 334 |     if (sx.length >= 2) tracks.push({ sx: sx, sy: sy, sr: sr, sl: sl, n: sx.length, w: weight, far: !!far });
 335 |   }
```
</details>

#### 🔥 零贴墙自杀 精选代码：炮口净空 + 双帧转角安全开火门（[`第 496 ~ 523 行`](../../algorithms/pure-squad-ffa/minimax-m4-exh.js#L496-L523)）
> **实战效果**：不只查当前炮口，连下一帧转向后的炮口方向（L569-570 angA / angB）一起验，彻底消灭转向瞬间蹭墙自爆！

**📝 逐行教学批注：**
- **[第 496 行](../../algorithms/pure-squad-ffa/minimax-m4-exh.js#L496) · `局部墙体`**：只遍历 nearWalls 检查炮口到墙的精确距离，兼顾速度和精度。
- **[第 508 行](../../algorithms/pure-squad-ffa/minimax-m4-exh.js#L508) · `四跳前瞻`**：一口气查 4 次反弹（1200px），连“打到对面墙又弹回来追尾自己”的回旋镖球都提前拦掉！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/minimax-m4-exh.js L496-L523）</summary>

```javascript
 496 |   function muzzleClear(ang, br) {
 497 |     var mx = me.x + Math.cos(ang) * MUZZLE, my = me.y + Math.sin(ang) * MUZZLE;
 498 |     var need = 3 + br + 1.5;
 499 |     for (var q = 0; q < nearWalls.length; q++) {
 500 |       w = nearWalls[q];
 501 |       if (ptSeg(mx, my, w.x1, w.y1, w.x2, w.y2) < need) return false;
 502 |     }
 503 |     return true;
 504 |   }
 505 |   function fireSafe(ang, br) {
 506 |     if (!muzzleClear(ang, br)) return false;               // 炮口不能顶墙
 507 |     if (!raycast) return true;
 508 |     var s = safeRay(me.x, me.y, ang, 4, 1200);             // 尽量覆盖子弹的大半段寿命
 509 |     if (!s) return false;
 510 |     if (s[0] && dist(s[0].x1, s[0].y1, s[0].x2, s[0].y2) < MUZZLE + br + 4) return false;
 511 |     var acc = 0;
 512 |     for (var q = 0; q < s.length; q++) {
 513 |       var g = s[q], L = dist(g.x1, g.y1, g.x2, g.y2);
 514 |       if (q >= 1) {                                         // 反弹段不得回穿自己
 515 |         if (ptSeg(me.x, me.y, g.x1, g.y1, g.x2, g.y2) < SAFE_R + 6) return false;
 516 |         var tA = Math.min(acc / BSPD, 0.8);
 517 |         var qx = me.x + (me.vx || 0) * tA * 0.5, qy = me.y + (me.vy || 0) * tA * 0.5;
 518 |         if (ptSeg(qx, qy, g.x1, g.y1, g.x2, g.y2) < SAFE_R + 2) return false;
 519 |       }
 520 |       acc += L;
 521 |     }
 522 |     return true;
 523 |   }
```
</details>

---

<a id="tank-10"></a>
### 10. `Glm 5 (混战版)`（A+ 级 · 558 行 · ⚔ 诸神/纯组队 · 13P 混战亚军）

- **完整源码**：[`algorithms/pure-squad-ffa/glm-5.js`](../../algorithms/pure-squad-ffa/glm-5.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★★☆` ｜ 正面进攻 `★★★★☆` ｜ 团队协作 `★★★☆☆` ｜ 帧耗时工程 `★★★★★`
- **💪 为什么强**：只有 557 行却勇夺 13P 诸神大混战亚军！代码组织像教科书般清晰：9 动作前向推演 evalAct() 同时综合「时间衰减子弹危险场 + 敌方炮口瞄准线惩罚 + 开阔地偏好 + 动作滞回防抖」，加上专门的激光安全门 laserOk()，在混战乱局里存活率极高。
- **🔍 短板 / 避坑复盘**：缺少对移动敌坦的贴墙滑动预测，且未加入针对联盟模式的队友协同逻辑（在 5v8 中需靠引擎外壳接管传盾）。

#### 🌊 势场艺术 精选代码：9 动作时空危险度场打分 + 防抖滞回（[`第 398 ~ 465 行`](../../algorithms/pure-squad-ffa/glm-5.js#L398-L465)）
> **实战效果**：每帧推演 3×3=9 种油门/转向组合，越早撞到的子弹扣分越狠，同时用 +4 滞回分消除车身左右抽搐！

**📝 逐行教学批注：**
- **[第 419 行](../../algorithms/pure-squad-ffa/glm-5.js#L419) · `时间加权`**：惩罚公式 w² × 420 / (t + 0.12)：0.1 秒后要撞的球权重是 1 秒后球的近 10 倍，永远先躲最致命的那颗！
- **[第 430 行](../../algorithms/pure-squad-ffa/glm-5.js#L430) · `炮口威慑`**：不仅躲已飞出的子弹，还躲“敌人炮口正指着我”的死亡视线，抢在对手扣扳机前侧移！
- **[第 463 行](../../algorithms/pure-squad-ffa/glm-5.js#L463) · `动作滞回`**：维持上一帧动作给 +4 惯性加分——极其聪明的工程细节，彻底治好了势场 AI 常见的左右高频抖动！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/glm-5.js L398-L465）</summary>

```javascript
 398 |     function evalAct(mv, tr) {
 399 |       let x = me.x, y = me.y, ang = A0;
 400 |       let score = 0;
 401 |       for (let i = 1; i <= STEPS; i++) {
 402 |         ang = norm(ang + tr * TURN * DT);
 403 |         const sp = mv >= 0 ? FWD * mv : REV * mv;
 404 |         if (sp !== 0) {
 405 |           const p = resolvePos(x + Math.cos(ang) * sp * DT, y + Math.sin(ang) * sp * DT);
 406 |           x = p.x; y = p.y;
 407 |         }
 408 |         const t = i * DT;
 409 |         const idx = Math.round(t / 0.05);
 410 |         /* --- 子弹碰撞危险（越早命中惩罚越重） --- */
 411 |         for (let k = 0; k < threats.length; k++) {
 412 |           const bp = threats[k].pts[idx];
 413 |           if (!bp) continue;
 414 |           const dx = bp.x - x, dy = bp.y - y;
 415 |           const d2 = dx * dx + dy * dy;
 416 |           if (d2 < 2025) {                            /* 45px 影响圈 */
 417 |             const d = Math.sqrt(d2);
 418 |             const w = (45 - d) / 45;
 419 |             score -= w * w * 420 / (t + 0.12);
 420 |           }
 421 |         }
 422 |       }
 423 | 
 424 |       /* --- 敌方瞄准线威胁 --- */
 425 |       for (let j = 0; j < enemies.length; j++) {
 426 |         const e = enemies[j];
 427 |         if (!e || !isFinite(e.x)) continue;
 428 |         const d = hyp(x, y, e.x, e.y);
 429 |         if (d > 340) continue;
 430 |         const aim = Math.abs(adiff(Math.atan2(y - e.y, x - e.x), e.angle || 0));
 431 |         if (aim < 0.22) {
 432 |           const w = 1 - aim / 0.22;
 433 |           if (los(e.x, e.y, x, y)) score -= 30 * w * (1 - d / 340);
 434 |         }
 435 |         if (d < 120) score -= (120 - d) * 0.5;
 436 |         if (e.powerup) score -= 8 * (1 - d / 300);
 437 |       }
 438 | 
 439 |       /* --- 位置场 --- */
 440 |       if (goal) score -= hyp(x, y, goal.x, goal.y) * goal.w;
 441 |       if (target) {
 442 |         const d = hyp(x, y, target.x, target.y);
 443 |         if (d < 145) score -= (145 - d) * 1.0;        /* 保持安全接战距离 */
 444 |         else if (d > 330) score -= (d - 330) * 0.10;
 445 |       }
 446 |       score += Math.min(distToWalls(x, y), 80) * openW; /* 偏好开阔地 / 忌死角 */
 447 | 
 448 |       /* --- 朝向收益（转向可达模型） --- */
 449 |       const e0 = adiff(desired, A0);
 450 |       const reach = (tr !== 0 && (e0 > 0 ? 1 : -1) === tr)
 451 |         ? Math.max(0, Math.abs(e0) - TURN * DT * STEPS)
 452 |         : Math.abs(e0) + (tr !== 0 ? TURN * DT * STEPS : 0);
 453 |       score += alignW * (Math.cos(reach) - 1);
 454 | 
 455 |       return score;
 456 |     }
 457 | 
 458 |     let bm = 0, bt = 0, bs = -1e18;
 459 |     for (let mi = 0; mi < 3; mi++) {
 460 |       for (let ti = 0; ti < 3; ti++) {
 461 |         const mv = mi - 1, tr = ti - 1;
 462 |         let s = evalAct(mv, tr);
 463 |         if (mv === (M.lm | 0) && tr === (M.lt | 0)) s += 4;  /* 动作滞回，抑制抖动 */
 464 |         if (s > bs) { bs = s; bm = mv; bt = tr; }
 465 |       }
```
</details>

#### 🔴 一击必杀 精选代码：激光三跳折射安全门 laserOk（[`第 183 ~ 201 行`](../../algorithms/pure-squad-ffa/glm-5.js#L183-L201)）
> **实战效果**：只有确保 3 段激光折线绝对不扫到自己（>30px）且确实穿过至少一名敌人（<15px）才瞬发扣扳机！

**📝 逐行教学批注：**
- **[第 189 行](../../algorithms/pure-squad-ffa/glm-5.js#L189) · `自伤否决`**：激光是瞬发穿透，第 1~3 段反弹只要离自己中心小于 30px 立刻禁射，杜绝激光乌龙自杀。
- **[第 197 行](../../algorithms/pure-squad-ffa/glm-5.js#L197) · `必中验证`**：确认整条折射光路确实命中敌坦才消耗宝贵激光充能，绝不放空枪。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/glm-5.js L183-L201）</summary>

```javascript
 183 |   function laserOk(ang) {
 184 |     let segs = null;
 185 |     if (typeof H.raycast === 'function') {
 186 |       try { segs = H.raycast(me.x, me.y, ang, 3, 950); } catch (e) { segs = null; }
 187 |     }
 188 |     if (!segs || !segs.length) return false;
 189 |     for (let i = 1; i < segs.length; i++) {           /* 第 1~3 段折射会伤己 */
 190 |       if (segDist(me.x, me.y, segs[i].x1, segs[i].y1, segs[i].x2, segs[i].y2) < 30) return false;
 191 |     }
 192 |     for (let j = 0; j < enemies.length; j++) {
 193 |       const e = enemies[j];
 194 |       if (!e || !isFinite(e.x)) continue;
 195 |       for (let i = 0; i < segs.length; i++) {
 196 |         const s = segs[i];
 197 |         if (segDist(e.x, e.y, s.x1, s.y1, s.x2, s.y2) < 15) return true;
 198 |       }
 199 |     }
 200 |     return false;
 201 |   }
```
</details>

---

<a id="tank-11"></a>
### 11. `kimi 3.1 p ExH`（A 级 · 988 行 · ⚔ 诸神/纯组队 · 5v8国模传盾劳模）

- **完整源码**：[`algorithms/pure-squad-ffa/kimi-3-1-p-exh.js`](../../algorithms/pure-squad-ffa/kimi-3-1-p-exh.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★★☆` ｜ 正面进攻 `★★★☆☆` ｜ 团队协作 `★★★★☆` ｜ 帧耗时工程 `★★★★☆`
- **💪 为什么强**：寻路细节和特殊弹种识别做得非常细致：用 navLos() 自动拉直 BFS 格子锯齿路径抄近路；用 reflectPoint() 精确镜像敌人位置找弹墙狙击角；并专门识别追踪导弹与碎片炸弹单独建轨。
- **🔍 短板 / 避坑复盘**：scanBankShot() L536 每帧对全图墙体做 filter + map + sort 产生不少临时数组分配；进攻策略偏中庸，单局爆发击杀数不如 Neon/Opus。

#### ✂️ 丝滑抄近路 精选代码：实体网格安全检查 clearAt + 路径拉直 navLos（[`第 111 ~ 158 行`](../../algorithms/pure-squad-ffa/kimi-3-1-p-exh.js#L111-L158)）
> **实战效果**：普通 BFS 只能走直角锯齿，navLos 检查中点和终点实体净空后直接拉直斜切，跑图与抢盾快人一步！

**📝 逐行教学批注：**
- **[第 122 行](../../algorithms/pure-squad-ffa/kimi-3-1-p-exh.js#L122) · `3×3 局部查`**：只检查目标所在格周围 3×3 范围的 hWalls/vWalls，O(1) 判定该点离墙够不够安全。
- **[第 144 行](../../algorithms/pure-squad-ffa/kimi-3-1-p-exh.js#L144) · `安全拉直`**：有视线还不算完，必须同时确认中点和终点都留足 tankR+4 净空才允许拉直抄近路，避免斜切撞墙角！
- **[第 151 行](../../algorithms/pure-squad-ffa/kimi-3-1-p-exh.js#L151) · `弹种特化`**：专门区分追踪导弹（homing）和碎片炸弹（frag），不按普通直线子弹错误预测它们的轨迹！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/kimi-3-1-p-exh.js L111-L158）</summary>

```javascript
 111 | function clearAt(x, y, radius) {
 112 |   if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
 113 |   if (x < pad + radius || x > pad + width - radius ||
 114 |       y < pad + radius || y > pad + height - radius) return false;
 115 | 
 116 |   const r = Math.floor((y - pad) / cs);
 117 |   const c = Math.floor((x - pad) / cs);
 118 |   const rr2 = radius * radius;
 119 |   const h = maze.hWalls || [];
 120 |   const v = maze.vWalls || [];
 121 | 
 122 |   for (let rr = r - 1; rr <= r + 1; rr++) {
 123 |     if (rr < 0 || rr >= rows) continue;
 124 |     for (let cc = c - 1; cc <= c + 1; cc++) {
 125 |       if (cc < 0 || cc >= cols) continue;
 126 |       const x1 = pad + cc * cs;
 127 |       const x2 = x1 + cs;
 128 |       const y1 = pad + rr * cs;
 129 |       const y2 = y1 + cs;
 130 | 
 131 |       if (h[rr] && h[rr][cc] &&
 132 |           pointSegD2(x, y, x1, y1, x2, y1) < rr2) return false;
 133 |       if (h[rr + 1] && h[rr + 1][cc] &&
 134 |           pointSegD2(x, y, x1, y2, x2, y2) < rr2) return false;
 135 |       if (v[rr] && v[rr][cc] &&
 136 |           pointSegD2(x, y, x1, y1, x1, y2) < rr2) return false;
 137 |       if (v[rr] && v[rr][cc + 1] &&
 138 |           pointSegD2(x, y, x2, y1, x2, y2) < rr2) return false;
 139 |     }
 140 |   }
 141 |   return true;
 142 | }
 143 | 
 144 | function navLos(a, b) {
 145 |   if (!los(a.x, a.y, b.x, b.y)) return false;
 146 |   const mx = (a.x + b.x) * 0.5;
 147 |   const my = (a.y + b.y) * 0.5;
 148 |   return clearAt(mx, my, tankR + 4) && clearAt(b.x, b.y, tankR + 3);
 149 | }
 150 | 
 151 | function isMissile(b) {
 152 |   return b.type === "missile" || b.type === "homing";
 153 | }
 154 | 
 155 | function isFrag(b) {
 156 |   return b.type === "frag" || b.type === "bomb";
 157 | }
 158 | 
```
</details>

#### 🪞 几何优雅 精选代码：光学镜像法求弹墙狙击角 reflectPoint（[`第 524 ~ 558 行`](../../algorithms/pure-squad-ffa/kimi-3-1-p-exh.js#L524-L558)）
> **实战效果**：用初中物理「平面镜成像」直接把敌人镜像到墙对面，一条直线连过去就是精准一跳弹墙角，无需盲扫 360°！

**📝 逐行教学批注：**
- **[第 525 行](../../algorithms/pure-squad-ffa/kimi-3-1-p-exh.js#L525) · `平面镜公式`**：竖直墙镜像 (2·x_wall - x, y)，水平墙镜像 (x, 2·y_wall - y)，两行代码秒解光学反射角！
- **[第 549 行](../../algorithms/pure-squad-ffa/kimi-3-1-p-exh.js#L549) · `剪枝加速`**：只取离自己和目标最近的 7 面墙做镜像测试，兼顾命中率与算力。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/kimi-3-1-p-exh.js L524-L558）</summary>

```javascript
 524 | function reflectPoint(p, wall) {
 525 |   if (Math.abs(wall.x2 - wall.x1) < 0.01) {
 526 |     return { x: 2 * wall.x1 - p.x, y: p.y };
 527 |   }
 528 |   if (Math.abs(wall.y2 - wall.y1) < 0.01) {
 529 |     return { x: p.x, y: 2 * wall.y1 - p.y };
 530 |   }
 531 |   return null;
 532 | }
 533 | 
 534 | function scanBankShot() {
 535 |   if (!target || !Array.isArray(maze.walls)) return null;
 536 |   const w = weapon || "normal";
 537 |   const walls = maze.walls.filter(function (s) {
 538 |     return Math.abs(s.x2 - s.x1) < 0.01 || Math.abs(s.y2 - s.y1) < 0.01;
 539 |   }).map(function (s) {
 540 |     const mx = (s.x1 + s.x2) * 0.5;
 541 |     const my = (s.y1 + s.y2) * 0.5;
 542 |     return {
 543 |       wall: s,
 544 |       score: Math.min(
 545 |         Math.hypot(mx - me.x, my - me.y),
 546 |         Math.hypot(mx - target.x, my - target.y)
 547 |       )
 548 |     };
 549 |   }).sort(function (a, b) {
 550 |     return a.score - b.score;
 551 |   }).slice(0, 7).map(function (v) {
 552 |     return v.wall;
 553 |   });
 554 | 
 555 |   const predicted = {
 556 |     x: target.x + target.vx * (w === "laser" ? 0 : 0.32),
 557 |     y: target.y + target.vy * (w === "laser" ? 0 : 0.32)
 558 |   };
```
</details>

---

<a id="tank-12"></a>
### 12. `Step 5 ExH`（A 级 · 673 行 · ⚔ 诸神/纯组队 · 暴露度控图专家）

- **完整源码**：[`algorithms/pure-squad-ffa/step-5-exh.js`](../../algorithms/pure-squad-ffa/step-5-exh.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★☆☆` ｜ 正面进攻 `★★★☆☆` ｜ 团队协作 `★★★☆☆` ｜ 帧耗时工程 `★★★★☆`
- **💪 为什么强**：非常有战术意识的一份精简代码！不仅躲子弹，还专门写了 exposureAt(x, y) 评估每个坐标暴露在多少敌人炮口锥形射界内（拿激光的敌人权重 ×1.45），再结合 9 动作前向推演主动找掩体，极少在开阔十字路口暴毙。
- **🔍 短板 / 避坑复盘**：simulateAction() 推演步长 0.12s（较粗）且只检查 k=2 和 k=6 两步的暴露度；进攻端缺乏破盾无敌帧控枪，正面火拼压制力一般。

#### 🛡️ 掩体意识 精选代码：地形暴露度热图评估 exposureAt + 动态道具估值（[`第 182 ~ 217 行`](../../algorithms/pure-squad-ffa/step-5-exh.js#L182-L217)）
> **实战效果**：能“看见”每个敌人炮口前方危险扇区，自动把开阔十字路口标成高危红区，优先借墙角掩体推进！

**📝 逐行教学批注：**
- **[第 190 行](../../algorithms/pure-squad-ffa/step-5-exh.js#L190) · `炮口扇区`**：敌人朝向偏差 < 0.2 rad 扣 58 分、0.2~0.55 rad 扣 24 分，精准量化“被瞄准的危险感”。
- **[第 192 行](../../algorithms/pure-squad-ffa/step-5-exh.js#L192) · `武器加权`**：对方手里拿激光直接危险度 ×1.45，瞬间拉响最高警报躲掩体！
- **[第 211 行](../../algorithms/pure-squad-ffa/step-5-exh.js#L211) · `边际递减`**：已有护盾时盾箱价值从 190 暴跌到 22，手持高级武器时自动忽略低级武器，绝不贪小失大。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/step-5-exh.js L182-L217）</summary>

```javascript
 182 |   function exposureAt(x, y) {
 183 |     let total = 0;
 184 |     for (let i = 0; i < enemies.length; i++) {
 185 |       const e = enemies[i];
 186 |       const d = Math.hypot(x - e.x, y - e.y);
 187 |       if (d > 430 || d < 1) continue;
 188 |       if (!los(e.x, e.y, x, y)) continue;
 189 |       const aimDiff = Math.abs(wrap(Math.atan2(y - e.y, x - e.x) - (e.angle || 0)));
 190 |       if (aimDiff < 0.55) {
 191 |         let w = aimDiff < 0.2 ? 58 : 24;
 192 |         if (e.powerup === 'laser') w *= 1.45;
 193 |         else if (e.powerup === 'gatling' || e.powerup === 'shotgun') w *= 1.18;
 194 |         total += (1 - d / 430) * w;
 195 |       }
 196 |     }
 197 |     return me.hasShield ? total * 0.55 : total;
 198 |   }
 199 | 
 200 |   const rank = { gatling: 2, shotgun: 3, frag: 4, missile: 5, laser: 6 };
 201 | 
 202 |   function pickupValue(type) {
 203 |     const base = {
 204 |       shield: 190,
 205 |       laser: 175,
 206 |       missile: 158,
 207 |       frag: 132,
 208 |       shotgun: 122,
 209 |       gatling: 110
 210 |     }[type] || 80;
 211 |     if (type === 'shield') return me.hasShield ? 22 : base;
 212 |     let v = base;
 213 |     if (!me.powerup) v += 30;
 214 |     else if ((me.powerupCharges || 0) <= 0) v += 10;
 215 |     else if ((rank[type] || 0) <= (rank[me.powerup] || 0)) v -= 65;
 216 |     return v;
 217 |   }
```
</details>

#### 🎮 轨迹前瞻 精选代码：9 动作带轴向滑动的前向模拟 simulateAction（[`第 595 ~ 629 行`](../../algorithms/pure-squad-ffa/step-5-exh.js#L595-L629)）
> **实战效果**：向前模拟 0.72 秒车身运动并支持撞墙后沿单轴滑动，选出既安全又贴近战术目标的走位！

**📝 逐行教学批注：**
- **[第 613 行](../../algorithms/pure-squad-ffa/step-5-exh.js#L613) · `贴墙滑动`**：斜撞墙时分别测试仅沿 X 或仅沿 Y 移动，模拟真实游戏里的贴墙滑行手感。
- **[第 627 行](../../algorithms/pure-squad-ffa/step-5-exh.js#L627) · `反贴死角`**：终点离墙不足 16px 直接重罚 -40 分，天生讨厌钻死角。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/step-5-exh.js L595-L629）</summary>

```javascript
 595 |   function simulateAction(action) {
 596 |     let x = me.x;
 597 |     let y = me.y;
 598 |     let a = me.angle;
 599 |     let collided = false;
 600 |     let score = 0;
 601 |     const step = 0.12;
 602 | 
 603 |     for (let k = 0; k <= 6; k++) {
 604 |       const t = k * step;
 605 |       if (k > 0) {
 606 |         a = wrap(a + action.turn * turnSpeed * step);
 607 |         const sp = action.move > 0 ? tankSpeed * action.move : reverseSpeed * action.move;
 608 |         const nx = x + Math.cos(a) * sp * step;
 609 |         const ny = y + Math.sin(a) * sp * step;
 610 |         if (isFree(nx, ny, tankRadius + 1)) {
 611 |           x = nx;
 612 |           y = ny;
 613 |         } else if (isFree(nx, y, tankRadius + 1)) {
 614 |           x = nx;
 615 |           collided = true;
 616 |         } else if (isFree(x, ny, tankRadius + 1)) {
 617 |           y = ny;
 618 |           collided = true;
 619 |         } else {
 620 |           collided = true;
 621 |         }
 622 |       }
 623 |       score -= dangerAt(x, y, t) * (k === 0 ? 1.1 : 1);
 624 |       if (k === 2 || k === 6) score -= exposureAt(x, y);
 625 |     }
 626 | 
 627 |     if (!isFree(x, y, 16)) score -= 40;
 628 |     return { x: x, y: y, angle: a, score: score, collided: collided };
 629 |   }
```
</details>

---

<a id="tank-13"></a>
### 13. `Hy 4 ExH`（A 级 · 621 行 · ⚔ 诸神/纯组队 · 静态距离场战术家）

- **完整源码**：[`algorithms/pure-squad-ffa/hy-4-exh.js`](../../algorithms/pure-squad-ffa/hy-4-exh.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★★☆` ｜ 正面进攻 `★★★☆☆` ｜ 团队协作 `★★★☆☆` ｜ 帧耗时工程 `★★★★★`
- **💪 为什么强**：把游戏图形学里的「有符号距离场（SDF）」搬进了坦克 AI！每局开场一次性预计算全图 24px 网格的墙体距离场存入 Float32Array，运行期用双线性插值 O(1) 瞬间查任意点离墙净空，工程优雅度极高。
- **🔍 短板 / 避坑复盘**：safeShot() L331-351 同时拦截了未来前进/后退共 7 个位置点的 23~30px 范围，非常安全但有时过于谨慎，会错失狭窄走廊里的先手击杀窗口。

#### 🚀 O(1) 黑科技 精选代码：游戏引擎级技巧：预计算墙体距离场 + 双线性插值（[`第 78 ~ 112 行`](../../algorithms/pure-squad-ffa/hy-4-exh.js#L78-L112)）
> **实战效果**：每局只算 1 次全图距离场，之后每帧查墙距只需 4 次数组读取 + 线性插值，快到几乎零耗时！

**📝 逐行教学批注：**
- **[第 80 行](../../algorithms/pure-squad-ffa/hy-4-exh.js#L80) · `静态距离场`**：把迷宫切分成 24px 网格，用紧凑的 Float32Array 存下每个格点到最近墙壁的精确距离。
- **[第 107 行](../../algorithms/pure-squad-ffa/hy-4-exh.js#L107) · `双线性插值`**：查任意浮点坐标 (x,y) 时取周围 4 个格点平滑插值，实现图形学经典的平滑连续距离场！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/hy-4-exh.js L78-L112）</summary>

```javascript
  78 |   if (!M.wg || M.wgKey !== wkey) {
  79 |     var GS = 24, gw = Math.floor(MW / GS) + 2, gh = Math.floor(MH / GS) + 2;
  80 |     var arr = new Float32Array(gw * gh), segs = [];
  81 |     for (var i = 0; i < WALLS.length; i++) {
  82 |       var w = WALLS[i]; if (!w) continue;
  83 |       segs.push([num(w.x1, 0), num(w.y1, 0), num(w.x2, 0), num(w.y2, 0)]);
  84 |     }
  85 |     for (var gy = 0; gy < gh; gy++) for (var gx = 0; gx < gw; gx++) {
  86 |       var px = PAD + gx * GS, py = PAD + gy * GS, best = 1e9;
  87 |       for (var k = 0; k < segs.length; k++) {
  88 |         var s = segs[k], dx = s[2] - s[0], dy = s[3] - s[1], L2 = dx * dx + dy * dy;
  89 |         var t = L2 > EPS ? cl(((px - s[0]) * dx + (py - s[1]) * dy) / L2, 0, 1) : 0;
  90 |         var d = dst(px, py, s[0] + t * dx, s[1] + t * dy);
  91 |         if (d < best) best = d;
  92 |       }
  93 |       best = Math.min(best, px - MINX, MAXX - px, py - MINY, MAXY - py);
  94 |       arr[gy * gw + gx] = best;
  95 |     }
  96 |     /* axis aligned wall lines, used for mirror (bank shot) angles */
  97 |     var lines = [];
  98 |     for (var q = 0; q < segs.length; q++) {
  99 |       var z = segs[q];
 100 |       if (Math.abs(z[0] - z[2]) < 1) lines.push({ v: true,  c: (z[0] + z[2]) / 2, a: Math.min(z[1], z[3]), b: Math.max(z[1], z[3]) });
 101 |       else if (Math.abs(z[1] - z[3]) < 1) lines.push({ v: false, c: (z[1] + z[3]) / 2, a: Math.min(z[0], z[2]), b: Math.max(z[0], z[2]) });
 102 |     }
 103 |     M.wg = { g: GS, gw: gw, gh: gh, arr: arr, segs: segs, lines: lines };
 104 |     M.wgKey = wkey;
 105 |   }
 106 |   var WG = M.wg;
 107 |   var clearance = function (x, y) {
 108 |     var fx = cl((x - PAD) / WG.g, 0, WG.gw - 1.001), fy = cl((y - PAD) / WG.g, 0, WG.gh - 1.001);
 109 |     var ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, a = WG.arr, w = WG.gw;
 110 |     var v00 = a[iy * w + ix], v10 = a[iy * w + ix + 1], v01 = a[(iy + 1) * w + ix], v11 = a[(iy + 1) * w + ix + 1];
 111 |     return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
 112 |   };
```
</details>

#### 🛡️ 零自杀铁壁 精选代码：7 点未来位严格防自杀门 safeShot（[`第 327 ~ 354 行`](../../algorithms/pure-squad-ffa/hy-4-exh.js#L327-L354)）
> **实战效果**：同时预测自己未来前进/后退 0.12s/0.26s/0.42s 共 7 个落点，确保散弹/激光反弹绝对打不到自己！

**📝 逐行教学批注：**
- **[第 337 行](../../algorithms/pure-squad-ffa/hy-4-exh.js#L337) · `散弹包络`**：面对有散射角的武器，自动展开 5 条扇形射线全包络校验，不留丝毫死角。
- **[第 348 行](../../algorithms/pure-squad-ffa/hy-4-exh.js#L348) · `时空剪枝`**：超过 1.35 秒后才反弹回来的远距流弹不再误拦，因为到那时自己早就开走了！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/hy-4-exh.js L327-L354）</summary>

```javascript
 327 |   var safeShot = function (ang, maxB, maxD, spread, isLaser) {
 328 |     var c = cos(ang), s = sin(ang);
 329 |     if (!los(mx, my, mx + c * 24, my + s * 24)) return false;       // muzzle into wall
 330 |     if (clearance(mx + c * 18, my + s * 18) < 9) return false;
 331 |     var fut = [{ x: mx, y: my }], taus = [0.12, 0.26, 0.42];
 332 |     for (var i = 0; i < taus.length; i++) {
 333 |       var t = taus[i];
 334 |       fut.push({ x: mx + c * FSPD * t, y: my + s * FSPD * t });
 335 |       fut.push({ x: mx - c * RSPD * t, y: my - s * RSPD * t });
 336 |     }
 337 |     var rays = spread > 0 ? [ang - spread, ang - spread * 0.5, ang, ang + spread * 0.5, ang + spread] : [ang];
 338 |     for (var r = 0; r < rays.length; r++) {
 339 |       var segs = cast(mx, my, rays[r], maxB, maxD);
 340 |       if (!segs || !segs.length) continue;
 341 |       var f0 = normSeg(segs[0], mx, my);
 342 |       if (dst(f0.x1, f0.y1, f0.x2, f0.y2) < 25) return false;      // immediate reverse bounce
 343 |       var acc = 0;
 344 |       for (var k = 0; k < segs.length; k++) {
 345 |         var sg = normSeg(segs[k], mx, my), L = dst(sg.x1, sg.y1, sg.x2, sg.y2);
 346 |         var bi = sg.bi; acc += L;
 347 |         if (bi < 1) continue;
 348 |         if (!isLaser && acc > BSPD * 1.35) continue;                 // arrives late, we will have moved
 349 |         var tol = isLaser ? 30 : 23;
 350 |         for (var u = 0; u < fut.length; u++) if (segD(sg, fut[u].x, fut[u].y) < tol) return false;
 351 |       }
 352 |     }
 353 |     return true;
 354 |   };
```
</details>

---

<a id="tank-14"></a>
### 14. `qwen 4 MAX`（A 级 · 522 行 · ⚔ 诸神/纯组队 · 流弹缓冲收官专家）

- **完整源码**：[`algorithms/pure-squad-ffa/qwen-4-max.js`](../../algorithms/pure-squad-ffa/qwen-4-max.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★★☆` ｜ 正面进攻 `★★★☆☆` ｜ 团队协作 `★★★☆☆` ｜ 帧耗时工程 `★★★★★`
- **💪 为什么强**：仅 522 行就实现了跨帧子弹目标跟踪器（Bullet Tracker）与 raycast 折线缓存：只要一颗子弹没发生新反弹，就完全复用上一帧的反弹折线，大幅省掉重复射线计算；且专门处理了碎片炸弹引爆后的破片扩散区与终局 1.8s 流弹保命期！
- **🔍 短板 / 避坑复盘**：进攻逻辑以直线直射为主，高阶弹墙狙击覆盖面小于 Opus / Neon / Carbon。

#### ⚡ 帧预算大师 精选代码：跨帧子弹跟踪器 + 弹道 raycast 缓存复用（[`第 78 ~ 103 行`](../../algorithms/pure-squad-ffa/qwen-4-max.js#L78-L103)）
> **实战效果**：给每颗飞行子弹建立跨帧身份追踪，未反弹、未变向的子弹直接复用缓存折线，CPU 开销直降 70%！

**📝 逐行教学批注：**
- **[第 85 行](../../algorithms/pure-squad-ffa/qwen-4-max.js#L85) · `帧间关联`**：按上一帧位置 + v/60 预测本帧位置，用最小距离匹配把无 ID 的子弹流连成跨帧轨道！
- **[第 95 行](../../algorithms/pure-squad-ffa/qwen-4-max.js#L95) · `精准失效`**：只有当反弹次数改变、角度偏移 > 0.035 rad 或超 0.4s 时才清缓存重算射线，极致省算力。
- **[第 103 行](../../algorithms/pure-squad-ffa/qwen-4-max.js#L103) · `终局冷静`**：所有敌人死光进入 1.8s 胜负缓冲期且场上无子弹时，立刻停车零风险坐等拿分！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/qwen-4-max.js L78-L103）</summary>

```javascript
  78 |   // ================= 子弹跟踪 + 弹道 raycast 缓存 =================
  79 |   const tracks = M.tracks;
  80 |   for (const t of tracks) t.seen = false;
  81 |   for (const b of bullets) {
  82 |     let best = null, bd = 169;
  83 |     for (const t of tracks) {
  84 |       if (t.seen || t.owner !== b.ownerId || t.type !== b.type) continue;
  85 |       const px = t.x + t.vx / 60, py = t.y + t.vy / 60;
  86 |       const d2 = (b.x - px) * (b.x - px) + (b.y - py) * (b.y - py);
  87 |       if (d2 < bd && (t.bounces === b.bounces || d2 < 49)) { best = t; bd = d2; }
  88 |     }
  89 |     if (!best) {
  90 |       best = { owner: b.ownerId, type: b.type, ray: null, rayT: -9, rayB: -1, rayA: 0, cum: null, total: 0 };
  91 |       tracks.push(best);
  92 |     }
  93 |     best.seen = true;
  94 |     const na = Math.atan2(b.vy, b.vx);
  95 |     if (best.ray && (best.rayB !== b.bounces || Math.abs(adiff(na, best.rayA)) > 0.035 || T - best.rayT > 0.4)) best.ray = null;
  96 |     best.x = b.x; best.y = b.y; best.vx = b.vx; best.vy = b.vy;
  97 |     best.age = b.age; best.life = b.lifeLeft; best.bounces = b.bounces;
  98 |     best.r = b.radius || 3.5; best.ang = na; best.spd = Math.hypot(b.vx, b.vy) || BSPD;
  99 |   }
 100 |   let k2 = 0;
 101 |   for (let i = 0; i < tracks.length; i++) if (tracks[i].seen) tracks[k2++] = tracks[i];
 102 |   tracks.length = k2;
 103 |   if (buffer && tracks.length === 0) return { move: 0, turn: 0, fire: false };
```
</details>

#### 💣 细节拉满 精选代码：碎片炸弹两阶段模型（飞行期 → 爆片扩散区）（[`第 145 ~ 166 行`](../../algorithms/pure-squad-ffa/qwen-4-max.js#L145-L166)）
> **实战效果**：不只是把炸弹当普通球，而是建出“爆炸前小圈 → 爆炸瞬间 95px 破片圈”的两阶段时空模型！

**📝 逐行教学批注：**
- **[第 154 行](../../algorithms/pure-squad-ffa/qwen-4-max.js#L154) · `破片建模`**：炸弹寿命结束后的 0.5 秒内自动切为 95px 破片扩散预警圈，比只躲弹体的 AI 提前半秒撤出爆心！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/qwen-4-max.js L145-L166）</summary>

```javascript
 145 |   const threatAt = (th, tt) => {
 146 |     const t = th.t;
 147 |     if (t.type === 'frag') {
 148 |       if (tt > t.life + 0.5) return null;
 149 |       const te = Math.min(tt, t.life);
 150 |       let ex, ey;
 151 |       const rp = t.ray && t.ray.length ? rayPos(t, te) : null;
 152 |       if (rp) { ex = rp.x; ey = rp.y; } else { ex = t.x + t.vx * te; ey = t.y + t.vy * te; }
 153 |       if (tt < t.life) return { x: ex, y: ey, R: 40, kill: 18 };
 154 |       const k = (tt - t.life) / 0.5; // 爆炸破片扩散区
 155 |       return { x: ex, y: ey, R: 95 - 55 * k, kill: 62 - 32 * k };
 156 |     }
 157 |     if (tt > t.life) return null;
 158 |     if (th.homing) return { x: t.x + t.vx * tt * 0.85, y: t.y + t.vy * tt * 0.85, R: 52, kill: 26 };
 159 |     let x, y;
 160 |     const rp = t.ray && t.ray.length ? rayPos(t, tt) : null;
 161 |     if (rp) { x = rp.x; y = rp.y; }
 162 |     else if (t.ray && t.ray.length) return null;
 163 |     else { x = t.x + t.vx * tt; y = t.y + t.vy * tt; }
 164 |     const kr = TR + t.r - 0.5;
 165 |     return { x, y, R: kr + 24, kill: kr + 2 };
 166 |   };
```
</details>

---

<a id="tank-15"></a>
### 15. `glm 5 (电台版)`（A 级 · 943 行 · 📡 通信联盟 · 蓝盾三层协防手）

- **完整源码**：[`algorithms/radio-alliance/glm-5.js`](../../algorithms/radio-alliance/glm-5.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★☆☆` ｜ 正面进攻 `★★★☆☆` ｜ 团队协作 `★★★★☆` ｜ 帧耗时工程 `★★★★☆`
- **💪 为什么强**：架构非常工整，是初学者学习「反射层 → 6维效用决策层 → 电台协商层」分层解耦的绝佳蓝本；包含完整的挡枪保护 tBlockChance()、抢盾秒传 tPowerupActions() 与电台三态闭环，7v7 中多次送出关键传盾。
- **🔍 短板 / 避坑复盘**：【经典反面教材】在 L517、L523、L653 多处把引擎传入的 threatLevel（实际 0~250）误当成 0~1 小数与 0.7 比较！导致只要自身受一丁点威胁就误判为“濒死”，频繁广播 DECOY_HOLD 或扣下护盾不传队友，白白拉低了它的真实实力上限！

#### ✨ 清晰可读 精选代码：反射层矢量合力避弹 tDodge + 垂直脱险（[`第 99 ~ 131 行`](../../algorithms/radio-alliance/glm-5.js#L99-L131)）
> **实战效果**：对所有 0.85s 内逼近的子弹求最近交会点，按紧急度叠加排斥合力；弹道正中眉心时自动取垂直方向侧移！

**📝 逐行教学批注：**
- **[第 110 行](../../algorithms/radio-alliance/glm-5.js#L110) · `最近时刻`**：用向量投影求出子弹飞到离我最近处的剩余时间 t，只关心未来 0.85 秒内的真实威胁。
- **[第 119 行](../../algorithms/radio-alliance/glm-5.js#L119) · `奇异点处理`**：如果子弹正对车心飞来（el < 0.5），逃离向量会退化成零向量！这里立刻取速度的垂直法向量 (-vy, vx) 侧身躲开，非常细致！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/glm-5.js L99-L131）</summary>

```javascript
  99 | function tDodge(state) {
 100 |   var me = state.me, C = state.constants;
 101 |   var R = (C.tankRadius || 16) + 12;
 102 |   var ax = 0, ay = 0, wsum = 0;
 103 |   var bullets = state.bullets || [];
 104 |   for (var i = 0; i < bullets.length; i++) {
 105 |     var b = bullets[i];
 106 |     if (b.lifeLeft != null && b.lifeLeft <= 0) continue;
 107 |     var vv = b.vx * b.vx + b.vy * b.vy;
 108 |     if (vv < 4) continue;
 109 |     var rx = me.x - b.x, ry = me.y - b.y;
 110 |     var t = -(rx * b.vx + ry * b.vy) / vv;           // 到最近交会点的剩余时间
 111 |     if (t < 0 || t > 0.85) continue;
 112 |     var cx = b.x + b.vx * t, cy = b.y + b.vy * t;
 113 |     var cd = tDist(me.x, me.y, cx, cy);
 114 |     var rr = R + (b.radius || 5);
 115 |     if (cd >= rr) continue;
 116 |     var w = (1 - t / 0.85) * (1 - cd / rr);          // 越近越急
 117 |     var ex = me.x - cx, ey = me.y - cy;
 118 |     var el = Math.sqrt(ex * ex + ey * ey);
 119 |     if (el < 0.5) {                                   // 弹道几乎正中：取垂直于弹速的方向
 120 |       ex = -b.vy; ey = b.vx;
 121 |       el = Math.sqrt(ex * ex + ey * ey) || 1;
 122 |       if (ex * rx + ey * ry < 0) { ex = -ex; ey = -ey; }
 123 |     }
 124 |     ax += ex / el * w;
 125 |     ay += ey / el * w;
 126 |     wsum += w;
 127 |   }
 128 |   if (wsum < 0.08) return null;
 129 |   var l = Math.sqrt(ax * ax + ay * ay) || 1;
 130 |   return { x: ax / l, y: ay / l, w: wsum };
 131 | }
```
</details>

#### ⚠️ 必看大坑 精选代码：⚠️ 教科书级避坑：L517 & L653 量纲误判！（[`第 508 ~ 529 行`](../../algorithms/radio-alliance/glm-5.js#L508-L529)）
> **实战效果**：因为把 0~250 的 threatLevel 当成 0~1，只要威胁度 > 0.7 就以为自己快死了，结果好心写的传盾救队友经常被 !imCritical 拦截！

**📝 逐行教学批注：**
- **[第 517 行](../../algorithms/radio-alliance/glm-5.js#L517) · `致命量纲坑`**：快看这一行：imCritical = !me.hasShield && (me.threatLevel || 0) > 0.7！引擎的 threatLevel 是 0~250，稍微靠近敌人就是 15~80，远超 0.7！
- **[第 518 行](../../algorithms/radio-alliance/glm-5.js#L518) · `连锁后果`**：由于 imCritical 几乎恒为 true，一旦自己掉盾就很难把盾传给更惨的队友；同理 L653 也会误判被缠住。把 0.7 改成 70（或学 hy4 加 n01()）立刻脱胎换骨！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/glm-5.js L508-L529）</summary>

```javascript
 508 |   if (me.powerup === 'shield') {
 509 |     /* 1) 有无盾队友 → 秒传救他（除非我自己濒死，先自保才能继续传） */
 510 |     var need = null, ns = -1e9;
 511 |     for (i = 0; i < allies.length; i++) {
 512 |       var a = allies[i];
 513 |       if (a.hasShield) continue;
 514 |       var sc = tPressure(state, a) * 40 + (a.threatLevel || 0) * 70 - tDist(me.x, me.y, a.x, a.y) / 70;
 515 |       if (sc > ns) { ns = sc; need = a; }
 516 |     }
 517 |     var imCritical = !me.hasShield && (me.threatLevel || 0) > 0.7;
 518 |     if (need && !imCritical) { res.transferTo = need.id; return res; }
 519 |     /* 2) 自己无盾且处境危险 / 正在进攻 → 自用 */
 520 |     if (!me.hasShield) {
 521 |       var near = tNearest(state.enemies || [], me.x, me.y, 340);
 522 |       var attacking = M.plan && (M.plan.intent === 'PINCER_ATTACK' || M.plan.intent === 'FOCUS_FIRE');
 523 |       if ((me.threatLevel || 0) > 0.28 || near || (attacking && tNearest(state.enemies || [], me.x, me.y, 460))) {
 524 |         res.useShield = true;
 525 |       }
 526 |     }
 527 |     /* 3) 全队有盾 → 留作战地医疗预备盾 */
 528 |     return res;
 529 |   }
```
</details>

---

<a id="tank-16"></a>
### 16. `step 5 (电台版)`（A 级 · 1492 行 · 📡 通信联盟 · 红旗预判大师）

- **完整源码**：[`algorithms/radio-alliance/step-5.js`](../../algorithms/radio-alliance/step-5.js)
- **五维评分**：寻路过弯 `★★★☆☆` ｜ 物理弹道 `★★★☆☆` ｜ 正面进攻 `★★★★☆` ｜ 团队协作 `★★★★★` ｜ 帧耗时工程 `★★★☆☆`
- **💪 为什么强**：团队意图建模极其浪漫且深刻：独创 shieldPromise() 同时监听队友电报和观察持盾队友冲向盾箱的速度点积，预判到“盾马上到”就主动前压；firingPos() 沿敌坦周围 10 个角度采样解算最佳反侧交叉火力点，4v4 中砍下 14 杀。
- **🔍 短板 / 避坑复盘**：【为什么 1492 行在 7v7 仅拿 1 杀？】逻辑分支极多、开火前叠加了 endgameShotAllowed + friendlySafe + raySafe 多重保守闸门；在 14 坦狭小 16×8 迷宫里队友密集，多重保守闸门叠加后开火窗口被大幅压缩，反而被精简果断的 Sonnet(439行) 抢尽风头！

#### 🔮 团队默契 精选代码：护盾承诺预判 shieldPromise（电报 + 视觉双通道）（[`第 213 ~ 248 行`](../../algorithms/radio-alliance/step-5.js#L213-L248)）
> **实战效果**：无论队友发了电报还是默默朝盾箱加速，step 5 都能提前感知“护盾在路上”，立刻切换为大胆压制打法！

**📝 逐行教学批注：**
- **[第 219 行](../../algorithms/radio-alliance/step-5.js#L219) · `通道一：电台`**：监听 3.5 秒内收到的 GOING_SHIELD_PASS 电报，直接信任队友的送盾承诺。
- **[第 237 行](../../algorithms/radio-alliance/step-5.js#L237) · `通道二：视觉`**：就算队友是不会发电台的混战 AI（如 Carbon H），只要它满盾且速度向量点积 dot > 0 冲向盾箱，依然能读懂它的意图！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/step-5.js L213-L248）</summary>

```javascript
 213 |   function shieldPromise() {
 214 |     if (me.hasShield || lastMan) return false;
 215 | 
 216 |     for (let i = 0; i < msgs.length; i++) {
 217 |       const m = msgs[i];
 218 |       if (m && !same(m.fromId, me.id) &&
 219 |           now - (+m.time || 0) <= 3.5 && toMe(m) &&
 220 |           m.intent === "GOING_SHIELD_PASS") {
 221 |         return true;
 222 |       }
 223 |     }
 224 | 
 225 |     for (let i = 0; i < allies.length; i++) {
 226 |       const a = allies[i];
 227 |       if (!a.hasShield) continue;
 228 |       for (let j = 0; j < powerups.length; j++) {
 229 |         const item = powerups[j];
 230 |         if (item.type !== "shield") continue;
 231 |         const da = dxy(a.x, a.y, item.x, item.y);
 232 |         const dm = dxy(me.x, me.y, item.x, item.y);
 233 |         let de = Infinity;
 234 |         for (let k = 0; k < enemies.length; k++) {
 235 |           de = Math.min(de, dxy(enemies[k].x, enemies[k].y, item.x, item.y));
 236 |         }
 237 |         const dot = (+a.vx || 0) * (item.x - a.x) +
 238 |                     (+a.vy || 0) * (item.y - a.y);
 239 |         if (da < 240 && da < de && (dot > 0 || da < dm) &&
 240 |             los(a.x, a.y, item.x, item.y)) {
 241 |           return true;
 242 |         }
 243 |       }
 244 |     }
 245 |     return false;
 246 |   }
 247 | 
 248 |   const expectedShield = shieldPromise();
```
</details>

#### 📐 战术站位 精选代码：10 向交叉火力射位求解器 firingPos（[`第 341 ~ 391 行`](../../algorithms/radio-alliance/step-5.js#L341-L391)）
> **实战效果**：绕着敌方目标采样 10 个候选射位，专门避开队友射界、拉开夹击角度，形成教科书级交叉火力网！

**📝 逐行教学批注：**
- **[第 343 行](../../algorithms/radio-alliance/step-5.js#L343) · `对侧基准`**：如果有配合队友 opposite，基准角直接定在队友的 180° 反方向，天然形成夹击！
- **[第 368 行](../../algorithms/radio-alliance/step-5.js#L368) · `防扎堆`**：离任意队友 < 65px 直接扣 30 分，防止友军扎堆被一发散弹/炸弹一锅端。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/step-5.js L341-L391）</summary>

```javascript
 341 |   function firingPos(e, range, opposite, preferEscape) {
 342 |     const base = opposite
 343 |       ? Math.atan2(opposite.y - e.y, opposite.x - e.x) + Math.PI
 344 |       : Math.atan2(me.y - e.y, me.x - e.x);
 345 |     const offsets = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 2.2, -2.2, Math.PI];
 346 |     let best = null;
 347 |     let bestScore = -1e9;
 348 | 
 349 |     for (let i = 0; i < offsets.length; i++) {
 350 |       const a = base + offsets[i];
 351 |       const px = e.x + Math.cos(a) * range;
 352 |       const py = e.y + Math.sin(a) * range;
 353 |       if (!inside(px, py)) continue;
 354 | 
 355 |       const visible = los(px, py, e.x, e.y);
 356 |       let s = (visible ? 45 : 0) -
 357 |         dxy(me.x, me.y, px, py) * 0.035 -
 358 |         Math.abs(dxy(px, py, e.x, e.y) - range) * 0.02;
 359 | 
 360 |       if (opposite) {
 361 |         const aa = Math.atan2(py - e.y, px - e.x);
 362 |         const ob = Math.atan2(opposite.y - e.y, opposite.x - e.x);
 363 |         if (Math.abs(adiff(aa, ob)) > 0.55) s += 22;
 364 |         else s -= 18;
 365 |       }
 366 | 
 367 |       for (let j = 0; j < allies.length; j++) {
 368 |         if (dxy(px, py, allies[j].x, allies[j].y) < 65) s -= 30;
 369 |       }
 370 |       for (let j = 0; j < enemies.length; j++) {
 371 |         if (enemies[j] !== e && dxy(px, py, enemies[j].x, enemies[j].y) < 100) s -= 25;
 372 |       }
 373 | 
 374 |       if (preferEscape) {
 375 |         let md = Infinity;
 376 |         for (let j = 0; j < enemies.length; j++) {
 377 |           if (enemies[j] !== e) {
 378 |             md = Math.min(md, dxy(px, py, enemies[j].x, enemies[j].y));
 379 |           }
 380 |         }
 381 |         if (md < Infinity) s += Math.min(15, md * 0.02);
 382 |       }
 383 | 
 384 |       if (s > bestScore) {
 385 |         bestScore = s;
 386 |         best = { x: px, y: py };
 387 |       }
 388 |     }
 389 | 
 390 |     return best || { x: e.x, y: e.y };
 391 |   }
```
</details>

---

<a id="tank-17"></a>
### 17. `qwen (电台版)`（A 级 · 703 行 · 📡 通信联盟 · 双频架构指挥官）

- **完整源码**：[`algorithms/radio-alliance/qwen.js`](../../algorithms/radio-alliance/qwen.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★☆☆` ｜ 正面进攻 `★★★☆☆` ｜ 团队协作 `★★★★☆` ｜ 帧耗时工程 `★★★★★`
- **💪 为什么强**：软件工程分层最像正规商业游戏 AI：明确拆成「60Hz 轻量反射层（躲弹/防卡/开火审计）」+「0.12s 低频节流战略层（全局效用 + 电台协商）」，把单帧耗时压到 0.4ms 级别，非常值得作为实时系统性能控制范本学习！
- **🔍 短板 / 避坑复盘**：L189 写 `(a.threatLevel || 0) * 32`、L364 写 `(me.threatLevel || 0) > 0.6`，和 glm 5 一样把 0~250 当成 0~1，导致救援得分动辄爆表压过正常进攻，使整体打法过于偏向四处救火而少了主动终结。

#### ⏱️ 帧预算标杆 精选代码：游戏引擎级双频架构 + 激光/散弹分级安全门（[`第 97 ~ 132 行`](../../algorithms/radio-alliance/qwen.js#L97-L132)）
> **实战效果**：60Hz 反射层专管保命与激光穿透禁射，0.12s 战略层专管大局规划，互不拖慢！

**📝 逐行教学批注：**
- **[第 101 行](../../algorithms/radio-alliance/qwen.js#L101) · `武器分级半径`**：按武器扩散度动态加宽队友禁射保护带：散弹 +20px、机枪 +12px、普弹 +6px，细腻！
- **[第 116 行](../../algorithms/radio-alliance/qwen.js#L116) · `激光穿透特判`**：普通子弹打到敌人就会停，但激光会穿透敌人继续打后面的队友！所以激光必须 w === "laser" 全程禁穿队友！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/qwen.js L97-L132）</summary>

```javascript
  97 |   function shotSafe(angle, opts) {
  98 |     const w = me.powerup;
  99 |     const segs = H.raycast(me.x, me.y, angle, w === 'laser' ? 0 : 3, 900);
 100 |     if (!segs || !segs.length) return false;
 101 |     const allyR = TR + BR + (w === 'shotgun' ? 20 : w === 'gatling' ? 12 : 6);
 102 |     let acc = 0, enemyAt = Infinity, firstLen = Infinity;
 103 |     for (let i = 0; i < segs.length; i++) {
 104 |       const s = segs[i];
 105 |       const sl = Math.sqrt(d2(s.x1, s.y1, s.x2, s.y2));
 106 |       if (i === 0) firstLen = sl;
 107 |       for (const e of enemies) {                        // 先记录敌方命中里程
 108 |         const h = segHit(s, e.x, e.y);
 109 |         if (h.d < TR + BR + 4) { const at = acc + h.u * sl; if (at < enemyAt) enemyAt = at; }
 110 |       }
 111 |       if (!opts.sacrifice || w === 'laser') {           // 友军误伤：激光穿透一律否决
 112 |         for (const a of allies) {
 113 |           const h = segHit(s, a.x, a.y);
 114 |           if (h.d < allyR) {
 115 |             const at = acc + h.u * sl;
 116 |             if (w === 'laser' || at < enemyAt) return false;
 117 |           }
 118 |         }
 119 |       }
 120 |       if ((s.bounceIndex || 0) >= 1 && !opts.sacrifice) { // 反弹段扫到自己 → 否决
 121 |         const h = segHit(s, me.x, me.y);
 122 |         if (h.d < TR + BR + 10) {
 123 |           const at = acc + h.u * sl;
 124 |           if (at > TR * 1.5 && at < enemyAt) return false;
 125 |         }
 126 |       }
 127 |       acc += sl;
 128 |     }
 129 |     if (firstLen < TR * 2.6 && enemyAt > firstLen) return false; // 贴墙正射 = 自杀
 130 |     if (enemyAt < Infinity) return true;
 131 |     return !!opts.suppress && me.ammo >= (C.maxAmmo || 5) * 0.6 && firstLen > CELL * 1.5;
 132 |   }
```
</details>

#### ⚠️ 量纲警钟 精选代码：⚠️ 避坑复盘：L189 乘以 32 的救援分爆炸（[`第 187 ~ 204 行`](../../algorithms/radio-alliance/qwen.js#L187-L204)）
> **实战效果**：队友 threatLevel=20 时，distress 直接飙到 640+，强行压死所有进攻和抢道具计划！

**📝 逐行教学批注：**
- **[第 189 行](../../algorithms/radio-alliance/qwen.js#L189) · `爆炸源头`**：(a.threatLevel || 0) * 32：作者以为 threatLevel 最大是 1（满值 32 分），实际引擎传 0~250，一乘直接上千分！
- **[第 201 行](../../algorithms/radio-alliance/qwen.js#L201) · `教训总结`**：对接第三方仿真引擎 API 时，永远不要靠猜范围，务必先 clamp/归一化（学 hy4 的 n01）！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/qwen.js L187-L204）</summary>

```javascript
 187 |     for (const a of allies) {
 188 |       const near = countWithin(enemies, a.x, a.y, 260);
 189 |       const distress = (a.hasShield ? 0 : 26) + (a.threatLevel || 0) * 32
 190 |                      + (a.ammo === 0 ? 14 : 0) + near * 11;
 191 |       if (distress > 30) {
 192 |         const dMe = dist(me, a);
 193 |         let goal = { x: a.x, y: a.y }, tid = a.id;
 194 |         const press = nearestEnemyTo(a);
 195 |         if (press && d2(press.x, press.y, a.x, a.y) < 260 * 260) {
 196 |           const L = dist(me, press) || 1;
 197 |           goal = { x: press.x + (me.x - press.x) / L * CELL * 1.7,
 198 |                    y: press.y + (me.y - press.y) / L * CELL * 1.7 };
 199 |           tid = press.id;
 200 |         }
 201 |         add('RESCUE_ALLY', 34 + distress - dMe / CELL * 4 + (me.hasShield ? 8 : 0) + aggr,
 202 |           tid, clampPt(goal), { rescueAlly: a.id, range: CELL * 2 });
 203 |       }
 204 |     }
```
</details>

---

<a id="tank-18"></a>
### 18. `kimi (电台版)`（A 级 · 1693 行 · 📡 通信联盟 · 全库最长 1693 行架构师）

- **完整源码**：[`algorithms/radio-alliance/kimi.js`](../../algorithms/radio-alliance/kimi.js)
- **五维评分**：寻路过弯 `★★★★☆` ｜ 物理弹道 `★★★☆☆` ｜ 正面进攻 `★★★☆☆` ｜ 团队协作 `★★★★★` ｜ 帧耗时工程 `★★★☆☆`
- **💪 为什么强**：全仓库代码量最大（1693 行），协议严谨度与几何细节无可挑剔：独创 samePlan() 给达成共识的计划加 +9 滞回分防止电台反复摇摆；chooseCombatGoal(oppositeAlly) 显式计算与队友夹角最大化以执行标准反侧包抄；shotOK() 连散弹双边偏移射线和 1 换 2 炸弹爆圈收益都逐项校验。
- **🔍 短板 / 避坑复盘**：【千行代码为什么反而不如 439 行的 Sonnet 杀得多？】三个真实原因：① 1693 行大量开销花在宏观状态机和协议完整性上，底层依然依赖引擎零宽 raycast（不像 Opus 5.5 H 把预算砸在胶囊体物理核）；② shotOK() 对散弹、爆圈、自伤做了层层加严门禁，在 14 坦窄巷里极难同时满足全部苛刻条件而频繁放弃开火；③ 多目标选点偏向安全距离拉扯，缺乏 Neon 的贴身抓无敌帧强杀魄力。

#### 📐 战术几何 精选代码：显式最大夹角反侧包抄 chooseCombatGoal（[`第 443 ~ 481 行`](../../algorithms/radio-alliance/kimi.js#L443-L481)）
> **实战效果**：围绕敌坦扫描 8 个方位角，谁离队友的夹角越接近 180° 分越高，自动走出漂亮的双面夹击！

**📝 逐行教学批注：**
- **[第 473 行](../../algorithms/radio-alliance/kimi.js#L473) · `反侧量化`**：计算自己与队友相对敌人的夹角 separation，越接近 π（180° 对面）加分越接近满分 +5！
- **[第 476 行](../../algorithms/radio-alliance/kimi.js#L476) · `防叠罗汉`**：离队友太近（< 3R）直接扣 5 分，防止两辆友军站同一条线上互相挡子弹。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/kimi.js L443-L481）</summary>

```javascript
 443 |   function chooseCombatGoal(enemy, oppositeAlly, cautious, decoy) {
 444 |     if (!enemy) return clampPoint({ x: me.x + cell, y: me.y });
 445 | 
 446 |     const range = idealRange(enemy, cautious, decoy);
 447 |     const baseAngle = Math.atan2(me.y - enemy.y, me.x - enemy.x);
 448 |     const offsets = [0, 0.45, -0.45, 0.95, -0.95, 1.57, -1.57, PI];
 449 |     let best = null;
 450 |     let bestScore = -Infinity;
 451 | 
 452 |     for (const offset of offsets) {
 453 |       const angle = baseAngle + offset;
 454 |       const point = clampPoint({
 455 |         x: enemy.x + Math.cos(angle) * range,
 456 |         y: enemy.y + Math.sin(angle) * range
 457 |       });
 458 |       if (!pointFree(point, R * 0.62)) continue;
 459 | 
 460 |       const travel = distance(me, point);
 461 |       const rangeError = Math.abs(distance(point, enemy) - range);
 462 |       let score = -travel / Math.max(80, cell * 1.8) - rangeError / cell;
 463 | 
 464 |       const canShoot = hasLOS(point.x, point.y, enemy.x, enemy.y);
 465 |       score += canShoot ? 3.2 : cautious ? 0.8 : -2.5;
 466 |       if (hasLOS(me.x, me.y, point.x, point.y)) score += 0.7;
 467 | 
 468 |       if (oppositeAlly) {
 469 |         const allyAngle = Math.atan2(
 470 |           oppositeAlly.y - enemy.y,
 471 |           oppositeAlly.x - enemy.x
 472 |         );
 473 |         const separation = Math.abs(normalizeAngle(angle - allyAngle));
 474 |         score += clamp(separation / PI, 0, 1) * 5;
 475 | 
 476 |         if (distance(point, oppositeAlly) < R * 3) score -= 5;
 477 |       }
 478 | 
 479 |       for (const ally of allies) {
 480 |         if (distance(point, ally) < R * 2.4) score -= 3.5;
 481 |       }
```
</details>

#### 📡 协议工程 精选代码：共识稳定性守护 samePlan（防电台震荡）（[`第 850 ~ 877 行`](../../algorithms/radio-alliance/kimi.js#L850-L877)）
> **实战效果**：达成团队协议后在有效期内给一致方案加 +9 分黏性，彻底消除“这一帧同意夹击、下一帧反悔”的抖动！

**📝 逐行教学批注：**
- **[第 866 行](../../algorithms/radio-alliance/kimi.js#L866) · `共识黏性`**：非常成熟的多智能体工程思路：用滞回加分（Hysteresis）代替死锁，既稳定配合，又允许真正十万火急的高分事件抢占！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/kimi.js L850-L877）</summary>

```javascript
 850 |   function samePlan(a, agreement) {
 851 |     if (!a || !agreement || a.intent !== agreement.intent) return false;
 852 |     if (!agreement.targetId) return true;
 853 |     return (
 854 |       (a.target && a.target.id === agreement.targetId) ||
 855 |       (a.receiver && a.receiver.id === agreement.targetId) ||
 856 |       (a.ally && a.ally.id === agreement.targetId)
 857 |     );
 858 |   }
 859 | 
 860 |   if (
 861 |     radioMemory.agreement &&
 862 |     now < radioMemory.agreement.until
 863 |   ) {
 864 |     for (const plan of plans) {
 865 |       if (samePlan(plan, radioMemory.agreement)) {
 866 |         plan.utility = clamp(plan.utility + 9, 0, 100);
 867 |         if (
 868 |           radioMemory.agreement.pos &&
 869 |           plan.intent === 'PINCER_ATTACK'
 870 |         ) {
 871 |           plan.goal = nearestFree(radioMemory.agreement.pos);
 872 |         }
 873 |       }
 874 |     }
 875 |   } else {
 876 |     radioMemory.agreement = null;
 877 |   }
```
</details>

#### ⚖️ 长代码反思 精选代码：⚠️ 过犹不及剖析：超严格 shotOK 为何错失战机？（[`第 1355 ~ 1401 行`](../../algorithms/radio-alliance/kimi.js#L1355-L1401)）
> **实战效果**：对散弹加双边射线、对爆圈加 100px 严苛禁区且要求换 2 才肯牺牲，安全拉满却在 7v7 乱战中大幅降低了出手频次。

**📝 逐行教学批注：**
- **[第 1365 行](../../algorithms/radio-alliance/kimi.js#L1365) · `双边审计`**：散弹左右各偏移 0.09 rad 扫射线，14 坦混战中只要外缘轻轻擦到远处队友就整枪否决，出手率大跌。
- **[第 1393 行](../../algorithms/radio-alliance/kimi.js#L1393) · `门槛偏高`**：连换子都要求必须 1 换 2 或对方武器价值 >= 88，过度追求完美交易反而常在等待完美时机时被对面先手破盾。

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/kimi.js L1355-L1401）</summary>

```javascript
1355 |   function shotOK(angle, sacrifice, fullCheck) {
1356 |     const hit = rayInfo(angle);
1357 |     if (!hit || hit.kind !== 'enemy') return null;
1358 | 
1359 |     if (fullCheck) {
1360 |       let spread = 0;
1361 |       if (me.powerup === 'shotgun') spread = 0.09;
1362 |       else if (me.powerup === 'gatling') spread = 0.035;
1363 | 
1364 |       if (spread) {
1365 |         for (const offset of [-spread, spread]) {
1366 |           const sideHit = rayInfo(angle + offset);
1367 |           if (
1368 |             sideHit &&
1369 |             (sideHit.kind === 'ally' || sideHit.kind === 'self')
1370 |           ) {
1371 |             return null;
1372 |           }
1373 |         }
1374 |       }
1375 | 
1376 |       if (me.powerup === 'frag' || me.powerup === 'missile') {
1377 |         const blast = me.powerup === 'frag'
1378 |           ? Math.max(100, R * 4.5)
1379 |           : Math.max(65, R * 3);
1380 | 
1381 |         for (const ally of allies) {
1382 |           if (distXY(ally.x, ally.y, hit.x, hit.y) < blast) return null;
1383 |         }
1384 | 
1385 |         const selfInBlast = distXY(me.x, me.y, hit.x, hit.y) < blast;
1386 |         if (selfInBlast && (!sacrifice || lastAlive)) return null;
1387 | 
1388 |         if (selfInBlast && sacrifice) {
1389 |           let tradeCount = 0;
1390 |           for (const enemy of enemies) {
1391 |             if (distXY(enemy.x, enemy.y, hit.x, hit.y) < blast) tradeCount++;
1392 |           }
1393 |           if (tradeCount < 2 && weaponValue(hit.tank.powerup) < 88) {
1394 |             return null;
1395 |           }
1396 |         }
1397 |       }
1398 |     }
1399 | 
1400 |     return { angle, hit };
1401 |   }
```
</details>

---

<a id="tank-19"></a>
### 19. `doubao (电台版)`（A 级 · 480 行 · 📡 通信联盟 · O(N+B) 轻量残局手）

- **完整源码**：[`algorithms/radio-alliance/doubao.js`](../../algorithms/radio-alliance/doubao.js)
- **五维评分**：寻路过弯 `★★★☆☆` ｜ 物理弹道 `★★★☆☆` ｜ 正面进攻 `★★★☆☆` ｜ 团队协作 `★★★★☆` ｜ 帧耗时工程 `★★★★★`
- **💪 为什么强**：通信组里最精简好读的一份（仅 480 行），从 0 到 10 十个清晰章节一气呵成！用 O(N+B) 极简复杂度就塞进了全套电台协商、友军侧翼交叉火力点、独苗四角拉扯 endgameCorner() 与隔空传盾，非常适合初学者通读第一份完整通信 AI 源码！
- **🔍 短板 / 避坑复盘**：仅在 plan.intent 为进攻态且直线 LOS 内才开火（L395 & L431），缺乏主动弹墙狙击与高级轨迹预演，导致进攻压制力偏温和。

#### 🏃 残局思维 精选代码：残局独苗四角逃逸点 + 侧翼交叉火力点（[`第 284 ~ 325 行`](../../algorithms/radio-alliance/doubao.js#L284-L325)）
> **实战效果**：变身独苗时挑离所有敌人最远的地图角落拉扯保命；救队友时自动偏转 30% 垂直分量切到侧翼，绝不挡队友射界！

**📝 逐行教学批注：**
- **[第 284 行](../../algorithms/radio-alliance/doubao.js#L284) · `最大最小安全`**：经典的 Max-Min 策略：对四个角落求“离最近敌人的距离”，选那个离敌人最远的角落拉开战线。
- **[第 309 行](../../algorithms/radio-alliance/doubao.js#L309) · `3行交叉火力`**：把友军-敌军连线中点沿垂直向量偏移 0.3 倍，仅用两行小学加减法就绕到了侧翼！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/doubao.js L284-L325）</summary>

```javascript
 284 |   function endgameCorner() {
 285 |     const pad = maze.pad || 20;
 286 |     const W = maze.width || 400, H = maze.height || 300;
 287 |     const corners = [
 288 |       { x: pad,            y: pad },
 289 |       { x: W - pad,       y: pad },
 290 |       { x: pad,            y: H - pad },
 291 |       { x: W - pad,       y: H - pad }
 292 |     ];
 293 |     let best = corners[0], bd = -1;
 294 |     for (const c of corners) {
 295 |       let md = Infinity;
 296 |       for (const e of enemies) md = Math.min(md, dist(c, e));
 297 |       if (md > bd) { bd = md; best = c; }
 298 |     }
 299 |     return best;
 300 |   }
 301 | 
 302 |   if (plan.target) {
 303 |     if (plan.intent === 'RESCUE_ALLY') {
 304 |       const a = plan.target;
 305 |       const e = nearestEnemyTo(a);
 306 |       if (e) {
 307 |         /* 卡到友军侧翼，形成交叉火力，而不是叠在友军身上挡射界 */
 308 |         plan.goal = {
 309 |           x: (a.x + e.x) / 2 + (a.y - e.y) * 0.3,
 310 |           y: (a.y + e.y) / 2 - (a.x - e.x) * 0.3
 311 |         };
 312 |       } else {
 313 |         plan.goal = { x: a.x, y: a.y };
 314 |       }
 315 |     } else if (plan.intent === 'FOCUS_FIRE' || plan.intent === 'PINCER_ATTACK') {
 316 |       plan.goal = { x: atkTarget.x, y: atkTarget.y };
 317 |     } else if (plan.intent === 'PICKUP_PASS') {
 318 |       plan.goal = { x: pickup.x, y: pickup.y };
 319 |     }
 320 |   }
 321 |   if (plan.intent === 'DECOY_HOLD') {
 322 |     plan.goal = { x: (maze.width || 400) / 2, y: (maze.height || 300) / 2 };
 323 |   } else if (plan.intent === 'SOLO_ENDGAME') {
 324 |     plan.goal = endgameCorner();
 325 |   }
```
</details>

#### 📚 新手必学 精选代码：极简点积/叉积防友军误伤 friendlyFireBlocked（[`第 405 ~ 434 行`](../../algorithms/radio-alliance/doubao.js#L405-L434)）
> **实战效果**：不用复杂射线，只用向量的点积（前方距离）和叉积（侧向偏距）两行算清队友有没有站在枪口线上！

**📝 逐行教学批注：**
- **[第 409 行](../../algorithms/radio-alliance/doubao.js#L409) · `点积投影`**：along = dx·cos + dy·sin 算出队友在我枪口前方多远；小于 0 说明在身后，安全！
- **[第 411 行](../../algorithms/radio-alliance/doubao.js#L411) · `叉积侧距`**：perp = |-dx·sin + dy·cos| 算出队友离射线的垂直距离，小于车半径+弹半径立刻禁射！几何直觉满分！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/radio-alliance/doubao.js L405-L434）</summary>

```javascript
 405 |   function friendlyFireBlocked(aimAngle) {
 406 |     const range = 460;
 407 |     for (const a of allies) {
 408 |       const dx = a.x - me.x, dy = a.y - me.y;
 409 |       const along = dx * Math.cos(aimAngle) + dy * Math.sin(aimAngle);
 410 |       if (along < 10 || along > range) continue;
 411 |       const perp = Math.abs(-dx * Math.sin(aimAngle) + dy * Math.cos(aimAngle));
 412 |       if (perp < TANK_R + BULLET_R + 4) return true;    // 射界扫到队友 → 禁射
 413 |     }
 414 |     return false;
 415 |   }
 416 |   function bounceSuicide(aimAngle) {
 417 |     const segs = raycast(me.x, me.y, aimAngle, 1, 90);
 418 |     if (segs && segs.length) {
 419 |       const s = segs[0];
 420 |       if (Math.hypot(s.x2 - me.x, s.y2 - me.y) < 60) return true; // 贴墙盲射易反弹回杀
 421 |     }
 422 |     return false;
 423 |   }
 424 | 
 425 |   if (aimTarget && (me.cooldown || 0) <= 0 && (me.ammo == null || me.ammo > 0)) {
 426 |     const d = dist(me, aimTarget);
 427 |     const tHit = d / BULLET_V;
 428 |     const px = aimTarget.x + (aimTarget.vx || 0) * tHit; // 提前量预判
 429 |     const py = aimTarget.y + (aimTarget.vy || 0) * tHit;
 430 |     const aim = Math.atan2(py - me.y, px - me.x);
 431 |     if (!friendlyFireBlocked(aim) && !bounceSuicide(aim) && hasLos(me, aimTarget) && d < 430) {
 432 |       fire = true;
 433 |     }
 434 |   }
```
</details>

---

<a id="tank-20"></a>
### 20. `Doubao (混战版)`（B 级 · 330 行 · ⚔ 诸神/纯组队 · 330 行入门快攻）

- **完整源码**：[`algorithms/pure-squad-ffa/doubao.js`](../../algorithms/pure-squad-ffa/doubao.js)
- **五维评分**：寻路过弯 `★★★☆☆` ｜ 物理弹道 `★★★☆☆` ｜ 正面进攻 `★★★☆☆` ｜ 团队协作 `★★☆☆☆` ｜ 帧耗时工程 `★★★★★`
- **💪 为什么强**：全库最容易 10 分钟读完的进阶入门教材！330 行内完整示范了「反弹威胁扫描 bounceThreat」「防自弹反弹 muzzleSafe」「14 方向弹墙狙击 scanBank」与道具抢夺权重公式，逻辑直观、零晦涩概念。
- **🔍 短板 / 避坑复盘**：【为什么 5v8 0 杀？】① L110-111 把地图宽高硬编码为 950×474；② L159 弹墙只均匀扫 14 个方向（每 25.7° 一条线），在 16×8 窄通道迷宫里几乎扫不到穿门洞的窄角度；③ 没有敌方贴墙预判与破盾控枪。

#### 📚 入门对比 精选代码：14 方向弹墙扫描 scanBank + 硬编码边缘反思（[`第 108 ~ 171 行`](../../algorithms/pure-squad-ffa/doubao.js#L108-L171)）
> **实战效果**：15 行写完一个能用的弹墙狙击器，但也直观暴露了“粗角度均匀盲扫”与“平面镜精确求解”的巨大差距！

**📝 逐行教学批注：**
- **[第 110 行](../../algorithms/pure-squad-ffa/doubao.js#L110) · `硬编码坑`**：把边界写死成 950 和 474，一旦地图缩放或改尺寸就失效——应该动态读 state.maze.width/height！
- **[第 159 行](../../algorithms/pure-squad-ffa/doubao.js#L159) · `粒度对比`**：N=14 意味着相邻两条测试射线隔了 25.7°！200px 远处漏掉的缝隙足有 90px 宽，这就是为什么精确镜像法（kimi/Neon）命中率高得多！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/doubao.js L108-L171）</summary>

```javascript
 108 |   function edgePenalty(p) {
 109 |     let pen = 0;
 110 |     if (p.x < 42 || p.x > 950) pen += 1.2;
 111 |     if (p.y < 42 || p.y > 474) pen += 1.2;
 112 |     return pen;
 113 |   }
 114 | 
 115 |   // -------------------- fire safety --------------------
 116 |   function muzzleSafe(angle, bounces) {
 117 |     if (!helpers.raycast) return true;
 118 |     const segs = helpers.raycast(me.x, me.y, angle, bounces || 2, 320) || [];
 119 |     if (segs.length) {
 120 |       const s0 = segs[0];
 121 |       // wall right at the barrel -> point-blank self bounce
 122 |       if (dist(me.x, me.y, s0.x2, s0.y2) < 21) return false;
 123 |     }
 124 |     const margin = R + BR + 2;
 125 |     const fp = predict(1, 0, 0.2);
 126 |     for (const s of segs) {
 127 |       if (s.bounceIndex === 0) continue; // outgoing segment leaves me
 128 |       if (segDist(me.x, me.y, s.x1, s.y1, s.x2, s.y2) < margin) return false;
 129 |       if (segDist(fp.x, fp.y, s.x1, s.y1, s.x2, s.y2) < margin) return false;
 130 |     }
 131 |     return true;
 132 |   }
 133 | 
 134 |   // -------------------- target selection --------------------
 135 |   const PVAL = { shield: 100, laser: 90, missile: 72, frag: 62, shotgun: 56, gatling: 46 };
 136 | 
 137 |   let bestPU = null, bestPUScore = -1;
 138 |   for (const p of powerups) {
 139 |     const d = dist(me.x, me.y, p.x, p.y);
 140 |     if (d > 430) continue;
 141 |     let s = (PVAL[p.type] || 40) / (d / 90 + 0.25);
 142 |     if (p.type === 'shield' && me.hasShield) s *= 0.25;
 143 |     if (s > bestPUScore) { bestPUScore = s; bestPU = p; }
 144 |   }
 145 | 
 146 |   let target = null, bestEScore = -1;
 147 |   for (const e of enemies) {
 148 |     const d = dist(me.x, me.y, e.x, e.y);
 149 |     let s = 100 / (d / 80 + 0.3);
 150 |     if (e.hasShield) s *= 0.7;
 151 |     if (s > bestEScore) { bestEScore = s; target = e; }
 152 |   }
 153 | 
 154 |   const grabPU = !!bestPU && (!target || bestPUScore > bestEScore * 0.85);
 155 | 
 156 |   // -------------------- bank-shot scan (throttled) --------------------
 157 |   function scanBank(e) {
 158 |     if (!helpers.raycast) return null;
 159 |     const N = 14;
 160 |     for (let i = 0; i < N; i++) {
 161 |       const a = (i / N) * Math.PI * 2;
 162 |       const segs = helpers.raycast(me.x, me.y, a, 2, 420) || [];
 163 |       let hit = false, selfHit = false;
 164 |       for (const s of segs) {
 165 |         if (segDist(e.x, e.y, s.x1, s.y1, s.x2, s.y2) < 22) hit = true;
 166 |         if (s.bounceIndex > 0 && segDist(me.x, me.y, s.x1, s.y1, s.x2, s.y2) < R + BR + 2) selfHit = true;
 167 |       }
 168 |       if (hit && !selfHit) return { angle: a, enemyId: e.id, until: state.time + 0.4 };
 169 |     }
 170 |     return null;
 171 |   }
```
</details>

---

<a id="tank-21"></a>
### 21. `人机 (Baseline)`（B 级 · 222 行 · ⚔ 对照基准 · 222 行经典规则 AI）

- **完整源码**：[`algorithms/pure-squad-ffa/bot-baseline.js`](../../algorithms/pure-squad-ffa/bot-baseline.js)
- **五维评分**：寻路过弯 `★★☆☆☆` ｜ 物理弹道 `★★☆☆☆` ｜ 正面进攻 `★★★☆☆` ｜ 团队协作 `★★☆☆☆` ｜ 帧耗时工程 `★★★★★`
- **💪 为什么强**：作为整个 Benchmark 的“对照组标尺”，仅 222 行就实现了完整可玩的躲弹、防贴墙自杀、简单提前量预瞄与 24 方向弹墙扫描，居然还在 5v8 实测中混到 2 杀！非常适合刚接触游戏 AI 的同学作为第一块踏脚石抄写并逐步魔改升级。
- **🔍 短板 / 避坑复盘**：没有反弹子弹预警、没有迷宫空间索引、没有动作前向模拟，遇到密集交叉弹幕或复杂死胡同容易被动挨打——而它的存在正好让观众直观感受到前沿大模型千行算法的能力跃迁！

#### 🌱 零基础起点 精选代码：222 行最小可行坦克 AI：安全门 + 简易提前量 + 24 向弹墙（[`第 149 ~ 185 行`](../../algorithms/pure-squad-ffa/bot-baseline.js#L149-L185)）
> **实战效果**：35 行代码讲清任何坦克 AI 必备的三板斧：直瞄提前量、贴墙防自杀、卡视线时扫弹墙角！

**📝 逐行教学批注：**
- **[第 153 行](../../algorithms/pure-squad-ffa/bot-baseline.js#L153) · `简易提前量`**：一阶线性估算 leadT = dist / 260，虽然不如 GPT 6Luna 的一元二次方程精确，但 3 行代码立刻就能打中移动靶！
- **[第 164 行](../../algorithms/pure-squad-ffa/bot-baseline.js#L164) · `最小安全门`**：只做“对准角 < 0.11 rad + 炮口不贴墙 + 反弹不打自己”三道检查即可上场战斗。
- **[第 175 行](../../algorithms/pure-squad-ffa/bot-baseline.js#L175) · `改造入口`**：🎓 新手作业：试着把这里的 24 向盲扫改成平面镜反射（参考 kimi 3.1 p L524），你的胜率立刻翻倍！

<details>
<summary>📄 展开阅读真实源码切片（algorithms/pure-squad-ffa/bot-baseline.js L149-L185）</summary>

```javascript
 149 |   // 如果敌人就在视线内且距离适中，优先精确瞄准射击
 150 |   const hasLOS = helpers.hasLineOfSight(me.x, me.y, bestEnemy.x, bestEnemy.y);
 151 |   if (hasLOS && bestEnemyDist < 360) {
 152 |     // 提前量预判
 153 |     const leadT = Math.min(0.45, bestEnemyDist / 260);
 154 |     const aimX = bestEnemy.x + bestEnemy.vx * leadT;
 155 |     const aimY = bestEnemy.y + bestEnemy.vy * leadT;
 156 |     const aimAngle = Math.atan2(aimY - me.y, aimX - me.x);
 157 |     const diff = normAngle(aimAngle - me.angle);
 158 | 
 159 |     turn = Math.max(-1, Math.min(1, diff * 4.5));
 160 |     if (bestEnemyDist > 200) move = 0.85;
 161 |     else if (bestEnemyDist < 130) move = -0.65;
 162 |     else move = 0.2;
 163 | 
 164 |     if (Math.abs(diff) < 0.11 && canFire && isShotSafe(me.angle)) {
 165 |       fire = true;
 166 |     }
 167 |     return { move, turn, fire };
 168 |   }
 169 | 
 170 |   // 弹墙狙击搜索（当不在直线视野内但敌人距离不远）
 171 |   if (true && bestEnemyDist < 360 && canFire) {
 172 |     if (!memory.bankScanT || time - memory.bankScanT > 0.16) {
 173 |       memory.bankScanT = time;
 174 |       memory.bankAngle = null;
 175 |       const samples = 24;
 176 |       for (let k = 0; k < samples; k++) {
 177 |         const testA = (k / samples) * PI * 2 - PI;
 178 |         const hit = rayHitsEnemy(testA, 2, 460);
 179 |         if (hit && isShotSafe(testA)) {
 180 |           memory.bankAngle = testA;
 181 |           break;
 182 |         }
 183 |       }
 184 |     }
 185 |     if (memory.bankAngle !== null && memory.bankAngle !== undefined) {
```
</details>

---

## 🚀 下一步去哪学？

- 🎬 **[打开在线网页 → 点击「🎓 算法课堂」](https://lunar-veil-wisp.github.io/tank-arena-ai/)**：一边看实时 60fps 双坦交互演示动画，一边点行号学源码，还能直接点「载入战场热改此 AI」亲手把 `glm 5` / `qwen` 的量纲坑修掉看看它能变多强！
- 🛠️ **[继续阅读《手把手从零复刻 TANK ARENA & 加密电台原理》](BUILD-FROM-SCRATCH.md)**：手把手教你如何不靠任何框架，一个周末从零写出属于自己的多智能体 AI 竞技场！
