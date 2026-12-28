import { useMemo, useState, useSyncExternalStore } from "react";
import {
  RiBrushLine,
  RiCheckLine,
  RiCloudLine,
  RiDeleteBin2Line,
  RiEyeLine,
  RiEyeOffLine,
  RiLinkM,
  RiSaveLine,
  RiSparkling2Line,
} from "@remixicon/react";
import { subscribeAccent, type AccentHue } from "@/components/application/theme/accent";
import { ThemeToggle } from "@/components/application/theme/theme-toggle";
import { Chip } from "@/components/base/badges/chip";
import { StatusDot } from "@/components/base/badges/status-dot";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Switch } from "@/components/base/switch/switch";
import { toast } from "@/components/base/toast/toast";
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
import { FEATURED_ACCENTS, getCurrentAccentHue, setGlobalAccent } from "@/lib/theme-sync";
import type { MistakeRecord, PageKey } from "@/lib/types";
import { cx } from "@/utils/cx";

interface SettingsViewProps {
  mistakes: MistakeRecord[];
  onRefresh: () => Promise<void>;
  onNavigate: (page: PageKey) => void;
}

const NOISE_DETECT_RE = /(?:复制高亮|取消高亮|清除高亮|高亮笔记|收起材料|展开材料)/;

export function SettingsView({ mistakes, onRefresh, onNavigate }: SettingsViewProps) {
  const activeHue = useSyncExternalStore(
    subscribeAccent,
    getCurrentAccentHue,
    () => "blue" as AccentHue,
  );

  // AI Model Config State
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
        <h1 className="text-title-1-semibold text-text-primary">系统设置</h1>
        <p className="text-body-regular text-text-secondary">
          集中管理外观主题、AI 视觉识别与复盘模型接口，以及历史数据维护工具
        </p>
      </header>

      {/* 1. Appearance Settings */}
      <section className="flex flex-col gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-card">
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-950/60 dark:text-accent-300">
            <RiBrushLine className="size-5" />
          </div>
          <div className="flex flex-col gap-0.5">
            <h2 className="text-headline-semibold text-text-primary">外观与主题</h2>
            <p className="text-caption-1-regular text-text-secondary">
              修改后实时同步至错题本、扩展弹窗与粉笔解析页工作台
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Dark/Light Mode */}
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-separator-border bg-background-secondary-default/55 p-4">
            <div className="flex flex-col gap-0.5">
              <span className="text-body-2-semibold text-text-primary">明暗外观模式</span>
              <span className="text-caption-1-regular text-text-tertiary">
                夜间刷题复盘推荐开启深色护眼模式
              </span>
            </div>
            <ThemeToggle appearance="sidebar-segmented" size="small" />
          </div>

          {/* Accent Color */}
          <div className="flex flex-col gap-2.5 rounded-2xl border border-separator-border bg-background-secondary-default/55 p-4">
            <div className="flex items-center justify-between">
              <span className="text-body-2-semibold text-text-primary">主题强调色</span>
              <span className="text-caption-1-medium text-text-tertiary">
                {FEATURED_ACCENTS.find((a) => a.hue === activeHue)?.label || activeHue}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="主题强调色">
              {FEATURED_ACCENTS.map((item) => {
                const selected = activeHue === item.hue;
                return (
                  <button
                    key={item.hue}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setGlobalAccent(item.hue)}
                    className={cx(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-caption-1-medium transition-all cursor-pointer",
                      selected
                        ? "border-accent-500 bg-accent-50/70 text-accent-700 dark:bg-accent-950/60 dark:text-accent-300"
                        : "border-separator-border bg-background-primary-default text-text-secondary hover:border-border-button-hover",
                    )}
                  >
                    <span
                      className="size-3 rounded-full shrink-0"
                      style={{ backgroundColor: item.dot }}
                    />
                    {item.label}
                    {selected && <RiCheckLine className="size-3.5" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 2. AI Model Settings */}
      <section className="flex flex-col gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-950/60 dark:text-accent-300">
              <RiSparkling2Line className="size-5" />
            </div>
            <div className="flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-headline-semibold text-text-primary">AI 视觉与复盘模型设置</h2>
                <Chip color={aiReady ? "lime" : "soft"} variant="caption">
                  {aiReady ? `已就绪 · ${aiCfg.model}` : "未配置 API Key"}
                </Chip>
              </div>
              <p className="text-caption-1-regular text-text-secondary">
                密钥仅存本机浏览器，经由扩展后台 Service Worker 代理直连（零 CORS 报错），用于单题/批量截图识别与智能解析
              </p>
            </div>
          </div>

          {aiStatus && (
            <div className="flex items-center gap-1.5 rounded-full border border-separator-border bg-background-secondary-default px-3 py-1">
              <StatusDot color={aiStatus.ok ? "green" : "yellow"} />
              <span className="max-w-xs truncate text-caption-1-medium text-text-secondary">
                {aiStatus.text}
              </span>
            </div>
          )}
        </div>

        {/* Provider Presets */}
        <div className="flex flex-col gap-2">
          <span className="text-body-2-semibold text-text-primary">选择服务商预设</span>
          <div className="flex flex-wrap gap-2">
            {AI_PROVIDER_PRESETS.map((p) => {
              const active = aiCfg.preset === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => handleSelectPreset(p.key)}
                  className={cx(
                    "rounded-xl border px-3 py-1.5 text-caption-1-semibold transition-all cursor-pointer",
                    active
                      ? "border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950/70 dark:text-accent-300"
                      : "border-separator-border bg-background-secondary-default text-text-secondary hover:border-border-button-hover hover:text-text-primary",
                  )}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          {currentPreset && (
            <span className="text-caption-1-regular text-text-tertiary">{currentPreset.hint}</span>
          )}
        </div>

        {/* Cloudflare Extra Fields */}
        {aiCfg.preset === "cloudflare" && (
          <div className="grid grid-cols-1 gap-3.5 rounded-2xl border border-accent-500/25 bg-accent-50/35 p-4 md:grid-cols-2 dark:bg-accent-950/20">
            <Input
              label="Cloudflare Account ID *"
              value={aiCfg.cfAccountId || ""}
              onChange={(v) =>
                setAiCfg((prev) => ({
                  ...prev,
                  cfAccountId: v,
                  baseUrl: buildCloudflareAiBaseUrl(v, prev.cfGateway || ""),
                }))
              }
              placeholder="32 位 Account ID（Dashboard URL 中获取）"
            />
            <Input
              label="AI Gateway 名称（可选，如 agw）"
              value={aiCfg.cfGateway || ""}
              onChange={(v) =>
                setAiCfg((prev) => ({
                  ...prev,
                  cfGateway: v,
                  baseUrl: buildCloudflareAiBaseUrl(prev.cfAccountId || "", v),
                }))
              }
              placeholder="留空直连 Workers AI，填 agw 走网关"
            />
            <div className="md:col-span-2 flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-caption-1-medium text-text-secondary mr-1">推荐视觉模型：</span>
              {CLOUDFLARE_VISION_MODELS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAiCfg((prev) => ({ ...prev, model: m.id }))}
                  className={cx(
                    "rounded-lg border px-2 py-0.5 text-caption-2-medium transition-colors cursor-pointer",
                    aiCfg.model === m.id
                      ? "border-accent-500 bg-accent-500 text-white"
                      : "border-separator-border bg-background-primary-default text-text-secondary hover:border-accent-400",
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Base URL, Model, API Key */}
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          <div className="md:col-span-2">
            <Input
              label="API Base URL（OpenAI 兼容 /v1 地址）"
              value={aiCfg.baseUrl}
              onChange={(v) => setAiCfg((prev) => ({ ...prev, baseUrl: v }))}
              placeholder="https://api.openai.com/v1"
            />
          </div>
          <Input
            label="视觉模型名称 (Model)"
            value={aiCfg.model}
            onChange={(v) => setAiCfg((prev) => ({ ...prev, model: v }))}
            placeholder="@cf/qwen/qwen3.8-27b"
          />
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Input
                label={aiCfg.preset === "cloudflare" ? "Cloudflare API Token *" : "API Key *"}
                type={showKey ? "text" : "password"}
                value={aiCfg.apiKey}
                onChange={(v) => setAiCfg((prev) => ({ ...prev, apiKey: v }))}
                placeholder={aiCfg.preset === "ollama" ? "本地 Ollama 可留空" : "sk-... 或 Cloudflare Token"}
              />
            </div>
            <Button
              variant="secondary"
              size="medium"
              iconOnly
              leadingIcon={showKey ? RiEyeOffLine : RiEyeLine}
              aria-label={showKey ? "隐藏密钥" : "显示密钥"}
              onClick={() => setShowKey((s) => !s)}
            />
          </div>
        </div>

        {/* Behavior Toggles */}
        <div className="flex flex-col gap-2.5 rounded-2xl border border-separator-border bg-background-secondary-default/55 p-4">
          <Switch
            size="sm"
            isSelected={aiCfg.autoRecognizeOnPaste}
            onChange={(checked) => {
              const next = { ...aiCfg, autoRecognizeOnPaste: checked };
              setAiCfg(next);
              saveAiConfig(next);
            }}
          >
            <span className="text-body-2-regular text-text-primary">
              粘贴或拖入截图后立即自动识别并填充表单
            </span>
          </Switch>
          <Switch
            size="sm"
            isSelected={aiCfg.generateAnalysisIfMissing}
            onChange={(checked) => {
              const next = { ...aiCfg, generateAnalysisIfMissing: checked };
              setAiCfg(next);
              saveAiConfig(next);
            }}
          >
            <span className="text-body-2-regular text-text-primary">
              截图不含解析时，由 AI 自动补充行测解题思路与答案
            </span>
          </Switch>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="secondary"
            size="small"
            leadingIcon={RiLinkM}
            disabled={testingAi}
            onClick={handleTestAi}
          >
            {testingAi ? "测试连接中..." : "测试模型连接"}
          </Button>
          <Button variant="primary" size="small" leadingIcon={RiSaveLine} onClick={handleSaveAi}>
            保存模型配置
          </Button>
        </div>
      </section>

      {/* 3. Data Maintenance & Shortcuts */}
      <section className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-card">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-status-lime-background text-status-lime-text">
              <RiDeleteBin2Line className="size-5" />
            </div>
            <div className="flex flex-col gap-0.5">
              <h2 className="text-headline-semibold text-text-primary">数据清洗与云端同步</h2>
              <p className="text-caption-1-regular text-text-secondary">
                修复旧版本从粉笔抓取材料时混入的「复制高亮」「取消高亮」等网页按钮残字，或前往配置 WebDAV 备份
              </p>
            </div>
          </div>
          <Chip color={noisyCount > 0 ? "orange" : "lime"} variant="caption">
            {noisyCount > 0 ? `检测到 ${noisyCount} 题含残字` : "数据洁净"}
          </Chip>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={noisyCount > 0 ? "primary" : "secondary"}
            size="small"
            leadingIcon={RiDeleteBin2Line}
            disabled={cleaningNoise}
            onClick={handleCleanNoiseRecords}
          >
            {cleaningNoise
              ? "正在清洗历史数据..."
              : `一键清洗「复制高亮」残字${noisyCount > 0 ? ` (${noisyCount} 题)` : ""}`}
          </Button>
          <Button
            variant="secondary"
            size="small"
            leadingIcon={RiCloudLine}
            onClick={() => onNavigate("backup")}
          >
            前往 WebDAV 云端备份与导出
          </Button>
        </div>
      </section>
    </div>
  );
}
