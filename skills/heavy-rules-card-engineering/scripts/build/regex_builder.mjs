#!/usr/bin/env node
/**
 * 通用 RPG 角色卡 · 正则源码编译与创建器（零依赖）
 *
 * 用法：
 *   1. 初始化清单：
 *      node regex_builder.mjs --init --out regex_manifest.json
 *   2. 编译正则列表（自动压缩非围栏 HTML、生成流式配对、校验正则、可选合并进角色卡）：
 *      node regex_builder.mjs --build --manifest regex_manifest.json --out regex_scripts.json [--merge card_bundle.json] [--theme #d4af37]
 *   3. 快速创建单条正则模板：
 *      node regex_builder.mjs --create --type <dialogue|scene|options|combat|actor|stream-fold|prune> --name "我的面板" --tag "my_panel" [--out single.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_CANDIDATES = [
  path.join(__dirname, '..', '..', 'assets', 'templates', 'regex'),
  path.join(__dirname, '..', '..', 'src', 'regex'),
  path.join(__dirname, '..', 'templates', 'regex'),
];
const TEMPLATE_DIR = TEMPLATE_CANDIDATES.find((p) => fs.existsSync(p)) || TEMPLATE_CANDIDATES[0];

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

function validateRegexLiteral(regexStr) {
  const m = String(regexStr || '').match(/^\/([\s\S]*)\/([gimsuy]*)$/);
  if (!m) return new RegExp(regexStr, 'g');
  return new RegExp(m[1], m[2]);
}

/**
 * 清理并压缩非围栏 HTML：去除 HTML 注释、消除 >=4 空格缩进，确保 Showdown 不转义爆源码
 */
