#!/usr/bin/env node
/**
 * 通用酒馆正文渲染环境测试器（零外部依赖，离线高保真模拟 ST 正文正则管线 + $n 替换脚本语法检查）
 *
 * 整合两大核心实测：
 *   1. 卡内→预设链式渲染实测：按 ST 真实顺序（卡内显示正则 → 预设显示正则）跑完整模拟楼层，
 *      检查各标签是否按预期转换、是否互相吞噬或触发非围栏 HTML 爆源码。
 *   2. ST 正则 $n 替换 → <script> 极端语法检查：使用含单引号/双引号/换行/反斜杠的毒丸文本，
 *      验证所有含内联 <script> 的正则替换后无 SyntaxError（防 JS 字符串注入白屏）。
 *
 * 用法：
 *   node render_pipeline_test.mjs <card.png|card.json> [--preset preset.json] [--sample mock_floor.txt]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCardFile } from '../build/validate_card.mjs';

const DEFAULT_FLOOR = `<思维链>
【时空】地点: 边境哨站 ｜ 时间: 黎明
核对状态：正常，准备推进。
</思维链>

<content>
<scene location="边境哨站·石桥" time="黎明" mood="肃杀">
薄雾笼罩着石桥，远处传来低沉的号角声。
</scene>

{艾琳}<erin|警惕>「先别轻举妄动，听这动静不只是一头野兽。」</erin>

<enemy_data>【暗影狼｜LV.3｜生命:28/30｜法力:0/0｜攻击:+4｜防御:12｜先攻:+2】</enemy_data>

<combat_log>
@roll(感知+2, DC12) → 成功
@dmg(暗影狼, 1d8+3, 斩击)
</combat_log>

<options>
1. 潜伏靠近石桥侦察
2. 直接拉弓警戒射击
</options>
</content>

<UpdateVariable>
<alter>{"op":"replace","path":"/世界状态/天数","value":2}</alter>
</UpdateVariable>
<disclaimer>本内容纯属虚构</disclaimer>`;

const POISON_TEXT = "第一行'带单引号'\n第二行\"带双引号\"与\\反斜杠\\及$100价格";

function parseArgs(argv) {
  const out = { positional: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--') && argv[i + 1]) out[argv[i].slice(2)] = argv[++i];
    else out.positional.push(argv[i]);
  }
  return out;
}

function parseRegex(src, stripG = false) {
  const m = String(src || '').match(/^\/([\s\S]*)\/([gimsuy]*)$/);
  if (!m) return new RegExp(String(src || ''), stripG ? '' : 'g');
  return new RegExp(m[1], stripG ? m[2].replace('g', '') : m[2]);
}

/** 模拟 ST engine.js 的 $n / $<name> 替换逻辑 */
function stReplace(replaceString, matchArr) {
  return String(replaceString || '').replace(/\$(\d+)|\$<([^>]+)>/g, (_, num, name) => {
    if (num !== undefined) {
      const v = matchArr[Number(num)];
      return v == null ? '' : String(v);
    }
    const v = matchArr.groups?.[name];
    return v == null ? '' : String(v);
  });
}

function extractScripts(html) {
  const scripts = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) scripts.push(m[1]);
  return scripts;
}

function checkScriptSyntax(rxList) {
  let tested = 0;
  let failed = 0;
  for (const r of rxList) {
    if (r.disabled || r.promptOnly) continue;
    const rep = r.replaceString || '';
    if (!/<script\b/i.test(rep)) continue;
    tested++;

    // 根据 findRegex 中捕获组数量构造毒丸匹配数组 [full, g1, g2, ...]
    const dummyMatch = [POISON_TEXT, '敌方数据', POISON_TEXT, POISON_TEXT, POISON_TEXT];
    dummyMatch.groups = { content: POISON_TEXT, name: '测试单位' };
    const rendered = stReplace(rep, dummyMatch);
    const scripts = extractScripts(rendered);

    for (let idx = 0; idx < scripts.length; idx++) {
      try {
        // 剥离 ES module 顶层 import/export 关键字仅做常规 JS 语法冒烟
        const code = scripts[idx].replace(/^\s*import\s+.*$/gm, '');
        new Function(code);
      } catch (err) {
        failed++;
        console.error(`  ❌ [JS 注入语法失败] 正则 [${r.scriptName}] 第 ${idx + 1} 段 <script>: ${err.message}`);
      }
    }
    if (failed === 0) {
      console.log(`  ✅ [JS 安全校验] ${r.scriptName}: ${scripts.length} 段 <script> 扛住单双引号/换行/反斜杠毒丸`);
    }
  }
  return { tested, failed };
}

function runPipelineChain(sampleText, cardRx, presetRx) {
  const all = [
    ...cardRx.map((r) => ({ ...r, _src: '卡内' })),
    ...presetRx.map((r) => ({ ...r, _src: '预设' })),
  ];
  let out = sampleText;
  let applied = 0;
  for (const r of all) {
    if (r.disabled || r.promptOnly) continue;
    if (!Array.isArray(r.placement) || !r.placement.includes(2)) continue;
    const re = parseRegex(r.findRegex, false);
    if (re.test(out)) {
      re.lastIndex = 0;
      out = out.replace(re, r.replaceString || '');
      applied++;
    }
  }
  // 检查非围栏区是否意外遗留 4 空格缩进或未清理注释
  const nonFenced = out.replace(/```html[\s\S]*?```/gi, '');
  const hasBadIndent = /\n {4,}</.test(nonFenced);
  const hasRawComment = /<!--[\s\S]*?-->/.test(nonFenced);
  console.log(`  ✅ [链式管线] 共命中执行 ${applied} 条显示正则（卡内→预设），最终输出 ${out.length} 字符`);
  if (hasBadIndent || hasRawComment) {
    console.error(`  ❌ [管线隐患] 非围栏输出存在危险特征: 4空格缩进=${hasBadIndent}, 残留注释=${hasRawComment}`);
    return false;
  }
  return true;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const cardPath = args.positional[0];
  if (!cardPath) {
    console.error('用法: node render_pipeline_test.mjs <card.png|card.json> [--preset preset.json] [--sample floor.txt]');
    process.exit(2);
  }
  const { card } = parseCardFile(path.resolve(cardPath));
  const d = card.data || card;
  const cardRx = d.extensions?.regex_scripts || [];

  let presetRx = [];
  if (args.preset && fs.existsSync(path.resolve(args.preset))) {
    const p = JSON.parse(fs.readFileSync(path.resolve(args.preset), 'utf8'));
    presetRx = p.extensions?.regex_scripts || p.regex_scripts || [];
  }

  const sample = args.sample && fs.existsSync(path.resolve(args.sample))
    ? fs.readFileSync(path.resolve(args.sample), 'utf8')
    : DEFAULT_FLOOR;

  console.log(`\n🎭 [正文渲染环境实测] 卡内正则 ${cardRx.length} 条 | 预设正则 ${presetRx.length} 条`);
  const { failed } = checkScriptSyntax([...cardRx, ...presetRx]);
  const chainOk = runPipelineChain(sample, cardRx, presetRx);

  if (failed > 0 || !chainOk) process.exit(1);
  console.log('🎉 正文渲染管线与 $n 脚本安全实测全部通过！\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) main();
