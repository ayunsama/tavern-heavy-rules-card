/**
 * 通用 RPG · 自动升级 & 领地产业定时结算脚本骨架
 * 职责（不含自动总结）：
 *   1. 监听 VARIABLE_UPDATE_ENDED：当主角经验 >= 上限时自动连续升级，增加属性点并回满状态
 *   2. 按游戏天数跨天自动结算领地/产业日收益入账（纯确定性计算，不让 AI 口算账本）
 */
(function () {
  'use strict';

  const RANK_TABLE = [
    { minLv: 1, name: '普通' },
    { minLv: 5, name: '超凡' },
    { minLv: 10, name: '精英' },
    { minLv: 15, name: '史诗' },
    { minLv: 20, name: '传说' },
    { minLv: 25, name: '神话' },
  ];

  function calcRank(lv) {
    let cur = RANK_TABLE[0].name;
    for (const r of RANK_TABLE) if (lv >= r.minLv) cur = r.name;
    return cur;
  }

  let __lastSettledDay = null;
  let __busy = false;

  async function onVarUpdate() {
    if (__busy || typeof Mvu === 'undefined' || !Mvu.getMvuData) return;
    __busy = true;
    try {
      const mvu = await Mvu.getMvuData({ type: 'message', message_id: 'latest' });
      const sd = mvu?.stat_data;
      if (!sd) return;

      let dirty = false;
      const hero = sd.主角;

      // 1. 经验自动升级
      if (hero?.经验 && typeof hero.经验.当前 === 'number' && typeof hero.经验.上限 === 'number') {
        while (hero.经验.当前 >= hero.经验.上限 && hero.经验.上限 > 0) {
          hero.经验.当前 -= hero.经验.上限;
          hero.等级 = (Number(hero.等级) || 1) + 1;
          hero.位阶 = calcRank(hero.等级);
          hero.经验.上限 = Math.round(hero.经验.上限 * 1.35 + 100);
          if (hero.属性) hero.属性.未分配点数 = (Number(hero.属性.未分配点数) || 0) + 2;
          if (hero.生命) { hero.生命.上限 += 5; hero.生命.当前 = hero.生命.上限; }
          if (hero.法力) { hero.法力.上限 += 3; hero.法力.当前 = hero.法力.上限; }
          dirty = true;
          globalThis.toastr?.success?.(`升级至 LV.${hero.等级}（${hero.位阶}），获得 2 点自由属性！`);
        }
      }

      // 2. 领地/产业跨天自动结算
      const curDay = Number(sd.世界状态?.天数);
      if (Number.isFinite(curDay)) {
        if (__lastSettledDay === null) __lastSettledDay = curDay;
        else if (curDay > __lastSettledDay && Array.isArray(hero?.领地产业) && hero.领地产业.length) {
          const days = curDay - __lastSettledDay;
          const dailyIncome = hero.领地产业.reduce((sum, b) => sum + (Number(b.日收益) || 0), 0);
          if (dailyIncome > 0) {
            const total = dailyIncome * days;
            hero.货币 = (Number(hero.货币) || 0) + total;
            dirty = true;
            globalThis.toastr?.info?.(`领地产业结算（${days}天）：入账 +${total} 货币`);
          }
          __lastSettledDay = curDay;
        }
      }

      if (dirty) {
        await Mvu.replaceMvuData(mvu, { type: 'message', message_id: 'latest' });
      }
    } finally {
      __busy = false;
    }
  }

  if (typeof eventOn === 'function') {
    eventOn('VARIABLE_UPDATE_ENDED', onVarUpdate);
  }
})();
