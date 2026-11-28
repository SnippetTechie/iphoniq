"use client";

import { useMemo, useState } from "react";
import { Download, Search, X } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { useUI } from "@/lib/ui-store";
import { can } from "@/lib/roles";
import { daysInStock, searchPhones, sum } from "@/lib/data/selectors";
import { ageMonths } from "@/lib/data/rules";
import { CONDITIONS, CONTENTS, STATUS, STATUS_ORDER, type Location, type PhoneStatus, type Stage } from "@/lib/data/types";
import { downloadSheet } from "@/lib/data/excel";
import { count, localDay, rupees, rupeesShort } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/fields";
import { ScanButton } from "@/components/scan-button";
import { PhoneRow } from "@/components/phone-row";
import { StatusDot } from "@/components/pills";
import { cn } from "@/lib/utils";
import { cleanImei } from "@/lib/imei";

const PAGE = 60;

export default function StockPage() {
  const user = useStore((s) => s.user)!;
  const phones = useStore((s) => s.phones);
  const openPhone = useUI((s) => s.openPhone);
  const showCost = can(user.role, "viewMoney");

  const [q, setQ] = useState("");
  const [stage, setStage] = useState<Stage | "all">("in_stock");
  const [status, setStatus] = useState<PhoneStatus | "all">("all");
  const [loc, setLoc] = useState<Location | "all">("all");
  const [old, setOld] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  const inStock = useMemo(() => phones.filter((p) => p.stage === "in_stock"), [phones]);
  const list = useMemo(() => {
    const base = phones
      .filter((p) => stage === "all" || p.stage === stage)
      .filter((p) => status === "all" || p.status === status)
      .filter((p) => loc === "all" || p.location === loc)
      .filter((p) => !old || (p.stage === "in_stock" && daysInStock(p) >= 30));
    const found = searchPhones(base, q);
    return q.trim() ? found : [...found].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }, [phones, stage, status, loc, old, q]);

  const byStatus = STATUS_ORDER.map((s) => ({ s, n: inStock.filter((p) => p.status === s).length }));

  function exportList() {
    downloadSheet(
      `stock-${localDay()}.xlsx`,
      list.map((p) => ({
        IMEI: p.imei1,
        "IMEI 2": p.imei2 ?? "",
        Brand: p.brand,
        Model: p.model,
        "Storage (GB)": p.storage,
        Colour: p.colour,
        Status: STATUS[p.status].short,
        Box: CONTENTS[p.contents],
        Grade: p.grade ?? "",
        Condition: p.condition ? CONDITIONS[p.condition] : "",
        Remark: p.conditionNote ?? "",
        "Battery %": p.battery ?? "",
        "Age (months)": ageMonths(p.activatedOn) ?? "",
        ...(showCost ? { "Buying price": p.cost } : {}),
        "Selling price": p.price,
        Location: p.location,
        "In stock / sold": p.stage === "sold" ? "Sold" : "In stock",
        "Days in stock": p.stage === "in_stock" ? daysInStock(p) : "",
      })),
      "Stock",
    );
  }

  return (
    <div>
      <PageHeader
        title="Stock"
        sub={
          <>
            <b className="text-ink">{count(inStock.length)} phones</b> in stock
            {showCost && (
              <>
                {" "}· worth <b className="text-ink">{rupeesShort(sum(inStock, (p) => p.cost))}</b> bought, <b className="text-ink">{rupeesShort(sum(inStock, (p) => p.price))}</b> to sell
              </>
            )}
          </>
        }
        actions={
          <Button variant="outline" onClick={exportList} disabled={!list.length}>
            <Download /> Excel
          </Button>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {byStatus.map(({ s, n }) => (
          <button
            key={s}
            onClick={() => {
              setStatus(status === s ? "all" : s);
              setStage("in_stock");
            }}
            className={cn("rounded-2xl border bg-surface px-4 py-3 text-left transition", status === s ? "border-brand ring-2 ring-brand/15" : "border-line hover:border-ink-3")}
          >
            <span className="flex items-center gap-2 text-[13px] font-semibold text-ink-2">
              <StatusDot status={s} /> {STATUS[s].short}
            </span>
            <span className="font-display text-[26px] font-bold">{n}</span>
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <Input value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Last digits of IMEI, or “15 pro blue”" className="h-12 pl-10" />
          {q && (
            <button onClick={() => setQ("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-3" aria-label="Clear">
              <X className="size-4" />
            </button>
          )}
        </div>
        <ScanButton
          onScan={(t) => {
            const imei = cleanImei(t);
            const hit = phones.find((p) => p.imei1 === imei || p.imei2 === imei);
            if (hit) openPhone(hit.id);
            else setQ(imei.slice(-5));
          }}
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-[13.5px]">
        {(
          [
            ["in_stock", "In stock"],
            ["sold", "Sold"],
            ["all", "All"],
          ] as const
        ).map(([v, l]) => (
          <Chip key={v} on={stage === v} onClick={() => setStage(v)}>
            {l}
          </Chip>
        ))}
        <span className="mx-1 w-px bg-line" />
        {(["all", "Shop", "Godown"] as const).map((v) => (
          <Chip key={v} on={loc === v} onClick={() => setLoc(v)}>
            {v === "all" ? "Shop + godown" : v}
          </Chip>
        ))}
        <span className="mx-1 w-px bg-line" />
        <Chip on={old} onClick={() => setOld(!old)}>
          30+ days in stock
        </Chip>
      </div>

      <div className="mt-4 rounded-[var(--radius-panel)] border border-line bg-surface p-2">
        {list.length ? (
          <>
            <div className="divide-y divide-line-soft">
              {list.slice(0, limit).map((p) => (
                <PhoneRow key={p.id} p={p} showCost={showCost} onClick={() => openPhone(p.id)} />
              ))}
            </div>
            {list.length > limit && (
              <button onClick={() => setLimit(limit + PAGE)} className="w-full py-3 text-sm font-semibold text-brand">
                Show more ({count(list.length - limit)} left)
              </button>
            )}
          </>
        ) : (
          <p className="px-4 py-12 text-center text-ink-3">No phones match.</p>
        )}
      </div>
      {showCost && list.length > 0 && (
        <p className="mt-3 text-right text-[13px] text-ink-3">
          Showing {count(list.length)} · selling value {rupees(sum(list, (p) => p.price))}
        </p>
      )}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={cn("rounded-full border px-3 py-1.5 font-semibold transition", on ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-2 hover:border-ink-3")}>
      {children}
    </button>
  );
}
