import { buyerLabel, PAYMENT_MODES, type Account, type Buyer, type BuyerPayment, type ReturnRecord, type Sale, type Settings } from "@/lib/data/types";
import { saleMoney } from "@/lib/data/selectors";
import { prettyImei } from "@/lib/imei";
import { rupees } from "@/lib/format";
import { upiLink } from "@/lib/upi";
import { QrCode } from "@/components/qr-code";
import { cn } from "@/lib/utils";

/**
 * The bill as the customer sees it. No buying prices. Renders on the server too (the bill link).
 * Layout follows the shop's own: invoice value, each payment and the account it was paid to, returns taken off,
 * balance due, and how to pay the balance (UPI QR / bank details). Everything a shop may want different is in Settings.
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
  accounts?: Pick<Account, "id" | "name" | "holder">[];
  className?: string;
}) {
  const money = saleMoney(sale, payments, returns);
  const pays = payments.filter((p) => p.saleId === sale.id).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const rets = returns.filter((r) => r.saleId === sale.id);
  const returnedValue = sale.total - money.value;
  const refunded = rets.reduce((s, r) => s + r.refund, 0);
  const received = pays.reduce((s, p) => s + p.amount, 0);
  const accountOf = (id?: string) => {
    const a = accounts.find((x) => x.id === id);
    return a ? (a.holder ? `${a.name} (${a.holder})` : a.name) : undefined;
  };
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  const date = new Date(sale.at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const live = sale.lines.length - rets.length;
  const accent = settings.accent || "#3d36d9";
  const title = settings.billTitle || "Bill";
  const upi = money.due > 0 ? upiLink(settings, money.due, `${title} ${sale.code}`) : null;
  const showPayBox = money.due > 0 && (upi || settings.bankDetails);

  return (
    <div className={cn("print-bill card overflow-hidden p-0", className)}>
      <div className="h-1.5" style={{ background: accent }} />
      <div className="p-5 sm:p-8">
        {/* shop and bill number */}
        <div className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            {settings.logo && (
              // eslint-disable-next-line @next/next/no-img-element -- a small data-URL logo; nothing for the image optimiser to do
              <img src={settings.logo} alt="" className="size-14 shrink-0 rounded-xl object-contain" />
            )}
            <div className="min-w-0">
              <div className="font-display text-[22px] font-bold leading-tight sm:text-2xl" style={{ color: accent }}>
                {settings.shopName}
              </div>
              {settings.address && <div className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-ink-2">{settings.address}</div>}
              <div className="text-[13px] text-ink-2">
                {[settings.phone && `Ph: ${settings.phone}`, settings.email].filter(Boolean).join(" · ")}
              </div>
              {settings.gstin && <div className="text-[12.5px] font-semibold text-ink-2">GSTIN {settings.gstin}</div>}
            </div>
          </div>
          <div className="sm:text-right">
            <div className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">{rets.length ? `Revised ${title.toLowerCase()}` : title}</div>
            <div className="font-display text-xl font-bold">{sale.code}</div>
            <div className="text-[13px] text-ink-3">{date}</div>
          </div>
        </div>

        {/* buyer and sale details */}
        <div className="mt-4 grid gap-3 text-[14px] sm:grid-cols-[1fr_auto]">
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
            {settings.showSalesman && sale.salesman && (
              <div>
                <span className="text-ink-3">Sold by </span>
                <b>{sale.salesman}</b>
              </div>
            )}
            {settings.showWarranty && (
              <div>
                <span className="text-ink-3">Shop warranty </span>
                <b>{sale.warranty ?? "None"}</b>
              </div>
            )}
            <div>
              <span className="text-ink-3">Phones </span>
              <b>{rets.length ? `${live} of ${sale.lines.length}` : sale.lines.length}</b>
            </div>
          </div>
        </div>

        {/* phones */}
        <table className="mt-5 w-full text-[14px]">
          <thead>
            <tr className="border-b border-line text-left text-[12px] uppercase tracking-wider text-ink-3">
              <th className="w-7 pb-2 font-semibold">#</th>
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
                  <td className="py-2.5 pr-2">
                    <div className={cn("font-semibold", ret && "line-through opacity-60")}>{l.description}</div>
                    <div className="break-all font-mono text-[12.5px] text-ink-3">IMEI {prettyImei(l.imei)}</div>
                    {l.addedAt && !ret && <div className="text-[12.5px] font-semibold text-brand">Added {day(l.addedAt)}</div>}
                    {ret && (
                      <div className="text-[12.5px] font-semibold text-st-scrap">
                        Returned {day(ret.at)}
                        {ret.refund > 0 ? ` · refunded ${rupees(ret.refund)}` : " · taken off the bill"}
                      </div>
                    )}
                  </td>
                  <td className={cn("whitespace-nowrap py-2.5 text-right font-semibold", ret && "line-through opacity-60")}>{rupees(l.price)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* money */}
        <div className="ml-auto mt-4 w-full max-w-[360px] space-y-1 text-[14px]">
          <Row label="Invoice value" value={rupees(sale.total)} strong={!returnedValue} />
          {returnedValue > 0 && (
            <>
              <Row label={`Less returns (${rets.length} phone${rets.length === 1 ? "" : "s"})`} value={`−${rupees(returnedValue)}`} tone="bad" />
              <Row label="Net invoice value" value={rupees(money.value)} strong />
            </>
          )}
          <div className="my-1.5 border-t border-dashed border-line" />
          {pays.length === 0 && <Row label="Received" value={rupees(0)} />}
          {pays.map((p) => {
            const acc = settings.showPaidTo ? accountOf(p.accountId) : undefined;
            return (
              <div key={p.id} className="flex justify-between gap-4">
                <span className="min-w-0 text-ink-2">
                  {acc ? (
                    <>
                      Paid to <b className="font-semibold text-ink">{acc}</b>
                    </>
                  ) : (
                    "Received"
                  )}
                  <span className="block text-[12px] text-ink-3">
                    {PAYMENT_MODES[p.mode]} · {day(p.at)}
                  </span>
                </span>
                <span className="whitespace-nowrap">{rupees(p.amount)}</span>
              </div>
            );
          })}
          {refunded > 0 && <Row label="Refunded" value={`−${rupees(refunded)}`} tone="bad" />}
          {(pays.length > 1 || refunded > 0) && <Row label="Total received" value={rupees(received - refunded)} />}
          <div className="my-1.5 border-t border-line" />
          <Row label={money.due > 0 ? "Balance due" : "Fully paid"} value={money.due > 0 ? rupees(money.due) : "✓"} strong tone={money.due > 0 ? "bad" : "good"} />
        </div>

        {/* how to pay the balance */}
        {showPayBox && (
          <div className="mt-5 flex flex-col gap-4 rounded-2xl border border-line bg-mist/60 p-4 sm:flex-row sm:items-center">
            {upi && <QrCode text={upi} size={124} className="mx-auto shrink-0 rounded-lg bg-white p-1 sm:mx-0" />}
            <div className="min-w-0 flex-1 text-[13.5px]">
              <div className="font-display text-[16px] font-bold">Pay the balance · {rupees(money.due)}</div>
              {upi && (
                <div className="mt-1 text-ink-2">
                  Scan with any UPI app, or pay to <b className="break-all text-ink">{settings.upiId}</b>
                  {settings.upiName ? ` (${settings.upiName})` : ""}
                </div>
              )}
              {settings.bankDetails && <div className="mt-2 whitespace-pre-line text-ink-2">{settings.bankDetails}</div>}
              {upi && (
                <a href={upi} className="no-print mt-3 inline-flex items-center rounded-xl px-4 py-2.5 text-[14px] font-semibold text-white sm:hidden" style={{ background: accent }}>
                  Pay {rupees(money.due)} by UPI
                </a>
              )}
            </div>
          </div>
        )}

        {settings.billNote && <p className="mt-6 whitespace-pre-line border-t border-line pt-4 text-[12.5px] leading-relaxed text-ink-3">{settings.billNote}</p>}
        <p className={cn("text-[12.5px] text-ink-3", settings.billNote ? "mt-2" : "mt-6 border-t border-line pt-4")}>{settings.thankYou || `Thank you for buying from ${settings.shopName}.`}</p>
      </div>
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
