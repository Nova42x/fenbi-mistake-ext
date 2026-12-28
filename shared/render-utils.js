// 共享工具：HTML 转义、解析结构化高亮、选词横线渲染、去重 ID 与间隔复习计算
(function (global) {
  "use strict";

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // 把相对路径图片补全为 https 绝对路径，便于在 chrome-extension:// 错题页中正常显示
  function normalizeMediaHtml(html) {
    if (!html) return "";
    return String(html)
      .replace(/(<img\b[^>]*\bsrc=["'])\/\//gi, "$1https://")
      .replace(/(<img\b[^>]*\bsrc=["'])\/([^/])/gi, "$1https://spa.fenbi.com/$2")
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  }

  // 简单稳定的 FNV-1a 32位哈希，用于生成跨试卷错题去重键
  function hashText(str) {
    let h = 0x811c9dc5;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(36);
  }

  // 根据题干与选项文本生成唯一稳定 ID，同题重复收集自动合并而不是重复新增
  function buildQuestionId(q) {
    const stemNorm = String(q.stemText || "").replace(/\s+/g, "").slice(0, 120);
    const optNorm = (q.options || [])
      .map((o) => String(o.text || "").replace(/\s+/g, "").slice(0, 30))
      .join("|");
    const matNorm = String(q.materialText || "").replace(/\s+/g, "").slice(0, 60);
    const srcNorm = String(q.source || "").replace(/\s+/g, "").slice(0, 40);
    const key = stemNorm || optNorm || `${srcNorm}#${q.num}`;
    return `fb_${hashText(`${key}::${optNorm}::${matNorm}`)}`;
  }

  // 预设行测错因标签
  const ERROR_REASON_PRESETS = [
    "审题失误",
    "概念不清",
    "词语辨析",
    "计算粗心",
    "公式遗忘",
    "时间不够",
    "蒙题猜错",
    "陷入陷阱",
    "找数定位慢",
    "图推规律盲区"
  ];

  // 掌握度定义：0 未复习 | 1 仍模糊 | 2 基本掌握 | 3 已彻底掌握
  const MASTERY_META = [
    { level: 0, label: "待攻克", colorVar: "--wb-err", bgVar: "--wb-err-soft", borderVar: "--wb-err-border", nextDays: 1 },
    { level: 1, label: "仍模糊", colorVar: "--wb-warn", bgVar: "--wb-warn-soft", borderVar: "--wb-warn-border", nextDays: 2 },
    { level: 2, label: "基本掌握", colorVar: "--wb-accent", bgVar: "--wb-accent-soft", borderVar: "--wb-accent-border", nextDays: 5 },
    { level: 3, label: "已掌握", colorVar: "--wb-ok", bgVar: "--wb-ok-soft", borderVar: "--wb-ok-border", nextDays: 14 }
  ];

  const DAY_MS = 24 * 60 * 60 * 1000;

  function calcNextReviewAt(mastery, fromTs) {
    const now = fromTs || Date.now();
    const meta = MASTERY_META[Math.max(0, Math.min(3, Number(mastery) || 0))];
    return now + meta.nextDays * DAY_MS;
  }

  // 将逻辑填空题干里的 ______ / <u>&nbsp;</u> 渲染为带序号的可点击横线胶囊
  function renderStemHtml(q, opts) {
    const { masked = false, activeBlank = -1, blankClass = "fbwb-blank" } = opts || {};
    const html = normalizeMediaHtml(q.stemHtml || "");
    if (!q.isClozeOptions) return html;
    const circled = ["①", "②", "③", "④"];
    const correctOpt = (q.options || []).find((o) => o.key === q.correctKey);
    const blankRe = /<u\b[^>]*>(?:\s|&nbsp;|&#160;|_|＿)*<\/u>|_{2,}|＿{2,}/gi;
    let bi = 0;

    return html.replace(blankRe, (match) => {
      if (bi >= 4) return match;
      const cur = bi++;
      const fill = !masked && correctOpt?.words?.[cur] ? ` ${escapeHtml(correctOpt.words[cur])}` : " 　　　";
      const activeCls = activeBlank === cur ? " active" : "";
      return `<span class="${blankClass}${activeCls}" data-blank="${cur}" title="点击联动高亮第 ${cur + 1} 空">${circled[cur] || cur + 1}${fill}</span>`;
    });
  }

  function highlightAnalysisLine(str, q) {
    let h = escapeHtml(str);
    h = h.replace(/“([^”]+)”/g, '<span class="fbwb-quote">“$1”</span>');
    h = h.replace(/([ABCD])项/g, (_, letter) => {
      const cls =
        letter === q.correctKey
          ? " is-ok"
          : q.status === "wrong" && letter === q.yourKey
          ? " is-err"
          : "";
      return `<span class="fbwb-opt-chip${cls}">${letter}项</span>`;
    });
    h = h.replace(/(均符合文意，保留|符合文意，保留|可保留|暂时保留)/g, '<span class="fbwb-kw-keep">$1</span>');
    h = h.replace(/(符合文意，当选|正确，当选|当选)/g, '<span class="fbwb-kw-pick">$1</span>');
    h = h.replace(/(排除)/g, '<span class="fbwb-kw-drop">$1</span>');
    return h;
  }

  function renderAnalysisHtml(q, opts) {
    const { smartAnalysis = true, activeBlank = -1 } = opts || {};
    if (!q.analysisRawText && !q.analysisRawHtml) {
      return `<div class="fbwb-acard" style="color:var(--wb-muted)">暂无文字解析</div>`;
    }
    if (!smartAnalysis || q.analysisHasMedia) {
      return `<div class="fbwb-raw-analysis">${normalizeMediaHtml(q.analysisRawHtml || "")}</div>`;
    }

    const lines = String(q.analysisRawText || "")
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);

    const cards = [];
    let conclusion = "";
    let docSource = "";

    lines.forEach((line) => {
      if (/^故正确答案为|^正确答案为/.test(line)) {
        conclusion = line;
      } else if (/^【文段出处】|^出处[：:]/.test(line)) {
        docSource = line.replace(/^【文段出处】|^出处[：:]/, "").trim();
      } else {
        const m = line.match(/^(第[一二三四五]空|第一步|第二步|第三步|第四步|因此|综上)[，,：:]\s*([\s\S]+)$/);
        if (m) {
          cards.push({ badge: m[1], body: m[2] });
        } else {
          cards.push({ badge: "", body: line });
        }
      }
    });

    const blankBadgeMap = { 第一空: 0, 第二空: 1, 第三空: 2, 第四空: 3 };

    return `
      <div class="fbwb-analysis-cards">
        ${cards
          .map((c) => {
            const bIdx = blankBadgeMap[c.badge];
            const isAct = activeBlank >= 0 && bIdx === activeBlank;
            return `
              <div class="fbwb-acard${isAct ? " active" : ""}">
                ${c.badge ? `<div class="fbwb-acard-badge">${escapeHtml(c.badge)}</div><br/>` : ""}
                <span>${highlightAnalysisLine(c.body, q)}</span>
              </div>
            `;
          })
          .join("")}
        ${conclusion ? `<div class="fbwb-conclusion">✓ ${escapeHtml(conclusion)}</div>` : ""}
        ${docSource ? `<div class="fbwb-source"><b>文段出处</b>${escapeHtml(docSource)}</div>` : ""}
      </div>
    `;
  }

  function formatDateShort(ts) {
    if (!ts) return "-";
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function formatDueLabel(nextReviewAt, mastery) {
    if (mastery >= 3) return "已掌握";
    if (!nextReviewAt) return "待复习";
    const diff = nextReviewAt - Date.now();
    if (diff <= 0) {
      const overdueDays = Math.floor(Math.abs(diff) / DAY_MS);
      return overdueDays > 0 ? `逾期 ${overdueDays} 天` : "今日待复习";
    }
    const leftDays = Math.ceil(diff / DAY_MS);
    return `${leftDays} 天后复习`;
  }

  global.FenbiShared = {
    escapeHtml,
    normalizeMediaHtml,
    hashText,
    buildQuestionId,
    ERROR_REASON_PRESETS,
    MASTERY_META,
    calcNextReviewAt,
    renderStemHtml,
    highlightAnalysisLine,
    renderAnalysisHtml,
    formatDateShort,
    formatDueLabel
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
