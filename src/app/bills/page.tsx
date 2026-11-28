"use client";

import { useMemo, useState } from "react";
import { MessageCircle, Search } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { useUI } from "@/lib/ui-store";
import { saleMoney, sum } from "@/lib/data/selectors";
import { buyerLabel } from "@/lib/data/types";
import { rupees } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/fields";
import { MoneyPill } from "@/components/pills";
import { shareOnWhatsApp } from "@/components/bill-view";
import { cn } from "@/lib/utils";

const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA");
const todayKey = () => new Date().toLocaleDateString("en-CA");

export default function BillsPage() {
  const sales = useStore((s) => s.sales);
  const buyers = useStore((s) => s.buyers);
  const payments = useStore((s) => s.buyerPayments);
  const returns = useStore((s) => s.returns);
  const settings = useStore((s) => s.settings);
  const openBill = useUI((s) => s.openBill);
  const [day, setDay] = useState(todayKey());
  const [q, setQ] = useState("");
  const [pending, setPending] = useState(false);

  const buyerOf = useMemo(() => new Map(buyers.map((b) => [b.id, b])), [buyers]);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return sales
      .filter((s) => (t || pending ? true : dayKey(s.at) === day))
      .filter((s) => {
        if (!t) return true;
        const b = buyerOf.get(s.buyerId);
        return `${s.code} ${b ? buyerLabel(b) + " " + b.name + " " + b.phone : ""} ${s.lines.map((l) => l.imei + " " + l.description).join(" ")}`.toLowerCase().includes(t);
      })
      .map((s) => ({ s, m: saleMoney(s, payments, returns) }))
      .filter(({ m }) => !pending || m.due > 0)
      .sort((a, b) => Date.parse(b.s.at) - Date.parse(a.s.at));
  }, [sales, day, q, pending, buyerOf, payments, returns]);

  return (
    <div>
      <PageHeader title="Bills" sub="Every sale is a bill. Tap one to see it, print it or send it on WhatsApp." />
      <div className="flex flex-wrap gap-2">
        <Input type="date" value={day} max={todayKey()} onChange={(e) => setDay(e.target.value || todayKey())} className="w-auto" disabled={!!q || pending} />
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Bill no., buyer, mobile or IMEI (all dates)" className="pl-10" />
        </div>
        <button
          onClick={() => setPending(!pending)}
          className={cn("rounded-[11px] border px-4 text-sm font-semibold", pending ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-2")}
        >
          Money pending
        </button>
      </div>

      <p className="mt-4 text-[14px] text-ink-2">
        {list.length} bill{list.length === 1 ? "" : "s"} · {rupees(sum(list, (x) => x.m.value))}
        {sum(list, (x) => x.m.due) > 0 && <span className="text-st-scrap"> · {rupees(sum(list, (x) => x.m.due))} pending</span>}
      </p>

      <ul className="mt-2 space-y-2">
        {list.map(({ s, m }) => {
          const b = buyerOf.get(s.buyerId);
          return (
            <li key={s.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
              <button onClick={() => openBill(s.id)} className="min-w-0 flex-1 text-left">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{b ? buyerLabel(b) : "Buyer"}</span>
                  {b?.kind === "b2b" && <span className="rounded bg-brand-soft px-1.5 text-[11.5px] font-bold text-brand">B2B</span>}
                  <MoneyPill status={m.status} />
                </div>
                <div className="mt-0.5 truncate text-[13px] text-ink-3">
                  {s.code} · {new Date(s.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · {s.lines.length === 1 ? s.lines[0].description : `${s.lines.length} phones`} · by {s.by}
                </div>
              </button>
              <div className="text-right">
                <div className="font-display text-[17px] font-bold">{rupees(m.value)}</div>
                {m.due > 0 && <div className="text-[12px] font-semibold text-st-scrap">{rupees(m.due)} due</div>}
              </div>
              <button
                onClick={() => shareOnWhatsApp(s, b, settings?.shopName ?? "our shop")}
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-st-ready-bg text-st-ready transition hover:brightness-95"
                aria-label="Share on WhatsApp"
                title="Share on WhatsApp"
              >
                <MessageCircle className="size-5" />
              </button>
            </li>
          );
        })}
        {!list.length && <li className="rounded-2xl border border-dashed border-line bg-surface px-5 py-12 text-center text-ink-3">No bills {q || pending ? "match" : "on this day"}.</li>}
      </ul>
    </div>
  );
}
