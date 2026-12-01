"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { FilePlus2, Plus, ReceiptText, Search, ShieldCheck, Trash2, UserCheck, X } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { useUI } from "@/lib/ui-store";
import { can } from "@/lib/roles";
import { saleMoney, searchPhones } from "@/lib/data/selectors";
import { sellProblems } from "@/lib/data/rules";
import { buyerLabel, CONDITIONS, phoneTitle, SALE_WARRANTIES, STATUS, STATUS_ORDER, type Phone, type PhoneStatus } from "@/lib/data/types";
import { cleanImei } from "@/lib/imei";
import { rupees } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/fields";
import { PaymentSplit, draftTotal, toLines, useDefaultAccount, type DraftLine } from "@/components/payment-split";
import { usePeople } from "@/lib/people";
import { ScanButton } from "@/components/scan-button";
import { PhoneGlyph } from "@/components/phone-glyph";
import { Imei, StatusPill, GradeBadge, StatusDot } from "@/components/pills";
import { BuyerPicker, type BuyerChoice } from "@/components/buyer-picker";
import { shareOnWhatsApp } from "@/components/bill-view";
import { cn } from "@/lib/utils";

type Line = { phone: Phone; price: string };

/** Phones and tablets: don't pop the keyboard up by focusing the search box on our own. */
const isTouch = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

