#!/usr/bin/env node
/**
 * 重规则工程卡项目脚手架（零依赖）
 * 用法：node scaffold.mjs --name <角色卡名称> --out <目标目录>
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[k] = true;
      } else {
        args[k] = next;
        i++;
      }
    }
  }
  return args;
}

// 计算 CRC32（用于生成合法基础 PNG 封面）
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let j = 0; j < 8; j++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function createSolidPng(width = 64, height = 64, rgb = [28, 32, 44]) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowSize = 1 + width * 3;
  const raw = Buffer.alloc(rowSize * height);
  for (let y = 0; y < height; y++) {
    const off = y * rowSize;
    raw[off] = 0; // filter none
    for (let x = 0; x < width; x++) {
      raw[off + 1 + x * 3] = rgb[0];
      raw[off + 2 + x * 3] = rgb[1];
      raw[off + 3 + x * 3] = rgb[2];
    }
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function copyFile(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const cardName = String(args.name || '未命名重规则卡').trim();
  const outDir = path.resolve(args.out || path.join(process.cwd(), cardName));

  fs.mkdirSync(outDir, { recursive: true });

  // 1. 复制工程工具链（保持与 Skill 一致的 scripts/{engine,sim,build} 结构）
  copyFile(path.join(SKILL_ROOT, 'scripts/engine/rules_engine.js'), path.join(outDir, 'scripts/engine/rules_engine.js'));
  copyFile(path.join(SKILL_ROOT, 'scripts/engine/selftest.mjs'), path.join(outDir, 'scripts/engine/selftest.mjs'));
  copyFile(path.join(SKILL_ROOT, 'scripts/sim/battle_sim.mjs'), path.join(outDir, 'scripts/sim/battle_sim.mjs'));
  copyFile(path.join(SKILL_ROOT, 'scripts/sim/example_duel.json'), path.join(outDir, 'scripts/sim/example_duel.json'));
  copyFile(path.join(SKILL_ROOT, 'scripts/build/regex_builder.mjs'), path.join(outDir, 'scripts/build/regex_builder.mjs'));
  copyFile(path.join(SKILL_ROOT, 'scripts/build/kit_manager.mjs'), path.join(outDir, 'scripts/build/kit_manager.mjs'));
  copyFile(path.join(SKILL_ROOT, 'scripts/build/validate_card.mjs'), path.join(outDir, 'scripts/build/validate_card.mjs'));
  copyFile(path.join(SKILL_ROOT, 'scripts/build/pack_png.py'), path.join(outDir, 'scripts/build/pack_png.py'));
  copyFile(path.join(SKILL_ROOT, 'scripts/build/sync_repos.mjs'), path.join(outDir, 'scripts/build/sync_repos.mjs'));
  copyFile(path.join(SKILL_ROOT, 'scripts/test/ejs_audit.mjs'), path.join(outDir, 'scripts/test/ejs_audit.mjs'));
  copyFile(path.join(SKILL_ROOT, 'scripts/test/render_pipeline_test.mjs'), path.join(outDir, 'scripts/test/render_pipeline_test.mjs'));

  // 2. 复制标准模板
  copyFile(path.join(SKILL_ROOT, 'assets/templates/gate_config.json'), path.join(outDir, 'scripts/build/gate_config.json'));
  copyFile(path.join(SKILL_ROOT, 'assets/templates/mvu_bundle_import.js'), path.join(outDir, 'src/mvu_bundle_import.js'));
  copyFile(path.join(SKILL_ROOT, 'assets/templates/mvu_schema.js'), path.join(outDir, 'src/mvu_schema.js'));
  copyFile(path.join(SKILL_ROOT, 'assets/templates/worldbook_mvu_rules_and_format.yaml'), path.join(outDir, 'src/worldbook_mvu_rules_and_format.yaml'));
  copyFile(path.join(SKILL_ROOT, 'assets/templates/worldbook_mvu_var_list.ejs.yaml'), path.join(outDir, 'src/worldbook_mvu_var_list.ejs.yaml'));
  copyFile(path.join(SKILL_ROOT, 'assets/templates/worldbook_protocols.yaml'), path.join(outDir, 'src/worldbook_protocols.yaml'));
  copyFile(path.join(SKILL_ROOT, 'assets/templates/worldbook_ejs_era.yaml'), path.join(outDir, 'src/worldbook_ejs_era.yaml'));
  copyFile(path.join(SKILL_ROOT, 'assets/templates/worldbook_mechanic_boss.yaml'), path.join(outDir, 'src/worldbook_mechanic_boss.yaml'));
  copyFile(path.join(SKILL_ROOT, 'assets/templates/preset_companion_skeleton.json'), path.join(outDir, 'src/preset_companion_skeleton.json'));
  copyFile(path.join(SKILL_ROOT, 'assets/templates/mock_stat.json'), path.join(outDir, 'src/mock_stat.json'));
  const rxTplDir = path.join(SKILL_ROOT, 'assets/templates/regex');
  for (const f of fs.readdirSync(rxTplDir)) {
    copyFile(path.join(rxTplDir, f), path.join(outDir, 'src/regex', f));
  }

  const mvuImportCode = fs.readFileSync(path.join(SKILL_ROOT, 'assets/templates/mvu_bundle_import.js'), 'utf8');
  const loaderCode = fs.readFileSync(path.join(SKILL_ROOT, 'assets/templates/loader_script.js'), 'utf8');
  const regexHtml = fs.readFileSync(path.join(SKILL_ROOT, 'assets/templates/regex_actor_panel.html'), 'utf8');

  // 3. 生成默认封面 PNG
  fs.mkdirSync(path.join(outDir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(outDir, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(outDir, 'src/cover.png'), createSolidPng());

  // 4. 生成可直接打包与校验的初始卡片 JSON（V2+V3 兼容结构）
  const cardBundle = {
    spec: 'chara_card_v3',
    spec_version: '3.0',
    name: cardName,
    description: `${cardName} —— 基于重规则工程脚手架构建。`,
    first_mes: `<content>\n欢迎来到【${cardName}】。\n</content>`,
    data: {
      name: cardName,
      description: `${cardName} —— 基于重规则工程脚手架构建。`,
      first_mes: `<content>\n欢迎来到【${cardName}】。\n</content>`,
      character_book: {
        name: `${cardName}·世界书`,
        entries: [
          {
            id: 1,
            comment: '[战斗回合协议]',
            enabled: true,
            constant: true,
            keys: [],
            position: 'before_char',
            insertion_order: 100,
            content: '必须使用 @init/@roll/@cost/@dmg/@heal 宏指令结算，严禁私自口算。',
          },
          {
            id: 2,
            comment: '纪元触发器',
            enabled: true,
            constant: true,
            keys: [],
            position: 'before_char',
            insertion_order: 90,
            content: '<% const era = getvar("stat_data.世界状态.当前纪元", "主线"); %>当前纪元：<%= era %>',
          },
          {
            id: 3,
            comment: '变量列表',
            enabled: true,
            constant: true,
            keys: [],
            position: 'after_char',
            insertion_order: 100,
            extensions: { position: 4, depth: 0, role: 0 },
            content: '<%_ const sd = getvar("stat_data", { defaults: {} }) || {}; const h = sd.主角 || {}; const w = sd.世界状态 || {}; _%>\n<当前状态变量>\n世界: 纪元=<%= w.当前纪元 || "主线" %> | 天数=第<%= w.天数 ?? 1 %>天 | 地点=<%= w.地点 || "未知" %>\n主角: LV.<%= h.等级 ?? 1 %>(<%= h.位阶 || "见习" %>) | HP=<%= h.生命?.当前 ?? 0 %>/<%= h.生命?.上限 ?? 0 %> | MP=<%= h.法力?.当前 ?? 0 %>/<%= h.法力?.上限 ?? 0 %>\n</当前状态变量>',
          },
        ],
      },
      extensions: {
        tavern_helper: {
          scripts: [
            {
              type: 'script',
              enabled: true,
              name: 'MVU 核心变量框架',
              id: crypto.randomUUID(),
              content: mvuImportCode,
              info: '官方 MagVarUpdate (MVU) 核心框架导入脚本',
              button: {
                enabled: false,
                buttons: [],
              },
              data: {},
              export_with: {
                data: true,
                button: true,
              },
            },
            {
              type: 'script',
              enabled: true,
              name: '规则引擎与远端加载器',
              id: crypto.randomUUID(),
              content: loaderCode,
              info: '重规则确定性规则引擎与远端 SHA 锁定加载器',
              button: {
                enabled: false,
                buttons: [],
              },
              data: {},
              export_with: {
                data: true,
                button: true,
              },
            },
          ],
          variables: {},
        },
        regex_scripts: [
          {
            id: 'bilingual_actor_panel',
            scriptName: '双语行内建档与状态面板',
            findRegex: '/<(enemy_data|npc_data|ally_data|summon_data|contract_data|cluster_data|敌方数据|友军数据|召唤物数据|契约兽数据|集群数据)>([\\s\\S]*?)<\\/\\1>/g',
            replaceString: regexHtml,
            trimStrings: [],
            placement: [2],
            disabled: false,
            markdownOnly: true,
            promptOnly: false,
            runOnEdit: true,
            substituteRegex: 0,
            minDepth: null,
            maxDepth: null,
          },
        ],
      },
    },
  };
  fs.writeFileSync(path.join(outDir, 'src/card_bundle.json'), JSON.stringify(cardBundle, null, 2), 'utf8');

  // 5. 生成 package.json 快捷命令
  const pkg = {
    name: cardName.toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'heavy-rules-card',
    version: '1.0.0',
    private: true,
    scripts: {
      test: 'node scripts/engine/selftest.mjs',
      sim: 'node scripts/sim/battle_sim.mjs --config scripts/sim/example_duel.json --runs 500',
      'build-regex': 'node scripts/build/regex_builder.mjs --build --manifest src/regex/manifest.example.json --out dist/regex_scripts.json --merge src/card_bundle.json',
      'audit-ejs': 'node scripts/test/ejs_audit.mjs src/card_bundle.json --stat src/mock_stat.json',
      'test-render': 'node scripts/test/render_pipeline_test.mjs src/card_bundle.json --preset src/preset_companion_skeleton.json',
      validate: 'node scripts/build/validate_card.mjs src/card_bundle.json --config scripts/build/gate_config.json',
      pack: `python scripts/build/pack_png.py --input src/card_bundle.json --base-png src/cover.png --out-png "dist/${cardName}.png" --out-json "dist/${cardName}.json" --validator scripts/build/validate_card.mjs --gate-config scripts/build/gate_config.json`,
      sync: `node scripts/build/sync_repos.mjs --png "dist/${cardName}.png" --validator scripts/build/validate_card.mjs --gate-config scripts/build/gate_config.json`,
    },
  };
  fs.writeFileSync(path.join(outDir, 'package.json'), JSON.stringify(pkg, null, 2), 'utf8');

  console.log(`✅ 重规则工程卡项目已创建: ${outDir}`);
  console.log('下一步建议运行:');
  console.log(`  cd "${outDir}"`);
  console.log('  npm test && npm run sim && npm run pack');
}

main();
