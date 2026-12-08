# 15. MVU（MUV）框架全套搭建与 EJS 实操创作流程

重规则 RPG 卡的状态栏、自动升级、数值门控与持久化存档，核心地基都是 **MVU（MagVarUpdate，社区常简称 MUV）+ EJS 模板引擎（ST-Prompt-Template）**。本章按从零搭建的真实顺序，给出每一步的完整指导与避坑法则。

---

## 第一部分：MVU（MUV）全套 5 步搭建流程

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
