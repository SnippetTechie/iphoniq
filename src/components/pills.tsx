import { cn } from "@/lib/utils";
import { STATUS, type Grade, type PhoneStatus } from "@/lib/data/types";
import type { MoneyStatus } from "@/lib/data/selectors";
import { imeiTail } from "@/lib/imei";

const STATUS_STYLE: Record<PhoneStatus, string> = {
  sealed: "bg-s-sealed-bg text-s-sealed",
  seal_open: "bg-s-open-bg text-s-open",
  activated: "bg-s-act-bg text-s-act",
  pre_owned: "bg-s-used-bg text-s-used",
};
const STATUS_DOT: Record<PhoneStatus, string> = {
  sealed: "bg-s-sealed",
  seal_open: "bg-s-open",
  activated: "bg-s-act",
  pre_owned: "bg-s-used",
};

export function StatusPill({ status, long, className }: { status: PhoneStatus; long?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[12.5px] font-semibold", STATUS_STYLE[status], className)}>
      <span className={cn("size-1.5 rounded-full", STATUS_DOT[status])} />
      {long ? STATUS[status].label : STATUS[status].short}
    </span>
  );
}

export function StatusDot({ status }: { status: PhoneStatus }) {
  return <span className={cn("inline-block size-2 rounded-full", STATUS_DOT[status])} />;
}

const GRADE_STYLE: Record<Grade, string> = {
  A: "border-st-ready/30 text-st-ready",
  B: "border-st-booked/30 text-st-booked",
  C: "border-st-scrap/30 text-st-scrap",
};

export function GradeBadge({ grade, className }: { grade: Grade; className?: string }) {
  return (
    <span className={cn("inline-grid size-6 place-items-center rounded-md border bg-surface font-display text-[13px] font-bold", GRADE_STYLE[grade], className)} title={`Grade ${grade}`}>
      {grade}
    </span>
  );
}

const MONEY_STYLE: Record<MoneyStatus, string> = {
  paid: "bg-st-ready-bg text-st-ready",
  part: "bg-st-booked-bg text-st-booked",
  unpaid: "bg-st-scrap-bg text-st-scrap",
};

export function MoneyPill({ status, overdueDays, className }: { status: MoneyStatus; overdueDays?: number; className?: string }) {
  const label = status === "paid" ? "Paid" : status === "part" ? "Part paid" : "Pending";
  return (
    <span className={cn("inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[12.5px] font-semibold", MONEY_STYLE[status], className)}>
      {label}
      {overdueDays ? ` · ${overdueDays}d late` : ""}
    </span>
  );
}

/** The IMEI with its last 5 digits picked out: what staff search by. */
export function Imei({ imei, className, tail }: { imei: string; className?: string; /** only "…" and the last 5 digits, for tight rows */ tail?: boolean }) {
  return (
    <span className={cn("font-mono text-[13px] tracking-tight text-ink-3", className)}>
      {tail ? "…" : imei.slice(0, -5)}
      <span className="rounded bg-tag-soft px-0.5 font-semibold text-ink">{imeiTail(imei)}</span>
    </span>
  );
}
