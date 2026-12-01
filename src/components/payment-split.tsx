"use client";

import { useState } from "react";
import { Banknote, Landmark, Plus, Smartphone, X } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { can } from "@/lib/roles";
import { AccountDialog, accountLabel } from "@/components/account-form";
import { Input, Select } from "@/components/ui/fields";
import { rupees } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AccountKind, PaymentLine } from "@/lib/data/types";

export const KIND_ICON: Record<AccountKind, React.ComponentType<{ className?: string }>> = { cash: Banknote, bank: Landmark, upi: Smartphone };

/** Lines while typing: amount kept as text so the box can be empty. */
export type DraftLine = { accountId: string; amount: string };
export const toLines = (d: DraftLine[]): PaymentLine[] => d.map((l) => ({ accountId: l.accountId, amount: Number(l.amount) || 0 })).filter((l) => l.amount > 0);
export const draftTotal = (d: DraftLine[]) => d.reduce((s, l) => s + (Number(l.amount) || 0), 0);

/** The first account of a kind, for a quick default (UPI for a sale, bank for a supplier). */
export function useDefaultAccount(kind: AccountKind) {
  const accounts = useStore((s) => s.accounts);
  const active = accounts.filter((a) => a.active);
  return (active.find((a) => a.kind === kind) ?? active[0])?.id ?? "";
}

/**
 * Money in (or out) split into parts: ₹20,000 UPI + ₹50,000 bank + … Each part names the account ("paid to").
 * `total` is what's due; the box shows what's left after the parts.
 */
export function PaymentSplit({
  value,
  onChange,
  total,
  direction = "in",
  className,
}: {
  value: DraftLine[];
  onChange: (v: DraftLine[]) => void;
  total: number;
  direction?: "in" | "out";
  className?: string;
}) {
  const accounts = useStore((s) => s.accounts).filter((a) => a.active);
  const role = useStore((s) => s.user?.role);
  const canAdd = can(role, "accounts");
  const [adding, setAdding] = useState<number | null>(null); // which line asked for a new account
  const sum = draftTotal(value);
  const left = total - sum;
  const set = (i: number, patch: Partial<DraftLine>) => onChange(value.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const unused = accounts.find((a) => !value.some((l) => l.accountId === a.id)) ?? accounts[0];

  return (
    <div className={cn("space-y-2", className)}>
      {value.map((l, i) => {
        const acc = accounts.find((a) => a.id === l.accountId);
        const Icon = acc ? KIND_ICON[acc.kind] : Banknote;
        return (
          <div key={i} className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Icon className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-ink-3" />
              <Select
                value={l.accountId}
                onChange={(e) => (e.target.value === NEW ? setAdding(i) : set(i, { accountId: e.target.value }))}
                aria-label={direction === "in" ? "Paid to account" : "Paid from account"}
                className="[&_select]:pl-9"
              >
                {!acc && <option value="">Pick an account</option>}
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {accountLabel(a)}
                  </option>
                ))}
                {canAdd && <option value={NEW}>+ New account…</option>}
              </Select>
            </div>
            <Input
              inputMode="numeric"
              aria-label="Amount"
              placeholder="₹0"
              value={l.amount}
              onChange={(e) => set(i, { amount: e.target.value.replace(/\D/g, "") })}
              className="w-[112px] shrink-0 text-right font-semibold sm:w-[120px]"
            />
            {value.length > 1 ? (
              <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-line-soft hover:text-st-scrap" aria-label="Remove this part">
                <X className="size-4" />
              </button>
            ) : (
              <span className="w-9 shrink-0" />
            )}
          </div>
        );
      })}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <button
          type="button"
          disabled={!unused}
          onClick={() => onChange([...value, { accountId: unused?.id ?? "", amount: left > 0 ? String(left) : "" }])}
          className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 font-semibold text-brand hover:bg-brand-soft disabled:opacity-40"
        >
          <Plus className="size-3.5" /> Split: add another {direction === "in" ? "payment" : "account"}
        </button>
        {total > 0 && (
          <span className={cn("font-semibold", left > 0 ? "text-st-booked" : left < 0 ? "text-st-scrap" : "text-st-ready")}>
            {left > 0 ? `${rupees(left)} ${direction === "in" ? "pending" : "still to pay"}` : left < 0 ? `${rupees(-left)} too much` : "Fully paid"}
          </span>
        )}
      </div>
      <AccountDialog
        open={adding !== null}
        onClose={(id) => {
          if (id && adding !== null) set(adding, { accountId: id });
          setAdding(null);
        }}
      />
    </div>
  );
}

const NEW = "__new_account__";
