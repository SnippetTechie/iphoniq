import { PGlite } from "@electric-sql/pglite";
import type { Q } from "@/server/db";
import { SCHEMA_SQL } from "@/server/schema";
import { ensureAccounts } from "@/server/service";
import { withCheckDigit } from "@/lib/imei";
import type { PhoneInput } from "@/lib/data/rules";
import { monthsAgo } from "@/lib/data/rules";
import type { Staff } from "@/lib/data/types";

/** A fresh in-memory Postgres with the app's schema. Each action runs in its own transaction, like the app. */
export async function makeDb() {
  const pg = new PGlite();
  await pg.waitReady;
  for (const stmt of SCHEMA_SQL.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean)) await pg.query(stmt);
  const q: Q = { query: async (text, params) => (await pg.query(text, params)).rows as never };
  await ensureAccounts(q); // like the app does on start: Cash counter, Shop bank, Shop UPI
  /** run like the app does: all or nothing */
  const tx = <R>(fn: (q: Q) => Promise<R>) => pg.transaction((t) => fn({ query: async (text, params) => (await t.query(text, params)).rows as never }));
  return { pg, q, tx };
}

export const OWNER: Staff = { id: "st-owner", name: "Owner", role: "owner", active: true };
export const MANAGER: Staff = { id: "st-manager", name: "Manager", role: "manager", active: true };
export const STAFF: Staff = { id: "st-staff", name: "Counter", role: "staff", active: true };

let n = 0;
/** A valid, unique IMEI each call. */
export const imei = () => withCheckDigit(`35${String(1000000 + n++).padStart(12, "0")}`.slice(0, 14));

export const sealed = (over: Partial<PhoneInput> = {}): PhoneInput => ({
  imei1: imei(),
  brand: "Apple",
  model: "iPhone 16",
  storage: 128,
  colour: "Black",
  status: "sealed",
  contents: "full_kit",
  lockOff: true,
  blacklistChecked: true,
  cost: 60000,
  price: 65000,
  location: "Shop",
  ...over,
});

export const used = (over: Partial<PhoneInput> = {}): PhoneInput => ({
  ...sealed(),
  status: "pre_owned",
  contents: "device_only",
  grade: "A",
  condition: "mint",
  battery: 90,
  activatedOn: monthsAgo(8),
  cost: 40000,
  price: 45000,
  ...over,
});

export const dealer = { name: "Mobile Hub", kind: "dealer" as const };
