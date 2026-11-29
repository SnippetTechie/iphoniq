"use client";

import { useMemo, useState } from "react";
import { Building2, Check, Plus, Search, UserRound } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { Field, Input } from "@/components/ui/fields";
import { Choice } from "@/components/phone-form";
import { buyerLabel, type Buyer, type BuyerKind } from "@/lib/data/types";
import type { BuyerInput } from "@/server/service";
import { cn } from "@/lib/utils";

export type BuyerChoice = { existing: Buyer } | { fresh: BuyerInput } | null;

export const blankBuyer = (kind: BuyerKind): BuyerInput => ({ kind, name: "", company: "", phone: "", area: "" });

/** Select an existing buyer, or create a new one right here, B2B or B2C. */
export function BuyerPicker({ value, onChange }: { value: BuyerChoice; onChange: (v: BuyerChoice) => void }) {
  const buyers = useStore((s) => s.buyers);
  const [kind, setKind] = useState<BuyerKind>("b2c");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    const digits = t.replace(/\D/g, "");
    return buyers
      .filter((b) => b.kind === kind)
      .filter((b) => !t || `${b.name} ${b.company ?? ""} ${b.area ?? ""}`.toLowerCase().includes(t) || (digits.length >= 3 && b.phone.includes(digits)))
      .slice(0, t ? 6 : 3);
  }, [buyers, kind, q]);

  const fresh = value && "fresh" in value ? value.fresh : null;
  const picked = value && "existing" in value ? value.existing : null;

  if (picked)
    return (
      <div className="flex items-center gap-3 rounded-xl border border-brand bg-brand-soft px-4 py-3">
        {picked.kind === "b2b" ? <Building2 className="size-5 text-brand" /> : <UserRound className="size-5 text-brand" />}
        <div className="min-w-0 flex-1">
          <div className="font-semibold">{buyerLabel(picked)}</div>
          <div className="text-[13px] text-ink-2">
            {picked.kind === "b2b" ? `${picked.name} · ` : ""}
            {picked.phone}
            {picked.area ? ` · ${picked.area}` : ""}
          </div>
        </div>
        <button type="button" onClick={() => onChange(null)} className="text-sm font-semibold text-brand">
          Change
        </button>
      </div>
    );

  return (
    <div className="space-y-3">
      <Choice
        className="grid-cols-2"
        value={kind}
        onChange={(k) => {
          setKind(k);
          if (fresh) onChange({ fresh: { ...fresh, kind: k } });
        }}
        options={[
          { value: "b2c", label: "Customer (B2C)" },
          { value: "b2b", label: "Business (B2B)" },
        ]}
      />
      {!creating ? (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={kind === "b2b" ? "Search shop name, person or mobile" : "Search name or mobile"} className="pl-10" />
          </div>
          <ul className="space-y-1">
            {list.map((b) => (
              <li key={b.id}>
                <button type="button" onClick={() => onChange({ existing: b })} className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-left transition hover:border-brand">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{buyerLabel(b)}</span>
                    <span className="block text-[13px] text-ink-3">
                      {b.kind === "b2b" ? `${b.name} · ` : ""}
                      {b.phone}
                      {b.area ? ` · ${b.area}` : ""}
                    </span>
                  </span>
                  <Check className="size-4 text-ink-3" />
                </button>
              </li>
            ))}
            {!list.length && q && <li className="px-1 text-[13.5px] text-ink-3">No {kind === "b2b" ? "business" : "customer"} found.</li>}
          </ul>
          <button
            type="button"
            onClick={() => {
              setCreating(true);
              const digits = q.replace(/\D/g, "");
              onChange({ fresh: { ...blankBuyer(kind), phone: digits.length >= 10 ? digits : "", name: digits ? "" : kind === "b2c" ? q : "", company: kind === "b2b" && !digits ? q : "" } });
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-ink-3/50 py-2.5 text-sm font-semibold text-ink-2 transition hover:border-brand hover:text-brand"
          >
            <Plus className="size-4" /> New {kind === "b2b" ? "business" : "customer"}
          </button>
        </>
      ) : (
        fresh && (
          <div className={cn("grid gap-3 rounded-2xl border border-line bg-mist p-4", fresh.kind === "b2b" ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
            {fresh.kind === "b2b" && (
              <Field label="Company name">
                <Input value={fresh.company ?? ""} onChange={(e) => onChange({ fresh: { ...fresh, company: e.target.value } })} placeholder="Safa Store" autoFocus />
              </Field>
            )}
            <Field label={fresh.kind === "b2b" ? "Contact person (owner)" : "Customer name"}>
              <Input value={fresh.name} onChange={(e) => onChange({ fresh: { ...fresh, name: e.target.value } })} autoFocus={fresh.kind === "b2c"} />
            </Field>
            <Field label="Mobile number">
              <Input inputMode="tel" value={fresh.phone} onChange={(e) => onChange({ fresh: { ...fresh, phone: e.target.value.replace(/[^\d+ ]/g, "") } })} placeholder="10 digits" />
            </Field>
            <Field label="Area / city">
              <Input value={fresh.area ?? ""} onChange={(e) => onChange({ fresh: { ...fresh, area: e.target.value } })} placeholder="Bengaluru" />
            </Field>
            <button
              type="button"
              onClick={() => {
                setCreating(false);
                onChange(null);
              }}
              className="text-left text-sm font-semibold text-ink-3 hover:text-ink sm:col-span-full"
            >
              ← Pick an existing one instead
            </button>
          </div>
        )
      )}
    </div>
  );
}
