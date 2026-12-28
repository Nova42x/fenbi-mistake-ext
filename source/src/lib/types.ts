export interface QuestionOption {
  key: string;
  isCorrect: boolean;
  isWrong: boolean;
  html: string;
  text: string;
  hasMedia?: boolean;
  words?: string[] | null;
}

export interface MistakeRecord {
  id: string;
  examTitle: string;
  examUrl: string;
  num: number;
  module: string;
  type: string;
  status: "correct" | "wrong" | "unknown";
  stemHtml: string;
  stemText: string;
  materialHtml: string;
  materialText: string;
  materialGroupId: string;
  options: QuestionOption[];
  isClozeOptions: boolean;
  correctKey: string;
  yourKey: string;
  accuracy: string;
  time: string;
  errorProne: string;
  analysisRawText: string;
  analysisRawHtml: string;
  analysisHasMedia: boolean;
  keypoint: string;
  source: string;
  images: string[];
  userNote: string;
  errorReasons: string[];
  tags: string[];
  starred: boolean;
  mastery: number; // 0..3
  reviewCount: number;
  wrongCount: number;
  lastReviewedAt: number;
  nextReviewAt: number;
  collectedAt: number;
  updatedAt: number;
  note?: string;
  bumpWrongCount?: boolean;
}

export interface ExamModuleStat {
  name: string;
  correct: number;
  total: number;
}

export interface ExamRecord {
  id: string;
  title: string;
  date: string;
  score: number | null;
  totalQuestions: number;
  correctCount: number;
  accuracy: number;
  durationMin: number | null;
  url: string;
  modules: ExamModuleStat[];
  note: string;
  source: string;
  createdAt: number;
  updatedAt: number;
}

export interface MethodCard {
  id: string;
  module: string;
  title: string;
  summary: string;
  points: string[];
  custom?: boolean;
  updatedAt?: number;
}

export interface ModuleStatInfo {
  total: number;
  mastered: number;
  due: number;
}

export interface AggregateStats {
  total: number;
  mastered: number;
  unmastered: number;
  masteryRate: number;
  dueCount: number;
  starredCount: number;
  moduleCount: number;
  examCount: number;
  overallExamAccuracy: number | null;
  byModule: Record<string, ModuleStatInfo>;
  byReason: Record<string, number>;
}

export interface ScrapedQuestion {
  idx: number;
  num: number;
  module: string;
  type: string;
  loaded: boolean;
  status: "correct" | "wrong" | "unknown";
  stemHtml: string;
  stemText: string;
  materialHtml: string;
  materialText: string;
  materialGroupId: string;
  options: QuestionOption[];
  isClozeOptions: boolean;
  correctKey: string;
  yourKey: string;
  accuracy: string;
  time: string;
  errorProne: string;
  analysisRawText: string;
  analysisRawHtml: string;
  analysisHasMedia: boolean;
  keypoint: string;
  source: string;
  note: string;
  uid: string;
  el: Element | null;
}

export type PageKey =
  | "overview"
  | "add"
  | "book"
  | "exams"
  | "review"
  | "weekly"
  | "backup"
  | "methods"
  | "settings";
