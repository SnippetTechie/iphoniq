import "server-only";
import { randomBytes } from "node:crypto";
import type { Q } from "./db";
import { accountsList, one, phonesByIds, salesByIds, staffList, getSettings, type Patch } from "./repo";
import { hashPin, verifyPin } from "./pin";
import { TABLES_IN_DELETE_ORDER } from "./schema";
import { normalisePhone, phoneIssues, sellProblems, type PhoneInput } from "@/lib/data/rules";
import {
  buyerLabel,
  phoneTitle,
  type AccountKind,
  type Activity,
  type BuyerKind,
  type PaymentLine,
  type PaymentMode,
  type Role,
  type Settings,
  BILL_ACCENTS,
  type Staff,
  type SupplierKind,
} from "@/lib/data/types";
import { can } from "@/lib/roles";
import { rupees } from "@/lib/format";

/** A problem the person can fix; shown to them as-is. */
export class UserError extends Error {}

type User = Staff;

export const newId = (prefix: string) => `${prefix}-${randomBytes(6).toString("hex")}`;
const now = () => new Date().toISOString();
const MODES: PaymentMode[] = ["cash", "upi", "card", "bank"];

async function nextCode(q: Q, table: string, prefix: string) {
  const rows = await q.query<{ n: number }>(
    `select coalesce(max(nullif(substring(code from '[0-9]+$'), '')::int), 0) + 1 as n from ${table}`,
  );
  return `${prefix}-${String(rows[0].n).padStart(4, "0")}`;
}

async function log(q: Q, u: User | null, kind: Activity["kind"], text: string) {
  const id = newId("ac");
  await q.query("insert into activity (id, at, kind, text, by_name) values ($1,$2,$3,$4,$5)", [id, now(), kind, text, u?.name ?? null]);
  return id;
}

async function phoneEvent(q: Q, u: User | null, phoneId: string, kind: string, text: string, at = now()) {
  await q.query("insert into phone_events (phone_id, at, kind, text, by_name) values ($1,$2,$3,$4,$5)", [phoneId, at, kind, text, u?.name ?? null]);
}

async function activityPatch(q: Q, ids: string[]) {
  return (await Promise.all(ids.map((id) => one.activity(q, id)))).flat();
}

/* ------------------------------------------------------------------ */
/* Money accounts                                                      */
/* ------------------------------------------------------------------ */

/** The shop always has somewhere to put money. Created on first start; the owner renames them or adds partners'. */
export async function ensureAccounts(q: Q) {
  const n = await q.query<{ n: number }>("select count(*)::int as n from accounts");
  if (Number(n[0].n) > 0) return;
  for (const [id, name, kind] of [
    ["acc-cash", "Cash counter", "cash"],
    ["acc-bank", "Shop bank", "bank"],
    ["acc-upi", "Shop UPI", "upi"],
  ])
    await q.query("insert into accounts (id, name, kind) values ($1,$2,$3) on conflict (id) do nothing", [id, name, kind]);
}

const kindForMode = (m?: PaymentMode): AccountKind => (m === "upi" ? "upi" : m === "bank" || m === "card" ? "bank" : "cash");

/**
 * Payment lines -> rows to save. Each line names an account; the payment mode follows the account (cash/bank/UPI).
 * Older callers send one amount + mode: that goes to the first account of that kind.
 */
async function moneyLines(q: Q, lines: PaymentLine[] | undefined, legacy?: { amount?: number; mode?: PaymentMode }) {
  const accounts = await accountsList(q);
  const active = accounts.filter((a) => a.active);
  const list =
    lines ??
    (Math.round(Number(legacy?.amount) || 0) > 0
      ? [{ accountId: (active.find((a) => a.kind === kindForMode(legacy?.mode)) ?? active[0])?.id ?? "", amount: Number(legacy!.amount) }]
      : []);
  const out: { accountId: string; amount: number; mode: PaymentMode; name: string }[] = [];
  for (const l of list) {
    const amount = Math.round(Number(l.amount) || 0);
    if (amount === 0) continue;
    if (amount < 0) throw new UserError("Payment amounts can't be negative");
    const acc = accounts.find((a) => a.id === l.accountId);
    if (!acc) throw new UserError("Pick which account the money went to");
    if (!acc.active) throw new UserError(`${acc.name} is switched off. Pick another account`);
    out.push({ accountId: acc.id, amount, mode: legacy?.mode === "card" && acc.kind === "bank" ? "card" : acc.kind, name: acc.name });
  }
  return out;
}
const sumOf = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);

export async function saveAccount(
  q: Q,
  u: User,
  a: { id?: string; name: string; kind: AccountKind; holder?: string; opening?: number; active: boolean },
): Promise<Patch & { accountId: string }> {
  const name = a.name?.trim().slice(0, 40);
  if (!name) throw new UserError("Account name is missing");
  if (!["cash", "bank", "upi"].includes(a.kind)) throw new UserError("Pick cash, bank or UPI");
  const holder = a.holder?.trim().slice(0, 40) || null;
  const same = await q.query<{ id: string }>("select id from accounts where lower(name)=lower($1) and coalesce(lower(holder),'')=coalesce(lower($2),'') and id <> coalesce($3,'')", [name, holder, a.id ?? null]);
  if (same.length) throw new UserError(`There's already an account called ${name}${holder ? ` (${holder})` : ""}`);
  // the opening balance is the owner's to set; anyone else keeps what's there (0 for a new account)
  const owner = u.role === "owner";
  let id = a.id;
  if (id) {
    const old = (await q.query<{ opening: number }>("select opening from accounts where id=$1", [id]))[0];
    if (!old) throw new UserError("That account no longer exists");
    const opening = owner ? Math.round(Number(a.opening) || 0) : Number(old.opening);
    await q.query("update accounts set name=$2, kind=$3, holder=$4, opening=$5, active=$6 where id=$1", [id, name, a.kind, holder, opening, a.active]);
  } else {
    id = newId("acc");
    await q.query("insert into accounts (id, name, kind, holder, opening, active) values ($1,$2,$3,$4,$5,true)", [id, name, a.kind, holder, owner ? Math.round(Number(a.opening) || 0) : 0]);
  }
  const left = await q.query("select 1 from accounts where active");
  if (!left.length) throw new UserError("Keep at least one account switched on");
  const l = await log(q, u, "account", `${a.id ? "Updated" : "Added"} account ${name}${holder ? ` (${holder})` : ""}`);
  return { accountId: id, accounts: await accountsList(q), activity: await activityPatch(q, [l]) };
}

