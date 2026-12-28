import {
  RiAddBoxLine,
  RiBarChartBoxLine,
  RiCheckDoubleLine,
  RiClipboardLine,
  RiDownload2Line,
  RiFocus2Line,
} from "@remixicon/react";
import { StatCards, type Stat } from "@/components/application/dashboard/stat-cards";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { toast } from "@/components/base/toast/toast";
import {
  BoardBarList,
  MasteryFunnelChart,
  StudyAreaChart,
  StudyHeatmapChart,
} from "@/components/xingce/BoardCharts";
import { DAY_MS, downloadFile, todayBannerText } from "@/lib/shared";
import type { AggregateStats, ExamRecord, MistakeRecord } from "@/lib/types";

interface WeeklyReportViewProps {
  stats: AggregateStats;
  mistakes: MistakeRecord[];
  exams: ExamRecord[];
}

export function WeeklyReportView({ stats, mistakes, exams }: WeeklyReportViewProps) {
  const weekAgo = Date.now() - 7 * DAY_MS;
  const weekAdded = mistakes.filter((q) => (q.collectedAt || 0) >= weekAgo);
  const weekReviewed = mistakes.filter((q) => (q.lastReviewedAt || 0) >= weekAgo);
  const weekExams = exams.filter((e) => (e.createdAt || 0) >= weekAgo);

  const modRank = Object.entries(stats.byModule).sort((a, b) => b[1].total - a[1].total);
  const reasonRank = Object.entries(stats.byReason).sort((a, b) => b[1] - a[1]);

  const kpMap: Record<string, number> = {};
  mistakes.forEach((q) => {
    if (q.keypoint) kpMap[q.keypoint] = (kpMap[q.keypoint] || 0) + 1;
  });
  const kpTop = Object.entries(kpMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);

  const kpBarItems = kpTop.map(([k, v]) => ({
    key: k,
    label: k,
    value: v,
    suffix: " 题",
  }));

  const weakestMod = modRank[0] ? `${modRank[0][0]}（${modRank[0][1].total} 题）` : "暂无";
  const topReason = reasonRank[0] ? `${reasonRank[0][0]}（${reasonRank[0][1]} 次）` : "暂未标记错因";

  const mdLines = [
    `# 行测复盘周报（${todayBannerText()}）`,
    ``,
    `## 一、本周数据概览`,
    `- 本周新增错题：**${weekAdded.length}** 题（累计 ${stats.total} 题）`,
    `- 本周完成复习：**${weekReviewed.length}** 题（整体掌握率 ${stats.masteryRate}%）`,
    `- 本周记录套题：**${weekExams.length}** 套（累计套题综合正确率 ${stats.overallExamAccuracy ?? "—"}%）`,
    ``,
    `## 二、核心失分画像`,
    `- 最薄弱模块：${weakestMod}`,
    `- 头号失分原因：${topReason}`,
    kpTop.length
      ? `- 高频薄弱考点：${kpTop.map(([k, v]) => `${k}(${v})`).join("、")}`
      : `- 高频薄弱考点：暂无`,
    ``,
    `## 三、下周提分行动建议`,
    `1. 优先清空当前 **${stats.dueCount}** 道到期复习错题；`,
    modRank[0]
      ? `2. 针对「${modRank[0][0]}」进行 20 题/天限时专项突破，重点回看「方法速查」对应公式与口诀；`
      : `2. 坚持每做完一套模考立即一键收录错题并勾选根源错因；`,
    `3. 错题笔记坚持写清「为什么错 + 下次 30 秒怎么切入」。`,
  ].join("\n");

  const kpis: Stat[] = [
    {
      icon: RiAddBoxLine,
      label: "近 7 天新增错题",
      value: `${weekAdded.length} 题`,
      delta: `共 ${stats.total} 题`,
      deltaColor: "neutral",
      tone: "blue",
      caption: "含粉笔解析页收录与手动录入",
    },
    {
      icon: RiCheckDoubleLine,
      label: "近 7 天完成复习",
      value: `${weekReviewed.length} 题`,
      delta: `掌握率 ${stats.masteryRate}%`,
      deltaColor: weekReviewed.length > 0 ? "lime" : "neutral",
      tone: "emerald",
      caption: "持续按遗忘曲线打卡巩固",
    },
    {
      icon: RiBarChartBoxLine,
      label: "近 7 天套题数",
      value: `${weekExams.length} 套`,
      delta: `累计 ${stats.examCount} 套`,
      deltaColor: "neutral",
      tone: "purple",
      caption: "完整计时模考与真题演练",
    },
    {
      icon: RiFocus2Line,
      label: "重点攻坚模块",
      value: modRank[0] ? modRank[0][0] : "—",
      delta: modRank[0] ? `${modRank[0][1].total} 题` : "暂无",
      deltaColor: modRank[0] ? "rose" : "neutral",
      tone: "orange",
      caption: `头号错因：${topReason}`,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-title-1-semibold text-text-primary">复盘周报</h1>
          <p className="text-body-regular text-text-secondary">
            自动汇总近 14 天刷题节奏、12 周复盘热力图、错题消化转化漏斗与核心失分画像
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            leadingIcon={RiClipboardLine}
            onClick={() => {
              navigator.clipboard.writeText(mdLines).then(() => {
                toast.success("已复制 Markdown 周报到剪贴板");
              });
            }}
          >
            复制 Markdown
          </Button>
          <Button
            variant="primary"
            leadingIcon={RiDownload2Line}
            onClick={() => {
              downloadFile(
                `行测复盘周报_${new Date().toISOString().slice(0, 10)}.md`,
                mdLines,
                "text/markdown;charset=utf-8",
              );
              toast.success("周报已下载");
            }}
          >
            下载周报 .md
          </Button>
        </div>
      </header>

      <StatCards variant="footer" stats={kpis} />

      {/* Charts Row 1: 14-day Area Chart + Mastery Conversion Funnel */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section className="xl:col-span-2 flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="text-headline-semibold text-text-primary">近 14 天刷题与复习节奏</h2>
            <Chip color="lime" variant="caption">
              面积图
            </Chip>
          </div>
          <StudyAreaChart mistakes={mistakes} />
        </section>

        <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="text-headline-semibold text-text-primary">错题消化转化漏斗</h2>
            <Chip color="blue" variant="caption">
              漏斗图
            </Chip>
          </div>
          <MasteryFunnelChart mistakes={mistakes} />
        </section>
      </div>

      {/* Charts Row 2: 12-week Contribution Heatmap + Top Keypoints Bar List */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="text-headline-semibold text-text-primary">近 12 周复盘贡献记录</h2>
            <Chip color="lime" variant="caption">
              热力图
            </Chip>
          </div>
          <StudyHeatmapChart mistakes={mistakes} />
        </section>

        <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="text-headline-semibold text-text-primary">高频薄弱考点 Top 8</h2>
            <Chip color="blue" variant="caption">
              条形列表
            </Chip>
          </div>
          <BoardBarList
            items={kpBarItems}
            tone="violet"
            emptyText="收录粉笔错题或手动填写考点后将自动汇总薄弱考点排行。"
          />
        </section>
      </div>

      <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card">
        <h2 className="text-headline-semibold text-text-primary">下周提分行动建议</h2>
        <ul className="flex flex-col gap-2 text-body-2-regular text-text-secondary list-disc ps-5">
          <li>
            优先清空当前 <b className="text-text-primary">{stats.dueCount}</b> 道今日待复习错题，稳固记忆曲线。
          </li>
          <li>
            最需加强模块：<b className="text-text-primary">{weakestMod}</b>；首要失分错因：
            <b className="text-text-primary">{topReason}</b>。
          </li>
          <li>
            善用「错题本 → 打印错题卷」生成纯白板练习卷，考前 7 天限时二刷检验真掌握。
          </li>
        </ul>
      </section>

      <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card">
        <div className="flex items-center justify-between">
          <h2 className="text-headline-semibold text-text-primary">Markdown 周报预览</h2>
          <span className="text-caption-1-medium text-text-tertiary">可直接粘贴至 Obsidian / Notion</span>
        </div>
        <pre className="m-0 overflow-x-auto rounded-2xl border border-separator-border bg-background-secondary-default p-4 font-mono text-body-2-regular leading-relaxed whitespace-pre-wrap text-text-primary">
          {mdLines}
        </pre>
      </section>
    </div>
  );
}
