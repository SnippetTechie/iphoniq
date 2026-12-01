"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/lib/data/store";
import { can } from "@/lib/roles";
import { ACCOUNT_KINDS, type Account, type AccountKind } from "@/lib/data/types";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { Choice } from "@/components/phone-form";
import { Sheet } from "@/components/ui/sheet";

/** How an account reads everywhere: "Shop UPI · Rahul". */
export const accountLabel = (a: Pick<Account, "name" | "holder">) => (a.holder ? `${a.name} · ${a.holder}` : a.name);

const EXAMPLES: Record<AccountKind, string> = { cash: "e.g. Cash counter, Cash with Rahul", bank: "e.g. HDFC current, Imran's SBI", upi: "e.g. Shop GPay, Imran PhonePe" };

/**
 * Add or edit a money account: where money is received or paid from.
 * Owner and manager can add one; only the owner sets the opening balance.
 */
export function AccountForm({ value, onDone }: { value: Partial<Account>; onDone: (savedId?: string) => void }) {
  const user = useStore((s) => s.user)!;
  const save = useStore((s) => s.saveAccount);
  const owner = can(user.role, "settings");
  const [busy, setBusy] = useState(false);
  const [a, setA] = useState({
    name: value.name ?? "",
    kind: (value.kind ?? "upi") as AccountKind,
    holder: value.holder ?? "",
    opening: value.opening ? String(value.opening) : "",
    active: value.active ?? true,
  });
  return (
    <form
      className="space-y-4 p-5 pt-14 sm:p-7 sm:pt-14"
      onSubmit={async (e) => {
        e.preventDefault();
        e.stopPropagation(); // this form can open from inside another form (a pop-up still bubbles in React)
        setBusy(true);
        const res = await save({ id: value.id, name: a.name, kind: a.kind, holder: a.holder, opening: Number(a.opening) || 0, active: a.active });
        setBusy(false);
        if (!res.ok) return toast.error(res.error);
        toast.success(value.id ? "Account saved" : `${a.name.trim()} added`);
        onDone(res.accountId);
      }}
    >
      <div>
        <h2 className="font-display text-xl font-bold">{value.id ? `Edit ${value.name}` : "New account"}</h2>
        <p className="mt-1 text-[14px] text-ink-2">Any place money comes in or goes out: the cash drawer, a bank account, or someone&apos;s UPI. Bills and the Money page show which account each payment used.</p>
      </div>
      <Field label="Type">
        <Choice className="grid-cols-3" value={a.kind} onChange={(k) => setA({ ...a, kind: k as AccountKind })} options={(Object.keys(ACCOUNT_KINDS) as AccountKind[]).map((k) => ({ value: k, label: ACCOUNT_KINDS[k] }))} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Account name">
          <Input autoFocus={!value.id} value={a.name} onChange={(e) => setA({ ...a, name: e.target.value })} placeholder={EXAMPLES[a.kind]} maxLength={40} />
        </Field>
        <Field label="Account holder" hint="Whose account it is (optional)">
          <Input value={a.holder} onChange={(e) => setA({ ...a, holder: e.target.value })} placeholder="e.g. Owner, Imran (partner)" maxLength={40} />
        </Field>
      </div>
      {owner && (
        <Field label="Opening balance ₹" hint="Money already in it on the first day (only the owner sees this)">
          <Input inputMode="numeric" value={a.opening} onChange={(e) => setA({ ...a, opening: e.target.value.replace(/[^\d-]/g, "") })} className="sm:w-48" />
        </Field>
      )}
      {value.id && (
        <label className="flex items-center gap-2 text-[14.5px]">
          <input type="checkbox" checked={a.active} onChange={(e) => setA({ ...a, active: e.target.checked })} className="size-4" />
          In use (switch off to hide it from payments; its history stays)
        </label>
      )}
      <Button type="submit" disabled={busy || !a.name.trim()} className="w-full sm:w-auto">
        {busy ? "Saving…" : value.id ? "Save" : "Add account"}
      </Button>
    </form>
  );
}

/** The same form in a pop-up, opened from a payment box ("+ New account…"). */
export function AccountDialog({ open, kind, onClose }: { open: boolean; kind?: AccountKind; onClose: (savedId?: string) => void }) {
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()} title="New account" side="center">
      {open && <AccountForm value={{ kind: kind ?? "upi", active: true }} onDone={onClose} />}
    </Sheet>
  );
}