export async function saveExpense(q: Q, u: User, e: { id?: string; at?: string; category: string; amount: number; accountId: string; note?: string }): Promise<Patch> {
  const amount = Math.round(Number(e.amount) || 0);
  if (!(amount > 0)) throw new UserError("Enter the amount");
  if (!e.category?.trim()) throw new UserError("Pick what it was for");
  const [line] = await moneyLines(q, [{ accountId: e.accountId, amount }]);
  const at = e.at ? new Date(e.at).toISOString() : now();
  const id = e.id ?? newId("ex");
  if (e.id) {
    const r = await q.query("update expenses set at=$2, category=$3, amount=$4, account_id=$5, note=$6 where id=$1 returning id", [id, at, e.category.trim(), amount, line.accountId, e.note?.trim() || null]);
    if (!r.length) throw new UserError("That expense no longer exists");
  } else
    await q.query("insert into expenses (id, at, category, amount, account_id, note, by_name) values ($1,$2,$3,$4,$5,$6,$7)", [id, at, e.category.trim(), amount, line.accountId, e.note?.trim() || null, u.name]);
  const l = await log(q, u, "expense", `${e.id ? "Changed" : "Spent"} ${rupees(amount)} on ${e.category.trim()} from ${line.name}`);
  return { expenses: await one.expense(q, id), activity: await activityPatch(q, [l]) };
}

export async function deleteExpense(q: Q, u: User, input: { id: string }): Promise<Patch & { deletedExpense: string }> {
  const [e] = await one.expense(q, input.id);
  if (!e) throw new UserError("That expense no longer exists");
  await q.query("delete from expenses where id=$1", [e.id]);
  const l = await log(q, u, "expense", `Removed expense ${rupees(e.amount)} (${e.category})`);
  return { deletedExpense: e.id, activity: await activityPatch(q, [l]) };
}

/* ------------------------------------------------------------------ */
/* Suppliers & buyers                                                  */
/* ------------------------------------------------------------------ */

export type SupplierInput = {
  id?: string;
  name: string;
  kind: SupplierKind;
  contactPerson?: string;
  phone?: string;
  city?: string;
  idType?: string;
  idNumber?: string;
  notes?: string;
};

function checkSupplier(s: SupplierInput) {
  if (!s.name?.trim()) throw new UserError("Supplier name is missing");
  if (!["dealer", "market", "walk_in"].includes(s.kind)) throw new UserError("Pick the supplier type");
  if (s.kind === "walk_in") {
    if (!s.idType || !s.idNumber?.trim()) throw new UserError("For a walk-in seller, record an ID (Aadhaar, PAN, DL…) for the police register");
  }
}

