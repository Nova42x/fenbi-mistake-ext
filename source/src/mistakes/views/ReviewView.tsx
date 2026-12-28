import { useEffect, useState } from "react";
import {
  RiArrowLeftLine,
  RiArrowRightLine,
  RiEdit2Line,
  RiEyeLine,
  RiEyeOffLine,
  RiFocus3Line,
  RiSparklingLine,
  RiStarFill,
  RiStarLine,
} from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { Counter } from "@/components/base/badges/counter";
import { Button } from "@/components/base/buttons/button";
import { Kbd } from "@/components/base/kbd/kbd";
import { ProgressBar } from "@/components/base/progress/progress";
import { toast } from "@/components/base/toast/toast";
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
import { cx } from "@/utils/cx";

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
      <div className="flex h-full flex-col items-center justify-center gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-10 text-center shadow-card">
        <div className="flex size-14 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-950/60 dark:text-accent-300">
          <RiFocus3Line className="size-7" />
        </div>
        <h2 className="text-title-2-semibold text-text-primary">
          {dueItems.length ? `今日有 ${dueItems.length} 道错题到期等待复习` : "今日复习任务已全部清空"}
        </h2>
        <p className="max-w-md text-body-regular text-text-secondary">
          点击选项即可直接判卷并自动揭晓解析，支持按 1 / 2 / 3 / 4 快速完成艾宾浩斯掌握度打卡。
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          {dueItems.length > 0 && (
            <Button
              variant="primary"
              leadingIcon={RiFocus3Line}
              onClick={() => onSetQueue(dueItems.map((x) => x.id), 0)}
            >
              开始今日到期复习 ({dueItems.length} 题)
            </Button>
          )}
          {mistakes.length > 0 && (
            <Button
              variant="secondary"
              onClick={() => onSetQueue(mistakes.map((x) => x.id), 0)}
            >
              刷全部错题 ({mistakes.length} 题)
            </Button>
          )}
        </div>
      </div>
    );
  }

  const masked = maskMode && !revealed;
  // STRICT USER LAYOUT RULE: ONLY Data Analysis (material questions) put material full-height in left pane and question + options beneath analysis in middle pane
  const hasMat = Boolean(q.materialHtml);
  const mLevel = Math.max(0, Math.min(3, Number(q.mastery) || 0));
  const progressPct = Math.round(((safeIdx + 1) / queueItems.length) * 100);

  const handlePickOption = (key: string) => {
    setPickedKey(key);
    setRevealed(true);
    if (key === q.correctKey) {
      toast.success(`做对了！（选 ${key}）`);
    } else {
      toast.error(`选了 ${key}，正确答案是 ${q.correctKey}`);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3.5">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-button-default bg-background-primary-default px-4 py-2.5 shadow-card shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-headline-semibold text-text-primary">今日复习</span>
          <Counter color="primary">
            {safeIdx + 1} / {queueItems.length}
          </Counter>
          <div className="hidden w-32 sm:block">
            <ProgressBar aria-label="复习进度" value={progressPct} showValueLabel={false} size="sm" />
          </div>
          <Chip color="blue" variant="caption">
            {q.module}
          </Chip>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="small"
            leadingIcon={RiArrowLeftLine}
            onClick={() => jumpTo(safeIdx - 1)}
          >
            上一题
          </Button>
          <Button
            variant="secondary"
            size="small"
            trailingIcon={RiArrowRightLine}
            onClick={() => jumpTo(safeIdx + 1)}
          >
            下一题
          </Button>
          <Button
            variant={draftOpen ? "primary" : "secondary"}
            size="small"
            leadingIcon={RiEdit2Line}
            title="高透明草稿纸 (D)"
            onClick={() => setDraftOpen((v) => !v)}
          >
            草稿纸
          </Button>
          <Button
            variant={maskMode ? "primary" : "secondary"}
            size="small"
            leadingIcon={maskMode ? RiEyeOffLine : RiEyeLine}
            onClick={() => {
              setMaskMode((v) => !v);
              setRevealed(false);
            }}
          >
            {maskMode ? "重做遮罩：开" : "重做遮罩：关"}
          </Button>
        </div>
      </header>

      {/* 3-Column Review Stage */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)_220px]">
        {/* Left Column: ONLY Data Analysis shows full-height material; all other questions show stem + options */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default shadow-card">
          {hasMat ? (
            <>
              <div className="flex items-center justify-between border-b border-separator-border bg-background-secondary-default/70 px-4 py-2.5 shrink-0">
                <span className="text-body-2-semibold text-text-primary">
                  背景材料（点击图表放大 · 题目与选项在右侧上方）
                </span>
                <Chip color="soft" variant="caption">
                  原第 {q.num || "-"} 题
                </Chip>
              </div>
              <div className="flex-1 overflow-y-auto p-5">
                <RichMaterial html={q.materialHtml} onZoomImage={onZoomImage} />
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-title-3-semibold text-accent-600">#{safeIdx + 1}</span>
                  <Chip color="blue" variant="caption">
                    {q.module}
                  </Chip>
                  {masked && (
                    <Chip color="orange" variant="caption">
                      点击选项直接判卷
                    </Chip>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="xs"
                  leadingIcon={q.starred ? RiStarFill : RiStarLine}
                  onClick={async () => {
                    await patchMistake(q.id, { starred: !q.starred });
                    await onRefresh();
                  }}
                >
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

        {/* Middle Column: (Data Analysis: Question + Options on top) + Stats + Analysis + Mastery Rating */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default shadow-card">
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
            {/* ONLY Data Analysis: Question + Options rendered cleanly on top */}
            {hasMat && (
              <div className="flex flex-col gap-3 border-b border-separator-border pb-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-body-semibold text-text-primary">题目与选项</span>
                    {masked && (
                      <Chip color="orange" variant="caption">
                        点击选项直接判卷
                      </Chip>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="xs"
                    leadingIcon={q.starred ? RiStarFill : RiStarLine}
                    onClick={async () => {
                      await patchMistake(q.id, { starred: !q.starred });
                      await onRefresh();
                    }}
                  >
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

            {/* Stats + Reveal overlay */}
            <div className="relative">
              <div
                className={cx(
                  "grid grid-cols-4 gap-2 rounded-2xl border border-separator-border bg-background-secondary-default p-3 text-center transition-[filter]",
                  masked && "blur-md select-none pointer-events-none",
                )}
              >
                <div>
                  <div className="text-headline-semibold text-emerald-600 dark:text-emerald-400">
                    {q.correctKey || "-"}
                  </div>
                  <div className="text-caption-2-medium text-text-tertiary">正确答案</div>
                </div>
                <div>
                  <div
                    className={cx(
                      "text-headline-semibold",
                      pickedKey && pickedKey === q.correctKey
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400",
                    )}
                  >
                    {pickedKey || q.yourKey || "-"}
                  </div>
                  <div className="text-caption-2-medium text-text-tertiary">
                    {pickedKey ? "本次所选" : "原错选"}
                  </div>
                </div>
                <div>
                  <div className="text-headline-semibold tabular-nums text-accent-600">
                    {q.accuracy || "-"}
                  </div>
                  <div className="text-caption-2-medium text-text-tertiary">全站正确率</div>
                </div>
                <div>
                  <div className="text-headline-semibold text-amber-600 dark:text-amber-400">
                    {q.errorProne || "-"}
                  </div>
                  <div className="text-caption-2-medium text-text-tertiary">易错项</div>
                </div>
              </div>

              {masked && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <Button variant="primary" size="small" leadingIcon={RiEyeLine} onClick={() => setRevealed(true)}>
                    揭晓答案与解析 (Space)
                  </Button>
                </div>
              )}
            </div>

            {/* Analysis */}
            <div className="flex items-center justify-between">
              <span className="text-body-semibold text-text-primary">解析</span>
              <Button
                variant="ghost"
                size="xs"
                leadingIcon={RiSparklingLine}
                onClick={() => setSmartAnalysis((v) => !v)}
              >
                {smartAnalysis ? "智能高亮：开" : "智能高亮：关"}
              </Button>
            </div>
            <div className={cx("transition-[filter]", masked && "blur-md select-none pointer-events-none")}>
              <RichAnalysis
                question={q}
                smartAnalysis={smartAnalysis}
                activeBlank={activeBlank}
                onZoomImage={onZoomImage}
              />
            </div>

            {q.userNote && (
              <div className="rounded-2xl border border-amber-500/30 bg-status-yellow-background/40 px-4 py-3 text-body-2-regular text-text-primary">
                <div className="text-caption-1-semibold text-status-yellow-text mb-1">我的复盘笔记</div>
                <div className="whitespace-pre-wrap">{q.userNote}</div>
              </div>
            )}

            {/* Spaced Repetition Rating Bar */}
            <div className="mt-auto flex flex-col gap-2.5 rounded-2xl border border-separator-border bg-background-secondary-default p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-body-2-semibold text-text-primary">本轮自评（自动排期并切下一题）</span>
                <div className="flex items-center gap-1">
                  <Kbd>1</Kbd>
                  <Kbd>2</Kbd>
                  <Kbd>3</Kbd>
                  <Kbd>4</Kbd>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {MASTERY_META.map((m) => (
                  <Button
                    key={m.level}
                    variant={mLevel === m.level ? "primary" : "secondary"}
                    size="small"
                    onClick={() => handleRate(q, m.level)}
                    className="w-full"
                  >
                    {m.level + 1}. {m.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Right Column: Queue Grid */}
        <aside className="flex min-h-0 flex-col overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default shadow-card">
          <div className="flex items-center justify-between border-b border-separator-border px-4 py-3 shrink-0">
            <span className="text-body-2-semibold text-text-primary">复习队列</span>
            <Counter color="neutral">{queueItems.length}</Counter>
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
                    className={cx(
                      "flex h-8 items-center justify-center rounded-xl border text-body-2-semibold tabular-nums transition-all cursor-pointer",
                      lvl === 3
                        ? "border-emerald-500/35 bg-status-lime-background text-status-lime-text"
                        : lvl === 2
                          ? "border-blue-500/35 bg-status-blue-background text-status-blue-text"
                          : lvl === 1
                            ? "border-amber-500/35 bg-status-yellow-background text-status-yellow-text"
                            : "border-rose-500/35 bg-status-rose-background text-status-rose-text",
                      isCur && "ring-2 ring-accent-500 ring-offset-1 ring-offset-background-primary-default",
                    )}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-separator-border px-3.5 py-2.5 text-caption-2-medium text-text-tertiary shrink-0">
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
