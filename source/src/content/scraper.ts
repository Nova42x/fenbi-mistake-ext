import { buildQuestionId, cleanFenbiNoiseHtml, cleanFenbiNoiseText, hashText, normalizeMediaHtml } from "@/lib/shared";
import type { ExamModuleStat, MistakeRecord, QuestionOption, ScrapedQuestion } from "@/lib/types";

export const SOLUTION_PATH_RE = /\/ti\/exam\/solution\//;

export function isSolutionPage(): boolean {
  return SOLUTION_PATH_RE.test(window.location.pathname);
}

export function detectExamTitle(): string {
  const clean = (s?: string | null) =>
    (s || "")
      .replace(/\s+/g, " ")
      .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, "")
      .replace(/A{1,}(aA*)*/g, "")
      .replace(/分屏|下载|设置|返回/g, "")
      .replace(/\s+/g, " ")
      .trim();

  const specific = [
    document.querySelector(
      '[class*="header-title"], [class*="paper-name"], [class*="exam-name"], [class*="title-text"]',
    )?.textContent,
    document.querySelector("header")?.textContent,
    document.title,
  ];
  for (const c of specific) {
    const t = clean(c);
    if (t && t.length >= 4 && !/^粉笔题库$/.test(t)) {
      return t.slice(0, 60);
    }
  }
  return "粉笔行测模考解析";
}

export function inferModuleFromExamTitle(title: string): string {
  const t = String(title || "");
  const known = ["政治理论", "常识判断", "数量关系", "言语理解与表达", "判断推理", "资料分析"];
  for (const m of known) {
    if (t.includes(m)) return m;
  }
  if (t.includes("言语")) return "言语理解与表达";
  if (
    t.includes("判断") ||
    t.includes("图推") ||
    t.includes("类比") ||
    t.includes("定义") ||
    t.includes("逻辑")
  ) {
    return "判断推理";
  }
  if (t.includes("资料")) return "资料分析";
  if (t.includes("数量") || t.includes("数学")) return "数量关系";
  if (t.includes("常识")) return "常识判断";
  if (t.includes("政治")) return "政治理论";
  return "试题";
}

function extractMaterialInfo(tiEl: Element): { html: string; text: string } {
  const candidates = Array.from(
    tiEl.querySelectorAll(
      'app-material, [class*="material-content"], [class*="material-body"], [class*="material-text"]',
    ),
  );
  if (!candidates.length) return { html: "", text: "" };
  let best: Element | null = null;
  let bestScore = -1;
  for (const c of candidates) {
    if (c.closest("app-question-choice, .solution-choice-container, app-result-common")) continue;
    const len = (c.textContent || "").replace(/\s+/g, "").length;
    const rich = c.querySelectorAll("table").length * 500 + c.querySelectorAll("img").length * 300;
    const score = len + rich;
    if (score > bestScore && score > 10) {
      best = c;
      bestScore = score;
    }
  }
  if (!best) return { html: "", text: "" };
  const clone = best.cloneNode(true) as Element;
  // 移除粉笔材料区悬浮工具条 / 高亮操作按钮（如“复制高亮”“取消高亮”等）
  clone
    .querySelectorAll(
      'button, [role="button"], [class*="highlight-tool"], [class*="highlight-menu"], [class*="highlight-btn"], [class*="copy-btn"], [class*="copy-high"], [class*="tooltip"], [class*="popover"], app-highlight-bar, app-material-toolbar',
    )
    .forEach((node) => node.remove());
  const noiseOnlyRe = /^(?:复制高亮|取消高亮|清除高亮|高亮笔记|高亮|复制|标记|收起材料|展开材料|\s)+$/;
  Array.from(clone.querySelectorAll("*")).forEach((el) => {
    if (el.querySelector("img, table, svg, canvas")) return;
    const t = (el.textContent || "").trim();
    if (t && noiseOnlyRe.test(t)) {
      el.remove();
    }
  });
  return {
    html: cleanFenbiNoiseHtml(normalizeMediaHtml(clone.innerHTML)),
    text: cleanFenbiNoiseText((clone.textContent || "").replace(/\s+/g, " ").trim()),
  };
}

