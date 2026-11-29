import "server-only";
import { randomBytes } from "node:crypto";
import type { Q } from "./db";
import { one, phonesByIds, salesByIds, staffList, getSettings, type Patch } from "./repo";
import { hashPin } from "./pin";
import { TABLES_IN_DELETE_ORDER } from "./schema";
import { normalisePhone, phoneIssues, sellProblems, type PhoneInput } from "@/lib/data/rules";
import {
  buyerLabel,
  phoneTitle,
  type Activity,
  type BuyerKind,
  type PaymentMode,
  type Role,
  type Settings,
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
    if (!s.phone?.trim()) throw new UserError("For a walk-in seller, the mobile number is required");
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
        battery, activated_on, warranty_until, lock_off, blacklist_checked, cost, price, stage, location, added_at, updated_at, missing)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,'in_stock',$22,$23,$23,$24)`,
      [id, p.imei1, p.imei2 ?? null, pid, p.brand, p.model, p.storage, p.ram ?? null, p.colour, p.status, p.contents, p.grade ?? null,
        p.condition ?? null, p.conditionNote ?? null, p.battery ?? null, p.activatedOn ?? null, p.warrantyUntil ?? null, p.lockOff,
        p.blacklistChecked, p.cost, p.price, p.location, date, missing[i]],
    );
    if (!opts.quietPhones) await phoneEvent(q, u, id, "added", `Added from ${supplier.name} (${code})`, date);
  }

  const pays = [];
  const paid = Math.round(Number(input.paidNow) || 0);
  if (paid > 0) {
    if (paid > total) throw new UserError(`Paid now (${rupees(paid)}) is more than the purchase total (${rupees(total)})`);
    const spid = newId("sp");
    await q.query("insert into supplier_payments (id, purchase_id, amount, mode, at, by_name) values ($1,$2,$3,$4,$5,$6)", [
      spid, pid, paid, MODES.includes(input.paidMode!) ? input.paidMode : "cash", date, u.name,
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
      condition_note=$13, battery=$14, activated_on=$15, warranty_until=$16, lock_off=$17, blacklist_checked=$18, cost=$19, price=$20, location=$21, updated_at=$22, missing=$23
     where id=$1`,
    [before.id, p.imei1, p.imei2 ?? null, p.brand, p.model, p.storage, p.ram ?? null, p.colour, p.status, p.contents, p.grade ?? null, p.condition ?? null,
      p.conditionNote ?? null, p.battery ?? null, p.activatedOn ?? null, p.warrantyUntil ?? null, p.lockOff, p.blacklistChecked, p.cost, p.price, p.location, now(), missing],
  );
  // history in words, never with the buying price (staff can read history)
  const changes: string[] = [];
  if (before.price !== p.price) changes.push(`selling price ${rupees(before.price)} → ${rupees(p.price)}`);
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
  paidNow: number;
  mode: PaymentMode;
  note?: string;
  allowBelowCost?: boolean;
};

