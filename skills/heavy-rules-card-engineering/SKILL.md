---
name: heavy-rules-card-engineering
description: 用于从零搭建、重构、校验、平衡测试与发布 SillyTavern / TauriTavern 重规则工程 RPG 角色卡（确定性宏引擎、双语行内建档、EJS 门控世界书、Zod 4 MVU、老卡逆向拆包、8 项安全/预算发布门禁与双写 PNG 打包）。
---

# 重规则工程角色卡研发流（Heavy-Rules Card Engineering）

本技能将大型 TRPG / RPG 工程卡（如《伊瑟利亚大陆 3.9》）的完整工程实践沉淀为**可执行、零外部依赖**的标准工具链，适用于需要确定性数值结算、防 AI 幻觉、多线世界书门控及自动化发布门禁的场景。

## 核心创作准则：询问式共创（必守）

**严禁 AI 跳过讨论、自作主张闷头编完所有设定。** 在设计或修改一张 RPG 角色卡时，必须主动与用户对齐并多问一句**「这部分应该怎么做？」**——具体到**世界观细节**（时代背景、能量体系、势力格局与禁令）、**人物创造与塑造**（核心性格底色、动机缺陷、说话腔调与关系张力）、以及**规则设计**（属性维度、战斗节奏、死亡惩罚与成长路线），都要先提出方案选项并与用户充分讨论商议、确认方向后再落笔生成。

### 协作补充纪律
1. **先核查既有生态，避免重复造轮子**：动工写新面板或后台系统前，先检索本套件 `assets/templates/`（创建器/状态栏/悬浮窗/工坊/交互地图/MVU）及外部已有成熟插件，能装配复用就不重复发明。
2. **按用户节奏切换详略挡位**：尊重用户的熟悉程度（**新手引导** / **熟练** / **老手直出结论**）；新手一步一解释并用大白话对照术语，老手直接给结论与差异，但排查 Bug 时均须保留完整依据。

## 目录结构

```text
heavy-rules-card-engineering/
├── SKILL.md                          # 本指南
├── scripts/
│   ├── scaffold.mjs                  # 一键初始化新重规则卡工程
│   ├── unpack_card.mjs               # 老卡只读体检与逆向拆包接手工具
│   ├── engine/
│   │   ├── rules_engine.js           # 确定性规则引擎（UMD，无外部依赖）
│   │   └── selftest.mjs              # 规则引擎自测用例
│   ├── sim/
│   │   ├── battle_sim.mjs            # 蒙特卡洛战斗平衡模拟器
│   │   └── example_duel.json         # 示例对战配置
│   └── build/
│       ├── regex_builder.mjs         # 通用正则编译与创建器
│       ├── kit_manager.mjs           # 模块化 Kit 构建期装配管理器
│       ├── validate_card.mjs         # 8 项发布门禁校验器（含 ReDoS/预算）
│       ├── pack_png.py               # chara + ccv3 双块原子打包器
│       └── sync_repos.mjs            # 多端与分发仓库同步器
│   └── test/
│       ├── ejs_audit.mjs             # 酒馆 EJS 世界书离线全量审计器（模拟 ST-PT）
│       └── render_pipeline_test.mjs  # 酒馆正文渲染链式管线 + $n 脚本注入压测器
├── assets/templates/
│   ├── regex/                        # 通用正则源码库（清洗/流式/气泡/场景/选项/战斗/建档）
│   └── ...                           # Zod/EJS/CDN加载器/Boss/配套预设骨架
└── references/                       # 通用 RPG 工程、创作方法论手册与官方 API 参考
    ├── sillytavern-macros.md         # SillyTavern 官方内置宏全量参考
    └── tavern-helper-types/          # 酒馆助手官方 @types (.d.ts) 接口声明库
```

## 5 步标准开发工作流

1. **初始化或接手老卡工程**：
   - 新建空白工程：`node scripts/scaffold.mjs --name "我的重规则卡" --out "./my-card"`
   - 接手老卡二创：`node scripts/unpack_card.mjs --unpack "./老卡.png" --out "./my-card"`（可先 `--inspect` 只读体检）
   - 模块化按需装配 Kit：`node scripts/build/kit_manager.mjs --add creator --card src/card_bundle.json`
2. **编写确定性规则与自测**：
   - 编辑 `scripts/rules_engine.js`（或保持通用内核直接扩展），确保 AI 只输出 `@init/@roll/@cost/@dmg/@heal` 宏指令，由脚本完成 RNG 掷骰与状态回写。
   - 运行 `node scripts/engine/selftest.mjs` 验证全部规则断言通过。
3. **蒙特卡洛数值平衡验证**：
   - 在 `scripts/sim/*.json` 配置职业/怪物模板，运行：
     ```bash
     node scripts/sim/battle_sim.mjs --config scripts/sim/example_duel.json --runs 500
     ```
   - 核查胜率、平均回合数、击杀时间分布及单位命名前缀冲突警告。
