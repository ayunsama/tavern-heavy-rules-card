# 12. 大世界 RPG 角色创建器与开局选择器架构指南

大型开放世界 RPG 角色卡（如《伊瑟利亚大陆》的 `开局.html`）绝不能只靠玩家在对话框里手打“我叫张三，职业战士，出生在王城”开局——这会导致属性漏项、MVU 变量未初始化、世界书误触发、以及 AI 自由发挥破坏开局平衡。

必须配备一个**独立的可交互角色创建器与开局选择器（Character Creator & Opening Selector）**。

---

## 一、开局选择器与创建器需要包含哪些核心要素？

一套完整的大世界开局选择器，建议按**「由世界到个人、由模板到微调」**拆分为以下核心模块：

| 模块 | 核心内容 | 工程作用 |
| :--- | :--- | :--- |
| **1. 世界与剧本开局选择** | 选择所在纪元/时间线（如主线/前传/IF线）、开局地点、起始年份、难度等级 | 决定切换第 0 楼哪个 `swipe_id` 开局文本，并写入 `stat_data.世界状态` |
| **2. 一键开局预设（Archetypes）** | 提供 4~8 套特色开局预设（如流亡贵族、边境猎人、异界转生者、学徒等） | 让不想手动算点的玩家 1 秒开局，同时演示标准数值配比 |
| **3. 起源与种族/背景** | 姓名、性别、种族（附带种族天赋与属性修正）、出身背景 | 写入角色基础档案，并支持「特定出身锁定部分属性/禁用特定魔法」的互斥锁 |
| **4. 属性加点池（Point-Buy）** | 固定总点数预算 + 六维/核心属性加减按钮 + 种族修正预览 | 前端强制校验总点数不溢出，彻底杜绝无脑全属性拉满 |
| **5. 职业、技能与加护** | 初始职业、起始主动/被动技能、特殊天赋/加护/信仰多行配置 | 决定初始资源上限（HP/MP/SP）及初始技能树解锁状态 |
| **6. 行囊与同伴/外挂** | 初始装备/金币、可选初始同行伙伴、特殊守护/外挂系统开关 | 同步初始化背包与好感稀疏池，并在开局时**按需开关对应世界书条目** |
| **7. AI 润色背景（可选）** | 填完表单后点击按钮，后台生成一段连贯的个人背景小传 | 调用 `generateRaw` 独立生成，**不污染主聊天历史** |

---

## 二、创建器的五大核心技术架构（与酒馆助手联动）

### 1. 「Swipe 切换」驱动多线开局
大世界卡通常在第 0 楼（开局消息）预设多个 `alternate_greetings`（`swipe_id: 0, 1, 2...`）分别对应不同出身或不同地区开局。玩家在开局选择器选定剧本后，直接调用酒馆助手 API 切换第 0 楼的 Swipe：
```js
if (typeof setChatMessages === 'function') {
  await setChatMessages([{ message_id: 0, swipe_id: selectedSwipeId }]);
}
```

### 2. MVU 变量原子写入（`Mvu.getMvuData` → `Mvu.replaceMvuData`）
玩家点「确认启程」时，创建器将表单状态精确组装成符合 Zod Schema 的 `stat_data` 对象，直接覆写进存档变量，确保第一轮 AI 拿到的就是 100% 准确的权威数值：
```js
const mvu = await Mvu.getMvuData({ type: 'message', message_id: 'latest' });
Object.assign(mvu.stat_data.主角, buildHeroPayload(formState));
Object.assign(mvu.stat_data.世界状态, buildWorldPayload(formState));
await Mvu.replaceMvuData(mvu, { type: 'message', message_id: 'latest' });
```

### 3. 动态开关世界书词条（按开局按需激活）
如果玩家在创建器中选择了「A 伙伴同行」而没选「B 伙伴」，或者选择了「前传线」，创建器应在提交时调用世界书 API（如 `getLorebookEntries` / `setLorebookEntries`）**动态启用选中条目、关闭未选条目**，避免几十个无关人物/路线词条平白占满上下文。

### 4. 字段互斥锁（Constraint Locks）
部分特殊开局（如「无魔力体质」「幼年转生」）需要强制锁死某些选项（如法力上限强制归 0、禁止选择法系职业）。创建器状态机应支持 `locks` 集合，当选中特定出身时自动禁用冲突选项并给出清晰提示。

### 5. 独立模板源码位置
本 Skill 包已内置一份**通用化、零外部依赖、可直接运行的开局选择器与创建器源码骨架**：
- [fenced_character_creator.html](file:///C:/Users/admin/.gemini/config/plugins/tavern-heavy-rules-card/skills/heavy-rules-card-engineering/assets/templates/regex/fenced_character_creator.html)
- 包含完整的 4 步向导 UI、预设模板一键填入、点数预算校验、`setChatMessages` 切 Swipe、`Mvu` 变量落盘以及自动触发首轮交互逻辑，可直接复制改造成你的大世界开局界面。