export async function sell(q: Q, u: User, input: SellInput): Promise<Patch & { saleId: string; code: string }> {
  if (!input.lines?.length) throw new UserError("Add at least one phone to the bill");
  const ids = input.lines.map((l) => l.phoneId);
  if (new Set(ids).size !== ids.length) throw new UserError("The same phone is on the bill twice");
  // lock the rows so two people can't sell the same phone at once
  await q.query("select id from phones where id = any($1) for update", [ids]);
  const phones = await phonesByIds(q, ids);
  if (phones.length !== ids.length) throw new UserError("One of these phones no longer exists");

  let override = false;
  for (const l of input.lines) {
    const p = phones.find((x) => x.id === l.phoneId)!;
    const tag = `${phoneTitle(p)} (…${p.imei1.slice(-5)})`;
    const problem = sellProblems(p)[0];
    if (problem) throw new UserError(`${tag}: ${problem}`);
    const price = Math.round(Number(l.price));
    if (!(price > 0)) throw new UserError(`${tag}: enter the selling price`);
    if (price < p.cost) {
      if (input.allowBelowCost && can(u.role, "belowCost")) override = true;
      else throw new UserError(`${tag}: this price is too low for this phone. Ask the owner.`);
    }
    l.price = price;
  }

  const buyerId = input.buyer.id && !input.buyer.name ? input.buyer.id : await upsertBuyer(q, input.buyer);
  const buyer = (await one.buyer(q, buyerId))[0];
  if (!buyer) throw new UserError("Pick the buyer");

  const settings = await getSettings(q);
  const total = input.lines.reduce((s, l) => s + l.price, 0);
  const paid = Math.round(Number(input.paidNow) || 0);
  if (paid < 0 || paid > total) throw new UserError(`Paid now must be between ₹0 and ${rupees(total)}`);

  const id = newId("sa");
  const code = await nextCode(q, "sales", settings.billPrefix || "IQ");
  const token = randomBytes(12).toString("base64url");
  const at = now();
  await q.query("insert into sales (id, code, buyer_id, at, total, token, note, by_name, override_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
    id, code, buyerId, at, total, token, input.note?.trim() || null, u.name, override ? u.name : null,
  ]);
  for (const l of input.lines) {
    const p = phones.find((x) => x.id === l.phoneId)!;
    await q.query("insert into sale_items (sale_id, phone_id, price, imei, description) values ($1,$2,$3,$4,$5)", [id, p.id, l.price, p.imei1, phoneTitle(p)]);
    await q.query("update phones set stage='sold', sale_id=$2, sold_price=$3, updated_at=$4 where id=$1", [p.id, id, l.price, at]);
    await phoneEvent(q, u, p.id, "sold", `Sold to ${buyerLabel(buyer)} for ${rupees(l.price)} (${code})`, at);
  }
  const pays = [];
  if (paid > 0) {
    const bp = newId("bp");
    await q.query("insert into buyer_payments (id, sale_id, amount, mode, at, by_name) values ($1,$2,$3,$4,$5,$6)", [bp, id, paid, MODES.includes(input.mode) ? input.mode : "cash", at, u.name]);
    pays.push(...(await one.buyerPayment(q, bp)));
  }
  const a = await log(q, u, "sale", `Sold ${phones.length} phone${phones.length === 1 ? "" : "s"} to ${buyerLabel(buyer)} for ${rupees(total)} (${code})${override ? " — below cost, allowed by owner" : ""}`);
  return { saleId: id, code, sales: await salesByIds(q, [id]), phones: await phonesByIds(q, ids), buyers: [buyer], buyerPayments: pays, activity: await activityPatch(q, [a]) };
}

export async function recordBuyerPayment(q: Q, u: User, input: { saleId: string; amount: number; mode: PaymentMode; note?: string }): Promise<Patch> {
  const sale = (await salesByIds(q, [input.saleId]))[0];
  if (!sale) throw new UserError("That bill no longer exists");
  const amount = Math.round(Number(input.amount));
  if (!(amount > 0)) throw new UserError("Enter the amount received");
  const [{ paid }] = await q.query<{ paid: number }>("select coalesce(sum(amount),0)::int as paid from buyer_payments where sale_id=$1", [sale.id]);
  const [{ back }] = await q.query<{ back: number }>(
    "select coalesce(sum(si.price),0)::int as back from returns r join sale_items si on si.sale_id=r.sale_id and si.phone_id=r.phone_id where r.sale_id=$1",
    [sale.id],
  );
  const [{ refunds }] = await q.query<{ refunds: number }>("select coalesce(sum(refund),0)::int as refunds from returns where sale_id=$1", [sale.id]);
  const due = sale.total - back - (Number(paid) - Number(refunds));
  if (amount > due) throw new UserError(`Only ${rupees(due)} is due on ${sale.code}`);
  const id = newId("bp");
  await q.query("insert into buyer_payments (id, sale_id, amount, mode, at, note, by_name) values ($1,$2,$3,$4,$5,$6,$7)", [id, sale.id, amount, MODES.includes(input.mode) ? input.mode : "cash", now(), input.note?.trim() || null, u.name]);
  const a = await log(q, u, "payment", `Received ${rupees(amount)} for ${sale.code}`);
  return { buyerPayments: await one.buyerPayment(q, id), activity: await activityPatch(q, [a]) };
}

