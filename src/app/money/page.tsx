"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { can } from "@/lib/roles";
import { accountBalances, ledger, monthStarts, soldLines, startOfMonth, sum, type LedgerRow } from "@/lib/data/selectors";
import { ACCOUNT_KINDS, buyerLabel, EXPENSE_CATEGORIES, type Account, type AccountKind, type Expense } from "@/lib/data/types";
import { localDay, rupees, rupeesShort } from "@/lib/format";
import { PageHeader, Panel } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/fields";
import { Sheet } from "@/components/ui/sheet";
import { DataTable, TableTabs } from "@/components/ui/data-table";
import { KIND_ICON } from "@/components/payment-split";
import { cn } from "@/lib/utils";

type Tab = "ledger" | "expenses";

export default function MoneyPage() {
  const user = useStore((s) => s.user)!;
  const accounts = useStore((s) => s.accounts);
  const expenses = useStore((s) => s.expenses);
  const buyerPayments = useStore((s) => s.buyerPayments);
  const supplierPayments = useStore((s) => s.supplierPayments);
  const returns = useStore((s) => s.returns);
  const sales = useStore((s) => s.sales);
  const purchases = useStore((s) => s.purchases);
  const buyers = useStore((s) => s.buyers);
  const suppliers = useStore((s) => s.suppliers);
  const phones = useStore((s) => s.phones);
  const [tab, setTab] = useState<Tab>("ledger");
  const [accountFilter, setAccountFilter] = useState("all");
  const [editExpense, setEditExpense] = useState<Partial<Expense> | null>(null);
  const [editAccount, setEditAccount] = useState<Partial<Account> | null>(null);

  const rows = useMemo(
    () =>
      ledger({
        buyerPayments,
        supplierPayments,
        returns,
        expenses,
        sales,
        purchases,
        label: {
          sale: (s) => {
            const b = buyers.find((x) => x.id === s?.buyerId);
            return `From ${b ? buyerLabel(b) : "buyer"}`;
          },
          purchase: (p) => `To ${suppliers.find((x) => x.id === p?.supplierId)?.name ?? "supplier"}`,
        },
      }),
    [buyerPayments, supplierPayments, returns, expenses, sales, purchases, buyers, suppliers],
  );
  const month = startOfMonth();
  const balances = accountBalances(accounts, rows, month);
  const totalBalance = sum(balances.filter((b) => b.account.active), (b) => b.balance);

  // this month: what the shop made on phones, what it spent running, what's left
  const monthLines = soldLines(sales, phones, returns, month);
  const gross = sum(monthLines, (l) => l.profit);
  const monthExpenses = expenses.filter((e) => Date.parse(e.at) >= month);
  const spent = sum(monthExpenses, (e) => e.amount);
  const byCategory = EXPENSE_CATEGORIES.map((c) => ({ c, n: sum(monthExpenses.filter((e) => e.category === c), (e) => e.amount) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const months = monthStarts(6).map((m) => {
    const lines = soldLines(sales, phones, returns, m.from, m.to);
    const exp = sum(expenses.filter((e) => Date.parse(e.at) >= m.from && Date.parse(e.at) < m.to), (e) => e.amount);
    return { ...m, gross: sum(lines, (l) => l.profit), exp };
  });
  const maxM = Math.max(1, ...months.map((m) => Math.max(m.gross, m.exp)));

  const shown = rows.filter((r) => accountFilter === "all" || r.accountId === accountFilter);
  const accName = (id: string) => accounts.find((a) => a.id === id)?.name ?? "—";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Money"
        sub={
          <>
            Every account and every rupee in and out. All accounts together: <b className="text-ink">{rupees(totalBalance)}</b>
          </>
        }
        actions={
          <>
            {can(user.role, "accounts") && (
              <Button variant="outline" onClick={() => setEditAccount({ kind: "bank", active: true, opening: 0 })}>
                <Plus /> Account
              </Button>
            )}
            <Button onClick={() => setEditExpense({ category: EXPENSE_CATEGORIES[0], accountId: accounts.find((a) => a.active && a.kind === "cash")?.id ?? accounts[0]?.id })}>
              <Plus /> Add expense
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {balances.map(({ account: a, balance, inPeriod, outPeriod }) => {
          const Icon = KIND_ICON[a.kind];
          return (
            <button
              key={a.id}
              onClick={() => {
                setAccountFilter(accountFilter === a.id ? "all" : a.id);
                setTab("ledger");
              }}
              className={cn("card p-4 text-left transition", accountFilter === a.id ? "border-brand ring-2 ring-brand/15" : "hover:border-line", !a.active && "opacity-50")}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span className="grid size-8 place-items-center rounded-lg bg-brand-soft text-brand">
                    <Icon className="size-4" />
                  </span>
                  <span className="leading-tight">
                    <span className="block text-[14px] font-semibold">{a.name}</span>
                    <span className="block text-[12px] text-ink-3">
                      {ACCOUNT_KINDS[a.kind]}
                      {a.holder ? ` · ${a.holder}` : ""}
                      {!a.active ? " · off" : ""}
                    </span>
                  </span>
                </span>
                {can(user.role, "accounts") && (
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label={`Edit ${a.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditAccount(a);
                    }}
                    className="grid size-7 place-items-center rounded-lg text-ink-3 hover:bg-mist hover:text-ink"
                  >
                    <Pencil className="size-3.5" />
                  </span>
                )}
              </div>
              <div className={cn("font-display mt-3 text-[24px] font-bold", balance < 0 && "text-st-scrap")}>{rupees(balance)}</div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12.5px]">
                <span className="inline-flex items-center gap-0.5 text-st-ready">
                  <ArrowDownLeft className="size-3.5" />
                  {rupeesShort(inPeriod)} in
                </span>
                <span className="inline-flex items-center gap-0.5 text-st-scrap">
                  <ArrowUpRight className="size-3.5" />
                  {rupeesShort(outPeriod)} out
                </span>
                <span className="text-ink-3">this month</span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel title="This month: profit after expenses">
          <div className="grid grid-cols-3 gap-2 text-center">
            <Figure label="Profit on phones" value={rupees(gross)} tone="good" />
            <Figure label="Expenses" value={spent ? `−${rupees(spent)}` : rupees(0)} tone="bad" />
            <Figure label="Net profit" value={rupees(gross - spent)} tone={gross - spent >= 0 ? "good" : "bad"} strong />
          </div>
          <p className="eyebrow mt-5">Last 6 months</p>
          <div className="mt-2 flex h-36 items-end gap-3">
            {months.map((m) => (
              <div key={m.from} className="group relative flex h-full flex-1 flex-col justify-end">
                <div className="flex h-full items-end gap-1">
                  <div className="flex-1 rounded-t bg-st-ready/70" style={{ height: `${Math.max(1, (m.gross / maxM) * 100)}%` }} />
                  <div className="flex-1 rounded-t bg-st-scrap/60" style={{ height: `${Math.max(1, (m.exp / maxM) * 100)}%` }} />
                </div>
                <div className="mt-1 text-center text-[11.5px] text-ink-3">{m.label}</div>
                <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-[12px] text-white group-hover:block">
                  {m.label}: profit {rupees(m.gross)} · expenses {rupees(m.exp)} · net {rupees(m.gross - m.exp)}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-4 text-[12px] text-ink-3">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-st-ready/70" /> Profit on phones
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-st-scrap/60" /> Expenses
            </span>
          </div>
        </Panel>
        <Panel title="Expenses this month">
          {byCategory.length ? (
            <ul className="space-y-2">
              {byCategory.map(({ c, n }) => (
                <li key={c}>
                  <div className="flex justify-between text-[14px]">
                    <span>{c}</span>
                    <b>{rupees(n)}</b>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-mist">
                    <div className="h-full rounded-full bg-st-scrap/60" style={{ width: `${(n / Math.max(1, spent)) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[14px] text-ink-3">No expenses this month yet.</p>
          )}
        </Panel>
      </div>

      <div>
        <TableTabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "ledger", label: accountFilter === "all" ? "All money in & out" : `${accName(accountFilter)}: in & out`, count: shown.length },
            { value: "expenses", label: "Expenses", count: expenses.length },
          ]}
        />
        <div className="mt-4">
          {tab === "ledger" ? (
            <>
              <div className="mb-3 flex flex-wrap gap-2">
                <Select value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)} className="w-56" aria-label="Account">
                  <option value="all">All accounts</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
                <span className="ml-auto self-center text-[13.5px]">
                  <span className="text-st-ready">In {rupees(sum(shown.filter((r) => r.dir === "in"), (r) => r.amount))}</span>
                  <span className="mx-2 text-ink-3">·</span>
                  <span className="text-st-scrap">Out {rupees(sum(shown.filter((r) => r.dir === "out"), (r) => r.amount))}</span>
                </span>
              </div>
              <DataTable
                key={accountFilter}
                rows={shown}
                rowKey={(r) => r.id}
                empty="No money in or out yet."
                columns={[
                  { key: "at", header: "Date", sort: (r) => Date.parse(r.at), cell: (r) => <span className="text-ink-2">{new Date(r.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" })}</span> },
                  {
                    key: "what",
                    header: "What",
                    cell: (r: LedgerRow) => (
                      <div className="leading-tight">
                        <div className="font-semibold">{r.what}</div>
                        <div className="text-[12px] text-ink-3">
                          {{ sale: "Sale payment", supplier: "Paid to supplier", refund: "Refund", expense: "Expense" }[r.kind]}
                          {r.ref ? ` · ${r.ref}` : ""}
                        </div>
                      </div>
                    ),
                  },
                  { key: "acc", header: "Account", sort: (r) => accName(r.accountId), cell: (r) => <span className="text-ink-2">{accName(r.accountId)}</span> },
                  {
                    key: "amt",
                    header: "Amount",
                    align: "right",
                    sort: (r) => (r.dir === "in" ? r.amount : -r.amount),
                    cell: (r) => <b className={r.dir === "in" ? "text-st-ready" : "text-st-scrap"}>{r.dir === "in" ? "+" : "−"}{rupees(r.amount)}</b>,
                  },
                ]}
                card={(r) => (
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{r.what}</div>
                      <div className="text-[12px] text-ink-3">
                        {new Date(r.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {accName(r.accountId)}
                      </div>
                    </div>
                    <b className={r.dir === "in" ? "text-st-ready" : "text-st-scrap"}>{r.dir === "in" ? "+" : "−"}{rupees(r.amount)}</b>
                  </div>
                )}
              />
            </>
          ) : (
            <DataTable
              rows={expenses}
              rowKey={(e) => e.id}
              onRowClick={(e) => setEditExpense(e)}
              empty="No expenses yet. Add rent, salaries, electricity… to see your real profit."
              columns={[
                { key: "at", header: "Date", sort: (e) => Date.parse(e.at), cell: (e) => <span className="text-ink-2">{new Date(e.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" })}</span> },
                { key: "cat", header: "For", sort: (e) => e.category, cell: (e) => <div className="leading-tight"><div className="font-semibold">{e.category}</div>{e.note && <div className="text-[12px] text-ink-3">{e.note}</div>}</div> },
                { key: "acc", header: "Paid from", cell: (e) => <span className="text-ink-2">{accName(e.accountId)}</span> },
                { key: "by", header: "By", cell: (e) => <span className="text-ink-3">{e.by}</span> },
                { key: "amt", header: "Amount", align: "right", sort: (e) => e.amount, cell: (e) => <b className="text-st-scrap">−{rupees(e.amount)}</b> },
              ]}
              card={(e) => (
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold">{e.category}</div>
                    <div className="text-[12px] text-ink-3">
                      {new Date(e.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {accName(e.accountId)}
                    </div>
                  </div>
                  <b className="text-st-scrap">−{rupees(e.amount)}</b>
                </div>
              )}
            />
          )}
        </div>
      </div>

      <Sheet open={!!editExpense} onOpenChange={(o) => !o && setEditExpense(null)} title="Expense" side="center">
        {editExpense && <ExpenseForm value={editExpense} onDone={() => setEditExpense(null)} />}
      </Sheet>
      <Sheet open={!!editAccount} onOpenChange={(o) => !o && setEditAccount(null)} title="Account" side="center">
        {editAccount && <AccountForm value={editAccount} onDone={() => setEditAccount(null)} />}
      </Sheet>
    </div>
  );
}

function Figure({ label, value, tone, strong }: { label: string; value: string; tone: "good" | "bad"; strong?: boolean }) {
  return (
    <div className={cn("rounded-xl px-2 py-3", strong ? (tone === "good" ? "bg-st-ready-bg" : "bg-st-scrap-bg") : "bg-mist")}>
      <div className="text-[12px] font-semibold text-ink-3">{label}</div>
      <div className={cn("font-display mt-0.5 font-bold", strong ? "text-[22px]" : "text-[18px]", tone === "good" ? "text-st-ready" : "text-st-scrap")}>{value}</div>
    </div>
  );
}

function ExpenseForm({ value, onDone }: { value: Partial<Expense>; onDone: () => void }) {
  const save = useStore((s) => s.saveExpense);
  const remove = useStore((s) => s.deleteExpense);
  const accounts = useStore((s) => s.accounts).filter((a) => a.active || a.id === value.accountId);
  const [e, setE] = useState({
    category: value.category ?? EXPENSE_CATEGORIES[0],
    amount: value.amount ? String(value.amount) : "",
    accountId: value.accountId ?? accounts[0]?.id ?? "",
    date: value.at ? localDay(new Date(value.at)) : localDay(),
    note: value.note ?? "",
  });
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-4 p-5 pt-14 sm:p-7 sm:pt-14">
      <h2 className="font-display flex items-center gap-2 text-xl font-bold">
        <Wallet className="size-5 text-brand" /> {value.id ? "Change expense" : "Add expense"}
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="For">
          <Select value={e.category} onChange={(x) => setE({ ...e, category: x.target.value })}>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
        <Field label="Amount ₹">
          <Input inputMode="numeric" value={e.amount} onChange={(x) => setE({ ...e, amount: x.target.value.replace(/\D/g, "") })} autoFocus />
        </Field>
        <Field label="Paid from">
          <Select value={e.accountId} onChange={(x) => setE({ ...e, accountId: x.target.value })}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Date">
          <Input type="date" value={e.date} max={localDay()} onChange={(x) => setE({ ...e, date: x.target.value })} />
        </Field>
      </div>
      <Field label="Note (optional)" hint="e.g. Ravi's salary for November">
        <Input value={e.note} onChange={(x) => setE({ ...e, note: x.target.value })} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy || !Number(e.amount)}
          onClick={async () => {
            setBusy(true);
            const res = await save({ id: value.id, category: e.category, amount: Number(e.amount), accountId: e.accountId, note: e.note, at: `${e.date}T${new Date().toTimeString().slice(0, 8)}` });
            setBusy(false);
            if (res.ok) {
              toast.success("Saved");
              onDone();
            } else toast.error(res.error);
          }}
        >
          Save
        </Button>
        {value.id && (
          <Button
            variant="ghost"
            className="text-st-scrap"
            onClick={async () => {
              if (!confirm("Remove this expense?")) return;
              const res = await remove(value.id!);
              if (res.ok) {
                toast.success("Removed");
                onDone();
              } else toast.error(res.error);
            }}
          >
            <Trash2 /> Remove
          </Button>
        )}
      </div>
    </div>
  );
}

function AccountForm({ value, onDone }: { value: Partial<Account>; onDone: () => void }) {
  const save = useStore((s) => s.saveAccount);
  const [a, setA] = useState({ name: value.name ?? "", kind: (value.kind ?? "bank") as AccountKind, holder: value.holder ?? "", opening: value.opening ? String(value.opening) : "", active: value.active ?? true });
  return (
    <div className="space-y-4 p-5 pt-14 sm:p-7 sm:pt-14">
      <h2 className="font-display text-xl font-bold">{value.id ? `Edit ${value.name}` : "New account"}</h2>
      <p className="text-[14px] text-ink-2">Each partner&apos;s bank or UPI can be its own account. Payments say which account the money went to.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name">
          <Input value={a.name} onChange={(e) => setA({ ...a, name: e.target.value })} placeholder="e.g. HDFC current, Imran UPI" />
        </Field>
        <Field label="Type">
          <Select value={a.kind} onChange={(e) => setA({ ...a, kind: e.target.value as AccountKind })}>
            {(Object.keys(ACCOUNT_KINDS) as AccountKind[]).map((k) => (
              <option key={k} value={k}>
                {ACCOUNT_KINDS[k]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Whose (optional)">
          <Input value={a.holder} onChange={(e) => setA({ ...a, holder: e.target.value })} placeholder="e.g. Owner, Partner" />
        </Field>
        <Field label="Opening balance ₹" hint="Money already in it on day one">
          <Input inputMode="numeric" value={a.opening} onChange={(e) => setA({ ...a, opening: e.target.value.replace(/[^\d-]/g, "") })} />
        </Field>
      </div>
      {value.id && (
        <label className="flex items-center gap-2 text-[14.5px]">
          <input type="checkbox" checked={a.active} onChange={(e) => setA({ ...a, active: e.target.checked })} className="size-4" />
          In use (switch off to hide it from payments; its history stays)
        </label>
      )}
      <Button
        onClick={async () => {
          const res = await save({ id: value.id, name: a.name, kind: a.kind, holder: a.holder, opening: Number(a.opening) || 0, active: a.active });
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
