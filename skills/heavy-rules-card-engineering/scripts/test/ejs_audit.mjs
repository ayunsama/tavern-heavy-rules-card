#!/usr/bin/env node
/**
 * 通用酒馆 EJS 世界书全量编译与多状态审计器（零外部依赖，离线高保真模拟 ST-Prompt-Template）
 *
 * 功能：
 *   1. 支持直接解析角色卡 (.png / .json) 或独立世界书 (.json)
 *   2. 内置零依赖 EJS 编译器，模拟 SillyTavern / ST-Prompt-Template 的 async 执行环境与 getvar/setvar/_ API
 *   3. 自动在「自定义 mock_stat」与「极简空状态（防首回合 undefined 炸裂）」双环境下全量试跑所有含 EJS 条目
 *
 * 用法：
 *   node ejs_audit.mjs <card.png|card.json|worldbook.json> [--stat mock_stat.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCardFile } from '../build/validate_card.mjs';

function parseArgs(argv) {
  const out = { positional: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--') && argv[i + 1]) {
      out[argv[i].slice(2)] = argv[++i];
    } else {
      out.positional.push(argv[i]);
    }
  }
  return out;
}

/** 轻量无依赖 EJS -> async JS 编译器（支持 <% %> / <%_ _%> / <%= %> / <%- %> / <%# %>） */
function compileEjs(content) {
  const segs = [];
  const codes = [];
  const re = /<%([-_=#]?)([\s\S]*?)[-_]?%>/g;
  let last = 0;
  let m;
  while ((m = re.exec(content))) {
    segs.push(content.slice(last, m.index));
    codes.push([m[1], m[2]]);
    last = re.lastIndex;
  }
  segs.push(content.slice(last));

  let js = '';
  for (let i = 0; i < segs.length; i++) {
    if (segs[i]) js += `out.push(${JSON.stringify(segs[i])});\n`;
    if (i < codes.length) {
      const [flag, raw] = codes[i];
      if (flag === '#') continue;
      if (flag === '=' || flag === '-') {
        js += `out.push(String((${raw.trim()}) ?? ''));\n`;
      } else {
        js += `${raw}\n`;
      }
    }
  }
  return js;
}

/** 构造模拟酒馆 ST-Prompt-Template 的全局上下文环境 */
function makeMockEnv(stat, chatVars = {}) {
  const writes = [];
  const noop = () => {};
  const miniLodash = {
    get: (obj, p, def) => {
      const parts = Array.isArray(p) ? p : String(p).replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
      let cur = obj;
      for (const k of parts) {
        if (cur == null || typeof cur !== 'object') return def;
        cur = cur[k];
      }
      return cur === undefined ? def : cur;
    },
    has: (obj, p) => miniLodash.get(obj, p, Symbol.for('miss')) !== Symbol.for('miss'),
    isEmpty: (v) => v == null || (Array.isArray(v) || typeof v === 'string' ? v.length === 0 : typeof v === 'object' ? Object.keys(v).length === 0 : false),
    clamp: (n, min, max) => Math.min(max, Math.max(min, Number(n) || 0)),
  };

  function getvar(key, opts) {
    // 兼容两种传参：getvar('stat_data.x', { defaults: 'a' }) 或 getvar('stat_data.x', 'a')
    const def = opts && typeof opts === 'object' && 'defaults' in opts ? opts.defaults : opts;
    if (key == null) return stat;
    const k = String(key);
    if (k === 'stat_data') return stat;
    if (k.startsWith('stat_data.')) {
      return miniLodash.get(stat, k.slice('stat_data.'.length), def);
    }
    if (k in chatVars) return chatVars[k];
    return def;
  }

  return {
    _: miniLodash,
    stat_data: stat,
    getvar,
    getLocalVar: getvar,
    getGlobalVar: getvar,
    getMessageVar: getvar,
    setvar: (k, v) => writes.push(['setvar', k, v]),
    setLocalVar: noop,
    setGlobalVar: noop,
    incvar: noop,
    decvar: noop,
    delvar: noop,
    patchVariables: noop,
    getChatMessages: () => [],
    getWorldInfoData: () => [],
    parseJSON: (s) => { try { return JSON.parse(s); } catch { return null; } },
    SillyTavern: { getContext: () => ({}), getCurrentChatId: () => 'ejs-audit' },
    console: { log: noop, warn: noop, error: noop },
    writes,
  };
}

function loadEntries(targetPath) {
  const ext = path.extname(targetPath).toLowerCase();
  if (ext === '.png') {
    const { card } = parseCardFile(targetPath);
    const d = card.data || card;
    return d.character_book?.entries || [];
  }
  const raw = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
  // 兼容角色卡 JSON 与独立世界书 JSON ({ entries: { "0": {...} } } 或数组)
  if (raw.data?.character_book?.entries) return raw.data.character_book.entries;
  if (raw.character_book?.entries) return raw.character_book.entries;
  if (Array.isArray(raw.entries)) return raw.entries;
  if (raw.entries && typeof raw.entries === 'object') return Object.values(raw.entries);
  throw new Error('无法识别的输入格式，请提供角色卡 PNG/JSON 或世界书 JSON');
}

async function runAuditOnEntries(entries, label, statObj) {
  const ejsEntries = entries.filter((e) => (e.enabled !== false && e.disable !== true) && (e.content || '').includes('<%'));
  const failures = [];
  for (const e of ejsEntries) {
    const name = e.comment || e.name || `uid:${e.id ?? e.uid ?? '?'}`;
    const out = [];
    const env = makeMockEnv(structuredClone(statObj));
    const print = (...a) => out.push(a.join(' '));
    try {
      const js = compileEjs(e.content);
      const keys = Object.keys(env);
      const fn = new Function(...keys, 'print', 'out', `return (async () => {\n${js}\n})();`);
      await fn(...keys.map((k) => env[k]), print, out);
    } catch (err) {
      failures.push({ name, error: err.message });
    }
  }
  if (failures.length) {
    console.error(`❌ [${label}] ${failures.length}/${ejsEntries.length} 条 EJS 词条执行报错:`);
    for (const f of failures) console.error(`   - [${f.name}]: ${f.error}`);
    return false;
  }
  console.log(`  ✅ [${label}] 全部 ${ejsEntries.length} 条启用 EJS 词条编译并试跑通过`);
  return true;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const target = args.positional[0];
  if (!target) {
    console.error('用法: node ejs_audit.mjs <card.png|card.json|worldbook.json> [--stat mock_stat.json]');
    process.exit(2);
  }
  const entries = loadEntries(path.resolve(target));
  const mockStat = args.stat && fs.existsSync(args.stat)
    ? JSON.parse(fs.readFileSync(path.resolve(args.stat), 'utf8'))
    : { 世界状态: { 当前纪元: '主线', 天数: 1 }, 主角: { 等级: 1 } };

  console.log(`\n🧪 [酒馆 EJS 全量审计] 目标: ${path.resolve(target)} (共 ${entries.length} 条)`);
  const okMock = await runAuditOnEntries(entries, 'Mock 完整存档环境', mockStat);
  const okEmpty = await runAuditOnEntries(entries, '空 stat_data 容错环境', {});
  if (!okMock || !okEmpty) process.exit(1);
  console.log('🎉 EJS 多状态全量审计绿灯通过！\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) main();
