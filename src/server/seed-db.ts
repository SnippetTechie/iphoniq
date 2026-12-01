import "server-only";
import { randomBytes } from "node:crypto";
import type { Db, Q } from "./db";
import { TABLES_IN_DELETE_ORDER } from "./schema";
import { hashPin } from "./pin";
import * as svc from "./service";
import { withCheckDigit } from "@/lib/imei";
import { monthsAgo, type PhoneInput } from "@/lib/data/rules";
import type { Condition, Contents, Grade, PaymentMode, PhoneStatus, Staff } from "@/lib/data/types";

/** Starting logins for the demo. The owner changes names and PINs on the Staff page. */
export const DEMO_STAFF = [
  { id: "st-owner", name: "Owner", role: "owner", pin: "1111" },
  { id: "st-manager", name: "Manager", role: "manager", pin: "2222" },
  { id: "st-staff", name: "Counter staff", role: "staff", pin: "3333" },
] as const;

export async function ensureSeeded(db: Db) {
  const staff = await db.query("select 1 from staff limit 1");
  if (staff.length) return;
  await db.tx(async (q) => {
    for (const s of DEMO_STAFF) {
      await q.query("insert into staff (id, name, role, pin_hash, active) values ($1,$2,$3,$4,true) on conflict (id) do nothing", [s.id, s.name, s.role, hashPin(s.pin)]);
    }
    await q.query("insert into settings (key, value) values ('session_secret',$1) on conflict (key) do nothing", [randomBytes(32).toString("hex")]);
    await q.query("insert into settings (key, value) values ('data_mode','sample') on conflict (key) do nothing");
    await loadSampleData(q);
  });
}

/* ---- a small, believable shop: ~150 phones, a month of sales ---- */

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Model = { brand: string; model: string; storages: number[]; colours: string[]; base: number; ram?: number };
const CATALOG: Model[] = [
  { brand: "Apple", model: "iPhone 17 Pro Max", storages: [256, 512], colours: ["Cosmic Orange", "Deep Blue", "Silver"], base: 142000 },
  { brand: "Apple", model: "iPhone 17 Pro", storages: [256], colours: ["Cosmic Orange", "Deep Blue", "Silver"], base: 128000 },
  { brand: "Apple", model: "iPhone 17", storages: [256], colours: ["Lavender", "Sage", "Black", "White"], base: 78000 },
  { brand: "Apple", model: "iPhone 16 Pro Max", storages: [256, 512], colours: ["Desert Titanium", "Black Titanium", "Natural Titanium"], base: 112000 },
  { brand: "Apple", model: "iPhone 16 Pro", storages: [128, 256], colours: ["Desert Titanium", "White Titanium"], base: 96000 },
  { brand: "Apple", model: "iPhone 16", storages: [128, 256], colours: ["Ultramarine", "Teal", "Black", "Pink"], base: 66000 },
  { brand: "Apple", model: "iPhone 15 Pro Max", storages: [256], colours: ["Natural Titanium", "Blue Titanium"], base: 88000 },
  { brand: "Apple", model: "iPhone 15", storages: [128, 256], colours: ["Blue", "Black", "Green", "Pink"], base: 52000 },
  { brand: "Apple", model: "iPhone 14", storages: [128], colours: ["Midnight", "Purple", "Blue"], base: 42000 },
  { brand: "Apple", model: "iPhone 13", storages: [128], colours: ["Midnight", "Starlight", "Blue"], base: 34000 },
  { brand: "Samsung", model: "Galaxy S25 Ultra", storages: [256, 512], colours: ["Titanium Silverblue", "Titanium Black"], base: 98000, ram: 12 },
  { brand: "Google", model: "Pixel 9", storages: [128], colours: ["Obsidian", "Porcelain"], base: 52000, ram: 12 },
  { brand: "Google", model: "Pixel 6a", storages: [128], colours: ["Charcoal", "Sage"], base: 14000, ram: 6 },
];

