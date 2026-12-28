import { useEffect, useMemo, useState } from "react";
import {
  Download,
  ExternalLink,
  PenTool,
  Printer,
  Search,
  Sparkles,
  Star,
  Target,
  Trash2,
} from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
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
import { cn } from "@/lib/utils";

export interface BookFilterState {
  quick: "all" | "due" | "unmastered" | "starred" | "mastered";
  module: string;
  reason: string;
  exam: string;
  search: string;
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

  const examTitles = useMemo(
    () => Array.from(new Set(mistakes.map((q) => q.examTitle).filter(Boolean))),
    [mistakes],
  );

  const moduleOptions = useMemo(() => {
    const set = new Set<string>(MODULES);
    mistakes.forEach((m) => m.module && set.add(m.module));
    return Array.from(set);
  }, [mistakes]);

  const filtered = useMemo(() => {
    const kw = filter.search.trim().toLowerCase();
    return mistakes.filter((q) => {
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

  const targetList = useMemo(
    () => (checkedIds.size > 0 ? filtered.filter((x) => checkedIds.has(x.id)) : filtered),
    [filtered, checkedIds],
  );

  const handlePatch = async (id: string, patch: Partial<MistakeRecord>, msg?: string) => {
    await patchMistake(id, patch);
    notifyBadge();
    await onRefresh();
    if (msg) toast.success(msg);
  };

  const handleSaveNote = async () => {
    if (!activeItem || noteDraft === (activeItem.userNote || "")) return;
    await patchMistake(activeItem.id, { userNote: noteDraft });
    setNoteStatus("已保存 ✓");
    await onRefresh();
  };

  const mLevel = Math.max(0, Math.min(3, Number(activeItem?.mastery) || 0));

  return (
    <div className="flex h-full min-h-0 flex-col gap-3.5">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <h1 className="text-xl font-semibold tracking-tight">错题本</h1>
          <Badge variant="secondary" className="tabular-nums">
            {filtered.length} / {mistakes.length}
          </Badge>
          {checkedIds.size > 0 && <Badge>已选 {checkedIds.size}</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {checkedIds.size > 0 && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setDeleteTargetIds(Array.from(checkedIds))}
            >
              <Trash2 className="size-3.5" /> 删除所选 ({checkedIds.size})
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => onExportMarkdown(targetList)}>
            <Download className="size-3.5" /> 导出 Markdown
          </Button>
          <Button variant="outline" size="sm" onClick={() => onPrintSheet(targetList)}>
            <Printer className="size-3.5" /> 打印错题卷
          </Button>
          <Button
            size="sm"
            disabled={!targetList.length}
            onClick={() => onStartReview(targetList, 0)}
          >
            <Target className="size-3.5" /> 开始重做 ({targetList.length})
          </Button>
        </div>
      </header>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2 shadow-xs shrink-0">
        <Tabs
          value={filter.quick}
          onValueChange={(v) => onFilterChange({ quick: v as BookFilterState["quick"] })}
        >
          <TabsList className="h-8">
            <TabsTrigger value="all" className="text-xs px-2.5">全部</TabsTrigger>
            <TabsTrigger value="due" className="text-xs px-2.5">待复习</TabsTrigger>
            <TabsTrigger value="unmastered" className="text-xs px-2.5">未掌握</TabsTrigger>
            <TabsTrigger value="starred" className="text-xs px-2.5">星标</TabsTrigger>
            <TabsTrigger value="mastered" className="text-xs px-2.5">已掌握</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="relative w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filter.search}
            onChange={(e) => onFilterChange({ search: e.target.value })}
            placeholder="搜索题干、考点、笔记..."
            className="h-8 ps-8 text-xs"
          />
        </div>

        <Select value={filter.module} onValueChange={(v) => onFilterChange({ module: v })}>
          <SelectTrigger className="h-8 w-[132px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">全部模块</SelectItem>
            {moduleOptions.map((m) => (
              <SelectItem key={m} value={m}>{m}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={filter.reason} onValueChange={(v) => onFilterChange({ reason: v })}>
          <SelectTrigger className="h-8 w-[124px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">全部错因</SelectItem>
            {ERROR_REASON_PRESETS.map((r) => (
              <SelectItem key={r} value={r}>{r}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {examTitles.length > 0 && (
          <Select value={filter.exam} onValueChange={(v) => onFilterChange({ exam: v })}>
            <SelectTrigger className="h-8 w-[160px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">全部试卷</SelectItem>
              {examTitles.map((t) => (
                <SelectItem key={t} value={t}>{t}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* Master-Detail Split */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[348px_minmax(0,1fr)]">
        {/* Left List */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5 shrink-0">
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <Checkbox
                checked={filtered.length > 0 && filtered.every((q) => checkedIds.has(q.id))}
                onCheckedChange={(chk) => {
                  if (chk) setCheckedIds(new Set(filtered.map((q) => q.id)));
                  else setCheckedIds(new Set());
                }}
              />
              全选当前 ({filtered.length})
            </label>
            <span className="text-[11px] text-muted-foreground">点击条目复盘</span>
          </div>

          <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto p-2.5">
            {!filtered.length ? (
              <div className="m-auto py-12 text-center text-xs text-muted-foreground">
                暂无匹配的错题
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
                    className={cn(
                      "flex flex-col gap-2 rounded-lg border p-3 transition-colors cursor-pointer",
                      isSel
                        ? "border-primary bg-accent/65"
                        : "border-border bg-background hover:bg-muted/50",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={checkedIds.has(q.id)}
                          onCheckedChange={() => toggleCheck(q.id)}
                        />
                        <Badge variant="secondary" className="text-[11px] px-1.5 py-0">
                          {q.module || "未分类"}
                        </Badge>
                        <Badge
                          variant={lvl === 0 ? "destructive" : lvl === 3 ? "default" : "outline"}
                          className="text-[11px] px-1.5 py-0"
                        >
                          {meta.label}
                        </Badge>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePatch(q.id, { starred: !q.starred });
                        }}
                        className="text-muted-foreground hover:text-amber-500 cursor-pointer"
                      >
                        <Star className={cn("size-3.5", q.starred && "fill-amber-500 text-amber-500")} />
                      </button>
                    </div>
                    <div className="line-clamp-2 text-xs text-foreground leading-relaxed">
                      {q.stemText || "（截图题目，点击查看详情）"}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                      <span>
                        {q.yourKey ? `错选 ${q.yourKey} → ` : ""}正解{" "}
                        <b className="text-foreground">{q.correctKey || "-"}</b>
                        {q.accuracy ? ` · ${q.accuracy}` : ""}
                      </span>
                      <span>{formatDueLabel(q.nextReviewAt, lvl)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Right Detail */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          {!activeItem ? (
            <div className="m-auto p-8 text-center text-sm text-muted-foreground">
              选择左侧错题开始深度复盘
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5 shrink-0">
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                  <span className="text-sm font-semibold">第 {activeItem.num || "-"} 题</span>
                  <Select
                    value={activeItem.module}
                    onValueChange={(v) =>
                      handlePatch(activeItem.id, { module: v }, `已归类至「${v}」`)
                    }
                  >
                    <SelectTrigger className="h-7 w-auto gap-1.5 px-2.5 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {moduleOptions.map((m) => (
                        <SelectItem key={m} value={m}>{m}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <span className="truncate text-xs text-muted-foreground max-w-[240px]">
                    {activeItem.examTitle}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => handlePatch(activeItem.id, { starred: !activeItem.starred })}
                  >
                    <Star className={cn("size-3.5", activeItem.starred && "fill-amber-500 text-amber-500")} />
                    {activeItem.starred ? "已星标" : "星标"}
                  </Button>
                  <Button
                    variant={draftOpen ? "default" : "outline"}
                    size="sm"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setDraftOpen((v) => !v)}
                  >
                    <PenTool className="size-3.5" /> 草稿纸
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => onStartReview([activeItem], 0)}
                  >
                    <Target className="size-3.5" /> 重做
                  </Button>
                  {activeItem.examUrl && (
                    <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" asChild>
                      <a href={activeItem.examUrl} target="_blank" rel="noreferrer">
                        <ExternalLink className="size-3.5" /> 原卷
                      </a>
                    </Button>
                  )}
                  <Button
                    variant="destructive"
                    size="icon"
                    className="size-7"
                    onClick={() => setDeleteTargetIds([activeItem.id])}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>

              <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
                {activeItem.materialHtml && (
                  <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/35 p-4">
                    <div className="text-xs font-medium text-muted-foreground">背景材料（点击图表放大）</div>
                    <div className="max-h-72 overflow-y-auto pe-1">
                      <RichMaterial html={activeItem.materialHtml} onZoomImage={onZoomImage} />
                    </div>
                  </div>
                )}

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

                {/* Answer & Stats Strip below Question */}
                <div className="grid grid-cols-5 gap-2 rounded-lg border border-border bg-muted/45 p-3 text-center">
                  <div>
                    <div className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                      {activeItem.correctKey || "-"}
                    </div>
                    <div className="text-[11px] text-muted-foreground">正确答案</div>
                  </div>
                  <div>
                    <div className="text-base font-bold text-rose-600 dark:text-rose-400">
                      {activeItem.yourKey || "-"}
                    </div>
                    <div className="text-[11px] text-muted-foreground">原错选</div>
                  </div>
                  <div>
                    <div className="text-base font-bold tabular-nums">
                      {activeItem.accuracy || "-"}
                    </div>
                    <div className="text-[11px] text-muted-foreground">全站正确率</div>
                  </div>
                  <div>
                    <div className="text-base font-bold text-amber-600 dark:text-amber-400">
                      {activeItem.errorProne || "-"}
                    </div>
                    <div className="text-[11px] text-muted-foreground">易错项</div>
                  </div>
                  <div>
                    <div className="text-base font-bold tabular-nums">
                      {activeItem.reviewCount || 0} 次
                    </div>
                    <div className="text-[11px] text-muted-foreground">复习次数</div>
                  </div>
                </div>

                {/* Mastery + Error Reasons + Notes */}
                <div className="flex flex-col gap-4 rounded-lg border border-border bg-muted/35 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium">掌握度与艾宾浩斯排期</span>
                    <span className="text-xs text-muted-foreground">
                      {formatDueLabel(activeItem.nextReviewAt, mLevel)} · 收录于{" "}
                      {formatDateShort(activeItem.collectedAt)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted p-1 sm:grid-cols-4">
                    {MASTERY_META.map((m) => (
                      <button
                        key={m.level}
                        type="button"
                        onClick={() => {
                          const now = Date.now();
                          handlePatch(
                            activeItem.id,
                            {
                              mastery: m.level,
                              reviewCount: (activeItem.reviewCount || 0) + 1,
                              lastReviewedAt: now,
                              nextReviewAt: calcNextReviewAt(m.level, now),
                            },
                            `已更新掌握度：${m.label}`,
                          );
                        }}
                        className={cn(
                          "h-8 rounded-md text-xs font-medium transition-colors cursor-pointer",
                          mLevel === m.level
                            ? "bg-background text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {m.label} ({m.nextDays}天)
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-medium">根源错因</span>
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
                            className="cursor-pointer"
                          >
                            <Badge variant={has ? "destructive" : "outline"}>
                              {has ? `✓ ${r}` : r}
                            </Badge>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium">我的复盘笔记</span>
                      <span className="text-[11px] text-muted-foreground">{noteStatus}</span>
                    </div>
                    <Textarea
                      value={noteDraft}
                      onChange={(e) => {
                        setNoteDraft(e.target.value);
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
                    <span className="text-sm font-semibold">题目解析</span>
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
                  <RichAnalysis
                    question={activeItem}
                    smartAnalysis={smartAnalysis}
                    activeBlank={activeBlank}
                    onZoomImage={onZoomImage}
                  />
                </div>

                {(activeItem.keypoint || activeItem.source) && (
                  <div className="flex flex-wrap gap-2">
                    {activeItem.keypoint && <Badge variant="secondary">考点：{activeItem.keypoint}</Badge>}
                    {activeItem.source && <Badge variant="outline">来源：{activeItem.source}</Badge>}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      <AlertDialog
        open={Boolean(deleteTargetIds?.length)}
        onOpenChange={(open) => {
          if (!open) setDeleteTargetIds(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除错题</AlertDialogTitle>
            <AlertDialogDescription>
              将永久删除选中的 {deleteTargetIds?.length || 0} 道错题及其复盘笔记，此操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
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
              }}
            >
              确认删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ScratchpadOverlay
        open={draftOpen}
        onClose={() => setDraftOpen(false)}
        draftKey={activeItem ? `book_${activeItem.id}` : "book_global"}
      />
    </div>
  );
}
