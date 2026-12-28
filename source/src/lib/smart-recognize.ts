import { ERROR_REASON_PRESETS, MODULES } from "./shared";

export type AiPresetKey =
  | "cloudflare"
  | "siliconflow"
  | "qwen"
  | "zhipu"
  | "gemini"
  | "openai"
  | "ollama"
  | "custom";

export interface AiPresetMeta {
  key: AiPresetKey;
  label: string;
  baseUrl: string;
  defaultModel: string;
  hint: string;
  requireKey: boolean;
}

export const CLOUDFLARE_VISION_MODELS = [
  { id: "@cf/qwen/qwen3.8-27b", label: "Qwen 3.8 27B（推荐·中文极强）" },
  { id: "@cf/google/gemma-4-26b-a4b-it", label: "Gemma 4 26B（多模态强推理）" },
  { id: "@cf/meta/llama-4-scout-17b-16e-instruct", label: "Llama 4 Scout（高速）" },
  { id: "@cf/mistralai/mistral-small-3.1-24b-instruct", label: "Mistral Small 3.1 24B" },
  { id: "@cf/deepseek-ai/deepseek-v4.1-flash-1214", label: "DeepSeek V4.1 Flash（Paid）" },
  { id: "@cf/meta/llama-3.2-11b-vision-instruct", label: "Llama 3.2 11B Vision" },
] as const;

export function buildCloudflareAiBaseUrl(accountId: string, gatewayName?: string): string {
  const acc = accountId.trim();
  const gw = (gatewayName || "").trim();
  if (!acc) return "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1";
  if (gw) {
    return `https://gateway.ai.cloudflare.com/v1/${acc}/${gw}/workers-ai/v1`;
  }
  return `https://api.cloudflare.com/client/v4/accounts/${acc}/ai/v1`;
}

export const AI_PROVIDER_PRESETS: readonly AiPresetMeta[] = [
  {
    key: "cloudflare",
    label: "Cloudflare Workers AI",
    baseUrl: "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1",
    defaultModel: "@cf/qwen/qwen3.8-27b",
    hint: "每天 10,000 Neurons 免费额度，推荐 Qwen 3.8 27B / Gemma 4 26B（支持可选 AI Gateway）",
    requireKey: true,
  },
  {
    key: "siliconflow",
    label: "硅基流动 SiliconFlow",
    baseUrl: "https://api.siliconflow.cn/v1",
    defaultModel: "Qwen/Qwen2.5-VL-72B-Instruct",
    hint: "国内直连速度快，支持 Qwen2.5-VL / GLM-4.1V",
    requireKey: true,
  },
  {
    key: "qwen",
    label: "通义千问 DashScope",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    defaultModel: "qwen-vl-max-latest",
    hint: "阿里云百炼 OpenAI 兼容接口，中文行测识别极准",
    requireKey: true,
  },
  {
    key: "zhipu",
    label: "智谱清言 BigModel",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    defaultModel: "glm-4v-flash",
    hint: "GLM-4V-Flash 免费额度充足，适合高频截图录题",
    requireKey: true,
  },
  {
    key: "gemini",
    label: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-2.5-flash",
    hint: "Gemini OpenAI 兼容端点，图推与公式解析强",
    requireKey: true,
  },
  {
    key: "openai",
    label: "OpenAI 官方 / 中转",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    hint: "支持任意 OpenAI 兼容中转站（直接改 Base URL）",
    requireKey: true,
  },
  {
    key: "ollama",
    label: "本地 Ollama（离线）",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "qwen2.5vl:7b",
    hint: "完全本地运行无需 API Key，需先运行 ollama pull qwen2.5vl",
    requireKey: false,
  },
  {
    key: "custom",
    label: "自定义 OpenAI 兼容",
    baseUrl: "",
    defaultModel: "",
    hint: "填写任意支持 Vision 的 /v1 接口地址与模型名",
    requireKey: true,
  },
] as const;

export interface AiVisionConfig {
  preset: AiPresetKey;
  baseUrl: string;
  apiKey: string;
  model: string;
  cfAccountId?: string;
  cfGateway?: string;
  autoRecognizeOnPaste: boolean;
  generateAnalysisIfMissing: boolean;
}

export interface RecognizedQuestion {
  module?: string;
  examTitle?: string;
  keypoint?: string;
  stemText?: string;
  options?: {
    A?: string;
    B?: string;
    C?: string;
    D?: string;
  };
  correctKey?: string;
  yourKey?: string;
  analysisText?: string;
  suggestedReasons?: string[];
  sourceEngine: "ai-vision" | "offline-text";
  filledFields: string[];
}

