"use client";

import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Search, Trash2, X } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { useUI } from "@/lib/ui-store";
import { can } from "@/lib/roles";
import { searchPhones } from "@/lib/data/selectors";
import { sellProblems } from "@/lib/data/rules";
import { buyerLabel, PAYMENT_MODES, phoneTitle, type PaymentMode, type Phone } from "@/lib/data/types";
import { cleanImei } from "@/lib/imei";
import { rupees } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/fields";
import { ScanButton } from "@/components/scan-button";
import { PhoneRow } from "@/components/phone-row";
import { Imei, StatusPill, GradeBadge } from "@/components/pills";
import { BuyerPicker, type BuyerChoice } from "@/components/buyer-picker";
import { shareOnWhatsApp } from "@/components/bill-view";
import { cn } from "@/lib/utils";

type Line = { phone: Phone; price: string };

export default function SellPage() {
  const user = useStore((s) => s.user)!;
  const phones = useStore((s) => s.phones);
  const settings = useStore((s) => s.settings);
  const sell = useStore((s) => s.sell);
  const openBill = useUI((s) => s.openBill);
  const openPhone = useUI((s) => s.openPhone);
  const canPrice = can(user.role, "editPhone");
  const showCost = can(user.role, "viewMoney");

  const [q, setQ] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [buyer, setBuyer] = useState<BuyerChoice>(null);
  const [paid, setPaid] = useState<string | null>(null);
  const [mode, setMode] = useState<PaymentMode>("upi");
  const [belowCost, setBelowCost] = useState(false);
  const [busy, setBusy] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const inStock = useMemo(() => phones.filter((p) => p.stage === "in_stock"), [phones]);
  const results = useMemo(() => (q.trim().length >= 2 ? searchPhones(inStock, q).slice(0, 8) : []), [inStock, q]);
  const total = lines.reduce((s, l) => s + (Number(l.price) || 0), 0);
  const paidNow = paid === null ? total : Number(paid) || 0;
  const under = lines.filter((l) => showCost && Number(l.price) < l.phone.cost);

  function add(p: Phone) {
    const blocked = sellProblems(p);
    if (blocked.length) return toast.error(`${phoneTitle(p)}: ${blocked[0]}`);
    if (lines.some((l) => l.phone.id === p.id)) return toast("Already on the bill");
    setLines((ls) => [...ls, { phone: p, price: String(p.price) }]);
    setQ("");
    searchRef.current?.focus();
  }

  const buyerReady = buyer && ("existing" in buyer || (buyer.fresh.name.trim() && buyer.fresh.phone.replace(/\D/g, "").length >= 10 && (buyer.fresh.kind === "b2c" || buyer.fresh.company?.trim())));

  async function submit() {
    if (!buyer) return;
    setBusy(true);
    const res = await sell({
      buyer: "existing" in buyer ? { id: buyer.existing.id, name: "", kind: buyer.existing.kind, phone: "" } : buyer.fresh,
      lines: lines.map((l) => ({ phoneId: l.phone.id, price: Number(l.price) })),
      paidNow,
      mode,
      allowBelowCost: belowCost,
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    const st = useStore.getState();
    const sale = st.sales.find((s) => s.id === res.saleId)!;
    const b = st.buyers.find((x) => x.id === sale.buyerId);
    toast.success(`Bill ${res.code} made`, {
      action: b ? { label: "Share on WhatsApp", onClick: () => shareOnWhatsApp(sale, b, settings?.shopName ?? "our shop") } : undefined,
    });
    openBill(res.saleId);
    setLines([]);
    setBuyer(null);
    setPaid(null);
    setBelowCost(false);
  }

  return (
    <div>
      <PageHeader title="Sell" sub="Type the last 4–5 digits of the IMEI (or scan it), pick the buyer, done. The bill can go straight to WhatsApp." />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <section>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-3" />
              <Input
                ref={searchRef}
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && results.length === 1) add(results[0]);
                }}
                inputMode="search"
                placeholder="Last 5 IMEI digits"
                className="h-14 rounded-2xl pl-12 font-mono text-[18px] placeholder:font-sans placeholder:text-[16px]"
              />
              {q && (
                <button onClick={() => setQ("")} className="absolute right-3 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-ink-3 hover:bg-line-soft" aria-label="Clear">
                  <X className="size-4" />
                </button>
              )}
            </div>
            <ScanButton
              className="h-14 rounded-2xl px-5"
              onScan={(t) => {
                const imei = cleanImei(t);
                const hit = inStock.find((p) => p.imei1 === imei || p.imei2 === imei);
                if (hit) add(hit);
                else {
                  setQ(imei.slice(-5));
                  toast("Not found exactly. Showing the closest matches");
                }
              }}
            />
          </div>

          {q.trim().length >= 2 && (
            <div className="mt-3 rounded-[var(--radius-panel)] border border-line bg-surface p-2">
              {results.length ? (
                results.map((p) => (
                  <PhoneRow
                    key={p.id}
                    p={p}
                    showCost={showCost}
                    onClick={() => add(p)}
                    right={
                      <div className="flex shrink-0 items-center gap-3 text-right">
                        <div>
                          <div className="font-display text-[17px] font-bold">{rupees(p.price)}</div>
                          {showCost && <div className="text-[12px] text-ink-3">bought {rupees(p.cost)}</div>}
                        </div>
                        <span className="rounded-lg bg-brand px-3 py-1.5 text-[13px] font-semibold text-white">Add</span>
                      </div>
                    }
                  />
                ))
              ) : (
                <p className="px-3 py-6 text-center text-ink-3">No phone in stock matches “{q}”.</p>
              )}
            </div>
          )}

          <div className="mt-6">
            <h2 className="font-display text-lg font-bold">On this bill {lines.length > 0 && <span className="text-ink-3">· {lines.length}</span>}</h2>
            {!lines.length ? (
              <p className="mt-2 rounded-[var(--radius-panel)] border border-dashed border-line bg-surface px-5 py-10 text-center text-ink-3">Search a phone above to add it. A dealer can take many phones on one bill.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {lines.map((l, i) => {
                  const low = showCost && Number(l.price) < l.phone.cost;
                  return (
                    <li key={l.phone.id} className={cn("flex flex-wrap items-center gap-3 rounded-2xl border bg-surface px-4 py-3", low ? "border-st-scrap/40" : "border-line")}>
                      <button className="min-w-0 flex-1 text-left" onClick={() => openPhone(l.phone.id)}>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{phoneTitle(l.phone)}</span>
                          <StatusPill status={l.phone.status} />
                          {l.phone.grade && <GradeBadge grade={l.phone.grade} />}
                        </div>
                        <Imei imei={l.phone.imei1} />
                      </button>
                      <div className="w-32">
                        <Input
                          inputMode="numeric"
                          aria-label="Price"
                          disabled={!canPrice}
                          value={l.price}
                          onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, price: e.target.value.replace(/\D/g, "") } : x)))}
                          className={cn("text-right font-semibold", low && "border-st-scrap text-st-scrap")}
                        />
                        {low && <div className="mt-0.5 text-right text-[11.5px] font-semibold text-st-scrap">below cost {rupees(l.phone.cost)}</div>}
                      </div>
                      <button onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="grid size-9 place-items-center rounded-lg text-ink-3 hover:bg-line-soft hover:text-st-scrap" aria-label="Remove">
                        <Trash2 className="size-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {!canPrice && lines.length > 0 && <p className="mt-2 text-[13px] text-ink-3">Prices are set by the owner. Ask the manager for any change.</p>}
          </div>
        </section>

        <aside className="space-y-5 xl:sticky xl:top-8 xl:self-start">
          <div className="rounded-[var(--radius-panel)] border border-line bg-surface p-5">
            <h2 className="font-display text-lg font-bold">Buyer</h2>
            <div className="mt-3">
              <BuyerPicker value={buyer} onChange={setBuyer} />
            </div>
          </div>

          <div className="rounded-[var(--radius-panel)] border border-line bg-surface p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-lg font-bold">Payment</h2>
              <span className="font-display text-[28px] font-bold">{rupees(total)}</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field label="Paid now ₹" hint={paidNow < total ? `${rupees(total - paidNow)} will be pending` : "Fully paid"}>
                <Input inputMode="numeric" value={paid ?? String(total)} onChange={(e) => setPaid(e.target.value.replace(/\D/g, ""))} />
              </Field>
              <Field label="How">
                <Select value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)}>
                  {(Object.keys(PAYMENT_MODES) as PaymentMode[]).map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_MODES[m]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {under.length > 0 && (
              <div className="mt-3 rounded-xl bg-st-scrap-bg px-3.5 py-3 text-[13.5px] text-st-scrap">
                {under.length} phone{under.length === 1 ? " is" : "s are"} below the buying price.
                {can(user.role, "belowCost") ? (
                  <label className="mt-2 flex items-center gap-2 font-semibold">
                    <input type="checkbox" checked={belowCost} onChange={(e) => setBelowCost(e.target.checked)} className="size-4 accent-[var(--color-st-scrap)]" />
                    I&apos;m the owner, allow it (it&apos;s logged)
                  </label>
                ) : (
                  " Only the owner can allow this."
                )}
              </div>
            )}
            <Button
              size="lg"
              className="mt-4 w-full"
              disabled={busy || !lines.length || !buyerReady || paidNow > total || (under.length > 0 && !belowCost)}
              onClick={submit}
            >
              {busy ? "Saving…" : lines.length ? `Make bill · ${rupees(total)}` : "Make bill"}
            </Button>
            {buyer && "existing" in buyer && <p className="mt-2 text-center text-[12.5px] text-ink-3">For {buyerLabel(buyer.existing)}</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
