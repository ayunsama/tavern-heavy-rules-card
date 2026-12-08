/**
 * 数据驱动蒙特卡洛战斗模拟器（直接挂载 rules_engine.js，与线上结算同一套规则）
 *
 * 用法：
 *   node battle_sim.mjs --config example_duel.json --runs 500 [--seed 1] [--json]
 *
 * 配置格式见 example_duel.json。要点：
 *   - 单位名必须互不为前缀（引擎按前缀模糊匹配角色名）；
 *   - 每个单位有若干 attacks：{ name, attr, hit, dice, cost:{MP,SP}, aoe, crit }，
 *     模拟器每回合选「买得起且期望伤害最高」的攻击；
 *   - targetPolicy：lowestHp（默认，集火残血）/ first / highestHp；
 *   - 所有骰点走 rules_engine 的 @init/@roll/@cost/@dmg，因此改规则会同时改变模拟结果。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const { createEngine } = require(path.join(HERE, '..', 'engine', 'rules_engine.js'));

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const configPath = opt('config', path.join(HERE, 'example_duel.json'));
const RUNS = parseInt(opt('runs', '500'), 10);
const SEED0 = parseInt(opt('seed', '1'), 10);
const AS_JSON = argv.includes('--json');
const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const engine = createEngine(cfg.engine || {});

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const diceAvg = (expr) => {
  let sum = 0;
  const m = String(expr).replace(/\s+/g, '');
  const dice = [...m.matchAll(/(\d+)d(\d+)/gi)].reduce((s, x) => s + (+x[1]) * ((+x[2] + 1) / 2), 0);
  const flat = [...m.replace(/(\d+)d(\d+)/gi, '').matchAll(/[+-]\d+/g)].reduce((s, x) => s + parseInt(x[0], 10), 0);
  sum = dice + flat;
  return sum;
};

// 名称前缀冲突检查
const allNames = [...cfg.sideA, ...cfg.sideB].map((u) => u.name);
for (const a of allNames) for (const b of allNames) if (a !== b && (a.startsWith(b))) throw new Error(`单位名「${a}」以「${b}」开头，会被引擎前缀匹配串号，请改名`);

function buildSd() {
  const sd = { 主角: { 基础信息: { 姓名: '__无主角__' }, 基础状态: { HP: { 当前: 1, 最大: 1 } } }, 同伴: {} };
  for (const u of [...cfg.sideA, ...cfg.sideB]) {
    sd.同伴[u.name] = {
      等阶: u.等阶 || '普通',
      防御值: u.防御值 ?? 10,
      基础属性: Object.assign({ 力量: 10, 敏捷: 10, 体质: 10, 智力: 10, 感知: 10, 魅力: 10 }, u.基础属性 || {}),
      基础状态: {
        HP: { 当前: u.HP, 最大: u.HP },
        MP: { 当前: u.MP || 0, 最大: u.MP || 0 },
        SP: { 当前: u.SP || 0, 最大: u.SP || 0 },
      },
    };
  }
  return sd;
}

function simulate(seed) {
  const rng = mulberry32(seed);
  const sd = buildSd();
  const hp = (n) => sd.同伴[n].基础状态.HP.当前;
  const alive = (side) => side.filter((u) => hp(u.name) > 0);
  const ev = (txt) => engine.rewriteMessage(sd, txt, { rng });
  // 先攻
  const initTxt = [...cfg.sideA, ...cfg.sideB].map((u) => `${u.name}=@init(${u.name}, 加值=${u.init || 0})`).join('\n');
  const initEv = ev(initTxt).events.filter((e) => e.type === 'init');
  const order = [...cfg.sideA.map((u) => ({ u, side: 'A' })), ...cfg.sideB.map((u) => ({ u, side: 'B' }))]
    .map((x) => ({ ...x, init: initEv.find((e) => e.actor === x.u.name).total }))
    .sort((a, b) => b.init - a.init);
  let round = 0;
  const maxRounds = cfg.maxRounds || 30;
  while (round < maxRounds && alive(cfg.sideA).length && alive(cfg.sideB).length) {
    round++;
    for (const { u, side } of order) {
      if (hp(u.name) <= 0) continue;
      const foes = alive(side === 'A' ? cfg.sideB : cfg.sideA);
      if (!foes.length) break;
      const bar = sd.同伴[u.name].基础状态;
      const usable = (u.attacks || []).filter((a) => (a.cost?.MP || 0) <= bar.MP.当前 && (a.cost?.SP || 0) <= bar.SP.当前);
      if (!usable.length) continue;
      const atk = usable.sort((a, b) => diceAvg(b.dice) - diceAvg(a.dice))[0];
      const pol = cfg.targetPolicy || 'lowestHp';
      const sorted = [...foes].sort((a, b) => pol === 'first' ? 0 : pol === 'highestHp' ? hp(b.name) - hp(a.name) : hp(a.name) - hp(b.name));
      const targets = atk.aoe ? sorted.slice(0, atk.aoe) : [sorted[0]];
      if (atk.cost) ev(`@cost(${u.name}, MP=${atk.cost.MP || 0}, SP=${atk.cost.SP || 0})`);
      for (const t of targets) {
        const def = sd.同伴[t.name].防御值;
        const hits = atk.hits || 1;
        for (let k = 0; k < hits && hp(t.name) > 0; k++) {
          if (atk.auto) { ev(`@dmg(${u.name}, ${t.name}, ${atk.dice})`); continue; }
          const r = ev(`@roll(${u.name}, ${atk.attr || '力量'}, DC=${def}, 加值=${atk.hit || 0})`).events[0];
          if (r.outcome === '成功' || r.outcome === '大成功') ev(`@dmg(${u.name}, ${t.name}, ${atk.dice}, 暴击=${r.d20 >= (atk.critMin || 20)})`);
        }
      }
    }
  }
  const aAlive = alive(cfg.sideA).length;
  const bAlive = alive(cfg.sideB).length;
  return { winner: aAlive && !bAlive ? 'A' : bAlive && !aAlive ? 'B' : 'draw', rounds: round, aAlive, bAlive };
}

const t0 = Date.now();
const stat = { A: 0, B: 0, draw: 0, rounds: 0, aSurv: 0, bSurv: 0 };
for (let i = 0; i < RUNS; i++) {
  const r = simulate(SEED0 + i * 7919);
  stat[r.winner]++; stat.rounds += r.rounds;
  if (r.winner === 'A') stat.aSurv += r.aAlive;
  if (r.winner === 'B') stat.bSurv += r.bAlive;
}
const out = {
  name: cfg.name, runs: RUNS, ms: Date.now() - t0,
  A胜率: +(stat.A / RUNS * 100).toFixed(1), B胜率: +(stat.B / RUNS * 100).toFixed(1), 平局率: +(stat.draw / RUNS * 100).toFixed(1),
  平均回合: +(stat.rounds / RUNS).toFixed(2),
  A胜场平均存活: stat.A ? +(stat.aSurv / stat.A).toFixed(2) : 0,
  B胜场平均存活: stat.B ? +(stat.bSurv / stat.B).toFixed(2) : 0,
};
if (AS_JSON) console.log(JSON.stringify(out, null, 2));
else {
  console.log(`\n=== [${out.name}] ${RUNS} 局 · ${out.ms}ms ===`);
  console.log(`A 方胜率 ${out.A胜率}% | B 方胜率 ${out.B胜率}% | 平局 ${out.平局率}%`);
  console.log(`平均回合 ${out.平均回合} | A 胜场平均存活 ${out.A胜场平均存活} | B 胜场平均存活 ${out.B胜场平均存活}`);
}
