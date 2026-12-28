export type ShadcnMode = "light" | "dark";
export type ShadcnColor = "zinc" | "blue" | "rose" | "green" | "orange" | "violet";

export const SHADCN_COLORS: { id: ShadcnColor; label: string; dot: string }[] = [
  { id: "zinc", label: "极简黑", dot: "#18181b" },
  { id: "blue", label: "深海蓝", dot: "#2563eb" },
  { id: "rose", label: "玫瑰红", dot: "#e11d48" },
  { id: "green", label: "翡翠绿", dot: "#059669" },
  { id: "orange", label: "日落橙", dot: "#ea580c" },
  { id: "violet", label: "电光紫", dot: "#7c3aed" },
];

const KEY_MODE = "sc_mode";
const KEY_COLOR = "sc_color";

export function readShadcnTheme(): { mode: ShadcnMode; color: ShadcnColor } {
  let mode: ShadcnMode = "light";
  let color: ShadcnColor = "zinc";
  try {
    const m = localStorage.getItem(KEY_MODE);
    if (m === "dark" || m === "light") mode = m;
    const c = localStorage.getItem(KEY_COLOR) as ShadcnColor | null;
    if (c && SHADCN_COLORS.some((x) => x.id === c)) color = c;
  } catch {
    // ignore
  }
  return { mode, color };
}

export function applyShadcnTheme(mode: ShadcnMode, color: ShadcnColor, persist = true): void {
  document.documentElement.classList.toggle("dark", mode === "dark");
  if (color === "zinc") {
    document.documentElement.removeAttribute("data-theme");
  } else {
    document.documentElement.setAttribute("data-theme", color);
  }
  if (persist) {
    try {
      localStorage.setItem(KEY_MODE, mode);
      localStorage.setItem(KEY_COLOR, color);
      chrome.storage?.local?.set({ [KEY_MODE]: mode, [KEY_COLOR]: color });
    } catch {
      // ignore
    }
  }
}

export function subscribeShadcnTheme(
  onUpdate: (next: { mode: ShadcnMode; color: ShadcnColor }) => void,
): () => void {
  const initial = readShadcnTheme();
  applyShadcnTheme(initial.mode, initial.color, false);
  onUpdate(initial);

  try {
    chrome.storage?.local?.get([KEY_MODE, KEY_COLOR], (res) => {
      const m = res?.[KEY_MODE] === "dark" || res?.[KEY_MODE] === "light" ? (res[KEY_MODE] as ShadcnMode) : initial.mode;
      const c =
        res?.[KEY_COLOR] && SHADCN_COLORS.some((x) => x.id === res[KEY_COLOR])
          ? (res[KEY_COLOR] as ShadcnColor)
          : initial.color;
      applyShadcnTheme(m, c, false);
      onUpdate({ mode: m, color: c });
    });
  } catch {
    // ignore
  }

  const onStorage = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== "local") return;
    if (changes[KEY_MODE] || changes[KEY_COLOR]) {
      const cur = readShadcnTheme();
      const nextMode = (changes[KEY_MODE]?.newValue as ShadcnMode) || cur.mode;
      const nextColor = (changes[KEY_COLOR]?.newValue as ShadcnColor) || cur.color;
      applyShadcnTheme(nextMode, nextColor, false);
      onUpdate({ mode: nextMode, color: nextColor });
    }
  };
  try {
    chrome.storage?.onChanged?.addListener(onStorage);
  } catch {
    // ignore
  }
  return () => {
    try {
      chrome.storage?.onChanged?.removeListener(onStorage);
    } catch {
      // ignore
    }
  };
}
