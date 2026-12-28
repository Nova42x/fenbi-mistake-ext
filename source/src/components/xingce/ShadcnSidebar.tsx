import { useState, type ComponentType } from "react";
import {
  BarChart3,
  BookOpen,
  Compass,
  Database,
  FileBarChart2,
  Flame,
  LayoutDashboard,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  RotateCcw,
  Sun,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  SHADCN_COLORS,
  applyShadcnTheme,
  type ShadcnColor,
  type ShadcnMode,
} from "@/lib/theme-sync";
import type { AggregateStats, PageKey } from "@/lib/types";
import { cn } from "@/lib/utils";

type IconComp = ComponentType<{ className?: string }>;

interface NavItem {
  key: PageKey;
  label: string;
  icon: IconComp;
  badgeKey?: "total" | "due";
}

const PRIMARY_NAV: NavItem[] = [
  { key: "overview", label: "复盘总览", icon: LayoutDashboard },
  { key: "add", label: "录入错题", icon: PlusCircle },
  { key: "book", label: "错题本", icon: BookOpen, badgeKey: "total" },
  { key: "exams", label: "套题成绩", icon: BarChart3 },
  { key: "review", label: "今日复习", icon: RotateCcw, badgeKey: "due" },
];

const TOOL_NAV: NavItem[] = [
  { key: "weekly", label: "复盘周报", icon: FileBarChart2 },
  { key: "methods", label: "方法速查", icon: Compass },
  { key: "backup", label: "数据备份", icon: Database },
];

interface ShadcnSidebarProps {
  activePage: PageKey;
  onNavigate: (page: PageKey) => void;
  stats: AggregateStats;
  mode: ShadcnMode;
  color: ShadcnColor;
  onThemeChange: (mode: ShadcnMode, color: ShadcnColor) => void;
}

export function ShadcnSidebar({
  activePage,
  onNavigate,
  stats,
  mode,
  color,
  onThemeChange,
}: ShadcnSidebarProps) {
  const [collapsed, setCollapsed] = useState(false);

  const renderItem = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = activePage === item.key;
    const badgeVal =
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
        className={cn(
          "group relative flex w-full items-center rounded-md text-sm font-medium transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring",
          collapsed ? "size-9 justify-center mx-auto" : "h-8.5 gap-2.5 px-2.5",
          isActive
            ? "bg-primary text-primary-foreground shadow-xs"
            : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        )}
      >
        <Icon className="size-4 shrink-0" />
        {!collapsed && (
          <>
            <span className="flex-1 truncate text-left">{item.label}</span>
            {badgeVal !== null && (
              <span
                className={cn(
                  "inline-flex h-5 min-w-5 items-center justify-center rounded-md px-1.5 text-[11px] font-medium tabular-nums",
                  isActive
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {badgeVal}
              </span>
            )}
          </>
        )}
        {collapsed && item.badgeKey === "due" && stats.dueCount > 0 && (
          <span className="absolute top-1 right-1 size-2 rounded-full bg-destructive" />
        )}
      </button>
    );

    if (collapsed) {
      return (
        <Tooltip key={item.key}>
          <TooltipTrigger asChild>{btn}</TooltipTrigger>
          <TooltipContent side="right">{item.label}</TooltipContent>
        </Tooltip>
      );
    }
    return btn;
  };

  return (
    <TooltipProvider delayDuration={180}>
      <aside
        className={cn(
          "flex h-full shrink-0 flex-col bg-sidebar text-sidebar-foreground transition-[width] duration-200 select-none",
          collapsed ? "w-[60px] px-2 py-3" : "w-[244px] px-3 py-3",
        )}
      >
        {/* Brand Header */}
        <div
          className={cn(
            "flex items-center",
            collapsed ? "flex-col gap-2 pb-2" : "justify-between px-1 pb-3",
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground text-sm font-bold tracking-tight shadow-xs">
              行
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-sm font-semibold leading-tight truncate">行测复盘工作台</div>
                <div className="text-[11px] text-muted-foreground truncate">shadcn/ui · 错题复盘</div>
              </div>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 shrink-0 text-muted-foreground hover:text-foreground"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? "展开侧栏" : "收起侧栏"}
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </Button>
        </div>

        {/* Navigation */}
        <div className="flex flex-1 flex-col gap-1 overflow-y-auto py-1">
          {!collapsed && (
            <div className="px-2.5 pb-1 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
              复盘核心
            </div>
          )}
          <nav className="flex flex-col gap-0.5">{PRIMARY_NAV.map(renderItem)}</nav>

          <Separator className="my-2.5" />

          {!collapsed && (
            <div className="px-2.5 pb-1 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
              分析与工具
            </div>
          )}
          <nav className="flex flex-col gap-0.5">{TOOL_NAV.map(renderItem)}</nav>
        </div>

        {/* Footer Summary + Theme Switcher */}
        <div className="mt-2 flex flex-col gap-2 pt-2">
          {!collapsed && (
            <button
              type="button"
              onClick={() => onNavigate(stats.dueCount > 0 ? "review" : "exams")}
              className="flex flex-col gap-1.5 rounded-lg border border-sidebar-border bg-card p-3 text-left text-card-foreground shadow-xs transition-colors hover:bg-accent/50 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Flame className="size-3.5 text-foreground" />
                  {stats.dueCount > 0 ? "今日待复习" : "套题综合正确率"}
                </span>
                <Badge variant={stats.dueCount > 0 ? "destructive" : "secondary"} className="px-1.5 py-0 text-[11px]">
                  {stats.dueCount > 0 ? `${stats.dueCount} 题` : `${stats.examCount} 套`}
                </Badge>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-lg font-bold tracking-tight tabular-nums">
                  {stats.dueCount > 0
                    ? `${stats.dueCount} 题到期`
                    : stats.overallExamAccuracy !== null
                      ? `${stats.overallExamAccuracy}%`
                      : "—"}
                </span>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  掌握 {stats.masteryRate}%
                </span>
              </div>
            </button>
          )}

          {/* Mode + Theme Color Selector */}
          <div
            className={cn(
              "flex items-center rounded-lg border border-sidebar-border bg-card p-1.5 shadow-xs",
              collapsed ? "justify-center" : "justify-between gap-2",
            )}
          >
            <Button
              variant="ghost"
              size="icon"
              className="size-7 shrink-0"
              title={mode === "dark" ? "切换浅色模式" : "切换深色模式"}
              onClick={() => {
                const nextMode: ShadcnMode = mode === "dark" ? "light" : "dark";
                applyShadcnTheme(nextMode, color);
                onThemeChange(nextMode, color);
              }}
            >
              {mode === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>

            {!collapsed && (
              <div className="flex items-center gap-1.5 pe-1" role="radiogroup" aria-label="主题色">
                {SHADCN_COLORS.map((c) => {
                  const active = color === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      title={`shadcn 主题：${c.label}`}
                      onClick={() => {
                        applyShadcnTheme(mode, c.id);
                        onThemeChange(mode, c.id);
                      }}
                      className={cn(
                        "size-4 rounded-full transition-transform cursor-pointer border border-black/15 dark:border-white/25",
                        active ? "scale-115 ring-2 ring-ring ring-offset-1 ring-offset-card" : "opacity-75 hover:opacity-100 hover:scale-110",
                      )}
                      style={{ backgroundColor: c.dot }}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </aside>
    </TooltipProvider>
  );
}