async function upsertSupplier(q: Q, s: SupplierInput) {
  checkSupplier(s);
  const vals = [s.name.trim(), s.kind, s.contactPerson?.trim() || null, s.phone?.trim() || null, s.city?.trim() || null, s.idType || null, s.idNumber?.trim() || null, s.notes?.trim() || null];
  if (s.id) {
    const res = await q.query("update suppliers set name=$2, kind=$3, contact_person=$4, phone=$5, city=$6, id_type=$7, id_number=$8, notes=$9 where id=$1 returning id", [s.id, ...vals]);
    if (!res.length) throw new UserError("That supplier no longer exists");
    return s.id;
  }
  const id = newId("su");
  await q.query("insert into suppliers (id, name, kind, contact_person, phone, city, id_type, id_number, notes) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [id, ...vals]);
  return id;
}

export async function saveSupplier(q: Q, u: User, s: SupplierInput): Promise<Patch> {
  const id = await upsertSupplier(q, s);
  const a = await log(q, u, "supplier", `${s.id ? "Updated" : "Added"} supplier ${s.name.trim()}`);
  return { suppliers: await one.supplier(q, id), activity: await activityPatch(q, [a]) };
}

export type BuyerInput = { id?: string; kind: BuyerKind; name: string; company?: string; phone: string; area?: string; notes?: string };

async function upsertBuyer(q: Q, b: BuyerInput) {
  if (b.kind !== "b2b" && b.kind !== "b2c") throw new UserError("Pick B2B or B2C");
  if (b.kind === "b2b" && !b.company?.trim()) throw new UserError("Company name is missing");
  if (!b.name?.trim()) throw new UserError(b.kind === "b2b" ? "Contact person is missing" : "Customer name is missing");
  const phone = b.phone?.replace(/[^\d+]/g, "") ?? "";
  if (phone.replace(/\D/g, "").length < 10) throw new UserError("Enter a 10-digit mobile number");
  const vals = [b.kind, b.name.trim(), b.kind === "b2b" ? b.company!.trim() : null, phone, b.area?.trim() || null, b.notes?.trim() || null];
  if (b.id) {
    const res = await q.query("update buyers set kind=$2, name=$3, company=$4, phone=$5, area=$6, notes=$7 where id=$1 returning id", [b.id, ...vals]);
    if (!res.length) throw new UserError("That buyer no longer exists");
    return b.id;
  }
  const id = newId("by");
  await q.query("insert into buyers (id, kind, name, company, phone, area, notes) values ($1,$2,$3,$4,$5,$6,$7)", [id, ...vals]);
  return id;
}

export async function saveBuyer(q: Q, u: User, b: BuyerInput): Promise<Patch> {
  const id = await upsertBuyer(q, b);
  const a = await log(q, u, "buyer", `${b.id ? "Updated" : "Added"} buyer ${buyerLabel({ kind: b.kind, name: b.name, company: b.company })}`);
  return { buyers: await one.buyer(q, id), activity: await activityPatch(q, [a]) };
}

/* ------------------------------------------------------------------ */
/* Inward                                                              */
/* ------------------------------------------------------------------ */

async function assertImeisFree(q: Q, phones: PhoneInput[], exceptId?: string) {
  const seen = new Map<string, number>();
  phones.forEach((p, i) => {
    for (const imei of [p.imei1, p.imei2].filter(Boolean) as string[]) {
      if (seen.has(imei)) throw new UserError(`IMEI ${imei} is entered twice (rows ${seen.get(imei)! + 1} and ${i + 1})`);
      seen.set(imei, i);
    }
  });
  const all = [...seen.keys()];
  if (!all.length) return;
  const clash = await q.query<{ imei1: string; imei2: string | null; id: string }>(
    "select id, imei1, imei2 from phones where (imei1 = any($1) or imei2 = any($1)) and id <> $2",
    [all, exceptId ?? ""],
  );
  if (clash.length) {
    const hit = all.find((i) => clash.some((c) => c.imei1 === i || c.imei2 === i));
    throw new UserError(`IMEI ${hit} is already in the system. The same phone can't be added twice.`);
  }
}

export type PurchaseInput = {
  supplier: SupplierInput; // id set = existing supplier
  billNo?: string;
  date?: string;
  dueDays?: number;
  paidNow?: number;
  paidMode?: PaymentMode;
  /** paid to the supplier now, split across accounts */
  payments?: PaymentLine[];
  note?: string;
  phones: PhoneInput[];
};

/**
 * `allowIncomplete` (Excel import only): phones with details still missing come in marked as such and can't be sold
 * until they're filled in. Adding stock by hand always needs a complete phone.
 */
export async function addPurchase(
  q: Q,
  u: User,
  input: PurchaseInput,
  opts: { quietPhones?: boolean; allowIncomplete?: boolean } = {},
): Promise<Patch & { purchaseCode: string }> {
  if (!input.phones?.length) throw new UserError("Add at least one phone");
  const phones = input.phones.map(normalisePhone);
  const missing = phones.map((p, i) => {
    const { hard, missing, short } = phoneIssues(p);
    const probs = opts.allowIncomplete ? hard : [...hard, ...missing];
    if (probs.length) throw new UserError(`${input.phones.length > 1 ? `Phone ${i + 1}: ` : ""}${probs[0]}`);
    return short;
  });
  await assertImeisFree(q, phones);

  const supplierId = input.supplier.id && !input.supplier.name ? input.supplier.id : await upsertSupplier(q, input.supplier);
  const supplier = (await one.supplier(q, supplierId))[0];
  if (!supplier) throw new UserError("Pick a supplier");

  const date = input.date ? new Date(input.date).toISOString() : now();
  const total = phones.reduce((s, p) => s + p.cost, 0);
  const pid = newId("pu");
  const code = await nextCode(q, "purchases", "P");
  if (input.dueDays && (input.dueDays < 0 || input.dueDays > 366)) throw new UserError("Pay-within can be at most 12 months");
  const due = input.dueDays ? new Date(Date.parse(date) + input.dueDays * 86_400_000).toISOString() : null;
  await q.query(
    "insert into purchases (id, code, supplier_id, date, bill_no, total_cost, count, due_date, note, by_name) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
    [pid, code, supplierId, date, input.billNo?.trim() || null, total, phones.length, due, input.note?.trim() || null, u.name],
  );

  const ids: string[] = [];
  for (const [i, p] of phones.entries()) {
    const id = newId("ph");
    ids.push(id);
    await q.query(
      `insert into phones (id, imei1, imei2, purchase_id, brand, model, storage, ram, colour, status, contents, grade, condition, condition_note,
        battery, activated_on, warranty_until, lock_off, blacklist_checked, cost, price, stage, location, added_at, updated_at, missing, min_price)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,'in_stock',$22,$23,$23,$24,$25)`,
      [id, p.imei1, p.imei2 ?? null, pid, p.brand, p.model, p.storage, p.ram ?? null, p.colour, p.status, p.contents, p.grade ?? null,
        p.condition ?? null, p.conditionNote ?? null, p.battery ?? null, p.activatedOn ?? null, p.warrantyUntil ?? null, p.lockOff,
        p.blacklistChecked, p.cost, p.price, p.location, date, missing[i], p.minPrice ?? null],
    );
    if (!opts.quietPhones) await phoneEvent(q, u, id, "added", `Added from ${supplier.name} (${code})`, date);
  }

  const pays = [];
  const lines = await moneyLines(q, input.payments, { amount: input.paidNow, mode: MODES.includes(input.paidMode!) ? input.paidMode : "cash" });
  const paid = sumOf(lines);
  if (paid > total) throw new UserError(`Paid now (${rupees(paid)}) is more than the purchase total (${rupees(total)})`);
  for (const l of lines) {
    const spid = newId("sp");
    await q.query("insert into supplier_payments (id, purchase_id, amount, mode, account_id, at, by_name) values ($1,$2,$3,$4,$5,$6,$7)", [
      spid, pid, l.amount, l.mode, l.accountId, date, u.name,
    ]);
    pays.push(...(await one.supplierPayment(q, spid)));
  }
  const a = await log(q, u, "stock", `Added ${phones.length} phone${phones.length === 1 ? "" : "s"} from ${supplier.name} (${code})`);
  return {
    purchaseCode: code,
    phones: await phonesByIds(q, ids),
    purchases: await one.purchase(q, pid),
    suppliers: [supplier],
    supplierPayments: pays,
    activity: await activityPatch(q, [a]),
  };
}

export async function updatePhone(q: Q, u: User, input: PhoneInput & { id: string }): Promise<Patch> {
  const before = (await phonesByIds(q, [input.id]))[0];
  if (!before) throw new UserError("That phone no longer exists");
  const p = normalisePhone(input);
  if (before.stage === "sold" && (p.imei1 !== before.imei1 || p.cost !== before.cost)) throw new UserError("A sold phone's IMEI and buying price can't be changed");
  // details can be filled in a bit at a time; the phone stays unsellable until nothing is missing
  const { hard, short: missing } = phoneIssues(p);
  if (hard.length) throw new UserError(hard[0]);
  await assertImeisFree(q, [p], before.id);
  await q.query(
    `update phones set imei1=$2, imei2=$3, brand=$4, model=$5, storage=$6, ram=$7, colour=$8, status=$9, contents=$10, grade=$11, condition=$12,
      condition_note=$13, battery=$14, activated_on=$15, warranty_until=$16, lock_off=$17, blacklist_checked=$18, cost=$19, price=$20, location=$21, updated_at=$22, missing=$23, min_price=$24
     where id=$1`,
    [before.id, p.imei1, p.imei2 ?? null, p.brand, p.model, p.storage, p.ram ?? null, p.colour, p.status, p.contents, p.grade ?? null, p.condition ?? null,
      p.conditionNote ?? null, p.battery ?? null, p.activatedOn ?? null, p.warrantyUntil ?? null, p.lockOff, p.blacklistChecked, p.cost, p.price, p.location, now(), missing, p.minPrice ?? null],
  );
  // history in words, never with the buying price (staff can read history)
  const changes: string[] = [];
  if (before.price !== p.price) changes.push(`selling price ${rupees(before.price)} → ${rupees(p.price)}`);
  if (before.minPrice !== p.minPrice) changes.push(p.minPrice ? `lowest price ${rupees(p.minPrice)}` : "lowest price removed");
  if (before.cost !== p.cost) changes.push("buying price changed");
  if (before.location !== p.location) changes.push(`moved to ${p.location}`);
  if (before.grade !== p.grade || before.condition !== p.condition || before.conditionNote !== p.conditionNote || before.battery !== p.battery) changes.push("condition updated");
  if (before.status !== p.status) changes.push("status changed");
  if (!before.lockOff && p.lockOff) changes.push("lock removed ✓");
  if (!before.blacklistChecked && p.blacklistChecked) changes.push("blacklist checked ✓");
  if (before.imei1 !== p.imei1 || before.imei2 !== p.imei2) changes.push("IMEI corrected");
  if (before.missing.length && !missing.length) changes.push("all details filled in ✓");
  if (!changes.length) changes.push("details edited");
  const text = changes.join(", ");
  await phoneEvent(q, u, before.id, before.price !== p.price ? "price" : "edited", text[0].toUpperCase() + text.slice(1));
  const a = await log(q, u, "edit", `${phoneTitle(p)} …${p.imei1.slice(-5)}: ${text}`);
  return { phones: await phonesByIds(q, [before.id]), activity: await activityPatch(q, [a]) };
}

/* ------------------------------------------------------------------ */
/* Outward                                                             */
/* ------------------------------------------------------------------ */

export type SellInput = {
  buyer: BuyerInput; // id set and no name = existing buyer
  lines: { phoneId: string; price: number }[];
  /** paid now, split across accounts (e.g. ₹20,000 UPI + ₹50,000 bank) */
  payments?: PaymentLine[];
  /** older single payment (kept for the sample data and tests) */
  paidNow?: number;
  mode?: PaymentMode;
  salesmanId?: string; // who made the sale; defaults to the person logged in
  warranty?: string; // shop warranty printed on the bill
  note?: string;
  allowBelowCost?: boolean;
};

/** What has come in on a bill so far, after returns and refunds. */
async function billMoney(q: Q, saleId: string, total: number) {
  const [{ paid }] = await q.query<{ paid: number }>("select coalesce(sum(amount),0)::int as paid from buyer_payments where sale_id=$1", [saleId]);
  const [{ back }] = await q.query<{ back: number }>(
    "select coalesce(sum(si.price),0)::int as back from returns r join sale_items si on si.sale_id=r.sale_id and si.phone_id=r.phone_id where r.sale_id=$1",
    [saleId],
  );
  const [{ refunds }] = await q.query<{ refunds: number }>("select coalesce(sum(refund),0)::int as refunds from returns where sale_id=$1", [saleId]);
  const value = total - Number(back);
  const netPaid = Number(paid) - Number(refunds);
  return { value, netPaid, due: value - netPaid };
}

/** Lock the phones, check each can be sold at its price by this person. Rounds prices in place. */
async function checkLines(q: Q, u: User, input: { lines: { phoneId: string; price: number }[]; allowBelowCost?: boolean }) {
  if (!input.lines?.length) throw new UserError("Add at least one phone to the bill");
  const ids = input.lines.map((l) => l.phoneId);
  if (new Set(ids).size !== ids.length) throw new UserError("The same phone is on the bill twice");
  // lock the rows so two people can't sell the same phone at once
  await q.query("select id from phones where id = any($1) for update", [ids]);
  const phones = await phonesByIds(q, ids);
  if (phones.length !== ids.length) throw new UserError("One of these phones no longer exists");

  let override = false;
  const setsPrices = can(u.role, "editPhone");
  for (const l of input.lines) {
    const p = phones.find((x) => x.id === l.phoneId)!;
    const tag = `${phoneTitle(p)} (…${p.imei1.slice(-5)})`;
    const problem = sellProblems(p)[0];
    if (problem) throw new UserError(`${tag}: ${problem}`);
    const price = Math.round(Number(l.price));
    if (!(price > 0)) throw new UserError(`${tag}: enter the selling price`);
    // staff can bargain only down to the lowest price the owner set (or not at all)
    if (!setsPrices && price < (p.minPrice ?? p.price)) throw new UserError(`${tag}: the lowest price for this phone is ${rupees(p.minPrice ?? p.price)}`);
    if (price < p.cost) {
      if (input.allowBelowCost && can(u.role, "belowCost")) override = true;
      else throw new UserError(`${tag}: this price is too low for this phone. Ask the owner.`);
    }
    l.price = price;
  }
  return { ids, phones, override };
}

export async function sell(q: Q, u: User, input: SellInput): Promise<Patch & { saleId: string; code: string }> {
  const { ids, phones, override } = await checkLines(q, u, input);

  const buyerId = input.buyer.id && !input.buyer.name ? input.buyer.id : await upsertBuyer(q, input.buyer);
  const buyer = (await one.buyer(q, buyerId))[0];
  if (!buyer) throw new UserError("Pick the buyer");

  let salesman = u.name;
  if (input.salesmanId) {
    const s = (await staffList(q)).find((x) => x.id === input.salesmanId && x.active);
    if (!s) throw new UserError("Pick who made the sale");
    salesman = s.name;
  }

  const settings = await getSettings(q);
  const total = input.lines.reduce((s, l) => s + l.price, 0);
  const lines = await moneyLines(q, input.payments, { amount: input.paidNow, mode: MODES.includes(input.mode!) ? input.mode : "cash" });
  const paid = sumOf(lines);
  if (paid > total) throw new UserError(`Paid now (${rupees(paid)}) is more than the bill (${rupees(total)})`);

  const id = newId("sa");
  const code = await nextCode(q, "sales", settings.billPrefix || "IQ");
  const token = randomBytes(12).toString("base64url");
  const at = now();
  const warranty = input.warranty?.trim() && input.warranty !== "No warranty" ? input.warranty.trim().slice(0, 40) : null;
  await q.query(
    "insert into sales (id, code, buyer_id, at, total, token, note, by_name, override_by, salesman, warranty) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
    [id, code, buyerId, at, total, token, input.note?.trim() || null, u.name, override ? u.name : null, salesman, warranty],
  );
  for (const l of input.lines) {
    const p = phones.find((x) => x.id === l.phoneId)!;
    await q.query("insert into sale_items (sale_id, phone_id, price, imei, description) values ($1,$2,$3,$4,$5)", [id, p.id, l.price, p.imei1, phoneTitle(p)]);
    await q.query("update phones set stage='sold', sale_id=$2, sold_price=$3, updated_at=$4 where id=$1", [p.id, id, l.price, at]);
    await phoneEvent(q, u, p.id, "sold", `Sold to ${buyerLabel(buyer)} for ${rupees(l.price)} (${code})`, at);
  }
  const pays = [];
  for (const l of lines) {
    const bp = newId("bp");
    await q.query("insert into buyer_payments (id, sale_id, amount, mode, account_id, at, by_name) values ($1,$2,$3,$4,$5,$6,$7)", [bp, id, l.amount, l.mode, l.accountId, at, u.name]);
    pays.push(...(await one.buyerPayment(q, bp)));
  }
  const a = await log(q, u, "sale", `Sold ${phones.length} phone${phones.length === 1 ? "" : "s"} to ${buyerLabel(buyer)} for ${rupees(total)} (${code})${override ? " — below cost, allowed by owner" : ""}`);
  return { saleId: id, code, sales: await salesByIds(q, [id]), phones: await phonesByIds(q, ids), buyers: [buyer], buyerPayments: pays, activity: await activityPatch(q, [a]) };
}

/** A dealer takes more phones on the same bill later: add them, raise the bill total, optionally take money now. */
export async function addToSale(
  q: Q,
  u: User,
  input: { saleId: string; lines: { phoneId: string; price: number }[]; payments?: PaymentLine[]; allowBelowCost?: boolean },
): Promise<Patch & { saleId: string; code: string }> {
  await q.query("select id from sales where id=$1 for update", [input.saleId]);
  const sale = (await salesByIds(q, [input.saleId]))[0];
  if (!sale) throw new UserError("That bill no longer exists");
  const { ids, phones, override } = await checkLines(q, u, input);
  const before = await q.query<{ phone_id: string }>("select phone_id from sale_items where sale_id=$1 and phone_id = any($2)", [sale.id, ids]);
  if (before.length) {
    const p = phones.find((x) => x.id === before[0].phone_id)!;
    throw new UserError(`${phoneTitle(p)} (…${p.imei1.slice(-5)}) was on this bill before and came back. Make a new bill for it.`);
  }
  const buyer = (await one.buyer(q, sale.buyerId))[0];
  const added = input.lines.reduce((s, l) => s + l.price, 0);
  const lines = await moneyLines(q, input.payments);
  const paid = sumOf(lines);
  const { due } = await billMoney(q, sale.id, sale.total);
  if (paid > due + added) throw new UserError(`Paid now (${rupees(paid)}) is more than what's due (${rupees(due + added)})`);

  const at = now();
  await q.query("update sales set total = total + $2 where id=$1", [sale.id, added]);
  if (override) await q.query("update sales set override_by = $2 where id=$1", [sale.id, u.name]);
  for (const l of input.lines) {
    const p = phones.find((x) => x.id === l.phoneId)!;
    await q.query("insert into sale_items (sale_id, phone_id, price, imei, description, added_at, added_by) values ($1,$2,$3,$4,$5,$6,$7)", [
      sale.id, p.id, l.price, p.imei1, phoneTitle(p), at, u.name,
    ]);
    await q.query("update phones set stage='sold', sale_id=$2, sold_price=$3, updated_at=$4 where id=$1", [p.id, sale.id, l.price, at]);
    await phoneEvent(q, u, p.id, "sold", `Added to ${sale.code} for ${buyer ? buyerLabel(buyer) : "the buyer"} at ${rupees(l.price)}`, at);
  }
  const pays = [];
  for (const l of lines) {
    const bp = newId("bp");
    await q.query("insert into buyer_payments (id, sale_id, amount, mode, account_id, at, by_name) values ($1,$2,$3,$4,$5,$6,$7)", [bp, sale.id, l.amount, l.mode, l.accountId, at, u.name]);
    pays.push(...(await one.buyerPayment(q, bp)));
  }
  const a = await log(q, u, "sale", `Added ${phones.length} phone${phones.length === 1 ? "" : "s"} (${rupees(added)}) to ${sale.code}${buyer ? ` for ${buyerLabel(buyer)}` : ""}${override ? " — below cost, allowed by owner" : ""}`);
  return { saleId: sale.id, code: sale.code, sales: await salesByIds(q, [sale.id]), phones: await phonesByIds(q, ids), buyerPayments: pays, activity: await activityPatch(q, [a]) };
}

/** Money coming in on a bill, in one or more parts (cash + UPI + bank…). */
export async function recordBuyerPayment(
  q: Q,
  u: User,
  input: { saleId: string; payments?: PaymentLine[]; amount?: number; mode?: PaymentMode; note?: string },
): Promise<Patch> {
  const sale = (await salesByIds(q, [input.saleId]))[0];
  if (!sale) throw new UserError("That bill no longer exists");
  const lines = await moneyLines(q, input.payments, { amount: input.amount, mode: MODES.includes(input.mode!) ? input.mode : "cash" });
  const amount = sumOf(lines);
  if (!(amount > 0)) throw new UserError("Enter the amount received");
  const { due } = await billMoney(q, sale.id, sale.total);
  if (amount > due) throw new UserError(`Only ${rupees(due)} is due on ${sale.code}`);
  const ids: string[] = [];
  for (const l of lines) {
    const id = newId("bp");
    ids.push(id);
    await q.query("insert into buyer_payments (id, sale_id, amount, mode, account_id, at, note, by_name) values ($1,$2,$3,$4,$5,$6,$7,$8)", [
      id, sale.id, l.amount, l.mode, l.accountId, now(), input.note?.trim() || null, u.name,
    ]);
  }
  const a = await log(q, u, "payment", `Received ${rupees(amount)} for ${sale.code} (${lines.map((l) => `${rupees(l.amount)} ${l.name}`).join(" + ")})`);
  return { buyerPayments: (await Promise.all(ids.map((id) => one.buyerPayment(q, id)))).flat(), activity: await activityPatch(q, [a]) };
}

/** Money going out to a supplier, in one or more parts. */
export async function paySupplier(
  q: Q,
  u: User,
  input: { purchaseId: string; payments?: PaymentLine[]; amount?: number; mode?: PaymentMode; note?: string },
): Promise<Patch> {
  const pur = (await one.purchase(q, input.purchaseId))[0];
  if (!pur) throw new UserError("That purchase no longer exists");
  const lines = await moneyLines(q, input.payments, { amount: input.amount, mode: MODES.includes(input.mode!) ? input.mode : "cash" });
  const amount = sumOf(lines);
  if (!(amount > 0)) throw new UserError("Enter the amount paid");
  const [{ paid }] = await q.query<{ paid: number }>("select coalesce(sum(amount),0)::int as paid from supplier_payments where purchase_id=$1", [pur.id]);
  const due = pur.totalCost - Number(paid);
  if (amount > due) throw new UserError(`Only ${rupees(due)} is due on ${pur.code}`);
  const ids: string[] = [];
  for (const l of lines) {
    const id = newId("sp");
    ids.push(id);
    await q.query("insert into supplier_payments (id, purchase_id, amount, mode, account_id, at, note, by_name) values ($1,$2,$3,$4,$5,$6,$7,$8)", [
      id, pur.id, l.amount, l.mode, l.accountId, now(), input.note?.trim() || null, u.name,
    ]);
  }
  const sup = (await one.supplier(q, pur.supplierId))[0];
  const a = await log(q, u, "payment", `Paid ${rupees(amount)} to ${sup?.name ?? "supplier"} for ${pur.code} (${lines.map((l) => `${rupees(l.amount)} from ${l.name}`).join(" + ")})`);
  return { supplierPayments: (await Promise.all(ids.map((id) => one.supplierPayment(q, id)))).flat(), activity: await activityPatch(q, [a]) };
}

/** How much can be refunded if this phone comes back: only what was overpaid once the bill drops by its price. */
export async function maxRefund(q: Q, phoneId: string) {
  const p = (await phonesByIds(q, [phoneId]))[0];
  if (!p?.saleId) return 0;
  const sale = (await salesByIds(q, [p.saleId]))[0];
  const { value, netPaid } = await billMoney(q, sale.id, sale.total);
  return Math.max(0, Math.min(p.soldPrice ?? 0, netPaid - (value - (p.soldPrice ?? 0))));
}

export async function recordReturn(q: Q, u: User, input: { phoneId: string; reason: string; refund: number; accountId?: string }): Promise<Patch> {
  await q.query("select id from phones where id=$1 for update", [input.phoneId]);
  const p = (await phonesByIds(q, [input.phoneId]))[0];
  if (!p || p.stage !== "sold" || !p.saleId) throw new UserError("Only a sold phone can be returned");
  if (!input.reason?.trim()) throw new UserError("Write the reason for the return");
  const refund = Math.round(Number(input.refund) || 0);
  const most = await maxRefund(q, p.id);
  if (refund < 0 || refund > most)
    throw new UserError(most === 0 ? "Nothing to refund: the buyer hasn't paid more than the bill is worth without this phone" : `Refund can be at most ${rupees(most)} (what the buyer overpaid once this phone is off the bill)`);
  let accountId: string | null = null;
  if (refund > 0) {
    const fallback = (await accountsList(q)).find((a) => a.active && a.kind === "cash")?.id;
    const [line] = await moneyLines(q, [{ accountId: input.accountId ?? fallback ?? "", amount: refund }]);
    accountId = line.accountId;
  }
  const id = newId("rt");
  const at = now();
  await q.query("insert into returns (id, sale_id, phone_id, reason, refund, account_id, at, by_name) values ($1,$2,$3,$4,$5,$6,$7,$8)", [
    id, p.saleId, p.id, input.reason.trim(), refund, accountId, at, u.name,
  ]);
  await q.query("update phones set stage='in_stock', sale_id=null, sold_price=null, updated_at=$2 where id=$1", [p.id, at]);
  const sale = (await salesByIds(q, [p.saleId]))[0];
  await phoneEvent(q, u, p.id, "returned", `Returned from ${sale.code}: ${input.reason.trim()} (refund ${rupees(refund)})`, at);
  const a = await log(q, u, "return", `${phoneTitle(p)} returned from ${sale.code}, refund ${rupees(refund)}`);
  return { returns: await one.ret(q, id), phones: await phonesByIds(q, [p.id]), activity: await activityPatch(q, [a]) };
}

/** Note that a payment reminder was sent for a bill (the WhatsApp message itself is opened on the phone). */
export async function remindSale(q: Q, u: User, input: { saleId: string }): Promise<Patch> {
  const r = await q.query("update sales set reminders = reminders + 1, last_reminded_at = $2 where id=$1 returning code", [input.saleId, now()]);
  if (!r.length) throw new UserError("That bill no longer exists");
  return { sales: await salesByIds(q, [input.saleId]) };
}

/* ------------------------------------------------------------------ */
/* Owner                                                               */
/* ------------------------------------------------------------------ */

export const MAX_PIN_TRIES = 5;
export const PIN_LOCK_MINUTES = 15;

/**
 * Check a login PIN. 5 wrong in a row locks that login for 15 minutes (a new PIN from the owner unlocks it).
 * Every try is counted in one statement before the PIN is looked at, so many guesses sent at once can't share a count.
 */
export async function checkPin(q: Q, staffId: string, pin: string, at = Date.now()): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const nowIso = new Date(at).toISOString();
  const locked = (until: Date | string) =>
    ({ ok: false as const, error: `Too many wrong PINs. Try again in ${Math.max(1, Math.ceil((new Date(until).getTime() - at) / 60_000))} min, or ask the owner to set a new PIN.` });
  // a lock that has run out starts the count again
  await q.query("update staff set failed_logins=0, locked_until=null where id=$1 and locked_until is not null and locked_until <= $2", [staffId, nowIso]);
  const rows = await q.query<{ id: string; pin_hash: string; tries: number }>(
    "update staff set failed_logins = failed_logins + 1 where id=$1 and active and locked_until is null returning id, pin_hash, failed_logins as tries",
    [staffId],
  );
  const s = rows[0];
  if (!s) {
    const st = (await q.query<{ locked_until: Date | string | null; active: boolean }>("select locked_until, active from staff where id=$1", [staffId]))[0];
    return st?.active && st.locked_until ? locked(st.locked_until) : { ok: false, error: "Wrong PIN. Try again." };
  }
  const tries = Number(s.tries);
  const lockNow = async () => {
    const until = new Date(at + PIN_LOCK_MINUTES * 60_000).toISOString();
    await q.query("update staff set locked_until=$2 where id=$1", [s.id, until]);
    return { ok: false as const, error: `Too many wrong PINs. This login is locked for ${PIN_LOCK_MINUTES} min.` };
  };
  if (tries > MAX_PIN_TRIES) return lockNow();
  if (!verifyPin(pin, s.pin_hash)) {
    if (tries >= MAX_PIN_TRIES) return lockNow();
    const left = MAX_PIN_TRIES - tries;
    return { ok: false, error: `Wrong PIN. ${left} ${left === 1 ? "try" : "tries"} left.` };
  }
  await q.query("update staff set failed_logins=0, locked_until=null where id=$1", [s.id]);
  return { ok: true, id: s.id };
}

