import "server-only";
import type { Q } from "./db";
import type {
  Account,
  Expense,
  Activity,
  Buyer,
  BuyerPayment,
  DataMode,
  HistoryEvent,
  Phone,
  Purchase,
  ReturnRecord,
  Role,
  Sale,
  SaleLine,
  Settings,
  Staff,
  Supplier,
  SupplierPayment,
} from "@/lib/data/types";
import { can } from "@/lib/roles";

/** Everything the screens need. Loaded once, then kept fresh with patches. */
export type Snapshot = {
  accounts: Account[];
  expenses: Expense[];
  phones: Phone[];
  purchases: Purchase[];
  suppliers: Supplier[];
  supplierPayments: SupplierPayment[];
  buyers: Buyer[];
  sales: Sale[];
  buyerPayments: BuyerPayment[];
  returns: ReturnRecord[];
  activity: Activity[];
  staff: Staff[];
  settings: Settings;
  dataMode: DataMode;
};

/** Changes sent back after an action; the browser merges them in by id. */
export type Patch = Partial<Snapshot> & { replaceAll?: Snapshot };

type Row = Record<string, unknown>;
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? new Date(String(v)).toISOString() : undefined);
const day = (v: unknown) => iso(v)?.slice(0, 10);
const num = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));
const str = (v: unknown) => (v === null || v === undefined || v === "" ? undefined : String(v));

function toPhone(r: Row, history: HistoryEvent[]): Phone {
  return {
    id: r.id as string,
    imei1: r.imei1 as string,
    imei2: str(r.imei2),
    purchaseId: r.purchase_id as string,
    brand: r.brand as string,
    model: r.model as string,
    storage: Number(r.storage),
    ram: num(r.ram),
    colour: r.colour as string,
    status: r.status as Phone["status"],
    contents: r.contents as Phone["contents"],
    grade: str(r.grade) as Phone["grade"],
    condition: str(r.condition) as Phone["condition"],
    conditionNote: str(r.condition_note),
    battery: num(r.battery),
    activatedOn: day(r.activated_on),
    warrantyUntil: day(r.warranty_until),
    lockOff: !!r.lock_off,
    blacklistChecked: !!r.blacklist_checked,
    cost: Number(r.cost),
    price: Number(r.price),
    minPrice: num(r.min_price),
    stage: r.stage as Phone["stage"],
    location: r.location as Phone["location"],
    saleId: str(r.sale_id),
    soldPrice: num(r.sold_price),
    missing: Array.isArray(r.missing) ? (r.missing as string[]) : [],
    addedAt: iso(r.added_at)!,
    updatedAt: iso(r.updated_at)!,
    history,
  };
}

async function historyFor(q: Q, ids?: string[]) {
  const rows = ids
    ? await q.query<Row>("select phone_id, at, text, kind, by_name from phone_events where phone_id = any($1) order by at, id", [ids])
    : await q.query<Row>("select phone_id, at, text, kind, by_name from phone_events order by at, id");
  const map = new Map<string, HistoryEvent[]>();
  for (const r of rows) {
    const list = map.get(r.phone_id as string) ?? [];
    list.push({ at: iso(r.at)!, text: r.text as string, kind: r.kind as HistoryEvent["kind"], by: str(r.by_name) });
    map.set(r.phone_id as string, list);
  }
  return map;
}

export async function phonesByIds(q: Q, ids: string[]): Promise<Phone[]> {
  if (!ids.length) return [];
  const [rows, hist] = await Promise.all([q.query<Row>("select * from phones where id = any($1)", [ids]), historyFor(q, ids)]);
  return rows.map((r) => toPhone(r, hist.get(r.id as string) ?? []));
}

const toSupplier = (r: Row): Supplier => ({
  id: r.id as string,
  name: r.name as string,
  kind: r.kind as Supplier["kind"],
  contactPerson: str(r.contact_person),
  phone: str(r.phone),
  city: str(r.city),
  idType: str(r.id_type),
  idNumber: str(r.id_number),
  notes: str(r.notes),
});

const toPurchase = (r: Row): Purchase => ({
  id: r.id as string,
  code: r.code as string,
  supplierId: r.supplier_id as string,
  date: iso(r.date)!,
  billNo: str(r.bill_no),
  totalCost: Number(r.total_cost),
  count: Number(r.count),
  dueDate: iso(r.due_date),
  note: str(r.note),
  by: str(r.by_name),
});

