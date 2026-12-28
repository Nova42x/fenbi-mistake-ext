import { useState } from "react";
import { Award, BarChart3, CalendarCheck, FileSpreadsheet, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ExamComboChart, ModuleRadarChart } from "@/components/xingce/BoardCharts";
import { deleteExam, upsertExam } from "@/lib/db";
import { MODULES } from "@/lib/shared";
import type { AggregateStats, ExamModuleStat, ExamRecord } from "@/lib/types";

interface ExamsViewProps {
  exams: ExamRecord[];
  stats: AggregateStats;
  isModalOpen: boolean;
  onModalOpenChange: (open: boolean) => void;
  onRefresh: () => Promise<void>;
}

const DEFAULT_DRAFT = () => MODULES.map((name) => ({ name, correct: "", total: "" }));

export function ExamsView({
  exams,
  stats,
  isModalOpen,
  onModalOpenChange,
  onRefresh,
}: ExamsViewProps) {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [score, setScore] = useState("");
  const [durationMin, setDurationMin] = useState("120");
  const [note, setNote] = useState("");
  const [modDrafts, setModDrafts] = useState(DEFAULT_DRAFT);
  const [delId, setDelId] = useState<string | null>(null);

  const bestExam = exams.reduce<ExamRecord | null>(
    (best, cur) => (!best || (cur.accuracy || 0) > (best.accuracy || 0) ? cur : best),
    null,
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("请输入套题名称");
      return;
    }
    const modules: ExamModuleStat[] = modDrafts
      .map((m) => ({
        name: m.name,
        correct: Number(m.correct) || 0,
        total: Number(m.total) || 0,
      }))
      .filter((m) => m.total > 0);

    if (!modules.length) {
      toast.error("请至少填写一个模块的题数与答对数");
      return;
    }

    await upsertExam({
      title: title.trim(),
      date,
      score: score ? Number(score) : null,
      durationMin: durationMin ? Number(durationMin) : null,
      modules,
      note: note.trim(),
      source: "manual",
    });
    await onRefresh();
    toast.success("套题成绩已保存");
    setTitle("");
    setScore("");
    setNote("");
    setModDrafts(DEFAULT_DRAFT());
    onModalOpenChange(false);
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">套题成绩</h1>
          <p className="text-sm text-muted-foreground">
            追踪每次模考与真题的整体得分与各模块正确率曲线
          </p>
        </div>
        <Button size="sm" onClick={() => onModalOpenChange(true)}>
          <Plus className="size-4" /> 记录套题成绩
        </Button>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <FileSpreadsheet className="size-3.5" /> 已记录套数
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">{exams.length} 套</CardTitle>
          </CardHeader>
          <CardFooter className="text-xs text-muted-foreground">含粉笔自动同步与手动录入</CardFooter>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <BarChart3 className="size-3.5" /> 累计综合正确率
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {stats.overallExamAccuracy !== null ? `${stats.overallExamAccuracy}%` : "—"}
            </CardTitle>
          </CardHeader>
          <CardFooter className="text-xs text-muted-foreground">总答对数 / 总题数加权</CardFooter>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <Award className="size-3.5" /> 历史最高正确率
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {bestExam ? `${bestExam.accuracy}%` : "—"}
            </CardTitle>
            {bestExam && (
              <CardAction>
                <Badge variant="outline">{bestExam.date.slice(5)}</Badge>
              </CardAction>
            )}
          </CardHeader>
          <CardFooter className="truncate text-xs text-muted-foreground">
            {bestExam ? bestExam.title : "记录首套模考后生成"}
          </CardFooter>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <CalendarCheck className="size-3.5" /> 最近一次正确率
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {exams[0] ? `${exams[0].accuracy}%` : "—"}
            </CardTitle>
          </CardHeader>
          <CardFooter className="text-xs text-muted-foreground">
            {exams[0] ? `${exams[0].date} · ${exams[0].correctCount}/${exams[0].totalQuestions}` : "暂无记录"}
          </CardFooter>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">正确率 & 题量组合趋势</CardTitle>
            <CardDescription>最近 {Math.min(12, exams.length)} 套模考</CardDescription>
            <CardAction>
              <Badge variant="secondary">组合图表</Badge>
            </CardAction>
          </CardHeader>
          <CardContent>
            <ExamComboChart
              exams={exams}
              maxBars={12}
              emptyAction={
                <Button size="sm" onClick={() => onModalOpenChange(true)}>
                  <Plus className="size-4" /> 记录第一套模考
                </Button>
              }
            />
          </CardContent>
        </Card>

        <Card className="flex flex-col justify-between">
          <CardHeader>
            <CardTitle className="text-base">分模块表现雷达</CardTitle>
            <CardDescription>六大模块综合正确率 / 掌握度</CardDescription>
            <CardAction>
              <Badge variant="secondary">雷达图</Badge>
            </CardAction>
          </CardHeader>
          <CardContent>
            <ModuleRadarChart stats={stats} exams={exams} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">历史套题明细</CardTitle>
          <CardDescription>共 {exams.length} 条记录</CardDescription>
        </CardHeader>
        <CardContent>
          {exams.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>日期</TableHead>
                  <TableHead>试卷名称</TableHead>
                  <TableHead>答对 / 总题</TableHead>
                  <TableHead>正确率</TableHead>
                  <TableHead>分模块表现</TableHead>
                  <TableHead className="w-12 text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {exams.map((ex) => (
                  <TableRow key={ex.id}>
                    <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">
                      {ex.date}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{ex.title}</div>
                      {ex.note && <div className="text-xs text-muted-foreground">{ex.note}</div>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {ex.correctCount} / {ex.totalQuestions}
                      {ex.score !== null && (
                        <span className="ms-1.5 text-xs text-muted-foreground">({ex.score}分)</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={ex.accuracy >= 70 ? "default" : "secondary"}>
                        {ex.accuracy}%
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {(ex.modules || []).map((m) => (
                          <Badge key={m.name} variant="outline" className="text-[11px] font-normal">
                            {m.name.slice(0, 2)} {m.correct}/{m.total}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" className="size-7" onClick={() => setDelId(ex.id)}>
                        <Trash2 className="size-3.5 text-muted-foreground" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="rounded-lg border border-dashed border-border py-10 text-center text-xs text-muted-foreground">
              暂无套题记录。点击右上角「记录套题成绩」，或在粉笔解析页一键收录错题时自动同步。
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isModalOpen} onOpenChange={onModalOpenChange}>
        <DialogContent className="sm:max-w-[580px]">
          <form onSubmit={handleSave} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>记录套题成绩</DialogTitle>
              <DialogDescription>填写各模块答对数与总题数，自动计算综合正确率</DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ex-title">套题名称 *</Label>
                <Input
                  id="ex-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="2027 省考第二季行测模考"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ex-date">考试日期</Label>
                <Input id="ex-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ex-score">总得分（可选）</Label>
                <Input id="ex-score" type="number" step="0.1" value={score} onChange={(e) => setScore(e.target.value)} placeholder="68.5" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ex-dur">用时（分钟）</Label>
                <Input id="ex-dur" type="number" value={durationMin} onChange={(e) => setDurationMin(e.target.value)} />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label>各模块对错数</Label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {modDrafts.map((m, idx) => (
                  <div
                    key={m.name}
                    className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-1.5"
                  >
                    <span className="w-24 shrink-0 truncate text-xs font-medium">{m.name}</span>
                    <Input
                      type="number"
                      min={0}
                      placeholder="对"
                      className="h-7 px-2 text-center text-xs"
                      value={m.correct}
                      onChange={(e) =>
                        setModDrafts((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, correct: e.target.value } : x)),
                        )
                      }
                    />
                    <span className="text-xs text-muted-foreground">/</span>
                    <Input
                      type="number"
                      min={0}
                      placeholder="总"
                      className="h-7 px-2 text-center text-xs"
                      value={m.total}
                      onChange={(e) =>
                        setModDrafts((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, total: e.target.value } : x)),
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ex-note">复盘总结</Label>
              <Textarea
                id="ex-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="记录时间分配或薄弱环节..."
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onModalOpenChange(false)}>
                取消
              </Button>
              <Button type="submit">保存套题</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(delId)}
        onOpenChange={(o) => {
          if (!o) setDelId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除套题成绩</AlertDialogTitle>
            <AlertDialogDescription>确定删除这条套题记录吗？不会影响错题本中的题目。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                if (delId) {
                  await deleteExam(delId);
                  await onRefresh();
                  toast.success("已删除套题记录");
                }
                setDelId(null);
              }}
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
