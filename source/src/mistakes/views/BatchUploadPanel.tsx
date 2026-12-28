import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  ImagePlus,
  Loader2,
  RefreshCw,
  Save,
  StopCircle,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { notifyBadge, upsertMistakes } from "@/lib/db";
import { MODULES, buildQuestionId, escapeHtml } from "@/lib/shared";
import {
  isAiConfigReady,
  recognizeImagesWithAI,
  splitMultiQuestionText,
  type AiVisionConfig,
} from "@/lib/smart-recognize";
import type { MistakeRecord, QuestionOption } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface BatchItem {
  localId: string;
  name: string;
  image?: string;
  selected: boolean;
  expanded: boolean;
  status: "idle" | "running" | "done" | "error";
  errorMsg?: string;
  module: string;
  examTitle: string;
  keypoint: string;
  stemText: string;
  optA: string;
  optB: string;
  optC: string;
  optD: string;
  correctKey: string;
  yourKey: string;
  analysisText: string;
  userNote: string;
  reasons: string[];
}

interface BatchUploadPanelProps {
  aiCfg: AiVisionConfig;
  pendingImages: string[];
  onConsumePendingImages: () => void;
  onOpenAiConfig: () => void;
  onSaved: () => Promise<void>;
  onZoomImage?: (src: string) => void;
}

let seq = 1;
function makeId() {
  return `batch_${Date.now().toString(36)}_${seq++}`;
}