const STORAGE_KEY = "xingce_ai_vision_cfg_v1";

export const DEFAULT_AI_CONFIG: AiVisionConfig = {
  preset: "zhipu",
  baseUrl: "https://open.bigmodel.cn/api/paas/v4",
  apiKey: "",
  model: "glm-4v-flash",
  autoRecognizeOnPaste: true,
  generateAnalysisIfMissing: true,
};

function migrateDeprecatedModel(cfg: AiVisionConfig): AiVisionConfig {
  if (cfg.model === "@cf/google/gemma-3-12b-it") {
    return { ...cfg, model: "@cf/qwen/qwen3.8-27b" };
  }
  return cfg;
}

export function loadAiConfig(): AiVisionConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return migrateDeprecatedModel({ ...DEFAULT_AI_CONFIG, ...JSON.parse(raw) });
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_AI_CONFIG };
}

export async function loadAiConfigAsync(): Promise<AiVisionConfig> {
  const local = loadAiConfig();
  try {
    const res = await chrome.storage?.local?.get([STORAGE_KEY]);
    if (res?.[STORAGE_KEY]) {
      return migrateDeprecatedModel({ ...DEFAULT_AI_CONFIG, ...res[STORAGE_KEY] });
    }
  } catch {
    // ignore
  }
  return local;
}

export function saveAiConfig(cfg: AiVisionConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    chrome.storage?.local?.set({ [STORAGE_KEY]: cfg });
  } catch {
    // ignore
  }
}

export function isAiConfigReady(cfg: AiVisionConfig): boolean {
  if (!cfg.baseUrl.trim() || !cfg.model.trim()) return false;
  if (cfg.baseUrl.includes("<ACCOUNT_ID>")) return false;
  if (cfg.preset === "ollama") return true;
  return Boolean(cfg.apiKey.trim());
}

function normalizeModuleName(raw?: string, fallbackText = ""): string | undefined {
  const s = `${raw || ""}`.trim();
  for (const m of MODULES) {
    if (s === m || s.includes(m)) return m;
  }
  if (/言语|逻辑填空|片段阅读|中心理解|语句排序|选词/.test(s)) return "言语理解与表达";
  if (/判断|图推|图形|类比|定义|逻辑判断|削弱|加强|推理/.test(s)) return "判断推理";
  if (/资料|统计|比重|增长率|基期|现期|倍数/.test(s)) return "资料分析";
  if (/数量|数学|工程|行程|概率|排列|几何|利润/.test(s)) return "数量关系";
  if (/政治|马克思|习近平|党建|二十大|哲学|思政/.test(s)) return "政治理论";
  if (/常识|法律|宪法|历史|地理|科技|人文/.test(s)) return "常识判断";

  if (fallbackText) {
    return inferModuleAndKeypoint(fallbackText).module;
  }
  return undefined;
}

