import { useEffect, useState } from "react";
import {
  RiAddCircleLine,
  RiBarChartBoxLine,
  RiBook2Line,
  RiCompass3Line,
  RiDownloadCloud2Line,
  RiHome7Line,
  RiRefreshLine,
} from "@remixicon/react";
import { ThemeToggle } from "@/components/application/theme/theme-toggle";
import { Chip } from "@/components/base/badges/chip";
import { StatusDot } from "@/components/base/badges/status-dot";
import { Button } from "@/components/base/buttons/button";
import { Divider } from "@/components/base/divider/divider";
import { getStats } from "@/lib/db";
import { initExtensionThemeSync } from "@/lib/theme-sync";
import type { AggregateStats } from "@/lib/types";
import { cx } from "@/utils/cx";

interface PageStatus {
  ready: boolean;
  tabId: number | null;
  text: string;
  wrongCount: number;
}

export function PopupApp() {
  const [stats, setStats] = useState<Pick<AggregateStats, "dueCount" | "total" | "masteryRate">>({
    dueCount: 0,
    total: 0,
    masteryRate: 0,
  });
  const [pageStatus, setPageStatus] = useState<PageStatus>({
    ready: false,
    tabId: null,
    text: "正在检测当前标签页...",
    wrongCount: 0,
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
      try {
        const resp = await chrome.runtime.sendMessage({ type: "GET_STATS" });
        if (resp?.ok && resp.stats) {
          setStats({
            dueCount: resp.stats.dueCount || 0,
            total: resp.stats.total || 0,
            masteryRate: resp.stats.masteryRate || 0,
          });
        }
      } catch {
        // ignore
      }
    }
  };

  useEffect(() => {
    const stopTheme = initExtensionThemeSync();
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
            wrongCount: 0,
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
              wrongCount: resp.wrongCount || 0,
            });
            return;
          }
        } catch {
          setPageStatus({
            ready: false,
            tabId: tab.id,
            text: "检测到粉笔解析页，请先刷新该页面一次以激活采集。",
            wrongCount: 0,
          });
        }
      } catch {
        setPageStatus({
          ready: false,
          tabId: null,
          text: "打开粉笔解析页即可一键收录错题。",
          wrongCount: 0,
        });
      }
    })();

    return stopTheme;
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
        setFeedback({
          text: resp?.error || "收录失败，请刷新粉笔页面后重试",
          isErr: true,
        });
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
    <div className="flex w-[364px] flex-col gap-3.5 bg-background-full p-3.5 text-text-primary">
      {/* Top Brand Header */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-linear-to-b from-accent-500 to-accent-600 text-white shadow-nav-selected text-headline-semibold">
            行
          </div>
          <div className="min-w-0">
            <div className="text-body-semibold text-text-primary leading-tight whitespace-nowrap">
              行测复盘工作台
            </div>
            <div className="text-caption-2-medium text-text-tertiary whitespace-nowrap">
              BoardUI · 粉笔错题本
            </div>
          </div>
        </div>
        <ThemeToggle appearance="sidebar-segmented" size="small" />
      </header>

      {/* 3 Compact KPI Tiles */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => openPage("#review")}
          className="flex flex-col items-start gap-0.5 rounded-2xl border border-border-button-default bg-background-primary-default p-2.5 text-start shadow-card hover:border-accent-400 transition-colors cursor-pointer"
        >
          <span className="text-caption-2-medium text-text-tertiary">今日待复习</span>
          <span className="text-title-3-semibold tabular-nums text-accent-600">{stats.dueCount}</span>
        </button>
        <button
          type="button"
          onClick={() => openPage("#book")}
          className="flex flex-col items-start gap-0.5 rounded-2xl border border-border-button-default bg-background-primary-default p-2.5 text-start shadow-card hover:border-border-button-hover transition-colors cursor-pointer"
        >
          <span className="text-caption-2-medium text-text-tertiary">错题总数</span>
          <span className="text-title-3-semibold tabular-nums text-text-primary">{stats.total}</span>
        </button>
        <button
          type="button"
          onClick={() => openPage("#overview")}
          className="flex flex-col items-start gap-0.5 rounded-2xl border border-border-button-default bg-background-primary-default p-2.5 text-start shadow-card hover:border-border-button-hover transition-colors cursor-pointer"
        >
          <span className="text-caption-2-medium text-text-tertiary">掌握率</span>
          <span className="text-title-3-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {stats.masteryRate}%
          </span>
        </button>
      </div>

      {/* Active Fenbi Tab Card */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-border-button-default bg-background-primary-default p-3 shadow-card">
        <div className="flex items-start gap-2">
          <StatusDot color={pageStatus.ready ? "green" : "yellow"} className="mt-1" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-caption-1-semibold text-text-primary">当前页面状态</span>
              {pageStatus.ready && (
                <Chip color="lime" variant="caption">
                  可采集
                </Chip>
              )}
            </div>
            <p className="mt-0.5 text-caption-1-regular text-text-secondary leading-snug">
              {pageStatus.text}
            </p>
          </div>
        </div>

        <Button
          variant="primary"
          size="small"
          leadingIcon={RiDownloadCloud2Line}
          disabled={!pageStatus.ready || collecting}
          onClick={handleCollect}
          className="w-full"
        >
          {collecting ? "正在同步..." : "一键收录本卷错题 & 同步成绩"}
        </Button>

        {feedback && (
          <div
            className={cx(
              "rounded-xl px-2.5 py-1.5 text-caption-1-medium",
              feedback.isErr
                ? "bg-status-rose-background text-status-rose-text"
                : "bg-status-lime-background text-status-lime-text",
            )}
          >
            {feedback.text}
          </div>
        )}
      </div>

      <Divider />

      {/* Quick Navigation Grid */}
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="secondary"
          size="small"
          leadingIcon={RiHome7Line}
          onClick={() => openPage("#overview")}
          className="w-full justify-start"
        >
          复盘总览
        </Button>
        <Button
          variant="secondary"
          size="small"
          leadingIcon={RiRefreshLine}
          onClick={() => openPage("#review")}
          className="w-full justify-start"
        >
          今日复习
        </Button>
        <Button
          variant="secondary"
          size="small"
          leadingIcon={RiBook2Line}
          onClick={() => openPage("#book")}
          className="w-full justify-start"
        >
          错题本
        </Button>
        <Button
          variant="secondary"
          size="small"
          leadingIcon={RiAddCircleLine}
          onClick={() => openPage("#add")}
          className="w-full justify-start"
        >
          录入错题
        </Button>
        <Button
          variant="secondary"
          size="small"
          leadingIcon={RiBarChartBoxLine}
          onClick={() => openPage("#exams")}
          className="w-full justify-start"
        >
          套题成绩
        </Button>
        <Button
          variant="secondary"
          size="small"
          leadingIcon={RiCompass3Line}
          onClick={() => openPage("#methods")}
          className="w-full justify-start"
        >
          方法速查
        </Button>
      </div>
    </div>
  );
}
