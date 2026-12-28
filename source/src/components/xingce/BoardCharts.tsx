import { useMemo, useState, type ReactNode } from "react";
import { DAY_MS, MODULES } from "@/lib/shared";
import type { AggregateStats, ExamRecord, MistakeRecord } from "@/lib/types";

/**
 * 仿 BoardUI 设计语言的纯 SVG / React 交互式数据可视化套件
 * 包含：
 * 1. ActivityRingsChart  — 活动圆环（同心发光进度环）
 * 2. ModuleRadarChart    — 雷达图（六大行测模块能力多边形）
 * 3. StageProgressBar    — 阶段条形图（掌握度 4 阶段圆角胶囊分段）
 * 4. BoardBarList        — 条形列表（浅色圆角底纹排名条）
 * 5. ExamComboChart      — 组合图表（柱状题量 + 平滑渐变面积折线正确率）
 * 6. StudyAreaChart      — 面积图（近 14 天新增 vs 复习双曲线渐变面积）
 * 7. StudyHeatmapChart   — 贡献记录热力图（近 12 周刷题/复盘日历格）
 * 8. MasteryFunnelChart  — 漏斗图（错题录入 → 复盘笔记 → 首次复习 → 彻底掌握）
 */

const PALETTE = {
  accent: "var(--color-accent-500, #2563eb)",
  accentSoft: "var(--color-accent-100, rgba(37, 99, 235, 0.14))",
  emerald: "#10b981",
  emeraldSoft: "rgba(16, 185, 129, 0.15)",
  amber: "#f59e0b",
  amberSoft: "rgba(245, 158, 11, 0.16)",
  rose: "#f43f5e",
  roseSoft: "rgba(244, 63, 94, 0.14)",
  violet: "#8b5cf6",
  violetSoft: "rgba(139, 92, 246, 0.15)",
  sky: "#0ea5e9",
  skySoft: "rgba(14, 165, 233, 0.15)",
};

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function buildSmoothPath(pts: { x: number; y: number }[]): string {
  if (!pts.length) return "";
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function dateKeyLocal(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/* ============================================================================
 * 1. ActivityRingsChart — 仿 BoardUI「活动圆环」
 * ============================================================================ */
export function ActivityRingsChart({
  stats,
  mistakes,
}: {
  stats: AggregateStats;
  mistakes: MistakeRecord[];
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const rings = useMemo(() => {
    const total = stats.total;
    const masteryPct = total ? Math.round((stats.mastered / total) * 100) : 0;
    const clearPct = total ? Math.round(((total - stats.dueCount) / total) * 100) : 100;
    const weekAgo = Date.now() - 7 * DAY_MS;
    const activeDays = new Set<string>();
    mistakes.forEach((m) => {
      if ((m.collectedAt || 0) >= weekAgo) activeDays.add(dateKeyLocal(m.collectedAt));
      if ((m.lastReviewedAt || 0) >= weekAgo) activeDays.add(dateKeyLocal(m.lastReviewedAt));
    });
    const activePct = Math.round((activeDays.size / 7) * 100);

    return [
      {
        label: "错题掌握率",
        pct: masteryPct,
        detail: `${stats.mastered} / ${total} 题`,
        color: PALETTE.emerald,
        track: "rgba(16, 185, 129, 0.16)",
        r: 72,
      },
      {
        label: "复习清零率",
        pct: clearPct,
        detail: stats.dueCount > 0 ? `余 ${stats.dueCount} 题到期` : "今日已清空",
        color: PALETTE.accent,
        track: "rgba(37, 99, 235, 0.16)",
        r: 54,
      },
      {
        label: "7 日复盘打卡",
        pct: activePct,
        detail: `${activeDays.size} / 7 天活跃`,
        color: PALETTE.amber,
        track: "rgba(245, 158, 11, 0.18)",
        r: 36,
      },
    ];
  }, [stats, mistakes]);

  const activeRing = hoverIdx !== null ? rings[hoverIdx] : rings[0];

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="relative flex shrink-0 items-center justify-center">
        <svg width="176" height="176" viewBox="0 0 176 176" className="overflow-visible">
          {rings.map((ring, idx) => {
            const c = 2 * Math.PI * ring.r;
            const visualPct = clamp(ring.pct, 0, 100);
            const dashOffset = c * (1 - (visualPct > 0 ? Math.max(visualPct, 4) : 0) / 100);
            const isDim = hoverIdx !== null && hoverIdx !== idx;
            return (
              <g
                key={ring.label}
                transform="rotate(-90 88 88)"
                style={{
                  opacity: isDim ? 0.35 : 1,
                  transition: "opacity 180ms ease",
                  cursor: "pointer",
                }}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
              >
                <circle
                  cx="88"
                  cy="88"
                  r={ring.r}
                  fill="none"
                  stroke={ring.track}
                  strokeWidth="12"
                />
                <circle
                  cx="88"
                  cy="88"
                  r={ring.r}
                  fill="none"
                  stroke={ring.color}
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={c}
                  strokeDashoffset={dashOffset}
                  style={{ transition: "stroke-dashoffset 550ms cubic-bezier(0.22, 1, 0.36, 1)" }}
                />
              </g>
            );
          })}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-lg font-semibold tabular-nums leading-none">
            {activeRing.pct}%
          </span>
          <span className="mt-1 text-[11px] opacity-65">{activeRing.label.slice(0, 4)}</span>
        </div>
      </div>

      <div className="flex w-full flex-1 flex-col gap-2.5">
        {rings.map((ring, idx) => {
          const active = hoverIdx === idx;
          return (
            <div
              key={ring.label}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 transition-colors cursor-default"
              style={{
                backgroundColor: active ? ring.track : "rgba(148, 163, 184, 0.08)",
              }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: ring.color }}
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate">{ring.label}</div>
                  <div className="text-[11px] opacity-65 truncate">{ring.detail}</div>
                </div>
              </div>
              <span
                className="text-sm font-semibold tabular-nums shrink-0"
                style={{ color: ring.color }}
              >
                {ring.pct}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. ModuleRadarChart — 仿 BoardUI「雷达图」
 * ============================================================================ */
export function ModuleRadarChart({
  stats,
  exams,
  onSelectModule,
}: {
  stats: AggregateStats;
  exams: ExamRecord[];
  onSelectModule?: (mod: string) => void;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const axes = useMemo(() => {
    // 汇总每个模块的套题正确率与错题掌握度
    const examModMap: Record<string, { correct: number; total: number }> = {};
    exams.forEach((ex) => {
      (ex.modules || []).forEach((m) => {
        if (!examModMap[m.name]) examModMap[m.name] = { correct: 0, total: 0 };
        examModMap[m.name].correct += Number(m.correct) || 0;
        examModMap[m.name].total += Number(m.total) || 0;
      });
    });

    return MODULES.map((mod) => {
      const short = mod.replace("理解与表达", "").replace("理论", "理论").slice(0, 4);
      const mInfo = stats.byModule[mod] || { total: 0, mastered: 0, due: 0 };
      const exInfo = examModMap[mod];
      const examAcc = exInfo && exInfo.total > 0 ? Math.round((exInfo.correct / exInfo.total) * 100) : null;
      const masteryScore = mInfo.total > 0 ? Math.round((mInfo.mastered / mInfo.total) * 100) : 0;
      // 若有套题正确率优先以正确率+掌握度综合，否则按掌握度或错题安全分展示
      const score =
        examAcc !== null
          ? examAcc
          : mInfo.total > 0
            ? Math.max(15, masteryScore)
            : 0;
      const pressure =
        mInfo.total > 0 ? clamp(Math.round((mInfo.total / Math.max(1, stats.total)) * 100), 12, 100) : 0;

      return {
        name: mod,
        short,
        score,
        pressure,
        total: mInfo.total,
        mastered: mInfo.mastered,
        due: mInfo.due,
        examAcc,
      };
    });
  }, [stats, exams]);

  const cx = 135;
  const cy = 115;
  const radius = 76;
  const n = axes.length;

  const pointAt = (idx: number, pct: number) => {
    const angle = (Math.PI * 2 * idx) / n - Math.PI / 2;
    const r = (clamp(pct, 0, 100) / 100) * radius;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    };
  };

  const scorePoly = axes.map((a, i) => pointAt(i, Math.max(a.score, 6)));
  const pressurePoly = axes.map((a, i) => pointAt(i, Math.max(a.pressure, 6)));
  const toPoints = (pts: { x: number; y: number }[]) =>
    pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const active = hoverIdx !== null ? axes[hoverIdx] : null;

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative w-full flex justify-center">
        <svg viewBox="0 0 270 230" className="h-[224px] w-full max-w-[290px] overflow-visible">
          <defs>
            <linearGradient id="radar-accent-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={PALETTE.accent} stopOpacity="0.34" />
              <stop offset="100%" stopColor={PALETTE.accent} stopOpacity="0.08" />
            </linearGradient>
            <linearGradient id="radar-rose-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={PALETTE.rose} stopOpacity="0.24" />
              <stop offset="100%" stopColor={PALETTE.rose} stopOpacity="0.05" />
            </linearGradient>
          </defs>

          {/* Concentric polygon grids */}
          {[25, 50, 75, 100].map((lvl) => (
            <polygon
              key={lvl}
              points={toPoints(axes.map((_, i) => pointAt(i, lvl)))}
              fill="none"
              stroke="currentColor"
              strokeOpacity={lvl === 100 ? 0.16 : 0.09}
              strokeDasharray={lvl === 100 ? undefined : "3 3"}
              strokeWidth="1"
            />
          ))}

          {/* Spokes */}
          {axes.map((a, i) => {
            const outer = pointAt(i, 100);
            const labelPt = pointAt(i, 124);
            const isHover = hoverIdx === i;
            return (
              <g key={a.name}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={outer.x}
                  y2={outer.y}
                  stroke="currentColor"
                  strokeOpacity={isHover ? 0.28 : 0.1}
                  strokeWidth="1"
                />
                <text
                  x={labelPt.x}
                  y={labelPt.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="currentColor"
                  opacity={isHover ? 1 : 0.72}
                  fontSize="11"
                  fontWeight={isHover ? 600 : 500}
                  style={{ cursor: onSelectModule ? "pointer" : "default" }}
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                  onClick={() => onSelectModule?.(a.name)}
                >
                  {a.short}
                </text>
              </g>
            );
          })}

          {/* Mistake Pressure Polygon (Rose dashed) */}
          {stats.total > 0 && (
            <polygon
              points={toPoints(pressurePoly)}
              fill="url(#radar-rose-fill)"
              stroke={PALETTE.rose}
              strokeWidth="1.5"
              strokeDasharray="4 3"
              strokeLinejoin="round"
            />
          )}

          {/* Mastery / Accuracy Polygon (Accent solid) */}
          <polygon
            points={toPoints(scorePoly)}
            fill="url(#radar-accent-fill)"
            stroke={PALETTE.accent}
            strokeWidth="2"
            strokeLinejoin="round"
          />

          {/* Interactive Vertices */}
          {axes.map((a, i) => {
            const pt = scorePoly[i];
            const isHover = hoverIdx === i;
            return (
              <g
                key={`${a.name}-pt`}
                style={{ cursor: onSelectModule ? "pointer" : "default" }}
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
                onClick={() => onSelectModule?.(a.name)}
              >
                <circle cx={pt.x} cy={pt.y} r="10" fill="transparent" />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHover ? 5 : 3.5}
                  fill={PALETTE.accent}
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Legend + Hover Readout */}
      <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl bg-black/[0.03] px-3 py-2 text-[11px] dark:bg-white/[0.04]">
        {active ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{active.name}</span>
            <span className="tabular-nums opacity-75">
              错题 {active.total} · 已掌握 {active.mastered}
              {active.examAcc !== null ? ` · 套题正确率 ${active.examAcc}%` : ""}
            </span>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 opacity-80">
                <span className="size-2 rounded-full" style={{ backgroundColor: PALETTE.accent }} />
                {exams.length > 0 ? "模块正确率" : "掌握度"}
              </span>
              <span className="inline-flex items-center gap-1.5 opacity-80">
                <span className="size-2 rounded-full" style={{ backgroundColor: PALETTE.rose }} />
                错题占比分布
              </span>
            </div>
            <span className="opacity-60">悬停节点查看 · 点击下钻</span>
          </>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. StageProgressBar — 仿 BoardUI「阶段条形图」
 * ============================================================================ */
export function StageProgressBar({ mistakes }: { mistakes: MistakeRecord[] }) {
  const [hoverKey, setHoverKey] = useState<string | null>(null);

  const stages = useMemo(() => {
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    mistakes.forEach((m) => {
      const lv = m.mastery || 0;
      if (lv >= 3) s3++;
      else if (lv === 2) s2++;
      else if (lv === 1) s1++;
      else s0++;
    });
    const total = Math.max(1, mistakes.length);
    return [
      { key: "s3", label: "彻底掌握", count: s3, pct: Math.round((s3 / total) * 100), color: PALETTE.emerald },
      { key: "s2", label: "熟悉巩固", count: s2, pct: Math.round((s2 / total) * 100), color: PALETTE.accent },
      { key: "s1", label: "初识复盘", count: s1, pct: Math.round((s1 / total) * 100), color: PALETTE.amber },
      { key: "s0", label: "待首轮攻克", count: s0, pct: Math.round((s0 / total) * 100), color: PALETTE.rose },
    ];
  }, [mistakes]);

  const total = mistakes.length;

  return (
    <div className="flex flex-col gap-3">
      {/* Segmented pill bar */}
      <div className="flex h-3.5 w-full gap-1.5 overflow-hidden rounded-full bg-black/[0.05] p-0.5 dark:bg-white/[0.07]">
        {total === 0 ? (
          <div className="h-full w-full rounded-full bg-black/[0.06] dark:bg-white/[0.08]" />
        ) : (
          stages
            .filter((s) => s.count > 0)
            .map((s) => {
              const isDim = hoverKey !== null && hoverKey !== s.key;
              return (
                <div
                  key={s.key}
                  onMouseEnter={() => setHoverKey(s.key)}
                  onMouseLeave={() => setHoverKey(null)}
                  title={`${s.label}：${s.count} 题 (${s.pct}%)`}
                  className="h-full rounded-full transition-all duration-300 cursor-pointer"
                  style={{
                    width: `${Math.max(4, (s.count / total) * 100)}%`,
                    backgroundColor: s.color,
                    opacity: isDim ? 0.35 : 1,
                  }}
                />
              );
            })
        )}
      </div>

      {/* Stage Legend Pills */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stages.map((s) => {
          const active = hoverKey === s.key;
          return (
            <div
              key={s.key}
              onMouseEnter={() => setHoverKey(s.key)}
              onMouseLeave={() => setHoverKey(null)}
              className="flex flex-col gap-0.5 rounded-xl px-2.5 py-2 transition-colors cursor-default"
              style={{
                backgroundColor: active ? "rgba(148, 163, 184, 0.14)" : "rgba(148, 163, 184, 0.06)",
              }}
            >
              <div className="flex items-center gap-1.5 text-[11px] opacity-75">
                <span className="size-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                <span className="truncate">{s.label}</span>
              </div>
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-sm font-semibold tabular-nums">{s.count}</span>
                <span className="text-[11px] tabular-nums opacity-60">{total ? `${s.pct}%` : "0%"}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. BoardBarList — 仿 BoardUI「条形列表」
 * ============================================================================ */
export interface BarListItem {
  key: string;
  label: string;
  value: number;
  suffix?: string;
  meta?: string;
}

export function BoardBarList({
  items,
  tone = "accent",
  onItemClick,
  emptyText = "暂无数据",
}: {
  items: BarListItem[];
  tone?: "accent" | "rose" | "emerald" | "amber" | "violet";
  onItemClick?: (key: string) => void;
  emptyText?: string;
}) {
  if (!items.length) {
    return (
      <div className="flex min-h-[140px] items-center justify-center rounded-2xl border border-dashed border-current/15 px-4 py-6 text-center text-xs opacity-65">
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(1, ...items.map((x) => x.value));
  const fillMap = {
    accent: "rgba(37, 99, 235, 0.14)",
    rose: "rgba(244, 63, 94, 0.14)",
    emerald: "rgba(16, 185, 129, 0.15)",
    amber: "rgba(245, 158, 11, 0.16)",
    violet: "rgba(139, 92, 246, 0.15)",
  };
  const accentBarMap = {
    accent: PALETTE.accent,
    rose: PALETTE.rose,
    emerald: PALETTE.emerald,
    amber: PALETTE.amber,
    violet: PALETTE.violet,
  };

  return (
    <div className="flex flex-col gap-2">
      {items.map((item, idx) => {
        const pct = Math.max(6, Math.round((item.value / maxVal) * 100));
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onItemClick?.(item.key)}
            disabled={!onItemClick}
            className="group relative flex w-full items-center justify-between gap-3 overflow-hidden rounded-xl px-3 py-2 text-start transition-transform hover:translate-x-0.5 disabled:cursor-default cursor-pointer"
            style={{ backgroundColor: "rgba(148, 163, 184, 0.06)" }}
          >
            {/* Soft-tinted proportional background fill (BoardUI Bar List signature) */}
            <div
              className="pointer-events-none absolute inset-y-0 left-0 rounded-xl transition-all duration-500"
              style={{
                width: `${pct}%`,
                backgroundColor: fillMap[tone],
              }}
            />
            <div
              className="pointer-events-none absolute inset-y-1.5 left-0 w-1 rounded-r-full"
              style={{ backgroundColor: accentBarMap[tone], opacity: idx === 0 ? 1 : 0.65 }}
            />

            <div className="relative z-10 flex min-w-0 items-center gap-2 pl-1">
              <span className="truncate text-xs font-medium">{item.label}</span>
              {item.meta && (
                <span className="hidden truncate text-[11px] opacity-60 sm:inline">{item.meta}</span>
              )}
            </div>

            <span className="relative z-10 shrink-0 text-xs font-semibold tabular-nums">
              {item.value}
              {item.suffix || ""}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ============================================================================
 * 5. ExamComboChart — 仿 BoardUI「组合图表（柱状 + 平滑面积折线）」
 * ============================================================================ */
export function ExamComboChart({
  exams,
  maxBars = 10,
  emptyAction,
}: {
  exams: ExamRecord[];
  maxBars?: number;
  emptyAction?: ReactNode;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const recent = useMemo(() => [...exams].slice(0, maxBars).reverse(), [exams, maxBars]);

  if (!recent.length) {
    return (
      <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-current/15 px-6 py-10 text-center">
        <div className="text-sm font-medium">暂无套题趋势数据</div>
        <div className="max-w-sm text-xs opacity-65">
          记录模考/真题成绩或从粉笔解析页整卷收录后，这里将绘制「正确率曲线 + 题量柱状」组合趋势图。
        </div>
        {emptyAction && <div className="pt-1">{emptyAction}</div>}
      </div>
    );
  }

  const W = 560;
  const H = 210;
  const padL = 34;
  const padR = 16;
  const padT = 22;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxQ = Math.max(10, ...recent.map((e) => e.totalQuestions || 0));

  const step = plotW / Math.max(1, recent.length);
  const barW = Math.min(34, step * 0.46);

  const linePts = recent.map((ex, i) => {
    const x = padL + step * i + step / 2;
    const acc = clamp(Number(ex.accuracy) || 0, 0, 100);
    const y = padT + plotH * (1 - acc / 100);
    return { x, y, acc, ex };
  });

  const linePath = buildSmoothPath(linePts);
  const areaPath =
    linePts.length > 0
      ? `${linePath} L ${linePts[linePts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${linePts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : "";

  const active = hoverIdx !== null ? linePts[hoverIdx] : null;

  return (
    <div className="flex flex-col gap-2">
      <div className="relative w-full">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-[220px] w-full overflow-visible">
          <defs>
            <linearGradient id="combo-area-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={PALETTE.accent} stopOpacity="0.26" />
              <stop offset="100%" stopColor={PALETTE.accent} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal Gridlines (0, 25, 50, 75, 100%) */}
          {[0, 25, 50, 75, 100].map((v) => {
            const y = padT + plotH * (1 - v / 100);
            return (
              <g key={v}>
                <line
                  x1={padL}
                  y1={y}
                  x2={W - padR}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={v === 75 ? 0.16 : 0.08}
                  strokeDasharray={v === 0 ? undefined : "3 3"}
                />
                <text
                  x={padL - 6}
                  y={y}
                  textAnchor="end"
                  dominantBaseline="central"
                  fill="currentColor"
                  opacity="0.5"
                  fontSize="10"
                >
                  {v}%
                </text>
              </g>
            );
          })}

          {/* Rounded Bars representing totalQuestions */}
          {linePts.map((pt, i) => {
            const qRatio = clamp((pt.ex.totalQuestions || 0) / maxQ, 0.12, 1);
            const bh = qRatio * plotH * 0.55;
            const bx = pt.x - barW / 2;
            const by = padT + plotH - bh;
            const isHover = hoverIdx === i;
            return (
              <g
                key={pt.ex.id}
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
                style={{ cursor: "pointer" }}
              >
                <rect
                  x={pt.x - step / 2}
                  y={padT}
                  width={step}
                  height={plotH}
                  fill="transparent"
                />
                <rect
                  x={bx}
                  y={by}
                  width={barW}
                  height={bh}
                  rx={6}
                  fill={isHover ? "rgba(139, 92, 246, 0.28)" : "rgba(148, 163, 184, 0.16)"}
                  style={{ transition: "fill 160ms ease" }}
                />
                <text
                  x={pt.x}
                  y={H - 12}
                  textAnchor="middle"
                  fill="currentColor"
                  opacity={isHover ? 1 : 0.6}
                  fontSize="10"
                  fontWeight={isHover ? 600 : 400}
                >
                  {(pt.ex.date || "").slice(5) || `#${i + 1}`}
                </text>
              </g>
            );
          })}

          {/* Smooth Area + Line Overlay */}
          {linePts.length > 1 && <path d={areaPath} fill="url(#combo-area-grad)" />}
          {linePts.length > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke={PALETTE.accent}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          )}

          {/* Data Points & Value Badges */}
          {linePts.map((pt, i) => {
            const isHover = hoverIdx === i;
            const dotColor =
              pt.acc >= 70 ? PALETTE.emerald : pt.acc >= 55 ? PALETTE.accent : PALETTE.rose;
            return (
              <g
                key={`${pt.ex.id}-dot`}
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
                style={{ cursor: "pointer" }}
              >
                {isHover && (
                  <line
                    x1={pt.x}
                    y1={padT}
                    x2={pt.x}
                    y2={padT + plotH}
                    stroke={PALETTE.accent}
                    strokeOpacity="0.35"
                    strokeDasharray="3 3"
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHover ? 5.5 : 4}
                  fill={dotColor}
                  stroke="#ffffff"
                  strokeWidth="1.8"
                />
                <text
                  x={pt.x}
                  y={Math.max(12, pt.y - 10)}
                  textAnchor="middle"
                  fill="currentColor"
                  opacity={isHover ? 1 : 0.72}
                  fontSize="10"
                  fontWeight="600"
                >
                  {pt.acc}%
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Footer legend / hover detail bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/[0.03] px-3 py-2 text-[11px] dark:bg-white/[0.04]">
        {active ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="font-semibold truncate max-w-[60%]">{active.ex.title}</span>
            <span className="tabular-nums opacity-80">
              {active.ex.date} · 答对 {active.ex.correctCount}/{active.ex.totalQuestions} · 正确率{" "}
              <b>{active.acc}%</b>
              {active.ex.score !== null ? ` · ${active.ex.score}分` : ""}
            </span>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 opacity-80">
                <span className="h-0.5 w-3.5 rounded-full" style={{ backgroundColor: PALETTE.accent }} />
                正确率走势 (%)
              </span>
              <span className="inline-flex items-center gap-1.5 opacity-80">
                <span className="size-2.5 rounded-sm bg-slate-400/35" />
                套题题量对比
              </span>
            </div>
            <span className="opacity-60">悬停柱/点查看试卷明细</span>
          </>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 6. StudyAreaChart — 仿 BoardUI「面积图」（近 14 天新增 vs 复习双曲线）
 * ============================================================================ */
export function StudyAreaChart({ mistakes }: { mistakes: MistakeRecord[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const series = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days: { key: string; label: string; added: number; reviewed: number }[] = [];
    const idxMap: Record<string, number> = {};

    for (let i = 13; i >= 0; i--) {
      const ts = today.getTime() - i * DAY_MS;
      const d = new Date(ts);
      const key = dateKeyLocal(ts);
      idxMap[key] = days.length;
      days.push({
        key,
        label: `${d.getMonth() + 1}/${d.getDate()}`,
        added: 0,
        reviewed: 0,
      });
    }

    mistakes.forEach((m) => {
      if (m.collectedAt) {
        const k = dateKeyLocal(m.collectedAt);
        if (idxMap[k] !== undefined) days[idxMap[k]].added += 1;
      }
      if (m.lastReviewedAt) {
        const k = dateKeyLocal(m.lastReviewedAt);
        if (idxMap[k] !== undefined) days[idxMap[k]].reviewed += 1;
      }
    });

    return days;
  }, [mistakes]);

  const W = 560;
  const H = 195;
  const padL = 30;
  const padR = 14;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxVal = Math.max(4, ...series.map((d) => Math.max(d.added, d.reviewed)));

  const xAt = (i: number) => padL + (plotW * i) / Math.max(1, series.length - 1);
  const yAt = (v: number) => padT + plotH * (1 - v / maxVal);

  const addedPts = series.map((d, i) => ({ x: xAt(i), y: yAt(d.added) }));
  const revPts = series.map((d, i) => ({ x: xAt(i), y: yAt(d.reviewed) }));

  const addedLine = buildSmoothPath(addedPts);
  const revLine = buildSmoothPath(revPts);
  const addedArea = `${addedLine} L ${addedPts[addedPts.length - 1].x} ${padT + plotH} L ${addedPts[0].x} ${padT + plotH} Z`;
  const revArea = `${revLine} L ${revPts[revPts.length - 1].x} ${padT + plotH} L ${revPts[0].x} ${padT + plotH} Z`;

  const active = hoverIdx !== null ? series[hoverIdx] : null;

  return (
    <div className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[200px] w-full overflow-visible">
        <defs>
          <linearGradient id="area-added-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={PALETTE.rose} stopOpacity="0.28" />
            <stop offset="100%" stopColor={PALETTE.rose} stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="area-rev-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={PALETTE.emerald} stopOpacity="0.30" />
            <stop offset="100%" stopColor={PALETTE.emerald} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((frac) => {
          const val = Math.round(maxVal * frac);
          const y = padT + plotH * (1 - frac);
          return (
            <g key={frac}>
              <line
                x1={padL}
                y1={y}
                x2={W - padR}
                y2={y}
                stroke="currentColor"
                strokeOpacity="0.08"
                strokeDasharray={frac === 0 ? undefined : "3 3"}
              />
              <text
                x={padL - 6}
                y={y}
                textAnchor="end"
                dominantBaseline="central"
                fill="currentColor"
                opacity="0.5"
                fontSize="10"
              >
                {val}
              </text>
            </g>
          );
        })}

        <path d={addedArea} fill="url(#area-added-grad)" />
        <path d={revArea} fill="url(#area-rev-grad)" />
        <path d={addedLine} fill="none" stroke={PALETTE.rose} strokeWidth="2" />
        <path d={revLine} fill="none" stroke={PALETTE.emerald} strokeWidth="2.2" />

        {/* Crosshair & Hover Zones */}
        {series.map((d, i) => {
          const x = xAt(i);
          const sliceW = plotW / series.length;
          const isHover = hoverIdx === i;
          return (
            <g
              key={d.key}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              style={{ cursor: "pointer" }}
            >
              <rect x={x - sliceW / 2} y={padT} width={sliceW} height={plotH} fill="transparent" />
              {isHover && (
                <>
                  <line
                    x1={x}
                    y1={padT}
                    x2={x}
                    y2={padT + plotH}
                    stroke="currentColor"
                    strokeOpacity="0.22"
                    strokeDasharray="3 3"
                  />
                  <circle cx={x} cy={addedPts[i].y} r="4.5" fill={PALETTE.rose} stroke="#fff" strokeWidth="1.5" />
                  <circle cx={x} cy={revPts[i].y} r="4.5" fill={PALETTE.emerald} stroke="#fff" strokeWidth="1.5" />
                </>
              )}
              {(i % 2 === 0 || i === series.length - 1) && (
                <text
                  x={x}
                  y={H - 8}
                  textAnchor="middle"
                  fill="currentColor"
                  opacity={isHover ? 1 : 0.55}
                  fontSize="10"
                >
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/[0.03] px-3 py-2 text-[11px] dark:bg-white/[0.04]">
        {active ? (
          <div className="flex w-full items-center justify-between gap-2">
            <span className="font-semibold">{active.key}</span>
            <span className="tabular-nums">
              新增错题 <b style={{ color: PALETTE.rose }}>{active.added}</b> 题 · 完成复习{" "}
              <b style={{ color: PALETTE.emerald }}>{active.reviewed}</b> 题
            </span>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 opacity-80">
                <span className="size-2 rounded-full" style={{ backgroundColor: PALETTE.emerald }} />
                每日复习打卡
              </span>
              <span className="inline-flex items-center gap-1.5 opacity-80">
                <span className="size-2 rounded-full" style={{ backgroundColor: PALETTE.rose }} />
                每日新增错题
              </span>
            </div>
            <span className="opacity-60">近 14 天节奏对比</span>
          </>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 7. StudyHeatmapChart — 仿 BoardUI「贡献记录热力图」（近 12 周）
 * ============================================================================ */
export function StudyHeatmapChart({ mistakes }: { mistakes: MistakeRecord[] }) {
  const [hoverCell, setHoverCell] = useState<{
    key: string;
    added: number;
    reviewed: number;
    total: number;
  } | null>(null);

  const { weeks, totalEvents, streakDays } = useMemo(() => {
    const countMap: Record<string, { added: number; reviewed: number }> = {};
    mistakes.forEach((m) => {
      if (m.collectedAt) {
        const k = dateKeyLocal(m.collectedAt);
        if (!countMap[k]) countMap[k] = { added: 0, reviewed: 0 };
        countMap[k].added += 1;
      }
      if (m.lastReviewedAt) {
        const k = dateKeyLocal(m.lastReviewedAt);
        if (!countMap[k]) countMap[k] = { added: 0, reviewed: 0 };
        countMap[k].reviewed += 1;
      }
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    // Align to 12 full weeks ending on today's column
    const endDow = (today.getDay() + 6) % 7; // Mon=0 .. Sun=6
    const totalDays = 11 * 7 + (endDow + 1);
    const startTs = today.getTime() - (totalDays - 1) * DAY_MS;

    const cols: { key: string; added: number; reviewed: number; total: number }[][] = [];
    let col: { key: string; added: number; reviewed: number; total: number }[] = [];
    let sum = 0;

    for (let i = 0; i < totalDays; i++) {
      const ts = startTs + i * DAY_MS;
      const key = dateKeyLocal(ts);
      const c = countMap[key] || { added: 0, reviewed: 0 };
      const tot = c.added + c.reviewed;
      sum += tot;
      col.push({ key, added: c.added, reviewed: c.reviewed, total: tot });
      if (col.length === 7) {
        cols.push(col);
        col = [];
      }
    }
    if (col.length) cols.push(col);

    // Compute current streak
    let streak = 0;
    for (let i = 0; i < 60; i++) {
      const k = dateKeyLocal(today.getTime() - i * DAY_MS);
      const c = countMap[k];
      if (c && c.added + c.reviewed > 0) {
        streak++;
      } else if (i > 0) {
        break;
      }
    }

    return { weeks: cols, totalEvents: sum, streakDays: streak };
  }, [mistakes]);

  const levelColor = (n: number) => {
    if (n <= 0) return "rgba(148, 163, 184, 0.14)";
    if (n === 1) return "rgba(16, 185, 129, 0.32)";
    if (n <= 3) return "rgba(16, 185, 129, 0.56)";
    if (n <= 6) return "rgba(16, 185, 129, 0.80)";
    return "#059669";
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex items-start gap-1.5">
          <div className="flex flex-col gap-1.5 pr-1 pt-0.5 text-[10px] opacity-50">
            <span className="h-3.5 leading-[14px]">一</span>
            <span className="h-3.5 leading-[14px]">&nbsp;</span>
            <span className="h-3.5 leading-[14px]">三</span>
            <span className="h-3.5 leading-[14px]">&nbsp;</span>
            <span className="h-3.5 leading-[14px]">五</span>
            <span className="h-3.5 leading-[14px]">&nbsp;</span>
            <span className="h-3.5 leading-[14px]">日</span>
          </div>

          {weeks.map((col, ci) => (
            <div key={ci} className="flex flex-col gap-1.5">
              {col.map((cell) => (
                <div
                  key={cell.key}
                  onMouseEnter={() => setHoverCell(cell)}
                  onMouseLeave={() => setHoverCell(null)}
                  className="size-3.5 rounded-[4px] transition-transform hover:scale-125 cursor-pointer"
                  style={{ backgroundColor: levelColor(cell.total) }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/[0.03] px-3 py-2 text-[11px] dark:bg-white/[0.04]">
        {hoverCell ? (
          <span>
            <b>{hoverCell.key}</b> · 收录 {hoverCell.added} 题 · 复习 {hoverCell.reviewed} 题
          </span>
        ) : (
          <span>
            近 12 周累计 <b>{totalEvents}</b> 次学习行为 · 连续打卡{" "}
            <b style={{ color: PALETTE.emerald }}>{streakDays}</b> 天
          </span>
        )}
        <div className="flex items-center gap-1 text-[10px] opacity-65">
          <span>少</span>
          {[0, 1, 2, 5, 8].map((lv) => (
            <span
              key={lv}
              className="size-2.5 rounded-[3px]"
              style={{ backgroundColor: levelColor(lv) }}
            />
          ))}
          <span>多</span>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 8. MasteryFunnelChart — 仿 BoardUI「漏斗图」（错题消化转化漏斗）
 * ============================================================================ */
export function MasteryFunnelChart({ mistakes }: { mistakes: MistakeRecord[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const steps = useMemo(() => {
    const total = mistakes.length;
    const annotated = mistakes.filter(
      (m) => (m.userNote && m.userNote.trim().length > 0) || (m.errorReasons && m.errorReasons.length > 0),
    ).length;
    const reviewed = mistakes.filter((m) => (m.reviewCount || 0) > 0 || (m.mastery || 0) >= 1).length;
    const mastered = mistakes.filter((m) => (m.mastery || 0) >= 3).length;
    const base = Math.max(1, total);

    return [
      { label: "全部收录错题", count: total, pct: total ? 100 : 0, color: PALETTE.accent },
      { label: "已写笔记 / 标错因", count: annotated, pct: total ? Math.round((annotated / base) * 100) : 0, color: PALETTE.sky },
      { label: "已进入间隔复习", count: reviewed, pct: total ? Math.round((reviewed / base) * 100) : 0, color: PALETTE.violet },
      { label: "彻底掌握出库", count: mastered, pct: total ? Math.round((mastered / base) * 100) : 0, color: PALETTE.emerald },
    ];
  }, [mistakes]);

  return (
    <div className="flex flex-col gap-2.5">
      {steps.map((s, idx) => {
        const widthPct = mistakes.length > 0 ? clamp(s.pct, 18, 100) : 100 - idx * 18;
        const active = hoverIdx === idx;
        return (
          <div
            key={s.label}
            onMouseEnter={() => setHoverIdx(idx)}
            onMouseLeave={() => setHoverIdx(null)}
            className="flex flex-col gap-1"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium">{s.label}</span>
              <span className="tabular-nums opacity-75">
                <b>{s.count}</b> 题 ({s.pct}%)
              </span>
            </div>
            <div className="flex w-full justify-center rounded-xl bg-black/[0.04] p-1 dark:bg-white/[0.05]">
              <div
                className="flex h-6 items-center justify-center rounded-lg text-[11px] font-semibold text-white transition-all duration-500"
                style={{
                  width: `${widthPct}%`,
                  backgroundColor: s.color,
                  opacity: hoverIdx !== null && !active ? 0.5 : 0.92,
                }}
              >
                {s.pct}%
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