const SUPPLIERS: svc.SupplierInput[] = [
  { name: "Mobile Hub Distributors", kind: "dealer", contactPerson: "Farhan", phone: "9845012345", city: "Bengaluru" },
  { name: "SP Road Market", kind: "market", contactPerson: "Ramesh", phone: "9880011223", city: "Bengaluru" },
  { name: "Imran Telecom", kind: "dealer", contactPerson: "Imran", phone: "9739988776", city: "Hyderabad" },
];

const BUYERS: svc.BuyerInput[] = [
  { kind: "b2b", company: "Safa Store", name: "Tahir", phone: "9901122334", area: "Shivajinagar" },
  { kind: "b2b", company: "Galaxy Mobiles", name: "Sameer", phone: "9886655443", area: "Frazer Town" },
  { kind: "b2b", company: "Bharat Telecom", name: "Venkatesh", phone: "9945566778", area: "Jayanagar" },
  { kind: "b2c", name: "Shoaib", phone: "9000012345", area: "RT Nagar" },
  { kind: "b2c", name: "Priya N", phone: "9741234567", area: "Hebbal" },
  { kind: "b2c", name: "Arjun Rao", phone: "9663321100", area: "Indiranagar" },
  { kind: "b2c", name: "Fathima", phone: "9535577889", area: "Koramangala" },
  { kind: "b2c", name: "Rahul K", phone: "9611239876", area: "Yelahanka" },
];

const round = (n: number, to = 500) => Math.round(n / to) * to;