export function inferModuleAndKeypoint(text: string): {
  module?: string;
  keypoint?: string;
  suggestedReasons: string[];
} {
  const t = text || "";
  const suggestedReasons: string[] = [];

  if (/(依次填入|画横线|横线部分|最恰当的一项|填入空格)/.test(t)) {
    return { module: "言语理解与表达", keypoint: "逻辑填空", suggestedReasons: ["词语辨析"] };
  }
  if (/(这段文字|文段意在|主旨|最适合做.*标题|接下来最可能|语句排序|填入画横线处的句子)/.test(t)) {
    const kp = /标题/.test(t)
      ? "标题填入"
      : /接下来/.test(t)
        ? "接语选择"
        : /排序/.test(t)
          ? "语句排序"
          : "中心理解";
    return { module: "言语理解与表达", keypoint: kp, suggestedReasons: ["审题失误"] };
  }
  if (/(最能质疑|最能削弱|最能支持|最能加强|由此可以推出|前提|假设|哪项为真)/.test(t)) {
    const kp = /(质疑|削弱)/.test(t)
      ? "逻辑判断 · 削弱论证"
      : /(支持|加强)/.test(t)
        ? "逻辑判断 · 加强论证"
        : "逻辑判断 · 推理";
    return { module: "判断推理", keypoint: kp, suggestedReasons: ["陷入陷阱"] };
  }
  if (/(根据上述定义|下列属于|下列不属于|定义判断)/.test(t)) {
    return { module: "判断推理", keypoint: "定义判断", suggestedReasons: ["审题失误"] };
  }
  if (/(从所给的四个选项中|图形|问号处|折叠|立体|视图|笔画数)/.test(t)) {
    return { module: "判断推理", keypoint: "图形推理", suggestedReasons: ["图推规律盲区"] };
  }
  if (/(：.*：|之于.*相当于)/.test(t)) {
    return { module: "判断推理", keypoint: "类比推理", suggestedReasons: ["概念不清"] };
  }
  if (/(同比增长|同比下降|环比|基期|现期|比重|百分点|平均数|顺差|逆差|亿元|万吨|产值)/.test(t)) {
    const kp = /比重/.test(t)
      ? "比重计算"
      : /平均/.test(t)
        ? "平均数问题"
        : /增长率|增速/.test(t)
          ? "增长率计算"
          : "资料综合分析";
    return { module: "资料分析", keypoint: kp, suggestedReasons: ["计算粗心"] };
  }
  if (/(甲乙|甲、乙|单独完成|速度|相向而行|利润率|售价|成本|概率|至少|排列|组合|余数|浓度|方程)/.test(t)) {
    const kp = /单独完成|效率/.test(t)
      ? "工程问题"
      : /速度|相向|追及/.test(t)
        ? "行程问题"
        : /利润|售价|打折/.test(t)
          ? "经济利润"
          : /概率/.test(t)
            ? "概率问题"
            : "数学运算";
    return { module: "数量关系", keypoint: kp, suggestedReasons: ["公式遗忘"] };
  }
  if (/(高质量发展|新质生产力|中国式现代化|党的二十|中国特色社会主义|马克思主义|辩证法|唯物|首要任务|根本遵循)/.test(t)) {
    return { module: "政治理论", keypoint: "时政与理论", suggestedReasons: ["概念不清"] };
  }
  if (/(下列.*说法正确|下列.*说法错误|宪法|民法典|刑法|行政法|诗句|朝代|节气|物理|化学|生物)/.test(t)) {
    return { module: "常识判断", keypoint: "综合常识", suggestedReasons: ["概念不清"] };
  }
  return { module: undefined, keypoint: undefined, suggestedReasons };
}

/**
 * 离线文本智能识别：粘贴一整段题目（含题干、A/B/C/D选项、答案、解析、考点）自动拆分回填
 */
