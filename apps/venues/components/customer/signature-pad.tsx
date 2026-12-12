"use client";
/**
 * SignaturePad — CP-135
 *
 * Finger/mouse signature on a canvas. Emits a PNG data URL on every stroke
 * end (null when cleared). Pointer events cover touch, pen and mouse; the
 * canvas is drawn at device pixel ratio so the stored image is crisp.
 *
 * Accessibility: people who can't draw with a finger or mouse (keyboard,
 * screen reader, switch, tremor) can choose "Type your name instead". The
 * typed name is drawn onto the same canvas, so callers still get one PNG.
 */
import { useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";

export function SignaturePad({
  onChange, height = 160, primary = "#111827",
}: {
  onChange: (dataUrl: string | null) => void;
  height?: number;
  primary?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);
  const [typed, setTyped] = useState(false);
  const [name, setName] = useState("");

  // Size the bitmap to the element × DPR once mounted / on resize.
  useEffect(() => {
    const c = canvasRef.current; if (!c) return;
    const fit = () => {
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      const rect = c.getBoundingClientRect();
      const w = Math.round(rect.width * dpr), h = Math.round(height * dpr);
      if (c.width !== w || c.height !== h) {
        // Preserve existing ink across a resize.
        const prev = hasInk ? c.toDataURL("image/png") : null;
        c.width = w; c.height = h;
        const ctx = c.getContext("2d")!;
        ctx.scale(dpr, dpr);
        ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = 2.4; ctx.strokeStyle = primary;
        if (prev) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0, rect.width, height); img.src = prev; }
      }
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(c);
    return () => ro.disconnect();
  }, [height, primary, hasInk]);

  function pos(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    if (typed) return;
    e.preventDefault();
    const ctx = e.currentTarget.getContext("2d")!;
    const { x, y } = pos(e);
    drawing.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    ctx.beginPath(); ctx.moveTo(x, y);
    // A tap should still leave a dot.
    ctx.lineTo(x + 0.1, y + 0.1); ctx.stroke();
    setHasInk(true);
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    e.preventDefault();
    const ctx = e.currentTarget.getContext("2d")!;
    const { x, y } = pos(e);
    ctx.lineTo(x, y); ctx.stroke();
  }
  function up(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    drawing.current = false;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    onChange(e.currentTarget.toDataURL("image/png"));
  }
  function wipe() {
    const c = canvasRef.current; if (!c) return;
    const ctx = c.getContext("2d")!;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height); ctx.restore();
  }
  function clear() {
    wipe();
    setHasInk(false);
    setName("");
    onChange(null);
  }
  function typeName(v: string) {
    setName(v);
    wipe();
    const c = canvasRef.current; if (!c) return;
    const t = v.trim();
    if (!t) { setHasInk(false); onChange(null); return; }
    const ctx = c.getContext("2d")!;
    const w = c.getBoundingClientRect().width;
    let size = Math.round(height * 0.32);
    const font = (n: number) => `italic 600 ${n}px "Brush Script MT","Segoe Script","Snell Roundhand",cursive`;
    ctx.save();
    ctx.fillStyle = primary; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = font(size);
    while (size > 14 && ctx.measureText(t).width > w - 32) { size -= 2; ctx.font = font(size); }
    ctx.fillText(t, w / 2, height / 2);
    ctx.restore();
    setHasInk(true);
    onChange(c.toDataURL("image/png"));
  }
  function switchMode() {
    clear();
    setTyped((v) => !v);
  }

  return (
    <div>
      {typed && (
        <label className="mb-2 block text-sm font-semibold text-zinc-800">
          Type your full name to sign
          <input
            type="text"
            autoComplete="name"
            value={name}
            onChange={(e) => typeName(e.target.value)}
            className="mt-1 block h-12 w-full rounded-xl border-2 border-zinc-300 bg-white px-3 text-base font-normal text-zinc-900 focus:border-zinc-800 focus:outline-none"
          />
        </label>
      )}
      <div className="relative">
        <canvas
          ref={canvasRef}
          style={{ height, touchAction: typed ? "auto" : "none" }}
          className="w-full rounded-xl border-2 border-dashed border-zinc-300 bg-white"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onPointerLeave={up}
          role="img"
          aria-label={typed ? (name.trim() ? `Signature preview: ${name.trim()}` : "Signature preview") : "Signature area. Draw your signature, or choose Type your name instead."}
        />
        {!hasInk && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-sm text-zinc-600" aria-hidden>
            {typed ? "Your typed name appears here" : "Sign here with your finger"}
          </div>
        )}
        <div className="absolute bottom-2 left-3 right-14 border-t border-zinc-200 pointer-events-none" />
        {hasInk && (
          <button type="button" onClick={clear}
            className="absolute top-2 right-2 h-8 px-2.5 rounded-full bg-white border text-[11px] font-bold text-zinc-700 inline-flex items-center gap-1 shadow-sm">
            <Eraser className="h-3 w-3" aria-hidden /> Clear
          </button>
        )}
      </div>
      <button type="button" onClick={switchMode}
        className="mt-2 text-sm font-semibold text-zinc-800 underline underline-offset-2">
        {typed ? "Draw your signature instead" : "Type your name instead"}
      </button>
    </div>
  );
}
