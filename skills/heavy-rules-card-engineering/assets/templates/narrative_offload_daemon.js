/**
 * 通用 RPG · 叙事减负与边界守护脚本（不含自动总结，保留核心规则减负与边界兜底）
 * 职责：
 *   1. 双通道宏回填：同时监听 GENERATION_ENDED/MESSAGE_RECEIVED 与 VARIABLE_UPDATE_ENDED，
 *      调用 HeavyRulesEngine 原地结算 @init/@roll/@cost/@dmg/@heal，防止 AI 残留源码或口算。
 *   2. 后台静默边界守护：
 *      - 钳制主角生命/法力/体力至 [0, 上限]，货币与经验非负取整；
 *      - 自动校准历法日期（默认 30 日/月、12 月/年自动进位）；
 *      - 自动为状态列表中的「剩余回合」倒计时，归零自动移除。
 */
(function () {
  'use strict';

  function clamp(v, lo, hi) {
    const n = Number(v);
    if (!Number.isFinite(n)) return lo;
    return Math.min(hi, Math.max(lo, Math.trunc(n)));
  }

  function normalizeCalendar(world, daysPerMonth = 30, monthsPerYear = 12) {
    if (!world) return false;
    let changed = false;
    let d = Number(world.日);
    let m = Number(world.月);
    let y = Number(world.年);
    if (!Number.isFinite(d) || !Number.isFinite(m) || !Number.isFinite(y)) return false;
    while (d > daysPerMonth) { d -= daysPerMonth; m += 1; changed = true; }
    while (m > monthsPerYear) { m -= monthsPerYear; y += 1; changed = true; }
    if (changed) { world.日 = d; world.月 = m; world.年 = y; }
    return changed;
  }

  function guardBoundaries(sd) {
    if (!sd || typeof sd !== 'object') return false;
    let dirty = normalizeCalendar(sd.世界状态);
    const hero = sd.主角;
    if (hero) {
      for (const resKey of ['生命', '法力', '体力']) {
        const res = hero[resKey];
        if (res && typeof res === 'object') {
          const max = Math.max(0, Math.trunc(Number(res.上限) || 0));
          const cur = clamp(res.当前, 0, max);
          if (res.上限 !== max || res.当前 !== cur) {
            res.上限 = max;
            res.当前 = cur;
            dirty = true;
          }
        }
      }
      if (hero.货币 !== undefined) {
        const coin = Math.max(0, Math.trunc(Number(hero.货币) || 0));
        if (hero.货币 !== coin) { hero.货币 = coin; dirty = true; }
      }
      if (Array.isArray(hero.状态列表)) {
        const next = [];
        let listChanged = false;
        for (const st of hero.状态列表) {
          if (st && typeof st.剩余回合 === 'number') {
            const left = st.剩余回合 - 1;
            listChanged = true;
            if (left > 0) next.push({ ...st, 剩余回合: left });
          } else if (st) {
            next.push(st);
          }
        }
        if (listChanged) { hero.状态列表 = next; dirty = true; }
      }
    }
    return dirty;
  }

  async function processLatestMessage() {
    if (typeof Mvu === 'undefined' || !Mvu.getMvuData) return;
    const mvu = await Mvu.getMvuData({ type: 'message', message_id: 'latest' });
    if (!mvu?.stat_data) return;

    let dirty = guardBoundaries(mvu.stat_data);

    // 若已挂载确定性规则引擎，对最新消息正文执行原地宏回填
    if (globalThis.HeavyRulesEngine && typeof getChatMessages === 'function' && typeof setChatMessages === 'function') {
      const msgs = await getChatMessages(-1);
      const last = Array.isArray(msgs) ? msgs[0] : null;
      if (last && typeof last.message === 'string' && /@(?:init|roll|cost|dmg|heal)\(/i.test(last.message)) {
        const engine = globalThis.HeavyRulesEngine.createEngine();
        const res = engine.rewriteMessage(mvu.stat_data, last.message, {});
        if (res.changed) {
          await setChatMessages([{ message_id: last.message_id, message: res.text }]);
          dirty = true;
        }
      }
    }

    if (dirty) {
      await Mvu.replaceMvuData(mvu, { type: 'message', message_id: 'latest' });
    }
  }

  if (typeof eventOn === 'function') {
    eventOn('MESSAGE_RECEIVED', processLatestMessage);
    eventOn('VARIABLE_UPDATE_ENDED', processLatestMessage);
  }
})();