export function parseRawQuestionText(rawInput: string): RecognizedQuestion {
  const raw = String(rawInput || "")
    .replace(/\r\n/g, "\n")
    .replace(/\u00a0/g, " ")
    .trim();

  if (!raw) {
    return { sourceEngine: "offline-text", filledFields: [] };
  }

  let body = raw;
  let analysisText = "";
  let keypoint = "";
  let examTitle = "";
  let correctKey = "";
  let yourKey = "";

  // 1. 提取答案字段
  const correctMatches = [
    body.match(/(?:正确\s*答案|参考\s*答案|标准\s*答案)\s*[：:是为]?\s*([A-D])/i),
    body.match(/故正确答案为\s*([A-D])/i),
    body.match(/(?:^|\n)\s*答案\s*[：:]\s*([A-D])/i),
  ];
  for (const m of correctMatches) {
    if (m?.[1]) {
      correctKey = m[1].toUpperCase();
      break;
    }
  }

  const yourMatch = body.match(/(?:你的\s*答案|我的\s*答案|错选|所选答案)\s*[：:是为]?\s*([A-D])/i);
  if (yourMatch?.[1]) {
    yourKey = yourMatch[1].toUpperCase();
  }

  // 2. 提取考点 / 来源
  const kpMatch = body.match(/(?:^|\n)\s*(?:【?考点】?|知识点)\s*[：:]?\s*([^\n]+)/);
  if (kpMatch?.[1]) {
    keypoint = kpMatch[1].trim();
    body = body.replace(kpMatch[0], "\n");
  }

  const srcMatch = body.match(/(?:^|\n)\s*(?:【?来源】?|真题来源|试卷)\s*[：:]?\s*([^\n]+)/);
  if (srcMatch?.[1]) {
    examTitle = srcMatch[1].trim();
    body = body.replace(srcMatch[0], "\n");
  }

  // 3. 分离解析段
  const anaIdx = body.search(/(?:^|\n)\s*(?:【?(?:答案)?解析】?|解析\s*[：:]|解题思路\s*[：:])/);
  if (anaIdx >= 0) {
    const anaPart = body.slice(anaIdx);
    analysisText = anaPart
      .replace(/^\s*(?:【?(?:答案)?解析】?|解析\s*[：:]?|解题思路\s*[：:]?)\s*/, "")
      .trim();
    body = body.slice(0, anaIdx).trim();
  }

  // 清理答案统计行（如 "正确答案 A 你的答案 C 全站正确率 45%"）
  body = body
    .replace(/(?:^|\n)\s*(?:正确答案|参考答案|你的答案|我的答案|全站正确率|答题用时|易错项)[^\n]*/g, "")
    .trim();

  // 4. 分离 A/B/C/D 选项
  const options: { A?: string; B?: string; C?: string; D?: string } = {};
  let stemText = body;

  // 优先按行匹配 A./A、/A:/(A)/A空格
  const optRegex = /(?:^|\n|\s{2,})(?:[（(]?([A-D])[)）.\s、：:]+)\s*/g;
  const hits: Array<{ key: "A" | "B" | "C" | "D"; start: number; contentStart: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = optRegex.exec(body)) !== null) {
    const key = match[1].toUpperCase() as "A" | "B" | "C" | "D";
    // 确保按 A -> B -> C -> D 顺序递增，避免误命中题干中的字母
    const expectedOrder = ["A", "B", "C", "D"];
    const nextExpected = expectedOrder[hits.length];
    if (key === nextExpected) {
      hits.push({
        key,
        start: match.index,
        contentStart: match.index + match[0].length,
      });
    } else if (hits.length === 0 && key === "A") {
      hits.push({
        key,
        start: match.index,
        contentStart: match.index + match[0].length,
      });
    }
  }

  if (hits.length >= 2) {
    stemText = body.slice(0, hits[0].start).trim();
    for (let i = 0; i < hits.length; i++) {
      const cur = hits[i];
      const end = i + 1 < hits.length ? hits[i + 1].start : body.length;
      options[cur.key] = body.slice(cur.contentStart, end).replace(/\s+/g, " ").trim();
    }
  }

  // 清理题干开头的题号与题型标记
  stemText = stemText
    .replace(/^\s*\d+\s*[.、．]\s*/, "")
    .replace(/^\s*(?:【|\[|（|\()?(?:单选题|多选题|判断题)(?:】|\]|）|\))?\s*/, "")
    .trim();

  const inferred = inferModuleAndKeypoint(`${stemText} ${analysisText} ${keypoint}`);
  const finalModule = normalizeModuleName("", `${stemText} ${analysisText} ${keypoint}`) || inferred.module;
  const finalKeypoint = keypoint || inferred.keypoint || "";

  const filledFields: string[] = [];
  if (finalModule) filledFields.push("所属模块");
  if (examTitle) filledFields.push("来源试卷");
  if (finalKeypoint) filledFields.push("细分考点");
  if (stemText) filledFields.push("题干");
  if (Object.values(options).some(Boolean)) filledFields.push("A-D 选项");
  if (correctKey) filledFields.push(`正解 ${correctKey}`);
  if (yourKey) filledFields.push(`错选 ${yourKey}`);
  if (analysisText) filledFields.push("解析");

  return {
    module: finalModule,
    examTitle: examTitle || undefined,
    keypoint: finalKeypoint || undefined,
    stemText: stemText || undefined,
    options: Object.keys(options).length ? options : undefined,
    correctKey: correctKey || undefined,
    yourKey: yourKey || undefined,
    analysisText: analysisText || undefined,
    suggestedReasons: inferred.suggestedReasons,
    sourceEngine: "offline-text",
    filledFields,
  };
}

function normalizeBaseUrl(url: string): string {
  let clean = url.trim().replace(/\/+$/, "");
  // 兼容 Cloudflare Workers AI 漏写 /v1 的情况
  if (/^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/[^/]+\/ai$/i.test(clean)) {
    clean = `${clean}/v1`;
  }
  if (/^https:\/\/gateway\.ai\.cloudflare\.com\/v1\/[^/]+\/[^/]+\/workers-ai$/i.test(clean)) {
    clean = `${clean}/v1`;
  }
  return clean;
}

