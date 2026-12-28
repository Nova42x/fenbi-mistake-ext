import { useMemo, useState } from "react";
import {
  Check,
  Cloud,
  Eraser,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Moon,
  Palette,
  Save,
  Sparkles,
  Sun,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { patchMistake } from "@/lib/db";
import { cleanFenbiNoiseHtml, cleanFenbiNoiseText } from "@/lib/shared";
import {
  AI_PROVIDER_PRESETS,
  CLOUDFLARE_VISION_MODELS,
  buildCloudflareAiBaseUrl,
  isAiConfigReady,
  loadAiConfig,
  saveAiConfig,
  testAiConnection,
  type AiVisionConfig,
} from "@/lib/smart-recognize";
import {
  SHADCN_COLORS,
  applyShadcnTheme,
  type ShadcnColor,
  type ShadcnMode,
} from "@/lib/theme-sync";
import type { MistakeRecord, PageKey } from "@/lib/types";
import { cn } from "@/lib/utils";

interface SettingsViewProps {
  mistakes: MistakeRecord[];
  mode: ShadcnMode;
  color: ShadcnColor;
  onThemeChange: (mode: ShadcnMode, color: ShadcnColor) => void;
  onRefresh: () => Promise<void>;
  onNavigate: (page: PageKey) => void;
}

const NOISE_DETECT_RE = /(?:复制高亮|取消高亮|清除高亮|高亮笔记|收起材料|展开材料)/;

export function SettingsView({
  mistakes,
  mode,
  color,
  onThemeChange,
  onRefresh,
  onNavigate,
}: SettingsViewProps) {
  const [aiCfg, setAiCfg] = useState<AiVisionConfig>(() => loadAiConfig());
  const [showKey, setShowKey] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [cleaningNoise, setCleaningNoise] = useState(false);

  const aiReady = isAiConfigReady(aiCfg);
  const currentPreset = AI_PROVIDER_PRESETS.find((p) => p.key === aiCfg.preset);

  const noisyCount = useMemo(
    () =>
      mistakes.filter(
        (m) =>
          NOISE_DETECT_RE.test(m.materialHtml || "") ||
          NOISE_DETECT_RE.test(m.materialText || "") ||
          NOISE_DETECT_RE.test(m.stemHtml || "") ||
          NOISE_DETECT_RE.test(m.stemText || ""),
      ).length,
    [mistakes],
  );

  const handleSelectPreset = (key: AiVisionConfig["preset"]) => {
    const p = AI_PROVIDER_PRESETS.find((x) => x.key === key);
    if (!p) return;
    if (key === "cloudflare") {
      setAiCfg((prev) => ({
        ...prev,
        preset: key,
        baseUrl: buildCloudflareAiBaseUrl(prev.cfAccountId || "", prev.cfGateway || ""),
        model: prev.model?.startsWith("@cf/") ? prev.model : p.defaultModel,
      }));
    } else {
      setAiCfg((prev) => ({
        ...prev,
        preset: key,
        baseUrl: p.baseUrl || prev.baseUrl,
        model: p.defaultModel || prev.model,
      }));
    }
  };

  const handleSaveAi = () => {
    saveAiConfig(aiCfg);
    toast.success("AI 模型配置已保存（仅存本机浏览器）");
  };

  const handleTestAi = async () => {
    saveAiConfig(aiCfg);
    setTestingAi(true);
    try {
      const msg = await testAiConnection(aiCfg);
      setAiStatus({ ok: true, text: msg });
      toast.success(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAiStatus({ ok: false, text: msg });
      toast.error(msg);
    } finally {
      setTestingAi(false);
    }
  };

  const handleCleanNoiseRecords = async () => {
    setCleaningNoise(true);
    try {
      let cleaned = 0;
      for (const m of mistakes) {
        const nextMatHtml = cleanFenbiNoiseHtml(m.materialHtml);
        const nextMatText = cleanFenbiNoiseText(m.materialText);
        const nextStemHtml = cleanFenbiNoiseHtml(m.stemHtml);
        const nextStemText = cleanFenbiNoiseText(m.stemText);
        if (
          nextMatHtml !== (m.materialHtml || "") ||
          nextMatText !== (m.materialText || "") ||
          nextStemHtml !== (m.stemHtml || "") ||
          nextStemText !== (m.stemText || "")
        ) {
          await patchMistake(m.id, {
            materialHtml: nextMatHtml,
            materialText: nextMatText,
            stemHtml: nextStemHtml,
            stemText: nextStemText,
          });
          cleaned += 1;
        }
      }
      await onRefresh();
      if (cleaned > 0) {
        toast.success(`已清洗 ${cleaned} 道错题中的「复制高亮」等网页残留文字`);
      } else {
        toast.info("全部错题材料已洁净，无需清洗");
      }
    } catch (err) {
      toast.error(`清洗失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCleaningNoise(false);
    }
  };

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">系统设置</h1>
        <p className="text-sm text-muted-foreground">
          集中管理外观主题、AI 视觉与复盘模型配置，以及历史错题清洗工具
        </p>
      </header>

      {/* 1. Appearance */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Palette className="size-4" /> 外观与主题
          </CardTitle>
          <CardDescription>
            修改后实时同步至错题本、扩展弹窗与粉笔解析页工作台。
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/35 p-4">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">明暗外观模式</span>
              <span className="text-xs text-muted-foreground">夜间复盘推荐开启深色护眼模式</span>
            </div>
            <div className="flex items-center gap-1 rounded-lg border bg-background p-1">
              <Button
                type="button"
                variant={mode === "light" ? "default" : "ghost"}
                size="xs"
                onClick={() => {
                  applyShadcnTheme("light", color);
                  onThemeChange("light", color);
                }}
              >
                <Sun className="size-3.5" /> 浅色
              </Button>
              <Button
                type="button"
                variant={mode === "dark" ? "default" : "ghost"}
                size="xs"
                onClick={() => {
                  applyShadcnTheme("dark", color);
                  onThemeChange("dark", color);
                }}
              >
                <Moon className="size-3.5" /> 深色
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 rounded-lg border bg-muted/35 p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">主题强调色</span>
              <span className="text-xs text-muted-foreground">
                {SHADCN_COLORS.find((c) => c.id === color)?.label || color}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {SHADCN_COLORS.map((c) => {
                const active = color === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      applyShadcnTheme(mode, c.id);
                      onThemeChange(mode, c.id);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all cursor-pointer",
                      active
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span
                      className="size-3 rounded-full border border-black/15"
                      style={{ backgroundColor: c.dot }}
                    />
                    {c.label}
                    {active && <Check className="size-3" />}
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 2. AI Model Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <Sparkles className="size-4" /> AI 视觉与复盘模型设置
            <Badge variant={aiReady ? "secondary" : "outline"}>
              {aiReady ? `已就绪 · ${aiCfg.model}` : "未配置 API Key"}
            </Badge>
          </CardTitle>
          <CardDescription>
            密钥仅保存在本机浏览器，经由 Service Worker 代理直连（零 CORS 报错），用于截图自动识别与解析补充。
          </CardDescription>
          {aiStatus && (
            <CardAction>
              <Badge variant={aiStatus.ok ? "secondary" : "destructive"} className="max-w-xs truncate">
                {aiStatus.text}
              </Badge>
            </CardAction>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label>选择服务商预设</Label>
            <div className="flex flex-wrap gap-1.5">
              {AI_PROVIDER_PRESETS.map((p) => (
                <Button
                  key={p.key}
                  type="button"
                  size="xs"
                  variant={aiCfg.preset === p.key ? "default" : "outline"}
                  onClick={() => handleSelectPreset(p.key)}
                >
                  {p.label}
                </Button>
              ))}
            </div>
            {currentPreset && (
              <p className="text-xs text-muted-foreground">{currentPreset.hint}</p>
            )}
          </div>

          {aiCfg.preset === "cloudflare" && (
            <div className="grid grid-cols-1 gap-3 rounded-lg border bg-muted/35 p-3.5 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label>Cloudflare Account ID *</Label>
                <Input
                  value={aiCfg.cfAccountId || ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    setAiCfg((prev) => ({
                      ...prev,
                      cfAccountId: v,
                      baseUrl: buildCloudflareAiBaseUrl(v, prev.cfGateway || ""),
                    }));
                  }}
                  placeholder="32 位 Account ID"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>AI Gateway 名称（可选，如 agw）</Label>
                <Input
                  value={aiCfg.cfGateway || ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    setAiCfg((prev) => ({
                      ...prev,
                      cfGateway: v,
                      baseUrl: buildCloudflareAiBaseUrl(prev.cfAccountId || "", v),
                    }));
                  }}
                  placeholder="留空直连 Workers AI"
                />
              </div>
              <div className="md:col-span-2 flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">推荐视觉模型：</span>
                {CLOUDFLARE_VISION_MODELS.map((m) => (
                  <Button
                    key={m.id}
                    type="button"
                    size="xs"
                    variant={aiCfg.model === m.id ? "default" : "outline"}
                    onClick={() => setAiCfg((prev) => ({ ...prev, model: m.id }))}
                  >
                    {m.label}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="md:col-span-2 flex flex-col gap-1.5">
              <Label>API Base URL（OpenAI 兼容 /v1 地址）</Label>
              <Input
                value={aiCfg.baseUrl}
                onChange={(e) => setAiCfg((prev) => ({ ...prev, baseUrl: e.target.value }))}
                placeholder="https://api.openai.com/v1"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>视觉模型名称 (Model)</Label>
              <Input
                value={aiCfg.model}
                onChange={(e) => setAiCfg((prev) => ({ ...prev, model: e.target.value }))}
                placeholder="@cf/qwen/qwen3.8-27b"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{aiCfg.preset === "cloudflare" ? "Cloudflare API Token *" : "API Key *"}</Label>
              <div className="flex items-center gap-2">
                <Input
                  type={showKey ? "text" : "password"}
                  value={aiCfg.apiKey}
                  onChange={(e) => setAiCfg((prev) => ({ ...prev, apiKey: e.target.value }))}
                  placeholder={aiCfg.preset === "ollama" ? "本地 Ollama 可留空" : "sk-... 或 Cloudflare Token"}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={showKey ? "隐藏密钥" : "显示密钥"}
                  onClick={() => setShowKey((s) => !s)}
                >
                  {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </Button>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 rounded-lg border bg-muted/35 p-3.5 text-sm">
            <label className="flex cursor-pointer items-center gap-2.5">
              <Checkbox
                checked={aiCfg.autoRecognizeOnPaste}
                onCheckedChange={(checked) => {
                  const next = { ...aiCfg, autoRecognizeOnPaste: Boolean(checked) };
                  setAiCfg(next);
                  saveAiConfig(next);
                }}
              />
              <span>粘贴或拖入截图后立即自动识别并填充表单</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2.5">
              <Checkbox
                checked={aiCfg.generateAnalysisIfMissing}
                onCheckedChange={(checked) => {
                  const next = { ...aiCfg, generateAnalysisIfMissing: Boolean(checked) };
                  setAiCfg(next);
                  saveAiConfig(next);
                }}
              />
              <span>截图不含解析时，由 AI 自动补充行测解题思路与答案</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="outline" size="sm" disabled={testingAi} onClick={handleTestAi}>
              {testingAi ? <Loader2 className="size-3.5 animate-spin" /> : <Link2 className="size-3.5" />}
              {testingAi ? "测试中..." : "测试模型连接"}
            </Button>
            <Button size="sm" onClick={handleSaveAi}>
              <Save className="size-3.5" /> 保存模型配置
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 3. Data Cleanup */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Eraser className="size-4" /> 数据清洗与云端同步
          </CardTitle>
          <CardDescription>
            一键清理旧版本从粉笔抓取材料时混入的「复制高亮」「取消高亮」等网页按钮残字。
          </CardDescription>
          <CardAction>
            <Badge variant={noisyCount > 0 ? "destructive" : "secondary"}>
              {noisyCount > 0 ? `检测到 ${noisyCount} 题含残字` : "数据洁净"}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={noisyCount > 0 ? "default" : "outline"}
            disabled={cleaningNoise}
            onClick={handleCleanNoiseRecords}
          >
            <Eraser className="size-3.5" />
            {cleaningNoise
              ? "正在清洗..."
              : `一键清洗「复制高亮」残字${noisyCount > 0 ? ` (${noisyCount} 题)` : ""}`}
          </Button>
          <Button variant="outline" size="sm" onClick={() => onNavigate("backup")}>
            <Cloud className="size-3.5" /> 前往 WebDAV 云端备份与导出
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
