import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  FileBarChart2,
  Play,
  Plus,
  Sparkles,
  Target,
} from "lucide-react";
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
  ActivityRingsChart,
  BoardBarList,
  ExamComboChart,
  ModuleRadarChart,
  StageProgressBar,
} from "@/components/xingce/BoardCharts";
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

  const modBarItems = modEntries.map(([mod, info]) => {
    const mPct = info.total ? Math.round((info.mastered / info.total) * 100) : 0;
    return {
      key: mod,
      label: mod,
      value: info.total,
      suffix: " 题",
      meta: `掌握 ${mPct}%${info.due > 0 ? ` · 待复习 ${info.due}` : ""}`,
    };
  });

  const reasonBarItems = reasonEntries.slice(0, 7).map(([reason, count]) => ({
    key: reason,
    label: reason,
    value: count,
    suffix: " 次",
  }));

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">复盘总览</h1>
            <Badge variant="outline" className="font-normal text-muted-foreground">
              {todayBannerText()}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {stats.moduleCount} 个模块有错题 · 粉笔解析页支持一键收录，本页按 Ctrl+V 可直接粘贴截图录入
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => onNavigate("weekly")}>
            <FileBarChart2 className="size-4" />
            复盘周报
          </Button>
          <Button variant="outline" size="sm" onClick={onOpenExamModal}>
            <BarChart3 className="size-4" />
            记录套题
          </Button>
          <Button size="sm" onClick={() => onNavigate("add")}>
            <Plus className="size-4" />
            录入错题
          </Button>
        </div>
      </header>

      {/* 4-card KPI strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card
          onClick={() => onNavigate("review")}
          className="cursor-pointer transition-colors hover:border-foreground/30"
        >
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <Clock className="size-3.5" /> 今日待复习
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">{stats.dueCount} 题</CardTitle>
            <CardAction>
              <Badge variant={stats.dueCount > 0 ? "destructive" : "secondary"}>
                {stats.dueCount > 0 ? "到期提醒" : "已清空"}
              </Badge>
            </CardAction>
          </CardHeader>
          <CardFooter className="text-xs text-muted-foreground">
            {stats.dueCount > 0 ? "点击立即进入间隔复习队列" : "全部错题均处于记忆巩固期内"}
          </CardFooter>
        </Card>

        <Card
          onClick={() => onNavigate("book")}
          className="cursor-pointer transition-colors hover:border-foreground/30"
        >
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <BookOpen className="size-3.5" /> 错题总数
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">{stats.total} 题</CardTitle>
            <CardAction>
              <Badge variant="outline">星标 {stats.starredCount}</Badge>
            </CardAction>
          </CardHeader>
          <CardFooter className="text-xs text-muted-foreground">
            覆盖 {stats.moduleCount} 个行测模块 · 已掌握 {stats.mastered} 题
          </CardFooter>
        </Card>

        <Card
          onClick={() => onNavigate("book")}
          className="cursor-pointer transition-colors hover:border-foreground/30"
        >
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5" /> 错题掌握率
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">{stats.masteryRate}%</CardTitle>
            <CardAction>
              <Badge variant="secondary" className="tabular-nums">
                {stats.mastered}/{stats.total}
              </Badge>
            </CardAction>
          </CardHeader>
          <CardFooter className="text-xs text-muted-foreground">已彻底掌握占全部收录错题比例</CardFooter>
        </Card>

        <Card
          onClick={() => onNavigate("exams")}
          className="cursor-pointer transition-colors hover:border-foreground/30"
        >
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <BarChart3 className="size-3.5" /> 累计套题正确率
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {stats.overallExamAccuracy !== null ? `${stats.overallExamAccuracy}%` : "—"}
            </CardTitle>
            <CardAction>
              <Badge variant="outline">{stats.examCount} 套</Badge>
            </CardAction>
          </CardHeader>
          <CardFooter className="text-xs text-muted-foreground">
            {stats.examCount > 0 ? `基于最近 ${stats.examCount} 套模考/真题` : "粉笔整卷收录将自动同步"}
          </CardFooter>
        </Card>
      </div>

      {/* Row 1: Activity Rings + Module Radar + Due Queue */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="flex flex-col justify-between">
          <CardHeader>
            <CardTitle className="text-base">备考活动圆环</CardTitle>
            <CardDescription>掌握率 · 清零率 · 7 日活跃度</CardDescription>
          </CardHeader>
          <CardContent>
            <ActivityRingsChart stats={stats} mistakes={mistakes} />
          </CardContent>
        </Card>

        <Card className="flex flex-col justify-between">
          <CardHeader>
            <CardTitle className="text-base">六大模块能力雷达</CardTitle>
            <CardDescription>悬停节点查看 · 点击下钻错题本</CardDescription>
          </CardHeader>
          <CardContent>
            <ModuleRadarChart stats={stats} exams={exams} onSelectModule={onDrillModule} />
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle className="text-base">今日待复习</CardTitle>
            <CardDescription>按艾宾浩斯遗忘周期自动排期</CardDescription>
            <CardAction>
              <Badge variant={dueList.length ? "destructive" : "secondary"}>
                {dueList.length ? `${dueList.length} 题` : "已完成"}
              </Badge>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-2">
            {dueList.length ? (
              <>
                <div className="flex flex-1 flex-col gap-1.5">
                  {dueList.slice(0, 5).map((q, idx) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onStartReview(dueList, idx)}
                      className="flex items-center gap-2 rounded-md border border-border bg-background px-2.5 py-2 text-left transition-colors hover:bg-muted/60 cursor-pointer"
                    >
                      <Badge variant="secondary" className="shrink-0 text-[11px]">
                        {q.module || "未分类"}
                      </Badge>
                      <span className="flex-1 truncate text-xs text-foreground">
                        {q.stemText || "（截图错题）"}
                      </span>
                      <Play className="size-3.5 shrink-0 text-muted-foreground" />
                    </button>
                  ))}
                </div>
                <Button className="mt-2 w-full" onClick={() => onStartReview(dueList, 0)}>
                  <Target className="size-4" /> 开始今日复习（{dueList.length} 题）
                </Button>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/30 p-6 text-center">
                <Sparkles className="size-5 text-muted-foreground" />
                <div className="text-sm font-medium">今天没有到期的错题</div>
                <p className="text-xs text-muted-foreground">
                  {stats.total ? "全部错题均处于记忆巩固周期内。" : "先去收录或录入几道错题吧。"}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Row 2: Stage Progress + Module Bar List + Error Reason Bar List */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">错题掌握阶段 & 模块分布</CardTitle>
            <CardDescription>点击任意模块直接下钻至对应错题列表</CardDescription>
            <CardAction>
              <Button variant="ghost" size="sm" onClick={() => onNavigate("book")}>
                查看全部 <ArrowUpRight className="size-3.5" />
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <StageProgressBar mistakes={mistakes} />
            <div className="border-t pt-3">
              {modBarItems.length ? (
                <BoardBarList items={modBarItems} tone="accent" onItemClick={onDrillModule} />
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/35 py-8 text-center">
                  <BookOpen className="size-5 text-muted-foreground" />
                  <div className="text-sm font-medium">还没有错题</div>
                  <Button size="sm" className="mt-1" onClick={() => onNavigate("add")}>
                    <Plus className="size-4" /> 录入错题
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle className="text-base">失分错因条形榜</CardTitle>
            <CardDescription>按根源错因频次排序</CardDescription>
          </CardHeader>
          <CardContent className="flex-1">
            <BoardBarList
              items={reasonBarItems}
              tone="rose"
              onItemClick={onDrillReason}
              emptyText="在错题本或录入页勾选根源错因，这里会自动生成你的失分画像。"
            />
          </CardContent>
        </Card>
      </div>

      {/* Row 3: Exam Accuracy Combo Chart */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">套题正确率 & 题量组合趋势</CardTitle>
          <CardDescription>最近 {Math.min(10, exams.length)} 套模考表现 · 悬停查看单卷明细</CardDescription>
          <CardAction>
            <Badge variant="secondary">组合图表</Badge>
          </CardAction>
        </CardHeader>
        <CardContent>
          <ExamComboChart
            exams={exams}
            maxBars={10}
            emptyAction={
              <Button size="sm" onClick={onOpenExamModal}>
                <Plus className="size-4" /> 去记录套题
              </Button>
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
