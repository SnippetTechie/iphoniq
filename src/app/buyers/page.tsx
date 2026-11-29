"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Building2, Pencil, Plus, Search, UserRound } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { useUI } from "@/lib/ui-store";
import { saleMoney, sum } from "@/lib/data/selectors";
import { buyerLabel, BUYER_KINDS, type Buyer, type BuyerKind } from "@/lib/data/types";
import { rupees, shortDate } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { Sheet } from "@/components/ui/sheet";
import { MoneyPill } from "@/components/pills";
import { Choice } from "@/components/phone-form";
import { blankBuyer } from "@/components/buyer-picker";
import type { BuyerInput } from "@/server/service";
import { cn } from "@/lib/utils";
import { DataTable, TableTabs } from "@/components/ui/data-table";

export default function BuyersPage() {
  const buyers = useStore((s) => s.buyers);
  const sales = useStore((s) => s.sales);
  const payments = useStore((s) => s.buyerPayments);
  const returns = useStore((s) => s.returns);
  const [kind, setKind] = useState<BuyerKind | "all">("all");
  const [q, setQ] = useState("");
  const [dues, setDues] = useState(false);
  const [open, setOpen] = useState<Buyer | null>(null);
  const [edit, setEdit] = useState<BuyerInput | null>(null);

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return buyers
      .filter((b) => kind === "all" || b.kind === kind)
      .filter((b) => !t || `${b.name} ${b.company ?? ""} ${b.phone} ${b.area ?? ""}`.toLowerCase().includes(t))
      .map((b) => {
        const mine = sales.filter((s) => s.buyerId === b.id);
        const money = mine.map((s) => saleMoney(s, payments, returns));
        return { b, bills: mine.length, phones: sum(mine, (s) => s.lines.length), value: sum(money, (m) => m.value), due: sum(money, (m) => m.due), last: mine[0]?.at };
      })
      .filter((r) => !dues || r.due > 0)
      .sort((a, b) => b.due - a.due || b.value - a.value);
  }, [buyers, sales, payments, returns, kind, q, dues]);
  const totalDue = sum(rows, (r) => r.due);

  return (
    <div>
      <PageHeader
        title="Buyers"
        sub={
          <>
            Businesses and customers you sell to. <b className="text-st-scrap">{rupees(totalDue)}</b> still to collect.
          </>
        }
        actions={
          <Button onClick={() => setEdit(blankBuyer("b2b"))}>
            <Plus /> New buyer
          </Button>
        }
      />
      <TableTabs
        value={kind}
        onChange={setKind}
        tabs={[
          { value: "all", label: "All buyers", count: buyers.length },
          { value: "b2b", label: "Businesses (B2B)", count: buyers.filter((b) => b.kind === "b2b").length },
          { value: "b2c", label: "Customers (B2C)", count: buyers.filter((b) => b.kind === "b2c").length },
        ]}
      />
      <div className="my-4 flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, shop, mobile or area" className="pl-10" />
        </div>
        <button onClick={() => setDues(!dues)} className={cn("rounded-[11px] border px-4 text-sm font-semibold", dues ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-2")}>
          Owes money
        </button>
      </div>

      <DataTable
        key={`${kind}-${q}-${dues}`}
        rows={rows}
        rowKey={(r) => r.b.id}
        onRowClick={(r) => setOpen(r.b)}
        empty="No buyers match."
        columns={[
          {
            key: "buyer",
            header: "Buyer",
            sort: (r) => buyerLabel(r.b),
            cell: (r) => (
              <div className="flex items-center gap-3">
                <span className={cn("grid size-9 place-items-center rounded-full", r.b.kind === "b2b" ? "bg-brand-soft text-brand" : "bg-mist text-ink-2")}>
                  {r.b.kind === "b2b" ? <Building2 className="size-4" /> : <UserRound className="size-4" />}
                </span>
                <div className="leading-tight">
                  <div className="font-semibold">{buyerLabel(r.b)}</div>
                  <div className="text-[12.5px] text-ink-3">
                    {r.b.kind === "b2b" ? `${r.b.name} · ` : ""}
                    {r.b.area}
                  </div>
                </div>
              </div>
            ),
          },
          { key: "phone", header: "Mobile", cell: (r) => <span className="text-ink-2">{r.b.phone}</span> },
          { key: "last", header: "Last bought", sort: (r) => (r.last ? Date.parse(r.last) : 0), cell: (r) => <span className="text-ink-2">{r.last ? shortDate(r.last) : "—"}</span> },
          { key: "phones", header: "Phones", align: "right", sort: (r) => r.phones, cell: (r) => r.phones },
          { key: "value", header: "Total", align: "right", sort: (r) => r.value, cell: (r) => <b>{rupees(r.value)}</b> },
          {
            key: "due",
            header: "To collect",
            align: "right",
            sort: (r) => r.due,
            cell: (r) => (r.due > 0 ? <span className="rounded-full bg-st-scrap-bg px-2.5 py-1 text-[12.5px] font-semibold text-st-scrap">{rupees(r.due)}</span> : <span className="text-ink-3">—</span>),
          },
        ]}
        card={(r) => (
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{buyerLabel(r.b)}</div>
              <div className="text-[12.5px] text-ink-3">
                {r.b.kind.toUpperCase()} · {r.b.phone} · {r.phones} phones
              </div>
            </div>
            <div className="text-right">
              <div className="font-semibold">{rupees(r.value)}</div>
              {r.due > 0 && <div className="text-[12px] font-semibold text-st-scrap">{rupees(r.due)} due</div>}
            </div>
          </div>
        )}
      />

      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)} title="Buyer">
        {open && <BuyerDetail buyer={open} onEdit={() => setEdit({ ...open })} />}
      </Sheet>
      <Sheet open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title="Buyer details" side="center">
        {edit && <BuyerForm value={edit} onDone={() => { setEdit(null); setOpen(null); }} />}
      </Sheet>
    </div>
  );
}

