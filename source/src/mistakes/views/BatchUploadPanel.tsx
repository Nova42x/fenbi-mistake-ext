import { useEffect, useRef, useState } from "react";
import {
  RiArrowDownSLine,
  RiArrowUpSLine,
  RiCheckLine,
  RiCloseLine,
  RiDeleteBinLine,
  RiFileTextLine,
  RiImageAddLine,
  RiMagicLine,
  RiRefreshLine,
  RiSaveLine,
  RiStopCircleLine,
} from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { Counter } from "@/components/base/badges/counter";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import { ProgressBar } from "@/components/base/progress/progress";
import { Select, SelectItem } from "@/components/base/select/select";
import { Textarea } from "@/components/base/textarea/textarea";
import { toast } from "@/components/base/toast/toast";
import { notifyBadge, upsertMistakes } from "@/lib/db";
import { MODULES, buildQuestionId, escapeHtml } from "@/lib/shared";
import {
  isAiConfigReady,
  recognizeImagesWithAI,
  splitMultiQuestionText,
  type AiVisionConfig,
} from "@/lib/smart-recognize";
import type { MistakeRecord, QuestionOption } from "@/lib/types";
import { cx } from "@/utils/cx";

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

  // Receive global Ctrl+V screenshots directly into batch queue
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
    toast.success(`已离线拆分为 ${parsed.length} 道错题卡片，核对后可一键入库`);
  };

  const patchItem = (localId: string, patch: Partial<BatchItem>) => {
    setItems((prev) => prev.map((it) => (it.localId === localId ? { ...it, ...patch } : it)));
  };

  const recognizeOne = async (target: BatchItem) => {
    if (!target.image) return;
    if (!isAiConfigReady(aiCfg)) {
      onOpenAiConfig();
      toast.info("请先配置 AI 视觉接口（如 Cloudflare Workers AI）");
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
    const concurrency = 2;

    const worker = async () => {
      while (!abortRef.current) {
        const idx = cursor++;
        if (idx >= queue.length) break;
        await recognizeOne(queue[idx]);
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
    setRunningBatch(false);
    if (abortRef.current) {
      toast.info("已停止批量识别");
    } else {
      toast.success(`批量 AI 视觉识别完成（共处理 ${queue.length} 题）`);
    }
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
    } catch (err) {
      toast.error(`批量保存失败：${err instanceof Error ? err.message : String(err)}`);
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
      {/* Batch Upload Dropzone + Multi-Text Trigger */}
      <section className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Input
            label="统一默认试卷 / 来源名称"
            value={defaultExamTitle}
            onChange={setDefaultExamTitle}
            placeholder="例如：2027 省考判断推理刷题集"
          />
          <Select
            label="默认所属模块（AI 识别后会自动覆盖）"
            selectedKey={defaultModule}
            onSelectionChange={(k) => setDefaultModule(String(k))}
          >
            {MODULES.map((m) => (
              <SelectItem key={m} id={m}>
                {m}
              </SelectItem>
            ))}
          </Select>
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
          className={cx(
            "flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors cursor-pointer",
            isDragging
              ? "border-accent-500 bg-accent-50/50 dark:bg-accent-950/30"
              : "border-separator-border bg-background-secondary-default/55 hover:border-border-button-hover hover:bg-background-secondary-default",
          )}
        >
          <div className="flex size-11 items-center justify-center rounded-xl bg-background-primary-default text-accent-500 shadow-xs">
            <RiImageAddLine className="size-6" />
          </div>
          <div className="text-body-semibold text-text-primary">
            拖拽多张题目截图至此、点击批量选图，或连续按 Ctrl+V 逐张加入队列
          </div>
          <div className="text-caption-1-regular text-text-tertiary">
            每张图片生成 1 道独立错题卡片 · 支持一次性上传 20~50 张截图并发 AI 视觉识别并一键入库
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
          <Button
            variant="secondary"
            size="small"
            leadingIcon={RiFileTextLine}
            onClick={() => setTextModalOpen((v) => !v)}
          >
            批量粘贴多题文本（离线切分）
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {runningBatch ? (
              <Button
                variant="danger"
                size="small"
                leadingIcon={RiStopCircleLine}
                onClick={() => {
                  abortRef.current = true;
                }}
              >
                停止识别
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="small"
                leadingIcon={RiMagicLine}
                disabled={pendingImgCount === 0}
                onClick={runBatchRecognize}
              >
                批量 AI 识别 ({pendingImgCount})
              </Button>
            )}
            <Button
              variant="primary"
              size="small"
              leadingIcon={RiSaveLine}
              disabled={selectedCount === 0 || savingBatch || runningBatch}
              onClick={handleBatchSave}
            >
              {savingBatch ? "正在入库..." : `一键批量入库 (${selectedCount} 题)`}
            </Button>
          </div>
        </div>

        {textModalOpen && (
          <div className="flex flex-col gap-2.5 rounded-2xl border border-separator-border bg-background-secondary-default/75 p-4">
            <div className="flex items-center justify-between">
              <span className="text-body-2-semibold text-text-primary">
                粘贴多道题目（支持按题号 `1.` `2.` 或 `---` 自动切分）
              </span>
              <Button variant="ghost" size="xs" onClick={() => setTextModalOpen(false)}>
                收起
              </Button>
            </div>
            <Textarea
              aria-label="批量多题文本"
              rows={5}
              value={multiRawText}
              onChange={setMultiRawText}
              placeholder={"1. 第一道题干...\nA. ...\nB. ...\n正确答案：A\n\n2. 第二道题干...\nA. ...\nB. ...\n正确答案：C"}
            />
            <div className="flex justify-end">
              <Button
                variant="primary"
                size="small"
                leadingIcon={RiMagicLine}
                disabled={!multiRawText.trim()}
                onClick={handleImportMultiText}
              >
                切分并加入批量队列
              </Button>
            </div>
          </div>
        )}

        {runningBatch && (
          <ProgressBar
            label={`正在并发 AI 视觉识别队列：已完成 ${doneCount + errCount} / ${items.length}（成功 ${doneCount}，失败 ${errCount}）`}
            value={progressPct}
            size="sm"
          />
        )}
      </section>

      {/* Queue List */}
      {items.length > 0 && (
        <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
            <div className="flex items-center gap-2.5">
              <Checkbox
                size="sm"
                isSelected={items.length > 0 && items.every((x) => x.selected)}
                onChange={(sel) => setItems((prev) => prev.map((x) => ({ ...x, selected: sel })))}
              >
                全选队列
              </Checkbox>
              <Counter color="primary">{selectedCount} / {items.length}</Counter>
              {doneCount > 0 && (
                <Chip color="lime" variant="caption">
                  已识别 {doneCount}
                </Chip>
              )}
              {errCount > 0 && (
                <Chip color="rose" variant="caption">
                  失败 {errCount}
                </Chip>
              )}
            </div>
            <Button
              variant="ghost"
              size="xs"
              leadingIcon={RiDeleteBinLine}
              disabled={runningBatch}
              onClick={() => setItems([])}
            >
              清空队列
            </Button>
          </div>

          <div className="flex flex-col gap-3">
            {items.map((item, idx) => (
              <div
                key={item.localId}
                className={cx(
                  "flex flex-col gap-3 rounded-2xl border p-3.5 transition-colors",
                  item.selected
                    ? "border-separator-border bg-background-secondary-default/45"
                    : "border-separator-border/60 bg-background-secondary-default/20 opacity-60",
                )}
              >
                <div className="flex flex-wrap items-start gap-3">
                  <div className="pt-1">
                    <Checkbox
                      size="sm"
                      aria-label={`选择第 ${idx + 1} 项`}
                      isSelected={item.selected}
                      onChange={(sel) => patchItem(item.localId, { selected: sel })}
                    />
                  </div>

                  {item.image && (
                    <img
                      src={item.image}
                      alt={item.name}
                      onClick={() => onZoomImage?.(item.image!)}
                      className="h-16 w-24 shrink-0 rounded-xl border border-separator-border bg-white object-cover cursor-zoom-in"
                    />
                  )}

                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-body-2-semibold text-text-primary">
                          #{idx + 1} {item.name}
                        </span>
                        {item.status === "idle" && (
                          <Chip color="soft" variant="caption">
                            待识别
                          </Chip>
                        )}
                        {item.status === "running" && (
                          <Chip color="blue" variant="caption">
                            AI 识别中...
                          </Chip>
                        )}
                        {item.status === "done" && (
                          <Chip color="lime" variant="caption">
                            ✓ 已识别
                          </Chip>
                        )}
                        {item.status === "error" && (
                          <Chip color="rose" variant="caption">
                            识别失败
                          </Chip>
                        )}
                        {item.keypoint && (
                          <Chip color="blue" variant="caption">
                            {item.keypoint}
                          </Chip>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        {item.image && (
                          <Button
                            variant="ghost"
                            size="xs"
                            leadingIcon={RiRefreshLine}
                            disabled={runningBatch || item.status === "running"}
                            onClick={() => void recognizeOne(item)}
                          >
                            {item.status === "done" ? "重识" : "识别"}
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="xs"
                          leadingIcon={item.expanded ? RiArrowUpSLine : RiArrowDownSLine}
                          onClick={() => patchItem(item.localId, { expanded: !item.expanded })}
                        >
                          {item.expanded ? "收起" : "编辑"}
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          iconOnly
                          leadingIcon={RiCloseLine}
                          aria-label="移除该项"
                          disabled={runningBatch}
                          onClick={() =>
                            setItems((prev) => prev.filter((x) => x.localId !== item.localId))
                          }
                        />
                      </div>
                    </div>

                    {item.errorMsg && (
                      <div className="rounded-xl bg-status-rose-background px-2.5 py-1 text-caption-1-medium text-status-rose-text">
                        {item.errorMsg}
                      </div>
                    )}

                    {/* Compact inline summary & quick selectors */}
                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        aria-label="所属模块"
                        size="sm"
                        selectedKey={item.module}
                        onSelectionChange={(k) => patchItem(item.localId, { module: String(k) })}
                      >
                        {MODULES.map((m) => (
                          <SelectItem key={m} id={m}>
                            {m}
                          </SelectItem>
                        ))}
                      </Select>

                      <div className="inline-flex items-center gap-1 rounded-lg border border-separator-border bg-background-primary-default px-2 py-1 text-caption-1-medium">
                        <span className="text-text-tertiary">正解</span>
                        {["A", "B", "C", "D"].map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => patchItem(item.localId, { correctKey: k })}
                            className={cx(
                              "size-5 rounded text-caption-2-semibold cursor-pointer",
                              item.correctKey === k
                                ? "bg-emerald-600 text-white"
                                : "text-text-secondary hover:bg-background-secondary-default",
                            )}
                          >
                            {k}
                          </button>
                        ))}
                      </div>

                      <div className="inline-flex items-center gap-1 rounded-lg border border-separator-border bg-background-primary-default px-2 py-1 text-caption-1-medium">
                        <span className="text-text-tertiary">错选</span>
                        {["A", "B", "C", "D", "NONE"].map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => patchItem(item.localId, { yourKey: k })}
                            className={cx(
                              "h-5 min-w-5 px-1 rounded text-caption-2-semibold cursor-pointer",
                              item.yourKey === k
                                ? "bg-rose-600 text-white"
                                : "text-text-secondary hover:bg-background-secondary-default",
                            )}
                          >
                            {k === "NONE" ? "无" : k}
                          </button>
                        ))}
                      </div>

                      {item.stemText && !item.expanded && (
                        <span className="flex-1 truncate text-caption-1-regular text-text-secondary">
                          {item.stemText}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Expanded Editor */}
                {item.expanded && (
                  <div className="flex flex-col gap-3 border-t border-separator-border pt-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Input
                        label="试卷 / 来源"
                        size="small"
                        value={item.examTitle}
                        onChange={(v) => patchItem(item.localId, { examTitle: v })}
                      />
                      <Input
                        label="细分考点"
                        size="small"
                        value={item.keypoint}
                        onChange={(v) => patchItem(item.localId, { keypoint: v })}
                      />
                    </div>
                    <Textarea
                      label="题干"
                      size="small"
                      rows={2}
                      value={item.stemText}
                      onChange={(v) => patchItem(item.localId, { stemText: v })}
                    />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <Input size="small" placeholder="选项 A" value={item.optA} onChange={(v) => patchItem(item.localId, { optA: v })} />
                      <Input size="small" placeholder="选项 B" value={item.optB} onChange={(v) => patchItem(item.localId, { optB: v })} />
                      <Input size="small" placeholder="选项 C" value={item.optC} onChange={(v) => patchItem(item.localId, { optC: v })} />
                      <Input size="small" placeholder="选项 D" value={item.optD} onChange={(v) => patchItem(item.localId, { optD: v })} />
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Textarea
                        label="解析"
                        size="small"
                        rows={2}
                        value={item.analysisText}
                        onChange={(v) => patchItem(item.localId, { analysisText: v })}
                      />
                      <Textarea
                        label="我的笔记"
                        size="small"
                        rows={2}
                        value={item.userNote}
                        onChange={(v) => patchItem(item.localId, { userNote: v })}
                      />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-separator-border pt-3">
            <span className="inline-flex items-center gap-1.5 text-caption-1-medium text-text-secondary">
              <RiCheckLine className="size-4 text-accent-500" />
              未识别的纯截图也可直接一键入库，系统会自动保留原图
            </span>
            <Button
              variant="primary"
              leadingIcon={RiSaveLine}
              disabled={selectedCount === 0 || savingBatch || runningBatch}
              onClick={handleBatchSave}
            >
              {savingBatch ? "正在批量保存..." : `一键批量入库 (${selectedCount} 题)`}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
