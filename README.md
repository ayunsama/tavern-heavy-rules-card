# Tavern Heavy-Rules Card Engineering｜重规则 RPG 角色卡开发工具箱

> **一句话介绍**：一套为 **SillyTavern / TauriTavern / 酒馆助手（Tavern Helper）** 打造的通用 RPG 角色卡开发工具箱、方法论手册与自动化测试套件（MIT 开源，零第三方依赖）。

---

## 这个工具箱能帮你解决什么问题？

平时做带战斗、属性面板、多条剧情线和漂亮界面的重规则 RPG 角色卡，最头疼的就是：
- **AI 老爱胡乱口算**：骰子明明没过硬说“成功”，换个场景怪又满血复活；
- **前端界面动不动炸成一团代码**：流式吐字闪烁、单双引号把 JS 炸白屏、非围栏 HTML 被 Markdown 转义；
- **改完数值全靠猜**：不知道新职业是不是太弱、Boss 是不是太变态；
- **世界书一多就互相打架**：历史词条、多时间线、EJS 变量空值一跑就崩；
- **打包导入酒馆总踩坑**：改了 JSON 忘了写 PNG 双块，导进去还是旧版。

**这套开源工具箱把大型重规则工程卡实战中踩过的所有坑、写好的脚本和总结的写卡套路，全拆成了直接能跑的通用工具！**

---

## 里面都有什么？

1. **一键建工程 & 老卡拆包接手（`scripts/scaffold.mjs` / `unpack_card.mjs`）**
   1 秒自动生成标准 V3 角色卡工程；也能直接喂给它任何现成老卡 PNG/JSON，自动体检（`--inspect`）并拆解成可二次开发的独立世界书/正则/脚本目录（`--unpack`）。
2. **模块化 Kit 按需拼装（`scripts/build/kit_manager.mjs`）**
   一条命令给角色卡按需装卸：MVU 框架、角色创建器、状态栏、悬浮窗、创意工坊宿主、交互地图、自动升级结算与叙事减负。
3. **防 AI 胡说八道的“真·裁判脚本”（`scripts/engine/rules_engine.js`）**
   接管 `@init / @roll / @cost / @dmg / @heal` 结算，用真实 RNG 掷骰并强制覆写 AI 提前吹牛的错误结论；支持 11 个双语行内建档标签与跨楼层残血继承，区分敌方「已击破」与我方「濒死昏迷/瞬死」。
4. **500 局自动对打测试器（`scripts/sim/battle_sim.mjs`）**
   直接挂载同一套规则引擎，几百毫秒内跑完 500 局模拟对战，输出胜率与平均回合数，并自动检测单位命名前缀冲突。
5. **一键生成美化界面 · 正则创建器（`scripts/build/regex_builder.mjs`）**
   内置对话气泡、场景横幅、**可点击发送的行动选项按钮**、战斗结算卡、单位属性血条卡、角色创建器、多页签状态栏与流式占位条；支持一句话换主题色、自动单行压缩防爆源码，并一键合并写回角色卡。
6. **高保真离线酒馆测试套件（`scripts/test/`）**
   - `ejs_audit.mjs`：离线模拟酒馆 `ST-Prompt-Template`，在「Mock 完整存档」与「空 `stat_data`」双环境下全量试跑所有 EJS 世界书词条；
   - `render_pipeline_test.mjs`：按酒馆真实顺序（卡内 → 预设）链式跑通正文渲染管线，并用极端单双引号/换行/反斜杠毒丸检查所有 `<script>` 语法安全。
7. **8 项发布门禁 + `chara+ccv3` 双块打包与多端同步（`scripts/build/validate_card.mjs` / `pack_png.py` / `sync_repos.mjs`）**
   打包前自动检查 8 项红线（含酒馆助手 4.x 字段校验、ReDoS 卡死正则安全审计、常驻蓝灯与体积预算卡控），全部通过才原子写入 PNG 双块，并一键拆出独立世界书同步到客户端。
8. **通用 RPG 创作方法论 + 30 项真实避坑总清单（`references/01 ~ 15`）**
   涵盖世界观底层物理锚定与紧凑纯键值范式、7 层模块化世界书、三轨时间线 EJS 门控、机制怪设计四律、「轻预设 + 重卡书」破限与防 AI 腔写作控制、蓝绿灯与 `@D` 深度排布矩阵、状态栏/创建器/MVU 全套流程，以及 **30 项真实避坑指南**。
9. **官方语法与接口字典（`references/sillytavern-macros.md` & `tavern-helper-types/`）**
   内置 SillyTavern 官方全量宏指令文档与酒馆助手官方 33 份 `.d.ts` 类型声明。

---

## 3 分钟快速上手

> 环境要求：**Node.js**（建议 v18+）与 **Python 3**（仅标准库，无需 `npm install` 或 `pip install`）。

```bash
# 1. 初始化一个新的重规则 RPG 角色卡项目
node skills/heavy-rules-card-engineering/scripts/scaffold.mjs --name "我的RPG角色卡" --out "./my-rpg-card"
cd "./my-rpg-card"

# 2. 跑规则引擎自测（11 项核心断言）
npm test

# 3. 跑 500 局战斗平衡模拟
npm run sim

# 4. 编译通用 4 层正则并合入角色卡（可在 package.json 中自定义 --theme 主题色）
npm run build-regex

# 5. 离线测试 EJS 世界书 & 正文渲染管线
npm run audit-ejs
npm run test-render

# 6. 执行 6 项门禁校验并打包生成 chara+ccv3 双块成品 PNG
npm run pack
```

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源，欢迎自由使用、修改与二次分发。