function BuyerDetail({ buyer, onEdit }: { buyer: Buyer; onEdit: () => void }) {
  const live = useStore((s) => s.buyers.find((b) => b.id === buyer.id)) ?? buyer;
  // select the whole list, then filter: a selector that returns a new array every time re-renders forever
  const allSales = useStore((s) => s.sales);
  const sales = useMemo(() => allSales.filter((x) => x.buyerId === buyer.id), [allSales, buyer.id]);
  const payments = useStore((s) => s.buyerPayments);
  const returns = useStore((s) => s.returns);
  const openBill = useUI((s) => s.openBill);
  const money = sales.map((s) => ({ s, m: saleMoney(s, payments, returns) }));
  return (
    <div className="p-5 pt-6 sm:p-7">
      <div className="pr-10">
        <span className="rounded bg-brand-soft px-2 py-0.5 text-[12px] font-bold text-brand">{BUYER_KINDS[live.kind]}</span>
        <h2 className="font-display mt-2 text-[26px] font-bold">{buyerLabel(live)}</h2>
        <p className="text-ink-2">
          {live.kind === "b2b" ? `${live.name} · ` : ""}
          {live.phone}
          {live.area ? ` · ${live.area}` : ""}
        </p>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        <Stat label="Bills" value={String(sales.length)} />
        <Stat label="Bought" value={rupees(sum(money, (x) => x.m.value))} />
        <Stat label="To collect" value={rupees(sum(money, (x) => x.m.due))} bad={sum(money, (x) => x.m.due) > 0} />
      </div>
      <Button variant="outline" size="sm" className="mt-4" onClick={onEdit}>
        <Pencil /> Edit details
      </Button>
      <h3 className="font-display mt-6 text-lg font-bold">Bills</h3>
      <ul className="mt-2 space-y-2">
        {money.map(({ s, m }) => (
          <li key={s.id}>
            <button onClick={() => openBill(s.id)} className="flex w-full items-center gap-3 rounded-xl border border-line px-3.5 py-2.5 text-left transition hover:border-brand">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-semibold">
                  {s.code} <MoneyPill status={m.status} />
                </div>
                <div className="truncate text-[13px] text-ink-3">
                  {shortDate(s.at)} · {s.lines.length === 1 ? s.lines[0].description : `${s.lines.length} phones`}
                </div>
              </div>
              <div className="text-right">
                <div className="font-semibold">{rupees(m.value)}</div>
                {m.due > 0 && <div className="text-[12px] font-semibold text-st-scrap">{rupees(m.due)} due</div>}
              </div>
            </button>
          </li>
        ))}
        {!sales.length && <li className="text-ink-3">No bills yet.</li>}
      </ul>
      <p className="mt-3 text-[12.5px] text-ink-3">Open a bill to record a payment against it.</p>
    </div>
  );
}

function Stat({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <div className="rounded-xl bg-mist px-3 py-2.5">
      <div className="text-[12px] font-semibold text-ink-3">{label}</div>
      <div className={cn("font-display text-[18px] font-bold", bad && "text-st-scrap")}>{value}</div>
    </div>
  );
}

function BuyerForm({ value, onDone }: { value: BuyerInput; onDone: () => void }) {
  const save = useStore((s) => s.saveBuyer);
  const [b, setB] = useState<BuyerInput>(value);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-4 p-5 pt-14 sm:p-7 sm:pt-14">
      <h2 className="font-display text-xl font-bold">{b.id ? "Edit buyer" : "New buyer"}</h2>
      <Choice className="grid-cols-2" value={b.kind} onChange={(k) => setB({ ...b, kind: k })} options={[{ value: "b2b", label: "Business (B2B)" }, { value: "b2c", label: "Customer (B2C)" }]} />
      <div className="grid gap-3 sm:grid-cols-2">
        {b.kind === "b2b" && (
          <Field label="Company name">
            <Input value={b.company ?? ""} onChange={(e) => setB({ ...b, company: e.target.value })} />
          </Field>
        )}
        <Field label={b.kind === "b2b" ? "Contact person (owner)" : "Name"}>
          <Input value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} />
        </Field>
        <Field label="Mobile">
          <Input inputMode="tel" value={b.phone} onChange={(e) => setB({ ...b, phone: e.target.value })} />
        </Field>
        <Field label="Area / city">
          <Input value={b.area ?? ""} onChange={(e) => setB({ ...b, area: e.target.value })} />
        </Field>
      </div>
      <Button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const res = await save(b);
          setBusy(false);
          if (res.ok) {
            toast.success("Saved");
            onDone();
          } else toast.error(res.error);
        }}
      >
        Save
      </Button>
    </div>
  );
}