async function postAiJson(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; status: number; statusText: string; text: string }> {
  // 优先走 MV3 Background Service Worker 代理请求，彻底规避浏览器页面级 CORS 预检拦截
  try {
    if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
      const proxyRes = await new Promise<{
        ok?: boolean;
        status?: number;
        statusText?: string;
        text?: string;
        error?: string;
        unsupported?: boolean;
      }>((resolve) => {
        chrome.runtime.sendMessage(
          { type: "AI_FETCH", url, headers, body },
          (resp) => {
            if (chrome.runtime.lastError) {
              resolve({ unsupported: true, error: chrome.runtime.lastError.message });
            } else if (!resp || String(resp.error || "").includes("Unknown message type")) {
              resolve({ unsupported: true });
            } else {
              resolve(resp);
            }
          },
        );
      });
      if (!proxyRes.unsupported) {
        if (proxyRes.error && !proxyRes.status) {
          throw new Error(proxyRes.error);
        }
        return {
          ok: Boolean(proxyRes.ok),
          status: proxyRes.status || 0,
          statusText: proxyRes.statusText || "",
          text: proxyRes.text || "",
        };
      }
    }
  } catch (err) {
    if (err instanceof Error && !/Failed to fetch/i.test(err.message)) {
      throw err;
    }
  }

  try {
    const resp = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    return {
      ok: resp.ok,
      status: resp.status,
      statusText: resp.statusText,
      text: await resp.text().catch(() => ""),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/Failed to fetch/i.test(msg)) {
      throw new Error(
        "网络请求被拦截 (Failed to fetch)：请先在 edge://extensions/ 点击扩展的「重新加载」以激活网络权限，并确认 API Base URL 完整（如结尾含 /ai/v1）。",
      );
    }
    throw err;
  }
}

function extractJsonFromModelText(text: string): Record<string, unknown> {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("模型未返回有效 JSON 格式，请更换支持视觉理解的模型重试");
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

/**
 * AI 视觉多模态识别：将一张或多张题目截图发给 OpenAI 兼容 Vision 接口，直接结构化抽取全部字段
 */
export async function recognizeImagesWithAI(
  images: string[],
  config: AiVisionConfig,
): Promise<RecognizedQuestion> {
  if (!images.length) {
    throw new Error("请先粘贴或上传题目截图");
  }
  if (!isAiConfigReady(config)) {
    throw new Error("请先在「AI 识别配置」中填写 API 地址、模型名与 API Key");
  }

  const endpoint = `${normalizeBaseUrl(config.baseUrl)}/chat/completions`;
  const systemPrompt = [
    "你是中国公务员行测错题整理专家。请精准识别用户上传的题目截图（可能来自粉笔App/网页、试卷照片或PDF），并仅返回一个严格的 JSON 对象（不要输出任何额外解释文字）。",
    `module 必须从以下 6 个名称中选一个：${MODULES.join("、")}。`,
    `suggestedReasons 可从以下标签中选 0~2 个最贴切的：${ERROR_REASON_PRESETS.join("、")}。`,
    "注意识别粉笔截图中的视觉线索：绿色圈/绿色对勾通常是正确答案(correctKey)，红色圈/红色叉通常是用户的错选(yourKey)；若截图里有「正确答案」「你的答案」统计栏则直接提取。",
    "逻辑填空题干中的横线请统一写作 ______。",
    config.generateAnalysisIfMissing
      ? "如果截图中包含解析文字，请完整提取到 analysisText；如果截图中没有解析，请基于行测解题逻辑在 analysisText 中给出简明清晰的解析并推断 correctKey。"
      : "如果截图中包含解析文字，请完整提取到 analysisText；如果没有解析则留空字符串。",
    "返回 JSON 结构：",
    '{"module":"","examTitle":"","keypoint":"","stemText":"","options":{"A":"","B":"","C":"","D":""},"correctKey":"","yourKey":"","analysisText":"","suggestedReasons":[]}',
  ].join("\n");

  const userContent: Array<Record<string, unknown>> = [
    {
      type: "text",
      text: "请识别以下行测题目截图并输出严格 JSON：",
    },
    ...images.slice(0, 4).map((url) => ({
      type: "image_url",
      image_url: { url },
    })),
  ];

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }

  const resp = await postAiJson(endpoint, headers, {
    model: config.model.trim(),
    temperature: 0.1,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ],
  });

  if (!resp.ok) {
    throw new Error(`AI 接口请求失败 (HTTP ${resp.status})：${resp.text.slice(0, 220) || resp.statusText}`);
  }

  const data = JSON.parse(resp.text || "{}");
  const content: string = data?.choices?.[0]?.message?.content || "";
  if (!content) {
    throw new Error("AI 返回内容为空，请确认所选模型支持图片视觉输入 (Vision)");
  }

  const parsed = extractJsonFromModelText(content);
  const rawOpts = (parsed.options || {}) as Record<string, unknown>;
  const options = {
    A: String(rawOpts.A || "").trim() || undefined,
    B: String(rawOpts.B || "").trim() || undefined,
    C: String(rawOpts.C || "").trim() || undefined,
    D: String(rawOpts.D || "").trim() || undefined,
  };
  const stemText = String(parsed.stemText || "").trim() || undefined;
  const analysisText = String(parsed.analysisText || "").trim() || undefined;
  const examTitle = String(parsed.examTitle || "").trim() || undefined;
  const keypoint = String(parsed.keypoint || "").trim() || undefined;
  const module = normalizeModuleName(
    String(parsed.module || ""),
    `${stemText || ""} ${analysisText || ""} ${keypoint || ""}`,
  );
  const cleanKey = (v: unknown) => {
    const m = String(v || "").toUpperCase().match(/[A-D]/);
    return m ? m[0] : undefined;
  };
  const correctKey = cleanKey(parsed.correctKey);
  const yourKey = cleanKey(parsed.yourKey);
  const validReasonSet = new Set<string>(ERROR_REASON_PRESETS);
  const suggestedReasons = Array.isArray(parsed.suggestedReasons)
    ? parsed.suggestedReasons.map(String).filter((r) => validReasonSet.has(r))
    : [];

  const filledFields: string[] = [];
  if (module) filledFields.push("所属模块");
  if (examTitle) filledFields.push("试卷来源");
  if (keypoint) filledFields.push("细分考点");
  if (stemText) filledFields.push("题干");
  if (options.A || options.B || options.C || options.D) filledFields.push("A-D 选项");
  if (correctKey) filledFields.push(`正解 ${correctKey}`);
  if (yourKey) filledFields.push(`错选 ${yourKey}`);
  if (analysisText) filledFields.push("解析");

  return {
    module,
    examTitle,
    keypoint,
    stemText,
    options,
    correctKey,
    yourKey,
    analysisText,
    suggestedReasons,
    sourceEngine: "ai-vision",
    filledFields,
  };
}

