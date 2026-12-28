import { useEffect, useMemo, useState } from "react";
import {
  RiDeleteBinLine,
  RiDownload2Line,
  RiEdit2Line,
  RiExternalLinkLine,
  RiFocus3Line,
  RiPrinterLine,
  RiSparklingLine,
  RiStarFill,
  RiStarLine,
} from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { Counter } from "@/components/base/badges/counter";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { AlertDialog } from "@/components/base/modal/modal";
import { SearchField } from "@/components/base/search-field/search-field";
import { SegmentedControl, SegmentedControlItem } from "@/components/base/segmented-control/segmented-control";
import { Select, SelectItem } from "@/components/base/select/select";
import { Textarea } from "@/components/base/textarea/textarea";
import { toast } from "@/components/base/toast/toast";
import { ScrollFade, useScrollFade } from "@/components/foundations/scroll-fade/scroll-fade";
import {
  OptionsList,
  RichAnalysis,
  RichMaterial,
  RichStem,
} from "@/components/xingce/QuestionRenderer";
import { ScratchpadOverlay } from "@/components/xingce/ScratchpadOverlay";
import { deleteMistakes, notifyBadge, patchMistake } from "@/lib/db";
import {
  ERROR_REASON_PRESETS,
  MASTERY_META,
  MODULES,
  calcNextReviewAt,
  formatDateShort,
  formatDueLabel,
  isDue,
} from "@/lib/shared";
import type { MistakeRecord } from "@/lib/types";
import { cx } from "@/utils/cx";

export interface BookFilterState {
  quick: "all" | "due" | "unmastered" | "starred" | "mastered";
  module: string;
  reason: string;
  exam: string;
  search: string;
  sort: "recent" | "wrong" | "due";
}

interface MistakeBookViewProps {
  mistakes: MistakeRecord[];
  filter: BookFilterState;
  onFilterChange: (patch: Partial<BookFilterState>) => void;
  onRefresh: () => Promise<void>;
  onStartReview: (items: MistakeRecord[], startIdx?: number) => void;
  onExportMarkdown: (items: MistakeRecord[]) => void;
  onPrintSheet: (items: MistakeRecord[]) => void;
  onZoomImage: (src: string) => void;
}

