#!/usr/bin/env node
/**
 * 通用 RPG 角色卡 · 老卡体检与逆向拆包接手工具（零依赖）
 *
 * 用法：
 *   1. 只读体检（盘点开场白、世界书蓝绿灯、正则、脚本与体积分布）：
 *      node unpack_card.mjs --inspect <card.png|card.json>
 *   2. 逆向拆包接手为完整源码工程（可直接接续开发与打包）：
 *      node unpack_card.mjs --unpack <card.png|card.json> --out <目标目录>
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCardFile } from './build/validate_card.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(__dirname, '..');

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

function safeName(raw, fallback = 'item') {
  const s = String(raw || fallback).replace(/[\\/:*?"<>|\r\n]+/g, '_').trim();
  return (s || fallback).slice(0, 64);
}

/** 从带 tEXt 元数据的 PNG 中剔除 chara/ccv3 块，还原干净底图 */
function stripCardTextChunks(pngBuf) {
  const sig = pngBuf.subarray(0, 8);
  const chunks = [sig];
  let pos = 8;
  while (pos + 8 <= pngBuf.length) {
    const len = pngBuf.readUInt32BE(pos);
    const type = pngBuf.subarray(pos + 4, pos + 8).toString('ascii');
    const total = 12 + len;
    if (pos + total > pngBuf.length) break;
    const raw = pngBuf.subarray(pos, pos + total);
    if (type === 'tEXt') {
      const data = pngBuf.subarray(pos + 8, pos + 8 + len);
      const sep = data.indexOf(0);
      const key = sep >= 0 ? data.subarray(0, sep).toString('latin1') : '';
      if (key === 'chara' || key === 'ccv3') {
        pos += total;
        continue;
      }
    }
    chunks.push(raw);
    pos += total;
  }
  return Buffer.concat(chunks);
}

function summarizeCard(targetPath) {
  const { isPng, size, card } = parseCardFile(targetPath);
  const d = card.data || card;
  const wb = d.character_book?.entries || [];
  const rx = d.extensions?.regex_scripts || [];
  const sc = d.extensions?.tavern_helper?.scripts || [];
  const alt = Array.isArray(d.alternate_greetings) ? d.alternate_greetings : [];

  const blueWb = wb.filter((e) => e.enabled !== false && e.constant);
  const greenWb = wb.filter((e) => e.enabled !== false && !e.constant);
  const disabledWb = wb.filter((e) => e.enabled === false);
  const constantChars = blueWb.reduce((sum, e) => sum + (e.content || '').length, 0);

  return {
    isPng, size, card, d, wb, rx, sc, alt,
    metrics: {
      name: d.name || card.name || '未命名角色卡',
      spec: card.spec || 'chara_card_v2',
      greetings: 1 + alt.length,
      wbTotal: wb.length,
      wbBlue: blueWb.length,
      wbGreen: greenWb.length,
      wbDisabled: disabledWb.length,
      constantChars,
      rxTotal: rx.length,
      rxDisabled: rx.filter((r) => r.disabled).length,
      scTotal: sc.length,
      scDisabled: sc.filter((s) => s.enabled === false).length,
    },
  };
}

function cmdInspect(targetPath) {
  const info = summarizeCard(path.resolve(targetPath));
  const m = info.metrics;
  console.log(`\n🔎 [老卡只读体检] ${m.name} (${info.isPng ? 'PNG' : 'JSON'} · ${info.size} B)`);
  console.log(`  - 规范版本: ${m.spec} | 开场白数量: ${m.greetings} 个`);
  console.log(`  - 世界书条目: 共 ${m.wbTotal} 条（🔵常驻蓝灯 ${m.wbBlue} 条 / 🟢关键词绿灯 ${m.wbGreen} 条 / 已关闭 ${m.wbDisabled} 条）`);
  console.log(`  - 常驻蓝灯体积: ${m.constantChars} 字符`);
  console.log(`  - 正则脚本: 共 ${m.rxTotal} 条（禁用 ${m.rxDisabled} 条）`);
  console.log(`  - 酒馆助手脚本: 共 ${m.scTotal} 条（禁用 ${m.scDisabled} 条）`);

  const topWb = [...info.wb]
    .sort((a, b) => (b.content || '').length - (a.content || '').length)
    .slice(0, 5);
  if (topWb.length) {
    console.log('  - 体积 Top 5 世界书词条:');
    for (const e of topWb) {
      const flag = e.enabled === false ? '关' : (e.constant ? '蓝' : '绿');
      console.log(`      [${flag}] ${e.comment || e.name || '未命名'} (${(e.content || '').length} 字符)`);
    }
  }
  console.log('');
}

