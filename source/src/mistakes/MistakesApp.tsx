import { useCallback, useEffect, useState } from "react";
import { Toaster, toast } from "sonner";
import { ImageLightbox } from "@/components/xingce/QuestionRenderer";
import { ShadcnSidebar } from "@/components/xingce/ShadcnSidebar";
import { getAllCustomMethods, getAllExams, getAllMistakes, getStats } from "@/lib/db";
import {
  MASTERY_META,
  cleanFenbiNoiseText,
  downloadFile,
  escapeHtml,
  formatDateShort,
  normalizeMediaHtml,
  todayBannerText,
} from "@/lib/shared";
import {
  subscribeShadcnTheme,
  type ShadcnColor,
  type ShadcnMode,
} from "@/lib/theme-sync";
import type { AggregateStats, ExamRecord, MethodCard, MistakeRecord, PageKey } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AddMistakeView } from "./views/AddMistakeView";
import { BackupView } from "./views/BackupView";
import { ExamsView } from "./views/ExamsView";
import { MethodsView } from "./views/MethodsView";
import { MistakeBookView, type BookFilterState } from "./views/MistakeBookView";
import { OverviewView } from "./views/OverviewView";
import { ReviewView } from "./views/ReviewView";
import { SettingsView } from "./views/SettingsView";
import { WeeklyReportView } from "./views/WeeklyReportView";

const EMPTY_STATS: AggregateStats = {
  total: 0,
  mastered: 0,
  unmastered: 0,
  masteryRate: 0,
  dueCount: 0,
  starredCount: 0,
  moduleCount: 0,
  examCount: 0,
  overallExamAccuracy: null,
  byModule: {},
  byReason: {},
};

function resolveHashPage(): PageKey {
  const h = (window.location.hash || "").replace("#", "").toLowerCase();
  const map: Record<string, PageKey> = {
    overview: "overview",
    add: "add",
    book: "book",
    exams: "exams",
    review: "review",
    practice: "review",
    due: "review",
    weekly: "weekly",
    stats: "weekly",
    backup: "backup",
    methods: "methods",
    settings: "settings",
  };
  return map[h] || "overview";
}

