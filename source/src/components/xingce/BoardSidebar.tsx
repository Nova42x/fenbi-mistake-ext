import { useState, type ComponentType } from "react";
import {
  RiAddCircleLine,
  RiBarChartBoxLine,
  RiBook2Line,
  RiCompass3Line,
  RiDatabase2Line,
  RiFileChartLine,
  RiFireLine,
  RiHome7Line,
  RiMenuFoldLine,
  RiMenuUnfoldLine,
  RiRefreshLine,
} from "@remixicon/react";
import { Counter } from "@/components/base/badges/counter";
import { Divider } from "@/components/base/divider/divider";
import { Tooltip, TooltipTrigger } from "@/components/base/tooltip/tooltip";
import { ThemeToggle } from "@/components/application/theme/theme-toggle";
import { AccentPicker } from "@/components/xingce/AccentPicker";
import type { AggregateStats, PageKey } from "@/lib/types";
import { cx } from "@/utils/cx";

type IconComp = ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;

interface NavItem {
  key: PageKey;
  label: string;
  icon: IconComp;
  badgeKey?: "total" | "due";
}

const PRIMARY_NAV: NavItem[] = [
  { key: "overview", label: "复盘总览", icon: RiHome7Line },
  { key: "add", label: "录入错题", icon: RiAddCircleLine },
  { key: "book", label: "错题本", icon: RiBook2Line, badgeKey: "total" },
  { key: "exams", label: "套题成绩", icon: RiBarChartBoxLine },
  { key: "review", label: "今日复习", icon: RiRefreshLine, badgeKey: "due" },
];

const TOOL_NAV: NavItem[] = [
  { key: "weekly", label: "复盘周报", icon: RiFileChartLine },
  { key: "methods", label: "方法速查", icon: RiCompass3Line },
  { key: "backup", label: "数据备份", icon: RiDatabase2Line },
];

interface BoardSidebarProps {
  activePage: PageKey;
  onNavigate: (page: PageKey) => void;
  stats: AggregateStats;
}