export function BatchUploadPanel({
  aiCfg,
  pendingImages,
  onConsumePendingImages,
  onOpenAiConfig,
  onSaved,
  onZoomImage,
}: BatchUploadPanelProps) {
  const [items, setItems] = useState<BatchItem[]>([]);
  const [defaultExamTitle, setDefaultExamTitle] = useState("批量录入 / 专项练习");
  const [defaultModule, setDefaultModule] = useState<string>("言语理解与表达");
  const [isDragging, setIsDragging] = useState(false);
  const [runningBatch, setRunningBatch] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);
  const [textModalOpen, setTextModalOpen] = useState(false);
  const [multiRawText, setMultiRawText] = useState("");

  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    if (pendingImages.length > 0) {
      const incoming = [...pendingImages];
      onConsumePendingImages();
      setItems((prev) => [
        ...prev,
        ...incoming.map((img, i) => ({
          localId: makeId(),
          name: `剪贴板截图 #${prev.length + i + 1}`,
          image: img,
          selected: true,
          expanded: false,
          status: "idle" as const,
          module: defaultModule,
          examTitle: defaultExamTitle,
          keypoint: "",
          stemText: "",
          optA: "",
          optB: "",
          optC: "",
          optD: "",
          correctKey: "A",
          yourKey: "NONE",
          analysisText: "",
          userNote: "",
          reasons: [],
        })),
      ]);
      toast.info(`已加入批量队列（+${incoming.length} 张截图）`);
    }
  }, [pendingImages, onConsumePendingImages, defaultModule, defaultExamTitle]);

  const addImageFiles = (files: FileList | File[]) => {
    const arr = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (!arr.length) return;
    Promise.all(
      arr.map(
        (file) =>
          new Promise<{ name: string; dataUrl: string } | null>((resolve) => {
            const reader = new FileReader();
            reader.onload = () =>
              resolve(
                typeof reader.result === "string"
                  ? { name: file.name, dataUrl: reader.result }
                  : null,
              );
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(file);
          }),
      ),
    ).then((loaded) => {
      const valid = loaded.filter((x): x is { name: string; dataUrl: string } => Boolean(x));
      if (!valid.length) return;
      setItems((prev) => [
        ...prev,
        ...valid.map((v) => ({
          localId: makeId(),
          name: v.name,
          image: v.dataUrl,
          selected: true,
          expanded: false,
          status: "idle" as const,
          module: defaultModule,
          examTitle: defaultExamTitle,
          keypoint: "",
          stemText: "",
          optA: "",
          optB: "",
          optC: "",
          optD: "",
          correctKey: "A",
          yourKey: "NONE",
          analysisText: "",
          userNote: "",
          reasons: [],
        })),
      ]);
      toast.success(`已添加 ${valid.length} 张错题截图到批量队列`);
    });
  };

  const handleImportMultiText = () => {
    const parsed = splitMultiQuestionText(multiRawText);
    if (!parsed.length) {
      toast.error("未切分出有效题目，请按题号（如 1. 2.）或 --- 分隔");
      return;
    }
    setItems((prev) => [
      ...prev,
      ...parsed.map((r, i) => ({
        localId: makeId(),
        name: `文本识别题 #${prev.length + i + 1}`,
        selected: true,
        expanded: false,
        status: "done" as const,
        module: r.module || defaultModule,
        examTitle: r.examTitle || defaultExamTitle,
        keypoint: r.keypoint || "",
        stemText: r.stemText || "",
        optA: r.options?.A || "",
        optB: r.options?.B || "",
        optC: r.options?.C || "",
        optD: r.options?.D || "",
        correctKey: r.correctKey || "A",
        yourKey: r.yourKey || "NONE",
        analysisText: r.analysisText || "",
        userNote: "",
        reasons: r.suggestedReasons || [],
      })),
    ]);
    setMultiRawText("");
    setTextModalOpen(false);
    toast.success(`已离线拆分为 ${parsed.length} 道错题卡片`);
  };

  const patchItem = (localId: string, patch: Partial<BatchItem>) => {
    setItems((prev) => prev.map((it) => (it.localId === localId ? { ...it, ...patch } : it)));
  };

  const recognizeOne = async (target: BatchItem) => {
    if (!target.image) return;
    if (!isAiConfigReady(aiCfg)) {
      onOpenAiConfig();
      toast.info("请先配置 AI 视觉接口");
      return;
    }
    patchItem(target.localId, { status: "running", errorMsg: undefined });
    try {
      const res = await recognizeImagesWithAI([target.image], aiCfg);
      patchItem(target.localId, {
        status: "done",
        module: res.module || target.module,
        examTitle: res.examTitle || target.examTitle,
        keypoint: res.keypoint || target.keypoint,
        stemText: res.stemText || target.stemText,
        optA: res.options?.A || target.optA,
        optB: res.options?.B || target.optB,
        optC: res.options?.C || target.optC,
        optD: res.options?.D || target.optD,
        correctKey: res.correctKey || target.correctKey,
        yourKey: res.yourKey || target.yourKey,
        analysisText: res.analysisText || target.analysisText,
        reasons: res.suggestedReasons?.length ? res.suggestedReasons : target.reasons,
      });
    } catch (err) {
      patchItem(target.localId, {
        status: "error",
        errorMsg: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const runBatchRecognize = async () => {
    if (!isAiConfigReady(aiCfg)) {
      onOpenAiConfig();
      toast.info("请先配置 AI 视觉接口后再执行批量识别");
      return;
    }
    const queue = itemsRef.current.filter(
      (it) => it.selected && it.image && (it.status === "idle" || it.status === "error"),
    );
    if (!queue.length) {
      toast.info("没有待识别的截图题目");
      return;
    }
    abortRef.current = false;
    setRunningBatch(true);
    let cursor = 0;
    const worker = async () => {
      while (!abortRef.current) {
        const idx = cursor++;
        if (idx >= queue.length) break;
        await recognizeOne(queue[idx]);
      }
    };
    await Promise.all(Array.from({ length: Math.min(2, queue.length) }, worker));
    setRunningBatch(false);
    toast[abortRef.current ? "info" : "success"](
      abortRef.current ? "已停止批量识别" : `批量 AI 视觉识别完成（共 ${queue.length} 题）`,
    );
  };

  const handleBatchSave = async () => {
    const selected = items.filter((it) => it.selected && (it.stemText.trim() || it.image));
    if (!selected.length) {
      toast.error("请至少勾选 1 道有效错题");
      return;
    }
    setSavingBatch(true);
    try {
      const records: Partial<MistakeRecord>[] = selected.map((it) => {
        const optMap: [string, string][] = [
          ["A", it.optA.trim()],
          ["B", it.optB.trim()],
          ["C", it.optC.trim()],
          ["D", it.optD.trim()],
        ];
        const options: QuestionOption[] = optMap
          .filter(([, text]) => text)
          .map(([key, text]) => ({
            key,
            text,
            html: escapeHtml(text),
            isCorrect: key === it.correctKey,
            isWrong: it.yourKey !== "NONE" && key === it.yourKey && key !== it.correctKey,
          }));
        const imgHtml = it.image ? `<p><img src="${it.image}" alt="错题截图" /></p>` : "";
        const stemHtml = `${it.stemText.trim() ? `<p>${escapeHtml(it.stemText.trim()).replace(/\n/g, "<br/>")}</p>` : ""}${imgHtml}`;
        const rec: Partial<MistakeRecord> = {
          examTitle: it.examTitle.trim() || defaultExamTitle.trim() || "批量录入 / 专项练习",
          module: it.module || defaultModule,
          type: "单选题",
          status: "wrong",
          stemText: it.stemText.trim() || `（截图错题 · ${it.name}）`,
          stemHtml,
          options,
          correctKey: it.correctKey,
          yourKey: it.yourKey === "NONE" ? "" : it.yourKey,
          keypoint: it.keypoint.trim(),
          analysisRawText: it.analysisText.trim(),
          analysisRawHtml: escapeHtml(it.analysisText.trim()).replace(/\n/g, "<br/>"),
          userNote: it.userNote.trim(),
          errorReasons: it.reasons,
          images: it.image ? [it.image] : [],
        };
        rec.id = buildQuestionId(rec);
        return rec;
      });
      const res = await upsertMistakes(records);
      notifyBadge();
      await onSaved();
      toast.success(`批量入库完成：新增 ${res.added} 题，更新 ${res.updated} 题（库共 ${res.total} 题）`);
      setItems((prev) => prev.filter((it) => !it.selected));
    } finally {
      setSavingBatch(false);
    }
  };

  const selectedCount = items.filter((x) => x.selected).length;
  const doneCount = items.filter((x) => x.status === "done").length;
  const errCount = items.filter((x) => x.status === "error").length;
  const pendingImgCount = items.filter(
    (x) => x.selected && x.image && (x.status === "idle" || x.status === "error"),
  ).length;
  const progressPct = items.length ? Math.round(((doneCount + errCount) / items.length) * 100) : 0;

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardContent className="flex flex-col gap-4 p-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label>统一默认试卷 / 来源名称</Label>
              <Input value={defaultExamTitle} onChange={(e) => setDefaultExamTitle(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>默认所属模块（AI 识别后自动覆盖）</Label>
              <Select value={defaultModule} onValueChange={setDefaultModule}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {MODULES.map((m) => (
                    <SelectItem key={m} value={m}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              addImageFiles(e.dataTransfer.files);
            }}
            onClick={() => fileRef.current?.click()}
            className={cn(
              "flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-6 py-8 text-center transition-colors cursor-pointer",
              isDragging ? "border-primary bg-muted" : "border-border bg-muted/30 hover:bg-muted/60",
            )}
          >
            <ImagePlus className="size-6 text-muted-foreground" />
            <div className="text-sm font-medium">
              拖拽多张题目截图至此、点击批量选图，或连续按 Ctrl+V 逐张加入队列
            </div>
            <div className="text-xs text-muted-foreground">
              每张图片生成 1 道错题卡片 · 支持批量并发 AI 视觉识别与一键入库
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) addImageFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="outline" size="sm" onClick={() => setTextModalOpen((v) => !v)}>
              <FileText className="size-3.5" /> 批量粘贴多题文本（离线切分）
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              {runningBatch ? (
                <Button variant="destructive" size="sm" onClick={() => { abortRef.current = true; }}>
                  <StopCircle className="size-3.5" /> 停止识别
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pendingImgCount === 0}
                  onClick={runBatchRecognize}
                >
                  <Wand2 className="size-3.5" /> 批量 AI 识别 ({pendingImgCount})
                </Button>
              )}
              <Button
                size="sm"
                disabled={selectedCount === 0 || savingBatch || runningBatch}
                onClick={handleBatchSave}
              >
                {savingBatch ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                {savingBatch ? "正在入库..." : `一键批量入库 (${selectedCount} 题)`}
              </Button>
            </div>
          </div>

          {textModalOpen && (
            <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-muted/45 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">粘贴多道题目（按题号 `1.` `2.` 或 `---` 自动切分）</span>
                <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setTextModalOpen(false)}>收起</Button>
              </div>
              <Textarea
                rows={5}
                value={multiRawText}
                onChange={(e) => setMultiRawText(e.target.value)}
                placeholder={"1. 第一道题干...\nA. ...\nB. ...\n正确答案：A\n\n2. 第二道题干..."}
              />
              <div className="flex justify-end">
                <Button size="sm" disabled={!multiRawText.trim()} onClick={handleImportMultiText}>
                  <Wand2 className="size-3.5" /> 切分并加入批量队列
                </Button>
              </div>
            </div>
          )}

          {runningBatch && (
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>正在并发 AI 视觉识别队列...</span>
                <span className="tabular-nums">{doneCount + errCount} / {items.length}</span>
              </div>
              <Progress value={progressPct} className="h-1.5" />
            </div>
          )}
        </CardContent>
      </Card>

      {items.length > 0 && (
        <Card>
          <CardContent className="flex flex-col gap-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <Checkbox
                    checked={items.length > 0 && items.every((x) => x.selected)}
                    onCheckedChange={(sel) =>
                      setItems((prev) => prev.map((x) => ({ ...x, selected: Boolean(sel) })))
                    }
                  />
                  全选队列
                </label>
                <Badge>{selectedCount} / {items.length}</Badge>
                {doneCount > 0 && <Badge variant="secondary">已识别 {doneCount}</Badge>}
                {errCount > 0 && <Badge variant="destructive">失败 {errCount}</Badge>}
              </div>
              <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={runningBatch} onClick={() => setItems([])}>
                <Trash2 className="size-3.5" /> 清空队列
              </Button>
            </div>

            <div className="flex flex-col gap-2.5">
              {items.map((item, idx) => (
                <div
                  key={item.localId}
                  className={cn(
                    "flex flex-col gap-3 rounded-lg border border-border p-3 transition-colors",
                    item.selected ? "bg-background" : "bg-muted/30 opacity-60",
                  )}
                >
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="pt-1">
                      <Checkbox
                        checked={item.selected}
                        onCheckedChange={(sel) => patchItem(item.localId, { selected: Boolean(sel) })}
                      />
                    </div>
                    {item.image && (
                      <img
                        src={item.image}
                        alt={item.name}
                        onClick={() => onZoomImage?.(item.image!)}
                        className="h-16 w-24 shrink-0 rounded-md border border-border bg-white object-cover cursor-zoom-in"
                      />
                    )}
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold">#{idx + 1} {item.name}</span>
                          {item.status === "idle" && <Badge variant="outline" className="text-[11px]">待识别</Badge>}
                          {item.status === "running" && <Badge variant="secondary" className="text-[11px]">识别中...</Badge>}
                          {item.status === "done" && <Badge className="text-[11px]">✓ 已识别</Badge>}
                          {item.status === "error" && <Badge variant="destructive" className="text-[11px]">失败</Badge>}
                          {item.keypoint && <Badge variant="secondary" className="text-[11px]">{item.keypoint}</Badge>}
                        </div>
                        <div className="flex items-center gap-1">
                          {item.image && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              disabled={runningBatch || item.status === "running"}
                              onClick={() => void recognizeOne(item)}
                            >
                              <RefreshCw className="size-3" /> {item.status === "done" ? "重识" : "识别"}
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => patchItem(item.localId, { expanded: !item.expanded })}
                          >
                            {item.expanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                            {item.expanded ? "收起" : "编辑"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            disabled={runningBatch}
                            onClick={() => setItems((prev) => prev.filter((x) => x.localId !== item.localId))}
                          >
                            <X className="size-3.5" />
                          </Button>
                        </div>
                      </div>

                      {item.errorMsg && (
                        <div className="rounded-md bg-destructive/10 px-2.5 py-1 text-xs text-destructive">
                          {item.errorMsg}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <Select value={item.module} onValueChange={(v) => patchItem(item.localId, { module: v })}>
                          <SelectTrigger className="h-7 w-auto gap-1.5 px-2.5 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {MODULES.map((m) => (
                              <SelectItem key={m} value={m}>{m}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        <div className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs">
                          <span className="text-muted-foreground">正解</span>
                          {["A", "B", "C", "D"].map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => patchItem(item.localId, { correctKey: k })}
                              className={cn(
                                "size-5 rounded text-[11px] font-semibold cursor-pointer",
                                item.correctKey === k ? "bg-emerald-600 text-white" : "text-muted-foreground hover:bg-accent",
                              )}
                            >
                              {k}
                            </button>
                          ))}
                        </div>

                        <div className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs">
                          <span className="text-muted-foreground">错选</span>
                          {["A", "B", "C", "D", "NONE"].map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => patchItem(item.localId, { yourKey: k })}
                              className={cn(
                                "h-5 min-w-5 px-1 rounded text-[11px] font-semibold cursor-pointer",
                                item.yourKey === k ? "bg-rose-600 text-white" : "text-muted-foreground hover:bg-accent",
                              )}
                            >
                              {k === "NONE" ? "无" : k}
                            </button>
                          ))}
                        </div>

                        {item.stemText && !item.expanded && (
                          <span className="flex-1 truncate text-xs text-muted-foreground">{item.stemText}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {item.expanded && (
                    <div className="flex flex-col gap-3 border-t border-border pt-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Input placeholder="试卷来源" className="h-8 text-xs" value={item.examTitle} onChange={(e) => patchItem(item.localId, { examTitle: e.target.value })} />
                        <Input placeholder="细分考点" className="h-8 text-xs" value={item.keypoint} onChange={(e) => patchItem(item.localId, { keypoint: e.target.value })} />
                      </div>
                      <Textarea rows={2} className="text-xs" placeholder="题干" value={item.stemText} onChange={(e) => patchItem(item.localId, { stemText: e.target.value })} />
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Input placeholder="选项 A" className="h-8 text-xs" value={item.optA} onChange={(e) => patchItem(item.localId, { optA: e.target.value })} />
                        <Input placeholder="选项 B" className="h-8 text-xs" value={item.optB} onChange={(e) => patchItem(item.localId, { optB: e.target.value })} />
                        <Input placeholder="选项 C" className="h-8 text-xs" value={item.optC} onChange={(e) => patchItem(item.localId, { optC: e.target.value })} />
                        <Input placeholder="选项 D" className="h-8 text-xs" value={item.optD} onChange={(e) => patchItem(item.localId, { optD: e.target.value })} />
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Textarea rows={2} className="text-xs" placeholder="解析" value={item.analysisText} onChange={(e) => patchItem(item.localId, { analysisText: e.target.value })} />
                        <Textarea rows={2} className="text-xs" placeholder="我的笔记" value={item.userNote} onChange={(e) => patchItem(item.localId, { userNote: e.target.value })} />
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between border-t border-border pt-3">
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Check className="size-3.5" /> 未识别的纯截图也可直接一键入库并保留原图
              </span>
              <Button size="sm" disabled={selectedCount === 0 || savingBatch || runningBatch} onClick={handleBatchSave}>
                <Save className="size-3.5" /> {savingBatch ? "正在批量保存..." : `一键批量入库 (${selectedCount} 题)`}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
