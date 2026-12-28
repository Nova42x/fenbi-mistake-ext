import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  FileText,
  ImagePlus,
  Loader2,
  Save,
  Settings2,
  Sparkles,
  Undo2,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { BatchUploadPanel } from "./BatchUploadPanel";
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
import type { MistakeRecord, QuestionOption } from "@/lib/types";
import { cn } from "@/lib/utils";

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

  const handleUndo = () => {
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
          toast.info("请先配置 AI 视觉接口（支持智谱 GLM-4V-Flash / 硅基流动 / 本地 Ollama）");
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

    const imgHtml = images.map((src) => `<p><img src="${src}" alt="错题截图" /></p>`).join("");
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
  const curPreset = AI_PROVIDER_PRESETS.find((p) => p.key === cfgDraft.preset);

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">录入错题</h1>
          <p className="text-sm text-muted-foreground">
            支持 Ctrl+V 粘贴截图 AI 视觉主动识别，或粘贴整题文本离线自动拆分回填
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={entryMode} onValueChange={(v) => setEntryMode(v as "single" | "batch")}>
            <TabsList className="h-8">
              <TabsTrigger value="single" className="text-xs px-3">单题录入</TabsTrigger>
              <TabsTrigger value="batch" className="text-xs px-3">批量上传</TabsTrigger>
            </TabsList>
          </Tabs>
          <Button variant="outline" size="sm" onClick={onBack}>
            <ArrowLeft className="size-4" /> 返回总览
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

      {/* Proactive Recognition Banner */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-foreground">
                <Sparkles className="size-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">主动智能识别引擎</span>
                  <Badge variant={aiReady ? "default" : "secondary"} className="text-[11px]">
                    {aiReady ? `AI 视觉就绪 · ${aiCfg.model}` : "离线文本就绪 · 未配 AI 视觉"}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {aiReady
                    ? "粘贴或拖入截图将自动识别模块、题干、选项、正误答案与解析"
                    : "直接粘贴整题文字可离线拆分；配置 AI 视觉接口后可自动识别截图"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                <Checkbox
                  checked={aiCfg.autoRecognizeOnPaste}
                  onCheckedChange={(chk) => {
                    const next = { ...aiCfg, autoRecognizeOnPaste: Boolean(chk) };
                    setAiCfg(next);
                    saveAiConfig(next);
                  }}
                />
                粘贴自动识别
              </label>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setTextPanelOpen((v) => !v)}
              >
                <FileText className="size-3.5" /> 文本拆分
              </Button>

              <Button
                size="sm"
                disabled={recognizing}
                onClick={() => {
                  if (images.length > 0) void runAiVisionRecognition(images, false);
                  else {
                    setCfgDraft(aiCfg);
                    setCfgModalOpen(true);
                  }
                }}
              >
                {recognizing ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Wand2 className="size-3.5" />
                )}
                {recognizing
                  ? "识别中..."
                  : images.length > 0
                    ? `识别截图 (${images.length})`
                    : "配置 / 识别"}
              </Button>

              <Button
                variant="outline"
                size="icon"
                className="size-8"
                title="配置 AI 视觉接口"
                onClick={() => {
                  setCfgDraft(aiCfg);
                  setCfgModalOpen(true);
                }}
              >
                <Settings2 className="size-3.5" />
              </Button>
            </div>
          </div>

          {textPanelOpen && (
            <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-muted/45 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">
                  粘贴整段题目文本（离线 0ms 自动拆分为题干 + A-D 选项 + 答案 + 解析 + 模块）
                </span>
                <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setTextPanelOpen(false)}>
                  收起
                </Button>
              </div>
              <Textarea
                rows={4}
                value={rawPasteText}
                onChange={(e) => setRawPasteText(e.target.value)}
                placeholder="粘贴完整题目、A/B/C/D 选项、正确答案与解析..."
              />
              <div className="flex justify-end">
                <Button
                  size="sm"
                  disabled={!rawPasteText.trim()}
                  onClick={() => handleRunTextParse(rawPasteText)}
                >
                  <Wand2 className="size-3.5" /> 一键智能拆分回填
                </Button>
              </div>
            </div>
          )}

          {lastResult && lastResult.filledFields.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  {lastResult.sourceEngine === "ai-vision" ? "AI 视觉" : "离线文本"}已自动填充：
                </span>
                {lastResult.filledFields.map((f) => (
                  <Badge key={f} variant="secondary" className="text-[11px]">
                    {f}
                  </Badge>
                ))}
              </div>
              {undoSnapshot && (
                <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={handleUndo}>
                  <Undo2 className="size-3" /> 撤销填充
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">题目信息</CardTitle>
          <CardDescription>填写或自动识别基础属性、题干与选项，勾选根源错因以便生成失分画像</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="flex flex-col gap-2">
                <Label>所属模块</Label>
                <Select value={moduleName} onValueChange={setModuleName}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MODULES.map((m) => (
                      <SelectItem key={m} value={m}>{m}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="sc-exam">试卷 / 来源</Label>
                <Input id="sc-exam" value={examTitle} onChange={(e) => setExamTitle(e.target.value)} />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="sc-kp">细分考点（可选）</Label>
                <Input id="sc-kp" value={keypoint} onChange={(e) => setKeypoint(e.target.value)} placeholder="两期比重差 / 笔画数" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label>正确答案</Label>
                <div className="grid grid-cols-4 gap-1.5 rounded-lg bg-muted p-1">
                  {["A", "B", "C", "D"].map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setCorrectKey(k)}
                      className={cn(
                        "h-8 rounded-md text-xs font-medium transition-colors cursor-pointer",
                        correctKey === k ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <Label>我的错选</Label>
                <div className="grid grid-cols-5 gap-1.5 rounded-lg bg-muted p-1">
                  {["A", "B", "C", "D", "NONE"].map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setYourKey(k)}
                      className={cn(
                        "h-8 rounded-md text-xs font-medium transition-colors cursor-pointer",
                        yourKey === k ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {k === "NONE" ? "未选" : k}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label>题目截图（支持 Ctrl+V 粘贴或拖拽）</Label>
                {images.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={recognizing}
                    onClick={() => void runAiVisionRecognition(images, false)}
                  >
                    <Wand2 className="size-3" /> {recognizing ? "正在识别..." : "重新 AI 识别"}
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
                className={cn(
                  "flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-6 py-7 text-center transition-colors cursor-pointer",
                  isDragging ? "border-primary bg-muted" : "border-border bg-muted/30 hover:bg-muted/60",
                )}
              >
                <ImagePlus className="size-5 text-muted-foreground" />
                <div className="text-sm font-medium">点击上传、拖拽图片，或按 Ctrl+V 直接粘贴截图</div>
                <div className="text-xs text-muted-foreground">
                  {aiReady && aiCfg.autoRecognizeOnPaste
                    ? `已开启主动识别：粘贴截图自动调用 ${aiCfg.model} 填充全表`
                    : "PNG / JPG / WebP · 适合图推与资料分析"}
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
                <div className="flex flex-wrap gap-2.5 pt-1">
                  {images.map((src, i) => (
                    <div key={i} className="relative rounded-lg border border-border bg-muted p-1">
                      <img src={src} alt={`截图 ${i + 1}`} className="h-24 rounded-md bg-white object-contain" />
                      <button
                        type="button"
                        onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                        className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-black/75 text-white hover:bg-destructive cursor-pointer"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="sc-stem">题干内容（粘贴含 A-D 选项的整题文字可自动拆分）</Label>
              <Textarea
                id="sc-stem"
                rows={3}
                value={stemText}
                onChange={(e) => handleStemChange(e.target.value)}
                placeholder="输入题干文字，或直接粘贴一整道含选项和解析的文字自动拆分..."
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input placeholder="选项 A（可选）" value={optA} onChange={(e) => setOptA(e.target.value)} />
              <Input placeholder="选项 B（可选）" value={optB} onChange={(e) => setOptB(e.target.value)} />
              <Input placeholder="选项 C（可选）" value={optC} onChange={(e) => setOptC(e.target.value)} />
              <Input placeholder="选项 D（可选）" value={optD} onChange={(e) => setOptD(e.target.value)} />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label>根源错因标签</Label>
                <span className="text-xs text-muted-foreground">已选 {reasons.length} 项</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ERROR_REASON_PRESETS.map((r) => {
                  const active = reasons.includes(r);
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() =>
                        setReasons((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]))
                      }
                      className="cursor-pointer"
                    >
                      <Badge variant={active ? "default" : "outline"}>
                        {active ? `✓ ${r}` : r}
                      </Badge>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="sc-ana">官方解析 / 解题思路</Label>
                <Textarea id="sc-ana" rows={3} value={analysisText} onChange={(e) => setAnalysisText(e.target.value)} placeholder="记录本题核心解析..." />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="sc-note">我的复盘笔记</Label>
                <Textarea id="sc-note" rows={3} value={userNote} onChange={(e) => setUserNote(e.target.value)} placeholder="写清为什么做错、下次怎么避坑..." />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={onBack}>取消</Button>
              <Button type="submit"><Save className="size-4" /> 保存到错题本</Button>
            </div>
          </form>
        </CardContent>
      </Card>
        </>
      )}

      {/* AI Vision Config Dialog */}
      <Dialog open={cfgModalOpen} onOpenChange={setCfgModalOpen}>
        <DialogContent className="sm:max-w-[540px]">
          <DialogHeader>
            <DialogTitle>配置 AI 视觉主动识别</DialogTitle>
            <DialogDescription>
              密钥仅保存在本机浏览器，直连 OpenAI 兼容 Vision 接口，粘贴截图自动识别整题
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4 py-1">
            <div className="flex flex-col gap-2">
              <Label>快速选择服务商预设</Label>
              <div className="flex flex-wrap gap-1.5">
                {AI_PROVIDER_PRESETS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => handlePresetChange(p.key)}
                    className="cursor-pointer"
                  >
                    <Badge variant={cfgDraft.preset === p.key ? "default" : "outline"}>
                      {p.label}
                    </Badge>
                  </button>
                ))}
              </div>
              {curPreset?.hint && (
                <p className="text-xs text-muted-foreground">{curPreset.hint}</p>
              )}
            </div>

            {cfgDraft.preset === "cloudflare" && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-lg border border-border bg-muted/40 p-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="cf-acc">Cloudflare Account ID *</Label>
                  <Input
                    id="cf-acc"
                    value={cfgDraft.cfAccountId || ""}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setCfgDraft((d) => ({
                        ...d,
                        cfAccountId: v,
                        baseUrl: buildCloudflareAiBaseUrl(v, d.cfGateway),
                      }));
                    }}
                    placeholder="32 位 Account ID"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="cf-gw">AI Gateway（可选，如 agw）</Label>
                  <Input
                    id="cf-gw"
                    value={cfgDraft.cfGateway || ""}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setCfgDraft((d) => ({
                        ...d,
                        cfGateway: v,
                        baseUrl: buildCloudflareAiBaseUrl(d.cfAccountId || "", v),
                      }));
                    }}
                    placeholder="留空直连，填 agw 走网关"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ai-base">API Base URL</Label>
              <Input
                id="ai-base"
                value={cfgDraft.baseUrl}
                onChange={(e) => setCfgDraft((d) => ({ ...d, baseUrl: e.target.value }))}
                placeholder="https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ai-model">视觉模型名称</Label>
                <Input
                  id="ai-model"
                  value={cfgDraft.model}
                  onChange={(e) => setCfgDraft((d) => ({ ...d, model: e.target.value }))}
                  placeholder="@cf/qwen/qwen3.8-27b"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ai-key">
                  {cfgDraft.preset === "ollama"
                    ? "API Key（本地可留空）"
                    : cfgDraft.preset === "cloudflare"
                      ? "Cloudflare API Token *"
                      : "API Key *"}
                </Label>
                <Input
                  id="ai-key"
                  type="password"
                  value={cfgDraft.apiKey}
                  onChange={(e) => setCfgDraft((d) => ({ ...d, apiKey: e.target.value }))}
                  placeholder="sk-... 或 Cloudflare Token"
                />
              </div>
            </div>

            {cfgDraft.preset === "cloudflare" && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">推荐模型：</span>
                {CLOUDFLARE_VISION_MODELS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setCfgDraft((d) => ({ ...d, model: m.id }))}
                    className="cursor-pointer"
                  >
                    <Badge variant={cfgDraft.model === m.id ? "default" : "outline"} className="text-[11px]">
                      {m.label}
                    </Badge>
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-muted/40 p-3">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <Checkbox
                  checked={cfgDraft.autoRecognizeOnPaste}
                  onCheckedChange={(v) => setCfgDraft((d) => ({ ...d, autoRecognizeOnPaste: Boolean(v) }))}
                />
                粘贴或拖入截图后立即自动识别并填充表单
              </label>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <Checkbox
                  checked={cfgDraft.generateAnalysisIfMissing}
                  onCheckedChange={(v) => setCfgDraft((d) => ({ ...d, generateAnalysisIfMissing: Boolean(v) }))}
                />
                截图不含解析时，由 AI 自动补充行测解题思路与答案
              </label>
            </div>
          </div>

          <DialogFooter className="sm:justify-between">
            <Button
              type="button"
              variant="outline"
              disabled={testingConn}
              onClick={async () => {
                setTestingConn(true);
                try {
                  toast.success(await testAiConnection(cfgDraft));
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : String(err));
                } finally {
                  setTestingConn(false);
                }
              }}
            >
              {testingConn ? "测试中..." : "测试连接"}
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setCfgModalOpen(false)}>
                取消
              </Button>
              <Button type="button" onClick={handleSaveAiConfig}>
                保存配置
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
