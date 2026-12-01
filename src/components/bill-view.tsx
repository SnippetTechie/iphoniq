"use client";

import { useState } from "react";
import { toast } from "sonner";
import { BellRing, Copy, FilePlus2, IndianRupee, MessageCircle, Printer, Share2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/data/store";
import { useUI } from "@/lib/ui-store";
import { can } from "@/lib/roles";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { PaymentSplit, draftTotal, toLines, useDefaultAccount, type DraftLine } from "@/components/payment-split";
import { BillDoc } from "@/components/bill-doc";
import { saleMoney } from "@/lib/data/selectors";
import { buyerLabel, type Buyer, type Sale, type Settings } from "@/lib/data/types";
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
  const accounts = useStore((s) => s.accounts);
  const money = saleMoney(sale, payments, returns);
  const router = useRouter();
  const closeBill = useUI((s) => s.closeBill);
  return (
    <div className="p-4 pt-14 sm:p-6 sm:pt-14">
      <div className="no-print mb-4 space-y-2">
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button onClick={() => shareOnWhatsApp(sale, buyer, settings.shopName)} className="bg-[#1f9d55] hover:bg-[#178246]">
            <MessageCircle /> WhatsApp
          </Button>
          <Button onClick={() => shareBill(sale, buyer, settings.shopName)}>
            <Share2 /> Share
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-9"
            onClick={async () => {
              await navigator.clipboard.writeText(billLink(sale)).catch(() => undefined);
              toast.success("Bill link copied");
            }}
          >
            <Copy /> Copy link
          </Button>
          <Button variant="outline" size="sm" className="h-9" onClick={() => window.print()}>
            <Printer /> Print
          </Button>
          {can(user.role, "sell") && (
            <Button
              variant="outline"
              size="sm"
              className="h-9"
              onClick={() => {
                closeBill();
                router.push(`/sell?addTo=${sale.id}`);
              }}
            >
              <FilePlus2 /> Add more phones
            </Button>
          )}
        </div>
      </div>
      <BillDoc sale={sale} buyer={buyer} settings={settings} payments={payments} returns={returns} accounts={accounts} className="rounded-2xl border border-line-soft shadow-none" />
      {money.due > 0 && can(user.role, "payments") && (
        <>
          <ReminderButton sale={sale} due={money.due} />
          <ReceivePayment sale={sale} due={money.due} />
        </>
      )}
      <p className="no-print mt-5 text-[12.5px] text-ink-3">
        Entered by {sale.by}
        {sale.salesman && sale.salesman !== sale.by && ` · sold by ${sale.salesman}`}
        {sale.overrideBy && ` · price below cost allowed by ${sale.overrideBy}`}
        {buyer && ` · ${buyerLabel(buyer)}`}
      </p>
    </div>
  );
}

/** WhatsApp text for a payment reminder. */
export function reminderText(sale: Sale, buyer: Buyer | undefined, due: number, settings: Pick<Settings, "shopName" | "upiId" | "upiName"> | null) {
  const shop = settings?.shopName || "our shop";
  const pay = settings?.upiId ? ` You can pay by UPI to ${settings.upiId}${settings.upiName ? ` (${settings.upiName})` : ""}, or scan the QR code on the bill.` : "";
  return `Hi ${buyer?.name ?? ""}, a gentle reminder from ${shop}: ${rupees(due)} is pending on bill ${sale.code}.${pay} Bill: ${billLink(sale)} Thank you!`;
}

/** Open WhatsApp with the reminder, and count it on the bill. */
export function useSendReminder() {
  const remind = useStore((s) => s.remindSale);
  const settings = useStore((s) => s.settings);
  return async (sale: Sale, buyer: Buyer | undefined, due: number) => {
    const digits = (buyer?.phone ?? "").replace(/\D/g, "");
    const to = digits.length === 10 ? `91${digits}` : digits;
    window.open(`https://wa.me/${to}?text=${encodeURIComponent(reminderText(sale, buyer, due, settings))}`, "_blank", "noopener");
    const res = await remind(sale.id);
    if (!res.ok) toast.error(res.error);
  };
}

export function ReminderButton({ sale, due }: { sale: Sale; due: number }) {
  const buyer = useStore((s) => s.buyers.find((b) => b.id === sale.buyerId));
  const send = useSendReminder();
  return (
    <div className="no-print mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-st-booked/30 bg-st-booked-bg/50 px-4 py-3">
      <div className="text-[13.5px]">
        <b className="text-st-booked">{rupees(due)} pending</b>
        <div className="text-[12.5px] text-ink-3">
          {sale.reminders ? `${sale.reminders} reminder${sale.reminders === 1 ? "" : "s"} sent · last ${new Date(sale.lastRemindedAt!).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : "No reminder sent yet"}
        </div>
      </div>
      <Button variant="outline" onClick={() => send(sale, buyer, due)}>
        <BellRing /> Send payment reminder
      </Button>
    </div>
  );
}

/** Money in on a due bill, split if needed (cash + UPI + bank…), each part into its own account. */
export function ReceivePayment({ sale, due, onDone }: { sale: Sale; due: number; onDone?: () => void }) {
  const record = useStore((s) => s.recordBuyerPayment);
  const upi = useDefaultAccount("upi");
  const [lines, setLines] = useState<DraftLine[]>([{ accountId: upi, amount: String(due) }]);
  const [busy, setBusy] = useState(false);
  const amount = draftTotal(lines);
  return (
    <div className="no-print mt-4 rounded-2xl border border-line bg-mist p-4">
      <p className="flex items-center gap-1.5 font-semibold">
        <IndianRupee className="size-4" /> Receive payment · {rupees(due)} due
      </p>
      <PaymentSplit className="mt-3" value={lines} onChange={setLines} total={due} />
      <Button
        className="mt-3 w-full"
        disabled={busy || !amount || amount > due}
        onClick={async () => {
          setBusy(true);
          const res = await record({ saleId: sale.id, payments: toLines(lines) });
          setBusy(false);
          if (res.ok) {
            toast.success(`Received ${rupees(amount)}`);
            onDone?.();
          } else toast.error(res.error);
        }}
      >
        {amount > due ? "More than what's due" : `Save · ${rupees(amount)} received`}
      </Button>
    </div>
  );
}