export function MistakeBookView({
  mistakes,
  filter,
  onFilterChange,
  onRefresh,
  onStartReview,
  onExportMarkdown,
  onPrintSheet,
  onZoomImage,
}: MistakeBookViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [smartAnalysis, setSmartAnalysis] = useState(true);
  const [activeBlank, setActiveBlank] = useState(-1);
  const [draftOpen, setDraftOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [noteStatus, setNoteStatus] = useState("失焦自动保存");
  const [deleteTargetIds, setDeleteTargetIds] = useState<string[] | null>(null);

  const listFade = useScrollFade();
  const detailFade = useScrollFade();

  const examTitles = useMemo(
    () => Array.from(new Set(mistakes.map((q) => q.examTitle).filter(Boolean))),
    [mistakes],
  );

  const filtered = useMemo(() => {
    const kw = filter.search.trim().toLowerCase();
    return mistakes
      .filter((q) => {
        if (filter.quick === "due" && !isDue(q)) return false;
        if (filter.quick === "unmastered" && (q.mastery || 0) >= 3) return false;
        if (filter.quick === "starred" && !q.starred) return false;
        if (filter.quick === "mastered" && (q.mastery || 0) < 3) return false;
        if (filter.module !== "ALL" && q.module !== filter.module) return false;
        if (filter.reason !== "ALL" && !(q.errorReasons || []).includes(filter.reason)) return false;
        if (filter.exam !== "ALL" && q.examTitle !== filter.exam) return false;
        if (kw) {
          const hay =
            `${q.stemText} ${q.analysisRawText} ${q.userNote} ${q.keypoint} ${q.examTitle} ${q.module}`.toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (filter.sort === "wrong") return (b.wrongCount || 1) - (a.wrongCount || 1);
        if (filter.sort === "due") return (a.nextReviewAt || 0) - (b.nextReviewAt || 0);
        return (b.updatedAt || b.collectedAt || 0) - (a.updatedAt || a.collectedAt || 0);
      });
  }, [mistakes, filter]);

  const activeItem = useMemo(() => {
    if (!filtered.length) return null;
    return filtered.find((x) => x.id === selectedId) || filtered[0];
  }, [filtered, selectedId]);

  useEffect(() => {
    setNoteDraft(activeItem?.userNote || "");
    setNoteStatus("失焦自动保存");
    setActiveBlank(-1);
  }, [activeItem?.id]);

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const targetExportList = useMemo(() => {
    if (checkedIds.size > 0) return filtered.filter((x) => checkedIds.has(x.id));
    return filtered;
  }, [filtered, checkedIds]);

  const handlePatch = async (id: string, patch: Partial<MistakeRecord>, msg?: string) => {
    await patchMistake(id, patch);
    notifyBadge();
    await onRefresh();
    if (msg) toast.success(msg);
  };

  const handleSaveNote = async () => {
    if (!activeItem) return;
    if (noteDraft === (activeItem.userNote || "")) return;
    await patchMistake(activeItem.id, { userNote: noteDraft });
    setNoteStatus("已保存 ✓");
    await onRefresh();
  };

  const confirmDelete = async () => {
    if (!deleteTargetIds?.length) return;
    await deleteMistakes(deleteTargetIds);
    setCheckedIds((prev) => {
      const next = new Set(prev);
      deleteTargetIds.forEach((id) => next.delete(id));
      return next;
    });
    notifyBadge();
    await onRefresh();
    toast.success(`已删除 ${deleteTargetIds.length} 道错题`);
    setDeleteTargetIds(null);
  };

  const mLevel = Math.max(0, Math.min(3, Number(activeItem?.mastery) || 0));
  const moduleOptions = useMemo(() => {
    const set = new Set<string>(MODULES);
    mistakes.forEach((m) => m.module && set.add(m.module));
    return Array.from(set);
  }, [mistakes]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {/* Header & Actions */}
      <header className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <h1 className="text-title-2-semibold text-text-primary">错题本</h1>
          <Counter color="neutral">{filtered.length} / {mistakes.length}</Counter>
          {checkedIds.size > 0 && (
            <Chip color="blue" variant="caption">
              已勾选 {checkedIds.size} 题
            </Chip>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {checkedIds.size > 0 && (
            <Button
              variant="danger"
              size="small"
              leadingIcon={RiDeleteBinLine}
              onClick={() => setDeleteTargetIds(Array.from(checkedIds))}
            >
              删除所选 ({checkedIds.size})
            </Button>
          )}
          <Button
            variant="secondary"
            size="small"
            leadingIcon={RiDownload2Line}
            onClick={() => onExportMarkdown(targetExportList)}
          >
            导出 Markdown
          </Button>
          <Button
            variant="secondary"
            size="small"
            leadingIcon={RiPrinterLine}
            onClick={() => onPrintSheet(targetExportList)}
          >
            打印错题卷
          </Button>
          <Button
            variant="primary"
            size="small"
            leadingIcon={RiFocus3Line}
            disabled={!targetExportList.length}
            onClick={() => onStartReview(targetExportList, 0)}
          >
            开始重做 ({targetExportList.length})
          </Button>
        </div>
      </header>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-border-button-default bg-background-primary-default p-2.5 shadow-card shrink-0">
        <SegmentedControl
          aria-label="快捷筛选"
          selectedKeys={[filter.quick]}
          onSelectionChange={(s) => {
            const v = [...s][0] as BookFilterState["quick"];
            if (v) onFilterChange({ quick: v });
          }}
        >
          <SegmentedControlItem id="all">全部</SegmentedControlItem>
          <SegmentedControlItem id="due">待复习</SegmentedControlItem>
          <SegmentedControlItem id="unmastered">未掌握</SegmentedControlItem>
          <SegmentedControlItem id="starred">星标</SegmentedControlItem>
          <SegmentedControlItem id="mastered">已掌握</SegmentedControlItem>
        </SegmentedControl>

        <SearchField
          aria-label="搜索错题"
          placeholder="搜索题干、考点、笔记..."
          size="small"
          value={filter.search}
          onChange={(v) => onFilterChange({ search: v })}
          className="w-56"
        />

        <Select
          aria-label="按模块筛选"
          size="sm"
          selectedKey={filter.module}
          onSelectionChange={(k) => onFilterChange({ module: String(k) })}
        >
          <SelectItem id="ALL">全部模块</SelectItem>
          {moduleOptions.map((m) => (
            <SelectItem key={m} id={m}>
              {m}
            </SelectItem>
          ))}
        </Select>

        <Select
          aria-label="按错因筛选"
          size="sm"
          selectedKey={filter.reason}
          onSelectionChange={(k) => onFilterChange({ reason: String(k) })}
        >
          <SelectItem id="ALL">全部错因</SelectItem>
          {ERROR_REASON_PRESETS.map((r) => (
            <SelectItem key={r} id={r}>
              {r}
            </SelectItem>
          ))}
        </Select>

        {examTitles.length > 0 && (
          <Select
            aria-label="按试卷筛选"
            size="sm"
            selectedKey={filter.exam}
            onSelectionChange={(k) => onFilterChange({ exam: String(k) })}
            triggerClassName="max-w-[180px]"
          >
            <SelectItem id="ALL">全部试卷</SelectItem>
            {examTitles.map((t) => (
              <SelectItem key={t} id={t}>
                {t}
              </SelectItem>
            ))}
          </Select>
        )}
      </div>

      {/* Master-Detail Split */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        {/* Left List */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default shadow-card">
          <div className="flex items-center justify-between border-b border-separator-border px-4 py-2.5 shrink-0">
            <Checkbox
              size="sm"
              isSelected={filtered.length > 0 && filtered.every((q) => checkedIds.has(q.id))}
              onChange={(sel) => {
                if (sel) setCheckedIds(new Set(filtered.map((q) => q.id)));
                else setCheckedIds(new Set());
              }}
            >
              全选当前 ({filtered.length})
            </Checkbox>
            <span className="text-caption-1-medium text-text-tertiary">点击卡片复盘</span>
          </div>

          <div className="relative flex min-h-0 flex-1 flex-col">
            <div
              onScroll={listFade.onScroll}
              className="flex flex-1 flex-col gap-2 overflow-y-auto p-3"
            >
              {!filtered.length ? (
                <div className="m-auto flex flex-col items-center gap-2 py-12 text-center">
                  <div className="text-body-semibold text-text-primary">暂无匹配的错题</div>
                  <div className="text-body-2-regular text-text-tertiary">
                    调整筛选条件，或前往粉笔解析页一键收录错题。
                  </div>
                </div>
              ) : (
                filtered.map((q) => {
                  const lvl = Math.max(0, Math.min(3, Number(q.mastery) || 0));
                  const meta = MASTERY_META[lvl];
                  const isSel = activeItem?.id === q.id;
                  return (
                    <div
                      key={q.id}
                      onClick={() => setSelectedId(q.id)}
                      className={cx(
                        "flex flex-col gap-2 rounded-2xl border p-3 transition-all cursor-pointer",
                        isSel
                          ? "border-accent-500 bg-accent-50/45 dark:bg-accent-950/35 shadow-xs"
                          : "border-separator-border bg-background-secondary-default/40 hover:border-border-button-hover hover:bg-background-secondary-default",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap" onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            size="sm"
                            aria-label={`选择第 ${q.num} 题`}
                            isSelected={checkedIds.has(q.id)}
                            onChange={() => toggleCheck(q.id)}
                          />
                          <Chip color="blue" variant="caption">
                            {q.module || "未分类"}
                          </Chip>
                          <Chip color={meta.chipColor} variant="caption">
                            {meta.label}
                          </Chip>
                          {q.materialHtml && (
                            <Chip color="neutral" variant="caption">
                              材料
                            </Chip>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePatch(q.id, { starred: !q.starred });
                          }}
                          className="text-foreground-icon-tertiary hover:text-amber-500 cursor-pointer"
                          aria-label={q.starred ? "取消星标" : "设为星标"}
                        >
                          {q.starred ? (
                            <RiStarFill className="size-4 text-amber-500" />
                          ) : (
                            <RiStarLine className="size-4" />
                          )}
                        </button>
                      </div>

                      <div className="line-clamp-2 text-body-2-regular text-text-primary leading-snug">
                        {q.stemText || "（截图题目，点击查看详情）"}
                      </div>

                      <div className="flex items-center justify-between text-caption-2-medium text-text-tertiary">
                        <span className="tabular-nums">
                          {q.yourKey ? `错选 ${q.yourKey} → ` : ""}正解{" "}
                          <b className="text-text-primary">{q.correctKey || "-"}</b>
                          {q.accuracy ? ` · 全站 ${q.accuracy}` : ""}
                        </span>
                        <span>{formatDueLabel(q.nextReviewAt, lvl)}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <ScrollFade progress={listFade.progress} />
          </div>
        </section>

        {/* Right Detail */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default shadow-card">
          {!activeItem ? (
            <div className="m-auto flex flex-col items-center gap-2 p-8 text-center">
              <div className="text-headline-semibold text-text-primary">选择左侧错题开始深度复盘</div>
              <div className="text-body-regular text-text-tertiary">
                支持修改模块分类、标记根源错因、自动保存复盘笔记与艾宾浩斯排期。
              </div>
            </div>
          ) : (
            <>
              {/* Detail Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-separator-border px-5 py-3 shrink-0">
                <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                  <span className="text-headline-semibold text-text-primary">
                    第 {activeItem.num || "-"} 题
                  </span>
                  <Select
                    aria-label="修改所属模块"
                    size="sm"
                    selectedKey={activeItem.module}
                    onSelectionChange={(k) =>
                      handlePatch(activeItem.id, { module: String(k) }, `已归类至「${String(k)}」`)
                    }
                  >
                    {moduleOptions.map((m) => (
                      <SelectItem key={m} id={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </Select>
                  <span className="text-body-2-regular text-text-tertiary truncate max-w-[260px]">
                    {activeItem.examTitle}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="small"
                    leadingIcon={activeItem.starred ? RiStarFill : RiStarLine}
                    onClick={() => handlePatch(activeItem.id, { starred: !activeItem.starred })}
                  >
                    {activeItem.starred ? "已星标" : "星标"}
                  </Button>
                  <Button
                    variant={draftOpen ? "primary" : "secondary"}
                    size="small"
                    leadingIcon={RiEdit2Line}
                    onClick={() => setDraftOpen((v) => !v)}
                  >
                    草稿纸
                  </Button>
                  <Button
                    variant="secondary"
                    size="small"
                    leadingIcon={RiFocus3Line}
                    onClick={() => onStartReview([activeItem], 0)}
                  >
                    重做
                  </Button>
                  {activeItem.examUrl && (
                    <a
                      href={activeItem.examUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-button-default bg-background-primary-default px-2.5 text-body-2-medium text-text-primary hover:bg-background-primary-hover"
                    >
                      <RiExternalLinkLine className="size-4" /> 原卷
                    </a>
                  )}
                  <Button
                    variant="danger"
                    size="small"
                    iconOnly
                    leadingIcon={RiDeleteBinLine}
                    aria-label="删除错题"
                    onClick={() => setDeleteTargetIds([activeItem.id])}
                  />
                </div>
              </div>

              {/* Detail Scroll Area */}
              <div className="relative flex min-h-0 flex-1 flex-col">
                <div
                  onScroll={detailFade.onScroll}
                  className="flex flex-1 flex-col gap-5 overflow-y-auto p-5"
                >
                  {/* Material if present */}
                  {activeItem.materialHtml && (
                    <div className="flex flex-col gap-2 rounded-2xl border border-separator-border bg-background-secondary-default/70 p-4">
                      <div className="text-caption-1-semibold text-text-secondary">
                        背景材料（点击图表可放大）
                      </div>
                      <div className="max-h-72 overflow-y-auto pe-1">
                        <RichMaterial html={activeItem.materialHtml} onZoomImage={onZoomImage} />
                      </div>
                    </div>
                  )}

                  {/* Stem & Options */}
                  <RichStem
                    question={activeItem}
                    activeBlank={activeBlank}
                    onSelectBlank={(b) => setActiveBlank((cur) => (cur === b ? -1 : b))}
                    onZoomImage={onZoomImage}
                  />

                  <OptionsList
                    options={activeItem.options}
                    isClozeOptions={activeItem.isClozeOptions}
                    correctKey={activeItem.correctKey}
                    yourKey={activeItem.yourKey}
                    status={activeItem.status}
                    activeBlank={activeBlank}
                    onSelectBlank={(b) => setActiveBlank((cur) => (cur === b ? -1 : b))}
                    onZoomImage={onZoomImage}
                  />

                  {/* Answer & Stats bar below Question */}
                  <div className="grid grid-cols-5 gap-2 rounded-2xl border border-separator-border bg-background-secondary-default p-3 text-center">
                    <div>
                      <div className="text-headline-semibold text-emerald-600 dark:text-emerald-400">
                        {activeItem.correctKey || "-"}
                      </div>
                      <div className="text-caption-2-medium text-text-tertiary">正确答案</div>
                    </div>
                    <div>
                      <div className="text-headline-semibold text-rose-600 dark:text-rose-400">
                        {activeItem.yourKey || "-"}
                      </div>
                      <div className="text-caption-2-medium text-text-tertiary">原错选</div>
                    </div>
                    <div>
                      <div className="text-headline-semibold tabular-nums text-accent-600">
                        {activeItem.accuracy || "-"}
                      </div>
                      <div className="text-caption-2-medium text-text-tertiary">全站正确率</div>
                    </div>
                    <div>
                      <div className="text-headline-semibold text-amber-600 dark:text-amber-400">
                        {activeItem.errorProne || "-"}
                      </div>
                      <div className="text-caption-2-medium text-text-tertiary">易错项</div>
                    </div>
                    <div>
                      <div className="text-headline-semibold tabular-nums text-text-primary">
                        {activeItem.reviewCount || 0} 次
                      </div>
                      <div className="text-caption-2-medium text-text-tertiary">复习次数</div>
                    </div>
                  </div>

                  {/* Review & Editing Box */}
                  <div className="flex flex-col gap-4 rounded-2xl border border-separator-border bg-background-secondary-default/75 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-body-semibold text-text-primary">掌握度与艾宾浩斯排期</span>
                      <span className="text-caption-1-medium text-text-tertiary">
                        {formatDueLabel(activeItem.nextReviewAt, mLevel)} · 收录于{" "}
                        {formatDateShort(activeItem.collectedAt)}
                      </span>
                    </div>

                    <SegmentedControl
                      aria-label="掌握度"
                      selectedKeys={[String(mLevel)]}
                      onSelectionChange={(s) => {
                        const v = [...s][0];
                        if (v === undefined) return;
                        const lvl = Number(v);
                        const now = Date.now();
                        handlePatch(
                          activeItem.id,
                          {
                            mastery: lvl,
                            reviewCount: (activeItem.reviewCount || 0) + 1,
                            lastReviewedAt: now,
                            nextReviewAt: calcNextReviewAt(lvl, now),
                          },
                          `已更新掌握度：${MASTERY_META[lvl].label}`,
                        );
                      }}
                      className="w-full"
                    >
                      {MASTERY_META.map((m) => (
                        <SegmentedControlItem
                          key={m.level}
                          id={String(m.level)}
                          className="flex-1 justify-center"
                        >
                          {m.label} ({m.nextDays}天)
                        </SegmentedControlItem>
                      ))}
                    </SegmentedControl>

                    <div className="flex flex-col gap-2">
                      <span className="text-body-2-semibold text-text-primary">根源错因</span>
                      <div className="flex flex-wrap gap-1.5">
                        {ERROR_REASON_PRESETS.map((r) => {
                          const has = (activeItem.errorReasons || []).includes(r);
                          return (
                            <button
                              key={r}
                              type="button"
                              onClick={() => {
                                const cur = activeItem.errorReasons || [];
                                const next = has ? cur.filter((x) => x !== r) : [...cur, r];
                                handlePatch(activeItem.id, { errorReasons: next });
                              }}
                              className="cursor-pointer rounded-md"
                            >
                              <Chip
                                color={has ? "rose" : "neutral"}
                                variant="caption"
                                className={cx(has && "ring-1 ring-rose-500/40")}
                              >
                                {has ? `✓ ${r}` : r}
                              </Chip>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-body-2-semibold text-text-primary">我的复盘笔记</span>
                        <span className="text-caption-2-medium text-text-tertiary">{noteStatus}</span>
                      </div>
                      <Textarea
                        aria-label="我的复盘笔记"
                        value={noteDraft}
                        onChange={(v) => {
                          setNoteDraft(v);
                          setNoteStatus("未保存...");
                        }}
                        onBlur={handleSaveNote}
                        rows={3}
                        placeholder="记录本题秒杀技巧、易混词或避坑要点..."
                      />
                    </div>
                  </div>

                  {/* Analysis */}
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="text-body-semibold text-text-primary">题目解析</span>
                      <Button
                        variant="ghost"
                        size="xs"
                        leadingIcon={RiSparklingLine}
                        onClick={() => setSmartAnalysis((v) => !v)}
                      >
                        {smartAnalysis ? "智能高亮：开" : "智能高亮：关"}
                      </Button>
                    </div>
                    <RichAnalysis
                      question={activeItem}
                      smartAnalysis={smartAnalysis}
                      activeBlank={activeBlank}
                      onZoomImage={onZoomImage}
                    />
                  </div>

                  {(activeItem.keypoint || activeItem.source) && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {activeItem.keypoint && (
                        <Chip color="soft" variant="caption">
                          考点：{activeItem.keypoint}
                        </Chip>
                      )}
                      {activeItem.source && (
                        <Chip color="soft" variant="caption">
                          来源：{activeItem.source}
                        </Chip>
                      )}
                    </div>
                  )}
                </div>
                <ScrollFade progress={detailFade.progress} />
              </div>
            </>
          )}
        </section>
      </div>

      <ScratchpadOverlay
        open={draftOpen}
        onClose={() => setDraftOpen(false)}
        draftKey={activeItem ? `book_${activeItem.id}` : "book_global"}
      />

      {/* Delete confirmation */}
      <AlertDialog
        isOpen={Boolean(deleteTargetIds?.length)}
        onOpenChange={(open) => {
          if (!open) setDeleteTargetIds(null);
        }}
        title="确认删除错题"
        description={`将永久删除选中的 ${deleteTargetIds?.length || 0} 道错题及其复盘笔记，此操作不可撤销。`}
        confirmLabel="确认删除"
        cancelLabel="取消"
        onConfirm={confirmDelete}
      />
    </div>
  );
}
