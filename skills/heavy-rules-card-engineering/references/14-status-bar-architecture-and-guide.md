# 14. 重规则 RPG 状态栏架构设计与实战指南

在重规则 RPG 卡中，状态栏（如 `<StatusPlaceHolderImpl/>`）往往是全卡代码量最大、交互最深的核心 UI，通常基于 **MVU（MUV）变量框架** 驱动（若尚未搭建 MVU 框架、导入链接与变量更新规则，请先阅读 [15-mvu-and-ejs-complete-workflow.md](15-mvu-and-ejs-complete-workflow.md)）。它通常需要承载**角色面板、属性加点、技能树、背包装备、同伴图鉴、任务日志与领地/产业经营**。

想让状态栏既不卡顿、不白屏、不与 AI 抢控制权，必须遵守以下 5 项核心架构规范：

---

## 一、三层架构与「对 AI 隐藏」铁律

1. **短占位符触发**：AI 输出或开局消息中只放一个极简占位标签（如 `<StatusPlaceHolderImpl/>`），不要让 AI 输出复杂 HTML。
2. **双正则配合**：
   - 一条 **`promptOnly: true`** 正则把 `<StatusPlaceHolderImpl/>` 替换为空 `""`，防止每轮对话把状态栏占位符发回给 AI；
   - 一条 **`markdownOnly: true`** 的围栏正则（````html`）把它渲染为完整状态栏。
3. **体积控制**：若状态栏超出数万字符，建议放在独立仓库通过 **SHA 锁定 CDN + `DOMParser`** 动态注入，卡内只保留轻量加载壳。

---

## 二、3 层容错数据读取（永不白屏）

酒馆不同客户端版本、不同楼层或本地沙盒环境下，`stat_data` 的挂载位置可能不同，状态栏读取必须按**三层兜底**实现：
```js
async function loadStatData() {
  if (typeof Mvu !== 'undefined' && typeof Mvu.getMvuData === 'function') {
    const m1 = await Mvu.getMvuData({ type: 'message', message_id: 'latest' }).catch(() => null);
    if (m1?.stat_data) return { container: m1, stat: m1.stat_data, scope: { type: 'message', message_id: 'latest' } };
    const m2 = await Mvu.getMvuData({ type: 'chat' }).catch(() => null);
    if (m2?.stat_data) return { container: m2, stat: m2.stat_data, scope: { type: 'chat' } };
  }
  if (typeof getVariables === 'function') {
    const vars = await getVariables({ type: 'chat' }).catch(() => null);
    if (vars?.stat_data) return { container: vars, stat: vars.stat_data, scope: null };
  }
  return { container: null, stat: {}, scope: null };
}
```

---

## 三、交互写回闭环与「防重入/防跳页」

现代状态栏不只是“只读面板”，还包含**属性加点、穿脱装备、学习技能、记录编辑**等写回操作：
1. **写回闭环**：读取 `Mvu.getMvuData(scope)` → 修改字段 → 调用 `Mvu.replaceMvuData(container, scope)`。
2. **防重入互斥锁（`isSaving`）**：连续快速点击加点按钮时，必须加异步互斥锁或乐观 UI 节流，防止后一次写入覆盖前一次状态。
3. **局部刷新保持状态**：监听 `VARIABLE_UPDATE_ENDED` 刷新数据时，**只更新各 Tab 内容区并保留当前 `activeTab` 索引**，切忌暴力重建整个 DOM 导致页签跳回第一页或滚动条复位。

---

## 四、脏数据防御适配器（Defensive Rendering）

LLM 生成或更新 `stat_data` 时，常出现“把数组写成单个对象”“把数字写成字符串”“缺少子对象”的情况。状态栏所有渲染函数严禁直接 `arr.map(...)`，必须经过适配器：
- `asNum(v, fallback = 0)`：安全转数值；
- `asArray(v)`：如果是数组原样返回；如果是对象则取 `Object.values(v)`；否则返回 `[]`；
- `escHtml(s)`：所有来自 AI 的字符串输出前做 HTML 实体转义，防止 `<` / `>` 破坏 DOM 结构。

---

## 五、条件解锁页签与双端响应式排版

1. **条件解锁（Progressive Disclosure）**：高阶页签（如领地、家族、阵营外交）在玩家尚未解锁时显示引导提示或折叠隐藏，避免开局满屏“暂无数据”。
2. **双端适配**：Tab 栏采用 `overflow-x: auto; white-space: nowrap;`，卡片网格采用 `grid-template-columns: repeat(auto-fit, minmax(180px, 1fr))`，确保手机窄屏与 PC 宽屏都不出现横向滚动条撕裂。

---

## 六、开箱即用源码模板

本技能包已内置通用交互式状态栏源码骨架：[fenced_status_bar.html](file:///C:/Users/admin/.gemini/config/plugins/tavern-heavy-rules-card/skills/heavy-rules-card-engineering/assets/templates/regex/fenced_status_bar.html)，可通过命令一键生成：
```bash
node scripts/build/regex_builder.mjs --create --type statusbar --name "通用状态栏" --tag "StatusPlaceHolderImpl/" --out statusbar.regex.json
```