const toPayment = <K extends "purchaseId" | "saleId">(key: K, col: string) => (r: Row) =>
  ({
    id: r.id as string,
    [key]: r[col] as string,
    amount: Number(r.amount),
    mode: r.mode,
    accountId: str(r.account_id),
    at: iso(r.at)!,
    note: str(r.note),
    by: str(r.by_name),
  }) as unknown as K extends "purchaseId" ? SupplierPayment : BuyerPayment;

const toBuyer = (r: Row): Buyer => ({
  id: r.id as string,
  kind: r.kind as Buyer["kind"],
  name: r.name as string,
  company: str(r.company),
  phone: r.phone as string,
  area: str(r.area),
  notes: str(r.notes),
});

const toReturn = (r: Row): ReturnRecord => ({
  id: r.id as string,
  saleId: r.sale_id as string,
  phoneId: r.phone_id as string,
  reason: r.reason as string,
  refund: Number(r.refund),
  accountId: str(r.account_id),
  at: iso(r.at)!,
  by: str(r.by_name),
});

const toActivity = (r: Row): Activity => ({
  id: r.id as string,
  at: iso(r.at)!,
  text: r.text as string,
  kind: r.kind as Activity["kind"],
  by: str(r.by_name),
});

export async function salesByIds(q: Q, ids?: string[]): Promise<Sale[]> {
  const rows = ids
    ? await q.query<Row>("select * from sales where id = any($1)", [ids])
    : await q.query<Row>("select * from sales order by at desc");
  const items = ids
    ? await q.query<Row>("select * from sale_items where sale_id = any($1) order by added_at nulls first, imei", [ids])
    : await q.query<Row>("select * from sale_items order by added_at nulls first, imei");
  const bySale = new Map<string, SaleLine[]>();
  for (const i of items)
    bySale.set(i.sale_id as string, [
      ...(bySale.get(i.sale_id as string) ?? []),
      { phoneId: i.phone_id as string, price: Number(i.price), imei: i.imei as string, description: i.description as string, addedAt: iso(i.added_at) },
    ]);
  return rows.map((r) => ({
    id: r.id as string,
    code: r.code as string,
    buyerId: r.buyer_id as string,
    at: iso(r.at)!,
    lines: bySale.get(r.id as string) ?? [],
    total: Number(r.total),
    token: r.token as string,
    note: str(r.note),
    by: str(r.by_name),
    salesman: str(r.salesman),
    warranty: str(r.warranty),
    overrideBy: str(r.override_by),
    reminders: Number(r.reminders ?? 0),
    lastRemindedAt: iso(r.last_reminded_at),
  }));
}

export const toAccount = (r: Row): Account => ({
  id: r.id as string,
  name: r.name as string,
  kind: r.kind as Account["kind"],
  holder: str(r.holder),
  opening: Number(r.opening ?? 0),
  active: !!r.active,
});
export const toExpense = (r: Row): Expense => ({
  id: r.id as string,
  at: iso(r.at)!,
  category: r.category as string,
  amount: Number(r.amount),
  accountId: r.account_id as string,
  note: str(r.note),
  by: str(r.by_name),
});

export const one = {
  supplier: async (q: Q, id: string) => (await q.query<Row>("select * from suppliers where id=$1", [id])).map(toSupplier),
  purchase: async (q: Q, id: string) => (await q.query<Row>("select * from purchases where id=$1", [id])).map(toPurchase),
  supplierPayment: async (q: Q, id: string) =>
    (await q.query<Row>("select * from supplier_payments where id=$1", [id])).map(toPayment("purchaseId", "purchase_id")) as SupplierPayment[],
  buyer: async (q: Q, id: string) => (await q.query<Row>("select * from buyers where id=$1", [id])).map(toBuyer),
  buyerPayment: async (q: Q, id: string) =>
    (await q.query<Row>("select * from buyer_payments where id=$1", [id])).map(toPayment("saleId", "sale_id")) as BuyerPayment[],
  ret: async (q: Q, id: string) => (await q.query<Row>("select * from returns where id=$1", [id])).map(toReturn),
  activity: async (q: Q, id: string) => (await q.query<Row>("select * from activity where id=$1", [id])).map(toActivity),
  expense: async (q: Q, id: string) => (await q.query<Row>("select * from expenses where id=$1", [id])).map(toExpense),
};

