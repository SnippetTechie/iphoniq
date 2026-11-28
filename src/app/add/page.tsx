"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2, Upload } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/fields";
import { BLANK_PHONE, Choice, PhoneFields, Problems } from "@/components/phone-form";
import { blankSupplier, SupplierFields, supplierProblem } from "@/components/supplier-fields";
import { Imei, StatusPill, GradeBadge } from "@/components/pills";
import { phoneProblems, normalisePhone, type PhoneInput } from "@/lib/data/rules";
import { PAYMENT_MODES, phoneTitle, SUPPLIER_KINDS, type PaymentMode } from "@/lib/data/types";
import type { SupplierInput } from "@/server/service";
import { localDay, rupees } from "@/lib/format";
import { can } from "@/lib/roles";

export default function AddStockPage() {
  const user = useStore((s) => s.user)!;
  const suppliers = useStore((s) => s.suppliers);
  const phones = useStore((s) => s.phones);
  const addPurchase = useStore((s) => s.addPurchase);

  const [mode, setMode] = useState<"existing" | "new">(suppliers.length ? "existing" : "new");
  const [supplierId, setSupplierId] = useState("");
  const [fresh, setFresh] = useState<SupplierInput>(blankSupplier());
  const [billNo, setBillNo] = useState("");
  const [date, setDate] = useState(localDay());
  const [dueDays, setDueDays] = useState("0");
  const [paid, setPaid] = useState<string | null>(null);
  const [payMode, setPayMode] = useState<PaymentMode>("cash");
  const [draft, setDraft] = useState<PhoneInput>(BLANK_PHONE);
  const [list, setList] = useState<PhoneInput[]>([]);
  const [busy, setBusy] = useState(false);
  const imeiRef = useRef<HTMLInputElement>(null);

  const known = useMemo(() => new Set(phones.flatMap((p) => [p.imei1, p.imei2].filter(Boolean) as string[])), [phones]);
  const draftProblems = useMemo(() => {
    const out = phoneProblems(draft);
    const n = normalisePhone(draft);
    for (const imei of [n.imei1, n.imei2].filter(Boolean) as string[]) {
      if (known.has(imei)) out.unshift(`IMEI …${imei.slice(-5)} is already in stock or was sold before`);
      else if (list.some((x) => x.imei1 === imei || x.imei2 === imei)) out.unshift(`IMEI …${imei.slice(-5)} is already on this list`);
    }
    return out;
  }, [draft, known, list]);
  const total = list.reduce((s, p) => s + p.cost, 0);
  const paidNow = paid === null ? total : Number(paid) || 0;
  const supProblem = mode === "new" ? supplierProblem(fresh) : supplierId ? null : "Pick the supplier";

  function addToList() {
    if (draftProblems.length) return;
    setList((l) => [...l, normalisePhone(draft)]);
    // keep the model, prices and condition: the next phone is usually the same
    setDraft({ ...draft, imei1: "", imei2: "" });
    imeiRef.current?.focus();
    toast.success("Added to the list. Enter the next IMEI");
  }

  async function save() {
    setBusy(true);
    const res = await addPurchase({
      supplier: mode === "existing" ? { id: supplierId, name: "", kind: "dealer" } : fresh,
      billNo,
      date: new Date(date + "T" + new Date().toTimeString().slice(0, 8)).toISOString(),
      dueDays: Number(dueDays) || 0,
      paidNow,
      paidMode: payMode,
      phones: list,
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`${list.length} phone${list.length === 1 ? "" : "s"} added (${res.purchaseCode})`);
    setList([]);
    setBillNo("");
    setPaid(null);
    setDraft(BLANK_PHONE);
  }

  return (
    <div>
      <PageHeader
        title="Add stock"
        sub="Who it came from, then each phone by IMEI. The model and prices stay filled in for the next phone, so a box of ten same phones is quick."
        actions={
          can(user.role, "importStock") && (
            <Button asChild variant="outline">
              <Link href="/import">
                <Upload /> From an Excel sheet
              </Link>
            </Button>
          )
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <section className="rounded-[var(--radius-panel)] border border-line bg-surface p-5 sm:p-6">
            <h2 className="font-display text-lg font-bold">1 · Bought from</h2>
            {suppliers.length > 0 && (
              <Choice
                className="mt-3 grid-cols-2"
                value={mode}
                onChange={setMode}
                options={[
                  { value: "existing", label: "Existing supplier" },
                  { value: "new", label: "New supplier / walk-in seller" },
                ]}
              />
            )}
            <div className="mt-4">
              {mode === "existing" ? (
                <Field label="Supplier">
                  <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                    <option value="">Pick…</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} · {SUPPLIER_KINDS[s.kind]}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : (
                <SupplierFields value={fresh} onChange={setFresh} />
              )}
            </div>
          </section>

          <section className="rounded-[var(--radius-panel)] border border-line bg-surface p-5 sm:p-6">
            <h2 className="font-display text-lg font-bold">2 · Phone {list.length + 1}</h2>
            <div className="mt-4">
              <PhoneFields value={draft} onChange={setDraft} showCost imeiRef={imeiRef} />
            </div>
            <div className="mt-4">
              <Problems list={draft.imei1 || draft.model ? draftProblems : []} />
            </div>
            <Button className="mt-4" size="lg" disabled={draftProblems.length > 0} onClick={addToList}>
              <Plus /> Add to list
            </Button>
          </section>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-8 xl:self-start">
          <section className="rounded-[var(--radius-panel)] border border-line bg-surface p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-lg font-bold">This purchase</h2>
              <span className="text-ink-3">{list.length} phones</span>
            </div>
            {!list.length ? (
              <p className="mt-3 text-[14px] text-ink-3">Phones you add show up here. Nothing is saved until you press Save.</p>
            ) : (
              <ul className="mt-3 max-h-[340px] space-y-1 overflow-y-auto">
                {list.map((p, i) => (
                  <li key={p.imei1} className="flex items-center gap-2 rounded-xl bg-mist px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 truncate text-[14px] font-semibold">
                        {phoneTitle(p)}
                      </div>
                      <div className="flex items-center gap-2">
                        <Imei imei={p.imei1} className="text-[12px]" />
                        <StatusPill status={p.status} className="px-1.5 py-0 text-[11px]" />
                        {p.grade && <GradeBadge grade={p.grade} className="size-5 text-[11px]" />}
                      </div>
                    </div>
                    <div className="text-right text-[13px]">
                      <div className="font-semibold">{rupees(p.cost)}</div>
                      <div className="text-ink-3">sell {rupees(p.price)}</div>
                    </div>
                    <button onClick={() => setList((l) => l.filter((_, j) => j !== i))} className="grid size-8 place-items-center rounded-lg text-ink-3 hover:text-st-scrap" aria-label="Remove">
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4 grid grid-cols-2 gap-3">
              <Field label="Supplier's bill no.">
                <Input value={billNo} onChange={(e) => setBillNo(e.target.value)} />
              </Field>
              <Field label="Date">
                <Input type="date" value={date} max={localDay()} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="Paid now ₹" hint={total - paidNow > 0 ? `${rupees(total - paidNow)} pending to supplier` : undefined}>
                <Input inputMode="numeric" value={paid ?? String(total)} onChange={(e) => setPaid(e.target.value.replace(/\D/g, ""))} />
              </Field>
              <Field label="How">
                <Select value={payMode} onChange={(e) => setPayMode(e.target.value as PaymentMode)}>
                  {(Object.keys(PAYMENT_MODES) as PaymentMode[]).map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_MODES[m]}
                    </option>
                  ))}
                </Select>
              </Field>
              {total - paidNow > 0 && (
                <Field label="Pay the rest within" className="col-span-2">
                  <Select value={dueDays} onChange={(e) => setDueDays(e.target.value)}>
                    <option value="0">No due date</option>
                    {[3, 7, 15, 30, 45].map((d) => (
                      <option key={d} value={d}>
                        {d} days
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
            <div className="mt-4 flex items-baseline justify-between border-t border-line pt-4">
              <span className="text-ink-2">Total buying</span>
              <span className="font-display text-[24px] font-bold">{rupees(total)}</span>
            </div>
            {supProblem && list.length > 0 && <p className="mt-2 text-[13px] text-st-booked">{supProblem}</p>}
            <Button size="lg" className="mt-3 w-full" disabled={busy || !list.length || !!supProblem || paidNow > total} onClick={save}>
              {busy ? "Saving…" : `Save ${list.length || ""} phone${list.length === 1 ? "" : "s"}`}
            </Button>
          </section>
        </aside>
      </div>
    </div>
  );
}
