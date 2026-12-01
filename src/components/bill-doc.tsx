import { buyerLabel, PAYMENT_MODES, type Account, type Buyer, type BuyerPayment, type ReturnRecord, type Sale, type Settings } from "@/lib/data/types";
import { saleMoney } from "@/lib/data/selectors";
import { prettyImei } from "@/lib/imei";
import { rupees } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The bill as the customer sees it. No buying prices, no GST (pre-owned phones). Renders on the server too.
 * Layout follows the shop's own: invoice value, each payment and where it was paid to, returns taken off, balance due.
 */
export function BillDoc({
  sale,
  buyer,
  settings,
  payments,
  returns,
  accounts = [],
  className,
}: {
  sale: Sale;
  buyer?: Buyer;
  settings: Settings;
  payments: BuyerPayment[];
  returns: ReturnRecord[];
  accounts?: Pick<Account, "id" | "name">[];
  className?: string;
}) {
  const money = saleMoney(sale, payments, returns);
  const pays = payments.filter((p) => p.saleId === sale.id).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const rets = returns.filter((r) => r.saleId === sale.id);
  const returnedValue = sale.total - money.value;
  const refunded = rets.reduce((s, r) => s + r.refund, 0);
  const received = pays.reduce((s, p) => s + p.amount, 0);
  const accName = (id?: string) => accounts.find((a) => a.id === id)?.name;
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const date = new Date(sale.at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const live = sale.lines.length - rets.length;

  return (
    <div className={cn("print-bill card p-6 sm:p-8", className)}>
      <div className="flex items-start justify-between gap-4 border-b border-line pb-5">
        <div>
          <div className="font-display text-2xl font-bold">{settings.shopName}</div>
          <div className="mt-1 whitespace-pre-line text-[13.5px] leading-relaxed text-ink-2">{settings.address}</div>
          {settings.phone && <div className="text-[13.5px] text-ink-2">Ph: {settings.phone}</div>}
        </div>
        <div className="text-right">
          <div className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">{rets.length ? "Revised bill" : "Bill"}</div>
          <div className="font-display text-xl font-bold">{sale.code}</div>
          <div className="text-[13px] text-ink-3">{date}</div>
        </div>
      </div>

      <div className="mt-4 grid gap-4 text-[14px] sm:grid-cols-[1fr_auto]">
        <div>
          <div className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">Bill to</div>
          {buyer ? (
            <>
              <div className="mt-0.5 font-semibold">
                {buyerLabel(buyer)}
                {buyer.kind === "b2b" && <span className="ml-2 rounded bg-brand-soft px-1.5 py-0.5 text-[11px] font-bold text-brand">B2B</span>}
              </div>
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
        <div className="space-y-0.5 text-[13px] sm:text-right">
          {sale.salesman && (
            <div>
              <span className="text-ink-3">Sold by </span>
              <b>{sale.salesman}</b>
            </div>
          )}
          <div>
            <span className="text-ink-3">Shop warranty </span>
            <b>{sale.warranty ?? "None"}</b>
          </div>
          <div>
            <span className="text-ink-3">Phones </span>
            <b>{rets.length ? `${live} of ${sale.lines.length}` : sale.lines.length}</b>
          </div>
        </div>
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
            const ret = rets.find((r) => r.phoneId === l.phoneId);
            return (
              <tr key={l.phoneId} className={cn("border-b border-line-soft align-top", ret && "bg-st-scrap-bg/30")}>
                <td className="py-2.5 pr-2 text-ink-3">{i + 1}</td>
                <td className="py-2.5">
                  <div className={cn("font-semibold", ret && "line-through opacity-60")}>{l.description}</div>
                  <div className="font-mono text-[12.5px] text-ink-3">IMEI {prettyImei(l.imei)}</div>
                  {l.addedAt && !ret && <div className="text-[12.5px] font-semibold text-brand">Added {day(l.addedAt)}</div>}
                  {ret && (
                    <div className="text-[12.5px] font-semibold text-st-scrap">
                      Returned {day(ret.at)}
                      {ret.refund > 0 ? ` · refunded ${rupees(ret.refund)}` : " · taken off the bill"}
                    </div>
                  )}
                </td>
                <td className={cn("py-2.5 text-right font-semibold", ret && "line-through opacity-60")}>{rupees(l.price)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="ml-auto mt-4 w-full max-w-[340px] space-y-1 text-[14px]">
        <Row label="Invoice value" value={rupees(sale.total)} strong={!returnedValue} />
        {returnedValue > 0 && (
          <>
            <Row label={`Less returns (${rets.length} phone${rets.length === 1 ? "" : "s"})`} value={`−${rupees(returnedValue)}`} tone="bad" />
            <Row label="Net invoice value" value={rupees(money.value)} strong />
          </>
        )}
        <div className="my-1.5 border-t border-dashed border-line" />
        {pays.length === 0 && <Row label="Received" value={rupees(0)} />}
        {pays.map((p) => (
          <Row
            key={p.id}
            label={`${PAYMENT_MODES[p.mode]}${accName(p.accountId) ? ` → ${accName(p.accountId)}` : ""}${pays.length > 1 || p.at.slice(0, 10) !== sale.at.slice(0, 10) ? ` · ${day(p.at)}` : ""}`}
            value={rupees(p.amount)}
          />
        ))}
        {refunded > 0 && <Row label="Refunded" value={`−${rupees(refunded)}`} tone="bad" />}
        {(pays.length > 1 || refunded > 0) && <Row label="Total received" value={rupees(received - refunded)} />}
        <div className="my-1.5 border-t border-line" />
        <Row label={money.due > 0 ? "Balance due" : "Fully paid"} value={money.due > 0 ? rupees(money.due) : "✓"} strong tone={money.due > 0 ? "bad" : "good"} />
      </div>

      {settings.billNote && <p className="mt-6 border-t border-line pt-4 text-[12.5px] leading-relaxed text-ink-3">{settings.billNote}</p>}
      <p className="mt-2 text-[12.5px] text-ink-3">Thank you for buying from {settings.shopName}.</p>
    </div>
  );
}

function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: "good" | "bad" }) {
  return (
    <div className={cn("flex justify-between gap-4", strong && "font-display text-[17px] font-bold", tone === "bad" && "text-st-scrap", tone === "good" && "text-st-ready")}>
      <span className={strong || tone ? "" : "text-ink-2"}>{label}</span>
      <span className="whitespace-nowrap">{value}</span>
    </div>
  );
}
