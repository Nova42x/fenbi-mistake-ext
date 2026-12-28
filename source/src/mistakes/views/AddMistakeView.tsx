import { useCallback, useEffect, useRef, useState } from "react";
import {
  RiArrowGoBackLine,
  RiArrowLeftLine,
  RiCheckLine,
  RiCloseLine,
  RiFileTextLine,
  RiImageAddLine,
  RiMagicLine,
  RiSaveLine,
  RiSettings3Line,
  RiSparkling2Line,
} from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { StatusDot } from "@/components/base/badges/status-dot";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/base/modal/modal";
import { ProgressBar } from "@/components/base/progress/progress";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/base/segmented-control/segmented-control";
import { Select, SelectItem } from "@/components/base/select/select";
import { Switch } from "@/components/base/switch/switch";
import { Textarea } from "@/components/base/textarea/textarea";
import { toast } from "@/components/base/toast/toast";
import { notifyBadge, upsertMistakes } from "@/lib/db";
import { ERROR_REASON_PRESETS, MODULES, buildQuestionId, escapeHtml } from "@/lib/shared";
import {
  AI_PROVIDER_PRESETS,
  CLOUDFLARE_VISION_MODELS,
  buildCloudflareAiBaseUrl,
  isAiConfigReady,
  loadAiConfig,
  loadAiConfigAsync,
  parseRawQuestionText,
  recognizeImagesWithAI,
  saveAiConfig,
  testAiConnection,
  type AiPresetKey,
  type AiVisionConfig,
  type RecognizedQuestion,
} from "@/lib/smart-recognize";
import { BatchUploadPanel } from "./BatchUploadPanel";
import type { MistakeRecord, QuestionOption } from "@/lib/types";
import { cx } from "@/utils/cx";

interface AddMistakeViewProps {
  pendingImages: string[];
  onConsumePendingImages: () => void;
  onSaved: () => Promise<void>;
  onBack: () => void;
  onZoomImage?: (src: string) => void;
}

interface FormSnapshot {
  moduleName: string;
  examTitle: string;
  keypoint: string;
  correctKey: string;
  yourKey: string;
  stemText: string;
  optA: string;
  optB: string;
  optC: string;
  optD: string;
  analysisText: string;
  reasons: string[];
}

