import { useEffect, useRef } from "react";
import { Chip } from "@/components/base/badges/chip";
import { normalizeMediaHtml, renderAnalysisHtml, renderStemHtml } from "@/lib/shared";
import type { MistakeRecord, QuestionOption } from "@/lib/types";
import { cx } from "@/utils/cx";

interface OptionsListProps {
  options: QuestionOption[];
  isClozeOptions?: boolean;
  splitOptions?: boolean;
  correctKey?: string;
  yourKey?: string;
  status?: "correct" | "wrong" | "unknown";
  masked?: boolean;
  activeBlank?: number;
  interactive?: boolean;
  pickedKey?: string;
  onSelectBlank?: (blankIndex: number) => void;
  onPickOption?: (key: string) => void;
  onZoomImage?: (src: string) => void;
}

export function OptionsList({
  options,
  isClozeOptions = false,
  splitOptions = true,
  correctKey = "",
  yourKey = "",
  status = "unknown",
  masked = false,
  activeBlank = -1,
  interactive = false,
  pickedKey = "",
  onSelectBlank,
  onPickOption,
  onZoomImage,
}: OptionsListProps) {
  if (!options || !options.length) return null;

  return (
    <div className="flex flex-col gap-2">
      {options.map((opt) => {
        const isCorrect =
          !masked && (opt.isCorrect || Boolean(correctKey && opt.key === correctKey));
        const isWrong =
          !masked &&
          !isCorrect &&
          Boolean(
            (pickedKey && pickedKey === opt.key) ||
              (!pickedKey && (opt.isWrong || (status === "wrong" && opt.key === yourKey))),
          );
        const isMyCorrect = isCorrect && (pickedKey ? pickedKey === opt.key : opt.key === yourKey);

        const canClick = interactive && masked;

        return (
          <div
            key={opt.key}
            role={canClick ? "button" : undefined}
            tabIndex={canClick ? 0 : undefined}
            onClick={(e) => {
              const target = e.target as HTMLElement;
              if (target.tagName === "IMG" && onZoomImage) {
                e.stopPropagation();
                onZoomImage((target as HTMLImageElement).src);
                return;
              }
              if (canClick && onPickOption) {
                onPickOption(opt.key);
              }
            }}
            onKeyDown={(e) => {
              if (canClick && onPickOption && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                onPickOption(opt.key);
              }
            }}
            className={cx(
              "flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 transition-all duration-150",
              isCorrect
                ? "border-emerald-500/45 bg-status-lime-background/55"
                : isWrong
                  ? "border-rose-500/45 bg-status-rose-background/55"
                  : "border-border-button-default bg-background-primary-default",
              canClick &&
                "cursor-pointer hover:border-accent-500 hover:bg-accent-50/40 dark:hover:bg-accent-950/30 active:scale-[0.995]",
            )}
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span
                className={cx(
                  "flex size-7 shrink-0 items-center justify-center rounded-full text-body-2-semibold transition-colors",
                  isCorrect
                    ? "bg-emerald-600 text-white"
                    : isWrong
                      ? "bg-rose-600 text-white"
                      : "bg-background-tertiary-default text-text-secondary",
                )}
              >
                {opt.key}
              </span>

              {splitOptions && isClozeOptions && opt.words?.length ? (
                <div
                  className="grid flex-1 gap-1.5"
                  style={{ gridTemplateColumns: `repeat(${opt.words.length}, minmax(0, 1fr))` }}
                >
                  {opt.words.map((w, wi) => (
                    <button
                      key={wi}
                      type="button"
                      onClick={(e) => {
                        if (!canClick && onSelectBlank) {
                          e.stopPropagation();
                          onSelectBlank(wi);
                        }
                      }}
                      className={cx(
                        "inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1 text-body-2-medium transition-colors cursor-pointer",
                        activeBlank === wi
                          ? "border-accent-500 bg-accent-500 text-white"
                          : "border-separator-border bg-background-secondary-default text-text-primary hover:border-accent-400",
                      )}
                    >
                      <span className="text-caption-2-semibold opacity-70">{wi + 1}</span>
                      <span>{w}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div
                  className="bui-opt-html min-w-0 flex-1 text-body-regular text-text-primary leading-relaxed"
                  style={{ fontSize: "var(--bui-q-fs, 14.5px)" }}
                  dangerouslySetInnerHTML={{ __html: normalizeMediaHtml(opt.html || opt.text) }}
                />
              )}
            </div>

            {isCorrect && (
              <Chip color="lime" variant="caption">
                {isMyCorrect ? "✓ 正确 · 你的答案" : "✓ 正确答案"}
              </Chip>
            )}
            {isWrong && (
              <Chip color="rose" variant="caption">
                {pickedKey ? "✗ 本次所选" : "✗ 你的答案"}
              </Chip>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface RichStemProps {
  question: Pick<MistakeRecord, "stemHtml" | "isClozeOptions" | "options" | "correctKey">;
  masked?: boolean;
  activeBlank?: number;
  onSelectBlank?: (idx: number) => void;
  onZoomImage?: (src: string) => void;
}

export function RichStem({
  question,
  masked = false,
  activeBlank = -1,
  onSelectBlank,
  onZoomImage,
}: RichStemProps) {
  const html = renderStemHtml(question, { masked, activeBlank });
  return (
    <div
      className="bui-stem"
      onClick={(e) => {
        const t = e.target as HTMLElement;
        const blankEl = t.closest("[data-blank]") as HTMLElement | null;
        if (blankEl && onSelectBlank) {
          onSelectBlank(Number(blankEl.getAttribute("data-blank")));
          return;
        }
        if (t.tagName === "IMG" && onZoomImage) {
          onZoomImage((t as HTMLImageElement).src);
        }
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

interface RichMaterialProps {
  html: string;
  onZoomImage?: (src: string) => void;
}

export function RichMaterial({ html, onZoomImage }: RichMaterialProps) {
  return (
    <div
      className="bui-material"
      onClick={(e) => {
        const t = e.target as HTMLElement;
        if (t.tagName === "IMG" && onZoomImage) {
          onZoomImage((t as HTMLImageElement).src);
        }
      }}
      dangerouslySetInnerHTML={{ __html: normalizeMediaHtml(html) }}
    />
  );
}

interface RichAnalysisProps {
  question: Pick<
    MistakeRecord,
    "analysisRawText" | "analysisRawHtml" | "analysisHasMedia" | "correctKey" | "yourKey" | "status"
  >;
  smartAnalysis?: boolean;
  activeBlank?: number;
  onZoomImage?: (src: string) => void;
}

export function RichAnalysis({
  question,
  smartAnalysis = true,
  activeBlank = -1,
  onZoomImage,
}: RichAnalysisProps) {
  const ref = useRef<HTMLDivElement>(null);
  const html = renderAnalysisHtml(question, { smartAnalysis, activeBlank });

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    root.querySelectorAll<HTMLImageElement>(".bui-raw-analysis img").forEach((img) => {
      const check = () => {
        const w = img.naturalWidth || img.width || 0;
        const h = img.naturalHeight || img.height || 0;
        if (h > 110 || (w > 460 && h > 95)) {
          img.classList.add("bui-no-invert");
        }
      };
      if (img.complete) check();
      else img.addEventListener("load", check, { once: true });
    });
  }, [html]);

  return (
    <div
      ref={ref}
      onClick={(e) => {
        const t = e.target as HTMLElement;
        if (t.tagName === "IMG" && onZoomImage) {
          onZoomImage((t as HTMLImageElement).src);
        }
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function ImageLightbox({ src, onClose }: { src: string | null; onClose: () => void }) {
  if (!src) return null;
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100020] flex items-center justify-center bg-black/80 p-6 backdrop-blur-xs cursor-zoom-out"
    >
      <img
        src={src}
        alt="放大预览"
        className="max-h-[92vh] max-w-[95vw] rounded-2xl bg-white p-3 shadow-xl"
      />
    </div>
  );
}
