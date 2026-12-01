"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { ImagePlus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { BILL_ACCENTS, BILL_TITLES, type Buyer, type BuyerPayment, type Sale, type Settings } from "@/lib/data/types";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/fields";
import { BillDoc } from "@/components/bill-doc";
import { cn } from "@/lib/utils";

export default function SettingsPage() {
  const settings = useStore((s) => s.settings)!;
  return (
    <div>
      <PageHeader title="Settings" sub="Your shop's details and how every bill looks. The preview shows a sample bill with your changes." />
      <SettingsForm key={JSON.stringify(settings)} initial={settings} />
    </div>
  );
}

/** Shrink a picked image to a small square-ish logo (max 240px), as a data URL the bill can carry. */
async function toLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => fail(new Error("not an image"));
      i.src = url;
    });
    const scale = Math.min(1, 240 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * scale));
    c.height = Math.max(1, Math.round(img.height * scale));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const png = c.toDataURL("image/png");
    return png.length < 200_000 ? png : c.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="font-display text-[17px] font-bold">{title}</h2>
        {hint && <p className="mt-0.5 text-[13.5px] text-ink-3">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-[18px] shrink-0" />
      <span>
        <span className="block text-[14.5px] font-semibold">{label}</span>
        {hint && <span className="block text-[13px] text-ink-3">{hint}</span>}
      </span>
    </label>
  );
}