export async function testAiConnection(config: AiVisionConfig): Promise<string> {
  if (!isAiConfigReady(config)) {
    throw new Error("请先填写完整的 Base URL、模型名与 API Key");
  }
  const endpoint = `${normalizeBaseUrl(config.baseUrl)}/chat/completions`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }
  const resp = await postAiJson(endpoint, headers, {
    model: config.model.trim(),
    max_tokens: 16,
    messages: [{ role: "user", content: "hi" }],
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}: ${resp.text.slice(0, 180) || resp.statusText}`);
  }
  return `连接成功（${config.model}）`;
}

/**
 * 将一段包含多道题目的文本按题号或分隔线切分为多个独立题目并逐题解析
 */
export function splitMultiQuestionText(rawInput: string): RecognizedQuestion[] {
  const raw = String(rawInput || "")
    .replace(/\r\n/g, "\n")
    .trim();
  if (!raw) return [];

  let chunks: string[] = [];
  if (/\n\s*---+\s*\n/.test(raw)) {
    chunks = raw.split(/\n\s*---+\s*\n/).map((s) => s.trim()).filter(Boolean);
  } else {
    // 按行首题号（如 "1."、"2、"、"55."、"第1题"）切分，同时避免把解析内部的 "1." 误切
    const lines = raw.split("\n");
    const starts: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      const isQStart =
        /^(?:第\s*\d+\s*题|【?\d+】?[.、．]\s*\S|\d{1,3}\s*[.、．]\s*(?:[（(\[【]?(?:单选|多选|判断)|[\u4e00-\u9fa5]{3,}))/.test(
          line,
        );
      if (isQStart) {
        // 如果上一行刚出现「解析」，则跳过解析内部的编号
        const prev = i > 0 ? lines[i - 1].trim() : "";
        if (!/^(?:【?(?:答案)?解析】?|解析[：:]|解题思路)/.test(prev)) {
          starts.push(i);
        }
      }
    }
    if (starts.length >= 2) {
      for (let k = 0; k < starts.length; k++) {
        const from = starts[k];
        const to = k + 1 < starts.length ? starts[k + 1] : lines.length;
        const block = lines.slice(from, to).join("\n").trim();
        if (block.length > 8) chunks.push(block);
      }
    } else {
      chunks = [raw];
    }
  }

  return chunks
    .map((c) => parseRawQuestionText(c))
    .filter((r) => Boolean(r.stemText || r.options?.A || r.analysisText));
}

