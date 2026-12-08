/**
 * 通用发布同步器：先门禁校验 → 导出独立世界书 JSON → 同步 SillyTavern / TauriTavern → 同步发布快照仓并二次校验
 *
 * 用法：
 *   node sync_repos.mjs --png dist/mycard.png --validator validate_card.mjs [--gate-config gate_config.json] [--preset preset.json] [--theme theme.json] [--dist-repo <dir>] [--st-dir <dir>] [--tt-dir <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseCardFile } from './validate_card.mjs';

const args = process.argv.slice(2);
const opt = (k, d = '') => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };

const PNG_PATH = path.resolve(opt('png'));
const VALIDATOR = path.resolve(opt('validator'));
const GATE_CFG = opt('gate-config') ? path.resolve(opt('gate-config')) : '';
const PRESET = opt('preset') ? path.resolve(opt('preset')) : '';
const THEME = opt('theme') ? path.resolve(opt('theme')) : '';
const DIST_REPO = opt('dist-repo') ? path.resolve(opt('dist-repo')) : '';
const ST_DIR = opt('st-dir');
const TT_DIR = opt('tt-dir') || (process.env.APPDATA ? path.join(process.env.APPDATA, 'com.tauritavern.client', 'data', 'default-user') : '');

const runGate = (file) => {
  const cmdArgs = [VALIDATOR, file];
  if (GATE_CFG && fs.existsSync(GATE_CFG)) cmdArgs.push('--config', GATE_CFG);
  execFileSync('node', cmdArgs, { stdio: 'inherit' });
};

function toStandaloneWorldbook(entries) {
  const out = {};
  entries.forEach((e, idx) => {
    const ex = e.extensions || {};
    const uid = typeof e.id === 'number' ? e.id : idx;
    out[String(uid)] = {
      uid, displayIndex: ex.display_index ?? idx, comment: e.comment || e.name || '',
      disable: e.enabled === false, constant: !!e.constant, selective: e.selective !== false,
      key: Array.isArray(e.keys) ? e.keys : [], selectiveLogic: ex.selectiveLogic ?? 0,
      keysecondary: Array.isArray(e.secondary_keys) ? e.secondary_keys : [],
      position: ex.position ?? (e.position === 'before_char' ? 0 : 1),
      role: ex.role ?? 0, depth: ex.depth ?? 4, order: e.insertion_order ?? 100,
      content: e.content || '', probability: ex.probability ?? 100,
      excludeRecursion: !!ex.exclude_recursion, preventRecursion: !!ex.prevent_recursion,
      group: ex.group || '',
    };
  });
  return { entries: out };
}

runGate(PNG_PATH);
const { card } = parseCardFile(PNG_PATH);
const d = card.data || card;
const wbName = d.character_book?.name || `${d.name || 'worldbook'}`;
const wbJson = JSON.stringify(toStandaloneWorldbook(d.character_book?.entries || []), null, 2);

for (const c of [{ label: 'SillyTavern', dir: ST_DIR }, { label: 'TauriTavern', dir: TT_DIR }]) {
  if (!c.dir || !fs.existsSync(c.dir)) continue;
  const copyTo = (sub, src) => {
    if (!src || !fs.existsSync(src)) return;
    const dst = path.join(c.dir, sub, path.basename(src));
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  };
  copyTo('characters', PNG_PATH);
  copyTo('themes', THEME);
  copyTo('OpenAI Settings', PRESET);
  const wbDst = path.join(c.dir, 'worlds', `${wbName}.json`);
  fs.mkdirSync(path.dirname(wbDst), { recursive: true });
  fs.writeFileSync(wbDst, wbJson, 'utf8');
  console.log(`  ✅ 已同步 ${c.label}: 角色卡 / 世界书(${wbName}.json)`);
}

if (DIST_REPO) {
  fs.mkdirSync(DIST_REPO, { recursive: true });
  const snapJson = path.join(DIST_REPO, `${d.name || 'card'}.json`);
  fs.writeFileSync(snapJson, JSON.stringify(card, null, 2), 'utf8');
  fs.copyFileSync(PNG_PATH, path.join(DIST_REPO, path.basename(PNG_PATH)));
  if (PRESET && fs.existsSync(PRESET)) fs.copyFileSync(PRESET, path.join(DIST_REPO, path.basename(PRESET)));
  if (THEME && fs.existsSync(THEME)) fs.copyFileSync(THEME, path.join(DIST_REPO, path.basename(THEME)));
  runGate(snapJson);
  console.log(`  ✅ 已同步并二次校验发布快照: ${snapJson}`);
}
