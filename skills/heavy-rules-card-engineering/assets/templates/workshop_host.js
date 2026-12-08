/**
 * 通用 RPG · 卡内创意工坊 / MOD 热插拔宿主架构（零外部依赖）
 * 职责：注册「创意工坊」按钮 → 在父页面挂载工坊 iframe → postMessage 双向通信桥 →
 *       安全按前缀安装/卸载/更新内容包（世界书条目 + 正则）→ 脚本变量缓存管理
 */
(function () {
  'use strict';

  const NS = 'rpg-workshop-bridge';
  const REGEX_PREFIX = 'workshop_mod:';
  const CACHE_KEY = 'workshop_cache_v1';
  const WORKSHOP_URL = 'https://your-workshop-frontend.example.com'; // 替换为你的工坊前端地址

  const DOC = (window.parent && window.parent !== window && window.parent.document) ? window.parent.document : document;
  const MSG_TARGET = (window.parent && window.parent !== window) ? window.parent : window;

  function readCache() {
    try {
      const vars = typeof getVariables === 'function' ? getVariables({ type: 'script', script_id: getScriptId() }) : {};
      return (vars && vars[CACHE_KEY]) || { installed: {} };
    } catch (_) { return { installed: {} }; }
  }

  function writeCache(cache) {
    try {
      if (typeof replaceVariables !== 'function') return;
      const vars = getVariables({ type: 'script', script_id: getScriptId() }) || {};
      vars[CACHE_KEY] = cache;
      replaceVariables(vars, { type: 'script', script_id: getScriptId() });
    } catch (e) { console.warn('[工坊] 缓存写入失败', e); }
  }

  /** 安全安装内容包：仅操作带 REGEX_PREFIX / [MOD] 前缀的条目，绝不污染原卡 */
  async function installModPack(pack) {
    const { id, name, worldbookEntries = [], regexScripts = [] } = pack || {};
    if (!id) throw new Error('MOD 包缺少唯一 id');

    if (typeof getLorebookEntries === 'function' && typeof setLorebookEntries === 'function' && worldbookEntries.length) {
      const bookName = typeof getCurrentCharPrimaryLorebook === 'function' ? await getCurrentCharPrimaryLorebook() : null;
      if (bookName) {
        const current = await getLorebookEntries(bookName);
        const tagPrefix = `[MOD:${id}]`;
        const cleaned = current.filter((e) => !String(e.comment || '').startsWith(tagPrefix));
        const toAdd = worldbookEntries.map((e, idx) => ({
          ...e,
          comment: `${tagPrefix} ${e.comment || `词条_${idx + 1}`}`,
          enabled: e.enabled !== false,
        }));
        await setLorebookEntries(bookName, [...cleaned, ...toAdd]);
      }
    }

    if (typeof getTavernRegexes === 'function' && typeof replaceTavernRegexes === 'function' && regexScripts.length) {
      const rxList = await getTavernRegexes({ scope: 'character' });
      const modPrefix = `${REGEX_PREFIX}${id}:`;
      const cleanedRx = rxList.filter((r) => !String(r.id || '').startsWith(modPrefix));
      const toAddRx = regexScripts.map((r, idx) => ({ ...r, id: `${modPrefix}${r.id || idx}` }));
      await replaceTavernRegexes([...cleanedRx, ...toAddRx], { scope: 'character' });
    }

    const cache = readCache();
    cache.installed[id] = { name: name || id, time: Date.now() };
    writeCache(cache);
    return { ok: true, id };
  }

  async function uninstallModPack(id) {
    const tagPrefix = `[MOD:${id}]`;
    const modPrefix = `${REGEX_PREFIX}${id}:`;
    if (typeof getLorebookEntries === 'function' && typeof setLorebookEntries === 'function') {
      const bookName = typeof getCurrentCharPrimaryLorebook === 'function' ? await getCurrentCharPrimaryLorebook() : null;
      if (bookName) {
        const current = await getLorebookEntries(bookName);
        await setLorebookEntries(bookName, current.filter((e) => !String(e.comment || '').startsWith(tagPrefix)));
      }
    }
    if (typeof getTavernRegexes === 'function' && typeof replaceTavernRegexes === 'function') {
      const rxList = await getTavernRegexes({ scope: 'character' });
      await replaceTavernRegexes(rxList.filter((r) => !String(r.id || '').startsWith(modPrefix)), { scope: 'character' });
    }
    const cache = readCache();
    delete cache.installed[id];
    writeCache(cache);
    return { ok: true, id };
  }

  function openWorkshopModal() {
    if (DOC.getElementById('rpg-workshop-overlay')) return;
    const overlay = DOC.createElement('div');
    overlay.id = 'rpg-workshop-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.78);display:flex;align-items:center;justify-content:center;padding:16px;';
    overlay.innerHTML = `<div style="position:relative;width:min(980px,96vw);height:min(700px,90vh);background:#141720;border:1px solid rgba(212,175,55,.45);border-radius:12px;overflow:hidden;display:flex;flex-direction:column;"><div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;background:#1b1f2b;color:#f3d27a;font-weight:700;"><span>🧩 创意工坊 (MOD 热插拔)</span><button id="rpg-ws-close" style="background:none;border:none;color:#eee;font-size:18px;cursor:pointer;">✕</button></div><iframe id="rpg-ws-frame" src="${WORKSHOP_URL}" style="flex:1;border:none;width:100%;background:#111;"></iframe></div>`;
    DOC.body.appendChild(overlay);
    DOC.getElementById('rpg-ws-close').onclick = () => overlay.remove();
  }

  MSG_TARGET.addEventListener('message', async (ev) => {
    const msg = ev?.data;
    if (!msg || msg.ns !== NS) return;
    try {
      let res = null;
      if (msg.action === 'getInstalled') res = readCache().installed;
      else if (msg.action === 'install') res = await installModPack(msg.pack);
      else if (msg.action === 'uninstall') res = await uninstallModPack(msg.id);
      ev.source?.postMessage({ ns: NS, reqId: msg.reqId, ok: true, data: res }, '*');
    } catch (err) {
      ev.source?.postMessage({ ns: NS, reqId: msg.reqId, ok: false, error: err.message }, '*');
    }
  });

  if (typeof globalThis.RpgWorkshopHost === 'undefined') {
    globalThis.RpgWorkshopHost = { openWorkshopModal, installModPack, uninstallModPack };
  }
})();
