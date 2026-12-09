# 06. 发布门禁、`chara+ccv3` 双写与多端分发

## 8 项发布门禁（`validate_card.mjs`）

每次打包 PNG 之前自动拦截以下致命错误：
1. **脚本完整性与 4.x Schema**：校验 `tavern_helper.scripts` 齐备及 `type`/`export_with`/`button`/`data`/`variables`。
2. **正则存在性与零僵尸**：校验必需正则全部启用，无禁用残余。
3. **HTML 安全扫描**：扫描所有非围栏正则替换串，拦截 HTML 注释与 `>=4` 空格缩进。
4. **Showdown 冒烟测试**：对典型输出样本跑正则替换，确保不会残留原始标签或吐出源码块。
5. **世界书唯一性与内容断言**：无重复 `comment`，且核心协议关键字完整。
6. **PNG Chunk 一致性与 Diff**：`chara` 与 `ccv3` 两个 tEXt 块必须同时存在且解码后完全一致，并对比体积与条目 Diff。
7. **安全基线与 ReDoS 扫描**：拦截危险嵌套量词正则（ReDoS 死循环卡死）、`document.write`、`javascript:` 伪协议及硬编码敏感密钥字面量。
8. **常驻体积与性能预算卡控**：统计常驻蓝灯世界书字符数与文件总大小，若配置 `budget`（`maxConstantWbChars` / `maxTotalCardBytes` / `maxGrowthBytes`）超限直接拦截。

## 远端加载与缓存避坑

- **锁死 7 位 Commit SHA**：永远不要在正式卡里引用 `@main` CDN 链接（CDN 缓存延迟 + 破坏性更新风险）。
- **清理旧缓存**：版本变更时清理旧前缀的 `localStorage` 键。
- **TauriTavern 覆写注意**：客户端运行时修改磁盘文件不会自动热重载内存中已缓存的卡，同步后应提示用户重新拖入 PNG 导入或重启客户端。
- **K2+LoRA 人物立绘**：头像生成后务必二次裁剪/核查，禁止直接使用原图缩略图或未经过审核的畸形生成图。
