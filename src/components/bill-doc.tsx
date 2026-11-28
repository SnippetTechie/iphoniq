import { buyerLabel, PAYMENT_MODES, type Buyer, type BuyerPayment, type ReturnRecord, type Sale, type Settings } from "@/lib/data/types";
import { saleMoney } from "@/lib/data/selectors";
import { prettyImei } from "@/lib/imei";
import { rupees } from "@/lib/format";
import { cn } from "@/lib/utils";

/** The bill as the customer sees it. No buying prices, no GST (pre-owned phones). Renders on the server too. */
export function BillDoc({
  sale,
  buyer,
  settings,
  payments,
  returns,
  className,
}: {
  sale: Sale;
  buyer?: Buyer;
  settings: Settings;
  payments: BuyerPayment[];
  returns: ReturnRecord[];
  className?: string;
}) {
  const money = saleMoney(sale, payments, returns);
  const pays = payments.filter((p) => p.saleId === sale.id);
  const date = new Date(sale.at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <div className={cn("print-bill rounded-[var(--radius-panel)] border border-line bg-surface p-6 sm:p-8", className)}>
      <div className="flex items-start justify-between gap-4 border-b border-line pb-5">
        <div>
          <div className="font-display text-2xl font-bold">{settings.shopName}</div>
          <div className="mt-1 whitespace-pre-line text-[13.5px] leading-relaxed text-ink-2">{settings.address}</div>
          {settings.phone && <div className="text-[13.5px] text-ink-2">Ph: {settings.phone}</div>}
        </div>
        <div className="text-right">
          <div className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">Bill</div>
          <div className="font-display text-xl font-bold">{sale.code}</div>
          <div className="text-[13px] text-ink-3">{date}</div>
        </div>
      </div>

      <div className="mt-4 text-[14px]">
        <div className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">Bill to</div>
        {buyer ? (
          <>
            <div className="mt-0.5 font-semibold">{buyerLabel(buyer)}</div>
            <div className="text-ink-2">
              {buyer.kind === "b2b" && buyer.name ? `${buyer.name} · ` : ""}
              {buyer.phone}
              {buyer.area ? ` · ${buyer.area}` : ""}
            </div>
          </>
        ) : (
          <div className="mt-0.5 font-semibold">Customer</div>
        )}
      </div>

      <table className="mt-5 w-full text-[14px]">
        <thead>
          <tr className="border-b border-line text-left text-[12px] uppercase tracking-wider text-ink-3">
            <th className="pb-2 font-semibold">#</th>
            <th className="pb-2 font-semibold">Phone</th>
            <th className="pb-2 text-right font-semibold">Amount</th>
          </tr>
        </thead>
        <tbody>
          {sale.lines.map((l, i) => {
            const back = money.returnedIds.has(l.phoneId);
            return (
              <tr key={l.phoneId} className="border-b border-line-soft align-top">
                <td className="py-2.5 pr-2 text-ink-3">{i + 1}</td>
                <td className="py-2.5">
                  <div className={cn("font-semibold", back && "line-through opacity-60")}>{l.description}</div>
                  <div className="font-mono text-[12.5px] text-ink-3">IMEI {prettyImei(l.imei)}</div>
                  {back && <div className="text-[12.5px] font-semibold text-st-scrap">Returned</div>}
                </td>
                <td className={cn("py-2.5 text-right font-semibold", back && "line-through opacity-60")}>{rupees(l.price)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="ml-auto mt-4 w-full max-w-[260px] space-y-1 text-[14px]">
        <Row label="Total" value={rupees(money.value)} strong />
        {pays.map((p) => (
          <Row key={p.id} label={`Paid · ${PAYMENT_MODES[p.mode]}`} value={rupees(p.amount)} />
        ))}
        {money.paid !== pays.reduce((s, p) => s + p.amount, 0) && <Row label="Refunded" value={`−${rupees(pays.reduce((s, p) => s + p.amount, 0) - money.paid)}`} />}
        <Row label={money.due > 0 ? "Balance due" : "Fully paid"} value={money.due > 0 ? rupees(money.due) : "✓"} strong={money.due > 0} />
      </div>

      {settings.billNote && <p className="mt-6 border-t border-line pt-4 text-[12.5px] leading-relaxed text-ink-3">{settings.billNote}</p>}
      <p className="mt-2 text-[12.5px] text-ink-3">Thank you for buying from {settings.shopName}.</p>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-4", strong && "font-display text-[17px] font-bold")}>
      <span className={strong ? "" : "text-ink-2"}>{label}</span>
      <span>{value}</span>
    </div>
  );
}
