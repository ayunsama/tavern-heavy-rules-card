/**
 * 脱离酒馆的「本地 UI 沙盒调试壳」（仅用于浏览器本地预览与调试）
 * 用法：在任意状态栏/悬浮窗/地图 HTML 中优先引入本文件，即可在浏览器直接 F12 调试，无需打包进酒馆！
 */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;

  // 左下角环境角标
  document.addEventListener('DOMContentLoaded', () => {
    const badge = document.createElement('div');
    badge.style.cssText = 'position:fixed;bottom:12px;left:12px;z-index:99998;background:rgba(94,129,172,.92);color:#fff;padding:5px 12px;border-radius:999px;font:12px system-ui,sans-serif;pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,.35);';
    badge.textContent = '🧪 本地 UI 沙盒模式（离线模拟 Mvu / 事件总线）';
    document.body.appendChild(badge);
  });

  // 1. 事件总线模拟
  const __bus = {};
  window.eventOn = window.eventOn || ((ev, fn) => { (__bus[ev] = __bus[ev] || []).push(fn); return { off: () => {} }; });
  window.eventOnce = window.eventOnce || window.eventOn;
  window.eventEmit = window.eventEmit || (async (ev, ...args) => {
    for (const fn of (__bus[ev] || []).slice()) {
      try { await fn(...args); } catch (e) { console.error('[UI沙盒事件]', ev, e); }
    }
  });

  // 2. 通用模拟 stat_data（可按需修改或挂载 window.__MOCK_STAT__ 覆盖）
  const DEFAULT_STAT = window.__MOCK_STAT__ || {
    世界状态: { 当前纪元: '主线', 年: 1, 月: 3, 日: 15, 时间: '午后', 地点: '边境营地', 动态新闻: [] },
    主角: {
      姓名: '艾琳', 种族: '人类', 职业: '游侠', 等级: 3, 位阶: '超凡',
      经验: { 当前: 240, 上限: 300 },
      生命: { 当前: 28, 上限: 34 },
      法力: { 当前: 16, 上限: 20 },
      体力: { 当前: 18, 上限: 22 },
      货币: 150,
      属性: { 力量: 12, 敏捷: 15, 体质: 12, 智力: 11, 感知: 14, 魅力: 11, 未分配点数: 2 },
      状态列表: [{ 名称: '警戒专注', 剩余回合: 2 }],
      领地产业: [{ 名称: '铁匠铺', 日收益: 25 }]
    }
  };

  // 3. Mvu 与酒馆助手基础接口模拟
  window.Mvu = window.Mvu || {
    getMvuData: async () => ({ stat_data: structuredClone(DEFAULT_STAT) }),
    replaceMvuData: async (data) => {
      if (data?.stat_data) Object.assign(DEFAULT_STAT, data.stat_data);
      await window.eventEmit('VARIABLE_UPDATE_ENDED', DEFAULT_STAT);
    }
  };
  const __scriptVars = {};
  window.getScriptId = window.getScriptId || (() => 'local-sandbox-script');
  window.getVariables = window.getVariables || (() => __scriptVars);
  window.replaceVariables = window.replaceVariables || ((v) => Object.assign(__scriptVars, v));
  window.triggerSlash = window.triggerSlash || ((cmd) => console.log('[沙盒模拟执行指令]', cmd));
  window.toastr = window.toastr || {
    info: (m) => console.log('[TOAST INFO]', m),
    success: (m) => console.log('[TOAST OK]', m),
    warning: (m) => console.warn('[TOAST WARN]', m),
    error: (m) => console.error('[TOAST ERR]', m),
  };
})();