export function AddMistakeView({
  pendingImages,
  onConsumePendingImages,
  onSaved,
  onBack,
  onZoomImage,
}: AddMistakeViewProps) {
  const [entryMode, setEntryMode] = useState<"single" | "batch">("single");
  const [moduleName, setModuleName] = useState<string>("言语理解与表达");
  const [examTitle, setExamTitle] = useState("手动录入 / 专项练习");
  const [keypoint, setKeypoint] = useState("");
  const [correctKey, setCorrectKey] = useState("A");
  const [yourKey, setYourKey] = useState("B");
  const [stemText, setStemText] = useState("");
  const [optA, setOptA] = useState("");
  const [optB, setOptB] = useState("");
  const [optC, setOptC] = useState("");
  const [optD, setOptD] = useState("");
  const [analysisText, setAnalysisText] = useState("");
  const [userNote, setUserNote] = useState("");
  const [reasons, setReasons] = useState<string[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  // Smart Recognition State
  const [aiCfg, setAiCfg] = useState<AiVisionConfig>(loadAiConfig);
  const [cfgModalOpen, setCfgModalOpen] = useState(false);
  const [cfgDraft, setCfgDraft] = useState<AiVisionConfig>(loadAiConfig);
  const [testingConn, setTestingConn] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [lastResult, setLastResult] = useState<RecognizedQuestion | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<FormSnapshot | null>(null);
  const [textPanelOpen, setTextPanelOpen] = useState(false);
  const [rawPasteText, setRawPasteText] = useState("");

  const fileRef = useRef<HTMLInputElement>(null);
  const aiCfgRef = useRef(aiCfg);
  aiCfgRef.current = aiCfg;

  useEffect(() => {
    loadAiConfigAsync().then((loaded) => {
      setAiCfg(loaded);
      setCfgDraft(loaded);
    });
  }, []);

  const captureSnapshot = useCallback(
    (): FormSnapshot => ({
      moduleName,
      examTitle,
      keypoint,
      correctKey,
      yourKey,
      stemText,
      optA,
      optB,
      optC,
      optD,
      analysisText,
      reasons,
    }),
    [
      moduleName,
      examTitle,
      keypoint,
      correctKey,
      yourKey,
      stemText,
      optA,
      optB,
      optC,
      optD,
      analysisText,
      reasons,
    ],
  );

  const applyRecognized = useCallback(
    (res: RecognizedQuestion) => {
      setUndoSnapshot(captureSnapshot());
      if (res.module) setModuleName(res.module);
      if (res.examTitle) setExamTitle(res.examTitle);
      if (res.keypoint) setKeypoint(res.keypoint);
      if (res.stemText) setStemText(res.stemText);
      if (res.options?.A) setOptA(res.options.A);
      if (res.options?.B) setOptB(res.options.B);
      if (res.options?.C) setOptC(res.options.C);
      if (res.options?.D) setOptD(res.options.D);
      if (res.correctKey) setCorrectKey(res.correctKey);
      if (res.yourKey) setYourKey(res.yourKey);
      if (res.analysisText) setAnalysisText(res.analysisText);
      if (res.suggestedReasons?.length) {
        setReasons((prev) => Array.from(new Set([...prev, ...res.suggestedReasons!])));
      }
      setLastResult(res);
    },
    [captureSnapshot],
  );

  const handleUndoRecognize = () => {
    if (!undoSnapshot) return;
    setModuleName(undoSnapshot.moduleName);
    setExamTitle(undoSnapshot.examTitle);
    setKeypoint(undoSnapshot.keypoint);
    setCorrectKey(undoSnapshot.correctKey);
    setYourKey(undoSnapshot.yourKey);
    setStemText(undoSnapshot.stemText);
    setOptA(undoSnapshot.optA);
    setOptB(undoSnapshot.optB);
    setOptC(undoSnapshot.optC);
    setOptD(undoSnapshot.optD);
    setAnalysisText(undoSnapshot.analysisText);
    setReasons(undoSnapshot.reasons);
    setUndoSnapshot(null);
    setLastResult(null);
    toast.info("已撤销上次识别填充");
  };

  const runAiVisionRecognition = useCallback(
    async (targetImages: string[], silentIfUnconfigured = false) => {
      const cfg = aiCfgRef.current;
      if (!targetImages.length) {
        toast.error("请先粘贴或上传题目截图");
        return;
      }
      if (!isAiConfigReady(cfg)) {
        if (!silentIfUnconfigured) {
          setCfgDraft(cfg);
          setCfgModalOpen(true);
          toast.info("请先配置 AI 视觉接口（支持智谱免费 GLM-4V-Flash / 硅基流动 / 本地 Ollama）");
        }
        return;
      }
      setRecognizing(true);
      try {
        const res = await recognizeImagesWithAI(targetImages, cfg);
        applyRecognized(res);
        toast.success(`AI 视觉识别完成：已自动填充 ${res.filledFields.length} 项字段`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
      } finally {
        setRecognizing(false);
      }
    },
    [applyRecognized],
  );

  const handleRunTextParse = useCallback(
    (sourceText: string) => {
      const res = parseRawQuestionText(sourceText);
      if (!res.filledFields.length) {
        toast.error("未识别到有效题目结构，请检查粘贴内容");
        return;
      }
      applyRecognized(res);
      setTextPanelOpen(false);
      setRawPasteText("");
      toast.success(`文本智能识别完成：已填充 ${res.filledFields.join(" · ")}`);
    },
    [applyRecognized],
  );

  // Incoming global Ctrl+V screenshot → route to single mode only when in single mode
  useEffect(() => {
    if (entryMode === "single" && pendingImages.length > 0) {
      const incoming = [...pendingImages];
      onConsumePendingImages();
      setImages((prev) => {
        const next = [...prev, ...incoming];
        if (aiCfgRef.current.autoRecognizeOnPaste && isAiConfigReady(aiCfgRef.current)) {
          void runAiVisionRecognition(next, true);
        }
        return next;
      });
    }
  }, [entryMode, pendingImages, onConsumePendingImages, runAiVisionRecognition]);

  const readImageFiles = (files: FileList | File[]) => {
    const arr = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (!arr.length) return;
    Promise.all(
      arr.map(
        (file) =>
          new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
            reader.onerror = () => resolve("");
            reader.readAsDataURL(file);
          }),
      ),
    ).then((urls) => {
      const valid = urls.filter(Boolean);
      if (!valid.length) return;
      setImages((prev) => {
        const next = [...prev, ...valid];
        if (aiCfgRef.current.autoRecognizeOnPaste && isAiConfigReady(aiCfgRef.current)) {
          toast.info(`已添加 ${valid.length} 张截图，正在自动识别...`);
          void runAiVisionRecognition(next, true);
        } else {
          toast.info(`已添加 ${valid.length} 张题目截图`);
        }
        return next;
      });
    });
  };

  // Proactive offline recognition when pasting a full question block directly into Stem!
  const handleStemChange = (nextVal: string) => {
    setStemText(nextVal);
    const looksLikeFullBlock =
      nextVal.length - stemText.length > 30 &&
      /(?:^|\n|\s)[AＡ][.、．:：\s]/.test(nextVal) &&
      /(?:^|\n|\s)[BＢ][.、．:：\s]/.test(nextVal);
    if (looksLikeFullBlock) {
      const res = parseRawQuestionText(nextVal);
      if (res.options && (res.options.A || res.options.B)) {
        applyRecognized(res);
        toast.success(`检测到整题文本，已自动拆分填充（${res.filledFields.join(" · ")}）`);
      }
    }
  };

  const toggleReason = (r: string) => {
    setReasons((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  };

  const handlePresetChange = (key: AiPresetKey) => {
    const preset = AI_PROVIDER_PRESETS.find((p) => p.key === key);
    if (!preset) return;
    setCfgDraft((prev) => ({
      ...prev,
      preset: key,
      baseUrl:
        key === "cloudflare"
          ? buildCloudflareAiBaseUrl(prev.cfAccountId || "", prev.cfGateway)
          : preset.baseUrl || prev.baseUrl,
      model: preset.defaultModel || prev.model,
    }));
  };

  const handleSaveAiConfig = () => {
    saveAiConfig(cfgDraft);
    setAiCfg(cfgDraft);
    setCfgModalOpen(false);
    toast.success("AI 视觉识别配置已保存");
    if (images.length > 0 && isAiConfigReady(cfgDraft)) {
      void runAiVisionRecognition(images, true);
    }
  };

  const handleTestConn = async () => {
    setTestingConn(true);
    try {
      const msg = await testAiConnection(cfgDraft);
      toast.success(msg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setTestingConn(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stemText.trim() && images.length === 0) {
      toast.error("请填写题干文字或粘贴/上传题目截图");
      return;
    }

    const optMap: [string, string][] = [
      ["A", optA.trim()],
      ["B", optB.trim()],
      ["C", optC.trim()],
      ["D", optD.trim()],
    ];
    const options: QuestionOption[] = optMap
      .filter(([, text]) => text)
      .map(([key, text]) => ({
        key,
        text,
        html: escapeHtml(text),
        isCorrect: key === correctKey,
        isWrong: yourKey !== "NONE" && key === yourKey && key !== correctKey,
      }));

    const imgHtml = images
      .map((src) => `<p><img src="${src}" alt="错题截图" /></p>`)
      .join("");
    const stemHtml = `${stemText.trim() ? `<p>${escapeHtml(stemText.trim()).replace(/\n/g, "<br/>")}</p>` : ""}${imgHtml}`;

    const record: Partial<MistakeRecord> = {
      examTitle: examTitle.trim() || "手动录入 / 专项练习",
      module: moduleName,
      type: "单选题",
      status: "wrong",
      stemText: stemText.trim() || "（截图错题）",
      stemHtml,
      options,
      correctKey,
      yourKey: yourKey === "NONE" ? "" : yourKey,
      keypoint: keypoint.trim(),
      analysisRawText: analysisText.trim(),
      analysisRawHtml: escapeHtml(analysisText.trim()).replace(/\n/g, "<br/>"),
      userNote: userNote.trim(),
      errorReasons: reasons,
      images,
    };
    record.id = buildQuestionId(record);

    await upsertMistakes([record]);
    notifyBadge();
    await onSaved();
    toast.success("错题已收录至错题本");
    setStemText("");
    setOptA("");
    setOptB("");
    setOptC("");
    setOptD("");
    setAnalysisText("");
    setUserNote("");
    setReasons([]);
    setImages([]);
    setLastResult(null);
    setUndoSnapshot(null);
  };

  const aiReady = isAiConfigReady(aiCfg);

  return (
    <div className="flex flex-col gap-5 max-w-4xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-title-1-semibold text-text-primary">录入错题</h1>
          <p className="text-body-regular text-text-secondary">
            支持 Ctrl+V 粘贴截图 AI 视觉主动识别，或直接粘贴整题文字离线自动拆分题干、选项、答案与考点
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedControl
            aria-label="录入模式"
            selectedKeys={[entryMode]}
            onSelectionChange={(s) => {
              const v = [...s][0] as "single" | "batch" | undefined;
              if (v) setEntryMode(v);
            }}
          >
            <SegmentedControlItem id="single">单题录入</SegmentedControlItem>
            <SegmentedControlItem id="batch">批量上传</SegmentedControlItem>
          </SegmentedControl>
          <Button variant="secondary" leadingIcon={RiArrowLeftLine} onClick={onBack}>
            返回总览
          </Button>
        </div>
      </header>

      {entryMode === "batch" ? (
        <BatchUploadPanel
          aiCfg={aiCfg}
          pendingImages={pendingImages}
          onConsumePendingImages={onConsumePendingImages}
          onOpenAiConfig={() => {
            setCfgDraft(aiCfg);
            setCfgModalOpen(true);
          }}
          onSaved={onSaved}
          onZoomImage={onZoomImage}
        />
      ) : (
        <>

      {/* Proactive Smart Recognition Control Bar */}
      <section className="flex flex-col gap-3.5 rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-950/60 dark:text-accent-300">
              <RiSparkling2Line className="size-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-body-semibold text-text-primary">主动智能识别引擎</span>
                <span className="inline-flex items-center gap-1.5">
                  <StatusDot color={aiReady ? "green" : "yellow"} halo={false} />
                  <Chip color={aiReady ? "lime" : "yellow"} variant="caption">
                    {aiReady ? `AI 视觉已就绪 · ${aiCfg.model}` : "离线文本已就绪 · 未配 AI 视觉"}
                  </Chip>
                </span>
              </div>
              <p className="text-caption-1-regular text-text-tertiary">
                {aiReady
                  ? "粘贴/拖入截图将自动识别模块、题干、A-D选项、正误答案与解析"
                  : "直接粘贴整题文本即可离线拆分；配置 AI 视觉 Key 后可自动识别截图"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Switch
              size="sm"
              isSelected={aiCfg.autoRecognizeOnPaste}
              onChange={(checked) => {
                const next = { ...aiCfg, autoRecognizeOnPaste: checked };
                setAiCfg(next);
                saveAiConfig(next);
              }}
            >
              <span className="text-caption-1-medium text-text-secondary">粘贴自动识别</span>
            </Switch>

            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiFileTextLine}
              onClick={() => setTextPanelOpen((v) => !v)}
            >
              文本拆分
            </Button>

            <Button
              variant="primary"
              size="small"
              leadingIcon={RiMagicLine}
              disabled={recognizing}
              onClick={() => {
                if (images.length > 0) {
                  void runAiVisionRecognition(images, false);
                } else {
                  setCfgDraft(aiCfg);
                  setCfgModalOpen(true);
                }
              }}
            >
              {recognizing
                ? "识别中..."
                : images.length > 0
                  ? `智能识别截图 (${images.length})`
                  : "配置 / 识别"}
            </Button>

            <Button
              variant="secondary"
              size="small"
              iconOnly
              leadingIcon={RiSettings3Line}
              aria-label="配置 AI 视觉识别"
              title="配置 AI 视觉识别接口"
              onClick={() => {
                setCfgDraft(aiCfg);
                setCfgModalOpen(true);
              }}
            />
          </div>
        </div>

        {/* Scanning progress bar */}
        {recognizing && (
          <ProgressBar
            label="正在通过 AI 视觉识别题目截图（提取题干、选项、正误答案与行测考点）..."
            isIndeterminate
            size="sm"
          />
        )}

        {/* Collapsible Smart Text Paste Splitter */}
        {textPanelOpen && (
          <div className="flex flex-col gap-2.5 rounded-2xl border border-separator-border bg-background-secondary-default/75 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-body-2-semibold text-text-primary">
                粘贴整段题目文本（离线 0ms 智能拆分为题干 + A/B/C/D + 答案 + 解析 + 模块）
              </span>
              <Button variant="ghost" size="xs" onClick={() => setTextPanelOpen(false)}>
                收起
              </Button>
            </div>
            <Textarea
              aria-label="待识别整题文本"
              rows={4}
              value={rawPasteText}
              onChange={setRawPasteText}
              placeholder={"示例：\n55. 进行通史写作，可弥补微观研究的“____”...\nA. 碎片化 凿空 结晶\nB. 浅表化 打通 成果\nC. 零散化 贯通 结果\nD. 片段化 征讨 象征\n正确答案：A  你的答案：C\n解析：第一空..."}
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="primary"
                size="small"
                leadingIcon={RiMagicLine}
                disabled={!rawPasteText.trim()}
                onClick={() => handleRunTextParse(rawPasteText)}
              >
                一键智能拆分并回填
              </Button>
            </div>
          </div>
        )}

        {/* Recognition Summary Strip */}
        {lastResult && lastResult.filledFields.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/35 bg-status-lime-background/55 px-3.5 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <RiCheckLine className="size-4 text-status-lime-text shrink-0" />
              <span className="text-caption-1-semibold text-status-lime-text">
                {lastResult.sourceEngine === "ai-vision" ? "AI 视觉" : "离线文本"}已自动填充：
              </span>
              {lastResult.filledFields.map((f) => (
                <Chip key={f} color="lime" variant="caption">
                  {f}
                </Chip>
              ))}
            </div>
            {undoSnapshot && (
              <Button
                variant="ghost"
                size="xs"
                leadingIcon={RiArrowGoBackLine}
                onClick={handleUndoRecognize}
              >
                撤销填充
              </Button>
            )}
          </div>
        )}
      </section>

      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-6 rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-card"
      >
        {/* Top Meta Row */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Select
            label="所属模块"
            selectedKey={moduleName}
            onSelectionChange={(k) => setModuleName(String(k))}
          >
            {MODULES.map((m) => (
              <SelectItem key={m} id={m}>
                {m}
              </SelectItem>
            ))}
          </Select>

          <Input
            label="试卷 / 来源名称"
            value={examTitle}
            onChange={setExamTitle}
            placeholder="例如：2027 省考模考第一季"
          />

          <Input
            label="细分考点（可选）"
            value={keypoint}
            onChange={setKeypoint}
            placeholder="例如：两期比重差 / 笔画数"
          />
        </div>

        {/* Answer Segmented Controls */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <span className="text-body-2-medium text-text-primary">正确答案</span>
            <SegmentedControl
              aria-label="正确答案"
              selectedKeys={[correctKey]}
              onSelectionChange={(s) => {
                const v = [...s][0];
                if (v) setCorrectKey(String(v));
              }}
            >
              {["A", "B", "C", "D"].map((k) => (
                <SegmentedControlItem key={k} id={k} className="flex-1 justify-center">
                  {k}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-body-2-medium text-text-primary">我的错选</span>
            <SegmentedControl
              aria-label="我的错选"
              selectedKeys={[yourKey]}
              onSelectionChange={(s) => {
                const v = [...s][0];
                if (v) setYourKey(String(v));
              }}
            >
              {["A", "B", "C", "D"].map((k) => (
                <SegmentedControlItem key={k} id={k} className="flex-1 justify-center">
                  {k}
                </SegmentedControlItem>
              ))}
              <SegmentedControlItem id="NONE" className="flex-1 justify-center">
                未选
              </SegmentedControlItem>
            </SegmentedControl>
          </div>
        </div>

        {/* Screenshot Dropzone */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-body-2-medium text-text-primary">
              题目截图（支持 Ctrl+V 粘贴或拖拽上传）
            </span>
            {images.length > 0 && (
              <Button
                variant="secondary"
                size="xs"
                leadingIcon={RiMagicLine}
                disabled={recognizing}
                onClick={() => void runAiVisionRecognition(images, false)}
              >
                {recognizing ? "正在识别..." : "重新 AI 识别"}
              </Button>
            )}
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
              readImageFiles(e.dataTransfer.files);
            }}
            onClick={() => fileRef.current?.click()}
            className={cx(
              "flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-7 text-center transition-colors cursor-pointer",
              isDragging
                ? "border-accent-500 bg-accent-50/50 dark:bg-accent-950/30"
                : "border-separator-border bg-background-secondary-default/55 hover:border-border-button-hover hover:bg-background-secondary-default",
            )}
          >
            <div className="flex size-10 items-center justify-center rounded-xl bg-background-primary-default text-accent-500 shadow-xs">
              <RiImageAddLine className="size-5" />
            </div>
            <div className="text-body-medium text-text-primary">
              点击选择图片、拖拽至此，或直接按 Ctrl+V 粘贴截图
            </div>
            <div className="text-caption-1-regular text-text-tertiary">
              {aiReady && aiCfg.autoRecognizeOnPaste
                ? `已开启主动识别：粘贴截图后将自动调用 ${aiCfg.model} 填充全表`
                : "支持 PNG / JPG / WebP，适合图形推理、资料分析图表题"}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) readImageFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>

          {images.length > 0 && (
            <div className="flex flex-col gap-2 pt-1">
              <div className="flex flex-wrap gap-3">
                {images.map((src, i) => (
                  <div
                    key={i}
                    className="group relative overflow-hidden rounded-2xl border border-border-button-default bg-background-secondary-default p-1"
                  >
                    <img
                      src={src}
                      alt={`截图 ${i + 1}`}
                      className="h-24 w-auto rounded-xl object-contain bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                      aria-label="移除截图"
                      className="absolute top-2 end-2 flex size-6 items-center justify-center rounded-full bg-black/70 text-white hover:bg-rose-600 cursor-pointer"
                    >
                      <RiCloseLine className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              {!aiReady && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-separator-border bg-background-secondary-default/65 px-3 py-2 text-caption-1-medium text-text-secondary">
                  <span>配置 AI 视觉接口后，粘贴截图即可自动识别题干、选项与正误答案</span>
                  <Button
                    variant="secondary"
                    size="xs"
                    leadingIcon={RiSettings3Line}
                    onClick={() => {
                      setCfgDraft(aiCfg);
                      setCfgModalOpen(true);
                    }}
                  >
                    立即配置
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Stem & Options */}
        <Textarea
          label="题干内容（直接粘贴整题含 A-D 选项的文字可自动拆分）"
          value={stemText}
          onChange={handleStemChange}
          rows={3}
          placeholder="粘贴或输入题干文字（如粘贴了包含 A. B. C. D. 与解析的整道题文本，系统会自动拆分填充）..."
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input label="选项 A" value={optA} onChange={setOptA} placeholder="可选" />
          <Input label="选项 B" value={optB} onChange={setOptB} placeholder="可选" />
          <Input label="选项 C" value={optC} onChange={setOptC} placeholder="可选" />
          <Input label="选项 D" value={optD} onChange={setOptD} placeholder="可选" />
        </div>

        {/* Error reasons */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-body-2-medium text-text-primary">根源错因标签</span>
            <span className="text-caption-1-regular text-text-tertiary">已选 {reasons.length} 项</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {ERROR_REASON_PRESETS.map((r) => {
              const active = reasons.includes(r);
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => toggleReason(r)}
                  className="cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring rounded-md"
                >
                  <Chip
                    color={active ? "blue" : "soft"}
                    variant="subtle"
                    className={cx(active && "ring-1 ring-accent-500")}
                  >
                    {active ? `✓ ${r}` : r}
                  </Chip>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Textarea
            label="官方解析 / 解题思路"
            value={analysisText}
            onChange={setAnalysisText}
            rows={3}
            placeholder="记录本题核心解析或正确切入点..."
          />
          <Textarea
            label="我的复盘笔记"
            value={userNote}
            onChange={setUserNote}
            rows={3}
            placeholder="写清为什么做错、下次遇到同类题 30 秒怎么秒杀..."
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <Button variant="secondary" type="button" onClick={onBack}>
            取消
          </Button>
          <Button variant="primary" type="submit" leadingIcon={RiSaveLine}>
            保存到错题本
          </Button>
        </div>
      </form>
        </>
      )}

      {/* AI Vision Configuration Modal */}
      <Modal isOpen={cfgModalOpen} onOpenChange={setCfgModalOpen} size="lg">
        {({ close }) => {
          const curPreset = AI_PROVIDER_PRESETS.find((p) => p.key === cfgDraft.preset);
          return (
            <div className="flex min-h-0 flex-col">
              <ModalHeader
                title="配置 AI 视觉主动识别"
                description="仅保存在本机浏览器中，直连你指定的 Vision 模型接口，支持粘贴截图自动提取整题"
              />
              <ModalBody>
                <div className="flex flex-col gap-4 py-1">
                  <div className="flex flex-col gap-2">
                    <span className="text-body-2-medium text-text-primary">快速选择服务商预设</span>
                    <div className="flex flex-wrap gap-1.5">
                      {AI_PROVIDER_PRESETS.map((p) => (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => handlePresetChange(p.key)}
                          className="cursor-pointer rounded-md"
                        >
                          <Chip
                            color={cfgDraft.preset === p.key ? "blue" : "soft"}
                            variant="subtle"
                            className={cx(cfgDraft.preset === p.key && "ring-1 ring-accent-500")}
                          >
                            {p.label}
                          </Chip>
                        </button>
                      ))}
                    </div>
                    {curPreset?.hint && (
                      <p className="text-caption-1-regular text-text-tertiary">{curPreset.hint}</p>
                    )}
                  </div>

                  {cfgDraft.preset === "cloudflare" && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-2xl border border-separator-border bg-background-secondary-default/70 p-3.5">
                      <Input
                        label="Cloudflare Account ID *"
                        value={cfgDraft.cfAccountId || ""}
                        onChange={(v) =>
                          setCfgDraft((d) => ({
                            ...d,
                            cfAccountId: v.trim(),
                            baseUrl: buildCloudflareAiBaseUrl(v, d.cfGateway),
                          }))
                        }
                        placeholder="32 位 Account ID（自动生成 Base URL）"
                      />
                      <Input
                        label="AI Gateway 名称（可选，如 agw）"
                        value={cfgDraft.cfGateway || ""}
                        onChange={(v) =>
                          setCfgDraft((d) => ({
                            ...d,
                            cfGateway: v.trim(),
                            baseUrl: buildCloudflareAiBaseUrl(d.cfAccountId || "", v),
                          }))
                        }
                        placeholder="留空直连 Workers AI，填 agw 走网关"
                      />
                    </div>
                  )}

                  <Input
                    label="API Base URL（OpenAI 兼容 /v1 地址）"
                    value={cfgDraft.baseUrl}
                    onChange={(v) => setCfgDraft((d) => ({ ...d, baseUrl: v }))}
                    placeholder="https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1"
                  />

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Input
                      label="视觉模型名称 (Model)"
                      value={cfgDraft.model}
                      onChange={(v) => setCfgDraft((d) => ({ ...d, model: v }))}
                      placeholder="@cf/qwen/qwen3.8-27b"
                    />
                    <Input
                      label={
                        cfgDraft.preset === "ollama"
                          ? "API Key（本地 Ollama 可留空）"
                          : cfgDraft.preset === "cloudflare"
                            ? "Cloudflare API Token *"
                            : "API Key *"
                      }
                      type="password"
                      value={cfgDraft.apiKey}
                      onChange={(v) => setCfgDraft((d) => ({ ...d, apiKey: v }))}
                      placeholder="sk-... 或 Cloudflare API Token"
                    />
                  </div>

                  {cfgDraft.preset === "cloudflare" && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-caption-1-medium text-text-tertiary">推荐视觉模型：</span>
                      {CLOUDFLARE_VISION_MODELS.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setCfgDraft((d) => ({ ...d, model: m.id }))}
                          className="cursor-pointer rounded-md"
                        >
                          <Chip
                            color={cfgDraft.model === m.id ? "blue" : "soft"}
                            variant="caption"
                          >
                            {m.label}
                          </Chip>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-col gap-2.5 rounded-2xl border border-separator-border bg-background-secondary-default/70 p-3.5">
                    <Switch
                      size="sm"
                      isSelected={cfgDraft.autoRecognizeOnPaste}
                      onChange={(v) => setCfgDraft((d) => ({ ...d, autoRecognizeOnPaste: v }))}
                    >
                      <span className="text-body-2-medium text-text-primary">
                        粘贴或拖入截图后立即自动识别并填充表单
                      </span>
                    </Switch>
                    <Switch
                      size="sm"
                      isSelected={cfgDraft.generateAnalysisIfMissing}
                      onChange={(v) => setCfgDraft((d) => ({ ...d, generateAnalysisIfMissing: v }))}
                    >
                      <span className="text-body-2-medium text-text-primary">
                        截图不含解析时，由 AI 自动补充行测解题思路与答案
                      </span>
                    </Switch>
                  </div>
                </div>
              </ModalBody>
              <ModalFooter>
                <Button
                  variant="secondary"
                  type="button"
                  disabled={testingConn}
                  onClick={handleTestConn}
                >
                  {testingConn ? "测试中..." : "测试连接"}
                </Button>
                <div className="flex-1" />
                <Button variant="secondary" type="button" onClick={close}>
                  取消
                </Button>
                <Button variant="primary" type="button" onClick={handleSaveAiConfig}>
                  保存配置
                </Button>
              </ModalFooter>
            </div>
          );
        }}
      </Modal>
    </div>
  );
}
