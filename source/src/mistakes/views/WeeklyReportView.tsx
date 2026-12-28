import { BarChart3, CheckCircle2, Clipboard, Download, PlusSquare, Target } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">复盘周报</h1>
          <p className="text-sm text-muted-foreground">
            自动汇总近 14 天刷题节奏、12 周复盘热力图、错题转化漏斗与核心失分画像
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              navigator.clipboard.writeText(mdLines).then(() => {
                toast.success("已复制 Markdown 周报到剪贴板");
              });
            }}
          >
            <Clipboard className="size-3.5" /> 复制 Markdown
          </Button>
          <Button
            size="sm"
            onClick={() => {
              downloadFile(
                `行测复盘周报_${new Date().toISOString().slice(0, 10)}.md`,
                mdLines,
                "text/markdown;charset=utf-8",
              );
              toast.success("周报已下载");
            }}
          >
            <Download className="size-3.5" /> 下载周报 .md
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <PlusSquare className="size-3.5" /> 近 7 天新增错题
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">{weekAdded.length} 题</CardTitle>
          </CardHeader>
          <CardFooter className="text-xs text-muted-foreground">错题本累计 {stats.total} 题</CardFooter>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5" /> 近 7 天完成复习
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">{weekReviewed.length} 题</CardTitle>
          </CardHeader>
          <CardFooter className="text-xs text-muted-foreground">当前整体掌握率 {stats.masteryRate}%</CardFooter>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <BarChart3 className="size-3.5" /> 近 7 天套题数
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">{weekExams.length} 套</CardTitle>
          </CardHeader>
          <CardFooter className="text-xs text-muted-foreground">累计已录 {stats.examCount} 套</CardFooter>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <Target className="size-3.5" /> 重点攻坚模块
            </CardDescription>
            <CardTitle className="text-xl font-semibold truncate">{modRank[0] ? modRank[0][0] : "—"}</CardTitle>
          </CardHeader>
          <CardFooter className="truncate text-xs text-muted-foreground">头号错因：{topReason}</CardFooter>
        </Card>
      </div>

      {/* Charts Row 1: Area Chart + Funnel Chart */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">近 14 天刷题与复习节奏</CardTitle>
            <CardDescription>每日新增错题与完成复习趋势对比</CardDescription>
            <CardAction>
              <Badge variant="secondary">面积图</Badge>
            </CardAction>
          </CardHeader>
          <CardContent>
            <StudyAreaChart mistakes={mistakes} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">错题消化转化漏斗</CardTitle>
            <CardDescription>从收录到彻底掌握的闭环转化</CardDescription>
            <CardAction>
              <Badge variant="secondary">漏斗图</Badge>
            </CardAction>
          </CardHeader>
          <CardContent>
            <MasteryFunnelChart mistakes={mistakes} />
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 2: Contribution Heatmap + Top Keypoints Bar List */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">近 12 周复盘贡献记录</CardTitle>
            <CardDescription>悬停格子查看每日收录与复习量</CardDescription>
            <CardAction>
              <Badge variant="secondary">热力图</Badge>
            </CardAction>
          </CardHeader>
          <CardContent>
            <StudyHeatmapChart mistakes={mistakes} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">高频薄弱考点 Top 8</CardTitle>
            <CardDescription>按错题细分考点频次排行</CardDescription>
            <CardAction>
              <Badge variant="secondary">条形列表</Badge>
            </CardAction>
          </CardHeader>
          <CardContent>
            <BoardBarList
              items={kpBarItems}
              tone="violet"
              emptyText="收录粉笔错题或手动填写考点后自动汇总。"
            />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">下周提分行动建议</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-2 text-xs text-muted-foreground list-disc ps-4 leading-relaxed">
            <li>
              优先清空当前 <b className="text-foreground">{stats.dueCount}</b> 道今日待复习错题。
            </li>
            <li>
              最需加强模块：<b className="text-foreground">{weakestMod}</b>；首要错因：
              <b className="text-foreground">{topReason}</b>。
            </li>
            <li>善用「错题本 → 打印错题卷」生成纯白板练习卷，考前限时二刷。</li>
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Markdown 周报预览</CardTitle>
          <CardDescription>可直接粘贴至 Obsidian / Notion 笔记库</CardDescription>
        </CardHeader>
        <CardContent>
          <pre className="m-0 overflow-x-auto rounded-lg border border-border bg-muted/50 p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap">
            {mdLines}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}