function copyFile(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

function cmdUnpack(targetPath, outDir) {
  const absTarget = path.resolve(targetPath);
  const absOut = path.resolve(outDir);
  const info = summarizeCard(absTarget);
  const m = info.metrics;

  fs.mkdirSync(path.join(absOut, 'src/worldbook'), { recursive: true });
  fs.mkdirSync(path.join(absOut, 'src/regex'), { recursive: true });
  fs.mkdirSync(path.join(absOut, 'src/scripts'), { recursive: true });
  fs.mkdirSync(path.join(absOut, 'dist'), { recursive: true });

  // 1. 导出基础卡包 JSON 与封面图
  fs.writeFileSync(path.join(absOut, 'src/card_bundle.json'), JSON.stringify(info.card, null, 2), 'utf8');
  if (info.isPng) {
    const cleanPng = stripCardTextChunks(fs.readFileSync(absTarget));
    fs.writeFileSync(path.join(absOut, 'src/cover.png'), cleanPng);
  }

  // 2. 拆解可读世界书 / 正则 / 脚本快照便于二创审阅
  info.wb.forEach((e, idx) => {
    const fname = `${String(idx + 1).padStart(3, '0')}_${safeName(e.comment || e.name, `entry_${idx}`)}.md`;
    fs.writeFileSync(path.join(absOut, 'src/worldbook', fname), e.content || '', 'utf8');
  });
  info.rx.forEach((r, idx) => {
    const base = `${String(idx + 1).padStart(2, '0')}_${safeName(r.scriptName, `regex_${idx}`)}`;
    fs.writeFileSync(path.join(absOut, 'src/regex', `${base}.json`), JSON.stringify(r, null, 2), 'utf8');
    if (r.replaceString) {
      fs.writeFileSync(path.join(absOut, 'src/regex', `${base}.html`), r.replaceString, 'utf8');
    }
  });
  info.sc.forEach((s, idx) => {
    const fname = `${String(idx + 1).padStart(2, '0')}_${safeName(s.name, `script_${idx}`)}.js`;
    fs.writeFileSync(path.join(absOut, 'src/scripts', fname), s.content || '', 'utf8');
  });

  // 3. 挂载完整工程工具链
  for (const rel of [
    'scripts/engine/rules_engine.js',
    'scripts/engine/selftest.mjs',
    'scripts/sim/battle_sim.mjs',
    'scripts/sim/example_duel.json',
    'scripts/build/validate_card.mjs',
    'scripts/build/pack_png.py',
    'scripts/build/sync_repos.mjs',
    'scripts/build/regex_builder.mjs',
    'scripts/build/kit_manager.mjs',
    'scripts/test/ejs_audit.mjs',
    'scripts/test/render_pipeline_test.mjs',
  ]) {
    const srcFile = path.join(SKILL_ROOT, rel);
    if (fs.existsSync(srcFile)) copyFile(srcFile, path.join(absOut, rel));
  }
  copyFile(path.join(SKILL_ROOT, 'assets/templates/mock_stat.json'), path.join(absOut, 'src/mock_stat.json'));

  const gateCfg = {
    requiredScripts: info.sc.filter((s) => s.enabled !== false).map((s) => s.name),
    requiredRegexes: info.rx.filter((r) => !r.disabled).map((r) => r.scriptName),
    strictScriptSchema: false,
    budget: {
      maxConstantWbChars: Math.max(20000, Math.round(m.constantChars * 1.25)),
    },
  };
  fs.writeFileSync(path.join(absOut, 'scripts/build/gate_config.json'), JSON.stringify(gateCfg, null, 2), 'utf8');

  const pkg = {
    name: safeName(m.name, 'unpacked-card').toLowerCase(),
    version: '1.0.0',
    private: true,
    scripts: {
      test: 'node scripts/engine/selftest.mjs',
      'audit-ejs': 'node scripts/test/ejs_audit.mjs src/card_bundle.json --stat src/mock_stat.json',
      'test-render': 'node scripts/test/render_pipeline_test.mjs src/card_bundle.json',
      validate: 'node scripts/build/validate_card.mjs src/card_bundle.json --config scripts/build/gate_config.json',
      pack: `python scripts/build/pack_png.py --input src/card_bundle.json --base-png src/cover.png --out-png "dist/${safeName(m.name)}.png" --out-json "dist/${safeName(m.name)}.json" --validator scripts/build/validate_card.mjs --gate-config scripts/build/gate_config.json`,
    },
  };
  fs.writeFileSync(path.join(absOut, 'package.json'), JSON.stringify(pkg, null, 2), 'utf8');

  console.log(`✅ 已成功拆包老卡 [${m.name}] -> ${absOut}`);
  console.log(`   世界书 ${m.wbTotal} 条 | 正则 ${m.rxTotal} 条 | 脚本 ${m.scTotal} 个${info.isPng ? ' | 已提取纯净底图 cover.png' : ''}`);
}

const args = parseArgs(process.argv.slice(2));
if (args.inspect) cmdInspect(args.inspect);
else if (args.unpack) cmdUnpack(args.unpack, args.out || './unpacked_card');
else {
  console.log('用法:\n  node unpack_card.mjs --inspect <card.png|card.json>\n  node unpack_card.mjs --unpack <card.png|card.json> --out <目标目录>');
}
