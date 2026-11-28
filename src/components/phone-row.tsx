"use client";

import { BatteryMedium, Lock, ShieldAlert } from "lucide-react";
import { GradeBadge, Imei, StatusPill } from "@/components/pills";
import { CONDITIONS, CONTENTS, phoneTitle, type Phone } from "@/lib/data/types";
import { ageMonths, sellProblems } from "@/lib/data/rules";
import { rupees } from "@/lib/format";
import { cn } from "@/lib/utils";

/** One line of facts about a phone, in the words a buyer asks for. */
export function phoneFacts(p: Phone) {
  const age = ageMonths(p.activatedOn);
  return [
    CONTENTS[p.contents],
    age !== undefined && (p.status === "pre_owned" || p.status === "activated") ? (age === 0 ? "under 1 month old" : `${age} month${age === 1 ? "" : "s"} old`) : null,
    p.condition ? CONDITIONS[p.condition] : null,
    p.ram ? `${p.ram} GB RAM` : null,
  ].filter(Boolean) as string[];
}

export function PhoneRow({ p, showCost, onClick, right, className }: { p: Phone; showCost?: boolean; onClick?: () => void; right?: React.ReactNode; className?: string }) {
  const blocked = p.stage === "in_stock" ? sellProblems(p) : [];
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("flex w-full items-center gap-4 rounded-[var(--radius-row)] px-3 py-3 text-left transition hover:bg-mist", className)}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{phoneTitle(p)}</span>
          <StatusPill status={p.status} />
          {p.grade && <GradeBadge grade={p.grade} />}
          {p.battery && (p.status === "pre_owned" || p.battery < 100) && (
            <span className={cn("inline-flex items-center gap-1 text-[12.5px] font-semibold", p.battery < 80 ? "text-st-scrap" : "text-ink-2")}>
              <BatteryMedium className="size-3.5" />
              {p.battery}%
            </span>
          )}
          {p.stage === "sold" && <span className="rounded-full bg-st-sold-bg px-2 py-0.5 text-[12px] font-semibold text-st-sold">Sold</span>}
          {blocked.length > 0 && (
            <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-st-repair" title={blocked.join(" · ")}>
              {blocked[0].startsWith("Find") ? <Lock className="size-3.5" /> : <ShieldAlert className="size-3.5" />} Can&apos;t sell yet
            </span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-ink-3">
          <Imei imei={p.imei1} />
          <span>{phoneFacts(p).join(" · ")}</span>
          {p.conditionNote && <span className="italic">“{p.conditionNote}”</span>}
        </div>
      </div>
      {right ?? (
        <div className="shrink-0 text-right">
          <div className="font-display text-[17px] font-bold">{rupees(p.stage === "sold" ? p.soldPrice ?? p.price : p.price)}</div>
          {showCost && <div className="text-[12px] text-ink-3">bought {rupees(p.cost)}</div>}
        </div>
      )}
    </button>
  );
}