export async function saveStaff(q: Q, u: User, s: { id?: string; name: string; role: Role; pin?: string; active: boolean }): Promise<Patch> {
  if (!s.name?.trim()) throw new UserError("Name is missing");
  if (!["owner", "manager", "staff"].includes(s.role)) throw new UserError("Pick a role");
  if (s.pin !== undefined && s.pin !== "" && !/^\d{4}$/.test(s.pin)) throw new UserError("PIN must be 4 digits");
  if (s.id === u.id && (!s.active || s.role !== "owner")) throw new UserError("You can't switch off or demote your own owner account");
  if (s.id) {
    const res = await q.query("update staff set name=$2, role=$3, active=$4 where id=$1 returning id", [s.id, s.name.trim(), s.role, s.active]);
    if (!res.length) throw new UserError("That person no longer exists");
    // a new PIN also unlocks a login locked by wrong guesses
    if (s.pin) await q.query("update staff set pin_hash=$2, failed_logins=0, locked_until=null where id=$1", [s.id, hashPin(s.pin)]);
  } else {
    if (!s.pin) throw new UserError("Set a 4-digit PIN for the new person");
    await q.query("insert into staff (id, name, role, pin_hash, active) values ($1,$2,$3,$4,$5)", [newId("st"), s.name.trim(), s.role, hashPin(s.pin), s.active]);
  }
  const owners = await q.query("select 1 from staff where role='owner' and active");
  if (!owners.length) throw new UserError("There must be at least one active owner");
  const a = await log(q, u, "staff", `${s.id ? "Updated" : "Added"} ${s.name.trim()}`);
  return { staff: await staffList(q), activity: await activityPatch(q, [a]) };
}

