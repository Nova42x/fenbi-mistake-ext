import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 高透明交互式草稿纸浮层（支持鼠标 / 触控笔压感 / 触摸）
 * - 画笔 / 荧光笔 / 橡皮擦（destination-out 仅擦除墨迹，不破坏底层透明题目）
 * - 无限步矢量撤销 (Ctrl+Z) / 重做 (Ctrl+Y) / 一键清空
 * - 0% ~ 85% 透明度实时可调（默认 8% 极高透明度，清晰透视底层题目与图表）
 * - 可拖拽悬浮工具栏 + 按题目 ID 会话内自动保留草稿笔迹
 * - 同时兼容普通页面与粉笔工作台 Shadow DOM（零外部 UI 库耦合）
 */

export type ScratchTool = "pen" | "highlighter" | "eraser";

interface Point {
  x: number;
  y: number;
  p: number; // pointer pressure 0..1
}

interface Stroke {
  tool: ScratchTool;
  color: string;
  size: number;
  points: Point[];
}

interface ScratchpadOverlayProps {
  open: boolean;
  onClose: () => void;
  /** 可选题目 ID：切换题目时自动按题保留/切换会话内草稿 */
  draftKey?: string;
  /** 是否处于深色模式（影响默认墨色与纸底色调） */
  isDark?: boolean;
}

const PEN_COLORS = [
  { id: "rose", label: "批注红", value: "#ef4444" },
  { id: "blue", label: "演算蓝", value: "#2563eb" },
  { id: "ink", label: "墨黑/白", value: "__AUTO_INK__" },
  { id: "emerald", label: "青绿", value: "#10b981" },
  { id: "amber", label: "暖橙", value: "#f59e0b" },
] as const;

const PEN_SIZES = [
  { label: "细", value: 2.2 },
  { label: "中", value: 3.8 },
  { label: "粗", value: 6.2 },
] as const;

const OPACITY_KEY = "fenbi_scratchpad_opacity_v1";

// 会话内按题保存笔迹与重做栈，翻题回来草稿不丢
const sessionDraftStore = new Map<string, { strokes: Stroke[]; redo: Stroke[] }>();

function loadSavedOpacity(): number {
  try {
    const raw = localStorage.getItem(OPACITY_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (!Number.isNaN(n) && n >= 0 && n <= 85) return n;
    }
  } catch {
    // ignore
  }
  return 8; // 默认 8% 极轻薄雾，保证 92% 高透明度看清题目与图表
}

function detectDocumentDark(): boolean {
  try {
    const html = document.documentElement;
    if (html.classList.contains("dark") || html.dataset.theme === "dark") return true;
  } catch {
    // ignore
  }
  return false;
}