export default function SellPage() {
  const user = useStore((s) => s.user)!;
  const phones = useStore((s) => s.phones);
  const settings = useStore((s) => s.settings);
  const sell = useStore((s) => s.sell);
  const addToSale = useStore((s) => s.addToSale);
  const sales = useStore((s) => s.sales);
  const buyers = useStore((s) => s.buyers);
  const buyerPayments = useStore((s) => s.buyerPayments);
  const returns = useStore((s) => s.returns);
  const router = useRouter();
  // "Add more phones" on a bill opens Sell with ?addTo=<bill id>: same screen, the buyer is the bill's
  const addToId = useSearchParams().get("addTo");
  const target = useMemo(() => (addToId ? sales.find((x) => x.id === addToId) : undefined), [addToId, sales]);
  const targetBuyer = target ? buyers.find((b) => b.id === target.buyerId) : undefined;
  const targetMoney = useMemo(() => (target ? saleMoney(target, buyerPayments, returns) : undefined), [target, buyerPayments, returns]);
  const openBill = useUI((s) => s.openBill);
  const openPhone = useUI((s) => s.openPhone);
  const canPrice = can(user.role, "editPhone");
  const showCost = can(user.role, "viewMoney");

  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<PhoneStatus | "all">("all");
  const [lines, setLines] = useState<Line[]>([]);
  const [buyer, setBuyer] = useState<BuyerChoice>(null);
  const [brand, setBrand] = useState("all");
  const [pay, setPay] = useState<DraftLine[] | null>(null); // null = "all of it, into the default account"
  const [salesmanId, setSalesmanId] = useState(user.id);
  const [warranty, setWarranty] = useState<string>(SALE_WARRANTIES[0]);
  const [belowCost, setBelowCost] = useState(false);
  const [busy, setBusy] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const people = usePeople();
  const upi = useDefaultAccount("upi");

  // a keyboard + mouse computer: put the cursor in the search box, ready for a barcode gun or typing
  useEffect(() => {
    if (!isTouch()) searchRef.current?.focus();
  }, []);

  const inStock = useMemo(() => phones.filter((p) => p.stage === "in_stock"), [phones]);
  const brands = useMemo(() => [...new Set(inStock.map((p) => p.brand))].sort(), [inStock]);
  const onBill = useMemo(() => new Set(lines.map((l) => l.phone.id)), [lines]);
  const results = useMemo(() => {
    const base = inStock.filter((p) => (filter === "all" || p.status === filter) && (brand === "all" || p.brand === brand));
    const found = q.trim().length >= 2 ? searchPhones(base, q) : [...base].sort((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt));
    return found.slice(0, 24);
  }, [inStock, q, filter, brand]);

  const total = lines.reduce((s, l) => s + (Number(l.price) || 0), 0);
  const payLines = pay ?? (total > 0 ? [{ accountId: upi, amount: String(total) }] : [{ accountId: upi, amount: "" }]);
  const paidNow = draftTotal(payLines);
  const under = lines.filter((l) => showCost && Number(l.price) < l.phone.cost);
  // staff may bargain only down to the lowest price the owner set
  const tooLow = lines.filter((l) => !canPrice && Number(l.price) < (l.phone.minPrice ?? l.phone.price));

  function add(p: Phone) {
    const blocked = sellProblems(p);
    if (blocked.length) return toast.error(`${phoneTitle(p)}: ${blocked[0]}`);
    if (onBill.has(p.id)) return toast("Already on the bill");
    setLines((ls) => [...ls, { phone: p, price: String(p.price) }]);
    setPay(null);
    setQ("");
    if (!isTouch()) searchRef.current?.focus();
  }

  const buyerReady =
    buyer &&
    ("existing" in buyer ||
      (buyer.fresh.name.trim() && buyer.fresh.phone.replace(/\D/g, "").length >= 10 && (buyer.fresh.kind === "b2c" || buyer.fresh.company?.trim())));
  const blockedReason = !lines.length
    ? "Add a phone"
    : !target && !buyerReady
      ? "Pick or add the buyer"
      : tooLow.length
        ? "Price is below the lowest allowed"
        : paidNow > total
          ? "Paid is more than the total"
          : under.length && !belowCost
            ? "Price below cost"
            : null;

  function leaveAddMode() {
    router.replace("/sell");
  }

  async function submitAdd() {
    if (!target) return;
    setBusy(true);
    const res = await addToSale({
      saleId: target.id,
      lines: lines.map((l) => ({ phoneId: l.phone.id, price: Number(l.price) })),
      payments: toLines(payLines),
      allowBelowCost: belowCost,
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`Added ${lines.length} phone${lines.length === 1 ? "" : "s"} to ${res.code}`);
    openBill(res.saleId);
    setLines([]);
    setPay(null);
    setBelowCost(false);
    leaveAddMode();
  }

  async function submit() {
    if (target) return submitAdd();
    if (!buyer) return;
    setBusy(true);
    const res = await sell({
      buyer: "existing" in buyer ? { id: buyer.existing.id, name: "", kind: buyer.existing.kind, phone: "" } : buyer.fresh,
      lines: lines.map((l) => ({ phoneId: l.phone.id, price: Number(l.price) })),
      payments: toLines(payLines),
      salesmanId,
      warranty,
      allowBelowCost: belowCost,
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    const st = useStore.getState();
    const sale = st.sales.find((s) => s.id === res.saleId)!;
    const b = st.buyers.find((x) => x.id === sale.buyerId);
    toast.success(`Sold. Bill ${res.code} is ready`, {
      action: b ? { label: "WhatsApp", onClick: () => shareOnWhatsApp(sale, b, settings?.shopName ?? "our shop") } : undefined,
    });
    openBill(res.saleId);
    setLines([]);
    setBuyer(null);
    setPay(null);
    setWarranty(SALE_WARRANTIES[0]);
    setBelowCost(false);
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
      {/* left: find phones */}
      <section className="min-w-0">
        <h1 className="font-display text-[26px] font-bold sm:text-[30px]">Sell</h1>
        {target ? (
          <p className="mt-1 text-[15px] text-ink-2">
            Scan or tap <b>Add</b> on each phone the dealer is taking now, then press <b>Add to {target.code}</b>. The bill link they already have shows the new total.
          </p>
        ) : (
        <p className="mt-1 text-[15px] text-ink-2">
          <b>1.</b> Scan or type the last 4–5 IMEI digits <span className="text-ink-3">·</span> <b>2.</b> Pick the buyer <span className="text-ink-3">·</span> <b>3.</b> Complete the sale. The bill is made for you, ready for WhatsApp.
        </p>
        )}

        <div className="mt-5 flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-3" />
            <Input
              ref={searchRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && q.trim().length >= 2 && results.length === 1) add(results[0]);
              }}
              inputMode="search"
              placeholder="Last 5 IMEI digits or model"
              className="h-14 rounded-2xl pl-12 font-mono text-[18px] shadow-sm placeholder:font-sans placeholder:text-[16px]"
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

        <div className="mt-3 flex gap-2 overflow-x-auto pb-1 text-[13px]">
          {(["all", ...STATUS_ORDER] as const).map((s) => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={cn("flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 font-semibold transition", filter === s ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-2 hover:border-ink-3")}
            >
              {s !== "all" && <StatusDot status={s} />}
              {s === "all" ? `All · ${inStock.length}` : STATUS[s].short}
            </button>
          ))}
        </div>
        {brands.length > 1 && (
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1 text-[13px]">
            {["all", ...brands].map((b) => (
              <button
                key={b}
                onClick={() => setBrand(b)}
                className={cn("shrink-0 rounded-full border px-3 py-1.5 font-semibold transition", brand === b ? "border-brand bg-brand-soft text-brand-deep" : "border-line bg-surface text-ink-2 hover:border-ink-3")}
              >
                {b === "all" ? "All brands" : `${b} · ${inStock.filter((p) => p.brand === b).length}`}
              </button>
            ))}
          </div>
        )}

        <p className="eyebrow mb-2 mt-5">{q.trim().length >= 2 ? `${results.length === 24 ? "Top 24" : results.length} match${results.length === 1 ? "" : "es"}` : "Newest in stock"}</p>
        {results.length ? (
          <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            {results.map((p) => {
              const blocked = sellProblems(p);
              const added = onBill.has(p.id);
              return (
                <div key={p.id} className={cn("card group relative flex flex-col p-4 transition", added ? "border-brand ring-2 ring-brand/15" : "hover:border-line hover:shadow-md", blocked.length && "opacity-75")}>
                  <button onClick={() => openPhone(p.id)} className="flex items-start gap-3 text-left">
                    <PhoneGlyph colour={p.colour} className="size-12" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{p.model}</div>
                      <div className="truncate text-[12.5px] text-ink-3">
                        {p.storage >= 1024 ? `${p.storage / 1024} TB` : `${p.storage} GB`} · {p.colour}
                      </div>
                      <Imei imei={p.imei1} className="text-[12px]" />
                    </div>
                  </button>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <StatusPill status={p.status} className="px-2 py-0.5 text-[11.5px]" />
                    {p.grade && <GradeBadge grade={p.grade} className="size-5 text-[11px]" />}
                    {p.condition && <span className="text-[12px] text-ink-3">{CONDITIONS[p.condition]}</span>}
                    {p.battery && p.status === "pre_owned" && <span className={cn("text-[12px] font-semibold", p.battery < 80 ? "text-st-scrap" : "text-ink-3")}>· {p.battery}%</span>}
                  </div>
                  <div className="mt-auto flex items-end justify-between gap-2 pt-3">
                    <div>
                      <div className="font-display text-[19px] font-bold leading-none">{rupees(p.price)}</div>
                      {p.minPrice && p.minPrice < p.price && <div className="mt-1 text-[11.5px] font-semibold text-st-ready">can go down to {rupees(p.minPrice)}</div>}
                      {showCost && <div className="mt-0.5 text-[11.5px] text-ink-3">bought {rupees(p.cost)}</div>}
                    </div>
                    {blocked.length ? (
                      <span className="text-right text-[11.5px] font-semibold leading-tight text-st-repair">Can&apos;t sell yet</span>
                    ) : (
                      <button
                        onClick={() => add(p)}
                        disabled={added}
                        className={cn("flex items-center gap-1 rounded-lg px-3 py-1.5 text-[13px] font-semibold transition", added ? "bg-brand-soft text-brand" : "bg-brand text-white hover:bg-brand-deep")}
                      >
                        {added ? "On bill" : (
                          <>
                            <Plus className="size-3.5" /> Add
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="card px-5 py-12 text-center text-ink-3">No phone in stock matches “{q}”.</p>
        )}
      </section>

      {/* right: the bill */}
      <aside className="xl:sticky xl:top-[88px] xl:self-start">
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
            <h2 className="flex items-center gap-2 font-display text-[18px] font-bold">
              {target ? (
                <>
                  <FilePlus2 className="size-5 text-brand" /> Add to {target.code}
                </>
              ) : (
                <>
                  <ReceiptText className="size-5 text-brand" /> This sale
                </>
              )}
            </h2>
            {lines.length > 0 && (
              <button onClick={() => setLines([])} className="text-[13px] font-semibold text-ink-3 hover:text-st-scrap">
                Clear
              </button>
            )}
          </div>

          {addToId && !target ? (
            <div className="border-b border-line-soft bg-st-repair-bg/50 px-5 py-4 text-[13.5px]">
              That bill wasn&apos;t found.{" "}
              <button onClick={leaveAddMode} className="font-semibold text-brand underline">
                Make a new sale instead
              </button>
            </div>
          ) : target ? (
            <div className="border-b border-line-soft bg-brand-soft/40 px-5 py-4">
              <p className="eyebrow mb-1.5">Adding phones to an existing bill</p>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-semibold">{targetBuyer ? buyerLabel(targetBuyer) : "Buyer"}</div>
                  <div className="text-[12.5px] text-ink-2">
                    {target.code} · {target.lines.length} phone{target.lines.length === 1 ? "" : "s"} · {rupees(targetMoney?.value ?? target.total)}
                    {targetMoney && targetMoney.due > 0 && <span className="font-semibold text-st-scrap"> · {rupees(targetMoney.due)} due</span>}
                  </div>
                </div>
                <button onClick={leaveAddMode} className="shrink-0 text-[13px] font-semibold text-ink-3 hover:text-ink">
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="border-b border-line-soft px-5 py-4">
              <p className="eyebrow mb-2">Buyer</p>
              <BuyerPicker value={buyer} onChange={setBuyer} />
            </div>
          )}

          <div className="px-5 py-4">
            <p className="eyebrow mb-2">Phones {lines.length > 0 && `· ${lines.length}`}</p>
            {!lines.length ? (
              <div className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[13.5px] text-ink-3">Scan a phone or tap “Add”. One phone for a customer, or many for a dealer.</div>
            ) : (
              <ul className="max-h-[300px] space-y-2 overflow-y-auto">
                {lines.map((l, i) => {
                  const low = showCost && Number(l.price) < l.phone.cost;
                  const floor = l.phone.minPrice ?? l.phone.price;
                  const staffLow = !canPrice && Number(l.price) < floor;
                  const editable = canPrice || (l.phone.minPrice !== undefined && l.phone.minPrice < l.phone.price);
                  return (
                    <li key={l.phone.id} className={cn("flex items-center gap-3 rounded-xl border px-3 py-2", low ? "border-st-scrap/40 bg-st-scrap-bg/40" : "border-line-soft bg-mist/50")}>
                      <PhoneGlyph colour={l.phone.colour} className="size-9 bg-surface" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13.5px] font-semibold">{phoneTitle(l.phone)}</div>
                        <Imei imei={l.phone.imei1} className="text-[11.5px]" />
                        {low && <div className="text-[11.5px] font-semibold text-st-scrap">below cost {rupees(l.phone.cost)}</div>}
                        {!canPrice && editable && <div className={cn("text-[11.5px] font-semibold", staffLow ? "text-st-scrap" : "text-st-ready")}>range {rupees(floor)} – {rupees(l.phone.price)}</div>}
                      </div>
                      <Input
                        inputMode="numeric"
                        aria-label="Price"
                        disabled={!editable}
                        value={l.price}
                        onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, price: e.target.value.replace(/\D/g, "") } : x)))}
                        className={cn("h-9 w-[100px] px-2 text-right text-[14px] font-semibold disabled:bg-transparent disabled:border-transparent", (low || staffLow) && "border-st-scrap text-st-scrap")}
                      />
                      <button onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-surface hover:text-st-scrap" aria-label="Remove">
                        <Trash2 className="size-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {!canPrice && lines.length > 0 && <p className="mt-2 text-[12.5px] text-ink-3">Prices are set by the owner. Where a range is shown, you can bargain within it.</p>}
          </div>

          <div className="space-y-3 border-t border-line-soft bg-mist/40 px-5 py-4">
            <div>
              <div className="mb-2 flex items-baseline justify-between">
                <p className="eyebrow">Payment · paid to</p>
                {total > 0 && pay !== null && (
                  <button type="button" onClick={() => setPay(null)} className="text-[12.5px] font-semibold text-ink-3 hover:text-ink">
                    Reset
                  </button>
                )}
              </div>
              <PaymentSplit value={payLines} onChange={setPay} total={total} />
              <p className="mt-1.5 text-[12px] text-ink-3">Leave an amount empty or lower for credit: the rest shows as pending on the bill.</p>
            </div>
            {!target && <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 flex items-center gap-1 text-[12.5px] font-semibold text-ink-2">
                  <UserCheck className="size-3.5" /> Sold by
                </span>
                <Select value={salesmanId} onChange={(e) => setSalesmanId(e.target.value)} aria-label="Sold by">
                  {(people.length ? people : [{ id: user.id, name: user.name, role: user.role }]).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="block">
                <span className="mb-1 flex items-center gap-1 text-[12.5px] font-semibold text-ink-2">
                  <ShieldCheck className="size-3.5" /> Shop warranty
                </span>
                <Select value={warranty} onChange={(e) => setWarranty(e.target.value)} aria-label="Shop warranty">
                  {SALE_WARRANTIES.map((w) => (
                    <option key={w}>{w}</option>
                  ))}
                </Select>
              </label>
            </div>}
            {under.length > 0 && (
              <div className="rounded-xl bg-st-scrap-bg px-3.5 py-3 text-[13px] text-st-scrap">
                {under.length} phone{under.length === 1 ? " is" : "s are"} below the buying price.
                {can(user.role, "belowCost") ? (
                  <label className="mt-2 flex items-center gap-2 font-semibold">
                    <input type="checkbox" checked={belowCost} onChange={(e) => setBelowCost(e.target.checked)} className="size-4 accent-[var(--color-st-scrap)]" />
                    I&apos;m the owner, allow it (logged on the bill)
                  </label>
                ) : (
                  " Only the owner can allow this."
                )}
              </div>
            )}
            <div className="flex items-baseline justify-between pt-1">
              <span className="text-[15px] font-semibold">{target ? "Adding" : "Total"}</span>
              <span className="font-display text-[30px] font-bold leading-none">{rupees(total)}</span>
            </div>
            <Button size="lg" className="h-14 w-full rounded-2xl text-[16px]" disabled={busy || !!blockedReason} onClick={submit}>
              {busy ? "Saving…" : blockedReason ?? (target ? `Add to ${target.code} · ${rupees(total)}` : `Complete sale · ${rupees(total)}`)}
            </Button>
            <p className="text-center text-[12.5px] text-ink-3">{target ? `The bill goes up by ${rupees(total)}; the same link shows the new bill.` : buyer && "existing" in buyer ? `Sells to ${buyerLabel(buyer.existing)} and makes their bill.` : "Completing the sale makes the bill automatically."}</p>
          </div>
        </div>
      </aside>
    </div>
  );
}