export async function saveSettings(q: Q, u: User, s: Settings): Promise<Patch> {
  if (!s.shopName?.trim()) throw new UserError("Shop name is missing");
  const t = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const logo = typeof s.logo === "string" ? s.logo : "";
  if (logo && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo)) throw new UserError("The logo must be a PNG, JPG or WebP picture");
  if (logo.length > 300_000) throw new UserError("The logo picture is too big. Use a smaller one");
  const upiId = t(s.upiId, 60);
  if (upiId && !/^[\w.\-]{2,}@[a-zA-Z][\w.\-]*$/.test(upiId)) throw new UserError("That UPI ID doesn't look right. It should look like name@okhdfcbank");
  const gstin = t(s.gstin, 15).toUpperCase();
  if (gstin && !/^[0-9A-Z]{15}$/.test(gstin)) throw new UserError("A GSTIN has 15 letters and numbers. Leave it empty if the shop has none");
  const clean: Settings = {
    shopName: t(s.shopName, 60),
    address: t(s.address, 300),
    phone: t(s.phone, 40),
    billNote: t(s.billNote, 800),
    billPrefix: (s.billPrefix || "IQ").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6) || "IQ",
    billTitle: t(s.billTitle, 24) || "Bill",
    email: t(s.email, 80),
    gstin,
    logo,
    accent: (BILL_ACCENTS as readonly string[]).includes(s.accent) ? s.accent : BILL_ACCENTS[0],
    thankYou: t(s.thankYou, 160),
    showSalesman: s.showSalesman !== false,
    showWarranty: s.showWarranty !== false,
    showPaidTo: s.showPaidTo !== false,
    upiId,
    upiName: t(s.upiName, 60),
    bankDetails: t(s.bankDetails, 300),
  };
  await q.query("insert into settings (key, value) values ('business', $1) on conflict (key) do update set value = excluded.value", [JSON.stringify(clean)]);
  const a = await log(q, u, "settings", "Updated shop settings");
  return { settings: clean, activity: await activityPatch(q, [a]) };
}

