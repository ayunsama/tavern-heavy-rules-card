/**
 * SHA 锁定远端加载器与确定性规则引擎挂载模板
 * 要点：
 * 1. 严禁使用 @main 分支引用远端脚本，必须锁定 7 位以上 Git commit SHA
 * 2. 切换版本时自动清理旧 localStorage 缓存，防止客户端读到过期脚本
 */
(async function () {
  const APP_KEY = 'hr_card_engine_v1';
  const PINNED_SHA = '0000000'; // 发布前替换为真实 Git Commit SHA
  const CACHE_KEY = `${APP_KEY}_cache_${PINNED_SHA}`;

  // 清理过期旧缓存
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(`${APP_KEY}_cache_`) && k !== CACHE_KEY) {
        localStorage.removeItem(k);
      }
    }
  } catch (_) {}

  const MIRRORS = [
    `https://cdn.jsdelivr.net/gh/YOUR_ORG/YOUR_REPO@${PINNED_SHA}/dist/rules_engine.js`,
    `https://fastly.jsdelivr.net/gh/YOUR_ORG/YOUR_REPO@${PINNED_SHA}/dist/rules_engine.js`,
    `https://gcore.jsdelivr.net/gh/YOUR_ORG/YOUR_REPO@${PINNED_SHA}/dist/rules_engine.js`,
    `https://raw.githubusercontent.com/YOUR_ORG/YOUR_REPO/${PINNED_SHA}/dist/rules_engine.js`,
  ];

  async function loadScriptText() {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached && cached.length > 200) return cached;
    for (const url of MIRRORS) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (res.ok) {
          const code = await res.text();
          if (code && code.length > 200) {
            try { localStorage.setItem(CACHE_KEY, code); } catch (_) {}
            return code;
          }
        }
      } catch (_) {}
    }
    throw new Error('[HeavyRulesLoader] 所有 CDN 镜像均加载失败');
  }

  // 若本地已内联 HeavyRulesEngine，优先直接使用；否则走远端 SHA 加载
  if (typeof globalThis.HeavyRulesEngine === 'undefined' && PINNED_SHA !== '0000000') {
    const code = await loadScriptText();
    (0, eval)(code);
  }

  if (globalThis.HeavyRulesEngine && typeof eventOn === 'function') {
    const engine = globalThis.HeavyRulesEngine.createEngine();
    console.log('[HeavyRules] 规则引擎已就绪:', Object.keys(engine));
  }
})();
