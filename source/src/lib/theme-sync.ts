import {
  ACCENT_CHANGE_EVENT,
  ACCENT_SHADES,
  DEFAULT_ACCENT_HUE,
  TAILWIND_RAMPS,
  applyAccent,
  getAccentSelection,
  restoreAccent,
  type AccentHue,
} from "@/components/application/theme/accent";
import {
  THEME_CHANGE_EVENT,
  applyTheme,
  type ThemeMode,
} from "@/components/application/theme/theme-toggle";

export const FEATURED_ACCENTS: { hue: AccentHue; label: string; dot: string }[] = [
  { hue: "blue", label: "蔚蓝", dot: TAILWIND_RAMPS.blue[500] },
  { hue: "indigo", label: "靛青", dot: TAILWIND_RAMPS.indigo[500] },
  { hue: "violet", label: "紫罗兰", dot: TAILWIND_RAMPS.violet[500] },
  { hue: "rose", label: "绯红", dot: TAILWIND_RAMPS.rose[500] },
  { hue: "orange", label: "暖橙", dot: TAILWIND_RAMPS.orange[500] },
  { hue: "emerald", label: "翡翠", dot: TAILWIND_RAMPS.emerald[500] },
];

const STORAGE_KEY_THEME = "bui_theme";
const STORAGE_KEY_ACCENT = "bui_accent";

export function applyAccentToElement(el: HTMLElement | null, hue: AccentHue): void {
  if (!el) return;
  const ramp = TAILWIND_RAMPS[hue] || TAILWIND_RAMPS[DEFAULT_ACCENT_HUE];
  for (const shade of ACCENT_SHADES) {
    el.style.setProperty(`--color-accent-${shade}`, ramp[shade]);
  }
}

export function setGlobalAccent(hue: AccentHue): void {
  applyAccent({ kind: "preset", hue });
  try {
    chrome.storage?.local?.set({ [STORAGE_KEY_ACCENT]: hue });
  } catch {
    // ignore outside extension
  }
}

export function getCurrentAccentHue(): AccentHue {
  const sel = getAccentSelection();
  if (sel?.kind === "preset" && sel.hue in TAILWIND_RAMPS) return sel.hue;
  return DEFAULT_ACCENT_HUE;
}

export function initExtensionThemeSync(): () => void {
  restoreAccent();
  try {
    const savedTheme = localStorage.getItem("boardui:theme");
    if (savedTheme === "dark" || savedTheme === "light") {
      applyTheme(savedTheme, { persist: false });
    }
  } catch {
    // ignore
  }

  try {
    chrome.storage?.local?.get([STORAGE_KEY_THEME, STORAGE_KEY_ACCENT], (res) => {
      if (res?.[STORAGE_KEY_THEME] === "dark" || res?.[STORAGE_KEY_THEME] === "light") {
        applyTheme(res[STORAGE_KEY_THEME] as ThemeMode);
      }
      const hue = res?.[STORAGE_KEY_ACCENT] as AccentHue | undefined;
      if (hue && hue in TAILWIND_RAMPS) {
        applyAccent({ kind: "preset", hue });
      }
    });
  } catch {
    // ignore outside extension
  }

  const onThemeEvent = () => {
    const isDark = document.documentElement.classList.contains("dark");
    try {
      chrome.storage?.local?.set({ [STORAGE_KEY_THEME]: isDark ? "dark" : "light" });
    } catch {
      // ignore
    }
  };
  const onAccentEvent = () => {
    const hue = getCurrentAccentHue();
    try {
      chrome.storage?.local?.set({ [STORAGE_KEY_ACCENT]: hue });
    } catch {
      // ignore
    }
  };

  window.addEventListener(THEME_CHANGE_EVENT, onThemeEvent);
  window.addEventListener(ACCENT_CHANGE_EVENT, onAccentEvent);

  const onStorageChanged = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ) => {
    if (areaName !== "local") return;
    if (changes[STORAGE_KEY_THEME]?.newValue) {
      const next = changes[STORAGE_KEY_THEME].newValue as ThemeMode;
      const cur = document.documentElement.classList.contains("dark") ? "dark" : "light";
      if (next !== cur) applyTheme(next);
    }
    if (changes[STORAGE_KEY_ACCENT]?.newValue) {
      const next = changes[STORAGE_KEY_ACCENT].newValue as AccentHue;
      if (next in TAILWIND_RAMPS && next !== getCurrentAccentHue()) {
        applyAccent({ kind: "preset", hue: next });
      }
    }
  };

  try {
    chrome.storage?.onChanged?.addListener(onStorageChanged);
  } catch {
    // ignore
  }

  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onThemeEvent);
    window.removeEventListener(ACCENT_CHANGE_EVENT, onAccentEvent);
    try {
      chrome.storage?.onChanged?.removeListener(onStorageChanged);
    } catch {
      // ignore
    }
  };
}
