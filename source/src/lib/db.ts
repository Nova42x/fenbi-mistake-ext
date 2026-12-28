import type { AggregateStats, ExamRecord, MethodCard, MistakeRecord } from "./types";

const DB_NAME = "FenbiMistakeBookDB";
const DB_VERSION = 2;
const STORE_MISTAKES = "mistakes";
const STORE_EXAMS = "exams";
const STORE_METHODS = "methods";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_MISTAKES)) {
        const s = db.createObjectStore(STORE_MISTAKES, { keyPath: "id" });
        s.createIndex("module", "module", { unique: false });
        s.createIndex("examTitle", "examTitle", { unique: false });
        s.createIndex("mastery", "mastery", { unique: false });
        s.createIndex("collectedAt", "collectedAt", { unique: false });
        s.createIndex("nextReviewAt", "nextReviewAt", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_EXAMS)) {
        const s = db.createObjectStore(STORE_EXAMS, { keyPath: "id" });
        s.createIndex("date", "date", { unique: false });
        s.createIndex("createdAt", "createdAt", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_METHODS)) {
        const s = db.createObjectStore(STORE_METHODS, { keyPath: "id" });
        s.createIndex("module", "module", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Transaction aborted"));
  });
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllMistakes(): Promise<MistakeRecord[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_MISTAKES, "readonly");
  const items = await reqToPromise<MistakeRecord[]>(tx.objectStore(STORE_MISTAKES).getAll());
  return items.sort(
    (a, b) => (b.updatedAt || b.collectedAt || 0) - (a.updatedAt || a.collectedAt || 0),
  );
}

export async function getAllMistakeIds(): Promise<string[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_MISTAKES, "readonly");
  return reqToPromise(tx.objectStore(STORE_MISTAKES).getAllKeys()) as Promise<string[]>;
}

export async function upsertMistakes(
  records: Partial<MistakeRecord>[],
): Promise<{ added: number; updated: number; total: number }> {
  if (!Array.isArray(records) || !records.length) {
    return { added: 0, updated: 0, total: (await getAllMistakeIds()).length };
  }
  const db = await openDB();
  const tx = db.transaction(STORE_MISTAKES, "readwrite");
  const store = tx.objectStore(STORE_MISTAKES);
  const now = Date.now();
  let added = 0;
  let updated = 0;

  for (const raw of records) {
    if (!raw || !raw.id) continue;
    const existing = await reqToPromise<MistakeRecord | undefined>(store.get(raw.id));
    if (existing) {
      const merged: MistakeRecord = {
        ...existing,
        examTitle: raw.examTitle || existing.examTitle,
        examUrl: raw.examUrl || existing.examUrl,
        num: raw.num || existing.num,
        module: raw.module || existing.module,
        type: raw.type || existing.type,
        stemHtml: raw.stemHtml || existing.stemHtml,
        stemText: raw.stemText || existing.stemText,
        materialHtml: raw.materialHtml || existing.materialHtml,
        materialText: raw.materialText || existing.materialText,
        materialGroupId: raw.materialGroupId || existing.materialGroupId,
        options: raw.options?.length ? raw.options : existing.options,
        isClozeOptions:
          typeof raw.isClozeOptions === "boolean" ? raw.isClozeOptions : existing.isClozeOptions,
        correctKey: raw.correctKey || existing.correctKey,
        yourKey: raw.yourKey || existing.yourKey,
        accuracy: raw.accuracy || existing.accuracy,
        time: raw.time || existing.time,
        errorProne: raw.errorProne || existing.errorProne,
        analysisRawText: raw.analysisRawText || existing.analysisRawText,
        analysisRawHtml: raw.analysisRawHtml || existing.analysisRawHtml,
        analysisHasMedia:
          typeof raw.analysisHasMedia === "boolean"
            ? raw.analysisHasMedia
            : existing.analysisHasMedia,
        keypoint: raw.keypoint || existing.keypoint,
        source: raw.source || existing.source,
        images: Array.isArray(raw.images) && raw.images.length ? raw.images : existing.images || [],
        userNote: existing.userNote || raw.userNote || raw.note || "",
        errorReasons: existing.errorReasons?.length
          ? existing.errorReasons
          : raw.errorReasons || [],
        tags: existing.tags?.length ? existing.tags : raw.tags || [],
        starred: Boolean(existing.starred || raw.starred),
        mastery: typeof existing.mastery === "number" ? existing.mastery : 0,
        reviewCount: existing.reviewCount || 0,
        wrongCount: raw.bumpWrongCount ? (existing.wrongCount || 1) + 1 : existing.wrongCount || 1,
        lastReviewedAt: existing.lastReviewedAt || 0,
        nextReviewAt: existing.nextReviewAt || now,
        collectedAt: existing.collectedAt || now,
        updatedAt: now,
      };
      store.put(merged);
      updated += 1;
    } else {
      const fresh: MistakeRecord = {
        id: raw.id,
        examTitle: raw.examTitle || "手动录入 / 专项练习",
        examUrl: raw.examUrl || "",
        num: raw.num || 0,
        module: raw.module || "言语理解与表达",
        type: raw.type || "单选题",
        status: raw.status || "wrong",
        stemHtml: raw.stemHtml || "",
        stemText: raw.stemText || "",
        materialHtml: raw.materialHtml || "",
        materialText: raw.materialText || "",
        materialGroupId: raw.materialGroupId || "",
        options: Array.isArray(raw.options) ? raw.options : [],
        isClozeOptions: Boolean(raw.isClozeOptions),
        correctKey: raw.correctKey || "",
        yourKey: raw.yourKey || "",
        accuracy: raw.accuracy || "",
        time: raw.time || "",
        errorProne: raw.errorProne || "",
        analysisRawText: raw.analysisRawText || "",
        analysisRawHtml: raw.analysisRawHtml || "",
        analysisHasMedia: Boolean(raw.analysisHasMedia),
        keypoint: raw.keypoint || "",
        source: raw.source || "",
        images: Array.isArray(raw.images) ? raw.images : [],
        userNote: raw.userNote || raw.note || "",
        errorReasons: Array.isArray(raw.errorReasons) ? raw.errorReasons : [],
        tags: Array.isArray(raw.tags) ? raw.tags : [],
        starred: Boolean(raw.starred),
        mastery: typeof raw.mastery === "number" ? raw.mastery : 0,
        reviewCount: raw.reviewCount || 0,
        wrongCount: raw.wrongCount || 1,
        lastReviewedAt: raw.lastReviewedAt || 0,
        nextReviewAt: raw.nextReviewAt || now,
        collectedAt: raw.collectedAt || now,
        updatedAt: now,
      };
      store.put(fresh);
      added += 1;
    }
  }

  await txDone(tx);
  const total = (await getAllMistakeIds()).length;
  return { added, updated, total };
}

