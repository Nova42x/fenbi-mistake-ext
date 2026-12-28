import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  RiArrowLeftLine,
  RiArrowRightLine,
  RiBook2Line,
  RiDownloadCloud2Line,
  RiEdit2Line,
  RiEyeLine,
  RiEyeOffLine,
  RiFilter3Line,
  RiLayoutRight2Line,
  RiPushpinLine,
  RiRefreshLine,
  RiSparklingLine,
  RiStarFill,
  RiStarLine,
} from "@remixicon/react";
import type { AccentHue } from "@/components/application/theme/accent";
import { Chip } from "@/components/base/badges/chip";
import { Counter } from "@/components/base/badges/counter";
import { Button } from "@/components/base/buttons/button";
import { Kbd } from "@/components/base/kbd/kbd";
import { Meter } from "@/components/base/meter/meter";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/base/segmented-control/segmented-control";
import {
  ImageLightbox,
  OptionsList,
  RichAnalysis,
  RichMaterial,
  RichStem,
} from "@/components/xingce/QuestionRenderer";
import { ScratchpadOverlay } from "@/components/xingce/ScratchpadOverlay";
import { applyAccentToElement } from "@/lib/theme-sync";
import type { ScrapedQuestion } from "@/lib/types";
import { cx } from "@/utils/cx";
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
  const [accentHue, setAccentHue] = useState<AccentHue>("blue");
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

  const rootRef = useRef<HTMLDivElement>(null);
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

  // Sync accent hue from chrome.storage.local
  useEffect(() => {
    try {
      chrome.storage?.local?.get(["bui_accent"], (res) => {
        if (res?.bui_accent) setAccentHue(res.bui_accent as AccentHue);
      });
      const onChanged = (
        changes: Record<string, chrome.storage.StorageChange>,
        area: string,
      ) => {
        if (area === "local" && changes.bui_accent?.newValue) {
          setAccentHue(changes.bui_accent.newValue as AccentHue);
        }
      };
      chrome.storage?.onChanged?.addListener(onChanged);
      return () => chrome.storage?.onChanged?.removeListener(onChanged);
    } catch {
      return undefined;
    }
  }, []);

  useEffect(() => {
    applyAccentToElement(rootRef.current, accentHue);
  }, [accentHue, prefs.enabled, onSolution]);

  // Toggle page scroll lock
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
      if (resp?.ok && Array.isArray(resp.ids)) {
        setCollectedIds(new Set(resp.ids));
      }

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

      if (announce) {
        notify(`已同步：${nextLoaded}/${fresh.length} 题`);
      }
    },
    [notify],
  );

  // Initial sync + MutationObserver + URL navigation watch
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
      const relevant = mutations.some((m) => {
        const t = m.target as Element | null;
        return t && t.id !== "fbwb-host";
      });
      if (relevant) schedule(450);
    });
    obs.observe(document.body, { childList: true, subtree: true });

    return () => {
      window.clearTimeout(boot);
      if (timer) window.clearTimeout(timer);
      obs.disconnect();
    };
  }, [syncDom]);

  // Listen to Popup messages (GET_PAGE_STATUS / COLLECT_CURRENT_EXAM)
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
      if (!list[idx].loaded) {
        triggerLazyLoad(idx);
      }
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
        } else {
          notify(`移除失败：${resp?.error || "请刷新页面重试"}`);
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
      } else {
        notify(`收录失败：${resp?.error || "请刷新页面重试"}`);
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
    const resp = await sendBgMsg<{
      ok?: boolean;
      added?: number;
      total?: number;
      error?: string;
    }>({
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
    } else {
      notify(`批量收录失败：${resp?.error || "请刷新重试"}`);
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
        window.setTimeout(() => {
          scrollTarget.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 120);
      }
    },
    [notify, updatePrefs],
  );

  // Restore scroll position for shared Data Analysis materials
  const currentQ = questions[Math.min(currentIndex, Math.max(0, questions.length - 1))];
  const matKey = currentQ?.materialGroupId || (currentQ ? `single-${currentQ.num}` : "");
  useEffect(() => {
    if (matScrollRef.current && matKey) {
      matScrollRef.current.scrollTop = matScrollCache.current[matKey] || 0;
    }
  }, [matKey, currentIndex]);

  // Global keyboard shortcuts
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
    prefs.theme === "dark" ? "dark" : prefs.theme === "paper" ? "bui-paper" : "";

  // Floating reopen pill when exited to native Fenbi view
  if (!prefs.enabled) {
    return (
      <div
        ref={rootRef}
        className={cx(
          themeClass,
          "fixed end-5 bottom-5 z-[99995] flex items-center gap-2 font-sans antialiased",
        )}
      >
        <Button
          variant="secondary"
          leadingIcon={RiBook2Line}
          onClick={() => sendBgMsg({ type: "OPEN_MISTAKE_BOOK" })}
          className="shadow-lg"
        >
          错题本 ({collectedIds.size})
        </Button>
        <Button
          variant="primary"
          leadingIcon={RiSparklingLine}
          onClick={() => {
            updatePrefs({ enabled: true });
            syncDom(true);
          }}
          className="shadow-lg"
        >
          进入专注复盘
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

  const siblings =
    q?.materialGroupId ? questions.filter((x) => x.materialGroupId === q.materialGroupId) : [];

  return (
    <div
      ref={rootRef}
      style={{ ["--bui-q-fs" as string]: `${prefs.fontSize}px` }}
      className={cx(
        themeClass,
        "fixed inset-0 z-[99990] flex flex-col bg-background-full text-text-primary font-sans antialiased select-text",
      )}
    >
      {/* Top BoardUI Header Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-separator-border bg-background-primary-default px-4 shadow-2xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <Button
            variant="secondary"
            size="small"
            leadingIcon={RiArrowLeftLine}
            onClick={() => exitWorkbench()}
            title="返回原版页面 (Esc)"
          >
            原版
          </Button>
          <span
            className="max-w-[280px] truncate text-body-semibold text-text-primary"
            title={examTitle}
          >
            {examTitle}
          </span>
          <Chip color="blue" variant="caption">
            BoardUI 专注复盘
          </Chip>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="secondary"
            size="small"
            leadingIcon={RiBook2Line}
            onClick={() => sendBgMsg({ type: "OPEN_MISTAKE_BOOK" })}
          >
            错题本 ({collectedIds.size})
          </Button>

          {q && (
            <>
              <div className="h-5 w-px bg-separator-border" />
              <div className="flex items-center gap-1.5 rounded-lg border border-separator-border bg-background-secondary-default px-2.5 py-1 text-caption-1-semibold tabular-nums">
                <span>第 {q.num} 题</span>
                <span className="text-text-tertiary">·</span>
                <span
                  className={cx(
                    q.status === "correct"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : q.status === "wrong"
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-text-tertiary",
                  )}
                >
                  {q.status === "correct" ? "答对" : q.status === "wrong" ? "答错" : "未判"}
                </span>
              </div>
              <Button
                variant="secondary"
                size="small"
                iconOnly
                leadingIcon={RiArrowLeftLine}
                aria-label="上一题"
                title="上一题 (← / K)"
                onClick={() => stepQuestion(-1)}
              />
              <Button
                variant="secondary"
                size="small"
                iconOnly
                leadingIcon={RiArrowRightLine}
                aria-label="下一题"
                title="下一题 (→ / J)"
                onClick={() => stepQuestion(1)}
              />
            </>
          )}

          <div className="h-5 w-px bg-separator-border" />

          {/* Theme SegmentedControl: Light / Paper / Dark */}
          <SegmentedControl
            aria-label="切换皮肤"
            selectedKeys={[prefs.theme]}
            onSelectionChange={(s) => {
              const v = [...s][0] as WbTheme | undefined;
              if (v) updatePrefs({ theme: v });
            }}
          >
            <SegmentedControlItem id="light">浅</SegmentedControlItem>
            <SegmentedControlItem id="paper">暖</SegmentedControlItem>
            <SegmentedControlItem id="dark">暗</SegmentedControlItem>
          </SegmentedControl>

          <Button
            variant={draftOpen ? "primary" : "secondary"}
            size="small"
            leadingIcon={RiEdit2Line}
            title="高透明草稿纸 (D)"
            onClick={() => setDraftOpen((v) => !v)}
          >
            草稿纸
          </Button>
          <Button
            variant={prefs.maskMode ? "primary" : "secondary"}
            size="small"
            leadingIcon={prefs.maskMode ? RiEyeOffLine : RiEyeLine}
            title="重做遮罩 (Space)"
            onClick={() => {
              const next = !prefs.maskMode;
              updatePrefs({ maskMode: next });
              setMaskRevealed(false);
              notify(next ? "已开启重做遮罩（选项保持清晰可做题）" : "已关闭重做遮罩");
            }}
          >
            遮罩
          </Button>
          <Button
            variant={prefs.wrongOnly ? "primary" : "secondary"}
            size="small"
            leadingIcon={RiFilter3Line}
            title="只看错题 (E)"
            onClick={toggleWrongOnly}
          >
            错题
          </Button>
          <Button
            variant={prefs.showCard ? "primary" : "secondary"}
            size="small"
            leadingIcon={RiLayoutRight2Line}
            title="开关右侧答题卡 (C)"
            onClick={() => updatePrefs({ showCard: !prefs.showCard })}
          >
            答题卡
          </Button>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="xs"
              onClick={() => updatePrefs({ fontSize: Math.max(13, prefs.fontSize - 1) })}
            >
              A-
            </Button>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => updatePrefs({ fontSize: Math.min(19, prefs.fontSize + 1) })}
            >
              A+
            </Button>
          </div>
        </div>
      </header>

      {/* 3-Column BoardUI Workspace Body */}
      <div className="flex min-h-0 flex-1 gap-3.5 p-3.5">
        {!q ? (
          <section className="flex flex-1 flex-col items-center justify-center gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-8 shadow-card">
            <div className="text-headline-semibold text-text-primary">正在读取粉笔题目数据...</div>
            <div className="text-body-2-regular text-text-tertiary">
              如果页面刚打开，请稍等 1-2 秒或点击立即同步
            </div>
            <Button variant="primary" size="small" leadingIcon={RiRefreshLine} onClick={() => syncDom(true)}>
              立即同步
            </Button>
          </section>
        ) : !q.loaded ? (
          <>
            <section className="flex flex-1 flex-col items-center justify-center gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-8 shadow-card">
              <div className="text-headline-semibold text-text-primary">
                正在懒加载第 {q.num} 题...
              </div>
              <div className="text-body-2-regular text-text-tertiary">
                已自动触发粉笔原页面加载此题内容
              </div>
              <Button
                variant="primary"
                size="small"
                leadingIcon={RiRefreshLine}
                onClick={() => triggerLazyLoad(currentIndex)}
              >
                重新加载此题
              </Button>
            </section>
            <section className="flex flex-1 items-center justify-center rounded-3xl border border-border-button-default bg-background-primary-default p-8 text-body-2-regular text-text-tertiary shadow-card">
              加载完成后将自动显示解析与选项
            </section>
          </>
        ) : (
          <>
            {/* LEFT COLUMN: ONLY Data Analysis fills with material; other types show stem + options */}
            <section className="flex min-w-0 flex-[1.08] flex-col overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default shadow-card">
              {q.materialHtml ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-separator-border bg-background-secondary-default/75 px-4 py-2.5 shrink-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-body-2-semibold text-text-primary">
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
                              className={cx(
                                "flex h-6 min-w-7 items-center justify-center rounded-lg border px-1.5 text-caption-1-semibold tabular-nums transition-all cursor-pointer",
                                sq.status === "correct"
                                  ? "border-emerald-500/35 bg-status-lime-background text-status-lime-text"
                                  : sq.status === "wrong"
                                    ? "border-rose-500/35 bg-status-rose-background text-status-rose-text"
                                    : "border-separator-border bg-background-primary-default text-text-secondary",
                                sq.idx === q.idx && "ring-2 ring-accent-500",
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
                        variant={isCollected ? "primary" : "secondary"}
                        size="xs"
                        leadingIcon={isCollected ? RiStarFill : RiStarLine}
                        onClick={() => toggleCollectSingle(q)}
                      >
                        {isCollected ? "已收录" : "收录此题"}
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        leadingIcon={RiPushpinLine}
                        onClick={() => exitWorkbench(q.el)}
                      >
                        原版 / 评论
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
                        className={cx(
                          "text-title-2-semibold tabular-nums",
                          q.status === "correct"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : q.status === "wrong"
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-text-primary",
                        )}
                      >
                        {q.num}.
                      </span>
                      <Chip color="soft" variant="caption">
                        {q.type}
                      </Chip>
                      <Chip color="blue" variant="caption">
                        {q.module}
                      </Chip>
                      {masked ? (
                        <Chip color="orange" variant="caption">
                          遮罩自测中
                        </Chip>
                      ) : q.status === "correct" ? (
                        <Chip color="lime" variant="caption">
                          ✓ 回答正确
                        </Chip>
                      ) : q.status === "wrong" ? (
                        <Chip color="rose" variant="caption">
                          ✗ 回答错误
                        </Chip>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant={isCollected ? "primary" : "secondary"}
                        size="xs"
                        leadingIcon={isCollected ? RiStarFill : RiStarLine}
                        onClick={() => toggleCollectSingle(q)}
                      >
                        {isCollected ? "已收录" : "收录此题"}
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        leadingIcon={RiPushpinLine}
                        onClick={() => exitWorkbench(q.el)}
                      >
                        原版 / 评论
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

              {/* Bottom Shortcut Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-separator-border bg-background-secondary-default/45 px-4 py-2 text-caption-1-medium text-text-tertiary shrink-0">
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

            {/* MIDDLE COLUMN: (Data Analysis: Question & Options on top) + Stats + Structured Analysis */}
            <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default shadow-card">
              <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
                {/* ONLY Data Analysis: Question + Options rendered cleanly on top */}
                {q.materialHtml && (
                  <div className="flex flex-col gap-3 border-b border-separator-border pb-4">
                    <div className="flex items-center gap-2">
                      <span className="h-4 w-1 rounded-full bg-accent-500" />
                      <span className="text-body-semibold text-text-primary">题目与选项</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cx(
                          "text-headline-semibold tabular-nums",
                          q.status === "correct"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : q.status === "wrong"
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-text-primary",
                        )}
                      >
                        {q.num}.
                      </span>
                      <Chip color="soft" variant="caption">
                        {q.type}
                      </Chip>
                      <Chip color="blue" variant="caption">
                        {q.module}
                      </Chip>
                      {masked ? (
                        <Chip color="orange" variant="caption">
                          遮罩自测中
                        </Chip>
                      ) : q.status === "correct" ? (
                        <Chip color="lime" variant="caption">
                          ✓ 回答正确
                        </Chip>
                      ) : q.status === "wrong" ? (
                        <Chip color="rose" variant="caption">
                          ✗ 回答错误
                        </Chip>
                      ) : null}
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

                {/* Stats strip */}
                <div className="relative">
                  <div
                    className={cx(
                      "grid grid-cols-[repeat(auto-fit,minmax(78px,1fr))] gap-2 rounded-2xl border border-separator-border bg-background-secondary-default p-3 text-center transition-[filter]",
                      masked && "blur-md select-none pointer-events-none",
                    )}
                  >
                    <div>
                      <div className="text-title-3-semibold text-emerald-600 dark:text-emerald-400">
                        {q.correctKey || "-"}
                      </div>
                      <div className="text-caption-2-medium text-text-tertiary">正确答案</div>
                    </div>
                    {q.status === "wrong" && q.yourKey && (
                      <div>
                        <div className="text-title-3-semibold text-rose-600 dark:text-rose-400">
                          {q.yourKey}
                        </div>
                        <div className="text-caption-2-medium text-text-tertiary">你的答案</div>
                      </div>
                    )}
                    <div>
                      <div
                        className={cx(
                          "text-title-3-semibold tabular-nums",
                          isHard ? "text-rose-600 dark:text-rose-400" : "text-accent-600",
                        )}
                      >
                        {q.accuracy || "-"}
                      </div>
                      <div className="text-caption-2-medium text-text-tertiary">
                        全站正确率{isHard ? " · 难" : ""}
                      </div>
                    </div>
                    <div>
                      <div className="text-title-3-semibold tabular-nums text-text-primary">
                        {q.time || "-"}
                      </div>
                      <div className="text-caption-2-medium text-text-tertiary">答题用时</div>
                    </div>
                    {q.errorProne && (
                      <div>
                        <div className="text-title-3-semibold text-amber-600 dark:text-amber-400">
                          {q.errorProne}
                        </div>
                        <div className="text-caption-2-medium text-text-tertiary">
                          {isTrapHit ? "⚠ 踩中易错" : "易错项"}
                        </div>
                      </div>
                    )}
                  </div>

                  {masked && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Button
                        variant="primary"
                        size="small"
                        leadingIcon={RiEyeLine}
                        onClick={() => setMaskRevealed(true)}
                      >
                        点击揭晓答案与解析（或按 Space）
                      </Button>
                    </div>
                  )}
                </div>

                {/* Analysis header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="h-4 w-1 rounded-full bg-accent-500" />
                    <span className="text-body-semibold text-text-primary">解析</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {activeBlank >= 0 && (
                      <Button variant="secondary" size="xs" onClick={() => setActiveBlank(-1)}>
                        已联动第 {activeBlank + 1} 空 ×
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="xs"
                      leadingIcon={RiSparklingLine}
                      onClick={() => updatePrefs({ smartAnalysis: !prefs.smartAnalysis })}
                    >
                      {prefs.smartAnalysis ? "智能高亮：开" : "智能高亮：关"}
                    </Button>
                  </div>
                </div>

                <div className={cx("transition-[filter]", masked && "blur-md select-none pointer-events-none")}>
                  <RichAnalysis
                    question={q}
                    smartAnalysis={prefs.smartAnalysis}
                    activeBlank={activeBlank}
                    onZoomImage={setZoomSrc}
                  />
                </div>

                {(q.keypoint || q.source || q.note) && (
                  <div
                    className={cx(
                      "flex flex-wrap gap-2 pt-1 transition-[filter]",
                      masked && "blur-md select-none pointer-events-none",
                    )}
                  >
                    {q.keypoint && (
                      <Chip color="soft" variant="caption">
                        考点：{q.keypoint}
                      </Chip>
                    )}
                    {q.source && (
                      <Chip color="soft" variant="caption">
                        来源：{q.source}
                      </Chip>
                    )}
                    {q.note && (
                      <Chip color="yellow" variant="caption">
                        笔记：{q.note}
                      </Chip>
                    )}
                  </div>
                )}
              </div>
            </section>
          </>
        )}

        {/* RIGHT COLUMN: Collapsible BoardUI Answer Card */}
        {prefs.showCard && (
          <aside className="flex w-[264px] shrink-0 flex-col overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default shadow-card">
            <div className="flex items-center justify-between border-b border-separator-border px-4 py-3 shrink-0">
              <span className="text-body-2-semibold text-text-primary">答题卡</span>
              <span className="text-caption-1-semibold tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400">对 {okCount}</span>
                <span className="mx-1 text-text-tertiary">·</span>
                <span className="text-rose-600 dark:text-rose-400">错 {errCount}</span>
                {graded > 0 && (
                  <span className="ms-1.5 text-text-tertiary">{examPct}%</span>
                )}
              </span>
            </div>

            <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-3.5">
              {cardGroups.map((g) => {
                const gOk = g.items.filter((x) => x.status === "correct").length;
                const gErr = g.items.filter((x) => x.status === "wrong").length;
                const gTotal = gOk + gErr || g.items.length;
                return (
                  <div key={g.name} className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-caption-1-semibold">
                      <span className="truncate text-text-primary">{g.name}</span>
                      <span className="shrink-0 tabular-nums text-text-tertiary">
                        {gOk}/{g.items.length}
                      </span>
                    </div>
                    <Meter
                      aria-label={g.name}
                      value={gOk}
                      maxValue={gTotal || 1}
                      showValueLabel={false}
                      tone="success"
                      size="sm"
                    />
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
                            title={`第 ${item.num} 题${isCol ? "（已收录至错题本）" : ""}`}
                            className={cx(
                              "relative flex h-7 items-center justify-center rounded-lg border text-caption-1-semibold tabular-nums transition-all cursor-pointer hover:-translate-y-px",
                              item.status === "correct"
                                ? "border-emerald-500/35 bg-status-lime-background text-status-lime-text"
                                : item.status === "wrong"
                                  ? "border-rose-500/35 bg-status-rose-background text-status-rose-text"
                                  : "border-separator-border bg-background-secondary-default text-text-tertiary",
                              isCur &&
                                "z-10 ring-2 ring-accent-500 ring-offset-1 ring-offset-background-primary-default",
                              isDim && "opacity-25",
                            )}
                          >
                            {item.num}
                            {isCol && (
                              <span className="absolute top-0.5 end-0.5 size-1.5 rounded-full bg-amber-500" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col gap-2 border-t border-separator-border bg-background-secondary-default/45 p-3 shrink-0">
              <div className="flex items-center justify-between text-caption-2-medium text-text-tertiary">
                <span className="tabular-nums">
                  已加载 {loadedCount}/{questions.length} · 已收 {examCollectedCount}
                </span>
                <Button variant="ghost" size="xs" leadingIcon={RiRefreshLine} onClick={() => syncDom(true)}>
                  同步
                </Button>
              </div>
              <Button
                variant="primary"
                size="small"
                leadingIcon={RiDownloadCloud2Line}
                onClick={collectAllWrong}
                className="w-full"
              >
                一键收录本卷错题 ({errCount})
              </Button>
            </div>
          </aside>
        )}
      </div>

      {/* Floating Toast inside Shadow DOM */}
      {toastMsg && (
        <div className="pointer-events-none fixed top-16 left-1/2 z-[100010] -translate-x-1/2 rounded-xl bg-neutral-900/92 px-4 py-2 text-body-2-medium text-white shadow-lg dark:bg-neutral-100 dark:text-neutral-950">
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