/** Clear sample data and switch to real use. Staff, PINs and settings stay. */
export async function startLive(q: Q, u: User, input: { confirm: string }) {
  if (input.confirm.trim().toUpperCase() !== "START") throw new UserError('Type START to confirm');
  for (const t of TABLES_IN_DELETE_ORDER) await q.query(`delete from ${t}`);
  // sample accounts and sample opening balances go too; the shop's three basic accounts stay, at zero
  await q.query("delete from accounts where id not in ('acc-cash','acc-bank','acc-upi')");
  await q.query("update accounts set opening = 0, active = true");
  await q.query("insert into settings (key, value) values ('data_mode','live') on conflict (key) do update set value='live'");
  await log(q, u, "settings", "Cleared sample data. Real use starts now");
}

export async function assertSampleMode(q: Q) {
  const rows = await q.query<{ value: string }>("select value from settings where key='data_mode'");
  if (rows[0]?.value === "live") throw new UserError("The shop is using real data now, so sample data can't be loaded");
}

/* ------------------------------------------------------------------ */
/* Import (the shop's existing Excel sheet)                            */
/* ------------------------------------------------------------------ */

/** `date` is the day it was bought (YYYY-MM-DD), when the sheet has one. */
export type ImportRow = PhoneInput & { supplierName?: string; date?: string };

