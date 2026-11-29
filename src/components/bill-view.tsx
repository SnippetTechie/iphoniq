"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Copy, IndianRupee, MessageCircle, Printer, Share2 } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { useUI } from "@/lib/ui-store";
import { can } from "@/lib/roles";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/fields";
import { BillDoc } from "@/components/bill-doc";
import { saleMoney } from "@/lib/data/selectors";
import { buyerLabel, PAYMENT_MODES, type Buyer, type PaymentMode, type Sale } from "@/lib/data/types";
import { rupees } from "@/lib/format";

export const billLink = (s: Sale) => `${window.location.origin}/b/${s.token}`;

/** Open WhatsApp with the bill link, addressed to the buyer's number. */
export function shareOnWhatsApp(sale: Sale, buyer: Buyer | undefined, shop: string) {
  const digits = (buyer?.phone ?? "").replace(/\D/g, "");
  const to = digits.length === 10 ? `91${digits}` : digits;
  const text = `Hi ${buyer?.name ?? ""}, thank you for buying from ${shop}. Your bill ${sale.code}: ${billLink(sale)}`;
  window.open(`https://wa.me/${to}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
}

/**
 * Open the device's own share sheet (WhatsApp, Telegram, SMS, email, Gmail…) with the bill link.
 * Where the browser has no share sheet (some desktop browsers), copy the link instead.
 */
export async function shareBill(sale: Sale, buyer: Buyer | undefined, shop: string) {
  const url = billLink(sale);
  const text = `Hi ${buyer?.name ?? ""}, thank you for buying from ${shop}. Your bill ${sale.code}:`;
  const data = { title: `${shop} · Bill ${sale.code}`, text, url };
  if (typeof navigator.share === "function" && (!navigator.canShare || navigator.canShare(data))) {
    try {
      await navigator.share(data);
      return;
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return; // they closed the share sheet
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast.success("Bill link copied. Paste it in any app");
  } catch {
    toast.error("Couldn't share from this browser. Use Copy link");
  }
}

export function BillSheet() {
  const id = useUI((s) => s.billId);
  const close = useUI((s) => s.closeBill);
  const sale = useStore((s) => s.sales.find((x) => x.id === id));
  return (
    <Sheet open={!!sale} onOpenChange={(o) => !o && close()} title={sale ? `Bill ${sale.code}` : "Bill"} className="sm:w-[560px]">
      {sale && <BillPanel sale={sale} />}
    </Sheet>
  );
}

function BillPanel({ sale }: { sale: Sale }) {
  const user = useStore((s) => s.user)!;
  const buyer = useStore((s) => s.buyers.find((b) => b.id === sale.buyerId));
  const settings = useStore((s) => s.settings)!;
  const payments = useStore((s) => s.buyerPayments);
  const returns = useStore((s) => s.returns);
  const money = saleMoney(sale, payments, returns);
  return (
    <div className="p-4 pt-14 sm:p-6 sm:pt-14">
      <div className="no-print mb-4 flex flex-wrap gap-2">
        <Button onClick={() => shareOnWhatsApp(sale, buyer, settings.shopName)} className="bg-[#1f9d55] hover:bg-[#178246]">
          <MessageCircle /> WhatsApp
        </Button>
        <Button onClick={() => shareBill(sale, buyer, settings.shopName)}>
          <Share2 /> Share
        </Button>
        <Button
          variant="outline"
          onClick={async () => {
            await navigator.clipboard.writeText(billLink(sale)).catch(() => undefined);
            toast.success("Bill link copied");
          }}
        >
          <Copy /> Copy link
        </Button>
        <Button variant="outline" onClick={() => window.print()}>
          <Printer /> Print
        </Button>
      </div>
      <BillDoc sale={sale} buyer={buyer} settings={settings} payments={payments} returns={returns} className="border-0 p-0 sm:p-0" />
      {money.due > 0 && can(user.role, "payments") && <ReceivePayment sale={sale} due={money.due} />}
      <p className="no-print mt-5 text-[12.5px] text-ink-3">
        Made by {sale.by}
        {sale.overrideBy && ` · price below cost allowed by ${sale.overrideBy}`}
        {buyer && ` · ${buyerLabel(buyer)}`}
      </p>
    </div>
  );
}

export function ReceivePayment({ sale, due, onDone }: { sale: Sale; due: number; onDone?: () => void }) {
  const record = useStore((s) => s.recordBuyerPayment);
  const [amount, setAmount] = useState(String(due));
  const [mode, setMode] = useState<PaymentMode>("upi");
  const [busy, setBusy] = useState(false);
  return (
    <div className="no-print mt-5 rounded-2xl border border-line bg-mist p-4">
      <p className="flex items-center gap-1.5 font-semibold">
        <IndianRupee className="size-4" /> Receive payment · {rupees(due)} due
      </p>
      <div className="mt-3 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
        <Field label="Amount ₹">
          <Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />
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
        <Button
          className="h-11"
          disabled={busy || !Number(amount)}
          onClick={async () => {
            setBusy(true);
            const res = await record({ saleId: sale.id, amount: Number(amount), mode });
            setBusy(false);
            if (res.ok) {
              toast.success(`Received ${rupees(Number(amount))}`);
              onDone?.();
            } else toast.error(res.error);
          }}
        >
          Save
        </Button>
      </div>
    </div>
  );
}
