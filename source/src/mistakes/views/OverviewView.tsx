import {
  RiAddLine,
  RiAlarmWarningLine,
  RiArrowRightUpLine,
  RiBarChartBoxLine,
  RiBook2Line,
  RiCheckDoubleLine,
  RiFileChartLine,
  RiFocus3Line,
  RiPlayCircleLine,
  RiSparklingLine,
} from "@remixicon/react";
import { StatCards, type Stat } from "@/components/application/dashboard/stat-cards";
import { Chip } from "@/components/base/badges/chip";
import { Counter } from "@/components/base/badges/counter";
import { StatusDot } from "@/components/base/badges/status-dot";
import { Button } from "@/components/base/buttons/button";
import { Meter } from "@/components/base/meter/meter";
import { ExamTrendChart } from "@/components/xingce/ExamTrendChart";
import { isDue, todayBannerText } from "@/lib/shared";
import type { AggregateStats, ExamRecord, MistakeRecord, PageKey } from "@/lib/types";

interface OverviewViewProps {
  stats: AggregateStats;
  mistakes: MistakeRecord[];
  exams: ExamRecord[];
  onNavigate: (page: PageKey) => void;
  onDrillModule: (module: string) => void;
  onDrillReason: (reason: string) => void;
  onStartReview: (items: MistakeRecord[], startIdx?: number) => void;
  onOpenExamModal: () => void;
}

