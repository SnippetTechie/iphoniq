"use client";

import Link from "next/link";
import { useMemo } from "react";
import { AlertTriangle, ArrowRight, Clock, PackagePlus, ScanLine } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { useUI } from "@/lib/ui-store";
import { daysAgo, daysInStock, purchaseMoney, saleMoney, soldLines, startOfDay, startOfMonth, sum } from "@/lib/data/selectors";
import { sellProblems } from "@/lib/data/rules";
import { buyerLabel, phoneTitle, STATUS, STATUS_ORDER } from "@/lib/data/types";
import { count, rupees, rupeesShort, timeAgo } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { StatusDot } from "@/components/pills";
import { cn } from "@/lib/utils";

export default function Home() {
  const user = useStore((s) => s.user)!;
  const phones = useStore((s) => s.phones);
  const sales = useStore((s) => s.sales);
  const returns = useStore((s) => s.returns);
  const payments = useStore((s) => s.buyerPayments);
  const purchases = useStore((s) => s.purchases);
  const supplierPayments = useStore((s) => s.supplierPayments);
  const suppliers = useStore((s) => s.suppliers);
  const buyers = useStore((s) => s.buyers);
  const activity = useStore((s) => s.activity);
  const openPhone = useUI((s) => s.openPhone);

  const d = useMemo(() => {
    const today = soldLines(sales, phones, returns, startOfDay());
    const month = soldLines(sales, phones, returns, startOfMonth());
    const stock = phones.filter((p) => p.stage === "in_stock");
    const toCollect = sum(sales, (s) => saleMoney(s, payments, returns).due);
    const owe = purchases.map((p) => ({ p, m: purchaseMoney(p, supplierPayments) })).filter((x) => x.m.due > 0);
    const days = Array.from({ length: 14 }, (_, i) => {
      const from = daysAgo(13 - i);
      const lines = soldLines(sales, phones, returns, from, from + 86_400_000);
      return { from, amount: sum(lines, (l) => l.line.price), profit: sum(lines, (l) => l.profit), n: lines.length };
    });
    const blocked = stock.filter((p) => sellProblems(p).length);
    const old = stock.filter((p) => daysInStock(p) >= 30).sort((a, b) => daysInStock(b) - daysInStock(a));
    const byBuyer = new Map<string, { n: number; amount: number }>();
    for (const l of month) {
      const x = byBuyer.get(l.sale.buyerId) ?? { n: 0, amount: 0 };
      byBuyer.set(l.sale.buyerId, { n: x.n + 1, amount: x.amount + l.line.price });
    }
    const top = [...byBuyer.entries()].sort((a, b) => b[1].amount - a[1].amount).slice(0, 5);
    return { today, month, stock, toCollect, owe, days, blocked, old, top };
  }, [phones, sales, returns, payments, purchases, supplierPayments]);

  const max = Math.max(1, ...d.days.map((x) => x.amount));
  const hello = new Date().getHours() < 12 ? "Good morning" : new Date().getHours() < 17 ? "Good afternoon" : "Good evening";
  const oweTotal = sum(d.owe, (x) => x.m.due);
  const overdue = d.owe.filter((x) => x.m.overdueDays > 0);

  return (
    <div>
      <PageHeader
        title={`${hello}, ${user.name.split(" ")[0]}`}
        sub={new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/add">
                <PackagePlus /> Add stock
              </Link>
            </Button>
            <Button asChild>
              <Link href="/sell">
                <ScanLine /> Sell
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile dark label="Sold today" value={rupees(sum(d.today, (l) => l.line.price))} sub={`${d.today.length} phone${d.today.length === 1 ? "" : "s"} · profit ${rupees(sum(d.today, (l) => l.profit))}`} />
        <Tile label="This month" value={rupeesShort(sum(d.month, (l) => l.line.price))} sub={`${d.month.length} phones · profit ${rupeesShort(sum(d.month, (l) => l.profit))}`} />
        <Tile label="In stock" value={`${count(d.stock.length)} phones`} sub={`bought ${rupeesShort(sum(d.stock, (p) => p.cost))} · sells for ${rupeesShort(sum(d.stock, (p) => p.price))}`} href="/stock" />
        <Tile
          label="Money"
          value={<span className="text-st-ready">{rupeesShort(d.toCollect)} <span className="text-[14px] font-semibold text-ink-3">to collect</span></span>}
          sub={<span className={cn(oweTotal > 0 && "text-st-scrap")}>{rupeesShort(oweTotal)} to pay suppliers{overdue.length ? ` · ${overdue.length} late` : ""}</span>}
          href="/buyers"
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="rounded-[var(--radius-panel)] border border-line bg-surface p-5 sm:p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-lg font-bold">Sales, last 14 days</h2>
            <Link href="/reports" className="text-sm font-semibold text-brand">
              Reports →
            </Link>
          </div>
          <div className="mt-5 flex h-44 items-end gap-1.5">
            {d.days.map((x) => (
              <div key={x.from} className="group relative flex h-full flex-1 flex-col justify-end">
                <div
                  className={cn("rounded-t-md transition", x.from === startOfDay() ? "bg-brand" : "bg-brand/25 group-hover:bg-brand/50")}
                  style={{ height: `${Math.max(2, (x.amount / max) * 100)}%` }}
                />
                <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-[12px] text-white group-hover:block">
                  {new Date(x.from).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}: {rupees(x.amount)} · {x.n} phones · profit {rupees(x.profit)}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between text-[12px] text-ink-3">
            <span>{new Date(d.days[0].from).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
            <span>Today</span>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-2 xl:grid-cols-4">
            {STATUS_ORDER.map((s) => {
              const n = d.stock.filter((p) => p.status === s).length;
              return (
                <div key={s} className="rounded-xl bg-mist px-3 py-2.5">
                  <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-2">
                    <StatusDot status={s} /> {STATUS[s].short}
                  </div>
                  <div className="font-display text-[20px] font-bold">{n}</div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-4">
          {(d.blocked.length > 0 || d.old.length > 0 || overdue.length > 0) && (
            <div className="rounded-[var(--radius-panel)] border border-st-booked/30 bg-st-booked-bg/50 p-5">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                <AlertTriangle className="size-5 text-st-booked" /> Needs attention
              </h2>
              <ul className="mt-3 space-y-2 text-[14px]">
                {d.blocked.length > 0 && (
                  <li>
                    <b>{d.blocked.length}</b> phone{d.blocked.length === 1 ? "" : "s"} can&apos;t be sold yet (lock or blacklist check):{" "}
                    {d.blocked.slice(0, 3).map((p, i) => (
                      <button key={p.id} onClick={() => openPhone(p.id)} className="font-semibold text-brand underline-offset-2 hover:underline">
                        {i ? ", " : ""}…{p.imei1.slice(-5)}
                      </button>
                    ))}
                  </li>
                )}
                {d.old.length > 0 && (
                  <li>
                    <b>{d.old.length}</b> phone{d.old.length === 1 ? "" : "s"} in stock for 30+ days. Oldest: {phoneTitle(d.old[0])} ({daysInStock(d.old[0])} days)
                  </li>
                )}
                {overdue.map(({ p, m }) => (
                  <li key={p.id}>
                    Pay <b>{suppliers.find((s) => s.id === p.supplierId)?.name}</b> {rupees(m.due)} for {p.code}, {m.overdueDays} days late
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-[var(--radius-panel)] border border-line bg-surface p-5">
            <h2 className="font-display text-lg font-bold">Top buyers this month</h2>
            <ul className="mt-3 space-y-2">
              {d.top.map(([id, x]) => {
                const b = buyers.find((y) => y.id === id);
                return (
                  <li key={id} className="flex items-center justify-between gap-3 text-[14px]">
                    <span className="min-w-0 truncate">
                      <span className="font-semibold">{b ? buyerLabel(b) : "Buyer"}</span>
                      <span className="text-ink-3"> · {x.n} phone{x.n === 1 ? "" : "s"}</span>
                    </span>
                    <span className="font-semibold">{rupees(x.amount)}</span>
                  </li>
                );
              })}
              {!d.top.length && <li className="text-[14px] text-ink-3">No sales yet this month.</li>}
            </ul>
          </div>
        </section>
      </div>

      <section className="mt-6 rounded-[var(--radius-panel)] border border-line bg-surface p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <Clock className="size-5 text-ink-3" /> Who did what
        </h2>
        <ul className="mt-3 divide-y divide-line-soft">
          {activity.slice(0, 12).map((a) => (
            <li key={a.id} className="flex items-start justify-between gap-4 py-2.5 text-[14px]">
              <span>
                {a.text}
                {a.by && <span className="text-ink-3"> · {a.by}</span>}
              </span>
              <span className="shrink-0 text-[12.5px] text-ink-3">{timeAgo(a.at)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Tile({ label, value, sub, dark, href }: { label: string; value: React.ReactNode; sub: React.ReactNode; dark?: boolean; href?: string }) {
  const body = (
    <>
      <div className={cn("text-[13px] font-semibold", dark ? "text-white/60" : "text-ink-3")}>{label}</div>
      <div className="font-display mt-1 text-[28px] font-bold leading-tight">{value}</div>
      <div className={cn("mt-1 text-[13px]", dark ? "text-white/70" : "text-ink-2")}>{sub}</div>
      {href && <ArrowRight className="absolute right-4 top-4 size-4 opacity-0 transition group-hover:opacity-60" />}
    </>
  );
  const cls = cn("group relative block rounded-[var(--radius-panel)] border p-5 transition", dark ? "border-transparent bg-brand-deep text-white" : "border-line bg-surface hover:border-ink-3");
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