export async function patchMistake(
  id: string,
  patch: Partial<MistakeRecord>,
): Promise<MistakeRecord | null> {
  const db = await openDB();
  const tx = db.transaction(STORE_MISTAKES, "readwrite");
  const store = tx.objectStore(STORE_MISTAKES);
  const existing = await reqToPromise<MistakeRecord | undefined>(store.get(id));
  if (!existing) return null;
  const updated: MistakeRecord = { ...existing, ...patch, id, updatedAt: Date.now() };
  store.put(updated);
  await txDone(tx);
  return updated;
}

export async function deleteMistakes(ids: string[]): Promise<number> {
  if (!Array.isArray(ids) || !ids.length) return 0;
  const db = await openDB();
  const tx = db.transaction(STORE_MISTAKES, "readwrite");
  const store = tx.objectStore(STORE_MISTAKES);
  ids.forEach((id) => store.delete(id));
  await txDone(tx);
  return ids.length;
}

export async function clearAllMistakes(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_MISTAKES, "readwrite");
  tx.objectStore(STORE_MISTAKES).clear();
  await txDone(tx);
}

export async function getAllExams(): Promise<ExamRecord[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_EXAMS, "readonly");
  const list = await reqToPromise<ExamRecord[]>(tx.objectStore(STORE_EXAMS).getAll());
  return list.sort(
    (a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0),
  );
}

export async function upsertExam(exam: Partial<ExamRecord>): Promise<ExamRecord> {
  if (!exam || !exam.title) throw new Error("套题名称不能为空");
  const db = await openDB();
  const tx = db.transaction(STORE_EXAMS, "readwrite");
  const store = tx.objectStore(STORE_EXAMS);
  const now = Date.now();
  const id = exam.id || `exam_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const existing = await reqToPromise<ExamRecord | undefined>(store.get(id));

  const modules = Array.isArray(exam.modules) ? exam.modules : [];
  const totalQuestions =
    Number(exam.totalQuestions) || modules.reduce((acc, m) => acc + (Number(m.total) || 0), 0);
  const correctCount =
    Number(exam.correctCount) || modules.reduce((acc, m) => acc + (Number(m.correct) || 0), 0);
  const accuracy =
    totalQuestions > 0
      ? Number(((correctCount / totalQuestions) * 100).toFixed(1))
      : Number(exam.accuracy) || 0;

  const record: ExamRecord = {
    id,
    title: exam.title.trim(),
    date: exam.date || new Date().toISOString().slice(0, 10),
    score:
      exam.score !== undefined && exam.score !== null && String(exam.score) !== ""
        ? Number(exam.score)
        : null,
    totalQuestions,
    correctCount,
    accuracy,
    durationMin:
      exam.durationMin !== undefined &&
      exam.durationMin !== null &&
      String(exam.durationMin) !== ""
        ? Number(exam.durationMin)
        : null,
    url: exam.url || existing?.url || "",
    modules,
    note: exam.note !== undefined ? exam.note : existing?.note || "",
    source: exam.source || existing?.source || "manual",
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  store.put(record);
  await txDone(tx);
  return record;
}

export async function deleteExam(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_EXAMS, "readwrite");
  tx.objectStore(STORE_EXAMS).delete(id);
  await txDone(tx);
}

export async function clearAllExams(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_EXAMS, "readwrite");
  tx.objectStore(STORE_EXAMS).clear();
  await txDone(tx);
}

export async function getAllCustomMethods(): Promise<MethodCard[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_METHODS, "readonly");
  const list = await reqToPromise<MethodCard[]>(tx.objectStore(STORE_METHODS).getAll());
  return list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function upsertMethod(item: Partial<MethodCard>): Promise<MethodCard> {
  const db = await openDB();
  const tx = db.transaction(STORE_METHODS, "readwrite");
  const store = tx.objectStore(STORE_METHODS);
  const now = Date.now();
  const record: MethodCard = {
    id: item.id || `m_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    module: item.module || "资料分析",
    title: (item.title || "").trim(),
    summary: (item.summary || "").trim(),
    points: Array.isArray(item.points) ? item.points : [],
    custom: true,
    updatedAt: now,
  };
  store.put(record);
  await txDone(tx);
  return record;
}