export async function paySupplier(q: Q, u: User, input: { purchaseId: string; amount: number; mode: PaymentMode; note?: string }): Promise<Patch> {
  const pur = (await one.purchase(q, input.purchaseId))[0];
  if (!pur) throw new UserError("That purchase no longer exists");
  const amount = Math.round(Number(input.amount));
  if (!(amount > 0)) throw new UserError("Enter the amount paid");
  const [{ paid }] = await q.query<{ paid: number }>("select coalesce(sum(amount),0)::int as paid from supplier_payments where purchase_id=$1", [pur.id]);
  const due = pur.totalCost - Number(paid);
  if (amount > due) throw new UserError(`Only ${rupees(due)} is due on ${pur.code}`);
  const id = newId("sp");
  await q.query("insert into supplier_payments (id, purchase_id, amount, mode, at, note, by_name) values ($1,$2,$3,$4,$5,$6,$7)", [id, pur.id, amount, MODES.includes(input.mode) ? input.mode : "cash", now(), input.note?.trim() || null, u.name]);
  const sup = (await one.supplier(q, pur.supplierId))[0];
  const a = await log(q, u, "payment", `Paid ${rupees(amount)} to ${sup?.name ?? "supplier"} for ${pur.code}`);
  return { supplierPayments: await one.supplierPayment(q, id), activity: await activityPatch(q, [a]) };
}

export async function recordReturn(q: Q, u: User, input: { phoneId: string; reason: string; refund: number }): Promise<Patch> {
  await q.query("select id from phones where id=$1 for update", [input.phoneId]);
  const p = (await phonesByIds(q, [input.phoneId]))[0];
  if (!p || p.stage !== "sold" || !p.saleId) throw new UserError("Only a sold phone can be returned");
  if (!input.reason?.trim()) throw new UserError("Write the reason for the return");
  const refund = Math.round(Number(input.refund) || 0);
  if (refund < 0 || refund > (p.soldPrice ?? 0)) throw new UserError(`Refund must be between ₹0 and ${rupees(p.soldPrice ?? 0)}`);
  const id = newId("rt");
  const at = now();
  await q.query("insert into returns (id, sale_id, phone_id, reason, refund, at, by_name) values ($1,$2,$3,$4,$5,$6,$7)", [id, p.saleId, p.id, input.reason.trim(), refund, at, u.name]);
  await q.query("update phones set stage='in_stock', sale_id=null, sold_price=null, updated_at=$2 where id=$1", [p.id, at]);
  const sale = (await salesByIds(q, [p.saleId]))[0];
  await phoneEvent(q, u, p.id, "returned", `Returned from ${sale.code}: ${input.reason.trim()} (refund ${rupees(refund)})`, at);
  const a = await log(q, u, "return", `${phoneTitle(p)} returned from ${sale.code}, refund ${rupees(refund)}`);
  return { returns: await one.ret(q, id), phones: await phonesByIds(q, [p.id]), activity: await activityPatch(q, [a]) };
}

/* ------------------------------------------------------------------ */
/* Owner                                                               */
/* ------------------------------------------------------------------ */

export async function saveStaff(q: Q, u: User, s: { id?: string; name: string; role: Role; pin?: string; active: boolean }): Promise<Patch> {
  if (!s.name?.trim()) throw new UserError("Name is missing");
  if (!["owner", "manager", "staff"].includes(s.role)) throw new UserError("Pick a role");
  if (s.pin !== undefined && s.pin !== "" && !/^\d{4}$/.test(s.pin)) throw new UserError("PIN must be 4 digits");
  if (s.id === u.id && (!s.active || s.role !== "owner")) throw new UserError("You can't switch off or demote your own owner account");
  if (s.id) {
    const res = await q.query("update staff set name=$2, role=$3, active=$4 where id=$1 returning id", [s.id, s.name.trim(), s.role, s.active]);
    if (!res.length) throw new UserError("That person no longer exists");
    if (s.pin) await q.query("update staff set pin_hash=$2 where id=$1", [s.id, hashPin(s.pin)]);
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
  const clean: Settings = {
    shopName: s.shopName.trim(),
    address: s.address?.trim() ?? "",
    phone: s.phone?.trim() ?? "",
    billNote: s.billNote?.trim() ?? "",
    billPrefix: (s.billPrefix || "IQ").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6) || "IQ",
  };
  await q.query("insert into settings (key, value) values ('business', $1) on conflict (key) do update set value = excluded.value", [JSON.stringify(clean)]);
  const a = await log(q, u, "settings", "Updated shop settings");
  return { settings: clean, activity: await activityPatch(q, [a]) };
}

/** Clear sample data and switch to real use. Staff, PINs and settings stay. */
export async function startLive(q: Q, u: User, input: { confirm: string }) {
  if (input.confirm.trim().toUpperCase() !== "START") throw new UserError('Type START to confirm');
  for (const t of TABLES_IN_DELETE_ORDER) await q.query(`delete from ${t}`);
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
