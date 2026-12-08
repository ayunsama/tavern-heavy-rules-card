# 13. 大世界生态组件与离线 UI 沙盒指南

除了核心规则引擎与正则美化，大型 RPG 角色卡通常还需要一整套**低耦合的外围交互与后台自动化组件**（所有组件均已通用化并开源在 `assets/templates/` 中）。

---

## 一、卡内创意工坊 / MOD 热插拔（[workshop_host.js](file:///C:/Users/admin/.gemini/config/plugins/tavern-heavy-rules-card/skills/heavy-rules-card-engineering/assets/templates/workshop_host.js)）

让玩家不用重新导出 PNG，也能直接在角色卡内安装/更新/卸载第三方扩展包：
1. **父页面弹窗 + `postMessage` 桥**：脚本运行在酒馆助手隐藏 iframe 中，通过 `window.parent.document` 挂载全屏模态框承载工坊前端，并以命名空间 `ns: 'rpg-workshop-bridge'` 双向通信。
2. **命名空间前缀隔离**：安装 MOD 时强制给世界书条目加上 `[MOD:<id>]` 前缀、给正则加上 `workshop_mod:<id>:` 前缀；卸载时按前缀精确清理，**绝不误伤原卡本体条目**。

---

## 二、脱离酒馆的本地 UI 沙盒调试壳（[ui_sandbox_mock.js](file:///C:/Users/admin/.gemini/config/plugins/tavern-heavy-rules-card/skills/heavy-rules-card-engineering/assets/templates/ui_sandbox_mock.js)）

写复杂悬浮窗、状态栏、交互地图时，最忌讳每次改 1 行 CSS 都要重新打包 PNG 拖进酒馆看效果：
- 在本地 HTML 里引入 `<script src="ui_sandbox_mock.js"></script>`，即可离线模拟 `eventOn`/`eventEmit`、`Mvu.getMvuData`/`Mvu.replaceMvuData`、`getVariables`/`replaceVariables`、`triggerSlash` 与 `toastr`。
- 配合 [floating_hud_widget.js](file:///C:/Users/admin/.gemini/config/plugins/tavern-heavy-rules-card/skills/heavy-rules-card-engineering/assets/templates/floating_hud_widget.js)（三合一自适应悬浮窗）或 [interactive_map.html](file:///C:/Users/admin/.gemini/config/plugins/tavern-heavy-rules-card/skills/heavy-rules-card-engineering/assets/templates/interactive_map.html)（SVG 节点交互地图），直接用浏览器 F12 即可实时调试。

---

## 三、后台自动化结算与「叙事减负」守护

把最容易让 LLM 算错账的后台逻辑拆出来交给纯 JS 确定性执行（不含外部已有专门插件负责的自动总结功能）：

1. **自动升级 & 领地产业结算**（[auto_progression_and_economy.js](file:///C:/Users/admin/.gemini/config/plugins/tavern-heavy-rules-card/skills/heavy-rules-card-engineering/assets/templates/auto_progression_and_economy.js)）：
   - 经验满额自动连续升级、提升位阶、加自由属性点并回满状态；
   - 游戏天数跨天时自动汇总领地产业日收益入账并弹 Toast 提示。
2. **叙事减负与边界守护**（[narrative_offload_daemon.js](file:///C:/Users/admin/.gemini/config/plugins/tavern-heavy-rules-card/skills/heavy-rules-card-engineering/assets/templates/narrative_offload_daemon.js)）：
   - **双通道防漏回填**：同时监听 `MESSAGE_RECEIVED` 与 `VARIABLE_UPDATE_ENDED`，调用 `HeavyRulesEngine` 原地结算宏指令，确保绝不残留未替换的 `@roll`/`@dmg`；
   - **静默边界守护**：自动钳制 HP/MP/SP 至 `[0, 上限]`、货币经验非负取整、历法日期自动进位（30 日/月、12 月/年）、以及临时 Buff 的「剩余回合」自动倒计时清零。
