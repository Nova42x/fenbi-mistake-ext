import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ExamRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

interface ShadcnChartProps {
  exams: ExamRecord[];
  maxBars?: number;
  emptyAction?: React.ReactNode;
}

export function ShadcnExamChart({ exams, maxBars = 12, emptyAction }: ShadcnChartProps) {
  const recent = [...exams].slice(0, maxBars).reverse();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!recent.length) {
    return (
      <div className="flex flex-col items-center justify-center gap-2.5 rounded-lg border border-dashed border-border bg-muted/35 px-6 py-10 text-center">
        <div className="flex size-9 items-center justify-center rounded-md border border-border bg-background text-muted-foreground">
          <BarChart3 className="size-4" />
        </div>
        <div className="text-sm font-medium text-foreground">暂无套题趋势数据</div>
        <p className="max-w-sm text-xs text-muted-foreground">
          在粉笔解析页点击「一键收录本卷错题」会自动同步套题成绩，也可手动录入模考对错数。
        </p>
        {emptyAction && <div className="mt-1">{emptyAction}</div>}
      </div>
    );
  }

  const active = hoveredIdx !== null ? recent[hoveredIdx] : recent[recent.length - 1];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="text-xs text-muted-foreground truncate">
            {active.date} · {active.title}
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight tabular-nums">
              {active.accuracy}%
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              答对 {active.correctCount} / {active.totalQuestions} 题
            </span>
          </div>
        </div>
        <Badge variant={active.accuracy >= 70 ? "default" : "secondary"}>
          {active.accuracy >= 70 ? "高水平" : active.accuracy >= 55 ? "稳步提升" : "重点巩固"}
        </Badge>
      </div>

      <div
        className="relative flex h-44 items-end gap-2 px-1 pt-6 pb-1"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <div className="pointer-events-none absolute inset-x-0 top-6 bottom-6 flex flex-col justify-between">
          {[100, 75, 50, 25].map((mark) => (
            <div key={mark} className="flex items-center border-b border-dashed border-border/80">
              <span className="text-[10px] tabular-nums text-muted-foreground">{mark}%</span>
            </div>
          ))}
        </div>

        {recent.map((ex, idx) => {
          const pct = Math.max(10, Math.min(100, Math.round(ex.accuracy || 0)));
          const isHovered = hoveredIdx === idx;
          const isDimmed = hoveredIdx !== null && hoveredIdx !== idx;
          return (
            <div
              key={ex.id}
              onMouseEnter={() => setHoveredIdx(idx)}
              className="relative z-10 flex h-full flex-1 flex-col items-center justify-end gap-1.5 cursor-pointer"
            >
              <span
                className={cn(
                  "text-[11px] font-medium tabular-nums transition-opacity",
                  isHovered ? "text-foreground opacity-100" : "text-muted-foreground opacity-80",
                )}
              >
                {ex.accuracy}%
              </span>
              <div
                className={cn(
                  "w-full max-w-[34px] rounded-t-md bg-primary transition-all duration-150",
                  isDimmed && "opacity-30",
                  isHovered && "opacity-100",
                )}
                style={{ height: `${pct}%` }}
              />
              <span className="max-w-full truncate text-[11px] tabular-nums text-muted-foreground">
                {ex.date.slice(5)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