function SettingsForm({ initial }: { initial: Settings }) {
  const save = useStore((s) => s.saveSettings);
  const accounts = useStore((s) => s.accounts);
  const [s, setS] = useState(initial);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((x) => ({ ...x, [k]: v }));
  const changed = JSON.stringify(s) !== JSON.stringify(initial);

  // a made-up bill, so the owner sees every change before saving
  const upiAcc = accounts.find((a) => a.active && a.kind === "upi") ?? accounts[0];
  const now = new Date().toISOString();
  const sample: Sale = {
    id: "preview",
    code: `${(s.billPrefix || "IQ").toUpperCase()}-0042`,
    buyerId: "preview-buyer",
    at: now,
    total: 112000,
    token: "",
    lines: [
      { phoneId: "p1", price: 64000, imei: "356938035643809", description: "iPhone 15 · 128 GB · Blue" },
      { phoneId: "p2", price: 48000, imei: "352099001761481", description: "iPhone 14 · 128 GB · Midnight" },
    ],
    salesman: "Ravi",
    warranty: "1 month",
    reminders: 0,
  };
  const buyer: Buyer = { id: "preview-buyer", kind: "b2b", name: "Sameer", company: "Galaxy Mobiles", phone: "9886655443", area: "Frazer Town" };
  const pays: BuyerPayment[] = upiAcc ? [{ id: "pay1", saleId: "preview", amount: 80000, mode: upiAcc.kind, accountId: upiAcc.id, at: now }] : [];

  async function submit() {
    setBusy(true);
    const res = await save(s);
    setBusy(false);
    if (res.ok) toast.success("Settings saved. Every bill uses them now");
    else toast.error(res.error);
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,520px)]">
      <div className="space-y-5 pb-24">
        <Section title="Shop details" hint="Printed at the top of every bill.">
          <div className="flex items-center gap-4">
            <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-dashed border-line bg-mist">
              {s.logo ? (
                // eslint-disable-next-line @next/next/no-img-element -- a small data-URL logo
                <img src={s.logo} alt="Shop logo" className="size-full object-contain" />
              ) : (
                <ImagePlus className="size-6 text-ink-3" />
              )}
            </div>
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => fileRef.current?.click()}>
                  <ImagePlus /> {s.logo ? "Change logo" : "Add logo"}
                </Button>
                {s.logo && (
                  <Button variant="ghost" onClick={() => set("logo", "")}>
                    <Trash2 /> Remove
                  </Button>
                )}
              </div>
              <p className="text-[12.5px] text-ink-3">PNG or JPG. It&apos;s made small automatically.</p>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  try {
                    set("logo", await toLogo(f));
                  } catch {
                    toast.error("That file isn't a picture we can use");
                  }
                }}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Shop name">
              <Input value={s.shopName} onChange={(e) => set("shopName", e.target.value)} maxLength={60} />
            </Field>
            <Field label="Shop phone">
              <Input inputMode="tel" value={s.phone} onChange={(e) => set("phone", e.target.value)} maxLength={40} />
            </Field>
            <Field label="Email (optional)">
              <Input inputMode="email" value={s.email} onChange={(e) => set("email", e.target.value)} maxLength={80} />
            </Field>
            <Field label="GSTIN (optional)" hint="Leave empty if the shop isn't GST registered">
              <Input value={s.gstin} onChange={(e) => set("gstin", e.target.value.toUpperCase())} maxLength={15} />
            </Field>
          </div>
          <Field label="Address">
            <Textarea value={s.address} onChange={(e) => set("address", e.target.value)} maxLength={300} className="min-h-20" />
          </Field>
        </Section>

        <Section title="How the bill looks">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Call it">
              <Select value={(BILL_TITLES as readonly string[]).includes(s.billTitle) ? s.billTitle : "Bill"} onChange={(e) => set("billTitle", e.target.value)}>
                {BILL_TITLES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </Field>
            <Field label="Number prefix" hint={`Numbered ${s.billPrefix || "IQ"}-0001, ${s.billPrefix || "IQ"}-0002…`}>
              <Input value={s.billPrefix} maxLength={6} onChange={(e) => set("billPrefix", e.target.value.toUpperCase())} />
            </Field>
          </div>
          <Field label="Colour">
            <div className="flex flex-wrap gap-2.5">
              {BILL_ACCENTS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Colour ${c}`}
                  aria-pressed={s.accent === c}
                  onClick={() => set("accent", c)}
                  className={cn("size-9 rounded-full border-2 transition", s.accent === c ? "scale-110 border-ink ring-2 ring-offset-2" : "border-white shadow")}
                  style={{ background: c }}
                />
              ))}
            </div>
          </Field>
          <div className="space-y-3">
            <Toggle checked={s.showPaidTo} onChange={(v) => set("showPaidTo", v)} label="Show which account each payment went to" hint="e.g. “Paid to Shop UPI (Rahul)”. Off: just “Received”." />
            <Toggle checked={s.showSalesman} onChange={(v) => set("showSalesman", v)} label="Show who made the sale" />
            <Toggle checked={s.showWarranty} onChange={(v) => set("showWarranty", v)} label="Show the shop warranty" />
          </div>
        </Section>

        <Section title="Paying the balance" hint="When a bill has money due, it shows a QR code and these details, and payment reminders include them.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="UPI ID" hint="e.g. iphoniq@okhdfcbank">
              <Input value={s.upiId} onChange={(e) => set("upiId", e.target.value.trim())} maxLength={60} autoCapitalize="none" autoCorrect="off" />
            </Field>
            <Field label="Name on the UPI account">
              <Input value={s.upiName} onChange={(e) => set("upiName", e.target.value)} maxLength={60} />
            </Field>
          </div>
          <Field label="Bank details (optional)" hint="For dealers who pay by bank transfer">
            <Textarea value={s.bankDetails} onChange={(e) => set("bankDetails", e.target.value)} maxLength={300} placeholder={"HDFC Bank · A/c 50200012345678\nIFSC HDFC0001234 · iPhoniq Mobiles"} className="min-h-20" />
          </Field>
        </Section>

        <Section title="Bottom of the bill">
          <Field label="Terms" hint="Warranty terms, return policy, “No GST on pre-owned phones”…">
            <Textarea value={s.billNote} onChange={(e) => set("billNote", e.target.value)} maxLength={800} />
          </Field>
          <Field label="Last line">
            <Input value={s.thankYou} onChange={(e) => set("thankYou", e.target.value)} placeholder={`Thank you for buying from ${s.shopName || "us"}.`} maxLength={160} />
          </Field>
        </Section>
      </div>

      <div className="xl:sticky xl:top-[88px] xl:self-start">
        <p className="eyebrow mb-2">Preview</p>
        <div className="max-h-[calc(100dvh-140px)] overflow-y-auto rounded-[18px]">
          <BillDoc sale={sample} buyer={buyer} settings={s} payments={pays} returns={[]} accounts={accounts} />
        </div>
      </div>

      {/* save bar: always in reach, also on a phone */}
      <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-30 px-3 lg:bottom-4 lg:left-[248px] lg:px-8 xl:right-[600px]">
        <div className="mx-auto flex max-w-[640px] items-center gap-3 rounded-2xl border border-line bg-surface/95 p-2.5 pl-4 shadow-[0_12px_32px_-12px_rgba(19,21,42,.4)] backdrop-blur">
          <span className="min-w-0 flex-1 text-[13.5px] text-ink-2">{changed ? "You have unsaved changes" : "All changes saved"}</span>
          {changed && (
            <Button variant="ghost" onClick={() => setS(initial)}>
              Undo
            </Button>
          )}
          <Button disabled={busy || !changed} onClick={submit}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </div>
  );
}