export function BoardSidebar({ activePage, onNavigate, stats }: BoardSidebarProps) {
  const [collapsed, setCollapsed] = useState(false);

  const renderItem = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = activePage === item.key;
    const badgeCount =
      item.badgeKey === "total"
        ? stats.total
        : item.badgeKey === "due" && stats.dueCount > 0
          ? stats.dueCount
          : null;

    const btn = (
      <button
        key={item.key}
        type="button"
        onClick={() => onNavigate(item.key)}
        aria-current={isActive ? "page" : undefined}
        className={cx(
          "group relative flex w-full items-center rounded-xl transition-all duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
          collapsed ? "size-9 justify-center mx-auto" : "h-9 gap-2.5 px-2.5",
          isActive
            ? "bg-linear-to-b from-accent-500 to-accent-600 text-white shadow-nav-selected"
            : "text-text-secondary hover:bg-background-tertiary-default hover:text-text-primary",
        )}
      >
        <Icon
          className={cx(
            "size-[18px] shrink-0 transition-colors",
            isActive ? "text-white" : "text-foreground-icon-secondary group-hover:text-foreground-icon-primary",
          )}
          aria-hidden
        />
        {!collapsed && (
          <>
            <span className={cx("flex-1 truncate text-start", isActive ? "text-body-medium text-white" : "text-body-medium")}>
              {item.label}
            </span>
            {badgeCount !== null && (
              <Counter color={isActive ? "primary" : "neutral"}>{badgeCount}</Counter>
            )}
          </>
        )}
        {collapsed && item.badgeKey === "due" && stats.dueCount > 0 && (
          <span className="absolute top-1 end-1 size-2 rounded-full bg-rose-500 ring-2 ring-background-secondary-default" />
        )}
      </button>
    );

    if (collapsed) {
      return (
        <TooltipTrigger key={item.key} delay={200}>
          {btn}
          <Tooltip placement="right">{item.label}</Tooltip>
        </TooltipTrigger>
      );
    }
    return btn;
  };

  return (
    <aside
      className={cx(
        "relative flex h-full shrink-0 flex-col rounded-3xl border border-background-primary-default bg-background-secondary-default shadow-sidebar transition-[width] duration-250 ease-out select-none",
        collapsed ? "w-[68px] p-2.5" : "w-[252px] p-3",
      )}
    >
      {/* Brand header */}
      <div className={cx("flex items-center", collapsed ? "flex-col gap-2 pb-2" : "justify-between px-1 pb-3")}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-linear-to-b from-accent-500 to-accent-600 text-white shadow-nav-selected text-headline-semibold">
            行
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-body-semibold text-text-primary truncate">行测复盘工作台</div>
              <div className="text-caption-2-medium text-text-tertiary truncate">BoardUI · 错题 · 套题</div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          title={collapsed ? "展开侧栏" : "收起侧栏"}
          aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
          className="flex size-7 shrink-0 items-center justify-center rounded-lg text-foreground-icon-tertiary hover:bg-background-tertiary-default hover:text-foreground-icon-primary transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
        >
          {collapsed ? <RiMenuUnfoldLine className="size-4" /> : <RiMenuFoldLine className="size-4" />}
        </button>
      </div>

      {/* Primary nav */}
      <div className="flex flex-1 flex-col gap-1 overflow-y-auto py-1">
        {!collapsed && (
          <div className="px-2.5 pb-1 text-caption-2-semibold tracking-wider text-text-tertiary uppercase">
            复盘核心
          </div>
        )}
        <nav className="flex flex-col gap-1" aria-label="核心模块">
          {PRIMARY_NAV.map(renderItem)}
        </nav>

        <div className="my-2.5 px-1">
          <Divider />
        </div>

        {!collapsed && (
          <div className="px-2.5 pb-1 text-caption-2-semibold tracking-wider text-text-tertiary uppercase">
            分析与工具
          </div>
        )}
        <nav className="flex flex-col gap-1" aria-label="工具与分析">
          {TOOL_NAV.map(renderItem)}
        </nav>
      </div>

      {/* Bottom stats & appearance controls */}
      <div className="mt-2 flex flex-col gap-2.5 pt-2">
        {!collapsed && (
          <button
            type="button"
            onClick={() => onNavigate(stats.dueCount > 0 ? "review" : "exams")}
            className="flex flex-col gap-1.5 rounded-2xl border border-border-button-default bg-background-primary-default p-3 text-start shadow-card transition-colors hover:border-border-button-hover cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-caption-1-semibold text-text-secondary">
                <RiFireLine className="size-3.5 text-accent-500" />
                {stats.dueCount > 0 ? "待复习提醒" : "累计套题正确率"}
              </span>
              <Counter color={stats.dueCount > 0 ? "primary" : "neutral"}>
                {stats.dueCount > 0 ? `${stats.dueCount} 题` : `${stats.examCount} 套`}
              </Counter>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-title-2-semibold tabular-nums text-text-primary">
                {stats.dueCount > 0
                  ? `${stats.dueCount} 题到期`
                  : stats.overallExamAccuracy !== null
                    ? `${stats.overallExamAccuracy}%`
                    : "—"}
              </span>
              <span className="text-caption-2-medium text-text-tertiary">
                掌握 {stats.masteryRate}%
              </span>
            </div>
          </button>
        )}

        {/* Theme & Accent bar */}
        <div
          className={cx(
            "flex items-center rounded-2xl border border-border-button-default bg-background-primary-default p-2 shadow-card",
            collapsed ? "justify-center" : "justify-between gap-2",
          )}
        >
          {collapsed ? (
            <ThemeToggle collapsed />
          ) : (
            <>
              <ThemeToggle appearance="sidebar-segmented" size="small" />
              <AccentPicker compact />
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
