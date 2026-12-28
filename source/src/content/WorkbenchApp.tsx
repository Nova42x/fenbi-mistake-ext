import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  DownloadCloud,
  Eye,
  EyeOff,
  Filter,
  PanelRight,
  PenTool,
  Pin,
  RefreshCw,
  Sparkles,
  Star,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import {
  ImageLightbox,
  OptionsList,
  RichAnalysis,
  RichMaterial,
  RichStem,
} from "@/components/xingce/QuestionRenderer";
import { ScratchpadOverlay } from "@/components/xingce/ScratchpadOverlay";
import type { ShadcnColor } from "@/lib/theme-sync";
import type { ScrapedQuestion } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  buildExamSummary,
  detectExamTitle,
  extractQuestionsFromDom,
  isSolutionPage,
  toMistakeRecord,
} from "./scraper";

type WbTheme = "light" | "paper" | "dark";

interface WbPrefs {
  enabled: boolean;
  theme: WbTheme;
  smartAnalysis: boolean;
  splitOptions: boolean;
  showCard: boolean;
  maskMode: boolean;
  wrongOnly: boolean;
  fontSize: number;
}

const STORAGE_KEY = "fb_wb_v2_prefs";
const DEFAULT_PREFS: WbPrefs = {
  enabled: true,
  theme: "light",
  smartAnalysis: true,
  splitOptions: true,
  showCard: true,
  maskMode: false,
  wrongOnly: false,
  fontSize: 15,
};

function loadPrefs(): WbPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : { ...DEFAULT_PREFS };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function sendBgMsg<T = Record<string, unknown>>(payload: Record<string, unknown>): Promise<T> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(payload, (resp) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message } as T);
        } else {
          resolve((resp || { ok: false }) as T);
        }
      });
    } catch (err) {
      resolve({ ok: false, error: String(err) } as T);
    }
  });
}

