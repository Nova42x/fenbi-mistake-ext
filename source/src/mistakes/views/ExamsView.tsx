import { useState } from "react";
import {
  RiAddLine,
  RiAwardLine,
  RiBarChartBoxLine,
  RiCalendarCheckLine,
  RiDeleteBinLine,
  RiFileList3Line,
} from "@remixicon/react";
import { StatCards, type Stat } from "@/components/application/dashboard/stat-cards";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { AlertDialog, Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/base/modal/modal";
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from "@/components/base/table/table";
import { Textarea } from "@/components/base/textarea/textarea";
import { toast } from "@/components/base/toast/toast";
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

const DEFAULT_MODULE_DRAFT = () =>
  MODULES.map((name) => ({ name, correct: "", total: "" }));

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
  const [modDrafts, setModDrafts] = useState(DEFAULT_MODULE_DRAFT);
  const [delId, setDelId] = useState<string | null>(null);

  const bestExam = exams.reduce<ExamRecord | null>(
    (best, cur) => (!best || (cur.accuracy || 0) > (best.accuracy || 0) ? cur : best),
    null,
  );

  const kpis: Stat[] = [
    {
      icon: RiFileList3Line,
      label: "已记录套数",
      value: `${exams.length} 套`,
      delta: "持续积累",
      deltaColor: "neutral",
      tone: "blue",
      caption: "含粉笔解析页自动同步与手动录入",
    },
    {
      icon: RiBarChartBoxLine,
      label: "累计综合正确率",
      value: stats.overallExamAccuracy !== null ? `${stats.overallExamAccuracy}%` : "—",
      delta: "总对 / 总题",
      deltaColor: (stats.overallExamAccuracy ?? 0) >= 65 ? "lime" : "neutral",
      tone: "emerald",
      caption: "所有已录套题加权计算",
    },
    {
      icon: RiAwardLine,
      label: "历史最高正确率",
      value: bestExam ? `${bestExam.accuracy}%` : "—",
      delta: bestExam ? bestExam.date.slice(5) : "暂无",
      deltaColor: "lime",
      tone: "purple",
      caption: bestExam ? bestExam.title : "记录首套模考后生成",
    },
    {
      icon: RiCalendarCheckLine,
      label: "最近一次正确率",
      value: exams[0] ? `${exams[0].accuracy}%` : "—",
      delta: exams[0] ? `${exams[0].correctCount}/${exams[0].totalQuestions}` : "暂无",
      deltaColor: "neutral",
      tone: "sky",
      caption: exams[0] ? exams[0].date : "暂无套题记录",
    },
  ];

  const handleSaveExam = async (e: React.FormEvent) => {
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
    setModDrafts(DEFAULT_MODULE_DRAFT());
    onModalOpenChange(false);
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-title-1-semibold text-text-primary">套题成绩</h1>
          <p className="text-body-regular text-text-secondary">
            追踪每次模考与真题的整体得分与各模块对错数，量化提分趋势
          </p>
        </div>
        <Button variant="primary" leadingIcon={RiAddLine} onClick={() => onModalOpenChange(true)}>
          记录套题成绩
        </Button>
      </header>

      <StatCards variant="footer" stats={kpis} />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section className="xl:col-span-2 flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-headline-semibold text-text-primary">正确率 & 题量组合趋势</h2>
              <Chip color="blue" variant="caption">
                组合图表
              </Chip>
            </div>
            <span className="text-caption-1-medium text-text-tertiary">最近 {Math.min(12, exams.length)} 套</span>
          </div>
          <ExamComboChart
            exams={exams}
            maxBars={12}
            emptyAction={
              <Button variant="primary" size="small" leadingIcon={RiAddLine} onClick={() => onModalOpenChange(true)}>
                记录第一套模考
              </Button>
            }
          />
        </section>

        <section className="flex flex-col justify-between gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="text-headline-semibold text-text-primary">分模块表现雷达</h2>
            <Chip color="lime" variant="caption">
              雷达图
            </Chip>
          </div>
          <ModuleRadarChart stats={stats} exams={exams} />
        </section>
      </div>

      <section className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card">
        <div className="flex items-center justify-between">
          <h2 className="text-headline-semibold text-text-primary">历史套题明细</h2>
          <span className="text-caption-1-medium text-text-tertiary">共 {exams.length} 条</span>
        </div>

        {exams.length ? (
          <Table aria-label="历史套题成绩表" size="sm">
            <TableHeader>
              <TableColumn isRowHeader>日期</TableColumn>
              <TableColumn>试卷名称</TableColumn>
              <TableColumn>答对 / 总题</TableColumn>
              <TableColumn>正确率</TableColumn>
              <TableColumn>分模块表现</TableColumn>
              <TableColumn>操作</TableColumn>
            </TableHeader>
            <TableBody>
              {exams.map((ex) => (
                <TableRow key={ex.id}>
                  <TableCell className="whitespace-nowrap tabular-nums text-text-secondary">{ex.date}</TableCell>
                  <TableCell>
                    <div className="text-body-medium text-text-primary">{ex.title}</div>
                    {ex.note && <div className="text-caption-1-regular text-text-tertiary">{ex.note}</div>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">
                    {ex.correctCount} / {ex.totalQuestions}
                    {ex.score !== null && (
                      <span className="ms-1.5 text-caption-1-medium text-text-tertiary">({ex.score}分)</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Chip color={ex.accuracy >= 70 ? "lime" : ex.accuracy >= 55 ? "blue" : "rose"} variant="caption">
                      {ex.accuracy}%
                    </Chip>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      {(ex.modules || []).map((m) => {
                        const mp = m.total ? Math.round((m.correct / m.total) * 100) : 0;
                        return (
                          <Chip key={m.name} color={mp >= 70 ? "lime" : mp >= 50 ? "soft" : "rose"} variant="caption">
                            {m.name.slice(0, 2)} {m.correct}/{m.total}
                          </Chip>
                        );
                      })}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="xs"
                      iconOnly
                      leadingIcon={RiDeleteBinLine}
                      aria-label="删除套题"
                      onClick={() => setDelId(ex.id)}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <div className="rounded-2xl border border-dashed border-separator-border bg-background-secondary-default/40 py-10 text-center text-body-2-regular text-text-tertiary">
            还没有套题记录。点击右上角「记录套题成绩」，或在粉笔解析页一键收录错题时自动同步。
          </div>
        )}
      </section>

      {/* Add Exam Modal */}
      <Modal isOpen={isModalOpen} onOpenChange={onModalOpenChange} size="lg">
        {({ close }) => (
          <form onSubmit={handleSaveExam} className="flex min-h-0 flex-col">
            <ModalHeader
              title="记录套题成绩"
              description="填写各模块答对数与总题数，系统自动计算综合正确率与趋势"
            />
            <ModalBody>
              <div className="flex flex-col gap-4 py-1">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label="套题名称 *"
                    value={title}
                    onChange={setTitle}
                    placeholder="例如：2027 省考第二季行测模考"
                    isRequired
                  />
                  <Input label="考试日期" type="date" value={date} onChange={setDate} />
                  <Input label="总得分（可选）" type="number" value={score} onChange={setScore} placeholder="如 68.5" />
                  <Input
                    label="用时（分钟）"
                    type="number"
                    value={durationMin}
                    onChange={setDurationMin}
                    placeholder="120"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-body-2-semibold text-text-primary">各模块对错数</span>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {modDrafts.map((m, idx) => (
                      <div
                        key={m.name}
                        className="flex items-center gap-2 rounded-xl border border-separator-border bg-background-secondary-default/65 px-3 py-2"
                      >
                        <span className="w-24 shrink-0 text-body-2-medium text-text-primary truncate">
                          {m.name}
                        </span>
                        <input
                          type="number"
                          min={0}
                          placeholder="对"
                          value={m.correct}
                          onChange={(e) =>
                            setModDrafts((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, correct: e.target.value } : x)),
                            )
                          }
                          className="w-full rounded-lg border border-border-button-default bg-background-primary-default px-2 py-1 text-center text-body-2-medium text-text-primary outline-none focus:border-accent-500"
                        />
                        <span className="text-text-tertiary">/</span>
                        <input
                          type="number"
                          min={0}
                          placeholder="总"
                          value={m.total}
                          onChange={(e) =>
                            setModDrafts((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, total: e.target.value } : x)),
                            )
                          }
                          className="w-full rounded-lg border border-border-button-default bg-background-primary-default px-2 py-1 text-center text-body-2-medium text-text-primary outline-none focus:border-accent-500"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <Textarea
                  label="本套模考复盘总结"
                  value={note}
                  onChange={setNote}
                  rows={2}
                  placeholder="记录时间分配问题、心态或重点失分模块..."
                />
              </div>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" type="button" onClick={close}>
                取消
              </Button>
              <Button variant="primary" type="submit">
                保存套题
              </Button>
            </ModalFooter>
          </form>
        )}
      </Modal>

      <AlertDialog
        isOpen={Boolean(delId)}
        onOpenChange={(o) => {
          if (!o) setDelId(null);
        }}
        title="删除套题成绩"
        description="确定删除这条套题成绩记录吗？不会影响错题本中的题目。"
        confirmLabel="删除"
        cancelLabel="取消"
        onConfirm={async () => {
          if (delId) {
            await deleteExam(delId);
            await onRefresh();
            toast.success("已删除套题记录");
          }
          setDelId(null);
        }}
      />
    </div>
  );
}