/**
 * Brings in the shop's own stock sheet. One purchase per supplier per date in the sheet.
 * Rows with details missing come in too, marked "needs details" and unsellable until they're filled in.
 */
export async function importStock(
  q: Q,
  u: User,
  input: { rows: ImportRow[]; alreadyPaid: boolean },
): Promise<Patch & { imported: number; incomplete: number; codes: string[] }> {
  if (!input.rows?.length) throw new UserError("No rows to bring in");
  if (input.rows.length > 5000) throw new UserError("That's more than 5,000 rows. Split the sheet in two");
  const groups = new Map<string, { name: string; date?: string; rows: ImportRow[] }>();
  for (const r of input.rows) {
    const name = r.supplierName?.trim() || "Opening stock";
    const date = r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && Date.parse(r.date) <= Date.now() + 86_400_000 ? r.date : undefined;
    const key = `${name.toLowerCase()}|${date ?? ""}`;
    const g = groups.get(key) ?? { name, date, rows: [] };
    g.rows.push(r);
    groups.set(key, g);
  }
  const existing = await q.query<{ id: string; name: string }>("select id, name from suppliers");
  const patch: Patch = { phones: [], purchases: [], suppliers: [], supplierPayments: [], activity: [] };
  const codes: string[] = [];
  for (const { name, date, rows } of groups.values()) {
    // a supplier created earlier in this same import is reused too
    const found = existing.find((s) => s.name.toLowerCase() === name.toLowerCase());
    const total = rows.reduce((s, r) => s + Math.max(0, Math.round(Number(r.cost) || 0)), 0);
    const res = await addPurchase(
      q,
      u,
      {
        supplier: found ? { id: found.id, name: "", kind: "dealer" } : { name, kind: "dealer" },
        date: date ? `${date}T12:00:00` : undefined,
        note: "Imported from Excel",
        paidNow: input.alreadyPaid ? total : 0,
        paidMode: "cash",
        phones: rows,
      },
      { allowIncomplete: true },
    );
    if (!found) existing.push({ id: res.suppliers![0].id, name });
    codes.push(res.purchaseCode);
    for (const k of ["phones", "purchases", "suppliers", "supplierPayments", "activity"] as const) (patch[k] as unknown[]).push(...((res[k] as unknown[]) ?? []));
  }
  const incomplete = (patch.phones ?? []).filter((p) => p.missing.length).length;
  return { ...patch, imported: input.rows.length, incomplete, codes };
}
