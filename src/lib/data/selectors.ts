import type { BuyerPayment, Phone, Purchase, ReturnRecord, Sale, SupplierPayment } from "./types";
import { CONDITIONS, phoneTitle, STATUS } from "./types";

export type MoneyStatus = "paid" | "part" | "unpaid";

/** What a bill is worth after returns, and how much of it has come in. */
export function saleMoney(sale: Sale, payments: BuyerPayment[], returns: ReturnRecord[]) {
  const rets = returns.filter((r) => r.saleId === sale.id);
  const returnedValue = rets.reduce((s, r) => s + (sale.lines.find((l) => l.phoneId === r.phoneId)?.price ?? 0), 0);
  const refunds = rets.reduce((s, r) => s + r.refund, 0);
  const received = payments.filter((p) => p.saleId === sale.id).reduce((s, p) => s + p.amount, 0);
  const value = sale.total - returnedValue;
  const paid = received - refunds;
  const due = Math.max(0, value - paid);
  const status: MoneyStatus = due <= 0 ? "paid" : paid > 0 ? "part" : "unpaid";
  return { value, paid, due, status, returnedIds: new Set(rets.map((r) => r.phoneId)) };
}

export function purchaseMoney(p: Purchase, payments: SupplierPayment[]) {
  const paid = payments.filter((x) => x.purchaseId === p.id).reduce((s, x) => s + x.amount, 0);
  const due = Math.max(0, p.totalCost - paid);
  const status: MoneyStatus = due <= 0 ? "paid" : paid > 0 ? "part" : "unpaid";
  const overdueDays = due > 0 && p.dueDate ? Math.floor((Date.now() - Date.parse(p.dueDate)) / 86_400_000) : 0;
  return { paid, due, status, overdueDays: Math.max(0, overdueDays) };
}

/**
 * The search box. Digits match the IMEI — the end first (staff type the last 4–5 digits), then anywhere.
 * Words match brand, model, colour, status or condition ("15 pro blue sealed").
 */
export function searchPhones(phones: Phone[], raw: string) {
  const q = raw.trim().toLowerCase();
  if (!q) return phones;
  const digits = q.replace(/\s/g, "");
  if (/^\d{3,}$/.test(digits)) {
    const ends = phones.filter((p) => p.imei1.endsWith(digits) || p.imei2?.endsWith(digits));
    const has = phones.filter((p) => !ends.includes(p) && (p.imei1.includes(digits) || p.imei2?.includes(digits)));
    return [...ends, ...has];
  }
  const words = q.split(/\s+/);
  return phones.filter((p) => {
    const hay = `${phoneTitle(p)} ${p.brand} ${STATUS[p.status].label} ${p.condition ? CONDITIONS[p.condition] : ""} ${p.grade ? "grade " + p.grade.toLowerCase() : ""} ${p.location}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Midnight, n days before today. */
export const daysAgo = (n: number) => startOfDay(new Date(Date.now() - n * 86_400_000));
export const nowMs = () => Date.now();
export const startOfMonth = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), 1).getTime();

/** Every phone sold (not returned) in a time window, with profit when costs are known. */
export function soldLines(sales: Sale[], phones: Phone[], returns: ReturnRecord[], from: number, to = Infinity) {
  const byId = new Map(phones.map((p) => [p.id, p]));
  const returned = new Set(returns.map((r) => `${r.saleId}|${r.phoneId}`));
  const out: { sale: Sale; line: Sale["lines"][number]; phone?: Phone; cost: number; profit: number }[] = [];
  for (const s of sales) {
    const t = Date.parse(s.at);
    if (t < from || t >= to) continue;
    for (const line of s.lines) {
      if (returned.has(`${s.id}|${line.phoneId}`)) continue;
      const phone = byId.get(line.phoneId);
      // a returned-then-resold phone has a new cost row; the cost doesn't change, so this is still right
      const cost = phone?.cost ?? 0;
      out.push({ sale: s, line, phone, cost, profit: line.price - cost });
    }
  }
  return out;
}

export function sum<T>(list: T[], f: (x: T) => number) {
  return list.reduce((s, x) => s + f(x), 0);
}

/** Days a phone has been sitting in stock. */
export const daysInStock = (p: Phone) => Math.floor((Date.now() - Date.parse(p.addedAt)) / 86_400_000);