function parseSingleSubQuestion(params: {
  tiEl: Element;
  choiceApp: Element;
  solEl: Element | null;
  splitLeft: Element | null;
  seqNum: number;
  currentModule: string;
  materialHtml: string;
  materialText: string;
  materialGroupId: string;
  resultLen: number;
}): ScrapedQuestion {
  const {
    tiEl,
    choiceApp,
    solEl,
    splitLeft,
    seqNum,
    currentModule,
    materialHtml,
    materialText,
    materialGroupId,
    resultLen,
  } = params;

  let status: "correct" | "wrong" | "unknown" = "unknown";
  if (splitLeft?.classList.contains("correct")) status = "correct";
  else if (splitLeft?.classList.contains("wrong")) status = "wrong";

  const headerTxt = (choiceApp.parentElement?.textContent || "").trim();
  let qNum = seqNum;
  if (!materialGroupId) {
    const indexNode =
      choiceApp.querySelector('[class*="question-index"], [class*="index"]') ||
      choiceApp
        .closest(".draft-sheet-body, .split-left, .question-item")
        ?.querySelector('[class*="question-index"], [class*="index"]');
    const numMatch = (indexNode?.textContent || "").match(/\d+/);
    if (numMatch) qNum = Number(numMatch[0]);
  }
  const typeMatch = (splitLeft?.textContent || headerTxt).match(/(单选题|多选题|判断题)/);
  const qType = typeMatch ? typeMatch[1] : "单选题";

  const stemEl = choiceApp.querySelector("app-format-html");
  const stemHtml = stemEl ? normalizeMediaHtml(stemEl.innerHTML) : "";
  const stemText = (stemEl?.textContent || "").trim();

  const options: QuestionOption[] = [];
  let correctKey = "";
  let yourKey = "";
  choiceApp.querySelectorAll("li.choice-radio").forEach((li) => {
    const badge = li.querySelector(".input-radio");
    const key = (badge?.textContent || "").trim().slice(0, 1);
    const cls = badge?.className || "";
    const isCorrect = /\bcorrect\b|\bcorrectLost\b/.test(cls);
    const isWrong = /\bwrong\b/.test(cls);
    if (isCorrect) correctKey = key;
    if (isWrong) yourKey = key;
    const p = li.querySelector("label p");
    const html = p ? normalizeMediaHtml(p.innerHTML) : "";
    const text = (p?.textContent || "").trim();
    const hasMedia = Boolean(p?.querySelector("img, svg"));
    options.push({ key, isCorrect, isWrong, html, text, hasMedia });
  });

  const solScope = solEl || tiEl;
  let accuracy = "";
  let time = "";
  let errorProne = "";
  solScope.querySelectorAll(".overall-item").forEach((item) => {
    const t = (item.querySelector(".overall-item-title")?.textContent || "").trim();
    const v = (item.querySelector(".overall-item-value")?.textContent || "")
      .replace(/\s+/g, "")
      .trim();
    if (t.includes("正确答案") && v) correctKey = v.slice(0, 1);
    if (t.includes("你的答案") && v) yourKey = v.slice(0, 1);
    if (t.includes("正确率")) accuracy = v;
    if (t.includes("用时")) time = v;
    if (t.includes("易错项")) errorProne = v;
  });

  const hasWrongOption = options.some((o) => o.isWrong);
  const hasCorrectLost = options.some((o) => o.isCorrect && o.key !== yourKey && Boolean(yourKey));
  if (correctKey && yourKey) {
    status = correctKey === yourKey ? "correct" : "wrong";
  } else if (hasWrongOption || hasCorrectLost) {
    status = "wrong";
  } else if (options.some((o) => o.isCorrect)) {
    status = "correct";
    if (!yourKey && correctKey) yourKey = correctKey;
  }

  let analysisRawText = "";
  let analysisRawHtml = "";
  let analysisHasMedia = false;
  let keypoint = "";
  let source = "";
  let note = "";

  solScope.querySelectorAll("app-result-common section.result-common-section").forEach((sec) => {
    if (sec.querySelector("app-discussion-preview")) return;
    const head = (sec.querySelector(".result-common-section-head")?.textContent || "").trim();
    const body = sec.querySelector(".result-common-section-head")?.nextElementSibling as
      | HTMLElement
      | null;
    if (head === "解析" && body) {
      analysisRawText = (body.innerText || body.textContent || "").trim();
      analysisRawHtml = normalizeMediaHtml(body.innerHTML);
      analysisHasMedia = Boolean(body.querySelector("img, svg, canvas, table, math, .katex"));
    } else if (head === "考点" && body) {
      keypoint = (body.textContent || "").replace(/\s+/g, " ").trim();
    } else if (head === "来源" && body) {
      source = (body.textContent || "").replace(/\s+/g, " ").trim();
    } else if (head === "笔记" && body) {
      note = (body.textContent || "").replace(/\s+/g, " ").trim();
    }
  });

  const isClozeOptions =
    options.length >= 2 &&
    options.every(
      (o) => !o.hasMedia && /^[\u4e00-\u9fa5]{2,7}(\s+[\u4e00-\u9fa5]{2,7}){1,3}$/.test(o.text),
    );
  const parsedOptions = options.map((o) => ({
    ...o,
    words: isClozeOptions ? o.text.split(/\s+/) : null,
  }));

  const item: ScrapedQuestion = {
    idx: resultLen,
    num: qNum,
    module: currentModule,
    type: qType,
    loaded: true,
    status,
    stemHtml,
    stemText,
    materialHtml: materialHtml || "",
    materialText: materialText || "",
    materialGroupId: materialGroupId || "",
    options: parsedOptions,
    isClozeOptions,
    correctKey,
    yourKey,
    accuracy,
    time,
    errorProne,
    analysisRawText,
    analysisRawHtml,
    analysisHasMedia,
    keypoint,
    source,
    note,
    uid: "",
    el: choiceApp || tiEl,
  };
  item.uid = buildQuestionId(item);
  return item;
}