4. **编排世界书、Zod 架构与正则面板**：
   - 参考 [04-ejs-worldbook-and-mvu-schema.md](references/04-ejs-worldbook-and-mvu-schema.md) 与 [03-bilingual-inline-actors-and-ui.md](references/03-bilingual-inline-actors-and-ui.md)。
   - 非围栏 HTML 严格遵守「零注释、零 4 空格缩进」，防止 Showdown 误转代码块。
5. **6 项门禁校验 + 双写 PNG 打包 + 多端同步**：
   ```bash
   python scripts/build/pack_png.py --input src/card_bundle.json --base-png src/cover.png --out-png "dist/角色卡.png" --out-json "dist/角色卡.json" --validator scripts/build/validate_card.mjs --gate-config scripts/build/gate_config.json
   node scripts/build/sync_repos.mjs --png "dist/角色卡.png" --validator scripts/build/validate_card.mjs --gate-config scripts/build/gate_config.json
   ```

## 参考手册索引

### 第一部分：工程架构与自动化工具链
- [01-architecture-and-layers.md](references/01-architecture-and-layers.md)：三层分离架构与职责边界
- [02-deterministic-engine-and-macros.md](references/02-deterministic-engine-and-macros.md)：确定性宏引擎与防幻觉纠偏
- [03-bilingual-inline-actors-and-ui.md](references/03-bilingual-inline-actors-and-ui.md)：11 标签双语建档与 UI 渲染避坑
- [04-ejs-worldbook-and-mvu-schema.md](references/04-ejs-worldbook-and-mvu-schema.md)：EJS 多轨门控与 Zod 4 宽容 Schema
- [05-monte-carlo-balance-testing.md](references/05-monte-carlo-balance-testing.md)：蒙特卡洛压测与数值调优方法
- [06-release-gates-png-and-cdn.md](references/06-release-gates-png-and-cdn.md)：6 项发布门禁、`chara+ccv3` 双写与 SHA 锁死

### 第二部分：角色卡内容创作方法论（世界观 · 规则 · 预设）
- [07-worldbuilding-methodology.md](references/07-worldbuilding-methodology.md)：底层物理锚定、7 层模块化世界书目录、命名语素与三轨时间线
- [08-rules-and-mechanics-design.md](references/08-rules-and-mechanics-design.md)：全生命周期协议矩阵、数值纪律与「机制怪」设计四律
- [09-preset-and-prompt-orchestration.md](references/09-preset-and-prompt-orchestration.md)：轻预设边界、变量驱动架构、文学破限、防 AI 腔写作技巧与**预设成对压缩正则**
- [10-regex-creation-and-ui-patterns.md](references/10-regex-creation-and-ui-patterns.md)：通用 RPG 正则 4 层架构、安全源码铁律与 `regex_builder.mjs` 创建器指南
- [11-creation-pitfalls-checklist.md](references/11-creation-pitfalls-checklist.md)：**【必读】五大模块 28 项创作与工程避坑总清单**
- [12-character-creator-and-opening-selector.md](references/12-character-creator-and-opening-selector.md)：**大世界角色创建器与开局选择器架构**（8 步向导、Swipe 切换、MVU 写入与动态开关世界书）
- [13-ecosystem-components-and-sandbox.md](references/13-ecosystem-components-and-sandbox.md)：**大世界生态组件与离线沙盒**（创意工坊 MOD 宿主、本地 UI 沙盒、三合一悬浮窗、交互地图、自动升级/产业结算与叙事减负守护）
- [14-status-bar-architecture-and-guide.md](references/14-status-bar-architecture-and-guide.md)：**重规则 RPG 状态栏架构设计与实战指南**（3 层 `Mvu` 兜底读取、交互写回闭环、防重入刷新、脏数据防御与双端响应式）
- [15-mvu-and-ejs-complete-workflow.md](references/15-mvu-and-ejs-complete-workflow.md)：**MVU 全套搭建、EJS 实操与世界书蓝绿灯/深度排布**（官方导入链接、Zod Schema、JSON Patch、`@D 0` 深度配置与双防递归矩阵）

### 第三部分：官方 API 与宏参考（酒馆助手 / SillyTavern）
- [sillytavern-macros.md](references/sillytavern-macros.md)：SillyTavern 内置宏指令全量文档（`{{char}}`、`{{getvar}}`、`{{addvar}}` 等）
- `references/tavern-helper-types/`：酒馆助手（Tavern Helper）官方 `.d.ts` 类型声明（`function/` 底层 API + `iframe/` 沙盒与 MVU/EJS 导出接口，编写脚本与 UI 前必查）
