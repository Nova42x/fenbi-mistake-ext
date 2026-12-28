import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, PenTool, Sparkles, Star, Target } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Progress } from "@/components/ui/progress";
import {
  OptionsList,
  RichAnalysis,
  RichMaterial,
  RichStem,
} from "@/components/xingce/QuestionRenderer";
import { ScratchpadOverlay } from "@/components/xingce/ScratchpadOverlay";
import { notifyBadge, patchMistake } from "@/lib/db";
import { MASTERY_META, calcNextReviewAt, isDue } from "@/lib/shared";
import type { MistakeRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

interface ReviewViewProps {
  mistakes: MistakeRecord[];
  queueIds: string[];
  startIndex: number;
  onSetQueue: (ids: string[], startIdx?: number) => void;
  onRefresh: () => Promise<void>;
  onZoomImage: (src: string) => void;
}

export function ReviewView({
  mistakes,
  queueIds,
  startIndex,
  onSetQueue,
  onRefresh,
  onZoomImage,
}: ReviewViewProps) {
  const [idx, setIdx] = useState(startIndex);
  const [maskMode, setMaskMode] = useState(true);
  const [revealed, setRevealed] = useState(false);
  const [pickedKey, setPickedKey] = useState("");
  const [activeBlank, setActiveBlank] = useState(-1);
  const [smartAnalysis, setSmartAnalysis] = useState(true);
  const [draftOpen, setDraftOpen] = useState(false);

  useEffect(() => {
    setIdx(startIndex);
    setRevealed(false);
    setPickedKey("");
    setActiveBlank(-1);
  }, [queueIds, startIndex]);

  const queueItems = queueIds
    .map((id) => mistakes.find((x) => x.id === id))
    .filter((x): x is MistakeRecord => Boolean(x));

  const dueItems = mistakes.filter(isDue);
  const safeIdx = queueItems.length ? Math.max(0, Math.min(idx, queueItems.length - 1)) : 0;
  const q = queueItems[safeIdx];

  const jumpTo = (nextIdx: number) => {
    if (!queueItems.length) return;
    setIdx((nextIdx + queueItems.length) % queueItems.length);
    setRevealed(false);
    setPickedKey("");
    setActiveBlank(-1);
  };

  const handleRate = async (item: MistakeRecord, level: number) => {
    const now = Date.now();
    await patchMistake(item.id, {
      mastery: level,
      reviewCount: (item.reviewCount || 0) + 1,
      lastReviewedAt: now,
      nextReviewAt: calcNextReviewAt(level, now),
    });
    notifyBadge();
    await onRefresh();
    toast.success(`已评定「${MASTERY_META[level].label}」，${MASTERY_META[level].nextDays} 天后复习`);
    if (safeIdx < queueItems.length - 1) jumpTo(safeIdx + 1);
  };

  useEffect(() => {
    if (!q) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "j") {
        e.preventDefault();
        jumpTo(safeIdx + 1);
      } else if (e.key === "ArrowLeft" || e.key.toLowerCase() === "k") {
        e.preventDefault();
        jumpTo(safeIdx - 1);
      } else if (e.key.toLowerCase() === "d") {
        e.preventDefault();
        setDraftOpen((v) => !v);
      } else if (e.key === " ") {
        e.preventDefault();
        if (!maskMode) {
          setMaskMode(true);
          setRevealed(false);
        } else {
          setRevealed((r) => !r);
        }
      } else if (["1", "2", "3", "4"].includes(e.key)) {
        handleRate(q, Number(e.key) - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [q, safeIdx, maskMode, queueItems.length]);

  if (!queueItems.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 rounded-xl border border-border bg-card p-10 text-center shadow-xs">
        <div className="flex size-12 items-center justify-center rounded-lg border border-border bg-muted text-foreground">
          <Target className="size-6" />
        </div>
        <h2 className="text-xl font-semibold tracking-tight">
          {dueItems.length ? `今日有 ${dueItems.length} 道错题到期等待复习` : "今日复习任务已全部清空"}
        </h2>
        <p className="max-w-md text-sm text-muted-foreground">
          点击选项即可直接判卷并揭晓解析，支持按 1 / 2 / 3 / 4 快速完成艾宾浩斯掌握度打卡。
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          {dueItems.length > 0 && (
            <Button onClick={() => onSetQueue(dueItems.map((x) => x.id), 0)}>
              <Target className="size-4" /> 开始今日到期复习 ({dueItems.length} 题)
            </Button>
          )}
          {mistakes.length > 0 && (
            <Button variant="outline" onClick={() => onSetQueue(mistakes.map((x) => x.id), 0)}>
              刷全部错题 ({mistakes.length} 题)
            </Button>
          )}
        </div>
      </div>
    );
  }

  const masked = maskMode && !revealed;
  const hasMat = Boolean(q.materialHtml);
  const mLevel = Math.max(0, Math.min(3, Number(q.mastery) || 0));
  const progressPct = Math.round(((safeIdx + 1) / queueItems.length) * 100);

  const handlePickOption = (key: string) => {
    setPickedKey(key);
    setRevealed(true);
    if (key === q.correctKey) toast.success(`做对了！（选 ${key}）`);
    else toast.error(`选了 ${key}，正确答案是 ${q.correctKey}`);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3.5">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2.5 shadow-xs shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-sm font-semibold">今日复习</span>
          <Badge className="tabular-nums">
            {safeIdx + 1} / {queueItems.length}
          </Badge>
          <div className="hidden w-32 sm:block">
            <Progress value={progressPct} className="h-1.5" />
          </div>
          <Badge variant="secondary">{q.module}</Badge>
        </div>

        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" onClick={() => jumpTo(safeIdx - 1)}>
            <ArrowLeft className="size-3.5" /> 上一题
          </Button>
          <Button variant="outline" size="sm" onClick={() => jumpTo(safeIdx + 1)}>
            下一题 <ArrowRight className="size-3.5" />
          </Button>
          <Button
            variant={draftOpen ? "default" : "outline"}
            size="sm"
            title="高透明草稿纸 (D)"
            onClick={() => setDraftOpen((v) => !v)}
          >
            <PenTool className="size-3.5" /> 草稿纸
          </Button>
          <Button
            variant={maskMode ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setMaskMode((v) => !v);
              setRevealed(false);
            }}
          >
            {maskMode ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
            {maskMode ? "重做遮罩：开" : "重做遮罩：关"}
          </Button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)_216px]">
        {/* Left: ONLY Data Analysis fills with material; other types show stem + options */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          {hasMat ? (
            <>
              <div className="flex items-center justify-between border-b border-border bg-muted/40 px-4 py-2.5 shrink-0">
                <span className="text-xs font-medium">
                  背景材料（点击图表放大 · 题目与选项在右侧上方）
                </span>
                <Badge variant="outline">原第 {q.num || "-"} 题</Badge>
              </div>
              <div className="flex-1 overflow-y-auto p-5">
                <RichMaterial html={q.materialHtml} onZoomImage={onZoomImage} />
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-lg font-bold tabular-nums">#{safeIdx + 1}</span>
                  <Badge variant="secondary">{q.module}</Badge>
                  {masked && <Badge variant="outline">点击选项直接判卷</Badge>}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={async () => {
                    await patchMistake(q.id, { starred: !q.starred });
                    await onRefresh();
                  }}
                >
                  <Star className={cn("size-3.5", q.starred && "fill-amber-500 text-amber-500")} />
                  {q.starred ? "已星标" : "星标"}
                </Button>
              </div>

              <RichStem
                question={q}
                masked={masked}
                activeBlank={activeBlank}
                onSelectBlank={(b) => setActiveBlank((cur) => (cur === b ? -1 : b))}
                onZoomImage={onZoomImage}
              />

              <OptionsList
                options={q.options}
                isClozeOptions={q.isClozeOptions}
                correctKey={q.correctKey}
                yourKey={q.yourKey}
                status={q.status}
                masked={masked}
                activeBlank={activeBlank}
                interactive
                pickedKey={pickedKey}
                onSelectBlank={(b) => setActiveBlank((cur) => (cur === b ? -1 : b))}
                onPickOption={handlePickOption}
                onZoomImage={onZoomImage}
              />
            </div>
          )}
        </section>

        {/* Middle: Stats + Analysis + (ONLY Data Analysis: Question + Options below) + Rating */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
            {hasMat && (
              <div className="flex flex-col gap-3 border-b border-border pb-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">题目与选项</span>
                    {masked && <Badge variant="outline">点击选项直接判卷</Badge>}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={async () => {
                      await patchMistake(q.id, { starred: !q.starred });
                      await onRefresh();
                    }}
                  >
                    <Star className={cn("size-3.5", q.starred && "fill-amber-500 text-amber-500")} />
                    {q.starred ? "已星标" : "星标"}
                  </Button>
                </div>
                <RichStem
                  question={q}
                  masked={masked}
                  activeBlank={activeBlank}
                  onSelectBlank={(b) => setActiveBlank((cur) => (cur === b ? -1 : b))}
                  onZoomImage={onZoomImage}
                />
                <OptionsList
                  options={q.options}
                  isClozeOptions={q.isClozeOptions}
                  correctKey={q.correctKey}
                  yourKey={q.yourKey}
                  status={q.status}
                  masked={masked}
                  activeBlank={activeBlank}
                  interactive
                  pickedKey={pickedKey}
                  onSelectBlank={(b) => setActiveBlank((cur) => (cur === b ? -1 : b))}
                  onPickOption={handlePickOption}
                  onZoomImage={onZoomImage}
                />
              </div>
            )}

            <div className="relative">
              <div
                className={cn(
                  "grid grid-cols-4 gap-2 rounded-lg border border-border bg-muted/45 p-3 text-center transition-[filter]",
                  masked && "blur-md select-none pointer-events-none",
                )}
              >
                <div>
                  <div className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                    {q.correctKey || "-"}
                  </div>
                  <div className="text-[11px] text-muted-foreground">正确答案</div>
                </div>
                <div>
                  <div
                    className={cn(
                      "text-base font-bold",
                      pickedKey && pickedKey === q.correctKey
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400",
                    )}
                  >
                    {pickedKey || q.yourKey || "-"}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {pickedKey ? "本次所选" : "原错选"}
                  </div>
                </div>
                <div>
                  <div className="text-base font-bold tabular-nums">{q.accuracy || "-"}</div>
                  <div className="text-[11px] text-muted-foreground">全站正确率</div>
                </div>
                <div>
                  <div className="text-base font-bold text-amber-600 dark:text-amber-400">
                    {q.errorProne || "-"}
                  </div>
                  <div className="text-[11px] text-muted-foreground">易错项</div>
                </div>
              </div>

              {masked && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <Button size="sm" onClick={() => setRevealed(true)}>
                    <Eye className="size-3.5" /> 揭晓答案与解析 (Space)
                  </Button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">解析</span>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => setSmartAnalysis((v) => !v)}
              >
                <Sparkles className="size-3.5" />
                {smartAnalysis ? "智能高亮：开" : "智能高亮：关"}
              </Button>
            </div>
            <div className={cn("transition-[filter]", masked && "blur-md select-none pointer-events-none")}>
              <RichAnalysis
                question={q}
                smartAnalysis={smartAnalysis}
                activeBlank={activeBlank}
                onZoomImage={onZoomImage}
              />
            </div>

            {q.userNote && (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs">
                <div className="font-semibold text-amber-700 dark:text-amber-300 mb-1">我的复盘笔记</div>
                <div className="whitespace-pre-wrap text-foreground">{q.userNote}</div>
              </div>
            )}

            <div className="mt-auto flex flex-col gap-2.5 rounded-lg border border-border bg-muted/40 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">本轮自评（自动排期并切下一题）</span>
                <div className="flex items-center gap-1">
                  <Kbd>1</Kbd>
                  <Kbd>2</Kbd>
                  <Kbd>3</Kbd>
                  <Kbd>4</Kbd>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {MASTERY_META.map((m) => (
                  <Button
                    key={m.level}
                    variant={mLevel === m.level ? "default" : "outline"}
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => handleRate(q, m.level)}
                  >
                    {m.level + 1}. {m.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Right Queue */}
        <aside className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5 shrink-0">
            <span className="text-xs font-semibold">复习队列</span>
            <Badge variant="secondary">{queueItems.length}</Badge>
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            <div className="grid grid-cols-4 gap-1.5">
              {queueItems.map((item, i) => {
                const lvl = Math.max(0, Math.min(3, Number(item.mastery) || 0));
                const isCur = i === safeIdx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => jumpTo(i)}
                    className={cn(
                      "flex h-8 items-center justify-center rounded-md border text-xs font-semibold tabular-nums transition-all cursor-pointer",
                      lvl === 3
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : lvl === 2
                          ? "border-blue-500/40 bg-blue-500/15 text-blue-700 dark:text-blue-300"
                          : lvl === 1
                            ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300",
                      isCur && "ring-2 ring-primary ring-offset-1 ring-offset-card",
                    )}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-border px-3 py-2 text-[11px] text-muted-foreground shrink-0">
            <span className="inline-flex items-center gap-1">
              <Kbd>←</Kbd>
              <Kbd>→</Kbd> 切题
            </span>
            <span className="inline-flex items-center gap-1">
              <Kbd>Space</Kbd> 揭晓
            </span>
          </div>
        </aside>
      </div>

      <ScratchpadOverlay
        open={draftOpen}
        onClose={() => setDraftOpen(false)}
        draftKey={`review_${q.id}`}
      />
    </div>
  );
}