function sanitizeInlineHtml(html) {
  return String(html || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('');
}

function resolveHtml(rule, manifestDir, themeColor) {
  let html = rule.replaceString || '';
  if (rule.replaceHtmlFile) {
    const candidates = [
      path.resolve(manifestDir, rule.replaceHtmlFile),
      path.join(TEMPLATE_DIR, rule.replaceHtmlFile),
    ];
    const hit = candidates.find((p) => fs.existsSync(p));
    if (!hit) throw new Error(`找不到正则 HTML 源码文件: ${rule.replaceHtmlFile}`);
    html = fs.readFileSync(hit, 'utf8');
  }
  if (themeColor && /^#[0-9a-fA-F]{6}$/.test(themeColor)) {
    html = html.replace(/#d4af37/gi, themeColor);
  }
  const isFenced = /^```html/i.test(html.trim());
  if (!isFenced && html.includes('<')) {
    html = sanitizeInlineHtml(html);
  }
  return html;
}

function buildRegexEntry(rule, replaceString) {
  validateRegexLiteral(rule.findRegex);
  return {
    id: rule.id || `rx_${Date.now()}`,
    scriptName: rule.scriptName || rule.id || '未命名正则',
    findRegex: rule.findRegex,
    replaceString,
    trimStrings: Array.isArray(rule.trimStrings) ? rule.trimStrings : [],
    placement: Array.isArray(rule.placement) ? rule.placement : [2],
    disabled: Boolean(rule.disabled),
    markdownOnly: rule.markdownOnly !== undefined ? Boolean(rule.markdownOnly) : true,
    promptOnly: Boolean(rule.promptOnly),
    runOnEdit: rule.runOnEdit !== undefined ? Boolean(rule.runOnEdit) : true,
    substituteRegex: rule.substituteRegex ?? 0,
    minDepth: rule.minDepth ?? null,
    maxDepth: rule.maxDepth ?? null,
  };
}

function cmdInit(outPath) {
  const dst = path.resolve(outPath || 'regex_manifest.json');
  const src = path.join(TEMPLATE_DIR, 'manifest.example.json');
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  console.log(`✅ 已初始化正则配置清单: ${dst}`);
}

function cmdBuild(args) {
  const manifestPath = path.resolve(args.manifest || 'regex_manifest.json');
  const manifestDir = path.dirname(manifestPath);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const themeColor = args.theme || manifest.themeColor || '#d4af37';

  const compiled = [];
  for (const rule of (manifest.rules || [])) {
    const replaceStr = resolveHtml(rule, manifestDir, themeColor);
    compiled.push(buildRegexEntry(rule, replaceStr));

    // 若开启流式配对，自动生成一条未闭合占位正则
    if (rule.streamingPair && rule.streamingTag) {
      const tag = rule.streamingTag;
      const loadingText = rule.streamingLoadingText || `⏳ ${tag} 数据流式生成中…`;
      const streamHtml = `<div style="margin:8px 0;padding:10px 14px;border:1px dashed ${themeColor};border-radius:8px;background:rgba(20,22,28,.75);color:${themeColor};font-size:13px;">${loadingText}</div>`;
      compiled.push(buildRegexEntry({
        id: `${rule.id}_streaming`,
        scriptName: `${rule.scriptName}·流式占位`,
        findRegex: `/<${tag}>(?![\\s\\S]*<\\/${tag}>)[\\s\\S]*$/gm`,
        placement: rule.placement || [2],
        markdownOnly: true,
        promptOnly: false,
      }, streamHtml));
    }
  }

  const outPath = path.resolve(args.out || 'regex_scripts.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(compiled, null, 2), 'utf8');
  console.log(`✅ 已编译 ${compiled.length} 条正则脚本 -> ${outPath}`);

  if (args.merge) {
    const cardPath = path.resolve(args.merge);
    const card = JSON.parse(fs.readFileSync(cardPath, 'utf8'));
    if (!card.data) card.data = {};
    if (!card.data.extensions) card.data.extensions = {};
    card.data.extensions.regex_scripts = compiled;
    if (card.extensions) card.extensions.regex_scripts = compiled;
    fs.writeFileSync(cardPath, JSON.stringify(card, null, 2), 'utf8');
    console.log(`✅ 已将 ${compiled.length} 条正则合并写入角色卡: ${cardPath}`);
  }
}

function cmdCreate(args) {
  const type = String(args.type || 'options').toLowerCase();
  const name = args.name || `自定义_${type}`;
  const tag = args.tag || 'custom_block';
  const theme = args.theme || '#d4af37';

  const PRESETS = {
    dialogue: {
      findRegex: '/\\{([^{}<>\\r\\n|]{1,30})\\}\\s*[：:]?\\s*<([^<>{}|\\/\\r\\n]{1,30})(?:\\|([^<>\\r\\n]*))?>([\\s\\S]*?)<\\/\\2>/g',
      replaceHtmlFile: 'inline_dialogue_bubble.html',
      placement: [1, 2],
    },
    scene: {
      findRegex: '/<scene\\s+location="([^"]*)"(?:\\s+time="([^"]*)")?(?:\\s+mood="([^"]*)")?[^>]*>([\\s\\S]*?)<\\/scene>/g',
      replaceHtmlFile: 'inline_scene_banner.html',
      placement: [2],
    },
    options: {
      findRegex: `/<${tag}>([\\s\\S]*?)<\\/${tag}>/g`,
      replaceHtmlFile: 'fenced_action_options.html',
      placement: [2],
    },
    combat: {
      findRegex: `/<${tag}>([\\s\\S]*?)<\\/${tag}>/g`,
      replaceHtmlFile: 'fenced_combat_summary.html',
      placement: [1, 2],
    },
    actor: {
      findRegex: `/<(${tag})>([\\s\\S]*?)<\\/\\1>/g`,
      replaceHtmlFile: 'fenced_actor_card.html',
      placement: [1, 2],
    },
    creator: {
      findRegex: `/<${tag}>/g`,
      replaceHtmlFile: 'fenced_character_creator.html',
      placement: [2],
    },
    statusbar: {
      findRegex: `/<${tag}>/g`,
      replaceHtmlFile: 'fenced_status_bar.html',
      placement: [1, 2],
    },
    'stream-fold': {
      findRegex: `/<${tag}>([\\s\\S]*?)<\\/${tag}>/gm`,
      replaceString: `<details><summary>📦 ${name}</summary><pre>$1</pre></details>`,
      placement: [2],
    },
    prune: {
      findRegex: `/<${tag}>[\\s\\S]*?<\\/${tag}>/gm`,
      replaceString: '',
      placement: [2],
      markdownOnly: false,
      promptOnly: true,
      minDepth: 4,
    },
  };

  const tpl = PRESETS[type];
  if (!tpl) {
    console.error(`❌ 未知类型 "${type}"，可选: ${Object.keys(PRESETS).join(', ')}`);
    process.exit(2);
  }
  const replaceStr = resolveHtml(tpl, TEMPLATE_DIR, theme);
  const entry = buildRegexEntry({ ...tpl, id: `${type}_${tag}`, scriptName: name }, replaceStr);
  const outPath = path.resolve(args.out || `${type}_${tag}.regex.json`);
  fs.writeFileSync(outPath, JSON.stringify(entry, null, 2), 'utf8');
  console.log(`✅ 已生成单条正则模板 (${type}) -> ${outPath}`);
}

const args = parseArgs(process.argv.slice(2));
if (args.init) cmdInit(args.out);
else if (args.build) cmdBuild(args);
else if (args.create) cmdCreate(args);
else {
  console.log('用法:\n  node regex_builder.mjs --init --out regex_manifest.json\n  node regex_builder.mjs --build --manifest regex_manifest.json --out regex_scripts.json [--merge card.json] [--theme #d4af37]\n  node regex_builder.mjs --create --type <dialogue|scene|options|combat|actor|stream-fold|prune> --name <名称> --tag <标签名> [--out file.json]');
}
