# 10. RPG 角色卡正则架构、源码规范与创建器指南

在 SillyTavern / TauriTavern 中，正则（`regex_scripts`）不仅用于“美化排版”，更承担着**上下文减负、流式防崩、交互面板挂载与安全清洗**四大工程职责。

## 一、通用 RPG 正则 4 层架构

| 层级 | 作用 | 核心配置 | 典型场景 |
| :--- | :--- | :--- | :--- |
| **1. 清洗与裁剪层** | 清理 AI 幻觉注释、防 `<think>` 内标签误触、裁剪历史变量 | `promptOnly: true` 或 `minDepth: 4` | `清理AI误输出HTML注释`、`只保留最近3楼变量` |
| **2. 流式配对层** | 解决 LLM 吐字尚未闭合标签时的版面崩塌 | 闭合版 + `(?![\s\S]*<\/Tag>)[\s\S]*$` | `变量更新折叠` + `流式更新中占位条` |
| **3. 非围栏轻量 HTML 层** | 高频轻量文本美化（气泡、横幅、徽章），零 iframe 开销 | 单行压缩、零注释、零 4 空格缩进 | `对话气泡`、`章节/场景横幅` |
| **4. 围栏沙盒交互层** | 承载需要 JS 解析与点击交互的复杂面板（````html`） | `#rawData` 隐藏域 + `textContent` 读取 | `行动选项按钮`、`战斗结算面板`、`单位建档卡` |

## 二、两条核心源码铁律

### 1. `#rawData` 安全传参（围栏 HTML 必用）
**严禁**直接在 `<script>` 字符串里写 `const text = "$1";` —— 一旦 AI 输出包含换行、单引号或反斜杠，整段 JS 立即语法报错白屏！
**正确写法**：
```html
<div id="rawData" style="display:none;">$1</div>
<script>
  const raw = (document.getElementById('rawData')?.textContent || '').trim();
</script>
```

### 2. 非围栏 HTML 零缩进压缩
非围栏 HTML（未用 ````html` 包裹）会经过 Showdown Markdown 引擎。只要出现 `<!-- 注释 -->` 或 **4 个以上前导空格**，Showdown 就会把它转义成原样源码输出。
使用 `regex_builder.mjs` 编译时，脚本会自动将非围栏 HTML 源码压缩为安全的单行结构。

## 三、正则创建器（`regex_builder.mjs`）使用指南

### 1. 一键初始化全套 4 层清单
```bash
node scripts/build/regex_builder.mjs --init --out regex_manifest.json
```

### 2. 编译正则并合并写入角色卡（支持一键换色）
```bash
node scripts/build/regex_builder.mjs --build --manifest regex_manifest.json --out dist/regex_scripts.json --merge src/card_bundle.json --theme #5e81ac
```
- 自动把非围栏 HTML 压缩为 Showdown 安全格式；
- 对开启 `streamingPair: true` 的条目自动配对生成未闭合流式占位条；
- 自动校验正则合法性并合并至 `data.extensions.regex_scripts`。

### 3. 快速生成单条自定义正则模板
```bash
node scripts/build/regex_builder.mjs --create --type options --name "行动建议面板" --tag "options" --out action_options.regex.json
```
可选 `--type`：`dialogue`（对话气泡）、`scene`（场景横幅）、`options`（可点击行动选项）、`combat`（战斗/检定结算面板）、`actor`（双语单位属性卡）、`stream-fold`（折叠块）、`prune`（历史裁剪）。
