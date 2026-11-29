import Link from "next/link";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Tiny trend line, no axes. */
export function Sparkline({ values, className, stroke = "var(--color-brand)" }: { values: number[]; className?: string; stroke?: string }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const w = 100;
  const h = 32;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - ((v - min) / (max - min || 1)) * (h - 4) - 2]);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn("h-7 w-16 shrink-0 2xl:w-20", className)} aria-hidden>
      <path d={`${d} L${w},${h} L0,${h} Z`} fill={stroke} opacity=".08" />
      <path d={d} fill="none" stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** "+12% vs yesterday". Up is good unless `invert`. */
export function Delta({ now, before, label, invert }: { now: number; before: number; label: string; invert?: boolean }) {
  if (!before) return <span className="text-[12.5px] text-ink-3">Nothing to compare {label.replace(/^vs /, "with ")}</span>;
  const pct = Math.round(((now - before) / Math.abs(before)) * 100);
  const up = pct >= 0;
  const good = invert ? !up : up;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex items-center gap-1 text-[12.5px]">
      <span className={cn("inline-flex items-center rounded-md px-1.5 py-0.5 font-semibold", good ? "bg-st-ready-bg text-st-ready" : "bg-st-scrap-bg text-st-scrap")}>
        <Icon className="size-3.5" />
        {Math.abs(pct)}%
      </span>
      <span className="text-ink-3">{label}</span>
    </span>
  );
}

export function StatCard({
  label,
  icon: Icon,
  value,
  foot,
  spark,
  href,
  tone = "default",
}: {
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  value: React.ReactNode;
  foot?: React.ReactNode;
  spark?: number[];
  href?: string;
  tone?: "default" | "brand";
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className={cn("flex items-center gap-2 whitespace-nowrap text-[13.5px] font-semibold", tone === "brand" ? "text-white/70" : "text-ink-2")}>
          {Icon && (
            <span className={cn("grid size-7 place-items-center rounded-lg", tone === "brand" ? "bg-white/10 text-tag" : "bg-brand-soft text-brand")}>
              <Icon className="size-4" />
            </span>
          )}
          {label}
        </span>
        {spark && <Sparkline values={spark} stroke={tone === "brand" ? "var(--color-tag)" : undefined} />}
      </div>
      <div className="font-display mt-3 text-[28px] font-bold leading-none tracking-tight">{value}</div>
      {foot && <div className={cn("mt-2.5", tone === "brand" && "[&_.text-ink-3]:text-white/55")}>{foot}</div>}
    </>
  );
  const cls = cn("block p-5 transition", tone === "brand" ? "rounded-[var(--radius-panel)] bg-brand-deep text-white" : "card hover:border-line");
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
