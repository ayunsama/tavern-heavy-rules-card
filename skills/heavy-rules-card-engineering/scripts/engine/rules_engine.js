/**
 * 重规则卡 · 确定性规则引擎（通用参考实现）
 *
 * 设计要点（与《伊瑟利亚大陆 3.9》的「叙事减负自动化脚本」同构）：
 *   1. AI 只输出宏占位符：@init / @roll / @cost / @dmg / @heal，数值全部由本引擎「真随机」原地回填；
 *   2. 随机数可注入（rng），同一种子必得同一结果 —— 这是离线蒙特卡洛平衡测试的前提；
 *   3. 友方读 stat_data（主角/同伴），敌方/召唤物/临时友军读正文内联建档（中英双语标签），不污染长期存档；
 *   4. 判定结果以真骰强制覆盖（即使 AI 提前瞎写了「成功」），根治「骰子失败却显示成功」；
 *   5. 引擎无任何 DOM / 酒馆依赖，Node 与浏览器均可运行（UMD）。
 *
 * 用法：
 *   const { createEngine } = require('./rules_engine.js');
 *   const engine = createEngine();
 *   const r = engine.rewriteMessage(sd, '| 掷骰: @roll(主角, 力量, DC=15) |', { rng });
 *   r.text    // 回填后的文本
 *   r.events  // 结构化事件数组（供模拟器 / 面板使用，免去正则反解析）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HeavyRulesEngine = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** 位阶表：bonus=检定加值，mult=伤害/治疗倍率。按你的世界观改。 */
  const DEFAULT_RANKS = {
    普通: { bonus: 0, mult: 1.0 },
    超凡: { bonus: 1, mult: 1.2 },
    精英: { bonus: 2, mult: 1.5 },
    史诗: { bonus: 3, mult: 1.8 },
    传说: { bonus: 4, mult: 2.2 },
    神话: { bonus: 5, mult: 2.8 },
  };
  const DEFAULT_STATS = ['力量', '敏捷', '体质', '智力', '感知', '魅力'];
  /** 正文内联建档标签（英文标准 + 中文兜底，前端正则与引擎必须使用同一份清单） */
  const ACTOR_TAGS = [
    'enemy_data', 'npc_data', 'ally_data', 'summon_data', 'contract_data', 'cluster_data',
    '敌方数据', '友军数据', '召唤物数据', '契约兽数据', '集群数据',
  ];
  const ENEMY_TAGS = ['enemy_data', 'cluster_data', '敌方数据', '集群数据'];

  // ───────────────────────── 通用工具 ─────────────────────────
  const clamp = (v, lo, hi) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
  };
  const attrMod = (val) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.floor((n - 10) / 2) : 0;
  };

  /** 括号平衡扫描替换：支持 @dmg((2d10+6)*1.8-3) 这类任意层嵌套 */
  function replaceBalancedCall(input, macro, replacer) {
    const src = String(input || '');
    const prefix = '@' + macro + '(';
    const lower = src.toLowerCase();
    let out = '';
    let pos = 0;
    while (pos < src.length) {
      const idx = lower.indexOf(prefix.toLowerCase(), pos);
      if (idx === -1) { out += src.slice(pos); break; }
      out += src.slice(pos, idx);
      let depth = 1;
      let i = idx + prefix.length;
      while (i < src.length && depth > 0) {
        const ch = src[i];
        if (ch === '(' || ch === '（') depth++;
        else if (ch === ')' || ch === '）') depth--;
        i++;
      }
      if (depth !== 0) { out += src.slice(idx, idx + prefix.length); pos = idx + prefix.length; continue; }
      out += replacer(src.slice(idx + prefix.length, i - 1), out, idx);
      pos = i;
    }
    return out;
  }

  /** 顶层逗号拆参（括号内逗号不拆），key=value 进 named，其余进 positional */
  function parseCallArgs(argStr) {
    const raw = String(argStr || '');
    const parts = [];
    let cur = '';
    let depth = 0;
    for (const ch of raw) {
      if (ch === '(' || ch === '（') { depth++; cur += ch; }
      else if (ch === ')' || ch === '）') { depth = Math.max(0, depth - 1); cur += ch; }
      else if ((ch === ',' || ch === '，') && depth === 0) { if (cur.trim()) parts.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    if (cur.trim()) parts.push(cur.trim());
    const positional = [];
    const named = {};
    for (const p of parts) {
      const kv = p.match(/^([\u4e00-\u9fa5A-Za-z0-9_]+)\s*[:=]\s*(.+)$/);
      if (kv) named[kv[1]] = kv[2].replace(/^['"]|['"]$/g, '');
      else positional.push(p.replace(/^['"]|['"]$/g, ''));
    }
    return { positional, named };
  }

  /** 安全递归下降算术求值（禁止 eval） */
  function evalMathExpr(expr) {
    const s = String(expr || '').replace(/\s+/g, '');
    let p = 0;
    function addSub() {
      let l = mulDiv();
      while (p < s.length && (s[p] === '+' || s[p] === '-')) { const op = s[p++]; const r = mulDiv(); l = op === '+' ? l + r : l - r; }
      return l;
    }
    function mulDiv() {
      let l = unary();
      while (p < s.length && (s[p] === '*' || s[p] === '/')) { const op = s[p++]; const r = unary(); l = op === '*' ? l * r : (r === 0 ? l : l / r); }
      return l;
    }
    function unary() {
      if (s[p] === '+') { p++; return unary(); }
      if (s[p] === '-') { p++; return -unary(); }
      return primary();
    }
    function primary() {
      if (s[p] === '(') { p++; const v = addSub(); if (s[p] === ')') p++; return v; }
      const start = p;
      while (p < s.length && ((s[p] >= '0' && s[p] <= '9') || s[p] === '.')) p++;
      return p === start ? NaN : parseFloat(s.slice(start, p));
    }
    const v = addSub();
    return Number.isFinite(v) ? v : NaN;
  }

  /** 通用骰式：3d10+6 / ((2d10+6+1d6)*1.8-3)；暴击时骰数×2 */
  function rollFormula(expr, isCrit, rng) {
    const norm = String(expr || '0')
      .replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[×xX]/g, '*').replace(/[÷]/g, '/')
      .replace(/[－—–]/g, '-').replace(/\s+/g, '');
    let detail = '';
    let math = '';
    let last = 0;
    const re = /(\d+)[dD](\d+)/g;
    let m;
    while ((m = re.exec(norm)) !== null) {
      const seg = norm.slice(last, m.index);
      detail += seg; math += seg;
      const cnt = Math.min(100, Math.max(1, parseInt(m[1], 10)) * (isCrit ? 2 : 1));
      const faces = Math.max(1, parseInt(m[2], 10));
      const rolls = [];
      let sub = 0;
      for (let i = 0; i < cnt; i++) { const r = Math.floor(rng() * faces) + 1; rolls.push(r); sub += r; }
      detail += `${cnt}d${faces}[${rolls.join(',')}]`;
      math += String(sub);
      last = re.lastIndex;
    }
    detail += norm.slice(last); math += norm.slice(last);
    const v = evalMathExpr(math);
    const total = Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
    return { total, rawFloat: v, detail: detail.replace(/\*/g, '×').replace(/\//g, '÷') };
  }

  // ───────────────────────── 引擎工厂 ─────────────────────────
  function createEngine(opts) {
    const o = Object.assign({}, opts);
    const RANKS = o.ranks || DEFAULT_RANKS;
    const STATS = o.statKeys || DEFAULT_STATS;

    const getRankInfo = (s) => {
      const k = String(s || '普通').trim();
      for (const key of Object.keys(RANKS)) if (k.includes(key)) return Object.assign({ name: key }, RANKS[key]);
      const base = Object.keys(RANKS)[0];
      return Object.assign({ name: base }, RANKS[base]);
    };

    /** 解析正文内联建档（敌方/召唤物/临时友军），支持 [字段|值] 与「字段: 值」两种写法 */
    function parseInlineActors(texts) {
      const map = {};
      const list = Array.isArray(texts) ? texts : [texts];
      const tagRe = new RegExp('<(' + ACTOR_TAGS.join('|') + ')>([\\s\\S]*?)<\\/\\1>', 'gi');
      for (const raw of list) {
        const s = String(raw || '');
        let m;
        while ((m = tagRe.exec(s)) !== null) {
          const tag = m[1].toLowerCase();
          const block = m[2];
          const nameM = block.match(/\[(?:名称|姓名)\s*\|\s*([^\]]+)\]/) || block.match(/(?:^|[\n|])\s*(?:名称|姓名|单位)\s*[:：]\s*([^\r\n|\]]+)/);
          if (!nameM) continue;
          const name = nameM[1].trim();
          const rankM = block.match(/\[(?:个体等阶|等阶|位阶)\s*\|\s*([^\]]+)\]/) || block.match(/(?:^|[\n|])\s*(?:个体等阶|等阶|位阶)\s*[:：]\s*([^\r\n|\]]+)/);
          const attrLine = block.match(/\[属性\s*\|([^\]]+)\]/) || block.match(/(?:^|[\n|])\s*属性\s*[:：]\s*([^\r\n\]]+)/);
          const attrSrc = attrLine ? attrLine[1] : block;
          const attrs = {};
          for (const k of STATS) {
            const km = attrSrc.match(new RegExp(k + '\\s*[:：]?\\s*(\\d+)'));
            if (km) attrs[k] = parseInt(km[1], 10);
          }
          const hpM = block.match(/\[HP\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\]/i) || block.match(/HP\s*[:：]?\s*(\d+)\s*\/\s*(\d+)/i);
          map[name] = {
            等阶: rankM ? rankM[1].trim() : '普通',
            基础属性: attrs,
            _inlineHp: hpM ? { 当前: +hpM[1], 最大: +hpM[2] } : null,
            _isInline: true,
            _isEnemy: ENEMY_TAGS.includes(tag),
          };
        }
        // 战况总览行： | 角色: xxx | 位阶: xxx | HP: a/b |
        const rowRe = /\|\s*角色\s*[:：]\s*([^|\r\n]+)\|([^\r\n]+)/g;
        let rm;
        while ((rm = rowRe.exec(s)) !== null) {
          const name = rm[1].trim();
          const rk = rm[2].match(/位阶\s*[:：]\s*([^|\r\n]+)/);
          const hp = rm[2].match(/HP\s*[:：]\s*(\d+)\s*\/\s*(\d+)/i);
          if (!map[name]) map[name] = { 等阶: rk ? rk[1].trim() : '普通', 基础属性: {}, _inlineHp: null, _isInline: true, _isEnemy: false };
          if (hp) map[name]._inlineHp = { 当前: +hp[1], 最大: +hp[2] };
        }
        // 历史楼层已回填的 （目标 HP A→B/Max · 尾标），跨楼层接续残血
        const histRe = /[（(]([^（）()\r\n]+?)\s+HP\s+\d+\s*(?:→|->)\s*(\d+)\s*\/\s*(\d+)(?:\s*[·•・]\s*[^（）()\r\n]+)?[）)]/g;
        let hm;
        while ((hm = histRe.exec(s)) !== null) {
          const name = hm[1].trim();
          if (!map[name]) map[name] = { 等阶: '普通', 基础属性: {}, _inlineHp: null, _isInline: true, _isEnemy: false };
          map[name]._inlineHp = { 当前: +hm[2], 最大: +hm[3] };
        }
      }
      return map;
    }

    const heroName = (sd) => (sd && sd.主角 && sd.主角.基础信息 && sd.主角.基础信息.姓名) || '';
    function getActor(sd, name, inline) {
      const n = String(name || '').trim();
      if (sd) {
        if (!n || n === '主角' || heroName(sd) === n) return sd.主角 || null;
        if (sd.同伴 && sd.同伴[n]) return sd.同伴[n];
        if (sd.同伴) for (const k of Object.keys(sd.同伴)) if (k.startsWith(n) || n.startsWith(k)) return sd.同伴[k];
      }
      if (inline && n) {
        if (inline[n]) return inline[n];
        for (const k of Object.keys(inline)) if (k.startsWith(n) || n.startsWith(k)) return inline[k];
      }
      return null;
    }
    const isAlly = (sd, name, actor) => {
      if (actor && !actor._isInline) return true;
      const n = String(name || '').trim();
      if (!n || !sd) return false;
      if (n === '主角' || heroName(sd) === n) return true;
      return !!(sd.同伴 && Object.keys(sd.同伴).some((k) => k.startsWith(n) || n.startsWith(k)));
    };
    const splitTargets = (raw) => String(raw || '').trim().split(/[、,，;；&+]|(?<=.{2})[与和及](?=.{2})/).map((x) => x.trim()).filter(Boolean);
    const allActors = (sd) => {
      const list = [];
      if (sd && sd.主角) list.push({ name: heroName(sd) || '主角', ref: sd.主角 });
      if (sd && sd.同伴) for (const k of Object.keys(sd.同伴)) list.push({ name: k, ref: sd.同伴[k] });
      return list;
    };

    /** 判定结果回填：以真骰结果强制覆盖（占位符 / AI 瞎写的成功失败一律纠偏） */
    function backfillOutcomes(text, touch) {
      const OUT = '(?:大成功(?:\\(自然20\\))?|大失败(?:\\(自然1\\))?|成功|失败)';
      const PH = '(?:待后台回填|待回填|待判定|待结算|待自动回填|待计算)';
      const placeholderRe = new RegExp('((?:判定结果|最终结果|结果)\\s*[:：]\\s*)(?:[\\[【]?\\s*' + PH + '\\s*[\\]】]?|\\[?\\s*成功\\s*\\/\\s*失败(?:\\s*\\/\\s*大成功(?:\\(自然20\\))?\\s*\\/\\s*大失败(?:\\(自然1\\))?)?\\s*\\]?)(?=\\s*(?:\\||$))', 'g');
      // 强覆盖仅限「判定结果/最终结果」，避免误伤战斗结束块里的「结果: 失败」
      const forceRe = new RegExp('((?:判定结果|最终结果)\\s*[:：]\\s*)[\\[【]?\\s*' + OUT + '\\s*[\\]】]?(?=\\s*(?:\\||$))', 'g');
      const lines = text.split('\n');
      let label = null;
      for (let i = 0; i < lines.length; i++) {
        const rm = lines[i].match(/→\s*【(大成功|大失败|成功|失败)】/);
        if (rm) {
          const raw = rm[1];
          if (raw === '大成功' && /d20\s*\(\s*20\s*\)|自然20/.test(lines[i])) label = '大成功(自然20)';
          else if (raw === '大失败' && /d20\s*\(\s*1\s*\)|自然1/.test(lines[i])) label = '大失败(自然1)';
          else label = raw;
        }
        if (label) {
          const fixed = lines[i].replace(placeholderRe, (_m, pre) => { const out = label; label = null; touch(); return pre + out; });
          let fixed2 = fixed;
          if (label) fixed2 = fixed.replace(forceRe, (_m, pre) => { const out = label; label = null; touch(); return pre + out + ' '; });
          if (fixed2 !== lines[i]) lines[i] = fixed2;
        }
        if (/<\/(?:检定结算|战斗结算|生产结算|战争结算)>/.test(lines[i])) label = null;
      }
      return lines.join('\n');
    }

    /** 主入口：把消息里的宏全部求值并原地改写 */
    function rewriteMessage(sd, rawText, options) {
      const opt = options || {};
      const rng = opt.rng || Math.random;
      let text = String(rawText || '');
      let changed = false;
      const events = [];
      const summary = [];
      const inline = parseInlineActors([...(opt.historyTexts || []), text]);

      // @init(角色, 加值=0, 位阶=可选) → 先攻总值
      text = replaceBalancedCall(text, 'init', (a) => {
        changed = true;
        const { positional, named } = parseCallArgs(a);
        const who = named['角色'] || positional[0] || '主角';
        const extra = parseInt(named['加值'] || positional[1] || '0', 10) || 0;
        const actor = getActor(sd, who, inline);
        const agi = (actor && actor.基础属性 && actor.基础属性['敏捷']) ?? 10;
        const rk = getRankInfo(named['位阶'] || named['等阶'] || positional[2] || (actor && actor.等阶));
        const d20 = Math.floor(rng() * 20) + 1;
        const total = d20 + attrMod(agi) + rk.bonus + extra;
        events.push({ type: 'init', actor: who, d20, total });
        summary.push(`${who}先攻:${total}`);
        return String(total);
      });

      // @roll(角色, 属性, DC=, 加值=, 位阶=, 简洁=)
      text = replaceBalancedCall(text, 'roll', (a, before) => {
        changed = true;
        const { positional, named } = parseCallArgs(a);
        const who = named['角色'] || positional[0] || '主角';
        const stat = named['属性'] || positional[1] || STATS[0];
        const dc = parseInt(named['DC'] || named['难度'] || positional[2] || '12', 10) || 12;
        const extra = parseInt(named['加值'] || positional[3] || '0', 10) || 0;
        const actor = getActor(sd, who, inline);
        const val = (actor && actor.基础属性 && actor.基础属性[stat]) ?? 10;
        const mod = attrMod(val);
        const rk = getRankInfo(named['位阶'] || named['等阶'] || positional[4] || (actor && actor.等阶));
        const d20 = Math.floor(rng() * 20) + 1;
        const total = d20 + mod + rk.bonus + extra;
        const outcome = d20 === 20 ? '大成功' : d20 === 1 ? '大失败' : total >= dc ? '成功' : '失败';
        events.push({ type: 'roll', actor: who, stat, d20, total, dc, outcome });
        summary.push(`${who} ${stat}检定:${total}/${dc}(${outcome})`);
        const brief = /^(true|1|是)$/i.test(String(named['简洁'] || '')) || /豁免/.test(String(before || '').slice(-28));
        if (brief) return `${total}${d20 === 20 ? '(自然20)' : d20 === 1 ? '(自然1)' : ''} vs DC${dc} → 【${outcome}】`;
        return `d20(${d20}) + ${stat}修正(${mod >= 0 ? '+' + mod : mod}) + ${rk.name}位阶(+${rk.bonus})${extra ? ` + 加值(${extra >= 0 ? '+' + extra : extra})` : ''} = ${total} vs DC${dc} → 【${outcome}】`;
      });

      text = backfillOutcomes(text, () => { changed = true; });

      // @cost(角色, HP=, MP=, SP=)
      text = replaceBalancedCall(text, 'cost', (a) => {
        changed = true;
        const { positional, named } = parseCallArgs(a);
        const who = named['角色'] || positional[0] || '主角';
        const actor = getActor(sd, who, inline);
        const out = [];
        for (const k of ['HP', 'MP', 'SP']) {
          const v = parseInt(named[k] || '0', 10) || 0;
          if (!v) continue;
          if (actor && actor.基础状态 && actor.基础状态[k]) {
            const b = actor.基础状态[k];
            const prev = b.当前;
            b.当前 = clamp(b.当前 - v, 0, b.最大);
            out.push(`${k} -${v}（${prev}→${b.当前}/${b.最大}）`);
            events.push({ type: 'cost', actor: who, res: k, amount: v, before: prev, after: b.当前 });
          } else out.push(`${k} -${v}`);
        }
        return out.length ? out.join('，') : '无消耗';
      });

      // @dmg(攻击者, 目标[、目标…], 骰式, 暴击=, 抗性=)  或纯骰式 @dmg(2d6+3)
      text = replaceBalancedCall(text, 'dmg', (a) => {
        changed = true;
        const { positional, named } = parseCallArgs(a);
        if (positional.length === 1 && !Object.keys(named).length && /(?:\d+[dD]\d+|[+\-*/×÷()])/.test(positional[0])) {
          const r = rollFormula(positional[0], false, rng);
          events.push({ type: 'dmg', attacker: null, target: null, amount: r.total });
          return `${r.detail} = 【${r.total} 点伤害】`;
        }
        const atkName = named['攻击者'] || positional[0] || '主角';
        const defName = named['目标'] || positional[1] || '敌方';
        const formula = named['骰式'] || positional[2] || '1d8';
        const crit = /^(true|1|是|暴击)$/i.test(String(named['暴击'] || positional[3] || ''));
        const resist = Number.isFinite(Number(named['抗性'])) ? Number(named['抗性']) : 1;
        const attacker = getActor(sd, atkName, inline);
        const rk = getRankInfo(named['位阶'] || named['等阶'] || positional[5] || (attacker && attacker.等阶));
        const rolled = rollFormula(formula, crit, rng);
        const finalDmg = Math.max(0, Math.round(rolled.total * rk.mult * resist));
        const tags = [];
        for (const t of splitTargets(defName).length ? splitTargets(defName) : [defName]) {
          const def = getActor(sd, t, inline);
          const ally = isAlly(sd, t, def);
          const bar = def && !def._isInline && def.基础状态 && def.基础状态.HP ? def.基础状态.HP : def && def._inlineHp ? def._inlineHp : null;
          if (!bar) continue;
          const prev = bar.当前;
          bar.当前 = clamp(bar.当前 - finalDmg, 0, bar.最大);
          let tail = '';
          if (bar.当前 <= 0) tail = ally ? (finalDmg - prev >= bar.最大 && bar.最大 > 0 ? ' · 瞬间死亡' : ' · 濒死昏迷') : ' · 已击破';
          tags.push(`${t} HP ${prev}→${bar.当前}/${bar.最大}${tail}`);
          events.push({ type: 'dmg', attacker: atkName, target: t, amount: finalDmg, before: prev, after: bar.当前, crit, down: bar.当前 <= 0 });
        }
        summary.push(`${atkName}→${defName}:-${finalDmg}`);
        return `${crit ? '★暴击 ' : ''}${rolled.detail} = ${rolled.total} × ${rk.name}倍率(${rk.mult})${resist !== 1 ? ` × 抗性(${resist})` : ''} = 【${finalDmg} 点伤害】${tags.length ? `（${tags.join('；')}）` : ''}`;
      });

      // @heal(施法者, 目标[、目标…], 骰式, 倍率=1)
      text = replaceBalancedCall(text, 'heal', (a) => {
        changed = true;
        const { positional, named } = parseCallArgs(a);
        let caster = '';
        let targetRaw = '';
        let formula = '1d8';
        if (positional.length === 2 && !named['施法者'] && !named['目标'] && !named['骰式']) { targetRaw = positional[0]; formula = positional[1]; }
        else { caster = named['施法者'] || named['角色'] || positional[0] || ''; targetRaw = named['目标'] || positional[1] || caster || '主角'; formula = named['骰式'] || positional[2] || '1d8'; }
        const mult = named['倍率'] !== undefined && Number.isFinite(Number(named['倍率'])) ? Number(named['倍率']) : 1;
        let targets = splitTargets(targetRaw);
        if (targets.length === 1 && /^(?:小队全员|全队|友方全体|全体|我方全员)$/.test(targets[0])) {
          const all = allActors(sd).map((x) => x.name);
          if (all.length) targets = all;
        }
        const parts = [];
        for (const t of (targets.length ? targets : ['主角'])) {
          const r = rollFormula(formula, false, rng);
          const amt = Math.max(0, Math.round(r.total * mult));
          const actor = getActor(sd, t, inline);
          let tag = '';
          const bar = actor && !actor._isInline && actor.基础状态 && actor.基础状态.HP ? actor.基础状态.HP : actor && actor._inlineHp ? actor._inlineHp : null;
          if (bar) {
            const prev = bar.当前;
            bar.当前 = clamp(bar.当前 + amt, 0, bar.最大);
            const revived = prev <= 0 && bar.当前 > 0;
            tag = `（${t} HP ${prev}→${bar.当前}/${bar.最大}${revived ? ' · 濒死复苏' : ''}）`;
            events.push({ type: 'heal', caster, target: t, amount: amt, before: prev, after: bar.当前, revived });
          }
          parts.push(`${r.detail} = 【恢复 ${amt} 点生命】${tag}`);
        }
        return parts.join(' | ');
      });

      return { text, changed, summary, events, inlineActors: inline };
    }

    return { rewriteMessage, parseInlineActors, getRankInfo, getActor, ranks: RANKS, statKeys: STATS };
  }

  return { createEngine, DEFAULT_RANKS, DEFAULT_STATS, ACTOR_TAGS, util: { replaceBalancedCall, parseCallArgs, evalMathExpr, rollFormula, attrMod, clamp } };
});
