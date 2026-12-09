/**
 * 通用重规则角色卡 · 6 项发布门禁校验器
 *
 * 用法：
 *   node validate_card.mjs <目标.png|目标.json> [--config gate_config.json] [--compare 旧卡.png|旧卡.json]
 *
 * 6 项门禁（不通过直接以非零退出码中止）：
 *   [1/6] 脚本门禁：脚本数量、启用状态、禁用废弃脚本检查、版本化缓存键检查
 *   [2/6] 正则门禁：零禁用僵尸正则、核心正则齐备、无未合并旧正则回流
 *   [3/6] 非围栏 HTML 防爆源码静态扫描：零 HTML 注释 / 零 4 空格缩进
 *   [4/6] 渲染管线压测（有 showdown 则跑真实 Markdown→HTML，否则跑正则管线）
 *   [5/6] 世界书门禁：零重复条目、禁用旧条目检查、必需协议关键字断言
 *   [6/6] 前后 Diff / 产物摘要
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export function parseCardFile(filePath) {
  const buf = fs.readFileSync(filePath);
  const isPng = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]));
  if (!isPng) {
    return { isPng: false, size: buf.length, card: JSON.parse(buf.toString('utf8')) };
  }
  let pos = 8;
  let chara = null;
  let ccv3 = null;
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    if (type === 'tEXt') {
      const data = buf.subarray(pos + 8, pos + 8 + len);
      const nul = data.indexOf(0);
      if (nul > 0) {
        const kw = data.subarray(0, nul).toString('ascii');
        const val = data.subarray(nul + 1).toString('ascii');
        if (kw === 'chara') chara = JSON.parse(Buffer.from(val, 'base64').toString('utf8'));
        if (kw === 'ccv3') ccv3 = JSON.parse(Buffer.from(val, 'base64').toString('utf8'));
      }
    }
    if (type === 'IEND') break;
    pos += 12 + len;
  }
  assert(chara && ccv3, 'PNG 必须同时包含 chara 与 ccv3 两个 tEXt 块');
  assert.equal(JSON.stringify(chara), JSON.stringify(ccv3), 'PNG 内 chara 与 ccv3 数据不一致');
  return { isPng: true, size: buf.length, card: ccv3 };
}

function parseRegexStr(str) {
  const m = String(str).match(/^\/([\s\S]*)\/([gimsuy]*)$/);
  return m ? new RegExp(m[1], m[2]) : new RegExp(str, 'g');
}

function loadShowdown() {
  for (const p of ['showdown', 'G:/酒馆/SillyTavern/node_modules/showdown']) {
    try { return require(p); } catch {}
  }
  return null;
}

function runCli() {
const args = process.argv.slice(2);
let targetPath = null;
let configPath = null;
let comparePath = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--config' && args[i + 1]) configPath = path.resolve(args[++i]);
  else if (args[i] === '--compare' && args[i + 1]) comparePath = path.resolve(args[++i]);
  else if (!args[i].startsWith('--')) targetPath = path.resolve(args[i]);
}
if (!targetPath) {
  console.error('用法: node validate_card.mjs <目标.png|目标.json> [--config gate_config.json] [--compare 旧卡]');
  process.exit(2);
}

const cfg = configPath && fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, 'utf8')) : {};
console.log(`\n🔍 [重规则卡发布门禁] 目标: ${targetPath}`);
const { isPng, size, card } = parseCardFile(targetPath);
const d = card.data || card;
const scripts = d.extensions?.tavern_helper?.scripts || [];
const thVariables = d.extensions?.tavern_helper?.variables;
const regexes = d.extensions?.regex_scripts || [];
const wb = d.character_book?.entries || [];

// ── [1/6] 脚本门禁（含酒馆助手 4.x ScriptTree 规范校验） ──
if (d.extensions?.tavern_helper && cfg.strictScriptSchema !== false) {
  assert(thVariables && typeof thVariables === 'object' && !Array.isArray(thVariables), 'tavern_helper 缺少 variables 对象（酒馆助手 4.x 必需）');
}
for (const sc of scripts) {
  if (cfg.strictScriptSchema !== false) {
    assert(sc.type === 'script' || sc.type === 'folder', `脚本 [${sc.name}] 缺少 type: "script"|"folder"（缺此字段会被酒馆助手 4.x 直接丢弃）`);
    assert(typeof sc.id === 'string' && sc.id.length >= 8, `脚本 [${sc.name}] 缺少标准 UUID/有效 id`);
    if (sc.type === 'script') {
      assert(sc.export_with && typeof sc.export_with === 'object', `脚本 [${sc.name}] 缺少 export_with 对象（酒馆助手 4.x 必需）`);
      assert(sc.button && typeof sc.button === 'object', `脚本 [${sc.name}] 缺少 button 对象（酒馆助手 4.x 必需）`);
      assert(sc.data && typeof sc.data === 'object', `脚本 [${sc.name}] 缺少 data 对象（酒馆助手 4.x 必需）`);
    }
  }
}
const scriptNames = scripts.map((s) => s.name);
const badScripts = (cfg.forbiddenScripts || []).filter((n) => scriptNames.includes(n));
assert.equal(badScripts.length, 0, `禁止包含已废弃脚本: ${badScripts.join(', ')}`);
if (cfg.expectedScriptCount != null) {
  assert.equal(scripts.length, cfg.expectedScriptCount, `脚本数量应为 ${cfg.expectedScriptCount}，实际为 ${scripts.length}`);
}
for (const req of (cfg.requiredScripts || [])) {
  const sc = scripts.find((s) => s.name === req);
  assert(sc, `缺少核心脚本: ${req}`);
  if (cfg.requireEnabled !== false) assert(sc.enabled !== false, `核心脚本未启用: ${req}`);
}
if (cfg.versionedCachePrefix) {
  const mainSc = scripts.find((s) => s.name === (cfg.mainEngineScript || '规则自动化脚本'));
  if (mainSc) assert(mainSc.content.includes(cfg.versionedCachePrefix), `核心脚本必须使用版本化缓存键: ${cfg.versionedCachePrefix}`);
}
console.log(`  ✅ [1/8] 脚本门禁通过 (${scripts.length}个脚本)`);

// ── [2/6] 正则门禁 ──
const rxNames = regexes.map((r) => r.scriptName);
const disabledRx = regexes.filter((r) => r.disabled).map((r) => r.scriptName);
assert.equal(disabledRx.length, 0, `存在未清理的禁用僵尸正则: ${disabledRx.join(', ')}`);
const badRx = (cfg.forbiddenRegexes || []).filter((n) => rxNames.includes(n));
assert.equal(badRx.length, 0, `禁止残留已废弃/待合并正则: ${badRx.join(', ')}`);
if (cfg.expectedRegexCount != null) {
  assert.equal(regexes.length, cfg.expectedRegexCount, `正则数量应为 ${cfg.expectedRegexCount}，实际为 ${regexes.length}`);
}
for (const req of (cfg.requiredRegexes || [])) {
  assert(rxNames.includes(req), `缺少核心正则: ${req}`);
}
console.log(`  ✅ [2/8] 正则门禁通过 (${regexes.length}条全部启用，零僵尸)`);

// ── [3/6] 非围栏 HTML 防爆源码静态扫描 ──
for (const r of regexes) {
  const s = r.replaceString || '';
  if (!s.includes('<')) continue;
  const isFenced = /^```html/i.test(s.trim());
  if (!isFenced) {
    assert(!/<!--/.test(s), `非围栏正则 [${r.scriptName}] 含 HTML 注释，禁止放行`);
    assert(!/\n {4,}/.test(s), `非围栏正则 [${r.scriptName}] 含 4 空格缩进，会导致 Showdown 爆 HTML 源码`);
  }
}
console.log('  ✅ [3/8] 非围栏 HTML 防爆源码静态扫描通过（零注释 / 零4空格缩进）');

// ── [4/6] 全管线仿真 + Showdown 压测 ──
if (cfg.smokeSample) {
  let rendered = cfg.smokeSample;
  for (const r of regexes) {
    if (r.disabled || r.promptOnly) continue;
    if (!Array.isArray(r.placement) || !r.placement.includes(2)) continue;
    rendered = rendered.replace(parseRegexStr(r.findRegex), r.replaceString);
  }
  for (const must of (cfg.smokeMustInclude || [])) {
    assert(rendered.includes(must), `正则压测缺少预期渲染结果: ${must}`);
  }
  for (const ban of (cfg.smokeMustExclude || [])) {
    assert(!rendered.includes(ban), `正则压测出现禁用残留: ${ban}`);
  }
  const showdown = loadShowdown();
  if (showdown) {
    const conv = new showdown.Converter({ tables: true, strikethrough: true, literalMidWordUnderscores: true, simpleLineBreaks: false });
    const mdInput = rendered.replace(/```html[\s\S]*?```/gi, '<div class="th-iframe-placeholder"></div>');
    const htmlOut = conv.makeHtml(mdInput);
    for (const esc of (cfg.showdownNoEscape || ['&lt;div', '&lt;style&gt;'])) {
      assert(!htmlOut.includes(esc), `Showdown 压测发现 HTML 被转义爆源码: ${esc}`);
    }
    console.log('  ✅ [4/8] Showdown 真实管线压测通过（零源码转义/零代码块泄漏）');
  } else {
    console.log('  ✅ [4/8] 正则管线压测通过（本地未检出 showdown 跳过 MD 阶段）');
  }
} else {
  console.log('  ✅ [4/8] 管线压测已跳过（gate_config 未提供 smokeSample）');
}

// ── [5/6] 世界书零重复与协议一致性 ──
const seenWb = new Map();
for (const e of wb) {
  const k = e.comment || e.name || '';
  seenWb.set(k, (seenWb.get(k) || 0) + 1);
}
const dupWb = [...seenWb.entries()].filter(([, cnt]) => cnt > 1).map(([k, cnt]) => `${k}(×${cnt})`);
assert.equal(dupWb.length, 0, `世界书存在重复条目: ${dupWb.join(', ')}`);
for (const ban of (cfg.forbiddenWorldbook || [])) {
  assert(!seenWb.has(ban), `世界书不应存在已废弃条目: ${ban}`);
}
for (const rule of (cfg.worldbookAssertions || [])) {
  const entry = wb.find((e) => (e.comment || e.name) === rule.entry);
  assert(entry, `缺少核心世界书条目: ${rule.entry}`);
  for (const kw of (rule.mustInclude || [])) assert(entry.content.includes(kw), `[${rule.entry}] 缺少协议关键字: ${kw}`);
  for (const ban of (rule.mustExclude || [])) assert(!entry.content.includes(ban), `[${rule.entry}] 残留已废弃描述: ${ban}`);
}
console.log(`  ✅ [5/8] 世界书门禁通过 (${wb.length}条唯一零重复)`);

// ── [6/8] Diff / 产物摘要 ──
let prevSize = null;
if (comparePath && fs.existsSync(comparePath)) {
  try {
    const prev = parseCardFile(comparePath);
    prevSize = prev.size;
    const pd = prev.card.data || prev.card;
    const prevRx = new Set((pd.extensions?.regex_scripts || []).map((r) => r.scriptName));
    const curRx = new Set(rxNames);
    const addRx = [...curRx].filter((x) => !prevRx.has(x));
    const delRx = [...prevRx].filter((x) => !curRx.has(x));
    console.log(`  ✅ [6/8] 前后 Diff: 体积 ${prev.size}→${size} (${size - prev.size >= 0 ? '+' : ''}${size - prev.size}B) | 世界书 ${(pd.character_book?.entries || []).length}→${wb.length} | 正则 +[${addRx.join(',')}] -[${delRx.join(',')}]`);
  } catch (e) {
    console.log('  ⚠ [6/8] 参考旧卡解析跳过:', e.message);
  }
} else {
  console.log(`  ✅ [6/8] 产物摘要: ${isPng ? 'PNG(chara+ccv3一致)' : 'JSON'} | ${size}B | 世界书 ${wb.length} | 正则 ${regexes.length} | 脚本 ${scripts.length}`);
}

// ── [7/8] 安全基线与 ReDoS 扫描 ──
const redosPattern = /\([^\r\n)]*[+*][^\r\n)]*\)[+*]/;
for (const r of regexes) {
  if (r.disabled) continue;
  assert(!redosPattern.test(r.findRegex || ''), `正则 [${r.scriptName}] 含危险嵌套量词（ReDoS 风险）: ${r.findRegex}`);
}
const secWarnings = [];
const allCodeBlocks = [
  ...scripts.map((s) => ({ src: `脚本:${s.name}`, text: s.content || '' })),
  ...regexes.map((r) => ({ src: `正则:${r.scriptName}`, text: r.replaceString || '' })),
];
for (const blk of allCodeBlocks) {
  assert(!/document\.write(?:ln)?\s*\(/i.test(blk.text), `[${blk.src}] 禁止使用 document.write`);
  assert(!/javascript\s*:/i.test(blk.text), `[${blk.src}] 禁止包含 javascript: 伪协议`);
  assert(!/(?:api[_-]?key|access[_-]?token|client[_-]?secret|password)\s*[:=]\s*["'][^"'\r\n]{8,}["']/i.test(blk.text), `[${blk.src}] 疑似硬编码敏感密钥字面量`);
  if (/postMessage\s*\([\s\S]{0,200}?["']\*["']\s*\)/.test(blk.text)) secWarnings.push(`${blk.src}: postMessage 使用 '*' 通配域`);
}
console.log(`  ✅ [7/8] 安全基线与 ReDoS 扫描通过${secWarnings.length ? ` (提示 ${secWarnings.length} 条: ${secWarnings.join('; ')})` : ''}`);

// ── [8/8] 常驻体积与性能预算卡控 ──
const constantWbChars = wb.filter((e) => e.enabled !== false && e.constant).reduce((sum, e) => sum + (e.content || '').length, 0);
const budget = cfg.budget || {};
if (budget.maxConstantWbChars != null) {
  assert(constantWbChars <= budget.maxConstantWbChars, `常驻蓝灯世界书超预算: ${constantWbChars} > ${budget.maxConstantWbChars} 字符`);
}
if (budget.maxTotalCardBytes != null) {
  assert(size <= budget.maxTotalCardBytes, `成品包体积超预算: ${size} > ${budget.maxTotalCardBytes} B`);
}
if (budget.maxGrowthBytes != null && prevSize != null) {
  const delta = size - prevSize;
  assert(delta <= budget.maxGrowthBytes, `版本体积增量超预算: +${delta}B > +${budget.maxGrowthBytes}B`);
}
console.log(`  ✅ [8/8] 性能预算通过 (常驻蓝灯 ${constantWbChars} 字符 | 文件 ${size} B)`);
console.log('🎉 全部 8 项发布校验门禁绿灯通过！\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) runCli();