export async function loadSampleData(q: Q) {
  for (const t of TABLES_IN_DELETE_ORDER) await q.query(`delete from ${t}`);
  const r = rng(13);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const owner: Staff = { id: "st-owner", name: "Owner", role: "owner", active: true };
  const manager: Staff = { id: "st-manager", name: "Manager", role: "manager", active: true };
  const counter: Staff = { id: "st-staff", name: "Counter staff", role: "staff", active: true };

  const makePhone = (m: Model, status: PhoneStatus): PhoneInput => {
    const storage = pick(m.storages);
    const sizeBump = (m.storages.indexOf(storage) || 0) * 0.12;
    const prefix = m.brand === "Apple" ? "35" : m.brand === "Samsung" ? "35" : "86";
    const imei1 = withCheckDigit(`${prefix}${String(4100000 + Math.floor(r() * 899999)).padStart(7, "0")}${String(Math.floor(r() * 100000)).padStart(5, "0")}`);
    const off = status === "sealed" ? 1 : status === "seal_open" ? 0.95 : status === "activated" ? 0.92 : 0.7 + r() * 0.15;
    const market = round(m.base * (1 + sizeBump) * off);
    const cost = round(market * (0.9 + r() * 0.06));
    const preOwned = status === "pre_owned";
    const grade: Grade | undefined = preOwned ? pick(["A", "A", "B", "B", "C"] as const) : undefined;
    const condition: Condition | undefined = preOwned ? (grade === "A" ? pick(["flawless", "mint"] as const) : grade === "B" ? "light_scratches" : pick(["scratches", "dent", "average"] as const)) : undefined;
    const notes: Record<Grade, string[]> = {
      A: ["No marks at all", "Like new, screen guard on from day one"],
      B: ["Light scratch on back, screen clean", "Small mark on frame near the camera", "Hairline scratch on screen, not visible when on"],
      C: ["Dent on bottom-left corner", "Deep scratches on back glass", "Screen has visible scratches"],
    };
    const contents: Contents = status === "sealed" ? "full_kit" : preOwned ? pick(["full_kit", "box_only", "device_only", "device_only"] as const) : pick(["full_kit", "full_kit", "box_only"] as const);
    return {
      imei1,
      imei2: m.brand === "Apple" && m.model.includes("Air") ? undefined : withCheckDigit(imei1.slice(0, 13) + String((Number(imei1[13]) + 1) % 10)),
      brand: m.brand,
      model: m.model,
      storage,
      ram: m.ram,
      colour: pick(m.colours),
      status,
      contents,
      grade,
      condition,
      conditionNote: grade ? pick(notes[grade]) : undefined,
      battery: preOwned ? Math.round(78 + r() * 21) : status === "activated" ? 100 : undefined,
      activatedOn: preOwned ? monthsAgo(2 + Math.floor(r() * 20)) : status === "activated" ? monthsAgo(Math.floor(r() * 2)) : undefined,
      warrantyUntil: status !== "pre_owned" ? new Date(Date.now() + (200 + r() * 160) * 86_400_000).toISOString().slice(0, 10) : undefined,
      lockOff: status === "pre_owned" || status === "activated" ? r() > 0.03 : true,
      blacklistChecked: preOwned ? r() > 0.04 : true,
      cost,
      price: round(market * (1.04 + r() * 0.06), 500),
      location: r() > 0.85 ? "Godown" : "Shop",
    };
  };
  const STATUS_MIX: PhoneStatus[] = ["sealed", "sealed", "seal_open", "activated", "activated", "pre_owned", "pre_owned", "pre_owned", "pre_owned"];

  // suppliers + 8 purchases over the last 40 days
  const supplierIds: string[] = [];
  for (const s of SUPPLIERS) {
    const res = await svc.saveSupplier(q, owner, s);
    supplierIds.push(res.suppliers![0].id);
  }
  const purchases: { id: string; phones: string[] }[] = [];
  for (let i = 0; i < 8; i++) {
    const daysAgo = 40 - i * 5;
    const n = 12 + Math.floor(r() * 14);
    const phones = Array.from({ length: n }, () => makePhone(pick(CATALOG), pick(STATUS_MIX)));
    const total = phones.reduce((s, p) => s + p.cost, 0);
    const paidShare = i < 6 ? 1 : i === 6 ? 0.6 : 0;
    const res = await svc.addPurchase(q, i % 2 ? manager : owner, {
      supplier: { id: supplierIds[i % supplierIds.length], name: "", kind: "dealer" },
      billNo: `INV-${2300 + i * 7}`,
      date: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
      dueDays: 15,
      paidNow: round(total * paidShare, 1),
      paidMode: "bank",
      phones,
    });
    purchases.push({ id: res.purchases![0].id, phones: res.phones!.map((p) => p.id) });
  }
  // two trade-ins from walk-in sellers (with ID, for the police register)
  for (const [name, id] of [["Mohammed Asif", "XXXX XXXX 4821"], ["Kavya S", "ABCPK1234F"]] as const) {
    await svc.addPurchase(q, owner, {
      supplier: { name, kind: "walk_in", phone: `98${Math.floor(10000000 + r() * 89999999)}`, idType: id.includes(" ") ? "Aadhaar" : "PAN", idNumber: id, city: "Bengaluru" },
      date: new Date(Date.now() - (3 + r() * 6) * 86_400_000).toISOString(),
      paidNow: 0,
      phones: [makePhone(pick(CATALOG.slice(5, 10)), "pre_owned")].map((p) => ({ ...p, lockOff: true, blacklistChecked: true })),
    }).then(async (res) => {
      const p = res.purchases![0];
      await svc.paySupplier(q, owner, { purchaseId: p.id, amount: p.totalCost, mode: "upi" });
    });
  }

  // buyers
  const buyerIds: string[] = [];
  for (const b of BUYERS) buyerIds.push((await svc.saveBuyer(q, owner, b)).buyers![0].id);

  // a month of sales: shop sales most days, dealers taking a few phones at a time
  const sellable = async () =>
    (await q.query<{ id: string; price: number; added_at: Date | string }>(
      "select id, price, added_at from phones where stage='in_stock' and lock_off and (status <> 'pre_owned' or blacklist_checked) order by random()",
    ));
  for (let d = 30; d >= 0; d--) {
    const at = Date.now() - d * 86_400_000;
    const count = d === 0 ? 3 : Math.floor(r() * 4);
    const hoursToday = (Date.now() - new Date().setHours(0, 0, 0, 0)) / 3_600_000;
    for (let k = 0; k < count; k++) {
      const pool = (await sellable()).filter((p) => new Date(p.added_at).getTime() < at);
      if (!pool.length) break;
      const b2b = r() < 0.3;
      const lines = pool.slice(0, b2b ? 2 + Math.floor(r() * 3) : 1).map((p) => ({ phoneId: p.id, price: b2b ? round(Number(p.price) * 0.97, 100) : Number(p.price) }));
      const total = lines.reduce((s, l) => s + l.price, 0);
      const credit = b2b && r() < 0.3;
      const res = await svc.sell(q, b2b ? manager : r() < 0.6 ? counter : owner, {
        buyer: { id: b2b ? pick(buyerIds.slice(0, 3)) : pick(buyerIds.slice(3)), name: "", kind: "b2c", phone: "" },
        lines,
        paidNow: credit ? round(total * (r() < 0.5 ? 0 : 0.5), 1) : total,
        mode: pick(["cash", "upi", "upi", "card"] as PaymentMode[]),
      });
      const back = d === 0 ? r() * Math.max(0, hoursToday - 0.2) : r() * 8;
      const when = new Date(at - back * 3_600_000).toISOString();
      await q.query("update sales set at=$2 where id=$1", [res.saleId, when]);
      await q.query("update buyer_payments set at=$2 where sale_id=$1", [res.saleId, when]);
      await q.query("update phone_events set at=$2 where kind='sold' and phone_id = any($1)", [lines.map((l) => l.phoneId), when]);
      await q.query("update phones set updated_at=$2 where id = any($1)", [lines.map((l) => l.phoneId), when]);
      await q.query("update activity set at=$2 where text like $1", [`%(${res.code})%`, when]);
    }
  }
  // one return, so the screens show how it looks
  const sold = await q.query<{ id: string; sold_price: number }>("select id, sold_price from phones where stage='sold' and status='pre_owned' limit 1");
  if (sold[0]) await svc.recordReturn(q, owner, { phoneId: sold[0].id, reason: "Customer found Face ID not working", refund: await svc.maxRefund(q, sold[0].id) });

  // a partner's account, and a month of running costs paid from the accounts
  await svc.ensureAccounts(q);
  await q.query("insert into accounts (id, name, kind, holder) values ('acc-partner','Partner bank','bank','Partner') on conflict (id) do nothing");
  // sample opening balances, so the sample purchases don't push the bank deep below zero
  await q.query("update accounts set opening = case id when 'acc-bank' then 9500000 when 'acc-cash' then 50000 when 'acc-partner' then 200000 else 0 end");
  const EXP: [string, number, string, number][] = [
    ["Rent", 35000, "acc-bank", 28],
    ["Salary", 18000, "acc-bank", 27],
    ["Salary", 15000, "acc-partner", 27],
    ["Electricity", 4200, "acc-upi", 20],
    ["Internet & phone", 1499, "acc-upi", 18],
    ["Transport", 800, "acc-cash", 12],
    ["Tea & food", 650, "acc-cash", 6],
    ["Repairs & parts", 2400, "acc-cash", 3],
    ["Tea & food", 420, "acc-cash", 1],
  ];
  for (const [category, amount, accountId, daysAgo] of EXP)
    await svc.saveExpense(q, owner, { category, amount, accountId, at: new Date(Date.now() - daysAgo * 86_400_000).toISOString() });
  await q.query("delete from activity where kind in ('supplier','buyer','expense','account')");
  // stock entries happened on their purchase dates
  await q.query("update activity a set at = p.date from purchases p where a.kind='stock' and a.text like '%(' || p.code || ')%'");
}
