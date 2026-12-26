"use client";
/**
 * hq-ui.tsx — CP-111
 *
 * Shared primitives for the Founder Headquarters + Revenue Analytics
 * command-center surfaces. One place defines the look (CP-328, the
 * current brand): white cards on the soft white page, ocean blue actions,
 * amber reserved for warnings, red only for destructive actions.
 */
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/* ───────────────────────────── Tokens ───────────────────────────── */

export const HQ = {
  canvas: "transparent",
  panel: {
    background: "#ffffff",
    border: "1px solid rgba(11,27,43,0.10)",
    boxShadow: "0 1px 2px rgba(11,27,43,0.04), 0 16px 32px -28px rgba(6,49,143,0.28)",
  } as React.CSSProperties,
  panelSoft: {
    background: "#F6F9FD",
    border: "1px solid rgba(11,27,43,0.10)",
  } as React.CSSProperties,
  cyan: "#0B5FD6",
  amber: "#B45309",
  emerald: "#059669",
  rose: "#E11D48",
};

/** Standard input styling on the cards. */
export const fieldCls =
  "w-full h-10 rounded-lg bg-white border border-slate-200 px-3 text-sm text-slate-900 " +
  "placeholder:text-slate-400 outline-none focus:border-ocean/60 focus:ring-2 focus:ring-ocean/20";

export const areaCls =
  "w-full rounded-lg bg-white border border-slate-200 px-3 py-2 text-sm text-slate-900 " +
  "placeholder:text-slate-400 outline-none focus:border-ocean/60 focus:ring-2 focus:ring-ocean/20 min-h-[72px]";

export const selectCls =
  "w-full h-10 rounded-lg bg-white border border-slate-200 px-2.5 text-sm text-slate-900 " +
  "outline-none focus:border-ocean/60 focus:ring-2 focus:ring-ocean/20 ";

/* ───────────────────────────── Panels ───────────────────────────── */

export function GlassPanel({
  id, title, subtitle, icon, right, children, className,
}: {
  id?: string;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={cn("relative rounded-2xl p-5 overflow-hidden scroll-mt-24", className)} style={HQ.panel}>
      <div className="relative flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="flex items-start gap-2.5 min-w-0">
          {icon && (
            <span className="mt-0.5 h-8 w-8 shrink-0 rounded-lg bg-ocean-ice border border-ocean/25 flex items-center justify-center text-ocean">
              {icon}
            </span>
          )}
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 tracking-tight">{title}</h2>
            {subtitle && <p className="text-[12px] text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
        </div>
        {right && <div className="flex items-center gap-2 shrink-0">{right}</div>}
      </div>
      <div className="relative">{children}</div>
    </section>
  );
}

/** Small pill-shaped status/priority chip. */
export function Chip({ tone = "sky", children, className }: {
  tone?: "sky" | "amber" | "emerald" | "rose" | "slate" | "violet";
  children: React.ReactNode;
  className?: string;
}) {
  const tones: Record<string, string> = {
    sky:     "bg-ocean-ice text-ocean border-ocean/25",
    amber:   "bg-amber-50 text-amber-800 border-amber-200",
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
    rose:    "bg-rose-50 text-rose-700 border-rose-200",
    slate:   "bg-slate-100 text-slate-600 border-slate-200",
    violet:  "bg-ocean-ice text-ocean-deep border-ocean/25",
  };
  return (
    <span className={cn(
      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap",
      tones[tone], className)}>
      {children}
    </span>
  );
}

/* ───────────────────────────── Buttons ──────────────────────────── */

export function HqButton({
  kind = "primary", className, type = "button", ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: "primary" | "ghost" | "outline" | "danger";
}) {
  const kinds: Record<string, string> = {
    primary: "adm-primary font-semibold",
    outline: "border border-ocean/25 text-slate-700 hover:bg-ocean-ice",
    ghost:   "text-slate-600 hover:text-slate-900 hover:bg-slate-100",
    danger:  "bg-rose-600 text-white hover:bg-rose-700 font-semibold",
  };
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg h-9 px-3.5 text-sm transition-colors",
        "disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ocean/40",
        kinds[kind], className)}
      {...props}
    />
  );
}

/* ───────────────────────────── Modal ────────────────────────────── */

/**
 * Modal shell used by every HQ editor. Closes on Escape and on
 * backdrop click; traps initial focus on the panel.
 */
export function HqModal({
  title, subtitle, onClose, children, wide,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#02050D]/50 backdrop-blur-[3px] flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto"
      onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog" aria-modal="true" aria-label={title}
    >
      <div
        ref={ref} tabIndex={-1}
        className={cn("w-full rounded-2xl overflow-hidden outline-none my-4", wide ? "max-w-2xl" : "max-w-lg")}
        style={{
          background: "#ffffff",
          border: "1px solid rgba(11,27,43,0.10)",
          boxShadow: "0 30px 80px -30px rgba(6,49,143,0.45)",
        }}
      >
        <div className="px-5 pt-4 pb-3 flex items-start justify-between border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-slate-900">{title}</h2>
            {subtitle && <p className="text-[12px] text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose} aria-label="Close"
            className="h-8 w-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

/** Labeled field wrapper for modal forms. */
export function Field({ label, required, hint, error, children }: {
  label: string; required?: boolean; hint?: string; error?: string | null; children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-[11px] font-bold uppercase tracking-widest text-slate-600 mb-1.5">
        {label}{required && <span className="text-ocean"> *</span>}
      </span>
      {children}
      {error
        ? <span className="block text-[11px] text-amber-800 mt-1">{error}</span>
        : hint && <span className="block text-[11px] text-slate-500 mt-1">{hint}</span>}
    </label>
  );
}

/** Consistent empty-state block. */
export function EmptyState({ icon, title, hint, action }: {
  icon?: React.ReactNode; title: string; hint?: string; action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center">
      {icon && <div className="mx-auto mb-2 h-10 w-10 rounded-full bg-ocean-ice border border-ocean/25 flex items-center justify-center text-ocean">{icon}</div>}
      <div className="text-sm font-semibold text-slate-900">{title}</div>
      {hint && <div className="text-[12px] text-slate-500 mt-1 max-w-sm mx-auto">{hint}</div>}
      {action && <div className="mt-3 flex justify-center">{action}</div>}
    </div>
  );
}
