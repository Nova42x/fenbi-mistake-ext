import { useState } from "react";
import { RiBarChart2Line } from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import type { ExamRecord } from "@/lib/types";
import { cx } from "@/utils/cx";

interface ExamTrendChartProps {
  exams: ExamRecord[];
  maxBars?: number;
  emptyAction?: React.ReactNode;
}

export function ExamTrendChart({ exams, maxBars = 12, emptyAction }: ExamTrendChartProps) {
  const recent = [...exams].slice(0, maxBars).reverse();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!recent.length) {
    return (
      <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-separator-border bg-background-secondary-default/50 px-6 py-10 text-center">
        <div className="flex size-10 items-center justify-center rounded-xl bg-background-tertiary-default text-foreground-icon-tertiary">
          <RiBarChart2Line className="size-5" />
        </div>
        <div className="text-body-semibold text-text-primary">暂无套题趋势数据</div>
        <div className="max-w-sm text-body-2-regular text-text-tertiary">
          在粉笔解析页点击「一键收录本卷全部错题」会自动同步整套模考正确率，也可手动记录各模块得分。
        </div>
        {emptyAction && <div className="mt-1">{emptyAction}</div>}
      </div>
    );
  }

  const active = hoveredIdx !== null ? recent[hoveredIdx] : recent[recent.length - 1];

  return (
    <div className="flex flex-col gap-4">
      {/* Live hovered readout header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-background-secondary-default px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="text-caption-1-medium text-text-tertiary truncate">
            {active.date} · {active.title}
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-title-2-semibold tabular-nums text-text-primary">
              {active.accuracy}%
            </span>
            <span className="text-body-2-regular text-text-secondary tabular-nums">
              答对 {active.correctCount} / {active.totalQuestions} 题
            </span>
          </div>
        </div>
        <Chip color={active.accuracy >= 70 ? "lime" : active.accuracy >= 55 ? "blue" : "rose"} variant="caption">
          {active.accuracy >= 70 ? "高水平" : active.accuracy >= 55 ? "稳步提升" : "重点巩固"}
        </Chip>
      </div>

      {/* Vertical interactive bars */}
      <div
        className="relative flex h-44 items-end gap-2.5 px-1 pt-6 pb-1"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {/* Subtle horizontal guidelines */}
        <div className="pointer-events-none absolute inset-x-0 top-6 bottom-6 flex flex-col justify-between">
          {[100, 75, 50, 25].map((mark) => (
            <div key={mark} className="flex items-center gap-2 border-b border-dashed border-separator-border/70">
              <span className="text-[10px] tabular-nums text-text-tertiary">{mark}%</span>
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
                className={cx(
                  "text-caption-2-semibold tabular-nums transition-opacity",
                  isHovered ? "text-accent-600 opacity-100" : "text-text-tertiary opacity-85",
                )}
              >
                {ex.accuracy}%
              </span>
              <div
                className={cx(
                  "animate-bar-rise w-full max-w-[38px] rounded-t-xl transition-all duration-150",
                  isHovered
                    ? "bg-linear-to-b from-accent-400 to-accent-600 shadow-sm"
                    : "bg-linear-to-b from-accent-500/85 to-accent-600/80",
                  isDimmed && "opacity-40",
                )}
                style={{
                  height: `${pct}%`,
                  animationDelay: `${idx * 35}ms`,
                }}
              />
              <span className="text-caption-2-medium tabular-nums text-text-tertiary truncate max-w-full">
                {ex.date.slice(5)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
