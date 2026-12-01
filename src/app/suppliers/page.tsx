"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { purchaseMoney, sum } from "@/lib/data/selectors";
import { PAYMENT_MODES, SUPPLIER_KINDS, type Purchase, type Supplier } from "@/lib/data/types";
import { accountLabel } from "@/components/account-form";
import { PaymentSplit, draftTotal, toLines, useDefaultAccount, type DraftLine } from "@/components/payment-split";
import { rupees, shortDate } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { MoneyPill } from "@/components/pills";
import { blankSupplier, SupplierFields, supplierProblem } from "@/components/supplier-fields";
import type { SupplierInput } from "@/server/service";
import { cn } from "@/lib/utils";
import { DataTable } from "@/components/ui/data-table";

export default function SuppliersPage() {
  const suppliers = useStore((s) => s.suppliers);
  const purchases = useStore((s) => s.purchases);
  const payments = useStore((s) => s.supplierPayments);
  const phones = useStore((s) => s.phones);
  const [open, setOpen] = useState<Supplier | null>(null);
  const [edit, setEdit] = useState<SupplierInput | null>(null);

  const rows = useMemo(
    () =>
      suppliers
        .map((s) => {
          const mine = purchases.filter((p) => p.supplierId === s.id);
          const money = mine.map((p) => purchaseMoney(p, payments));
          return {
            s,
            count: sum(mine, (p) => p.count),
            value: sum(mine, (p) => p.totalCost),
            due: sum(money, (m) => m.due),
            late: money.some((m) => m.overdueDays > 0),
            inStock: phones.filter((p) => p.stage === "in_stock" && mine.some((x) => x.id === p.purchaseId)).length,
          };
        })
        .sort((a, b) => b.due - a.due || b.value - a.value),
    [suppliers, purchases, payments, phones],
  );

  return (
    <div>
      <PageHeader
        title="Suppliers"
        sub={
          <>
            Where every phone came from, and what you still owe. <b className="text-st-scrap">{rupees(sum(rows, (r) => r.due))}</b> to pay.
          </>
        }
        actions={
          <Button onClick={() => setEdit(blankSupplier())}>
            <Plus /> New supplier
          </Button>
        }
      />
      <DataTable
        rows={rows}
        rowKey={(r) => r.s.id}
        onRowClick={(r) => setOpen(r.s)}
        empty="No suppliers yet. They're added when you add stock."
        columns={[
          {
            key: "name",
            header: "Supplier",
            sort: (r) => r.s.name,
            cell: (r) => (
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-full bg-mist font-display text-[13px] font-bold text-ink-2">{r.s.name[0]}</span>
                <div className="leading-tight">
                  <div className="font-semibold">{r.s.name}</div>
                  <div className="text-[12.5px] text-ink-3">{[r.s.contactPerson, r.s.city].filter(Boolean).join(" · ")}</div>
                </div>
              </div>
            ),
          },
          {
            key: "kind",
            header: "Type",
            sort: (r) => r.s.kind,
            cell: (r) => <span className={cn("rounded-full px-2.5 py-1 text-[12px] font-semibold", r.s.kind === "walk_in" ? "bg-s-used-bg text-s-used" : "bg-mist text-ink-2")}>{SUPPLIER_KINDS[r.s.kind]}</span>,
          },
          { key: "phone", header: "Mobile", cell: (r) => <span className="text-ink-2">{r.s.phone ?? "—"}</span> },
          { key: "count", header: "Bought", align: "right", sort: (r) => r.count, cell: (r) => `${r.count} phones` },
          { key: "stock", header: "In stock", align: "right", sort: (r) => r.inStock, cell: (r) => r.inStock },
          { key: "value", header: "Bought for", align: "right", sort: (r) => r.value, cell: (r) => <b>{rupees(r.value)}</b> },
          {
            key: "due",
            header: "You owe",
            align: "right",
            sort: (r) => r.due,
            cell: (r) =>
              r.due > 0 ? (
                <span className="rounded-full bg-st-scrap-bg px-2.5 py-1 text-[12.5px] font-semibold text-st-scrap">
                  {rupees(r.due)}
                  {r.late && " · late"}
                </span>
              ) : (
                <span className="text-ink-3">—</span>
              ),
          },
        ]}
        card={(r) => (
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{r.s.name}</div>
              <div className="text-[12.5px] text-ink-3">
                {SUPPLIER_KINDS[r.s.kind]} · {r.count} phones
              </div>
            </div>
            <div className="text-right">
              <div className="font-semibold">{rupees(r.value)}</div>
              {r.due > 0 && <div className="text-[12px] font-semibold text-st-scrap">owe {rupees(r.due)}</div>}
            </div>
          </div>
        )}
      />

      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)} title="Supplier">
        {open && <SupplierDetail supplier={open} onEdit={() => setEdit({ ...open })} />}
      </Sheet>
      <Sheet open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title="Supplier details" side="center">
        {edit && (
          <SupplierForm
            value={edit}
            onDone={() => {
              setEdit(null);
              setOpen(null);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function SupplierDetail({ supplier, onEdit }: { supplier: Supplier; onEdit: () => void }) {
  const live = useStore((s) => s.suppliers.find((x) => x.id === supplier.id)) ?? supplier;
  // select the whole list, then filter: a selector that returns a new array every time re-renders forever
  const allPurchases = useStore((s) => s.purchases);
  const purchases = useMemo(() => allPurchases.filter((p) => p.supplierId === supplier.id), [allPurchases, supplier.id]);
  const payments = useStore((s) => s.supplierPayments);
  return (
    <div className="p-5 pt-6 sm:p-7">
      <div className="pr-10">
        <span className="rounded bg-brand-soft px-2 py-0.5 text-[12px] font-bold text-brand">{SUPPLIER_KINDS[live.kind]}</span>
        <h2 className="font-display mt-2 text-[26px] font-bold">{live.name}</h2>
        <p className="text-ink-2">{[live.contactPerson, live.phone, live.city].filter(Boolean).join(" · ")}</p>
        {live.idType && (
          <p className="mt-1 text-[13.5px] text-ink-3">
            ID: {live.idType} {live.idNumber}
          </p>
        )}
      </div>
      <Button variant="outline" size="sm" className="mt-4" onClick={onEdit}>
        <Pencil /> Edit details
      </Button>
      <h3 className="font-display mt-6 text-lg font-bold">Purchases</h3>
      <ul className="mt-2 space-y-3">
        {purchases.map((p) => (
          <PurchaseRow key={p.id} p={p} money={purchaseMoney(p, payments)} />
        ))}
      </ul>
    </div>
  );
}

function PurchaseRow({ p, money }: { p: Purchase; money: ReturnType<typeof purchaseMoney> }) {
  const pay = useStore((s) => s.paySupplier);
  const allPayments = useStore((s) => s.supplierPayments);
  const accounts = useStore((s) => s.accounts);
  const paid = useMemo(() => allPayments.filter((x) => x.purchaseId === p.id).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)), [allPayments, p.id]);
  const bank = useDefaultAccount("bank");
  const [lines, setLines] = useState<DraftLine[]>([{ accountId: bank, amount: String(money.due) }]);
  const [paying, setPaying] = useState(false);
  const amount = draftTotal(lines);
  return (
    <li className="rounded-xl border border-line px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 font-semibold">
            {p.code} <MoneyPill status={money.status} overdueDays={money.overdueDays} />
          </div>
          <div className="text-[13px] text-ink-3">
            {shortDate(p.date)} · {p.count} phones{p.billNo ? ` · bill ${p.billNo}` : ""}
            {p.dueDate && money.due > 0 ? ` · due ${shortDate(p.dueDate)}` : ""}
          </div>
        </div>
        <div className="text-right">
          <div className="font-semibold">{rupees(p.totalCost)}</div>
          {money.due > 0 && <div className="text-[12px] font-semibold text-st-scrap">{rupees(money.due)} to pay</div>}
        </div>
      </div>
      {paid.length > 0 && (
        <ul className="mt-2.5 space-y-1 border-t border-dashed border-line pt-2.5 text-[13px]">
          {paid.map((x) => {
            const acc = accounts.find((a) => a.id === x.accountId);
            return (
              <li key={x.id} className="flex justify-between gap-3">
                <span className="min-w-0 text-ink-2">
                  {shortDate(x.at)} · paid from <b className="font-semibold text-ink">{acc ? accountLabel(acc) : PAYMENT_MODES[x.mode]}</b>
                  {x.by ? <span className="text-ink-3"> · {x.by}</span> : null}
                </span>
                <span className="whitespace-nowrap font-semibold">{rupees(x.amount)}</span>
              </li>
            );
          })}
        </ul>
      )}
      {money.due > 0 &&
        (paying ? (
          <div className="mt-3 rounded-xl bg-mist p-3">
            <p className="mb-2 text-[13px] font-semibold">Pay from</p>
            <PaymentSplit value={lines} onChange={setLines} total={money.due} direction="out" />
            <Button
              className="mt-2 w-full"
              disabled={!amount || amount > money.due}
              onClick={async () => {
                const res = await pay({ purchaseId: p.id, payments: toLines(lines) });
                if (res.ok) {
                  toast.success(`Paid ${rupees(amount)}`);
                  setPaying(false);
                } else toast.error(res.error);
              }}
            >
              {amount > money.due ? "More than what's due" : `Save · paid ${rupees(amount)}`}
            </Button>
          </div>
        ) : (
          <button onClick={() => setPaying(true)} className="mt-2 text-sm font-semibold text-brand">
            Record a payment →
          </button>
        ))}
    </li>
  );
}

function SupplierForm({ value, onDone }: { value: SupplierInput; onDone: () => void }) {
  const save = useStore((s) => s.saveSupplier);
  const [s, setS] = useState<SupplierInput>(value);
  const problem = supplierProblem(s);
  return (
    <div className="space-y-4 p-5 pt-14 sm:p-7 sm:pt-14">
      <h2 className="font-display text-xl font-bold">{s.id ? "Edit supplier" : "New supplier"}</h2>
      <SupplierFields value={s} onChange={setS} />
      <Button
        disabled={!!problem}
        onClick={async () => {
          const res = await save(s);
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