export function WorkbenchApp() {
  const [prefs, setPrefs] = useState<WbPrefs>(loadPrefs);
  const [colorTheme, setColorTheme] = useState<ShadcnColor>("zinc");
  const [onSolution, setOnSolution] = useState<boolean>(isSolutionPage);
  const [examTitle, setExamTitle] = useState<string>("粉笔行测模考解析");
  const [questions, setQuestions] = useState<ScrapedQuestion[]>([]);
  const [collectedIds, setCollectedIds] = useState<Set<string>>(new Set());
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [activeBlank, setActiveBlank] = useState<number>(-1);
  const [maskRevealed, setMaskRevealed] = useState<boolean>(false);
  const [zoomSrc, setZoomSrc] = useState<string | null>(null);
  const [draftOpen, setDraftOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string>("");

  const matScrollRef = useRef<HTMLDivElement>(null);
  const matScrollCache = useRef<Record<string, number>>({});
  const toastTimer = useRef<number | null>(null);
  const questionsRef = useRef<ScrapedQuestion[]>(questions);
  const examTitleRef = useRef<string>(examTitle);
  const prefsRef = useRef<WbPrefs>(prefs);
  const currentIndexRef = useRef<number>(currentIndex);

  questionsRef.current = questions;
  examTitleRef.current = examTitle;
  prefsRef.current = prefs;
  currentIndexRef.current = currentIndex;

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(""), 2200);
  }, []);

  const updatePrefs = useCallback((patch: Partial<WbPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        chrome.storage?.local?.set({ fbwb_prefs: next });
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  useEffect(() => {
    try {
      chrome.storage?.local?.get(["sc_color"], (res) => {
        if (res?.sc_color) setColorTheme(res.sc_color as ShadcnColor);
      });
      const onChanged = (
        changes: Record<string, chrome.storage.StorageChange>,
        area: string,
      ) => {
        if (area === "local" && changes.sc_color?.newValue) {
          setColorTheme(changes.sc_color.newValue as ShadcnColor);
        }
      };
      chrome.storage?.onChanged?.addListener(onChanged);
      return () => chrome.storage?.onChanged?.removeListener(onChanged);
    } catch {
      return undefined;
    }
  }, []);

  useEffect(() => {
    const locked = onSolution && prefs.enabled;
    document.documentElement.classList.toggle("fbwb-lock", locked);
    return () => {
      document.documentElement.classList.remove("fbwb-lock");
    };
  }, [onSolution, prefs.enabled]);

  const syncDom = useCallback(
    async (announce = false) => {
      const sol = isSolutionPage();
      setOnSolution(sol);
      if (!sol) return;

      const resp = await sendBgMsg<{ ok?: boolean; ids?: string[] }>({ type: "GET_IDS" });
      if (resp?.ok && Array.isArray(resp.ids)) setCollectedIds(new Set(resp.ids));

      const title = detectExamTitle();
      setExamTitle(title);
      const fresh = extractQuestionsFromDom(title);
      const prevLoaded = questionsRef.current.filter((q) => q.loaded).length;
      const nextLoaded = fresh.filter((q) => q.loaded).length;
      setQuestions(fresh);

      if (prevLoaded === 0 && nextLoaded > 0 && !fresh[currentIndexRef.current]?.loaded) {
        const firstLoaded = fresh.find((q) => q.loaded);
        if (firstLoaded) setCurrentIndex(firstLoaded.idx);
      }
      if (announce) notify(`已同步：${nextLoaded}/${fresh.length} 题`);
    },
    [notify],
  );

  useEffect(() => {
    let timer: number | null = null;
    let lastHref = window.location.href;
    const schedule = (delay = 320) => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        syncDom(false);
      }, delay);
    };

    const boot = window.setTimeout(() => syncDom(false), 600);
    const obs = new MutationObserver((mutations) => {
      if (window.location.href !== lastHref) {
        lastHref = window.location.href;
        setQuestions([]);
        setCurrentIndex(0);
        setActiveBlank(-1);
        setMaskRevealed(false);
        schedule(320);
        return;
      }
      const relevant = mutations.some((m) => (m.target as Element | null)?.id !== "fbwb-host");
      if (relevant) schedule(450);
    });
    obs.observe(document.body, { childList: true, subtree: true });

    return () => {
      window.clearTimeout(boot);
      if (timer) window.clearTimeout(timer);
      obs.disconnect();
    };
  }, [syncDom]);

  useEffect(() => {
    const listener = (
      msg: { type?: string },
      _sender: chrome.runtime.MessageSender,
      sendResponse: (res: unknown) => void,
    ) => {
      if (msg?.type === "GET_PAGE_STATUS") {
        const errCount = questionsRef.current.filter(
          (q) => q.loaded && q.status === "wrong",
        ).length;
        sendResponse({
          ok: true,
          isSolution: isSolutionPage(),
          examTitle: examTitleRef.current,
          total: questionsRef.current.length,
          wrongCount: errCount,
        });
        return;
      }
      if (msg?.type === "COLLECT_CURRENT_EXAM") {
        if (!isSolutionPage()) {
          sendResponse({ ok: false, error: "当前标签页不是粉笔解析页" });
          return;
        }
        (async () => {
          let list = questionsRef.current;
          let title = examTitleRef.current;
          if (!list.length) {
            title = detectExamTitle();
            list = extractQuestionsFromDom(title);
            setExamTitle(title);
            setQuestions(list);
          }
          const wrong = list.filter((q) => q.loaded && q.status === "wrong" && q.uid);
          if (!wrong.length) {
            sendResponse({ ok: false, error: "未检测到已加载的错题，请稍候重试" });
            return;
          }
          const records = wrong.map((q) => toMistakeRecord(q, title));
          const examSummary = buildExamSummary(list, title);
          const resp = await sendBgMsg<{ ok?: boolean; added?: number; total?: number }>({
            type: "UPSERT_MISTAKES",
            records,
            examSummary,
          });
          if (resp?.ok) {
            setCollectedIds((prev) => {
              const next = new Set(prev);
              records.forEach((r) => r.id && next.add(r.id));
              return next;
            });
          }
          sendResponse(resp);
        })();
        return true;
      }
    };
    try {
      chrome.runtime.onMessage.addListener(listener);
      return () => chrome.runtime.onMessage.removeListener(listener);
    } catch {
      return undefined;
    }
  }, []);

  const triggerLazyLoad = useCallback(
    (idx: number) => {
      const target = questionsRef.current[idx];
      if (!target?.el) return;
      document.documentElement.classList.remove("fbwb-lock");
      target.el.scrollIntoView({ behavior: "auto", block: "center" });
      window.setTimeout(() => {
        if (prefsRef.current.enabled && isSolutionPage()) {
          document.documentElement.classList.add("fbwb-lock");
        }
        syncDom(false);
      }, 360);
      window.setTimeout(() => syncDom(false), 900);
    },
    [syncDom],
  );

  const selectQuestion = useCallback(
    (idx: number) => {
      const list = questionsRef.current;
      if (idx < 0 || idx >= list.length) return;
      setCurrentIndex(idx);
      setActiveBlank(-1);
      setMaskRevealed(false);
      if (!list[idx].loaded) triggerLazyLoad(idx);
    },
    [triggerLazyLoad],
  );

  const stepQuestion = useCallback(
    (delta: number) => {
      const list = questionsRef.current;
      if (!list.length) return;
      const pool = prefsRef.current.wrongOnly
        ? list.filter((q) => q.status === "wrong").map((q) => q.idx)
        : list.map((q) => q.idx);
      if (!pool.length) {
        notify("当前没有筛选到错题");
        return;
      }
      const pos = pool.indexOf(currentIndexRef.current);
      const nextPos = pos < 0 ? 0 : (pos + delta + pool.length) % pool.length;
      selectQuestion(pool[nextPos]);
    },
    [notify, selectQuestion],
  );

  const toggleCollectSingle = useCallback(
    async (q?: ScrapedQuestion) => {
      if (!q || !q.loaded || !q.uid) {
        notify("题目尚未加载完成");
        return;
      }
      if (collectedIds.has(q.uid)) {
        const resp = await sendBgMsg<{ ok?: boolean; error?: string }>({
          type: "DELETE_MISTAKES",
          ids: [q.uid],
        });
        if (resp?.ok) {
          setCollectedIds((prev) => {
            const next = new Set(prev);
            next.delete(q.uid);
            return next;
          });
          notify(`已从错题本移除第 ${q.num} 题`);
        }
        return;
      }
      const resp = await sendBgMsg<{ ok?: boolean; total?: number; error?: string }>({
        type: "UPSERT_MISTAKES",
        records: [toMistakeRecord(q, examTitleRef.current)],
      });
      if (resp?.ok) {
        setCollectedIds((prev) => new Set(prev).add(q.uid));
        notify(`已收入错题本（第 ${q.num} 题，库共 ${resp.total} 题）`);
      }
    },
    [collectedIds, notify],
  );

  const collectAllWrong = useCallback(async () => {
    const list = questionsRef.current;
    const wrong = list.filter((q) => q.loaded && q.status === "wrong" && q.uid);
    if (!wrong.length) {
      notify("当前试卷没有已加载的错题");
      return;
    }
    const records = wrong.map((q) => toMistakeRecord(q, examTitleRef.current));
    const examSummary = buildExamSummary(list, examTitleRef.current);
    const resp = await sendBgMsg<{ ok?: boolean; added?: number; total?: number }>({
      type: "UPSERT_MISTAKES",
      records,
      examSummary,
    });
    if (resp?.ok) {
      setCollectedIds((prev) => {
        const next = new Set(prev);
        records.forEach((r) => r.id && next.add(r.id));
        return next;
      });
      notify(`整卷已同步：新增 ${resp.added} 错题并同步套题成绩（库共 ${resp.total} 题）`);
    }
  }, [notify]);

  const toggleWrongOnly = useCallback(() => {
    const nextWrong = !prefsRef.current.wrongOnly;
    updatePrefs({ wrongOnly: nextWrong });
    if (nextWrong && questionsRef.current[currentIndexRef.current]?.status !== "wrong") {
      const firstWrong = questionsRef.current.find((q) => q.status === "wrong");
      if (firstWrong) setCurrentIndex(firstWrong.idx);
    }
    notify(nextWrong ? "已筛选：只看错题" : "已显示全部题目");
  }, [notify, updatePrefs]);

  const exitWorkbench = useCallback(
    (scrollTarget?: Element | null) => {
      updatePrefs({ enabled: false });
      notify("已切回粉笔原版，右下角可随时重新进入专注复盘");
      if (scrollTarget) {
        window.setTimeout(
          () => scrollTarget.scrollIntoView({ behavior: "smooth", block: "center" }),
          120,
        );
      }
    },
    [notify, updatePrefs],
  );

  const currentQ = questions[Math.min(currentIndex, Math.max(0, questions.length - 1))];
  const matKey = currentQ?.materialGroupId || (currentQ ? `single-${currentQ.num}` : "");
  useEffect(() => {
    if (matScrollRef.current && matKey) {
      matScrollRef.current.scrollTop = matScrollCache.current[matKey] || 0;
    }
  }, [matKey, currentIndex]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!onSolution || !prefsRef.current.enabled) return;
      const tag = (e.target as HTMLElement)?.tagName?.toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "j") {
        e.preventDefault();
        stepQuestion(1);
      } else if (e.key === "ArrowLeft" || e.key.toLowerCase() === "k") {
        e.preventDefault();
        stepQuestion(-1);
      } else if (e.key === " ") {
        e.preventDefault();
        if (!prefsRef.current.maskMode) {
          updatePrefs({ maskMode: true });
          setMaskRevealed(false);
        } else {
          setMaskRevealed((r) => !r);
        }
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        toggleCollectSingle(questionsRef.current[currentIndexRef.current]);
      } else if (e.key.toLowerCase() === "d") {
        e.preventDefault();
        setDraftOpen((v) => !v);
      } else if (e.key.toLowerCase() === "e") {
        toggleWrongOnly();
      } else if (e.key.toLowerCase() === "c") {
        updatePrefs({ showCard: !prefsRef.current.showCard });
      } else if (e.key.toLowerCase() === "t") {
        const order: WbTheme[] = ["light", "paper", "dark"];
        const labels: Record<WbTheme, string> = {
          light: "纯净浅色",
          paper: "护眼暖纸",
          dark: "夜间深色",
        };
        const next = order[(order.indexOf(prefsRef.current.theme) + 1) % order.length];
        updatePrefs({ theme: next });
        notify(`已切换皮肤：${labels[next]}`);
      } else if (e.key === "Escape") {
        if (draftOpen) {
          setDraftOpen(false);
          return;
        }
        if (zoomSrc) {
          setZoomSrc(null);
          return;
        }
        exitWorkbench();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    onSolution,
    zoomSrc,
    stepQuestion,
    toggleCollectSingle,
    toggleWrongOnly,
    exitWorkbench,
    notify,
    updatePrefs,
  ]);

  const cardGroups = useMemo(() => {
    const groups: Array<{ name: string; items: ScrapedQuestion[] }> = [];
    const map = new Map<string, { name: string; items: ScrapedQuestion[] }>();
    questions.forEach((q) => {
      if (!map.has(q.module)) {
        const g = { name: q.module, items: [] };
        map.set(q.module, g);
        groups.push(g);
      }
      map.get(q.module)!.items.push(q);
    });
    return groups;
  }, [questions]);

  if (!onSolution) return null;

  const themeClass =
    prefs.theme === "dark" ? "dark" : prefs.theme === "paper" ? "theme-paper" : "";
  const themeAttr = colorTheme === "zinc" ? undefined : colorTheme;

  if (!prefs.enabled) {
    return (
      <div
        data-theme={themeAttr}
        className={cn(
          themeClass,
          "fixed right-5 bottom-5 z-[99995] flex items-center gap-2 font-sans antialiased",
        )}
      >
        <Button
          variant="outline"
          size="sm"
          className="bg-background shadow-md"
          onClick={() => sendBgMsg({ type: "OPEN_MISTAKE_BOOK" })}
        >
          <BookOpen className="size-3.5" /> 错题本 ({collectedIds.size})
        </Button>
        <Button
          size="sm"
          className="shadow-md"
          onClick={() => {
            updatePrefs({ enabled: true });
            syncDom(true);
          }}
        >
          <Sparkles className="size-3.5" /> 进入专注复盘
        </Button>
      </div>
    );
  }

  const okCount = questions.filter((q) => q.status === "correct").length;
  const errCount = questions.filter((q) => q.status === "wrong").length;
  const loadedCount = questions.filter((q) => q.loaded).length;
  const examCollectedCount = questions.filter((q) => q.uid && collectedIds.has(q.uid)).length;
  const graded = okCount + errCount;
  const examPct = graded ? Math.round((okCount / graded) * 100) : 0;

  const q = currentQ;
  const isCollected = Boolean(q?.uid && collectedIds.has(q.uid));
  const masked = prefs.maskMode && !maskRevealed;
  const accNum = parseInt(String(q?.accuracy || "").replace(/\D/g, ""), 10);
  const isHard = !Number.isNaN(accNum) && accNum < 30;
  const isTrapHit =
    q?.status === "wrong" && Boolean(q.yourKey && q.errorProne && q.yourKey === q.errorProne);
  const siblings = q?.materialGroupId
    ? questions.filter((x) => x.materialGroupId === q.materialGroupId)
    : [];

  return (
    <div
      data-theme={themeAttr}
      style={{ ["--sc-q-fs" as string]: `${prefs.fontSize}px` }}
      className={cn(
        themeClass,
        "fixed inset-0 z-[99990] flex flex-col bg-sidebar text-foreground font-sans antialiased select-text",
      )}
    >
      {/* Top Header */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Button variant="outline" size="sm" className="h-8" onClick={() => exitWorkbench()}>
            <ArrowLeft className="size-3.5" /> 原版
          </Button>
          <span className="max-w-[280px] truncate text-sm font-semibold" title={examTitle}>
            {examTitle}
          </span>
          <Badge variant="secondary" className="text-[11px]">
            shadcn/ui 专注复盘
          </Badge>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="h-8"
            onClick={() => sendBgMsg({ type: "OPEN_MISTAKE_BOOK" })}
          >
            <BookOpen className="size-3.5" /> 错题本 ({collectedIds.size})
          </Button>

          {q && (
            <>
              <Separator orientation="vertical" className="mx-1 h-4" />
              <div className="flex items-center gap-1.5 rounded-md border border-border bg-muted/50 px-2.5 py-1 text-xs font-medium tabular-nums">
                <span>第 {q.num} 题</span>
                <span className="text-muted-foreground">·</span>
                <span
                  className={cn(
                    q.status === "correct"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : q.status === "wrong"
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-muted-foreground",
                  )}
                >
                  {q.status === "correct" ? "答对" : q.status === "wrong" ? "答错" : "未判"}
                </span>
              </div>
              <Button variant="outline" size="icon" className="size-8" onClick={() => stepQuestion(-1)}>
                <ArrowLeft className="size-3.5" />
              </Button>
              <Button variant="outline" size="icon" className="size-8" onClick={() => stepQuestion(1)}>
                <ArrowRight className="size-3.5" />
              </Button>
            </>
          )}

          <Separator orientation="vertical" className="mx-1 h-4" />

          {/* Theme Switcher */}
          <div className="inline-flex items-center rounded-md bg-muted p-0.5">
            {(
              [
                ["light", "浅"],
                ["paper", "暖"],
                ["dark", "暗"],
              ] as const
            ).map(([t, label]) => (
              <button
                key={t}
                type="button"
                onClick={() => updatePrefs({ theme: t })}
                className={cn(
                  "h-7 rounded px-2.5 text-xs font-medium transition-colors cursor-pointer",
                  prefs.theme === t
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <Button
            variant={draftOpen ? "default" : "outline"}
            size="sm"
            className="h-8"
            title="高透明草稿纸 (D)"
            onClick={() => setDraftOpen((v) => !v)}
          >
            <PenTool className="size-3.5" /> 草稿纸
          </Button>
          <Button
            variant={prefs.maskMode ? "default" : "outline"}
            size="sm"
            className="h-8"
            onClick={() => {
              const next = !prefs.maskMode;
              updatePrefs({ maskMode: next });
              setMaskRevealed(false);
              notify(next ? "已开启重做遮罩" : "已关闭重做遮罩");
            }}
          >
            {prefs.maskMode ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />} 遮罩
          </Button>
          <Button
            variant={prefs.wrongOnly ? "default" : "outline"}
            size="sm"
            className="h-8"
            onClick={toggleWrongOnly}
          >
            <Filter className="size-3.5" /> 错题
          </Button>
          <Button
            variant={prefs.showCard ? "default" : "outline"}
            size="sm"
            className="h-8"
            onClick={() => updatePrefs({ showCard: !prefs.showCard })}
          >
            <PanelRight className="size-3.5" /> 答题卡
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-xs"
            onClick={() => updatePrefs({ fontSize: Math.max(13, prefs.fontSize - 1) })}
          >
            A-
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-xs"
            onClick={() => updatePrefs({ fontSize: Math.min(19, prefs.fontSize + 1) })}
          >
            A+
          </Button>
        </div>
      </header>

      {/* 3-Column Body */}
      <div className="flex min-h-0 flex-1 gap-3 p-3">
        {!q ? (
          <section className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card p-8 shadow-xs">
            <div className="text-sm font-semibold">正在读取粉笔题目数据...</div>
            <Button size="sm" onClick={() => syncDom(true)}>
              <RefreshCw className="size-3.5" /> 立即同步
            </Button>
          </section>
        ) : !q.loaded ? (
          <>
            <section className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card p-8 shadow-xs">
              <div className="text-sm font-semibold">正在懒加载第 {q.num} 题...</div>
              <Button size="sm" onClick={() => triggerLazyLoad(currentIndex)}>
                <RefreshCw className="size-3.5" /> 重新加载此题
              </Button>
            </section>
            <section className="flex flex-1 items-center justify-center rounded-xl border border-border bg-card p-8 text-xs text-muted-foreground shadow-xs">
              加载完成后自动展示解析
            </section>
          </>
        ) : (
          <>
            {/* LEFT: ONLY Data Analysis fills with material; other types show stem + options */}
            <section className="flex min-w-0 flex-[1.08] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
              {q.materialHtml ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2.5 shrink-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold">
                        {siblings.length > 1
                          ? `本组材料（${siblings[0].num}–${siblings[siblings.length - 1].num}）`
                          : "背景材料"}
                      </span>
                      {siblings.length > 1 && (
                        <div className="flex items-center gap-1">
                          {siblings.map((sq) => (
                            <button
                              key={sq.idx}
                              type="button"
                              onClick={() => selectQuestion(sq.idx)}
                              className={cn(
                                "flex h-6 min-w-7 items-center justify-center rounded-md border px-1.5 text-xs font-medium tabular-nums cursor-pointer",
                                sq.status === "correct"
                                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : sq.status === "wrong"
                                    ? "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                    : "border-border bg-background text-muted-foreground",
                                sq.idx === q.idx && "ring-2 ring-primary",
                              )}
                            >
                              {sq.num}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant={isCollected ? "default" : "outline"}
                        size="sm"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => toggleCollectSingle(q)}
                      >
                        <Star className={cn("size-3.5", isCollected && "fill-current")} />
                        {isCollected ? "已收录" : "收录此题"}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => exitWorkbench(q.el)}
                      >
                        <Pin className="size-3.5" /> 原版 / 评论
                      </Button>
                    </div>
                  </div>
                  <div
                    ref={matScrollRef}
                    onScroll={() => {
                      if (matKey && matScrollRef.current) {
                        matScrollCache.current[matKey] = matScrollRef.current.scrollTop;
                      }
                    }}
                    className="flex-1 overflow-y-auto p-5"
                  >
                    <RichMaterial html={q.materialHtml} onZoomImage={setZoomSrc} />
                  </div>
                </>
              ) : (
                <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "text-xl font-bold tabular-nums",
                          q.status === "correct"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : q.status === "wrong"
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-foreground",
                        )}
                      >
                        {q.num}.
                      </span>
                      <Badge variant="outline">{q.type}</Badge>
                      <Badge variant="secondary">{q.module}</Badge>
                      {masked ? (
                        <Badge variant="outline">遮罩自测中</Badge>
                      ) : q.status === "correct" ? (
                        <Badge
                          variant="outline"
                          className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        >
                          ✓ 回答正确
                        </Badge>
                      ) : q.status === "wrong" ? (
                        <Badge
                          variant="outline"
                          className="border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                        >
                          ✗ 回答错误
                        </Badge>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant={isCollected ? "default" : "outline"}
                        size="sm"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => toggleCollectSingle(q)}
                      >
                        <Star className={cn("size-3.5", isCollected && "fill-current")} />
                        {isCollected ? "已收录" : "收录此题"}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => exitWorkbench(q.el)}
                      >
                        <Pin className="size-3.5" /> 原版 / 评论
                      </Button>
                    </div>
                  </div>

                  <RichStem
                    question={q}
                    masked={masked}
                    activeBlank={activeBlank}
                    onSelectBlank={(b) => setActiveBlank((cur) => (cur === b ? -1 : b))}
                    onZoomImage={setZoomSrc}
                  />

                  <OptionsList
                    options={q.options}
                    isClozeOptions={q.isClozeOptions}
                    splitOptions={prefs.splitOptions}
                    correctKey={q.correctKey}
                    yourKey={q.yourKey}
                    status={q.status}
                    masked={masked}
                    activeBlank={activeBlank}
                    onSelectBlank={(b) => setActiveBlank((cur) => (cur === b ? -1 : b))}
                    onZoomImage={setZoomSrc}
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/35 px-4 py-2 text-xs text-muted-foreground shrink-0">
                <span>
                  {q.materialHtml
                    ? "材料已铺满左栏 · 点击图表放大 · 题目与选项在右侧上方"
                    : q.isClozeOptions
                      ? "点击题干横线或选项词可联动高亮对应空"
                      : "专注单题模式 · 按 S 键快速收录当前题"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Kbd>←</Kbd>
                  <Kbd>→</Kbd> 切题
                  <Kbd>S</Kbd> 收录
                  <Kbd>Space</Kbd> {masked ? "揭晓" : "遮罩"}
                  <Kbd>E</Kbd> 错题
                </span>
              </div>
            </section>

            {/* MIDDLE: (Data Analysis: Question + Options on top) + Stats + Analysis */}
            <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
              <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
                {q.materialHtml && (
                  <div className="flex flex-col gap-3 border-b border-border pb-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">题目与选项</span>
                      <Badge variant="outline">第 {q.num} 题</Badge>
                      <Badge variant="secondary">{q.module}</Badge>
                    </div>
                    <RichStem
                      question={q}
                      masked={masked}
                      activeBlank={activeBlank}
                      onSelectBlank={(b) => setActiveBlank((cur) => (cur === b ? -1 : b))}
                      onZoomImage={setZoomSrc}
                    />
                    <OptionsList
                      options={q.options}
                      isClozeOptions={q.isClozeOptions}
                      splitOptions={prefs.splitOptions}
                      correctKey={q.correctKey}
                      yourKey={q.yourKey}
                      status={q.status}
                      masked={masked}
                      activeBlank={activeBlank}
                      onSelectBlank={(b) => setActiveBlank((cur) => (cur === b ? -1 : b))}
                      onZoomImage={setZoomSrc}
                    />
                  </div>
                )}

                <div className="relative">
                  <div
                    className={cn(
                      "grid grid-cols-[repeat(auto-fit,minmax(78px,1fr))] gap-2 rounded-lg border border-border bg-muted/45 p-3 text-center transition-[filter]",
                      masked && "blur-md select-none pointer-events-none",
                    )}
                  >
                    <div>
                      <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                        {q.correctKey || "-"}
                      </div>
                      <div className="text-[11px] text-muted-foreground">正确答案</div>
                    </div>
                    {q.status === "wrong" && q.yourKey && (
                      <div>
                        <div className="text-lg font-bold text-rose-600 dark:text-rose-400">
                          {q.yourKey}
                        </div>
                        <div className="text-[11px] text-muted-foreground">你的答案</div>
                      </div>
                    )}
                    <div>
                      <div
                        className={cn(
                          "text-lg font-bold tabular-nums",
                          isHard ? "text-rose-600 dark:text-rose-400" : "text-foreground",
                        )}
                      >
                        {q.accuracy || "-"}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        全站正确率{isHard ? " · 难" : ""}
                      </div>
                    </div>
                    <div>
                      <div className="text-lg font-bold tabular-nums">{q.time || "-"}</div>
                      <div className="text-[11px] text-muted-foreground">答题用时</div>
                    </div>
                    {q.errorProne && (
                      <div>
                        <div className="text-lg font-bold text-amber-600 dark:text-amber-400">
                          {q.errorProne}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {isTrapHit ? "⚠ 踩中易错" : "易错项"}
                        </div>
                      </div>
                    )}
                  </div>

                  {masked && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Button size="sm" onClick={() => setMaskRevealed(true)}>
                        <Eye className="size-3.5" /> 点击揭晓答案与解析（Space）
                      </Button>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">解析</span>
                  <div className="flex items-center gap-1.5">
                    {activeBlank >= 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => setActiveBlank(-1)}
                      >
                        已联动第 {activeBlank + 1} 空 ×
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => updatePrefs({ smartAnalysis: !prefs.smartAnalysis })}
                    >
                      <Sparkles className="size-3.5" />
                      {prefs.smartAnalysis ? "智能高亮：开" : "智能高亮：关"}
                    </Button>
                  </div>
                </div>

                <div className={cn("transition-[filter]", masked && "blur-md select-none pointer-events-none")}>
                  <RichAnalysis
                    question={q}
                    smartAnalysis={prefs.smartAnalysis}
                    activeBlank={activeBlank}
                    onZoomImage={setZoomSrc}
                  />
                </div>

                {(q.keypoint || q.source || q.note) && (
                  <div
                    className={cn(
                      "flex flex-wrap gap-1.5 pt-1 transition-[filter]",
                      masked && "blur-md select-none pointer-events-none",
                    )}
                  >
                    {q.keypoint && <Badge variant="secondary">考点：{q.keypoint}</Badge>}
                    {q.source && <Badge variant="outline">来源：{q.source}</Badge>}
                    {q.note && <Badge variant="outline">笔记：{q.note}</Badge>}
                  </div>
                )}
              </div>
            </section>
          </>
        )}

        {/* RIGHT: Answer Card */}
        {prefs.showCard && (
          <aside className="flex w-[256px] shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
            <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5 shrink-0">
              <span className="text-xs font-semibold">答题卡</span>
              <span className="text-xs font-medium tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400">对 {okCount}</span>
                <span className="mx-1 text-muted-foreground">·</span>
                <span className="text-rose-600 dark:text-rose-400">错 {errCount}</span>
                {graded > 0 && <span className="ms-1.5 text-muted-foreground">{examPct}%</span>}
              </span>
            </div>

            <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-3.5">
              {cardGroups.map((g) => {
                const gOk = g.items.filter((x) => x.status === "correct").length;
                const gErr = g.items.filter((x) => x.status === "wrong").length;
                const gPct = gOk + gErr ? Math.round((gOk / (gOk + gErr)) * 100) : 0;
                return (
                  <div key={g.name} className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="truncate">{g.name}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {gOk}/{g.items.length}
                      </span>
                    </div>
                    <Progress value={gPct} className="h-1" />
                    <div className="grid grid-cols-5 gap-1.5">
                      {g.items.map((item) => {
                        const isCur = item.idx === currentIndex;
                        const isCol = Boolean(item.uid && collectedIds.has(item.uid));
                        const isDim = prefs.wrongOnly && item.status === "correct";
                        return (
                          <button
                            key={item.idx}
                            type="button"
                            onClick={() => selectQuestion(item.idx)}
                            className={cn(
                              "relative flex h-7 items-center justify-center rounded-md border text-xs font-medium tabular-nums transition-all cursor-pointer",
                              item.status === "correct"
                                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                : item.status === "wrong"
                                  ? "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                                  : "border-border bg-muted/40 text-muted-foreground",
                              isCur && "z-10 ring-2 ring-primary ring-offset-1 ring-offset-card",
                              isDim && "opacity-25",
                            )}
                          >
                            {item.num}
                            {isCol && (
                              <span className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-amber-500" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col gap-2 border-t border-border bg-muted/35 p-3 shrink-0">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  已加载 {loadedCount}/{questions.length} · 已收 {examCollectedCount}
                </span>
                <Button variant="ghost" size="sm" className="h-6 px-2 text-[11px]" onClick={() => syncDom(true)}>
                  <RefreshCw className="size-3" /> 同步
                </Button>
              </div>
              <Button size="sm" onClick={collectAllWrong} className="w-full">
                <DownloadCloud className="size-3.5" /> 一键收录本卷错题 ({errCount})
              </Button>
            </div>
          </aside>
        )}
      </div>

      {toastMsg && (
        <div className="pointer-events-none fixed top-16 left-1/2 z-[100010] -translate-x-1/2 rounded-md border border-border bg-foreground px-3.5 py-2 text-xs font-medium text-background shadow-md">
          {toastMsg}
        </div>
      )}

      <ImageLightbox src={zoomSrc} onClose={() => setZoomSrc(null)} />
      <ScratchpadOverlay
        open={draftOpen}
        onClose={() => setDraftOpen(false)}
        draftKey={q?.uid || "wb_global"}
        isDark={prefs.theme === "dark"}
      />
    </div>
  );
}