export async function deleteMethod(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_METHODS, "readwrite");
  tx.objectStore(STORE_METHODS).delete(id);
  await txDone(tx);
}

export async function getStats(): Promise<AggregateStats> {
  const [items, exams] = await Promise.all([getAllMistakes(), getAllExams()]);
  const now = Date.now();
  const byModule: AggregateStats["byModule"] = {};
  const byReason: Record<string, number> = {};
  let mastered = 0;
  let dueCount = 0;
  let starredCount = 0;

  for (const q of items) {
    const m = q.module || "未分类";
    if (!byModule[m]) byModule[m] = { total: 0, mastered: 0, due: 0 };
    byModule[m].total += 1;
    if ((q.mastery || 0) >= 3) {
      mastered += 1;
      byModule[m].mastered += 1;
    } else if (!q.nextReviewAt || q.nextReviewAt <= now) {
      dueCount += 1;
      byModule[m].due += 1;
    }
    if (q.starred) starredCount += 1;
    if (Array.isArray(q.errorReasons)) {
      q.errorReasons.forEach((r) => {
        byReason[r] = (byReason[r] || 0) + 1;
      });
    }
  }

  const totalQ = exams.reduce((s, e) => s + (Number(e.totalQuestions) || 0), 0);
  const totalCorrect = exams.reduce((s, e) => s + (Number(e.correctCount) || 0), 0);
  const overallExamAccuracy =
    totalQ > 0 ? Number(((totalCorrect / totalQ) * 100).toFixed(1)) : null;

  return {
    total: items.length,
    mastered,
    unmastered: items.length - mastered,
    masteryRate: items.length ? Math.round((mastered / items.length) * 100) : 0,
    dueCount,
    starredCount,
    moduleCount: Object.keys(byModule).length,
    examCount: exams.length,
    overallExamAccuracy,
    byModule,
    byReason,
  };
}

export async function exportAllData() {
  const [mistakes, exams, methods] = await Promise.all([
    getAllMistakes(),
    getAllExams(),
    getAllCustomMethods(),
  ]);
  return {
    app: "FenbiMistakeBook",
    version: 2,
    exportedAt: Date.now(),
    mistakes,
    exams,
    methods,
  };
}

export async function importBackup(
  payload: unknown,
  mode: "merge" | "replace" = "merge",
): Promise<{
  added: number;
  updated: number;
  total: number;
  examsImported: number;
  methodsImported: number;
}> {
  const obj = payload as Record<string, unknown>;
  const mistakes = Array.isArray(payload)
    ? (payload as Partial<MistakeRecord>[])
    : ((obj.mistakes || obj.records || []) as Partial<MistakeRecord>[]);
  const exams =
    !Array.isArray(payload) && Array.isArray(obj.exams) ? (obj.exams as Partial<ExamRecord>[]) : [];
  const methods =
    !Array.isArray(payload) && Array.isArray(obj.methods)
      ? (obj.methods as Partial<MethodCard>[])
      : [];

  if (mode === "replace") {
    await clearAllMistakes();
    await clearAllExams();
  }
  const mRes = await upsertMistakes(mistakes);
  for (const ex of exams) {
    await upsertExam(ex);
  }
  for (const md of methods) {
    await upsertMethod(md);
  }
  return { ...mRes, examsImported: exams.length, methodsImported: methods.length };
}

export function notifyBadge(): void {
  try {
    chrome.runtime.sendMessage({ type: "REFRESH_BADGE" });
  } catch {
    // ignore outside extension context
  }
}
