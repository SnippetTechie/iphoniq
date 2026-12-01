"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { BellRing, BatteryWarning, ClipboardList, Clock, HandCoins, IndianRupee, Lock, ShieldAlert, Smartphone, TrendingUp, Wallet } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { useUI } from "@/lib/ui-store";
import { monthStarts, nowMs, daysAgo, daysInStock, purchaseMoney, saleMoney, soldLines, startOfDay, startOfMonth, sum } from "@/lib/data/selectors";
import { sellProblems } from "@/lib/data/rules";
import { buyerLabel, phoneTitle, STATUS, STATUS_ORDER } from "@/lib/data/types";
import { count, rupees, rupeesShort, timeAgo } from "@/lib/format";
import { Panel } from "@/components/page-header";
import { StatCard, Delta } from "@/components/stat-card";
import { PhoneGlyph } from "@/components/phone-glyph";
import { MoneyPill, StatusDot } from "@/components/pills";
import { DataTable } from "@/components/ui/data-table";
import { useSendReminder } from "@/components/bill-view";
import { cn } from "@/lib/utils";

const STATUS_BAR: Record<string, string> = { sealed: "bg-s-sealed", seal_open: "bg-s-open", activated: "bg-s-act", pre_owned: "bg-s-used" };

export default function Dashboard() {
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
  const openBill = useUI((s) => s.openBill);
  const [range, setRange] = useState<7 | 14 | 30 | 12>(14); // 12 = twelve months

  const d = useMemo(() => {
    const day = (from: number) => soldLines(sales, phones, returns, from, from + 86_400_000);
    const today = day(startOfDay());
    const yesterday = day(daysAgo(1));
    const month = soldLines(sales, phones, returns, startOfMonth());
    // the same number of days last month, for a fair comparison
    const now = new Date();
    const lmStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    const lastMonthSoFar = soldLines(sales, phones, returns, lmStart, new Date(now.getFullYear(), now.getMonth() - 1, now.getDate() + 1).getTime());
    const series = Array.from({ length: 30 }, (_, i) => {
      const from = daysAgo(29 - i);
      const lines = day(from);
      return { from, amount: sum(lines, (l) => l.line.price), profit: sum(lines, (l) => l.profit), n: lines.length };
    });
    const stock = phones.filter((p) => p.stage === "in_stock");
    const toCollect = sum(sales, (s) => saleMoney(s, payments, returns).due);
    const owe = purchases.map((p) => ({ p, m: purchaseMoney(p, supplierPayments) })).filter((x) => x.m.due > 0);
    // phones with details missing get one summary line; the rest are listed one by one
    const incomplete = stock.filter((p) => p.missing.length);
    const blocked = stock.filter((p) => !p.missing.length && sellProblems(p).length);
    const old = stock.filter((p) => daysInStock(p) >= 30).sort((a, b) => daysInStock(b) - daysInStock(a));
    const weakBattery = stock.filter((p) => p.status === "pre_owned" && (p.battery ?? 100) < 80);
    // brand warranty running out: sell these first, they lose value once it ends
    const warrantySoon = stock
      .filter((p) => p.warrantyUntil && Date.parse(p.warrantyUntil) - nowMs() < 30 * 86_400_000)
      .sort((a, b) => Date.parse(a.warrantyUntil!) - Date.parse(b.warrantyUntil!));
    // bills with money pending and no reminder in the last 7 days
    const toRemind = sales
      .map((s) => ({ s, m: saleMoney(s, payments, returns) }))
      .filter((x) => x.m.due > 0 && (!x.s.lastRemindedAt || nowMs() - Date.parse(x.s.lastRemindedAt) > 7 * 86_400_000) && nowMs() - Date.parse(x.s.at) > 2 * 86_400_000)
      .sort((a, b) => b.m.due - a.m.due);
    const months12 = monthStarts(12).map((m) => {
      const ls = soldLines(sales, phones, returns, m.from, m.to);
      return { from: m.from, label: m.label, amount: sum(ls, (l) => l.line.price), profit: sum(ls, (l) => l.profit), n: ls.length };
    });
    const models = new Map<string, { n: number; b2b: number; amount: number; colour: string }>();
    const people = new Map<string, { n: number; amount: number; profit: number }>();
    for (const l of month) {
      const key = l.line.description.split(" · ")[0];
      const x = models.get(key) ?? { n: 0, b2b: 0, amount: 0, colour: l.phone?.colour ?? "" };
      const isB2b = buyers.find((b) => b.id === l.sale.buyerId)?.kind === "b2b";
      models.set(key, { n: x.n + 1, b2b: x.b2b + (isB2b ? 1 : 0), amount: x.amount + l.line.price, colour: x.colour });
      const who = l.sale.salesman ?? l.sale.by ?? "—";
      const y = people.get(who) ?? { n: 0, amount: 0, profit: 0 };
      people.set(who, { n: y.n + 1, amount: y.amount + l.line.price, profit: y.profit + l.profit });
    }
    const buyersMonth = new Map<string, { n: number; amount: number }>();
    for (const l of month) {
      const x = buyersMonth.get(l.sale.buyerId) ?? { n: 0, amount: 0 };
      buyersMonth.set(l.sale.buyerId, { n: x.n + 1, amount: x.amount + l.line.price });
    }
    return {
      today,
      yesterday,
      month,
      lastMonthSoFar,
      series,
      stock,
      toCollect,
      owe,
      blocked,
      incomplete,
      old,
      weakBattery,
      warrantySoon,
      toRemind,
      months12,
      topSalesmen: [...people.entries()].sort((a, b) => b[1].amount - a[1].amount).slice(0, 5),
      topModels: [...models.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 5),
      topBuyers: [...buyersMonth.entries()].sort((a, b) => b[1].amount - a[1].amount).slice(0, 5),
    };
  }, [phones, sales, returns, payments, purchases, supplierPayments, buyers]);

  const shown = range === 12 ? d.months12 : d.series.slice(-range);
  const max = Math.max(1, ...shown.map((x) => x.amount));
  const oweTotal = sum(d.owe, (x) => x.m.due);
  const late = d.owe.filter((x) => x.m.overdueDays > 0);
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const todayAmount = sum(d.today, (l) => l.line.price);
  const monthProfit = sum(d.month, (l) => l.profit);
  const recent = useMemo(() => [...sales].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 6), [sales]);
  const alerts = d.blocked.length + d.old.length + late.length + d.weakBattery.length + d.warrantySoon.length + d.toRemind.length + (d.incomplete.length ? 1 : 0);
  const sendReminder = useSendReminder();
  const buyerName = (id: string) => {
    const b = buyers.find((x) => x.id === id);
    return b ? buyerLabel(b) : "Buyer";
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[26px] font-bold sm:text-[30px]">
          {hello}, {user.name.split(" ")[0]}
        </h1>
        <p className="text-[15px] text-ink-2">Here&apos;s the shop today, {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          tone="brand"
          label="Sales today"
          icon={IndianRupee}
          value={rupees(todayAmount)}
          spark={d.series.slice(-14).map((x) => x.amount)}
          foot={
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
              <Delta now={todayAmount} before={sum(d.yesterday, (l) => l.line.price)} label="vs yesterday" />
              <span className="text-white/60">
                {d.today.length} phone{d.today.length === 1 ? "" : "s"} · profit {rupees(sum(d.today, (l) => l.profit))}
              </span>
            </div>
          }
        />
        <StatCard
          label="Profit this month"
          icon={TrendingUp}
          value={rupeesShort(monthProfit)}
          spark={d.series.map((x) => x.profit)}
          foot={<Delta now={monthProfit} before={sum(d.lastMonthSoFar, (l) => l.profit)} label="vs same days last month" />}
          href="/reports"
        />
        <StatCard
          label="Phones in stock"
          icon={Smartphone}
          value={count(d.stock.length)}
          foot={
            <span className="text-[12.5px] text-ink-3">
              bought {rupeesShort(sum(d.stock, (p) => p.cost))} · sells for <b className="text-ink-2">{rupeesShort(sum(d.stock, (p) => p.price))}</b>
            </span>
          }
          href="/stock"
        />
        <StatCard
          label="To collect"
          icon={Wallet}
          value={<span className="text-st-ready">{rupeesShort(d.toCollect)}</span>}
          foot={
            <span className={cn("text-[12.5px]", oweTotal > 0 ? "text-st-scrap" : "text-ink-3")}>
              <HandCoins className="mr-1 inline size-3.5" />
              {rupeesShort(oweTotal)} to pay suppliers{late.length ? ` · ${late.length} late` : ""}
            </span>
          }
          href="/bills"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel
          title="Sales"
          action={
            <div className="flex rounded-lg bg-mist p-0.5 text-[13px] font-semibold">
              {([7, 14, 30, 12] as const).map((r) => (
                <button key={r} onClick={() => setRange(r)} className={cn("rounded-md px-2.5 py-1 transition", range === r ? "bg-surface text-ink shadow-sm" : "text-ink-3")}>
                  {r === 12 ? (
                    <>
                      12<span className="hidden sm:inline"> months</span>
                      <span className="sm:hidden">m</span>
                    </>
                  ) : (
                    <>
                      {r}
                      <span className="hidden sm:inline"> days</span>
                      <span className="sm:hidden">d</span>
                    </>
                  )}
                </button>
              ))}
            </div>
          }
        >
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-[13.5px]">
            <span>
              <span className="text-ink-3">Sales </span>
              <b>{rupees(sum(shown, (x) => x.amount))}</b>
            </span>
            <span>
              <span className="text-ink-3">Profit </span>
              <b className="text-st-ready">{rupees(sum(shown, (x) => x.profit))}</b>
            </span>
            <span>
              <span className="text-ink-3">Phones </span>
              <b>{sum(shown, (x) => x.n)}</b>
            </span>
            <span className="ml-auto flex items-center gap-3 text-[12.5px] text-ink-3">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-brand/30" /> Sales
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-brand" /> Profit
              </span>
            </span>
          </div>
          <div className="relative mt-4 h-52">
            {[0.25, 0.5, 0.75, 1].map((f) => (
              <div key={f} className="absolute inset-x-0 border-t border-dashed border-line-soft" style={{ bottom: `${f * 100}%` }}>
                <span className="absolute -top-2.5 right-0 bg-surface pl-1 text-[11px] text-ink-3">{rupeesShort(max * f)}</span>
              </div>
            ))}
            <div className="absolute inset-0 flex items-end gap-[3px] pr-12">
              {shown.map((x) => (
                <div key={x.from} className="group relative flex h-full flex-1 flex-col justify-end">
                  <div className="relative w-full rounded-t-[5px] bg-brand/25 transition group-hover:bg-brand/40" style={{ height: `${Math.max(1, (x.amount / max) * 100)}%` }}>
                    <div className="absolute inset-x-0 bottom-0 rounded-t-[5px] bg-brand" style={{ height: `${x.amount ? Math.max(0, (x.profit / x.amount) * 100) : 0}%` }} />
                  </div>
                  <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-[12px] text-white shadow-lg group-hover:block">
                    <b>{range === 12 ? new Date(x.from).toLocaleDateString("en-IN", { month: "long", year: "numeric" }) : new Date(x.from).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</b>
                    <br />
                    {rupees(x.amount)} · {x.n} phones · profit {rupees(x.profit)}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-2 flex justify-between pr-12 text-[11.5px] text-ink-3">
            <span>{new Date(shown[0].from).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
            <span>Today</span>
          </div>
        </Panel>

        <Panel
          title={
            <span className="flex items-center gap-2">
              Needs attention {alerts > 0 && <span className="rounded-full bg-st-scrap px-2 py-0.5 text-[12px] font-bold text-white">{alerts}</span>}
            </span>
          }
          bodyClassName="px-2 pb-3"
        >
          {alerts === 0 ? (
            <p className="px-3 py-8 text-center text-[14px] text-ink-3">All clear. Nothing waiting on you.</p>
          ) : (
            <ul className="max-h-[300px] space-y-0.5 overflow-y-auto">
              {d.incomplete.length > 0 && (
                <Alert
                  icon={ClipboardList}
                  tone="bad"
                  title={`${d.incomplete.length} phone${d.incomplete.length === 1 ? " needs" : "s need"} details`}
                  sub="From the Excel import. They can't be sold until filled in"
                  href="/stock?tab=details"
                  cta="Fill in"
                />
              )}
              {d.blocked.map((p) => (
                <Alert key={p.id} icon={sellProblems(p)[0].startsWith("Find") ? Lock : ShieldAlert} tone="bad" title={phoneTitle(p)} sub={sellProblems(p)[0]} onClick={() => openPhone(p.id, "edit")} cta="Fix" />
              ))}
              {late.map(({ p, m }) => (
                <Alert key={p.id} icon={HandCoins} tone="bad" title={`Pay ${suppliers.find((s) => s.id === p.supplierId)?.name ?? "supplier"}`} sub={`${rupees(m.due)} for ${p.code}, ${m.overdueDays} days late`} href="/suppliers" cta="Pay" />
              ))}
              {d.toRemind.slice(0, 4).map(({ s, m }) => (
                <Alert
                  key={s.id}
                  icon={BellRing}
                  tone="bad"
                  title={`${buyerName(s.buyerId)} owes ${rupees(m.due)}`}
                  sub={`${s.code} · ${Math.floor((nowMs() - Date.parse(s.at)) / 86_400_000)} days · ${s.reminders ? `${s.reminders} reminder${s.reminders === 1 ? "" : "s"} sent` : "no reminder yet"}`}
                  onClick={() => sendReminder(s, buyers.find((b) => b.id === s.buyerId), m.due)}
                  cta="Remind"
                />
              ))}
              {d.toRemind.length > 4 && (
                <li className="px-3 pb-1 text-[13px]">
                  <Link href="/bills?tab=pending" className="font-semibold text-brand">
                    +{d.toRemind.length - 4} more bills to remind →
                  </Link>
                </li>
              )}
              {d.warrantySoon.slice(0, 4).map((p) => {
                const days = Math.ceil((Date.parse(p.warrantyUntil!) - nowMs()) / 86_400_000);
                return (
                  <Alert
                    key={p.id}
                    icon={ShieldAlert}
                    tone={days < 0 ? "bad" : "warn"}
                    title={phoneTitle(p)}
                    sub={days < 0 ? `Warranty ended ${-days} days ago` : `Warranty ends in ${days} day${days === 1 ? "" : "s"}: sell this first`}
                    onClick={() => openPhone(p.id)}
                    cta="Open"
                  />
                );
              })}
              {d.weakBattery.slice(0, 3).map((p) => (
                <Alert key={p.id} icon={BatteryWarning} tone="warn" title={phoneTitle(p)} sub={`Battery ${p.battery}%: tell the buyer, or price it lower`} onClick={() => openPhone(p.id)} cta="Open" />
              ))}
              {d.old.slice(0, 5).map((p) => (
                <Alert key={p.id} icon={Clock} tone="warn" title={phoneTitle(p)} sub={`${daysInStock(p)} days in stock. Prices drop every month`} onClick={() => openPhone(p.id)} cta="Open" />
              ))}
              {d.old.length > 5 && (
                <li className="px-3 pt-1 text-[13px]">
                  <Link href="/stock" className="font-semibold text-brand">
                    +{d.old.length - 5} more phones over 30 days →
                  </Link>
                </li>
              )}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 md:grid-cols-2 2xl:grid-cols-4">
        <Panel title="Stock by status" action={<Link href="/stock" className="text-[13px] font-semibold text-brand">View stock</Link>}>
          <div className="flex h-3 overflow-hidden rounded-full bg-mist">
            {STATUS_ORDER.map((s) => {
              const n = d.stock.filter((p) => p.status === s).length;
              return n ? <div key={s} className={STATUS_BAR[s]} style={{ width: `${(n / Math.max(1, d.stock.length)) * 100}%` }} title={`${STATUS[s].short}: ${n}`} /> : null;
            })}
          </div>
          <ul className="mt-4 space-y-2.5">
            {STATUS_ORDER.map((s) => {
              const list = d.stock.filter((p) => p.status === s);
              return (
                <li key={s} className="flex items-center justify-between text-[14px]">
                  <span className="flex items-center gap-2">
                    <StatusDot status={s} /> {STATUS[s].label}
                  </span>
                  <span className="flex items-baseline gap-3">
                    <span className="text-[12.5px] text-ink-3">{rupeesShort(sum(list, (p) => p.price))}</span>
                    <b className="w-8 text-right">{list.length}</b>
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title="Best sellers this month">
          <ul className="space-y-2.5">
            {d.topModels.map(([model, x], i) => (
              <li key={model} className="flex items-center gap-3">
                <span className="w-4 text-[12.5px] font-bold text-ink-3">{i + 1}</span>
                <PhoneGlyph colour={x.colour} className="size-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">{model}</span>
                  <span className="block text-[12.5px] text-ink-3">
                    {x.n} sold · {x.b2b} B2B · {x.n - x.b2b} B2C
                  </span>
                </span>
                <span className="text-[14px] font-semibold">{rupeesShort(x.amount)}</span>
              </li>
            ))}
            {!d.topModels.length && <li className="text-[14px] text-ink-3">No sales yet this month.</li>}
          </ul>
        </Panel>

        <Panel title="Top buyers this month" action={<Link href="/buyers" className="text-[13px] font-semibold text-brand">All buyers</Link>}>
          <ul className="space-y-2.5">
            {d.topBuyers.map(([id, x]) => {
              const b = buyers.find((y) => y.id === id);
              return (
                <li key={id} className="flex items-center gap-3">
                  <span className={cn("grid size-9 place-items-center rounded-full font-display text-[13px] font-bold", b?.kind === "b2b" ? "bg-brand-soft text-brand" : "bg-mist text-ink-2")}>
                    {buyerName(id)[0]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold">{buyerName(id)}</span>
                    <span className="block text-[12.5px] text-ink-3">
                      {b?.kind.toUpperCase()} · {x.n} phone{x.n === 1 ? "" : "s"}
                    </span>
                  </span>
                  <span className="text-[14px] font-semibold">{rupeesShort(x.amount)}</span>
                </li>
              );
            })}
            {!d.topBuyers.length && <li className="text-[14px] text-ink-3">No sales yet this month.</li>}
          </ul>
        </Panel>

        <Panel title="Top salesmen this month" action={<Link href="/reports" className="text-[13px] font-semibold text-brand">Reports</Link>}>
          <ul className="space-y-2.5">
            {d.topSalesmen.map(([who, x], i) => (
              <li key={who} className="flex items-center gap-3">
                <span className={cn("grid size-9 place-items-center rounded-full font-display text-[13px] font-bold", i === 0 ? "bg-tag-soft text-ink" : "bg-mist text-ink-2")}>{who[0]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">{who}</span>
                  <span className="block text-[12.5px] text-ink-3">
                    {x.n} phone{x.n === 1 ? "" : "s"} · profit {rupeesShort(x.profit)}
                  </span>
                </span>
                <span className="text-[14px] font-semibold">{rupeesShort(x.amount)}</span>
              </li>
            ))}
            {!d.topSalesmen.length && <li className="text-[14px] text-ink-3">No sales yet this month.</li>}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-[16.5px] font-bold">Latest bills</h2>
            <Link href="/bills" className="text-[13px] font-semibold text-brand">
              All bills →
            </Link>
          </div>
          <DataTable
            rows={recent}
            rowKey={(s) => s.id}
            onRowClick={(s) => openBill(s.id)}
            pageSize={6}
            columns={[
              { key: "code", header: "Bill", cell: (s) => <span className="font-semibold">{s.code}</span> },
              { key: "buyer", header: "Buyer", cell: (s) => buyerName(s.buyerId) },
              { key: "items", header: "Phones", cell: (s) => <span className="text-ink-2">{s.lines.length === 1 ? s.lines[0].description.split(" · ")[0] : `${s.lines.length} phones`}</span> },
              { key: "when", header: "When", cell: (s) => <span className="text-ink-3">{timeAgo(s.at)}</span> },
              { key: "status", header: "Payment", cell: (s) => <MoneyPill status={saleMoney(s, payments, returns).status} /> },
              { key: "total", header: "Amount", align: "right", cell: (s) => <b>{rupees(s.total)}</b> },
            ]}
            card={(s) => (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold">{buyerName(s.buyerId)}</div>
                  <div className="text-[12.5px] text-ink-3">
                    {s.code} · {timeAgo(s.at)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-semibold">{rupees(s.total)}</div>
                  <MoneyPill status={saleMoney(s, payments, returns).status} className="px-2 py-0.5 text-[11.5px]" />
                </div>
              </div>
            )}
          />
        </section>

        <Panel title="Who did what">
          <ol className="relative space-y-3 border-l border-line-soft pl-4">
            {activity.slice(0, 8).map((a) => (
              <li key={a.id} className="relative text-[13.5px]">
                <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-brand/60 ring-4 ring-surface" />
                <div className="leading-snug">{a.text}</div>
                <div className="text-[12px] text-ink-3">
                  {a.by && `${a.by} · `}
                  {timeAgo(a.at)}
                </div>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </div>
  );
}

function Alert({
  icon: Icon,
  tone,
  title,
  sub,
  cta,
  onClick,
  href,
}: {
  icon: React.ComponentType<{ className?: string }>;
  tone: "bad" | "warn";
  title: string;
  sub: string;
  cta: string;
  onClick?: () => void;
  href?: string;
}) {
  const btn = "shrink-0 rounded-lg border border-line bg-surface px-2.5 py-1 text-[12.5px] font-semibold text-ink-2 transition hover:border-brand hover:text-brand";
  return (
    <li className="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-mist">
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", tone === "bad" ? "bg-st-scrap-bg text-st-scrap" : "bg-st-booked-bg text-st-booked")}>
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-semibold">{title}</span>
        <span className="block truncate text-[12.5px] text-ink-3">{sub}</span>
      </span>
      {href ? (
        <Link href={href} className={btn}>
          {cta}
        </Link>
      ) : (
        <button onClick={onClick} className={btn}>
          {cta}
        </button>
      )}
    </li>
  );
}