export function extractQuestionsFromDom(examTitle: string): ScrapedQuestion[] {
  const container = document.querySelector(".tis-container");
  if (!container) return [];

  const result: ScrapedQuestion[] = [];
  let currentModule = inferModuleFromExamTitle(examTitle);
  let seqNum = 0;
  let matGroupSeq = 0;

  Array.from(container.children).forEach((child) => {
    if (child.classList.contains("chapter-container")) {
      const raw = (child.textContent || "").replace(/\s+/g, " ").trim();
      const m = raw.match(/^([^\s(（]+(?:\s*[^\s(（]+)?)/);
      if (m) currentModule = m[1].replace(/[（(]\d+题[)）]/, "").trim();
      return;
    }
    if (!child.classList.contains("ti")) return;

    const choiceApps = Array.from(child.querySelectorAll("app-question-choice"));
    const solContainers = Array.from(child.querySelectorAll(".solution-choice-container"));

    if (choiceApps.length === 0) {
      seqNum += 1;
      const splitLeft = child.querySelector(".split-left");
      let status: "correct" | "wrong" | "unknown" = "unknown";
      if (splitLeft?.classList.contains("correct")) status = "correct";
      else if (splitLeft?.classList.contains("wrong")) status = "wrong";
      result.push({
        idx: result.length,
        num: seqNum,
        module: currentModule,
        type: "单选题",
        loaded: false,
        status,
        stemHtml: "",
        stemText: "",
        materialHtml: "",
        materialText: "",
        materialGroupId: "",
        options: [],
        isClozeOptions: false,
        correctKey: "",
        yourKey: "",
        accuracy: "",
        time: "",
        errorProne: "",
        analysisRawText: "",
        analysisRawHtml: "",
        analysisHasMedia: false,
        keypoint: "",
        source: "",
        note: "",
        uid: "",
        el: child,
      });
      return;
    }

    if (choiceApps.length > 1) {
      matGroupSeq += 1;
      const groupId = `mat-g${matGroupSeq}`;
      const mat = extractMaterialInfo(child);

      choiceApps.forEach((ca, subIdx) => {
        seqNum += 1;
        const splitLeft = ca.closest(".split-left");
        const pairedSol =
          solContainers[subIdx] ||
          splitLeft?.nextElementSibling?.querySelector?.(".solution-choice-container") ||
          null;

        result.push(
          parseSingleSubQuestion({
            tiEl: child,
            choiceApp: ca,
            solEl: pairedSol,
            splitLeft: null,
            seqNum,
            currentModule,
            materialHtml: mat.html,
            materialText: mat.text,
            materialGroupId: groupId,
            resultLen: result.length,
          }),
        );
      });
      return;
    }

    seqNum += 1;
    const ca = choiceApps[0];
    const splitLeft = child.querySelector(".split-left");
    const solEl = solContainers[0] || child;
    const mat = extractMaterialInfo(child);
    result.push(
      parseSingleSubQuestion({
        tiEl: child,
        choiceApp: ca,
        solEl,
        splitLeft,
        seqNum,
        currentModule,
        materialHtml: mat.html,
        materialText: mat.text,
        materialGroupId: "",
        resultLen: result.length,
      }),
    );
  });

  return result;
}

export function toMistakeRecord(q: ScrapedQuestion, examTitle: string): Partial<MistakeRecord> {
  return {
    id: q.uid,
    examTitle,
    examUrl: window.location.href,
    num: q.num,
    module: q.module,
    type: q.type,
    status: q.status,
    stemHtml: q.stemHtml,
    stemText: q.stemText,
    materialHtml: q.materialHtml,
    materialText: q.materialText,
    materialGroupId: q.materialGroupId ? `${hashText(examTitle)}_${q.materialGroupId}` : "",
    options: q.options,
    isClozeOptions: q.isClozeOptions,
    correctKey: q.correctKey,
    yourKey: q.yourKey,
    accuracy: q.accuracy,
    time: q.time,
    errorProne: q.errorProne,
    analysisRawText: q.analysisRawText,
    analysisRawHtml: q.analysisRawHtml,
    analysisHasMedia: q.analysisHasMedia,
    keypoint: q.keypoint,
    source: q.source,
    note: q.note,
  };
}

export function buildExamSummary(questions: ScrapedQuestion[], examTitle: string) {
  const loaded = questions.filter(
    (q) => q.loaded && (q.status === "correct" || q.status === "wrong"),
  );
  if (!loaded.length) return null;
  const modMap: Record<string, ExamModuleStat> = {};
  let correctCount = 0;
  loaded.forEach((q) => {
    const m = q.module || "未分类";
    if (!modMap[m]) modMap[m] = { name: m, correct: 0, total: 0 };
    modMap[m].total += 1;
    if (q.status === "correct") {
      modMap[m].correct += 1;
      correctCount += 1;
    }
  });
  return {
    id: `exam_${hashText(examTitle)}`,
    title: examTitle,
    date: new Date().toISOString().slice(0, 10),
    totalQuestions: loaded.length,
    correctCount,
    url: window.location.href,
    modules: Object.values(modMap),
    source: "fenbi-auto",
  };
}
