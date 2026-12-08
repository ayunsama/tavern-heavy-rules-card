# 15. MVU 框架全套搭建、EJS 实操与世界书蓝绿灯/深度排布

重规则 RPG 卡的状态栏、自动升级、数值门控与持久化存档，核心地基都是 **MVU（MagVarUpdate）+ EJS 模板引擎（ST-Prompt-Template）**。本章按从零搭建的真实顺序，给出每一步的完整指导、世界书蓝绿灯与深度排布矩阵及避坑法则。

---

## 第一部分：MVU 全套 5 步搭建流程

要让一张角色卡具备稳定可用的 MVU 变量系统，必须配齐以下 **5 个缺一不可的组件**：

### 第 1 步：直接导入 MVU 官方核心脚本
在角色卡的「酒馆助手脚本（`tavern_helper.scripts`）」中新建一条启用脚本（注意必须满足 4.x `type: "script"` 与标准 UUID 规范），内容只需一行（见 [mvu_bundle_import.js](file:///C:/Users/admin/.gemini/config/plugins/tavern-heavy-rules-card/skills/heavy-rules-card-engineering/assets/templates/mvu_bundle_import.js)）：
```js
import 'https://testingcf.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate/artifact/bundle.js';
```
> 若用户网络对 `testingcf` 访问较慢，可替换为 `cdn.jsdelivr.net` 或 `fastly.jsdelivr.net` 同路径链接。

### 第 2 步：编写「变量结构脚本」（Zod 4 Schema）
参考 [mvu_schema.js](file:///C:/Users/admin/.gemini/config/plugins/tavern-heavy-rules-card/skills/heavy-rules-card-engineering/assets/templates/mvu_schema.js)，通过 `registerMvuSchema(RootSchema)` 定义权威数据结构：
- **宽容前置转换**：数字字段一律用 `z.preprocess`（`safeInt`）兜底，防止 AI 吐出字符串 `"15"` 或旧存档缺字段导致整套变量崩盘。
- **稀疏对象池**：羁绊/好感/信仰/背包用 `z.record(...)` 按需写入，绝不预填几十个零值占位。
- **区分权限边界**：把不想让 AI 乱改的内部控制值放进 `$flags` 或 `_` 前缀字段（只读/脚本托管）。

### 第 3 步：准备「初始变量快照」（`[initvar]初始化变量勿开`）
在世界书中放一条名为 `[initvar]初始化变量勿开` 的条目（**默认禁用 `enabled: false`**），存放首回合初始 `stat_data` JSON，并配套一条清理 `<initvar>` 的正则，防止游戏进行到一半被意外洗档。

### 第 4 步：编写「变量输出格式」与「变量更新规则」
直接参考模板 [worldbook_mvu_rules_and_format.yaml](file:///C:/Users/admin/.gemini/config/plugins/tavern-heavy-rules-card/skills/heavy-rules-card-engineering/assets/templates/worldbook_mvu_rules_and_format.yaml)：
- **`[mvu_update]变量输出格式`**：强制 AI 在回复末尾输出 `<UpdateVariable><Analysis>...</Analysis><JSONPatch>[...]</JSONPatch></UpdateVariable>`，统一使用 5 种 JSON Patch 指令（`replace` / `delta` / `insert` / `remove` / `move`）。
- **`[mvu_update]变量更新规则`**：
  1. **Record 容器铁律**：修改已有条目的子属性必须用 `replace` 精确路径（如 `/主角/背包/长剑/数量`），**严禁整体 `replace` 整个容器导致其他条目丢失**；新增用 `insert`，删除用 `remove`。
  2. **明确标注脚本托管字段**：写明哪些字段（如总等级、升级所需经验、流水账本、`$flags`）由后台脚本托管，AI 严禁写入。
  3. **数组形态红线**：技能/攻击/状态列表必须写为 JSON 数组，严禁写成字符串或单对象。

### 第 5 步：用 EJS 编写「变量列表」（将 `stat_data` 翻译给 AI 看）
不要把原始 JSON 直接倒进 Prompt（冗余、费 Token、缺少派生换算）。应写一条常驻的 EJS **`变量列表`** 词条（见 [worldbook_mvu_var_list.ejs.yaml](file:///C:/Users/admin/.gemini/config/plugins/tavern-heavy-rules-card/skills/heavy-rules-card-engineering/assets/templates/worldbook_mvu_var_list.ejs.yaml)）：
- 自动把基础属性换算为 `14(+2)` 检定修正值；
- 自动过滤空背包、0 值好感等无效信息；
- 按 `<当前状态变量>...</当前状态变量>` 极简纯键值格式喂给 AI，做到**与 Schema、更新规则、状态栏 UI 四端 100% 同源对齐**。

---

## 第二部分：EJS 模板具体创作流程（4 步法）

在 SillyTavern 世界书中写 EJS（依赖 `ST-Prompt-Template` 扩展）时，按以下 4 步走即可杜绝 99% 的白屏与报错：

### 1. 选对 4 种 EJS 标签
- `<%_ ... _%>`：执行 JS 逻辑并**吞掉行首尾空白换行**（最推荐用于 `if/else` 和变量声明，防止 Prompt 产生一堆空行）。
- `<%= expr %>`：将表达式结果输出到 Prompt（自动转文本）。
- `<%# 注释 %>`：EJS 内部注释，编译时直接剔除，不占任何 Token。
- 避免滥用裸 `<% ... %>` 导致词条拼接出现大段空行。

### 2. 严守「防御式读取」三铁律
- **永远传 `defaults` 兜底**：写 `getvar('stat_data.世界状态.当前纪元', { defaults: '主线' })`，绝不直接假设变量已存在（首回合/开局前它可能是 `undefined`）。
- **永远给数组加容错包装（`asArr`）**：AI 偶尔会把数组错写成字符串或对象，直接调 `.map()` 会抛出 `TypeError: xxx.map is not a function` 炸毁整条世界书！务必先经 `asArr(v)` 转换再遍历。
- **作用域隔离意识**：ST-Prompt-Template 是逐条独立编译世界书词条的，但仍建议在复杂逻辑外统一使用 `const`/`let` 或 `var` 保持清晰，不污染全局 `window`。

### 3. 三类最实用的 EJS 场景写法
1. **多轨纪元/DLC 互斥开关**：
   ```ejs
   <%_ const era = getvar('stat_data.世界状态.当前纪元', { defaults: '主线' }); _%>
   <%_ if (era === '主线') { _%>
   <世界总纲>...</世界总纲>
   <%_ } else if (era === '前传') { _%>
   <世界总纲_前传>...</世界总纲_前传>
   <%_ } _%>
   ```
2. **动态迷宫/阶段按层注入（极致省 Token）**：
   只根据 `stat_data.迷宫状态.当前层` 渲染当前所在楼层的敌人与机关，未到达的楼层完全不进上下文。
3. **动态派生计算**：
   在 `变量列表` 中实时根据 `世界.日期` 与角色 `出生日期` 计算年龄，或按位阶自动附带检定加值与伤害倍率，免去 AI 心算。

### 4. 发布前必跑离线 EJS 全量审计
写完或改完任何 EJS 词条，**不要直接盲导入酒馆**，先运行本套件内置的离线审计器：
```bash
node scripts/test/ejs_audit.mjs src/card_bundle.json --stat src/mock_stat.json
```
它会自动模拟酒馆 `ST-Prompt-Template` 环境，在「完整 Mock 存档」与「空 `stat_data`」两种极端情况下全量编译试跑每一条 EJS 词条，把语法错误和 `undefined` 崩溃全部拦在本地！

---

## 第三部分：世界书蓝绿灯、插入位置、`@D` 深度与防递归排布矩阵

在 SillyTavern / TauriTavern 中，世界书排布直接决定 **Token 利用率** 与 **AI 遵循率**。其中：
- **🔵 蓝灯（`constant: true`）**：常驻触发，每轮必进上下文；只给全局基座、核心规则与 MVU 变量体系。
- **🟢 绿灯（`constant: false`）**：关键词按需触发；给地点、势力、NPC、迷宫与特殊机制，避免 Token 爆炸。
- **插入位置**：`角色定义前 (pos:0)` 放稳定世界观基座；`角色定义后 (pos:1)` 放人物档案；**`@D 指定深度 (pos:4)`** 放需要强约束执行的规则与变量（`depth: 0` 最贴近 AI 即将生成的回复末尾，权重最高！）。

### 实战黄金排布对照表

| 词条类别 | 开关 | 蓝/绿灯 | 插入位置与深度 | 角色/顺序 (`order`) | 防递归设置 | 设计意图 |
| :--- | :---: | :---: | :--- | :--- | :--- | :--- |
| **`[initvar]初始化变量勿开`** | **关** | 🔵 蓝灯 | `@D` 深度 `0` (`pos:4`) | `system` / `100` | — | 仅作初始存档模板，必须关闭防洗档 |
| **`变量列表`（EJS 实时状态）** | 开 | 🔵 蓝灯 | `@D` 深度 `0` (`pos:4`) | `system` / `100` | — | 排在更新规则前，让 AI 先看清当前精确状态 |
| **`[mvu_update]` 更新规则 / 格式 / 强调 / 自检** | 开 | 🔵 蓝灯 | `@D` 深度 `0` (`pos:4`) | `system` / `200` | **禁被递 + 禁递他** | 紧贴最新楼底部确保最高遵循率；双防递归防规则里举例的词乱点亮世界书 |
| **核心战斗/判定协议** | 开 | 🔵 蓝灯 | `@D` 深度 `10~12` | `system` / `60~100` | **禁被递 + 禁递他** | 置于对话中浅层防长对话遗忘，同时不抢占 `@D 0` 黄金位 |
| **特殊机制（如机制怪设计规则）** | 开 | 🟢 绿灯 | `@D` 深度 `8` | `system` / `100` | **禁被递 + 禁递他** | 仅遇 Boss/特殊关键词时点亮，省 Token |
| **世界总纲 / 纪元触发器** | 开 | 🔵 蓝灯 | 角色定义前 (`pos:0`) | `system` / `1` & `950` | — | 静态世界观锚点，总纲置顶（order 1），触发器收尾 |
| **地点 / 势力 / 历史脉络 / 迷宫** | 开 | 🟢 绿灯 | 角色定义前 (`pos:0`) | `system` / `10~51` | **禁被递 + 禁递他** | 按关键词点亮，历史脉络排在势力正文后（如 50→51） |
| **人物 / NPC 档案** | 开 | 🟢 绿灯 | 角色定义后 (`pos:1`) | `system` / `100` | **必开：禁被递 + 禁递他** | **严防连锁雪崩**：A 人物简介提到 B 人物与 C 国家，不开双防递归会瞬间点亮半张大陆 |
| **DLC / 平行线专属词条** | **默认关** | 🔵 蓝灯 | 角色定义前 (`pos:0`) | `system` / `100` | 按需 | 由开局选择器或 EJS 变量按需动态开关 |
