import { useSyncExternalStore } from "react";
import { subscribeAccent, type AccentHue } from "@/components/application/theme/accent";
import { FEATURED_ACCENTS, getCurrentAccentHue, setGlobalAccent } from "@/lib/theme-sync";
import { cx } from "@/utils/cx";

interface AccentPickerProps {
  compact?: boolean;
  onSelect?: (hue: AccentHue) => void;
  value?: AccentHue;
}

export function AccentPicker({ compact = false, onSelect, value }: AccentPickerProps) {
  const storeHue = useSyncExternalStore(subscribeAccent, getCurrentAccentHue, () => "blue" as AccentHue);
  const activeHue = value ?? storeHue;

  return (
    <div
      className={cx(
        "inline-flex items-center rounded-full border border-border-button-default bg-background-primary-default p-1 shadow-2xs",
        compact ? "gap-1" : "gap-1.5",
      )}
      role="radiogroup"
      aria-label="主题强调色"
    >
      {FEATURED_ACCENTS.map((item) => {
        const selected = activeHue === item.hue;
        return (
          <button
            key={item.hue}
            type="button"
            role="radio"
            aria-checked={selected}
            title={`强调色：${item.label}`}
            onClick={() => {
              if (onSelect) onSelect(item.hue);
              else setGlobalAccent(item.hue);
            }}
            className={cx(
              "relative flex items-center justify-center rounded-full transition-transform duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
              compact ? "size-4" : "size-5",
              selected ? "scale-110 ring-2 ring-offset-1 ring-border-focus-ring" : "hover:scale-110 opacity-80 hover:opacity-100",
            )}
            style={{ backgroundColor: item.dot }}
          />
        );
      })}
    </div>
  );
}
