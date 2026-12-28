import type { MistakeRecord, ScrapedQuestion } from "./types";

export const MODULES = [
  "政治理论",
  "常识判断",
  "数量关系",
  "言语理解与表达",
  "判断推理",
  "资料分析",
] as const;

export const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;

export const ERROR_REASON_PRESETS = [
  "审题失误",
  "概念不清",
  "词语辨析",
  "计算粗心",
  "公式遗忘",
  "时间不够",
  "蒙题猜错",
  "陷入陷阱",
  "找数定位慢",
  "图推规律盲区",
] as const;

export interface MasteryMeta {
  level: 0 | 1 | 2 | 3;
  label: string;
  chipColor: "rose" | "yellow" | "blue" | "lime";
  nextDays: number;
}

export const MASTERY_META: readonly MasteryMeta[] = [
  { level: 0, label: "待攻克", chipColor: "rose", nextDays: 1 },
  { level: 1, label: "仍模糊", chipColor: "yellow", nextDays: 2 },
  { level: 2, label: "基本掌握", chipColor: "blue", nextDays: 5 },
  { level: 3, label: "已掌握", chipColor: "lime", nextDays: 14 },
] as const;

export const DAY_MS = 24 * 60 * 60 * 1000;

export function escapeHtml(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const FENBI_UI_NOISE_RE =
  /(?:复制高亮|取消高亮|清除高亮|高亮笔记|收起材料|展开材料)/g;

export function cleanFenbiNoiseText(text: string | undefined | null): string {
  if (!text) return "";
  return String(text)
    .replace(FENBI_UI_NOISE_RE, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function cleanFenbiNoiseHtml(html: string | undefined | null): string {
  if (!html) return "";
  let out = String(html)
    // 移除被多标签拆分的“复制 + 高亮”悬浮工具栏（如 <div><span>复制</span><span>高亮</span></div>）
    .replace(
      /<(div|section|ul|p|span|nav)\b[^>]*>(?:\s*<[^>]+>\s*)*(?:复制|取消高亮|高亮|清除高亮|高亮笔记)(?:\s*<\/[^>]+>\s*|\s*<[^>]+>\s*)*(?:高亮|复制|取消高亮|清除高亮|高亮笔记)(?:\s*<\/[^>]+>\s*)*<\/\1>/gi,
      "",
    )
    // 移除包含“复制高亮/取消高亮”的独立按钮或块级/行内元素
    .replace(
      /<(button|a|span|div|p|li)\b[^>]*>\s*(?:<[^>]+>\s*)*(?:复制高亮|取消高亮|清除高亮|高亮笔记|收起材料|展开材料)(?:\s*<[^>]+>)*\s*<\/\1>/gi,
      "",
    )
    // 兜底清除中间夹空白或行内标签的“复制...高亮”及纯文本残留
    .replace(/复制(?:\s|&nbsp;|<[^>]+>)*高亮/gi, "")
    .replace(FENBI_UI_NOISE_RE, "");
  // 清理移除后残留的尾部空标签
  out = out.replace(/(?:<(p|div|span)\b[^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/\1>\s*)+$/gi, "");
  return out.trim();
}

export function normalizeMediaHtml(html: string | undefined | null): string {
  if (!html) return "";
  return cleanFenbiNoiseHtml(
    String(html)
      .replace(/(<img\b[^>]*\bsrc=["'])\/\//gi, "$1https://")
      .replace(/(<img\b[^>]*\bsrc=["'])\/([^/])/gi, "$1https://spa.fenbi.com/$2")
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ""),
  );
}

export function hashText(str: string): string {
  let h = 0x811c9dc5;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export function buildQuestionId(q: Partial<MistakeRecord | ScrapedQuestion>): string {
  const stemNorm = String(q.stemText || "").replace(/\s+/g, "").slice(0, 120);
  const optNorm = (q.options || [])
    .map((o) => String(o.text || "").replace(/\s+/g, "").slice(0, 30))
    .join("|");
  const matNorm = String(q.materialText || "").replace(/\s+/g, "").slice(0, 60);
  const srcNorm = String(q.source || "").replace(/\s+/g, "").slice(0, 40);
  const key = stemNorm || optNorm || `${srcNorm}#${q.num || 0}`;
  return `fb_${hashText(`${key}::${optNorm}::${matNorm}`)}`;
}

export function calcNextReviewAt(mastery: number, fromTs?: number): number {
  const now = fromTs || Date.now();
  const meta = MASTERY_META[Math.max(0, Math.min(3, Number(mastery) || 0))];
  return now + meta.nextDays * DAY_MS;
}

export function isDue(q: Pick<MistakeRecord, "mastery" | "nextReviewAt">): boolean {
  if ((q.mastery || 0) >= 3) return false;
  return !q.nextReviewAt || q.nextReviewAt <= Date.now();
}

export function renderStemHtml(
  q: Pick<MistakeRecord, "stemHtml" | "isClozeOptions" | "options" | "correctKey">,
  opts?: { masked?: boolean; activeBlank?: number; blankClass?: string },
): string {
  const { masked = false, activeBlank = -1, blankClass = "bui-blank" } = opts || {};
  const html = normalizeMediaHtml(q.stemHtml || "");
  if (!q.isClozeOptions) return html;
  const circled = ["①", "②", "③", "④"];
  const correctOpt = (q.options || []).find((o) => o.key === q.correctKey);
  const blankRe = /<u\b[^>]*>(?:\s|&nbsp;|&#160;|_|＿)*<\/u>|_{2,}|＿{2,}/gi;
  let bi = 0;

  return html.replace(blankRe, (match) => {
    if (bi >= 4) return match;
    const cur = bi++;
    const fill =
      !masked && correctOpt?.words?.[cur] ? ` ${escapeHtml(correctOpt.words[cur])}` : " 　　　";
    const activeCls = activeBlank === cur ? " is-active" : "";
    return `<span class="${blankClass}${activeCls}" data-blank="${cur}" title="点击联动高亮第 ${cur + 1} 空">${circled[cur] || cur + 1}${fill}</span>`;
  });
}

export function highlightAnalysisLine(
  str: string,
  q: Pick<MistakeRecord, "correctKey" | "yourKey" | "status">,
): string {
  let h = escapeHtml(str);
  h = h.replace(/“([^”]+)”/g, '<span class="bui-quote">“$1”</span>');
  h = h.replace(/([ABCD])项/g, (_, letter) => {
    const cls =
      letter === q.correctKey
        ? " is-ok"
        : q.status === "wrong" && letter === q.yourKey
          ? " is-err"
          : "";
    return `<span class="bui-opt-chip${cls}">${letter}项</span>`;
  });
  h = h.replace(
    /(均符合文意，保留|符合文意，保留|可保留|暂时保留)/g,
    '<span class="bui-kw-keep">$1</span>',
  );
  h = h.replace(/(符合文意，当选|正确，当选|当选)/g, '<span class="bui-kw-pick">$1</span>');
  h = h.replace(/(排除)/g, '<span class="bui-kw-drop">$1</span>');
  return h;
}

export function renderAnalysisHtml(
  q: Pick<
    MistakeRecord,
    "analysisRawText" | "analysisRawHtml" | "analysisHasMedia" | "correctKey" | "yourKey" | "status"
  >,
  opts?: { smartAnalysis?: boolean; activeBlank?: number },
): string {
  const { smartAnalysis = true, activeBlank = -1 } = opts || {};
  if (!q.analysisRawText && !q.analysisRawHtml) {
    return `<div class="bui-acard bui-acard-empty">暂无文字解析</div>`;
  }
  if (!smartAnalysis || q.analysisHasMedia) {
    return `<div class="bui-raw-analysis">${normalizeMediaHtml(q.analysisRawHtml || "")}</div>`;
  }

  const lines = String(q.analysisRawText || "")
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const cards: Array<{ badge: string; body: string }> = [];
  let conclusion = "";
  let docSource = "";

  lines.forEach((line) => {
    if (/^故正确答案为|^正确答案为/.test(line)) {
      conclusion = line;
    } else if (/^【文段出处】|^出处[：:]/.test(line)) {
      docSource = line.replace(/^【文段出处】|^出处[：:]/, "").trim();
    } else {
      const m = line.match(
        /^(第[一二三四五]空|第一步|第二步|第三步|第四步|因此|综上)[，,：:]\s*([\s\S]+)$/,
      );
      if (m) {
        cards.push({ badge: m[1], body: m[2] });
      } else {
        cards.push({ badge: "", body: line });
      }
    }
  });

  const blankBadgeMap: Record<string, number> = {
    第一空: 0,
    第二空: 1,
    第三空: 2,
    第四空: 3,
  };

  return `
    <div class="bui-analysis-cards">
      ${cards
        .map((c) => {
          const bIdx = blankBadgeMap[c.badge];
          const isAct = activeBlank >= 0 && bIdx === activeBlank;
          return `
            <div class="bui-acard${isAct ? " is-active" : ""}">
              ${c.badge ? `<div class="bui-acard-badge">${escapeHtml(c.badge)}</div><br/>` : ""}
              <span>${highlightAnalysisLine(c.body, q)}</span>
            </div>
          `;
        })
        .join("")}
      ${conclusion ? `<div class="bui-conclusion">✓ ${escapeHtml(conclusion)}</div>` : ""}
      ${docSource ? `<div class="bui-source"><b>文段出处</b>${escapeHtml(docSource)}</div>` : ""}
    </div>
  `;
}

export function formatDateShort(ts?: number): string {
  if (!ts) return "-";
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function todayBannerText(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${WEEKDAYS[d.getDay()]}`;
}

export function formatDueLabel(nextReviewAt?: number, mastery?: number): string {
  if ((mastery || 0) >= 3) return "已掌握";
  if (!nextReviewAt) return "待复习";
  const diff = nextReviewAt - Date.now();
  if (diff <= 0) {
    const overdueDays = Math.floor(Math.abs(diff) / DAY_MS);
    return overdueDays > 0 ? `逾期 ${overdueDays} 天` : "今日待复习";
  }
  const leftDays = Math.ceil(diff / DAY_MS);
  return `${leftDays} 天后复习`;
}

export function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
