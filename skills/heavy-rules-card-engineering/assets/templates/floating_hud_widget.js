/**
 * 通用 RPG · PC/手机自适应「三合一悬浮窗 HUD」骨架
 * 依赖：酒馆助手运行环境 或 本地 ui_sandbox_mock.js
 */
(function () {
  'use strict';
  const DOC = (window.parent && window.parent !== window && window.parent.document) ? window.parent.document : document;
  if (DOC.getElementById('rpg-hud-root')) return;

  const style = DOC.createElement('style');
  style.textContent = `
    #rpg-hud-ball{position:fixed;right:18px;bottom:84px;z-index:99990;width:46px;height:46px;border-radius:50%;border:1px solid rgba(212,175,55,.65);background:rgba(20,23,31,.92);color:#f3d27a;font-size:19px;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.45);user-select:none}
    #rpg-hud-drawer{position:fixed;right:16px;bottom:140px;z-index:99990;width:min(360px,calc(100vw - 32px));max-height:70vh;display:none;flex-direction:column;border-radius:12px;border:1px solid rgba(212,175,55,.45);background:rgba(18,21,29,.96);color:#eef1f6;font-family:system-ui,"Microsoft YaHei",sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.55);overflow:hidden}
    #rpg-hud-drawer.open{display:flex}
    .hud-tabs{display:flex;border-bottom:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.03)}
    .hud-tab{flex:1;padding:9px 6px;border:none;background:none;color:#9aa4b8;font-size:12.5px;cursor:pointer}
    .hud-tab.active{color:#f3d27a;font-weight:700;border-bottom:2px solid #d4af37}
    .hud-body{padding:12px 14px;overflow-y:auto;font-size:12.5px;line-height:1.55}
    .hud-bar{height:7px;border-radius:4px;background:rgba(255,255,255,.1);overflow:hidden;margin:3px 0 8px}
    .hud-bar>i{display:block;height:100%}
  `;
  DOC.head.appendChild(style);

  const root = DOC.createElement('div');
  root.id = 'rpg-hud-root';
  root.innerHTML = `
    <div id="rpg-hud-ball" title="打开状态悬浮窗">⚔</div>
    <div id="rpg-hud-drawer">
      <div class="hud-tabs">
        <button class="hud-tab active" data-t="hero">角色</button>
        <button class="hud-tab" data-t="world">世界</button>
        <button class="hud-tab" data-t="system">工具</button>
      </div>
      <div class="hud-body" id="rpg-hud-body">加载中…</div>
    </div>`;
  DOC.body.appendChild(root);

  let curTab = 'hero';
  const ball = DOC.getElementById('rpg-hud-ball');
  const drawer = DOC.getElementById('rpg-hud-drawer');
  ball.onclick = () => { drawer.classList.toggle('open'); refresh(); };
  root.querySelectorAll('.hud-tab').forEach((b) => {
    b.onclick = () => {
      curTab = b.dataset.t;
      root.querySelectorAll('.hud-tab').forEach((x) => x.classList.toggle('active', x === b));
      refresh();
    };
  });

  async function readStat() {
    if (typeof Mvu !== 'undefined' && Mvu.getMvuData) {
      const m = await Mvu.getMvuData({ type: 'message', message_id: 'latest' });
      if (m?.stat_data) return m.stat_data;
    }
    return {};
  }

  function bar(label, cur, max, color) {
    const pct = Math.max(0, Math.min(100, (Number(cur || 0) / Math.max(1, Number(max || 1))) * 100));
    return `<div>${label}: ${cur ?? 0}/${max ?? 0}</div><div class="hud-bar"><i style="width:${pct}%;background:${color}"></i></div>`;
  }

  async function refresh() {
    if (!drawer.classList.contains('open')) return;
    const sd = await readStat();
    const h = sd.主角 || {};
    const w = sd.世界状态 || {};
    const body = DOC.getElementById('rpg-hud-body');
    if (curTab === 'hero') {
      body.innerHTML = `<div style="font-weight:700;color:#f3d27a;margin-bottom:8px">${h.姓名 || '冒险者'} · LV.${h.等级 || 1} (${h.位阶 || '普通'})</div>`
        + bar('生命', h.生命?.当前, h.生命?.上限, '#ef4444')
        + bar('法力', h.法力?.当前, h.法力?.上限, '#3b82f6')
        + bar('体力', h.体力?.当前, h.体力?.上限, '#10b981')
        + `<div style="margin-top:8px;color:#b8c0cc">货币: ${h.货币 ?? 0} ｜ 未分配点数: ${h.属性?.未分配点数 ?? 0}</div>`;
    } else if (curTab === 'world') {
      body.innerHTML = `<div><b>当前纪元:</b> ${w.当前纪元 || '主线'}</div><div><b>当前地点:</b> ${w.地点 || '未知'}</div><div><b>时间:</b> ${w.年 || 1}年${w.月 || 1}月${w.日 || 1}日 · ${w.时间 || '昼'}</div>`;
    } else {
      body.innerHTML = `<button id="hud-ws-btn" style="width:100%;padding:8px;border-radius:6px;border:1px solid #d4af37;background:rgba(212,175,55,.15);color:#f3d27a;cursor:pointer">🧩 打开创意工坊</button>`;
      const btn = DOC.getElementById('hud-ws-btn');
      if (btn) btn.onclick = () => globalThis.RpgWorkshopHost?.openWorkshopModal?.();
    }
  }

  if (typeof eventOn === 'function') {
    eventOn('VARIABLE_UPDATE_ENDED', refresh);
  }
})();