export const accountsList = async (q: Q) => (await q.query<Row>("select * from accounts order by created_at, name")).map(toAccount);

export async function staffList(q: Q): Promise<Staff[]> {
  return (
    await q.query<Row>("select id, name, role, active from staff order by case role when 'owner' then 0 when 'manager' then 1 else 2 end, name")
  ).map((r) => ({ id: r.id as string, name: r.name as string, role: r.role as Role, active: !!r.active }));
}

export const DEFAULT_SETTINGS: Settings = {
  shopName: "iPhoniq",
  address: "Bengaluru",
  phone: "",
  billNote: "Pre-owned device. No GST charged. Please check the phone before leaving the shop.",
  billPrefix: "IQ",
  billTitle: "Bill",
  email: "",
  gstin: "",
  logo: "",
  accent: "#3d36d9",
  thankYou: "",
  showSalesman: true,
  showWarranty: true,
  showPaidTo: true,
  upiId: "",
  upiName: "",
  bankDetails: "",
};

export async function getSettings(q: Q): Promise<Settings> {
  const rows = await q.query<{ value: string }>("select value from settings where key='business'");
  return { ...DEFAULT_SETTINGS, ...(rows[0] ? JSON.parse(rows[0].value) : {}) };
}

export async function getDataMode(q: Q): Promise<DataMode> {
  const rows = await q.query<{ value: string }>("select value from settings where key='data_mode'");
  return (rows[0]?.value as DataMode) ?? "sample";
}

export async function loadSnapshot(q: Q): Promise<Snapshot> {
  const settings = await getSettings(q);
  const dataMode = await getDataMode(q);
  const [accounts, expenses] = [accountsList(q), q.query<Row>("select * from expenses order by at desc")];
  const [pRows, hist, purchases, suppliers, sp, buyers, sales, bp, returns, activity, staff] = await Promise.all([
    q.query<Row>("select * from phones"),
    historyFor(q),
    q.query<Row>("select * from purchases order by date desc"),
    q.query<Row>("select * from suppliers order by name"),
    q.query<Row>("select * from supplier_payments order by at"),
    q.query<Row>("select * from buyers order by name"),
    salesByIds(q),
    q.query<Row>("select * from buyer_payments order by at"),
    q.query<Row>("select * from returns order by at desc"),
    q.query<Row>("select * from activity order by at desc limit 200"),
    staffList(q),
  ]);
  return {
    accounts: await accounts,
    expenses: (await expenses).map(toExpense),
    phones: pRows.map((r) => toPhone(r, hist.get(r.id as string) ?? [])),
    purchases: purchases.map(toPurchase),
    suppliers: suppliers.map(toSupplier),
    supplierPayments: sp.map(toPayment("purchaseId", "purchase_id")) as SupplierPayment[],
    buyers: buyers.map(toBuyer),
    sales,
    buyerPayments: bp.map(toPayment("saleId", "sale_id")) as BuyerPayment[],
    returns: returns.map(toReturn),
    activity: activity.map(toActivity),
    staff,
    settings,
    dataMode,
  };
}

/** Staff never receive buying prices, profit, suppliers or purchases — not just hidden on screen. */
export function forRole<T extends Partial<Snapshot>>(data: T, role: Role): T {
  const out = { ...data };
  if (!can(role, "staff")) delete out.staff;
  if (can(role, "viewMoney")) return out;
  // the "added" line in a phone's history names the supplier, so staff get a neutral version
  if (out.phones)
    out.phones = out.phones.map((p) => ({
      ...p,
      cost: 0,
      purchaseId: "",
      history: p.history.map((h) => (h.kind === "added" ? { ...h, text: "Added to stock" } : h)),
    }));
  delete out.purchases;
  delete out.suppliers;
  delete out.supplierPayments;
  delete out.activity;
  delete out.expenses;
  // staff pick an account when taking a payment, but don't see balances
  if (out.accounts) out.accounts = out.accounts.map((a) => ({ ...a, opening: 0 }));
  return out;
}