export function OverviewView({
  stats,
  mistakes,
  exams,
  onNavigate,
  onDrillModule,
  onDrillReason,
  onStartReview,
  onOpenExamModal,
}: OverviewViewProps) {
  const dueList = mistakes.filter(isDue);
  const modEntries = Object.entries(stats.byModule).sort((a, b) => b[1].total - a[1].total);
  const reasonEntries = Object.entries(stats.byReason).sort((a, b) => b[1] - a[1]);
  const maxMod = modEntries.length ? modEntries[0][1].total : 1;
  const maxReason = reasonEntries.length ? reasonEntries[0][1] : 1;

  const kpiItems: Stat[] = [
    {
      icon: RiAlarmWarningLine,
      label: "今日待复习",
      value: `${stats.dueCount} 题`,
      delta: stats.dueCount > 0 ? "需处理" : "已清空",
      deltaColor: stats.dueCount > 0 ? "rose" : "lime",
      tone: "orange",
      caption: stats.dueCount > 0 ? "按艾宾浩斯遗忘曲线到期" : "全部错题均在记忆周期内",
      trend: stats.dueCount > 0 ? "up" : "down",
    },
    {
      icon: RiBook2Line,
      label: "错题总数",
      value: `${stats.total} 题`,
      delta: `星标 ${stats.starredCount}`,
      deltaColor: "neutral",
      tone: "blue",
      caption: `覆盖 ${stats.moduleCount} 个行测模块 · 已掌握 ${stats.mastered} 题`,
    },
    {
      icon: RiCheckDoubleLine,
      label: "错题掌握率",
      value: `${stats.masteryRate}%`,
      delta: `${stats.mastered}/${stats.total || 0}`,
      deltaColor: stats.masteryRate >= 60 ? "lime" : "neutral",
      tone: "emerald",
      caption: "已彻底掌握占全部错题比例",
    },
    {
      icon: RiBarChartBoxLine,
      label: "累计套题正确率",
      value: stats.overallExamAccuracy !== null ? `${stats.overallExamAccuracy}%` : "—",
      delta: `${stats.examCount} 套`,
      deltaColor: (stats.overallExamAccuracy ?? 0) >= 65 ? "lime" : "neutral",
      tone: "purple",
      caption: stats.examCount > 0 ? `基于最近 ${stats.examCount} 套模考与真题` : "收录整卷错题将自动同步",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Page Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-title-1-semibold text-text-primary">复盘总览</h1>
            <Chip color="blue" variant="caption">
              {todayBannerText()}
            </Chip>
          </div>
          <p className="text-body-regular text-text-secondary">
            {stats.moduleCount} 个模块有错题 · 粉笔解析页支持一键批量收录，本页按 Ctrl+V 可直接粘贴截图录入
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" leadingIcon={RiFileChartLine} onClick={() => onNavigate("weekly")}>
            复盘周报
          </Button>
          <Button variant="secondary" leadingIcon={RiBarChartBoxLine} onClick={onOpenExamModal}>
            记录套题
          </Button>
          <Button variant="primary" leadingIcon={RiAddLine} onClick={() => onNavigate("add")}>
            录入错题
          </Button>
        </div>
      </header>

      {/* BoardUI Official StatCards (Footer variant) */}
      <StatCards variant="footer" stats={kpiItems} />

      {/* Row 1: Module Breakdown (2 cols) + Due Queue (1 col) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section className="xl:col-span-2 flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-headline-semibold text-text-primary">错题模块分布</h2>
              <Counter color="neutral">{stats.total} 题</Counter>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("book")}
              className="inline-flex items-center gap-1 text-body-2-medium text-accent-600 hover:text-accent-700 cursor-pointer"
            >
              进入错题本 <RiArrowRightUpLine className="size-4" />
            </button>
          </div>

          {modEntries.length ? (
            <div className="flex flex-col gap-3.5">
              {modEntries.map(([mod, info]) => {
                const mPct = info.total ? Math.round((info.mastered / info.total) * 100) : 0;
                return (
                  <button
                    key={mod}
                    type="button"
                    onClick={() => onDrillModule(mod)}
                    className="group flex flex-col gap-1.5 rounded-2xl border border-transparent bg-background-secondary-default/65 px-3.5 py-2.5 text-start transition-all hover:border-border-button-default hover:bg-background-secondary-default cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-body-medium text-text-primary group-hover:text-accent-600 transition-colors">
                        {mod}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-body-2-medium tabular-nums text-text-secondary">
                          {info.total} 题 · 已掌握 {info.mastered} ({mPct}%)
                        </span>
                        {info.due > 0 && (
                          <Chip color="orange" variant="caption">
                            待复习 {info.due}
                          </Chip>
                        )}
                      </div>
                    </div>
                    <Meter
                      aria-label={mod}
                      value={info.total}
                      maxValue={maxMod}
                      showValueLabel={false}
                      tone={info.due > 0 ? "accent" : "success"}
                      size="md"
                    />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-separator-border bg-background-secondary-default/50 px-6 py-10 text-center">
              <div className="flex size-10 items-center justify-center rounded-xl bg-background-tertiary-default text-foreground-icon-tertiary">
                <RiBook2Line className="size-5" />
              </div>
              <div className="text-body-semibold text-text-primary">还没有错题</div>
              <div className="max-w-md text-body-2-regular text-text-tertiary">
                在粉笔解析页点击「一键收录本卷全部错题」，或手动录入第一道错题，复盘才真正开始。
              </div>
              <Button variant="primary" size="small" leadingIcon={RiAddLine} onClick={() => onNavigate("add")}>
                录入第一道错题
              </Button>
            </div>
          )}
        </section>

        <section className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <StatusDot color={dueList.length > 0 ? "yellow" : "green"} />
              <h2 className="text-headline-semibold text-text-primary">今日待复习</h2>
            </div>
            <Chip color={dueList.length > 0 ? "orange" : "lime"} variant="caption">
              {dueList.length > 0 ? `${dueList.length} 题到期` : "全部清空"}
            </Chip>
          </div>

          {dueList.length ? (
            <>
              <div className="flex flex-1 flex-col gap-2">
                {dueList.slice(0, 6).map((q, idx) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onStartReview(dueList, idx)}
                    className="flex items-center gap-2.5 rounded-xl border border-separator-border bg-background-secondary-default/60 px-3 py-2 text-start transition-colors hover:border-border-button-hover hover:bg-background-secondary-default cursor-pointer"
                  >
                    <Chip color="blue" variant="caption">
                      {q.module || "未分类"}
                    </Chip>
                    <span className="flex-1 truncate text-body-2-regular text-text-primary">
                      {q.stemText || "（截图/图片错题）"}
                    </span>
                    <RiPlayCircleLine className="size-4 shrink-0 text-accent-500" />
                  </button>
                ))}
              </div>
              <Button
                variant="primary"
                leadingIcon={RiFocus3Line}
                onClick={() => onStartReview(dueList, 0)}
                className="w-full"
              >
                开始今日复习（{dueList.length} 题）
              </Button>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-separator-border bg-background-secondary-default/40 px-4 py-8 text-center">
              <div className="flex size-10 items-center justify-center rounded-xl bg-status-lime-background text-status-lime-text">
                <RiSparklingLine className="size-5" />
              </div>
              <div className="text-body-semibold text-text-primary">今天没有到期的错题</div>
              <div className="text-body-2-regular text-text-tertiary">
                {stats.total ? "太棒了！全部错题均处于记忆巩固周期内。" : "先去收录或录入几道错题吧。"}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Row 2: Exam Accuracy Trend (2 cols) + Error Reason Profile (1 col) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section className="xl:col-span-2 flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-headline-semibold text-text-primary">套题正确率趋势</h2>
            <span className="text-caption-1-medium text-text-tertiary">
              最近 {Math.min(10, exams.length)} 套 · 悬停柱状查看详情
            </span>
          </div>
          <ExamTrendChart
            exams={exams}
            maxBars={10}
            emptyAction={
              <Button variant="primary" size="small" leadingIcon={RiAddLine} onClick={onOpenExamModal}>
                去记录套题
              </Button>
            }
          />
        </section>

        <section className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-headline-semibold text-text-primary">失分错因画像</h2>
            <span className="text-caption-1-medium text-text-tertiary">按根源归类</span>
          </div>

          {reasonEntries.length ? (
            <div className="flex flex-col gap-3">
              {reasonEntries.slice(0, 7).map(([reason, count]) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => onDrillReason(reason)}
                  className="flex flex-col gap-1.5 rounded-xl px-2 py-1 text-start transition-colors hover:bg-background-secondary-default cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-body-2-medium text-text-primary">{reason}</span>
                    <span className="text-caption-1-semibold tabular-nums text-text-secondary">
                      {count} 次
                    </span>
                  </div>
                  <Meter
                    aria-label={reason}
                    value={count}
                    maxValue={maxReason}
                    showValueLabel={false}
                    tone="error"
                    size="sm"
                  />
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-separator-border bg-background-secondary-default/40 px-4 py-8 text-center text-body-2-regular text-text-tertiary">
              在错题本或录入页勾选根源错因，这里会自动生成你的「失分画像」。
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
