// 粉笔行测专注复盘工作台 Content Script（基于 v2.2.2 完整移植 + 错题一键收集接入）
(function () {
  "use strict";

  const Shared = window.FenbiShared;
  const STORAGE_KEY = "fb_wb_v2_prefs";
  const SOLUTION_PATH_RE = /\/ti\/exam\/solution\//;

  const DEFAULT_PREFS = {
    enabled: true,         // 默认进入三栏专注工作台
    theme: "light",        // light(纯净浅色) | paper(护眼暖纸) | dark(夜间深色)
    smartAnalysis: true,   // 解析智能分段高亮
    splitOptions: true,    // 逻辑填空选项分空胶囊对照
    showCard: true,        // 右侧常驻答题卡
    maskMode: false,       // 重做遮罩模式
    wrongOnly: false,      // 只看错题
    fontSize: 15           // 正文字号 px
  };

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : { ...DEFAULT_PREFS };
    } catch (_) {
      return { ...DEFAULT_PREFS };
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
      if (chrome?.storage?.local) {
        chrome.storage.local.set({ fbwb_prefs: prefs });
      }
    } catch (_) {}
  }

  let prefs = loadPrefs();
  let questions = [];            // 当前试卷提取的全部题目
  let collectedIds = new Set();  // 已收入错题本的题目 ID 集合
  let currentIndex = 0;          // 当前题目下标
  let activeBlank = -1;          // 当前联动高亮的空序号 (0/1/2)
  let maskRevealed = false;      // 当前题在遮罩模式下是否已揭晓
  let materialScrollCache = {};  // 记忆每组材料的滚动位置
  let lastUrl = location.href;
  let observer = null;
  let syncTimer = null;
  let isSyncing = false;
  let currentExamTitle = "粉笔行测模考解析";

  function isSolutionPage() {
    return SOLUTION_PATH_RE.test(location.pathname);
  }

  const escapeHtml = Shared.escapeHtml;

  function sendMsg(payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(payload, (resp) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
          } else {
            resolve(resp || { ok: false });
          }
        });
      } catch (err) {
        resolve({ ok: false, error: err?.message || String(err) });
      }
    });
  }

  async function refreshCollectedIds() {
    const resp = await sendMsg({ type: "GET_IDS" });
    if (resp?.ok && Array.isArray(resp.ids)) {
      collectedIds = new Set(resp.ids);
    }
  }

  function injectStyles() {
    let style = document.getElementById("fbwb-style");
    if (!style) {
      style = document.createElement("style");
      style.id = "fbwb-style";
      document.head.appendChild(style);
    }
    style.textContent = `
      html.fbwb-lock,
      html.fbwb-lock body {
        overflow: hidden !important;
      }

      #fbwb-root {
        --wb-bg: #f3f5f8;
        --wb-surface: #ffffff;
        --wb-surface-alt: #f7f9fc;
        --wb-border: #e3e8ef;
        --wb-text: #1e293b;
        --wb-muted: #64748b;
        --wb-accent: #2563eb;
        --wb-accent-soft: #eff6ff;
        --wb-ok: #059669;
        --wb-ok-soft: #ecfdf5;
        --wb-ok-border: #a7f3d0;
        --wb-err: #dc2626;
        --wb-err-soft: #fef2f2;
        --wb-err-border: #fecaca;
        --wb-warn: #d97706;
        --wb-warn-soft: #fffbeb;
        --wb-warn-border: #fde68a;
        --wb-quote-bg: #f1f5f9;
        --wb-blank-bg: #eef2ff;
        --wb-blank-fg: #3730a3;
        --wb-shadow: 0 1px 3px rgba(15, 23, 42, 0.05), 0 6px 20px rgba(15, 23, 42, 0.04);
        --wb-fs: 15px;

        position: fixed;
        inset: 0;
        z-index: 99990;
        display: flex;
        flex-direction: column;
        background: var(--wb-bg);
        color: var(--wb-text);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
        font-size: 14px;
        line-height: 1.5;
        box-sizing: border-box;
      }
      #fbwb-root *,
      #fbwb-root *::before,
      #fbwb-root *::after {
        box-sizing: border-box;
      }
      #fbwb-root[data-theme="paper"] {
        --wb-bg: #f2ece1;
        --wb-surface: #faf6ee;
        --wb-surface-alt: #f3ede0;
        --wb-border: #e2d8c5;
        --wb-text: #3b3226;
        --wb-muted: #786a56;
        --wb-accent: #3f6a58;
        --wb-accent-soft: #e8f0ec;
        --wb-ok: #2d7a4f;
        --wb-ok-soft: #e6f2ea;
        --wb-ok-border: #b3d8bf;
        --wb-err: #b83b3b;
        --wb-err-soft: #f9e8e8;
        --wb-err-border: #e5b7b7;
        --wb-warn: #b4651a;
        --wb-warn-soft: #f8eedf;
        --wb-warn-border: #e7cfa8;
        --wb-quote-bg: #ede5d4;
        --wb-blank-bg: #e7ede8;
        --wb-blank-fg: #2c5243;
        --wb-shadow: 0 1px 3px rgba(60, 46, 28, 0.05), 0 6px 18px rgba(60, 46, 28, 0.04);
      }
      #fbwb-root[data-theme="dark"] {
        --wb-bg: #0f141c;
        --wb-surface: #171e29;
        --wb-surface-alt: #1e2736;
        --wb-border: #2a3444;
        --wb-text: #e2e8f0;
        --wb-muted: #94a3b8;
        --wb-accent: #60a5fa;
        --wb-accent-soft: #1e324a;
        --wb-ok: #34d399;
        --wb-ok-soft: #102a22;
        --wb-ok-border: #1d5744;
        --wb-err: #f87171;
        --wb-err-soft: #2e191c;
        --wb-err-border: #5c282e;
        --wb-warn: #fbbf24;
        --wb-warn-soft: #2d2412;
        --wb-warn-border: #5c481c;
        --wb-quote-bg: #243041;
        --wb-blank-bg: #223047;
        --wb-blank-fg: #93c5fd;
        --wb-shadow: 0 2px 10px rgba(0, 0, 0, 0.35);
      }

      /* 顶部栏 */
      .fbwb-header {
        height: 50px;
        flex-shrink: 0;
        background: var(--wb-surface);
        border-bottom: 1px solid var(--wb-border);
        padding: 0 14px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .fbwb-h-left {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .fbwb-h-title {
        font-size: 13.5px;
        font-weight: 700;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 300px;
      }
      .fbwb-badge-accent {
        font-size: 11.5px;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: 999px;
        background: var(--wb-accent-soft);
        color: var(--wb-accent);
        white-space: nowrap;
        flex-shrink: 0;
      }
      .fbwb-h-right {
        display: flex;
        align-items: center;
        gap: 5px;
        flex-shrink: 0;
        flex-wrap: nowrap;
      }
      .fbwb-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        height: 30px;
        padding: 0 9px;
        border-radius: 7px;
        border: 1px solid var(--wb-border);
        background: var(--wb-surface-alt);
        color: var(--wb-text);
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        white-space: nowrap;
        transition: filter 0.12s ease, background 0.12s ease, border-color 0.12s ease;
      }
      .fbwb-btn:hover {
        filter: brightness(0.95);
      }
      .fbwb-btn.active {
        background: var(--wb-accent);
        border-color: var(--wb-accent);
        color: #ffffff;
        font-weight: 600;
      }
      .fbwb-btn.primary-ghost {
        color: var(--wb-accent);
        border-color: var(--wb-accent);
        background: var(--wb-accent-soft);
        font-weight: 600;
      }
      .fbwb-btn.warn-ghost {
        color: var(--wb-warn);
        border-color: var(--wb-warn-border);
        background: var(--wb-warn-soft);
        font-weight: 600;
      }
      .fbwb-btn.ok-ghost {
        color: var(--wb-ok);
        border-color: var(--wb-ok-border);
        background: var(--wb-ok-soft);
        font-weight: 600;
      }
      .fbwb-status-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 28px;
        padding: 0 9px;
        border-radius: 999px;
        background: var(--wb-surface-alt);
        border: 1px solid var(--wb-border);
        font-size: 12px;
        color: var(--wb-muted);
        font-variant-numeric: tabular-nums;
      }
      .fbwb-divider {
        width: 1px;
        height: 18px;
        background: var(--wb-border);
        margin: 0 2px;
      }
      .fbwb-seg {
        display: inline-flex;
        border: 1px solid var(--wb-border);
        border-radius: 7px;
        overflow: hidden;
        background: var(--wb-surface-alt);
      }
      .fbwb-seg button {
        height: 28px;
        padding: 0 7px;
        border: none;
        background: transparent;
        color: var(--wb-muted);
        font-size: 12px;
        cursor: pointer;
        white-space: nowrap;
      }
      .fbwb-seg button.active {
        background: var(--wb-accent);
        color: #ffffff;
        font-weight: 600;
      }

      /* 主体三栏 */
      .fbwb-body {
        flex: 1;
        min-height: 0;
        padding: 14px;
        display: flex;
        gap: 14px;
        overflow: hidden;
      }
      .fbwb-card {
        background: var(--wb-surface);
        border: 1px solid var(--wb-border);
        border-radius: 14px;
        box-shadow: var(--wb-shadow);
      }
      .fbwb-pane {
        flex: 1;
        min-width: 0;
        min-height: 0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      .fbwb-pane-stem {
        flex: 1.15;
      }
      .fbwb-pane-stem.has-material {
        flex: 1.25;
      }
      .fbwb-pane-mid {
        flex: 1;
      }
      .fbwb-pane-scroll {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding: 18px 20px;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .fbwb-pane-scroll::-webkit-scrollbar,
      .fbwb-card-scroll::-webkit-scrollbar,
      .fbwb-material::-webkit-scrollbar {
        width: 6px;
        height: 6px;
      }
      .fbwb-pane-scroll::-webkit-scrollbar-thumb,
      .fbwb-card-scroll::-webkit-scrollbar-thumb,
      .fbwb-material::-webkit-scrollbar-thumb {
        background: rgba(148, 163, 184, 0.35);
        border-radius: 999px;
      }

      .fbwb-qhead {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
        flex-shrink: 0;
      }
      .fbwb-qmeta {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .fbwb-qactions {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }
      .fbwb-qnum {
        font-size: 20px;
        font-weight: 800;
        font-variant-numeric: tabular-nums;
        line-height: 1;
      }
      .fbwb-chip {
        font-size: 12px;
        padding: 2px 8px;
        border-radius: 5px;
        background: var(--wb-surface-alt);
        border: 1px solid var(--wb-border);
        color: var(--wb-muted);
      }
      .fbwb-chip-ok {
        font-size: 12px;
        font-weight: 600;
        padding: 2px 9px;
        border-radius: 999px;
        background: var(--wb-ok-soft);
        color: var(--wb-ok);
      }
      .fbwb-chip-err {
        font-size: 12px;
        font-weight: 600;
        padding: 2px 9px;
        border-radius: 999px;
        background: var(--wb-err-soft);
        color: var(--wb-err);
      }
      .fbwb-chip-warn {
        font-size: 12px;
        font-weight: 600;
        padding: 2px 9px;
        border-radius: 999px;
        background: var(--wb-warn-soft);
        color: var(--wb-warn);
      }
      .fbwb-stem {
        font-size: var(--wb-fs);
        line-height: 1.92;
        color: var(--wb-text);
        overflow-wrap: anywhere;
        flex-shrink: 0;
      }
      .fbwb-stem img {
        max-width: 100%;
        height: auto;
        border-radius: 6px;
        margin: 6px 0;
        background: #fff;
        padding: 4px;
        cursor: zoom-in;
      }

      /* 资料分析铺满左栏 */
      .fbwb-material-full {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      .fbwb-material-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 10px 16px;
        border-bottom: 1px solid var(--wb-border);
        background: var(--wb-surface);
        flex-wrap: wrap;
        flex-shrink: 0;
      }
      .fbwb-material-title {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        font-weight: 700;
        color: var(--wb-accent);
      }
      .fbwb-mat-subs {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex-wrap: wrap;
      }
      .fbwb-mat-sub {
        height: 22px;
        min-width: 30px;
        padding: 0 6px;
        border-radius: 5px;
        border: 1px solid var(--wb-border);
        background: var(--wb-surface-alt);
        color: var(--wb-muted);
        font-size: 11.5px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        cursor: pointer;
      }
      .fbwb-mat-sub.is-ok {
        background: var(--wb-ok-soft);
        border-color: var(--wb-ok-border);
        color: var(--wb-ok);
      }
      .fbwb-mat-sub.is-err {
        background: var(--wb-err-soft);
        border-color: var(--wb-err-border);
        color: var(--wb-err);
      }
      .fbwb-mat-sub.is-cur {
        box-shadow: 0 0 0 2px var(--wb-accent);
        position: relative;
        z-index: 1;
      }
      .fbwb-material-full .fbwb-material {
        flex: 1;
        min-height: 0;
        max-height: none;
        padding: 16px 18px;
        font-size: calc(var(--wb-fs) - 0.5px);
        line-height: 1.82;
        background: var(--wb-surface);
        color: var(--wb-text);
        overflow-y: auto;
        overflow-wrap: anywhere;
      }
      .fbwb-material p {
        margin: 0 0 8px 0;
      }
      .fbwb-material table {
        width: 100%;
        border-collapse: collapse;
        margin: 8px 0;
        font-size: 12.5px;
        line-height: 1.45;
      }
      .fbwb-material table th,
      .fbwb-material table td {
        border: 1px solid var(--wb-border);
        padding: 5px 7px;
        text-align: center;
      }
      .fbwb-material table th {
        background: var(--wb-surface-alt);
        font-weight: 600;
      }
      .fbwb-material img {
        display: block;
        max-width: 100%;
        height: auto;
        border-radius: 6px;
        background: #ffffff;
        padding: 6px;
        margin: 8px auto;
        cursor: zoom-in;
        border: 1px solid var(--wb-border);
      }
      #fbwb-root[data-theme="dark"] .fbwb-material,
      #fbwb-root[data-theme="dark"] .fbwb-material p,
      #fbwb-root[data-theme="dark"] .fbwb-material span,
      #fbwb-root[data-theme="dark"] .fbwb-material div,
      #fbwb-root[data-theme="dark"] .fbwb-material td,
      #fbwb-root[data-theme="dark"] .fbwb-material th,
      #fbwb-root[data-theme="paper"] .fbwb-material,
      #fbwb-root[data-theme="paper"] .fbwb-material p,
      #fbwb-root[data-theme="paper"] .fbwb-material span,
      #fbwb-root[data-theme="paper"] .fbwb-material div {
        color: var(--wb-text) !important;
      }
      #fbwb-root[data-theme="dark"] .fbwb-material img,
      #fbwb-root[data-theme="dark"] .fbwb-opt-text img,
      #fbwb-root[data-theme="dark"] .fbwb-stem img {
        background: #f1f5f9;
        opacity: 0.94;
      }
      #fbwb-root[data-theme="dark"] .fbwb-raw-analysis img {
        background: transparent !important;
        padding: 0 2px !important;
        filter: invert(0.89) hue-rotate(180deg) contrast(1.05);
        vertical-align: middle;
      }
      #fbwb-root[data-theme="dark"] .fbwb-raw-analysis img.fbwb-no-invert {
        filter: none !important;
        background: #f8fafc !important;
        padding: 4px !important;
        opacity: 0.94;
      }

      .fbwb-mid-question {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .fbwb-mid-question .fbwb-stem {
        font-size: var(--wb-fs);
        line-height: 1.78;
      }

      .fbwb-blank {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 5.2em;
        padding: 0 0.5em;
        margin: 0 0.16em;
        border-bottom: 2px solid var(--wb-accent);
        background: var(--wb-blank-bg);
        color: var(--wb-blank-fg);
        border-radius: 5px 5px 0 0;
        font-weight: 600;
        font-size: 0.93em;
        line-height: 1.5;
        cursor: pointer;
        transition: transform 0.12s ease, outline 0.12s ease;
      }
      .fbwb-blank:hover { transform: translateY(-1px); }
      .fbwb-blank.active { outline: 2px solid var(--wb-accent); outline-offset: 1px; }

      .fbwb-pane-stem .fbwb-options-block {
        border-top: none;
        padding-top: 2px;
      }
      .fbwb-options-block {
        border-top: 1px solid var(--wb-border);
        padding-top: 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .fbwb-options {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .fbwb-opt {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 13px;
        border-radius: 10px;
        border: 1px solid var(--wb-border);
        background: var(--wb-surface-alt);
      }
      .fbwb-opt.is-ok { background: var(--wb-ok-soft); border-color: var(--wb-ok-border); }
      .fbwb-opt.is-err { background: var(--wb-err-soft); border-color: var(--wb-err-border); }
      .fbwb-opt-main { display: flex; align-items: center; gap: 11px; min-width: 0; flex: 1; }
      .fbwb-opt-letter {
        width: 26px; height: 26px; border-radius: 999px;
        border: 1px solid var(--wb-border); background: var(--wb-surface); color: var(--wb-muted);
        font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      }
      .fbwb-opt.is-ok .fbwb-opt-letter { background: var(--wb-ok); border-color: var(--wb-ok); color: #fff; }
      .fbwb-opt.is-err .fbwb-opt-letter { background: var(--wb-err); border-color: var(--wb-err); color: #fff; }
      .fbwb-opt-text { font-size: var(--wb-fs); line-height: 1.58; min-width: 0; flex: 1; overflow-wrap: anywhere; }
      .fbwb-opt-text img { max-height: 86px; max-width: 100%; background: #fff; border-radius: 4px; padding: 2px; cursor: zoom-in; }
      .fbwb-word-grid { display: grid; gap: 6px; flex: 1; min-width: 0; }
      .fbwb-word-pill {
        padding: 4px 8px; border-radius: 6px; background: var(--wb-surface); border: 1px solid var(--wb-border);
        font-size: calc(var(--wb-fs) - 0.5px); font-weight: 500; text-align: center;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer;
      }
      .fbwb-word-pill b { font-size: 11px; opacity: 0.45; margin-right: 4px; font-weight: 600; }
      .fbwb-word-pill.active { background: var(--wb-accent-soft); border-color: var(--wb-accent); color: var(--wb-accent); font-weight: 600; }
      .fbwb-opt-tag {
        font-size: 12px; font-weight: 600; padding: 2px 9px; border-radius: 999px;
        white-space: nowrap; flex-shrink: 0; background: var(--wb-surface);
      }
      .fbwb-opt.is-ok .fbwb-opt-tag { color: var(--wb-ok); border: 1px solid var(--wb-ok-border); }
      .fbwb-opt.is-err .fbwb-opt-tag { color: var(--wb-err); border: 1px solid var(--wb-err-border); }

      .fbwb-pane-foot {
        padding: 10px 18px;
        border-top: 1px solid var(--wb-border);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        font-size: 12px;
        color: var(--wb-muted);
        flex-shrink: 0;
      }
      .fbwb-kbd {
        display: inline-block; padding: 1px 5px; border-radius: 4px;
        border: 1px solid var(--wb-border); background: var(--wb-surface-alt);
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; margin: 0 2px;
      }

      /* 中栏统计与解析 */
      .fbwb-stats-wrap { position: relative; }
      .fbwb-stats {
        background: var(--wb-surface-alt); border: 1px solid var(--wb-border);
        border-radius: 12px; padding: 12px 10px;
        display: grid; grid-template-columns: repeat(auto-fit, minmax(76px, 1fr));
        gap: 8px; text-align: center;
      }
      .fbwb-stat-val { font-size: 19px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.25; }
      .fbwb-stat-lbl { font-size: 12px; color: var(--wb-muted); margin-top: 2px; }
      .fbwb-blur { filter: blur(8px); user-select: none; pointer-events: none; transition: filter 0.18s ease; }
      .fbwb-reveal-overlay { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
      .fbwb-reveal-btn {
        padding: 8px 16px; border-radius: 9px; border: none; background: var(--wb-accent);
        color: #fff; font-size: 13px; font-weight: 700; cursor: pointer;
        box-shadow: 0 6px 18px rgba(37, 99, 235, 0.25);
      }
      .fbwb-sec-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .fbwb-sec-title { display: inline-flex; align-items: center; gap: 7px; font-size: 14px; font-weight: 700; }
      .fbwb-sec-bar { width: 5px; height: 15px; border-radius: 999px; background: var(--wb-accent); }
      .fbwb-analysis-cards { display: flex; flex-direction: column; gap: 10px; font-size: var(--wb-fs); line-height: 1.76; }
      .fbwb-acard { background: var(--wb-surface-alt); border: 1px solid var(--wb-border); border-radius: 10px; padding: 11px 14px; overflow-wrap: anywhere; }
      .fbwb-acard.active { border-color: var(--wb-accent); box-shadow: 0 0 0 2px var(--wb-accent-soft); }
      .fbwb-acard-badge { display: inline-block; font-size: 12px; font-weight: 700; padding: 1px 9px; margin-bottom: 5px; border-radius: 999px; background: var(--wb-accent-soft); color: var(--wb-accent); }
      .fbwb-quote { background: var(--wb-quote-bg); padding: 1px 5px; border-radius: 4px; font-weight: 500; }
      .fbwb-opt-chip { display: inline-flex; align-items: center; padding: 0 6px; margin: 0 2px; border-radius: 5px; font-size: 0.87em; font-weight: 700; background: var(--wb-surface); border: 1px solid var(--wb-border); color: var(--wb-text); }
      .fbwb-opt-chip.is-ok { background: var(--wb-ok-soft); border-color: var(--wb-ok-border); color: var(--wb-ok); }
      .fbwb-opt-chip.is-err { background: var(--wb-err-soft); border-color: var(--wb-err-border); color: var(--wb-err); }
      .fbwb-kw-keep { background: var(--wb-accent-soft); color: var(--wb-accent); padding: 0 5px; border-radius: 4px; font-weight: 600; }
      .fbwb-kw-pick { background: var(--wb-ok-soft); color: var(--wb-ok); padding: 0 5px; border-radius: 4px; font-weight: 700; }
      .fbwb-kw-drop { background: var(--wb-err-soft); color: var(--wb-err); padding: 0 5px; border-radius: 4px; font-weight: 600; }
      .fbwb-conclusion { border-radius: 9px; padding: 8px 13px; font-weight: 700; font-size: 14px; background: var(--wb-ok-soft); border: 1px solid var(--wb-ok-border); color: var(--wb-ok); }
      .fbwb-source { border-radius: 8px; padding: 7px 12px; font-size: 12.5px; background: var(--wb-quote-bg); color: var(--wb-muted); }
      .fbwb-source b { color: var(--wb-text); margin-right: 6px; }
      .fbwb-raw-analysis { font-size: var(--wb-fs); line-height: 1.75; overflow-wrap: anywhere; }
      .fbwb-raw-analysis img { max-width: 100%; height: auto; border-radius: 6px; background: #fff; padding: 4px; margin: 4px 0; }
      .fbwb-meta-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 12px; color: var(--wb-muted); }
      .fbwb-meta-tag { padding: 4px 9px; border-radius: 7px; background: var(--wb-surface-alt); border: 1px solid var(--wb-border); }
      .fbwb-meta-tag b { color: var(--wb-text); margin-right: 5px; }

      /* 右侧常驻答题卡 */
      .fbwb-card-pane { width: 252px; flex-shrink: 0; display: flex; flex-direction: column; overflow: hidden; }
      .fbwb-card-head {
        padding: 12px 14px; border-bottom: 1px solid var(--wb-border);
        display: flex; align-items: center; justify-content: space-between; font-size: 12.5px; flex-shrink: 0;
      }
      .fbwb-card-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 12px 14px; display: flex; flex-direction: column; gap: 14px; }
      .fbwb-mod-title { display: flex; justify-content: space-between; font-size: 12px; color: var(--wb-muted); margin-bottom: 5px; }
      .fbwb-mod-bar { height: 5px; border-radius: 999px; background: var(--wb-surface-alt); overflow: hidden; margin-bottom: 8px; }
      .fbwb-mod-bar > div { height: 100%; border-radius: 999px; background: var(--wb-ok); }
      .fbwb-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
      .fbwb-qbtn {
        position: relative;
        height: 29px; border-radius: 7px; border: 1px solid var(--wb-border);
        background: var(--wb-surface-alt); color: var(--wb-muted);
        font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums;
        cursor: pointer; transition: transform 0.1s ease, opacity 0.15s ease;
      }
      .fbwb-qbtn:hover { transform: translateY(-1px); }
      .fbwb-qbtn.is-ok { background: var(--wb-ok-soft); border-color: var(--wb-ok-border); color: var(--wb-ok); }
      .fbwb-qbtn.is-err { background: var(--wb-err-soft); border-color: var(--wb-err-border); color: var(--wb-err); }
      .fbwb-qbtn.is-current { box-shadow: 0 0 0 2px var(--wb-bg), 0 0 0 4px var(--wb-accent); z-index: 1; }
      .fbwb-qbtn.is-dim { opacity: 0.22; }
      .fbwb-qbtn.is-collected::after {
        content: "";
        position: absolute;
        top: 2px;
        right: 2px;
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: var(--wb-warn);
      }
      .fbwb-card-foot {
        padding: 10px 12px; border-top: 1px solid var(--wb-border);
        font-size: 11.5px; color: var(--wb-muted);
        display: flex; flex-direction: column; gap: 7px; flex-shrink: 0;
      }
      .fbwb-card-foot-row {
        display: flex; align-items: center; justify-content: space-between; gap: 6px;
      }

      #fbwb-lightbox {
        position: fixed; inset: 0; z-index: 100005; background: rgba(15, 23, 42, 0.86);
        display: flex; align-items: center; justify-content: center; padding: 28px; cursor: zoom-out;
      }
      #fbwb-lightbox img { max-width: 96vw; max-height: 92vh; border-radius: 10px; background: #ffffff; padding: 12px; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5); }

      #fbwb-reopen {
        position: fixed; right: 18px; bottom: 18px; z-index: 99995;
        display: inline-flex; align-items: center; gap: 8px;
      }
      #fbwb-reopen button {
        padding: 9px 14px; border-radius: 999px; border: 1px solid #2563eb;
        background: #2563eb; color: #fff; font-size: 13px; font-weight: 600;
        cursor: pointer; box-shadow: 0 6px 20px rgba(37, 99, 235, 0.35);
      }
      #fbwb-reopen button.secondary {
        background: #0f172a; border-color: #334155;
      }

      #fbwb-toast {
        position: fixed; top: 60px; left: 50%; transform: translateX(-50%);
        z-index: 100001; background: rgba(15, 23, 42, 0.92); color: #fff;
        padding: 8px 15px; border-radius: 8px; font-size: 12.5px;
        pointer-events: none; opacity: 0; transition: opacity 0.2s ease;
      }
      #fbwb-toast.show { opacity: 1; }
      .fbwb-loading-box { padding: 40px 20px; text-align: center; color: var(--wb-muted); display: flex; flex-direction: column; align-items: center; gap: 12px; }

      @media (max-width: 1280px) {
        .fbwb-h-title { max-width: 190px; }
        .fbwb-card-pane { width: 224px; }
      }
      @media (max-width: 960px) {
        .fbwb-body { flex-direction: column; overflow-y: auto; }
        .fbwb-pane { flex: none; overflow: visible; }
        .fbwb-pane-scroll { overflow: visible; }
        .fbwb-card-pane { width: 100%; max-height: 260px; }
      }
    `;
  }

  function showToast(msg) {
    let el = document.getElementById("fbwb-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "fbwb-toast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("show"), 2000);
  }

  function detectExamTitle() {
    const clean = (s) =>
      (s || "")
        .replace(/\s+/g, " ")
        .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, "")
        .replace(/A{1,}(aA*)*/g, "")
        .replace(/分屏|下载|设置|返回/g, "")
        .replace(/\s+/g, " ")
        .trim();

    const specific = [
      document.querySelector('[class*="header-title"], [class*="paper-name"], [class*="exam-name"], [class*="title-text"]')?.textContent,
      document.querySelector("header")?.textContent,
      document.title
    ];
    for (const c of specific) {
      const t = clean(c);
      if (t && t.length >= 4 && !/^粉笔题库$/.test(t)) {
        return t.slice(0, 60);
      }
    }
    return "粉笔行测模考解析";
  }

  function extractMaterialInfo(tiEl) {
    const candidates = Array.from(
      tiEl.querySelectorAll('app-material, [class*="material-content"], [class*="material-body"], [class*="material-text"]')
    );
    if (!candidates.length) return { html: "", text: "" };
    let best = null;
    let bestScore = -1;
    for (const c of candidates) {
      if (c.closest("app-question-choice, .solution-choice-container, app-result-common")) continue;
      const len = (c.textContent || "").replace(/\s+/g, "").length;
      const rich = c.querySelectorAll("table").length * 500 + c.querySelectorAll("img").length * 300;
      const score = len + rich;
      if (score > bestScore && score > 10) {
        best = c;
        bestScore = score;
      }
    }
    if (!best) return { html: "", text: "" };
    return {
      html: Shared.normalizeMediaHtml(best.innerHTML),
      text: (best.textContent || "").replace(/\s+/g, " ").trim()
    };
  }

  function parseSingleSubQuestion(params) {
    const {
      tiEl,
      choiceApp,
      solEl,
      splitLeft,
      seqNum,
      currentModule,
      materialHtml,
      materialText,
      materialGroupId,
      resultLen
    } = params;

    let status = "unknown";
    if (splitLeft?.classList.contains("correct")) status = "correct";
    else if (splitLeft?.classList.contains("wrong")) status = "wrong";

    const headerTxt = (choiceApp.parentElement?.textContent || "").trim();
    let qNum = seqNum;
    if (!materialGroupId) {
      const indexNode =
        choiceApp.querySelector('[class*="question-index"], [class*="index"]') ||
        choiceApp.closest(".draft-sheet-body, .split-left, .question-item")?.querySelector('[class*="question-index"], [class*="index"]');
      const numMatch = (indexNode?.textContent || "").match(/\d+/);
      if (numMatch) qNum = Number(numMatch[0]);
    }
    const typeMatch = (splitLeft?.textContent || headerTxt).match(/(单选题|多选题|判断题)/);
    const qType = typeMatch ? typeMatch[1] : "单选题";

    const stemEl = choiceApp.querySelector("app-format-html");
    const stemHtml = stemEl ? Shared.normalizeMediaHtml(stemEl.innerHTML) : "";
    const stemText = (stemEl?.textContent || "").trim();

    const options = [];
    let correctKey = "";
    let yourKey = "";
    choiceApp.querySelectorAll("li.choice-radio").forEach((li) => {
      const badge = li.querySelector(".input-radio");
      const key = (badge?.textContent || "").trim().slice(0, 1);
      const cls = badge?.className || "";
      const isCorrect = /\bcorrect\b|\bcorrectLost\b/.test(cls);
      const isWrong = /\bwrong\b/.test(cls);
      if (isCorrect) correctKey = key;
      if (isWrong) yourKey = key;
      const p = li.querySelector("label p");
      const html = p ? Shared.normalizeMediaHtml(p.innerHTML) : "";
      const text = (p?.textContent || "").trim();
      const hasMedia = Boolean(p?.querySelector("img, svg"));
      options.push({ key, isCorrect, isWrong, html, text, hasMedia });
    });

    const solScope = solEl || tiEl;
    let accuracy = "";
    let time = "";
    let errorProne = "";
    solScope.querySelectorAll(".overall-item").forEach((item) => {
      const t = (item.querySelector(".overall-item-title")?.textContent || "").trim();
      const v = (item.querySelector(".overall-item-value")?.textContent || "").replace(/\s+/g, "").trim();
      if (t.includes("正确答案") && v) correctKey = v.slice(0, 1);
      if (t.includes("你的答案") && v) yourKey = v.slice(0, 1);
      if (t.includes("正确率")) accuracy = v;
      if (t.includes("用时")) time = v;
      if (t.includes("易错项")) errorProne = v;
    });

    const hasWrongOption = options.some((o) => o.isWrong);
    const hasCorrectLost = options.some((o) => o.isCorrect && o.key !== yourKey && yourKey);
    if (correctKey && yourKey) {
      status = correctKey === yourKey ? "correct" : "wrong";
    } else if (hasWrongOption || hasCorrectLost) {
      status = "wrong";
    } else if (options.some((o) => o.isCorrect)) {
      status = "correct";
      if (!yourKey && correctKey) yourKey = correctKey;
    }

    let analysisRawText = "";
    let analysisRawHtml = "";
    let analysisHasMedia = false;
    let keypoint = "";
    let source = "";
    let note = "";

    solScope.querySelectorAll("app-result-common section.result-common-section").forEach((sec) => {
      if (sec.querySelector("app-discussion-preview")) return;
      const head = (sec.querySelector(".result-common-section-head")?.textContent || "").trim();
      const body = sec.querySelector(".result-common-section-head")?.nextElementSibling;
      if (head === "解析" && body) {
        analysisRawText = (body.innerText || body.textContent || "").trim();
        analysisRawHtml = Shared.normalizeMediaHtml(body.innerHTML);
        analysisHasMedia = Boolean(body.querySelector("img, svg, canvas, table, math, .katex"));
      } else if (head === "考点" && body) {
        keypoint = (body.textContent || "").replace(/\s+/g, " ").trim();
      } else if (head === "来源" && body) {
        source = (body.textContent || "").replace(/\s+/g, " ").trim();
      } else if (head === "笔记" && body) {
        note = (body.textContent || "").replace(/\s+/g, " ").trim();
      }
    });

    const isClozeOptions =
      options.length >= 2 &&
      options.every((o) => !o.hasMedia && /^[\u4e00-\u9fa5]{2,7}(\s+[\u4e00-\u9fa5]{2,7}){1,3}$/.test(o.text));
    const parsedOptions = options.map((o) => ({
      ...o,
      words: isClozeOptions ? o.text.split(/\s+/) : null
    }));

    const item = {
      idx: resultLen,
      num: qNum,
      module: currentModule,
      type: qType,
      loaded: true,
      status,
      stemHtml,
      stemText,
      materialHtml: materialHtml || "",
      materialText: materialText || "",
      materialGroupId: materialGroupId || "",
      options: parsedOptions,
      isClozeOptions,
      correctKey,
      yourKey,
      accuracy,
      time,
      errorProne,
      analysisRawText,
      analysisRawHtml,
      analysisHasMedia,
      keypoint,
      source,
      note,
      el: choiceApp || tiEl
    };
    item.uid = Shared.buildQuestionId(item);
    return item;
  }

  function inferModuleFromExamTitle(title) {
    const t = String(title || "");
    const known = ["政治理论", "常识判断", "数量关系", "言语理解与表达", "判断推理", "资料分析"];
    for (const m of known) {
      if (t.includes(m)) return m;
    }
    if (t.includes("言语")) return "言语理解与表达";
    if (t.includes("判断") || t.includes("图推") || t.includes("类比") || t.includes("定义") || t.includes("逻辑")) return "判断推理";
    if (t.includes("资料")) return "资料分析";
    if (t.includes("数量") || t.includes("数学")) return "数量关系";
    if (t.includes("常识")) return "常识判断";
    if (t.includes("政治")) return "政治理论";
    return "试题";
  }

  function extractQuestionsFromDom() {
    const container = document.querySelector(".tis-container");
    if (!container) return [];

    const result = [];
    let currentModule = inferModuleFromExamTitle(currentExamTitle);
    let seqNum = 0;
    let matGroupSeq = 0;

    Array.from(container.children).forEach((child) => {
      if (child.classList.contains("chapter-container")) {
        const raw = (child.textContent || "").replace(/\s+/g, " ").trim();
        const m = raw.match(/^([^\s(（]+(?:\s*[^\s(（]+)?)/);
        if (m) currentModule = m[1].replace(/[（(]\d+题[)）]/, "").trim();
        return;
      }
      if (!child.classList.contains("ti")) return;

      const choiceApps = Array.from(child.querySelectorAll("app-question-choice"));
      const solContainers = Array.from(child.querySelectorAll(".solution-choice-container"));

      if (choiceApps.length === 0) {
        seqNum += 1;
        const splitLeft = child.querySelector(".split-left");
        let status = "unknown";
        if (splitLeft?.classList.contains("correct")) status = "correct";
        else if (splitLeft?.classList.contains("wrong")) status = "wrong";
        result.push({
          idx: result.length,
          num: seqNum,
          module: currentModule,
          loaded: false,
          status,
          uid: "",
          el: child
        });
        return;
      }

      if (choiceApps.length > 1) {
        matGroupSeq += 1;
        const groupId = `mat-g${matGroupSeq}`;
        const mat = extractMaterialInfo(child);

        choiceApps.forEach((ca, subIdx) => {
          seqNum += 1;
          const splitLeft = ca.closest(".split-left");
          const pairedSol =
            solContainers[subIdx] ||
            splitLeft?.nextElementSibling?.querySelector?.(".solution-choice-container") ||
            null;

          result.push(
            parseSingleSubQuestion({
              tiEl: child,
              choiceApp: ca,
              solEl: pairedSol,
              splitLeft: null,
              seqNum,
              currentModule,
              materialHtml: mat.html,
              materialText: mat.text,
              materialGroupId: groupId,
              resultLen: result.length
            })
          );
        });
        return;
      }

      seqNum += 1;
      const ca = choiceApps[0];
      const splitLeft = child.querySelector(".split-left");
      const solEl = solContainers[0] || child;
      const mat = extractMaterialInfo(child);
      result.push(
        parseSingleSubQuestion({
          tiEl: child,
          choiceApp: ca,
          solEl,
          splitLeft,
          seqNum,
          currentModule,
          materialHtml: mat.html,
          materialText: mat.text,
          materialGroupId: "",
          resultLen: result.length
        })
      );
    });

    return result;
  }

  // 把内部题目对象转为可序列化的错题存储记录
  function toMistakeRecord(q) {
    return {
      id: q.uid,
      examTitle: currentExamTitle,
      examUrl: location.href,
      num: q.num,
      module: q.module,
      type: q.type,
      status: q.status,
      stemHtml: q.stemHtml,
      stemText: q.stemText,
      materialHtml: q.materialHtml,
      materialText: q.materialText,
      materialGroupId: q.materialGroupId ? `${Shared.hashText(currentExamTitle)}_${q.materialGroupId}` : "",
      options: q.options,
      isClozeOptions: q.isClozeOptions,
      correctKey: q.correctKey,
      yourKey: q.yourKey,
      accuracy: q.accuracy,
      time: q.time,
      errorProne: q.errorProne,
      analysisRawText: q.analysisRawText,
      analysisRawHtml: q.analysisRawHtml,
      analysisHasMedia: q.analysisHasMedia,
      keypoint: q.keypoint,
      source: q.source,
      note: q.note
    };
  }

  async function toggleCollectSingle(q) {
    if (!q || !q.loaded || !q.uid) {
      showToast("题目尚未加载完成");
      return;
    }
    if (collectedIds.has(q.uid)) {
      const resp = await sendMsg({ type: "DELETE_MISTAKES", ids: [q.uid] });
      if (resp?.ok) {
        collectedIds.delete(q.uid);
        render();
        showToast(`已从错题本移除第 ${q.num} 题`);
      } else {
        showToast("移除失败：" + (resp?.error || "请刷新页面重试"));
      }
      return;
    }
    const resp = await sendMsg({ type: "UPSERT_MISTAKES", records: [toMistakeRecord(q)] });
    if (resp?.ok) {
      collectedIds.add(q.uid);
      render();
      showToast(`已收入错题本（第 ${q.num} 题，库共 ${resp.total} 题）`);
    } else {
      showToast("收录失败：" + (resp?.error || "请刷新页面重试"));
    }
  }

  function buildExamSummary() {
    const loaded = questions.filter((q) => q.loaded && (q.status === "correct" || q.status === "wrong"));
    if (!loaded.length) return null;
    const modMap = {};
    let correctCount = 0;
    loaded.forEach((q) => {
      const m = q.module || "未分类";
      if (!modMap[m]) modMap[m] = { name: m, correct: 0, total: 0 };
      modMap[m].total += 1;
      if (q.status === "correct") {
        modMap[m].correct += 1;
        correctCount += 1;
      }
    });
    return {
      id: `exam_${Shared.hashText(currentExamTitle)}`,
      title: currentExamTitle,
      date: new Date().toISOString().slice(0, 10),
      totalQuestions: loaded.length,
      correctCount,
      url: location.href,
      modules: Object.values(modMap),
      source: "fenbi-auto"
    };
  }

  async function collectAllWrongInExam() {
    const loadedWrong = questions.filter((q) => q.loaded && q.status === "wrong" && q.uid);
    if (!loadedWrong.length) {
      showToast("当前试卷没有已加载的错题");
      return;
    }
    const records = loadedWrong.map(toMistakeRecord);
    const examSummary = buildExamSummary();
    const resp = await sendMsg({ type: "UPSERT_MISTAKES", records, examSummary });
    if (resp?.ok) {
      records.forEach((r) => collectedIds.add(r.id));
      render();
      showToast(`整卷已同步：新增 ${resp.added} 错题，已同步套题成绩（库共 ${resp.total} 题）`);
    } else {
      showToast("批量收录失败：" + (resp?.error || "请刷新重试"));
    }
  }

  function renderOptionsBlock(q, masked, includeStem = false) {
    const statusColor = q.status === "correct" ? "var(--wb-ok)" : q.status === "wrong" ? "var(--wb-err)" : "var(--wb-muted)";
    return `
      <div class="fbwb-options-block">
        ${
          includeStem
            ? `
          <div class="fbwb-sec-head">
            <span class="fbwb-sec-title"><span class="fbwb-sec-bar"></span>题目与选项</span>
          </div>
          <div class="fbwb-mid-question">
            <div class="fbwb-qmeta">
              <span class="fbwb-qnum" style="font-size:17px;color:${statusColor}">${q.num}.</span>
              <span class="fbwb-chip">${escapeHtml(q.type)}</span>
              <span class="fbwb-chip">${escapeHtml(q.module)}</span>
              ${
                masked
                  ? `<span class="fbwb-chip-warn">遮罩自测中</span>`
                  : q.status === "correct"
                  ? `<span class="fbwb-chip-ok">✓ 回答正确</span>`
                  : q.status === "wrong"
                  ? `<span class="fbwb-chip-err">✗ 回答错误</span>`
                  : ""
              }
            </div>
            <div class="fbwb-stem">${Shared.renderStemHtml(q, { masked, activeBlank })}</div>
          </div>
        `
            : ""
        }
        <div class="fbwb-options">
          ${q.options
            .map((opt) => {
              const cls = ["fbwb-opt"];
              let tag = "";
              if (!masked) {
                if (opt.isCorrect || (q.correctKey && opt.key === q.correctKey)) {
                  cls.push("is-ok");
                  const isMine = opt.key === q.yourKey;
                  tag = `<span class="fbwb-opt-tag">${isMine ? "✓ 正确 · 你的答案" : "✓ 正确答案"}</span>`;
                } else if (opt.isWrong || (q.status === "wrong" && opt.key === q.yourKey)) {
                  cls.push("is-err");
                  tag = `<span class="fbwb-opt-tag">✗ 你的答案</span>`;
                }
              }

              const contentHtml =
                prefs.splitOptions && q.isClozeOptions && opt.words
                  ? `<div class="fbwb-word-grid" style="grid-template-columns:repeat(${opt.words.length},minmax(0,1fr))">${opt.words
                      .map(
                        (w, wi) =>
                          `<span class="fbwb-word-pill${activeBlank === wi ? " active" : ""}" data-blank="${wi}"><b>${wi + 1}</b>${escapeHtml(w)}</span>`
                      )
                      .join("")}</div>`
                  : `<div class="fbwb-opt-text">${opt.html}</div>`;

              return `
                <div class="${cls.join(" ")}">
                  <div class="fbwb-opt-main">
                    <span class="fbwb-opt-letter">${escapeHtml(opt.key)}</span>
                    ${contentHtml}
                  </div>
                  ${tag}
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `;
  }

  function renderMaterialFullPane(q, isCollected) {
    const siblings = q.materialGroupId
      ? questions.filter((x) => x.materialGroupId === q.materialGroupId)
      : [];
    const rangeLabel =
      siblings.length > 1
        ? `本组材料（${siblings[0].num}–${siblings[siblings.length - 1].num}）`
        : "背景材料";

    return `
      <div class="fbwb-material-full">
        <div class="fbwb-material-head">
          <div class="fbwb-material-title">
            <span>📄 ${rangeLabel}</span>
            ${
              siblings.length > 1
                ? `<div class="fbwb-mat-subs">${siblings
                    .map((sq) => {
                      const cls = ["fbwb-mat-sub"];
                      if (sq.status === "correct") cls.push("is-ok");
                      else if (sq.status === "wrong") cls.push("is-err");
                      if (sq.idx === q.idx) cls.push("is-cur");
                      return `<button type="button" class="${cls.join(" ")}" data-jump="${sq.idx}" title="切换到第 ${sq.num} 题">${sq.num}</button>`;
                    })
                    .join("")}</div>`
                : ""
            }
          </div>
          <div class="fbwb-qactions">
            <button type="button" class="fbwb-btn ${isCollected ? "ok-ghost" : "warn-ghost"}" id="fbwb-btn-collect-one" style="height:26px;font-size:11.5px;" title="收录或移出本题 (S)">${isCollected ? "★ 已收录" : "☆ 收录此题"}</button>
            <button type="button" class="fbwb-btn" id="fbwb-btn-locate" style="height:26px;font-size:11.5px;" title="回到原版页面此题">📌 原版 / 评论</button>
          </div>
        </div>
        <div class="fbwb-material" data-mat-gid="${escapeHtml(q.materialGroupId || "single-" + q.num)}">${q.materialHtml}</div>
      </div>
    `;
  }

  function renderCardSidebar() {
    const groups = [];
    const map = new Map();
    questions.forEach((q) => {
      if (!map.has(q.module)) {
        const g = { name: q.module, items: [] };
        map.set(q.module, g);
        groups.push(g);
      }
      map.get(q.module).items.push(q);
    });

    const okCount = questions.filter((q) => q.status === "correct").length;
    const errCount = questions.filter((q) => q.status === "wrong").length;
    const loadedCount = questions.filter((q) => q.loaded).length;
    const examCollectedCount = questions.filter((q) => q.uid && collectedIds.has(q.uid)).length;
    const graded = okCount + errCount;
    const pct = graded ? Math.round((okCount / graded) * 100) : 0;

    return `
      <aside class="fbwb-card fbwb-card-pane">
        <div class="fbwb-card-head">
          <b>答题卡</b>
          <span style="font-variant-numeric:tabular-nums">
            <span style="color:var(--wb-ok);font-weight:700">对 ${okCount}</span>
            <span style="color:var(--wb-muted);margin:0 4px">·</span>
            <span style="color:var(--wb-err);font-weight:700">错 ${errCount}</span>
            ${graded ? `<span style="color:var(--wb-muted);margin-left:5px">${pct}%</span>` : ""}
          </span>
        </div>
        <div class="fbwb-card-scroll">
          ${groups
            .map((g) => {
              const gOk = g.items.filter((x) => x.status === "correct").length;
              const gErr = g.items.filter((x) => x.status === "wrong").length;
              const gTotal = gOk + gErr || g.items.length;
              const gPct = gTotal ? Math.round((gOk / gTotal) * 100) : 0;
              return `
                <div>
                  <div class="fbwb-mod-title">
                    <span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(g.name)}</span>
                    <span style="font-variant-numeric:tabular-nums;flex-shrink:0">${gOk}/${g.items.length}</span>
                  </div>
                  <div class="fbwb-mod-bar"><div style="width:${gPct}%"></div></div>
                  <div class="fbwb-grid">
                    ${g.items
                      .map((q) => {
                        const cls = ["fbwb-qbtn"];
                        if (q.status === "correct") cls.push("is-ok");
                        else if (q.status === "wrong") cls.push("is-err");
                        if (q.idx === currentIndex) cls.push("is-current");
                        if (prefs.wrongOnly && q.status === "correct") cls.push("is-dim");
                        if (q.uid && collectedIds.has(q.uid)) cls.push("is-collected");
                        return `<button type="button" class="${cls.join(" ")}" data-jump="${q.idx}" title="第 ${q.num} 题${q.uid && collectedIds.has(q.uid) ? "（已收录至错题本）" : ""}">${q.num}</button>`;
                      })
                      .join("")}
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
        <div class="fbwb-card-foot">
          <div class="fbwb-card-foot-row">
            <span>已加载 ${loadedCount}/${questions.length} · 已收 ${examCollectedCount}</span>
            <button type="button" class="fbwb-btn" id="fbwb-btn-resync" style="height:24px;padding:0 7px;font-size:11px;">同步</button>
          </div>
          <button type="button" class="fbwb-btn warn-ghost" id="fbwb-btn-collect-all" style="width:100%;height:28px;font-size:12px;">📥 一键收录本卷全部错题 (${errCount})</button>
        </div>
      </aside>
    `;
  }

  function triggerLoadForQuestion(idx) {
    const q = questions[idx];
    if (!q || !q.el) return;
    const html = document.documentElement;
    const wasLocked = html.classList.contains("fbwb-lock");
    if (wasLocked) html.classList.remove("fbwb-lock");
    q.el.scrollIntoView({ behavior: "auto", block: "center" });
    setTimeout(() => {
      if (wasLocked && prefs.enabled && isSolutionPage()) html.classList.add("fbwb-lock");
      syncAndRender(false);
    }, 350);
    setTimeout(() => syncAndRender(false), 900);
  }

  function openLightbox(src) {
    let lb = document.getElementById("fbwb-lightbox");
    if (!lb) {
      lb = document.createElement("div");
      lb.id = "fbwb-lightbox";
      lb.innerHTML = `<img alt="放大预览" />`;
      lb.addEventListener("click", () => lb.remove());
      document.body.appendChild(lb);
    }
    lb.querySelector("img").src = src;
  }

  function render() {
    if (!isSolutionPage()) {
      removeWorkbench();
      return;
    }

    injectStyles();

    if (!prefs.enabled) {
      removeWorkbench();
      ensureReopenButton();
      return;
    }

    const reopen = document.getElementById("fbwb-reopen");
    if (reopen) reopen.remove();
    document.documentElement.classList.add("fbwb-lock");

    let root = document.getElementById("fbwb-root");
    if (!root) {
      root = document.createElement("div");
      root.id = "fbwb-root";
      document.body.appendChild(root);
    }
    root.setAttribute("data-theme", prefs.theme);
    root.style.setProperty("--wb-fs", `${prefs.fontSize}px`);

    if (!questions.length) {
      root.innerHTML = `
        <header class="fbwb-header">
          <div class="fbwb-h-left">
            <span class="fbwb-h-title">${escapeHtml(currentExamTitle)}</span>
            <span class="fbwb-badge-accent">专注复盘</span>
          </div>
          <div class="fbwb-h-right">
            <button type="button" class="fbwb-btn primary-ghost" id="fbwb-btn-open-book">📚 错题本 (${collectedIds.size})</button>
            <button type="button" class="fbwb-btn" id="fbwb-btn-exit">退出专注 / 原版</button>
          </div>
        </header>
        <div class="fbwb-body">
          <div class="fbwb-card fbwb-pane">
            <div class="fbwb-loading-box">
              <div style="font-size:15px;font-weight:600;color:var(--wb-text)">正在读取粉笔题目数据...</div>
              <div>如果页面刚打开，请稍等 1-2 秒</div>
              <button type="button" class="fbwb-btn primary-ghost" id="fbwb-btn-resync">立即重试</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector("#fbwb-btn-exit")?.addEventListener("click", exitWorkbench);
      root.querySelector("#fbwb-btn-resync")?.addEventListener("click", () => syncAndRender(true));
      root.querySelector("#fbwb-btn-open-book")?.addEventListener("click", () => sendMsg({ type: "OPEN_MISTAKE_BOOK" }));
      return;
    }

    if (currentIndex >= questions.length) currentIndex = questions.length - 1;
    if (currentIndex < 0) currentIndex = 0;

    const q = questions[currentIndex];
    const isCollected = Boolean(q.uid && collectedIds.has(q.uid));
    const masked = prefs.maskMode && !maskRevealed;
    const accNum = parseInt(String(q.accuracy || "").replace(/\D/g, ""), 10);
    const isHard = !isNaN(accNum) && accNum < 30;
    const isTrapHit = q.status === "wrong" && q.yourKey && q.errorProne && q.yourKey === q.errorProne;
    const statusText = q.status === "correct" ? "答对" : q.status === "wrong" ? "答错" : "未判";
    const statusColor = q.status === "correct" ? "var(--wb-ok)" : q.status === "wrong" ? "var(--wb-err)" : "var(--wb-muted)";

    root.innerHTML = `
      <header class="fbwb-header">
        <div class="fbwb-h-left">
          <button type="button" class="fbwb-btn" id="fbwb-btn-exit" title="返回原版页面 (Esc)">← 原版</button>
          <span class="fbwb-h-title" title="${escapeHtml(currentExamTitle)}">${escapeHtml(currentExamTitle)}</span>
          <span class="fbwb-badge-accent">专注复盘</span>
        </div>
        <div class="fbwb-h-right">
          <button type="button" class="fbwb-btn primary-ghost" id="fbwb-btn-open-book" title="打开错题本汇总页">📚 错题本 (${collectedIds.size})</button>
          <div class="fbwb-divider"></div>
          <span class="fbwb-status-pill">
            <span>第 <b>${q.num}</b> 题</span>
            <span>·</span>
            <span style="color:${statusColor};font-weight:700">${statusText}</span>
          </span>
          <button type="button" class="fbwb-btn" id="fbwb-btn-prev" title="上一题 (← / K)">←</button>
          <button type="button" class="fbwb-btn" id="fbwb-btn-next" title="下一题 (→ / J)">→</button>
          <div class="fbwb-divider"></div>
          <div class="fbwb-seg" title="切换皮肤 (T)">
            <button type="button" data-theme="light" class="${prefs.theme === "light" ? "active" : ""}">浅</button>
            <button type="button" data-theme="paper" class="${prefs.theme === "paper" ? "active" : ""}">暖</button>
            <button type="button" data-theme="dark" class="${prefs.theme === "dark" ? "active" : ""}">暗</button>
          </div>
          <button type="button" class="fbwb-btn${prefs.maskMode ? " active" : ""}" id="fbwb-btn-mask" title="重做遮罩 (Space)">遮罩</button>
          <button type="button" class="fbwb-btn${prefs.wrongOnly ? " active" : ""}" id="fbwb-btn-wrong" title="只看错题 (E)">错题</button>
          <button type="button" class="fbwb-btn${prefs.showCard ? " active" : ""}" id="fbwb-btn-card" title="开关右侧答题卡 (C)">答题卡</button>
          <button type="button" class="fbwb-btn" id="fbwb-btn-font-dec" title="缩小字号" style="padding:0 6px;">A-</button>
          <button type="button" class="fbwb-btn" id="fbwb-btn-font-inc" title="放大字号" style="padding:0 6px;">A+</button>
        </div>
      </header>

      <div class="fbwb-body">
        ${
          !q.loaded
            ? `
          <section class="fbwb-card fbwb-pane fbwb-pane-stem">
            <div class="fbwb-loading-box">
              <div style="font-size:16px;font-weight:700;color:var(--wb-text)">正在懒加载第 ${q.num} 题...</div>
              <div>已自动触发粉笔原页面加载此题内容</div>
              <button type="button" class="fbwb-btn primary-ghost" id="fbwb-btn-force-load">重新加载此题</button>
            </div>
          </section>
          <section class="fbwb-card fbwb-pane fbwb-pane-mid" style="align-items:center;justify-content:center;color:var(--wb-muted);">
            加载完成后将自动显示解析与选项
          </section>
        `
            : `
          <!-- 左栏：仅资料分析铺满展示材料；其他题型保持题干+选项 -->
          <section class="fbwb-card fbwb-pane fbwb-pane-stem${q.materialHtml ? " has-material" : ""}">
            ${
              q.materialHtml
                ? renderMaterialFullPane(q, isCollected)
                : `
              <div class="fbwb-pane-scroll">
                <div class="fbwb-qhead">
                  <div class="fbwb-qmeta">
                    <span class="fbwb-qnum" style="color:${statusColor}">${q.num}.</span>
                    <span class="fbwb-chip">${escapeHtml(q.type)}</span>
                    <span class="fbwb-chip">${escapeHtml(q.module)}</span>
                    ${
                      masked
                        ? `<span class="fbwb-chip-warn">遮罩自测中</span>`
                        : q.status === "correct"
                        ? `<span class="fbwb-chip-ok">✓ 回答正确</span>`
                        : q.status === "wrong"
                        ? `<span class="fbwb-chip-err">✗ 回答错误</span>`
                        : ""
                    }
                  </div>
                  <div class="fbwb-qactions">
                    <button type="button" class="fbwb-btn ${isCollected ? "ok-ghost" : "warn-ghost"}" id="fbwb-btn-collect-one" style="height:26px;font-size:11.5px;" title="收录或移出本题 (S)">${isCollected ? "★ 已收录" : "☆ 收录此题"}</button>
                    <button type="button" class="fbwb-btn" id="fbwb-btn-locate" style="height:26px;font-size:11.5px;" title="回到原版页面此题">📌 原版 / 评论</button>
                  </div>
                </div>

                <div class="fbwb-stem">${Shared.renderStemHtml(q, { masked, activeBlank })}</div>

                ${renderOptionsBlock(q, masked, false)}
              </div>
            `
            }
            <div class="fbwb-pane-foot">
              <span>${q.materialHtml ? "材料已铺满左栏 · 点击图表可放大 · 题目与选项在右侧解析下方" : q.isClozeOptions ? "点击题干横线或选项词可联动高亮对应空" : "专注单题模式 · 按 S 键快速收录当前题"}</span>
              <span>
                <kbd class="fbwb-kbd">←</kbd><kbd class="fbwb-kbd">→</kbd> 切题
                <kbd class="fbwb-kbd">S</kbd> 收录
                <kbd class="fbwb-kbd">Space</kbd> ${masked ? "揭晓" : "遮罩"}
                <kbd class="fbwb-kbd">E</kbd> 错题
              </span>
            </div>
          </section>

          <!-- 中栏：统计条 + 结构化解析 + (仅资料分析：题目与选项) + 考点/来源 -->
          <section class="fbwb-card fbwb-pane fbwb-pane-mid">
            <div class="fbwb-pane-scroll">
              <div class="fbwb-stats-wrap">
                <div class="fbwb-stats${masked ? " fbwb-blur" : ""}">
                  <div>
                    <div class="fbwb-stat-val" style="color:var(--wb-ok)">${escapeHtml(q.correctKey || "-")}</div>
                    <div class="fbwb-stat-lbl">正确答案</div>
                  </div>
                  ${
                    q.status === "wrong" && q.yourKey
                      ? `<div><div class="fbwb-stat-val" style="color:var(--wb-err)">${escapeHtml(q.yourKey)}</div><div class="fbwb-stat-lbl">你的答案</div></div>`
                      : ""
                  }
                  <div>
                    <div class="fbwb-stat-val" style="color:${isHard ? "var(--wb-err)" : "var(--wb-accent)"}">${escapeHtml(q.accuracy || "-")}</div>
                    <div class="fbwb-stat-lbl">全站正确率${isHard ? ' <span style="color:var(--wb-err);font-weight:700">难</span>' : ""}</div>
                  </div>
                  <div>
                    <div class="fbwb-stat-val">${escapeHtml(q.time || "-")}</div>
                    <div class="fbwb-stat-lbl">答题用时</div>
                  </div>
                  ${
                    q.errorProne
                      ? `<div><div class="fbwb-stat-val" style="color:var(--wb-warn)">${escapeHtml(q.errorProne)}</div><div class="fbwb-stat-lbl">${isTrapHit ? "⚠ 踩中易错" : "易错项"}</div></div>`
                      : ""
                  }
                </div>
                ${
                  masked
                    ? `<div class="fbwb-reveal-overlay"><button type="button" class="fbwb-reveal-btn" id="fbwb-btn-reveal">👁 点击揭晓答案与解析（或按 Space）</button></div>`
                    : ""
                }
              </div>

              <div class="fbwb-sec-head">
                <span class="fbwb-sec-title"><span class="fbwb-sec-bar"></span>解析</span>
                <div style="display:flex;align-items:center;gap:6px;">
                  ${activeBlank >= 0 ? `<button type="button" class="fbwb-btn primary-ghost" id="fbwb-btn-clear-blank" style="height:24px;font-size:11.5px;">已联动第 ${activeBlank + 1} 空 ×</button>` : ""}
                  <button type="button" class="fbwb-btn" id="fbwb-btn-smart" style="height:24px;font-size:11.5px;">${prefs.smartAnalysis ? "智能高亮：开" : "智能高亮：关"}</button>
                </div>
              </div>

              <div class="${masked ? "fbwb-blur" : ""}">${Shared.renderAnalysisHtml(q, { smartAnalysis: prefs.smartAnalysis, activeBlank })}</div>

              ${q.materialHtml ? renderOptionsBlock(q, masked, true) : ""}

              ${
                q.keypoint || q.source || q.note
                  ? `
                <div class="fbwb-meta-row${masked ? " fbwb-blur" : ""}">
                  ${q.keypoint ? `<div class="fbwb-meta-tag"><b>考点</b>${escapeHtml(q.keypoint)}</div>` : ""}
                  ${q.source ? `<div class="fbwb-meta-tag"><b>来源</b>${escapeHtml(q.source)}</div>` : ""}
                  ${q.note ? `<div class="fbwb-meta-tag"><b>笔记</b>${escapeHtml(q.note)}</div>` : ""}
                </div>
              `
                  : ""
              }
            </div>
          </section>
        `
        }

        ${prefs.showCard ? renderCardSidebar() : ""}
      </div>
    `;

    bindWorkbenchEvents(root, q);

    const matEl = root.querySelector(".fbwb-material");
    if (matEl) {
      const gid = matEl.getAttribute("data-mat-gid") || "";
      if (gid && materialScrollCache[gid]) {
        matEl.scrollTop = materialScrollCache[gid];
      }
      matEl.addEventListener("scroll", () => {
        if (gid) materialScrollCache[gid] = matEl.scrollTop;
      });
    }

    root.querySelectorAll(".fbwb-raw-analysis img").forEach((img) => {
      const markIfLarge = () => {
        const w = img.naturalWidth || img.width || 0;
        const h = img.naturalHeight || img.height || 0;
        if (h > 110 || (w > 460 && h > 95)) {
          img.classList.add("fbwb-no-invert");
        }
      };
      if (img.complete) markIfLarge();
      else img.addEventListener("load", markIfLarge, { once: true });
    });
  }

  function bindWorkbenchEvents(root, q) {
    root.querySelector("#fbwb-btn-exit")?.addEventListener("click", exitWorkbench);
    root.querySelector("#fbwb-btn-open-book")?.addEventListener("click", () => sendMsg({ type: "OPEN_MISTAKE_BOOK" }));
    root.querySelector("#fbwb-btn-collect-one")?.addEventListener("click", () => toggleCollectSingle(q));
    root.querySelector("#fbwb-btn-collect-all")?.addEventListener("click", collectAllWrongInExam);
    root.querySelector("#fbwb-btn-prev")?.addEventListener("click", () => stepQuestion(-1));
    root.querySelector("#fbwb-btn-next")?.addEventListener("click", () => stepQuestion(1));
    root.querySelector("#fbwb-btn-reveal")?.addEventListener("click", () => {
      maskRevealed = true;
      render();
    });
    root.querySelector("#fbwb-btn-resync")?.addEventListener("click", () => syncAndRender(true));
    root.querySelector("#fbwb-btn-force-load")?.addEventListener("click", () => triggerLoadForQuestion(currentIndex));
    root.querySelector("#fbwb-btn-clear-blank")?.addEventListener("click", () => {
      activeBlank = -1;
      render();
    });
    root.querySelector("#fbwb-btn-smart")?.addEventListener("click", () => {
      prefs.smartAnalysis = !prefs.smartAnalysis;
      savePrefs();
      render();
    });
    root.querySelectorAll(".fbwb-material img, .fbwb-stem img, .fbwb-opt-text img").forEach((img) => {
      img.addEventListener("click", (e) => {
        e.stopPropagation();
        if (img.src) openLightbox(img.src);
      });
    });
    root.querySelector("#fbwb-btn-mask")?.addEventListener("click", () => {
      prefs.maskMode = !prefs.maskMode;
      maskRevealed = false;
      savePrefs();
      render();
      showToast(prefs.maskMode ? "已开启重做遮罩（选项保持清晰可做题）" : "已关闭重做遮罩");
    });
    root.querySelector("#fbwb-btn-wrong")?.addEventListener("click", () => toggleWrongOnly());
    root.querySelector("#fbwb-btn-card")?.addEventListener("click", () => {
      prefs.showCard = !prefs.showCard;
      savePrefs();
      render();
    });
    root.querySelector("#fbwb-btn-font-dec")?.addEventListener("click", () => {
      prefs.fontSize = Math.max(13, prefs.fontSize - 1);
      savePrefs();
      render();
    });
    root.querySelector("#fbwb-btn-font-inc")?.addEventListener("click", () => {
      prefs.fontSize = Math.min(19, prefs.fontSize + 1);
      savePrefs();
      render();
    });
    root.querySelector("#fbwb-btn-locate")?.addEventListener("click", () => {
      exitWorkbench();
      if (q?.el) {
        setTimeout(() => q.el.scrollIntoView({ behavior: "smooth", block: "center" }), 120);
      }
    });
    root.querySelectorAll("[data-theme]").forEach((btn) => {
      btn.addEventListener("click", () => {
        prefs.theme = btn.getAttribute("data-theme");
        savePrefs();
        render();
      });
    });
    root.querySelectorAll("[data-jump]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-jump"));
        selectQuestion(idx);
      });
    });
    root.querySelectorAll("[data-blank]").forEach((el) => {
      el.addEventListener("click", () => {
        const b = Number(el.getAttribute("data-blank"));
        activeBlank = activeBlank === b ? -1 : b;
        render();
      });
    });
  }

  function selectQuestion(idx) {
    if (idx < 0 || idx >= questions.length) return;
    currentIndex = idx;
    activeBlank = -1;
    maskRevealed = false;
    render();
    if (!questions[idx].loaded) {
      triggerLoadForQuestion(idx);
    }
    requestAnimationFrame(() => {
      const curBtn = document.querySelector(`.fbwb-qbtn[data-jump="${idx}"]`);
      curBtn?.scrollIntoView({ block: "nearest" });
    });
  }

  function stepQuestion(delta) {
    if (!questions.length) return;
    const pool = prefs.wrongOnly
      ? questions.filter((q) => q.status === "wrong").map((q) => q.idx)
      : questions.map((q) => q.idx);
    if (!pool.length) {
      showToast("当前没有筛选到错题");
      return;
    }
    const pos = pool.indexOf(currentIndex);
    const nextPos = pos < 0 ? 0 : (pos + delta + pool.length) % pool.length;
    selectQuestion(pool[nextPos]);
  }

  function toggleWrongOnly() {
    prefs.wrongOnly = !prefs.wrongOnly;
    savePrefs();
    if (prefs.wrongOnly && questions[currentIndex]?.status !== "wrong") {
      const firstWrong = questions.find((q) => q.status === "wrong");
      if (firstWrong) currentIndex = firstWrong.idx;
    }
    render();
    showToast(prefs.wrongOnly ? "已筛选：只看错题" : "已显示全部题目");
  }

  function exitWorkbench() {
    prefs.enabled = false;
    savePrefs();
    removeWorkbench();
    ensureReopenButton();
    showToast("已切回粉笔原版，右下角可随时重新进入专注复盘");
  }

  function removeWorkbench() {
    const root = document.getElementById("fbwb-root");
    if (root) root.remove();
    document.documentElement.classList.remove("fbwb-lock");
  }

  function ensureReopenButton() {
    if (!isSolutionPage()) {
      const old = document.getElementById("fbwb-reopen");
      if (old) old.remove();
      return;
    }
    if (document.getElementById("fbwb-reopen")) return;
    const wrap = document.createElement("div");
    wrap.id = "fbwb-reopen";
    const btnBook = document.createElement("button");
    btnBook.type = "button";
    btnBook.className = "secondary";
    btnBook.textContent = "📚 错题本";
    btnBook.addEventListener("click", () => sendMsg({ type: "OPEN_MISTAKE_BOOK" }));

    const btnOpen = document.createElement("button");
    btnOpen.type = "button";
    btnOpen.textContent = "✨ 进入专注复盘";
    btnOpen.addEventListener("click", () => {
      prefs.enabled = true;
      savePrefs();
      syncAndRender(true);
    });
    wrap.append(btnBook, btnOpen);
    document.body.appendChild(wrap);
  }

  async function syncAndRender(notify) {
    if (isSyncing) return;
    isSyncing = true;
    try {
      if (!isSolutionPage()) {
        removeWorkbench();
        ensureReopenButton();
        return;
      }
      await refreshCollectedIds();
      currentExamTitle = detectExamTitle();
      const fresh = extractQuestionsFromDom();
      const prevLen = questions.filter((q) => q.loaded).length;
      const newLen = fresh.filter((q) => q.loaded).length;
      questions = fresh;

      if (prevLen === 0 && newLen > 0 && !questions[currentIndex]?.loaded) {
        const firstLoaded = questions.find((q) => q.loaded);
        if (firstLoaded) currentIndex = firstLoaded.idx;
      }

      render();
      if (notify) {
        showToast(`已同步：${newLen}/${questions.length} 题`);
      }
    } finally {
      isSyncing = false;
    }
  }

  function scheduleSync(delay = 250) {
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncTimer = null;
      syncAndRender(false);
    }, delay);
  }

  // 响应来自 Popup 的快捷指令（如“一键收集当前页错题”）
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "COLLECT_CURRENT_EXAM") {
      if (!isSolutionPage()) {
        sendResponse({ ok: false, error: "当前标签页不是粉笔解析页" });
        return;
      }
      (async () => {
        if (!questions.length) {
          currentExamTitle = detectExamTitle();
          questions = extractQuestionsFromDom();
        }
        const loadedWrong = questions.filter((q) => q.loaded && q.status === "wrong" && q.uid);
        if (!loadedWrong.length) {
          sendResponse({ ok: false, error: "未检测到已加载的错题，请先等待页面加载完毕" });
          return;
        }
        const records = loadedWrong.map(toMistakeRecord);
        const examSummary = buildExamSummary();
        const resp = await sendMsg({ type: "UPSERT_MISTAKES", records, examSummary });
        if (resp?.ok) {
          records.forEach((r) => collectedIds.add(r.id));
          render();
        }
        sendResponse(resp);
      })();
      return true;
    }
    if (msg?.type === "GET_PAGE_STATUS") {
      const errCount = questions.filter((q) => q.loaded && q.status === "wrong").length;
      sendResponse({
        ok: true,
        isSolution: isSolutionPage(),
        examTitle: currentExamTitle,
        total: questions.length,
        wrongCount: errCount
      });
    }
  });

  window.addEventListener("keydown", (e) => {
    if (!isSolutionPage() || !prefs.enabled) return;
    const tag = (e.target?.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || e.target?.isContentEditable) return;

    if (e.key === "ArrowRight" || e.key.toLowerCase() === "j") {
      e.preventDefault();
      stepQuestion(1);
    } else if (e.key === "ArrowLeft" || e.key.toLowerCase() === "k") {
      e.preventDefault();
      stepQuestion(-1);
    } else if (e.key === " ") {
      e.preventDefault();
      if (!prefs.maskMode) {
        prefs.maskMode = true;
        maskRevealed = false;
      } else {
        maskRevealed = !maskRevealed;
      }
      savePrefs();
      render();
    } else if (e.key.toLowerCase() === "s") {
      e.preventDefault();
      toggleCollectSingle(questions[currentIndex]);
    } else if (e.key.toLowerCase() === "e") {
      toggleWrongOnly();
    } else if (e.key.toLowerCase() === "c") {
      prefs.showCard = !prefs.showCard;
      savePrefs();
      render();
    } else if (e.key.toLowerCase() === "t") {
      const order = ["light", "paper", "dark"];
      const names = { light: "纯净浅色", paper: "护眼暖纸", dark: "夜间深色" };
      prefs.theme = order[(order.indexOf(prefs.theme) + 1) % order.length];
      savePrefs();
      render();
      showToast(`已切换皮肤：${names[prefs.theme]}`);
    } else if (e.key === "Escape") {
      const lb = document.getElementById("fbwb-lightbox");
      if (lb) {
        lb.remove();
        return;
      }
      exitWorkbench();
    }
  });

  function isOwnMutation(node) {
    if (!node || node.nodeType !== 1) return false;
    return Boolean(
      node.id === "fbwb-root" ||
        node.id === "fbwb-reopen" ||
        node.id === "fbwb-toast" ||
        node.id === "fbwb-style" ||
        node.id === "fbwb-lightbox" ||
        node.closest?.("#fbwb-root")
    );
  }

  function startObserver() {
    if (observer) return;
    observer = new MutationObserver((mutations) => {
      if (isSyncing) return;
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        questions = [];
        currentIndex = 0;
        activeBlank = -1;
        maskRevealed = false;
        scheduleSync(300);
        return;
      }
      const relevant = mutations.some((m) => {
        if (isOwnMutation(m.target)) return false;
        for (const n of m.addedNodes) {
          if (!isOwnMutation(n)) return true;
        }
        return false;
      });
      if (relevant) scheduleSync(450);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  setTimeout(() => {
    injectStyles();
    syncAndRender(false);
    startObserver();
  }, 600);
})();
