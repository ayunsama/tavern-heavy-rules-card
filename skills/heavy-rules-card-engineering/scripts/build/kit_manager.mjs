#!/usr/bin/env node
/**
 * 模块化 Kit 构建期装配管理器（按需增删标准功能模块，绝不破坏已有条目）
 *
 * 用法：
 *   node kit_manager.mjs --list
 *   node kit_manager.mjs --add <kitName> --card src/card_bundle.json
 *   node kit_manager.mjs --remove <kitName> --card src/card_bundle.json
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TPL_CANDIDATES = [
  path.join(__dirname, '..', '..', 'assets', 'templates'),
  path.join(__dirname, '..', '..', 'src'),
];
const TPL_DIR = TPL_CANDIDATES.find((d) => fs.existsSync(d)) || TPL_CANDIDATES[0];

const KITS = {
  mvu: {
    desc: 'MVU 官方变量框架导入脚本 + 变量输出/更新规则 + EJS 变量列表',
    scriptName: 'MVU 核心变量框架',
    scriptFile: 'mvu_bundle_import.js',
  },
  creator: {
    desc: '大世界多步向导角色创建器 & Swipe 开局选择器面板',
    regexName: '角色创建器与开局选择器',
    findRegex: '/<character_creator>/g',
    htmlFile: 'regex/fenced_character_creator.html',
  },
  statusbar: {
    desc: '多页签交互式状态栏（3层Mvu兜底+交互加点+防重入）',
    regexName: '通用状态栏',
    findRegex: '/<StatusPlaceHolderImpl\\/>/g',
    htmlFile: 'regex/fenced_status_bar.html',
  },
  hud: {
    desc: 'PC/手机自适应三合一悬浮窗 HUD',
    scriptName: '三合一悬浮窗 HUD',
    scriptFile: 'floating_hud_widget.js',
  },
  workshop: {
    desc: '卡内创意工坊 MOD 热插拔宿主架构',
    scriptName: '创意工坊宿主桥接',
    scriptFile: 'workshop_host.js',
  },
  map: {
    desc: 'SVG 大世界交互地图面板',
    regexName: '交互大世界地图',
    findRegex: '/<world_map>/g',
    htmlFile: 'interactive_map.html',
  },
  offload: {
    desc: '叙事减负与边界守护（双通道回填 + HP/MP钳制 + 日期进位）',
    scriptName: '叙事减负与边界守护',
    scriptFile: 'narrative_offload_daemon.js',
  },
  progression: {
    desc: '经验自动升级 + 领地产业定时结算',
    scriptName: '自动升级与产业结算',
    scriptFile: 'auto_progression_and_economy.js',
  },
};

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) args[k] = true;
      else { args[k] = next; i++; }
    }
  }
  return args;
}

function resolveTemplate(rel) {
  for (const base of [
    path.join(__dirname, '..', '..', 'assets', 'templates'),
    path.join(__dirname, '..', '..', 'src'),
  ]) {
    const p = path.join(base, rel);
    if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8');
  }
  throw new Error(`找不到 Kit 模板文件: ${rel}`);
}

function makeScriptObj(name, content, desc) {
  return {
    type: 'script',
    enabled: true,
    name,
    id: crypto.randomUUID(),
    content,
    info: desc || name,
    button: { enabled: false, buttons: [] },
    data: {},
    export_with: { data: true, button: true },
  };
}

function cmdList() {
  console.log('\n📦 可用模块化 Kit 列表:');
  for (const [k, v] of Object.entries(KITS)) {
    console.log(`  - ${k.padEnd(12)} | ${v.desc}`);
  }
  console.log('');
}

function cmdApply(mode, kitName, cardPath) {
  const kit = KITS[kitName];
  if (!kit) {
    console.error(`❌ 未知 Kit: ${kitName}，请运行 --list 查看可选列表`);
    process.exit(2);
  }
  const absCard = path.resolve(cardPath || 'src/card_bundle.json');
  const card = JSON.parse(fs.readFileSync(absCard, 'utf8'));
  const d = card.data || card;
  if (!d.extensions) d.extensions = {};
  if (!d.extensions.tavern_helper) d.extensions.tavern_helper = { scripts: [], variables: {} };
  if (!Array.isArray(d.extensions.tavern_helper.scripts)) d.extensions.tavern_helper.scripts = [];
  if (!d.extensions.tavern_helper.variables) d.extensions.tavern_helper.variables = {};
  if (!Array.isArray(d.extensions.regex_scripts)) d.extensions.regex_scripts = [];

  if (kit.scriptName) {
    const arr = d.extensions.tavern_helper.scripts;
    const cleaned = arr.filter((s) => s.name !== kit.scriptName);
    if (mode === 'add') {
      const code = resolveTemplate(kit.scriptFile);
      cleaned.push(makeScriptObj(kit.scriptName, code, kit.desc));
    }
    d.extensions.tavern_helper.scripts = cleaned;
  }

  if (kit.regexName) {
    const arr = d.extensions.regex_scripts;
    const cleaned = arr.filter((r) => r.scriptName !== kit.regexName);
    if (mode === 'add') {
      const html = resolveTemplate(kit.htmlFile);
      cleaned.push({
        id: `kit_${kitName}`,
        scriptName: kit.regexName,
        findRegex: kit.findRegex,
        replaceString: html,
        trimStrings: [],
        placement: [1, 2],
        disabled: false,
        markdownOnly: true,
        promptOnly: false,
        runOnEdit: true,
        substituteRegex: 0,
        minDepth: null,
        maxDepth: null,
      });
    }
    d.extensions.regex_scripts = cleaned;
  }

  fs.writeFileSync(absCard, JSON.stringify(card, null, 2), 'utf8');
  console.log(`✅ Kit [${kitName}] 已${mode === 'add' ? '装配入' : '卸载自'} ${absCard}`);
}

const args = parseArgs(process.argv.slice(2));
if (args.list) cmdList();
else if (args.add) cmdApply('add', args.add, args.card);
else if (args.remove) cmdApply('remove', args.remove, args.card);
else {
  console.log('用法:\n  node kit_manager.mjs --list\n  node kit_manager.mjs --add <kitName> --card src/card_bundle.json\n  node kit_manager.mjs --remove <kitName> --card src/card_bundle.json');
}
