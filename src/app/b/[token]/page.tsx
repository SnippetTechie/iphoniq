import { connection } from "next/server";
import type { Metadata } from "next";
import { getDb } from "@/server/db";
import { getSettings, salesByIds } from "@/server/repo";
import { BillDoc } from "@/components/bill-doc";
import { PrintButton } from "./print-button";
import type { Buyer, BuyerPayment, ReturnRecord } from "@/lib/data/types";

export const metadata: Metadata = { title: "Your bill", robots: { index: false, follow: false } };

/** The link a customer gets on WhatsApp. Only the bill with this exact random token is shown. */
export default async function PublicBill({ params }: PageProps<"/b/[token]">) {
  await connection();
  const { token } = await params;
  const db = await getDb();
  const ids = await db.query<{ id: string }>("select id from sales where token = $1", [token]);
  if (!ids[0]) {
    return (
      <div className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <p className="font-display text-xl font-bold">Bill not found</p>
          <p className="mt-1 text-ink-2">Ask the shop to send the link again.</p>
        </div>
      </div>
    );
  }
  const [sale] = await salesByIds(db, [ids[0].id]);
  const settings = await getSettings(db);
  const b = (await db.query<Record<string, string>>("select kind, name, company, phone, area from buyers where id=$1", [sale.buyerId]))[0];
  const buyer: Buyer | undefined = b ? { id: sale.buyerId, kind: b.kind as Buyer["kind"], name: b.name, company: b.company ?? undefined, phone: b.phone, area: b.area ?? undefined } : undefined;
  const payments: BuyerPayment[] = (
    await db.query<Record<string, unknown>>("select id, amount, mode, account_id, at from buyer_payments where sale_id=$1 order by at", [sale.id])
  ).map((p) => ({ id: String(p.id), saleId: sale.id, amount: Number(p.amount), mode: p.mode as BuyerPayment["mode"], accountId: p.account_id ? String(p.account_id) : undefined, at: new Date(String(p.at)).toISOString() }));
  // names of the accounts this bill was paid into (shown as "paid to"), nothing else about them
  const accounts = (
    await db.query<{ id: string; name: string; holder: string | null }>(
      "select id, name, holder from accounts where id in (select account_id from buyer_payments where sale_id=$1)",
      [sale.id],
    )
  ).map((a) => ({ id: a.id, name: a.name, holder: a.holder ?? undefined }));
  const returns: ReturnRecord[] = (await db.query<Record<string, unknown>>("select id, phone_id, refund, at from returns where sale_id=$1", [sale.id])).map((r) => ({
    id: String(r.id),
    saleId: sale.id,
    phoneId: String(r.phone_id),
    refund: Number(r.refund),
    reason: "",
    at: new Date(String(r.at)).toISOString(),
  }));
  return (
    <main className="mx-auto max-w-[640px] px-4 py-8 sm:py-12">
      <BillDoc sale={sale} buyer={buyer} settings={settings} payments={payments} returns={returns} accounts={accounts} className="shadow-[0_20px_60px_-30px_rgba(19,21,42,.35)]" />
      <div className="no-print mt-4 text-center">
        <PrintButton />
      </div>
    </main>
  );
}
