"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BellRing, Building2, MessageCircle, Search, Share2, UserRound } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { useUI } from "@/lib/ui-store";
import { saleMoney, startOfDay, sum } from "@/lib/data/selectors";
import { buyerLabel, type Sale } from "@/lib/data/types";
import { localDay, rupees } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/fields";
import { MoneyPill } from "@/components/pills";
import { DataTable, TableTabs } from "@/components/ui/data-table";
import { shareBill, shareOnWhatsApp, useSendReminder } from "@/components/bill-view";
import { can } from "@/lib/roles";

type Tab = "day" | "pending" | "all";

export default function BillsPage() {
  const sales = useStore((s) => s.sales);
  const buyers = useStore((s) => s.buyers);
  const payments = useStore((s) => s.buyerPayments);
  const returns = useStore((s) => s.returns);
  const settings = useStore((s) => s.settings);
  const user = useStore((s) => s.user)!;
  const sendReminder = useSendReminder();
  const params = useSearchParams();
  const openBill = useUI((s) => s.openBill);
  const [tab, setTab] = useState<Tab>(() => (params.get("tab") === "pending" ? "pending" : params.get("tab") === "all" ? "all" : "day"));
  const [day, setDay] = useState(() => localDay());
  const [q, setQ] = useState("");

  const buyerOf = useMemo(() => new Map(buyers.map((b) => [b.id, b])), [buyers]);
  const withMoney = useMemo(() => sales.map((s) => ({ s, m: saleMoney(s, payments, returns) })), [sales, payments, returns]);
  const pending = withMoney.filter((x) => x.m.due > 0);
  const onDay = withMoney.filter((x) => localDay(new Date(x.s.at)) === day);

  const rows = useMemo(() => {
    const base = tab === "day" ? onDay : tab === "pending" ? pending : withMoney;
    const t = q.trim().toLowerCase();
    return base
      .filter(({ s }) => {
        if (!t) return true;
        const b = buyerOf.get(s.buyerId);
        return `${s.code} ${b ? buyerLabel(b) + " " + b.name + " " + b.phone : ""} ${s.lines.map((l) => l.imei + " " + l.description).join(" ")}`.toLowerCase().includes(t);
      })
      .sort((a, b) => Date.parse(b.s.at) - Date.parse(a.s.at));
  }, [tab, onDay, pending, withMoney, q, buyerOf]);

  const name = (s: Sale) => {
    const b = buyerOf.get(s.buyerId);
    return b ? buyerLabel(b) : "Buyer";
  };
  const share = (s: Sale) => shareOnWhatsApp(s, buyerOf.get(s.buyerId), settings?.shopName ?? "our shop");
  const isToday = day === localDay(startOfDay());

  return (
    <div>
      <PageHeader title="Bills" sub="Every sale is a bill. Open one to print it, share it on WhatsApp, or take a payment." />

      <TableTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "day", label: isToday ? "Today" : new Date(day).toLocaleDateString("en-IN", { day: "numeric", month: "short" }), count: onDay.length },
          { value: "pending", label: "Money pending", count: pending.length },
          { value: "all", label: "All bills", count: sales.length },
        ]}
      />

      <div className="my-4 flex flex-wrap items-center gap-2">
        {tab === "day" && <Input type="date" value={day} max={localDay()} onChange={(e) => setDay(e.target.value || localDay())} className="w-auto" aria-label="Day" />}
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Bill no., buyer, mobile or IMEI" className="pl-10" />
        </div>
        <div className="ml-auto flex gap-5 text-[14px]">
          <span>
            <span className="text-ink-3">Total </span>
            <b>{rupees(sum(rows, (x) => x.m.value))}</b>
          </span>
          {sum(rows, (x) => x.m.due) > 0 && (
            <span>
              <span className="text-ink-3">Pending </span>
              <b className="text-st-scrap">{rupees(sum(rows, (x) => x.m.due))}</b>
            </span>
          )}
        </div>
      </div>

      <DataTable
        key={`${tab}-${day}-${q}`}
        rows={rows}
        rowKey={(x) => x.s.id}
        onRowClick={(x) => openBill(x.s.id)}
        empty={tab === "day" ? "No bills on this day." : tab === "pending" ? "Nothing pending. Every bill is paid." : "No bills yet."}
        columns={[
          { key: "code", header: "Bill", sort: (x) => x.s.code, cell: (x) => <span className="font-semibold">{x.s.code}</span> },
          {
            key: "buyer",
            header: "Buyer",
            sort: (x) => name(x.s),
            cell: (x) => {
              const b = buyerOf.get(x.s.buyerId);
              return (
                <div className="flex items-center gap-2.5">
                  <span className="grid size-8 place-items-center rounded-full bg-mist text-ink-2">{b?.kind === "b2b" ? <Building2 className="size-4 text-brand" /> : <UserRound className="size-4" />}</span>
                  <div className="leading-tight">
                    <div className="font-semibold">{name(x.s)}</div>
                    <div className="text-[12px] text-ink-3">{b?.phone}</div>
                  </div>
                </div>
              );
            },
          },
          {
            key: "phones",
            header: "Phones",
            cell: (x) => <span className="text-ink-2">{x.s.lines.length === 1 ? x.s.lines[0].description : `${x.s.lines.length} phones`}</span>,
          },
          {
            key: "at",
            header: "Date",
            sort: (x) => Date.parse(x.s.at),
            cell: (x) => (
              <div className="leading-tight text-ink-2">
                {new Date(x.s.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                <div className="text-[12px] text-ink-3">
                  {new Date(x.s.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })} · {x.s.by}
                </div>
              </div>
            ),
          },
          {
            key: "status",
            header: "Payment",
            sort: (x) => x.m.due,
            cell: (x) => (
              <div className="leading-tight">
                <MoneyPill status={x.m.status} />
                {x.m.due > 0 && x.s.reminders > 0 && (
                  <div className="mt-1 text-[11.5px] text-ink-3">
                    {x.s.reminders} reminder{x.s.reminders === 1 ? "" : "s"} · last {new Date(x.s.lastRemindedAt!).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                  </div>
                )}
              </div>
            ),
          },
          {
            key: "amount",
            header: "Amount",
            align: "right",
            sort: (x) => x.m.value,
            cell: (x) => (
              <div className="leading-tight">
                <div className="font-semibold">{rupees(x.m.value)}</div>
                {x.m.due > 0 && <div className="text-[12px] font-semibold text-st-scrap">{rupees(x.m.due)} due</div>}
              </div>
            ),
          },
          {
            key: "share",
            header: "",
            align: "right",
            cell: (x) => (
              <span className="inline-flex gap-1.5">
                {x.m.due > 0 && can(user.role, "payments") && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      void sendReminder(x.s, buyerOf.get(x.s.buyerId), x.m.due);
                    }}
                    className="inline-grid size-9 place-items-center rounded-xl bg-st-booked-bg text-st-booked transition hover:brightness-95"
                    aria-label="Send payment reminder"
                    title={`Send payment reminder (${x.s.reminders} sent)`}
                  >
                    <BellRing className="size-[18px]" />
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    share(x.s);
                  }}
                  className="inline-grid size-9 place-items-center rounded-xl bg-st-ready-bg text-st-ready transition hover:brightness-95"
                  aria-label="Share on WhatsApp"
                  title="Share on WhatsApp"
                >
                  <MessageCircle className="size-[18px]" />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    void shareBill(x.s, buyerOf.get(x.s.buyerId), settings?.shopName ?? "our shop");
                  }}
                  className="inline-grid size-9 place-items-center rounded-xl bg-brand-soft text-brand transition hover:brightness-95"
                  aria-label="Share to any app"
                  title="Share to any app (SMS, email, Telegram…)"
                >
                  <Share2 className="size-[18px]" />
                </button>
              </span>
            ),
          },
        ]}
        card={(x) => (
          <div>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold">{name(x.s)}</div>
                <div className="truncate text-[12.5px] text-ink-3">
                  {x.s.code} · {new Date(x.s.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                </div>
                <div className="truncate text-[12.5px] text-ink-3">{x.s.lines.length === 1 ? x.s.lines[0].description : `${x.s.lines.length} phones`}</div>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-display text-[16px] font-bold">{rupees(x.m.value)}</div>
                <MoneyPill status={x.m.status} className="mt-0.5 px-2 py-0.5 text-[11px]" />
              </div>
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              {x.m.due > 0 ? (
                <span className="mr-auto text-[12.5px] font-semibold text-st-scrap">
                  {rupees(x.m.due)} due
                  {x.s.reminders > 0 && <span className="font-normal text-ink-3"> · reminded {x.s.reminders}×</span>}
                </span>
              ) : (
                <span className="mr-auto" />
              )}
              {x.m.due > 0 && can(user.role, "payments") && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    void sendReminder(x.s, buyerOf.get(x.s.buyerId), x.m.due);
                  }}
                  className="flex h-9 items-center gap-1.5 rounded-xl bg-st-booked-bg px-3 text-[12.5px] font-semibold text-st-booked"
                  aria-label="Send payment reminder"
                >
                  <BellRing className="size-4" /> Remind
                </button>
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  share(x.s);
                }}
                className="flex h-9 items-center gap-1.5 rounded-xl bg-st-ready-bg px-3 text-[12.5px] font-semibold text-st-ready"
                aria-label="Share on WhatsApp"
              >
                <MessageCircle className="size-4" /> WhatsApp
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  void shareBill(x.s, buyerOf.get(x.s.buyerId), settings?.shopName ?? "our shop");
                }}
                className="grid size-9 place-items-center rounded-xl bg-brand-soft text-brand"
                aria-label="Share to any app"
              >
                <Share2 className="size-4" />
              </button>
            </div>
          </div>
        )}
      />
    </div>
  );
}
