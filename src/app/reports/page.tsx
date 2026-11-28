"use client";

import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { useUI } from "@/lib/ui-store";
import { nowMs, soldLines, startOfDay, startOfMonth, sum } from "@/lib/data/selectors";
import { buyerLabel, STATUS, type BuyerKind } from "@/lib/data/types";
import { downloadSheet } from "@/lib/data/excel";
import { rupees } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/fields";
import { cn } from "@/lib/utils";

const ymd = (t: number) => new Date(t).toLocaleDateString("en-CA");
const PRESETS = [
  { k: "today", label: "Today", range: () => [startOfDay(), Date.now()] },
  { k: "7", label: "Last 7 days", range: () => [startOfDay(new Date(Date.now() - 6 * 86_400_000)), Date.now()] },
  { k: "month", label: "This month", range: () => [startOfMonth(), Date.now()] },
  {
    k: "last",
    label: "Last month",
    range: () => {
      const d = new Date();
      return [new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(), startOfMonth() - 1];
    },
  },
] as const;

export default function ReportsPage() {
  const sales = useStore((s) => s.sales);
  const phones = useStore((s) => s.phones);
  const returns = useStore((s) => s.returns);
  const buyers = useStore((s) => s.buyers);
  const openPhone = useUI((s) => s.openPhone);
  const [from, setFrom] = useState(() => ymd(startOfMonth()));
  const [to, setTo] = useState(() => ymd(nowMs()));
  const [kind, setKind] = useState<BuyerKind | "all">("all");
  const [buyerId, setBuyerId] = useState("");
  const [view, setView] = useState<"buyer" | "model" | "phone">("buyer");

  const buyerOf = useMemo(() => new Map(buyers.map((b) => [b.id, b])), [buyers]);
  const lines = useMemo(() => {
    const a = new Date(from + "T00:00:00").getTime();
    const b = new Date(to + "T00:00:00").getTime() + 86_400_000;
    return soldLines(sales, phones, returns, a, b)
      .filter((l) => kind === "all" || buyerOf.get(l.sale.buyerId)?.kind === kind)
      .filter((l) => !buyerId || l.sale.buyerId === buyerId)
      .sort((x, y) => Date.parse(y.sale.at) - Date.parse(x.sale.at));
  }, [sales, phones, returns, from, to, kind, buyerId, buyerOf]);

  const value = sum(lines, (l) => l.line.price);
  const cost = sum(lines, (l) => l.cost);
  const profit = value - cost;

  const groups = useMemo(() => {
    const map = new Map<string, { label: string; sub?: string; n: number; value: number; profit: number }>();
    for (const l of lines) {
      const key = view === "buyer" ? l.sale.buyerId : l.line.description.split(" · ").slice(0, 2).join(" · ");
      const b = buyerOf.get(l.sale.buyerId);
      const g = map.get(key) ?? { label: view === "buyer" ? (b ? buyerLabel(b) : "Buyer") : key, sub: view === "buyer" ? b?.kind.toUpperCase() : undefined, n: 0, value: 0, profit: 0 };
      g.n++;
      g.value += l.line.price;
      g.profit += l.profit;
      map.set(key, g);
    }
    return [...map.values()].sort((a, b) => b.value - a.value);
  }, [lines, view, buyerOf]);

  function exportExcel() {
    downloadSheet(
      `sales-${from}-to-${to}.xlsx`,
      lines.map((l) => {
        const b = buyerOf.get(l.sale.buyerId);
        return {
          Date: new Date(l.sale.at).toLocaleDateString("en-IN"),
          Bill: l.sale.code,
          Buyer: b ? buyerLabel(b) : "",
          "B2B / B2C": b?.kind.toUpperCase() ?? "",
          Mobile: b?.phone ?? "",
          Phone: l.line.description,
          IMEI: l.line.imei,
          Status: l.phone ? STATUS[l.phone.status].short : "",
          Grade: l.phone?.grade ?? "",
          "Sold for": l.line.price,
          "Bought for": l.cost,
          Profit: l.profit,
          "Sold by": l.sale.by ?? "",
        };
      }),
      "Sales",
    );
  }

  return (
    <div>
      <PageHeader
        title="Reports"
        sub="What sold, to whom, and what you made. Pick the dates."
        actions={
          <Button variant="outline" onClick={exportExcel} disabled={!lines.length}>
            <Download /> Excel
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => {
          const [a, b] = p.range();
          const on = from === ymd(a) && to === ymd(b);
          return (
            <button
              key={p.k}
              onClick={() => {
                setFrom(ymd(a));
                setTo(ymd(b));
              }}
              className={cn("rounded-full border px-3.5 py-1.5 text-[13.5px] font-semibold", on ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-2")}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="From">
          <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To">
          <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label="B2B / B2C">
          <Select value={kind} onChange={(e) => setKind(e.target.value as BuyerKind | "all")}>
            <option value="all">Both</option>
            <option value="b2b">B2B (businesses)</option>
            <option value="b2c">B2C (customers)</option>
          </Select>
        </Field>
        <Field label="Buyer">
          <Select value={buyerId} onChange={(e) => setBuyerId(e.target.value)}>
            <option value="">Everyone</option>
            {buyers
              .filter((b) => kind === "all" || b.kind === kind)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {buyerLabel(b)}
                </option>
              ))}
          </Select>
        </Field>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Phones sold" value={String(lines.length)} />
        <Kpi label="Sales" value={rupees(value)} />
        <Kpi label="Bought for" value={rupees(cost)} />
        <Kpi label="Profit" value={rupees(profit)} sub={value ? `${((profit / value) * 100).toFixed(1)}% of sales` : undefined} good />
      </div>

      <div className="mt-6 flex gap-1 rounded-xl bg-line-soft p-1 text-[14px] font-semibold sm:w-fit">
        {(
          [
            ["buyer", "Who bought"],
            ["model", "By model"],
            ["phone", "Each phone"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} onClick={() => setView(k)} className={cn("flex-1 rounded-lg px-4 py-2 transition sm:flex-none", view === k ? "bg-surface shadow-sm" : "text-ink-2")}>
            {l}
          </button>
        ))}
      </div>

      <div className="mt-3 overflow-x-auto rounded-[var(--radius-panel)] border border-line bg-surface">
        {view === "phone" ? (
          <table className="w-full min-w-[720px] text-[14px]">
            <thead>
              <tr className="border-b border-line text-left text-[12px] uppercase tracking-wider text-ink-3">
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Phone</th>
                <th className="px-4 py-3 font-semibold">Buyer</th>
                <th className="px-4 py-3 text-right font-semibold">Sold</th>
                <th className="px-4 py-3 text-right font-semibold">Bought</th>
                <th className="px-4 py-3 text-right font-semibold">Profit</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => {
                const b = buyerOf.get(l.sale.buyerId);
                return (
                  <tr key={l.sale.id + l.line.phoneId} onClick={() => l.phone && openPhone(l.phone.id)} className="cursor-pointer border-b border-line-soft last:border-0 hover:bg-mist">
                    <td className="px-4 py-2.5 text-ink-2">{new Date(l.sale.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold">{l.line.description}</div>
                      <div className="font-mono text-[12px] text-ink-3">…{l.line.imei.slice(-5)} · {l.sale.code}</div>
                    </td>
                    <td className="px-4 py-2.5">{b ? buyerLabel(b) : ""}</td>
                    <td className="px-4 py-2.5 text-right font-semibold">{rupees(l.line.price)}</td>
                    <td className="px-4 py-2.5 text-right text-ink-2">{rupees(l.cost)}</td>
                    <td className={cn("px-4 py-2.5 text-right font-semibold", l.profit < 0 ? "text-st-scrap" : "text-st-ready")}>{rupees(l.profit)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[560px] text-[14px]">
            <thead>
              <tr className="border-b border-line text-left text-[12px] uppercase tracking-wider text-ink-3">
                <th className="px-4 py-3 font-semibold">{view === "buyer" ? "Buyer" : "Model"}</th>
                <th className="px-4 py-3 text-right font-semibold">Phones</th>
                <th className="px-4 py-3 text-right font-semibold">Sales</th>
                <th className="px-4 py-3 text-right font-semibold">Profit</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.label} className="border-b border-line-soft last:border-0">
                  <td className="px-4 py-2.5 font-semibold">
                    {g.label}
                    {g.sub && <span className="ml-2 rounded bg-brand-soft px-1.5 text-[11px] font-bold text-brand">{g.sub}</span>}
                  </td>
                  <td className="px-4 py-2.5 text-right">{g.n}</td>
                  <td className="px-4 py-2.5 text-right font-semibold">{rupees(g.value)}</td>
                  <td className={cn("px-4 py-2.5 text-right font-semibold", g.profit < 0 ? "text-st-scrap" : "text-st-ready")}>{rupees(g.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!lines.length && <p className="px-4 py-12 text-center text-ink-3">Nothing sold in these dates.</p>}
      </div>
    </div>
  );
}

function Kpi({ label, value, sub, good }: { label: string; value: string; sub?: string; good?: boolean }) {
  return (
    <div className="rounded-[var(--radius-panel)] border border-line bg-surface p-4">
      <div className="text-[13px] font-semibold text-ink-3">{label}</div>
      <div className={cn("font-display mt-1 text-[24px] font-bold", good && "text-st-ready")}>{value}</div>
      {sub && <div className="text-[12.5px] text-ink-3">{sub}</div>}
    </div>
  );
}