export function MistakesApp() {
  const [page, setPage] = useState<PageKey>(resolveHashPage);
  const [mode, setMode] = useState<ShadcnMode>("light");
  const [color, setColor] = useState<ShadcnColor>("zinc");
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([]);
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [customMethods, setCustomMethods] = useState<MethodCard[]>([]);
  const [stats, setStats] = useState<AggregateStats>(EMPTY_STATS);

  const [bookFilter, setBookFilter] = useState<BookFilterState>({
    quick: "all",
    module: "ALL",
    reason: "ALL",
    exam: "ALL",
    search: "",
  });

  const [reviewQueueIds, setReviewQueueIds] = useState<string[]>([]);
  const [reviewStartIdx, setReviewStartIdx] = useState(0);
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [pendingImages, setPendingImages] = useState<string[]>([]);
  const [zoomSrc, setZoomSrc] = useState<string | null>(null);
  const [printHtml, setPrintHtml] = useState("");

  const loadAll = useCallback(async () => {
    const [m, ex, cm, st] = await Promise.all([
      getAllMistakes(),
      getAllExams(),
      getAllCustomMethods(),
      getStats(),
    ]);
    setMistakes(m);
    setExams(ex);
    setCustomMethods(cm);
    setStats(st);
  }, []);

  useEffect(() => {
    const unsub = subscribeShadcnTheme(({ mode: m, color: c }) => {
      setMode(m);
      setColor(c);
    });
    loadAll();
    const onHash = () => setPage(resolveHashPage());
    window.addEventListener("hashchange", onHash);
    return () => {
      unsub();
      window.removeEventListener("hashchange", onHash);
    };
  }, [loadAll]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const it of Array.from(items)) {
        if (it.type && it.type.startsWith("image/")) {
          const f = it.getAsFile();
          if (f) files.push(f);
        }
      }
      if (!files.length) return;
      files.forEach((file) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            setPendingImages((prev) => [...prev, reader.result as string]);
          }
        };
        reader.readAsDataURL(file);
      });
      setPage("add");
      toast.info(`已粘贴 ${files.length} 张截图，进入录入错题`);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && zoomSrc) setZoomSrc(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomSrc]);

  const navigate = useCallback((next: PageKey) => {
    setPage(next);
    window.history.replaceState(null, "", `#${next}`);
  }, []);

  const handleStartReview = useCallback(
    (items: MistakeRecord[], startIdx = 0) => {
      if (!items.length) {
        toast.info("没有可复习的错题");
        return;
      }
      setReviewQueueIds(items.map((x) => x.id));
      setReviewStartIdx(startIdx);
      navigate("review");
    },
    [navigate],
  );

  const handleExportMarkdown = useCallback((list: MistakeRecord[]) => {
    if (!list.length) {
      toast.error("没有可导出的错题");
      return;
    }
    const lines = [
      `# 行测错题汇总（共 ${list.length} 题）`,
      ``,
      `> 导出时间：${formatDateShort(Date.now())}`,
      ``,
    ];
    list.forEach((q, i) => {
      const mInfo = MASTERY_META[Math.max(0, Math.min(3, q.mastery || 0))];
      lines.push(`## ${i + 1}. [${q.module}] ${q.examTitle} · 第 ${q.num || "-"} 题`);
      lines.push(
        `- 掌握度：${mInfo.label} | 正解：${q.correctKey || "-"} | 原错选：${q.yourKey || "-"}`,
      );
      if (q.errorReasons?.length) lines.push(`- 错因：${q.errorReasons.join("、")}`);
      if (q.keypoint) lines.push(`- 考点：${q.keypoint}`);
      lines.push("");
      if (q.materialText) lines.push(`> 材料：${cleanFenbiNoiseText(q.materialText)}`, "");
      lines.push(`**题干**：${cleanFenbiNoiseText(q.stemText)}`, "");
      (q.options || []).forEach((o) =>
        lines.push(`- **${o.key}.** ${o.text || "（图片选项）"}`),
      );
      if (q.userNote) lines.push("", `**复盘笔记**：${q.userNote}`);
      if (q.analysisRawText) lines.push("", `**解析**：${q.analysisRawText}`);
      lines.push("", "---", "");
    });
    downloadFile(
      `行测错题本_${new Date().toISOString().slice(0, 10)}_${list.length}题.md`,
      lines.join("\n"),
      "text/markdown;charset=utf-8",
    );
    toast.success(`已导出 Markdown（${list.length} 题）`);
  }, []);

  const handlePrintSheet = useCallback((list: MistakeRecord[]) => {
    if (!list.length) {
      toast.error("没有可打印的错题");
      return;
    }
    const includeAns = window.confirm(
      "打印错题卷是否附带「答案与解析」？\n【确定】= 含答案解析复习卷\n【取消】= 纯白板二刷练习卷",
    );
    const html = `
      <h1 style="margin:0 0 6px;font-size:20px;">行测错题专属练习卷（共 ${list.length} 题）</h1>
      <div style="font-size:12px;color:#555;margin-bottom:14px;">生成日期：${todayBannerText()} · ${includeAns ? "含解析版" : "纯刷题版"}</div>
      ${list
        .map(
          (q, idx) => `
          <div class="sc-print-item">
            <div style="font-weight:700;">${idx + 1}. [${escapeHtml(q.module)}] ${escapeHtml(q.examTitle)}（原第 ${q.num || "-"} 题）</div>
            ${q.materialHtml ? `<div style="border-left:3px solid #666;padding-left:10px;margin:6px 0;font-size:12px;">${normalizeMediaHtml(q.materialHtml)}</div>` : ""}
            <div style="margin:6px 0;">${normalizeMediaHtml(q.stemHtml || escapeHtml(q.stemText))}</div>
            <div style="margin:6px 0 8px 12px;">${(q.options || []).map((o) => `<div><b>${escapeHtml(o.key)}.</b> ${normalizeMediaHtml(o.html || escapeHtml(o.text))}</div>`).join("")}</div>
            ${
              includeAns
                ? `<div style="background:#f4f4f5;padding:8px 10px;border-radius:6px;">
                     <div><b>正确答案：</b>${escapeHtml(q.correctKey)} ${q.yourKey ? `（原错选：${escapeHtml(q.yourKey)}）` : ""}</div>
                     ${q.userNote ? `<div><b>笔记：</b>${escapeHtml(q.userNote)}</div>` : ""}
                     <div><b>解析：</b>${q.analysisHasMedia ? normalizeMediaHtml(q.analysisRawHtml) : escapeHtml(q.analysisRawText)}</div>
                   </div>`
                : ""
            }
          </div>
        `,
        )
        .join("")}
    `;
    setPrintHtml(html);
    setTimeout(() => window.print(), 80);
  }, []);

  const isFullHeight = page === "book" || page === "review";

  return (
    <>
      {/* Official shadcn/ui dashboard-01 inset-sidebar shell */}
      <div className="flex h-screen w-screen overflow-hidden bg-sidebar text-foreground">
        <ShadcnSidebar
          activePage={page}
          onNavigate={navigate}
          stats={stats}
        />

        <div className="flex min-w-0 flex-1 p-2.5 ps-0">
          <main
            className={cn(
              "min-w-0 flex-1 rounded-xl border border-border bg-background shadow-xs",
              isFullHeight
                ? "flex h-full flex-col overflow-hidden p-5"
                : "overflow-y-auto p-6",
            )}
          >
            {page === "overview" && (
              <OverviewView
                stats={stats}
                mistakes={mistakes}
                exams={exams}
                onNavigate={navigate}
                onDrillModule={(mod) => {
                  setBookFilter((f) => ({ ...f, module: mod, quick: "all" }));
                  navigate("book");
                }}
                onDrillReason={(reason) => {
                  setBookFilter((f) => ({ ...f, reason, quick: "all" }));
                  navigate("book");
                }}
                onStartReview={handleStartReview}
                onOpenExamModal={() => {
                  navigate("exams");
                  setExamModalOpen(true);
                }}
              />
            )}

            {page === "add" && (
              <AddMistakeView
                pendingImages={pendingImages}
                onConsumePendingImages={() => setPendingImages([])}
                onSaved={loadAll}
                onBack={() => navigate("overview")}
                onZoomImage={setZoomSrc}
              />
            )}

            {page === "book" && (
              <MistakeBookView
                mistakes={mistakes}
                filter={bookFilter}
                onFilterChange={(patch) => setBookFilter((prev) => ({ ...prev, ...patch }))}
                onRefresh={loadAll}
                onStartReview={handleStartReview}
                onExportMarkdown={handleExportMarkdown}
                onPrintSheet={handlePrintSheet}
                onZoomImage={setZoomSrc}
              />
            )}

            {page === "exams" && (
              <ExamsView
                exams={exams}
                stats={stats}
                isModalOpen={examModalOpen}
                onModalOpenChange={setExamModalOpen}
                onRefresh={loadAll}
              />
            )}

            {page === "review" && (
              <ReviewView
                mistakes={mistakes}
                queueIds={reviewQueueIds}
                startIndex={reviewStartIdx}
                onSetQueue={(ids, start = 0) => {
                  setReviewQueueIds(ids);
                  setReviewStartIdx(start);
                }}
                onRefresh={loadAll}
                onZoomImage={setZoomSrc}
              />
            )}

            {page === "weekly" && (
              <WeeklyReportView stats={stats} mistakes={mistakes} exams={exams} />
            )}

            {page === "backup" && (
              <BackupView
                mistakes={mistakes}
                exams={exams}
                onRefresh={loadAll}
                onExportMarkdown={handleExportMarkdown}
                onPrintSheet={handlePrintSheet}
              />
            )}

            {page === "methods" && (
              <MethodsView customMethods={customMethods} onRefresh={loadAll} />
            )}

            {page === "settings" && (
              <SettingsView
                mistakes={mistakes}
                mode={mode}
                color={color}
                onThemeChange={(m, c) => {
                  setMode(m);
                  setColor(c);
                }}
                onRefresh={loadAll}
                onNavigate={navigate}
              />
            )}
          </main>
        </div>
      </div>

      <Toaster theme={mode} position="top-right" richColors />
      <ImageLightbox src={zoomSrc} onClose={() => setZoomSrc(null)} />
      <div id="sc-print-sheet" dangerouslySetInnerHTML={{ __html: printHtml }} />
    </>
  );
}