export function ScratchpadOverlay({
  open,
  onClose,
  draftKey = "__global__",
  isDark,
}: ScratchpadOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const redoRef = useRef<Stroke[]>([]);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const drawingPointerIdRef = useRef<number | null>(null);

  const [tool, setTool] = useState<ScratchTool>("pen");
  const [color, setColor] = useState<string>("#ef4444");
  const [penSize, setPenSize] = useState<number>(3.8);
  const [paperOpacity, setPaperOpacity] = useState<number>(loadSavedOpacity);
  const [counts, setCounts] = useState<{ undo: number; redo: number }>({ undo: 0, redo: 0 });
  const [toolbarPos, setToolbarPos] = useState<{ x: number; y: number } | null>(null);
  const dragStateRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  );
  const toolbarRef = useRef<HTMLDivElement>(null);

  const darkActive = isDark ?? detectDocumentDark();

  const resolveStrokeColor = useCallback(
    (c: string) => {
      if (c === "__AUTO_INK__") return darkActive ? "#f8fafc" : "#111827";
      return c;
    },
    [darkActive],
  );

  const syncCounts = useCallback(() => {
    setCounts({ undo: strokesRef.current.length, redo: redoRef.current.length });
    sessionDraftStore.set(draftKey, {
      strokes: [...strokesRef.current],
      redo: [...redoRef.current],
    });
  }, [draftKey]);

  const drawSingleStroke = useCallback(
    (ctx: CanvasRenderingContext2D, s: Stroke) => {
      const pts = s.points;
      if (!pts.length) return;

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (s.tool === "eraser") {
        ctx.globalCompositeOperation = "destination-out";
        ctx.strokeStyle = "rgba(0,0,0,1)";
        ctx.fillStyle = "rgba(0,0,0,1)";
        ctx.lineWidth = s.size * 6.5;
      } else if (s.tool === "highlighter") {
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 0.28;
        const c = resolveStrokeColor(s.color);
        ctx.strokeStyle = c;
        ctx.fillStyle = c;
        ctx.lineWidth = s.size * 4.5;
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 0.96;
        const c = resolveStrokeColor(s.color);
        ctx.strokeStyle = c;
        ctx.fillStyle = c;
        // 压感微调粗细（鼠标 p=0.5 保持标称宽度，触控笔轻重更自然）
        const avgP = pts.reduce((acc, pt) => acc + (pt.p || 0.5), 0) / pts.length;
        const pressureFactor = 0.72 + Math.min(1, Math.max(0.1, avgP)) * 0.56;
        ctx.lineWidth = Math.max(1.2, s.size * pressureFactor);
      }

      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) / 2;
        const my = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
      ctx.restore();
    },
    [resolveStrokeColor],
  );

  const redrawAll = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);

    for (const s of strokesRef.current) {
      drawSingleStroke(ctx, s);
    }
    if (activeStrokeRef.current) {
      drawSingleStroke(ctx, activeStrokeRef.current);
    }
  }, [drawSingleStroke]);

  // 切换题目时加载该题已保留的草稿笔迹
  useEffect(() => {
    const saved = sessionDraftStore.get(draftKey);
    strokesRef.current = saved ? [...saved.strokes] : [];
    redoRef.current = saved ? [...saved.redo] : [];
    activeStrokeRef.current = null;
    setCounts({ undo: strokesRef.current.length, redo: redoRef.current.length });
    if (open) {
      requestAnimationFrame(() => redrawAll());
    }
  }, [draftKey, open, redrawAll]);

  // 画布自适应容器尺寸与 HiDPI
  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const nextW = Math.max(1, Math.round(rect.width * dpr));
      const nextH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      redrawAll();
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    window.addEventListener("resize", resize);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [open, redrawAll]);

  // 主题变化时重绘自动墨色
  useEffect(() => {
    if (open) redrawAll();
  }, [darkActive, open, redrawAll]);

  const handleUndo = useCallback(() => {
    if (!strokesRef.current.length) return;
    const popped = strokesRef.current.pop()!;
    redoRef.current.push(popped);
    syncCounts();
    redrawAll();
  }, [redrawAll, syncCounts]);

  const handleRedo = useCallback(() => {
    if (!redoRef.current.length) return;
    const popped = redoRef.current.pop()!;
    strokesRef.current.push(popped);
    syncCounts();
    redrawAll();
  }, [redrawAll, syncCounts]);

  const handleClear = useCallback(() => {
    if (!strokesRef.current.length) return;
    strokesRef.current = [];
    redoRef.current = [];
    activeStrokeRef.current = null;
    syncCounts();
    redrawAll();
  }, [redrawAll, syncCounts]);

  // 键盘快捷键：Ctrl+Z 撤销 / Ctrl+Y 或 Ctrl+Shift+Z 重做 / Esc 关闭
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === "z" && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          handleUndo();
        } else if (k === "y" || (k === "z" && e.shiftKey)) {
          e.preventDefault();
          e.stopPropagation();
          handleRedo();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose, handleUndo, handleRedo]);

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      p: e.pointerType === "pen" ? e.pressure || 0.5 : 0.5,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // 仅响应主键或触控笔橡皮擦侧键（buttons=32 / button=5）
    if (e.button !== 0 && e.button !== 5) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingPointerIdRef.current = e.pointerId;

    const isPenEraser = e.pointerType === "pen" && (e.button === 5 || (e.buttons & 32) === 32);
    const effectiveTool: ScratchTool = isPenEraser ? "eraser" : tool;

    activeStrokeRef.current = {
      tool: effectiveTool,
      color,
      size: penSize,
      points: [getLocalPoint(e)],
    };
    redrawAll();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drawingPointerIdRef.current !== e.pointerId || !activeStrokeRef.current) return;
    e.preventDefault();
    const pts = activeStrokeRef.current.points;
    const next = getLocalPoint(e);
    const prev = pts[pts.length - 1];
    // 过滤极微抖动
    if (prev && Math.hypot(next.x - prev.x, next.y - prev.y) < 1.1) return;
    pts.push(next);
    redrawAll();
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drawingPointerIdRef.current !== e.pointerId) return;
    drawingPointerIdRef.current = null;
    if (activeStrokeRef.current && activeStrokeRef.current.points.length > 0) {
      strokesRef.current.push(activeStrokeRef.current);
      redoRef.current = [];
      activeStrokeRef.current = null;
      syncCounts();
      redrawAll();
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  // 工具栏拖拽定位
  const startToolbarDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, input")) return;
    const el = toolbarRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveToolbarDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    const maxX = Math.max(16, window.innerWidth - (toolbarRef.current?.offsetWidth || 500) - 16);
    const maxY = Math.max(16, window.innerHeight - (toolbarRef.current?.offsetHeight || 56) - 16);
    setToolbarPos({
      x: Math.max(16, Math.min(maxX, st.origX + dx)),
      y: Math.max(16, Math.min(maxY, st.origY + dy)),
    });
  };

  const endToolbarDrag = () => {
    dragStateRef.current = null;
  };

  const handleOpacityChange = (val: number) => {
    setPaperOpacity(val);
    try {
      localStorage.setItem(OPACITY_KEY, String(val));
    } catch {
      // ignore
    }
  };

  if (!open) return null;

  const backdropBg = darkActive
    ? `rgba(15, 23, 42, ${(paperOpacity / 100).toFixed(2)})`
    : `rgba(255, 255, 255, ${(paperOpacity / 100).toFixed(2)})`;

  const barBg = darkActive ? "rgba(24, 24, 27, 0.92)" : "rgba(255, 255, 255, 0.94)";
  const barBorder = darkActive ? "rgba(255, 255, 255, 0.14)" : "rgba(15, 23, 42, 0.12)";
  const textColor = darkActive ? "#f4f4f5" : "#18181b";
  const mutedColor = darkActive ? "#a1a1aa" : "#71717a";

  const cursorStyle =
    tool === "eraser"
      ? "cell"
      : tool === "highlighter"
        ? "crosshair"
        : "crosshair";

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100010,
        pointerEvents: "auto",
        userSelect: "none",
      }}
    >
      {/* Layer 1: High-transparency paper tint */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundColor: backdropBg,
          transition: "background-color 120ms ease",
          pointerEvents: "none",
        }}
      />

      {/* Layer 2: Transparent drawing canvas (destination-out eraser cleanly erases ink only) */}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          touchAction: "none",
          cursor: cursorStyle,
        }}
      />

      {/* Subtle corner badge so user immediately knows Draft Mode is active */}
      <div
        style={{
          position: "fixed",
          top: 14,
          left: "50%",
          transform: "translateX(-50%)",
          padding: "5px 14px",
          borderRadius: 999,
          backgroundColor: barBg,
          border: `1px solid ${barBorder}`,
          color: mutedColor,
          fontSize: 12,
          fontWeight: 500,
          boxShadow: "0 4px 16px rgba(0,0,0,0.08)",
          backdropFilter: "blur(10px)",
          pointerEvents: "none",
        }}
      >
        草稿纸模式已开启 · 支持鼠标/触控笔书写 · 按 <strong style={{ color: textColor }}>Esc</strong> 退出
      </div>

      {/* Floating Draggable Toolbar */}
      <div
        ref={toolbarRef}
        onPointerDown={startToolbarDrag}
        onPointerMove={moveToolbarDrag}
        onPointerUp={endToolbarDrag}
        style={{
          position: "fixed",
          ...(toolbarPos
            ? { left: toolbarPos.x, top: toolbarPos.y }
            : { left: "50%", bottom: 20, transform: "translateX(-50%)" }),
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 8,
          padding: "8px 12px",
          borderRadius: 18,
          backgroundColor: barBg,
          border: `1px solid ${barBorder}`,
          color: textColor,
          boxShadow: "0 12px 32px rgba(0, 0, 0, 0.16)",
          backdropFilter: "blur(12px)",
          cursor: "grab",
          maxWidth: "calc(100vw - 24px)",
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: 12,
        }}
      >
        {/* Drag handle dots */}
        <span
          title="拖动工具栏位置"
          style={{
            display: "inline-flex",
            alignItems: "center",
            color: mutedColor,
            padding: "0 2px",
            letterSpacing: -1,
            fontWeight: 700,
          }}
        >
          ⋮⋮
        </span>

        {/* Tool Selector */}
        <div
          style={{
            display: "inline-flex",
            gap: 3,
            padding: 3,
            borderRadius: 10,
            backgroundColor: darkActive ? "rgba(255,255,255,0.06)" : "rgba(15,23,42,0.05)",
          }}
        >
          {(
            [
              { id: "pen", label: "画笔" },
              { id: "highlighter", label: "荧光笔" },
              { id: "eraser", label: "橡皮擦" },
            ] as const
          ).map((item) => {
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTool(item.id)}
                style={{
                  border: "none",
                  borderRadius: 7,
                  padding: "4px 10px",
                  fontSize: 12,
                  fontWeight: active ? 600 : 500,
                  cursor: "pointer",
                  backgroundColor: active ? "#2563eb" : "transparent",
                  color: active ? "#ffffff" : textColor,
                  transition: "all 120ms ease",
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Colors */}
        {tool !== "eraser" && (
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "0 4px" }}>
            {PEN_COLORS.map((c) => {
              const active = color === c.value;
              const dot = resolveStrokeColor(c.value);
              return (
                <button
                  key={c.id}
                  type="button"
                  title={c.label}
                  aria-label={c.label}
                  onClick={() => setColor(c.value)}
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: "50%",
                    backgroundColor: dot,
                    border: active
                      ? "2px solid #2563eb"
                      : `1.5px solid ${darkActive ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.2)"}`,
                    transform: active ? "scale(1.18)" : "scale(1)",
                    boxShadow: active ? "0 0 0 2px rgba(37,99,235,0.28)" : "none",
                    cursor: "pointer",
                    transition: "transform 120ms ease",
                    padding: 0,
                  }}
                />
              );
            })}
          </div>
        )}

        {/* Stroke Sizes */}
        <div
          style={{
            display: "inline-flex",
            gap: 2,
            padding: 2,
            borderRadius: 8,
            backgroundColor: darkActive ? "rgba(255,255,255,0.06)" : "rgba(15,23,42,0.05)",
          }}
        >
          {PEN_SIZES.map((s) => {
            const active = penSize === s.value;
            return (
              <button
                key={s.label}
                type="button"
                onClick={() => setPenSize(s.value)}
                style={{
                  border: "none",
                  borderRadius: 6,
                  padding: "3px 8px",
                  fontSize: 11,
                  fontWeight: active ? 600 : 500,
                  cursor: "pointer",
                  backgroundColor: active
                    ? darkActive
                      ? "rgba(255,255,255,0.18)"
                      : "#ffffff"
                    : "transparent",
                  color: textColor,
                  boxShadow: active ? "0 1px 3px rgba(0,0,0,0.12)" : "none",
                }}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        {/* Opacity Slider (0% = 100% transparent, 85% = semi-opaque paper) */}
        <label
          title="调节草稿纸遮罩不透明度（越小越透明）"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "0 4px",
            color: mutedColor,
            fontSize: 11,
            cursor: "pointer",
          }}
        >
          <span>透度</span>
          <input
            type="range"
            min={0}
            max={85}
            step={1}
            value={paperOpacity}
            onChange={(e) => handleOpacityChange(Number(e.target.value))}
            style={{ width: 68, accentColor: "#2563eb", cursor: "pointer" }}
          />
          <span style={{ width: 32, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
            {100 - paperOpacity}%
          </span>
        </label>

        {/* Divider */}
        <span style={{ width: 1, height: 18, backgroundColor: barBorder }} />

        {/* Undo / Redo / Clear / Close */}
        <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <button
            type="button"
            disabled={counts.undo === 0}
            onClick={handleUndo}
            title="撤销 (Ctrl+Z)"
            style={{
              border: `1px solid ${barBorder}`,
              borderRadius: 8,
              padding: "4px 9px",
              fontSize: 12,
              backgroundColor: "transparent",
              color: textColor,
              opacity: counts.undo === 0 ? 0.38 : 1,
              cursor: counts.undo === 0 ? "not-allowed" : "pointer",
            }}
          >
            撤销
          </button>
          <button
            type="button"
            disabled={counts.redo === 0}
            onClick={handleRedo}
            title="重做 (Ctrl+Y)"
            style={{
              border: `1px solid ${barBorder}`,
              borderRadius: 8,
              padding: "4px 9px",
              fontSize: 12,
              backgroundColor: "transparent",
              color: textColor,
              opacity: counts.redo === 0 ? 0.38 : 1,
              cursor: counts.redo === 0 ? "not-allowed" : "pointer",
            }}
          >
            重做
          </button>
          <button
            type="button"
            disabled={counts.undo === 0}
            onClick={handleClear}
            title="清空当前草稿"
            style={{
              border: `1px solid ${barBorder}`,
              borderRadius: 8,
              padding: "4px 9px",
              fontSize: 12,
              backgroundColor: "transparent",
              color: "#ef4444",
              opacity: counts.undo === 0 ? 0.38 : 1,
              cursor: counts.undo === 0 ? "not-allowed" : "pointer",
            }}
          >
            清空
          </button>
          <button
            type="button"
            onClick={onClose}
            title="退出草稿纸 (Esc)"
            style={{
              border: "none",
              borderRadius: 8,
              padding: "4px 11px",
              fontSize: 12,
              fontWeight: 600,
              backgroundColor: darkActive ? "#f4f4f5" : "#18181b",
              color: darkActive ? "#18181b" : "#ffffff",
              cursor: "pointer",
            }}
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
