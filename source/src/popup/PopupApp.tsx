import { useEffect, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Compass,
  DownloadCloud,
  LayoutDashboard,
  Moon,
  PlusCircle,
  RotateCcw,
  Sun,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { getStats } from "@/lib/db";
import {
  applyShadcnTheme,
  subscribeShadcnTheme,
  type ShadcnColor,
  type ShadcnMode,
} from "@/lib/theme-sync";
import type { AggregateStats } from "@/lib/types";
import { cn } from "@/lib/utils";

interface PageStatus {
  ready: boolean;
  tabId: number | null;
  text: string;
}

export function PopupApp() {
  const [mode, setMode] = useState<ShadcnMode>("light");
  const [color, setColor] = useState<ShadcnColor>("zinc");
  const [stats, setStats] = useState<Pick<AggregateStats, "dueCount" | "total" | "masteryRate">>({
    dueCount: 0,
    total: 0,
    masteryRate: 0,
  });
  const [pageStatus, setPageStatus] = useState<PageStatus>({
    ready: false,
    tabId: null,
    text: "正在检测当前标签页...",
  });
  const [collecting, setCollecting] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; isErr?: boolean } | null>(null);

  const loadStats = async () => {
    try {
      const st = await getStats();
      setStats({
        dueCount: st.dueCount || 0,
        total: st.total || 0,
        masteryRate: st.masteryRate || 0,
      });
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const unsub = subscribeShadcnTheme(({ mode: m, color: c }) => {
      setMode(m);
      setColor(c);
    });
    loadStats();

    (async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (
          !tab ||
          !tab.id ||
          !/^https:\/\/spa\.fenbi\.com\/ti\/exam\/solution\//.test(tab.url || "")
        ) {
          setPageStatus({
            ready: false,
            tabId: null,
            text: "打开粉笔解析页（spa.fenbi.com/ti/exam/solution/*）即可一键收集整卷错题与套题成绩。",
          });
          return;
        }
        try {
          const resp = await chrome.tabs.sendMessage(tab.id, { type: "GET_PAGE_STATUS" });
          if (resp?.ok) {
            setPageStatus({
              ready: resp.wrongCount > 0,
              tabId: tab.id,
              text: `${resp.examTitle}（检测到 ${resp.wrongCount} 道错题）`,
            });
            return;
          }
        } catch {
          setPageStatus({
            ready: false,
            tabId: tab.id,
            text: "检测到粉笔解析页，请先刷新该页面一次以激活采集。",
          });
        }
      } catch {
        setPageStatus({
          ready: false,
          tabId: null,
          text: "打开粉笔解析页即可一键收录错题。",
        });
      }
    })();

    return unsub;
  }, []);

  const handleCollect = async () => {
    if (!pageStatus.tabId) return;
    setCollecting(true);
    setFeedback({ text: "正在收录错题并同步套题成绩..." });
    try {
      const resp = await chrome.tabs.sendMessage(pageStatus.tabId, {
        type: "COLLECT_CURRENT_EXAM",
      });
      if (resp?.ok) {
        setFeedback({
          text: `✓ 新增 ${resp.added} 道错题，已同步套题成绩（库共 ${resp.total} 题）`,
        });
        await loadStats();
      } else {
        setFeedback({ text: resp?.error || "收录失败，请刷新粉笔页面后重试", isErr: true });
      }
    } catch {
      setFeedback({ text: "请先刷新当前粉笔解析页再点击收录", isErr: true });
    } finally {
      setCollecting(false);
    }
  };

  const openPage = (hash: string) => {
    chrome.runtime.sendMessage({ type: "OPEN_MISTAKE_BOOK", hash });
    window.close();
  };

  return (
    <div className="flex w-[360px] flex-col gap-3.5 bg-background p-4 text-foreground">
      {/* Header */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground text-sm font-bold shadow-xs">
            行
          </div>
          <div>
            <div className="text-sm font-semibold leading-tight">行测复盘工作台</div>
            <div className="text-[11px] text-muted-foreground">shadcn/ui · 粉笔错题本</div>
          </div>
        </div>
        <Button
          variant="outline"
          size="icon"
          className="size-8"
          onClick={() => {
            const nextMode: ShadcnMode = mode === "dark" ? "light" : "dark";
            applyShadcnTheme(nextMode, color);
            setMode(nextMode);
          }}
        >
          {mode === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </Button>
      </header>

      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => openPage("#review")}
          className="flex flex-col items-start rounded-lg border border-border bg-card p-2.5 text-left transition-colors hover:bg-accent/50 cursor-pointer"
        >
          <span className="text-[11px] text-muted-foreground">今日待复习</span>
          <span className="text-xl font-bold tabular-nums">{stats.dueCount}</span>
        </button>
        <button
          type="button"
          onClick={() => openPage("#book")}
          className="flex flex-col items-start rounded-lg border border-border bg-card p-2.5 text-left transition-colors hover:bg-accent/50 cursor-pointer"
        >
          <span className="text-[11px] text-muted-foreground">错题总数</span>
          <span className="text-xl font-bold tabular-nums">{stats.total}</span>
        </button>
        <button
          type="button"
          onClick={() => openPage("#overview")}
          className="flex flex-col items-start rounded-lg border border-border bg-card p-2.5 text-left transition-colors hover:bg-accent/50 cursor-pointer"
        >
          <span className="text-[11px] text-muted-foreground">掌握率</span>
          <span className="text-xl font-bold tabular-nums">{stats.masteryRate}%</span>
        </button>
      </div>

      {/* Active Tab Status */}
      <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-muted/40 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span
              className={cn(
                "size-2 rounded-full",
                pageStatus.ready ? "bg-emerald-500" : "bg-amber-500",
              )}
            />
            <span className="text-xs font-medium">当前页面状态</span>
          </div>
          {pageStatus.ready && <Badge variant="secondary" className="text-[10px]">可采集</Badge>}
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">{pageStatus.text}</p>
        <Button
          size="sm"
          disabled={!pageStatus.ready || collecting}
          onClick={handleCollect}
          className="w-full"
        >
          <DownloadCloud className="size-3.5" />
          {collecting ? "正在同步..." : "一键收录本卷错题 & 同步成绩"}
        </Button>
        {feedback && (
          <div
            className={cn(
              "rounded-md border px-2.5 py-1.5 text-xs",
              feedback.isErr
                ? "border-destructive/40 bg-destructive/10 text-destructive"
                : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
            )}
          >
            {feedback.text}
          </div>
        )}
      </div>

      <Separator />

      {/* Quick Navigation */}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="sm" className="justify-start" onClick={() => openPage("#overview")}>
          <LayoutDashboard className="size-3.5" /> 复盘总览
        </Button>
        <Button variant="outline" size="sm" className="justify-start" onClick={() => openPage("#review")}>
          <RotateCcw className="size-3.5" /> 今日复习
        </Button>
        <Button variant="outline" size="sm" className="justify-start" onClick={() => openPage("#book")}>
          <BookOpen className="size-3.5" /> 错题本
        </Button>
        <Button variant="outline" size="sm" className="justify-start" onClick={() => openPage("#add")}>
          <PlusCircle className="size-3.5" /> 录入错题
        </Button>
        <Button variant="outline" size="sm" className="justify-start" onClick={() => openPage("#exams")}>
          <BarChart3 className="size-3.5" /> 套题成绩
        </Button>
        <Button variant="outline" size="sm" className="justify-start" onClick={() => openPage("#methods")}>
          <Compass className="size-3.5" /> 方法速查
        </Button>
      </div>
    </div>
  );
}
