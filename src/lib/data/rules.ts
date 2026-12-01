import { imeiProblem, cleanImei } from "@/lib/imei";
import type { Phone, PhoneStatus } from "./types";
import { STATUS } from "./types";

/** What the add/edit forms send. Used by the browser (to show problems early) and the server (to enforce them). */
export type PhoneInput = {
  imei1: string;
  imei2?: string;
  brand: string;
  model: string;
  storage: number;
  ram?: number;
  colour: string;
  status: PhoneStatus;
  contents: Phone["contents"];
  grade?: Phone["grade"];
  condition?: Phone["condition"];
  conditionNote?: string;
  battery?: number;
  activatedOn?: string;
  warrantyUntil?: string;
  lockOff: boolean;
  blacklistChecked: boolean;
  cost: number;
  price: number;
  /** lowest staff may bargain down to; empty = no bargaining (staff sell at the selling price) */
  minPrice?: number;
  location: Phone["location"];
};

/** Tidy the input: clean IMEIs, drop fields that don't apply to this kind of phone. */
export function normalisePhone(p: PhoneInput): PhoneInput {
  const out: PhoneInput = {
    ...p,
    imei1: cleanImei(p.imei1),
    imei2: cleanImei(p.imei2) || undefined,
    brand: p.brand.trim(),
    model: p.model.trim(),
    colour: p.colour.trim(),
    conditionNote: p.conditionNote?.trim() || undefined,
    cost: Math.round(Number(p.cost) || 0),
    price: Math.round(Number(p.price) || 0),
    minPrice: p.minPrice ? Math.round(Number(p.minPrice)) : undefined,
    storage: Math.round(Number(p.storage) || 0),
    ram: p.ram ? Math.round(Number(p.ram)) : undefined,
    battery: p.battery ? Math.round(Number(p.battery)) : undefined,
  };
  if (out.status === "sealed") {
    out.contents = "full_kit";
    out.grade = undefined;
    out.condition = undefined;
    out.battery = undefined;
    out.activatedOn = undefined;
  }
  if (out.status === "seal_open") out.activatedOn = undefined;
  return out;
}

/**
 * Two kinds of problems:
 *  - `hard`: the phone can't be saved at all (no valid IMEI, no model, no status).
 *  - `missing`: details still to fill in. A phone can be saved like this (from an Excel import, or a partial edit),
 *    but it can't be sold until they're done. `short` is the same list in a few words, for the fix-it list.
 */
export function phoneIssues(raw: PhoneInput) {
  const p = normalisePhone(raw);
  const hard: string[] = [];
  const missing: { text: string; short: string }[] = [];
  const need = (text: string, short: string) => missing.push({ text, short });
  const i1 = imeiProblem(p.imei1);
  if (i1) hard.push(i1);
  if (p.imei2) {
    const i2 = imeiProblem(p.imei2);
    if (i2) hard.push(i2.replace("IMEI", "IMEI 2"));
    else if (p.imei2 === p.imei1) hard.push("IMEI 2 is the same as IMEI 1");
  }
  if (!p.model) hard.push("Model is missing");
  if (!STATUS[p.status]) hard.push("Pick the phone's status");
  if (p.cost < 0 || p.price < 0) hard.push("Prices can't be negative");
  if (p.minPrice !== undefined && p.price > 0 && p.minPrice > p.price) hard.push("Lowest price can't be above the selling price");
  if (p.minPrice !== undefined && p.cost > 0 && p.minPrice < p.cost) hard.push("Lowest price can't be below the buying price");

  if (!p.brand) need("Brand is missing", "brand");
  if (!p.colour) need("Colour is missing", "colour");
  if (!p.storage) need("Storage is missing", "storage");
  if (p.cost <= 0) need("Buying price is missing", "buying price");
  if (p.price <= 0) need("Selling price is missing", "selling price");
  else if (p.price < p.cost) need("Selling price can't be lower than the buying price", "price below cost");
  if (p.battery !== undefined && (p.battery < 1 || p.battery > 100)) need("Battery health must be between 1 and 100", "battery");
  if (p.status === "pre_owned") {
    if (!p.grade) need("Pre-owned phones need a grade (A, B or C)", "grade");
    if (!p.condition) need("Pre-owned phones need a condition", "condition");
    if (!p.activatedOn) need("Pre-owned phones need the device age", "age");
    if (p.brand === "Apple" && !p.battery) need("Pre-owned iPhones need the battery health", "battery");
  }
  if ((p.grade === "B" || p.grade === "C") && (p.conditionNote?.length ?? 0) < 3)
    need(`Grade ${p.grade} needs a remark: why ${p.grade}? (e.g. "light scratch on back, screen clean")`, `why grade ${p.grade}`);
  return { hard, missing: missing.map((m) => m.text), short: [...new Set(missing.map((m) => m.short))] };
}

/** Everything wrong with a phone entry, in plain words. Empty list = complete and good to sell. */
export function phoneProblems(raw: PhoneInput): string[] {
  const { hard, missing } = phoneIssues(raw);
  return [...hard, ...missing];
}

/** Reasons a phone can't be sold yet. `missing` is kept up to date by the server when the phone is saved. */
export function sellProblems(p: Pick<Phone, "status" | "lockOff" | "blacklistChecked" | "stage"> & { missing?: string[] }): string[] {
  const out: string[] = [];
  if (p.stage !== "in_stock") out.push("This phone is already sold");
  if (p.missing?.length) out.push(`Details missing: ${p.missing.join(", ")}`);
  if ((p.status === "pre_owned" || p.status === "activated") && !p.lockOff) out.push("Find My / Google account is not marked as removed");
  if (p.status === "pre_owned" && !p.blacklistChecked) out.push("Not checked on Sanchar Saathi (blacklist) yet");
  return out;
}

/** Device age in whole months from the activation date. */
export function ageMonths(activatedOn?: string, now = Date.now()) {
  if (!activatedOn) return undefined;
  const d = new Date(activatedOn);
  const n = new Date(now);
  return Math.max(0, (n.getFullYear() - d.getFullYear()) * 12 + n.getMonth() - d.getMonth() - (n.getDate() < d.getDate() ? 1 : 0));
}

/** The date a phone was activated, from "N months old". */
export function monthsAgo(months: number, now = new Date()) {
  const d = new Date(now);
  d.setMonth(d.getMonth() - months);
  return d.toLocaleDateString("en-CA");
}
